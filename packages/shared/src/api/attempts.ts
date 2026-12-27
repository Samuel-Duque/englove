import { z } from 'zod';
import { ActivityType, AttemptStatus, Level, Role, AgeSegment, GameMechanic } from '../enums';
import { UnitProgressSummarySchema, UnitRefSchema } from './units';

const AttemptViewSchema = z.object({
  id: z.string(),
  assignmentId: z.string().nullable().optional(),
  activityId: z.string().nullable().optional(),
  attemptNumber: z.number().int().optional(),
  previousAttemptId: z.string().nullable().optional(),
  status: z.nativeEnum(AttemptStatus).optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  startedAt: z.string().optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  finishedAt: z.string().nullable().optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  gradedAt: z.string().nullable().optional(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  score: z.number().nullable().optional(),
  stars: z.number().nullable().optional(),
  motivationMessage: z.string().nullable().optional(),
  flags: z.array(z.string()).optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  effectiveDueAt: z.string().optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  completeUntil: z.string().optional(),
});

export type AttemptView = z.infer<typeof AttemptViewSchema>;

const StudentGameCardSchema = z.object({
  id: z.string(),
  title: z.string(),
  mechanic: z.nativeEnum(GameMechanic),
  level: z.nativeEnum(Level),
  expectedDurationSeconds: z.number().int().nullable().optional(),
  minPlausibleSeconds: z.number().int().nullable().optional(),
  bestStars: z.number().nullable().optional(),
  lastStars: z.number().nullable().optional(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  bestScore: z.number().nullable().optional(),
  bestMaxScore: z.number().nullable().optional(),
  attemptsCount: z.number().int().nonnegative().default(0),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  lastPlayedAt: z.string().nullable().optional(),
  status: z.enum(['not_started', 'in_progress', 'completed']).default('not_started'),
  inProgressAttemptId: z.string().nullable().optional(),
  unit: UnitRefSchema.nullable().optional().default(null),
});

export type StudentGameCard = z.infer<typeof StudentGameCardSchema>;

export const StudentGamesListResponseSchema = z.object({
  items: z.array(StudentGameCardSchema),
  total: z.number().int().optional().default(0),
  offset: z.number().int().optional(),
  limit: z.number().int().optional(),
});

export type StudentGamesListResponse = z.infer<typeof StudentGamesListResponseSchema>;

export const RuntimeViewSchema = z.object({
  attempt: AttemptViewSchema,
  activity: z.object({
    id: z.string(),
    title: z.string(),
    type: z.nativeEnum(ActivityType),
    level: z.nativeEnum(Level),
    config: z.unknown().optional(),
  }),
  answers: z.record(z.string(), z.unknown()).optional().default({}),
  mediaId: z.string().nullable().optional(),
  correction: z.record(z.string(), z.unknown()).nullable().optional(),
  explanations: z.record(z.string(), z.string()).optional(),
  transcript: z.string().optional(),
  audioPlayCount: z.number().int().nonnegative().optional(),
  attemptToken: z.string().nullable().optional(),
});

export type RuntimeView = z.infer<typeof RuntimeViewSchema>;

const BadgeAwardViewSchema = z.object({
  id: z.string(),
  key: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura asignado por el servidor en medalla otorgada
  awardedAt: z.string(),
});

export type BadgeAwardView = z.infer<typeof BadgeAwardViewSchema>;

export interface CompletionView {
  attempt: AttemptView;
  correction: Record<string, unknown> | null;
  explanations?: Record<string, string>;
  transcript?: string;
  newBadges: BadgeAwardView[];
}

const AssignmentCardSchema = z.object({
  id: z.string(),
  activity: z.object({
    id: z.string(),
    title: z.string(),
    type: z.nativeEnum(ActivityType),
    level: z.nativeEnum(Level),
    version: z.number().int().optional(),
    mechanic: z.nativeEnum(GameMechanic).optional(),
    unit: UnitRefSchema.nullable().optional().default(null),
  }),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  opensAt: z.string().default(''),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  dueAt: z.string().default(''),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  cancelledAt: z.string().nullable().default(null),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  effectiveDueAt: z.string().default(''),
  latestAttempt: AttemptViewSchema.nullable().default(null),
  canStart: z.boolean().default(true),
  canContinue: z.boolean().default(false),
  retryAvailable: z.boolean().default(false),
});

export type AssignmentCard = z.infer<typeof AssignmentCardSchema>;

export const AssignmentCardListResponseSchema = z.object({
  items: z.array(AssignmentCardSchema),
  total: z.number().int().optional().default(0),
  offset: z.number().int().optional(),
  limit: z.number().int().optional(),
  unitProgress: z.array(UnitProgressSummarySchema).optional().default([]),
});

export type AssignmentCardListResponse = z.infer<typeof AssignmentCardListResponseSchema>;

const StudentProgressActivityItemSchema = z.object({
  assignmentId: z.string().nullable().optional(),
  attemptId: z.string(),
  activityTitle: z.string().optional(),
  attemptNumber: z.number().int().optional(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta devuelta por el servidor
  score: z.number().nullable().optional().default(0),
  stars: z.number().int().optional().default(0),
});

export const WeeklyGoalProgressSchema = z.object({
  target: z.number().int().min(1).max(7),
  completedThisWeek: z.number().int().nonnegative(),
  achieved: z.boolean(),
  weekKey: z.string(),
});

export type WeeklyGoalProgress = z.infer<typeof WeeklyGoalProgressSchema>;

export const StudentProgressViewSchema = z.object({
  activities: z.array(StudentProgressActivityItemSchema).default([]),
  badges: z.array(BadgeAwardViewSchema).default([]),
  lockedBadges: z
    .array(
      z.object({
        key: z.string(),
        name: z.string(),
        description: z.string(),
        icon: z.string(),
      }),
    )
    .optional()
    .default([]),
  streak: z
    .object({
      weeks: z.number().int().optional().default(0),
      forgivenessAvailable: z.boolean().optional().default(false),
      activeWeeksSinceForgivenessUsed: z.number().int().optional().default(0),
      periodKey: z.string().nullable().optional().default(null),
    })
    .optional()
    .default({
      weeks: 0,
      forgivenessAvailable: false,
      activeWeeksSinceForgivenessUsed: 0,
      periodKey: null,
    }),
  weeklyGoal: WeeklyGoalProgressSchema.optional(),
});

export type StudentProgressView = z.infer<typeof StudentProgressViewSchema>;

export const StudentProfileViewSchema = z.object({
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.nativeEnum(Role),
  }),
  student: z.object({
    id: z.string(),
    ageSegment: z.nativeEnum(AgeSegment),
    canSwitchInterface: z.boolean(),
    level: z.nativeEnum(Level).nullable().optional(),
    birthDate: z.string().nullable().optional(),
  }),
});

export type StudentProfileView = z.infer<typeof StudentProfileViewSchema>;

export interface MediaUploadUrlInput {
  attemptId: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MediaUploadUrlResponse {
  mediaId: string;
  uploadUrl: string;
  expiresAt: string;
  id?: string;
}

export const MediaPlaybackUrlResponseSchema = z.object({
  url: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor en respuesta de intento
  expiresAt: z.string(),
  expiresIn: z.number().optional(),
  isConverted: z.boolean().optional(),
  durationSeconds: z.number().nullable().optional(),
  format: z.enum(['converted', 'raw']),
  compatibilityWarning: z.boolean(),
});

export type MediaPlaybackUrlResponse = z.infer<typeof MediaPlaybackUrlResponseSchema>;

export interface MediaConfirmResponse {
  mediaId: string;
  status: string;
  durationSeconds: number;
  id?: string;
}

export const MediaConfirmResponseSchema: z.ZodType<MediaConfirmResponse> = z
  .object({
    mediaId: z.string().optional(),
    id: z.string().optional(),
    status: z.string().optional().default('ready'),
    durationSeconds: z.number().optional().default(0),
  })
  .transform((data): MediaConfirmResponse => ({
    mediaId: data.mediaId ?? data.id ?? '',
    id: data.id ?? data.mediaId ?? '',
    status: data.status,
    durationSeconds: data.durationSeconds,
  }));
