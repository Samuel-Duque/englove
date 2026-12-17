import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import {
  AgeSegment,
  ApprovalStatus,
  Level,
  MessageResponse,
  Role,
  SessionView,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { TenantContext } from '../common/tenant/tenant.context';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import {
  EmailChangeConfirmDto,
  EmailChangeDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  SignupDto,
} from './dto/auth.dto';
import {
  hashSha256,
  normalizeEmail,
  validateCivilBirthDate,
  validatePasswordPolicy,
} from '../common/utils/identity.utils';
import {
  CookieConfigContext,
  clearAuthSessionCookies,
  generateSignedRefreshSecret,
  hashPasswordWithArgonSemaphore,
  recordRotatedSessionHashEntry,
  reissueAuthAccessTokenCookie,
  setAuthSessionCookies,
  verifyPasswordWithArgonSemaphore,
  verifySignedRefreshSecretHmac,
} from './auth-cookies.helper';
import { AuthRecoveryService } from './auth-recovery.service';

@Injectable()
export class AuthService {
  private readonly cookiePrefix: string;
  private readonly cookieDomain: string;
  private readonly jwtSecret: string;
  private readonly webBaseUrl: string;
  private readonly appEnv: string;
  // Registro acotado en memoria de hashes rotados por sesión para acreditar replays (C-01)
  private readonly rotatedSessionHashesBySid = new Map<string, Set<string>>();
  private readonly recoveryService: AuthRecoveryService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly mailService: MailService,
    private readonly rateLimiterService: RateLimiterService,
    @Optional() recoveryService?: AuthRecoveryService,
  ) {
    this.cookiePrefix = this.configService.get<string>('COOKIE_PREFIX', 'upward_english_');
    this.cookieDomain = this.configService.get<string>('COOKIE_DOMAIN', '');
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }
    this.webBaseUrl = this.configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');
    this.appEnv = this.configService.get<string>('APP_ENV', 'local');
    this.recoveryService =
      recoveryService ??
      new AuthRecoveryService(prisma, configService, mailService, rateLimiterService);
  }

  private getCookieContext(): CookieConfigContext {
    return {
      cookiePrefix: this.cookiePrefix,
      cookieDomain: this.cookieDomain,
      jwtSecret: this.jwtSecret,
      isCookieSecure: this.appEnv !== 'local' || this.webBaseUrl.startsWith('https://'),
    };
  }

  private generateSessionRefreshSecret(sid: string): string {
    return generateSignedRefreshSecret(this.jwtSecret, sid);
  }

  setSessionCookies(
    res: Response,
    user: { id: string; email: string; role: Role; organization_id: string },
    student: { id: string; age_segment: AgeSegment } | null,
    session: { id: string; expires_at: Date },
    secret: string,
  ): void {
    setAuthSessionCookies(
      this.getCookieContext(),
      this.jwtService,
      res,
      user,
      student,
      session,
      secret,
    );
  }

  reissueAccessToken(
    res: Response,
    user: { id: string; email: string; role: Role; organization_id: string },
    student: { id: string; age_segment: AgeSegment },
    sessionId: string,
  ): void {
    reissueAuthAccessTokenCookie(
      this.getCookieContext(),
      this.jwtService,
      res,
      user,
      student,
      sessionId,
    );
  }

  clearSessionCookies(res: Response): void {
    clearAuthSessionCookies(this.getCookieContext(), res);
  }

  async login(dto: LoginDto, ip: string, res: Response): Promise<SessionView> {
    const normalizedEmail = normalizeEmail(dto.email);
    const ipLimitKey = `login:ip:${ip}`;
    const ipEmailLimitKey = `login:ip_email:${ip}:${normalizedEmail}`;
    const loginWindowMs = 15 * 60 * 1000;

    if (typeof this.rateLimiterService.assertNotExceeded === 'function') {
      this.rateLimiterService.assertNotExceeded(ipLimitKey, 10, loginWindowMs);
      this.rateLimiterService.assertNotExceeded(ipEmailLimitKey, 10, loginWindowMs);
    } else {
      this.rateLimiterService.check(ipLimitKey, 10, loginWindowMs);
    }

    const recordFailedLoginAttempt = () => {
      if (typeof this.rateLimiterService.record === 'function') {
        this.rateLimiterService.record(ipLimitKey, loginWindowMs);
        this.rateLimiterService.record(ipEmailLimitKey, loginWindowMs);
      }
    };

    // guardrails-ignore G-A06: resolución de usuario por correo para identificar tenant en login público
    const user = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
    );

    if (!user) {
      recordFailedLoginAttempt();
      await verifyPasswordWithArgonSemaphore(
        '$argon2id$v=19$m=65536,t=3,p=4$pvP5XtH1hxfSW0mfn9b2ww$lbq+2hil3N3Y/mW4qLtGKIsCoXDA1fYyWY/zobEp204',
        dto.password,
      ).catch(() => false);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_INVALID_CREDENTIALS',
        message: 'El correo o la contraseña no son correctos',
      });
    }

    return TenantContext.run({ organizationId: user.organization_id }, async () => {
      let currentLockedUntil = user.locked_until;
      let currentFailedCount = user.failed_login_count;

      if (currentLockedUntil && currentLockedUntil <= new Date()) {
        await this.prisma.user.update({
          where: { id: user.id, organization_id: user.organization_id },
          data: { failed_login_count: 0, locked_until: null },
        });
        currentLockedUntil = null;
        currentFailedCount = 0;
      }

      const passwordValid = await verifyPasswordWithArgonSemaphore(user.password_hash, dto.password);

      if (!passwordValid) {
        recordFailedLoginAttempt();
        if (currentLockedUntil && currentLockedUntil > new Date()) {
          throw new UnauthorizedException({
            statusCode: 401,
            code: 'AUTH_INVALID_CREDENTIALS',
            message: 'El correo o la contraseña no son correctos',
          });
        }

        await this.recordFailedLoginIncrement(user);

        throw new UnauthorizedException({
          statusCode: 401,
          code: 'AUTH_INVALID_CREDENTIALS',
          message: 'El correo o la contraseña no son correctos',
        });
      }

      if (currentLockedUntil && currentLockedUntil > new Date()) {
        const remainingSec = Math.max(
          1,
          Math.ceil((currentLockedUntil.getTime() - Date.now()) / 1000),
        );
        throw new HttpException(
          {
            statusCode: 423,
            code: 'AUTH_ACCOUNT_LOCKED',
            message: 'Demasiados intentos. Intenta de nuevo en unos minutos',
            retryAfter: remainingSec,
          },
          423,
        );
      }

      if (currentFailedCount > 0 || currentLockedUntil !== null) {
        await this.prisma.user.update({
          where: { id: user.id, organization_id: user.organization_id },
          data: { failed_login_count: 0, locked_until: null },
        });
      }

      let student: {
        id: string;
        age_segment: AgeSegment;
        can_switch_interface: boolean;
        approval_status: ApprovalStatus;
        level?: Level | null;
      } | null = null;

      if (user.role === Role.student) {
        student = await this.prisma.student.findFirst({
          where: { user_id: user.id, organization_id: user.organization_id },
        });

        if (!student || student.approval_status === ApprovalStatus.pending_approval) {
          throw new ForbiddenException({
            statusCode: 403,
            code: 'ACCOUNT_PENDING_APPROVAL',
            message: 'Tu cuenta está pendiente de aprobación por tu profesora',
          });
        }
      }

      const sessionDays = user.role === Role.teacher ? 30 : 90;
      const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000);
      const sessionId = randomUUID();
      const secret = this.generateSessionRefreshSecret(sessionId);
      const secretHash = hashSha256(secret);

      const session = await this.prisma.authSession.create({
        data: {
          id: sessionId,
          organization_id: user.organization_id,
          user_id: user.id,
          refresh_token_hash: secretHash,
          expires_at: expiresAt,
        },
      });

      this.setSessionCookies(res, user, student, session, secret);

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
        },
        student:
          user.role === Role.student && student
            ? {
                id: student.id,
                ageSegment: student.age_segment,
                canSwitchInterface: student.can_switch_interface,
                level: student.level ?? null,
              }
            : null,
      };
    });
  }

  private async recordFailedLoginIncrement(user: {
    id: string;
    organization_id: string;
    failed_login_count: number;
  }): Promise<void> {
    if (typeof this.prisma.$transaction === 'function') {
      await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          const rows = await tx.$queryRaw<
            Array<{ id: string; failed_login_count: number; locked_until: Date | null }>
          >`
            SELECT id, failed_login_count, locked_until
            FROM users
            WHERE id = ${user.id}::uuid AND organization_id = ${user.organization_id}::uuid
            FOR UPDATE
          `;
          const lockedUser = rows[0];
          if (!lockedUser || (lockedUser.locked_until && lockedUser.locked_until > new Date())) {
            return;
          }
          const baseCount =
            lockedUser.locked_until && lockedUser.locked_until <= new Date()
              ? 0
              : lockedUser.failed_login_count;
          const newFailedCount = baseCount + 1;
          await tx.user.update({
            where: { id: user.id, organization_id: user.organization_id },
            data:
              newFailedCount >= 10
                ? { failed_login_count: 10, locked_until: new Date(Date.now() + 10 * 60 * 1000) }
                : { failed_login_count: newFailedCount, locked_until: null },
          });
        } else if (tx.user?.update) {
          const newFailedCount = (user.failed_login_count ?? 0) + 1;
          await tx.user.update({
            where: { id: user.id, organization_id: user.organization_id },
            data:
              newFailedCount >= 10
                ? { failed_login_count: 10, locked_until: new Date(Date.now() + 10 * 60 * 1000) }
                : { failed_login_count: newFailedCount, locked_until: null },
          });
        }
      });
    } else if (this.prisma.user?.update) {
      const newFailedCount = (user.failed_login_count ?? 0) + 1;
      await this.prisma.user.update({
        where: { id: user.id, organization_id: user.organization_id },
        data:
          newFailedCount >= 10
            ? { failed_login_count: 10, locked_until: new Date(Date.now() + 10 * 60 * 1000) }
            : { failed_login_count: newFailedCount, locked_until: null },
      });
    }
  }

  async refresh(refreshTokenValue: string | undefined, res: Response): Promise<SessionView> {
    if (!refreshTokenValue || !refreshTokenValue.includes('.')) {
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    const parts = refreshTokenValue.split('.');
    const sid = parts[0];
    const secret = parts[1];
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid ?? '');
    if (parts.length !== 2 || !sid || !secret || !isUuid) {
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    // guardrails-ignore G-A06: resolución de credencial opaca para validar tenant del propietario (SPEC-02 §8)
    const session = await TenantContext.runBypass(() =>
      this.prisma.authSession.findFirst({ where: { id: sid } }),
    );

    if (!session || session.revoked_at !== null || session.expires_at <= new Date()) {
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    const incomingHash = hashSha256(secret);

    if (incomingHash !== session.refresh_token_hash) {
      const wasRotatedInMemory =
        this.rotatedSessionHashesBySid.get(sid)?.has(incomingHash) ?? false;
      const isAccreditedReplay =
        wasRotatedInMemory ||
        (Boolean(session.rotated_at) &&
          verifySignedRefreshSecretHmac(this.jwtSecret, sid, secret));

      if (isAccreditedReplay) {
        this.rotatedSessionHashesBySid.delete(sid);
        await TenantContext.run({ organizationId: session.organization_id }, () =>
          this.prisma.authSession.update({
            where: { id: sid, organization_id: session.organization_id },
            data: { revoked_at: new Date() },
          }),
        );
      }

      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    // guardrails-ignore G-A06: lectura de usuario para validar concordancia con sesión y locked_until
    const user = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { id: session.user_id } }),
    );

    if (!user || user.organization_id !== session.organization_id) {
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    if (user.locked_until && user.locked_until > new Date()) {
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu cuenta se encuentra bloqueada temporalmente',
      });
    }

    let student: {
      id: string;
      age_segment: AgeSegment;
      can_switch_interface: boolean;
      approval_status: ApprovalStatus;
      level?: Level | null;
    } | null = null;

    if (user.role === Role.student) {
      student = await this.prisma.student.findFirst({
        where: { user_id: user.id, organization_id: session.organization_id },
      });

      if (!student || student.approval_status === ApprovalStatus.pending_approval) {
        this.clearSessionCookies(res);
        throw new UnauthorizedException({
          statusCode: 401,
          code: 'AUTH_UNAUTHORIZED',
          message: 'Tu sesión terminó. Inicia sesión de nuevo',
        });
      }
    }

    const newSecret = this.generateSessionRefreshSecret(sid);
    const newHash = hashSha256(newSecret);

    const updateResult = await this.prisma.authSession.updateMany({
      where: {
        id: sid,
        organization_id: session.organization_id,
        refresh_token_hash: incomingHash,
        revoked_at: null,
      },
      data: {
        refresh_token_hash: newHash,
        rotated_at: new Date(),
        last_used_at: new Date(),
      },
    });

    if (updateResult.count === 0) {
      this.rotatedSessionHashesBySid.delete(sid);
      await this.prisma.authSession.updateMany({
        where: { id: sid, organization_id: session.organization_id, revoked_at: null },
        data: { revoked_at: new Date() },
      });
      this.clearSessionCookies(res);
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    recordRotatedSessionHashEntry(this.rotatedSessionHashesBySid, sid, incomingHash);

    const updatedSession = { ...session, refresh_token_hash: newHash };
    this.setSessionCookies(res, user, student, updatedSession, newSecret);

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      student:
        user.role === Role.student && student
          ? {
              id: student.id,
              ageSegment: student.age_segment,
              canSwitchInterface: student.can_switch_interface,
              level: student.level ?? null,
            }
          : null,
    };
  }

  async logout(
    refreshTokenValue: string | undefined,
    accessTokenValue: string | undefined,
    res: Response,
  ): Promise<void> {
    let sessionRevoked = false;

    if (refreshTokenValue && refreshTokenValue.includes('.')) {
      const [sid, secret] = refreshTokenValue.split('.');
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sid ?? '');
      if (sid && secret && isUuid) {
        try {
          const incomingHash = hashSha256(secret);
          // guardrails-ignore G-A06: busqueda de sesion opaca para revocar filtrando por id, user_id y organization_id
          const existingSession = await TenantContext.runBypass(() =>
            this.prisma.authSession.findFirst({
              where: { id: sid, refresh_token_hash: incomingHash, revoked_at: null },
            }),
          );

          if (existingSession) {
            // guardrails-ignore G-A06: revocacion de sesion por hash de token criptografico en logout
            await TenantContext.runBypass(async () => {
              await this.prisma.authSession.updateMany({
                where: {
                  id: existingSession.id,
                  user_id: existingSession.user_id,
                  organization_id: existingSession.organization_id,
                  revoked_at: null,
                },
                data: { revoked_at: new Date() },
              });
            });
            this.rotatedSessionHashesBySid.delete(existingSession.id);
            sessionRevoked = true;
          }
        } catch {
          // Do NOT revoke arbitrary session
        }
      }
    }

    if (!sessionRevoked && accessTokenValue) {
      try {
        const payload = await this.jwtService.verifyAsync<{
          sid?: string;
          sub?: string;
          org?: string;
          typ?: string;
        }>(accessTokenValue, { secret: this.jwtSecret, ignoreExpiration: true });
        if (payload?.typ === 'access' && payload?.sid && payload?.sub && payload?.org) {
          // guardrails-ignore G-A06: revocacion de sesion por token de acceso verificado en logout
          await TenantContext.runBypass(async () => {
            await this.prisma.authSession
              .updateMany({
                where: {
                  id: payload.sid,
                  user_id: payload.sub,
                  organization_id: payload.org,
                  revoked_at: null,
                },
                data: { revoked_at: new Date() },
              })
              .catch(() => {});
          });
        }
      } catch {
        // Ignore verification error
      }
    }

    this.clearSessionCookies(res);
  }

  async signup(dto: SignupDto, ip: string): Promise<MessageResponse> {
    const normalizedEmail = normalizeEmail(dto.email);
    this.rateLimiterService.check(`signup:ip:${ip}`, 40, 60 * 60 * 1000);
    this.rateLimiterService.check(`signup:email:${normalizedEmail}`, 5, 60 * 60 * 1000);

    validatePasswordPolicy(dto.password);
    const age = validateCivilBirthDate(dto.birthDate);

    if (dto.acceptTerms !== true) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debes aceptar los Términos y Condiciones',
      });
    }

    const pilotOrg = await this.prisma.organization.findFirst();
    if (!pilotOrg) {
      throw new Error('Organización piloto no inicializada');
    }

    // guardrails-ignore G-A06: verificación de unicidad global de correo antes de registro
    const existingUser = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
    );

    if (existingUser) {
      await hashPasswordWithArgonSemaphore(dto.password).catch(() => '');
      await this.mailService.sendMail({
        template: 'signup-existing-account',
        to: normalizedEmail,
        variables: { recoveryUrl: `${this.webBaseUrl}/recuperar-contrasena` },
      });
      return { message: 'Recibimos tu solicitud. Revisa tu correo.' };
    }

    const ageSegment = age <= 10 ? AgeSegment.kids : AgeSegment.teens;
    const canSwitchInterface = age >= 11;
    const passwordHash = await hashPasswordWithArgonSemaphore(dto.password);

    let createdUserId: string | undefined;

    try {
      createdUserId = await this.prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            organization_id: pilotOrg.id,
            name: dto.name.trim(),
            email: normalizedEmail,
            password_hash: passwordHash,
            role: Role.student,
            terms_accepted_at: new Date(),
            terms_version: 'v1.0',
          },
        });

        await tx.student.create({
          data: {
            organization_id: pilotOrg.id,
            user_id: newUser.id,
            birth_date: new Date(dto.birthDate),
            age_segment: ageSegment,
            can_switch_interface: canSwitchInterface,
            approval_status: ApprovalStatus.pending_approval,
            guardian_name: dto.guardianName?.trim() || null,
            guardian_contact: dto.guardianContact?.trim() || null,
            level: null,
          },
        });

        return newUser.id;
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002') {
        await this.mailService.sendMail({
          template: 'signup-existing-account',
          to: normalizedEmail,
          variables: { recoveryUrl: `${this.webBaseUrl}/recuperar-contrasena` },
        });
        return { message: 'Recibimos tu solicitud. Revisa tu correo.' };
      }
      throw err;
    }

    await this.mailService.sendMail({
      template: 'signup-received',
      to: normalizedEmail,
      variables: {
        studentName: dto.name.trim(),
        webBaseUrl: this.webBaseUrl,
      },
      idempotencyKey: createdUserId ? `signup-received/${createdUserId}` : undefined,
    });

    return { message: 'Recibimos tu solicitud. Revisa tu correo.' };
  }

  forgotPassword(dto: ForgotPasswordDto, ip: string): Promise<MessageResponse> {
    return this.recoveryService.forgotPassword(dto, ip);
  }

  resetPassword(dto: ResetPasswordDto): Promise<MessageResponse> {
    return this.recoveryService.resetPassword(dto);
  }

  requestEmailChange(dto: EmailChangeDto, currentUser: AuthenticatedUser): Promise<MessageResponse> {
    return this.recoveryService.requestEmailChange(dto, currentUser);
  }

  confirmEmailChange(
    dto: EmailChangeConfirmDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessageResponse> {
    return this.recoveryService.confirmEmailChange(dto, currentUser);
  }

  async getSession(currentUser: AuthenticatedUser): Promise<SessionView> {
    const user = await this.prisma.user.findFirst({
      where: { id: currentUser.id, organization_id: currentUser.organizationId },
    });
    if (!user) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Usuario no encontrado',
      });
    }

    let student: {
      id: string;
      ageSegment: AgeSegment;
      canSwitchInterface: boolean;
      level?: Level | null;
    } | null = null;

    if (user.role === Role.student) {
      const dbStudent = await this.prisma.student.findFirst({
        where: { user_id: user.id, organization_id: currentUser.organizationId },
      });
      if (dbStudent) {
        student = {
          id: dbStudent.id,
          ageSegment: dbStudent.age_segment,
          canSwitchInterface: dbStudent.can_switch_interface,
          level: dbStudent.level ?? null,
        };
      }
    }

    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
      student,
    };
  }
}
