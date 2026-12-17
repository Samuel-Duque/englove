import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID, type JsonWebKey as NodeJsonWebKey } from 'node:crypto';
import type { Request, Response } from 'express';
import {
  AgeSegment,
  ApprovalStatus,
  OAuthProvider,
  Role,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { TenantContext } from '../common/tenant/tenant.context';
import { hashSha256, normalizeEmail } from '../common/utils/identity.utils';
import { AuthService } from './auth.service';
import { generateSignedRefreshSecret } from './auth-cookies.helper';
import {
  constantTimeEqual,
  decryptOAuthStateCookie,
  encryptOAuthStateCookie,
  extractRsaJwkEntry,
  generatePkceAndState,
  parseCacheControlMaxAgeSeconds,
  sanitizeOAuthNext,
  verifyGoogleIdTokenSignatureAndClaims,
} from './google-oauth-crypto.helper';

const DEFAULT_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const DEFAULT_JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const OAUTH_STATE_MAX_AGE_MS = 10 * 60 * 1000;
const JWKS_UNKNOWN_KID_COOLDOWN_MS = 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPrismaUniqueConstraintError(err: unknown): boolean {
  return isRecord(err) && err.code === 'P2002';
}

export interface GoogleOAuthHttpDependencies {
  fetchImpl?: typeof globalThis.fetch;
  tokenEndpoint?: string;
  jwksEndpoint?: string;
}

@Injectable()
export class GoogleOAuthService {
  private readonly cookiePrefix: string;
  private readonly jwtSecret: string;
  private readonly webBaseUrl: string;
  private readonly appEnv: string;
  private readonly googleClientId: string;
  private readonly googleClientSecret: string;
  private readonly googleCallbackUrl: string;

  private fetchImpl: typeof globalThis.fetch = globalThis.fetch;
  private tokenEndpoint = DEFAULT_TOKEN_ENDPOINT;
  private jwksEndpoint = DEFAULT_JWKS_ENDPOINT;

  private jwksKeysByKid = new Map<string, NodeJsonWebKey>();
  private jwksExpiresAtMs = 0;
  private lastForcedJwksRefreshAtMs = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly authService: AuthService,
    private readonly rateLimiterService: RateLimiterService,
  ) {
    this.cookiePrefix = this.configService.get<string>('COOKIE_PREFIX', 'upward_english_');
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }
    this.webBaseUrl = this.configService
      .get<string>('WEB_BASE_URL', 'http://localhost:3000')
      .replace(/\/+$/, '');
    this.appEnv = this.configService.get<string>('APP_ENV', 'local');
    this.googleClientId = (this.configService.get<string>('GOOGLE_CLIENT_ID', '') ?? '').trim();
    this.googleClientSecret = (
      this.configService.get<string>('GOOGLE_CLIENT_SECRET', '') ?? ''
    ).trim();
    this.googleCallbackUrl = (
      this.configService.get<string>('GOOGLE_CALLBACK_URL', '') ?? ''
    ).trim();
  }

  setHttpDependencies(deps: GoogleOAuthHttpDependencies): void {
    if (deps.fetchImpl) {
      this.fetchImpl = deps.fetchImpl;
    }
    if (deps.tokenEndpoint) {
      this.tokenEndpoint = deps.tokenEndpoint;
    }
    if (deps.jwksEndpoint) {
      this.jwksEndpoint = deps.jwksEndpoint;
    }
  }

  resetJwksCacheForTests(): void {
    this.jwksKeysByKid.clear();
    this.jwksExpiresAtMs = 0;
    this.lastForcedJwksRefreshAtMs = 0;
  }

  isConfigured(): boolean {
    return (
      this.googleClientId.length > 0 &&
      this.googleClientSecret.length > 0 &&
      this.googleCallbackUrl.length > 0
    );
  }

  private isCookieSecure(): boolean {
    return this.appEnv !== 'local' || this.webBaseUrl.startsWith('https://');
  }

  private getStateCookieName(): string {
    return `${this.cookiePrefix}oauth_state`;
  }

  private clearOAuthStateCookie(res: Response): void {
    res.cookie(this.getStateCookieName(), '', {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/v1/auth/google',
      maxAge: 0,
      expires: new Date(0),
      secure: this.isCookieSecure(),
    });
  }

  private redirectLoginError(res: Response, code: string, safeNext?: string): void {
    this.clearOAuthStateCookie(res);
    const target = new URL(`${this.webBaseUrl}/login`);
    target.searchParams.set('oauthError', code);
    if (safeNext && safeNext !== '/inicio') {
      target.searchParams.set('next', safeNext);
    }
    res.redirect(302, target.toString());
  }

  startLogin(nextQuery: string | undefined, ip: string, res: Response): void {
    this.rateLimiterService.check(`oauth:google:start:ip:${ip}`, 60, 15 * 60 * 1000);
    res.setHeader('Cache-Control', 'no-store');

    if (!this.isConfigured()) {
      res.redirect(302, `${this.webBaseUrl}/login?oauthError=OAUTH_PROVIDER_DISABLED`);
      return;
    }

    const { state, nonce, codeVerifier, codeChallenge } = generatePkceAndState();
    const safeNext = sanitizeOAuthNext(nextQuery);
    const encryptedCookie = encryptOAuthStateCookie(
      {
        state,
        codeVerifier,
        nonce,
        next: safeNext,
        exp: Date.now() + OAUTH_STATE_MAX_AGE_MS,
      },
      this.jwtSecret,
    );

    res.cookie(this.getStateCookieName(), encryptedCookie, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/api/v1/auth/google',
      maxAge: OAUTH_STATE_MAX_AGE_MS,
      secure: this.isCookieSecure(),
    });

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', this.googleClientId);
    authUrl.searchParams.set('redirect_uri', this.googleCallbackUrl);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', 'openid email');
    authUrl.searchParams.set('code_challenge', codeChallenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);
    authUrl.searchParams.set('prompt', 'select_account');

    res.redirect(302, authUrl.toString());
  }

  private async refreshJwksCache(): Promise<void> {
    const response = await this.fetchImpl(this.jwksEndpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      throw new Error(`JWKS_FETCH_FAILED_${response.status}`);
    }

    const body: unknown = await response.json();
    if (!isRecord(body) || !Array.isArray(body.keys)) {
      throw new Error('JWKS_PAYLOAD_INVALID');
    }

    const nextKeys = new Map<string, NodeJsonWebKey>();
    for (const rawKey of body.keys) {
      const entry = extractRsaJwkEntry(rawKey);
      if (entry) {
        nextKeys.set(entry.kid, entry.jwk);
      }
    }

    if (nextKeys.size === 0) {
      throw new Error('JWKS_EMPTY');
    }

    const cacheControl =
      typeof response.headers?.get === 'function' ? response.headers.get('cache-control') : null;
    const maxAgeSec = parseCacheControlMaxAgeSeconds(cacheControl);

    this.jwksKeysByKid = nextKeys;
    this.jwksExpiresAtMs = Date.now() + maxAgeSec * 1000;
  }

  private async getJwkByKid(kid: string): Promise<NodeJsonWebKey | null> {
    const now = Date.now();
    if (this.jwksKeysByKid.size === 0 || now >= this.jwksExpiresAtMs) {
      try {
        await this.refreshJwksCache();
      } catch {
        return null;
      }
    }

    const existing = this.jwksKeysByKid.get(kid);
    if (existing) {
      return existing;
    }

    if (Date.now() - this.lastForcedJwksRefreshAtMs >= JWKS_UNKNOWN_KID_COOLDOWN_MS) {
      this.lastForcedJwksRefreshAtMs = Date.now();
      try {
        await this.refreshJwksCache();
      } catch {
        return null;
      }
      return this.jwksKeysByKid.get(kid) ?? null;
    }

    return null;
  }

  private async exchangeAuthorizationCodeForIdToken(
    code: string,
    codeVerifier: string,
  ): Promise<string | null> {
    const form = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: this.googleClientId,
      client_secret: this.googleClientSecret,
      redirect_uri: this.googleCallbackUrl,
      code_verifier: codeVerifier,
    });

    try {
      const response = await this.fetchImpl(this.tokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        return null;
      }

      const payload: unknown = await response.json();
      if (!isRecord(payload) || typeof payload.id_token !== 'string') {
        return null;
      }

      const idToken = payload.id_token.trim();
      return idToken.length > 0 ? idToken : null;
    } catch {
      return null;
    }
  }

  async handleCallback(
    query: { code?: string; state?: string; error?: string },
    req: Request,
    res: Response,
  ): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (!this.isConfigured()) {
      this.redirectLoginError(res, 'OAUTH_PROVIDER_DISABLED');
      return;
    }

    const rawStateCookie = req.cookies?.[this.getStateCookieName()];
    this.clearOAuthStateCookie(res);
    const decryptedState = decryptOAuthStateCookie(
      typeof rawStateCookie === 'string' ? rawStateCookie : undefined,
      this.jwtSecret,
    );
    const safeNext = decryptedState?.next;

    if (query.error === 'access_denied') {
      this.redirectLoginError(res, 'OAUTH_CANCELLED', safeNext);
      return;
    }

    if (typeof query.error === 'string' && query.error.trim().length > 0) {
      this.redirectLoginError(res, 'OAUTH_FAILED', safeNext);
      return;
    }

    if (
      !decryptedState ||
      decryptedState.exp <= Date.now() ||
      typeof query.state !== 'string' ||
      !constantTimeEqual(query.state, decryptedState.state) ||
      typeof query.code !== 'string' ||
      query.code.trim().length === 0
    ) {
      this.redirectLoginError(res, 'OAUTH_FAILED', safeNext);
      return;
    }

    const idToken = await this.exchangeAuthorizationCodeForIdToken(
      query.code.trim(),
      decryptedState.codeVerifier,
    );
    if (!idToken) {
      this.redirectLoginError(res, 'OAUTH_FAILED', safeNext);
      return;
    }

    const verifiedToken = await verifyGoogleIdTokenSignatureAndClaims({
      idToken,
      expectedAudience: this.googleClientId,
      expectedNonce: decryptedState.nonce,
      getJwkByKid: (kid) => this.getJwkByKid(kid),
    });
    if (!verifiedToken) {
      this.redirectLoginError(res, 'OAUTH_FAILED', safeNext);
      return;
    }

    if (
      verifiedToken.email_verified !== true ||
      typeof verifiedToken.email !== 'string' ||
      verifiedToken.email.trim().length === 0
    ) {
      this.redirectLoginError(res, 'OAUTH_EMAIL_UNVERIFIED', safeNext);
      return;
    }

    const normalizedEmail = normalizeEmail(verifiedToken.email);

    // guardrails-ignore G-A06: resolución de identidad OAuth en callback público para identificar tenant (SPEC-13 §8)
    const existingLink = await TenantContext.runBypass(() =>
      this.prisma.userOAuthAccount.findFirst({
        where: {
          provider: OAuthProvider.google,
          provider_account_id: verifiedToken.sub,
        },
        include: { user: true },
      }),
    );

    const resolvedUser =
      existingLink?.user ??
      // guardrails-ignore G-A06: búsqueda de usuario por correo verificado para identificar tenant en OAuth público (SPEC-13 §8)
      (await TenantContext.runBypass(() =>
        this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
      ));

    if (
      !resolvedUser ||
      (resolvedUser.role !== Role.teacher && resolvedUser.role !== Role.student)
    ) {
      this.redirectLoginError(res, 'OAUTH_ACCOUNT_NOT_FOUND', safeNext);
      return;
    }

    const outcome = await TenantContext.run(
      { organizationId: resolvedUser.organization_id },
      async () => {
        if (!existingLink) {
          const existingForUser = await this.prisma.userOAuthAccount.findFirst({
            where: {
              organization_id: resolvedUser.organization_id,
              user_id: resolvedUser.id,
              provider: OAuthProvider.google,
            },
          });
          if (
            existingForUser &&
            existingForUser.provider_account_id !== verifiedToken.sub
          ) {
            return { ok: false as const, code: 'OAUTH_ACCOUNT_CONFLICT' };
          }
        }

        const now = new Date();
        if (resolvedUser.locked_until && resolvedUser.locked_until > now) {
          return { ok: false as const, code: 'AUTH_ACCOUNT_LOCKED' };
        }

        let clearedExpiredLock = false;
        if (resolvedUser.locked_until && resolvedUser.locked_until <= now) {
          await this.prisma.user.update({
            where: { id: resolvedUser.id, organization_id: resolvedUser.organization_id },
            data: { failed_login_count: 0, locked_until: null },
          });
          clearedExpiredLock = true;
        }

        let student: {
          id: string;
          age_segment: AgeSegment;
          approval_status: ApprovalStatus;
        } | null = null;

        if (resolvedUser.role === Role.student) {
          student = await this.prisma.student.findFirst({
            where: {
              user_id: resolvedUser.id,
              organization_id: resolvedUser.organization_id,
            },
            select: {
              id: true,
              age_segment: true,
              approval_status: true,
            },
          });

          if (!student || student.approval_status !== ApprovalStatus.approved) {
            return { ok: false as const, code: 'ACCOUNT_PENDING_APPROVAL' };
          }
        }

        if (!existingLink) {
          try {
            await this.prisma.userOAuthAccount.create({
              data: {
                organization_id: resolvedUser.organization_id,
                user_id: resolvedUser.id,
                provider: OAuthProvider.google,
                provider_account_id: verifiedToken.sub,
              },
            });
          } catch (err: unknown) {
            if (!isPrismaUniqueConstraintError(err)) {
              throw err;
            }
            const racedLink = await this.prisma.userOAuthAccount.findFirst({
              where: {
                organization_id: resolvedUser.organization_id,
                user_id: resolvedUser.id,
                provider: OAuthProvider.google,
              },
            });
            if (!racedLink || racedLink.provider_account_id !== verifiedToken.sub) {
              return { ok: false as const, code: 'OAUTH_ACCOUNT_CONFLICT' };
            }
          }
        }

        if (
          !clearedExpiredLock &&
          (resolvedUser.failed_login_count > 0 || resolvedUser.locked_until !== null)
        ) {
          await this.prisma.user.update({
            where: { id: resolvedUser.id, organization_id: resolvedUser.organization_id },
            data: { failed_login_count: 0, locked_until: null },
          });
        }

        const sessionDays = resolvedUser.role === Role.teacher ? 30 : 90;
        const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000);
        const sessionId = randomUUID();
        const secret = generateSignedRefreshSecret(this.jwtSecret, sessionId);
        const secretHash = hashSha256(secret);

        const session = await this.prisma.authSession.create({
          data: {
            id: sessionId,
            organization_id: resolvedUser.organization_id,
            user_id: resolvedUser.id,
            refresh_token_hash: secretHash,
            expires_at: expiresAt,
          },
        });

        this.authService.setSessionCookies(res, resolvedUser, student, session, secret);
        return { ok: true as const };
      },
    );

    if (!outcome.ok) {
      this.redirectLoginError(res, outcome.code, safeNext);
      return;
    }

    res.redirect(302, `${this.webBaseUrl}${decryptedState.next}`);
  }
}
