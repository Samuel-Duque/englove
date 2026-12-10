import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  ApprovalStatus,
  AttemptStatus,
  AgeSegment,
  Level,
  AuditAction,
  MediaAssetStatus,
  StudentView,
  StudentListResponse,
  MembershipView,
  MembershipListResponse,
  MessageResponse,
} from '@upward-english/shared';
import {
  ApproveStudentDto,
  UpdateStudentDto,
  StudentQueryDto,
} from './dto/students.dto';
import {
  validateCivilBirthDate,
  hashSha256,
  generateRandomSecret,
} from '../common/utils/identity.utils';
import { Prisma } from '@prisma/client';
import { MediaService } from '../media/media.service';
import { TenantContext } from '../common/tenant/tenant.context';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

@Injectable()
export class StudentsService {
  private readonly logger = new Logger(StudentsService.name);
  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    private readonly mediaService?: MediaService,
  ) {
    this.webBaseUrl = this.configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');
  }

  private toStudentView(student: {
    id: string;
    user_id: string;
    birth_date: Date;
    level: Level | null;
    age_segment: AgeSegment;
    can_switch_interface: boolean;
    approval_status: ApprovalStatus;
    guardian_name: string | null;
    guardian_contact: string | null;
    user: {
      name: string;
      email: string;
      locked_until: Date | null;
    };
    memberships?: Array<{ group_id: string; left_at: Date | null }>;
  }): StudentView {
    const bDate = student.birth_date;
    const birthDateStr = `${bDate.getUTCFullYear()}-${String(bDate.getUTCMonth() + 1).padStart(2, '0')}-${String(bDate.getUTCDate()).padStart(2, '0')}`;
    const activeMembership = student.memberships?.find((m) => m.left_at === null);

    return {
      id: student.id,
      userId: student.user_id,
      name: student.user.name,
      email: student.user.email,
      birthDate: birthDateStr,
      level: student.level,
      ageSegment: student.age_segment,
      canSwitchInterface: student.can_switch_interface,
      approvalStatus: student.approval_status,
      guardianName: student.guardian_name,
      guardianContact: student.guardian_contact,
      groupId: activeMembership ? activeMembership.group_id : null,
      lockedUntil: student.user.locked_until ? student.user.locked_until.toISOString() : null,
    };
  }

  async listStudents(
    organizationId: string,
    query: StudentQueryDto,
  ): Promise<StudentListResponse> {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;

    const [total, items] = await Promise.all([
      this.prisma.student.count({
        where: { organization_id: organizationId },
      }),
      this.prisma.student.findMany({
        where: { organization_id: organizationId },
        include: {
          user: true,
          memberships: {
            where: { left_at: null },
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => this.toStudentView(item)),
      total,
      offset,
      limit,
    };
  }

  async listRequests(
    organizationId: string,
    query: StudentQueryDto,
  ): Promise<StudentListResponse> {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;

    const [total, items] = await Promise.all([
      this.prisma.student.count({
        where: {
          organization_id: organizationId,
          approval_status: ApprovalStatus.pending_approval,
        },
      }),
      this.prisma.student.findMany({
        where: {
          organization_id: organizationId,
          approval_status: ApprovalStatus.pending_approval,
        },
        include: {
          user: true,
          memberships: {
            where: { left_at: null },
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => this.toStudentView(item)),
      total,
      offset,
      limit,
    };
  }

  async listLocked(
    organizationId: string,
    query: StudentQueryDto,
  ): Promise<StudentListResponse> {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;

    const [total, items] = await Promise.all([
      this.prisma.student.count({
        where: {
          organization_id: organizationId,
          user: {
            locked_until: { gt: new Date() },
          },
        },
      }),
      this.prisma.student.findMany({
        where: {
          organization_id: organizationId,
          user: {
            locked_until: { gt: new Date() },
          },
        },
        include: {
          user: true,
          memberships: {
            where: { left_at: null },
          },
        },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => this.toStudentView(item)),
      total,
      offset,
      limit,
    };
  }

  async getStudent(organizationId: string, id: string): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
        memberships: {
          where: { left_at: null },
        },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    return this.toStudentView(student);
  }

  async updateStudent(
    organizationId: string,
    id: string,
    dto: UpdateStudentDto,
  ): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
        memberships: {
          where: { left_at: null },
        },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    const hasAnyField =
      dto.name !== undefined ||
      dto.birthDate !== undefined ||
      dto.level !== undefined ||
      dto.ageSegment !== undefined ||
      dto.guardianName !== undefined ||
      dto.guardianContact !== undefined;

    if (!hasAnyField) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debe proporcionar al menos un campo para actualizar',
      });
    }

    // Pending student cannot have a level before approval; approved student cannot be left without level (RF-9)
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
    let birthDateToUpdate: Date | undefined = undefined;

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
          guardian_contact: dto.guardianContact !== undefined ? dto.guardianContact?.trim() || null : undefined,
        },
      });
    });

    return this.getStudent(organizationId, id);
  }

  async approveStudent(
    organizationId: string,
    id: string,
    dto: ApproveStudentDto,
  ): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    if (student.approval_status !== ApprovalStatus.pending_approval) {
      throw new ConflictException({
        statusCode: 409,
        code: 'STUDENT_NOT_PENDING',
        message: 'La solicitud ya no está pendiente. Actualiza la lista',
      });
    }

    // ageSegment is derived strictly from birthDate, never as an administrative preference (SPEC-02 §4, Decision 49)
    let nextAgeSegment = student.age_segment;
    let nextCanSwitch = student.can_switch_interface;
    let birthDateToUpdate: Date | undefined = undefined;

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

    await this.prisma.$transaction(async (tx) => {
      const groupDelegate = 'group' in tx && tx.group ? tx.group : this.prisma.group;
      const group = await groupDelegate.findFirst({
        where: {
          id: dto.groupId,
          organization_id: organizationId,
        },
      });

      if (!group) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Grupo no encontrado',
        });
      }

      if (group.archived_at !== null) {
        throw new ConflictException({
          statusCode: 409,
          code: 'GROUP_ARCHIVED',
          message: 'El grupo está archivado',
        });
      }

      // Update student to approved atomically, rejecting if already approved concurrently (RF-10)
      const updateResult = await tx.student.updateMany({
        where: {
          id: student.id,
          organization_id: organizationId,
          approval_status: ApprovalStatus.pending_approval,
        },
        data: {
          approval_status: ApprovalStatus.approved,
          level: dto.level,
          birth_date: birthDateToUpdate,
          age_segment: nextAgeSegment,
          can_switch_interface: nextCanSwitch,
          guardian_name: dto.guardianName !== undefined ? dto.guardianName?.trim() || null : undefined,
          guardian_contact: dto.guardianContact !== undefined ? dto.guardianContact?.trim() || null : undefined,
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STUDENT_NOT_PENDING',
          message: 'La solicitud ya no está pendiente. Actualiza la lista',
        });
      }

      // Check for active membership to prevent duplication under concurrency
      const existingActiveMembership = await tx.groupMembership.findFirst({
        where: {
          student_id: student.id,
          organization_id: organizationId,
          left_at: null,
        },
      });

      if (!existingActiveMembership) {
        await tx.groupMembership.create({
          data: {
            organization_id: organizationId,
            group_id: dto.groupId,
            student_id: student.id,
            joined_at: new Date(),
            left_at: null,
          },
        });
      }
    });

    // Post-commit: send approval email (RF-10)
    await this.mailService.sendMail({
      template: 'approved',
      to: student.user.email,
      variables: {
        loginUrl: `${this.webBaseUrl}/login`,
      },
    });

    return this.getStudent(organizationId, id);
  }

  async rejectStudent(organizationId: string, id: string): Promise<void> {
    const runTx = async (tx: Prisma.TransactionClient | PrismaService) => {
      let student: { id: string; user_id: string; approval_status: ApprovalStatus } | null;
      if ('$queryRaw' in tx && typeof tx.$queryRaw === 'function') {
        const rows = await tx.$queryRaw<
          Array<{ id: string; user_id: string; approval_status: ApprovalStatus }>
        >`
          SELECT id, user_id, approval_status
          FROM students
          WHERE id = ${id}::uuid
            AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        student = rows[0] ?? null;
      } else {
        const studentClient = 'student' in tx && tx.student ? tx.student : this.prisma.student;
        student = await studentClient.findFirst({
          where: { id, organization_id: organizationId },
        });
      }

      if (!student) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Alumno no encontrado',
        });
      }

      if (student.approval_status !== ApprovalStatus.pending_approval) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STUDENT_ALREADY_PROCESSED',
          message: 'La solicitud ya fue procesada previamente',
        });
      }

      // Delete User, cascading to Student, sessions and tokens without orphans (RF-10, Decision 77)
      const userClient = 'user' in tx && tx.user ? tx.user : this.prisma.user;
      await userClient.delete({
        where: { id: student.user_id, organization_id: organizationId },
      });
    };

    if (typeof this.prisma.$transaction === 'function') {
      await this.prisma.$transaction(runTx);
    } else {
      await runTx(this.prisma);
    }
  }

  async unlockStudent(organizationId: string, id: string): Promise<void> {
    const student = await this.prisma.student.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
      },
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
      data: {
        failed_login_count: 0,
        locked_until: null,
      },
    });
  }

  async resetPasswordInitiatedByTeacher(
    organizationId: string,
    id: string,
  ): Promise<MessageResponse> {
    const student = await this.prisma.student.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
      },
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
        expires_at: new Date(Date.now() + 30 * 60 * 1000), // 30 min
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

  async listMemberships(
    organizationId: string,
    studentId: string,
    query: { offset?: number; limit?: number },
  ): Promise<MembershipListResponse> {
    const student = await this.prisma.student.findFirst({
      where: {
        id: studentId,
        organization_id: organizationId,
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;

    const [total, items] = await Promise.all([
      this.prisma.groupMembership.count({
        where: {
          student_id: studentId,
          organization_id: organizationId,
        },
      }),
      this.prisma.groupMembership.findMany({
        where: {
          student_id: studentId,
          organization_id: organizationId,
        },
        include: {
          group: true,
        },
        orderBy: [{ joined_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    const membershipViews: MembershipView[] = items.map((m) => ({
      id: m.id,
      groupId: m.group_id,
      groupName: m.group.name,
      joinedAt: m.joined_at.toISOString(),
      leftAt: m.left_at ? m.left_at.toISOString() : null,
    }));

    return {
      items: membershipViews,
      total,
      offset,
      limit,
    };
  }

  async transferStudentGroup(
    organizationId: string,
    studentId: string,
    groupId: string,
    confirmLostRetries?: boolean,
  ): Promise<StudentView> {
    const student = await this.prisma.student.findFirst({
      where: {
        id: studentId,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    if (student.approval_status !== ApprovalStatus.approved) {
      throw new ConflictException({
        statusCode: 409,
        code: 'STUDENT_NOT_APPROVED',
        message: 'El alumno no ha sido aprobado',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        const lockedGroups = await tx.$queryRaw<Array<{ id: string; archived_at: Date | null }>>`
          SELECT id, archived_at
          FROM groups
          WHERE id = ${groupId}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        const lockedGroup = lockedGroups[0];
        if (!lockedGroup) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'NOT_FOUND',
            message: 'Grupo de destino no encontrado',
          });
        }
        if (lockedGroup.archived_at !== null) {
          throw new ConflictException({
            statusCode: 409,
            code: 'GROUP_ARCHIVED',
            message: 'El grupo de destino está archivado',
          });
        }
      }

      const destinationGroup = await tx.group.findFirst({
        where: {
          id: groupId,
          organization_id: organizationId,
        },
      });

      if (!destinationGroup) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Grupo de destino no encontrado',
        });
      }

      if (destinationGroup.archived_at !== null) {
        throw new ConflictException({
          statusCode: 409,
          code: 'GROUP_ARCHIVED',
          message: 'El grupo de destino está archivado',
        });
      }

      const currentActive = await tx.groupMembership.findFirst({
        where: {
          student_id: studentId,
          left_at: null,
          organization_id: organizationId,
        },
      });

      // Repeating active destination doesn't add history (RF-13)
      if (currentActive && currentActive.group_id === groupId) {
        return;
      }

      const now = new Date();

      // Check unconsumed retries in current group (RF-9, Decision 131, QA-07)
      if (currentActive && !confirmLostRetries && tx.attempt) {
        const unconsumedAttempts = await tx.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: studentId,
            assignment_id: { not: null },
            retry_granted_at: { not: null },
            status: AttemptStatus.graded,
            next_attempt: null,
            assignment: {
              group_id: currentActive.group_id,
              cancelled_at: null,
            },
          },
          include: {
            assignment: {
              include: {
                activity: true,
              },
            },
          },
        });

        const activeUnconsumed = unconsumedAttempts.filter((att) => {
          if (!att.assignment) return false;
          const effectiveDue = att.retry_extend_until ?? att.assignment.due_at;
          return effectiveDue === null || effectiveDue > now;
        });

        if (activeUnconsumed.length > 0) {
          const affectedActivities = activeUnconsumed.map((att) => ({
            assignmentId: att.assignment_id!,
            activityId: att.assignment!.activity_id,
            activityTitle: att.assignment!.activity.title,
            effectiveDueAt: (att.retry_extend_until ?? att.assignment!.due_at).toISOString(),
            attemptNumber: att.attempt_number,
          }));

          throw new ConflictException({
            statusCode: 409,
            code: 'UNCONSUMED_RETRY_WARNING',
            message:
              'El alumno tiene reintentos concedidos pendientes en este grupo que se perderán al transferirlo.',
            details: {
              affectedActivities,
            },
          });
        }
      }

      // If confirming lost retries, atomically revoke unconsumed retries in current group (QA-07)
      if (currentActive && confirmLostRetries && tx.attempt) {
        const attemptsToRevoke = await tx.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: studentId,
            assignment_id: { not: null },
            retry_granted_at: { not: null },
            status: AttemptStatus.graded,
            next_attempt: null,
            assignment: {
              group_id: currentActive.group_id,
            },
          },
          select: { id: true },
        });

        if (attemptsToRevoke.length > 0) {
          const ids = attemptsToRevoke.map((a) => a.id);
          await tx.attempt.updateMany({
            where: {
              id: { in: ids },
              organization_id: organizationId,
            },
            data: {
              retry_granted_at: null,
              retry_granted_by: null,
              retry_extend_until: null,
            },
          });
        }
      }

      if (currentActive) {
        await tx.groupMembership.update({
          where: { id: currentActive.id, organization_id: organizationId },
          data: { left_at: now },
        });
      }

      await tx.groupMembership.create({
        data: {
          organization_id: organizationId,
          group_id: groupId,
          student_id: studentId,
          joined_at: now,
          left_at: null,
        },
      });
    });

    return this.getStudent(organizationId, studentId);
  }

  async changeStudentEmail(
    organizationId: string,
    actorUserId: string,
    studentId: string,
    newEmail: string,
  ): Promise<MessageResponse> {
    const student = await this.prisma.student.findFirst({
      where: {
        id: studentId,
        organization_id: organizationId,
      },
      include: {
        user: { select: { name: true, email: true, locked_until: true } },
      },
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

    // Check global uniqueness across all tenants (RF-3, SEC-09d)
    // guardrails-ignore G-A06: verificación de unicidad global de correo en cambio de correo de estudiante
    const existingUser = await TenantContext.runBypass(async () => {
      return this.prisma.user.findFirst({
        where: { email: normalizedEmail },
      });
    });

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
            details: {
              old_email: student.user.email,
              new_email: normalizedEmail,
            },
          },
        });

        await tx.passwordResetToken.deleteMany({
          where: { user_id: student.user_id, organization_id: organizationId },
        });

        await tx.emailChangeRequest.deleteMany({
          where: { user_id: student.user_id, organization_id: organizationId },
        });

        await tx.authSession.updateMany({
          where: {
            user_id: student.user_id,
            organization_id: organizationId,
            revoked_at: null,
          },
          data: {
            revoked_at: new Date(),
          },
        });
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

    // Post-commit: send notification to both new and old emails (RF-20, architecture §7.3)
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

  async deleteStudentCascade(organizationId: string, studentId: string): Promise<void> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      include: {
        user: { select: { id: true, name: true, email: true, locked_until: true } },
        memberships: { select: { id: true, group_id: true, joined_at: true, left_at: true } },
        attempts: {
          select: { id: true },
        },
        media_assets: { select: { id: true, key: true, converted_key: true } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'STUDENT_NOT_FOUND',
        message: 'Alumno no encontrado',
      });
    }

    // Step 1: Freeze historical denominator (RF-25, Decision 34 §14, Decision 73)
    for (const membership of student.memberships) {
      const assignments = await this.prisma.assignment.findMany({
        where: {
          organization_id: organizationId,
          group_id: membership.group_id,
          historical_student_count: null,
          opens_at: { lte: membership.left_at ?? new Date(8640000000000000) },
          due_at: { gte: membership.joined_at },
        },
      });

      for (const assignment of assignments) {
        // Count distinct students who had a membership in this group overlapping [opens_at, due_at]
        const overlappingMemberships = await this.prisma.groupMembership.findMany({
          where: {
            organization_id: organizationId,
            group_id: assignment.group_id,
            joined_at: { lte: assignment.due_at },
            OR: [
              { left_at: null },
              { left_at: { gte: assignment.opens_at } },
            ],
          },
          select: { student_id: true },
        });

        const distinctStudentIds = new Set(overlappingMemberships.map((m) => m.student_id));
        await this.prisma.assignment.update({
          where: { id: assignment.id, organization_id: organizationId },
          data: { historical_student_count: distinctStudentIds.size },
        });
      }
    }

    // Step 2: Persist durable pending_delete state BEFORE deleting R2 objects (Architecture §8.4, Decision 103, RT-09)
    if (
      student.media_assets.length > 0 &&
      typeof this.prisma.mediaAsset?.updateMany === 'function'
    ) {
      await this.prisma.mediaAsset.updateMany({
        where: {
          organization_id: organizationId,
          student_id: studentId,
          status: { not: MediaAssetStatus.deleted },
        },
        data: { status: MediaAssetStatus.pending_delete },
      });
    }

    // Step 2b: Delete R2 storage objects idempotently with per-asset durable progress BEFORE database cascade
    if (this.mediaService) {
      let deletedCount = 0;
      for (const media of student.media_assets) {
        if ('status' in media && media.status === MediaAssetStatus.deleted) {
          deletedCount++;
          continue;
        }
        try {
          await this.mediaService.deleteFile(media.key);
          if (media.converted_key) {
            await this.mediaService.deleteFile(media.converted_key);
          }
          if (typeof this.prisma.mediaAsset?.update === 'function') {
            await this.prisma.mediaAsset.update({
              where: { id: media.id, organization_id: organizationId },
              data: { status: MediaAssetStatus.deleted, deleted_at: new Date() },
            });
          }
          deletedCount++;
        } catch (err: unknown) {
          this.logger.warn(
            `Borrado R2 incompleto en baja de alumno (${deletedCount}/${student.media_assets.length} assets eliminados; assetId=${media.id})`,
          );
          throw err;
        }
      }
    }

    // Step 3: Relational database cascade in transaction (P2-03, T3.11)
    const attemptIds = student.attempts.map((a) => a.id);

    await this.prisma.$transaction(async (tx) => {
      // Redact AuditLog and disconnect target_student_id (RF-26, Decision 92, T3.11)
      const logs = await tx.auditLog.findMany({
        where: {
          organization_id: organizationId,
          target_student_id: studentId,
        },
      });

      for (const log of logs) {
        const details = isRecord(log.details) ? log.details : {};
        const redactedDetails: Record<string, string | number | boolean> = {};
        for (const [k, v] of Object.entries(details)) {
          if (typeof v === 'string') {
            redactedDetails[k] = v.includes('@') ? '[REDACTADO]' : v;
          } else if (typeof v === 'number' || typeof v === 'boolean') {
            redactedDetails[k] = v;
          }
        }

        await tx.auditLog.update({
          where: { id: log.id, organization_id: organizationId },
          data: {
            target_student_id: null,
            details: redactedDetails,
          },
        });
      }

      if (attemptIds.length > 0) {
        await tx.review.deleteMany({
          where: { organization_id: organizationId, attempt_id: { in: attemptIds } },
        });
      }

      await tx.progressEvent.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });

      await tx.badgeAward.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });

      await tx.attempt.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });

      await tx.groupMembership.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });

      await tx.mediaAsset.deleteMany({
        where: { organization_id: organizationId, student_id: studentId },
      });

      await tx.authSession.deleteMany({
        where: { organization_id: organizationId, user_id: student.user_id },
      });

      await tx.passwordResetToken.deleteMany({
        where: { organization_id: organizationId, user_id: student.user_id },
      });

      await tx.emailChangeRequest.deleteMany({
        where: { organization_id: organizationId, user_id: student.user_id },
      });

      await tx.student.delete({
        where: { id: studentId, organization_id: organizationId },
      });

      await tx.user.delete({
        where: { id: student.user_id, organization_id: organizationId },
      });
    });
  }
}
