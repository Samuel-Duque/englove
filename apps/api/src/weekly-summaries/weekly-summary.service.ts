import { timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ActivityType,
  ApprovalStatus,
  AttemptStatus,
  ProgressEventType,
  WeeklySummaryDeliveryStatus,
  type WeeklySummaryUnsubscribeResponse,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import { GamificationService } from '../gamification/gamification.service';
import { MailService } from '../mail/mail.service';
import { TenantContext } from '../common/tenant/tenant.context';
import {
  deriveUnsubscribeSigningKey,
  hashEmailPrefix,
  signUnsubscribeToken,
  verifyUnsubscribeToken,
} from './weekly-summary-token';

export const UNSUBSCRIBE_UNIFORM_MESSAGE =
  'Si este correo estaba suscrito, ya no recibirás resúmenes semanales de Upward English.';

const BOGOTA_DATE_KEY_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const BOGOTA_SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export interface StudentWeeklySummaryData {
  isoWeek: string;
  studentName: string;
  completedCount: number;
  completedTitles: string[];
  gamesPlayedCount: number;
  upcomingPendingCount: number;
  upcomingPendingItems: Array<{ title: string; dueLabel: string }>;
  streakWeeks: number;
}

export interface OrganizationWeeklySummaryResult {
  isoWeek: string;
  sent: number;
  skipped: number;
  failed: number;
  remainingCap: number;
}

function getBogotaDayBoundsUtc(date: Date): { startUtc: Date; endUtcExclusive: Date; dayKey: string } {
  const dayKey = BOGOTA_DATE_KEY_FORMATTER.format(date);
  const [yearStr, monthStr, dayStr] = dayKey.split('-');
  // America/Bogota is fixed UTC-5 without DST: 00:00:00 -05:00 === 05:00:00 UTC
  const startUtc = new Date(
    Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr), 5, 0, 0, 0),
  );
  const endUtcExclusive = new Date(startUtc.getTime() + 24 * 60 * 60 * 1000);
  return { startUtc, endUtcExclusive, dayKey };
}

@Injectable()
export class WeeklySummaryService {
  private readonly logger = new Logger(WeeklySummaryService.name);
  private readonly webBaseUrl: string;
  private readonly apiPublicBaseUrl: string;
  private readonly signingKey: Buffer;

  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlagsService: FeatureFlagsService,
    private readonly gamificationService: GamificationService,
    private readonly mailService: MailService,
    private readonly configService: ConfigService,
  ) {
    this.webBaseUrl = this.configService
      .get<string>('WEB_BASE_URL', 'http://localhost:3000')
      .replace(/\/+$/, '');
    this.apiPublicBaseUrl = this.resolveApiPublicBaseUrl();

    const dedicatedSecret = this.configService.get<string>('WEEKLY_SUMMARY_SECRET', '').trim();
    const jwtSecret =
      this.configService.get<string>('JWT_SECRET', '') ||
      'upward-english-dev-jwt-secret-min-32-chars-long-local-secret!';
    this.signingKey = deriveUnsubscribeSigningKey(dedicatedSecret || jwtSecret);
  }

  private resolveApiPublicBaseUrl(): string {
    const explicit = this.configService.get<string>('API_PUBLIC_URL', '').trim();
    if (explicit.length > 0) {
      return explicit.replace(/\/+$/, '');
    }

    const googleCallback = this.configService.get<string>('GOOGLE_CALLBACK_URL', '').trim();
    if (googleCallback.length > 0) {
      try {
        return new URL(googleCallback).origin;
      } catch {
        // Fallback below
      }
    }

    const appEnv = this.configService.get<string>('APP_ENV', 'local');
    if (appEnv === 'local') {
      const port = this.configService.get<number>('PORT', 3001);
      return `http://localhost:${port}`;
    }
    if (appEnv === 'staging') {
      return 'https://api-staging.upwardenglish.app';
    }
    return 'https://api.upwardenglish.app';
  }

  createUnsubscribeUrl(params: {
    organizationId: string;
    studentId: string;
    guardianEmail: string;
    now?: Date;
  }): { token: string; webUrl: string; oneClickUrl: string } {
    const token = signUnsubscribeToken(params, this.signingKey);
    const encoded = encodeURIComponent(token);
    return {
      token,
      webUrl: `${this.webBaseUrl}/baja-resumen?token=${encoded}`,
      oneClickUrl: `${this.apiPublicBaseUrl}/api/v1/public/weekly-summaries/unsubscribe?token=${encoded}`,
    };
  }

  async buildStudentWeeklySummary(
    organizationId: string,
    studentId: string,
    now: Date = new Date(),
  ): Promise<StudentWeeklySummaryData | null> {
    const student = await this.prisma.student.findFirst({
      where: {
        id: studentId,
        organization_id: organizationId,
      },
      select: {
        id: true,
        user: { select: { name: true } },
        memberships: {
          where: { left_at: null, organization_id: organizationId },
          select: { group_id: true },
          take: 1,
        },
      },
    });

    if (!student) {
      return null;
    }

    const { weekKey: isoWeek, startUtc } = this.gamificationService.getBogotaIsoWeekBounds(now);
    const nextSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    // 1. Assigned non-game activities delivered within the current ISO week (never selects score or review)
    const completedAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        assignment_id: { not: null },
        status: { in: [AttemptStatus.graded, AttemptStatus.pending_review] },
        finished_at: { gte: startUtc, lte: now },
        assignment: {
          organization_id: organizationId,
          cancelled_at: null,
          activity: {
            organization_id: organizationId,
            type: { not: ActivityType.game },
          },
        },
      },
      select: {
        assignment_id: true,
        finished_at: true,
        assignment: {
          select: {
            activity: {
              select: { title: true },
            },
          },
        },
      },
      orderBy: [{ finished_at: 'desc' }, { id: 'asc' }],
    });

    const seenCompletedAssignments = new Set<string>();
    const completedTitlesAll: string[] = [];
    for (const att of completedAttempts) {
      if (!att.assignment_id || seenCompletedAssignments.has(att.assignment_id)) continue;
      seenCompletedAssignments.add(att.assignment_id);
      const title = att.assignment?.activity?.title?.trim();
      if (title) {
        completedTitlesAll.push(title);
      }
    }

    // 2. Microgame practice sessions completed within the current ISO week
    const gamesPlayedCount = await this.prisma.attempt.count({
      where: {
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.graded,
        finished_at: { gte: startUtc, lte: now },
        OR: [
          {
            activity: {
              organization_id: organizationId,
              type: ActivityType.game,
            },
          },
          {
            assignment: {
              organization_id: organizationId,
              activity: {
                organization_id: organizationId,
                type: ActivityType.game,
              },
            },
          },
        ],
      },
    });

    // 3. Upcoming or current-week pending assignments in the student's active group
    const activeGroupId = student.memberships[0]?.group_id ?? null;
    let upcomingPendingCount = 0;
    const upcomingPendingItems: Array<{ title: string; dueLabel: string }> = [];

    if (activeGroupId) {
      const candidateAssignments = await this.prisma.assignment.findMany({
        where: {
          organization_id: organizationId,
          group_id: activeGroupId,
          cancelled_at: null,
          opens_at: { lte: nextSevenDays },
          due_at: { gte: startUtc, lte: nextSevenDays },
          activity: {
            organization_id: organizationId,
            type: { not: ActivityType.game },
          },
        },
        select: {
          id: true,
          due_at: true,
          activity: { select: { title: true } },
        },
        orderBy: [{ due_at: 'asc' }, { id: 'asc' }],
      });

      if (candidateAssignments.length > 0) {
        const candidateIds = candidateAssignments.map((a) => a.id);
        const studentSubmittedAttempts = await this.prisma.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: studentId,
            assignment_id: { in: candidateIds },
            status: { in: [AttemptStatus.graded, AttemptStatus.pending_review] },
          },
          select: { assignment_id: true },
        });
        const submittedAssignmentIds = new Set(
          studentSubmittedAttempts
            .map((a) => a.assignment_id)
            .filter((aid): aid is string => typeof aid === 'string'),
        );

        const pendingAssignments = candidateAssignments.filter(
          (assignment) => !submittedAssignmentIds.has(assignment.id),
        );
        upcomingPendingCount = pendingAssignments.length;
        for (const assignment of pendingAssignments.slice(0, 5)) {
          upcomingPendingItems.push({
            title: assignment.activity.title,
            dueLabel: BOGOTA_SHORT_DATE_FORMATTER.format(assignment.due_at),
          });
        }
      }
    }

    // 4. Current weekly streak state
    const streak = await this.gamificationService.calculateStreak(organizationId, studentId, now);

    return {
      isoWeek,
      studentName: student.user.name,
      completedCount: seenCompletedAssignments.size,
      completedTitles: completedTitlesAll.slice(0, 5),
      gamesPlayedCount,
      upcomingPendingCount,
      upcomingPendingItems,
      streakWeeks: streak.weeks,
    };
  }

  private async buildWeeklySummariesBatch(
    organizationId: string,
    candidates: Array<{
      id: string;
      user: { name: string };
      memberships: Array<{ group_id: string }>;
    }>,
    now: Date,
  ): Promise<Map<string, StudentWeeklySummaryData>> {
    const result = new Map<string, StudentWeeklySummaryData>();
    if (candidates.length === 0) {
      return result;
    }

    const { weekKey: isoWeek, startUtc } = this.gamificationService.getBogotaIsoWeekBounds(now);
    const nextSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const candidateIds = candidates.map((c) => c.id);
    const activeGroupIds = Array.from(
      new Set(
        candidates
          .map((c) => c.memberships[0]?.group_id ?? null)
          .filter((gid): gid is string => typeof gid === 'string'),
      ),
    );

    const [completedAttempts, gameAttempts, candidateAssignments, progressEvents] =
      await Promise.all([
        this.prisma.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: { in: candidateIds },
            assignment_id: { not: null },
            status: { in: [AttemptStatus.graded, AttemptStatus.pending_review] },
            finished_at: { gte: startUtc, lte: now },
            assignment: {
              organization_id: organizationId,
              cancelled_at: null,
              activity: {
                organization_id: organizationId,
                type: { not: ActivityType.game },
              },
            },
          },
          select: {
            student_id: true,
            assignment_id: true,
            finished_at: true,
            assignment: {
              select: {
                activity: { select: { title: true } },
              },
            },
          },
          orderBy: [{ finished_at: 'desc' }, { id: 'asc' }],
        }),
        this.prisma.attempt.findMany({
          where: {
            organization_id: organizationId,
            student_id: { in: candidateIds },
            status: AttemptStatus.graded,
            finished_at: { gte: startUtc, lte: now },
            OR: [
              {
                activity: {
                  organization_id: organizationId,
                  type: ActivityType.game,
                },
              },
              {
                assignment: {
                  organization_id: organizationId,
                  activity: {
                    organization_id: organizationId,
                    type: ActivityType.game,
                  },
                },
              },
            ],
          },
          select: { student_id: true },
        }),
        activeGroupIds.length > 0
          ? this.prisma.assignment.findMany({
              where: {
                organization_id: organizationId,
                group_id: { in: activeGroupIds },
                cancelled_at: null,
                opens_at: { lte: nextSevenDays },
                due_at: { gte: startUtc, lte: nextSevenDays },
                activity: {
                  organization_id: organizationId,
                  type: { not: ActivityType.game },
                },
              },
              select: {
                id: true,
                group_id: true,
                due_at: true,
                activity: { select: { title: true } },
              },
              orderBy: [{ due_at: 'asc' }, { id: 'asc' }],
            })
          : Promise.resolve<
              Array<{
                id: string;
                group_id: string;
                due_at: Date;
                activity: { title: string };
              }>
            >([]),
        this.prisma.progressEvent.findMany({
          where: {
            organization_id: organizationId,
            student_id: { in: candidateIds },
            type: {
              in: [ProgressEventType.attempt_completed, ProgressEventType.audio_submitted],
            },
          },
          select: {
            student_id: true,
            occurred_at: true,
          },
          orderBy: { occurred_at: 'asc' },
        }),
      ]);

    const submittedByStudent = new Map<string, Set<string>>();
    if (candidateAssignments.length > 0) {
      const candidateAssignmentIds = candidateAssignments.map((a) => a.id);
      const submittedAttempts = await this.prisma.attempt.findMany({
        where: {
          organization_id: organizationId,
          student_id: { in: candidateIds },
          assignment_id: { in: candidateAssignmentIds },
          status: { in: [AttemptStatus.graded, AttemptStatus.pending_review] },
        },
        select: {
          student_id: true,
          assignment_id: true,
        },
      });
      for (const att of submittedAttempts) {
        if (!att.assignment_id) continue;
        let set = submittedByStudent.get(att.student_id);
        if (!set) {
          set = new Set<string>();
          submittedByStudent.set(att.student_id, set);
        }
        set.add(att.assignment_id);
      }
    }

    const completedByStudent = new Map<string, { seen: Set<string>; titles: string[] }>();
    for (const att of completedAttempts) {
      if (!att.assignment_id) continue;
      let bucket = completedByStudent.get(att.student_id);
      if (!bucket) {
        bucket = { seen: new Set<string>(), titles: [] };
        completedByStudent.set(att.student_id, bucket);
      }
      if (bucket.seen.has(att.assignment_id)) continue;
      bucket.seen.add(att.assignment_id);
      const title = att.assignment?.activity?.title?.trim();
      if (title) {
        bucket.titles.push(title);
      }
    }

    const gamesCountByStudent = new Map<string, number>();
    for (const ga of gameAttempts) {
      gamesCountByStudent.set(ga.student_id, (gamesCountByStudent.get(ga.student_id) ?? 0) + 1);
    }

    const assignmentsByGroup = new Map<
      string,
      Array<{ id: string; group_id: string; due_at: Date; activity: { title: string } }>
    >();
    for (const assignment of candidateAssignments) {
      let list = assignmentsByGroup.get(assignment.group_id);
      if (!list) {
        list = [];
        assignmentsByGroup.set(assignment.group_id, list);
      }
      list.push(assignment);
    }

    const eventsByStudent = new Map<string, Array<{ occurred_at: Date }>>();
    for (const ev of progressEvents) {
      let list = eventsByStudent.get(ev.student_id);
      if (!list) {
        list = [];
        eventsByStudent.set(ev.student_id, list);
      }
      list.push({ occurred_at: ev.occurred_at });
    }

    for (const candidate of candidates) {
      const completed = completedByStudent.get(candidate.id);
      const gamesPlayedCount = gamesCountByStudent.get(candidate.id) ?? 0;
      const activeGroupId = candidate.memberships[0]?.group_id ?? null;

      let upcomingPendingCount = 0;
      const upcomingPendingItems: Array<{ title: string; dueLabel: string }> = [];
      if (activeGroupId) {
        const groupAssignments = assignmentsByGroup.get(activeGroupId) ?? [];
        const submittedSet = submittedByStudent.get(candidate.id);
        const pendingAssignments = groupAssignments.filter(
          (assignment) => !submittedSet?.has(assignment.id),
        );
        upcomingPendingCount = pendingAssignments.length;
        for (const assignment of pendingAssignments.slice(0, 5)) {
          upcomingPendingItems.push({
            title: assignment.activity.title,
            dueLabel: BOGOTA_SHORT_DATE_FORMATTER.format(assignment.due_at),
          });
        }
      }

      const streak = this.gamificationService.calculateStreakFromEvents(
        eventsByStudent.get(candidate.id) ?? [],
        now,
      );

      result.set(candidate.id, {
        isoWeek,
        studentName: candidate.user.name,
        completedCount: completed?.seen.size ?? 0,
        completedTitles: completed ? completed.titles.slice(0, 5) : [],
        gamesPlayedCount,
        upcomingPendingCount,
        upcomingPendingItems,
        streakWeeks: streak.weeks,
      });
    }

    return result;
  }

  async processOrganizationWeeklySummaries(
    organizationId: string,
    now: Date = new Date(),
  ): Promise<OrganizationWeeklySummaryResult> {
    const isoWeek = this.gamificationService.getBogotaIsoWeekKey(now);
    const config = await this.featureFlagsService.getConfiguration(organizationId);
    if (!config.flags.guardian_summaries) {
      return {
        isoWeek,
        sent: 0,
        skipped: 0,
        failed: 0,
        remainingCap: 0,
      };
    }

    const dailyCap = config.config.guardian_summary_daily_cap;
    const { startUtc: dayStartUtc, endUtcExclusive: dayEndUtcExclusive } =
      getBogotaDayBoundsUtc(now);

    const sentTodayCount = await this.prisma.weeklySummaryDelivery.count({
      where: {
        organization_id: organizationId,
        status: WeeklySummaryDeliveryStatus.sent,
        sent_at: {
          gte: dayStartUtc,
          lt: dayEndUtcExclusive,
        },
      },
    });

    let remainingCap = Math.max(0, dailyCap - sentTodayCount);
    if (remainingCap === 0) {
      return {
        isoWeek,
        sent: 0,
        skipped: 0,
        failed: 0,
        remainingCap: 0,
      };
    }

    const candidates = await this.prisma.student.findMany({
      where: {
        organization_id: organizationId,
        approval_status: ApprovalStatus.approved,
        guardian_summary_enabled: true,
        guardian_email: { not: null },
        weekly_summary_deliveries: {
          none: {
            organization_id: organizationId,
            iso_week: isoWeek,
            status: {
              in: [WeeklySummaryDeliveryStatus.sent, WeeklySummaryDeliveryStatus.skipped],
            },
          },
        },
      },
      select: {
        id: true,
        guardian_email: true,
        user: { select: { name: true } },
        memberships: {
          where: { left_at: null, organization_id: organizationId },
          select: { group_id: true },
          take: 1,
        },
      },
      orderBy: [{ id: 'asc' }],
      take: Math.max(remainingCap * 3, 100),
    });

    const summariesByStudent = await this.buildWeeklySummariesBatch(
      organizationId,
      candidates,
      now,
    );

    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const candidate of candidates) {
      if (remainingCap <= 0) break;

      const recipient = candidate.guardian_email?.trim().toLowerCase();
      if (!recipient) continue;

      try {
        const summary = summariesByStudent.get(candidate.id) ?? null;
        if (!summary) continue;

        if (
          summary.completedCount === 0 &&
          summary.gamesPlayedCount === 0 &&
          summary.upcomingPendingCount === 0
        ) {
          await this.prisma.weeklySummaryDelivery.upsert({
            where: {
              organization_id_student_id_iso_week: {
                organization_id: organizationId,
                student_id: candidate.id,
                iso_week: isoWeek,
              },
            },
            create: {
              organization_id: organizationId,
              student_id: candidate.id,
              iso_week: isoWeek,
              status: WeeklySummaryDeliveryStatus.skipped,
              sent_at: null,
            },
            update: {
              status: WeeklySummaryDeliveryStatus.skipped,
              sent_at: null,
            },
          });
          skipped++;
          continue;
        }

        const { webUrl, oneClickUrl } = this.createUnsubscribeUrl({
          organizationId,
          studentId: candidate.id,
          guardianEmail: recipient,
          now,
        });

        const mailRes = await this.mailService.sendMail({
          template: 'guardian-weekly-summary',
          to: recipient,
          variables: {
            studentName: summary.studentName,
            completedCount: summary.completedCount,
            completedTitles: summary.completedTitles,
            gamesPlayedCount: summary.gamesPlayedCount,
            upcomingPendingCount: summary.upcomingPendingCount,
            upcomingPendingItems: summary.upcomingPendingItems,
            streakWeeks: summary.streakWeeks,
            webBaseUrl: this.webBaseUrl,
            unsubscribeUrl: webUrl,
          },
          idempotencyKey: `guardian-summary:${organizationId}:${candidate.id}:${isoWeek}`,
          headers: {
            'List-Unsubscribe': `<${oneClickUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        });

        if (mailRes.status === 'accepted' || mailRes.status === 'logged') {
          await this.prisma.weeklySummaryDelivery.upsert({
            where: {
              organization_id_student_id_iso_week: {
                organization_id: organizationId,
                student_id: candidate.id,
                iso_week: isoWeek,
              },
            },
            create: {
              organization_id: organizationId,
              student_id: candidate.id,
              iso_week: isoWeek,
              status: WeeklySummaryDeliveryStatus.sent,
              sent_at: now,
            },
            update: {
              status: WeeklySummaryDeliveryStatus.sent,
              sent_at: now,
            },
          });
          sent++;
          remainingCap--;
        } else {
          await this.prisma.weeklySummaryDelivery.upsert({
            where: {
              organization_id_student_id_iso_week: {
                organization_id: organizationId,
                student_id: candidate.id,
                iso_week: isoWeek,
              },
            },
            create: {
              organization_id: organizationId,
              student_id: candidate.id,
              iso_week: isoWeek,
              status: WeeklySummaryDeliveryStatus.failed,
              sent_at: null,
            },
            update: {
              status: WeeklySummaryDeliveryStatus.failed,
              sent_at: null,
            },
          });
          failed++;
        }
      } catch {
        this.logger.warn(
          `[WeeklySummaryService] error procesando resumen org=${organizationId} student=${candidate.id} isoWeek=${isoWeek}`,
        );
        failed++;
      }
    }

    this.logger.log(
      `[WeeklySummaryService] org=${organizationId} isoWeek=${isoWeek} sent=${sent} skipped=${skipped} failed=${failed} remainingCap=${remainingCap}`,
    );

    return {
      isoWeek,
      sent,
      skipped,
      failed,
      remainingCap,
    };
  }

  async unsubscribeByToken(
    rawToken: string | undefined,
    now: Date = new Date(),
  ): Promise<WeeklySummaryUnsubscribeResponse> {
    const verified = verifyUnsubscribeToken(rawToken, this.signingKey, now);
    if (!verified) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'UNSUBSCRIBE_TOKEN_INVALID',
        message: 'El enlace de baja no es válido o venció.',
      });
    }

    await TenantContext.run({ organizationId: verified.o }, async () => {
      const student = await this.prisma.student.findFirst({
        where: {
          id: verified.s,
          organization_id: verified.o,
        },
        select: {
          id: true,
          guardian_email: true,
          guardian_summary_enabled: true,
          guardian_summary_unsubscribed_at: true,
        },
      });

      if (!student || !student.guardian_email) {
        return;
      }

      const actualHash = Buffer.from(hashEmailPrefix(student.guardian_email), 'utf8');
      const expectedHash = Buffer.from(verified.e, 'utf8');
      if (actualHash.length !== expectedHash.length || !timingSafeEqual(actualHash, expectedHash)) {
        return;
      }

      await this.prisma.student.update({
        where: {
          id: student.id,
          organization_id: verified.o,
        },
        data: {
          guardian_summary_enabled: false,
          guardian_summary_unsubscribed_at: student.guardian_summary_unsubscribed_at ?? now,
        },
      });

      this.logger.log(
        `[WeeklySummaryService] baja procesada org=${verified.o} student=${student.id}`,
      );
    });

    return {
      unsubscribed: true,
      message: UNSUBSCRIBE_UNIFORM_MESSAGE,
    };
  }
}
