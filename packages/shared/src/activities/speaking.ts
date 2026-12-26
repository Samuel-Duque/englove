import { z } from 'zod';
import { StructuredRubricSchema } from './rubric';
import { ActivityMediaSupportSchema } from './media-support';

export const SpeakingConfigSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' }),
  exampleUrl: z
    .string()
    .url()
    .refine((url) => url.startsWith('https://'), { message: 'URL de ejemplo debe ser HTTPS' })
    .nullable()
    .optional()
    .transform((url) => url ?? undefined),
  minDurationSeconds: z.literal(2).default(2),
  maxDurationSeconds: z.number().int().min(2).max(300, 'La grabación no puede durar más de 300 segundos').default(120),
  rubric: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' })
    .optional(),
  structuredRubric: StructuredRubricSchema.nullable().optional(),
  showRubricToStudent: z.boolean().optional().default(false),
  media: ActivityMediaSupportSchema.optional(),
});

export type SpeakingConfig = z.infer<typeof SpeakingConfigSchema>;
