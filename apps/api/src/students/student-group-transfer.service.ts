import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  MembershipListResponse,
  MembershipView,
  StudentView,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { ApproveStudentDto } from './dto/students.dto';
import { validateCivilBirthDate } from '../common/utils/identity.utils';
import { mapStudentToView } from './student-cascade.helper';

@Injectable()
export class StudentGroupTransferService {
  private readonly webBaseUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {
    this.webBaseUrl = this.configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');
  }

  private async fetchStudentView(organizationId: string, id: string): Promise<StudentView> {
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

  async approveStudent(
    organizationId: string,
    id: string,
    dto: ApproveStudentDto,
  ): Promise<StudentView> {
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

    if (student.approval_status !== ApprovalStatus.pending_approval) {
      throw new ConflictException({
        statusCode: 409,
        code: 'STUDENT_NOT_PENDING',
        message: 'La solicitud ya no está pendiente. Actualiza la lista',
      });
    }

    let nextAgeSegment = student.age_segment;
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

    const txResult = await this.prisma.$transaction(async (tx) => {
      const groupDelegate = 'group' in tx && tx.group ? tx.group : this.prisma.group;
      const group = await groupDelegate.findFirst({
        where: { id: dto.groupId, organization_id: organizationId },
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
          guardian_contact:
            dto.guardianContact !== undefined ? dto.guardianContact?.trim() || null : undefined,
          ...(dto.guardianEmail !== undefined
            ? {
                guardian_email:
                  dto.guardianEmail === null
                    ? null
                    : dto.guardianEmail.trim().toLowerCase() || null,
                guardian_summary_enabled: false,
                guardian_summary_unsubscribed_at: null,
              }
            : {}),
        },
      });

      if (updateResult.count === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'STUDENT_NOT_PENDING',
          message: 'La solicitud ya no está pendiente. Actualiza la lista',
        });
      }

      const existingActiveMembership = await tx.groupMembership.findFirst({
        where: { student_id: student.id, organization_id: organizationId, left_at: null },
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

      return {
        groupName: typeof group.name === 'string' ? group.name : undefined,
      };
    });

    await this.mailService.sendMail({
      template: 'approved',
      to: student.user.email,
      variables: {
        loginUrl: `${this.webBaseUrl}/login`,
        studentName: student.user.name,
        groupName: txResult?.groupName,
        webBaseUrl: this.webBaseUrl,
      },
      idempotencyKey: `approved/${student.id}`,
    });

    return this.fetchStudentView(organizationId, id);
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

  async listMemberships(
    organizationId: string,
    studentId: string,
    query: { offset?: number; limit?: number },
  ): Promise<MembershipListResponse> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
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
        where: { student_id: studentId, organization_id: organizationId },
      }),
      this.prisma.groupMembership.findMany({
        where: { student_id: studentId, organization_id: organizationId },
        include: { group: true },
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

    return { items: membershipViews, total, offset, limit };
  }

  async transferStudentGroup(
    organizationId: string,
    studentId: string,
    groupId: string,
    confirmLostRetries?: boolean,
  ): Promise<StudentView> {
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
        where: { id: groupId, organization_id: organizationId },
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
        where: { student_id: studentId, left_at: null, organization_id: organizationId },
      });

      if (currentActive && currentActive.group_id === groupId) {
        return;
      }

      const now = new Date();

      if (currentActive && !confirmLostRetries && tx.attempt) {
        const unconsumedAttempts = await tx.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: studentId,
            assignment_id: { not: null },
            retry_granted_at: { not: null },
            status: AttemptStatus.graded,
            next_attempt: null,
            assignment: { group_id: currentActive.group_id, cancelled_at: null },
          },
          include: { assignment: { include: { activity: true } } },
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
            details: { affectedActivities },
          });
        }
      }

      if (currentActive && confirmLostRetries && tx.attempt) {
        const attemptsToRevoke = await tx.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: studentId,
            assignment_id: { not: null },
            retry_granted_at: { not: null },
            status: AttemptStatus.graded,
            next_attempt: null,
            assignment: { group_id: currentActive.group_id },
          },
          select: { id: true },
        });

        if (attemptsToRevoke.length > 0) {
          await tx.attempt.updateMany({
            where: { id: { in: attemptsToRevoke.map((a) => a.id) }, organization_id: organizationId },
            data: { retry_granted_at: null, retry_granted_by: null, retry_extend_until: null },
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

    return this.fetchStudentView(organizationId, studentId);
  }
}
