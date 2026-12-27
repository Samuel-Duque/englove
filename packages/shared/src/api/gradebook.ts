import { z } from 'zod';
import { ActivityType, Level } from '../enums';
import { UnitRefSchema } from './units';

export const GRADEBOOK_DEFAULT_WINDOW_DAYS = 90;
export const GRADEBOOK_DEFAULT_COLUMN_LIMIT = 20;
export const GRADEBOOK_MAX_COLUMN_LIMIT = 50;
export const GRADEBOOK_EXPORT_MAX_STUDENTS = 100;
export const GRADEBOOK_EXPORT_MAX_ASSIGNMENTS = 200;

export const GradebookCellStatusSchema = z.enum([
  'graded',
  'pending_review',
  'in_progress',
  'not_started_open',
  'missing_overdue',
  'abandoned',
  'not_applicable',
  'cancelled',
]);
export type GradebookCellStatus = z.infer<typeof GradebookCellStatusSchema>;

export const GradebookExportFormatSchema = z.enum(['excel_es', 'csv_standard']);
export type GradebookExportFormat = z.infer<typeof GradebookExportFormatSchema>;

export const GradebookSortColumnsSchema = z.enum(['due_desc', 'due_asc']);
export type GradebookSortColumns = z.infer<typeof GradebookSortColumnsSchema>;

export const GradebookActivityTypeSchema = z.enum([
  ActivityType.fill_blank,
  ActivityType.open_question,
  ActivityType.speaking,
  ActivityType.exam,
  ActivityType.listening,
]);
export type GradebookActivityType = z.infer<typeof GradebookActivityTypeSchema>;

export const GradebookCellSchema = z.object({
  status: GradebookCellStatusSchema,
  attemptId: z.string().nullable(),
  attemptNumber: z.number().int().positive().nullable(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
  score: z.number().min(0).max(5).nullable(),
  passed: z.boolean().nullable(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
  previousGradedScore: z.number().min(0).max(5).nullable(),
  flags: z.array(z.string()),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
  gradedAt: z.string().nullable(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
  finishedAt: z.string().nullable(),
});
export type GradebookCell = z.infer<typeof GradebookCellSchema>;

export const GradebookAssignmentColumnSchema = z.object({
  assignmentId: z.string(),
  activityId: z.string(),
  activityTitle: z.string(),
  activityType: GradebookActivityTypeSchema,
  level: z.nativeEnum(Level),
  unit: UnitRefSchema.nullable().optional().default(null),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
  opensAt: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
  dueAt: z.string(),
  // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
  cancelledAt: z.string().nullable(),
  obligatedStudentCount: z.number().int().nonnegative(),
  submittedCount: z.number().int().nonnegative(),
  gradedCount: z.number().int().nonnegative(),
  pendingReviewCount: z.number().int().nonnegative(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
  averageScore: z.number().min(0).max(5).nullable(),
  completionRatePercent: z.number().min(0).max(100).nullable(),
});
export type GradebookAssignmentColumn = z.infer<typeof GradebookAssignmentColumnSchema>;

export const GradebookStudentRowSchema = z.object({
  studentId: z.string(),
  studentName: z.string(),
  level: z.nativeEnum(Level).nullable(),
  isCurrentMember: z.boolean(),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
  averageScore: z.number().min(0).max(5).nullable(),
  completionRatePercent: z.number().min(0).max(100).nullable(),
  gradedCount: z.number().int().nonnegative(),
  obligatedCount: z.number().int().nonnegative(),
  cells: z.record(z.string(), GradebookCellSchema),
});
export type GradebookStudentRow = z.infer<typeof GradebookStudentRowSchema>;

export const GroupGradebookResponseSchema = z.object({
  group: z.object({
    id: z.string(),
    name: z.string(),
    // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor al profesor (SPEC-17)
    archivedAt: z.string().nullable(),
  }),
  window: z.object({
    from: z.string().nullable(),
    to: z.string().nullable(),
    all: z.boolean(),
  }),
  // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
  passingScore: z.number().min(0).max(5),
  pagination: z.object({
    columnOffset: z.number().int().nonnegative(),
    columnLimit: z.number().int().min(1).max(GRADEBOOK_MAX_COLUMN_LIMIT),
    totalAssignments: z.number().int().nonnegative(),
  }),
  summary: z.object({
    activeStudentCount: z.number().int().nonnegative(),
    includedStudentCount: z.number().int().nonnegative(),
    // guardrails-ignore G-C02: campo de solo lectura en respuesta del servidor al profesor (SPEC-17)
    groupAverageScore: z.number().min(0).max(5).nullable(),
    groupCompletionRatePercent: z.number().min(0).max(100).nullable(),
  }),
  assignments: z.array(GradebookAssignmentColumnSchema),
  students: z.array(GradebookStudentRowSchema),
});
export type GroupGradebookResponse = z.infer<typeof GroupGradebookResponseSchema>;

const CSV_FORMULA_PREFIXES = new Set(['=', '+', '-', '@', '\t', '\r']);

/**
 * Neutraliza celdas textuales contra CSV Injection (RFC 4180 + prefijo de apóstrofe).
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined,
  delimiter: ';' | ',' = ';',
): string {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (str.length === 0) {
    return '';
  }

  const firstRaw = str[0] ?? '';
  const firstTrimmed = str.trimStart()[0] ?? '';
  const needsFormulaEscape =
    firstRaw === '\t' ||
    firstRaw === '\r' ||
    CSV_FORMULA_PREFIXES.has(firstTrimmed);

  const safe = needsFormulaEscape ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');

  if (
    escaped.includes(delimiter) ||
    escaped.includes('"') ||
    escaped.includes('\n') ||
    escaped.includes('\r')
  ) {
    return `"${escaped}"`;
  }

  return escaped;
}

/**
 * Formatea valores decimales a 1 cifra decimal según el formato regional de exportación CSV.
 */
export function formatCsvDecimal(
  value: number | null | undefined,
  format: GradebookExportFormat,
): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '';
  }
  const fixed = value.toFixed(1);
  return format === 'excel_es' ? fixed.replace('.', ',') : fixed;
}

/**
 * Convierte el nombre del grupo en un slug seguro para nombres de archivo CSV.
 */
export function slugifyGradebookFilename(value: string): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');

  return normalized || 'grupo';
}
