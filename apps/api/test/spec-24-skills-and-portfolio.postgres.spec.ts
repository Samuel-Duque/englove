import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  GameMechanic,
  Level,
  MediaAssetStatus,
  Role,
  SkillTag,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { ActivitiesService } from '../src/activities/activities.service';
import { StudentStatsService } from '../src/stats/student-stats.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { MediaService } from '../src/media/media.service';
import { PortfolioService } from '../src/media/portfolio.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { executeStudentDeleteCascade } from '../src/students/student-cascade.helper';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { isS3NotFoundError } from '../src/media/media-storage.helper';

const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

describeIfPostgres('SPEC-24 (PostgreSQL 18 + MinIO reales): habilidades y portafolio de voz', () => {
  const prisma = new PrismaService();
  const r2Endpoint = process.env.R2_ENDPOINT || 'http://127.0.0.1:9000';
  const r2Bucket = process.env.R2_BUCKET_NAME || 'upward-english-dev';
  const r2AccessKey = process.env.R2_ACCESS_KEY_ID || 'minioadmin';
  const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY || 'minioadmin';

  const s3 = new S3Client({
    endpoint: r2Endpoint,
    region: 'auto',
    credentials: { accessKeyId: r2AccessKey, secretAccessKey: r2SecretKey },
    forcePathStyle: true,
  });

  const config = new ConfigService({
    R2_ENDPOINT: r2Endpoint,
    R2_BUCKET_NAME: r2Bucket,
    R2_ACCESS_KEY_ID: r2AccessKey,
    R2_SECRET_ACCESS_KEY: r2SecretKey,
    JWT_SECRET: 'spec24-postgres-test-secret-value-at-least-32-chars',
    WEB_BASE_URL: 'http://localhost:3000',
  });

  let activitiesService: ActivitiesService;
  let studentStatsService: StudentStatsService;
  let mediaService: MediaService;
  let portfolioService: PortfolioService;
  let reviewsService: ReviewsService;
  let maintenanceService: MaintenanceService;

  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const teacherId = randomUUID();
  const otherTeacherId = randomUUID();
  const groupId = randomUUID();
  const userAId = randomUUID();
  const userBId = randomUUID();
  const userDelId = randomUUID();
  const studentAId = randomUUID();
  const studentBId = randomUUID();
  const studentDelId = randomUUID();

  const speakingMediaIds: string[] = [];
  const speakingAttemptIds: string[] = [];
  const uploadedKeys: string[] = [];

  async function putObject(key: string): Promise<void> {
    await s3.send(
      new PutObjectCommand({
        Bucket: r2Bucket,
        Key: key,
        ContentType: 'audio/mp4',
        Body: Buffer.from('spec24-audio-content'),
      }),
    );
    uploadedKeys.push(key);
  }

  async function objectExists(key: string): Promise<boolean> {
    try {
      await s3.send(new HeadObjectCommand({ Bucket: r2Bucket, Key: key }));
      return true;
    } catch (err: unknown) {
      if (isS3NotFoundError(err)) return false;
      throw err;
    }
  }

  beforeAll(async () => {
    await prisma.$connect();
    const featureFlags = new FeatureFlagsService(prisma);
    const gamification = new GamificationService(prisma);
    mediaService = new MediaService(prisma, config);
    portfolioService = new PortfolioService(prisma, mediaService);
    activitiesService = new ActivitiesService(prisma);
    studentStatsService = new StudentStatsService(prisma, gamification, featureFlags);
    reviewsService = new ReviewsService(
      prisma,
      featureFlags,
      gamification,
      { sendReviewNotificationEmail: async () => undefined } as unknown as ConstructorParameters<
        typeof ReviewsService
      >[3],
      config,
    );
    maintenanceService = new MaintenanceService(
      prisma,
      gamification,
      mediaService,
      featureFlags,
      {} as ConstructorParameters<typeof MaintenanceService>[4],
      {} as ConstructorParameters<typeof MaintenanceService>[5],
    );

    const passwordHash = await argon2.hash('Spec24TestPass!123');
    await TenantContext.runBypass(async () => {
      await prisma.organization.createMany({
        data: [
          { id: orgId, name: 'Spec24 Org', slug: `spec24-${orgId.slice(0, 8)}` },
          { id: otherOrgId, name: 'Spec24 Other', slug: `spec24o-${otherOrgId.slice(0, 8)}` },
        ],
      });
      await prisma.featureFlag.createMany({
        data: [
          {
            organization_id: orgId,
            key: 'games',
            enabled: true,
            config: {
              passing_score: 3.0,
              retention_days: 30,
              pending_upload_ttl_days: 7,
              ungraded_reminder_days: 3,
            },
          },
          {
            organization_id: orgId,
            key: 'extra_content',
            enabled: false,
            config: {},
          },
          {
            organization_id: otherOrgId,
            key: 'games',
            enabled: true,
            config: {
              passing_score: 3.0,
              retention_days: 30,
              pending_upload_ttl_days: 7,
              ungraded_reminder_days: 3,
            },
          },
          {
            organization_id: otherOrgId,
            key: 'extra_content',
            enabled: false,
            config: {},
          },
        ],
      });
      await prisma.user.createMany({
        data: [
          {
            id: teacherId,
            organization_id: orgId,
            name: 'Profe Spec24',
            email: `t-${orgId.slice(0, 8)}@spec24.test`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
          {
            id: otherTeacherId,
            organization_id: otherOrgId,
            name: 'Other Teacher',
            email: `ot-${otherOrgId.slice(0, 8)}@spec24.test`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
          {
            id: userAId,
            organization_id: orgId,
            name: 'Alumno A',
            email: `a-${orgId.slice(0, 8)}@spec24.test`,
            password_hash: passwordHash,
            role: Role.student,
          },
          {
            id: userBId,
            organization_id: orgId,
            name: 'Alumno B',
            email: `b-${orgId.slice(0, 8)}@spec24.test`,
            password_hash: passwordHash,
            role: Role.student,
          },
          {
            id: userDelId,
            organization_id: orgId,
            name: 'Alumno Baja',
            email: `d-${orgId.slice(0, 8)}@spec24.test`,
            password_hash: passwordHash,
            role: Role.student,
          },
        ],
      });
      await prisma.student.createMany({
        data: [
          {
            id: studentAId,
            organization_id: orgId,
            user_id: userAId,
            birth_date: new Date('2016-05-10'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
          {
            id: studentBId,
            organization_id: orgId,
            user_id: userBId,
            birth_date: new Date('2015-03-10'),
            age_segment: AgeSegment.teens,
            level: Level.A2,
            approval_status: ApprovalStatus.approved,
          },
          {
            id: studentDelId,
            organization_id: orgId,
            user_id: userDelId,
            birth_date: new Date('2016-01-10'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
        ],
      });
      await prisma.group.create({
        data: { id: groupId, organization_id: orgId, name: 'Kids A1 Spec24' },
      });
      await prisma.groupMembership.createMany({
        data: [
          { organization_id: orgId, group_id: groupId, student_id: studentAId },
          { organization_id: orgId, group_id: groupId, student_id: studentBId },
        ],
      });
    });
  });

  afterAll(async () => {
    for (const key of uploadedKeys) {
      await mediaService.deleteFile(key).catch(() => undefined);
    }
    await TenantContext.runBypass(async () => {
      await prisma.scheduledJobRun.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.mediaAsset.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.review.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.attempt.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.assignment.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.fillBlankDetail.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.openQuestionDetail.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.speakingDetail.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.listeningDetail.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.gameDetail.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.activity.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.groupMembership.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.group.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.student.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.user.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.featureFlag.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.organization.deleteMany({
        where: { id: { in: [orgId, otherOrgId] } },
      });
    });
    await prisma.$disconnect();
  });

  it('SPEC-24 RF-2: ActivitiesService persiste, filtra, valida y hereda skillTags en duplicate y convert-mechanic', async () => {
    await TenantContext.run({ organizationId: orgId }, async () => {
      const l1 = randomUUID();
      const l2 = randomUUID();
      const r1 = randomUUID();
      const r2 = randomUUID();
      const created = await activitiesService.createActivity(orgId, teacherId, {
        title: 'Daily Match Game',
        type: ActivityType.game,
        level: Level.A1,
        skillTags: [SkillTag.vocabulary, SkillTag.reading],
        config: {
          mechanic: GameMechanic.match,
          instructions: 'Match the words with their translations.',
          settings: {
            left: [
              { id: l1, text: 'dog' },
              { id: l2, text: 'cat' },
            ],
            right: [
              { id: r1, text: 'perro' },
              { id: r2, text: 'gato' },
            ],
          },
        },
        answerKey: {
          solution: {
            pairs: {
              [l1]: r1,
              [l2]: r2,
            },
          },
        },
      });
      expect(created.skillTags).toEqual([SkillTag.vocabulary, SkillTag.reading]);

      const filtered = await activitiesService.listActivities(orgId, {
        skillTag: SkillTag.vocabulary,
      });
      expect(filtered.items.some((i) => i.id === created.id)).toBe(true);

      const duplicated = await activitiesService.duplicateActivity(orgId, teacherId, created.id);
      expect(duplicated.skillTags).toEqual([SkillTag.vocabulary, SkillTag.reading]);

      const converted = await activitiesService.convertGameMechanic(
        orgId,
        teacherId,
        created.id,
        { targetMechanic: GameMechanic.memory },
      );
      expect(converted.activity.skillTags).toEqual([SkillTag.vocabulary, SkillTag.reading]);

      await expect(
        activitiesService.createActivity(orgId, teacherId, {
          title: 'Too many skills',
          type: ActivityType.open_question,
          level: Level.A1,
          skillTags: [
            SkillTag.listening,
            SkillTag.speaking,
            SkillTag.reading,
            SkillTag.writing,
          ],
          config: { prompt: 'Tell me about your pet.' },
        }),
      ).rejects.toMatchObject({ status: 400 });
    });

    await TenantContext.run({ organizationId: otherOrgId }, async () => {
      const listOther = await activitiesService.listActivities(otherOrgId, {
        skillTag: SkillTag.vocabulary,
      });
      expect(listOther.items).toHaveLength(0);
    });
  });

  it('SPEC-24 RF-3: skillMastery[] agrega 6 habilidades excluyendo game e infiere speaking/listening en vacíos (<500 ms)', async () => {
    await TenantContext.run({ organizationId: orgId }, async () => {
      const now = new Date();
      const opensAt = new Date(now.getTime() - 7 * 86_400_000);
      const dueAt = new Date(now.getTime() + 7 * 86_400_000);

      // 1. Speaking sin skill_tags -> infiere ['speaking']
      const spkAct = await prisma.activity.create({
        data: {
          organization_id: orgId,
          created_by: teacherId,
          title: 'Speaking Inferred',
          type: ActivityType.speaking,
          level: Level.A1,
          status: ActivityStatus.published,
          skill_tags: [],
        },
      });
      const spkAsg = await prisma.assignment.create({
        data: { organization_id: orgId, activity_id: spkAct.id, group_id: groupId, opens_at: opensAt, due_at: dueAt },
      });
      await prisma.attempt.create({
        data: {
          organization_id: orgId,
          assignment_id: spkAsg.id,
          student_id: studentAId,
          attempt_number: 1,
          status: AttemptStatus.graded,
          score: 4.0,
          graded_at: now,
          finished_at: now,
        },
      });

      // 2. Open question con ['writing', 'grammar'] -> aporta a ambas
      const oqAct = await prisma.activity.create({
        data: {
          organization_id: orgId,
          created_by: teacherId,
          title: 'Writing Tagged',
          type: ActivityType.open_question,
          level: Level.A1,
          status: ActivityStatus.published,
          skill_tags: [SkillTag.writing, SkillTag.grammar],
        },
      });
      const oqAsg = await prisma.assignment.create({
        data: { organization_id: orgId, activity_id: oqAct.id, group_id: groupId, opens_at: opensAt, due_at: dueAt },
      });
      await prisma.attempt.create({
        data: {
          organization_id: orgId,
          assignment_id: oqAsg.id,
          student_id: studentAId,
          attempt_number: 1,
          status: AttemptStatus.graded,
          score: 5.0,
          graded_at: now,
          finished_at: now,
        },
      });

      // 3. Game etiquetado con ['vocabulary'] -> excluido estrictamente (Decisión 137)
      const gameAct = await prisma.activity.create({
        data: {
          organization_id: orgId,
          created_by: teacherId,
          title: 'Game Excluded',
          type: ActivityType.game,
          level: Level.A1,
          status: ActivityStatus.published,
          skill_tags: [SkillTag.vocabulary],
        },
      });
      await prisma.attempt.create({
        data: {
          organization_id: orgId,
          activity_id: gameAct.id,
          student_id: studentAId,
          attempt_number: 1,
          status: AttemptStatus.graded,
          score: 5.0,
          graded_at: now,
          finished_at: now,
        },
      });

      const t0 = performance.now();
      const stats = await studentStatsService.getStudentStats(orgId, studentAId, {});
      const elapsedMs = performance.now() - t0;

      expect(elapsedMs).toBeLessThan(500);
      expect(stats.skillMastery).toHaveLength(6);
      expect(stats.skillMastery.map((s) => s.skill)).toEqual([
        SkillTag.listening,
        SkillTag.speaking,
        SkillTag.reading,
        SkillTag.writing,
        SkillTag.vocabulary,
        SkillTag.grammar,
      ]);

      const bySkill = new Map(stats.skillMastery.map((s) => [s.skill, s]));
      expect(bySkill.get(SkillTag.speaking)).toMatchObject({ gradedCount: 1, averageScore: 4.0, passedCount: 1 });
      expect(bySkill.get(SkillTag.writing)).toMatchObject({ gradedCount: 1, averageScore: 5.0 });
      expect(bySkill.get(SkillTag.grammar)).toMatchObject({ gradedCount: 1, averageScore: 5.0 });
      expect(bySkill.get(SkillTag.vocabulary)).toMatchObject({ gradedCount: 0, averageScore: null });
    });
  });

  it('SPEC-24 RF-4, RF-5 y RF-6: tope atómico 5, gracia 7d, anti-IDOR, exclusión en retención y borrado físico en DELETE /students/:id', async () => {
    await TenantContext.run({ organizationId: orgId }, async () => {
      const now = new Date();
      const opensAt = new Date(now.getTime() - 10 * 86_400_000);
      const dueAt = new Date(now.getTime() + 10 * 86_400_000);

      for (let i = 0; i < 6; i++) {
        const act = await prisma.activity.create({
          data: {
            organization_id: orgId,
            created_by: teacherId,
            title: `Speaking Portfolio #${i + 1}`,
            type: ActivityType.speaking,
            level: Level.A1,
            status: ActivityStatus.published,
          },
        });
        const asg = await prisma.assignment.create({
          data: { organization_id: orgId, activity_id: act.id, group_id: groupId, opens_at: opensAt, due_at: dueAt },
        });
        const att = await prisma.attempt.create({
          data: {
            organization_id: orgId,
            assignment_id: asg.id,
            student_id: studentAId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 4.5,
            graded_at: now,
            finished_at: new Date(now.getTime() - (6 - i) * 86_400_000),
          },
        });
        const mediaId = randomUUID();
        const key = `${orgId}/${studentAId}/${att.id}/${mediaId}.mp4`;
        await putObject(key);
        await prisma.mediaAsset.create({
          data: {
            id: mediaId,
            organization_id: orgId,
            attempt_id: att.id,
            student_id: studentAId,
            key,
            converted_key: key,
            mime_type: 'audio/mp4',
            duration_seconds: 12,
            size_bytes: BigInt(1024),
            status: MediaAssetStatus.ready,
            retention_until: new Date(now.getTime() - 2 * 86_400_000), // ya vencida
          },
        });
        speakingAttemptIds.push(att.id);
        speakingMediaIds.push(mediaId);
      }

      // Destacar 4 primeros
      for (let i = 0; i < 4; i++) {
        const res = await portfolioService.togglePortfolioHighlight(orgId, speakingMediaIds[i]!, {
          highlighted: true,
          note: `Nota ${i + 1}`,
        });
        expect(res.isPortfolioHighlight).toBe(true);
      }

      // Concurrencia atómica en el 5.º cupo: 2 peticiones simultáneas -> 1 éxito + 1 409 PORTFOLIO_LIMIT_REACHED
      const concurrent = await Promise.allSettled([
        portfolioService.togglePortfolioHighlight(orgId, speakingMediaIds[4]!, { highlighted: true, note: 'Fifth A' }),
        portfolioService.togglePortfolioHighlight(orgId, speakingMediaIds[5]!, { highlighted: true, note: 'Fifth B' }),
      ]);
      const fulfilled = concurrent.filter((r) => r.status === 'fulfilled');
      const rejected = concurrent.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const winnerMediaId = fulfilled[0]!.status === 'fulfilled' ? fulfilled[0]!.value.mediaId : '';
      const winnerPinnedAt =
        fulfilled[0]!.status === 'fulfilled' ? fulfilled[0]!.value.portfolioPinnedAt : null;

      // Actualizar nota preservando portfolio_pinned_at
      const updatedNote = await portfolioService.togglePortfolioHighlight(orgId, winnerMediaId, {
        highlighted: true,
        note: 'Nota actualizada',
      });
      expect(updatedNote.portfolioPinnedAt).toBe(winnerPinnedAt);
      expect(updatedNote.portfolioNote).toBe('Nota actualizada');

      // ReviewsService expone studentPortfolioCount
      const reviewDetail = await reviewsService.getReviewDetail(orgId, speakingAttemptIds[0]!);
      expect(reviewDetail.studentPortfolioCount).toBe(5);
      expect(reviewDetail.mediaAsset?.isPortfolioHighlight).toBe(true);

      // Cron audio_retention NO purga audios con is_portfolio_highlight = true aunque retention_until haya vencido
      await maintenanceService.runAudioRetention(`spec24-keep-${randomUUID().slice(0, 6)}`, now);
      const stillReady = await prisma.mediaAsset.findFirst({
        where: { id: speakingMediaIds[0]!, organization_id: orgId },
      });
      expect(stillReady?.status).toBe(MediaAssetStatus.ready);
      expect(await objectExists(stillReady!.key)).toBe(true);

      // Alumno A ve su portafolio cronológico y firma URL inline 300 s
      const ownPortfolio = await portfolioService.getStudentOwnPortfolio(orgId, studentAId);
      expect(ownPortfolio.count).toBe(5);
      const signed = await portfolioService.getStudentPortfolioAudioUrl(orgId, studentAId, speakingMediaIds[0]!);
      expect(signed.expiresIn).toBe(300);
      expect(signed.url).toContain('response-content-disposition=inline');

      // Anti-IDOR: alumno B recibe 404 al intentar leer audio de alumno A
      await expect(
        portfolioService.getStudentPortfolioAudioUrl(orgId, studentBId, speakingMediaIds[0]!),
      ).rejects.toMatchObject({ status: 404 });

      // Desmarcar audio vencido aplica gracia de 7 días
      const unpinned = await portfolioService.togglePortfolioHighlight(orgId, speakingMediaIds[0]!, {
        highlighted: false,
      });
      expect(unpinned.isPortfolioHighlight).toBe(false);
      expect(unpinned.gracePeriodApplied).toBe(true);
      expect(new Date(unpinned.retentionUntil!).getTime()).toBeGreaterThan(
        now.getTime() + 6 * 86_400_000,
      );

      // Tras vencer la gracia de 7 días, runAudioRetention SÍ lo purga
      await maintenanceService.runAudioRetention(
        `spec24-purge-${randomUUID().slice(0, 6)}`,
        new Date(now.getTime() + 8 * 86_400_000),
      );
      const purged = await prisma.mediaAsset.findFirst({
        where: { id: speakingMediaIds[0]!, organization_id: orgId },
      });
      expect(purged?.status).toBe(MediaAssetStatus.deleted);

      // DELETE /students/:id borra físicamente de R2 audios destacados en portafolio
      const delAct = await prisma.activity.create({
        data: {
          organization_id: orgId,
          created_by: teacherId,
          title: 'Speaking Delete Cascade',
          type: ActivityType.speaking,
          level: Level.A1,
          status: ActivityStatus.published,
        },
      });
      const delAsg = await prisma.assignment.create({
        data: { organization_id: orgId, activity_id: delAct.id, group_id: groupId, opens_at: opensAt, due_at: dueAt },
      });
      const delAtt = await prisma.attempt.create({
        data: {
          organization_id: orgId,
          assignment_id: delAsg.id,
          student_id: studentDelId,
          attempt_number: 1,
          status: AttemptStatus.graded,
          score: 4.0,
          graded_at: now,
          finished_at: now,
        },
      });
      const delMediaId = randomUUID();
      const delKey = `${orgId}/${studentDelId}/${delAtt.id}/${delMediaId}.mp4`;
      await putObject(delKey);
      await prisma.mediaAsset.create({
        data: {
          id: delMediaId,
          organization_id: orgId,
          attempt_id: delAtt.id,
          student_id: studentDelId,
          key: delKey,
          converted_key: delKey,
          mime_type: 'audio/mp4',
          duration_seconds: 10,
          size_bytes: BigInt(1024),
          status: MediaAssetStatus.ready,
          is_portfolio_highlight: true,
          portfolio_pinned_at: now,
        },
      });
      await executeStudentDeleteCascade({
        prisma,
        mediaService,
        logger: new Logger('Spec24Test'),
        organizationId: orgId,
        studentId: studentDelId,
      });
      expect(await objectExists(delKey)).toBe(false);
    });
  });
});
