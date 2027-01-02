import { z } from 'zod';

export const ACTIVITY_AUDIO_ALLOWED_MIME_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/webm',
  'audio/ogg',
] as const;

export type ActivityAudioMimeType = (typeof ACTIVITY_AUDIO_ALLOWED_MIME_TYPES)[number];

export const ACTIVITY_AUDIO_MIN_SECONDS = 2;
export const ACTIVITY_AUDIO_MAX_SECONDS = 180;
export const ACTIVITY_AUDIO_MAX_BYTES = 5 * 1024 * 1024;
export const ACTIVITY_NON_GAME_MAX_IMAGES = 10;
export const ACTIVITY_NON_GAME_MAX_AUDIOS = 5;
export const ASSIGNMENT_CLONE_BATCH_MAX = 25;

export interface ActivityAudioHydrationInfo {
  url: string;
  durationSeconds: number | null;
  isConverted: boolean;
  transcodeFailed: boolean;
}

export const ActivityMediaSupportSchema = z.object({
  imageAssetId: z.string().uuid().optional(),
  imageAlt: z
    .string()
    .trim()
    .max(200)
    .refine((v) => !/<[^>]*>/.test(v), {
      message: 'El texto alternativo no puede contener HTML',
    })
    .optional(),
  imageUrl: z.string().url().optional(),
  audioAssetId: z.string().uuid().optional(),
  audioUrl: z.string().url().optional(),
  audioDurationSeconds: z.number().int().min(0).nullable().optional(),
  audioIsConverted: z.boolean().optional(),
  audioTranscodeFailed: z.boolean().optional(),
});

export type ActivityMediaSupport = z.infer<typeof ActivityMediaSupportSchema>;

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function collectMediaBlockIds(
  rawMedia: unknown,
  images: Set<string>,
  audios: Set<string>,
): void {
  if (!isPlainRecord(rawMedia)) return;
  if (typeof rawMedia.imageAssetId === 'string' && rawMedia.imageAssetId.trim().length > 0) {
    images.add(rawMedia.imageAssetId.trim());
  }
  if (typeof rawMedia.audioAssetId === 'string' && rawMedia.audioAssetId.trim().length > 0) {
    audios.add(rawMedia.audioAssetId.trim());
  }
}

/**
 * Extrae los IDs únicos de imágenes y audios docentes desde la cabecera (`config.media`),
 * desde cada ítem (`config.items[].media`) y desde cada pregunta (`config.questions[].media`).
 */
export function extractActivityMediaAssetIds(config: unknown): {
  imageAssetIds: string[];
  audioAssetIds: string[];
} {
  const images = new Set<string>();
  const audios = new Set<string>();
  if (!isPlainRecord(config)) {
    return { imageAssetIds: [], audioAssetIds: [] };
  }

  collectMediaBlockIds(config.media, images, audios);
  if (Array.isArray(config.items)) {
    for (const item of config.items) {
      if (isPlainRecord(item)) {
        collectMediaBlockIds(item.media, images, audios);
      }
    }
  }
  if (Array.isArray(config.questions)) {
    for (const question of config.questions) {
      if (isPlainRecord(question)) {
        collectMediaBlockIds(question.media, images, audios);
      }
    }
  }

  return {
    imageAssetIds: Array.from(images),
    audioAssetIds: Array.from(audios),
  };
}

/**
 * Valida los topes de multimedia en actividades asignables (SPEC-22, Decisión 165):
 * máximo 10 imágenes distintas y máximo 5 audios distintos por actividad.
 */
export function validateNonGameMediaLimits(config: unknown, ctx: z.RefinementCtx): void {
  const { imageAssetIds, audioAssetIds } = extractActivityMediaAssetIds(config);
  if (imageAssetIds.length > ACTIVITY_NON_GAME_MAX_IMAGES) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Esta actividad alcanzó el máximo de ${ACTIVITY_NON_GAME_MAX_IMAGES} imágenes permitidas.`,
      path: ['media'],
    });
  }
  if (audioAssetIds.length > ACTIVITY_NON_GAME_MAX_AUDIOS) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Esta actividad alcanzó el máximo de ${ACTIVITY_NON_GAME_MAX_AUDIOS} audios permitidos.`,
      path: ['media'],
    });
  }
}

function stripMediaBlock(rawMedia: unknown): Record<string, unknown> | undefined {
  if (!isPlainRecord(rawMedia)) return undefined;
  const cleaned: Record<string, unknown> = {};
  const imageAssetId =
    typeof rawMedia.imageAssetId === 'string' && rawMedia.imageAssetId.trim().length > 0
      ? rawMedia.imageAssetId.trim()
      : undefined;
  const imageAlt =
    typeof rawMedia.imageAlt === 'string' && rawMedia.imageAlt.trim().length > 0
      ? rawMedia.imageAlt.trim()
      : undefined;
  const audioAssetId =
    typeof rawMedia.audioAssetId === 'string' && rawMedia.audioAssetId.trim().length > 0
      ? rawMedia.audioAssetId.trim()
      : undefined;

  if (imageAssetId) {
    cleaned.imageAssetId = imageAssetId;
    if (imageAlt) {
      cleaned.imageAlt = imageAlt;
    }
  }
  if (audioAssetId) {
    cleaned.audioAssetId = audioAssetId;
  }

  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function cloneUnknownConfig<T>(config: T): unknown {
  if (!isPlainRecord(config)) return config;
  return JSON.parse(JSON.stringify(config));
}

function mapMediaBlocks<T>(
  config: T,
  mapper: (rawMedia: unknown) => Record<string, unknown> | undefined,
): T {
  const cloned = cloneUnknownConfig(config);
  if (!isPlainRecord(cloned)) {
    return config;
  }

  if ('media' in cloned) {
    const nextMedia = mapper(cloned.media);
    if (nextMedia) {
      cloned.media = nextMedia;
    } else {
      delete cloned.media;
    }
  }

  if (Array.isArray(cloned.items)) {
    cloned.items = cloned.items.map((item) => {
      if (!isPlainRecord(item) || !('media' in item)) return item;
      const nextItem: Record<string, unknown> = { ...item };
      const nextMedia = mapper(item.media);
      if (nextMedia) {
        nextItem.media = nextMedia;
      } else {
        delete nextItem.media;
      }
      return nextItem;
    });
  }

  if (Array.isArray(cloned.questions)) {
    cloned.questions = cloned.questions.map((question) => {
      if (!isPlainRecord(question) || !('media' in question)) return question;
      const nextQuestion: Record<string, unknown> = { ...question };
      const nextMedia = mapper(question.media);
      if (nextMedia) {
        nextQuestion.media = nextMedia;
      } else {
        delete nextQuestion.media;
      }
      return nextQuestion;
    });
  }

  // guardrails-ignore G-C12: preserva la estructura genérica T tras clonar y mapear únicamente `media`
  return cloned as T;
}

/**
 * Elimina URLs firmadas y metadatos volátiles enviados por el cliente antes de persistir en BD.
 */
export function stripActivityMediaUrls<T>(config: T): T {
  return mapMediaBlocks(config, stripMediaBlock);
}

/**
 * Hidrata `imageUrl`, `audioUrl` y metadatos de reproducción en un config de actividad asignable.
 */
export function hydrateActivityMediaUrls<T>(
  config: T,
  imageUrlMap: ReadonlyMap<string, string>,
  audioInfoMap: ReadonlyMap<string, ActivityAudioHydrationInfo>,
): T {
  return mapMediaBlocks(config, (rawMedia) => {
    const base = stripMediaBlock(rawMedia);
    if (!base) return undefined;

    if (typeof base.imageAssetId === 'string') {
      const imageUrl = imageUrlMap.get(base.imageAssetId);
      if (imageUrl) {
        base.imageUrl = imageUrl;
      }
    }

    if (typeof base.audioAssetId === 'string') {
      const info = audioInfoMap.get(base.audioAssetId);
      if (info) {
        base.audioUrl = info.url;
        base.audioDurationSeconds = info.durationSeconds;
        base.audioIsConverted = info.isConverted;
        base.audioTranscodeFailed = info.transcodeFailed;
      }
    }

    return base;
  });
}

/**
 * Remapea `imageAssetId` y `audioAssetId` tras clonar una actividad y limpia URLs transitorias.
 */
export function remapActivityMediaAssetIds<T>(
  config: T,
  imageIdMap: ReadonlyMap<string, string>,
  audioIdMap: ReadonlyMap<string, string>,
): T {
  return mapMediaBlocks(config, (rawMedia) => {
    const base = stripMediaBlock(rawMedia);
    if (!base) return undefined;

    if (typeof base.imageAssetId === 'string') {
      const mapped = imageIdMap.get(base.imageAssetId);
      if (mapped) {
        base.imageAssetId = mapped;
      } else {
        delete base.imageAssetId;
        delete base.imageAlt;
      }
    }

    if (typeof base.audioAssetId === 'string') {
      const mapped = audioIdMap.get(base.audioAssetId);
      if (mapped) {
        base.audioAssetId = mapped;
      } else {
        delete base.audioAssetId;
      }
    }

    return Object.keys(base).length > 0 ? base : undefined;
  });
}
