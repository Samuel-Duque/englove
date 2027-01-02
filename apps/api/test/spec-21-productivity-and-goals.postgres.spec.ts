import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  GameMechanic,
  Level,
  MediaAssetStatus,
  ProgressEventType,
  Role,
  extractGameImageAssetIds,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { ActivityMediaService } from '../src/media/activity-media.service';
import { ActivitiesService } from '../src/activities/activities.service';
import { ActivitiesController } from '../src/activities/activities.controller';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { FeatureFlagsController } from '../src/feature-flags/feature-flags.controller';
import { UpdateWeeklyGoalDto } from '../src/feature-flags/dto/update-weekly-goal.dto';
import { GamificationService } from '../src/gamification/gamification.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { StudentAssignmentsQueryService } from '../src/attempts/student-assignments-query.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { RolesGuard } from '../src/common/guards/roles.guard';

function buildMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 2;
  buf.write('IEND', 29, 'ascii');
  return buf;
}

describe.skipIf(!isPostgresAvailable)(
  'SPEC-21 RF-2 y RF-3: Conversión de microjuegos (PG18 + MinIO) y meta semanal suave',
  () => {
    const minioEndpoint = process.env.R2_ENDPOINT || 'http://127.0.0.1:9000';
    const bucketName = process.env.R2_BUCKET_NAME || 'upward-english-dev';
    const accessKeyId = process.env.R2_ACCESS_KEY_ID || 'minioadmin';
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || 'minioadmin';

    let minioLive = false;
    let s3Client: S3Client;
    let prisma: PrismaService;
    let activityMediaService: ActivityMediaService;
    let activitiesService: ActivitiesService;
    let featureFlagsService: FeatureFlagsService;
    let gamificationService: GamificationService;
    let studentQueryService: StudentAssignmentsQueryService;

    let orgAId: string;
    let orgBId: string;
    let teacherAId: string;
    let teacherBId: string;
    let studentAUserId: string;
    let studentAId: string;
    let activeUnitId: string;
    let archivedUnitId: string;

    const keysToCleanup: string[] = [];

    beforeAll(async () => {
      try {
        const res = await fetch(`${minioEndpoint.replace(/\/$/, '')}/minio/health/live`);
        minioLive = res.ok;
      } catch {
        minioLive = false;
      }

      prisma = new PrismaService();
      await prisma.$connect();

      const configService = new ConfigService({
        APP_ENV: 'local',
        JWT_SECRET: 'spec21-test-jwt-secret-at-least-32-chars!',
        R2_ENDPOINT: minioEndpoint,
        R2_BUCKET_NAME: bucketName,
        R2_ACCESS_KEY_ID: accessKeyId,
        R2_SECRET_ACCESS_KEY: secretAccessKey,
        R2_ACCOUNT_ID: 'local',
      });

      s3Client = new S3Client({
        endpoint: minioEndpoint,
        region: 'auto',
        credentials: { accessKeyId, secretAccessKey },
        forcePathStyle: true,
      });

      activityMediaService = new ActivityMediaService(prisma, configService);
      activitiesService = new ActivitiesService(prisma, activityMediaService);
      featureFlagsService = new FeatureFlagsService(prisma);
      gamificationService = new GamificationService(prisma);
      studentQueryService = new StudentAssignmentsQueryService(
        prisma,
        new ScoringService(),
        gamificationService,
        featureFlagsService,
      );

      orgAId = randomUUID();
      orgBId = randomUUID();
      teacherAId = randomUUID();
      teacherBId = randomUUID();
      studentAUserId = randomUUID();
      studentAId = randomUUID();
      activeUnitId = randomUUID();
      archivedUnitId = randomUUID();

      const passwordHash = await argon2.hash('Spec21Pass!');

      await TenantContext.runBypass(async () => {
        await prisma.organization.createMany({
          data: [
            { id: orgAId, name: 'SPEC21 Org A', slug: `spec21-a-${orgAId.slice(0, 8)}` },
            { id: orgBId, name: 'SPEC21 Org B', slug: `spec21-b-${orgBId.slice(0, 8)}` },
          ],
        });

        await prisma.featureFlag.createMany({
          data: [
            {
              organization_id: orgAId,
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
              organization_id: orgAId,
              key: 'extra_content',
              enabled: false,
              config: {},
            },
            {
              organization_id: orgBId,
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
              organization_id: orgBId,
              key: 'extra_content',
              enabled: false,
              config: {},
            },
          ],
        });

        await prisma.user.createMany({
          data: [
            {
              id: teacherAId,
              organization_id: orgAId,
              email: `teacher-a-${orgAId}@spec21.local`,
              name: 'Teacher A',
              password_hash: passwordHash,
              role: Role.teacher,
            },
            {
              id: teacherBId,
              organization_id: orgBId,
              email: `teacher-b-${orgBId}@spec21.local`,
              name: 'Teacher B',
              password_hash: passwordHash,
              role: Role.teacher,
            },
            {
              id: studentAUserId,
              organization_id: orgAId,
              email: `student-a-${orgAId}@spec21.local`,
              name: 'Student A',
              password_hash: passwordHash,
              role: Role.student,
            },
          ],
        });

        await prisma.student.create({
          data: {
            id: studentAId,
            organization_id: orgAId,
            user_id: studentAUserId,
            birth_date: new Date('2017-06-01'),
            age_segment: AgeSegment.kids,
            approval_status: ApprovalStatus.approved,
            level: Level.A1,
          },
        });

        await prisma.unit.createMany({
          data: [
            {
              id: activeUnitId,
              organization_id: orgAId,
              level: Level.A1,
              title: 'Animals Active Unit',
              position: 0,
              created_by: teacherAId,
              archived_at: null,
            },
            {
              id: archivedUnitId,
              organization_id: orgAId,
              level: Level.A1,
              title: 'Archived Unit',
              position: 1,
              created_by: teacherAId,
              archived_at: new Date(),
            },
          ],
        });
      });
    });

    afterAll(async () => {
      if (minioLive && keysToCleanup.length > 0) {
        await activityMediaService.cleanupKeys(keysToCleanup);
      }
      if (prisma) {
        await TenantContext.runBypass(async () => {
          await prisma.progressEvent.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.activityMediaAsset.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.gameDetail.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.openQuestionDetail.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.activity.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.unit.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.student.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.featureFlag.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.user.deleteMany({
            where: { organization_id: { in: [orgAId, orgBId] } },
          });
          await prisma.organization.deleteMany({
            where: { id: { in: [orgAId, orgBId] } },
          });
        });
        await prisma.$disconnect();
      }
    });

    it('SPEC-21 RF-2: convierte match -> timed_choice heredando level/unit_id activo y clonando imagen real en MinIO con rollback', async () => {
      const l1 = randomUUID();
      const l2 = randomUUID();
      const l3 = randomUUID();
      const r1 = randomUUID();
      const r2 = randomUUID();
      const r3 = randomUUID();
      let imageAssetId: string | undefined;

      if (minioLive) {
        const assetId = randomUUID();
        const key = `org/${orgAId}/activity-images/${assetId}.png`;
        const png = buildMinimalPng(64, 64);
        await s3Client.send(
          new PutObjectCommand({
            Bucket: bucketName,
            Key: key,
            Body: png,
            ContentType: 'image/png',
          }),
        );
        keysToCleanup.push(key);
        await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
          await prisma.activityMediaAsset.create({
            data: {
              id: assetId,
              organization_id: orgAId,
              uploaded_by: teacherAId,
              activity_id: null,
              key,
              mime_type: 'image/png',
              size_bytes: BigInt(png.length),
              width: 64,
              height: 64,
              status: MediaAssetStatus.ready,
            },
          });
        });
        imageAssetId = assetId;
      }

      const createdSource = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        async () =>
          activitiesService.createActivity(orgAId, teacherAId, {
            title: 'Animals Match Source',
            type: ActivityType.game,
            level: Level.A1,
            unitId: activeUnitId,
            config: {
              mechanic: GameMechanic.match,
              instructions: 'Match each animal.',
              settings: {
                left: [
                  { id: l1, text: 'Dog', ...(imageAssetId ? { imageAssetId } : {}) },
                  { id: l2, text: 'Cat' },
                  { id: l3, text: 'Bird' },
                ],
                right: [
                  { id: r1, text: 'Perro' },
                  { id: r2, text: 'Gato' },
                  { id: r3, text: 'Pájaro' },
                ],
              },
            },
            answerKey: {
              solution: { pairs: { [l1]: r1, [l2]: r2, [l3]: r3 } },
            },
          }),
      );

      // Convert match -> timed_choice
      const converted = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        async () =>
          activitiesService.convertGameMechanic(orgAId, teacherAId, createdSource.id, {
            targetMechanic: GameMechanic.timed_choice,
            direction: 'forward',
            distractorsPerQuestion: 2,
          }),
      );

      expect(converted.activity.status).toBe(ActivityStatus.draft);
      expect(converted.activity.version).toBe(1);
      expect(converted.activity.parentId).toBeNull();
      expect(converted.activity.level).toBe(Level.A1);
      expect(converted.activity.unit?.id).toBe(activeUnitId);
      expect(converted.activity.mechanic).toBe(GameMechanic.timed_choice);
      expect(converted.warnings.some((w) => w.includes('distractores'))).toBe(true);

      if (minioLive && imageAssetId) {
        const clonedIds = extractGameImageAssetIds(converted.activity.config);
        expect(clonedIds.length).toBe(1);
        expect(clonedIds[0]).not.toBe(imageAssetId);
        const clonedAsset = await TenantContext.runBypass(() =>
          prisma.activityMediaAsset.findFirst({
            where: { id: clonedIds[0], organization_id: orgAId },
          }),
        );
        expect(clonedAsset).not.toBeNull();
        expect(clonedAsset?.activity_id).toBe(converted.activity.id);
        if (clonedAsset) {
          keysToCleanup.push(clonedAsset.key);
          const head = await s3Client.send(
            new HeadObjectCommand({ Bucket: bucketName, Key: clonedAsset.key }),
          );
          expect(head.ContentLength).toBeGreaterThan(0);
        }

        // Rollback test: if transaction throws after copy, cleanupKeys removes copied keys
        const cleanupSpy = vi.spyOn(activityMediaService, 'cleanupKeys');
        const txSpy = vi
          .spyOn(prisma, '$transaction')
          .mockRejectedValueOnce(new Error('Simulated DB failure'));
        await expect(
          TenantContext.run(
            { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
            () =>
              activitiesService.convertGameMechanic(orgAId, teacherAId, createdSource.id, {
                targetMechanic: GameMechanic.memory,
              }),
          ),
        ).rejects.toThrow('Simulated DB failure');
        expect(cleanupSpy).toHaveBeenCalledTimes(1);
        txSpy.mockRestore();
        cleanupSpy.mockRestore();
      }

      // Cross-tenant isolation -> 404 NOT_FOUND
      await expect(
        TenantContext.run(
          { organizationId: orgBId, userId: teacherBId, role: Role.teacher },
          () =>
            activitiesService.convertGameMechanic(orgBId, teacherBId, createdSource.id, {
              targetMechanic: GameMechanic.memory,
            }),
        ),
      ).rejects.toThrow(NotFoundException);

      // Same mechanic -> 422 GAME_CONVERSION_INCOMPATIBLE
      await expect(
        TenantContext.run(
          { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
          () =>
            activitiesService.convertGameMechanic(orgAId, teacherAId, createdSource.id, {
              targetMechanic: GameMechanic.match,
            }),
        ),
      ).rejects.toThrow(UnprocessableEntityException);

      // order_words rejected with 422 GAME_CONVERSION_INCOMPATIBLE
      await expect(
        TenantContext.run(
          { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
          () =>
            activitiesService.convertGameMechanic(orgAId, teacherAId, createdSource.id, {
              targetMechanic: GameMechanic.order_words,
            }),
        ),
      ).rejects.toThrow(UnprocessableEntityException);

      // Non-game rejected with 422 GAME_CONVERSION_INCOMPATIBLE
      const openQ = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        () =>
          activitiesService.createActivity(orgAId, teacherAId, {
            title: 'Open Question Not Convertible',
            type: ActivityType.open_question,
            level: Level.A1,
            config: {
              instructions: 'Answer.',
              items: [{ id: randomUUID(), prompt: 'How are you?' }],
            },
          }),
      );
      await expect(
        TenantContext.run(
          { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
          () =>
            activitiesService.convertGameMechanic(orgAId, teacherAId, openQ.id, {
              targetMechanic: GameMechanic.match,
            }),
        ),
      ).rejects.toThrow(UnprocessableEntityException);

      // Archived source unit is NOT inherited
      const archivedUnitGame = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        async () => {
          const act = await prisma.activity.create({
            data: {
              organization_id: orgAId,
              unit_id: archivedUnitId,
              title: 'Game in Archived Unit',
              type: ActivityType.game,
              level: Level.A1,
              status: ActivityStatus.draft,
              version: 1,
              parent_id: null,
              created_by: teacherAId,
            },
          });
          await prisma.gameDetail.create({
            data: {
              organization_id: orgAId,
              activity_id: act.id,
              mechanic: GameMechanic.match,
              config: {
                mechanic: GameMechanic.match,
                settings: {
                  left: [{ id: l1, text: 'Sun' }, { id: l2, text: 'Moon' }],
                  right: [{ id: r1, text: 'Sol' }, { id: r2, text: 'Luna' }],
                },
              },
              answer_key: { solution: { pairs: { [l1]: r1, [l2]: r2 } } },
            },
          });
          return act;
        },
      );
      const fromArchivedUnit = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        () =>
          activitiesService.convertGameMechanic(orgAId, teacherAId, archivedUnitGame.id, {
            targetMechanic: GameMechanic.memory,
          }),
      );
      expect(fromArchivedUnit.activity.unit).toBeNull();

      // RolesGuard blocks student on ActivitiesController.convertGameMechanic
      const guard = new RolesGuard(new Reflector());
      const ctx = new ExecutionContextHost(
        [{ user: { role: Role.student, organizationId: orgAId, id: studentAUserId } }],
        ActivitiesController,
        ActivitiesController.prototype.convertGameMechanic,
      );
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
    });

    it('SPEC-21 RF-3: PATCH /feature-flags/weekly-goal valida 1..7, bloquea student y GET /me/progress calcula weeklyGoal en semana ISO Bogotá', async () => {
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      await expect(
        pipe.transform({ weeklyGoalActions: 0 }, { type: 'body', metatype: UpdateWeeklyGoalDto }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        pipe.transform({ weeklyGoalActions: 8 }, { type: 'body', metatype: UpdateWeeklyGoalDto }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        pipe.transform({ weeklyGoalActions: 2.5 }, { type: 'body', metatype: UpdateWeeklyGoalDto }),
      ).rejects.toThrow(BadRequestException);

      // Student blocked by RolesGuard
      const guard = new RolesGuard(new Reflector());
      const ctx = new ExecutionContextHost(
        [{ user: { role: Role.student, organizationId: orgAId, id: studentAUserId } }],
        FeatureFlagsController,
        FeatureFlagsController.prototype.updateWeeklyGoal,
      );
      expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);

      // Teacher updates weekly goal to 3 preserving canonical parameters
      const updated = await TenantContext.run(
        { organizationId: orgAId, userId: teacherAId, role: Role.teacher },
        () => featureFlagsService.updateWeeklyGoalActions(orgAId, 3),
      );
      expect(updated.flags.games).toBe(true);
      expect(updated.config.passing_score).toBe(3.0);
      expect(updated.config.retention_days).toBe(30);
      expect(updated.config.weekly_goal_actions).toBe(3);

      // Insert 2 ProgressEvents inside current ISO week (America/Bogota) + 1 outside (last week)
      const bounds = gamificationService.getBogotaIsoWeekBounds(new Date());
      await TenantContext.runBypass(async () => {
        await prisma.progressEvent.createMany({
          data: [
            {
              organization_id: orgAId,
              student_id: studentAId,
              type: ProgressEventType.attempt_completed,
              occurred_at: new Date(bounds.startUtc.getTime() + 60_000),
            },
            {
              organization_id: orgAId,
              student_id: studentAId,
              type: ProgressEventType.audio_submitted,
              occurred_at: new Date(bounds.startUtc.getTime() + 120_000),
            },
            {
              organization_id: orgAId,
              student_id: studentAId,
              type: ProgressEventType.attempt_completed,
              occurred_at: new Date(bounds.startUtc.getTime() - 2 * 24 * 60 * 60 * 1000),
            },
          ],
        });
      });

      const progress = await TenantContext.run(
        { organizationId: orgAId, userId: studentAUserId, role: Role.student, studentId: studentAId },
        () => studentQueryService.getStudentProgress(orgAId, studentAId),
      );

      expect(progress.weeklyGoal).toEqual({
        target: 3,
        completedThisWeek: 2,
        achieved: false,
        weekKey: bounds.weekKey,
      });
      // Streak remains unaffected (2 active weeks: last week + current week)
      expect(progress.streak.weeks).toBe(2);
    });
  },
);
