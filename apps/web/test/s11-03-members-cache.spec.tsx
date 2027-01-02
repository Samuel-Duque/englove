import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AssignmentAvailability,
  AttemptStatus,
  Level,
  type AssignmentView,
  type GroupView,
  type ReviewListResponse,
  type StudentListResponse,
  type StudentView,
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

import { GrupoDetailClient } from '../src/app/(teacher)/grupos/[id]/grupo-detail-client';
import { AsignacionDetailClient } from '../src/app/(teacher)/asignaciones/[id]/asignacion-detail-client';
import { buildSubmissionsSummary } from '../src/app/(teacher)/asignaciones/[id]/assignment-submissions';

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const ASSIGNMENT_ID = '22222222-2222-4222-8222-222222222222';

function makeStudent(index: number): StudentView {
  return {
    id: `33333333-3333-4333-8333-${String(index).padStart(12, '0')}`,
    userId: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
    name: `Estudiante ${String(index).padStart(3, '0')}`,
    email: `est${index}@example.test`,
    birthDate: '2015-03-10',
    level: Level.A2,
    ageSegment: AgeSegment.kids,
    canSwitchInterface: false,
    approvalStatus: ApprovalStatus.approved,
    guardianName: null,
    guardianContact: null,
    groupId: GROUP_ID,
    lockedUntil: null,
  };
}

const ALL_MEMBERS: StudentView[] = Array.from({ length: 105 }, (_, i) => makeStudent(i + 1));
const PAGE_1_RESPONSE: StudentListResponse = {
  items: ALL_MEMBERS.slice(0, 100),
  total: 105,
  offset: 0,
  limit: 100,
};
const ALL_MEMBERS_RESPONSE: StudentListResponse = {
  items: ALL_MEMBERS,
  total: 105,
  offset: 0,
  limit: 100,
};

const GROUP_VIEW: GroupView = {
  id: GROUP_ID,
  name: 'Grupo Multipágina 105',
  archivedAt: null,
  activeStudentCount: 105,
};

const ASSIGNMENT_VIEW: AssignmentView = {
  id: ASSIGNMENT_ID,
  activity: {
    id: '55555555-5555-4555-8555-555555555555',
    title: 'Present Simple Check',
    type: ActivityType.fill_blank,
    level: Level.A2,
    version: 1,
    status: ActivityStatus.published,
    unit: null,
  },
  group: {
    id: GROUP_ID,
    name: GROUP_VIEW.name,
    archivedAt: null,
  },
  opensAt: '2026-11-10T13:00:00.000Z',
  dueAt: '2026-11-30T23:00:00.000Z',
  cancelledAt: null,
  historicalStudentCount: null,
  availability: AssignmentAvailability.open,
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
};

const EMPTY_REVIEWS: ReviewListResponse = {
  items: [],
  total: 0,
  offset: 0,
  limit: 100,
};

const STUDENT_105 = ALL_MEMBERS[104]!;
const GRADED_REVIEWS_WITH_105: ReviewListResponse = {
  items: [
    {
      student: {
        id: STUDENT_105.id,
        displayName: STUDENT_105.name,
        ageSegment: AgeSegment.kids,
      },
      group: { id: GROUP_ID, name: GROUP_VIEW.name },
      activity: {
        id: ASSIGNMENT_VIEW.activity.id,
        title: ASSIGNMENT_VIEW.activity.title,
        type: ActivityType.fill_blank,
      },
      assignment: {
        id: ASSIGNMENT_ID,
        dueAt: ASSIGNMENT_VIEW.dueAt,
        cancelledAt: null,
      },
      attempt: {
        attemptId: '66666666-6666-4666-8666-666666666666',
        attemptNumber: 1,
        status: AttemptStatus.graded,
        score: 4.5,
        stars: 3,
        finishedAt: '2026-11-20T16:30:00.000Z',
        gradedAt: '2026-11-20T17:00:00.000Z',
        retryGrantedAt: null,
        retryExtendUntil: null,
        effectiveDueAt: ASSIGNMENT_VIEW.dueAt,
        canGrantRetry: false,
      },
      review: null,
      mediaAsset: null,
      studentPortfolioCount: 0,
    },
  ],
  total: 1,
  offset: 0,
  limit: 100,
};

function createTestClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
      },
    },
  });
}

describe('S11-03: separación de claves de caché de integrantes entre Grupo y Asignación', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('usa claves distintas para página individual en Grupo y listado completo en Asignación bajo el mismo prefijo', () => {
    const client = createTestClient();
    client.setQueryData(['teacher', 'group', GROUP_ID], GROUP_VIEW);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID], ASSIGNMENT_VIEW);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID, 'reviews-queue', GROUP_ID], EMPTY_REVIEWS);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID, 'reviews-graded', GROUP_ID], GRADED_REVIEWS_WITH_105);

    renderToString(
      <QueryClientProvider client={client}>
        <GrupoDetailClient id={GROUP_ID} />
      </QueryClientProvider>,
    );

    const groupMemberKeys = client
      .getQueryCache()
      .findAll({ queryKey: ['teacher', 'group', GROUP_ID, 'members'] })
      .map((q) => q.queryKey);

    expect(groupMemberKeys.length).toBeGreaterThanOrEqual(1);
    const groupPage0Key = groupMemberKeys[0]!;

    // Simula que la página 1 de Grupo ya está en caché antes de abrir Asignación
    client.setQueryData(groupPage0Key, PAGE_1_RESPONSE);

    const assignmentHtml = renderToString(
      <QueryClientProvider client={client}>
        <AsignacionDetailClient id={ASSIGNMENT_ID} />
      </QueryClientProvider>,
    );

    const allRegisteredKeys = client
      .getQueryCache()
      .findAll({ queryKey: ['teacher', 'group', GROUP_ID, 'members'] })
      .map((q) => q.queryKey);

    // Debe haber dos entradas de caché distintas: una para página de Grupo y otra para listado completo de Asignación
    expect(allRegisteredKeys).toHaveLength(2);
    expect(JSON.stringify(allRegisteredKeys[0])).not.toBe(JSON.stringify(allRegisteredKeys[1]));

    // Mientras se carga el listado completo en Asignación, la página 1 de Grupo NO debe marcar al alumno #105 como Trasladado
    expect(assignmentHtml).not.toContain('Trasladado');
    expect(assignmentHtml).toContain('Calculando…');
  });

  it('navegar de Asignación (listado completo de 105) a Grupo (página de 100) no muestra los 105 integrantes en la primera página', () => {
    const client = createTestClient();
    client.setQueryData(['teacher', 'group', GROUP_ID], GROUP_VIEW);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID], ASSIGNMENT_VIEW);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID, 'reviews-queue', GROUP_ID], EMPTY_REVIEWS);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID, 'reviews-graded', GROUP_ID], GRADED_REVIEWS_WITH_105);

    // 1. Abre Asignación primero y descubre su clave de integrantes
    renderToString(
      <QueryClientProvider client={client}>
        <AsignacionDetailClient id={ASSIGNMENT_ID} />
      </QueryClientProvider>,
    );
    const assignmentMembersKey = client
      .getQueryCache()
      .findAll({ queryKey: ['teacher', 'group', GROUP_ID, 'members'] })[0]!.queryKey;

    client.setQueryData(assignmentMembersKey, ALL_MEMBERS_RESPONSE);

    // Verifica que Asignación con listado completo ve al alumno #105 vigente (no trasladado)
    const assignmentHtml = renderToString(
      <QueryClientProvider client={client}>
        <AsignacionDetailClient id={ASSIGNMENT_ID} />
      </QueryClientProvider>,
    );
    expect(assignmentHtml).toContain(STUDENT_105.name);
    expect(assignmentHtml).not.toContain('Trasladado');

    const fullSummary = buildSubmissionsSummary({
      assignment: ASSIGNMENT_VIEW,
      members: ALL_MEMBERS_RESPONSE,
      pendingReviews: EMPTY_REVIEWS,
      gradedReviews: GRADED_REVIEWS_WITH_105,
      membersError: false,
      pendingError: false,
      gradedError: false,
      isSecondaryLoading: false,
    });
    expect(fullSummary.studentRows.find((r) => r.studentId === STUDENT_105.id)?.isFormerMember).toBe(false);

    // 2. Navega a Grupo (página 1, limit 100, offset 0): no debe reutilizar la lista de 105 en la tabla de página 1
    const groupHtml = renderToString(
      <QueryClientProvider client={client}>
        <GrupoDetailClient id={GROUP_ID} />
      </QueryClientProvider>,
    );
    expect(groupHtml).not.toContain(STUDENT_105.name);
  });

  it('la invalidación por prefijo sigue invalidando ambas vistas cuando cambia el grupo', async () => {
    const client = createTestClient();
    client.setQueryData(['teacher', 'group', GROUP_ID], GROUP_VIEW);
    client.setQueryData(['teacher', 'assignment', ASSIGNMENT_ID], ASSIGNMENT_VIEW);

    renderToString(
      <QueryClientProvider client={client}>
        <GrupoDetailClient id={GROUP_ID} />
      </QueryClientProvider>,
    );
    renderToString(
      <QueryClientProvider client={client}>
        <AsignacionDetailClient id={ASSIGNMENT_ID} />
      </QueryClientProvider>,
    );

    const queries = client.getQueryCache().findAll({
      queryKey: ['teacher', 'group', GROUP_ID, 'members'],
    });
    expect(queries).toHaveLength(2);
    for (const query of queries) {
      client.setQueryData(query.queryKey, ALL_MEMBERS_RESPONSE);
      expect(query.isStale()).toBe(false);
    }

    await client.invalidateQueries({
      queryKey: ['teacher', 'group', GROUP_ID, 'members'],
      refetchType: 'none',
    });

    for (const query of queries) {
      expect(query.isStale()).toBe(true);
    }
  });
});
