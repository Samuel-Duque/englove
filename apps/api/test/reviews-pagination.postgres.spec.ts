import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  Level,
  Role,
} from '@upward-english/shared';
import { PrismaService } from '../src/prisma/prisma.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MailService } from '../src/mail/mail.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { isPostgresAvailable } from './postgres-test-helper';

describe.skipIf(!isPostgresAvailable)(
  'S01-02: Paginación determinista y aislamiento por organización en ReviewsService (PostgreSQL real)',
  () => {
    let prisma: PrismaService;
    let reviewsService: ReviewsService;

    const orgAId = '99990003-1111-4111-8111-111111111111';
    const orgBId = '99990003-2222-4222-8222-222222222222';
    const teacherAId = '99990003-3333-4333-8333-111111111111';
    const teacherBId = '99990003-4444-4444-8444-222222222222';
    const groupAId = '99990003-5555-4555-8555-111111111111';
    const groupBId = '99990003-6666-4666-8666-222222222222';
    const studentIds = [
      '99990003-7777-4777-8777-111111111101',
      '99990003-7777-4777-8777-111111111102',
      '99990003-7777-4777-8777-111111111103',
    ] as const;
    const studentBId = '99990003-7777-4777-8777-222222222201';
    const targetAssignmentId = '99990003-8888-4888-8888-111111111100';

    async function cleanup(client: PrismaService): Promise<void> {
      await TenantContext.runBypass(async () => {
        for (const orgId of [orgAId, orgBId]) {
          await client.review.deleteMany({ where: { organization_id: orgId } });
          await client.mediaAsset.deleteMany({ where: { organization_id: orgId } });
          await client.progressEvent.deleteMany({ where: { organization_id: orgId } });
          await client.attempt.updateMany({
            where: { organization_id: orgId },
            data: { previous_attempt_id: null },
          });
          await client.attempt.deleteMany({ where: { organization_id: orgId } });
          await client.assignment.deleteMany({ where: { organization_id: orgId } });
          await client.speakingDetail.deleteMany({ where: { organization_id: orgId } });
          await client.activity.deleteMany({ where: { organization_id: orgId } });
          await client.groupMembership.deleteMany({ where: { organization_id: orgId } });
          await client.group.deleteMany({ where: { organization_id: orgId } });
          await client.student.deleteMany({ where: { organization_id: orgId } });
          await client.user.deleteMany({ where: { organization_id: orgId } });
          await client.featureFlag.deleteMany({ where: { organization_id: orgId } });
          await client.organization.deleteMany({ where: { id: orgId } });
        }
      });
    }

    beforeAll(async () => {
      prisma = new PrismaService();
      await prisma.$connect();

      const configService = new ConfigService({
        WEB_BASE_URL: 'http://localhost:3000',
      });
      reviewsService = new ReviewsService(
        prisma,
        new FeatureFlagsService(prisma),
        new GamificationService(prisma),
        new MailService(configService),
        configService,
      );

      await cleanup(prisma);

      await TenantContext.runBypass(async () => {
        await prisma.organization.createMany({
          data: [
            { id: orgAId, name: 'S01-02 Org A', slug: 's0102-org-a' },
            { id: orgBId, name: 'S01-02 Org B', slug: 's0102-org-b' },
          ],
        });

        await prisma.user.createMany({
          data: [
            {
              id: teacherAId,
              organization_id: orgAId,
              email: 'teacher-s0102-a@example.test',
              name: 'Profesora A',
              password_hash: 'hash',
              role: Role.teacher,
            },
            {
              id: teacherBId,
              organization_id: orgBId,
              email: 'teacher-s0102-b@example.test',
              name: 'Profesora B',
              password_hash: 'hash',
              role: Role.teacher,
            },
          ],
        });

        await prisma.group.createMany({
          data: [
            { id: groupAId, organization_id: orgAId, name: 'Grupo S01-02 A' },
            { id: groupBId, organization_id: orgBId, name: 'Grupo S01-02 B' },
          ],
        });

        // 3 students in Org A
        for (let i = 0; i < studentIds.length; i += 1) {
          const userId = `99990003-9999-4999-8999-11111111110${i + 1}`;
          await prisma.user.create({
            data: {
              id: userId,
              organization_id: orgAId,
              email: `stu-s0102-${i + 1}@example.test`,
              name: `Estudiante ${i + 1}`,
              password_hash: 'hash',
              role: Role.student,
            },
          });
          await prisma.student.create({
            data: {
              id: studentIds[i]!,
              organization_id: orgAId,
              user_id: userId,
              birth_date: new Date('2015-05-01'),
              age_segment: AgeSegment.kids,
              level: Level.A2,
              approval_status: ApprovalStatus.approved,
            },
          });
          await prisma.groupMembership.create({
            data: {
              organization_id: orgAId,
              group_id: groupAId,
              student_id: studentIds[i]!,
            },
          });
        }

        // 1 student in Org B for multi-tenant isolation verification
        const userBId = '99990003-9999-4999-8999-222222222201';
        await prisma.user.create({
          data: {
            id: userBId,
            organization_id: orgBId,
            email: 'stu-s0102-b@example.test',
            name: 'Estudiante Ajeno B',
            password_hash: 'hash',
            role: Role.student,
          },
        });
        await prisma.student.create({
          data: {
            id: studentBId,
            organization_id: orgBId,
            user_id: userBId,
            birth_date: new Date('2015-05-01'),
            age_segment: AgeSegment.kids,
            level: Level.A2,
            approval_status: ApprovalStatus.approved,
          },
        });
        await prisma.groupMembership.create({
          data: {
            organization_id: orgBId,
            group_id: groupBId,
            student_id: studentBId,
          },
        });
      });
    }, 30_000);

    afterAll(async () => {
      await cleanup(prisma);
      await prisma.$disconnect();
    }, 30_000);

    async function seedReviewsScenario(params: {
      totalOrgAReviews: number;
      status: AttemptStatus;
    }): Promise<void> {
      const { totalOrgAReviews, status } = params;
      await TenantContext.runBypass(async () => {
        await prisma.attempt.updateMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
          data: { previous_attempt_id: null },
        });
        await prisma.attempt.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });
        await prisma.assignment.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });
        await prisma.speakingDetail.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });
        await prisma.activity.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });

        // Target activity + assignment in Org A
        const targetActId = randomUUID();
        await prisma.activity.create({
          data: {
            id: targetActId,
            organization_id: orgAId,
            type: ActivityType.speaking,
            level: Level.A2,
            title: 'Target Speaking S01-02',
            status: ActivityStatus.published,
            created_by: teacherAId,
          },
        });
        await prisma.assignment.create({
          data: {
            id: targetAssignmentId,
            organization_id: orgAId,
            activity_id: targetActId,
            group_id: groupAId,
            opens_at: new Date('2026-11-01T13:00:00Z'),
            due_at: new Date('2026-12-30T23:00:00Z'),
          },
        });

        // Filler assignments in Org A (distributed across multiple assignments of the same group)
        const fillerCount = totalOrgAReviews - 3;
        const fillerAssignmentsNeeded = Math.ceil(fillerCount / 3);
        const fillerAssignmentIds: string[] = [];
        for (let i = 0; i < fillerAssignmentsNeeded; i += 1) {
          const actId = randomUUID();
          const asgId = randomUUID();
          await prisma.activity.create({
            data: {
              id: actId,
              organization_id: orgAId,
              type: ActivityType.speaking,
              level: Level.A2,
              title: `Filler Activity ${i}`,
              status: ActivityStatus.published,
              created_by: teacherAId,
            },
          });
          await prisma.assignment.create({
            data: {
              id: asgId,
              organization_id: orgAId,
              activity_id: actId,
              group_id: groupAId,
              opens_at: new Date('2026-11-01T13:00:00Z'),
              due_at: new Date('2026-12-30T23:00:00Z'),
            },
          });
          fillerAssignmentIds.push(asgId);
        }

        // Timestamps: place Student 2's delivery at the very end of the sort order (page 2 when > 100),
        // and deliberately tie filler timestamps to verify deterministic tie-breaking by id ASC.
        const isPending = status === AttemptStatus.pending_review;
        const earliestTs = new Date('2026-11-10T10:00:00Z');
        const tiedFillerTs = new Date('2026-11-15T12:00:00Z');
        const latestTs = new Date('2026-11-20T18:00:00Z');

        const firstPageTs = isPending ? earliestTs : latestTs;
        const lastPageTs = isPending ? latestTs : earliestTs;

        // Student 1: two attempts in targetAssignmentId
        const s1Att1Id = randomUUID();
        await prisma.attempt.create({
          data: {
            id: s1Att1Id,
            organization_id: orgAId,
            assignment_id: targetAssignmentId,
            student_id: studentIds[0],
            attempt_number: 1,
            status,
            score: isPending ? null : new Prisma.Decimal(3.4),
            finished_at: firstPageTs,
            graded_at: isPending ? null : firstPageTs,
          },
        });
        await prisma.attempt.create({
          data: {
            id: randomUUID(),
            organization_id: orgAId,
            assignment_id: targetAssignmentId,
            student_id: studentIds[0],
            attempt_number: 2,
            previous_attempt_id: s1Att1Id,
            status,
            score: isPending ? null : new Prisma.Decimal(4.7),
            finished_at: firstPageTs,
            graded_at: isPending ? null : firstPageTs,
          },
        });

        // Student 2: one attempt placed at the very end (page 2 when total > 100)
        await prisma.attempt.create({
          data: {
            id: randomUUID(),
            organization_id: orgAId,
            assignment_id: targetAssignmentId,
            student_id: studentIds[1],
            attempt_number: 1,
            status,
            score: isPending ? null : new Prisma.Decimal(4.3),
            finished_at: lastPageTs,
            graded_at: isPending ? null : lastPageTs,
          },
        });

        // Filler attempts across multiple assignments of the same group with tied timestamps
        const fillerRows: Prisma.AttemptCreateManyInput[] = [];
        for (let i = 0; i < fillerCount; i += 1) {
          const asgId = fillerAssignmentIds[Math.floor(i / 3)]!;
          const stuId = studentIds[i % 3]!;
          fillerRows.push({
            id: randomUUID(),
            organization_id: orgAId,
            assignment_id: asgId,
            student_id: stuId,
            attempt_number: 1,
            status,
            score: isPending ? null : new Prisma.Decimal(4.0),
            finished_at: tiedFillerTs,
            graded_at: isPending ? null : tiedFillerTs,
          });
        }
        await prisma.attempt.createMany({ data: fillerRows });

        // Extra attempts in Org B that MUST NEVER leak into Org A results
        const actBId = randomUUID();
        const asgBId = randomUUID();
        await prisma.activity.create({
          data: {
            id: actBId,
            organization_id: orgBId,
            type: ActivityType.speaking,
            level: Level.A2,
            title: 'Org B Speaking',
            status: ActivityStatus.published,
            created_by: teacherBId,
          },
        });
        await prisma.assignment.create({
          data: {
            id: asgBId,
            organization_id: orgBId,
            activity_id: actBId,
            group_id: groupBId,
            opens_at: new Date('2026-11-01T13:00:00Z'),
            due_at: new Date('2026-12-30T23:00:00Z'),
          },
        });
        await prisma.attempt.create({
          data: {
            id: randomUUID(),
            organization_id: orgBId,
            assignment_id: asgBId,
            student_id: studentBId,
            attempt_number: 1,
            status,
            score: isPending ? null : new Prisma.Decimal(5.0),
            finished_at: tiedFillerTs,
            graded_at: isPending ? null : tiedFillerTs,
          },
        });
      });
    }

    async function collectAllPages(
      orgId: string,
      groupId: string,
      status: AttemptStatus,
    ) {
      const allItems = [];
      let offset = 0;
      let reportedTotal = 0;
      let pagesFetched = 0;

      while (true) {
        const res =
          status === AttemptStatus.pending_review
            ? await reviewsService.getQueue(orgId, { groupId, offset, limit: 100 })
            : await reviewsService.getGraded(orgId, { groupId, offset, limit: 100 });
        pagesFetched += 1;
        reportedTotal = res.total;
        allItems.push(...res.items);
        if (res.items.length === 0 || offset + res.items.length >= res.total) {
          break;
        }
        offset += res.items.length;
      }

      return { allItems, reportedTotal, pagesFetched };
    }

    for (const totalSize of [99, 100, 105] as const) {
      for (const status of [AttemptStatus.graded, AttemptStatus.pending_review] as const) {
        it(`recorre sin duplicados ni omisiones ${totalSize} revisiones (${status}), conserva último intento y aísla por organización`, async () => {
          await seedReviewsScenario({ totalOrgAReviews: totalSize, status });

          const { allItems, reportedTotal, pagesFetched } = await TenantContext.run(
            { organizationId: orgAId },
            () => collectAllPages(orgAId, groupAId, status),
          );

          // Recuento independiente directo en PostgreSQL
          const independentDbCount = await TenantContext.runBypass(() =>
            prisma.attempt.count({
              where: {
                organization_id: orgAId,
                status,
                assignment: { group_id: groupAId },
              },
            }),
          );

          expect(independentDbCount).toBe(totalSize);
          expect(reportedTotal).toBe(totalSize);
          expect(allItems).toHaveLength(totalSize);
          expect(pagesFetched).toBe(totalSize > 100 ? 2 : 1);

          // Cero duplicados a través de páginas (incluso con timestamps empatados)
          const uniqueAttemptIds = new Set(allItems.map((i) => i.attempt.attemptId));
          expect(uniqueAttemptIds.size).toBe(totalSize);

          // Aislamiento estricto por organización: ningún alumno de Org B aparece
          expect(allItems.some((i) => i.student.id === studentBId)).toBe(false);

          // Recuento de cumplimiento sobre la asignación objetivo: 2/3 (67 %) con último intento de stu-1
          const targetItems = allItems.filter((i) => i.assignment.id === targetAssignmentId);
          expect(targetItems).toHaveLength(3); // 2 intentos de stu-1 + 1 intento de stu-2 (en pág. 2 si >100)

          const latestByStudent = new Map<string, (typeof targetItems)[number]>();
          for (const item of targetItems) {
            const existing = latestByStudent.get(item.student.id);
            if (!existing || item.attempt.attemptNumber > existing.attempt.attemptNumber) {
              latestByStudent.set(item.student.id, item);
            }
          }

          expect(latestByStudent.size).toBe(2);
          expect(latestByStudent.get(studentIds[0])?.attempt.attemptNumber).toBe(2);
          expect(latestByStudent.get(studentIds[1])?.attempt.attemptNumber).toBe(1);
          expect(Math.round((latestByStudent.size / studentIds.length) * 100)).toBe(67);

          // Org B no puede consultar el grupo de Org A
          const crossTenant = await TenantContext.run(
            { organizationId: orgBId },
            () => collectAllPages(orgBId, groupAId, status),
          );
          expect(crossTenant.reportedTotal).toBe(0);
          expect(crossTenant.allItems).toHaveLength(0);
        }, 30_000);
      }
    }
  },
);
