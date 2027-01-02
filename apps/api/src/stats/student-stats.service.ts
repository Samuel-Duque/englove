import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import {
  ActivityType,
  AttemptStatus,
  Level,
  ProgressEventType,
  SKILL_TAGS,
  SkillMasteryItem,
  SkillTag,
  StudentGameMechanicBreakdown,
  StudentLevelBreakdown,
  StudentOfflineUndeliveredAttempt,
  StudentScorePoint,
  StudentStatsResponse,
  StudentTypeBreakdown,
  StudentWeekCalendarItem,
  TimeBucketItem,
  WeekCalendarStatus,
} from '@upward-english/shared';
import { StatsStudentQueryDto } from './dto/stats-query.dto';
import {
  calculateEffectiveDuration,
  computeGamesPracticeSummary,
  computeStudentStreak,
  formatBogotaDay,
  formatBogotaMonth,
  getBogotaIsoWeekMonday,
  parseStatsDateRange,
  round1,
} from './stats-helpers';

@Injectable()
export class StudentStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gamificationService: GamificationService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  async getStudentStats(
    organizationId: string,
    studentId: string,
    query: StatsStudentQueryDto,
  ): Promise<StudentStatsResponse> {
    const { from, to } = parseStatsDateRange(query.from, query.to);

    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      include: {
        user: { select: { name: true } },
        memberships: {
          include: { group: { select: { id: true, name: true } } },
          orderBy: { joined_at: 'desc' },
        },
      },
    });

    if (!student) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'STUDENT_NOT_FOUND',
        message: 'Estudiante no encontrado',
      });
    }

    const activeMembership = (student.memberships ?? []).find((m) => m.left_at === null);
    const activeGroup = activeMembership?.group ?? (student.memberships ?? [])[0]?.group ?? null;

    const { config } = await this.featureFlagsService.getConfiguration(organizationId);
    const passingScore = config.passing_score;
    const typeFilter = query.type;
    const levelFilter = query.level;

    const gradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.graded,
        graded_at: { gte: from, lte: to },
        score: { not: null },
        assignment_id: { not: null },
        assignment: {
          activity: {
            type: typeFilter ? typeFilter : { not: ActivityType.game },
            ...(levelFilter ? { level: levelFilter } : {}),
          },
        },
      },
      include: {
        assignment: {
          include: {
            activity: {
              include: { game_detail: true },
            },
          },
        },
        previous_attempt: true,
      },
      orderBy: { graded_at: 'asc' },
    });

    const scoreSeries: StudentScorePoint[] = [];
    const nonGameLatestMap = new Map<string, (typeof gradedAttempts)[0]>();

    for (const att of gradedAttempts) {
      const act = att.assignment?.activity;
      if (!act || act.type === ActivityType.game) continue;

      if (att.assignment_id) {
        const existing = nonGameLatestMap.get(att.assignment_id);
        if (!existing || existing.attempt_number < att.attempt_number) {
          nonGameLatestMap.set(att.assignment_id, att);
        }
      }
    }

    for (const att of nonGameLatestMap.values()) {
      const act = att.assignment?.activity;
      if (!act) continue;
      scoreSeries.push({
        attemptId: att.id,
        assignmentId: att.assignment_id ?? '',
        activityId: act.id,
        activityTitle: act.title,
        activityType: act.type,
        gameMechanic: act.game_detail?.mechanic ?? null,
        level: act.level,
        attemptNumber: att.attempt_number,
        score: Number(att.score),
        passed: Number(att.score) >= passingScore,
        gradedAt: att.graded_at!.toISOString(),
        usedExtendedDeadline: Boolean(att.previous_attempt?.retry_extend_until),
        // guardrails-ignore G-C06: bandera de duracion calculada en servidor, no telemetria de terceros
        implausibleDuration: att.flags.includes('implausible_duration'),
      });
    }

    scoreSeries.sort((a, b) => new Date(a.gradedAt).getTime() - new Date(b.gradedAt).getTime());

    const studentScores = scoreSeries.map((p) => p.score);
    const studentAverageScore =
      studentScores.length > 0
        ? round1(studentScores.reduce((sum, s) => sum + s, 0) / studentScores.length)
        : null;

    const passedCount = scoreSeries.filter((p) => p.passed).length;
    const needsImprovementCount = scoreSeries.filter((p) => !p.passed).length;
    const totalGradedActivities = scoreSeries.length;
    const passRatePercent =
      totalGradedActivities > 0 ? round1((passedCount / totalGradedActivities) * 100) : null;

    let groupAverageScore: number | null = null;
    if (activeGroup) {
      const groupGradedAttempts = await this.prisma.attempt.findMany({
        where: {
          organization_id: organizationId,
          status: AttemptStatus.graded,
          assignment_id: { not: null },
          assignment: { activity: { type: { not: ActivityType.game } } },
          graded_at: { gte: from, lte: to },
          score: { not: null },
          student: {
            memberships: {
              some: { group_id: activeGroup.id, left_at: null },
            },
          },
        },
        orderBy: { attempt_number: 'desc' },
      });
      const gMap = new Map<string, number>();
      for (const a of groupGradedAttempts) {
        if (a.assignment_id && a.score !== null) {
          const key = `${a.student_id}:${a.assignment_id}`;
          if (!gMap.has(key)) {
            gMap.set(key, Number(a.score));
          }
        }
      }
      const gVals = Array.from(gMap.values());
      groupAverageScore = gVals.length > 0 ? round1(gVals.reduce((sum, s) => sum + s, 0) / gVals.length) : null;
    }

    const activityTypes = [
      ActivityType.fill_blank,
      ActivityType.open_question,
      ActivityType.speaking,
      ActivityType.exam,
      ActivityType.listening,
    ];
    const byActivityType: StudentTypeBreakdown[] = activityTypes.map((t) => {
      const items = scoreSeries.filter((p) => p.activityType === t);
      const scores = items.map((p) => p.score);
      const avg = scores.length > 0 ? round1(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;
      const passed = items.filter((p) => p.passed).length;
      return {
        type: t,
        gradedCount: items.length,
        averageScore: avg,
        passedCount: passed,
        needsImprovementCount: items.length - passed,
      };
    });

    const byGameMechanic: StudentGameMechanicBreakdown[] = [];

    const levels = [Level.A1, Level.A2, Level.B1, Level.B2];
    const byLevel: StudentLevelBreakdown[] = levels.map((lvl) => {
      const items = scoreSeries.filter((p) => p.level === lvl);
      const scores = items.map((p) => p.score);
      const avg = scores.length > 0 ? round1(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;
      return {
        level: lvl,
        gradedCount: items.length,
        averageScore: avg,
      };
    });

    // SPEC-24 RF-3 (Decisión 167 / Q24-03): dominio por 6 habilidades sobre último intento graded no-game
    const skillBuckets = new Map<
      SkillTag,
      { scoreSum: number; count: number; passedCount: number }
    >();
    for (const skill of SKILL_TAGS) {
      skillBuckets.set(skill, { scoreSum: 0, count: 0, passedCount: 0 });
    }

    for (const att of nonGameLatestMap.values()) {
      const act = att.assignment?.activity;
      if (!act || att.score === null) continue;
      const explicitTags = Array.isArray(act.skill_tags)
        ? Array.from(new Set(act.skill_tags))
        : [];
      let effectiveTags: SkillTag[];
      if (explicitTags.length > 0) {
        effectiveTags = explicitTags;
      } else if (act.type === ActivityType.speaking) {
        effectiveTags = [SkillTag.speaking];
      } else if (act.type === ActivityType.listening) {
        effectiveTags = [SkillTag.listening];
      } else {
        effectiveTags = [];
      }

      const numericScore = Number(att.score);
      const isPassed = numericScore >= passingScore;
      for (const skill of effectiveTags) {
        const bucket = skillBuckets.get(skill);
        if (!bucket) continue;
        bucket.scoreSum += numericScore;
        bucket.count += 1;
        if (isPassed) bucket.passedCount += 1;
      }
    }

    const skillMastery: SkillMasteryItem[] = SKILL_TAGS.map((skill) => {
      const bucket = skillBuckets.get(skill) ?? { scoreSum: 0, count: 0, passedCount: 0 };
      return {
        skill,
        gradedCount: bucket.count,
        averageScore: bucket.count > 0 ? round1(bucket.scoreSum / bucket.count) : null,
        passedCount: bucket.passedCount,
        needsImprovementCount: bucket.count - bucket.passedCount,
      };
    });

    const allStudentEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
      },
      orderBy: { occurred_at: 'asc' },
    });

    const periodEvents = allStudentEvents.filter(
      (e) => e.occurred_at >= from && e.occurred_at <= to,
    );

    const currentStreakState = await computeStudentStreak(
      this.gamificationService,
      organizationId,
      studentId,
      allStudentEvents,
      to,
    );

    let bestStreakWeeks = currentStreakState.weeks;
    if (allStudentEvents.length > 0) {
      const evaluatedWeeks = new Set<string>();
      for (const ev of allStudentEvents) {
        const wk = this.gamificationService.getBogotaIsoWeekKey(ev.occurred_at);
        if (evaluatedWeeks.has(wk)) continue;
        evaluatedWeeks.add(wk);

        const histStreak = await computeStudentStreak(
          this.gamificationService,
          organizationId,
          studentId,
          allStudentEvents,
          ev.occurred_at,
        );
        if (histStreak.weeks > bestStreakWeeks) {
          bestStreakWeeks = histStreak.weeks;
        }
      }
    }

    const activePeriodWeeks = new Set(
      periodEvents.map((e) => this.gamificationService.getBogotaIsoWeekKey(e.occurred_at)),
    );

    const finishedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] },
        finished_at: { gte: from, lte: to },
      },
      include: {
        assignment: { include: { activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } } } },
        activity: { select: { id: true, type: true, title: true, expected_duration_seconds: true } },
      },
    });

    let totalTimeSpentSeconds = 0;
    const dailyMap = new Map<string, { seconds: number; count: number }>();
    const weeklyMap = new Map<string, { seconds: number; count: number }>();
    const monthlyMap = new Map<string, { seconds: number; count: number }>();

    for (const att of finishedAttempts) {
      if (!att.finished_at) continue;
      const exp = att.activity?.expected_duration_seconds ?? att.assignment?.activity?.expected_duration_seconds ?? 300;
      const dur = calculateEffectiveDuration(att.started_at, att.finished_at, exp);
      totalTimeSpentSeconds += dur;

      const dayKey = formatBogotaDay(att.finished_at);
      const weekKey = this.gamificationService.getBogotaIsoWeekKey(att.finished_at);
      const monthKey = formatBogotaMonth(att.finished_at);

      const d = dailyMap.get(dayKey) ?? { seconds: 0, count: 0 };
      d.seconds += dur;
      d.count += 1;
      dailyMap.set(dayKey, d);

      const w = weeklyMap.get(weekKey) ?? { seconds: 0, count: 0 };
      w.seconds += dur;
      w.count += 1;
      weeklyMap.set(weekKey, w);

      const m = monthlyMap.get(monthKey) ?? { seconds: 0, count: 0 };
      m.seconds += dur;
      m.count += 1;
      monthlyMap.set(monthKey, m);
    }

    const dailyTime: TimeBucketItem[] = Array.from(dailyMap.entries())
      .map(([bucketKey, val]) => ({
        bucketKey,
        timeSpentSeconds: val.seconds,
        completedCount: val.count,
      }))
      .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));

    const weeklyTime: TimeBucketItem[] = Array.from(weeklyMap.entries())
      .map(([bucketKey, val]) => ({
        bucketKey,
        timeSpentSeconds: val.seconds,
        completedCount: val.count,
      }))
      .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));

    const monthlyTime: TimeBucketItem[] = Array.from(monthlyMap.entries())
      .map(([bucketKey, val]) => ({
        bucketKey,
        timeSpentSeconds: val.seconds,
        completedCount: val.count,
      }))
      .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));

    const weeklyCalendar: StudentWeekCalendarItem[] = [];
    const eventCountsByWeek = new Map<string, number>();
    for (const ev of allStudentEvents) {
      const wk = this.gamificationService.getBogotaIsoWeekKey(ev.occurred_at);
      eventCountsByWeek.set(wk, (eventCountsByWeek.get(wk) ?? 0) + 1);
    }

    const currentWeekKey = this.gamificationService.getBogotaIsoWeekKey(to);
    const forgivenWeekKeys = new Set(currentStreakState.forgivenWeekKeys);

    for (let i = 11; i >= 0; i--) {
      const weekDate = new Date(to.getTime() - i * 7 * 24 * 60 * 60 * 1000);
      const wKey = this.gamificationService.getBogotaIsoWeekKey(weekDate);

      if (weeklyCalendar.some((item) => item.weekKey === wKey)) continue;

      const completedCount = eventCountsByWeek.get(wKey) ?? 0;
      let status: WeekCalendarStatus;

      if (completedCount > 0) {
        status = 'active';
      } else if (wKey === currentWeekKey) {
        status = 'current_pending';
      } else if (forgivenWeekKeys.has(wKey)) {
        status = 'forgiven';
      } else {
        status = 'inactive';
      }

      weeklyCalendar.push({
        weekKey: wKey,
        weekStart: getBogotaIsoWeekMonday(weekDate),
        status,
        completedCount,
      });
    }

    let assignedCount = 0;
    let completedAssignedCount = 0;

    const studentGroupIds = Array.from(new Set((student.memberships ?? []).map((m) => m.group_id)));

    if (studentGroupIds.length > 0) {
      const relevantAssignments = await this.prisma.assignment.findMany({
        where: {
          group_id: { in: studentGroupIds },
          organization_id: organizationId,
          cancelled_at: null,
          activity: { type: { not: ActivityType.game } },
          opens_at: { lte: to },
          due_at: { gte: from },
        },
        include: {
          attempts: {
            where: {
              student_id: studentId,
              status: { in: [AttemptStatus.pending_review, AttemptStatus.graded] },
            },
          },
        },
      });

      for (const asg of relevantAssignments) {
        const isObligated = (student.memberships ?? []).some(
          (m) =>
            m.group_id === asg.group_id &&
            m.joined_at <= asg.due_at &&
            (m.left_at === null || m.left_at >= asg.opens_at),
        );
        if (isObligated) {
          assignedCount += 1;
          if (asg.attempts.length > 0) {
            completedAssignedCount += 1;
          }
        }
      }
    }

    const completionRatePercent =
      assignedCount > 0 ? round1((completedAssignedCount / assignedCount) * 100) : null;

    const offlineSyncAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.abandoned,
        flags: { has: 'offline_sync' },
        started_at: { gte: from, lte: to },
      },
      include: {
        assignment: {
          include: { activity: { select: { id: true, type: true, title: true } } },
        },
        previous_attempt: { select: { retry_extend_until: true } },
      },
      orderBy: { started_at: 'desc' },
    });

    const offlineUndeliveredAttempts: StudentOfflineUndeliveredAttempt[] = offlineSyncAttempts.map((att) => {
      const effectiveDueAt =
        att.previous_attempt?.retry_extend_until ?? att.assignment?.due_at ?? att.started_at;
      const completeUntil = new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000);
      return {
        attemptId: att.id,
        assignmentId: att.assignment_id,
        activityTitle: att.assignment?.activity?.title ?? 'Actividad',
        activityType: att.assignment?.activity?.type ?? ActivityType.fill_blank,
        // guardrails-ignore G-C03: timestamp de solo lectura asignado por el servidor
        startedAt: att.started_at.toISOString(),
        // guardrails-ignore G-C03: timestamp de solo lectura calculado por el servidor
        completeUntil: completeUntil.toISOString(),
      };
    });

    const gamesPractice = await computeGamesPracticeSummary(
      this.prisma,
      this.gamificationService,
      organizationId,
      [studentId],
      from,
      to,
      true,
    );

    return {
      student: {
        id: student.id,
        name: student.user.name,
        level: student.level ?? Level.A1,
        ageSegment: student.age_segment,
        groupId: activeGroup?.id ?? null,
        groupName: activeGroup?.name ?? null,
        joinedAt: student.created_at.toISOString(),
      },
      period: { from: from.toISOString(), to: to.toISOString() },
      filters: {
        type: typeFilter ?? null,
        level: levelFilter ?? null,
      },
      performance: {
        passingScore,
        studentAverageScore,
        groupAverageScore,
        totalGradedActivities,
        passedCount,
        needsImprovementCount,
        passRatePercent,
        scoreSeries,
        byActivityType,
        byGameMechanic,
        byLevel,
      },
      consistency: {
        currentStreakWeeks: currentStreakState.weeks,
        bestStreakWeeks,
        forgivenessAvailable: currentStreakState.forgivenessAvailable,
        activeWeeksInPeriod: activePeriodWeeks.size,
        completedActivitiesInPeriod: periodEvents.length,
        assignedCount,
        completedAssignedCount,
        completionRatePercent,
        totalTimeSpentSeconds,
        weeklyCalendar,
        dailyTime,
        weeklyTime,
        monthlyTime,
        offlineUndeliveredAttempts,
      },
      gamesPractice,
      skillMastery,
    };
  }
}
