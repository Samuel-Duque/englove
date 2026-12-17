import 'reflect-metadata';
import fs from 'node:fs';
import path from 'node:path';
import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomUUID,
  type JsonWebKey as NodeJsonWebKey,
  type KeyObject,
} from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { type CanActivate } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AgeSegment,
  ApprovalStatus,
  Level,
  OAuthProvider,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService } from '../src/auth/auth.service';
import { AuthController } from '../src/auth/auth.controller';
import { GoogleOAuthService } from '../src/auth/google-oauth.service';
import { MailService } from '../src/mail/mail.service';
import { StudentsService } from '../src/students/students.service';
import { RateLimiterService } from '../src/common/rate-limiting/rate-limiter.service';
import { AllExceptionsFilter } from '../src/common/all-exceptions.filter';
import { OriginGuard } from '../src/common/guards/origin.guard';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import {
  PreAuthRateLimiterGuard,
  RateLimiterGuard,
} from '../src/common/rate-limiting/rate-limiter.guard';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { sanitizePinoReq } from '../src/app.module';
import { sanitizeObservabilityRecord } from '../src/common/observability/sentry-envelope';
import {
  decryptOAuthStateCookie,
  encryptOAuthStateCookie,
} from '../src/auth/google-oauth-crypto.helper';

function generateRsaSigningKey(kid: string): {
  kid: string;
  privateKey: KeyObject;
  publicJwk: NodeJsonWebKey;
} {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const exported = publicKey.export({ format: 'jwk' });
  return {
    kid,
    privateKey,
    publicJwk: {
      ...exported,
      alg: 'RS256',
      use: 'sig',
      kid,
    },
  };
}

function signRs256Jwt(
  privateKey: KeyObject,
  kid: string,
  payload: Record<string, unknown>,
  headerOverride?: Record<string, unknown>,
): string {
  const header = headerOverride ?? { alg: 'RS256', typ: 'JWT', kid };
  const headerB64 = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKey).toString('base64url');
  return `${signingInput}.${signature}`;
}

function extractCookieValue(setCookies: string[], cookieName: string): string | null {
  for (const raw of setCookies) {
    const firstPart = raw.split(';')[0] ?? '';
    const eqIdx = firstPart.indexOf('=');
    if (eqIdx <= 0) continue;
    const name = firstPart.slice(0, eqIdx).trim();
    if (name === cookieName) {
      return decodeURIComponent(firstPart.slice(eqIdx + 1));
    }
  }
  return null;
}

function findSetCookieHeader(setCookies: string[], cookieName: string): string | null {
  return (
    setCookies.find((raw) => {
      const firstPart = raw.split(';')[0] ?? '';
      return firstPart.startsWith(`${cookieName}=`);
    }) ?? null
  );
}

function buildCookieHeader(setCookies: string[]): string {
  return setCookies
    .map((raw) => raw.split(';')[0] ?? '')
    .filter((pair) => pair.includes('='))
    .join('; ');
}

function runGuardPipeline(
  app: express.Express,
  guards: CanActivate[],
  handlerMetadata: Map<string, { isPublic?: boolean; roles?: Role[] }>,
): void {
  const filter = new AllExceptionsFilter();
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    const meta = handlerMetadata.get(`${req.method.toUpperCase()} ${req.path}`) ?? {};
    const handlerFn = () => undefined;
    if (meta.isPublic) {
      Reflect.defineMetadata(IS_PUBLIC_KEY, true, handlerFn);
    }
    if (meta.roles) {
      Reflect.defineMetadata(ROLES_KEY, meta.roles, handlerFn);
    }

    class DummyController {}
    const ctx = new ExecutionContextHost([req, res, next], DummyController, handlerFn);
    ctx.setType('http');

    try {
      for (const guard of guards) {
        await guard.canActivate(ctx);
      }
      next();
    } catch (err) {
      filter.catch(err, ctx);
    }
  });
}

describe.skipIf(!isPostgresAvailable)(
  'SPEC-13: Inicio de sesión con Google (PostgreSQL 18 + PKCE + JWKS RS256)',
  () => {
    const jwtSecret = 'spec13-test-jwt-secret-at-least-32-characters-long!';
    const googleClientId = 'spec13-client-id.apps.googleusercontent.com';
    const googleClientSecret = 'spec13-client-secret-value';
    const googleCallbackUrl = 'http://127.0.0.1:3001/api/v1/auth/google/callback';
    const webBaseUrl = 'http://localhost:3000';
    const cookiePrefix = 'upward_english_spec13_';

    const key1 = generateRsaSigningKey('spec13-kid-1');
    const key2 = generateRsaSigningKey('spec13-kid-2');

    let prisma: PrismaService;
    let configService: ConfigService;
    let jwtService: JwtService;
    let mailService: MailService;
    let rateLimiter: RateLimiterService;
    let authService: AuthService;
    let googleOAuthService: GoogleOAuthService;
    let authController: AuthController;
    let studentsService: StudentsService;

    let orgId = '';
    let teacherUserId = '';
    let studentUserId = '';
    let studentId = '';
    let pendingStudentUserId = '';
    let pendingStudentId = '';
    let parentUserId = '';
    let groupId = '';
    let passwordHash = '';

    let mockTokenHandler: (bodyParams: URLSearchParams) => Promise<globalThis.Response>;
    let mockJwksHandler: () => Promise<globalThis.Response>;

    let server: ReturnType<express.Express['listen']>;
    let baseUrl = '';

    async function cleanupTenantData(targetOrgId: string): Promise<void> {
      if (!targetOrgId) return;
      await TenantContext.run({ organizationId: targetOrgId }, async () => {
        await prisma.userOAuthAccount.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.authSession.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.passwordResetToken.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.emailChangeRequest.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.auditLog.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.groupMembership.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.student.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.group.deleteMany({ where: { organization_id: targetOrgId } });
        await prisma.user.deleteMany({ where: { organization_id: targetOrgId } });
      });
      await prisma.organization.deleteMany({ where: { id: targetOrgId } });
    }

    async function startOAuthFlow(nextQuery?: string): Promise<{
      location: URL;
      stateCookie: string;
      rawSetCookies: string[];
      res: globalThis.Response;
    }> {
      const qs = nextQuery !== undefined ? `?next=${encodeURIComponent(nextQuery)}` : '';
      const res = await fetch(`${baseUrl}/api/v1/auth/google${qs}`, { redirect: 'manual' });
      const rawSetCookies = res.headers.getSetCookie();
      const stateCookie = extractCookieValue(rawSetCookies, `${cookiePrefix}oauth_state`) ?? '';
      const locationRaw = res.headers.get('location') ?? '';
      return {
        location: new URL(locationRaw),
        stateCookie,
        rawSetCookies,
        res,
      };
    }

    beforeAll(async () => {
      prisma = new PrismaService();
      await prisma.$connect();

      passwordHash = await argon2.hash('Spec13Pass!2026');

      configService = new ConfigService({
        APP_ENV: 'local',
        WEB_BASE_URL: webBaseUrl,
        COOKIE_PREFIX: cookiePrefix,
        COOKIE_DOMAIN: '',
        JWT_SECRET: jwtSecret,
        GOOGLE_CLIENT_ID: googleClientId,
        GOOGLE_CLIENT_SECRET: googleClientSecret,
        GOOGLE_CALLBACK_URL: googleCallbackUrl,
      });

      jwtService = new JwtService({ secret: jwtSecret });
      mailService = new MailService(configService);
      rateLimiter = new RateLimiterService();
      authService = new AuthService(prisma, configService, jwtService, mailService, rateLimiter);
      googleOAuthService = new GoogleOAuthService(prisma, configService, authService, rateLimiter);
      authController = new AuthController(authService, configService, googleOAuthService);
      studentsService = new StudentsService(prisma, mailService, configService);

      googleOAuthService.setHttpDependencies({
        fetchImpl: async (input, init) => {
          const url = typeof input === 'string' ? input : input.toString();
          if (url === 'https://oauth2.googleapis.com/token') {
            const rawBody = typeof init?.body === 'string' ? init.body : '';
            return mockTokenHandler(new URLSearchParams(rawBody));
          }
          if (url === 'https://www.googleapis.com/oauth2/v3/certs') {
            return mockJwksHandler();
          }
          throw new Error(`Unexpected external fetch URL: ${url}`);
        },
      });

      const app = express();
      app.set('trust proxy', false);
      app.use(cookieParser());
      app.use(express.json());

      const reflector = new Reflector();
      const guards: CanActivate[] = [
        new PreAuthRateLimiterGuard(rateLimiter, configService),
        new OriginGuard(configService, rateLimiter),
        new JwtAuthGuard(reflector, jwtService, configService, prisma, rateLimiter),
        new RolesGuard(reflector, rateLimiter),
        new RateLimiterGuard(rateLimiter),
      ];

      runGuardPipeline(
        app,
        guards,
        new Map([
          ['GET /api/v1/auth/google', { isPublic: true }],
          ['GET /api/v1/auth/google/callback', { isPublic: true }],
          ['POST /api/v1/auth/login', { isPublic: true }],
          ['GET /api/v1/auth/session', {}],
        ]),
      );

      const filter = new AllExceptionsFilter();
      app.get('/api/v1/auth/google', (req, res, next) => {
        try {
          const nextVal = typeof req.query.next === 'string' ? req.query.next : undefined;
          authController.googleStart(nextVal, req, res);
        } catch (err) {
          next(err);
        }
      });
      app.get('/api/v1/auth/google/callback', async (req, res, next) => {
        try {
          const code = typeof req.query.code === 'string' ? req.query.code : undefined;
          const state = typeof req.query.state === 'string' ? req.query.state : undefined;
          const error = typeof req.query.error === 'string' ? req.query.error : undefined;
          await authController.googleCallback(code, state, error, req, res);
        } catch (err) {
          next(err);
        }
      });
      app.post('/api/v1/auth/login', async (req, res, next) => {
        try {
          const email =
            typeof req.body === 'object' && req.body !== null && typeof req.body.email === 'string'
              ? req.body.email
              : '';
          const password =
            typeof req.body === 'object' &&
            req.body !== null &&
            typeof req.body.password === 'string'
              ? req.body.password
              : '';
          const session = await authController.login({ email, password }, req, res);
          res.status(200).json(session);
        } catch (err) {
          next(err);
        }
      });
      app.get('/api/v1/auth/session', async (req, res, next) => {
        try {
          const reqUser = Reflect.get(req, 'user');
          if (
            typeof reqUser !== 'object' ||
            reqUser === null ||
            typeof Reflect.get(reqUser, 'id') !== 'string' ||
            typeof Reflect.get(reqUser, 'organizationId') !== 'string' ||
            typeof Reflect.get(reqUser, 'email') !== 'string' ||
            typeof Reflect.get(reqUser, 'role') !== 'string' ||
            typeof Reflect.get(reqUser, 'sessionId') !== 'string'
          ) {
            res.status(401).json({ statusCode: 401, code: 'AUTH_UNAUTHORIZED', message: 'Unauthorized' });
            return;
          }
          const session = await authService.getSession({
            id: String(Reflect.get(reqUser, 'id')),
            organizationId: String(Reflect.get(reqUser, 'organizationId')),
            email: String(Reflect.get(reqUser, 'email')),
            role: Reflect.get(reqUser, 'role') === Role.teacher ? Role.teacher : Role.student,
            sessionId: String(Reflect.get(reqUser, 'sessionId')),
          });
          res.status(200).json(session);
        } catch (err) {
          next(err);
        }
      });

      app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
        const ctx = new ExecutionContextHost([req, res, next]);
        ctx.setType('http');
        filter.catch(err, ctx);
      });

      server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new Error('Failed to bind test server');
      }
      baseUrl = `http://127.0.0.1:${address.port}`;
    });

    beforeEach(async () => {
      rateLimiter.reset();
      googleOAuthService.resetJwksCacheForTests();
      await cleanupTenantData(orgId);

      orgId = randomUUID();
      teacherUserId = randomUUID();
      studentUserId = randomUUID();
      studentId = randomUUID();
      pendingStudentUserId = randomUUID();
      pendingStudentId = randomUUID();
      parentUserId = randomUUID();
      groupId = randomUUID();

      await prisma.organization.create({
        data: {
          id: orgId,
          name: 'Upward English Spec13 Org',
          slug: `spec13-${orgId.slice(0, 8)}`,
        },
      });

      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.user.createMany({
          data: [
            {
              id: teacherUserId,
              organization_id: orgId,
              name: 'Profesora Spec13',
              email: `teacher-${orgId.slice(0, 6)}@upwardenglish.app`,
              password_hash: passwordHash,
              role: Role.teacher,
            },
            {
              id: studentUserId,
              organization_id: orgId,
              name: 'Alumno Aprobado',
              email: `student-${orgId.slice(0, 6)}@upwardenglish.app`,
              password_hash: passwordHash,
              role: Role.student,
            },
            {
              id: pendingStudentUserId,
              organization_id: orgId,
              name: 'Alumno Pendiente',
              email: `pending-${orgId.slice(0, 6)}@upwardenglish.app`,
              password_hash: passwordHash,
              role: Role.student,
            },
            {
              id: parentUserId,
              organization_id: orgId,
              name: 'Parent Reservado',
              email: `parent-${orgId.slice(0, 6)}@upwardenglish.app`,
              password_hash: passwordHash,
              role: Role.parent,
            },
          ],
        });

        await prisma.group.create({
          data: {
            id: groupId,
            organization_id: orgId,
            name: 'Grupo Spec13',
          },
        });

        await prisma.student.createMany({
          data: [
            {
              id: studentId,
              organization_id: orgId,
              user_id: studentUserId,
              birth_date: new Date('2016-05-01'),
              age_segment: AgeSegment.kids,
              can_switch_interface: false,
              approval_status: ApprovalStatus.approved,
              level: Level.A1,
            },
            {
              id: pendingStudentId,
              organization_id: orgId,
              user_id: pendingStudentUserId,
              birth_date: new Date('2016-06-01'),
              age_segment: AgeSegment.kids,
              can_switch_interface: false,
              approval_status: ApprovalStatus.pending_approval,
              level: null,
            },
          ],
        });

        await prisma.groupMembership.create({
          data: {
            organization_id: orgId,
            group_id: groupId,
            student_id: studentId,
            joined_at: new Date(),
            left_at: null,
          },
        });
      });

      mockJwksHandler = async () =>
        new Response(JSON.stringify({ keys: [key1.publicJwk] }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'public, max-age=3600',
          },
        });

      mockTokenHandler = async () =>
        new Response(JSON.stringify({ error: 'unexpected_call' }), { status: 500 });
    });

    afterAll(async () => {
      await cleanupTenantData(orgId);
      if (server) {
        await new Promise<void>((resolve, reject) =>
          server.close((err) => (err ? reject(err) : resolve())),
        );
      }
      rateLimiter.onModuleDestroy();
      await prisma.$disconnect();
    });

    it('SPEC-13 RF-1: GET /auth/google emite cookie cifrada AES-256-GCM, PKCE S256, state, nonce, prompt=select_account y redirige a OAUTH_PROVIDER_DISABLED si no está configurado', async () => {
      const { res, location, stateCookie, rawSetCookies } = await startOAuthFlow('/progreso?tab=1');
      expect(res.status).toBe(302);
      expect(res.headers.get('cache-control')).toBe('no-store');
      expect(location.origin).toBe('https://accounts.google.com');
      expect(location.pathname).toBe('/o/oauth2/v2/auth');
      expect(location.searchParams.get('client_id')).toBe(googleClientId);
      expect(location.searchParams.get('redirect_uri')).toBe(googleCallbackUrl);
      expect(location.searchParams.get('response_type')).toBe('code');
      expect(location.searchParams.get('scope')).toBe('openid email');
      expect(location.searchParams.get('code_challenge_method')).toBe('S256');
      expect(location.searchParams.get('prompt')).toBe('select_account');

      const setCookieHeader = findSetCookieHeader(rawSetCookies, `${cookiePrefix}oauth_state`) ?? '';
      expect(setCookieHeader).toContain('HttpOnly');
      expect(setCookieHeader).toContain('SameSite=Lax');
      expect(setCookieHeader).toContain('Path=/api/v1/auth/google');
      expect(setCookieHeader).not.toMatch(/\bDomain=/i);

      const decrypted = decryptOAuthStateCookie(stateCookie, jwtSecret);
      expect(decrypted).not.toBeNull();
      expect(decrypted?.next).toBe('/progreso?tab=1');
      expect(decrypted?.state).toBe(location.searchParams.get('state'));
      expect(decrypted?.nonce).toBe(location.searchParams.get('nonce'));
      const expectedChallenge = createHash('sha256')
        .update(decrypted?.codeVerifier ?? '', 'utf8')
        .digest('base64url');
      expect(location.searchParams.get('code_challenge')).toBe(expectedChallenge);

      // Unsafe next values normalize to /inicio
      const unsafeRedirect = await startOAuthFlow('//evil.com');
      const unsafeDecrypted = decryptOAuthStateCookie(unsafeRedirect.stateCookie, jwtSecret);
      expect(unsafeDecrypted?.next).toBe('/inicio');

      // Disabled provider redirects cleanly without 500
      const disabledConfig = new ConfigService({
        APP_ENV: 'local',
        WEB_BASE_URL: webBaseUrl,
        COOKIE_PREFIX: cookiePrefix,
        JWT_SECRET: jwtSecret,
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        GOOGLE_CALLBACK_URL: '',
      });
      const disabledService = new GoogleOAuthService(
        prisma,
        disabledConfig,
        authService,
        rateLimiter,
      );
      const disabledController = new AuthController(authService, disabledConfig, disabledService);
      const disabledApp = express();
      disabledApp.use(cookieParser());
      disabledApp.get('/api/v1/auth/google', (req, res2) =>
        disabledController.googleStart(undefined, req, res2),
      );
      disabledApp.get('/api/v1/auth/google/callback', (req, res2) =>
        disabledController.googleCallback(undefined, undefined, undefined, req, res2),
      );
      const disabledSrv = disabledApp.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => disabledSrv.once('listening', resolve));
      try {
        const addr = disabledSrv.address();
        if (!addr || typeof addr === 'string') throw new Error('bad addr');
        const r1 = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/google`, {
          redirect: 'manual',
        });
        expect(r1.status).toBe(302);
        expect(r1.headers.get('cache-control')).toBe('no-store');
        expect(r1.headers.get('location')).toBe(
          `${webBaseUrl}/login?oauthError=OAUTH_PROVIDER_DISABLED`,
        );

        const r2 = await fetch(`http://127.0.0.1:${addr.port}/api/v1/auth/google/callback`, {
          redirect: 'manual',
        });
        expect(r2.status).toBe(302);
        expect(r2.headers.get('location')).toBe(
          `${webBaseUrl}/login?oauthError=OAUTH_PROVIDER_DISABLED`,
        );
      } finally {
        await new Promise<void>((resolve, reject) =>
          disabledSrv.close((err) => (err ? reject(err) : resolve())),
        );
      }
    });

    it('SPEC-13 RF-2: callback rechaza cancelación, cookie ausente/corrupta/expirada, state discordante, fallo de token y firma/iss/aud/exp/nonce inválidos limpiando cookie', async () => {
      let tokenCallCount = 0;
      mockTokenHandler = async () => {
        tokenCallCount += 1;
        return new Response(JSON.stringify({ error: 'should_not_be_called' }), { status: 500 });
      };

      const start = await startOAuthFlow('/juegos');
      const stateVal = start.location.searchParams.get('state') ?? '';
      const nonceVal = start.location.searchParams.get('nonce') ?? '';
      const cookieHeader = `${cookiePrefix}oauth_state=${encodeURIComponent(start.stateCookie)}`;

      // 1) access_denied -> OAUTH_CANCELLED, zero token calls, clears cookie
      const cancelledRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?error=access_denied&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(cancelledRes.status).toBe(302);
      expect(cancelledRes.headers.get('cache-control')).toBe('no-store');
      expect(cancelledRes.headers.get('referrer-policy')).toBe('no-referrer');
      expect(cancelledRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_CANCELLED&next=%2Fjuegos`,
      );
      expect(tokenCallCount).toBe(0);
      const clearedHdr =
        findSetCookieHeader(cancelledRes.headers.getSetCookie(), `${cookiePrefix}oauth_state`) ??
        '';
      expect(clearedHdr).toContain('Max-Age=0');

      // 2) missing cookie / corrupted cookie / expired cookie / mismatched state / missing code -> OAUTH_FAILED
      const missingCookieRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { redirect: 'manual' },
      );
      expect(missingCookieRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED`,
      );

      const corruptCookieRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: `${cookiePrefix}oauth_state=tampered.cookie.data` }, redirect: 'manual' },
      );
      expect(corruptCookieRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED`,
      );

      const expiredStateCookie = encryptOAuthStateCookie(
        {
          state: stateVal,
          codeVerifier: 'verifier-123',
          nonce: nonceVal,
          next: '/inicio',
          exp: Date.now() - 1000,
        },
        jwtSecret,
      );
      const expiredCookieRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        {
          headers: { Cookie: `${cookiePrefix}oauth_state=${encodeURIComponent(expiredStateCookie)}` },
          redirect: 'manual',
        },
      );
      expect(expiredCookieRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED`,
      );

      const mismatchStateRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=wrong-state-value`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(mismatchStateRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED&next=%2Fjuegos`,
      );

      // 3) Token exchange HTTP failure -> OAUTH_FAILED
      mockTokenHandler = async () => new Response('bad_gateway', { status: 502 });
      const tokenFailRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(tokenFailRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED&next=%2Fjuegos`,
      );

      // 4) Invalid signature / iss / aud / exp / nonce
      const nowSec = Math.floor(Date.now() / 1000);
      const baseClaims = {
        iss: 'https://accounts.google.com',
        aud: googleClientId,
        sub: 'google-sub-rf2',
        email: `teacher-${orgId.slice(0, 6)}@upwardenglish.app`,
        email_verified: true,
        nonce: nonceVal,
        exp: nowSec + 300,
      };
      const badTokens = [
        // Wrong signing key for kid-1
        signRs256Jwt(key2.privateKey, key1.kid, baseClaims),
        // Wrong iss
        signRs256Jwt(key1.privateKey, key1.kid, { ...baseClaims, iss: 'https://evil.example' }),
        // Wrong aud
        signRs256Jwt(key1.privateKey, key1.kid, { ...baseClaims, aud: 'other-client-id' }),
        // Expired > 60s
        signRs256Jwt(key1.privateKey, key1.kid, { ...baseClaims, exp: nowSec - 120 }),
        // Mismatched nonce
        signRs256Jwt(key1.privateKey, key1.kid, { ...baseClaims, nonce: 'wrong-nonce' }),
      ];

      for (const badIdToken of badTokens) {
        mockTokenHandler = async () =>
          new Response(JSON.stringify({ id_token: badIdToken }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        const badRes = await fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
          { headers: { Cookie: cookieHeader }, redirect: 'manual' },
        );
        expect(badRes.headers.get('location')).toBe(
          `${webBaseUrl}/login?oauthError=OAUTH_FAILED&next=%2Fjuegos`,
        );
      }

      // 5) JWKS rotation: unknown kid triggers max 1 refresh, then 60s cooldown prevents storm
      googleOAuthService.resetJwksCacheForTests();
      let jwksFetchCount = 0;
      mockJwksHandler = async () => {
        jwksFetchCount += 1;
        return new Response(
          JSON.stringify({ keys: jwksFetchCount >= 2 ? [key1.publicJwk, key2.publicJwk] : [key1.publicJwk] }),
          { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=3600' } },
        );
      };
      // Warm cache with key1, then verify rotated key2 triggers 1 forced refresh
      const warmToken = signRs256Jwt(key1.privateKey, key1.kid, {
        ...baseClaims,
        email: `teacher-${orgId.slice(0, 6)}@upwardenglish.app`,
      });
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: warmToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const warmRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(warmRes.headers.get('location')).toBe(`${webBaseUrl}/juegos`);
      expect(jwksFetchCount).toBe(1);

      const rotatedToken = signRs256Jwt(key2.privateKey, key2.kid, baseClaims);
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: rotatedToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const rotatedRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(jwksFetchCount).toBe(2);
      expect(rotatedRes.headers.get('location')).toBe(`${webBaseUrl}/juegos`);

      // Second unknown kid within 60s does NOT hit JWKS endpoint again
      const unknownToken = signRs256Jwt(key2.privateKey, 'unknown-kid-3', baseClaims);
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: unknownToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const cooldownRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=abc&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(jwksFetchCount).toBe(2);
      expect(cooldownRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_FAILED&next=%2Fjuegos`,
      );
    });

    it('SPEC-13 RF-3: callback rechaza email_verified falso/ausente (OAUTH_EMAIL_UNVERIFIED) y correo inexistente o rol reservado sin crear User ni Student', async () => {
      const start = await startOAuthFlow();
      const stateVal = start.location.searchParams.get('state') ?? '';
      const nonceVal = start.location.searchParams.get('nonce') ?? '';
      const cookieHeader = `${cookiePrefix}oauth_state=${encodeURIComponent(start.stateCookie)}`;
      const nowSec = Math.floor(Date.now() / 1000);

      // email_verified: false and 'true' (string)
      for (const emailVerified of [false, 'true']) {
        const token = signRs256Jwt(key1.privateKey, key1.kid, {
          iss: 'https://accounts.google.com',
          aud: googleClientId,
          sub: 'sub-unverified',
          email: `teacher-${orgId.slice(0, 6)}@upwardenglish.app`,
          email_verified: emailVerified,
          nonce: nonceVal,
          exp: nowSec + 300,
        });
        mockTokenHandler = async () =>
          new Response(JSON.stringify({ id_token: token }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        const res = await fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=c1&state=${encodeURIComponent(stateVal)}`,
          { headers: { Cookie: cookieHeader }, redirect: 'manual' },
        );
        expect(res.headers.get('location')).toBe(
          `${webBaseUrl}/login?oauthError=OAUTH_EMAIL_UNVERIFIED`,
        );
      }

      // Unknown email and reserved Role.parent -> OAUTH_ACCOUNT_NOT_FOUND without creating User/Student/OAuth
      for (const email of [
        `nobody-${orgId.slice(0, 6)}@upwardenglish.app`,
        `parent-${orgId.slice(0, 6)}@upwardenglish.app`,
      ]) {
        const token = signRs256Jwt(key1.privateKey, key1.kid, {
          iss: 'https://accounts.google.com',
          aud: googleClientId,
          sub: `sub-${email}`,
          email,
          email_verified: true,
          nonce: nonceVal,
          exp: nowSec + 300,
        });
        mockTokenHandler = async () =>
          new Response(JSON.stringify({ id_token: token }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        const res = await fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=c2&state=${encodeURIComponent(stateVal)}`,
          { headers: { Cookie: cookieHeader }, redirect: 'manual' },
        );
        expect(res.headers.get('location')).toBe(
          `${webBaseUrl}/login?oauthError=OAUTH_ACCOUNT_NOT_FOUND`,
        );
      }

      await TenantContext.run({ organizationId: orgId }, async () => {
        const usersCount = await prisma.user.count({ where: { organization_id: orgId } });
        const oauthCount = await prisma.userOAuthAccount.count({ where: { organization_id: orgId } });
        const sessionCount = await prisma.authSession.count({ where: { organization_id: orgId } });
        expect(usersCount).toBe(4);
        expect(oauthCount).toBe(0);
        expect(sessionCount).toBe(0);
      });
    });

    it('SPEC-13 RF-4: callback vincula UserOAuthAccount idempotentemente para teacher y student approved, crea AuthSession y emite cookies estándar sin guardar tokens de Google', async () => {
      // Teacher flow (concurrent callbacks to test idempotency)
      const startTeacher = await startOAuthFlow('/actividades');
      const tState = startTeacher.location.searchParams.get('state') ?? '';
      const tNonce = startTeacher.location.searchParams.get('nonce') ?? '';
      const tCookie = `${cookiePrefix}oauth_state=${encodeURIComponent(startTeacher.stateCookie)}`;
      const nowSec = Math.floor(Date.now() / 1000);
      const teacherEmail = `TEACHER-${orgId.slice(0, 6)}@UPWARDENGLISH.APP`;

      const teacherIdToken = signRs256Jwt(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: googleClientId,
        sub: 'google-teacher-sub-1',
        email: teacherEmail,
        email_verified: true,
        nonce: tNonce,
        exp: nowSec + 300,
      });

      mockTokenHandler = async (params) => {
        const decrypted = decryptOAuthStateCookie(startTeacher.stateCookie, jwtSecret);
        expect(params.get('code_verifier')).toBe(decrypted?.codeVerifier);
        expect(params.get('redirect_uri')).toBe(googleCallbackUrl);
        return new Response(
          JSON.stringify({
            access_token: 'google-access-token-should-never-be-stored',
            refresh_token: 'google-refresh-token-should-never-be-stored',
            id_token: teacherIdToken,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      };

      const [tRes1, tRes2] = await Promise.all([
        fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=code-t1&state=${encodeURIComponent(tState)}`,
          { headers: { Cookie: tCookie }, redirect: 'manual' },
        ),
        fetch(
          `${baseUrl}/api/v1/auth/google/callback?code=code-t2&state=${encodeURIComponent(tState)}`,
          { headers: { Cookie: tCookie }, redirect: 'manual' },
        ),
      ]);

      expect(tRes1.status).toBe(302);
      expect(tRes1.headers.get('location')).toBe(`${webBaseUrl}/actividades`);
      expect(tRes2.status).toBe(302);
      expect(tRes2.headers.get('location')).toBe(`${webBaseUrl}/actividades`);

      const tSetCookies = tRes1.headers.getSetCookie();
      expect(findSetCookieHeader(tSetCookies, `${cookiePrefix}access_token`)).toContain('HttpOnly');
      expect(findSetCookieHeader(tSetCookies, `${cookiePrefix}refresh_token`)).toContain(
        'Path=/api/v1/auth',
      );
      expect(extractCookieValue(tSetCookies, `${cookiePrefix}session_hint`)).toBe('1');

      // Validate cookies work on GET /api/v1/auth/session
      const sessionRes = await fetch(`${baseUrl}/api/v1/auth/session`, {
        headers: { Cookie: buildCookieHeader(tSetCookies) },
      });
      expect(sessionRes.status).toBe(200);
      const sessionJson: unknown = await sessionRes.json();
      expect(sessionJson).toMatchObject({
        user: { id: teacherUserId, role: Role.teacher, name: 'Profesora Spec13' },
        student: null,
      });

      // Student approved flow (90d session)
      const startStudent = await startOAuthFlow();
      const sState = startStudent.location.searchParams.get('state') ?? '';
      const sNonce = startStudent.location.searchParams.get('nonce') ?? '';
      const sCookie = `${cookiePrefix}oauth_state=${encodeURIComponent(startStudent.stateCookie)}`;
      const studentIdToken = signRs256Jwt(key1.privateKey, key1.kid, {
        iss: 'accounts.google.com',
        aud: googleClientId,
        sub: 'google-student-sub-1',
        email: `student-${orgId.slice(0, 6)}@upwardenglish.app`,
        email_verified: true,
        nonce: sNonce,
        exp: nowSec + 300,
      });
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: studentIdToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const sRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=code-s1&state=${encodeURIComponent(sState)}`,
        { headers: { Cookie: sCookie }, redirect: 'manual' },
      );
      expect(sRes.status).toBe(302);
      expect(sRes.headers.get('location')).toBe(`${webBaseUrl}/inicio`);

      await TenantContext.run({ organizationId: orgId }, async () => {
        const links = await prisma.userOAuthAccount.findMany({
          where: { organization_id: orgId },
        });
        expect(links).toHaveLength(2);

        const teacherSession = await prisma.authSession.findFirst({
          where: { organization_id: orgId, user_id: teacherUserId },
        });
        const studentSession = await prisma.authSession.findFirst({
          where: { organization_id: orgId, user_id: studentUserId },
        });
        expect(teacherSession).not.toBeNull();
        expect(studentSession).not.toBeNull();
        const teacherDays =
          ((teacherSession?.expires_at.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000);
        const studentDays =
          ((studentSession?.expires_at.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000);
        expect(teacherDays).toBeGreaterThan(28);
        expect(teacherDays).toBeLessThanOrEqual(31);
        expect(studentDays).toBeGreaterThan(88);
        expect(studentDays).toBeLessThanOrEqual(91);

        const teacherUser = await prisma.user.findFirst({
          where: { id: teacherUserId, organization_id: orgId },
        });
        expect(teacherUser?.password_hash).toBe(passwordHash);
        expect(teacherUser?.name).toBe('Profesora Spec13');
      });
    });

    it('SPEC-13 RF-5: callback respeta locked_until activo (AUTH_ACCOUNT_LOCKED), limpia bloqueo vencido, rechaza pending_approval y bloquea OAUTH_ACCOUNT_CONFLICT', async () => {
      const start = await startOAuthFlow();
      const stateVal = start.location.searchParams.get('state') ?? '';
      const nonceVal = start.location.searchParams.get('nonce') ?? '';
      const cookieHeader = `${cookiePrefix}oauth_state=${encodeURIComponent(start.stateCookie)}`;
      const nowSec = Math.floor(Date.now() / 1000);

      // 1) Locked pending student -> AUTH_ACCOUNT_LOCKED precedes ACCOUNT_PENDING_APPROVAL
      const lockedUntilFuture = new Date(Date.now() + 10 * 60 * 1000);
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.user.update({
          where: { id: pendingStudentUserId, organization_id: orgId },
          data: { failed_login_count: 10, locked_until: lockedUntilFuture },
        });
      });

      const pendingToken = signRs256Jwt(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: googleClientId,
        sub: 'google-pending-sub',
        email: `pending-${orgId.slice(0, 6)}@upwardenglish.app`,
        email_verified: true,
        nonce: nonceVal,
        exp: nowSec + 300,
      });
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: pendingToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      const lockedRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=c-lock&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(lockedRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=AUTH_ACCOUNT_LOCKED`,
      );

      // 2) Expired lock is cleared; pending student then receives ACCOUNT_PENDING_APPROVAL without linking
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.user.update({
          where: { id: pendingStudentUserId, organization_id: orgId },
          data: { failed_login_count: 10, locked_until: new Date(Date.now() - 60_000) },
        });
      });
      const pendingRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=c-pend&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(pendingRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=ACCOUNT_PENDING_APPROVAL`,
      );

      await TenantContext.run({ organizationId: orgId }, async () => {
        const updatedPending = await prisma.user.findFirst({
          where: { id: pendingStudentUserId, organization_id: orgId },
        });
        expect(updatedPending?.failed_login_count).toBe(0);
        expect(updatedPending?.locked_until).toBeNull();
        const link = await prisma.userOAuthAccount.findFirst({
          where: { organization_id: orgId, user_id: pendingStudentUserId },
        });
        expect(link).toBeNull();

        // 3) Conflict: student already linked to sub-A tries sub-B
        await prisma.userOAuthAccount.create({
          data: {
            organization_id: orgId,
            user_id: studentUserId,
            provider: OAuthProvider.google,
            provider_account_id: 'google-existing-sub-A',
          },
        });
      });

      const conflictToken = signRs256Jwt(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: googleClientId,
        sub: 'google-other-sub-B',
        email: `student-${orgId.slice(0, 6)}@upwardenglish.app`,
        email_verified: true,
        nonce: nonceVal,
        exp: nowSec + 300,
      });
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: conflictToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });

      const conflictRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=c-conf&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(conflictRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_ACCOUNT_CONFLICT`,
      );
    });

    it('SPEC-13 RF-6: cambio de correo por OTP y cambio administrativo docente eliminan UserOAuthAccount en la misma transacción e impiden acceso con el Google previo', async () => {
      const originalSub = 'google-student-sub-rf6';
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.userOAuthAccount.create({
          data: {
            organization_id: orgId,
            user_id: studentUserId,
            provider: OAuthProvider.google,
            provider_account_id: originalSub,
          },
        });
      });

      // 1) Admin email change by teacher removes link atomically
      const adminNewEmail = `student-admin-new-${orgId.slice(0, 6)}@upwardenglish.app`;
      await TenantContext.run({ organizationId: orgId }, async () => {
        await studentsService.changeStudentEmail(orgId, teacherUserId, studentId, adminNewEmail);
        const linkAfterAdmin = await prisma.userOAuthAccount.findFirst({
          where: { organization_id: orgId, user_id: studentUserId },
        });
        expect(linkAfterAdmin).toBeNull();
      });

      // Old Google account can no longer sign in
      const start = await startOAuthFlow();
      const stateVal = start.location.searchParams.get('state') ?? '';
      const nonceVal = start.location.searchParams.get('nonce') ?? '';
      const cookieHeader = `${cookiePrefix}oauth_state=${encodeURIComponent(start.stateCookie)}`;
      const nowSec = Math.floor(Date.now() / 1000);

      const oldGoogleToken = signRs256Jwt(key1.privateKey, key1.kid, {
        iss: 'https://accounts.google.com',
        aud: googleClientId,
        sub: originalSub,
        email: `student-${orgId.slice(0, 6)}@upwardenglish.app`,
        email_verified: true,
        nonce: nonceVal,
        exp: nowSec + 300,
      });
      mockTokenHandler = async () =>
        new Response(JSON.stringify({ id_token: oldGoogleToken }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const deniedOldRes = await fetch(
        `${baseUrl}/api/v1/auth/google/callback?code=c-old&state=${encodeURIComponent(stateVal)}`,
        { headers: { Cookie: cookieHeader }, redirect: 'manual' },
      );
      expect(deniedOldRes.headers.get('location')).toBe(
        `${webBaseUrl}/login?oauthError=OAUTH_ACCOUNT_NOT_FOUND`,
      );

      // Link new Google sub matching adminNewEmail, then test OTP email change
      const secondSub = 'google-student-sub-rf6-v2';
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.userOAuthAccount.create({
          data: {
            organization_id: orgId,
            user_id: studentUserId,
            provider: OAuthProvider.google,
            provider_account_id: secondSub,
          },
        });
      });

      const otpNewEmail = `student-otp-new-${orgId.slice(0, 6)}@upwardenglish.app`;
      let capturedOtp = '';
      const originalSendMail = mailService.sendMail.bind(mailService);
      mailService.sendMail = async (opts) => {
        if (opts.template === 'email-change-otp' && typeof opts.variables.otp === 'string') {
          capturedOtp = opts.variables.otp;
        }
        return originalSendMail(opts);
      };

      try {
        const currentUser = {
          id: studentUserId,
          email: adminNewEmail,
          role: Role.student,
          organizationId: orgId,
          sessionId: randomUUID(),
        };
        await TenantContext.run({ organizationId: orgId }, async () => {
          await authService.requestEmailChange(
            { newEmail: otpNewEmail, password: 'Spec13Pass!2026' },
            currentUser,
          );
          expect(capturedOtp).toMatch(/^\d{6}$/);
          await authService.confirmEmailChange({ otp: capturedOtp }, currentUser);

          const linkAfterOtp = await prisma.userOAuthAccount.findFirst({
            where: { organization_id: orgId, user_id: studentUserId },
          });
          expect(linkAfterOtp).toBeNull();
        });
      } finally {
        mailService.sendMail = originalSendMail;
      }

      // 3) Password reset keeps an existing Google link intact (email did not change)
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.userOAuthAccount.create({
          data: {
            organization_id: orgId,
            user_id: studentUserId,
            provider: OAuthProvider.google,
            provider_account_id: 'google-student-sub-rf6-v3',
          },
        });
        await authService.forgotPassword({ email: otpNewEmail }, '127.0.0.1');
        const linkCheck = await prisma.userOAuthAccount.findFirst({
          where: { organization_id: orgId, user_id: studentUserId },
        });
        expect(linkCheck?.provider_account_id).toBe('google-student-sub-rf6-v3');
      });
    });

    it('SPEC-13 RF-7: borrado en cascada y rechazo de estudiante eliminan UserOAuthAccount sin dejar huérfanos y el login clásico sigue intacto', async () => {
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.userOAuthAccount.createMany({
          data: [
            {
              organization_id: orgId,
              user_id: studentUserId,
              provider: OAuthProvider.google,
              provider_account_id: 'sub-cascade-1',
            },
            {
              organization_id: orgId,
              user_id: pendingStudentUserId,
              provider: OAuthProvider.google,
              provider_account_id: 'sub-reject-1',
            },
          ],
        });

        await studentsService.deleteStudentCascade(orgId, studentId);
        await studentsService.rejectStudent(orgId, pendingStudentId);

        const remainingOAuth = await prisma.userOAuthAccount.findMany({
          where: { organization_id: orgId },
        });
        expect(remainingOAuth).toHaveLength(0);
      });

      // Classic email + password login for teacher remains completely intact
      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: webBaseUrl,
        },
        body: JSON.stringify({
          email: `teacher-${orgId.slice(0, 6)}@upwardenglish.app`,
          password: 'Spec13Pass!2026',
        }),
      });
      expect(loginRes.status).toBe(200);
      const loginJson: unknown = await loginRes.json();
      expect(loginJson).toMatchObject({ user: { id: teacherUserId, role: Role.teacher } });
    });

    it('SPEC-13 RF-8: cubeta NAT escolar permite ráfaga de aula sin 429 prematuro y aplica 429 + Retry-After en abuso', async () => {
      // 35 students behind one classroom NAT IP hit start + callback (70 requests > 30/min standard anon limit)
      for (let i = 0; i < 35; i += 1) {
        const startRes = await fetch(`${baseUrl}/api/v1/auth/google`, { redirect: 'manual' });
        expect(startRes.status).toBe(302);
        const cbRes = await fetch(`${baseUrl}/api/v1/auth/google/callback?error=access_denied`, {
          redirect: 'manual',
        });
        expect(cbRes.status).toBe(302);
      }

      // 25 more start requests reach 60 total in 15 min -> 61st hits 429 RATE_LIMITED + Retry-After
      for (let i = 35; i < 60; i += 1) {
        const okRes = await fetch(`${baseUrl}/api/v1/auth/google`, { redirect: 'manual' });
        expect(okRes.status).toBe(302);
      }

      const abuseRes = await fetch(`${baseUrl}/api/v1/auth/google`, { redirect: 'manual' });
      expect(abuseRes.status).toBe(429);
      const retryAfter = Number.parseInt(abuseRes.headers.get('retry-after') ?? '0', 10);
      expect(retryAfter).toBeGreaterThan(0);
      const abuseBody: unknown = await abuseRes.json();
      expect(abuseBody).toMatchObject({ statusCode: 429, code: 'RATE_LIMITED' });
    });

    it('SPEC-13 RF-10: cero PII/tokens en logs/Sentry y artefactos .env.example + render.yaml documentan GOOGLE_* sin secretos', () => {
      const sanitizedReq = sanitizePinoReq({
        url: '/api/v1/auth/google/callback?code=secret-auth-code&state=secret-state',
        originalUrl: '/api/v1/auth/google/callback?code=secret-auth-code&state=secret-state',
        query: { code: 'secret-auth-code', state: 'secret-state' },
      });
      expect(sanitizedReq.url).toBe('/api/v1/auth/google/callback');
      expect(sanitizedReq.originalUrl).toBe('/api/v1/auth/google/callback');
      expect(sanitizedReq.query).toEqual({});

      const sanitizedExtra = sanitizeObservabilityRecord({
        code_verifier: 'pkce-verifier',
        oauth_state: 'encrypted-state',
        nonce: 'nonce-123',
        provider_account_id: 'sub-123',
        id_token: 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
        email: 'alumno@upwardenglish.app',
        safeCode: 'OAUTH_FAILED',
      });
      expect(sanitizedExtra).toEqual({ safeCode: 'OAUTH_FAILED' });

      const envExample = fs.readFileSync(path.resolve(__dirname, '../../../.env.example'), 'utf8');
      expect(envExample).toContain('GOOGLE_CLIENT_ID=');
      expect(envExample).toContain('GOOGLE_CLIENT_SECRET=');
      expect(envExample).toContain('GOOGLE_CALLBACK_URL=');
      expect(envExample).toContain('GOOGLE_OAUTH_ENABLED=false');
      expect(envExample).not.toMatch(/GOOGLE_CLIENT_SECRET=\S+/);

      const renderYaml = fs.readFileSync(path.resolve(__dirname, '../../../render.yaml'), 'utf8');
      expect(renderYaml).toContain('key: GOOGLE_CLIENT_ID');
      expect(renderYaml).toContain('key: GOOGLE_CLIENT_SECRET');
      expect(renderYaml).toContain('key: GOOGLE_CALLBACK_URL');
    });
  },
);
