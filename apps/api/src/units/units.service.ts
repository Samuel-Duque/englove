import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  Level,
  UNIT_DESCRIPTION_MAX_LENGTH,
  UNIT_MAX_ACTIVE_PER_LEVEL,
  UNIT_MAX_ACTIVE_PER_ORG,
  UNIT_TITLE_MAX_LENGTH,
  UnitListResponse,
  UnitView,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateUnitDto,
  ReorderUnitsDto,
  UnitsQueryDto,
  UpdateUnitDto,
} from './dto/units.dto';

interface UnitRowWithCount {
  id: string;
  level: Level | string;
  title: string;
  description: string | null;
  position: number;
  archived_at: Date | null;
  created_by: string;
  created_at: Date;
  updated_at: Date;
  _count?: { activities: number };
}

function isLevel(val: unknown): val is Level {
  return (
    val === Level.A1 ||
    val === Level.A2 ||
    val === Level.B1 ||
    val === Level.B2
  );
}

@Injectable()
export class UnitsService {
  constructor(private readonly prisma: PrismaService) {}

  private toView(unit: UnitRowWithCount): UnitView {
    const level: Level = isLevel(unit.level) ? unit.level : Level.A1;
    return {
      id: unit.id,
      title: unit.title,
      level,
      position: unit.position,
      // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
      archivedAt: unit.archived_at ? unit.archived_at.toISOString() : null,
      description: unit.description,
      activitiesCount: unit._count?.activities ?? 0,
      createdBy: unit.created_by,
      // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
      createdAt: unit.created_at.toISOString(),
      // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
      updatedAt: unit.updated_at.toISOString(),
    };
  }

  private async acquireAdvisoryLock(
    tx: Prisma.TransactionClient,
    lockKey: string,
  ): Promise<void> {
    if ('$executeRaw' in tx && typeof tx.$executeRaw === 'function') {
      // guardrails-ignore G-A07: bloqueo transaccional pg_advisory_xact_lock con clave que incluye organizationId
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(('x' || substr(md5(${lockKey}), 1, 16))::bit(64)::bigint)`;
    }
  }

  private normalizeDescription(description: string | null | undefined): string | null | undefined {
    if (description === undefined) return undefined;
    if (description === null) return null;
    const trimmed = description.trim();
    if (trimmed.length > UNIT_DESCRIPTION_MAX_LENGTH) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `La descripción no puede superar ${UNIT_DESCRIPTION_MAX_LENGTH} caracteres`,
      });
    }
    return trimmed.length > 0 ? trimmed : null;
  }

  async list(
    organizationId: string,
    query: UnitsQueryDto = {},
  ): Promise<UnitListResponse> {
    const where: Prisma.UnitWhereInput = {
      organization_id: organizationId,
      ...(query.level ? { level: query.level } : {}),
      ...(query.includeArchived ? {} : { archived_at: null }),
    };

    const items = await this.prisma.unit.findMany({
      where: {
        organization_id: organizationId,
        ...where,
      },
      include: { _count: { select: { activities: true } } },
      orderBy: [{ position: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
    });

    return {
      items: items.map((item) => this.toView(item)),
      total: items.length,
    };
  }

  async create(
    organizationId: string,
    userId: string,
    dto: CreateUnitDto,
  ): Promise<UnitView> {
    const trimmedTitle = dto.title.trim();
    if (trimmedTitle.length < 1 || trimmedTitle.length > UNIT_TITLE_MAX_LENGTH) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: `El título debe tener entre 1 y ${UNIT_TITLE_MAX_LENGTH} caracteres`,
      });
    }
    const normalizedDescription = this.normalizeDescription(dto.description) ?? null;

    return this.prisma.$transaction(async (tx) => {
      await this.acquireAdvisoryLock(tx, `units:org:${organizationId}`);

      const [orgActiveCount, levelActiveCount] = await Promise.all([
        tx.unit.count({
          where: {
            organization_id: organizationId,
            archived_at: null,
          },
        }),
        tx.unit.count({
          where: {
            organization_id: organizationId,
            level: dto.level,
            archived_at: null,
          },
        }),
      ]);

      if (orgActiveCount >= UNIT_MAX_ACTIVE_PER_ORG) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_LIMIT_REACHED',
          message: `Alcanzaste el límite de ${UNIT_MAX_ACTIVE_PER_ORG} unidades activas por organización`,
        });
      }

      if (levelActiveCount >= UNIT_MAX_ACTIVE_PER_LEVEL) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_LIMIT_REACHED',
          message: `Alcanzaste el límite de ${UNIT_MAX_ACTIVE_PER_LEVEL} unidades activas para el nivel ${dto.level}`,
        });
      }

      const maxPositionResult = await tx.unit.aggregate({
        where: {
          organization_id: organizationId,
          level: dto.level,
          archived_at: null,
        },
        _max: { position: true },
      });

      const nextPosition =
        maxPositionResult._max.position !== null &&
        maxPositionResult._max.position !== undefined
          ? maxPositionResult._max.position + 1
          : 0;

      const created = await tx.unit.create({
        data: {
          organization_id: organizationId,
          level: dto.level,
          title: trimmedTitle,
          description: normalizedDescription,
          position: nextPosition,
          created_by: userId,
        },
        include: { _count: { select: { activities: true } } },
      });

      return this.toView(created);
    });
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateUnitDto,
  ): Promise<UnitView> {
    if (dto.title === undefined && dto.description === undefined) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debes proporcionar al menos un campo para actualizar',
      });
    }

    const existing = await this.prisma.unit.findFirst({
      where: { id, organization_id: organizationId },
    });

    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'UNIT_NOT_FOUND',
        message: 'Unidad no encontrada',
      });
    }

    const data: Prisma.UnitUpdateInput = {};

    if (dto.title !== undefined) {
      const trimmedTitle = dto.title.trim();
      if (trimmedTitle.length < 1 || trimmedTitle.length > UNIT_TITLE_MAX_LENGTH) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: `El título debe tener entre 1 y ${UNIT_TITLE_MAX_LENGTH} caracteres`,
        });
      }
      data.title = trimmedTitle;
    }

    const normalizedDescription = this.normalizeDescription(dto.description);
    if (normalizedDescription !== undefined) {
      data.description = normalizedDescription;
    }

    const updated = await this.prisma.unit.update({
      where: { id: existing.id, organization_id: organizationId },
      data,
      include: { _count: { select: { activities: true } } },
    });

    return this.toView(updated);
  }

  async reorder(
    organizationId: string,
    dto: ReorderUnitsDto,
  ): Promise<UnitListResponse> {
    const uniqueIds = new Set(dto.unitIds);
    if (uniqueIds.size !== dto.unitIds.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'La lista de unidades contiene IDs duplicados',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      await this.acquireAdvisoryLock(tx, `units:org:${organizationId}`);

      const activeInLevel = await tx.unit.findMany({
        where: {
          organization_id: organizationId,
          level: dto.level,
          archived_at: null,
        },
        select: { id: true },
      });

      const activeIdSet = new Set(activeInLevel.map((u) => u.id));
      const extraIds = dto.unitIds.filter((id) => !activeIdSet.has(id));

      if (extraIds.length > 0) {
        const tenantUnits = await tx.unit.findMany({
          where: {
            organization_id: organizationId,
            id: { in: extraIds },
          },
          select: { id: true, level: true, archived_at: true },
        });
        const tenantUnitMap = new Map(tenantUnits.map((u) => [u.id, u]));

        for (const extraId of extraIds) {
          const found = tenantUnitMap.get(extraId);
          if (!found) {
            throw new NotFoundException({
              statusCode: 404,
              code: 'UNIT_NOT_FOUND',
              message: 'Unidad no encontrada',
            });
          }
          if (found.level !== dto.level) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'UNIT_LEVEL_MISMATCH',
              message: 'Todas las unidades a reordenar deben pertenecer al mismo nivel MCER',
            });
          }
          if (found.archived_at !== null) {
            throw new BadRequestException({
              statusCode: 400,
              code: 'VALIDATION_ERROR',
              message: 'No se pueden reordenar unidades archivadas',
            });
          }
        }
      }

      if (dto.unitIds.length !== activeInLevel.length) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'La lista debe incluir exactamente todas las unidades activas de este nivel',
        });
      }

      for (let index = 0; index < dto.unitIds.length; index++) {
        const unitId = dto.unitIds[index]!;
        await tx.unit.updateMany({
          where: {
            id: unitId,
            organization_id: organizationId,
            level: dto.level,
            archived_at: null,
          },
          data: { position: index },
        });
      }

      const reordered = await tx.unit.findMany({
        where: {
          organization_id: organizationId,
          level: dto.level,
          archived_at: null,
        },
        include: { _count: { select: { activities: true } } },
        orderBy: [{ position: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
      });

      return {
        items: reordered.map((item) => this.toView(item)),
        total: reordered.length,
      };
    });
  }

  async archive(organizationId: string, id: string): Promise<UnitView> {
    const existing = await this.prisma.unit.findFirst({
      where: { id, organization_id: organizationId },
      include: { _count: { select: { activities: true } } },
    });

    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'UNIT_NOT_FOUND',
        message: 'Unidad no encontrada',
      });
    }

    if (existing.archived_at !== null) {
      return this.toView(existing);
    }

    const updated = await this.prisma.unit.update({
      where: { id: existing.id, organization_id: organizationId },
      data: { archived_at: new Date() },
      include: { _count: { select: { activities: true } } },
    });

    return this.toView(updated);
  }

  async restore(organizationId: string, id: string): Promise<UnitView> {
    return this.prisma.$transaction(async (tx) => {
      await this.acquireAdvisoryLock(tx, `units:org:${organizationId}`);

      const existing = await tx.unit.findFirst({
        where: { id, organization_id: organizationId },
      });

      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'UNIT_NOT_FOUND',
          message: 'Unidad no encontrada',
        });
      }

      if (existing.archived_at === null) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_NOT_ARCHIVED',
          message: 'Esta unidad no está archivada',
        });
      }

      const [orgActiveCount, levelActiveCount] = await Promise.all([
        tx.unit.count({
          where: {
            organization_id: organizationId,
            archived_at: null,
          },
        }),
        tx.unit.count({
          where: {
            organization_id: organizationId,
            level: existing.level,
            archived_at: null,
          },
        }),
      ]);

      if (orgActiveCount >= UNIT_MAX_ACTIVE_PER_ORG) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_LIMIT_REACHED',
          message: `Alcanzaste el límite de ${UNIT_MAX_ACTIVE_PER_ORG} unidades activas por organización`,
        });
      }

      if (levelActiveCount >= UNIT_MAX_ACTIVE_PER_LEVEL) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_LIMIT_REACHED',
          message: `Alcanzaste el límite de ${UNIT_MAX_ACTIVE_PER_LEVEL} unidades activas para el nivel ${existing.level}`,
        });
      }

      const maxPositionResult = await tx.unit.aggregate({
        where: {
          organization_id: organizationId,
          level: existing.level,
          archived_at: null,
        },
        _max: { position: true },
      });

      const nextPosition =
        maxPositionResult._max.position !== null &&
        maxPositionResult._max.position !== undefined
          ? maxPositionResult._max.position + 1
          : 0;

      const updated = await tx.unit.update({
        where: { id: existing.id, organization_id: organizationId },
        data: { archived_at: null, position: nextPosition },
        include: { _count: { select: { activities: true } } },
      });

      return this.toView(updated);
    });
  }

  async delete(organizationId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`
          SELECT id
          FROM units
          WHERE id = ${id}::uuid
            AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
      }

      const existing = await tx.unit.findFirst({
        where: { id, organization_id: organizationId },
        select: { id: true },
      });

      if (!existing) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'UNIT_NOT_FOUND',
          message: 'Unidad no encontrada',
        });
      }

      const linkedActivitiesCount = await tx.activity.count({
        where: {
          organization_id: organizationId,
          unit_id: existing.id,
        },
      });

      if (linkedActivitiesCount > 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'UNIT_HAS_ACTIVITIES',
          message:
            'Esta unidad tiene actividades vinculadas y no se puede eliminar. Puedes archivarla sin perder el historial.',
        });
      }

      await tx.unit.deleteMany({
        where: { id: existing.id, organization_id: organizationId },
      });
    });
  }
}
