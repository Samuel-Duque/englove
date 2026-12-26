import { z } from 'zod';
import { ActivityStatus, ActivityType, Level, AssignmentAvailability } from '../enums';
import { ASSIGNMENT_CLONE_BATCH_MAX } from '../activities/media-support';
import { UnitRefSchema } from './units';

const AssignmentActivitySummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.nativeEnum(ActivityType),
  level: z.nativeEnum(Level),
  version: z.number().int().optional().default(1),
  status: z.nativeEnum(ActivityStatus).optional().default(ActivityStatus.published),
  unit: UnitRefSchema.nullable().optional().default(null),
});

const AssignmentGroupSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  archivedAt: z.string().nullable().optional().default(null),
});

export const AssignmentViewSchema = z.object({
  id: z.string(),
  activity: AssignmentActivitySummarySchema.optional().default({
    id: '',
    title: '',
    type: ActivityType.fill_blank,
    level: Level.A1,
    version: 1,
    status: ActivityStatus.published,
    unit: null,
  }),
  group: AssignmentGroupSummarySchema.optional().default({
    id: '',
    name: '',
    archivedAt: null,
  }),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  opensAt: z.string().optional().default(''),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  dueAt: z.string().optional().default(''),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  cancelledAt: z.string().nullable().optional().default(null),
  historicalStudentCount: z.number().int().nullable().optional().default(null),
  obligatedStudentCount: z.number().int().nonnegative().optional(),
  availability: z.nativeEnum(AssignmentAvailability).optional().default(AssignmentAvailability.open),
  totalAttempts: z.number().int().optional(),
  submittedAttempts: z.number().int().optional(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string().optional().default(() => new Date().toISOString()),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  updatedAt: z.string().optional().default(() => new Date().toISOString()),
});

export type AssignmentView = z.infer<typeof AssignmentViewSchema>;

export interface CreateAssignmentInput {
  activityId: string;
  groupIds: string[];
  opensAt: string;
  dueAt: string;
}

export const CreateAssignmentResponseSchema = z.object({
  items: z.array(AssignmentViewSchema),
  count: z.number().int().optional(),
});

export type CreateAssignmentResponse = z.infer<typeof CreateAssignmentResponseSchema>;

export const AssignmentListResponseSchema = z.object({
  items: z.array(AssignmentViewSchema),
  total: z.number().int().optional().default(0),
  offset: z.number().int().optional(),
  limit: z.number().int().optional(),
});

export type AssignmentListResponse = z.infer<typeof AssignmentListResponseSchema>;

export const CloneAssignmentsBatchRequestSchema = z.object({
  sourceAssignmentIds: z
    .array(z.string().uuid('Cada asignación debe ser un UUID v4 válido'))
    .min(1, 'Selecciona al menos una asignación')
    .max(
      ASSIGNMENT_CLONE_BATCH_MAX,
      `Puedes clonar máximo ${ASSIGNMENT_CLONE_BATCH_MAX} asignaciones por lote`,
    )
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Cada asignación puede aparecer una sola vez en el lote',
    }),
  targetGroupId: z.string().uuid('El grupo destino debe ser un UUID v4 válido'),
  anchorOpensAt: z.string().min(1, 'Indica la fecha de inicio para el grupo destino'),
});

export type CloneAssignmentsBatchRequest = z.infer<typeof CloneAssignmentsBatchRequestSchema>;

export const CloneAssignmentsBatchResponseSchema = z.object({
  items: z.array(AssignmentViewSchema),
  count: z.number().int().nonnegative(),
});

export type CloneAssignmentsBatchResponse = z.infer<typeof CloneAssignmentsBatchResponseSchema>;

export function deriveAssignmentAvailability(
  now: Date,
  opensAt: Date | string,
  dueAt: Date | string,
  cancelledAt?: Date | string | null,
): AssignmentAvailability {
  if (cancelledAt != null) {
    return AssignmentAvailability.cancelled;
  }
  const t = now.getTime();
  const openTime = typeof opensAt === 'string' ? new Date(opensAt).getTime() : opensAt.getTime();
  const dueTime = typeof dueAt === 'string' ? new Date(dueAt).getTime() : dueAt.getTime();

  if (t < openTime) {
    return AssignmentAvailability.scheduled;
  }
  if (t <= dueTime) {
    return AssignmentAvailability.open;
  }
  return AssignmentAvailability.closed;
}

export function getExtendedDueAt(dueAt: Date | string): Date {
  const d = typeof dueAt === 'string' ? new Date(dueAt) : new Date(dueAt.getTime());
  return new Date(d.getTime() + 24 * 60 * 60 * 1000);
}

const bogotaDateTimeFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatBogotaDateTime(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return bogotaDateTimeFormatter.format(d);
}
