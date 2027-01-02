import { z } from 'zod';
import { Level } from '../enums';

export const UNIT_MAX_ACTIVE_PER_ORG = 100;
export const UNIT_MAX_ACTIVE_PER_LEVEL = 30;
export const UNIT_TITLE_MAX_LENGTH = 100;
export const UNIT_DESCRIPTION_MAX_LENGTH = 300;

export const UnitRefSchema = z.object({
  id: z.string(),
  title: z.string(),
  level: z.nativeEnum(Level),
  position: z.number().int().nonnegative(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  archivedAt: z.string().nullable(),
});

export type UnitRef = z.infer<typeof UnitRefSchema>;

export const UnitViewSchema = UnitRefSchema.extend({
  description: z.string().nullable(),
  activitiesCount: z.number().int().nonnegative(),
  createdBy: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  createdAt: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
  updatedAt: z.string(),
});

export type UnitView = z.infer<typeof UnitViewSchema>;

export const UnitListResponseSchema = z.object({
  items: z.array(UnitViewSchema),
  total: z.number().int().nonnegative(),
});

export type UnitListResponse = z.infer<typeof UnitListResponseSchema>;

export const CreateUnitSchema = z.object({
  level: z.nativeEnum(Level),
  title: z.string().trim().min(1).max(UNIT_TITLE_MAX_LENGTH),
  description: z.string().trim().max(UNIT_DESCRIPTION_MAX_LENGTH).nullable().optional(),
});

export type CreateUnitInput = z.infer<typeof CreateUnitSchema>;

export const UpdateUnitSchema = z.object({
  title: z.string().trim().min(1).max(UNIT_TITLE_MAX_LENGTH).optional(),
  description: z.string().trim().max(UNIT_DESCRIPTION_MAX_LENGTH).nullable().optional(),
});

export type UpdateUnitInput = z.infer<typeof UpdateUnitSchema>;

export const ReorderUnitsSchema = z.object({
  level: z.nativeEnum(Level),
  unitIds: z.array(z.string().uuid()),
});

export type ReorderUnitsInput = z.infer<typeof ReorderUnitsSchema>;

export const UnitProgressSummarySchema = z.object({
  unit: UnitRefSchema.nullable(),
  completedCount: z.number().int().nonnegative(),
  totalCount: z.number().int().nonnegative(),
  pendingCount: z.number().int().nonnegative(),
});

export type UnitProgressSummary = z.infer<typeof UnitProgressSummarySchema>;
