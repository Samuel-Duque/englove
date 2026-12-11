import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GamificationService, type StreakState } from '../gamification/gamification.service';
import {
  ActivityType,
  AttemptStatus,
  GameMechanic,
  GamesPracticeSummary,
  GamePracticeSessionItem,
  ScoreTrendComparison,
  ScoreTrendDirection,
  TimeBucketItem,
  scoreToGameStars,
  formatBogotaDateTime,
} from '@upward-english/shared';

const bogotaDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export async function computeStudentStreak(
  gamificationService: GamificationService,
  organizationId: string,
  studentId: string,
  events: Array<{ occurred_at: Date }>,
  asOfDate?: Date,
): Promise<StreakState> {
  if (gamificationService && typeof gamificationService.calculateStreakFromEvents === 'function') {
    return gamificationService.calculateStreakFromEvents(events, asOfDate);
  }
  if (gamificationService && typeof gamificationService.calculateStreak === 'function') {
    return await gamificationService.calculateStreak(organizationId, studentId, asOfDate);
  }
  return {
    weeks: 0,
    forgivenessAvailable: true,
    activeWeeksSinceForgivenessUsed: 0,
    periodKey: null,
    forgivenWeekKeys: [],
  };
}

/**
 * Parses and validates the date range. Rejects inverted ranges or ranges > 366 days with 400 VALIDATION_ERROR.
 * Default window: last 30 days.
 */
export function parseStatsDateRange(fromStr?: string, toStr?: string): { from: Date; to: Date } {
  const to = toStr ? new Date(toStr) : new Date();
  const from = fromStr ? new Date(fromStr) : new Date(to.getTime() - 30 * 24 * 60 * 60 * 1000);

  if (isNaN(from.getTime()) || isNaN(to.getTime())) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Formato de fecha inválido',
    });
  }

  if (from.getTime() > to.getTime()) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'La fecha inicial (from) no puede ser posterior a la fecha final (to)',
    });
  }

  const maxRangeMs = 366 * 24 * 60 * 60 * 1000;
  if (to.getTime() - from.getTime() > maxRangeMs) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'El rango de fechas no puede superar 366 días',
    });
  }

  return { from, to };
}

export function round1(val: number | null): number | null {
  if (val === null || isNaN(val)) return null;
  return Math.round(val * 10) / 10;
}

export function computeTrendComparison(
  currentAvg: number | null,
  previousAvg: number | null,
): ScoreTrendComparison {
  if (currentAvg === null || previousAvg === null) {
    return {
      currentAverageScore: currentAvg,
      previousAverageScore: previousAvg,
      delta: null,
      direction: 'none',
    };
  }

  const delta = round1(currentAvg - previousAvg);
  let direction: ScoreTrendDirection = 'stable';
  if (delta !== null) {
    if (delta >= 0.2) direction = 'up';
    else if (delta <= -0.2) direction = 'down';
    else direction = 'stable';
  }

  return {
    currentAverageScore: currentAvg,
    previousAverageScore: previousAvg,
    delta,
    direction,
  };
}

/**
 * Calculates effective attempt duration in seconds clipped to activity.expected_duration_seconds * 3 (RF-3).
 */
export function calculateEffectiveDuration(
  startedAt: Date,
  finishedAt: Date | null,
  expectedDurationSeconds: number,
): number {
  if (!finishedAt) return 0;
  const rawSeconds = Math.max(0, Math.floor((finishedAt.getTime() - startedAt.getTime()) / 1000));
  const maxAllowed = Math.max(60, expectedDurationSeconds) * 3;
  return Math.min(rawSeconds, maxAllowed);
}

export function formatBogotaDay(date: Date): string {
  return bogotaDayFormatter.format(date);
}

export function formatBogotaMonth(date: Date): string {
  return formatBogotaDay(date).substring(0, 7);
}

export function getBogotaIsoWeekMonday(date: Date): string {
  const bogotaDateStr = bogotaDayFormatter.format(date);
  const [yearStr, monthStr, dayStr] = bogotaDateStr.split('-');
  const bogotaDate = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)));
  const day = bogotaDate.getUTCDay() || 7;
  bogotaDate.setUTCDate(bogotaDate.getUTCDate() - (day - 1));
  return bogotaDate.toISOString().substring(0, 10);
}

export async function computeGamesPracticeSummary(
  prisma: PrismaService,
  gamificationService: GamificationService,
  organizationId: string,
  studentIds: string[],
  from: Date,
  to: Date,
  includeSessions = false,
): Promise<GamesPracticeSummary> {
  if (studentIds.length === 0) {
    return {
      totalSessions: 0,
      uniqueGamesPlayed: 0,
      totalPracticeTimeSeconds: 0,
      byMechanic: [
        { mechanic: GameMechanic.match, sessionsCount: 0, uniqueGamesCount: 0, practiceTimeSeconds: 0 },
        { mechanic: GameMechanic.order_words, sessionsCount: 0, uniqueGamesCount: 0, practiceTimeSeconds: 0 },
        { mechanic: GameMechanic.drag_drop, sessionsCount: 0, uniqueGamesCount: 0, practiceTimeSeconds: 0 },
        { mechanic: GameMechanic.memory, sessionsCount: 0, uniqueGamesCount: 0, practiceTimeSeconds: 0 },
        { mechanic: GameMechanic.timed_choice, sessionsCount: 0, uniqueGamesCount: 0, practiceTimeSeconds: 0 },
      ],
      dailySummary: [],
      weeklySummary: [],
      ...(includeSessions ? { sessions: [] } : {}),
    };
  }

  const attempts = await prisma.attempt.findMany({
    where: {
      organization_id: organizationId,
      student_id: { in: studentIds },
      status: AttemptStatus.graded,
      graded_at: { gte: from, lte: to },
      OR: [
        { activity_id: { not: null } },
        { assignment: { activity: { type: ActivityType.game } } },
      ],
    },
    include: {
      activity: {
        include: { game_detail: true },
      },
      assignment: {
        include: {
          activity: {
            include: { game_detail: true },
          },
        },
      },
    },
    orderBy: { started_at: 'desc' },
  });

  const uniqueGameIds = new Set<string>();
  let totalPracticeTimeSeconds = 0;
  let totalSessions = 0;

  const mechanicMap = new Map<
    GameMechanic,
    { sessionsCount: number; uniqueGames: Set<string>; practiceTimeSeconds: number }
  >();
  for (const m of [
    GameMechanic.match,
    GameMechanic.order_words,
    GameMechanic.drag_drop,
    GameMechanic.memory,
    GameMechanic.timed_choice,
  ]) {
    mechanicMap.set(m, { sessionsCount: 0, uniqueGames: new Set(), practiceTimeSeconds: 0 });
  }

  const dailyMap = new Map<string, { seconds: number; count: number }>();
  const weeklyMap = new Map<string, { seconds: number; count: number }>();
  const sessions: GamePracticeSessionItem[] = [];

  for (const att of attempts) {
    const act = att.activity ?? att.assignment?.activity;
    if (!act) continue;
    if (act.type && act.type !== ActivityType.game) continue;

    totalSessions += 1;
    const actId = act.id;
    uniqueGameIds.add(actId);

    const exp = act.expected_duration_seconds ?? 60;
    const dur = calculateEffectiveDuration(att.started_at, att.finished_at, exp);
    totalPracticeTimeSeconds += dur;

    const mechanic = act.game_detail?.mechanic ?? GameMechanic.match;
    const mData = mechanicMap.get(mechanic) ?? {
      sessionsCount: 0,
      uniqueGames: new Set(),
      practiceTimeSeconds: 0,
    };
    mData.sessionsCount += 1;
    mData.uniqueGames.add(actId);
    mData.practiceTimeSeconds += dur;
    mechanicMap.set(mechanic, mData);

    const refDate = att.finished_at ?? att.started_at;
    const dayKey = formatBogotaDay(refDate);
    const weekKey = gamificationService.getBogotaIsoWeekKey(refDate);

    const d = dailyMap.get(dayKey) ?? { seconds: 0, count: 0 };
    d.seconds += dur;
    d.count += 1;
    dailyMap.set(dayKey, d);

    const w = weeklyMap.get(weekKey) ?? { seconds: 0, count: 0 };
    w.seconds += dur;
    w.count += 1;
    weeklyMap.set(weekKey, w);

    if (includeSessions) {
      sessions.push({
        attemptId: att.id,
        activityId: actId,
        activityTitle: act.title,
        mechanic,
        level: act.level,
        stars: scoreToGameStars(att.score !== null ? Number(att.score) : 0),
        durationSeconds: dur,
        playedAtBogota: formatBogotaDateTime(att.started_at),
        implausibleDuration: att.flags?.includes('implausible_duration') ?? false,
      });
    }
  }

  const byMechanic = Array.from(mechanicMap.entries()).map(([mechanic, data]) => ({
    mechanic,
    sessionsCount: data.sessionsCount,
    uniqueGamesCount: data.uniqueGames.size,
    practiceTimeSeconds: data.practiceTimeSeconds,
  }));

  const dailySummary: TimeBucketItem[] = Array.from(dailyMap.entries())
    .map(([bucketKey, val]) => ({
      bucketKey,
      timeSpentSeconds: val.seconds,
      completedCount: val.count,
    }))
    .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));

  const weeklySummary: TimeBucketItem[] = Array.from(weeklyMap.entries())
    .map(([bucketKey, val]) => ({
      bucketKey,
      timeSpentSeconds: val.seconds,
      completedCount: val.count,
    }))
    .sort((a, b) => a.bucketKey.localeCompare(b.bucketKey));

  return {
    totalSessions,
    uniqueGamesPlayed: uniqueGameIds.size,
    totalPracticeTimeSeconds,
    byMechanic,
    dailySummary,
    weeklySummary,
    ...(includeSessions ? { sessions } : {}),
  };
}
