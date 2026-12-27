import { z } from 'zod';
import {
  ACTIVITY_NON_GAME_MAX_IMAGES,
  ActivityMediaSupportSchema,
  extractActivityMediaAssetIds,
} from './media-support';

export const LISTENING_MIN_QUESTIONS = 1;
export const LISTENING_MAX_QUESTIONS = 30;
export const LISTENING_MAX_PLAYS_MIN = 1;
export const LISTENING_MAX_PLAYS_MAX = 10;
export const LISTENING_MAX_IMAGES = ACTIVITY_NON_GAME_MAX_IMAGES;
export const LISTENING_MAX_AUDIOS = 1;
export const LISTENING_TRANSCRIPT_MAX_LENGTH = 5000;
export const LISTENING_AUDIO_PLAY_ITEM_ID = '__audio_play';

const noHtml = (v: string): boolean => !/<[^>]*>/.test(v);

export const ListeningQuestionKindSchema = z.enum(['multiple_choice', 'true_false']);
export type ListeningQuestionKind = z.infer<typeof ListeningQuestionKindSchema>;

export const ListeningOptionSchema = z.object({
  id: z.string().uuid(),
  text: z
    .string()
    .trim()
    .min(1, 'El texto de la opción es obligatorio')
    .max(300, 'La opción no puede superar 300 caracteres')
    .refine(noHtml, { message: 'El texto no puede contener HTML' }),
});
export type ListeningOption = z.infer<typeof ListeningOptionSchema>;

export const ListeningQuestionMediaSchema = z
  .object({
    imageAssetId: z.string().uuid().optional(),
    imageAlt: z
      .string()
      .trim()
      .max(200)
      .refine(noHtml, { message: 'El texto alternativo no puede contener HTML' })
      .optional(),
    imageUrl: z.string().url().optional(),
  })
  .strict();
export type ListeningQuestionMedia = z.infer<typeof ListeningQuestionMediaSchema>;

export const ListeningQuestionSchema = z
  .object({
    id: z.string().uuid(),
    kind: ListeningQuestionKindSchema,
    prompt: z
      .string()
      .trim()
      .min(1, 'El enunciado de la pregunta es obligatorio')
      .max(1000, 'El enunciado no puede superar 1000 caracteres')
      .refine(noHtml, { message: 'El texto no puede contener HTML' }),
    options: z
      .array(ListeningOptionSchema)
      .min(2, 'Cada pregunta debe tener al menos 2 opciones')
      .max(6, 'Cada pregunta admite máximo 6 opciones'),
    explanation: z
      .string()
      .trim()
      .max(1000, 'La explicación no puede superar 1000 caracteres')
      .refine(noHtml, { message: 'El texto no puede contener HTML' })
      .optional(),
    media: ListeningQuestionMediaSchema.optional(),
  })
  .superRefine((val, ctx) => {
    if (val.kind === 'true_false' && val.options.length !== 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Las preguntas de Verdadero / Falso deben tener exactamente 2 opciones',
        path: ['options'],
      });
    }

    const seenIds = new Set<string>();
    const seenTexts = new Set<string>();
    for (let i = 0; i < val.options.length; i += 1) {
      const opt = val.options[i];
      if (!opt) continue;
      if (seenIds.has(opt.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Los identificadores de opciones deben ser únicos en cada pregunta',
          path: ['options', i, 'id'],
        });
      }
      seenIds.add(opt.id);

      const normalized = opt.text.trim().toLowerCase();
      if (seenTexts.has(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Las opciones de una misma pregunta no pueden repetirse',
          path: ['options', i, 'text'],
        });
      }
      seenTexts.add(normalized);
    }
  });
export type ListeningQuestion = z.infer<typeof ListeningQuestionSchema>;

export const ListeningConfigSchema = z
  .object({
    instructions: z
      .string()
      .trim()
      .max(2000, 'Las instrucciones no pueden superar 2000 caracteres')
      .refine(noHtml, { message: 'El texto no puede contener HTML' })
      .optional(),
    media: ActivityMediaSupportSchema.optional(),
    maxPlays: z
      .number()
      .int('El límite de reproducciones debe ser un número entero')
      .min(LISTENING_MAX_PLAYS_MIN, 'El límite mínimo es 1 reproducción')
      .max(LISTENING_MAX_PLAYS_MAX, 'El límite máximo es 10 reproducciones')
      .nullable()
      .optional(),
    transcript: z
      .string()
      .trim()
      .max(
        LISTENING_TRANSCRIPT_MAX_LENGTH,
        `La transcripción no puede superar ${LISTENING_TRANSCRIPT_MAX_LENGTH} caracteres`,
      )
      .refine(noHtml, { message: 'La transcripción no puede contener HTML' })
      .optional(),
    showTranscriptAfterClose: z.boolean().optional().default(false),
    questions: z
      .array(ListeningQuestionSchema)
      .min(LISTENING_MIN_QUESTIONS, 'Agrega al menos 1 pregunta')
      .max(LISTENING_MAX_QUESTIONS, `Máximo ${LISTENING_MAX_QUESTIONS} preguntas por actividad`),
  })
  .superRefine((val, ctx) => {
    const seenQuestionIds = new Set<string>();
    for (let i = 0; i < val.questions.length; i += 1) {
      const question = val.questions[i];
      if (!question) continue;
      if (seenQuestionIds.has(question.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Los identificadores de preguntas deben ser únicos',
          path: ['questions', i, 'id'],
        });
      }
      seenQuestionIds.add(question.id);
    }

    const { imageAssetIds, audioAssetIds } = extractActivityMediaAssetIds(val);
    if (audioAssetIds.length > LISTENING_MAX_AUDIOS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Esta actividad de Listening admite 1 audio principal y máximo 10 imágenes.',
        path: ['media'],
      });
    }
    if (imageAssetIds.length > LISTENING_MAX_IMAGES) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Esta actividad de Listening admite 1 audio principal y máximo 10 imágenes.',
        path: ['media'],
      });
    }
  });
export type ListeningConfig = z.infer<typeof ListeningConfigSchema>;

export const ListeningAnswerKeySchema = z.object({
  questions: z.record(z.string().uuid(), z.string().uuid()),
});
export type ListeningAnswerKey = z.infer<typeof ListeningAnswerKeySchema>;
