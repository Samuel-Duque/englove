import {
  Injectable,
  Logger,
  Optional,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { GamificationService } from '../gamification/gamification.service';
import { MailService } from '../mail/mail.service';
import { ReviewQueryDto, SubmitReviewDto, GrantRetryDto } from './dto/reviews.dto';
import {
  ActivityType,
  AttemptStatus,
  MediaAssetStatus,
  ProgressEventType,
  scoreToStars,
  ReviewListResponse,
  AttemptReviewDetailView,
  AttemptHistoryItemView,
  GrantRetryResponse,
  StudentFeedbackListResponse,
  StudentFeedbackItemView,
} from '@upward-english/shared';
import {
  extractActivityStructuredRubric,
  extractReviewDetailItems,
  flattenReviewAttemptAnswers,
  mapReviewAudioAssetView,
  mapToReviewListItem,
  parseStickers,
  validateRubricSelectionsAgainstActivity,
  validateStickersList,
} from './reviews-mapper.helper';
import { StudentFeedbackService } from './student-feedback.service';

@Injectable()
export class ReviewsService {
  private readonly logger = new Logger(ReviewsService.name);
  private readonly appPublicUrl: string;
  private readonly studentFeedbackService: StudentFeedbackService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlagsService: FeatureFlagsService,
    private readonly gamificationService: GamificationService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
    @Optional() studentFeedbackService?: StudentFeedbackService,
  ) {
    this.appPublicUrl = this.configService.get<string>('WEB_BASE_URL') || 'http://localhost:3000';
    this.studentFeedbackService = studentFeedbackService ?? new StudentFeedbackService(prisma);
  }

  private async listAttemptsForReviewStatus(
    organizationId: string,
    status: AttemptStatus,
    query: ReviewQueryDto,
  ): Promise<ReviewListResponse> {
    const assignmentWhere: Prisma.AssignmentWhereInput = {
      activity: { type: { not: ActivityType.game } },
    };

    if (query.groupId) {
      assignmentWhere.group_id = query.groupId;
    }

    if (query.type) {
      if (query.type === ActivityType.game) {
        return {
          items: [],
          total: 0,
          offset: query.offset || 0,
          limit: query.limit || 20,
        };
      }
      assignmentWhere.activity = { type: query.type };
    }

    const where: Prisma.AttemptWhereInput = {
      organization_id: organizationId,
      status,
      assignment_id: query.assignmentId ?? { not: null },
      assignment: assignmentWhere,
    };

    if (query.from || query.to) {
      const dateRange: { gte?: Date; lte?: Date } = {};
      if (query.from) dateRange.gte = new Date(query.from);
      if (query.to) dateRange.lte = new Date(query.to);
      if (status === AttemptStatus.pending_review) {
        where.finished_at = dateRange;
      } else {
        where.graded_at = dateRange;
      }
    }

    const [total, attempts] = await Promise.all([
      this.prisma.attempt.count({ where }),
      this.prisma.attempt.findMany({
        where,
        orderBy:
          status === AttemptStatus.pending_review
            ? [{ finished_at: 'asc' }, { id: 'asc' }]
            : [{ graded_at: 'desc' }, { id: 'asc' }],
        skip: query.offset || 0,
        take: query.limit || 20,
        include: {
          student: { include: { user: { select: { name: true } } } },
          assignment: {
            include: {
              activity: { select: { id: true, title: true, type: true } },
              group: { select: { id: true, name: true } },
            },
          },
          review: { include: { audio_asset: true } },
          media_assets: true,
          previous_attempt: { select: { retry_extend_until: true } },
          next_attempt: { select: { id: true } },
        },
      }),
    ]);

    const validAttempts = attempts.filter(
      (att): att is typeof att & { assignment: NonNullable<typeof att.assignment> } =>
        Boolean(att.assignment),
    );

    const portfolioCounts = new Map<string, number>();
    const studentIds = Array.from(new Set(validAttempts.map((att) => att.student.id)));
    if (studentIds.length > 0 && typeof this.prisma.mediaAsset?.findMany === 'function') {
      const highlightedAssets = await this.prisma.mediaAsset.findMany({
        where: {
          organization_id: organizationId,
          student_id: { in: studentIds },
          status: MediaAssetStatus.ready,
          is_portfolio_highlight: true,
        },
        select: { student_id: true },
      });
      for (const row of highlightedAssets) {
        portfolioCounts.set(row.student_id, (portfolioCounts.get(row.student_id) ?? 0) + 1);
      }
    }

    const items = validAttempts.map((att) =>
      mapToReviewListItem(att, portfolioCounts.get(att.student.id) ?? 0),
    );

    return {
      items,
      total,
      offset: query.offset || 0,
      limit: query.limit || 20,
    };
  }

  async getQueue(organizationId: string, query: ReviewQueryDto): Promise<ReviewListResponse> {
    return this.listAttemptsForReviewStatus(organizationId, AttemptStatus.pending_review, query);
  }

  async getGraded(organizationId: string, query: ReviewQueryDto): Promise<ReviewListResponse> {
    return this.listAttemptsForReviewStatus(organizationId, AttemptStatus.graded, query);
  }

  async getReviewDetail(
    organizationId: string,
    attemptId: string,
  ): Promise<AttemptReviewDetailView> {
    const attempt = await this.prisma.attempt.findFirst({
      where: { id: attemptId, organization_id: organizationId },
      include: {
        student: { include: { user: { select: { name: true } } } },
        assignment: {
          include: {
            group: { select: { id: true, name: true } },
            activity: {
              select: {
                id: true,
                title: true,
                type: true,
                fill_blank_detail: {
                  // guardrails-ignore G-C04: lectura controlada de answer_key para evaluacion docente en getReviewDetail
                  select: { id: true, config: true, answer_key: true },
                },
                open_question_detail: { select: { id: true, config: true } },
                speaking_detail: {
                  select: {
                    id: true,
                    prompt: true,
                    max_duration_seconds: true,
                    rubric: true,
                    structured_rubric: true,
                    show_rubric_to_student: true,
                  },
                },
                exam_detail: {
                  // guardrails-ignore G-C04: lectura controlada de answer_key para evaluacion docente en getReviewDetail
                  select: { id: true, config: true, answer_key: true },
                },
                listening_detail: {
                  // guardrails-ignore G-C04: lectura controlada de answer_key para evaluacion docente en getReviewDetail (SPEC-23)
                  select: { id: true, config: true, answer_key: true },
                },
              },
            },
          },
        },
        review: { include: { audio_asset: true } },
        media_assets: true,
        previous_attempt: { select: { retry_extend_until: true } },
        next_attempt: { select: { id: true } },
      },
    });

    if (!attempt || !attempt.assignment || attempt.assignment.activity.type === ActivityType.game) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento de actividad asignada no encontrado',
      });
    }

    const act = attempt.assignment.activity;
    const items = extractReviewDetailItems(act);
    const answers = flattenReviewAttemptAnswers(attempt.payload, act);

    const historyAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        assignment_id: attempt.assignment_id,
        student_id: attempt.student_id,
      },
      orderBy: { attempt_number: 'asc' },
      include: { review: { include: { audio_asset: true } } },
    });

    const attemptHistory: AttemptHistoryItemView[] = historyAttempts.map((h) => ({
      attemptId: h.id,
      attemptNumber: h.attempt_number,
      status: h.status,
      score: h.score !== null ? Number(h.score) : null,
      stars: scoreToStars(h.score !== null ? Number(h.score) : null),
      finishedAt: h.finished_at?.toISOString() ?? null,
      gradedAt: h.graded_at?.toISOString() ?? null,
      retryGrantedAt: h.retry_granted_at?.toISOString() ?? null,
      review: h.review
        ? {
            comment: h.review.comment,
            stickers: parseStickers(h.review.stickers),
            teacherAudio: mapReviewAudioAssetView(h.review.audio_asset),
          }
        : null,
    }));

    const studentPortfolioCount =
      typeof this.prisma.mediaAsset?.count === 'function'
        ? await this.prisma.mediaAsset.count({
            where: {
              organization_id: organizationId,
              student_id: attempt.student_id,
              status: MediaAssetStatus.ready,
              is_portfolio_highlight: true,
            },
          })
        : 0;
    const baseItem = mapToReviewListItem(
      { ...attempt, assignment: attempt.assignment },
      studentPortfolioCount,
    );
    const { rubric: structuredRubric } = extractActivityStructuredRubric(act);
    return { ...baseItem, items, answers, structuredRubric, attemptHistory };
  }

  async submitReview(
    organizationId: string,
    reviewerId: string,
    attemptId: string,
    dto: SubmitReviewDto,
  ): Promise<AttemptReviewDetailView> {
    const attempt = await this.prisma.attempt.findFirst({
      where: { id: attemptId, organization_id: organizationId },
      include: {
        student: { include: { user: { select: { name: true, email: true } } } },
        assignment: {
          include: {
            activity: {
              select: {
                id: true,
                title: true,
                type: true,
                open_question_detail: { select: { config: true } },
                speaking_detail: {
                  select: { structured_rubric: true, show_rubric_to_student: true },
                },
              },
            },
            group: { select: { id: true, name: true } },
          },
        },
        review: { include: { audio_asset: true } },
        media_assets: true,
      },
    });

    if (!attempt || !attempt.assignment || attempt.assignment.activity.type === ActivityType.game) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento de actividad asignada no encontrado',
      });
    }

    const stickers = validateStickersList(dto.stickers);
    const { rubric: activityStructuredRubric } = extractActivityStructuredRubric(
      attempt.assignment.activity,
    );
    const validatedRubricSelections = validateRubricSelectionsAgainstActivity(
      activityStructuredRubric,
      dto.rubricSelections,
    );
    const rubricSelectionsField =
      validatedRubricSelections === undefined
        ? {}
        : {
            rubric_selections:
              validatedRubricSelections === null
                ? Prisma.JsonNull
                : validatedRubricSelections.map((sel) => ({
                    criterionId: sel.criterionId,
                    levelId: sel.levelId,
                  })),
          };
    const rawComment = dto.comment?.trim() ?? '';
    const isManualActivity =
      attempt.assignment.activity.type === ActivityType.open_question ||
      attempt.assignment.activity.type === ActivityType.speaking;

    const now = new Date();
    let isFirstReview = false;

    if (dto.score !== undefined && (typeof dto.score !== 'number' || dto.score < 0 || dto.score > 5)) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'SCORE_OUT_OF_RANGE',
        message: 'La calificación debe estar entre 0.0 y 5.0',
      });
    }

    if (attempt.status === AttemptStatus.pending_review) {
      if (dto.score === undefined || dto.score === null) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'SCORE_REQUIRED',
          message: 'El puntaje es obligatorio para calificar un intento pendiente',
        });
      }

      if (isManualActivity && rawComment.length === 0) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'COMMENT_REQUIRED',
          message: 'El comentario de retroalimentación es obligatorio para actividades manuales',
        });
      }

      const roundedScore = Number(dto.score.toFixed(1));
      isFirstReview = true;

      let retentionDays: number;
      try {
        const config = await this.featureFlagsService.getConfiguration(organizationId);
        retentionDays = config.config.retention_days;
      } catch {
        retentionDays = 30;
      }
      const retentionUntil = new Date(now.getTime() + retentionDays * 24 * 60 * 60 * 1000);

      await this.prisma.$transaction(async (tx) => {
        let locked: { id: string; status: AttemptStatus } | undefined;
        if (typeof tx.$queryRaw === 'function') {
          const lockedRows = await tx.$queryRaw<Array<{ id: string; status: AttemptStatus }>>`
            SELECT id, status
            FROM attempts
            WHERE id = ${attempt.id}::uuid AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
          locked = lockedRows?.[0];
        }
        if (!locked) {
          locked = { id: attempt.id, status: attempt.status };
        }
        if (locked.status === AttemptStatus.graded && dto.score !== undefined) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'SCORE_NOT_EDITABLE',
            message: 'El puntaje ya no es editable una vez calificado el intento',
          });
        }

        await tx.attempt.update({
          where: { id: attempt.id, organization_id: organizationId },
          data: {
            score: new Prisma.Decimal(roundedScore),
            graded_at: now,
            status: AttemptStatus.graded,
          },
        });

        const existingReview = tx.review?.findFirst
          ? await tx.review.findFirst({
              where: { attempt_id: attempt.id, organization_id: organizationId },
              include: { audio_asset: true },
            })
          : attempt.review;

        let savedReviewId: string;
        if (existingReview) {
          const reviewTarget = tx.review ?? this.prisma.review;
          const updatedReview = await reviewTarget.update({
            where: { id: existingReview.id, organization_id: organizationId },
            data: {
              reviewer_id: reviewerId,
              comment: rawComment.length > 0 ? rawComment : null,
              stickers,
              ...rubricSelectionsField,
            },
          });
          savedReviewId = updatedReview?.id ?? existingReview.id;
        } else {
          const createdReview = await tx.review.create({
            data: {
              organization_id: organizationId,
              attempt_id: attempt.id,
              reviewer_id: reviewerId,
              comment: rawComment.length > 0 ? rawComment : null,
              stickers,
              ...rubricSelectionsField,
            },
          });
          savedReviewId = createdReview.id;
        }

        await this.syncReviewTeacherAudioTx(
          tx,
          organizationId,
          attempt.id,
          savedReviewId,
          dto.teacherAudioAssetId,
          retentionUntil,
        );

        await tx.mediaAsset.updateMany({
          where: {
            attempt_id: attempt.id,
            organization_id: organizationId,
            status: MediaAssetStatus.ready,
          },
          data: { retention_until: retentionUntil },
        });

        if (!existingReview) {
          await tx.progressEvent.create({
            data: {
              organization_id: organizationId,
              student_id: attempt.student_id,
              attempt_id: attempt.id,
              type: ProgressEventType.review_received,
              value: new Prisma.Decimal(roundedScore),
            },
          });
        }

        if (dto.allowRetry) {
          await this.applyGrantRetryTx(
            tx,
            organizationId,
            reviewerId,
            attempt.id,
            dto.retryExtendUntil,
            now,
          );
        }
      });

      await this.gamificationService
        .evaluateBadges(organizationId, attempt.student_id)
        .catch(() => {});
    } else if (attempt.status === AttemptStatus.graded) {
      if (dto.score !== undefined) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'SCORE_NOT_EDITABLE',
          message: 'El puntaje ya no es editable una vez calificado el intento',
        });
      }

      const hasExistingReadyTeacherAudio =
        attempt.review?.audio_asset?.status === MediaAssetStatus.ready;
      const willHaveTeacherAudio =
        typeof dto.teacherAudioAssetId === 'string' ||
        (dto.teacherAudioAssetId === undefined && hasExistingReadyTeacherAudio);

      if (isManualActivity) {
        if (rawComment.length === 0) {
          throw new BadRequestException({
            statusCode: 400,
            code: 'COMMENT_REQUIRED',
            message: 'El comentario de retroalimentación es obligatorio para actividades manuales',
          });
        }
      } else if (rawComment.length === 0 && stickers.length === 0 && !willHaveTeacherAudio) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'COMMENT_OR_STICKERS_REQUIRED',
          message:
            'Debes ingresar un comentario, al menos un sticker o una nota de voz para guardar la retroalimentación',
        });
      }

      let retentionDays: number;
      try {
        const config = await this.featureFlagsService.getConfiguration(organizationId);
        retentionDays = config.config.retention_days;
      } catch {
        retentionDays = 30;
      }
      const retentionBase = attempt.graded_at ?? now;
      const retentionUntil = new Date(
        retentionBase.getTime() + retentionDays * 24 * 60 * 60 * 1000,
      );

      await this.prisma.$transaction(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          await tx.$queryRaw`
            SELECT id
            FROM attempts
            WHERE id = ${attempt.id}::uuid AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
        }

        const existingReview = tx.review?.findFirst
          ? await tx.review.findFirst({
              where: { attempt_id: attempt.id, organization_id: organizationId },
              include: { audio_asset: true },
            })
          : attempt.review;

        isFirstReview = !existingReview;

        let savedReviewId: string;
        if (existingReview) {
          const reviewTarget = tx.review ?? this.prisma.review;
          const updatedReview = await reviewTarget.update({
            where: { id: existingReview.id, organization_id: organizationId },
            data: {
              reviewer_id: reviewerId,
              comment: rawComment.length > 0 ? rawComment : null,
              stickers,
              ...rubricSelectionsField,
            },
          });
          savedReviewId = updatedReview?.id ?? existingReview.id;
        } else {
          const createdReview = await tx.review.create({
            data: {
              organization_id: organizationId,
              attempt_id: attempt.id,
              reviewer_id: reviewerId,
              comment: rawComment.length > 0 ? rawComment : null,
              stickers,
              ...rubricSelectionsField,
            },
          });
          savedReviewId = createdReview.id;
        }

        await this.syncReviewTeacherAudioTx(
          tx,
          organizationId,
          attempt.id,
          savedReviewId,
          dto.teacherAudioAssetId,
          retentionUntil,
        );

        if (isFirstReview) {
          await tx.progressEvent.create({
            data: {
              organization_id: organizationId,
              student_id: attempt.student_id,
              attempt_id: attempt.id,
              type: ProgressEventType.review_received,
              value: attempt.score,
            },
          });
        }

        if (dto.allowRetry) {
          await this.applyGrantRetryTx(
            tx,
            organizationId,
            reviewerId,
            attempt.id,
            dto.retryExtendUntil,
            now,
          );
        }
      });

      if (isFirstReview) {
        await this.gamificationService
          .evaluateBadges(organizationId, attempt.student_id)
          .catch(() => {});
      }
    } else {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_ATTEMPT_STATUS',
        message: 'El intento no está en un estado válido para revisión',
      });
    }

    if (isFirstReview) {
      this.sendGradingNotification(
        attempt.student.user.email,
        attempt.assignment.activity.title,
        attempt.id,
      );
    }

    return this.getReviewDetail(organizationId, attemptId);
  }

  private async syncReviewTeacherAudioTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    attemptId: string,
    reviewId: string,
    teacherAudioAssetId: string | null | undefined,
    retentionUntil: Date,
  ): Promise<void> {
    if (teacherAudioAssetId === undefined) {
      return;
    }

    if (teacherAudioAssetId === null) {
      await tx.reviewAudioAsset.updateMany({
        where: {
          organization_id: organizationId,
          review_id: reviewId,
          status: { not: MediaAssetStatus.deleted },
        },
        data: {
          review_id: null,
          status: MediaAssetStatus.pending_delete,
        },
      });
      return;
    }

    const targetAsset = await tx.reviewAudioAsset.findFirst({
      where: {
        id: teacherAudioAssetId,
        organization_id: organizationId,
      },
    });

    if (
      !targetAsset ||
      targetAsset.attempt_id !== attemptId ||
      targetAsset.status !== MediaAssetStatus.ready ||
      (targetAsset.review_id !== null && targetAsset.review_id !== reviewId)
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_REVIEW_AUDIO_REFERENCE',
        message: 'La nota de voz no es válida para esta entrega',
      });
    }

    await tx.reviewAudioAsset.updateMany({
      where: {
        organization_id: organizationId,
        review_id: reviewId,
        id: { not: targetAsset.id },
        status: { not: MediaAssetStatus.deleted },
      },
      data: {
        review_id: null,
        status: MediaAssetStatus.pending_delete,
      },
    });

    await tx.reviewAudioAsset.update({
      where: {
        id: targetAsset.id,
        organization_id: organizationId,
      },
      data: {
        review_id: reviewId,
        retention_until: retentionUntil,
      },
    });
  }

  async grantRetry(
    organizationId: string,
    teacherUserId: string,
    attemptId: string,
    dto: GrantRetryDto,
  ): Promise<GrantRetryResponse> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) =>
      this.applyGrantRetryTx(
        tx,
        organizationId,
        teacherUserId,
        attemptId,
        dto.retryExtendUntil,
        now,
      ),
    );
  }

  private async applyGrantRetryTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    teacherUserId: string,
    attemptId: string,
    retryExtendUntilRaw?: string | null,
    now: Date = new Date(),
  ): Promise<GrantRetryResponse> {
    const attempt = await tx.attempt.findFirst({
      where: { id: attemptId, organization_id: organizationId },
      include: {
        assignment: { include: { activity: true } },
        next_attempt: true,
      },
    });

    if (
      !attempt ||
      !attempt.assignment ||
      !attempt.assignment_id ||
      attempt.assignment.activity.type === ActivityType.game
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'RETRY_NOT_ALLOWED',
        message: 'Los microjuegos son de práctica autónoma 24/7 y no admiten nuevo intento asignado',
      });
    }

    const assignmentId = attempt.assignment_id;
    let assignment: { id: string; due_at: Date; cancelled_at: Date | null } | null;
    if (typeof tx.$queryRaw === 'function') {
      try {
        const rows = await tx.$queryRaw<
          Array<{ id: string; due_at: Date; cancelled_at: Date | null }>
        >`
          SELECT id, due_at, cancelled_at
          FROM assignments
          WHERE id = ${assignmentId}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        assignment = rows[0] || null;
      } catch {
        assignment = await tx.assignment.findFirst({
          where: { id: assignmentId, organization_id: organizationId },
        });
      }
    } else {
      assignment = await tx.assignment.findFirst({
        where: { id: assignmentId, organization_id: organizationId },
      });
    }

    if (!assignment || assignment.cancelled_at !== null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ASSIGNMENT_CANCELLED',
        message: 'La asignación fue cancelada',
      });
    }

    if (attempt.status !== AttemptStatus.graded || attempt.next_attempt !== null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'RETRY_NOT_ALLOWED',
        message: 'Solo se puede conceder un nuevo intento sobre el último intento calificado',
      });
    }

    const higherAttempt = await tx.attempt.findFirst({
      where: {
        assignment_id: assignmentId,
        student_id: attempt.student_id,
        organization_id: organizationId,
        attempt_number: { gt: attempt.attempt_number },
      },
    });

    if (higherAttempt) {
      throw new ConflictException({
        statusCode: 409,
        code: 'RETRY_NOT_ALLOWED',
        message: 'Solo se puede conceder un nuevo intento sobre el último intento calificado',
      });
    }

    let retryExtendUntil: Date | null = null;
    if (retryExtendUntilRaw) {
      const parsed = new Date(retryExtendUntilRaw);
      if (isNaN(parsed.getTime()) || parsed <= now) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'RETRY_EXTEND_INVALID',
          message: 'La fecha de extensión debe ser una fecha válida posterior a la actual',
        });
      }
      retryExtendUntil = parsed;
    }

    const updateResult = await tx.attempt.updateMany({
      where: {
        id: attempt.id,
        organization_id: organizationId,
        retry_granted_at: null,
      },
      data: {
        retry_granted_at: now,
        retry_granted_by: teacherUserId,
        retry_extend_until: retryExtendUntil,
      },
    });

    if (updateResult.count === 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'RETRY_ALREADY_GRANTED',
        message: 'Ya se concedió un nuevo intento para esta entrega',
      });
    }

    await tx.progressEvent.create({
      data: {
        organization_id: organizationId,
        student_id: attempt.student_id,
        attempt_id: attempt.id,
        type: ProgressEventType.retry_granted,
        payload: {
          retry_extend_until: retryExtendUntil ? retryExtendUntil.toISOString() : null,
        },
      },
    });

    const effectiveDueAt = retryExtendUntil ?? assignment.due_at;

    return {
      attemptId: attempt.id,
      retryGrantedAt: now.toISOString(),
      retryGrantedBy: teacherUserId,
      retryExtendUntil: retryExtendUntil ? retryExtendUntil.toISOString() : null,
      effectiveDueAt: effectiveDueAt.toISOString(),
    };
  }

  getStudentFeedback(
    organizationId: string,
    studentId: string,
  ): Promise<StudentFeedbackListResponse> {
    return this.studentFeedbackService.getStudentFeedback(organizationId, studentId);
  }

  getStudentAssignmentFeedback(
    organizationId: string,
    studentId: string,
    assignmentId: string,
  ): Promise<StudentFeedbackItemView> {
    return this.studentFeedbackService.getStudentAssignmentFeedback(
      organizationId,
      studentId,
      assignmentId,
    );
  }

  private sendGradingNotification(toEmail: string, activityTitle: string, attemptId: string): void {
    const dispatch = async (isRetry = false) => {
      try {
        await this.mailService.sendMail({
          template: 'grading-notification',
          to: toEmail,
          variables: {
            activityTitle,
            feedbackUrl: `${this.appPublicUrl}/feedback`,
          },
          idempotencyKey: `grading-${attemptId}`,
        });
      } catch {
        if (!isRetry) {
          setTimeout(() => {
            dispatch(true).catch(() => {});
          }, 1000);
        } else {
          this.logger.warn(`Fallo al enviar notificación de calificación para intento ${attemptId}`);
        }
      }
    };

    dispatch(false).catch(() => {});
  }
}
