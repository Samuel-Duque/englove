import {
  Injectable,
  Optional,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivityMediaService,
  PreparedClonedGameMedia,
  PreparedClonedNonGameMedia,
} from '../media/activity-media.service';
import { RawUnitRef, UNIT_REF_SELECT, toUnitRef } from '../units/unit-ref.helper';
import {
  ACTIVITY_IMAGE_MAX_PER_ACTIVITY,
  ACTIVITY_NON_GAME_MAX_AUDIOS,
  ACTIVITY_NON_GAME_MAX_IMAGES,
  LISTENING_MAX_AUDIOS,
  ActivitySkillTagsSchema,
  ActivityStatus,
  ActivityType,
  ActivitySummary,
  ActivityEditor,
  ActivityListResponse,
  MediaAssetStatus,
  SkillTag,
  resolveActivityDurations,
  validateActivityPayload,
  ActivityValidationError,
  SpeakingConfigSchema,
  StructuredRubricSchema,
  GameConfigSchema,
  GameMechanic,
  GAME_MECHANIC_LABELS,
  GameConversionError,
  ConvertGameMechanicResponse,
  convertGameMechanic,
  Level,
  extractActivityMediaAssetIds,
  extractGameImageAssetIds,
  stripActivityMediaUrls,
  stripGameImageUrls,
} from '@upward-english/shared';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function toPrismaJson(val: unknown): Prisma.InputJsonValue {
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => (item === null ? null : toPrismaJson(item)));
  }
  if (isRecord(val)) {
    const obj: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        obj[k] = v === null ? null : toPrismaJson(v);
      }
    }
    return obj;
  }
  return {};
}
import {
  CreateActivityDto,
  UpdateActivityDto,
  ActivityQueryDto,
  ConvertGameMechanicDto,
} from './dto/activities.dto';

function parseGameMechanic(value: unknown): GameMechanic | null {
  if (
    value === GameMechanic.match ||
    value === GameMechanic.order_words ||
    value === GameMechanic.drag_drop ||
    value === GameMechanic.memory ||
    value === GameMechanic.timed_choice
  ) {
    return value;
  }
  return null;
}

interface ActivityWithDetails {
  id: string;
  organization_id: string;
  unit_id?: string | null;
  unit?: RawUnitRef | null;
  type: ActivityType;
  level: Level;
  title: string;
  status: ActivityStatus;
  version: number;
  parent_id: string | null;
  expected_duration_seconds: number | null;
  min_plausible_seconds: number | null;
  skill_tags?: SkillTag[];
  created_by: string;
  created_at: Date;
  updated_at: Date;
  fill_blank_detail?: { config: Prisma.JsonValue | unknown; answer_key?: Prisma.JsonValue | unknown } | null;
  open_question_detail?: { config: Prisma.JsonValue | unknown } | null;
  speaking_detail?: {
    prompt: string;
    example_url: string | null;
    media?: Prisma.JsonValue | unknown;
    min_duration_seconds: number;
    max_duration_seconds: number;
    rubric?: string | null;
    structured_rubric?: Prisma.JsonValue | unknown;
    show_rubric_to_student?: boolean;
  } | null;
  game_detail?: { mechanic: unknown; config: Prisma.JsonValue | unknown; answer_key?: Prisma.JsonValue | unknown } | null;
  exam_detail?: { config: Prisma.JsonValue | unknown; answer_key?: Prisma.JsonValue | unknown } | null;
  listening_detail?: { config: Prisma.JsonValue | unknown; answer_key?: Prisma.JsonValue | unknown } | null;
}

@Injectable()
export class ActivitiesService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly activityMediaService?: ActivityMediaService,
  ) {}

  private async syncGameMediaAssets(
    tx: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    activityId: string,
    gameConfig: unknown,
    isUpdate: boolean,
  ): Promise<void> {
    const imageAssetIds = extractGameImageAssetIds(gameConfig);
    if (imageAssetIds.length > ACTIVITY_IMAGE_MAX_PER_ACTIVITY) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_MEDIA_REFERENCE',
        message: `Un microjuego puede incluir máximo ${ACTIVITY_IMAGE_MAX_PER_ACTIVITY} imágenes`,
      });
    }

    if (!tx.activityMediaAsset) {
      return;
    }

    if (imageAssetIds.length > 0) {
      const assets = await tx.activityMediaAsset.findMany({
        where: {
          organization_id: organizationId,
          id: { in: imageAssetIds },
          status: MediaAssetStatus.ready,
        },
        select: { id: true, activity_id: true },
      });

      const validAssetMap = new Map(assets.map((a) => [a.id, a.activity_id]));
      for (const assetId of imageAssetIds) {
        if (!validAssetMap.has(assetId)) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'INVALID_MEDIA_REFERENCE',
            message:
              'Una de las imágenes del juego no pudo verificarse. Vuelve a subirla antes de guardar.',
          });
        }
        const linkedActivityId = validAssetMap.get(assetId);
        if (linkedActivityId !== null && linkedActivityId !== activityId) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'INVALID_MEDIA_REFERENCE',
            message:
              'Una de las imágenes del juego no pudo verificarse. Vuelve a subirla antes de guardar.',
          });
        }
      }

      await tx.activityMediaAsset.updateMany({
        where: {
          organization_id: organizationId,
          id: { in: imageAssetIds },
          status: MediaAssetStatus.ready,
        },
        data: { activity_id: activityId },
      });
    }

    if (isUpdate) {
      await tx.activityMediaAsset.updateMany({
        where: {
          organization_id: organizationId,
          activity_id: activityId,
          status: MediaAssetStatus.ready,
          ...(imageAssetIds.length > 0 ? { id: { notIn: imageAssetIds } } : {}),
        },
        data: { status: MediaAssetStatus.pending_delete },
      });
    }
  }

  private async syncNonGameMediaAssets(
    tx: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    activityId: string,
    config: unknown,
    isUpdate: boolean,
    maxAudios: number = ACTIVITY_NON_GAME_MAX_AUDIOS,
  ): Promise<void> {
    const { imageAssetIds, audioAssetIds } = extractActivityMediaAssetIds(config);

    if (
      imageAssetIds.length > ACTIVITY_NON_GAME_MAX_IMAGES ||
      audioAssetIds.length > maxAudios
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'ACTIVITY_MEDIA_LIMIT_EXCEEDED',
        message:
          maxAudios === LISTENING_MAX_AUDIOS
            ? 'Esta actividad de Listening admite 1 audio principal y máximo 10 imágenes.'
            : `Esta actividad alcanzó el máximo de ${ACTIVITY_NON_GAME_MAX_IMAGES} imágenes o ${ACTIVITY_NON_GAME_MAX_AUDIOS} audios permitidos.`,
      });
    }

    if (tx.activityMediaAsset) {
      if (imageAssetIds.length > 0) {
        const imageAssets = await tx.activityMediaAsset.findMany({
          where: {
            organization_id: organizationId,
            id: { in: imageAssetIds },
            status: MediaAssetStatus.ready,
          },
          select: { id: true, activity_id: true },
        });
        const validImageMap = new Map(imageAssets.map((a) => [a.id, a.activity_id]));
        for (const assetId of imageAssetIds) {
          if (!validImageMap.has(assetId)) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'INVALID_MEDIA_REFERENCE',
              message:
                'Una de las imágenes adjuntas no pudo verificarse. Vuelve a subirla antes de guardar.',
            });
          }
          const linkedActivityId = validImageMap.get(assetId);
          if (linkedActivityId !== null && linkedActivityId !== activityId) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'INVALID_MEDIA_REFERENCE',
              message:
                'Una de las imágenes adjuntas ya pertenece a otra actividad. Vuelve a subirla antes de guardar.',
            });
          }
        }
        await tx.activityMediaAsset.updateMany({
          where: {
            organization_id: organizationId,
            id: { in: imageAssetIds },
            status: MediaAssetStatus.ready,
          },
          data: { activity_id: activityId },
        });
      }

      if (isUpdate) {
        await tx.activityMediaAsset.updateMany({
          where: {
            organization_id: organizationId,
            activity_id: activityId,
            status: MediaAssetStatus.ready,
            ...(imageAssetIds.length > 0 ? { id: { notIn: imageAssetIds } } : {}),
          },
          data: { status: MediaAssetStatus.pending_delete },
        });
      }
    }

    if (tx.activityAudioAsset) {
      if (audioAssetIds.length > 0) {
        const audioAssets = await tx.activityAudioAsset.findMany({
          where: {
            organization_id: organizationId,
            id: { in: audioAssetIds },
            status: MediaAssetStatus.ready,
          },
          select: { id: true, activity_id: true },
        });
        const validAudioMap = new Map(audioAssets.map((a) => [a.id, a.activity_id]));
        for (const assetId of audioAssetIds) {
          if (!validAudioMap.has(assetId)) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'INVALID_MEDIA_REFERENCE',
              message:
                'Uno de los audios adjuntos no pudo verificarse. Vuelve a subirlo o grabarlo antes de guardar.',
            });
          }
          const linkedActivityId = validAudioMap.get(assetId);
          if (linkedActivityId !== null && linkedActivityId !== activityId) {
            throw new UnprocessableEntityException({
              statusCode: 422,
              code: 'INVALID_MEDIA_REFERENCE',
              message:
                'Uno de los audios adjuntos ya pertenece a otra actividad. Vuelve a subirlo o grabarlo antes de guardar.',
            });
          }
        }
        await tx.activityAudioAsset.updateMany({
          where: {
            organization_id: organizationId,
            id: { in: audioAssetIds },
            status: MediaAssetStatus.ready,
          },
          data: { activity_id: activityId },
        });
      }

      if (isUpdate) {
        await tx.activityAudioAsset.updateMany({
          where: {
            organization_id: organizationId,
            activity_id: activityId,
            status: MediaAssetStatus.ready,
            ...(audioAssetIds.length > 0 ? { id: { notIn: audioAssetIds } } : {}),
          },
          data: { status: MediaAssetStatus.pending_delete },
        });
      }
    }
  }

  private async validateUnitLink(
    tx: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    effectiveLevel: Level,
    incomingUnitId: string | null | undefined,
    existingUnitId: string | null | undefined,
    existingLevel?: Level,
  ): Promise<string | null | undefined> {
    if (incomingUnitId === undefined) {
      if (existingUnitId && existingLevel !== undefined && effectiveLevel !== existingLevel) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'UNIT_LEVEL_MISMATCH',
          message:
            'La unidad seleccionada pertenece a otro nivel MCER. Elige una unidad del mismo nivel o deja la actividad sin unidad.',
        });
      }
      return undefined;
    }

    if (incomingUnitId === null) {
      return null;
    }

    const unit = await tx.unit.findFirst({
      where: {
        id: incomingUnitId,
        organization_id: organizationId,
      },
      select: {
        id: true,
        level: true,
        archived_at: true,
      },
    });

    if (!unit) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'UNIT_NOT_FOUND',
        message: 'Unidad no encontrada',
      });
    }

    if (unit.archived_at !== null && incomingUnitId !== existingUnitId) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'UNIT_ARCHIVED',
        message: 'Esta unidad está archivada. Restáurala o elige una unidad activa.',
      });
    }

    if (unit.level !== effectiveLevel) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'UNIT_LEVEL_MISMATCH',
        message:
          'La unidad seleccionada pertenece a otro nivel MCER. Elige una unidad del mismo nivel o deja la actividad sin unidad.',
      });
    }

    return unit.id;
  }

  private validateSkillTags(raw: SkillTag[] | undefined): SkillTag[] {
    if (!raw || raw.length === 0) return [];
    const parsed = ActivitySkillTagsSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: parsed.error.issues[0]?.message ?? 'Las habilidades seleccionadas no son válidas',
      });
    }
    return parsed.data;
  }

  private toActivitySummary(activity: {
    id: string;
    title: string;
    type: ActivityType;
    level: ActivitySummary['level'];
    status: ActivityStatus;
    version: number;
    parent_id: string | null;
    unit?: RawUnitRef | null;
    skill_tags?: SkillTag[];
    game_detail?: { mechanic: unknown } | null;
    created_at: Date;
    updated_at: Date;
  }): ActivitySummary {
    return {
      id: activity.id,
      title: activity.title,
      type: activity.type,
      level: activity.level,
      mechanic:
        activity.type === ActivityType.game
          ? parseGameMechanic(activity.game_detail?.mechanic)
          : null,
      status: activity.status,
      version: activity.version,
      parentId: activity.parent_id,
      unit: toUnitRef(activity.unit),
      skillTags: Array.isArray(activity.skill_tags) ? activity.skill_tags : [],
      createdAt: activity.created_at.toISOString(),
      updatedAt: activity.updated_at.toISOString(),
    };
  }

  private extractConfigAndKey(activity: ActivityWithDetails): {
    config: unknown;
    answerKey?: unknown;
  } {
    switch (activity.type) {
      case ActivityType.fill_blank:
        return {
          config: activity.fill_blank_detail?.config ?? {},
          answerKey: activity.fill_blank_detail?.answer_key,
        };
      case ActivityType.open_question:
        return {
          config: activity.open_question_detail?.config ?? {},
        };
      case ActivityType.speaking: {
        const rubric = activity.speaking_detail?.rubric?.trim() || undefined;
        const parsedStructured = StructuredRubricSchema.safeParse(
          activity.speaking_detail?.structured_rubric,
        );
        const speakingMedia = isRecord(activity.speaking_detail?.media)
          ? activity.speaking_detail.media
          : undefined;
        return {
          config: {
            prompt: activity.speaking_detail?.prompt ?? '',
            exampleUrl: activity.speaking_detail?.example_url ?? undefined,
            ...(speakingMedia ? { media: speakingMedia } : {}),
            minDurationSeconds: activity.speaking_detail?.min_duration_seconds ?? 2,
            maxDurationSeconds: activity.speaking_detail?.max_duration_seconds ?? 120,
            ...(rubric ? { rubric } : {}),
            ...(parsedStructured.success ? { structuredRubric: parsedStructured.data } : {}),
            showRubricToStudent: Boolean(activity.speaking_detail?.show_rubric_to_student),
          },
        };
      }
      case ActivityType.game:
        return {
          config: activity.game_detail?.config ?? {},
          answerKey: activity.game_detail?.answer_key,
        };
      case ActivityType.exam:
        return {
          config: activity.exam_detail?.config ?? { items: [] },
          answerKey: activity.exam_detail?.answer_key,
        };
      case ActivityType.listening:
        return {
          config: activity.listening_detail?.config ?? { questions: [] },
          answerKey: activity.listening_detail?.answer_key,
        };
      default:
        return { config: {} };
    }
  }

  private toActivityEditor(
    activity: ActivityWithDetails,
    weightsAdjusted: boolean = false,
  ): ActivityEditor {
    const { config, answerKey } = this.extractConfigAndKey(activity);
    return {
      ...this.toActivitySummary(activity),
      expectedDurationSeconds: activity.expected_duration_seconds,
      minPlausibleSeconds: activity.min_plausible_seconds,
      config,
      ...(answerKey !== undefined ? { answerKey } : {}),
      weightsAdjusted,
    };
  }

  private validateActivityContent(
    type: ActivityType,
    config: unknown,
    answerKey: unknown,
    isPublishing: boolean = false,
  ): { validConfig: unknown; validAnswerKey?: unknown; weightsAdjusted: boolean } {
    try {
      return validateActivityPayload(type, config, answerKey, isPublishing);
    } catch (err: unknown) {
      if (err instanceof ActivityValidationError) {
        if (err.code === 'EXAM_MIN_ITEMS') {
          throw new ConflictException({
            statusCode: 409,
            code: 'EXAM_MIN_ITEMS',
            message: err.message,
          });
        }
        if (err.code === 'LISTENING_AUDIO_REQUIRED') {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'LISTENING_AUDIO_REQUIRED',
            message: err.message,
          });
        }
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: err.message,
        });
      }
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Error en validación de contenido',
      });
    }
  }

  async listActivities(
    organizationId: string,
    query: ActivityQueryDto,
  ): Promise<ActivityListResponse> {
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;

    const where: Record<string, unknown> = {
      organization_id: organizationId,
    };

    if (query.level) {
      where.level = query.level;
    }

    if (query.type) {
      where.type = query.type;
    }

    if (query.status) {
      where.status = query.status;
    } else {
      // Default: active catalogue (draft and published, Decision 95, SPEC-03 §5)
      where.status = { in: [ActivityStatus.draft, ActivityStatus.published] };
    }

    if (query.unitId === 'none') {
      where.unit_id = null;
    } else if (query.unitId) {
      where.unit_id = query.unitId;
    }

    if (query.skillTag) {
      where.skill_tags = { has: query.skillTag };
    }

    const [total, items] = await Promise.all([
      this.prisma.activity.count({
        where: {
          organization_id: organizationId,
          ...where,
        },
      }),
      this.prisma.activity.findMany({
        where: {
          organization_id: organizationId,
          ...where,
        },
        include: {
          unit: {
            select: UNIT_REF_SELECT,
          },
          game_detail: {
            select: { mechanic: true },
          },
        },
        orderBy: [{ updated_at: 'desc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      }),
    ]);

    return {
      items: items.map((item) => this.toActivitySummary(item)),
      total,
      offset,
      limit,
    };
  }

  async getActivity(organizationId: string, id: string): Promise<ActivityEditor> {
    const activity = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        unit: {
          select: UNIT_REF_SELECT,
        },
        fill_blank_detail: {
          select: { config: true, answer_key: true },
        },
        open_question_detail: {
          select: { config: true },
        },
        speaking_detail: true,
        game_detail: {
          select: { mechanic: true, config: true, answer_key: true },
        },
        exam_detail: {
          select: { config: true, answer_key: true },
        },
        listening_detail: {
          select: { config: true, answer_key: true },
        },
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    const editor = this.toActivityEditor(activity, false);
    if (activity.type === ActivityType.game && this.activityMediaService) {
      editor.config = await this.activityMediaService.hydrateGameConfig(
        organizationId,
        editor.config,
      );
    } else if (
      activity.type !== ActivityType.game &&
      this.activityMediaService &&
      typeof this.activityMediaService.hydrateActivityConfig === 'function'
    ) {
      editor.config = await this.activityMediaService.hydrateActivityConfig(
        organizationId,
        editor.config,
      );
    }
    return editor;
  }

  async createActivity(
    organizationId: string,
    userId: string,
    dto: CreateActivityDto,
  ): Promise<ActivityEditor> {
    const trimmedTitle = dto.title.trim();
    if (trimmedTitle.length < 1 || trimmedTitle.length > 100) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El título debe tener entre 1 y 100 caracteres',
      });
    }

    const { validConfig, validAnswerKey, weightsAdjusted } = this.validateActivityContent(
      dto.type,
      dto.config,
      dto.answerKey,
      false,
    );

    const validatedSkillTags = this.validateSkillTags(dto.skillTags);

    let durations;
    try {
      durations = resolveActivityDurations(dto.type, validConfig, {
        expectedDurationSeconds: dto.expectedDurationSeconds,
        minPlausibleSeconds: dto.minPlausibleSeconds,
      });
    } catch (err: unknown) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Error en validación de duraciones',
      });
    }

    const createdActivity = await this.prisma.$transaction(async (tx) => {
      const validatedUnitId = await this.validateUnitLink(
        tx,
        organizationId,
        dto.level,
        dto.unitId,
        null,
      );

      const act = await tx.activity.create({
        data: {
          organization_id: organizationId,
          unit_id: validatedUnitId ?? null,
          title: trimmedTitle,
          type: dto.type,
          level: dto.level,
          status: ActivityStatus.draft,
          version: 1,
          parent_id: null,
          skill_tags: validatedSkillTags,
          created_by: userId,
          expected_duration_seconds: durations.expectedDurationSeconds,
          min_plausible_seconds: durations.minPlausibleSeconds,
        },
      });

      switch (dto.type) {
        case ActivityType.fill_blank: {
          const strippedConfig = stripActivityMediaUrls(validConfig);
          await this.syncNonGameMediaAssets(tx, organizationId, act.id, strippedConfig, false);
          await tx.fillBlankDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              config: toPrismaJson(strippedConfig),
              answer_key: toPrismaJson(validAnswerKey),
            },
          });
          break;
        }

        case ActivityType.open_question: {
          const strippedConfig = stripActivityMediaUrls(validConfig);
          await this.syncNonGameMediaAssets(tx, organizationId, act.id, strippedConfig, false);
          await tx.openQuestionDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              config: toPrismaJson(strippedConfig),
            },
          });
          break;
        }

        case ActivityType.speaking: {
          const strippedConfig = stripActivityMediaUrls(validConfig);
          await this.syncNonGameMediaAssets(tx, organizationId, act.id, strippedConfig, false);
          const parsedSpk = SpeakingConfigSchema.safeParse(strippedConfig);
          const prompt = parsedSpk.success ? parsedSpk.data.prompt : '';
          const exampleUrl = parsedSpk.success ? parsedSpk.data.exampleUrl : undefined;
          const mediaJson =
            parsedSpk.success && parsedSpk.data.media
              ? toPrismaJson(parsedSpk.data.media)
              : Prisma.JsonNull;
          const minDuration = parsedSpk.success ? parsedSpk.data.minDurationSeconds : 2;
          const maxDuration = parsedSpk.success ? parsedSpk.data.maxDurationSeconds : 120;
          const rubric = parsedSpk.success ? parsedSpk.data.rubric?.trim() || null : null;
          const structuredRubric =
            parsedSpk.success && parsedSpk.data.structuredRubric
              ? toPrismaJson(parsedSpk.data.structuredRubric)
              : Prisma.JsonNull;
          const showRubricToStudent = parsedSpk.success
            ? Boolean(parsedSpk.data.showRubricToStudent)
            : false;
          await tx.speakingDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              prompt,
              example_url: exampleUrl ?? null,
              media: mediaJson,
              min_duration_seconds: minDuration,
              max_duration_seconds: maxDuration,
              rubric,
              structured_rubric: structuredRubric,
              show_rubric_to_student: showRubricToStudent,
            },
          });
          break;
        }

        case ActivityType.game: {
          const parsedGame = GameConfigSchema.safeParse(validConfig);
          const mechanic = parsedGame.success ? parsedGame.data.mechanic : GameMechanic.match;
          const strippedConfig = stripGameImageUrls(validConfig);
          await this.syncGameMediaAssets(tx, organizationId, act.id, strippedConfig, false);
          await tx.gameDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              mechanic,
              config: toPrismaJson(strippedConfig),
              answer_key: toPrismaJson(validAnswerKey),
            },
          });
          break;
        }

        case ActivityType.exam: {
          const strippedConfig = stripActivityMediaUrls(validConfig);
          await this.syncNonGameMediaAssets(tx, organizationId, act.id, strippedConfig, false);
          await tx.examDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              config: toPrismaJson(strippedConfig),
              answer_key: toPrismaJson(validAnswerKey),
            },
          });
          break;
        }

        case ActivityType.listening: {
          const strippedConfig = stripActivityMediaUrls(validConfig);
          await this.syncNonGameMediaAssets(
            tx,
            organizationId,
            act.id,
            strippedConfig,
            false,
            LISTENING_MAX_AUDIOS,
          );
          await tx.listeningDetail.create({
            data: {
              organization_id: organizationId,
              activity_id: act.id,
              config: toPrismaJson(strippedConfig),
              answer_key: toPrismaJson(validAnswerKey),
            },
          });
          break;
        }
      }

      return act;
    });

    return this.getActivity(organizationId, createdActivity.id).then((editor) => ({
      ...editor,
      weightsAdjusted,
    }));
  }

  async updateActivity(
    organizationId: string,
    id: string,
    dto: UpdateActivityDto,
  ): Promise<ActivityEditor> {
    const activity = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        fill_blank_detail: { select: { config: true, answer_key: true } },
        open_question_detail: { select: { config: true } },
        speaking_detail: true,
        game_detail: { select: { mechanic: true, config: true, answer_key: true } },
        exam_detail: { select: { config: true, answer_key: true } },
        listening_detail: { select: { config: true, answer_key: true } },
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (activity.status === ActivityStatus.archived) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_EDITABLE',
        message: 'Esta actividad está archivada. Restáurala al catálogo o duplícala para editarla',
      });
    }

    const attemptCount = await this.prisma.attempt.count({
      where: {
        organization_id: organizationId,
        OR: [{ activity_id: id }, { assignment: { activity_id: id } }],
      },
    });

    if (attemptCount > 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_HAS_ATTEMPTS',
        message: 'No se puede editar una actividad que ya tiene intentos de alumnos. Duplícala para crear una nueva versión editable.',
      });
    }

    const hasAnyField =
      dto.title !== undefined ||
      dto.level !== undefined ||
      dto.unitId !== undefined ||
      dto.skillTags !== undefined ||
      dto.config !== undefined ||
      dto.answerKey !== undefined ||
      dto.expectedDurationSeconds !== undefined ||
      dto.minPlausibleSeconds !== undefined;

    if (!hasAnyField) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debe proporcionar al menos un campo para actualizar',
      });
    }

    if (
      (activity.type === ActivityType.fill_blank ||
        activity.type === ActivityType.exam ||
        activity.type === ActivityType.game ||
        activity.type === ActivityType.listening) &&
      ((dto.config !== undefined && dto.answerKey === undefined) ||
        (dto.config === undefined && dto.answerKey !== undefined))
    ) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Debe proporcionar conjuntamente config y answerKey para modificar el contenido',
      });
    }

    if (activity.type === ActivityType.game && dto.config !== undefined) {
      const existingMechanic = activity.game_detail?.mechanic;
      const newMechanic = isRecord(dto.config) ? dto.config['mechanic'] : undefined;
      if (newMechanic && existingMechanic && newMechanic !== existingMechanic) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'No se puede cambiar la mecánica de un microjuego existente',
        });
      }
    }

    let trimmedTitle: string | undefined = undefined;
    if (dto.title !== undefined) {
      trimmedTitle = dto.title.trim();
      if (trimmedTitle.length < 1 || trimmedTitle.length > 100) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: 'El título debe tener entre 1 y 100 caracteres',
        });
      }
    }

    const isPublished = activity.status === ActivityStatus.published;
    const configToValidate = dto.config !== undefined ? dto.config : this.extractConfigAndKey(activity).config;
    const answerKeyToValidate = dto.answerKey !== undefined ? dto.answerKey : this.extractConfigAndKey(activity).answerKey;

    const { validConfig, validAnswerKey, weightsAdjusted } = this.validateActivityContent(
      activity.type,
      configToValidate,
      answerKeyToValidate,
      isPublished,
    );

    let durations: { expectedDurationSeconds: number; minPlausibleSeconds: number } | undefined = undefined;
    if (
      dto.expectedDurationSeconds !== undefined ||
      dto.minPlausibleSeconds !== undefined ||
      dto.config !== undefined
    ) {
      try {
        durations = resolveActivityDurations(activity.type, validConfig, {
          expectedDurationSeconds:
            dto.expectedDurationSeconds !== undefined
              ? dto.expectedDurationSeconds
              : activity.expected_duration_seconds,
          minPlausibleSeconds:
            dto.minPlausibleSeconds !== undefined
              ? dto.minPlausibleSeconds
              : activity.min_plausible_seconds,
        });
      } catch (err: unknown) {
        throw new BadRequestException({
          statusCode: 400,
          code: 'VALIDATION_ERROR',
          message: err instanceof Error ? err.message : 'Error en validación de duraciones',
        });
      }
    }

    await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        // C-04: Bloqueo de fila común sobre activities para serializar edición frente al primer intento
        const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string }>>`
          SELECT id, status
          FROM activities
          WHERE id = ${id}::uuid
            AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
        if (Array.isArray(lockedRows) && lockedRows.length > 0 && lockedRows[0]?.status === ActivityStatus.archived) {
          throw new ConflictException({
            statusCode: 409,
            code: 'ACTIVITY_NOT_EDITABLE',
            message: 'Esta actividad no se puede editar porque ya está archivada',
          });
        }
      }

      const attemptsCount = await tx.attempt.count({
        where: {
          organization_id: organizationId,
          OR: [
            { activity_id: id },
            { assignment: { activity_id: id } },
          ],
        },
      });

      if (attemptsCount > 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ACTIVITY_HAS_ATTEMPTS',
          message: 'Esta actividad ya tiene intentos. Duplícala para hacer cambios',
        });
      }

      const effectiveLevel = dto.level ?? activity.level;
      const validatedUnitId = await this.validateUnitLink(
        tx,
        organizationId,
        effectiveLevel,
        dto.unitId,
        activity.unit_id,
        activity.level,
      );

      const validatedSkillTags =
        dto.skillTags !== undefined ? this.validateSkillTags(dto.skillTags) : undefined;

      await tx.activity.update({
        where: { id: activity.id, organization_id: organizationId },
        data: {
          title: trimmedTitle,
          level: dto.level,
          ...(validatedUnitId !== undefined ? { unit_id: validatedUnitId } : {}),
          ...(validatedSkillTags !== undefined ? { skill_tags: validatedSkillTags } : {}),
          expected_duration_seconds: durations ? durations.expectedDurationSeconds : undefined,
          min_plausible_seconds: durations ? durations.minPlausibleSeconds : undefined,
        },
      });

      if (dto.config !== undefined || dto.answerKey !== undefined) {
        switch (activity.type) {
          case ActivityType.fill_blank: {
            const strippedConfig = stripActivityMediaUrls(validConfig);
            await this.syncNonGameMediaAssets(tx, organizationId, activity.id, strippedConfig, true);
            await tx.fillBlankDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                config: toPrismaJson(strippedConfig),
                answer_key: toPrismaJson(validAnswerKey),
              },
            });
            break;
          }

          case ActivityType.open_question: {
            const strippedConfig = stripActivityMediaUrls(validConfig);
            await this.syncNonGameMediaAssets(tx, organizationId, activity.id, strippedConfig, true);
            await tx.openQuestionDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                config: toPrismaJson(strippedConfig),
              },
            });
            break;
          }

          case ActivityType.speaking: {
            const strippedConfig = stripActivityMediaUrls(validConfig);
            await this.syncNonGameMediaAssets(tx, organizationId, activity.id, strippedConfig, true);
            const parsedSpk = SpeakingConfigSchema.safeParse(strippedConfig);
            const prompt = parsedSpk.success ? parsedSpk.data.prompt : '';
            const exampleUrl = parsedSpk.success ? parsedSpk.data.exampleUrl : undefined;
            const mediaJson =
              parsedSpk.success && parsedSpk.data.media
                ? toPrismaJson(parsedSpk.data.media)
                : Prisma.JsonNull;
            const minDuration = parsedSpk.success ? parsedSpk.data.minDurationSeconds : 2;
            const maxDuration = parsedSpk.success ? parsedSpk.data.maxDurationSeconds : 120;
            const rubric = parsedSpk.success ? parsedSpk.data.rubric?.trim() || null : null;
            const structuredRubric =
              parsedSpk.success && parsedSpk.data.structuredRubric
                ? toPrismaJson(parsedSpk.data.structuredRubric)
                : Prisma.JsonNull;
            const showRubricToStudent = parsedSpk.success
              ? Boolean(parsedSpk.data.showRubricToStudent)
              : false;
            await tx.speakingDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                prompt,
                example_url: exampleUrl ?? null,
                media: mediaJson,
                min_duration_seconds: minDuration,
                max_duration_seconds: maxDuration,
                rubric,
                structured_rubric: structuredRubric,
                show_rubric_to_student: showRubricToStudent,
              },
            });
            break;
          }

          case ActivityType.game: {
            const strippedConfig = stripGameImageUrls(validConfig);
            await this.syncGameMediaAssets(
              tx,
              organizationId,
              activity.id,
              strippedConfig,
              true,
            );
            await tx.gameDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                config: toPrismaJson(strippedConfig),
                answer_key: toPrismaJson(validAnswerKey),
              },
            });
            break;
          }

          case ActivityType.exam: {
            const strippedConfig = stripActivityMediaUrls(validConfig);
            await this.syncNonGameMediaAssets(tx, organizationId, activity.id, strippedConfig, true);
            await tx.examDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                config: toPrismaJson(strippedConfig),
                answer_key: toPrismaJson(validAnswerKey),
              },
            });
            break;
          }

          case ActivityType.listening: {
            const strippedConfig = stripActivityMediaUrls(validConfig);
            await this.syncNonGameMediaAssets(
              tx,
              organizationId,
              activity.id,
              strippedConfig,
              true,
              LISTENING_MAX_AUDIOS,
            );
            if (isPublished) {
              await this.assertListeningMainAudioReady(
                tx,
                organizationId,
                activity.id,
                strippedConfig,
              );
            }
            await tx.listeningDetail.update({
              where: { activity_id: activity.id, organization_id: organizationId },
              data: {
                config: toPrismaJson(strippedConfig),
                answer_key: toPrismaJson(validAnswerKey),
              },
            });
            break;
          }
        }
      }
    });

    return this.getActivity(organizationId, activity.id).then((editor) => ({
      ...editor,
      weightsAdjusted,
    }));
  }

  async publishActivity(organizationId: string, id: string): Promise<ActivityEditor> {
    const activity = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        fill_blank_detail: { select: { config: true, answer_key: true } },
        open_question_detail: { select: { config: true } },
        speaking_detail: true,
        game_detail: { select: { mechanic: true, config: true, answer_key: true } },
        exam_detail: { select: { config: true, answer_key: true } },
        listening_detail: { select: { config: true, answer_key: true } },
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (activity.status === ActivityStatus.archived) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_EDITABLE',
        message: 'Esta actividad está archivada',
      });
    }

    if (activity.status === ActivityStatus.published) {
      return this.getActivity(organizationId, activity.id);
    }

    const { config, answerKey } = this.extractConfigAndKey(activity);
    this.validateActivityContent(activity.type, config, answerKey, true);
    if (activity.type === ActivityType.listening) {
      await this.assertListeningMainAudioReady(this.prisma, organizationId, activity.id, config);
    }

    await this.prisma.activity.update({
      where: { id: activity.id, organization_id: organizationId },
      data: {
        status: ActivityStatus.published,
      },
    });

    return this.getActivity(organizationId, activity.id);
  }

  private async assertListeningMainAudioReady(
    tx: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    activityId: string,
    config: unknown,
  ): Promise<void> {
    const { audioAssetIds } = extractActivityMediaAssetIds(config);
    const mainAudioId = audioAssetIds[0];
    if (!mainAudioId) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'LISTENING_AUDIO_REQUIRED',
        message:
          'Agrega un audio principal (grabado o en MP3/M4A) antes de publicar esta actividad de Listening.',
      });
    }
    if (!tx.activityAudioAsset) return;
    const asset = await tx.activityAudioAsset.findFirst({
      where: {
        id: mainAudioId,
        organization_id: organizationId,
        status: MediaAssetStatus.ready,
      },
      select: { id: true, activity_id: true },
    });
    if (!asset || (asset.activity_id !== null && asset.activity_id !== activityId)) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_MEDIA_REFERENCE',
        message:
          'El audio principal de Listening no pudo verificarse. Vuelve a subirlo o grabarlo antes de publicar.',
      });
    }
  }

  async duplicateActivity(
    organizationId: string,
    userId: string,
    id: string,
  ): Promise<ActivityEditor> {
    const source = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        unit: { select: UNIT_REF_SELECT },
        fill_blank_detail: { select: { config: true, answer_key: true } },
        open_question_detail: { select: { config: true } },
        speaking_detail: true,
        game_detail: { select: { mechanic: true, config: true, answer_key: true } },
        exam_detail: { select: { config: true, answer_key: true } },
        listening_detail: { select: { config: true, answer_key: true } },
      },
    });

    if (!source) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    const rawTitle = `Copia de ${source.title}`;
    const newTitle = rawTitle.slice(0, 100);
    const targetActivityId = randomUUID();
    const inheritedUnitId =
      source.unit && source.unit.archived_at === null ? source.unit.id : null;

    let preparedClone: PreparedClonedGameMedia | null = null;
    let preparedNonGameClone: PreparedClonedNonGameMedia | null = null;
    if (
      source.type === ActivityType.game &&
      source.game_detail &&
      this.activityMediaService &&
      typeof this.activityMediaService.prepareClonedGameMediaAssets === 'function'
    ) {
      const baseConfig = stripGameImageUrls(source.game_detail.config);
      preparedClone = await this.activityMediaService.prepareClonedGameMediaAssets(
        organizationId,
        userId,
        targetActivityId,
        baseConfig,
      );
    } else if (
      source.type !== ActivityType.game &&
      this.activityMediaService &&
      typeof this.activityMediaService.prepareClonedNonGameMediaAssets === 'function'
    ) {
      const sourceConfigForClone =
        source.type === ActivityType.fill_blank
          ? source.fill_blank_detail?.config
          : source.type === ActivityType.open_question
            ? source.open_question_detail?.config
            : source.type === ActivityType.speaking
              ? source.speaking_detail?.media
                ? { media: source.speaking_detail.media }
                : null
              : source.type === ActivityType.exam
                ? source.exam_detail?.config
                : source.type === ActivityType.listening
                  ? source.listening_detail?.config
                  : null;
      if (sourceConfigForClone) {
        preparedNonGameClone = await this.activityMediaService.prepareClonedNonGameMediaAssets(
          organizationId,
          userId,
          targetActivityId,
          sourceConfigForClone,
        );
      }
    }

    let duplicated;
    try {
      duplicated = await this.prisma.$transaction(async (tx) => {
        const act = await tx.activity.create({
          data: {
            id: targetActivityId,
            organization_id: organizationId,
            unit_id: inheritedUnitId,
            title: newTitle,
            type: source.type,
            level: source.level,
            status: ActivityStatus.draft,
            version: source.version + 1,
            parent_id: source.id,
            skill_tags: Array.isArray(source.skill_tags) ? [...source.skill_tags] : [],
            created_by: userId,
            expected_duration_seconds: source.expected_duration_seconds,
            min_plausible_seconds: source.min_plausible_seconds,
          },
        });

        if (preparedNonGameClone) {
          if (preparedNonGameClone.imageAssetsToCreate.length > 0 && tx.activityMediaAsset) {
            await tx.activityMediaAsset.createMany({
              data: preparedNonGameClone.imageAssetsToCreate,
            });
          }
          if (preparedNonGameClone.audioAssetsToCreate.length > 0 && tx.activityAudioAsset) {
            await tx.activityAudioAsset.createMany({
              data: preparedNonGameClone.audioAssetsToCreate,
            });
          }
        }

        switch (source.type) {
          case ActivityType.fill_blank:
            if (source.fill_blank_detail) {
              const finalConfig = preparedNonGameClone
                ? preparedNonGameClone.remappedConfig
                : stripActivityMediaUrls(source.fill_blank_detail.config);
              await tx.fillBlankDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  config: toPrismaJson(finalConfig),
                  answer_key: toPrismaJson(source.fill_blank_detail.answer_key),
                },
              });
            }
            break;

          case ActivityType.open_question:
            if (source.open_question_detail) {
              const finalConfig = preparedNonGameClone
                ? preparedNonGameClone.remappedConfig
                : stripActivityMediaUrls(source.open_question_detail.config);
              await tx.openQuestionDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  config: toPrismaJson(finalConfig),
                },
              });
            }
            break;

          case ActivityType.speaking:
            if (source.speaking_detail) {
              const remappedWrapper =
                preparedNonGameClone && isRecord(preparedNonGameClone.remappedConfig)
                  ? preparedNonGameClone.remappedConfig
                  : null;
              const remappedMedia =
                remappedWrapper && isRecord(remappedWrapper.media)
                  ? toPrismaJson(remappedWrapper.media)
                  : Prisma.JsonNull;
              await tx.speakingDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  prompt: source.speaking_detail.prompt,
                  example_url: source.speaking_detail.example_url,
                  media: remappedMedia,
                  min_duration_seconds: source.speaking_detail.min_duration_seconds,
                  max_duration_seconds: source.speaking_detail.max_duration_seconds,
                  rubric: source.speaking_detail.rubric ?? null,
                  structured_rubric:
                    source.speaking_detail.structured_rubric !== null &&
                    source.speaking_detail.structured_rubric !== undefined
                      ? toPrismaJson(source.speaking_detail.structured_rubric)
                      : Prisma.JsonNull,
                  show_rubric_to_student: Boolean(source.speaking_detail.show_rubric_to_student),
                },
              });
            }
            break;

          case ActivityType.game:
            if (source.game_detail) {
              let finalConfig: unknown;
              if (preparedClone) {
                if (preparedClone.assetsToCreate.length > 0) {
                  await tx.activityMediaAsset.createMany({
                    data: preparedClone.assetsToCreate,
                  });
                }
                finalConfig = preparedClone.remappedConfig;
              } else {
                const baseConfig = stripGameImageUrls(source.game_detail.config);
                finalConfig = this.activityMediaService
                  ? await this.activityMediaService.cloneGameMediaAssets(
                      organizationId,
                      userId,
                      act.id,
                      baseConfig,
                      tx,
                    )
                  : baseConfig;
              }
              await tx.gameDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  mechanic: source.game_detail.mechanic,
                  config: toPrismaJson(finalConfig),
                  answer_key: toPrismaJson(source.game_detail.answer_key),
                },
              });
            }
            break;

          case ActivityType.exam:
            if (source.exam_detail) {
              const finalConfig = preparedNonGameClone
                ? preparedNonGameClone.remappedConfig
                : stripActivityMediaUrls(source.exam_detail.config);
              await tx.examDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  config: toPrismaJson(finalConfig),
                  answer_key: toPrismaJson(source.exam_detail.answer_key),
                },
              });
            }
            break;

          case ActivityType.listening:
            if (source.listening_detail) {
              const finalConfig = preparedNonGameClone
                ? preparedNonGameClone.remappedConfig
                : stripActivityMediaUrls(source.listening_detail.config);
              await tx.listeningDetail.create({
                data: {
                  organization_id: organizationId,
                  activity_id: act.id,
                  config: toPrismaJson(finalConfig),
                  answer_key: toPrismaJson(source.listening_detail.answer_key),
                },
              });
            }
            break;
        }

        return act;
      });
    } catch (err: unknown) {
      if (preparedClone && preparedClone.copiedKeys.length > 0 && this.activityMediaService) {
        await this.activityMediaService.cleanupKeys(preparedClone.copiedKeys);
      }
      if (
        preparedNonGameClone &&
        preparedNonGameClone.copiedKeys.length > 0 &&
        this.activityMediaService
      ) {
        await this.activityMediaService.cleanupKeys(preparedNonGameClone.copiedKeys);
      }
      throw err;
    }

    if (
      preparedNonGameClone &&
      preparedNonGameClone.audioIdsToEnqueue.length > 0 &&
      this.activityMediaService &&
      typeof this.activityMediaService.enqueueClonedActivityAudios === 'function'
    ) {
      this.activityMediaService.enqueueClonedActivityAudios(
        preparedNonGameClone.audioIdsToEnqueue,
      );
    }

    return this.getActivity(organizationId, duplicated.id);
  }

  async convertGameMechanic(
    organizationId: string,
    userId: string,
    id: string,
    dto: ConvertGameMechanicDto,
  ): Promise<ConvertGameMechanicResponse> {
    const source = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        unit: { select: UNIT_REF_SELECT },
        game_detail: { select: { mechanic: true, config: true, answer_key: true } },
      },
    });

    if (!source) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (source.type !== ActivityType.game || !source.game_detail) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'GAME_CONVERSION_INCOMPATIBLE',
        message: 'Solo los microjuegos compatibles pueden convertirse a otra mecánica.',
      });
    }

    let converted;
    try {
      converted = convertGameMechanic(source.game_detail.config, source.game_detail.answer_key, {
        targetMechanic: dto.targetMechanic,
        direction: dto.direction,
        distractorsPerQuestion: dto.distractorsPerQuestion,
        seed: `${source.id}:${dto.targetMechanic}:${dto.direction ?? 'forward'}`,
      });
    } catch (err: unknown) {
      if (err instanceof GameConversionError) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'GAME_CONVERSION_INCOMPATIBLE',
          message: err.message,
        });
      }
      throw err;
    }

    if (converted.sourceImageAssetIds.length > ACTIVITY_IMAGE_MAX_PER_ACTIVITY) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_MEDIA_REFERENCE',
        message: `Un microjuego puede incluir máximo ${ACTIVITY_IMAGE_MAX_PER_ACTIVITY} imágenes.`,
      });
    }

    const suggestedTitle = `${source.title} (${GAME_MECHANIC_LABELS[dto.targetMechanic]})`.slice(
      0,
      100,
    );
    const rawTitle = dto.title !== undefined ? dto.title.trim() : suggestedTitle;
    if (rawTitle.length < 1 || rawTitle.length > 100) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'El título debe tener entre 1 y 100 caracteres',
      });
    }

    const targetActivityId = randomUUID();
    const inheritedUnitId =
      source.unit && source.unit.archived_at === null ? source.unit.id : null;
    const baseConfig = stripGameImageUrls(converted.config);

    let preparedClone: PreparedClonedGameMedia | null = null;
    if (converted.sourceImageAssetIds.length > 0 && this.activityMediaService) {
      if (this.prisma.activityMediaAsset) {
        const readyAssets = await this.prisma.activityMediaAsset.findMany({
          where: {
            organization_id: organizationId,
            id: { in: converted.sourceImageAssetIds },
            status: MediaAssetStatus.ready,
          },
          select: { id: true },
        });
        if (readyAssets.length !== converted.sourceImageAssetIds.length) {
          throw new UnprocessableEntityException({
            statusCode: 422,
            code: 'INVALID_MEDIA_REFERENCE',
            message:
              'No pudimos copiar una de las imágenes del microjuego origen. Recarga la actividad e intenta de nuevo.',
          });
        }
      }

      try {
        preparedClone = await this.activityMediaService.prepareClonedGameMediaAssets(
          organizationId,
          userId,
          targetActivityId,
          baseConfig,
        );
      } catch {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'INVALID_MEDIA_REFERENCE',
          message:
            'No pudimos copiar una de las imágenes del microjuego origen. Recarga la actividad e intenta de nuevo.',
        });
      }
    }

    const finalConfig = preparedClone ? preparedClone.remappedConfig : baseConfig;
    const durations = resolveActivityDurations(ActivityType.game, finalConfig);

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const act = await tx.activity.create({
          data: {
            id: targetActivityId,
            organization_id: organizationId,
            unit_id: inheritedUnitId,
            title: rawTitle,
            type: ActivityType.game,
            level: source.level,
            status: ActivityStatus.draft,
            version: 1,
            parent_id: null,
            skill_tags: Array.isArray(source.skill_tags) ? [...source.skill_tags] : [],
            created_by: userId,
            expected_duration_seconds: durations.expectedDurationSeconds,
            min_plausible_seconds: durations.minPlausibleSeconds,
          },
        });

        if (preparedClone && preparedClone.assetsToCreate.length > 0) {
          await tx.activityMediaAsset.createMany({
            data: preparedClone.assetsToCreate,
          });
        }

        await tx.gameDetail.create({
          data: {
            organization_id: organizationId,
            activity_id: act.id,
            mechanic: dto.targetMechanic,
            config: toPrismaJson(finalConfig),
            answer_key: toPrismaJson(converted.answerKey),
          },
        });

        return act;
      });
    } catch (err: unknown) {
      if (preparedClone && preparedClone.copiedKeys.length > 0 && this.activityMediaService) {
        await this.activityMediaService.cleanupKeys(preparedClone.copiedKeys);
      }
      throw err;
    }

    const activity = await this.getActivity(organizationId, created.id);
    return {
      activity,
      warnings: converted.warnings,
    };
  }

  async archiveActivity(organizationId: string, id: string): Promise<ActivityEditor> {
    const activity = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (activity.status === ActivityStatus.archived) {
      return this.getActivity(organizationId, id);
    }

    await this.prisma.activity.update({
      where: { id: activity.id, organization_id: organizationId },
      data: {
        status: ActivityStatus.archived,
      },
    });

    return this.getActivity(organizationId, id);
  }

  async restoreActivity(organizationId: string, id: string): Promise<ActivityEditor> {
    const activity = await this.prisma.activity.findFirst({
      where: {
        id,
        organization_id: organizationId,
      },
      include: {
        fill_blank_detail: { select: { config: true, answer_key: true } },
        open_question_detail: { select: { config: true } },
        speaking_detail: true,
        game_detail: { select: { mechanic: true, config: true, answer_key: true } },
        exam_detail: { select: { config: true, answer_key: true } },
        listening_detail: { select: { config: true, answer_key: true } },
      },
    });

    if (!activity) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Actividad no encontrada',
      });
    }

    if (activity.status !== ActivityStatus.archived) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_ARCHIVED',
        message: 'La actividad no está archivada',
      });
    }

    const { config, answerKey } = this.extractConfigAndKey(activity);
    this.validateActivityContent(activity.type, config, answerKey, true);
    if (activity.type === ActivityType.listening) {
      await this.assertListeningMainAudioReady(this.prisma, organizationId, activity.id, config);
    }

    await this.prisma.activity.update({
      where: { id: activity.id, organization_id: organizationId },
      data: {
        status: ActivityStatus.published,
      },
    });

    return this.getActivity(organizationId, id);
  }

  async deleteActivity(organizationId: string, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        // C-04: Bloqueo de fila común sobre activities antes de validar dependencias para borrado
        await tx.$queryRaw`
          SELECT id
          FROM activities
          WHERE id = ${id}::uuid
            AND organization_id = ${organizationId}::uuid
          FOR UPDATE
        `;
      }

      const activity = await tx.activity.findFirst({
        where: {
          id,
          organization_id: organizationId,
        },
        include: {
          assignments: { select: { id: true } },
          children: { select: { id: true } },
        },
      });

      if (!activity) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'NOT_FOUND',
          message: 'Actividad no encontrada',
        });
      }

      const attemptsCount = await tx.attempt.count({
        where: {
          organization_id: organizationId,
          OR: [{ activity_id: id }, { assignment: { activity_id: id } }],
        },
      });

      const isDraft = activity.status === ActivityStatus.draft;
      const hasAssignments = activity.assignments.length > 0;
      const hasChildren = activity.children.length > 0;
      const hasAttempts = attemptsCount > 0;

      if (!isDraft || hasAssignments || hasChildren || hasAttempts) {
        throw new ConflictException({
          statusCode: 409,
          code: 'ACTIVITY_DELETE_NOT_ALLOWED',
          message:
            'No se puede eliminar la actividad. Solo se pueden borrar borradores sin asignaciones, intentos ni versiones derivadas.',
        });
      }

      if (tx.activityMediaAsset) {
        await tx.activityMediaAsset.updateMany({
          where: {
            organization_id: organizationId,
            activity_id: activity.id,
            status: { in: [MediaAssetStatus.ready, MediaAssetStatus.pending_upload] },
          },
          data: { status: MediaAssetStatus.pending_delete },
        });
      }

      if (tx.activityAudioAsset) {
        await tx.activityAudioAsset.updateMany({
          where: {
            organization_id: organizationId,
            activity_id: activity.id,
            status: { in: [MediaAssetStatus.ready, MediaAssetStatus.pending_upload] },
          },
          data: { status: MediaAssetStatus.pending_delete },
        });
      }

      await tx.activity.delete({
        where: { id: activity.id, organization_id: organizationId },
      });
    });
  }
}
