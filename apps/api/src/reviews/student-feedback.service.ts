import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivityType,
  AttemptStatus,
  StudentFeedbackAttemptView,
  StudentFeedbackItemView,
  StudentFeedbackListResponse,
} from '@upward-english/shared';
import { mapToStudentFeedbackAttempt } from './reviews-mapper.helper';

@Injectable()
export class StudentFeedbackService {
  constructor(private readonly prisma: PrismaService) {}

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
        assignment: { include: { activity: true } },
        review: true,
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
      const mappedAttempts: StudentFeedbackAttemptView[] = attempts.map((a) =>
        mapToStudentFeedbackAttempt(a),
      );

      items.push({
        assignmentId: assignment.id,
        activityTitle: assignment.activity.title,
        activityType: assignment.activity.type,
        latestAttempt: mapToStudentFeedbackAttempt(latest),
        hasAvailableRetry,
        effectiveDueAt,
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
        assignment: { include: { activity: true } },
        review: true,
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

    return {
      assignmentId: assignment.id,
      activityTitle: assignment.activity.title,
      activityType: assignment.activity.type,
      latestAttempt: mapToStudentFeedbackAttempt(latest),
      hasAvailableRetry,
      effectiveDueAt,
      attempts: gradedAttempts.map((a) => mapToStudentFeedbackAttempt(a)),
    };
  }
}
