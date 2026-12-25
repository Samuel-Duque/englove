import { describe, it, expect } from 'vitest';
import {
  ActivityEditorSchema,
  ActivitySummarySchema,
  AssignmentCardListResponseSchema,
  AssignmentViewSchema,
  CreateUnitSchema,
  GradebookAssignmentColumnSchema,
  Level,
  ReorderUnitsSchema,
  StudentGamesListResponseSchema,
  UNIT_DESCRIPTION_MAX_LENGTH,
  UNIT_MAX_ACTIVE_PER_LEVEL,
  UNIT_MAX_ACTIVE_PER_ORG,
  UNIT_TITLE_MAX_LENGTH,
  UnitProgressSummarySchema,
  UpdateUnitSchema,
} from '../index';

describe('SPEC-18 RF-1: esquemas Zod de units.ts y retrocompatibilidad en vistas compartidas', () => {
  it('expone las constantes de topes y longitudes de SPEC-18', () => {
    expect(UNIT_MAX_ACTIVE_PER_ORG).toBe(100);
    expect(UNIT_MAX_ACTIVE_PER_LEVEL).toBe(30);
    expect(UNIT_TITLE_MAX_LENGTH).toBe(100);
    expect(UNIT_DESCRIPTION_MAX_LENGTH).toBe(300);
  });

  it('valida CreateUnitSchema y UpdateUnitSchema con trim y límites', () => {
    const valid = CreateUnitSchema.parse({
      level: Level.A1,
      title: '  Unit 1: Greetings  ',
      description: '  Saludar y presentarse  ',
    });
    expect(valid.title).toBe('Unit 1: Greetings');
    expect(valid.description).toBe('Saludar y presentarse');

    expect(
      CreateUnitSchema.safeParse({ level: Level.A1, title: '   ' }).success,
    ).toBe(false);
    expect(
      CreateUnitSchema.safeParse({
        level: Level.A1,
        title: 'a'.repeat(UNIT_TITLE_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);
    expect(
      CreateUnitSchema.safeParse({
        level: Level.A1,
        title: 'Unit 1',
        description: 'd'.repeat(UNIT_DESCRIPTION_MAX_LENGTH + 1),
      }).success,
    ).toBe(false);

    expect(UpdateUnitSchema.safeParse({ title: 'Nuevo título' }).success).toBe(true);
    expect(UpdateUnitSchema.safeParse({ description: null }).success).toBe(true);
    expect(
      UpdateUnitSchema.safeParse({ title: '' }).success,
    ).toBe(false);
  });

  it('valida ReorderUnitsSchema exigiendo UUIDs y nivel', () => {
    const ok = ReorderUnitsSchema.safeParse({
      level: Level.A2,
      unitIds: [
        '11111111-1111-4111-8111-111111111111',
        '22222222-2222-4222-8222-222222222222',
      ],
    });
    expect(ok.success).toBe(true);

    expect(
      ReorderUnitsSchema.safeParse({ level: Level.A2, unitIds: ['no-uuid'] }).success,
    ).toBe(false);
  });

  it('valida retrocompatibilidad de unit y unitProgress en vistas compartidas', () => {
    const summary = ActivitySummarySchema.parse({
      id: 'act-1',
      title: 'Hello',
      type: 'fill_blank',
      level: 'A1',
    });
    expect(summary.unit).toBeNull();

    const editor = ActivityEditorSchema.parse({
      id: 'act-1',
      title: 'Hello',
      type: 'fill_blank',
      level: 'A1',
    });
    expect(editor.unit).toBeNull();

    const assignment = AssignmentViewSchema.parse({
      id: 'asg-1',
    });
    expect(assignment.activity.unit).toBeNull();

    const studentAssignments = AssignmentCardListResponseSchema.parse({
      items: [
        {
          id: 'asg-1',
          activity: {
            id: 'act-1',
            title: 'Hello',
            type: 'fill_blank',
            level: 'A1',
          },
        },
      ],
    });
    expect(studentAssignments.items[0]?.activity.unit).toBeNull();
    expect(studentAssignments.unitProgress).toEqual([]);

    const studentGames = StudentGamesListResponseSchema.parse({
      items: [
        {
          id: 'game-1',
          title: 'Memory',
          mechanic: 'memory',
          level: 'A1',
        },
      ],
    });
    expect(studentGames.items[0]?.unit).toBeNull();

    const col = GradebookAssignmentColumnSchema.parse({
      assignmentId: 'asg-1',
      activityId: 'act-1',
      activityTitle: 'Quiz',
      activityType: 'fill_blank',
      level: 'A1',
      opensAt: '2026-12-01T00:00:00.000Z',
      dueAt: '2026-12-10T00:00:00.000Z',
      cancelledAt: null,
      obligatedStudentCount: 1,
      submittedCount: 1,
      gradedCount: 1,
      pendingReviewCount: 0,
      averageScore: 4.5,
      completionRatePercent: 100,
    });
    expect(col.unit).toBeNull();

    const progress = UnitProgressSummarySchema.parse({
      unit: null,
      completedCount: 1,
      totalCount: 2,
      pendingCount: 1,
    });
    expect(progress.unit).toBeNull();
    expect(progress.completedCount).toBe(1);
  });
});
