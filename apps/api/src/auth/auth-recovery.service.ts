import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MessageResponse } from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { TenantContext } from '../common/tenant/tenant.context';
import { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import {
  EmailChangeConfirmDto,
  EmailChangeDto,
  ForgotPasswordDto,
  ResetPasswordDto,
} from './dto/auth.dto';
import {
  generateRandomSecret,
  generateSixDigitOtp,
  hashSha256,
  normalizeEmail,
  validatePasswordPolicy,
} from '../common/utils/identity.utils';
import {
  hashPasswordWithArgonSemaphore,
  verifyPasswordWithArgonSemaphore,
} from './auth-cookies.helper';

@Injectable()
export class AuthRecoveryService {
  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    private readonly rateLimiterService: RateLimiterService,
  ) {
    this.webBaseUrl = this.configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');
  }

  async forgotPassword(dto: ForgotPasswordDto, ip: string): Promise<MessageResponse> {
    const normalizedEmail = normalizeEmail(dto.email);

    this.rateLimiterService.check(`forgot:ip:${ip}`, 5, 60 * 60 * 1000);
    this.rateLimiterService.check(`forgot:email:${normalizedEmail}`, 5, 60 * 60 * 1000);

    // guardrails-ignore G-A06: búsqueda de usuario por correo en endpoint público de recuperación
    const user = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { email: normalizedEmail } }),
    );

    if (user) {
      const token = generateRandomSecret(32);
      const tokenHash = hashSha256(token);

      await this.prisma.passwordResetToken.create({
        data: {
          organization_id: user.organization_id,
          user_id: user.id,
          token_hash: tokenHash,
          expires_at: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const resetUrl = `${this.webBaseUrl}/restablecer/${token}`;
      await this.mailService.sendMail({
        template: 'password-reset',
        to: normalizedEmail,
        variables: { resetUrl },
      });
    }

    return {
      message:
        'Si el correo tiene una cuenta, recibirás un enlace para restablecer tu contraseña.',
    };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<MessageResponse> {
    validatePasswordPolicy(dto.newPassword);

    const tokenHash = hashSha256(dto.token);

    if (typeof this.prisma.passwordResetToken?.findFirst === 'function') {
      // guardrails-ignore G-A06: validación previa de existencia de token de reset antes de Argon2id (P2-01)
      const preliminaryToken = await TenantContext.runBypass(() =>
        this.prisma.passwordResetToken.findFirst({
          where: {
            token_hash: tokenHash,
            used_at: null,
            expires_at: { gt: new Date() },
          },
        }),
      );

      if (!preliminaryToken) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'PASSWORD_RESET_INVALID',
          message: 'El enlace no es válido o ya venció. Solicita uno nuevo',
        });
      }
    }

    const newPasswordHash = await hashPasswordWithArgonSemaphore(dto.newPassword);

    // guardrails-ignore G-A06: resolución de credencial opaca para validar tenant del propietario (SPEC-02 §8)
    await TenantContext.runBypass(async () => {
      await this.prisma.$transaction(async (tx) => {
        const resetToken = await tx.passwordResetToken.findFirst({
          where: {
            token_hash: tokenHash,
            used_at: null,
            expires_at: { gt: new Date() },
          },
        });

        if (!resetToken) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'PASSWORD_RESET_INVALID',
            message: 'El enlace no es válido o ya venció. Solicita uno nuevo',
          });
        }

        const consumeResult = await tx.passwordResetToken.updateMany({
          where: {
            id: resetToken.id,
            organization_id: resetToken.organization_id,
            used_at: null,
          },
          data: { used_at: new Date() },
        });

        if (consumeResult.count === 0) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'PASSWORD_RESET_INVALID',
            message: 'El enlace no es válido o ya venció. Solicita uno nuevo',
          });
        }

        await tx.passwordResetToken.updateMany({
          where: {
            organization_id: resetToken.organization_id,
            user_id: resetToken.user_id,
            used_at: null,
          },
          data: { used_at: new Date() },
        });

        await tx.user.update({
          where: { id: resetToken.user_id, organization_id: resetToken.organization_id },
          data: {
            password_hash: newPasswordHash,
            failed_login_count: 0,
            locked_until: null,
          },
        });

        await tx.authSession.updateMany({
          where: {
            organization_id: resetToken.organization_id,
            user_id: resetToken.user_id,
            revoked_at: null,
          },
          data: { revoked_at: new Date() },
        });
      });
    });

    return { message: 'Contraseña actualizada. Inicia sesión.' };
  }

  async requestEmailChange(
    dto: EmailChangeDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessageResponse> {
    this.rateLimiterService.check(`email_change:user:${currentUser.id}`, 5, 60 * 60 * 1000);

    // guardrails-ignore G-A06: resolución de usuario autenticado para validar contraseña
    const user = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { id: currentUser.id } }),
    );

    if (!user) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Tu sesión terminó. Inicia sesión de nuevo',
      });
    }

    const passwordValid = await verifyPasswordWithArgonSemaphore(user.password_hash, dto.password);
    if (!passwordValid) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_INVALID_CREDENTIALS',
        message: 'El correo o la contraseña no son correctos',
      });
    }

    const normalizedNewEmail = normalizeEmail(dto.newEmail);
    if (normalizedNewEmail === user.email) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El nuevo correo debe ser distinto al actual',
      });
    }

    // guardrails-ignore G-A06: validación global de unicidad de nuevo correo antes de enviar OTP
    const existingUser = await TenantContext.runBypass(() =>
      this.prisma.user.findUnique({ where: { email: normalizedNewEmail } }),
    );

    if (existingUser) {
      throw new ConflictException({
        statusCode: 409,
        code: 'EMAIL_TAKEN',
        message: 'Ese correo no está disponible',
      });
    }

    const otp = generateSixDigitOtp();
    const otpHash = hashSha256(otp);

    await this.prisma.$transaction(async (tx) => {
      await tx.emailChangeRequest.updateMany({
        where: { organization_id: user.organization_id, user_id: user.id, used_at: null },
        data: { used_at: new Date() },
      });

      await tx.emailChangeRequest.create({
        data: {
          organization_id: user.organization_id,
          user_id: user.id,
          new_email: normalizedNewEmail,
          otp_hash: otpHash,
          expires_at: new Date(Date.now() + 10 * 60 * 1000),
          failed_attempts: 0,
        },
      });
    });

    await this.mailService.sendMail({
      template: 'email-change-otp',
      to: normalizedNewEmail,
      variables: { otp },
    });

    return { message: 'Enviamos un código a tu nuevo correo.' };
  }

  async confirmEmailChange(
    dto: EmailChangeConfirmDto,
    currentUser: AuthenticatedUser,
  ): Promise<MessageResponse> {
    this.rateLimiterService.check(`email_confirm:user:${currentUser.id}`, 5, 10 * 60 * 1000);

    const txResult = await this.prisma.$transaction(async (tx) => {
      let activeRequest: {
        id: string;
        user_id: string;
        organization_id: string;
        new_email: string;
        otp_hash: string;
        failed_attempts: number;
        expires_at: Date;
        used_at: Date | null;
      } | null;

      if (typeof tx.$queryRaw === 'function') {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            user_id: string;
            organization_id: string;
            new_email: string;
            otp_hash: string;
            failed_attempts: number;
            expires_at: Date;
            used_at: Date | null;
          }>
        >`
          SELECT id, user_id, organization_id, new_email, otp_hash, failed_attempts, expires_at, used_at
          FROM email_change_requests
          WHERE user_id = ${currentUser.id}::uuid
            AND organization_id = ${currentUser.organizationId}::uuid
            AND used_at IS NULL
            AND expires_at > NOW()
          ORDER BY created_at DESC
          LIMIT 1
          FOR UPDATE
        `;
        activeRequest = rows[0] ?? null;
      } else {
        const reqFinder =
          'emailChangeRequest' in tx &&
          tx.emailChangeRequest &&
          typeof tx.emailChangeRequest.findFirst === 'function'
            ? tx.emailChangeRequest
            : this.prisma.emailChangeRequest;
        const found = await reqFinder.findFirst({
          where: {
            user_id: currentUser.id,
            organization_id: currentUser.organizationId,
            used_at: null,
            expires_at: { gt: new Date() },
          },
          orderBy: { created_at: 'desc' },
        });
        activeRequest = found
          ? {
              id: found.id,
              user_id: found.user_id,
              organization_id: found.organization_id,
              new_email: found.new_email,
              otp_hash: found.otp_hash,
              failed_attempts: found.failed_attempts,
              expires_at: found.expires_at,
              used_at: found.used_at,
            }
          : null;
      }

      if (!activeRequest || activeRequest.failed_attempts >= 3) {
        return {
          status: 'failed' as const,
          code: 'OTP_MAX_ATTEMPTS',
          message: 'Has alcanzado el límite de intentos o el código ya venció. Solicita uno nuevo',
        };
      }

      const inputHash = hashSha256(dto.otp);

      if (inputHash !== activeRequest.otp_hash) {
        const nextFailed = activeRequest.failed_attempts + 1;
        if (nextFailed >= 3) {
          await tx.emailChangeRequest.update({
            where: { id: activeRequest.id, organization_id: activeRequest.organization_id },
            data: { failed_attempts: nextFailed, used_at: new Date() },
          });
          return {
            status: 'failed' as const,
            code: 'OTP_MAX_ATTEMPTS',
            message: 'Has alcanzado el límite de intentos. Solicita un nuevo código',
          };
        }
        await tx.emailChangeRequest.update({
          where: { id: activeRequest.id, organization_id: activeRequest.organization_id },
          data: { failed_attempts: nextFailed },
        });
        return {
          status: 'failed' as const,
          code: 'OTP_INVALID',
          message: 'El código no es válido o ya venció. Solicita uno nuevo',
        };
      }

      const consumed = await tx.emailChangeRequest.updateMany({
        where: { id: activeRequest.id, organization_id: activeRequest.organization_id, used_at: null },
        data: { used_at: new Date() },
      });

      if (consumed.count === 0) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'OTP_INVALID',
          message: 'El código no es válido o ya venció. Solicita uno nuevo',
        });
      }

      if (tx.user?.findUnique) {
        // guardrails-ignore G-A06: verificación final de unicidad de nuevo correo en confirmación de cambio
        const conflict = await TenantContext.runBypass(() =>
          tx.user.findUnique({ where: { email: activeRequest.new_email } }),
        );

        if (conflict && conflict.id !== currentUser.id) {
          throw new ConflictException({
            statusCode: 409,
            code: 'EMAIL_TAKEN',
            message: 'Ese correo no está disponible',
          });
        }
      }

      const existingUser = tx.user?.findFirst
        ? await tx.user.findFirst({
            where: { id: currentUser.id, organization_id: currentUser.organizationId },
            select: { email: true },
          })
        : null;
      const previousEmail = existingUser?.email ?? currentUser.email;

      await tx.user.update({
        where: { id: currentUser.id, organization_id: currentUser.organizationId },
        data: { email: activeRequest.new_email },
      });

      await tx.passwordResetToken.updateMany({
        where: {
          organization_id: currentUser.organizationId,
          user_id: currentUser.id,
          used_at: null,
        },
        data: { used_at: new Date() },
      });

      await tx.authSession.updateMany({
        where: {
          organization_id: currentUser.organizationId,
          user_id: currentUser.id,
          id: { not: currentUser.sessionId },
          revoked_at: null,
        },
        data: { revoked_at: new Date() },
      });

      if ('userOAuthAccount' in tx && tx.userOAuthAccount) {
        await tx.userOAuthAccount.deleteMany({
          where: {
            organization_id: currentUser.organizationId,
            user_id: currentUser.id,
          },
        });
      }

      return { status: 'success' as const, previousEmail };
    });

    if (txResult.status === 'failed') {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: txResult.code,
        message: txResult.message,
      });
    }

    await this.mailService.sendMail({
      template: 'email-changed',
      to: txResult.previousEmail,
      variables: {},
    });

    return { message: 'Tu correo fue actualizado.' };
  }
}
