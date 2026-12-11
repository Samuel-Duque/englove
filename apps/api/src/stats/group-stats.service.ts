import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import {
  ActivityType,
  ApprovalStatus,
  AttemptStatus,
  GroupStatsResponse,
  GroupStatsSummary,
  GroupStudentStatsRow,
  Level,
  ProgressEventType,
} from '@upward-english/shared';
import { StatsGroupQueryDto } from './dto/stats-query.dto';
import {
  calculateEffectiveDuration,
  computeGamesPracticeSummary,
  computeStudentStreak,
  computeTrendComparison,
  parseStatsDateRange,
  round1,
} from './stats-helpers';

@Injectable()
export class GroupStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gamificationService: GamificationService,
  ) {}

  async getGroupStats(
    organizationId: string,
    groupId: string,
    query: StatsGroupQueryDto,
  ): Promise<GroupStatsResponse> {
    const { from, to } = parseStatsDateRange(query.from, query.to);
    const trendMode = query.trendMode ?? '30d';

    const group = await this.prisma.group.findFirst({
      where: { id: groupId, organization_id: organizationId },
      include: {
        memberships: {
          include: {
            student: {
              include: { user: { select: { name: true } } },
            },
          },
        },
      },
    });

    if (!group) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'GROUP_NOT_FOUND',
        message: 'Grupo no encontrado',
      });
    }

    const members = group.memberships.filter((m) => m.student.approval_status === ApprovalStatus.approved);

    const studentMembershipsMap = new Map<string, typeof members>();
    for (const m of members) {
      const list = studentMembershipsMap.get(m.student_id) ?? [];
      list.push(m);
      studentMembershipsMap.set(m.student_id, list);
    }
    const memberStudentIds = Array.from(studentMembershipsMap.keys());

    const t30CurrentFrom = new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);
    const t30PrevFrom = new Date(to.getTime() - 60 * 24 * 60 * 60 * 1000);
    const t30PrevTo = t30CurrentFrom;

    const t7CurrentFrom = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
    const t7PrevFrom = new Date(to.getTime() - 14 * 24 * 60 * 60 * 1000);
    const t7PrevTo = t7CurrentFrom;

    const earliestTrendDate = t30PrevFrom < from ? t30PrevFrom : from;
    const allGradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: memberStudentIds },
        status: AttemptStatus.graded,
        assignment_id: { not: null },
        assignment: { activity: { type: { not: ActivityType.game } } },
        graded_at: { gte: earliestTrendDate, lte: to },
        score: { not: null },
      },
      orderBy: { attempt_number: 'desc' },
    });

    const getStudentAvgInWindow = (
      studentId: string,
      wFrom: Date,
      wTo: Date,
      exclusiveTo = false,
    ): number | null => {
      const windowAttempts = allGradedAttempts.filter((a) => {
        if (a.student_id !== studentId || !a.graded_at) return false;
        const gTime = a.graded_at.getTime();
        const fromOk = gTime >= wFrom.getTime();
        const toOk = exclusiveTo ? gTime < wTo.getTime() : gTime <= wTo.getTime();
        return fromOk && toOk;
      });
      const latestMap = new Map<string, number>();
      for (const a of windowAttempts) {
        if (a.assignment_id && !latestMap.has(a.assignment_id) && a.score !== null) {
          latestMap.set(a.assignment_id, Number(a.score));
        }
      }
      const vals = Array.from(latestMap.values());
      return vals.length > 0 ? round1(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
    };

    const progressEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: memberStudentIds },
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
        occurred_at: { gte: from, lte: to },
      },
    });

    const lastActivityByStudent =
      typeof this.prisma.progressEvent.groupBy === 'function'
        ? await this.prisma.progressEvent.groupBy({
            by: ['student_id'],
            where: {
              organization_id: organizationId,
              student_id: { in: memberStudentIds },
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

    const allMemberEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: memberStudentIds },
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
      },
      orderBy: { occurred_at: 'asc' },
    });
    const eventsByStudent = new Map<string, Array<{ occurred_at: Date }>>();
    for (const ev of allMemberEvents) {
      let list = eventsByStudent.get(ev.student_id);
      if (!list) {
        list = [];
        eventsByStudent.set(ev.student_id, list);
      }
      list.push(ev);
    }

    const finishedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: memberStudentIds },
        status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] },
        finished_at: { gte: from, lte: to },
      },
      include: {
        assignment: { include: { activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } } } },
        activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } },
      },
    });

    const groupAssignments = await this.prisma.assignment.findMany({
      where: {
        group_id: groupId,
        organization_id: organizationId,
        cancelled_at: null,
        activity: { type: { not: ActivityType.game } },
        opens_at: { lte: to },
        due_at: { gte: from },
      },
      include: {
        attempts: {
          where: { status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] } },
          select: { student_id: true },
        },
      },
    });

    const now = new Date();
    const studentRows: GroupStudentStatsRow[] = [];

    for (const [studentId, mList] of studentMembershipsMap.entries()) {
      const student = mList[0]!.student;
      const isCurrentMember = mList.some((m) => m.left_at === null);
      const avgPeriod = getStudentAvgInWindow(studentId, from, to);

      const t30Curr = getStudentAvgInWindow(studentId, t30CurrentFrom, to, false);
      const t30Prev = getStudentAvgInWindow(studentId, t30PrevFrom, t30PrevTo, true);
      const trend30d = computeTrendComparison(t30Curr, t30Prev);

      const t7Curr = getStudentAvgInWindow(studentId, t7CurrentFrom, to, false);
      const t7Prev = getStudentAvgInWindow(studentId, t7PrevFrom, t7PrevTo, true);
      const trend7d = computeTrendComparison(t7Curr, t7Prev);

      const activeTrend = trendMode === '7d' ? trend7d : trend30d;

      const stEvents = progressEvents.filter((e) => e.student_id === studentId);
      const activeWeeks = new Set(
        stEvents.map((e) => this.gamificationService.getBogotaIsoWeekKey(e.occurred_at)),
      );

      const stHistEvents = eventsByStudent.get(studentId) ?? [];
      const streak = await computeStudentStreak(
        this.gamificationService,
        organizationId,
        studentId,
        stHistEvents,
        to,
      );

      let timeSpentSeconds = 0;
      for (const att of finishedAttempts) {
        if (att.student_id === studentId) {
          const exp = att.activity?.expected_duration_seconds ?? att.assignment?.activity?.expected_duration_seconds ?? 300;
          timeSpentSeconds += calculateEffectiveDuration(att.started_at, att.finished_at, exp);
        }
      }

      let assignedCount = 0;
      let completedAssignedCount = 0;
      for (const asg of groupAssignments) {
        const isObligated = mList.some(
          (m) => m.joined_at <= asg.due_at && (m.left_at === null || m.left_at >= asg.opens_at),
        );
        if (isObligated) {
          assignedCount += 1;
          const completed = asg.attempts.some((a) => a.student_id === studentId);
          if (completed) completedAssignedCount += 1;
        }
      }

      const completionRatePercent =
        assignedCount > 0 ? round1((completedAssignedCount / assignedCount) * 100) : null;

      const lastAct = lastActivityMap.get(studentId) ?? null;

      studentRows.push({
        studentId: student.id,
        studentName: student.user.name,
        level: student.level ?? Level.A1,
        ageSegment: student.age_segment,
        isCurrentMember,
        averageScore: avgPeriod,
        previousAverageScore: activeTrend.previousAverageScore,
        scoreTrendDelta: activeTrend.delta,
        scoreTrend: activeTrend.direction,
        trend30d,
        trend7d,
        activeWeeksInPeriod: activeWeeks.size,
        currentStreakWeeks: streak.weeks,
        forgivenessAvailable: streak.forgivenessAvailable,
        assignedCount,
        completedAssignedCount,
        completionRatePercent,
        timeSpentSeconds,
        lastActivityAt: lastAct ? lastAct.toISOString() : null,
      });
    }

    const sortBy = query.sortBy ?? 'studentName';
    const sortOrder = query.sortOrder ?? 'asc';
    studentRows.sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'studentName') {
        comparison = a.studentName.localeCompare(b.studentName);
      } else if (sortBy === 'averageScore') {
        comparison = (a.averageScore ?? -1) - (b.averageScore ?? -1);
      } else if (sortBy === 'activeWeeksInPeriod') {
        comparison = a.activeWeeksInPeriod - b.activeWeeksInPeriod;
      } else if (sortBy === 'currentStreakWeeks') {
        comparison = a.currentStreakWeeks - b.currentStreakWeeks;
      } else if (sortBy === 'completionRatePercent') {
        comparison = (a.completionRatePercent ?? -1) - (b.completionRatePercent ?? -1);
      } else if (sortBy === 'timeSpentSeconds') {
        comparison = a.timeSpentSeconds - b.timeSpentSeconds;
      } else if (sortBy === 'lastActivityAt') {
        const valA = a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0;
        const valB = b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0;
        comparison = valA - valB;
      }
      return sortOrder === 'desc' ? -comparison : comparison;
    });

    const scores = studentRows.map((r) => r.averageScore).filter((s): s is number => s !== null);
    const avgScore =
      scores.length > 0 ? round1(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;
    const activeCount = studentRows.filter((r) => r.activeWeeksInPeriod > 0 || r.timeSpentSeconds > 0).length;
    const totalTime = studentRows.reduce((sum, r) => sum + r.timeSpentSeconds, 0);

    let groupTotalAssigned = 0;
    let groupTotalCompleted = 0;
    for (const asg of groupAssignments) {
      const obligatedIds = new Set<string>();
      for (const [studentId, mList] of studentMembershipsMap.entries()) {
        const isObligated = mList.some(
          (m) => m.joined_at <= asg.due_at && (m.left_at === null || m.left_at >= asg.opens_at),
        );
        if (isObligated) obligatedIds.add(studentId);
      }
      const isClosed = asg.due_at < now;
      const den =
        isClosed && asg.historical_student_count !== null
          ? asg.historical_student_count
          : obligatedIds.size;
      const submitters = new Set(
        asg.attempts.filter((a) => obligatedIds.has(a.student_id)).map((a) => a.student_id),
      );
      groupTotalAssigned += den;
      groupTotalCompleted += submitters.size;
    }

    const summary: GroupStatsSummary = {
      groupId: group.id,
      groupName: group.name,
      studentCount: studentMembershipsMap.size,
      activeStudentCount: activeCount,
      averageScore: avgScore,
      assignedCount: groupTotalAssigned,
      completedAssignedCount: groupTotalCompleted,
      completionRatePercent:
        groupTotalAssigned > 0 ? round1((groupTotalCompleted / groupTotalAssigned) * 100) : null,
      timeSpentSeconds: totalTime,
    };

    const gamesPractice = await computeGamesPracticeSummary(
      this.prisma,
      this.gamificationService,
      organizationId,
      memberStudentIds,
      from,
      to,
      false,
    );

    const previousFrom =
      trendMode === '7d' ? t7PrevFrom.toISOString() : t30PrevFrom.toISOString();
    const previousTo =
      trendMode === '7d' ? t7PrevTo.toISOString() : t30PrevTo.toISOString();

    return {
      group: { id: group.id, name: group.name },
      period: {
        from: from.toISOString(),
        to: to.toISOString(),
        previousFrom,
        previousTo,
      },
      trendMode,
      summary,
      students: studentRows,
      gamesPractice,
    };
  }
}
