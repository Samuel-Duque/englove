import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  AgeSegment,
  ApprovalStatus,
  AuditAction,
  MembershipListResponse,
  MessageResponse,
  StudentListResponse,
  StudentView,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { MediaService } from '../media/media.service';
import { TenantContext } from '../common/tenant/tenant.context';
import { ApproveStudentDto, StudentQueryDto, UpdateStudentDto } from './dto/students.dto';
import {
  generateRandomSecret,
  hashSha256,
  validateCivilBirthDate,
} from '../common/utils/identity.utils';
import { executeStudentDeleteCascade, mapStudentToView } from './student-cascade.helper';
import { StudentGroupTransferService } from './student-group-transfer.service';

@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);
  private readonly webBaseUrl: string;
  private readonly groupTransferService: StudentGroupTransferService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly mediaService?: MediaService,
    @Optional() groupTransferService?: StudentGroupTransferService,
  ) {
    this.webBaseUrl = this.configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');
    this.groupTransferService =
      groupTransferService ?? new StudentGroupTransferService(prisma, mailService, configService);
  }

  private async queryStudentList(
    organizationId: string,
    extraWhere: Prisma.StudentWhereInput,
    query: StudentQueryDto,
  ): Promise<StudentListResponse> {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;
    const where: Prisma.StudentWhereInput = { organization_id: organizationId, ...extraWhere };

    const [total, items] = await Promise.all([
      this.prisma.student.count({ where }),
      this.prisma.student.findMany({
        where,
        include: {
          user: true,
          memberships: { where: { left_at: null } },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => mapStudentToView(item)),
      total,
      offset,
      limit,
    };
  }

  listStudents(organizationId: string, query: StudentQueryDto): Promise<StudentListResponse> {
    return this.queryStudentList(organizationId, {}, query);
  }

  listRequests(organizationId: string, query: StudentQueryDto): Promise<StudentListResponse> {
    return this.queryStudentList(
      organizationId,
      { approval_status: ApprovalStatus.pending_approval },
      query,
    );
  }

  listLocked(organizationId: string, query: StudentQueryDto): Promise<StudentListResponse> {
    return this.queryStudentList(
      organizationId,
      { user: { locked_until: { gt: new Date() } } },
      query,
    );
  }

  async getStudent(organizationId: string, id: string): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: { id, organization_id: organizationId },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
        memberships: { where: { left_at: null } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    return mapStudentToView(student);
  }

  async updateStudent(
    organizationId: string,
    id: string,
    dto: UpdateStudentDto,
  ): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: { id, organization_id: organizationId },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
        memberships: { where: { left_at: null } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'STUDENT_NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    const hasAnyField =
      dto.name !== undefined ||
      dto.birthDate !== undefined ||
      dto.level !== undefined ||
      dto.ageSegment !== undefined ||
      dto.guardianName !== undefined ||
      dto.guardianContact !== undefined ||
      dto.guardianEmail !== undefined ||
      dto.guardianSummaryEnabled !== undefined;

    if (!hasAnyField) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debe proporcionar al menos un campo para actualizar',
      });
    }

    if (
      student.approval_status === ApprovalStatus.pending_approval &&
      dto.level !== undefined &&
      dto.level !== null
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Un alumno pendiente no puede tener nivel antes de ser aprobado',
      });
    }

    if (student.approval_status === ApprovalStatus.approved && dto.level === null) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Un alumno aprobado no puede quedar sin nivel',
      });
    }

    if (dto.name !== undefined) {
      const trimmedName = dto.name.trim();
      if (trimmedName.length < 1 || trimmedName.length > 100) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'El nombre debe tener entre 1 y 100 caracteres',
        });
      }
    }

    let nextAgeSegment = dto.ageSegment ?? student.age_segment;
    let nextCanSwitch = student.can_switch_interface;
    let birthDateToUpdate: Date | undefined;

    if (dto.birthDate !== undefined) {
      const age = validateCivilBirthDate(dto.birthDate);
      birthDateToUpdate = new Date(dto.birthDate);
      if (age < 11) {
        nextAgeSegment = AgeSegment.kids;
        nextCanSwitch = false;
      } else {
        nextAgeSegment = AgeSegment.teens;
        nextCanSwitch = true;
      }
    }

    const existingAddress = student.guardian_email
      ? student.guardian_email.trim().toLowerCase()
      : null;
    const normalizedAddressInput =
      dto.guardianEmail === undefined
        ? undefined
        : dto.guardianEmail === null
          ? null
          : dto.guardianEmail.trim().toLowerCase() || null;
    const nextAddress =
      normalizedAddressInput !== undefined ? normalizedAddressInput : existingAddress;
    const addressChanged =
      normalizedAddressInput !== undefined && normalizedAddressInput !== existingAddress;

    let nextSummaryEnabled: boolean | undefined;
    let nextUnsubscribedAt: Date | null | undefined;

    if (normalizedAddressInput === null) {
      if (dto.guardianSummaryEnabled === true) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'GUARDIAN_EMAIL_REQUIRED',
          message:
            'Ingresa un correo electrónico válido del acudiente antes de activar el resumen semanal.',
        });
      }
      nextSummaryEnabled = false;
      nextUnsubscribedAt = null;
    } else if (dto.guardianSummaryEnabled === true) {
      if (student.approval_status === ApprovalStatus.pending_approval) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STUDENT_NOT_APPROVED',
          message: 'El alumno debe estar aprobado antes de activar el resumen semanal.',
        });
      }
      if (!nextAddress) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'GUARDIAN_EMAIL_REQUIRED',
          message:
            'Ingresa un correo electrónico válido del acudiente antes de activar el resumen semanal.',
        });
      }
      if (
        student.guardian_summary_unsubscribed_at &&
        !addressChanged &&
        dto.confirmResubscribe !== true
      ) {
        throw new ConflictException({
          statusCode: 409,
          code: 'GUARDIAN_SUMMARY_UNSUBSCRIBED',
          message:
            'El acudiente se dio de baja de este correo. Confirma si deseas volver a activarlo.',
        });
      }
      nextSummaryEnabled = true;
      nextUnsubscribedAt = null;
    } else {
      if (dto.guardianSummaryEnabled === false) {
        nextSummaryEnabled = false;
      }
      if (addressChanged) {
        nextUnsubscribedAt = null;
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (dto.name !== undefined && dto.name.trim() !== '') {
        await tx.user.update({
          where: { id: student.user_id, organization_id: organizationId },
          data: { name: dto.name.trim() },
        });
      }

      await tx.student.update({
        where: { id: student.id, organization_id: organizationId },
        data: {
          birth_date: birthDateToUpdate,
          level: dto.level,
          age_segment: nextAgeSegment,
          can_switch_interface: nextCanSwitch,
          guardian_name: dto.guardianName !== undefined ? dto.guardianName?.trim() || null : undefined,
          guardian_contact:
            dto.guardianContact !== undefined ? dto.guardianContact?.trim() || null : undefined,
          ...(normalizedAddressInput !== undefined ? { guardian_email: normalizedAddressInput } : {}),
          ...(nextSummaryEnabled !== undefined
            ? { guardian_summary_enabled: nextSummaryEnabled }
            : {}),
          ...(nextUnsubscribedAt !== undefined
            ? { guardian_summary_unsubscribed_at: nextUnsubscribedAt }
            : {}),
        },
      });
    });

    return this.getStudent(organizationId, id);
  }

  approveStudent(
    organizationId: string,
    id: string,
    dto: ApproveStudentDto,
  ): Promise<StudentView> {
    return this.groupTransferService.approveStudent(organizationId, id, dto);
  }

  rejectStudent(organizationId: string, id: string): Promise<void> {
    return this.groupTransferService.rejectStudent(organizationId, id);
  }

  async unlockStudent(organizationId: string, id: string): Promise<void> {
    const student = await this.prisma.student.findFirst({
      where: { id, organization_id: organizationId },
      include: { user: { select: { name: true, email: true, locked_until: true } } },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    await this.prisma.user.update({
      where: { id: student.user_id, organization_id: organizationId },
      data: { failed_login_count: 0, locked_until: null },
    });
  }

  async resetPasswordInitiatedByTeacher(
    organizationId: string,
    id: string,
  ): Promise<MessageResponse> {
    const student = await this.prisma.student.findFirst({
      where: { id, organization_id: organizationId },
      include: { user: { select: { name: true, email: true, locked_until: true } } },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    const token = generateRandomSecret(32);
    const tokenHash = hashSha256(token);

    await this.prisma.passwordResetToken.create({
      data: {
        organization_id: organizationId,
        user_id: student.user_id,
        token_hash: tokenHash,
        expires_at: new Date(Date.now() + 30 * 60 * 1000),
      },
    });

    const resetUrl = `${this.webBaseUrl}/restablecer/${token}`;
    await this.mailService.sendMail({
      template: 'password-reset',
      to: student.user.email,
      variables: { resetUrl },
    });

    return {
      message: 'Solicitamos el envío del enlace al correo del alumno.',
    };
  }

  listMemberships(
    organizationId: string,
    studentId: string,
    query: { offset?: number; limit?: number },
  ): Promise<MembershipListResponse> {
    return this.groupTransferService.listMemberships(organizationId, studentId, query);
  }

  transferStudentGroup(
    organizationId: string,
    studentId: string,
    groupId: string,
    confirmLostRetries?: boolean,
  ): Promise<StudentView> {
    return this.groupTransferService.transferStudentGroup(
      organizationId,
      studentId,
      groupId,
      confirmLostRetries,
    );
  }

  async changeStudentEmail(
    organizationId: string,
    actorUserId: string,
    studentId: string,
    newEmail: string,
  ): Promise<MessageResponse> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      include: { user: { select: { name: true, email: true, locked_until: true } } },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    const normalizedEmail = newEmail.trim().toLowerCase();
    const oldEmail = student.user.email.toLowerCase();

    if (normalizedEmail === oldEmail) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El nuevo correo debe ser diferente al actual',
      });
    }

    // guardrails-ignore G-A06: verificación de unicidad global de correo en cambio de correo de estudiante
    const existingUser = await TenantContext.runBypass(() =>
      this.prisma.user.findFirst({ where: { email: normalizedEmail } }),
    );

    if (existingUser) {
      throw new ConflictException({
        statusCode: 409,
        code: 'EMAIL_TAKEN',
        message: 'Ese correo no está disponible',
      });
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: student.user_id, organization_id: organizationId },
          data: { email: normalizedEmail },
        });

        await tx.auditLog.create({
          data: {
            organization_id: organizationId,
            actor_user_id: actorUserId,
            target_student_id: student.id,
            action: AuditAction.student_email_changed,
            details: { old_email: student.user.email, new_email: normalizedEmail },
          },
        });

        await tx.passwordResetToken.deleteMany({
          where: { user_id: student.user_id, organization_id: organizationId },
        });

        await tx.emailChangeRequest.deleteMany({
          where: { user_id: student.user_id, organization_id: organizationId },
        });

        await tx.authSession.updateMany({
          where: { user_id: student.user_id, organization_id: organizationId, revoked_at: null },
          data: { revoked_at: new Date() },
        });

        if ('userOAuthAccount' in tx && tx.userOAuthAccount) {
          await tx.userOAuthAccount.deleteMany({
            where: { user_id: student.user_id, organization_id: organizationId },
          });
        }
      });
    } catch (err: unknown) {
      if (typeof err === 'object' && err !== null && 'code' in err && err.code === 'P2002') {
        throw new ConflictException({
          statusCode: 409,
          code: 'EMAIL_TAKEN',
          message: 'Ese correo no está disponible',
        });
      }
      throw err;
    }

    const now = Date.now();
    try {
      await this.mailService.sendMail({
        template: 'email-changed',
        to: normalizedEmail,
        variables: {},
        idempotencyKey: `idem-new-${student.id}-${now}`,
      });
    } catch {
      // Failure does not revert change
    }

    try {
      await this.mailService.sendMail({
        template: 'email-changed',
        to: student.user.email,
        variables: {},
        idempotencyKey: `idem-old-${student.id}-${now}`,
      });
    } catch {
      // Failure does not revert change
    }

    return {
      message: 'Correo actualizado. El alumno debe iniciar sesión de nuevo.',
    };
  }

  deleteStudentCascade(organizationId: string, studentId: string): Promise<void> {
    return executeStudentDeleteCascade({
      prisma: this.prisma,
      mediaService: this.mediaService,
      logger: this.logger,
      organizationId,
      studentId,
    });
  }
}
