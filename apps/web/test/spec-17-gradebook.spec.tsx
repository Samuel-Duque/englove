import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  Level,
  type GroupGradebookResponse,
  type GroupView,
} from '@upward-english/shared';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

import {
  GrupoDetailClient,
  parseGroupDetailTab,
} from '../src/app/(teacher)/grupos/[id]/grupo-detail-client';
import { GroupGradebookTab } from '../src/app/(teacher)/grupos/[id]/components/GroupGradebookTab';
import {
  buildGradebookQueryString,
  downloadGradebookCsv,
  mapGradebookErrorMessage,
} from '../src/lib/gradebook-export';

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const ASG_1_ID = '33333333-3333-4333-8333-333333333331';
const ATT_1_ID = '44444444-4444-4444-8444-444444444441';

const GROUP_VIEW: GroupView = {
  id: GROUP_ID,
  name: 'Kids A1 Exploradores',
  archivedAt: null,
  activeStudentCount: 1,
};

const GRADEBOOK_DATA: GroupGradebookResponse = {
  group: { id: GROUP_ID, name: GROUP_VIEW.name, archivedAt: null },
  window: { from: '2026-09-26T00:00:00.000Z', to: '2026-12-25T00:00:00.000Z', all: false },
  passingScore: 3.0,
  pagination: { columnOffset: 0, columnLimit: 20, totalAssignments: 1 },
  summary: {
    activeStudentCount: 1,
    includedStudentCount: 1,
    groupAverageScore: 4.5,
    groupCompletionRatePercent: 100,
  },
  assignments: [
    {
      assignmentId: ASG_1_ID,
      activityId: '55555555-5555-4555-8555-555555555555',
      activityTitle: 'Daily Routine Check',
      activityType: ActivityType.fill_blank,
      level: Level.A1,
      unit: null,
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
      studentId: STUDENT_ID,
      studentName: 'Sofía Pérez',
      level: Level.A1,
      isCurrentMember: true,
      averageScore: 4.5,
      completionRatePercent: 100,
      gradedCount: 1,
      obligatedCount: 1,
      cells: {
        [ASG_1_ID]: {
          status: 'graded',
          attemptId: ATT_1_ID,
          attemptNumber: 2,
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
};

function createTestClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
    },
  });
}

describe('SPEC-17 RF-7/RF-8: UI de Aula de grupo y Sábana de calificaciones', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('SPEC-17 RF-7: parseGroupDetailTab normaliza valores inválidos a alumnos y renderiza tablist accesible', () => {
    expect(parseGroupDetailTab('tareas')).toBe('tareas');
    expect(parseGroupDetailTab('calificaciones')).toBe('calificaciones');
    expect(parseGroupDetailTab('avisos')).toBe('avisos');
    expect(parseGroupDetailTab('desconocido')).toBe('alumnos');
    expect(parseGroupDetailTab(undefined)).toBe('alumnos');

    const client = createTestClient();
    client.setQueryData(['teacher', 'group', GROUP_ID], GROUP_VIEW);

    const html = renderToString(
      <QueryClientProvider client={client}>
        <GrupoDetailClient id={GROUP_ID} />
      </QueryClientProvider>,
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('data-testid="teacher-group-tab-alumnos"');
    expect(html).toContain('data-testid="teacher-group-tab-tareas"');
    expect(html).toContain('data-testid="teacher-group-tab-calificaciones"');
    expect(html).toContain('data-testid="teacher-group-tab-avisos"');
    expect(html).toContain('data-testid="teacher-group-new-announcement"');
  });

  it('SPEC-17 RF-8: sábana muestra coma decimal, badge Int. 2, Tardía, link a /revision y nota de privacidad', () => {
    const client = createTestClient();
    const cache = client.getQueryCache();
    vi.spyOn(cache, 'find').mockImplementation(() => undefined);
    // Pre-poblar cualquier query de gradebook vía setQueriesData con defaultOptions
    const originalGetQueryData = client.getQueryData.bind(client);
    vi.spyOn(client, 'getQueryData').mockImplementation((key) => {
      if (Array.isArray(key) && key[3] === 'gradebook') {
        return GRADEBOOK_DATA;
      }
      return originalGetQueryData(key);
    });
    // Además poblar directamente con la queryKey exacta
    const now = new Date();
    const from = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    now.setSeconds(0, 0);
    from.setSeconds(0, 0);
    const qs = buildGradebookQueryString({
      from: from.toISOString(),
      to: now.toISOString(),
      all: false,
      sortColumns: 'due_desc',
      columnOffset: 0,
      columnLimit: 20,
    });
    client.setQueryData(['teacher', 'group', GROUP_ID, 'gradebook', qs], GRADEBOOK_DATA);

    const html = renderToString(
      <QueryClientProvider client={client}>
        <GroupGradebookTab groupId={GROUP_ID} groupName={GROUP_VIEW.name} isActive />
      </QueryClientProvider>,
    );

    expect(html).toContain('data-testid="teacher-gradebook-table"');
    expect(html).toContain('4,5');
    expect(html).toContain('Int. 2');
    expect(html).toContain('Tardía');
    expect(html).toContain(`/revision?attemptId=${ATT_1_ID}`);
    expect(html).toContain('Descárgalo solo en un dispositivo personal');
  });

  it('SPEC-17 RF-8: mapGradebookErrorMessage y downloadGradebookCsv manejan errores 422 y nombre de archivo', async () => {
    expect(mapGradebookErrorMessage('GRADEBOOK_EXPORT_LIMIT_EXCEEDED')).toContain(
      'demasiadas tareas o alumnos',
    );
    expect(mapGradebookErrorMessage('GROUP_NOT_FOUND')).toBe('No encontramos este grupo.');
    expect(mapGradebookErrorMessage('VALIDATION_ERROR')).toContain('Revisa las fechas');

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          statusCode: 422,
          code: 'GRADEBOOK_EXPORT_LIMIT_EXCEEDED',
          message: 'Limit exceeded',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(
      downloadGradebookCsv(GROUP_ID, 'Kids A1', { format: 'excel_es' }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'GRADEBOOK_EXPORT_LIMIT_EXCEEDED',
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('\uFEFFAlumno;Promedio\r\nSofía;4,5\r\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="calificaciones-kids-a1-2026-12-25.csv"',
        },
      }),
    );
    const filename = await downloadGradebookCsv(GROUP_ID, 'Kids A1', { format: 'excel_es' });
    expect(filename).toBe('calificaciones-kids-a1-2026-12-25.csv');
  });
});
