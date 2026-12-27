import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActivityType,
  AttemptStatus,
  MediaAssetStatus,
  PORTFOLIO_MAX_ITEMS,
  PORTFOLIO_UNPIN_GRACE_DAYS,
  PortfolioAudioPlaybackUrlResponse,
  PortfolioItemView,
  PortfolioToggleResponse,
  StudentPortfolioResponse,
  UpdatePortfolioMediaRequestSchema,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { MediaService } from './media.service';
import { UpdatePortfolioMediaDto } from './dto/portfolio.dto';

function sortPortfolioChronological(items: PortfolioItemView[]): PortfolioItemView[] {
  return [...items].sort((a, b) => {
    const recDiff = new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime();
    if (recDiff !== 0) return recDiff;
    return new Date(a.pinnedAt).getTime() - new Date(b.pinnedAt).getTime();
  });
}

@Injectable()
export class PortfolioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
  ) {}

  async togglePortfolioHighlight(
    organizationId: string,
    mediaId: string,
    dto: UpdatePortfolioMediaDto,
  ): Promise<PortfolioToggleResponse> {
    const parsed = UpdatePortfolioMediaRequestSchema.safeParse(dto);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Datos de portafolio inválidos',
      });
    }

    const normalizedNote: string | null | undefined =
      parsed.data.note === undefined
        ? undefined
        : parsed.data.note === null || parsed.data.note.trim() === ''
          ? null
          : parsed.data.note.trim();

    return this.prisma.$transaction(async (tx) => {
      const initial = await tx.mediaAsset.findFirst({
        where: { id: mediaId, organization_id: organizationId },
        select: { id: true, student_id: true },
      });

      if (!initial) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'MEDIA_NOT_FOUND',
          message: 'Audio no encontrado',
        });
      }

      // Bloqueo transaccional por estudiante dentro del tenant para garantizar tope atómico de 5 (RF-4b, Decisión 167)
      await tx.$queryRaw`
        SELECT id FROM students
        WHERE id = ${initial.student_id}::uuid
          AND organization_id = ${organizationId}::uuid
        FOR UPDATE
      `;

      const media = await tx.mediaAsset.findFirst({
        where: { id: mediaId, organization_id: organizationId },
        include: {
          attempt: {
            select: {
              id: true,
              status: true,
              assignment: {
                select: {
                  activity: {
                    select: { id: true, type: true },
                  },
                },
              },
            },
          },
        },
      });

      if (!media) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'MEDIA_NOT_FOUND',
          message: 'Audio no encontrado',
        });
      }

      const activityType = media.attempt?.assignment?.activity?.type;
      const attemptStatus = media.attempt?.status;
      if (
        media.status !== MediaAssetStatus.ready ||
        !media.attempt ||
        activityType !== ActivityType.speaking ||
        attemptStatus === AttemptStatus.in_progress ||
        attemptStatus === AttemptStatus.abandoned
      ) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'PORTFOLIO_MEDIA_NOT_ELIGIBLE',
          message: 'Solo se pueden guardar en el portafolio audios de Speaking listos y entregados.',
        });
      }

      const now = new Date();

      if (parsed.data.highlighted) {
        if (media.is_portfolio_highlight) {
          const nextPinnedAt = media.portfolio_pinned_at ?? now;
          const updated = await tx.mediaAsset.update({
            where: { id: media.id, organization_id: organizationId },
            data: {
              portfolio_pinned_at: nextPinnedAt,
              ...(normalizedNote !== undefined ? { portfolio_note: normalizedNote } : {}),
            },
          });
          const count = await tx.mediaAsset.count({
            where: {
              organization_id: organizationId,
              student_id: media.student_id,
              status: MediaAssetStatus.ready,
              is_portfolio_highlight: true,
            },
          });

          return {
            mediaId: updated.id,
            studentId: updated.student_id,
            isPortfolioHighlight: true,
            portfolioPinnedAt: (updated.portfolio_pinned_at ?? nextPinnedAt).toISOString(),
            portfolioNote: updated.portfolio_note ?? null,
            studentPortfolioCount: count,
            maxItems: PORTFOLIO_MAX_ITEMS,
            retentionUntil: updated.retention_until?.toISOString() ?? null,
            gracePeriodApplied: false,
          };
        }

        const currentCount = await tx.mediaAsset.count({
          where: {
            organization_id: organizationId,
            student_id: media.student_id,
            status: MediaAssetStatus.ready,
            is_portfolio_highlight: true,
          },
        });

        if (currentCount >= PORTFOLIO_MAX_ITEMS) {
          throw new ConflictException({
            statusCode: 409,
            code: 'PORTFOLIO_LIMIT_REACHED',
            message:
              'Este estudiante ya alcanzó el máximo de 5 audios en su portafolio de voz. Quita uno desde su ficha para guardar este.',
          });
        }

        const updated = await tx.mediaAsset.update({
          where: { id: media.id, organization_id: organizationId },
          data: {
            is_portfolio_highlight: true,
            portfolio_pinned_at: now,
            portfolio_note: normalizedNote ?? null,
          },
        });

        return {
          mediaId: updated.id,
          studentId: updated.student_id,
          isPortfolioHighlight: true,
          portfolioPinnedAt: (updated.portfolio_pinned_at ?? now).toISOString(),
          portfolioNote: updated.portfolio_note ?? null,
          studentPortfolioCount: currentCount + 1,
          maxItems: PORTFOLIO_MAX_ITEMS,
          retentionUntil: updated.retention_until?.toISOString() ?? null,
          gracePeriodApplied: false,
        };
      }

      const graceDeadline = new Date(
        now.getTime() + PORTFOLIO_UNPIN_GRACE_DAYS * 24 * 60 * 60 * 1000,
      );
      const gracePeriodApplied =
        media.retention_until !== null && media.retention_until.getTime() < graceDeadline.getTime();
      const nextRetentionUntil = gracePeriodApplied ? graceDeadline : media.retention_until;

      const updated = await tx.mediaAsset.update({
        where: { id: media.id, organization_id: organizationId },
        data: {
          is_portfolio_highlight: false,
          portfolio_pinned_at: null,
          portfolio_note: null,
          ...(gracePeriodApplied ? { retention_until: nextRetentionUntil } : {}),
        },
      });

      const remainingCount = await tx.mediaAsset.count({
        where: {
          organization_id: organizationId,
          student_id: media.student_id,
          status: MediaAssetStatus.ready,
          is_portfolio_highlight: true,
        },
      });

      return {
        mediaId: updated.id,
        studentId: updated.student_id,
        isPortfolioHighlight: false,
        portfolioPinnedAt: null,
        portfolioNote: null,
        studentPortfolioCount: remainingCount,
        maxItems: PORTFOLIO_MAX_ITEMS,
        retentionUntil: updated.retention_until?.toISOString() ?? null,
        gracePeriodApplied,
      };
    });
  }

  private mapAssetToPortfolioItem(asset: {
    id: string;
    attempt_id: string;
    status: MediaAssetStatus;
    duration_seconds: number | null;
    converted_key: string | null;
    transcode_failed_at: Date | null;
    retention_until: Date | null;
    portfolio_pinned_at: Date | null;
    portfolio_note: string | null;
    created_at: Date;
    attempt: {
      id: string;
      score: { toString(): string } | number | null;
      finished_at: Date | null;
      assignment: {
        activity: {
          id: string;
          title: string;
          level: PortfolioItemView['level'];
        };
      } | null;
    };
  }): PortfolioItemView | null {
    const activity = asset.attempt.assignment?.activity;
    if (!activity) return null;
    const rawScore = asset.attempt.score !== null ? Number(asset.attempt.score) : null;
    return {
      mediaId: asset.id,
      attemptId: asset.attempt_id,
      activityId: activity.id,
      activityTitle: activity.title,
      level: activity.level,
      score: rawScore,
      recordedAt: (asset.attempt.finished_at ?? asset.created_at).toISOString(),
      pinnedAt: (asset.portfolio_pinned_at ?? asset.created_at).toISOString(),
      note: asset.portfolio_note ?? null,
      durationSeconds: asset.duration_seconds ?? null,
      isConverted: Boolean(asset.converted_key),
      transcodeFailed: Boolean(asset.transcode_failed_at),
      retentionUntil: asset.retention_until?.toISOString() ?? null,
      status: asset.status,
    };
  }

  async getTeacherStudentPortfolio(
    organizationId: string,
    studentId: string,
  ): Promise<StudentPortfolioResponse> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      select: { id: true },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'STUDENT_NOT_FOUND',
        message: 'Estudiante no encontrado',
      });
    }

    const assets = await this.prisma.mediaAsset.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: MediaAssetStatus.ready,
        is_portfolio_highlight: true,
      },
      include: {
        attempt: {
          select: {
            id: true,
            score: true,
            finished_at: true,
            assignment: {
              select: {
                activity: {
                  select: { id: true, title: true, level: true },
                },
              },
            },
          },
        },
      },
    });

    const items = sortPortfolioChronological(
      assets
        .map((a) => this.mapAssetToPortfolioItem(a))
        .filter((it): it is PortfolioItemView => it !== null),
    );

    return {
      studentId,
      count: items.length,
      maxItems: PORTFOLIO_MAX_ITEMS,
      items,
    };
  }

  async getStudentOwnPortfolio(
    organizationId: string,
    studentId: string,
  ): Promise<StudentPortfolioResponse> {
    const assets = await this.prisma.mediaAsset.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: MediaAssetStatus.ready,
        is_portfolio_highlight: true,
        attempt: {
          organization_id: organizationId,
          student_id: studentId,
          status: AttemptStatus.graded,
        },
      },
      include: {
        attempt: {
          select: {
            id: true,
            score: true,
            finished_at: true,
            assignment: {
              select: {
                activity: {
                  select: { id: true, title: true, level: true },
                },
              },
            },
          },
        },
      },
    });

    const items = sortPortfolioChronological(
      assets
        .map((a) => this.mapAssetToPortfolioItem(a))
        .filter((it): it is PortfolioItemView => it !== null),
    );

    return {
      studentId,
      count: items.length,
      maxItems: PORTFOLIO_MAX_ITEMS,
      items,
    };
  }

  async getStudentPortfolioAudioUrl(
    organizationId: string,
    studentId: string,
    mediaId: string,
  ): Promise<PortfolioAudioPlaybackUrlResponse> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: {
        id: mediaId,
        organization_id: organizationId,
        student_id: studentId,
        is_portfolio_highlight: true,
      },
      include: {
        attempt: {
          select: {
            status: true,
            student_id: true,
            organization_id: true,
          },
        },
      },
    });

    if (
      !asset ||
      asset.status !== MediaAssetStatus.ready ||
      !asset.attempt ||
      asset.attempt.status !== AttemptStatus.graded ||
      asset.attempt.student_id !== studentId ||
      asset.attempt.organization_id !== organizationId
    ) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Este audio ya no está disponible en tu portafolio.',
      });
    }

    const key = asset.converted_key || asset.key;
    const signed = await this.mediaService.signInlinePlaybackUrl(key, 300);

    return {
      url: signed.url,
      expiresIn: signed.expiresIn,
      expiresAt: signed.expiresAt,
      mimeType: asset.converted_key ? 'audio/mp4' : asset.mime_type,
      durationSeconds: asset.duration_seconds ?? null,
      isConverted: Boolean(asset.converted_key),
      transcodeFailed: Boolean(asset.transcode_failed_at),
    };
  }
}
