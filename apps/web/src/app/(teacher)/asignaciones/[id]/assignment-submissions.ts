import {
  AgeSegment,
  AssignmentView,
  AttemptStatus,
  ReviewListItemView,
  ReviewListResponse,
  ReviewListResponseSchema,
  StudentListResponse,
  StudentListResponseSchema,
  StudentView,
} from '@upward-english/shared';
import { apiFetch } from '../../../../lib/api';

export const SUBMISSIONS_PAGE_LIMIT = 100;
export const SUBMISSIONS_MAX_PAGES = 50;

export function groupMembersAllQueryKey(groupId: string) {
  return ['teacher', 'group', groupId, 'members', 'all'] as const;
}

const segmentLabels: Record<AgeSegment, string> = {
  [AgeSegment.kids]: 'Kids',
  [AgeSegment.teens]: 'Teens',
};

export type StudentSubmissionStatus =
  | 'pending_review'
  | 'graded'
  | 'recorded_unconfirmed'
  | 'not_submitted'
  | 'unconfirmed';

export interface StudentSubmissionRow {
  studentId: string;
  studentName: string;
  levelLabel: string | null;
  segmentLabel: string | null;
  status: StudentSubmissionStatus;
  attemptId: string | null;
  attemptNumber: number | null;
  score: number | null;
  submittedAt: string | null;
  isFormerMember: boolean;
}

export interface SubmissionsSummary {
  studentRows: StudentSubmissionRow[];
  submittedCount: number | null;
  pendingReviewCount: number | null;
  gradedCount: number | null;
  obligatedCount: number | null;
  compliancePercent: number | null;
  hasIncompleteReviews: boolean;
  hasIncompleteMetrics: boolean;
}

export type ReviewEndpoint = '/api/v1/reviews/queue' | '/api/v1/reviews/graded';

export async function fetchAllReviewPages(
  endpoint: ReviewEndpoint,
  groupId: string,
  signal?: AbortSignal,
  pageLimit: number = SUBMISSIONS_PAGE_LIMIT,
  maxPages: number = SUBMISSIONS_MAX_PAGES,
): Promise<ReviewListResponse> {
  const collected: ReviewListItemView[] = [];
  let offset = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      groupId,
      offset: String(offset),
      limit: String(pageLimit),
    });
    const response = await apiFetch<ReviewListResponse>(`${endpoint}?${params.toString()}`, {
      schema: ReviewListResponseSchema,
      signal,
    });
    collected.push(...response.items);

    if (response.items.length === 0 || offset + response.items.length >= response.total) {
      return {
        items: collected,
        total: Math.max(response.total, collected.length),
        offset: 0,
        limit: pageLimit,
      };
    }

    offset += response.items.length;
  }

  throw new Error('No se pudieron cargar todas las páginas de revisiones.');
}

export async function fetchAllGroupMembers(
  groupId: string,
  signal?: AbortSignal,
  pageLimit: number = SUBMISSIONS_PAGE_LIMIT,
  maxPages: number = SUBMISSIONS_MAX_PAGES,
): Promise<StudentListResponse> {
  const collected: StudentView[] = [];
  let offset = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const params = new URLSearchParams({
      offset: String(offset),
      limit: String(pageLimit),
    });
    const response = await apiFetch<StudentListResponse>(
      `/api/v1/groups/${encodeURIComponent(groupId)}/members?${params.toString()}`,
      { schema: StudentListResponseSchema, signal },
    );
    collected.push(...response.items);

    if (response.items.length === 0 || offset + response.items.length >= response.total) {
      return {
        items: collected,
        total: Math.max(response.total, collected.length),
        offset: 0,
        limit: pageLimit,
      };
    }

    offset += response.items.length;
  }

  throw new Error('No se pudieron cargar todos los integrantes del grupo.');
}

function shouldReplaceAttempt(
  existing: ReviewListItemView | undefined,
  candidate: ReviewListItemView,
): boolean {
  if (!existing) return true;
  if (candidate.attempt.attemptNumber > existing.attempt.attemptNumber) return true;
  if (
    candidate.attempt.attemptNumber === existing.attempt.attemptNumber &&
    candidate.attempt.status === AttemptStatus.graded &&
    existing.attempt.status !== AttemptStatus.graded
  ) {
    return true;
  }
  return false;
}

function getSubmissionDetails(
  submission: ReviewListItemView | undefined,
  hasIncompleteReviews: boolean,
): Pick<StudentSubmissionRow, 'status' | 'attemptId' | 'attemptNumber' | 'score' | 'submittedAt'> {
  // Queue and graded reviews are separate queries, so a partial result cannot
  // establish which attempt is current or whether it was graded in the meantime.
  const attempt = hasIncompleteReviews ? undefined : submission?.attempt;
  let status: StudentSubmissionStatus = 'not_submitted';
  if (hasIncompleteReviews) {
    status = submission ? 'recorded_unconfirmed' : 'unconfirmed';
  } else if (
    attempt?.status === AttemptStatus.pending_review ||
    attempt?.status === AttemptStatus.graded
  ) {
    status = attempt.status;
  }

  return {
    status,
    attemptId: attempt?.attemptId ?? null,
    attemptNumber: attempt?.attemptNumber ?? null,
    score: attempt?.score ?? null,
    submittedAt: attempt?.finishedAt ?? attempt?.gradedAt ?? null,
  };
}

export interface BuildSubmissionsSummaryInput {
  assignment: AssignmentView | null;
  members: StudentListResponse | undefined;
  pendingReviews: ReviewListResponse | undefined;
  gradedReviews: ReviewListResponse | undefined;
  membersError: boolean;
  pendingError: boolean;
  gradedError: boolean;
  isSecondaryLoading: boolean;
}

export function buildSubmissionsSummary(input: BuildSubmissionsSummaryInput): SubmissionsSummary {
  const {
    assignment,
    members,
    pendingReviews,
    gradedReviews,
    membersError,
    pendingError,
    gradedError,
    isSecondaryLoading,
  } = input;

  const hasIncompleteReviews = pendingError || gradedError;

  if (!assignment) {
    return {
      studentRows: [],
      submittedCount: null,
      pendingReviewCount: null,
      gradedCount: null,
      obligatedCount: null,
      compliancePercent: null,
      hasIncompleteReviews,
      hasIncompleteMetrics: true,
    };
  }

  const latestByStudent = new Map<string, ReviewListItemView>();
  const allReviews = [
    ...(pendingReviews?.items ?? []),
    ...(gradedReviews?.items ?? []),
  ];

  for (const item of allReviews) {
    if (item.assignment.id !== assignment.id) continue;
    const existing = latestByStudent.get(item.student.id);
    if (shouldReplaceAttempt(existing, item)) {
      latestByStudent.set(item.student.id, item);
    }
  }

  const rows: StudentSubmissionRow[] = [];
  const seenStudentIds = new Set<string>();
  const membersAvailable = Boolean(members) && !membersError;

  for (const member of members?.items ?? []) {
    seenStudentIds.add(member.id);
    const submission = latestByStudent.get(member.id);

    rows.push({
      studentId: member.id,
      studentName: member.name,
      levelLabel: member.level ?? null,
      segmentLabel: member.ageSegment ? segmentLabels[member.ageSegment] : null,
      ...getSubmissionDetails(submission, hasIncompleteReviews),
      isFormerMember: false,
    });
  }

  for (const [studentId, submission] of latestByStudent.entries()) {
    if (seenStudentIds.has(studentId)) continue;

    rows.push({
      studentId,
      studentName: submission.student.displayName,
      levelLabel: null,
      segmentLabel: segmentLabels[submission.student.ageSegment],
      ...getSubmissionDetails(submission, hasIncompleteReviews),
      isFormerMember: membersAvailable,
    });
  }

  const statusPriority: Record<StudentSubmissionStatus, number> = {
    pending_review: 0,
    graded: 1,
    recorded_unconfirmed: 2,
    unconfirmed: 3,
    not_submitted: 4,
  };

  rows.sort((a, b) => {
    const diff = statusPriority[a.status] - statusPriority[b.status];
    if (diff !== 0) return diff;
    return a.studentName.localeCompare(b.studentName, 'es-CO');
  });

  const serverObligatedCount =
    typeof assignment.obligatedStudentCount === 'number'
      ? assignment.obligatedStudentCount
      : null;

  const reviewsComplete =
    !isSecondaryLoading && !hasIncompleteReviews && Boolean(pendingReviews && gradedReviews);
  const hasIncompleteMetrics =
    hasIncompleteReviews ||
    (membersError && assignment.historicalStudentCount === null && serverObligatedCount === null);

  if (!reviewsComplete) {
    return {
      studentRows: rows,
      submittedCount: null,
      pendingReviewCount: null,
      gradedCount: null,
      obligatedCount: serverObligatedCount ?? assignment.historicalStudentCount,
      compliancePercent: null,
      hasIncompleteReviews,
      hasIncompleteMetrics: hasIncompleteMetrics || !isSecondaryLoading,
    };
  }

  const pendingCount = rows.filter((r) => r.status === 'pending_review').length;
  const doneGradedCount = rows.filter((r) => r.status === 'graded').length;
  const submitted = pendingCount + doneGradedCount;

  const activeMembersCount = membersAvailable && members
    ? Math.max(members.total ?? members.items.length, submitted)
    : null;

  const obligated =
    serverObligatedCount !== null
      ? serverObligatedCount
      : assignment.historicalStudentCount !== null
        ? assignment.historicalStudentCount
        : activeMembersCount !== null
          ? activeMembersCount
          : (assignment.totalAttempts ?? null);

  const percent =
    obligated !== null && obligated > 0
      ? Math.min(100, Math.round((submitted / obligated) * 100))
      : obligated === 0
        ? 0
        : null;

  return {
    studentRows: rows,
    submittedCount: submitted,
    pendingReviewCount: pendingCount,
    gradedCount: doneGradedCount,
    obligatedCount: obligated,
    compliancePercent: percent,
    hasIncompleteReviews: false,
    hasIncompleteMetrics: hasIncompleteMetrics || obligated === null,
  };
}

export function buildPartialLoadErrorMessage(flags: {
  membersError: boolean;
  pendingError: boolean;
  gradedError: boolean;
}): string {
  const missing: string[] = [];
  if (flags.membersError) missing.push('integrantes del grupo');
  if (flags.pendingError) missing.push('entregas pendientes por revisar');
  if (flags.gradedError) missing.push('entregas calificadas');

  if (missing.length === 0) {
    return 'No pudimos cargar todas las entregas en este momento.';
  }

  return `No pudimos cargar todas las entregas (${missing.join(', ')}). Los totales y estados pueden estar incompletos hasta reintentar.`;
}
