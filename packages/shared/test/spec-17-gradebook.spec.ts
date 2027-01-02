import { describe, expect, it } from 'vitest';
import {
  ActivityType,
  GRADEBOOK_DEFAULT_COLUMN_LIMIT,
  GRADEBOOK_DEFAULT_WINDOW_DAYS,
  GRADEBOOK_EXPORT_MAX_ASSIGNMENTS,
  GRADEBOOK_EXPORT_MAX_STUDENTS,
  GRADEBOOK_MAX_COLUMN_LIMIT,
  GradebookCellStatusSchema,
  GradebookExportFormatSchema,
  GroupGradebookResponseSchema,
  Level,
  formatCsvDecimal,
  sanitizeCsvCell,
  slugifyGradebookFilename,
} from '../src';

describe('SPEC-17 RF-1: contratos Zod y utilidades puras CSV de sábana de calificaciones', () => {
  it('SPEC-17 RF-1: esquemas Zod de gradebook validan estados, formatos y respuesta matricial', () => {
    expect(GRADEBOOK_DEFAULT_WINDOW_DAYS).toBe(90);
    expect(GRADEBOOK_DEFAULT_COLUMN_LIMIT).toBe(20);
    expect(GRADEBOOK_MAX_COLUMN_LIMIT).toBe(50);
    expect(GRADEBOOK_EXPORT_MAX_STUDENTS).toBe(100);
    expect(GRADEBOOK_EXPORT_MAX_ASSIGNMENTS).toBe(200);

    const validStatuses = [
      'graded',
      'pending_review',
      'in_progress',
      'not_started_open',
      'missing_overdue',
      'abandoned',
      'not_applicable',
      'cancelled',
    ];
    for (const status of validStatuses) {
      expect(GradebookCellStatusSchema.parse(status)).toBe(status);
    }
    expect(GradebookCellStatusSchema.safeParse('unknown_status').success).toBe(false);

    expect(GradebookExportFormatSchema.parse('excel_es')).toBe('excel_es');
    expect(GradebookExportFormatSchema.parse('csv_standard')).toBe('csv_standard');
    expect(GradebookExportFormatSchema.safeParse('xlsx').success).toBe(false);

    const parsed = GroupGradebookResponseSchema.parse({
      group: {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Kids A1 Exploradores',
        archivedAt: null,
      },
      window: {
        from: '2026-09-26T00:00:00.000Z',
        to: '2026-12-25T00:00:00.000Z',
        all: false,
      },
      passingScore: 3.0,
      pagination: {
        columnOffset: 0,
        columnLimit: 20,
        totalAssignments: 1,
      },
      summary: {
        activeStudentCount: 1,
        includedStudentCount: 1,
        groupAverageScore: 4.5,
        groupCompletionRatePercent: 100,
      },
      assignments: [
        {
          assignmentId: '22222222-2222-4222-8222-222222222222',
          activityId: '33333333-3333-4333-8333-333333333333',
          activityTitle: 'Present Simple Quiz',
          activityType: ActivityType.fill_blank,
          level: Level.A1,
          opensAt: '2026-12-01T13:00:00.000Z',
          dueAt: '2026-12-10T23:00:00.000Z',
          cancelledAt: null,
          obligatedStudentCount: 1,
          submittedCount: 1,
          gradedCount: 1,
          pendingReviewCount: 0,
          averageScore: 4.5,
          completionRatePercent: 100,
        },
      ],
      students: [
        {
          studentId: '44444444-4444-4444-8444-444444444444',
          studentName: 'Sofía Pérez',
          level: Level.A1,
          isCurrentMember: true,
          averageScore: 4.5,
          completionRatePercent: 100,
          gradedCount: 1,
          obligatedCount: 1,
          cells: {
            '22222222-2222-4222-8222-222222222222': {
              status: 'graded',
              attemptId: '55555555-5555-4555-8555-555555555555',
              attemptNumber: 1,
              score: 4.5,
              passed: true,
              previousGradedScore: null,
              flags: ['offline_sync'],
              gradedAt: '2026-12-05T15:00:00.000Z',
              finishedAt: '2026-12-05T15:00:00.000Z',
            },
          },
        },
      ],
    });

    expect(parsed.assignments[0]?.activityType).toBe(ActivityType.fill_blank);
    expect(parsed.students[0]?.averageScore).toBe(4.5);

    // Rejects ActivityType.game in gradebook columns
    expect(
      GroupGradebookResponseSchema.safeParse({
        ...parsed,
        assignments: [{ ...parsed.assignments[0], activityType: ActivityType.game }],
      }).success,
    ).toBe(false);
  });

  it('SPEC-17 RF-1: sanitizeCsvCell neutraliza fórmulas =/+/-/@/tab/CR y escapa RFC 4180', () => {
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
    expect(sanitizeCsvCell('')).toBe('');
    expect(sanitizeCsvCell('Sofía Pérez', ';')).toBe('Sofía Pérez');

    // CSV Injection prefixes
    expect(sanitizeCsvCell('=SUM(A1:A2)', ';')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+cmd|calc', ';')).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('-2+3', ';')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(1+1)', ';')).toBe("'@SUM(1+1)");
    expect(sanitizeCsvCell('   =1+1', ';')).toBe("'   =1+1");
    expect(sanitizeCsvCell('\t=1+1', ';')).toBe("'\t=1+1");
    expect(sanitizeCsvCell('\r+1', ';')).toBe('"\'\r+1"');

    // RFC 4180 quoting and double-quote escaping
    expect(sanitizeCsvCell('Unidad 1; Repaso', ';')).toBe('"Unidad 1; Repaso"');
    expect(sanitizeCsvCell('Unidad 1; Repaso', ',')).toBe('Unidad 1; Repaso');
    expect(sanitizeCsvCell('Grupo, A1', ',')).toBe('"Grupo, A1"');
    expect(sanitizeCsvCell('Dijo "Hola"', ';')).toBe('"Dijo ""Hola"""');
    expect(sanitizeCsvCell('Línea 1\nLínea 2', ';')).toBe('"Línea 1\nLínea 2"');
    expect(sanitizeCsvCell('=1+1;"x"', ';')).toBe('"\'=1+1;""x"""');
  });

  it('SPEC-17 RF-1: formatCsvDecimal formatea decimales excel_es y csv_standard', () => {
    expect(formatCsvDecimal(4.5, 'excel_es')).toBe('4,5');
    expect(formatCsvDecimal(4, 'excel_es')).toBe('4,0');
    expect(formatCsvDecimal(4.5, 'csv_standard')).toBe('4.5');
    expect(formatCsvDecimal(4, 'csv_standard')).toBe('4.0');
    expect(formatCsvDecimal(null, 'excel_es')).toBe('');
    expect(formatCsvDecimal(undefined, 'csv_standard')).toBe('');
    expect(formatCsvDecimal(Number.NaN, 'excel_es')).toBe('');
  });

  it('SPEC-17 RF-1: slugifyGradebookFilename normaliza tildes y caracteres especiales', () => {
    expect(slugifyGradebookFilename('Kids A1 — Exploradores!')).toBe('kids-a1-exploradores');
    expect(slugifyGradebookFilename('   ')).toBe('grupo');
    expect(slugifyGradebookFilename('a'.repeat(80)).length).toBeLessThanOrEqual(50);
  });
});
