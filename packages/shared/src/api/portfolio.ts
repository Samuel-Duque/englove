import { z } from 'zod';
import { Level, MediaAssetStatus, SkillTag } from '../enums';

export const SKILL_TAGS = [
  SkillTag.listening,
  SkillTag.speaking,
  SkillTag.reading,
  SkillTag.writing,
  SkillTag.vocabulary,
  SkillTag.grammar,
] as const;

export const SKILL_TAG_LABELS: Readonly<Record<SkillTag, string>> = {
  listening: 'Comprensión auditiva',
  speaking: 'Expresión oral',
  reading: 'Comprensión lectora',
  writing: 'Expresión escrita',
  vocabulary: 'Vocabulario',
  grammar: 'Gramática',
};

export const SKILL_TAG_DISPLAY_LABELS: Readonly<Record<SkillTag, string>> = {
  listening: 'Comprensión auditiva (Listening)',
  speaking: 'Expresión oral (Speaking)',
  reading: 'Comprensión lectora (Reading)',
  writing: 'Expresión escrita (Writing)',
  vocabulary: 'Vocabulario (Vocabulary)',
  grammar: 'Gramática (Grammar)',
};

export const ACTIVITY_MAX_SKILL_TAGS = 3;
export const PORTFOLIO_MAX_ITEMS = 5;
export const PORTFOLIO_NOTE_MAX_LENGTH = 300;
export const PORTFOLIO_UNPIN_GRACE_DAYS = 7;

export const SkillTagSchema = z.nativeEnum(SkillTag);

export const ActivitySkillTagsSchema = z
  .array(SkillTagSchema)
  .max(ACTIVITY_MAX_SKILL_TAGS, `Máximo ${ACTIVITY_MAX_SKILL_TAGS} habilidades por actividad`)
  .refine((tags) => new Set(tags).size === tags.length, {
    message: 'No se permiten habilidades duplicadas',
  });

const portfolioNoteRefine = (value: string): boolean => !/<[^>]*>/.test(value);

export const PortfolioNoteSchema = z
  .string()
  .trim()
  .max(PORTFOLIO_NOTE_MAX_LENGTH, `Máximo ${PORTFOLIO_NOTE_MAX_LENGTH} caracteres`)
  .refine(portfolioNoteRefine, { message: 'La nota no puede contener HTML' });

export const UpdatePortfolioMediaRequestSchema = z.object({
  highlighted: z.boolean(),
  note: PortfolioNoteSchema.nullable().optional(),
});

export type UpdatePortfolioMediaRequest = z.infer<typeof UpdatePortfolioMediaRequestSchema>;

export const PortfolioToggleResponseSchema = z.object({
  mediaId: z.string(),
  studentId: z.string(),
  isPortfolioHighlight: z.boolean(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  portfolioPinnedAt: z.string().nullable(),
  portfolioNote: z.string().nullable(),
  studentPortfolioCount: z.number().int().min(0),
  maxItems: z.number().int().min(1),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  retentionUntil: z.string().nullable(),
  gracePeriodApplied: z.boolean(),
});

export type PortfolioToggleResponse = z.infer<typeof PortfolioToggleResponseSchema>;

export const SkillMasteryItemSchema = z.object({
  skill: SkillTagSchema,
  gradedCount: z.number().int().min(0),
  // guardrails-ignore G-C02: promedio de solo lectura calculado en servidor
  averageScore: z.number().min(0).max(5).nullable(),
  passedCount: z.number().int().min(0),
  needsImprovementCount: z.number().int().min(0),
});

export type SkillMasteryItem = z.infer<typeof SkillMasteryItemSchema>;

export const PortfolioItemViewSchema = z.object({
  mediaId: z.string(),
  attemptId: z.string(),
  activityId: z.string(),
  activityTitle: z.string(),
  level: z.nativeEnum(Level),
  // guardrails-ignore G-C02: nota de solo lectura calculada en servidor
  score: z.number().min(0).max(5).nullable(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  recordedAt: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  pinnedAt: z.string(),
  note: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  isConverted: z.boolean(),
  transcodeFailed: z.boolean(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  retentionUntil: z.string().nullable(),
  status: z.nativeEnum(MediaAssetStatus),
});

export type PortfolioItemView = z.infer<typeof PortfolioItemViewSchema>;

export const StudentPortfolioResponseSchema = z.object({
  studentId: z.string(),
  count: z.number().int().min(0),
  maxItems: z.number().int().min(1),
  items: z.array(PortfolioItemViewSchema),
});

export type StudentPortfolioResponse = z.infer<typeof StudentPortfolioResponseSchema>;

export const PortfolioAudioPlaybackUrlResponseSchema = z.object({
  url: z.string(),
  expiresIn: z.number().int().positive(),
  expiresAt: z.string(),
  mimeType: z.string(),
  durationSeconds: z.number().nullable(),
  isConverted: z.boolean(),
  transcodeFailed: z.boolean(),
});

export type PortfolioAudioPlaybackUrlResponse = z.infer<
  typeof PortfolioAudioPlaybackUrlResponseSchema
>;
