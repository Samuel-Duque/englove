import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AssignmentAvailability,
  AssignmentView,
  AttemptStatus,
  Level,
  ReviewListItemView,
  StudentView,
} from '@upward-english/shared';
import {
  buildPartialLoadErrorMessage,
  buildSubmissionsSummary,
  fetchAllGroupMembers,
  fetchAllReviewPages,
} from '../src/app/(teacher)/asignaciones/[id]/assignment-submissions';

const baseAssignment: AssignmentView = {
  id: 'asg-target',
  activity: {
    id: 'act-1',
    title: 'Daily Routines Speaking',
    type: ActivityType.speaking,
    level: Level.A2,
    version: 1,
    status: ActivityStatus.published,
    unit: null,
  },
  group: {
    id: 'grp-1',
    name: 'Kids Explorers A2',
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

const baseMembers: StudentView[] = [
  {
    id: 'stu-1',
    userId: 'usr-1',
    name: 'Lucas Díaz',
    email: 'lucas@example.test',
    birthDate: '2016-04-10',
    level: Level.A2,
    ageSegment: AgeSegment.kids,
    canSwitchInterface: false,
    approvalStatus: ApprovalStatus.approved,
    guardianName: null,
    guardianContact: null,
    groupId: 'grp-1',
    lockedUntil: null,
  },
  {
    id: 'stu-2',
    userId: 'usr-2',
    name: 'Sofía Gómez',
    email: 'sofia@example.test',
    birthDate: '2016-05-12',
    level: Level.A2,
    ageSegment: AgeSegment.kids,
    canSwitchInterface: false,
    approvalStatus: ApprovalStatus.approved,
    guardianName: null,
    guardianContact: null,
    groupId: 'grp-1',
    lockedUntil: null,
  },
  {
    id: 'stu-3',
    userId: 'usr-3',
    name: 'Mateo Ruiz',
    email: 'mateo@example.test',
    birthDate: '2016-06-15',
    level: Level.A2,
    ageSegment: AgeSegment.kids,
    canSwitchInterface: false,
    approvalStatus: ApprovalStatus.approved,
    guardianName: null,
    guardianContact: null,
    groupId: 'grp-1',
    lockedUntil: null,
  },
];

function makeReviewItem(overrides: {
  studentId: string;
  studentName: string;
  assignmentId?: string;
  attemptId: string;
  attemptNumber: number;
  status: AttemptStatus;
  score?: number | null;
}): ReviewListItemView {
  const isGraded = overrides.status === AttemptStatus.graded;
  return {
    student: {
      id: overrides.studentId,
      displayName: overrides.studentName,
      ageSegment: AgeSegment.kids,
    },
    group: { id: 'grp-1', name: 'Kids Explorers A2' },
    activity: {
      id: 'act-1',
      title: 'Daily Routines Speaking',
      type: ActivityType.speaking,
    },
    assignment: {
      id: overrides.assignmentId ?? 'asg-target',
      dueAt: '2026-11-30T23:00:00.000Z',
      cancelledAt: null,
    },
    attempt: {
      attemptId: overrides.attemptId,
      attemptNumber: overrides.attemptNumber,
      status: overrides.status,
      score: overrides.score ?? (isGraded ? 4.2 : null),
      stars: isGraded ? 2 : 0,
      finishedAt: '2026-11-20T16:30:00.000Z',
      gradedAt: isGraded ? '2026-11-21T16:30:00.000Z' : null,
      retryGrantedAt: null,
      retryExtendUntil: null,
      effectiveDueAt: '2026-11-30T23:00:00.000Z',
      canGrantRetry: false,
    },
    review: null,
    mediaAsset: null,
    studentPortfolioCount: 0,
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('S01-02: Paginación de revisiones y resumen de entregas en detalle de asignación', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([99, 100, 101, 250])(
    'fetchAllReviewPages recupera exactamente %i revisiones solicitando las páginas necesarias',
    async (totalItems) => {
      const dataset: ReviewListItemView[] = Array.from({ length: totalItems }, (_, idx) =>
        makeReviewItem({
          studentId: idx === totalItems - 1 ? 'stu-2' : `stu-other-${idx}`,
          studentName: idx === totalItems - 1 ? 'Sofía Gómez' : `Alumno ${idx}`,
          assignmentId: idx === totalItems - 1 ? 'asg-target' : `asg-other-${idx % 5}`,
          attemptId: `att-${idx}`,
          attemptNumber: 1,
          status: AttemptStatus.graded,
          score: 4.4,
        }),
      );

      const offsetsRequested: number[] = [];
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');
        offsetsRequested.push(offset);
        return makeJsonResponse({
          items: dataset.slice(offset, offset + limit),
          total: dataset.length,
          offset,
          limit,
        });
      });

      vi.stubGlobal('fetch', fetchMock);

      const res = await fetchAllReviewPages('/api/v1/reviews/graded', 'grp-1');
      expect(res.items).toHaveLength(totalItems);
      expect(res.total).toBe(totalItems);
      expect(res.items.at(-1)?.student.id).toBe('stu-2');
      expect(offsetsRequested).toHaveLength(Math.ceil(totalItems / 100));
    },
  );

  it('fetchAllReviewPages falla explícitamente si falla la segunda página (sin truncado silencioso)', async () => {
    const page1 = Array.from({ length: 100 }, (_, idx) =>
      makeReviewItem({
        studentId: `stu-other-${idx}`,
        studentName: `Alumno ${idx}`,
        assignmentId: 'asg-other',
        attemptId: `att-${idx}`,
        attemptNumber: 1,
        status: AttemptStatus.graded,
      }),
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      const offset = Number(url.searchParams.get('offset') ?? '0');
      if (offset === 0) {
        return makeJsonResponse({ items: page1, total: 105, offset: 0, limit: 100 });
      }
      return makeJsonResponse(
        { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Fallo temporal en página 2' },
        500,
      );
    });

    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchAllReviewPages('/api/v1/reviews/graded', 'grp-1')).rejects.toThrow(
      'Fallo temporal en página 2',
    );
  });

  it('fetchAllGroupMembers recorre múltiples páginas cuando el grupo supera 100 integrantes', async () => {
    const allMembers: StudentView[] = Array.from({ length: 105 }, (_, idx) => ({
      ...baseMembers[0]!,
      id: `stu-${idx}`,
      userId: `usr-${idx}`,
      name: `Estudiante ${idx}`,
      email: `e${idx}@example.test`,
    }));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      const offset = Number(url.searchParams.get('offset') ?? '0');
      const limit = Number(url.searchParams.get('limit') ?? '20');
      return makeJsonResponse({
        items: allMembers.slice(offset, offset + limit),
        total: allMembers.length,
        offset,
        limit,
      });
    });

    vi.stubGlobal('fetch', fetchMock);

    const res = await fetchAllGroupMembers('grp-1');
    expect(res.items).toHaveLength(105);
    expect(res.total).toBe(105);
  });

  it('buildSubmissionsSummary toma el último intento por estudiante incluso con mezcla de estados y varios intentos', () => {
    const summary = buildSubmissionsSummary({
      assignment: baseAssignment,
      members: { items: baseMembers, total: 3, offset: 0, limit: 100 },
      pendingReviews: {
        items: [
          makeReviewItem({
            studentId: 'stu-1',
            studentName: 'Lucas Díaz',
            attemptId: 'att-s1-2',
            attemptNumber: 2,
            status: AttemptStatus.pending_review,
            score: null,
          }),
        ],
        total: 1,
        offset: 0,
        limit: 100,
      },
      gradedReviews: {
        items: [
          makeReviewItem({
            studentId: 'stu-1',
            studentName: 'Lucas Díaz',
            attemptId: 'att-s1-1',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 2.8,
          }),
          makeReviewItem({
            studentId: 'stu-2',
            studentName: 'Sofía Gómez',
            attemptId: 'att-s2-1',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 4.9,
          }),
        ],
        total: 2,
        offset: 0,
        limit: 100,
      },
      membersError: false,
      pendingError: false,
      gradedError: false,
      isSecondaryLoading: false,
    });

    expect(summary.submittedCount).toBe(2);
    expect(summary.pendingReviewCount).toBe(1);
    expect(summary.gradedCount).toBe(1);
    expect(summary.obligatedCount).toBe(3);
    expect(summary.compliancePercent).toBe(67);
    expect(summary.hasIncompleteReviews).toBe(false);
    expect(summary.hasIncompleteMetrics).toBe(false);

    const lucas = summary.studentRows.find((r) => r.studentId === 'stu-1');
    const sofia = summary.studentRows.find((r) => r.studentId === 'stu-2');
    const mateo = summary.studentRows.find((r) => r.studentId === 'stu-3');
    expect(lucas?.status).toBe('pending_review');
    expect(lucas?.attemptNumber).toBe(2);
    expect(sofia?.status).toBe('graded');
    expect(sofia?.score).toBe(4.9);
    expect(mateo?.status).toBe('not_submitted');
  });

  it('buildSubmissionsSummary ante error parcial de calificadas marca unconfirmed y no emite totales engañosos', () => {
    const summary = buildSubmissionsSummary({
      assignment: baseAssignment,
      members: { items: baseMembers, total: 3, offset: 0, limit: 100 },
      pendingReviews: {
        items: [
          makeReviewItem({
            studentId: 'stu-2',
            studentName: 'Sofía Gómez',
            attemptId: 'att-s2-1',
            attemptNumber: 1,
            status: AttemptStatus.pending_review,
            score: null,
          }),
        ],
        total: 1,
        offset: 0,
        limit: 100,
      },
      gradedReviews: undefined,
      membersError: false,
      pendingError: false,
      gradedError: true,
      isSecondaryLoading: false,
    });

    expect(summary.hasIncompleteReviews).toBe(true);
    expect(summary.hasIncompleteMetrics).toBe(true);
    expect(summary.submittedCount).toBeNull();
    expect(summary.compliancePercent).toBeNull();

    const lucas = summary.studentRows.find((r) => r.studentId === 'stu-1');
    const sofia = summary.studentRows.find((r) => r.studentId === 'stu-2');
    expect(sofia).toMatchObject({
      status: 'recorded_unconfirmed',
      attemptNumber: null,
      score: null,
    });
    expect(lucas?.status).toBe('unconfirmed');

    expect(
      buildPartialLoadErrorMessage({ membersError: false, pendingError: false, gradedError: true }),
    ).toContain('entregas calificadas');
  });

  it('S01-02: fallo de pendientes conserva la entrega conocida sin presentar la revisión anterior como vigente', () => {
    const graded = makeReviewItem({
      studentId: 'stu-1',
      studentName: 'Lucas Díaz',
      attemptId: 'att-s1-1',
      attemptNumber: 1,
      status: AttemptStatus.graded,
    });
    graded.attempt.retryGrantedAt = '2026-11-21T16:30:00.000Z';
    const transferred = makeReviewItem({
      studentId: 'stu-former',
      studentName: 'Sara Ruiz',
      attemptId: 'att-former-1',
      attemptNumber: 1,
      status: AttemptStatus.graded,
    });
    const input = {
      assignment: baseAssignment,
      members: { items: baseMembers, total: 3, offset: 0, limit: 100 },
      gradedReviews: { items: [graded, transferred], total: 2, offset: 0, limit: 100 },
      membersError: false,
      gradedError: false,
      isSecondaryLoading: false,
    };
    const partial = buildSubmissionsSummary({
      ...input,
      pendingError: true,
      pendingReviews: undefined,
    });
    expect(partial.studentRows.find((row) => row.studentId === 'stu-1')).toMatchObject({
      status: 'recorded_unconfirmed',
      attemptNumber: null,
      score: null,
      submittedAt: null,
    });
    expect(partial.studentRows.find((row) => row.studentId === 'stu-former')).toMatchObject({
      status: 'recorded_unconfirmed',
      isFormerMember: true,
    });
    expect(partial.submittedCount).toBeNull();

    const retry = makeReviewItem({
      studentId: 'stu-1',
      studentName: 'Lucas Díaz',
      attemptId: 'att-s1-2',
      attemptNumber: 2,
      status: AttemptStatus.pending_review,
    });
    const restored = buildSubmissionsSummary({
      ...input,
      pendingError: false,
      pendingReviews: { items: [retry], total: 1, offset: 0, limit: 100 },
    });
    expect(restored.studentRows.find((row) => row.studentId === 'stu-1')).toMatchObject({
      status: 'pending_review',
      attemptNumber: 2,
    });
    expect(restored.studentRows.find((row) => row.studentId === 'stu-former')).toMatchObject({
      status: 'graded',
      isFormerMember: true,
    });
  });

  it('buildSubmissionsSummary ante error de integrantes no etiqueta entregas como Trasladado', () => {
    const summary = buildSubmissionsSummary({
      assignment: baseAssignment,
      members: undefined,
      pendingReviews: { items: [], total: 0, offset: 0, limit: 100 },
      gradedReviews: {
        items: [
          makeReviewItem({
            studentId: 'stu-1',
            studentName: 'Lucas Díaz',
            attemptId: 'att-s1-1',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 4.5,
          }),
        ],
        total: 1,
        offset: 0,
        limit: 100,
      },
      membersError: true,
      pendingError: false,
      gradedError: false,
      isSecondaryLoading: false,
    });

    expect(summary.hasIncompleteMetrics).toBe(true);
    expect(summary.studentRows[0]?.isFormerMember).toBe(false);
  });

  it('SPEC-04 RF-10 / S11-02: usa obligatedStudentCount del servidor cuando un alumno obligado se traslada sin entregar (1/2 = 50 % y no 1/1 = 100 %)', () => {
    const summary = buildSubmissionsSummary({
      assignment: {
        ...baseAssignment,
        historicalStudentCount: null,
        obligatedStudentCount: 2,
      },
      // Solo queda 1 miembro vigente tras el traslado del segundo alumno
      members: { items: [baseMembers[0]!], total: 1, offset: 0, limit: 100 },
      pendingReviews: { items: [], total: 0, offset: 0, limit: 100 },
      gradedReviews: {
        items: [
          makeReviewItem({
            studentId: 'stu-1',
            studentName: 'Lucas Díaz',
            attemptId: 'att-s1-1',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 4.5,
          }),
        ],
        total: 1,
        offset: 0,
        limit: 100,
      },
      membersError: false,
      pendingError: false,
      gradedError: false,
      isSecondaryLoading: false,
    });

    expect(summary.submittedCount).toBe(1);
    expect(summary.obligatedCount).toBe(2);
    expect(summary.compliancePercent).toBe(50);
    expect(summary.hasIncompleteMetrics).toBe(false);
  });

  it('SPEC-04 RF-10 / S11-02: mantiene Sin confirmar / Datos incompletos ante fallo parcial de revisiones incluso con obligatedStudentCount', () => {
    const summary = buildSubmissionsSummary({
      assignment: {
        ...baseAssignment,
        historicalStudentCount: null,
        obligatedStudentCount: 2,
      },
      members: { items: [baseMembers[0]!], total: 1, offset: 0, limit: 100 },
      pendingReviews: { items: [], total: 0, offset: 0, limit: 100 },
      gradedReviews: undefined,
      membersError: false,
      pendingError: false,
      gradedError: true,
      isSecondaryLoading: false,
    });

    expect(summary.hasIncompleteReviews).toBe(true);
    expect(summary.hasIncompleteMetrics).toBe(true);
    expect(summary.submittedCount).toBeNull();
    expect(summary.compliancePercent).toBeNull();
    expect(summary.obligatedCount).toBe(2);
    expect(summary.studentRows[0]?.status).toBe('unconfirmed');
  });
});
