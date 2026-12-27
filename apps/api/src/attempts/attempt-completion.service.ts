import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TransactionContext } from '../common/tenant/transaction.context';
import { ScoringService } from '../scoring/scoring.service';
import { GamificationService } from '../gamification/gamification.service';
import { MediaService } from '../media/media.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { CompleteAttemptDto } from './dto/attempts.dto';
import {
  ActivityType,
  AttemptStatus,
  BadgeAwardView,
  CompletionView,
  ExamAnswerKey,
  ExamAnswerKeySchema,
  ExamConfig,
  ExamConfigSchema,
  ListeningAnswerKey,
  ListeningAnswerKeySchema,
  ListeningConfig,
  ListeningConfigSchema,
  FillBlankAnswerKey,
  FillBlankAnswerKeySchema,
  FillBlankConfig,
  FillBlankConfigSchema,
  GameAnswerKey,
  GameAnswerKeySchema,
  GameConfig,
  GameConfigSchema,
  scoreToGameStars,
} from '@upward-english/shared';
import {
  assertNoDangerousKeys,
  buildExistingCompletionView,
  checkLateSubmissionAndMarkOfflineSync,
  computeAttemptDeadlines,
  defaultGameAnswerKey,
  defaultGameConfig,
  isRecord,
  mapAttemptView,
  parseAttemptPayload,
  toPrismaJson,
  verifyAttemptTokenSignature,
} from './attempts-helpers';

@Injectable()
export class AttemptCompletionService {
  private readonly jwtSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly scoringService: ScoringService,
    private readonly gamificationService: GamificationService,
    private readonly mediaService: MediaService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }
  }

  async completeAttempt(
    organizationId: string,
    studentId: string,
    attemptId: string,
    token: string,
    dto: CompleteAttemptDto,
  ): Promise<CompletionView> {
    const attempt = await this.prisma.attempt.findFirst({
      where: {
        id: attemptId,
        student_id: studentId,
        organization_id: organizationId,
      },
      include: {
        activity: {
          include: {
            fill_blank_detail: true,
            open_question_detail: true,
            speaking_detail: true,
            game_detail: true,
            exam_detail: true,
            listening_detail: true,
          },
        },
        assignment: {
          include: {
            activity: {
              include: {
                fill_blank_detail: true,
                open_question_detail: true,
                speaking_detail: true,
                game_detail: true,
                exam_detail: true,
                listening_detail: true,
              },
            },
          },
        },
        previous_attempt: true,
        student: {
          select: {
            age_segment: true,
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento no encontrado',
      });
    }

    const activity = attempt.activity ?? attempt.assignment?.activity;
    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ACTIVITY_NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    const { effectiveDueAt, completeUntil } = computeAttemptDeadlines(attempt);

    verifyAttemptTokenSignature(
      this.jwtService,
      this.jwtSecret,
      token,
      attempt.id,
      studentId,
      organizationId,
    );

    if (
      attempt.status === AttemptStatus.graded ||
      attempt.status === AttemptStatus.pending_review
    ) {
      return await buildExistingCompletionView(
        this.prisma,
        this.scoringService,
        organizationId,
        attempt,
        activity,
      );
    }

    await checkLateSubmissionAndMarkOfflineSync(
      this.prisma,
      attempt,
      completeUntil,
      organizationId,
    );

    if (attempt.status !== AttemptStatus.in_progress) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ATTEMPT_NOT_IN_PROGRESS',
        message: 'El intento ya no admite cambios',
      });
    }

    if (dto.answers) {
      assertNoDangerousKeys(dto.answers, 'Clave de respuesta no permitida');
      if (Object.keys(dto.answers).length > 100) {
        throw new PayloadTooLargeException({
          statusCode: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Demasiadas respuestas enviadas (máximo 100)',
        });
      }
      const answersJson = JSON.stringify(dto.answers);
      if (answersJson.length > 65536) {
        throw new PayloadTooLargeException({
          statusCode: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Las respuestas superan el tamaño máximo permitido (64 KB)',
        });
      }
    }

    if (activity.type === ActivityType.speaking) {
      if (!dto.mediaId) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'MEDIA_REQUIRED',
          message: 'Se requiere mediaId para completar una actividad de speaking',
        });
      }

      const maxDur = activity.speaking_detail?.max_duration_seconds ?? 120;
      await this.mediaService.confirmUpload(
        organizationId,
        studentId,
        attempt.id,
        dto.mediaId,
        maxDur,
      );
    }

    const txResult = await this.prisma.$transaction((tx) =>
      TransactionContext.run(tx, async () => {
        // guardrails-ignore G-A06: Bloqueo transaccional anti-carrera P1-06 para completeAttempt
        const lockedRows = await tx.$queryRaw<Array<{
          id: string;
          status: AttemptStatus;
          payload: unknown;
          started_at: Date;
          finished_at: Date | null;
          graded_at: Date | null;
          score: Prisma.Decimal | null;
          flags: string[];
          attempt_number: number;
          assignment_id: string | null;
          activity_id: string | null;
          previous_attempt_id: string | null;
        }>>`
          SELECT id, status, payload, started_at, finished_at, graded_at, score, flags, attempt_number, assignment_id, activity_id, previous_attempt_id
          FROM attempts
          WHERE id = ${attempt.id}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        const locked = lockedRows[0];
        if (!locked) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'ATTEMPT_NOT_FOUND',
            message: 'Intento no encontrado',
          });
        }

        if (
          locked.status === AttemptStatus.graded ||
          locked.status === AttemptStatus.pending_review
        ) {
          const mergedAttempt = { ...attempt, ...locked };
          const view = await buildExistingCompletionView(
            tx,
            this.scoringService,
            organizationId,
            mergedAttempt,
            activity,
          );
          const emptyBadges: BadgeAwardView[] = [];
          return {
            isExisting: true,
            view,
            updatedAttempt: null,
            correction: null,
            newBadges: emptyBadges,
          };
        }

        if (locked.status !== AttemptStatus.in_progress) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ATTEMPT_NOT_IN_PROGRESS',
            message: 'El intento ya no admite cambios',
          });
        }

        const now = new Date();
        if (now > completeUntil) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ATTEMPT_CLOSED',
            message: 'La actividad ya está cerrada',
          });
        }

        const startedAt = locked.started_at ? new Date(locked.started_at) : attempt.started_at;
        const durationSeconds = Math.max(
          0,
          Math.round((now.getTime() - startedAt.getTime()) / 1000),
        );
        const minPlausible =
          activity.min_plausible_seconds ?? (activity.type === ActivityType.game ? 15 : undefined);

        const lockedPayload = parseAttemptPayload(locked.payload);
        const attemptPayload = parseAttemptPayload(attempt.payload);

        const payload = {
          answers: {
            ...attemptPayload.answers,
            ...lockedPayload.answers,
          },
          processedEventIds: Array.from(
            new Set([
              ...attemptPayload.processedEventIds,
              ...lockedPayload.processedEventIds,
            ]),
          ),
          audioPlayCount: Math.max(attemptPayload.audioPlayCount, lockedPayload.audioPlayCount),
        };
        const answers = {
          ...payload.answers,
          ...(dto.answers || {}),
        };
        const updatedPayload = {
          answers,
          processedEventIds: payload.processedEventIds,
          ...(activity.type === ActivityType.listening || payload.audioPlayCount > 0
            ? { audioPlayCount: payload.audioPlayCount }
            : {}),
        };

        let updatedAttempt;
        let correction: Record<string, unknown> | null = null;
        let scoreForEvent: number | null = null;
        let isAudioSubmitted = false;

        if (activity.type === ActivityType.speaking) {
          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(updatedPayload),
              status: AttemptStatus.pending_review,
              finished_at: now,
            },
          });
          isAudioSubmitted = true;
        } else if (activity.type === ActivityType.open_question) {
          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(updatedPayload),
              status: AttemptStatus.pending_review,
              finished_at: now,
            },
          });
          scoreForEvent = null;
        } else if (activity.type === ActivityType.fill_blank) {
          const parsedCfg = FillBlankConfigSchema.safeParse(activity.fill_blank_detail?.config);
          const config: FillBlankConfig = parsedCfg.success ? parsedCfg.data : { items: [] };
          const detailWithKey = await tx.fillBlankDetail.findFirst({
            where: { organization_id: organizationId, activity_id: activity.id },
            // guardrails-ignore G-C04: lectura exclusiva de answer_key en el servidor para autocalificacion de intento
            select: { answer_key: true },
          });

          const parsedKey = FillBlankAnswerKeySchema.safeParse(detailWithKey?.answer_key);
          const answerKey: FillBlankAnswerKey = parsedKey.success ? parsedKey.data : { items: {} };
          const scoreResult = this.scoringService.calculateFillBlank(
            config,
            answerKey,
            answers,
            durationSeconds,
            minPlausible ?? undefined,
          );

          correction = scoreResult.correction;
          scoreForEvent = scoreResult.score;

          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(updatedPayload),
              status: AttemptStatus.graded,
              score: new Prisma.Decimal(scoreResult.score),
              graded_at: now,
              finished_at: now,
              flags: scoreResult.flags,
            },
          });
        } else if (activity.type === ActivityType.exam) {
          const parsedCfg = ExamConfigSchema.safeParse(activity.exam_detail?.config);
          const config: ExamConfig = parsedCfg.success ? parsedCfg.data : { items: [] };
          const detailWithKey = await tx.examDetail.findFirst({
            where: { organization_id: organizationId, activity_id: activity.id },
            // guardrails-ignore G-C04: lectura exclusiva de answer_key en el servidor para autocalificacion de intento
            select: { answer_key: true },
          });

          const parsedKey = ExamAnswerKeySchema.safeParse(detailWithKey?.answer_key);
          const answerKey: ExamAnswerKey = parsedKey.success ? parsedKey.data : { items: {} };
          const examAnswers: Record<string, Record<string, string>> = {};
          for (const [k, v] of Object.entries(answers)) {
            if (isRecord(v)) {
              const inner: Record<string, string> = {};
              for (const [ik, iv] of Object.entries(v)) {
                if (typeof iv === 'string') inner[ik] = iv;
              }
              examAnswers[k] = inner;
            }
          }
          const scoreResult = this.scoringService.calculateExam(
            config,
            answerKey,
            examAnswers,
            durationSeconds,
            minPlausible ?? undefined,
          );

          correction = scoreResult.correction;
          scoreForEvent = scoreResult.score;

          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(updatedPayload),
              status: AttemptStatus.graded,
              score: new Prisma.Decimal(scoreResult.score),
              graded_at: now,
              finished_at: now,
              flags: scoreResult.flags,
            },
          });
        } else if (activity.type === ActivityType.listening) {
          const parsedCfg = ListeningConfigSchema.safeParse(activity.listening_detail?.config);
          const config: ListeningConfig = parsedCfg.success
            ? parsedCfg.data
            : { questions: [], showTranscriptAfterClose: false };
          const detailWithKey = await tx.listeningDetail.findFirst({
            where: { organization_id: organizationId, activity_id: activity.id },
            // guardrails-ignore G-C04: lectura exclusiva de answer_key en el servidor para autocalificacion de listening
            select: { answer_key: true },
          });

          const parsedKey = ListeningAnswerKeySchema.safeParse(detailWithKey?.answer_key);
          const answerKey: ListeningAnswerKey = parsedKey.success
            ? parsedKey.data
            : { questions: {} };
          const scoreResult = this.scoringService.calculateListening(
            config,
            answerKey,
            answers,
            durationSeconds,
            minPlausible ?? undefined,
          );

          correction = scoreResult.correction;
          scoreForEvent = scoreResult.score;

          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(updatedPayload),
              status: AttemptStatus.graded,
              score: new Prisma.Decimal(scoreResult.score),
              graded_at: now,
              finished_at: now,
              flags: scoreResult.flags,
            },
          });
        } else if (activity.type === ActivityType.game) {
          const gamesEnabled = await this.featureFlagsService.isFeatureEnabled(
            organizationId,
            'games',
          );
          if (!gamesEnabled) {
            throw new ConflictException({
              statusCode: 409,
              code: 'ACTIVITY_NOT_AVAILABLE',
              message: 'Los microjuegos aún no están disponibles',
            });
          }

          const detailWithKey = await tx.gameDetail.findFirst({
            where: { organization_id: organizationId, activity_id: activity.id },
            // guardrails-ignore G-C04: lectura exclusiva de answer_key en el servidor para autocalificacion de intento
            select: { mechanic: true, config: true, answer_key: true },
          });

          const parsedGameCfg = GameConfigSchema.safeParse(detailWithKey?.config);
          const config: GameConfig = parsedGameCfg.success
            ? parsedGameCfg.data
            : defaultGameConfig;
          const parsedKey = GameAnswerKeySchema.safeParse(detailWithKey?.answer_key);
          const answerKey: GameAnswerKey = parsedKey.success ? parsedKey.data : defaultGameAnswerKey;

          const scoreResult = this.scoringService.calculateGame(
            config,
            answerKey,
            answers,
            durationSeconds,
            minPlausible ?? 15,
          );

          correction = scoreResult.correction;
          const stars = scoreToGameStars(scoreResult.score);
          const gamePayload = {
            ...updatedPayload,
            stars,
            score: scoreResult.score,
          };

          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              payload: toPrismaJson(gamePayload),
              status: AttemptStatus.graded,
              score: new Prisma.Decimal(scoreResult.score),
              graded_at: now,
              finished_at: now,
              flags: scoreResult.flags,
            },
          });
        } else {
          updatedAttempt = await tx.attempt.update({
            where: { id: attempt.id, organization_id: organizationId },
            data: {
              status: AttemptStatus.pending_review,
              finished_at: now,
            },
          });
        }

        // Emit ProgressEvent inside the same SQL transaction so Attempt completion and progress never diverge (RT-03)
        let recordedBadges: BadgeAwardView[] = [];
        if (isAudioSubmitted) {
          recordedBadges =
            (await this.gamificationService.recordAudioSubmitted(
              organizationId,
              studentId,
              attempt.id,
            )) ?? [];
        } else if (activity.type === ActivityType.game) {
          // P0-10: Restaurar ProgressEvent en microjuegos autónomos pasando score=null para alimentar rachas e insignias sin alterar notas
          recordedBadges =
            (await this.gamificationService.recordAttemptCompleted(
              organizationId,
              studentId,
              attempt.id,
              null,
            )) ?? [];
        } else if (scoreForEvent !== undefined) {
          recordedBadges =
            (await this.gamificationService.recordAttemptCompleted(
              organizationId,
              studentId,
              attempt.id,
              scoreForEvent,
            )) ?? [];
        }

        return {
          isExisting: false,
          view: null,
          updatedAttempt,
          correction,
          newBadges: recordedBadges,
        };
      }),
    );

    if (txResult.isExisting && txResult.view) {
      return txResult.view;
    }

    let newBadges = txResult.newBadges;
    if (
      newBadges.length === 0 &&
      typeof this.gamificationService.evaluateBadges === 'function'
    ) {
      try {
        newBadges = (await this.gamificationService.evaluateBadges(organizationId, studentId)) ?? [];
      } catch {
        // Evaluación de insignias best-effort tras commit atómico de Attempt + ProgressEvent
      }
    }

    return {
      attempt: mapAttemptView(
        {
          ...txResult.updatedAttempt!,
          student: attempt.student,
          activity: attempt.activity,
          assignment: attempt.assignment,
        },
        effectiveDueAt,
        completeUntil,
      ),
      correction: txResult.correction ?? null,
      newBadges,
    };
  }
}
