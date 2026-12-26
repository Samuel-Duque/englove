import { z } from 'zod';
import { StructuredRubricSchema } from './rubric';
import { ActivityMediaSupportSchema, validateNonGameMediaLimits } from './media-support';

const OpenQuestionItemSchema = z.object({
  id: z.string().uuid(),
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' }),
  rubric: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' })
    .optional(),
  maxLength: z.number().int().min(1).max(10000).default(2000),
  media: ActivityMediaSupportSchema.optional(),
});

export type OpenQuestionItem = z.infer<typeof OpenQuestionItemSchema>;

const SingleItemShape = {
  prompt: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' }),
  rubric: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => !/<[^>]*>/.test(v), { message: 'El texto no puede contener HTML' })
    .optional(),
  maxLength: z.number().int().min(1).max(10000).default(2000),
};

export const OpenQuestionConfigSchema = z
  .object({
    instructions: z.string().trim().max(2000).optional(),
    media: ActivityMediaSupportSchema.optional(),
    showRubricToStudent: z.boolean().optional().default(false),
    structuredRubric: StructuredRubricSchema.nullable().optional(),
    items: z.array(OpenQuestionItemSchema).min(1).max(50).optional(),
    ...SingleItemShape,
    prompt: SingleItemShape.prompt.optional(),
  })
  .refine(
    (data) => {
      // Must have either a valid prompt (single-item) OR items array with >= 1 item (multi-item)
      const hasSinglePrompt = typeof data.prompt === 'string' && data.prompt.trim().length > 0;
      const hasItems = Array.isArray(data.items) && data.items.length > 0;
      return hasSinglePrompt || hasItems;
    },
    {
      message: 'La actividad debe incluir al menos una pregunta abierta (prompt o lista de ítems)',
    },
  )
  .superRefine((val, ctx) => {
    validateNonGameMediaLimits(val, ctx);
  });

export type OpenQuestionConfig = z.infer<typeof OpenQuestionConfigSchema>;

/**
 * Returns a normalized list of OpenQuestionItem, supporting both single-prompt legacy activities
 * and modern multi-item open questions (RFC-01).
 */
export function getOpenQuestionItems(
  config: unknown,
  fallbackActivityId?: string,
): OpenQuestionItem[] {
  if (!config || typeof config !== 'object') return [];
  const parsed = OpenQuestionConfigSchema.safeParse(config);
  if (parsed.success && Array.isArray(parsed.data.items) && parsed.data.items.length > 0) {
    return parsed.data.items;
  }
  if ('prompt' in config && typeof config.prompt === 'string' && config.prompt.length > 0) {
    const rubric = 'rubric' in config && typeof config.rubric === 'string' ? config.rubric : undefined;
    const maxLength = 'maxLength' in config && typeof config.maxLength === 'number' ? config.maxLength : 2000;
    return [
      {
        id: fallbackActivityId || '00000000-0000-4000-8000-000000000001',
        prompt: config.prompt,
        rubric,
        maxLength,
      },
    ];
  }
  return [];
}
