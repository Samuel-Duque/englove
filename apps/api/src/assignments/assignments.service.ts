import {
  Injectable,
  NotFoundException,
  BadRequestException,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ApprovalStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UNIT_REF_SELECT, toUnitRef } from '../units/unit-ref.helper';
import {
  ASSIGNMENT_CLONE_BATCH_MAX,
  ActivityStatus,
  AssignmentAvailability,
  AssignmentListResponse,
  AssignmentView,
  CloneAssignmentsBatchResponse,
  CreateAssignmentResponse,
  deriveAssignmentAvailability,
} from '@upward-english/shared';
import {
  AssignmentQueryDto,
  CloneAssignmentsBatchDto,
  CreateAssignmentDto,
  isValidIsoWithTimezone,
} from './dto/assignments.dto';

const MAX_CALENDAR_WINDOW_MS = 180 * 24 * 60 * 60 * 1000;

@Injectable()
export class AssignmentsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Computes the authoritative denominator of approved students obligated by membership overlap
   * with [opens_at, due_at] (SPEC-04 §4, RF-10, Decision 151 / PROP-S11-02), without mutating
   * historical_student_count or exposing student PII.
   */
  private async computeObligatedStudentCounts(
    client: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    rows: ReadonlyArray<{
      id: string;
      group_id: string;
      opens_at: Date;
      due_at: Date;
      historical_student_count: number | null;
    }>,
    now: Date,
  ): Promise<Map<string, number>> {
    const result = new Map<string, number>();
    if (rows.length === 0) return result;

    const groupIds = Array.from(new Set(rows.map((r) => r.group_id)));
    const minOpensAt = new Date(Math.min(...rows.map((r) => r.opens_at.getTime())));
    const maxDueAt = new Date(Math.max(...rows.map((r) => r.due_at.getTime())));

    const memberships = await client.groupMembership.findMany({
      where: {
        organization_id: organizationId,
        group_id: { in: groupIds },
        joined_at: { lte: maxDueAt },
        OR: [{ left_at: null }, { left_at: { gt: minOpensAt } }],
        student: {
          organization_id: organizationId,
          approval_status: ApprovalStatus.approved,
        },
      },
      select: {
        group_id: true,
        student_id: true,
        joined_at: true,
        left_at: true,
      },
    });

    const membershipsByGroup = new Map<
      string,
      Array<{ student_id: string; joined_at: Date; left_at: Date | null }>
    >();
    for (const m of memberships) {
      const list = membershipsByGroup.get(m.group_id);
      if (list) {
        list.push(m);
      } else {
        membershipsByGroup.set(m.group_id, [m]);
      }
    }

    for (const row of rows) {
      const groupMemberships = membershipsByGroup.get(row.group_id) ?? [];
      const distinctStudentIds = new Set<string>();

      for (const m of groupMemberships) {
        const joinedBeforeDue = m.joined_at.getTime() <= row.due_at.getTime();
        const leftAfterOpens =
          m.left_at === null || m.left_at.getTime() > row.opens_at.getTime();
        const nonZeroStay =
          m.left_at === null || m.joined_at.getTime() < m.left_at.getTime();

        if (joinedBeforeDue && leftAfterOpens && nonZeroStay) {
          distinctStudentIds.add(m.student_id);
        }
      }

      const overlapCount = distinctStudentIds.size;
      const isClosed = row.due_at.getTime() < now.getTime();
      const obligatedCount =
        row.historical_student_count !== null
          ? isClosed
            ? row.historical_student_count
            : Math.max(row.historical_student_count, overlapCount)
          : overlapCount;

      result.set(row.id, obligatedCount);
    }

    return result;
  }

  async createAssignments(
    organizationId: string,
    dto: CreateAssignmentDto,
  ): Promise<CreateAssignmentResponse> {
    // 1. Format & date validation
    if (!isValidIsoWithTimezone(dto.opensAt) || !isValidIsoWithTimezone(dto.dueAt)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisa la fecha y la hora',
      });
    }

    if (!Array.isArray(dto.groupIds) || dto.groupIds.length === 0) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Selecciona al menos un grupo',
      });
    }

    if (new Set(dto.groupIds).size !== dto.groupIds.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Selecciona cada grupo una sola vez',
      });
    }

    const opensAtDate = new Date(dto.opensAt);
    const dueAtDate = new Date(dto.dueAt);

    if (opensAtDate.getTime() >= dueAtDate.getTime()) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'La apertura debe ser anterior al cierre',
      });
    }

    // Atomic interactive transaction (RF-2, RF-3, RF-5, Decision 99)
    return await this.prisma.$transaction(async (tx) => {
      // 2. References & Tenant check inside transaction (order: format -> tenant references -> assignable -> duplicates)
      const activity = await tx.activity.findFirst({
        where: {
          id: dto.activityId,
          organization_id: organizationId,
        },
        include: {
          unit: {
            select: UNIT_REF_SELECT,
          },
        },
      });

      if (!activity) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'No encontramos esta asignación o alguno de los recursos seleccionados',
        });
      }

      // Sort group IDs deterministically to prevent deadlocks across concurrent multi-group batches
      const sortedGroupIds = [...dto.groupIds].sort();

      // Transaction-scoped advisory locks per (tenant, activity, group) in deterministic order
      // to guarantee serialization and prevent race conditions on active duplicate check (SPEC-04 §6, Decision 99).
      // Uses a 64-bit uniform integer hash derived from md5 to eliminate collision risks.
      for (const grpId of sortedGroupIds) {
        if ('$executeRaw' in tx && typeof tx.$executeRaw === 'function') {
          const lockKey = `assign:${organizationId}:${dto.activityId}:${grpId}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(('x' || substr(md5(${lockKey}), 1, 16))::bit(64)::bigint)`;
        }
      }

      const groups = await tx.group.findMany({
        where: {
          id: { in: sortedGroupIds },
          organization_id: organizationId,
        },
      });

      if (groups.length !== dto.groupIds.length) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'No encontramos esta asignación o alguno de los recursos seleccionados',
        });
      }

      // 3. Assignable check
      if (activity.type === 'game') {
        throw new HttpException(
          {
            statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
            code: 'GAME_ASSIGNMENT_NOT_ALLOWED',
            message: 'Los microjuegos están abiertos a todos los alumnos y no se asignan a grupos',
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      if (activity.status !== ActivityStatus.published) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'ACTIVITY_NOT_ASSIGNABLE',
            message: 'Solo puedes asignar actividades publicadas',
          },
          HttpStatus.CONFLICT,
        );
      }

      const archivedGroup = groups.find((g) => g.archived_at !== null);
      if (archivedGroup) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'GROUP_ARCHIVED',
            message: 'Uno de los grupos fue archivado. Elige un grupo activo',
          },
          HttpStatus.CONFLICT,
        );
      }

      // 4. Duplicate check inside transaction (RF-5, decision 99)
      const now = new Date();

      const activeExisting = await tx.assignment.findFirst({
        where: {
          organization_id: organizationId,
          activity_id: dto.activityId,
          group_id: { in: dto.groupIds },
          cancelled_at: null,
          due_at: { gte: now },
        },
      });

      if (activeExisting) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'ASSIGNMENT_ALREADY_ACTIVE',
            message:
              'La actividad ya tiene una asignación activa en uno de los grupos seleccionados',
          },
          HttpStatus.CONFLICT,
        );
      }

      const groupMap = new Map(groups.map((g) => [g.id, g]));
      const createdRows: Array<{
        id: string;
        group_id: string;
        opens_at: Date;
        due_at: Date;
        cancelled_at: Date | null;
        historical_student_count: number | null;
        created_at: Date;
        updated_at: Date;
      }> = [];

      // Create in original order of dto.groupIds (SPEC-04 §5)
      for (const groupId of dto.groupIds) {
        const created = await tx.assignment.create({
          data: {
            organization_id: organizationId,
            activity_id: dto.activityId,
            group_id: groupId,
            opens_at: opensAtDate,
            due_at: dueAtDate,
            cancelled_at: null,
            historical_student_count: null,
          },
        });
        createdRows.push(created);
      }

      const obligatedCounts = await this.computeObligatedStudentCounts(
        tx,
        organizationId,
        createdRows,
        now,
      );

      const createdItems: AssignmentView[] = createdRows.map((created) => {
        const grp = groupMap.get(created.group_id)!;
        return {
          id: created.id,
          activity: {
            id: activity.id,
            title: activity.title,
            type: activity.type,
            level: activity.level,
            version: activity.version,
            status: activity.status,
            unit: toUnitRef(activity.unit),
          },
          group: {
            id: grp.id,
            name: grp.name,
            archivedAt: grp.archived_at ? grp.archived_at.toISOString() : null,
          },
          opensAt: created.opens_at.toISOString(),
          dueAt: created.due_at.toISOString(),
          cancelledAt: null,
          historicalStudentCount: null,
          obligatedStudentCount: obligatedCounts.get(created.id) ?? 0,
          availability: deriveAssignmentAvailability(
            now,
            created.opens_at,
            created.due_at,
            null,
          ),
          createdAt: created.created_at.toISOString(),
          updatedAt: created.updated_at.toISOString(),
        };
      });

      return { items: createdItems };
    });
  }

  async cloneBatch(
    organizationId: string,
    dto: CloneAssignmentsBatchDto,
  ): Promise<CloneAssignmentsBatchResponse> {
    if (!isValidIsoWithTimezone(dto.anchorOpensAt)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Revisa la fecha y hora de inicio para el grupo destino',
      });
    }

    if (
      !Array.isArray(dto.sourceAssignmentIds) ||
      dto.sourceAssignmentIds.length === 0 ||
      dto.sourceAssignmentIds.length > ASSIGNMENT_CLONE_BATCH_MAX
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `Selecciona entre 1 y ${ASSIGNMENT_CLONE_BATCH_MAX} asignaciones`,
      });
    }

    if (new Set(dto.sourceAssignmentIds).size !== dto.sourceAssignmentIds.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Selecciona cada asignación una sola vez',
      });
    }

    const anchorOpensAt = new Date(dto.anchorOpensAt);

    return await this.prisma.$transaction(async (tx) => {
      const targetGroup = await tx.group.findFirst({
        where: {
          id: dto.targetGroupId,
          organization_id: organizationId,
        },
      });

      if (!targetGroup) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'No encontramos el grupo destino',
        });
      }

      if (targetGroup.archived_at !== null) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'GROUP_ARCHIVED',
            message: 'El grupo destino está archivado. Elige un grupo activo',
          },
          HttpStatus.CONFLICT,
        );
      }

      const sourceRows = await tx.assignment.findMany({
        where: {
          organization_id: organizationId,
          id: { in: dto.sourceAssignmentIds },
        },
        include: {
          activity: {
            include: {
              unit: { select: UNIT_REF_SELECT },
            },
          },
        },
      });

      if (sourceRows.length !== dto.sourceAssignmentIds.length) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'No encontramos una o más de las asignaciones seleccionadas',
        });
      }

      const sourceById = new Map(sourceRows.map((row) => [row.id, row]));
      const orderedSources = dto.sourceAssignmentIds.map((id) => sourceById.get(id)!);

      const seenActivityIds = new Set<string>();
      for (const src of orderedSources) {
        if (seenActivityIds.has(src.activity_id)) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: 'El lote contiene dos asignaciones de la misma actividad',
          });
        }
        seenActivityIds.add(src.activity_id);

        if (src.activity.type === 'game') {
          throw new HttpException(
            {
              statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
              code: 'GAME_ASSIGNMENT_NOT_ALLOWED',
              message: 'Los microjuegos están abiertos a todos los alumnos y no se asignan a grupos',
            },
            HttpStatus.UNPROCESSABLE_ENTITY,
          );
        }

        if (src.activity.status !== ActivityStatus.published) {
          throw new HttpException(
            {
              statusCode: HttpStatus.CONFLICT,
              code: 'ACTIVITY_NOT_ASSIGNABLE',
              message: 'Solo puedes clonar asignaciones cuyas actividades sigan publicadas',
            },
            HttpStatus.CONFLICT,
          );
        }
      }

      const now = new Date();
      const minOpensAtMs = Math.min(...orderedSources.map((src) => src.opens_at.getTime()));
      const shiftedPlan = orderedSources.map((src) => {
        const offsetFromFirstMs = src.opens_at.getTime() - minOpensAtMs;
        const durationMs = src.due_at.getTime() - src.opens_at.getTime();
        const newOpensAt = new Date(anchorOpensAt.getTime() + offsetFromFirstMs);
        const newDueAt = new Date(newOpensAt.getTime() + durationMs);
        return { src, newOpensAt, newDueAt };
      });

      const hasExpiredOrInvalid = shiftedPlan.some(
        (entry) =>
          entry.newOpensAt.getTime() >= entry.newDueAt.getTime() ||
          entry.newDueAt.getTime() <= now.getTime(),
      );
      if (hasExpiredOrInvalid) {
        throw new HttpException(
          {
            statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
            code: 'ASSIGNMENT_CLONE_DATES_EXPIRED',
            message:
              'Con la fecha elegida, una o más tareas quedarían ya vencidas. Elige una fecha de inicio más reciente.',
          },
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      // Deterministic lock acquisition order prevents deadlocks across concurrent clone batches
      const sortedActivityIds = Array.from(seenActivityIds).sort();
      for (const actId of sortedActivityIds) {
        if ('$executeRaw' in tx && typeof tx.$executeRaw === 'function') {
          const lockKey = `assign:${organizationId}:${actId}:${dto.targetGroupId}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(('x' || substr(md5(${lockKey}), 1, 16))::bit(64)::bigint)`;
        }
      }

      const activeConflicts = await tx.assignment.findMany({
        where: {
          organization_id: organizationId,
          group_id: dto.targetGroupId,
          activity_id: { in: sortedActivityIds },
          cancelled_at: null,
          due_at: { gte: now },
        },
        select: { id: true, activity_id: true },
      });

      if (activeConflicts.length > 0) {
        throw new HttpException(
          {
            statusCode: HttpStatus.CONFLICT,
            code: 'ASSIGNMENT_ALREADY_ACTIVE',
            message:
              'Una o más actividades ya tienen una asignación activa en el grupo destino',
          },
          HttpStatus.CONFLICT,
        );
      }

      const activityById = new Map(
        shiftedPlan.map((entry) => [entry.src.activity_id, entry.src.activity]),
      );

      const createdEntities = await tx.assignment.createManyAndReturn({
        data: shiftedPlan.map((entry) => ({
          organization_id: organizationId,
          activity_id: entry.src.activity_id,
          group_id: dto.targetGroupId,
          opens_at: entry.newOpensAt,
          due_at: entry.newDueAt,
          cancelled_at: null,
          historical_student_count: null,
        })),
      });

      const createdRows: Array<{
        id: string;
        group_id: string;
        opens_at: Date;
        due_at: Date;
        cancelled_at: Date | null;
        historical_student_count: number | null;
        created_at: Date;
        updated_at: Date;
        activity: (typeof orderedSources)[number]['activity'];
      }> = [];

      for (const created of createdEntities) {
        const activity = activityById.get(created.activity_id);
        if (!activity) continue;
        createdRows.push({ ...created, activity });
      }

      const obligatedCounts = await this.computeObligatedStudentCounts(
        tx,
        organizationId,
        createdRows,
        now,
      );

      const items: AssignmentView[] = createdRows.map((created) => ({
        id: created.id,
        activity: {
          id: created.activity.id,
          title: created.activity.title,
          type: created.activity.type,
          level: created.activity.level,
          version: created.activity.version,
          status: created.activity.status,
          unit: toUnitRef(created.activity.unit),
        },
        group: {
          id: targetGroup.id,
          name: targetGroup.name,
          archivedAt: null,
        },
        opensAt: created.opens_at.toISOString(),
        dueAt: created.due_at.toISOString(),
        cancelledAt: null,
        historicalStudentCount: null,
        obligatedStudentCount: obligatedCounts.get(created.id) ?? 0,
        availability: deriveAssignmentAvailability(now, created.opens_at, created.due_at, null),
        createdAt: created.created_at.toISOString(),
        updatedAt: created.updated_at.toISOString(),
      }));

      return { items, count: items.length };
    });
  }

  async listAssignments(
    organizationId: string,
    query: AssignmentQueryDto,
  ): Promise<AssignmentListResponse> {
    const hasFrom = query.from !== undefined;
    const hasTo = query.to !== undefined;
    if (hasFrom !== hasTo) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debes enviar tanto from como to para consultar el calendario',
      });
    }

    let windowFrom: Date | null = null;
    let windowTo: Date | null = null;
    if (hasFrom && hasTo && query.from && query.to) {
      if (!isValidIsoWithTimezone(query.from) || !isValidIsoWithTimezone(query.to)) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Revisa el rango de fechas del calendario',
        });
      }
      windowFrom = new Date(query.from);
      windowTo = new Date(query.to);
      if (windowFrom.getTime() > windowTo.getTime()) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'La fecha inicial no puede ser posterior a la fecha final',
        });
      }
      if (windowTo.getTime() - windowFrom.getTime() > MAX_CALENDAR_WINDOW_MS) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'La ventana del calendario no puede superar 180 días',
        });
      }
    }

    const hasWindow = windowFrom !== null && windowTo !== null;
    const offset = query.offset ?? 0;
    const limit = query.limit ?? (hasWindow ? 200 : 20);
    if (!hasWindow && limit > 100) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El límite máximo sin rango de fechas es 100',
      });
    }

    if (query.groupId) {
      const group = await this.prisma.group.findFirst({
        where: {
          id: query.groupId,
          organization_id: organizationId,
        },
      });
      if (!group) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'No encontramos esta asignación o alguno de los recursos seleccionados',
        });
      }
    }

    const now = new Date();
    const where: Record<string, unknown> = {};

    if (query.groupId) {
      where.group_id = query.groupId;
    }

    if (query.unitId === 'none') {
      where.activity = { unit_id: null };
    } else if (query.unitId) {
      where.activity = { unit_id: query.unitId };
    }

    if (query.availability) {
      switch (query.availability) {
        case AssignmentAvailability.cancelled:
          where.cancelled_at = { not: null };
          break;
        case AssignmentAvailability.scheduled:
          where.cancelled_at = null;
          where.opens_at = { gt: now };
          break;
        case AssignmentAvailability.open:
          where.cancelled_at = null;
          where.opens_at = { lte: now };
          where.due_at = { gte: now };
          break;
        case AssignmentAvailability.closed:
          where.cancelled_at = null;
          where.due_at = { lt: now };
          break;
      }
    }

    if (windowFrom && windowTo) {
      where.AND = [{ opens_at: { lte: windowTo }, due_at: { gte: windowFrom } }];
    }

    const [total, rows] = await Promise.all([
      this.prisma.assignment.count({
        where: {
          organization_id: organizationId,
          ...where,
        },
      }),
      this.prisma.assignment.findMany({
        where: {
          organization_id: organizationId,
          ...where,
        },
        orderBy: hasWindow
          ? [{ due_at: 'asc' }, { opens_at: 'asc' }, { id: 'asc' }]
          : [{ due_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
        include: {
          activity: {
            select: {
              id: true,
              title: true,
              type: true,
              level: true,
              version: true,
              status: true,
              unit: {
                select: UNIT_REF_SELECT,
              },
            },
          },
          group: {
            select: {
              id: true,
              name: true,
              archived_at: true,
            },
          },
        },
      }),
    ]);

    const obligatedCounts = await this.computeObligatedStudentCounts(
      this.prisma,
      organizationId,
      rows,
      now,
    );

    const items: AssignmentView[] = rows.map((r) => ({
      id: r.id,
      activity: {
        id: r.activity.id,
        title: r.activity.title,
        type: r.activity.type,
        level: r.activity.level,
        version: r.activity.version,
        status: r.activity.status,
        unit: toUnitRef(r.activity.unit),
      },
      group: {
        id: r.group.id,
        name: r.group.name,
        archivedAt: r.group.archived_at ? r.group.archived_at.toISOString() : null,
      },
      opensAt: r.opens_at.toISOString(),
      dueAt: r.due_at.toISOString(),
      cancelledAt: r.cancelled_at ? r.cancelled_at.toISOString() : null,
      historicalStudentCount: r.historical_student_count,
      obligatedStudentCount: obligatedCounts.get(r.id) ?? 0,
      availability: deriveAssignmentAvailability(
        now,
        r.opens_at,
        r.due_at,
        r.cancelled_at,
      ),
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    }));

    return {
      items,
      total,
      offset,
      limit,
    };
  }

  async getAssignment(organizationId: string, id: string): Promise<AssignmentView> {
    const row = await this.prisma.assignment.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        activity: {
          select: {
            id: true,
            title: true,
            type: true,
            level: true,
            version: true,
            status: true,
            unit: {
              select: UNIT_REF_SELECT,
            },
          },
        },
        group: {
          select: {
            id: true,
            name: true,
            archived_at: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'No encontramos esta asignación o alguno de los recursos seleccionados',
      });
    }

    const now = new Date();
    const obligatedCounts = await this.computeObligatedStudentCounts(
      this.prisma,
      organizationId,
      [row],
      now,
    );

    return {
      id: row.id,
      activity: {
        id: row.activity.id,
        title: row.activity.title,
        type: row.activity.type,
        level: row.activity.level,
        version: row.activity.version,
        status: row.activity.status,
        unit: toUnitRef(row.activity.unit),
      },
      group: {
        id: row.group.id,
        name: row.group.name,
        archivedAt: row.group.archived_at ? row.group.archived_at.toISOString() : null,
      },
      opensAt: row.opens_at.toISOString(),
      dueAt: row.due_at.toISOString(),
      cancelledAt: row.cancelled_at ? row.cancelled_at.toISOString() : null,
      historicalStudentCount: row.historical_student_count,
      obligatedStudentCount: obligatedCounts.get(row.id) ?? 0,
      availability: deriveAssignmentAvailability(
        now,
        row.opens_at,
        row.due_at,
        row.cancelled_at,
      ),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    };
  }

  async cancelAssignment(organizationId: string, id: string): Promise<AssignmentView> {
    const row = await this.prisma.assignment.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        activity: {
          select: {
            id: true,
            title: true,
            type: true,
            level: true,
            version: true,
            status: true,
            unit: {
              select: UNIT_REF_SELECT,
            },
          },
        },
        group: {
          select: {
            id: true,
            name: true,
            archived_at: true,
          },
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'No encontramos esta asignación o alguno de los recursos seleccionados',
      });
    }

    let cancelledAt = row.cancelled_at;
    let updatedAt = row.updated_at;

    // Idempotent: retain the first cancelled_at timestamp (RF-11, decision 98)
    if (!cancelledAt) {
      const now = new Date();
      // Atomic conditional update scoped to organizationId to enforce multi-tenant isolation
      await this.prisma.assignment.updateMany({
        where: {
          id: row.id,
          organization_id: organizationId,
          cancelled_at: null,
        },
        data: {
          cancelled_at: now,
        },
      });

      const reloaded = await this.prisma.assignment.findFirst({
        where: {
          id: row.id,
          organization_id: organizationId,
        },
      });

      if (reloaded) {
        cancelledAt = reloaded.cancelled_at;
        updatedAt = reloaded.updated_at;
      } else {
        cancelledAt = now;
      }
    }

    const obligatedCounts = await this.computeObligatedStudentCounts(
      this.prisma,
      organizationId,
      [row],
      new Date(),
    );

    return {
      id: row.id,
      activity: {
        id: row.activity.id,
        title: row.activity.title,
        type: row.activity.type,
        level: row.activity.level,
        version: row.activity.version,
        status: row.activity.status,
        unit: toUnitRef(row.activity.unit),
      },
      group: {
        id: row.group.id,
        name: row.group.name,
        archivedAt: row.group.archived_at ? row.group.archived_at.toISOString() : null,
      },
      opensAt: row.opens_at.toISOString(),
      dueAt: row.due_at.toISOString(),
      cancelledAt: cancelledAt ? cancelledAt.toISOString() : null,
      historicalStudentCount: row.historical_student_count,
      obligatedStudentCount: obligatedCounts.get(row.id) ?? 0,
      availability: AssignmentAvailability.cancelled,
      createdAt: row.created_at.toISOString(),
      updatedAt: updatedAt.toISOString(),
    };
  }
}
