import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateFeedbackSnippetSchema,
  FEEDBACK_SNIPPET_MAX_PER_ORG,
  FeedbackSnippetCategory,
  FeedbackSnippetListResponse,
  FeedbackSnippetView,
  UpdateFeedbackSnippetSchema,
} from '@upward-english/shared';
import {
  CreateReviewSnippetDto,
  ReorderReviewSnippetsDto,
  UpdateReviewSnippetDto,
} from './dto/review-snippets.dto';

function mapFeedbackSnippet(row: {
  id: string;
  category: FeedbackSnippetCategory;
  text: string;
  position: number;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}): FeedbackSnippetView {
  return {
    id: row.id,
    category: row.category,
    text: row.text,
    position: row.position,
    createdBy: row.created_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

@Injectable()
export class ReviewSnippetsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    category?: FeedbackSnippetCategory,
  ): Promise<FeedbackSnippetListResponse> {
    const [items, total] = await Promise.all([
      this.prisma.feedbackSnippet.findMany({
        where: {
          organization_id: organizationId,
          ...(category ? { category } : {}),
        },
        orderBy: [{ position: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.feedbackSnippet.count({
        where: { organization_id: organizationId },
      }),
    ]);

    return {
      items: items.map(mapFeedbackSnippet),
      total,
      maxLimit: FEEDBACK_SNIPPET_MAX_PER_ORG,
    };
  }

  async create(
    organizationId: string,
    userId: string,
    dto: CreateReviewSnippetDto,
  ): Promise<FeedbackSnippetView> {
    const parsed = CreateFeedbackSnippetSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de frase rápida inválidos',
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`
          SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE
        `;
      }

      const currentCount = await tx.feedbackSnippet.count({
        where: { organization_id: organizationId },
      });

      if (currentCount >= FEEDBACK_SNIPPET_MAX_PER_ORG) {
        throw new ConflictException({
          statusCode: 409,
          code: 'FEEDBACK_SNIPPET_LIMIT_REACHED',
          message: `Alcanzaste el máximo de ${FEEDBACK_SNIPPET_MAX_PER_ORG} frases rápidas en la organización`,
        });
      }

      const lastRow = await tx.feedbackSnippet.findFirst({
        where: { organization_id: organizationId },
        orderBy: [{ position: 'desc' }, { created_at: 'desc' }, { id: 'desc' }],
        select: { position: true },
      });

      const nextPosition = lastRow ? lastRow.position + 1 : 0;

      return tx.feedbackSnippet.create({
        data: {
          organization_id: organizationId,
          category: parsed.data.category,
          text: parsed.data.text,
          position: nextPosition,
          created_by: userId,
        },
      });
    });

    return mapFeedbackSnippet(created);
  }

  async update(
    organizationId: string,
    id: string,
    dto: UpdateReviewSnippetDto,
  ): Promise<FeedbackSnippetView> {
    const parsed = UpdateFeedbackSnippetSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de actualización inválidos',
      });
    }

    const existing = await this.prisma.feedbackSnippet.findFirst({
      where: { id, organization_id: organizationId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FEEDBACK_SNIPPET_NOT_FOUND',
        message: 'Frase rápida no encontrada',
      });
    }

    const updated = await this.prisma.feedbackSnippet.update({
      where: { id, organization_id: organizationId },
      data: {
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.text !== undefined ? { text: parsed.data.text } : {}),
      },
    });

    return mapFeedbackSnippet(updated);
  }

  async reorder(
    organizationId: string,
    dto: ReorderReviewSnippetsDto,
  ): Promise<{ items: FeedbackSnippetView[] }> {
    const uniqueOrdered = new Set(dto.orderedIds);
    if (uniqueOrdered.size !== dto.orderedIds.length) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El orden enviado contiene identificadores duplicados',
      });
    }

    const reordered = await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        await tx.$queryRaw`
          SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE
        `;
      }

      const existing = await tx.feedbackSnippet.findMany({
        where: { organization_id: organizationId },
        select: { id: true },
      });

      const existingIds = new Set(existing.map((row) => row.id));
      if (
        existing.length !== dto.orderedIds.length ||
        dto.orderedIds.some((id) => !existingIds.has(id))
      ) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'Debes enviar una permutación exacta de todas las frases de la organización',
        });
      }

      for (let index = 0; index < dto.orderedIds.length; index += 1) {
        const snippetId = dto.orderedIds[index];
        if (!snippetId) continue;
        await tx.feedbackSnippet.update({
          where: { id: snippetId, organization_id: organizationId },
          data: { position: index },
        });
      }

      return tx.feedbackSnippet.findMany({
        where: { organization_id: organizationId },
        orderBy: [{ position: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
      });
    });

    return { items: reordered.map(mapFeedbackSnippet) };
  }

  async remove(organizationId: string, id: string): Promise<void> {
    const existing = await this.prisma.feedbackSnippet.findFirst({
      where: { id, organization_id: organizationId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FEEDBACK_SNIPPET_NOT_FOUND',
        message: 'Frase rápida no encontrada',
      });
    }

    await this.prisma.feedbackSnippet.delete({
      where: { id, organization_id: organizationId },
    });
  }
}
