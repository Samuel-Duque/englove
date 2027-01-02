import { z } from 'zod';
import { ActivityStatus, ActivityType, GameMechanic, Level, SkillTag } from '../enums';
import { UnitRefSchema } from './units';
import { CONVERTIBLE_GAME_MECHANICS, GAME_CONVERSION_DIRECTIONS } from '../activities/game-conversion';

export const ActivitySummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.nativeEnum(ActivityType),
  level: z.nativeEnum(Level),
  mechanic: z.nativeEnum(GameMechanic).nullable().optional().default(null),
  status: z.nativeEnum(ActivityStatus).optional().default(ActivityStatus.published),
  version: z.number().int().optional().default(1),
  parentId: z.string().nullable().optional().default(null),
  unit: UnitRefSchema.nullable().optional().default(null),
  skillTags: z.array(z.nativeEnum(SkillTag)).optional().default([]),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string().optional().default(() => new Date().toISOString()),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  updatedAt: z.string().optional().default(() => new Date().toISOString()),
});

export type ActivitySummary = z.infer<typeof ActivitySummarySchema>;

export const ActivityEditorSchema = ActivitySummarySchema.extend({
  expectedDurationSeconds: z.number().nullable().optional().default(null),
  minPlausibleSeconds: z.number().nullable().optional().default(null),
  config: z.unknown().optional().default({}),
  answerKey: z.unknown().optional(),
  weightsAdjusted: z.boolean().optional().default(false),
});

export type ActivityEditor = z.infer<typeof ActivityEditorSchema>;

export const ActivityListResponseSchema = z.object({
  items: z.array(ActivitySummarySchema),
  total: z.number().int().optional().default(0),
  offset: z.number().int().optional(),
  limit: z.number().int().optional(),
});

export type ActivityListResponse = z.infer<typeof ActivityListResponseSchema>;

export const ConvertGameMechanicRequestSchema = z.object({
  targetMechanic: z.enum(CONVERTIBLE_GAME_MECHANICS),
  title: z.string().trim().min(1).max(100).optional(),
  direction: z.enum(GAME_CONVERSION_DIRECTIONS).optional(),
  distractorsPerQuestion: z.union([z.literal(2), z.literal(3)]).optional(),
});

export type ConvertGameMechanicRequest = z.infer<typeof ConvertGameMechanicRequestSchema>;

export const ConvertGameMechanicResponseSchema = z.object({
  activity: ActivityEditorSchema,
  warnings: z.array(z.string()),
});

export type ConvertGameMechanicResponse = z.infer<typeof ConvertGameMechanicResponseSchema>;
