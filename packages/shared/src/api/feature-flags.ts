import { z } from 'zod';

export const DEFAULT_WEEKLY_GOAL_ACTIONS = 2;
export const MIN_WEEKLY_GOAL_ACTIONS = 1;
export const MAX_WEEKLY_GOAL_ACTIONS = 7;

export const UpdateWeeklyGoalRequestSchema = z.object({
  weeklyGoalActions: z.number().int().min(MIN_WEEKLY_GOAL_ACTIONS).max(MAX_WEEKLY_GOAL_ACTIONS),
});

export type UpdateWeeklyGoalRequest = z.infer<typeof UpdateWeeklyGoalRequestSchema>;

export const FeatureFlagsResponseSchema = z
  .object({
    organizationId: z.string().optional(),
    flags: z
      .object({
        games: z.boolean().optional(),
        extra_content: z.boolean().optional(),
        announcements: z.boolean().optional(),
      })
      .passthrough()
      .optional(),
    config: z
      .object({
        passing_score: z.number().optional(),
        retention_days: z.number().optional(),
        pending_upload_ttl_days: z.number().optional(),
        ungraded_reminder_days: z.number().optional(),
        weekly_goal_actions: z
          .number()
          .int()
          .min(MIN_WEEKLY_GOAL_ACTIONS)
          .max(MAX_WEEKLY_GOAL_ACTIONS)
          .optional()
          .default(DEFAULT_WEEKLY_GOAL_ACTIONS),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type FeatureFlagsResponse = z.infer<typeof FeatureFlagsResponseSchema>;
