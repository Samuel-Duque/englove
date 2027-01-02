import { z } from 'zod';
import {
  ActivityType,
  AttemptStatus,
  AgeSegment,
  FeedbackSnippetCategory,
  MediaAssetStatus,
} from '../enums';
import {
  RubricSelectionsSchema,
  StructuredRubricSchema,
  StudentRubricBreakdownItemSchema,
} from '../activities/rubric';

export {
  STRUCTURED_RUBRIC_MIN_CRITERIA,
  STRUCTURED_RUBRIC_MAX_CRITERIA,
  STRUCTURED_RUBRIC_MIN_LEVELS,
  STRUCTURED_RUBRIC_MAX_LEVELS,
  StructuredRubricLevelSchema,
  StructuredRubricCriterionSchema,
  StructuredRubricSchema,
  RubricSelectionSchema,
  RubricSelectionsSchema,
  StudentRubricBreakdownItemSchema,
  calculateSuggestedRubricScore,
  buildStudentRubricBreakdown,
} from '../activities/rubric';
export type {
  StructuredRubricLevel,
  StructuredRubricCriterion,
  StructuredRubric,
  RubricSelection,
  StudentRubricBreakdownItem,
} from '../activities/rubric';

export const FEEDBACK_SNIPPET_CATEGORIES = [
  FeedbackSnippetCategory.encouragement,
  FeedbackSnippetCategory.pronunciation,
  FeedbackSnippetCategory.grammar,
  FeedbackSnippetCategory.vocabulary,
  FeedbackSnippetCategory.general,
] as const;

export const FEEDBACK_SNIPPET_CATEGORY_LABELS: Readonly<Record<FeedbackSnippetCategory, string>> = {
  encouragement: 'Aliento',
  pronunciation: 'Pronunciación',
  grammar: 'Gramática',
  vocabulary: 'Vocabulario',
  general: 'General',
};

export const FEEDBACK_SNIPPET_MAX_PER_ORG = 50;
export const FEEDBACK_SNIPPET_MAX_LENGTH = 300;

export const DEFAULT_FEEDBACK_SNIPPETS: ReadonlyArray<{
  category: FeedbackSnippetCategory;
  text: string;
}> = [
  {
    category: FeedbackSnippetCategory.encouragement,
    text: '¡Excelente trabajo! Se nota tu esfuerzo y dedicación en esta entrega.',
  },
  {
    category: FeedbackSnippetCategory.encouragement,
    text: 'Vas por muy buen camino. Sigue practicando un poco cada día para ganar confianza.',
  },
  {
    category: FeedbackSnippetCategory.pronunciation,
    text: 'Tu pronunciación se entiende muy bien; cuida un poco más el sonido final de las palabras.',
  },
  {
    category: FeedbackSnippetCategory.pronunciation,
    text: 'Intenta grabar a un ritmo más pausado para que cada sílaba suene más clara.',
  },
  {
    category: FeedbackSnippetCategory.grammar,
    text: 'Buen intento con la estructura de la oración; revisa la conjugación del verbo en pasado simple.',
  },
  {
    category: FeedbackSnippetCategory.grammar,
    text: 'Recuerda revisar el orden sujeto + verbo + complemento en tus oraciones en inglés.',
  },
  {
    category: FeedbackSnippetCategory.vocabulary,
    text: 'Usaste muy buen vocabulario de la unidad. Prueba agregar una palabra nueva en la próxima tarea.',
  },
  {
    category: FeedbackSnippetCategory.general,
    text: 'Lee con calma la consigna antes de enviar para asegurarte de responder todas las partes.',
  },
];

const snippetTextRefine = (value: string): boolean => !/<[^>]*>/.test(value);

export const FeedbackSnippetViewSchema = z.object({
  id: z.string(),
  category: z.nativeEnum(FeedbackSnippetCategory),
  text: z.string(),
  position: z.number().int().min(0),
  createdBy: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  updatedAt: z.string(),
});

export type FeedbackSnippetView = z.infer<typeof FeedbackSnippetViewSchema>;

export const FeedbackSnippetListResponseSchema = z.object({
  items: z.array(FeedbackSnippetViewSchema),
  total: z.number().int().min(0),
  maxLimit: z.number().int().min(1),
});

export type FeedbackSnippetListResponse = z.infer<typeof FeedbackSnippetListResponseSchema>;

export const CreateFeedbackSnippetSchema = z.object({
  category: z.nativeEnum(FeedbackSnippetCategory),
  text: z
    .string()
    .trim()
    .min(1, 'El texto de la frase es obligatorio')
    .max(FEEDBACK_SNIPPET_MAX_LENGTH, `Máximo ${FEEDBACK_SNIPPET_MAX_LENGTH} caracteres`)
    .refine(snippetTextRefine, { message: 'El texto no puede contener HTML' }),
});

export const UpdateFeedbackSnippetSchema = z
  .object({
    category: z.nativeEnum(FeedbackSnippetCategory).optional(),
    text: z
      .string()
      .trim()
      .min(1, 'El texto de la frase es obligatorio')
      .max(FEEDBACK_SNIPPET_MAX_LENGTH, `Máximo ${FEEDBACK_SNIPPET_MAX_LENGTH} caracteres`)
      .refine(snippetTextRefine, { message: 'El texto no puede contener HTML' })
      .optional(),
  })
  .refine((data) => data.category !== undefined || data.text !== undefined, {
    message: 'Debes indicar al menos una categoría o texto para actualizar',
  });

export const ReorderFeedbackSnippetsSchema = z.object({
  orderedIds: z.array(z.string().uuid()),
});

export const STICKER_CODES = [
  'great_job',
  'good_pronunciation',
  'creative_answer',
  'grammar_star',
  'super_effort',
  'keep_practicing',
] as const;

export type StickerCode = (typeof STICKER_CODES)[number];

const StickerCodeSchema = z.enum(STICKER_CODES);

export interface StickerDefinition {
  code: StickerCode;
  label: string;
  emoji: string;
}

export const STICKERS: Readonly<Record<StickerCode, StickerDefinition>> = {
  great_job: { code: 'great_job', label: '¡Excelente trabajo!', emoji: '🌟' },
  good_pronunciation: { code: 'good_pronunciation', label: '¡Muy buena pronunciación!', emoji: '🎙️' },
  creative_answer: { code: 'creative_answer', label: '¡Respuesta muy creativa!', emoji: '💡' },
  grammar_star: { code: 'grammar_star', label: '¡Estrella de la gramática!', emoji: '📚' },
  super_effort: { code: 'super_effort', label: '¡Súper esfuerzo!', emoji: '🚀' },
  keep_practicing: { code: 'keep_practicing', label: '¡Sigue practicando!', emoji: '💪' },
};

const ReviewStudentViewSchema = z.object({
  id: z.string(),
  displayName: z.string(),
  ageSegment: z.nativeEnum(AgeSegment),
});

const ReviewGroupViewSchema = z.object({
  id: z.string(),
  name: z.string(),
});

const ReviewActivityViewSchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.nativeEnum(ActivityType),
});

const ReviewAssignmentViewSchema = z.object({
  id: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  dueAt: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  cancelledAt: z.string().nullable().optional().default(null),
});

const ReviewAttemptSummaryViewSchema = z.object({
  attemptId: z.string(),
  attemptNumber: z.number().int(),
  status: z.nativeEnum(AttemptStatus),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  score: z.number().nullable().optional().default(null),
  stars: z.number().int().optional().default(0),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  finishedAt: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  gradedAt: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retryGrantedAt: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retryExtendUntil: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  effectiveDueAt: z.string().optional().default(''),
  canGrantRetry: z.boolean().optional().default(false),
});

export const REVIEW_AUDIO_MIN_SECONDS = 2;
export const REVIEW_AUDIO_MAX_SECONDS = 90;
export const REVIEW_AUDIO_MAX_BYTES = 5 * 1024 * 1024;

export const ReviewAudioAssetViewSchema = z.object({
  id: z.string(),
  status: z.nativeEnum(MediaAssetStatus),
  durationSeconds: z.number().nullable().optional().default(null),
  isConverted: z.boolean().optional().default(false),
  transcodeFailed: z.boolean().optional().default(false),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retentionUntil: z.string().nullable().optional().default(null),
});

export type ReviewAudioAssetView = z.infer<typeof ReviewAudioAssetViewSchema>;

export const ReviewAudioUploadUrlResponseSchema = z.object({
  assetId: z.string(),
  uploadUrl: z.string(),
  expiresAt: z.string(),
});

export type ReviewAudioUploadUrlResponse = z.infer<typeof ReviewAudioUploadUrlResponseSchema>;

export const ReviewAudioConfirmResponseSchema = z.object({
  assetId: z.string(),
  status: z.nativeEnum(MediaAssetStatus),
  durationSeconds: z.number(),
});

export type ReviewAudioConfirmResponse = z.infer<typeof ReviewAudioConfirmResponseSchema>;

export const ReviewAudioPlaybackUrlResponseSchema = z.object({
  url: z.string(),
  expiresAt: z.string(),
  expiresIn: z.number().int(),
  isConverted: z.boolean(),
  transcodeFailed: z.boolean(),
  durationSeconds: z.number().nullable(),
  format: z.enum(['converted', 'raw']),
  compatibilityWarning: z.boolean(),
});

export type ReviewAudioPlaybackUrlResponse = z.infer<typeof ReviewAudioPlaybackUrlResponseSchema>;

const ReviewFeedbackViewSchema = z.object({
  id: z.string().optional().default(''),
  comment: z.string().nullable().optional().default(null),
  stickers: z.array(StickerCodeSchema).default([]),
  rubricSelections: RubricSelectionsSchema.nullable().optional().default(null),
  reviewerId: z.string().optional().default(''),
  teacherAudio: ReviewAudioAssetViewSchema.nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string().optional().default(() => new Date().toISOString()),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  updatedAt: z.string().optional().default(() => new Date().toISOString()),
});

const ReviewMediaAssetViewSchema = z.object({
  id: z.string(),
  status: z.nativeEnum(MediaAssetStatus),
  durationSeconds: z.number().nullable().optional().default(null),
  isConverted: z.boolean().optional().default(false),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retentionUntil: z.string().nullable().optional().default(null),
  isPortfolioHighlight: z.boolean().optional().default(false),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  portfolioPinnedAt: z.string().nullable().optional().default(null),
  portfolioNote: z.string().nullable().optional().default(null),
});

const ReviewListItemViewSchema = z.object({
  student: ReviewStudentViewSchema,
  group: ReviewGroupViewSchema,
  activity: ReviewActivityViewSchema,
  assignment: ReviewAssignmentViewSchema,
  attempt: ReviewAttemptSummaryViewSchema,
  review: ReviewFeedbackViewSchema.nullable().optional().default(null),
  mediaAsset: ReviewMediaAssetViewSchema.nullable().optional().default(null),
  studentPortfolioCount: z.number().int().min(0).optional().default(0),
});

export type ReviewListItemView = z.infer<typeof ReviewListItemViewSchema>;

export const ReviewListResponseSchema = z.object({
  items: z.array(ReviewListItemViewSchema),
  total: z.number().int().optional().default(0),
  offset: z.number().int().optional(),
  limit: z.number().int().optional(),
});

export type ReviewListResponse = z.infer<typeof ReviewListResponseSchema>;

const ReviewItemDetailViewSchema = z.object({
  id: z.string(),
  question: z.string().optional(),
  prompt: z.string().optional(),
  correctAnswer: z.unknown().optional(),
  explanation: z.string().nullable().optional(),
  rubricText: z.string().nullable().optional(),
  showRubricToStudent: z.boolean().optional(),
  maxDurationSeconds: z.number().optional(),
  weight: z.number().optional(),
});

export type ReviewItemDetailView = z.infer<typeof ReviewItemDetailViewSchema>;

const AttemptHistoryItemViewSchema = z.object({
  attemptId: z.string(),
  attemptNumber: z.number().int(),
  status: z.nativeEnum(AttemptStatus),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  score: z.number().nullable().optional().default(null),
  stars: z.number().int().optional().default(0),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  finishedAt: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  gradedAt: z.string().nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retryGrantedAt: z.string().nullable().optional().default(null),
  review: z
    .object({
      comment: z.string().nullable().optional().default(null),
      stickers: z.array(StickerCodeSchema).default([]),
      teacherAudio: ReviewAudioAssetViewSchema.nullable().optional().default(null),
    })
    .nullable()
    .optional()
    .default(null),
});

export type AttemptHistoryItemView = z.infer<typeof AttemptHistoryItemViewSchema>;

export const AttemptReviewDetailViewSchema = ReviewListItemViewSchema.extend({
  items: z.array(ReviewItemDetailViewSchema).optional().default([]),
  answers: z.record(z.string(), z.unknown()).optional().default({}),
  structuredRubric: StructuredRubricSchema.nullable().optional().default(null),
  attemptHistory: z.array(AttemptHistoryItemViewSchema).optional().default([]),
});

export type AttemptReviewDetailView = z.infer<typeof AttemptReviewDetailViewSchema>;

export interface GrantRetryResponse {
  attemptId: string;
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retryGrantedAt: string;
  retryGrantedBy: string;
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  retryExtendUntil: string | null;
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  effectiveDueAt: string;
}

const StudentFeedbackAttemptViewSchema = z.object({
  id: z.string(),
  attemptNumber: z.number().int(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  score: z.number(),
  stars: z.number().int(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  gradedAt: z.string().optional().default(''),
  comment: z.string().nullable().optional(),
  stickers: z
    .array(
      z.object({
        code: z.string(),
        label: z.string().optional().default(''),
        emoji: z.string().optional().default('⭐'),
      }),
    )
    .default([]),
  teacherAudio: ReviewAudioAssetViewSchema.nullable().optional().default(null),
  rubricBreakdown: z.array(StudentRubricBreakdownItemSchema).nullable().optional().default(null),
});

export type StudentFeedbackAttemptView = z.infer<typeof StudentFeedbackAttemptViewSchema>;

const StudentFeedbackItemViewSchema = z.object({
  assignmentId: z.string(),
  activityTitle: z.string(),
  activityType: z.nativeEnum(ActivityType),
  latestAttempt: StudentFeedbackAttemptViewSchema,
  hasAvailableRetry: z.boolean(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  effectiveDueAt: z.string().optional().default(''),
  explanations: z.record(z.string(), z.string()).optional(),
  transcript: z.string().optional(),
  attempts: z.array(StudentFeedbackAttemptViewSchema).default([]),
});

export type StudentFeedbackItemView = z.infer<typeof StudentFeedbackItemViewSchema>;

export const StudentFeedbackListResponseSchema = z.object({
  items: z.array(StudentFeedbackItemViewSchema),
  total: z.number().int().optional(),
});

export type StudentFeedbackListResponse = z.infer<typeof StudentFeedbackListResponseSchema>;
