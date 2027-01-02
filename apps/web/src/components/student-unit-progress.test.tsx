import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import {
  ActivityType,
  Level,
  type AssignmentCard,
  type UnitProgressSummary,
} from '@upward-english/shared';
import { StudentUnitProgress } from './student-unit-progress';
import { mapUnitErrorMessage } from '../lib/unit-errors';
import { buildGradebookQueryString } from '../lib/gradebook-export';
import { clearSharedDeviceSession } from '../lib/auth-hygiene';

describe('SPEC-18 RF-8 / RF-9: pruebas unitarias Web de unidades', () => {
  const unit1 = {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Unit 1: Greetings',
    level: Level.A1,
    position: 0,
    archivedAt: null,
  };
  const unit2 = {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Unit 2: Daily Routines',
    level: Level.A1,
    position: 1,
    archivedAt: null,
  };

  const sampleCards: AssignmentCard[] = [
    {
      id: 'asg-u2-1',
      activity: {
        id: 'act-u2-1',
        title: 'Morning Verbs',
        type: ActivityType.fill_blank,
        level: Level.A1,
        unit: unit2,
      },
      opensAt: '2026-12-01T13:00:00.000Z',
      dueAt: '2026-12-30T23:00:00.000Z',
      cancelledAt: null,
      effectiveDueAt: '2026-12-30T23:00:00.000Z',
      latestAttempt: null,
      canStart: true,
      canContinue: false,
      retryAvailable: false,
    },
  ];

  const sampleProgress: UnitProgressSummary[] = [
    { unit: unit1, completedCount: 2, totalCount: 2, pendingCount: 0 },
    { unit: unit2, completedCount: 1, totalCount: 3, pendingCount: 1 },
  ];

  it('no renderiza nada cuando unitProgress está vacío', () => {
    const html = renderToStaticMarkup(
      <StudentUnitProgress
        variant="kids"
        unitProgress={[]}
        cards={[]}
        startingCardId={null}
        onStart={vi.fn()}
      />,
    );
    expect(html).toBe('');
  });

  it('expande por defecto la primera unidad con pendientes y colapsa completadas con doble codificación X de Y', () => {
    const html = renderToStaticMarkup(
      <StudentUnitProgress
        variant="kids"
        unitProgress={sampleProgress}
        cards={sampleCards}
        startingCardId={null}
        onStart={vi.fn()}
      />,
    );

    expect(html).toContain('Tus unidades');
    expect(html).toContain('2 de 2 completadas');
    expect(html).toContain('1 de 3 completadas');
    expect(html).toContain(`aria-expanded="false" aria-controls="student-unit-panel-${unit1.id}" data-testid="student-unit-accordion-${unit1.id}"`);
    expect(html).toContain(`aria-expanded="true" aria-controls="student-unit-panel-${unit2.id}" data-testid="student-unit-accordion-${unit2.id}"`);
    expect(html).toContain('Morning Verbs');
    expect(html).toContain('Completada');
  });

  it('usa etiqueta Teens "Unidades del curso", mapea errores de unidades y propaga unitId en CSV', () => {
    const html = renderToStaticMarkup(
      <StudentUnitProgress
        variant="teens"
        unitProgress={sampleProgress}
        cards={sampleCards}
        startingCardId={null}
        onStart={vi.fn()}
      />,
    );
    expect(html).toContain('Unidades del curso');

    expect(mapUnitErrorMessage('UNIT_LIMIT_REACHED')).toContain('límite de unidades');
    expect(mapUnitErrorMessage('UNIT_LEVEL_MISMATCH')).toContain('otro nivel MCER');
    expect(mapUnitErrorMessage('UNIT_ARCHIVED')).toContain('archivada');
    expect(mapUnitErrorMessage('UNIT_HAS_ACTIVITIES')).toContain('actividades vinculadas');
    expect(mapUnitErrorMessage('UNIT_NOT_FOUND')).toContain('No encontramos');

    const qsWithUnit = buildGradebookQueryString({
      all: true,
      unitId: unit1.id,
      format: 'excel_es',
    });
    expect(qsWithUnit).toContain(`unitId=${unit1.id}`);
    const qsAll = buildGradebookQueryString({ all: true, unitId: 'all' });
    expect(qsAll).not.toContain('unitId=');
  });

  it('clearSharedDeviceSession vacía la caché de unidades en logout de tablet compartida', async () => {
    const qc = new QueryClient();
    qc.setQueryData(['teacher', 'units', 'all', 'with-archived'], {
      items: [unit1],
      total: 1,
    });
    await clearSharedDeviceSession(qc, { broadcast: false });
    expect(qc.getQueryData(['teacher', 'units', 'all', 'with-archived'])).toBeUndefined();
  });
});
