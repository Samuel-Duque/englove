import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import { GamificationService } from '../gamification/gamification.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { UNIT_REF_SELECT, toUnitRef } from '../units/unit-ref.helper';
import { hasMembershipOverlap } from '../stats/gradebook.service';
import { AssignmentCardQueryDto } from './dto/attempts.dto';
import {
  ActivityStatus,
  ActivityType,
  AssignmentCard,
  AssignmentCardListResponse,
  AttemptStatus,
  DEFAULT_WEEKLY_GOAL_ACTIONS,
  GameMechanic,
  ProgressEventType,
  StudentGameCard,
  StudentGamesListResponse,
  StudentProgressView,
  UnitProgressSummary,
  UnitRef,
  scoreToGameStars,
} from '@upward-english/shared';
import { isGameMechanic, mapAttemptView } from './attempts-helpers';

@Injectable()
export class StudentAssignmentsQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scoringService: ScoringService,
    private readonly gamificationService: GamificationService,
    private readonly featureFlagsService: FeatureFlagsService,
  ) {}

  async listStudentGames(
    organizationId: string,
    studentId: string,
  ): Promise<StudentGamesListResponse> {
    const gamesEnabled = await this.featureFlagsService.isFeatureEnabled(
      organizationId,
      'games',
    );
    if (!gamesEnabled) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ACTIVITY_NOT_AVAILABLE',
        message: 'Los microjuegos están deshabilitados',
      });
    }

    const activities = await this.prisma.activity.findMany({
      where: {
        organization_id: organizationId,
        type: ActivityType.game,
        status: ActivityStatus.published,
      },
      include: {
        game_detail: {
          select: { mechanic: true },
        },
        unit: {
          select: UNIT_REF_SELECT,
        },
      },
      orderBy: [{ level: 'asc' }, { title: 'asc' }],
    });

    const actIds = activities.map((a) => a.id);
    const attempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        activity_id: { in: actIds },
      },
      orderBy: { attempt_number: 'desc' },
    });

    const attemptsByAct = new Map<string, typeof attempts>();
    for (const att of attempts) {
      if (att.activity_id) {
        const list = attemptsByAct.get(att.activity_id) || [];
        list.push(att);
        attemptsByAct.set(att.activity_id, list);
      }
    }

    const items: StudentGameCard[] = activities.map((act) => {
      const actAttempts = attemptsByAct.get(act.id) || [];
      const attemptsCount = actAttempts.length;
      const latest = actAttempts[0];
      const lastStars = latest?.score != null ? scoreToGameStars(Number(latest.score)) : null;

      let bestScore: number | null = null;
      for (const a of actAttempts) {
        if (a.score != null) {
          const num = Number(a.score);
          if (bestScore === null || num > bestScore) {
            bestScore = num;
          }
        }
      }
      const bestStars = bestScore !== null ? scoreToGameStars(bestScore) : null;

      const inProgressAttempt = actAttempts.find((a) => a.status === AttemptStatus.in_progress);
      let status: 'not_started' | 'in_progress' | 'completed' = 'not_started';
      if (inProgressAttempt) {
        status = 'in_progress';
      } else if (attemptsCount > 0) {
        status = 'completed';
      }

      return {
        id: act.id,
        title: act.title,
        mechanic: isGameMechanic(act.game_detail?.mechanic) ? act.game_detail.mechanic : GameMechanic.match,
        level: act.level,
        expectedDurationSeconds: act.expected_duration_seconds,
        minPlausibleSeconds: act.min_plausible_seconds,
        bestStars,
        lastStars,
        bestScore: null,
        bestMaxScore: null,
        attemptsCount,
        lastPlayedAt: latest?.started_at ? latest.started_at.toISOString() : null,
        status,
        inProgressAttemptId: inProgressAttempt ? inProgressAttempt.id : null,
        unit: act.unit && act.unit.archived_at === null ? toUnitRef(act.unit) : null,
      };
    });

    return {
      items,
      total: items.length,
    };
  }

  async listStudentAssignments(
    organizationId: string,
    studentId: string,
    query: AssignmentCardQueryDto,
  ): Promise<AssignmentCardListResponse> {
    const scope = query.scope || 'available';
    const offset = query.offset || 0;
    const limit = query.limit || 20;

    const student = await this.prisma.student.findFirst({
      where: { id: studentId, organization_id: organizationId },
      include: {
        memberships: true,
      },
    });

    if (!student) {
      return { items: [], total: 0, offset, limit, unitProgress: [] };
    }

    const now = new Date();
    const activeMembership = student.memberships.find(
      (m) => m.left_at === null || m.left_at === undefined,
    );
    const activeGroupId = activeMembership?.group_id;

    if (scope === 'available') {
      if (!activeGroupId) {
        return { items: [], total: 0, offset, limit, unitProgress: [] };
      }

      const activeGroupMemberships = student.memberships
        .filter((m) => m.group_id === activeGroupId)
        .filter((m): m is typeof m & { joined_at: Date } => m.joined_at instanceof Date);

      const gamesEnabled = await this.featureFlagsService.isFeatureEnabled(organizationId, 'games');

      const assignments = await this.prisma.assignment.findMany({
        where: {
          organization_id: organizationId,
          group_id: activeGroupId,
          cancelled_at: null,
          activity: {
            ...(gamesEnabled ? {} : { type: { not: ActivityType.game } }),
          },
        },
        include: {
          activity: {
            include: {
              game_detail: {
                select: { mechanic: true },
              },
              unit: {
                select: {
                  ...UNIT_REF_SELECT,
                  created_at: true,
                },
              },
            },
          },
          attempts: {
            where: { student_id: studentId },
            orderBy: { attempt_number: 'desc' },
            include: { next_attempt: true },
          },
        },
        orderBy: [{ due_at: 'asc' }, { id: 'asc' }],
      });

      const cards: AssignmentCard[] = [];
      let hasAnyUnitInUniverse = false;
      const unitBuckets = new Map<
        string,
        {
          unit: UnitRef | null;
          createdAtMs: number;
          completedCount: number;
          totalCount: number;
          pendingCount: number;
        }
      >();

      for (const a of assignments) {
        const latestAttempt = a.attempts[0] || null;
        const effectiveDueAt = latestAttempt?.retry_extend_until ?? a.due_at;
        const completeUntil = new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000);
        const isPublished =
          a.activity.status !== ActivityStatus.archived &&
          a.activity.status !== ActivityStatus.draft;
        const isGameAllowed = a.activity.type !== ActivityType.game || gamesEnabled;

        let canStart = false;
        let canContinue = false;
        let retryAvailable = false;

        if (isPublished && isGameAllowed) {
          if (!latestAttempt) {
            canStart = now >= a.opens_at && now <= a.due_at;
          } else if (latestAttempt.status === AttemptStatus.in_progress) {
            canContinue = now <= completeUntil;
          } else {
            if (a.activity.type === ActivityType.game && gamesEnabled) {
              canStart = now >= a.opens_at && now <= effectiveDueAt;
            } else if (latestAttempt.retry_granted_at !== null && !latestAttempt.next_attempt) {
              retryAvailable = true;
              canStart = now <= effectiveDueAt;
            }
          }
        }

        const isActionable = canStart || canContinue || retryAvailable;
        const unitRef = toUnitRef(a.activity.unit);

        if (isActionable) {
          cards.push({
            id: a.id,
            activity: {
              id: a.activity.id,
              title: a.activity.title,
              type: a.activity.type,
              level: a.activity.level,
              version: a.activity.version,
              mechanic: isGameMechanic(a.activity.game_detail?.mechanic) ? a.activity.game_detail.mechanic : undefined,
              unit: unitRef,
            },
            opensAt: a.opens_at.toISOString(),
            dueAt: a.due_at.toISOString(),
            cancelledAt: null,
            effectiveDueAt: effectiveDueAt.toISOString(),
            latestAttempt: latestAttempt
              ? mapAttemptView(latestAttempt, effectiveDueAt, completeUntil)
              : null,
            canStart,
            canContinue,
            retryAvailable,
          });
        }

        // Universo unitProgress (RF-6, decisiones 73, 98, 151 y 161)
        const isOpenOrPast = a.opens_at.getTime() <= now.getTime();
        const isNonGame = a.activity.type !== ActivityType.game;
        const overlapsMembership =
          activeGroupMemberships.length === 0
            ? true
            : hasMembershipOverlap(activeGroupMemberships, a.opens_at, a.due_at);

        if (isNonGame && isOpenOrPast && overlapsMembership) {
          const isCompleted = a.attempts.some(
            (att) =>
              att.status === AttemptStatus.graded ||
              att.status === AttemptStatus.pending_review,
          );
          const bucketKey = unitRef ? unitRef.id : '__NONE__';
          if (unitRef) {
            hasAnyUnitInUniverse = true;
          }
          const existingBucket = unitBuckets.get(bucketKey);
          const rawUnitCreatedAt = a.activity.unit?.created_at;
          const createdAtMs = rawUnitCreatedAt instanceof Date ? rawUnitCreatedAt.getTime() : 0;

          if (existingBucket) {
            existingBucket.totalCount += 1;
            if (isCompleted) existingBucket.completedCount += 1;
            if (isActionable) existingBucket.pendingCount += 1;
          } else {
            unitBuckets.set(bucketKey, {
              unit: unitRef,
              createdAtMs,
              totalCount: 1,
              completedCount: isCompleted ? 1 : 0,
              pendingCount: isActionable ? 1 : 0,
            });
          }
        }
      }

      const unitProgress: UnitProgressSummary[] = hasAnyUnitInUniverse
        ? Array.from(unitBuckets.values())
            .sort((x, y) => {
              const rank = (entry: typeof x): number => {
                if (entry.unit === null) return 2;
                return entry.unit.archivedAt === null ? 0 : 1;
              };
              const rankDiff = rank(x) - rank(y);
              if (rankDiff !== 0) return rankDiff;
              if (x.unit && y.unit) {
                const posDiff = x.unit.position - y.unit.position;
                if (posDiff !== 0) return posDiff;
                const createdDiff = x.createdAtMs - y.createdAtMs;
                if (createdDiff !== 0) return createdDiff;
                return x.unit.id.localeCompare(y.unit.id);
              }
              return 0;
            })
            .map((entry) => ({
              unit: entry.unit,
              completedCount: entry.completedCount,
              totalCount: entry.totalCount,
              pendingCount: entry.pendingCount,
            }))
        : [];

      const total = cards.length;
      const paginated = cards.slice(offset, offset + limit);
      return { items: paginated, total, offset, limit, unitProgress };
    } else {
      const gamesEnabled = await this.featureFlagsService.isFeatureEnabled(organizationId, 'games');

      const attempts = await this.prisma.attempt.findMany({
        where: {
          student_id: studentId,
          organization_id: organizationId,
        },
        include: {
          assignment: {
            include: {
              activity: {
                include: {
                  game_detail: {
                    select: { mechanic: true },
                  },
                  unit: {
                    select: UNIT_REF_SELECT,
                  },
                },
              },
            },
          },
          next_attempt: true,
        },
        orderBy: [{ assignment: { due_at: 'asc' } }, { assignment_id: 'asc' }],
      });

      const assignmentMap = new Map<string, typeof attempts>();
      for (const att of attempts) {
        if (!att.assignment_id || !att.assignment) {
          continue;
        }
        const list = assignmentMap.get(att.assignment_id) || [];
        list.push(att);
        assignmentMap.set(att.assignment_id, list);
      }

      const cards: AssignmentCard[] = [];

      for (const [, attList] of assignmentMap.entries()) {
        attList.sort((x, y) => y.attempt_number - x.attempt_number);
        const latestAttempt = attList[0];
        if (!latestAttempt || !latestAttempt.assignment) {
          continue;
        }
        const a = latestAttempt.assignment;
        const effectiveDueAt = latestAttempt.retry_extend_until ?? a.due_at;
        const completeUntil = new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000);

        const isActivityPublished = a.activity.status !== ActivityStatus.archived && a.activity.status !== ActivityStatus.draft;

        const canContinue = isActivityPublished &&
          latestAttempt.status === AttemptStatus.in_progress && now <= completeUntil;
        const retryAvailable =
          latestAttempt.retry_granted_at !== null && !latestAttempt.next_attempt;

        const canStart =
          isActivityPublished &&
          (a.activity.type === ActivityType.game && gamesEnabled
            ? latestAttempt.status !== AttemptStatus.in_progress &&
              now >= a.opens_at &&
              now <= effectiveDueAt &&
              a.cancelled_at === null
            : retryAvailable && now <= effectiveDueAt && a.cancelled_at === null);

        cards.push({
          id: a.id,
          activity: {
            id: a.activity.id,
            title: a.activity.title,
            type: a.activity.type,
            level: a.activity.level,
            version: a.activity.version,
            mechanic: isGameMechanic(a.activity.game_detail?.mechanic) ? a.activity.game_detail.mechanic : undefined,
            unit: toUnitRef(a.activity.unit),
          },
          opensAt: a.opens_at.toISOString(),
          dueAt: a.due_at.toISOString(),
          cancelledAt: a.cancelled_at ? a.cancelled_at.toISOString() : null,
          effectiveDueAt: effectiveDueAt.toISOString(),
          latestAttempt: mapAttemptView(latestAttempt, effectiveDueAt, completeUntil),
          canStart,
          canContinue,
          retryAvailable,
        });
      }

      cards.sort((x, y) => new Date(x.dueAt).getTime() - new Date(y.dueAt).getTime() || x.id.localeCompare(y.id));
      const total = cards.length;
      const paginated = cards.slice(offset, offset + limit);
      return { items: paginated, total, offset, limit, unitProgress: [] };
    }
  }

  async getStudentProgress(
    organizationId: string,
    studentId: string,
  ): Promise<StudentProgressView> {
    const attempts = await this.prisma.attempt.findMany({
      where: {
        student_id: studentId,
        organization_id: organizationId,
      },
      include: {
        assignment: {
          include: {
            activity: {
              select: { title: true },
            },
          },
        },
      },
      orderBy: [{ assignment_id: 'asc' }, { attempt_number: 'desc' }],
    });

    const assignmentLatestGraded = new Map<string, typeof attempts[0]>();
    for (const att of attempts) {
      if (att.assignment_id && att.status === AttemptStatus.graded && att.score !== null) {
        if (!assignmentLatestGraded.has(att.assignment_id)) {
          assignmentLatestGraded.set(att.assignment_id, att);
        }
      }
    }

    const activities = Array.from(assignmentLatestGraded.values()).map((att) => {
      const numScore = Number(att.score);
      return {
        assignmentId: att.assignment_id!,
        attemptId: att.id,
        activityTitle: att.assignment?.activity?.title,
        attemptNumber: att.attempt_number,
        score: numScore,
        stars: this.scoringService.scoreToStars(numScore),
      };
    });

    const badgeAwards = await this.prisma.badgeAward.findMany({
      where: { student_id: studentId, organization_id: organizationId },
      include: { badge_rule: true },
      orderBy: { awarded_at: 'desc' },
    });

    const badges = badgeAwards.map((b) => ({
      id: b.id,
      key: b.badge_rule.key,
      name: b.badge_rule.name,
      description: b.badge_rule.description,
      icon: b.badge_rule.icon,
      awardedAt: b.awarded_at.toISOString(),
    }));

    const awardedKeys = new Set(badges.map((b) => b.key));
    const hiddenLockedKeys = new Set(['anniversary_5']);
    const activeRules =
      typeof this.prisma.badgeRule?.findMany === 'function'
        ? await this.prisma.badgeRule.findMany({
            where: { organization_id: organizationId, active: true },
            orderBy: { created_at: 'asc' },
          })
        : [];

    const lockedBadges = activeRules
      .filter((r) => !awardedKeys.has(r.key) && !hiddenLockedKeys.has(r.key))
      .map((r) => ({
        key: r.key,
        name: r.name,
        description: r.description,
        icon: r.icon,
      }));

    const streak = await this.gamificationService.calculateStreak(organizationId, studentId);

    let target = DEFAULT_WEEKLY_GOAL_ACTIONS;
    if (typeof this.featureFlagsService.getConfiguration === 'function') {
      try {
        const orgConfig = await this.featureFlagsService.getConfiguration(organizationId);
        target = orgConfig.config.weekly_goal_actions ?? DEFAULT_WEEKLY_GOAL_ACTIONS;
      } catch {
        target = DEFAULT_WEEKLY_GOAL_ACTIONS;
      }
    }

    const weekBounds =
      typeof this.gamificationService.getBogotaIsoWeekBounds === 'function'
        ? this.gamificationService.getBogotaIsoWeekBounds(new Date())
        : null;

    let completedThisWeek = 0;
    if (weekBounds && typeof this.prisma.progressEvent?.count === 'function') {
      completedThisWeek = await this.prisma.progressEvent.count({
        where: {
          organization_id: organizationId,
          student_id: studentId,
          type: {
            in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted],
          },
          occurred_at: {
            gte: weekBounds.startUtc,
            lt: weekBounds.endUtcExclusive,
          },
        },
      });
    }

    return {
      activities,
      badges,
      lockedBadges,
      streak,
      ...(weekBounds
        ? {
            weeklyGoal: {
              target,
              completedThisWeek,
              achieved: completedThisWeek >= target,
              weekKey: weekBounds.weekKey,
            },
          }
        : {}),
    };
  }
}
