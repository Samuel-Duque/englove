import { z } from 'zod';

export const DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP = 50;
export const MIN_GUARDIAN_SUMMARY_DAILY_CAP = 1;
export const MAX_GUARDIAN_SUMMARY_DAILY_CAP = 60;

export const UpdateGuardianSummariesFlagRequestSchema = z.object({
  enabled: z.boolean(),
  dailyCap: z
    .number()
    .int()
    .min(MIN_GUARDIAN_SUMMARY_DAILY_CAP)
    .max(MAX_GUARDIAN_SUMMARY_DAILY_CAP)
    .optional(),
});

export type UpdateGuardianSummariesFlagRequest = z.infer<
  typeof UpdateGuardianSummariesFlagRequestSchema
>;

export const WeeklySummaryUnsubscribeRequestSchema = z.object({
  token: z.string().min(20).max(512),
});

export type WeeklySummaryUnsubscribeRequest = z.infer<
  typeof WeeklySummaryUnsubscribeRequestSchema
>;

export const WeeklySummaryUnsubscribeResponseSchema = z.object({
  unsubscribed: z.literal(true),
  message: z.string(),
});

export type WeeklySummaryUnsubscribeResponse = z.infer<
  typeof WeeklySummaryUnsubscribeResponseSchema
>;
