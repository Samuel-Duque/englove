import { z } from 'zod';

const noHtmlRefine = (value: string): boolean => !/<[^>]*>/.test(value);

const hasOneDecimalMax = (value: number): boolean =>
  Number.isFinite(value) && Math.abs(Math.round(value * 10) - value * 10) < 1e-6;

export const STRUCTURED_RUBRIC_MIN_CRITERIA = 1;
export const STRUCTURED_RUBRIC_MAX_CRITERIA = 6;
export const STRUCTURED_RUBRIC_MIN_LEVELS = 2;
export const STRUCTURED_RUBRIC_MAX_LEVELS = 4;

export const StructuredRubricLevelSchema = z.object({
  id: z.string().uuid(),
  label: z
    .string()
    .trim()
    .min(1, 'La etiqueta del nivel es obligatoria')
    .max(60, 'La etiqueta del nivel no puede superar 60 caracteres')
    .refine(noHtmlRefine, { message: 'El texto no puede contener HTML' }),
  description: z
    .string()
    .trim()
    .max(300, 'La descripción del nivel no puede superar 300 caracteres')
    .refine(noHtmlRefine, { message: 'El texto no puede contener HTML' })
    .optional(),
  points: z
    .number()
    .min(0, 'El puntaje mínimo es 0,0')
    .max(5, 'El puntaje máximo es 5,0')
    .refine(hasOneDecimalMax, {
      message: 'El puntaje del nivel admite máximo un decimal',
    }),
});

export type StructuredRubricLevel = z.infer<typeof StructuredRubricLevelSchema>;

export const StructuredRubricCriterionSchema = z
  .object({
    id: z.string().uuid(),
    title: z
      .string()
      .trim()
      .min(1, 'El título del criterio es obligatorio')
      .max(100, 'El título del criterio no puede superar 100 caracteres')
      .refine(noHtmlRefine, { message: 'El texto no puede contener HTML' }),
    levels: z
      .array(StructuredRubricLevelSchema)
      .min(STRUCTURED_RUBRIC_MIN_LEVELS, 'Cada criterio requiere al menos 2 niveles')
      .max(STRUCTURED_RUBRIC_MAX_LEVELS, 'Cada criterio admite máximo 4 niveles'),
  })
  .refine(
    (criterion) => {
      const ids = criterion.levels.map((level) => level.id);
      return new Set(ids).size === ids.length;
    },
    { message: 'Los niveles de un criterio deben tener IDs únicos', path: ['levels'] },
  );

export type StructuredRubricCriterion = z.infer<typeof StructuredRubricCriterionSchema>;

export const StructuredRubricSchema = z
  .object({
    criteria: z
      .array(StructuredRubricCriterionSchema)
      .min(STRUCTURED_RUBRIC_MIN_CRITERIA, 'La rúbrica requiere al menos 1 criterio')
      .max(STRUCTURED_RUBRIC_MAX_CRITERIA, 'La rúbrica admite máximo 6 criterios'),
  })
  .refine(
    (rubric) => {
      const ids = rubric.criteria.map((criterion) => criterion.id);
      return new Set(ids).size === ids.length;
    },
    { message: 'Los criterios de la rúbrica deben tener IDs únicos', path: ['criteria'] },
  );

export type StructuredRubric = z.infer<typeof StructuredRubricSchema>;

export const RubricSelectionSchema = z.object({
  criterionId: z.string().uuid(),
  levelId: z.string().uuid(),
});

export type RubricSelection = z.infer<typeof RubricSelectionSchema>;

export const RubricSelectionsSchema = z
  .array(RubricSelectionSchema)
  .max(STRUCTURED_RUBRIC_MAX_CRITERIA)
  .refine(
    (selections) => {
      const ids = selections.map((selection) => selection.criterionId);
      return new Set(ids).size === ids.length;
    },
    { message: 'No se permiten criterios duplicados en la selección de rúbrica' },
  );

export const StudentRubricBreakdownItemSchema = z.object({
  criterionId: z.string(),
  criterionTitle: z.string(),
  levelId: z.string(),
  levelLabel: z.string(),
  levelDescription: z.string().nullable().optional().default(null),
});

export type StudentRubricBreakdownItem = z.infer<typeof StudentRubricBreakdownItemSchema>;

/**
 * Calcula la nota sugerida (0,0–5,0 con un decimal) como media aritmética equitativa
 * de los niveles seleccionados en una rúbrica estructurada (SPEC-20, Decisión 163).
 * Nunca sustituye el cálculo ni la inmutabilidad de Attempt.score en el servidor.
 */
export function calculateSuggestedRubricScore(
  rubric: StructuredRubric | null | undefined,
  selections: ReadonlyArray<RubricSelection> | null | undefined,
): number | null {
  if (!rubric || !Array.isArray(selections) || selections.length === 0) {
    return null;
  }

  const criteriaById = new Map(rubric.criteria.map((criterion) => [criterion.id, criterion]));
  const seenCriteria = new Set<string>();
  let sum = 0;
  let count = 0;

  for (const selection of selections) {
    if (seenCriteria.has(selection.criterionId)) continue;
    const criterion = criteriaById.get(selection.criterionId);
    if (!criterion) continue;
    const level = criterion.levels.find((lvl) => lvl.id === selection.levelId);
    if (!level || !Number.isFinite(level.points)) continue;
    seenCriteria.add(selection.criterionId);
    sum += level.points;
    count += 1;
  }

  if (count === 0) {
    return null;
  }

  const rounded = Math.round((sum / count) * 10) / 10;
  return Math.min(5, Math.max(0, rounded));
}

export function buildStudentRubricBreakdown(
  rubric: StructuredRubric | null | undefined,
  selections: ReadonlyArray<RubricSelection> | null | undefined,
): StudentRubricBreakdownItem[] | null {
  if (!rubric || !Array.isArray(selections) || selections.length === 0) {
    return null;
  }

  const selectionByCriterion = new Map<string, string>();
  for (const selection of selections) {
    if (!selectionByCriterion.has(selection.criterionId)) {
      selectionByCriterion.set(selection.criterionId, selection.levelId);
    }
  }

  const breakdown: StudentRubricBreakdownItem[] = [];
  for (const criterion of rubric.criteria) {
    const selectedLevelId = selectionByCriterion.get(criterion.id);
    if (!selectedLevelId) continue;
    const level = criterion.levels.find((lvl) => lvl.id === selectedLevelId);
    if (!level) continue;
    breakdown.push({
      criterionId: criterion.id,
      criterionTitle: criterion.title,
      levelId: level.id,
      levelLabel: level.label,
      levelDescription: level.description?.trim() ? level.description.trim() : null,
    });
  }

  return breakdown.length > 0 ? breakdown : null;
}
