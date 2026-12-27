import { z } from 'zod';
import { ActivityType } from '../enums';

export const ItemAnalysisDistractorSchema = z.object({
  optionId: z.string(),
  text: z.string(),
  count: z.number().int().min(1),
});

export type ItemAnalysisDistractor = z.infer<typeof ItemAnalysisDistractorSchema>;

export const ItemAnalysisBlankSchema = z.object({
  itemId: z.string(),
  itemIndex: z.number().int().min(1),
  blankId: z.string(),
  blankIndex: z.number().int().min(1),
  promptPreview: z.string(),
  correctCount: z.number().int().min(0),
  incorrectCount: z.number().int().min(0),
  unansweredCount: z.number().int().min(0),
  accuracyPercent: z.number().int().min(0).max(100),
  needsReinforcement: z.boolean(),
  expectedOptionText: z.string(),
  topDistractor: ItemAnalysisDistractorSchema.nullable(),
});

export type ItemAnalysisBlank = z.infer<typeof ItemAnalysisBlankSchema>;

export const AssignmentItemAnalysisResponseSchema = z.object({
  assignmentId: z.string(),
  activityId: z.string(),
  activityTitle: z.string(),
  activityType: z.enum([ActivityType.fill_blank, ActivityType.exam, ActivityType.listening]),
  gradedStudentCount: z.number().int().min(0),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  evaluatedAt: z.string(),
  blanks: z.array(ItemAnalysisBlankSchema),
});

export type AssignmentItemAnalysisResponse = z.infer<typeof AssignmentItemAnalysisResponseSchema>;
