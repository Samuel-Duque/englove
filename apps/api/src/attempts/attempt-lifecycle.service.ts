import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { ActivityMediaService } from '../media/activity-media.service';
import {
  ActivityStatus,
  ActivityType,
  AttemptStatus,
  RuntimeView,
  toPublicConfig,
} from '@upward-english/shared';
import {
  ActivityEntityLike,
  buildRuntimeView,
  computeAttemptDeadlines,
  generateAttemptToken,
  getErrorCode,
  hasUnconsumedRetryOrInProgressForAssignment,
  mapAttemptView,
  resolveClosedExplanations,
  resolveClosedTranscript,
} from './attempts-helpers';

@Injectable()
export class AttemptLifecycleService {
  private readonly jwtSecret: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService: JwtService,
    private readonly featureFlagsService: FeatureFlagsService,
    @Optional() private readonly activityMediaService?: ActivityMediaService,
  ) {
    this.jwtSecret =
      typeof this.configService.getOrThrow === 'function'
        ? this.configService.getOrThrow<string>('JWT_SECRET')
        : (this.configService.get<string>('JWT_SECRET') ?? '');
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET configuration is missing');
    }
  }

  async startAttempt(
    organizationId: string,
    studentId: string,
    assignmentId: string,
  ): Promise<RuntimeView> {
    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      include: {
        memberships: {
          where: { left_at: null },
        },
      },
    });

    const activeMembership = student?.memberships[0];
    if (!student || !activeMembership) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'NO_ACTIVE_GROUP',
        message: 'El alumno no tiene un grupo activo',
      });
    }

    const activeGroupId = activeMembership.group_id;

    const assignment = await this.prisma.assignment.findFirst({
      where: { id: assignmentId, organization_id: organizationId },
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
    });

    if (!assignment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ASSIGNMENT_NOT_FOUND',
        message: 'Asignación no encontrada',
      });
    }

    if (assignment.cancelled_at !== null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ASSIGNMENT_CANCELLED',
        message: 'La asignación fue cancelada',
      });
    }

    if (assignment.activity.status !== ActivityStatus.published) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_AVAILABLE',
        message: 'La actividad no está disponible',
      });
    }

    if (assignment.activity.type === ActivityType.game) {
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
    }

    if (assignment.group_id !== activeGroupId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ASSIGNMENT_NOT_IN_ACTIVE_GROUP',
        message: 'La asignación no pertenece a tu grupo actual',
      });
    }

    const runStartTx = async <T>(
      fn: (tx: PrismaService | Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => {
      if (typeof this.prisma.$transaction === 'function') {
        return this.prisma.$transaction(fn);
      }
      return fn(this.prisma);
    };

    const { attempt, lockedActivity, effectiveDueAt, completeUntil, gameAnswerKey } =
      await runStartTx(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          // C-04: Serializar creación de intento frente a updateActivity mediante bloqueo de fila en activities
          await tx.$queryRaw`
            SELECT id, status
            FROM activities
            WHERE id = ${assignment.activity.id}::uuid
              AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
        }

        const freshActivity =
          tx.activity && typeof tx.activity.findFirst === 'function'
            ? await tx.activity.findFirst({
                where: { id: assignment.activity.id, organization_id: organizationId },
                include: {
                  // El tipo es inmutable. Cargar solo su detalle evita paralelizar
                  // lecturas internas de Prisma sobre la conexión transaccional.
                  fill_blank_detail: assignment.activity.type === ActivityType.fill_blank,
                  open_question_detail: assignment.activity.type === ActivityType.open_question,
                  speaking_detail: assignment.activity.type === ActivityType.speaking,
                  game_detail: assignment.activity.type === ActivityType.game,
                  exam_detail: assignment.activity.type === ActivityType.exam,
                  listening_detail: assignment.activity.type === ActivityType.listening,
                },
              })
            : undefined;

        if (freshActivity === null) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'ACTIVITY_NOT_FOUND',
            message: 'Actividad no encontrada',
          });
        }

        const currentActivity = freshActivity ?? assignment.activity;
        if (currentActivity.status !== ActivityStatus.published) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ACTIVITY_NOT_AVAILABLE',
            message: 'La actividad no está disponible',
          });
        }

        const existingAttempts = await tx.attempt.findMany({
          where: {
            assignment_id: assignmentId,
            student_id: studentId,
            organization_id: organizationId,
          },
          orderBy: { attempt_number: 'desc' },
          include: { next_attempt: true },
        });

        const now = new Date();
        let attemptNumber = 1;
        let previousAttemptId: string | null = null;
        let computedDueAt = assignment.due_at;

        const latestAttempt = existingAttempts[0];
        if (latestAttempt) {
          if (currentActivity.type === ActivityType.game) {
            if (latestAttempt.status === AttemptStatus.in_progress) {
              throw new ConflictException({
                statusCode: 409,
                code: 'ATTEMPT_ALREADY_EXISTS',
                message: 'Ya existe un intento en curso para este microjuego',
              });
            }
            attemptNumber = latestAttempt.attempt_number + 1;
            previousAttemptId = latestAttempt.id;
            computedDueAt = assignment.due_at;
          } else {
            const hasUnconsumedRetry =
              latestAttempt.retry_granted_at !== null && !latestAttempt.next_attempt;

            if (!hasUnconsumedRetry) {
              throw new ConflictException({
                statusCode: 409,
                code: 'ATTEMPT_ALREADY_EXISTS',
                message: 'Ya existe un intento para esta asignación',
              });
            }

            attemptNumber = latestAttempt.attempt_number + 1;
            previousAttemptId = latestAttempt.id;
            computedDueAt = latestAttempt.retry_extend_until ?? assignment.due_at;
          }
        }

        if (now < assignment.opens_at) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ATTEMPT_NOT_OPEN',
            message: `Esta actividad abre el ${assignment.opens_at.toISOString()}`,
          });
        }

        if (now > computedDueAt) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ATTEMPT_CLOSED',
            message: 'La actividad ya está cerrada',
          });
        }

        let createdAttempt;
        try {
          createdAttempt = await tx.attempt.create({
            data: {
              organization_id: organizationId,
              assignment_id: assignmentId,
              student_id: studentId,
              attempt_number: attemptNumber,
              previous_attempt_id: previousAttemptId,
              status: AttemptStatus.in_progress,
              started_at: now,
              payload: { answers: {}, processedEventIds: [] },
              flags: [],
            },
          });
        } catch (err: unknown) {
          if (getErrorCode(err) === 'P2002') {
            throw new ConflictException({
              statusCode: 409,
              code: 'ATTEMPT_ALREADY_EXISTS',
              message: 'Ya existe un intento en curso o creado para esta autorización',
            });
          }
          throw err;
        }

        const computedCompleteUntil = new Date(computedDueAt.getTime() + 24 * 60 * 60 * 1000);
        let detailKey: unknown;
        if (currentActivity.type === ActivityType.game && tx.gameDetail?.findFirst) {
          const gameDetailWithKey = await tx.gameDetail.findFirst({
            where: { organization_id: organizationId, activity_id: currentActivity.id },
            // guardrails-ignore G-C04: lectura controlada de answer_key para toPublicConfig en RuntimeView de microjuegos (SPEC-06 §4)
            select: { mechanic: true, config: true, answer_key: true },
          });
          detailKey = gameDetailWithKey?.answer_key;
        }

        return {
          attempt: createdAttempt,
          lockedActivity: currentActivity,
          effectiveDueAt: computedDueAt,
          completeUntil: computedCompleteUntil,
          gameAnswerKey: detailKey,
        };
      });

    const token = generateAttemptToken(
      this.jwtService,
      this.jwtSecret,
      attempt.id,
      studentId,
      organizationId,
      completeUntil,
    );

    const activityForView = await this.hydrateActivityForRuntime(
      organizationId,
      lockedActivity,
    );

    return buildRuntimeView(
      attempt,
      { ...assignment, activity: activityForView },
      effectiveDueAt,
      completeUntil,
      token,
      gameAnswerKey,
    );
  }

  async startGameAttempt(
    organizationId: string,
    studentId: string,
    activityId: string,
  ): Promise<RuntimeView> {
    const gamesEnabled = await this.featureFlagsService.isFeatureEnabled(
      organizationId,
      'games',
    );
    if (!gamesEnabled) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_AVAILABLE',
        message: 'Los microjuegos están deshabilitados',
      });
    }

    const activity = await this.prisma.activity.findFirst({
      where: {
        id: activityId,
        organization_id: organizationId,
      },
      include: {
        game_detail: true,
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ACTIVITY_NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (activity.type !== ActivityType.game || activity.status !== ActivityStatus.published) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_AVAILABLE',
        message: 'La actividad no es un microjuego publicado',
      });
    }

    const runGameStartTx = async <T>(
      fn: (tx: PrismaService | Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> => {
      if (typeof this.prisma.$transaction === 'function') {
        return this.prisma.$transaction(fn);
      }
      return fn(this.prisma);
    };

    const { attempt, lockedActivity, effectiveDueAt, completeUntil, gameDetailWithKey } =
      await runGameStartTx(async (tx) => {
        if (typeof tx.$queryRaw === 'function') {
          // C-04: Bloqueo de fila común sobre activities para serializar edición frente al primer intento
          await tx.$queryRaw`
            SELECT id, status
            FROM activities
            WHERE id = ${activityId}::uuid
              AND organization_id = ${organizationId}::uuid
            FOR UPDATE
          `;
        }

        const freshActivity =
          tx.activity && typeof tx.activity.findFirst === 'function'
            ? await tx.activity.findFirst({
                where: {
                  id: activityId,
                  organization_id: organizationId,
                },
                include: {
                  game_detail: true,
                },
              })
            : undefined;

        if (freshActivity === null) {
          throw new NotFoundException({
            statusCode: 404,
            code: 'ACTIVITY_NOT_FOUND',
            message: 'Actividad no encontrada',
          });
        }

        const currentActivity = freshActivity ?? activity;
        if (currentActivity.type !== ActivityType.game || currentActivity.status !== ActivityStatus.published) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ACTIVITY_NOT_AVAILABLE',
            message: 'La actividad no es un microjuego publicado',
          });
        }

        // SPEC-11 §5.1 / T4.1: Eliminar intentos previos in_progress sin lanzar 409 para permitir reinicios limpios
        await tx.attempt.deleteMany({
          where: {
            activity_id: activityId,
            student_id: studentId,
            organization_id: organizationId,
            status: AttemptStatus.in_progress,
          },
        });

        const existingAttempts = await tx.attempt.findMany({
          where: {
            activity_id: activityId,
            student_id: studentId,
            organization_id: organizationId,
          },
          orderBy: { attempt_number: 'desc' },
        });

        const latest = existingAttempts[0];
        const now = new Date();
        const attemptNumber = (latest?.attempt_number ?? 0) + 1;
        const previousAttemptId = latest?.id ?? null;

        let createdAttempt;
        try {
          createdAttempt = await tx.attempt.create({
            data: {
              organization_id: organizationId,
              assignment_id: null,
              activity_id: activityId,
              student_id: studentId,
              attempt_number: attemptNumber,
              previous_attempt_id: previousAttemptId,
              status: AttemptStatus.in_progress,
              started_at: now,
              payload: { answers: {}, processedEventIds: [] },
              flags: [],
            },
          });
        } catch (err: unknown) {
          if (getErrorCode(err) === 'P2002') {
            throw new ConflictException({
              statusCode: 409,
              code: 'ATTEMPT_ALREADY_EXISTS',
              message: 'Ya existe un intento para esta autorización',
            });
          }
          throw err;
        }

        const computedDueAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        const detail = tx.gameDetail?.findFirst
          ? await tx.gameDetail.findFirst({
              where: { organization_id: organizationId, activity_id: activityId },
              // guardrails-ignore G-C04: lectura controlada de answer_key para toPublicConfig en RuntimeView de microjuegos (SPEC-06 §4)
              select: { mechanic: true, config: true, answer_key: true },
            })
          : null;

        return {
          attempt: createdAttempt,
          lockedActivity: currentActivity,
          effectiveDueAt: computedDueAt,
          completeUntil: computedDueAt,
          gameDetailWithKey: detail,
        };
      });

    const token = generateAttemptToken(
      this.jwtService,
      this.jwtSecret,
      attempt.id,
      studentId,
      organizationId,
      completeUntil,
    );

    const rawGameConfig =
      gameDetailWithKey?.config ?? lockedActivity.game_detail?.config ?? {};
    const hydratedGameConfig = this.activityMediaService
      ? await this.activityMediaService.hydrateGameConfig(organizationId, rawGameConfig)
      : rawGameConfig;

    return {
      attempt: mapAttemptView(attempt, effectiveDueAt, completeUntil),
      activity: {
        id: lockedActivity.id,
        title: lockedActivity.title,
        type: lockedActivity.type,
        level: lockedActivity.level,
        config: toPublicConfig(
          lockedActivity.type,
          hydratedGameConfig,
          gameDetailWithKey?.answer_key,
        ),
      },
      answers: {},
      mediaId: null,
      correction: null,
      attemptToken: token,
    };
  }

  async getAttempt(
    organizationId: string,
    studentId: string,
    attemptId: string,
  ): Promise<RuntimeView> {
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

    const isContinuable =
      attempt.status === AttemptStatus.in_progress && new Date() <= completeUntil;

    const token = isContinuable
      ? generateAttemptToken(
          this.jwtService,
          this.jwtSecret,
          attempt.id,
          studentId,
          organizationId,
          completeUntil,
        )
      : null;

    let gameAnswerKey: unknown;
    if (activity.type === ActivityType.game) {
      const gameDetailWithKey = await this.prisma.gameDetail.findFirst({
        where: { organization_id: organizationId, activity_id: activity.id },
        // guardrails-ignore G-C04: lectura controlada de answer_key para toPublicConfig en RuntimeView de microjuegos (SPEC-06 §4)
        select: { mechanic: true, config: true, answer_key: true },
      });
      gameAnswerKey = gameDetailWithKey?.answer_key;
    }

    let explanations: Record<string, string> | undefined;
    let transcript: string | undefined;
    if (
      attempt.status === AttemptStatus.graded &&
      attempt.assignment_id &&
      attempt.assignment &&
      (activity.type === ActivityType.fill_blank ||
        activity.type === ActivityType.exam ||
        activity.type === ActivityType.listening)
    ) {
      const hasPending = await hasUnconsumedRetryOrInProgressForAssignment(
        this.prisma,
        organizationId,
        studentId,
        attempt.assignment_id,
        { id: attempt.id, retry_granted_at: attempt.retry_granted_at },
      );
      explanations = resolveClosedExplanations({
        activity,
        attemptStatus: attempt.status,
        assignment: attempt.assignment,
        completeUntil,
        hasUnconsumedRetryOrInProgress: hasPending,
      });
      transcript = resolveClosedTranscript({
        activity,
        attemptStatus: attempt.status,
        assignment: attempt.assignment,
        completeUntil,
        hasUnconsumedRetryOrInProgress: hasPending,
      });
    }

    const activityForView = await this.hydrateActivityForRuntime(
      organizationId,
      activity,
    );

    return buildRuntimeView(
      attempt,
      attempt.assignment
        ? { ...attempt.assignment, activity: activityForView }
        : { activity: activityForView },
      effectiveDueAt,
      completeUntil,
      token,
      gameAnswerKey,
      explanations,
      transcript,
    );
  }

  private async hydrateActivityForRuntime<T extends ActivityEntityLike>(
    organizationId: string,
    activity: T,
  ): Promise<T> {
    if (!this.activityMediaService) return activity;
    if (activity.type === ActivityType.game && activity.game_detail) {
      return {
        ...activity,
        game_detail: {
          ...activity.game_detail,
          config: await this.activityMediaService.hydrateGameConfig(
            organizationId,
            activity.game_detail.config,
          ),
        },
      };
    }
    if (typeof this.activityMediaService.hydrateActivityConfig !== 'function') {
      return activity;
    }
    if (activity.type === ActivityType.fill_blank && activity.fill_blank_detail) {
      return {
        ...activity,
        fill_blank_detail: {
          ...activity.fill_blank_detail,
          config: await this.activityMediaService.hydrateActivityConfig(
            organizationId,
            activity.fill_blank_detail.config,
          ),
        },
      };
    }
    if (activity.type === ActivityType.open_question && activity.open_question_detail) {
      return {
        ...activity,
        open_question_detail: {
          ...activity.open_question_detail,
          config: await this.activityMediaService.hydrateActivityConfig(
            organizationId,
            activity.open_question_detail.config,
          ),
        },
      };
    }
    if (activity.type === ActivityType.speaking && activity.speaking_detail?.media) {
      const hydrated = await this.activityMediaService.hydrateActivityConfig(organizationId, {
        media: activity.speaking_detail.media,
      });
      const hydratedMedia =
        typeof hydrated === 'object' && hydrated !== null && 'media' in hydrated
          ? hydrated.media
          : activity.speaking_detail.media;
      return {
        ...activity,
        speaking_detail: {
          ...activity.speaking_detail,
          media: hydratedMedia,
        },
      };
    }
    if (activity.type === ActivityType.exam && activity.exam_detail) {
      return {
        ...activity,
        exam_detail: {
          ...activity.exam_detail,
          config: await this.activityMediaService.hydrateActivityConfig(
            organizationId,
            activity.exam_detail.config,
          ),
        },
      };
    }
    if (activity.type === ActivityType.listening && activity.listening_detail) {
      return {
        ...activity,
        listening_detail: {
          ...activity.listening_detail,
          config: await this.activityMediaService.hydrateActivityConfig(
            organizationId,
            activity.listening_detail.config,
          ),
        },
      };
    }
    return activity;
  }
}
