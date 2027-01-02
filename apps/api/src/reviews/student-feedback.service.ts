import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivityType,
  AttemptStatus,
  StudentFeedbackAttemptView,
  StudentFeedbackItemView,
  StudentFeedbackListResponse,
} from '@upward-english/shared';
import {
  extractActivityStructuredRubric,
  mapToStudentFeedbackAttempt,
} from './reviews-mapper.helper';
import {
  computeAttemptDeadlines,
  evaluateUnconsumedRetryOrInProgress,
  resolveClosedExplanations,
  resolveClosedTranscript,
} from '../attempts/attempts-helpers';

interface AssignmentAttemptStatusRow {
  id: string;
  assignment_id?: string | null;
  status: AttemptStatus;
  retry_granted_at: Date | null;
  previous_attempt_id?: string | null;
}

@Injectable()
export class StudentFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  private async loadAttemptsByAssignment(
    organizationId: string,
    studentId: string,
    candidateAssignmentIds: string[],
  ): Promise<Map<string, AssignmentAttemptStatusRow[]>> {
    const attemptsByAssignment = new Map<string, AssignmentAttemptStatusRow[]>();
    if (candidateAssignmentIds.length === 0 || typeof this.prisma.attempt?.findMany !== 'function') {
      return attemptsByAssignment;
    }
    const candidateAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        assignment_id: { in: candidateAssignmentIds },
      },
      select: {
        id: true,
        assignment_id: true,
        status: true,
        retry_granted_at: true,
        previous_attempt_id: true,
      },
    });
    if (Array.isArray(candidateAttempts)) {
      for (const row of candidateAttempts) {
        const assignmentKey =
          row.assignment_id ?? (candidateAssignmentIds.length === 1 ? candidateAssignmentIds[0] : undefined);
        if (!assignmentKey) continue;
        const bucket = attemptsByAssignment.get(assignmentKey) ?? [];
        bucket.push(row);
        attemptsByAssignment.set(assignmentKey, bucket);
      }
    }
    return attemptsByAssignment;
  }

  private resolveFeedbackExplanationsFromMap(
    assignment: {
      id: string;
      due_at: Date;
      cancelled_at: Date | null;
      activity: {
        id: string;
        title: string;
        type: ActivityType;
        level: import('@upward-english/shared').Level;
        fill_blank_detail?: { config: unknown } | null;
        exam_detail?: { config: unknown } | null;
        listening_detail?: { config: unknown } | null;
      };
    },
    latest: {
      id: string;
      attempt_number: number;
      previous_attempt_id: string | null;
      status: AttemptStatus;
      started_at: Date;
      finished_at: Date | null;
      graded_at: Date | null;
      score: import('@prisma/client').Prisma.Decimal | number | null;
      flags: string[];
      retry_granted_at: Date | null;
      previous_attempt?: { retry_extend_until?: Date | null } | null;
    },
    attemptsByAssignment: Map<string, AssignmentAttemptStatusRow[]>,
    now: Date,
  ): { explanations?: Record<string, string>; transcript?: string } {
    const activityType = assignment.activity.type;
    if (
      activityType !== ActivityType.fill_blank &&
      activityType !== ActivityType.exam &&
      activityType !== ActivityType.listening
    ) {
      return {};
    }

    const { completeUntil } = computeAttemptDeadlines({
      ...latest,
      assignment_id: assignment.id,
      assignment: {
        due_at: assignment.due_at,
        activity: assignment.activity,
      },
    });

    if (now <= completeUntil) {
      return {};
    }

    const hasPending = evaluateUnconsumedRetryOrInProgress(
      attemptsByAssignment.get(assignment.id) ?? [],
      { id: latest.id, retry_granted_at: latest.retry_granted_at },
    );

    const explanations = resolveClosedExplanations({
      activity: assignment.activity,
      attemptStatus: latest.status,
      assignment,
      completeUntil,
      hasUnconsumedRetryOrInProgress: hasPending,
      now,
    });
    const transcript = resolveClosedTranscript({
      activity: assignment.activity,
      attemptStatus: latest.status,
      assignment,
      completeUntil,
      hasUnconsumedRetryOrInProgress: hasPending,
      now,
    });

    return {
      ...(explanations ? { explanations } : {}),
      ...(transcript ? { transcript } : {}),
    };
  }

  async getStudentFeedback(
    organizationId: string,
    studentId: string,
  ): Promise<StudentFeedbackListResponse> {
    const gradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.graded,
        assignment_id: { not: null },
        assignment: {
          activity: {
            type: { not: ActivityType.game },
          },
        },
      },
      orderBy: { attempt_number: 'asc' },
      include: {
        assignment: {
          include: {
            activity: {
              include: {
                fill_blank_detail: { select: { config: true } },
                exam_detail: { select: { config: true } },
                listening_detail: { select: { config: true } },
                open_question_detail: { select: { config: true } },
                speaking_detail: {
                  select: {
                    prompt: true,
                    min_duration_seconds: true,
                    max_duration_seconds: true,
                    structured_rubric: true,
                    show_rubric_to_student: true,
                  },
                },
              },
            },
          },
        },
        previous_attempt: { select: { retry_extend_until: true } },
        review: { include: { audio_asset: true } },
        next_attempt: true,
      },
    });

    const assignmentMap = new Map<string, typeof gradedAttempts>();
    for (const att of gradedAttempts) {
      if (!att.assignment_id || !att.assignment) continue;
      const list = assignmentMap.get(att.assignment_id) || [];
      list.push(att);
      assignmentMap.set(att.assignment_id, list);
    }

    const now = new Date();
    const candidateAssignmentIds: string[] = [];
    for (const [, attempts] of assignmentMap) {
      const latest = attempts[attempts.length - 1];
      if (!latest || !latest.assignment) continue;
      const activityType = latest.assignment.activity.type;
      if (
        activityType !== ActivityType.fill_blank &&
        activityType !== ActivityType.exam &&
        activityType !== ActivityType.listening
      ) {
        continue;
      }
      const { completeUntil } = computeAttemptDeadlines({
        ...latest,
        assignment_id: latest.assignment.id,
        assignment: {
          due_at: latest.assignment.due_at,
          activity: latest.assignment.activity,
        },
      });
      if (now > completeUntil) {
        candidateAssignmentIds.push(latest.assignment.id);
      }
    }

    const attemptsByAssignment = await this.loadAttemptsByAssignment(
      organizationId,
      studentId,
      candidateAssignmentIds,
    );

    const items: StudentFeedbackItemView[] = [];

    for (const [, attempts] of assignmentMap) {
      const latest = attempts[attempts.length - 1];
      if (!latest || !latest.assignment) continue;
      const assignment = latest.assignment;

      const hasAvailableRetry =
        latest.retry_granted_at !== null &&
        latest.next_attempt === null &&
        assignment.cancelled_at === null &&
        now <= (latest.retry_extend_until ?? assignment.due_at);

      const effectiveDueAt = (latest.retry_extend_until ?? assignment.due_at).toISOString();
      const rubricInfo = extractActivityStructuredRubric(assignment.activity);
      const mappedAttempts: StudentFeedbackAttemptView[] = attempts.map((a) =>
        mapToStudentFeedbackAttempt(a, rubricInfo),
      );
      const { explanations, transcript } = this.resolveFeedbackExplanationsFromMap(
        assignment,
        latest,
        attemptsByAssignment,
        now,
      );

      items.push({
        assignmentId: assignment.id,
        activityTitle: assignment.activity.title,
        activityType: assignment.activity.type,
        latestAttempt: mapToStudentFeedbackAttempt(latest, rubricInfo),
        hasAvailableRetry,
        effectiveDueAt,
        ...(explanations ? { explanations } : {}),
        ...(transcript ? { transcript } : {}),
        attempts: mappedAttempts,
      });
    }

    items.sort(
      (a, b) =>
        new Date(b.latestAttempt.gradedAt).getTime() -
        new Date(a.latestAttempt.gradedAt).getTime(),
    );

    return { items };
  }

  async getStudentAssignmentFeedback(
    organizationId: string,
    studentId: string,
    assignmentId: string,
  ): Promise<StudentFeedbackItemView> {
    const gradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.graded,
      },
      orderBy: { attempt_number: 'asc' },
      include: {
        assignment: {
          include: {
            activity: {
              include: {
                fill_blank_detail: { select: { config: true } },
                exam_detail: { select: { config: true } },
                listening_detail: { select: { config: true } },
                open_question_detail: { select: { config: true } },
                speaking_detail: {
                  select: {
                    prompt: true,
                    min_duration_seconds: true,
                    max_duration_seconds: true,
                    structured_rubric: true,
                    show_rubric_to_student: true,
                  },
                },
              },
            },
          },
        },
        previous_attempt: { select: { retry_extend_until: true } },
        review: { include: { audio_asset: true } },
        next_attempt: true,
      },
    });

    if (gradedAttempts.length === 0) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FEEDBACK_NOT_FOUND',
        message: 'No hay retroalimentación calificada para esta actividad',
      });
    }

    const latest = gradedAttempts[gradedAttempts.length - 1];
    if (!latest || !latest.assignment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'FEEDBACK_NOT_FOUND',
        message: 'No hay retroalimentación calificada para esta actividad',
      });
    }
    const assignment = latest.assignment;
    const now = new Date();

    const hasAvailableRetry =
      latest.retry_granted_at !== null &&
      latest.next_attempt === null &&
      assignment.cancelled_at === null &&
      now <= (latest.retry_extend_until ?? assignment.due_at);

    const effectiveDueAt = (latest.retry_extend_until ?? assignment.due_at).toISOString();
    const isClosedCandidate =
      (assignment.activity.type === ActivityType.fill_blank ||
        assignment.activity.type === ActivityType.exam ||
        assignment.activity.type === ActivityType.listening) &&
      now >
        computeAttemptDeadlines({
          ...latest,
          assignment_id: assignment.id,
          assignment: {
            due_at: assignment.due_at,
            activity: assignment.activity,
          },
        }).completeUntil;
    const attemptsByAssignment = isClosedCandidate
      ? await this.loadAttemptsByAssignment(organizationId, studentId, [assignment.id])
      : new Map<string, AssignmentAttemptStatusRow[]>();
    const { explanations, transcript } = this.resolveFeedbackExplanationsFromMap(
      assignment,
      latest,
      attemptsByAssignment,
      now,
    );

    const rubricInfo = extractActivityStructuredRubric(assignment.activity);

    return {
      assignmentId: assignment.id,
      activityTitle: assignment.activity.title,
      activityType: assignment.activity.type,
      latestAttempt: mapToStudentFeedbackAttempt(latest, rubricInfo),
      hasAvailableRetry,
      effectiveDueAt,
      ...(explanations ? { explanations } : {}),
      ...(transcript ? { transcript } : {}),
      attempts: gradedAttempts.map((a) => mapToStudentFeedbackAttempt(a, rubricInfo)),
    };
  }
}
