import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import {
  ActivityType,
  ApprovalStatus,
  AttemptStatus,
  GamesLeaderboardItem,
  GamesLeaderboardResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  Level,
  ProgressEventType,
  scoreToGameStars,
} from '@upward-english/shared';
import { StatsLeaderboardQueryDto } from './dto/stats-query.dto';
import {
  calculateEffectiveDuration,
  computeStudentStreak,
  parseStatsDateRange,
  round1,
} from './stats-helpers';

@Injectable()
export class LeaderboardStatsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gamificationService: GamificationService,
  ) {}

  async getLeaderboard(
    organizationId: string,
    query: StatsLeaderboardQueryDto,
  ): Promise<LeaderboardResponse> {
    const { from, to } = parseStatsDateRange(query.from, query.to);

    const students = await this.prisma.student.findMany({
      where: {
        organization_id: organizationId,
        approval_status: ApprovalStatus.approved,
        ...(query.level ? { level: query.level } : {}),
        ...(query.groupId
          ? {
              memberships: {
                some: {
                  group_id: query.groupId,
                  left_at: null,
                },
              },
            }
          : {}),
      },
      include: {
        user: { select: { name: true } },
        memberships: {
          where: { left_at: null },
          include: { group: { select: { id: true, name: true } } },
        },
        badge_awards: true,
      },
    });

    const studentIds = students.map((s) => s.id);

    const gradedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: studentIds },
        status: AttemptStatus.graded,
        assignment_id: { not: null },
        assignment: { activity: { type: { not: ActivityType.game } } },
        graded_at: { gte: from, lte: to },
        score: { not: null },
      },
      orderBy: { attempt_number: 'desc' },
    });

    const studentScoresMap = new Map<string, Map<string, number>>();
    for (const att of gradedAttempts) {
      if (!studentScoresMap.has(att.student_id)) {
        studentScoresMap.set(att.student_id, new Map());
      }
      const m = studentScoresMap.get(att.student_id)!;
      if (att.assignment_id && !m.has(att.assignment_id) && att.score !== null) {
        m.set(att.assignment_id, Number(att.score));
      }
    }

    const completedEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: studentIds },
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
        occurred_at: { gte: from, lte: to },
      },
      select: { student_id: true },
    });

    const completedCountMap = new Map<string, number>();
    for (const ev of completedEvents) {
      completedCountMap.set(ev.student_id, (completedCountMap.get(ev.student_id) ?? 0) + 1);
    }

    const allLeaderboardEvents = await this.prisma.progressEvent.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: studentIds },
        type: { in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted] },
      },
      orderBy: { occurred_at: 'asc' },
    });
    const eventsByStudent = new Map<string, Array<{ occurred_at: Date }>>();
    for (const ev of allLeaderboardEvents) {
      let list = eventsByStudent.get(ev.student_id);
      if (!list) {
        list = [];
        eventsByStudent.set(ev.student_id, list);
      }
      list.push(ev);
    }

    const entries: LeaderboardEntry[] = [];

    for (const student of students) {
      const sMap = studentScoresMap.get(student.id);
      const scores = sMap ? Array.from(sMap.values()) : [];
      const avgScore =
        scores.length > 0 ? round1(scores.reduce((sum, s) => sum + s, 0) / scores.length) : null;

      const completedCount = completedCountMap.get(student.id) ?? 0;
      const stHistEvents = eventsByStudent.get(student.id) ?? [];
      const streak = await computeStudentStreak(
        this.gamificationService,
        organizationId,
        student.id,
        stHistEvents,
        to,
      );
      const badgesCount = student.badge_awards?.length ?? 0;
      const activeGroup = query.groupId
        ? (student.memberships ?? []).find((m) => m.group_id === query.groupId)?.group ??
          (student.memberships ?? [])[0]?.group ??
          null
        : (student.memberships ?? [])[0]?.group ?? null;

      entries.push({
        rank: 0,
        studentId: student.id,
        studentName: student.user.name,
        level: student.level ?? Level.A1,
        ageSegment: student.age_segment,
        groupId: activeGroup?.id ?? null,
        groupName: activeGroup?.name ?? null,
        averageScore: avgScore,
        completedActivitiesCount: completedCount,
        currentStreakWeeks: streak.weeks,
        badgesCount,
      });
    }

    entries.sort((a, b) => {
      if (a.averageScore === null && b.averageScore !== null) return 1;
      if (a.averageScore !== null && b.averageScore === null) return -1;
      if (a.averageScore !== null && b.averageScore !== null && a.averageScore !== b.averageScore) {
        return b.averageScore - a.averageScore;
      }

      if (a.completedActivitiesCount !== b.completedActivitiesCount) {
        return b.completedActivitiesCount - a.completedActivitiesCount;
      }

      if (a.currentStreakWeeks !== b.currentStreakWeeks) {
        return b.currentStreakWeeks - a.currentStreakWeeks;
      }

      if (a.badgesCount !== b.badgesCount) {
        return b.badgesCount - a.badgesCount;
      }

      return a.studentName.localeCompare(b.studentName);
    });

    entries.forEach((e, idx) => {
      e.rank = idx + 1;
    });

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      filters: {
        groupId: query.groupId ?? null,
        level: query.level ?? null,
      },
      entries,
    };
  }

  async getGamesLeaderboard(
    organizationId: string,
    query: StatsLeaderboardQueryDto,
  ): Promise<GamesLeaderboardResponse> {
    const { from, to } = parseStatsDateRange(query.from, query.to);

    const students = await this.prisma.student.findMany({
      where: {
        organization_id: organizationId,
        approval_status: ApprovalStatus.approved,
        ...(query.level ? { level: query.level } : {}),
        ...(query.groupId
          ? {
              memberships: {
                some: {
                  group_id: query.groupId,
                  left_at: null,
                },
              },
            }
          : {}),
      },
      include: {
        user: { select: { name: true } },
        memberships: {
          where: { left_at: null },
          include: { group: { select: { id: true, name: true } } },
        },
      },
    });

    const studentIds = students.map((s) => s.id);
    if (studentIds.length === 0) {
      return {
        period: { from: from.toISOString(), to: to.toISOString() },
        filters: { groupId: query.groupId ?? null, level: query.level ?? null },
        items: [],
      };
    }

    const gameAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: { in: studentIds },
        status: AttemptStatus.graded,
        graded_at: { gte: from, lte: to },
        NOT: {
          flags: { has: 'implausible_duration' },
        },
        OR: [
          { activity_id: { not: null } },
          { assignment: { activity: { type: ActivityType.game } } },
        ],
      },
      include: {
        activity: {
          select: {
            id: true,
            title: true,
            type: true,
            expected_duration_seconds: true,
            game_detail: { select: { mechanic: true } },
          },
        },
        assignment: {
          include: {
            activity: {
              select: {
                id: true,
                title: true,
                type: true,
                expected_duration_seconds: true,
                game_detail: { select: { mechanic: true } },
              },
            },
          },
        },
      },
      orderBy: { graded_at: 'desc' },
    });

    const starPoints = (stars: number): number => {
      switch (stars) {
        case 3: return 50;
        case 2: return 25;
        case 1: return 10;
        default: return 0;
      }
    };

    const studentAttemptsMap = new Map<
      string,
      Map<string, Array<{ stars: number; points: number; duration: number; gradedAt: Date }>>
    >();

    for (const att of gameAttempts) {
      if (att.flags && att.flags.includes('implausible_duration')) continue;
      const act = att.activity ?? att.assignment?.activity;
      if (!act) continue;

      let actMap = studentAttemptsMap.get(att.student_id);
      if (!actMap) {
        actMap = new Map();
        studentAttemptsMap.set(att.student_id, actMap);
      }

      let list = actMap.get(act.id);
      if (!list) {
        list = [];
        actMap.set(act.id, list);
      }

      const stars = scoreToGameStars(att.score !== null ? Number(att.score) : 0);
      const points = starPoints(stars);
      const exp = act.expected_duration_seconds ?? 60;
      const duration = calculateEffectiveDuration(att.started_at, att.finished_at, exp);

      list.push({
        stars,
        points,
        duration,
        gradedAt: att.graded_at ?? att.started_at,
      });
    }

    const rawItems: Array<{
      studentId: string;
      studentName: string;
      groupId: string | null;
      groupName: string | null;
      level: Level;
      gamePoints: number;
      totalStars: number;
      gamesPlayedCount: number;
      uniqueGamesPlayed: number;
      practiceTimeSeconds: number;
      lastPlayedAt: string | null;
    }> = [];

    for (const student of students) {
      const actMap = studentAttemptsMap.get(student.id);
      let gamePoints = 0;
      let totalStars = 0;
      let gamesPlayedCount = 0;
      let practiceTimeSeconds = 0;
      let lastPlayedDate: Date | null = null;

      if (actMap) {
        for (const [_, list] of actMap.entries()) {
          list.sort((a, b) => b.points - a.points);
          const top5 = list.slice(0, 5);
          for (const item of top5) {
            gamePoints += item.points;
            totalStars += item.stars;
          }

          for (const item of list) {
            gamesPlayedCount += 1;
            practiceTimeSeconds += item.duration;
            if (!lastPlayedDate || item.gradedAt > lastPlayedDate) {
              lastPlayedDate = item.gradedAt;
            }
          }
        }
      }

      const activeGroup = query.groupId
        ? (student.memberships ?? []).find((m) => m.group_id === query.groupId)?.group ??
          (student.memberships ?? [])[0]?.group ??
          null
        : (student.memberships ?? [])[0]?.group ?? null;

      rawItems.push({
        studentId: student.id,
        studentName: student.user.name,
        groupId: activeGroup?.id ?? null,
        groupName: activeGroup?.name ?? null,
        level: student.level ?? Level.A1,
        gamePoints,
        totalStars,
        gamesPlayedCount,
        uniqueGamesPlayed: actMap ? actMap.size : 0,
        practiceTimeSeconds,
        lastPlayedAt: lastPlayedDate ? lastPlayedDate.toISOString() : null,
      });
    }

    rawItems.sort((a, b) => {
      if (b.gamePoints !== a.gamePoints) return b.gamePoints - a.gamePoints;
      if (b.totalStars !== a.totalStars) return b.totalStars - a.totalStars;
      if (b.uniqueGamesPlayed !== a.uniqueGamesPlayed) return b.uniqueGamesPlayed - a.uniqueGamesPlayed;
      if (b.practiceTimeSeconds !== a.practiceTimeSeconds) return b.practiceTimeSeconds - a.practiceTimeSeconds;
      const nameComp = a.studentName.localeCompare(b.studentName, 'es-CO');
      if (nameComp !== 0) return nameComp;
      return a.studentId.localeCompare(b.studentId);
    });

    const items: GamesLeaderboardItem[] = rawItems.map((item, idx) => ({
      rank: idx + 1,
      ...item,
    }));

    return {
      period: { from: from.toISOString(), to: to.toISOString() },
      filters: { groupId: query.groupId ?? null, level: query.level ?? null },
      items,
    };
  }
}
