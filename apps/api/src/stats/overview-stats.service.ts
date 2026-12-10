import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActivityType,
  ApprovalStatus,
  AttemptStatus,
  GroupStatsSummary,
  InactiveStudentAlert,
  Level,
  LevelStatsSummary,
  ProgressEventType,
  StatsOverviewResponse,
} from '@upward-english/shared';
import { StatsOverviewQueryDto } from './dto/stats-query.dto';
import {
  calculateEffectiveDuration,
  parseStatsDateRange,
  round1,
} from './stats-helpers';

@Injectable()
export class OverviewStatsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(
    organizationId: string,
    query: StatsOverviewQueryDto,
  ): Promise<StatsOverviewResponse> {
    const { from, to } = parseStatsDateRange(query.from, query.to);

    const students = await this.prisma.student.findMany({
      where: {
        organization_id: organizationId,
        approval_status: ApprovalStatus.approved,
      },
      include: {
        user: { select: { name: true } },
        memberships: {
          include: { group: { select: { id: true, name: true } } },
        },
      },
    });

    const totalApprovedStudents = students.length;

    const gradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        status: AttemptStatus.graded,
        assignment_id: { not: null },
        graded_at: { gte: from, lte: to },
        score: { not: null },
      },
      include: {
        assignment: {
          include: { activity: { select: { id: true, type: true, title: true, level: true, expected_duration_seconds: true } } },
        },
      },
      orderBy: { attempt_number: 'desc' },
    });

    const latestGradedAttemptsMap = new Map<string, (typeof gradedAttempts)[0]>();
    for (const att of gradedAttempts) {
      if (!att.assignment_id) continue;
      const key = `${att.student_id}:${att.assignment_id}`;
      if (!latestGradedAttemptsMap.has(key)) {
        latestGradedAttemptsMap.set(key, att);
      }
    }
    const latestGradedAttempts = Array.from(latestGradedAttemptsMap.values());

    const finishedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] },
        finished_at: { gte: from, lte: to },
      },
      include: {
        assignment: {
          include: { activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } } },
        },
        activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } },
      },
    });

    const progressEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
        occurred_at: { gte: from, lte: to },
      },
    });

    const activeStudentIds = new Set<string>();
    for (const ev of progressEvents) activeStudentIds.add(ev.student_id);
    for (const att of finishedAttempts) activeStudentIds.add(att.student_id);

    let totalTimeSpentSeconds = 0;
    for (const att of finishedAttempts) {
      const expected = att.activity?.expected_duration_seconds ?? att.assignment?.activity?.expected_duration_seconds ?? 300;
      totalTimeSpentSeconds += calculateEffectiveDuration(att.started_at, att.finished_at, expected);
    }

    const scores = latestGradedAttempts
      .map((a) => (a.score !== null ? Number(a.score) : null))
      .filter((s): s is number => s !== null);
    const averageScore =
      scores.length > 0 ? round1(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;

    const assignments = await this.prisma.assignment.findMany({
      where: {
        organization_id: organizationId,
        cancelled_at: null,
        activity: { type: { not: ActivityType.game } },
        opens_at: { lte: to },
        due_at: { gte: from },
      },
      include: {
        group: {
          include: {
            memberships: {
              where: {
                student: { approval_status: ApprovalStatus.approved },
              },
            },
          },
        },
        attempts: {
          where: {
            status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] },
          },
          select: { student_id: true },
        },
      },
    });

    const now = new Date();
    let totalAssignedObligations = 0;
    let totalCompletedObligations = 0;

    for (const asg of assignments) {
      const obligatedMembers = asg.group.memberships.filter((m) => {
        const joinedOk = m.joined_at <= asg.due_at;
        const leftOk = m.left_at === null || m.left_at >= asg.opens_at;
        return joinedOk && leftOk;
      });

      const obligatedStudentIds = new Set(obligatedMembers.map((m) => m.student_id));
      const isClosed = asg.due_at < now;
      const denominator =
        isClosed && asg.historical_student_count !== null
          ? asg.historical_student_count
          : obligatedStudentIds.size;

      const submitters = new Set(
        asg.attempts.filter((att) => obligatedStudentIds.has(att.student_id)).map((att) => att.student_id),
      );

      totalAssignedObligations += denominator;
      totalCompletedObligations += submitters.size;
    }

    const completionRatePercent =
      totalAssignedObligations > 0
        ? round1((totalCompletedObligations / totalAssignedObligations) * 100)
        : null;

    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const recentActivityEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
        occurred_at: { gte: fourteenDaysAgo },
      },
      select: { student_id: true },
    });
    const studentsWithRecentActivity = new Set(recentActivityEvents.map((e) => e.student_id));

    const lastActivityByStudent =
      typeof this.prisma.progressEvent.groupBy === 'function'
        ? await this.prisma.progressEvent.groupBy({
            by: ['student_id'],
            where: {
              organization_id: organizationId,
              type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
            },
            _max: { occurred_at: true },
          })
        : [];

    const lastActivityMap = new Map<string, Date>();
    for (const item of lastActivityByStudent) {
      if (item._max.occurred_at) {
        lastActivityMap.set(item.student_id, item._max.occurred_at);
      }
    }

    const inactiveAlerts: InactiveStudentAlert[] = [];
    for (const student of students) {
      if (!studentsWithRecentActivity.has(student.id)) {
        const lastAt = lastActivityMap.get(student.id) ?? null;
        const daysSince = lastAt
          ? Math.floor((now.getTime() - lastAt.getTime()) / (24 * 60 * 60 * 1000))
          : null;
        const activeMembership = (student.memberships ?? []).find((m) => m.left_at === null);

        inactiveAlerts.push({
          studentId: student.id,
          studentName: student.user.name,
          level: student.level ?? Level.A1,
          ageSegment: student.age_segment,
          groupId: activeMembership?.group_id ?? null,
          groupName: activeMembership?.group?.name ?? null,
          lastActivityAt: lastAt ? lastAt.toISOString() : null,
          daysSinceLastActivity: daysSince,
        });
      }
    }
    inactiveAlerts.sort((a, b) => (b.daysSinceLastActivity ?? 999) - (a.daysSinceLastActivity ?? 999));

    const levels = [Level.A1, Level.A2, Level.B1, Level.B2];
    const byLevel: LevelStatsSummary[] = levels.map((lvl) => {
      const levelStudents = students.filter((s) => s.level === lvl);
      const levelStudentIds = new Set(levelStudents.map((s) => s.id));
      const levelActiveCount = levelStudents.filter((s) => activeStudentIds.has(s.id)).length;

      const levelScores = latestGradedAttempts
        .filter((a) => levelStudentIds.has(a.student_id))
        .map((a) => (a.score !== null ? Number(a.score) : null))
        .filter((s): s is number => s !== null);
      const levelAvg =
        levelScores.length > 0 ? round1(levelScores.reduce((sum, s) => sum + s, 0) / levelScores.length) : null;

      let levelTime = 0;
      for (const att of finishedAttempts) {
        if (levelStudentIds.has(att.student_id)) {
          const expected =
            att.activity?.expected_duration_seconds ??
            att.assignment?.activity?.expected_duration_seconds ??
            300;
          levelTime += calculateEffectiveDuration(att.started_at, att.finished_at, expected);
        }
      }

      let levelAssigned = 0;
      let levelCompleted = 0;
      for (const asg of assignments) {
        const obligatedMembers = asg.group.memberships.filter((m) => {
          if (!levelStudentIds.has(m.student_id)) return false;
          return m.joined_at <= asg.due_at && (m.left_at === null || m.left_at >= asg.opens_at);
        });
        const obligatedIds = new Set(obligatedMembers.map((m) => m.student_id));
        const isClosed = asg.due_at < now;
        const denominator =
          isClosed && asg.historical_student_count !== null
            ? Math.min(asg.historical_student_count, obligatedIds.size)
            : obligatedIds.size;

        const submitters = new Set(
          asg.attempts.filter((att) => obligatedIds.has(att.student_id)).map((att) => att.student_id),
        );
        levelAssigned += denominator;
        levelCompleted += submitters.size;
      }

      return {
        level: lvl,
        studentCount: levelStudents.length,
        activeStudentCount: levelActiveCount,
        averageScore: levelAvg,
        assignedCount: levelAssigned,
        completedAssignedCount: levelCompleted,
        completionRatePercent:
          levelAssigned > 0 ? round1((levelCompleted / levelAssigned) * 100) : null,
        timeSpentSeconds: levelTime,
      };
    });

    const groups = await this.prisma.group.findMany({
      where: { organization_id: organizationId, archived_at: null },
      include: {
        memberships: {
          where: { student: { approval_status: ApprovalStatus.approved } },
        },
      },
    });

    const byGroup: GroupStatsSummary[] = groups.map((grp) => {
      const groupStudentIds = new Set(grp.memberships.map((m) => m.student_id));
      const groupActiveCount = Array.from(groupStudentIds).filter((id: string) => activeStudentIds.has(id)).length;

      const groupScores = latestGradedAttempts
        .filter((a) => groupStudentIds.has(a.student_id))
        .map((a) => (a.score !== null ? Number(a.score) : null))
        .filter((s): s is number => s !== null);
      const groupAvg =
        groupScores.length > 0 ? round1(groupScores.reduce((sum, s) => sum + s, 0) / groupScores.length) : null;

      let groupTime = 0;
      for (const att of finishedAttempts) {
        if (groupStudentIds.has(att.student_id)) {
          const expected = att.activity?.expected_duration_seconds ?? att.assignment?.activity?.expected_duration_seconds ?? 300;
          groupTime += calculateEffectiveDuration(att.started_at, att.finished_at, expected);
        }
      }

      let groupAssigned = 0;
      let groupCompleted = 0;
      for (const asg of assignments) {
        if (asg.group_id !== grp.id) continue;
        const obligatedMembers = asg.group.memberships.filter(
          (m) => m.joined_at <= asg.due_at && (m.left_at === null || m.left_at >= asg.opens_at),
        );
        const obligatedIds = new Set(obligatedMembers.map((m) => m.student_id));
        const isClosed = asg.due_at < now;
        const denominator =
          isClosed && asg.historical_student_count !== null
            ? asg.historical_student_count
            : obligatedIds.size;

        const submitters = new Set(
          asg.attempts.filter((att) => obligatedIds.has(att.student_id)).map((att) => att.student_id),
        );
        groupAssigned += denominator;
        groupCompleted += submitters.size;
      }

      return {
        groupId: grp.id,
        groupName: grp.name,
        studentCount: groupStudentIds.size,
        activeStudentCount: groupActiveCount,
        averageScore: groupAvg,
        assignedCount: groupAssigned,
        completedAssignedCount: groupCompleted,
        completionRatePercent:
          groupAssigned > 0 ? round1((groupCompleted / groupAssigned) * 100) : null,
        timeSpentSeconds: groupTime,
      };
    });

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      organizationSummary: {
        totalApprovedStudents,
        activeStudentsInPeriod: activeStudentIds.size,
        averageScore,
        completionRatePercent,
        totalTimeSpentSeconds,
        inactiveAlertsCount: inactiveAlerts.length,
      },
      byLevel,
      byGroup,
      inactiveAlerts,
    };
  }
}
