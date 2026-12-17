import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  GameMechanic,
  Level,
  MediaAssetStatus,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { ActivityMediaService } from '../src/media/activity-media.service';
import { MediaService } from '../src/media/media.service';
import { MediaController } from '../src/media/media.controller';
import { ActivitiesService } from '../src/activities/activities.service';
import { AttemptLifecycleService } from '../src/attempts/attempt-lifecycle.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { PendingSummaryService } from '../src/dashboard/pending-summary.service';
import { MailService } from '../src/mail/mail.service';
import { RateLimiterService } from '../src/common/rate-limiting/rate-limiter.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { JwtService } from '@nestjs/jwt';
import { ActivityImageUploadUrlDto } from '../src/media/dto/media.dto';
import { probeImageHeader } from '../src/media/image-probe.helper';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';

function buildMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8; // bit depth
  buf[25] = 2; // color type RGB
  buf.write('IEND', 29, 'ascii');
  return buf;
}

function buildMinimalJpeg(width: number, height: number): Buffer {
  return Buffer.from([
    0xff, 0xd8, // SOI
    0xff, 0xc0, // SOF0
    0x00, 0x0b, // length = 11
    0x08, // precision
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9, // EOI
  ]);
}

function buildMinimalWebpVp8L(width: number, height: number): Buffer {
  const buf = Buffer.alloc(26);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(18, 4);
  buf.write('WEBP', 8, 'ascii');
  buf.write('VP8L', 12, 'ascii');
  buf.writeUInt32LE(6, 16);
  buf[20] = 0x2f;
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  buf.writeUInt32LE(packed >>> 0, 21);
  return buf;
}

describe.skipIf(!isPostgresAvailable)(
  'SPEC-14 RF-3 y RF-4: ActivityMediaAsset en PostgreSQL 18 + MinIO real',
  () => {
    const minioEndpoint = process.env.R2_ENDPOINT || 'http://127.0.0.1:9000';
    let minioLive = false;

    let prisma: PrismaService;
    let configService: ConfigService;
    let activityMediaService: ActivityMediaService;
    let mediaService: MediaService;
    let mediaController: MediaController;
    let activitiesService: ActivitiesService;
    let attemptLifecycleService: AttemptLifecycleService;
    let maintenanceService: MaintenanceService;
    let rateLimiterService: RateLimiterService;

    let orgAId: string;
    let orgBId: string;
    let teacherAId: string;
    let teacherBId: string;
    let studentAId: string;
    let studentAUserId: string;

    const createdKeysToClean: string[] = [];

    beforeAll(async () => {
      try {
        const res = await fetch(`${minioEndpoint.replace(/\/$/, '')}/minio/health/live`);
        minioLive = res.ok;
      } catch {
        minioLive = false;
      }

      prisma = new PrismaService();
      await prisma.$connect();

      configService = new ConfigService({
        APP_ENV: 'local',
        JWT_SECRET: 'spec14-test-jwt-secret-at-least-32-chars!',
        R2_ENDPOINT: minioEndpoint,
        R2_BUCKET_NAME: process.env.R2_BUCKET_NAME || 'upward-english-dev',
        R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID || 'minioadmin',
        R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY || 'minioadmin',
        R2_ACCOUNT_ID: 'local',
      });

      rateLimiterService = new RateLimiterService();
      mediaService = new MediaService(prisma, configService, new JwtService({ secret: 'spec14-test-jwt-secret-at-least-32-chars!' }));
      activityMediaService = new ActivityMediaService(prisma, configService);
      mediaController = new MediaController(mediaService, activityMediaService, rateLimiterService);
      activitiesService = new ActivitiesService(prisma, activityMediaService);

      const featureFlagsService = new FeatureFlagsService(prisma);
      attemptLifecycleService = new AttemptLifecycleService(
        prisma,
        configService,
        new JwtService({ secret: 'spec14-test-jwt-secret-at-least-32-chars!' }),
        featureFlagsService,
        activityMediaService,
      );

      const gamificationService = new GamificationService(prisma);
      const pendingSummaryService = new PendingSummaryService(prisma, featureFlagsService);
      const mailService = new MailService(configService);
      maintenanceService = new MaintenanceService(
        prisma,
        gamificationService,
        mediaService,
        featureFlagsService,
        pendingSummaryService,
        mailService,
      );

      orgAId = randomUUID();
      orgBId = randomUUID();
      teacherAId = randomUUID();
      teacherBId = randomUUID();
      studentAUserId = randomUUID();
      studentAId = randomUUID();

      const passwordHash = await argon2.hash('TestPass123!');

      await TenantContext.runBypass(async () => {
        await prisma.organization.createMany({
          data: [
            { id: orgAId, name: 'Org Spec14 A', slug: `spec14-a-${orgAId.slice(0, 8)}` },
            { id: orgBId, name: 'Org Spec14 B', slug: `spec14-b-${orgBId.slice(0, 8)}` },
          ],
        });

        await prisma.user.createMany({
          data: [
            {
              id: teacherAId,
              organization_id: orgAId,
              name: 'Teacher A',
              email: `teacher-a-${orgAId.slice(0, 8)}@test.local`,
              password_hash: passwordHash,
              role: Role.teacher,
            },
            {
              id: teacherBId,
              organization_id: orgBId,
              name: 'Teacher B',
              email: `teacher-b-${orgBId.slice(0, 8)}@test.local`,
              password_hash: passwordHash,
              role: Role.teacher,
            },
            {
              id: studentAUserId,
              organization_id: orgAId,
              name: 'Student A',
              email: `student-a-${orgAId.slice(0, 8)}@test.local`,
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
            birth_date: new Date('2016-05-10T00:00:00.000Z'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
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
              enabled: true,
              config: {},
            },
          ],
        });
      });
    });

    afterAll(async () => {
      for (const key of createdKeysToClean) {
        await activityMediaService.deleteFile(key).catch(() => {});
      }
      rateLimiterService.onModuleDestroy();
      mediaService.onModuleDestroy();

      await TenantContext.runBypass(async () => {
        await prisma.attempt.deleteMany({ where: { organization_id: { in: [orgAId, orgBId] } } });
        await prisma.activityMediaAsset.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });
        await prisma.activity.deleteMany({ where: { organization_id: { in: [orgAId, orgBId] } } });
        await prisma.featureFlag.deleteMany({ where: { organization_id: { in: [orgAId, orgBId] } } });
        await prisma.scheduledJobRun.deleteMany({
          where: { organization_id: { in: [orgAId, orgBId] } },
        });
        await prisma.student.deleteMany({ where: { organization_id: { in: [orgAId, orgBId] } } });
        await prisma.user.deleteMany({ where: { organization_id: { in: [orgAId, orgBId] } } });
        await prisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
      });

      await prisma.$disconnect();
    });

    beforeEach(() => {
      rateLimiterService.onModuleDestroy();
    });

    it('SPEC-14 RF-3: valida magic bytes PNG, JPEG y WebP y rechaza SVG/HTML o dimensiones fuera de rango', () => {
      expect(probeImageHeader(buildMinimalPng(64, 48))).toEqual({
        mimeType: 'image/png',
        width: 64,
        height: 48,
      });
      expect(probeImageHeader(buildMinimalJpeg(120, 80))).toEqual({
        mimeType: 'image/jpeg',
        width: 120,
        height: 80,
      });
      expect(probeImageHeader(buildMinimalWebpVp8L(300, 200))).toEqual({
        mimeType: 'image/webp',
        width: 300,
        height: 200,
      });

      expect(probeImageHeader(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
      expect(probeImageHeader(Buffer.from('<html><script>alert(1)</script></html>'))).toBeNull();
      expect(probeImageHeader(buildMinimalPng(8, 8))).toBeNull();
      expect(probeImageHeader(buildMinimalPng(5000, 100))).toBeNull();
    });

    it('SPEC-14 RF-3: upload-url y confirm validan rol teacher, tamaño <= 2 MiB, HEAD y magic bytes en MinIO real y aíslan por organization_id', async () => {
      // RBAC: student rechazado con 403 FORBIDDEN
      const rolesGuard = new RolesGuard(new Reflector());
      const handler = Object.getOwnPropertyDescriptor(
        MediaController.prototype,
        'getActivityImageUploadUrl',
      )?.value;
      const ctx = new ExecutionContextHost(
        [{ user: { role: Role.student } }, {}],
        MediaController,
        typeof handler === 'function' ? handler : undefined,
      );
      expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);

      // DTO rechaza image/svg+xml con 400 VALIDATION_ERROR
      const pipe = new ValidationPipe({ whitelist: true, transform: true });
      await expect(
        pipe.transform(
          { mimeType: 'image/svg+xml', sizeBytes: 500 },
          { type: 'body', metatype: ActivityImageUploadUrlDto },
        ),
      ).rejects.toThrow(BadRequestException);

      // DTO permite > 2 MiB pasar al servicio para devolver 413 IMAGE_FILE_TOO_LARGE
      const parsedLargeDto = await pipe.transform(
        { mimeType: 'image/png', sizeBytes: 2 * 1024 * 1024 + 1 },
        { type: 'body', metatype: ActivityImageUploadUrlDto },
      );

      await TenantContext.run({ organizationId: orgAId }, async () => {
        await expect(
          mediaController.getActivityImageUploadUrl(
            {
              id: teacherAId,
              organizationId: orgAId,
              role: Role.teacher,
              email: 't@a.local',
              sessionId: randomUUID(),
            },
            parsedLargeDto,
          ),
        ).rejects.toThrow(PayloadTooLargeException);
      });

      if (!minioLive) {
        return;
      }

      // Flujo real con MinIO
      const pngBytes = buildMinimalPng(128, 96);
      const uploadInit = await TenantContext.run({ organizationId: orgAId }, () =>
        activityMediaService.createUploadUrl(orgAId, teacherAId, {
          mimeType: 'image/png',
          sizeBytes: pngBytes.length,
        }),
      );
      expect(uploadInit.expiresInSeconds).toBe(300);
      expect(uploadInit.requiredHeaders['Content-Type']).toBe('image/png');

      // Antes del PUT: confirm responde 409 MEDIA_NOT_AVAILABLE
      await TenantContext.run({ organizationId: orgAId }, async () => {
        await expect(
          activityMediaService.confirmUpload(orgAId, uploadInit.assetId),
        ).rejects.toThrow(ConflictException);
      });

      // PUT directo a MinIO
      const putRes = await fetch(uploadInit.uploadUrl, {
        method: 'PUT',
        headers: uploadInit.requiredHeaders,
        body: new Uint8Array(pngBytes),
      });
      expect(putRes.ok).toBe(true);

      const dbRow = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findFirst({
          where: { id: uploadInit.assetId, organization_id: orgAId },
        }),
      );
      if (dbRow) createdKeysToClean.push(dbRow.key);

      // Aislamiento entre organizaciones: Org B recibe 404 MEDIA_NOT_FOUND
      await TenantContext.run({ organizationId: orgBId }, async () => {
        await expect(
          activityMediaService.confirmUpload(orgBId, uploadInit.assetId),
        ).rejects.toThrow(NotFoundException);
      });

      // Confirmación exitosa en Org A
      const confirmed = await TenantContext.run({ organizationId: orgAId }, () =>
        activityMediaService.confirmUpload(orgAId, uploadInit.assetId),
      );
      expect(confirmed.assetId).toBe(uploadInit.assetId);
      expect(confirmed.expiresInSeconds).toBe(900);
      expect(confirmed.width).toBe(128);
      expect(confirmed.height).toBe(96);

      // La URL firmada devuelta permite GET directo desde MinIO
      const getImgRes = await fetch(confirmed.imageUrl);
      expect(getImgRes.ok).toBe(true);

      // Archivo disfrazado de PNG (SVG) -> 422 INVALID_MEDIA_FORMAT y pending_delete
      const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
      const badInit = await TenantContext.run({ organizationId: orgAId }, () =>
        activityMediaService.createUploadUrl(orgAId, teacherAId, {
          mimeType: 'image/png',
          sizeBytes: fakeSvg.length,
        }),
      );
      await fetch(badInit.uploadUrl, {
        method: 'PUT',
        headers: badInit.requiredHeaders,
        body: new Uint8Array(fakeSvg),
      });
      const badRow = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findFirst({
          where: { id: badInit.assetId, organization_id: orgAId },
        }),
      );
      if (badRow) createdKeysToClean.push(badRow.key);

      await TenantContext.run({ organizationId: orgAId }, async () => {
        await expect(
          activityMediaService.confirmUpload(orgAId, badInit.assetId),
        ).rejects.toThrow(UnprocessableEntityException);
        const afterReject = await prisma.activityMediaAsset.findFirst({
          where: { id: badInit.assetId, organization_id: orgAId },
        });
        expect(afterReject?.status).toBe(MediaAssetStatus.pending_delete);
      });
    }, 30_000);

    it('SPEC-14 RF-4: guardar/duplicar microjuegos valida propiedad de imageAssetId, descarta imageUrl entrante, hidrata URL prefirmada en lectura y MaintenanceService purga pending_delete y pending_upload vencidos', async () => {
      if (!minioLive) return;

      const uploadAndConfirmPng = async (orgId: string, userId: string): Promise<{ assetId: string; key: string }> => {
        const png = buildMinimalPng(100, 100);
        const init = await TenantContext.run({ organizationId: orgId }, () =>
          activityMediaService.createUploadUrl(orgId, userId, {
            mimeType: 'image/png',
            sizeBytes: png.length,
          }),
        );
        await fetch(init.uploadUrl, {
          method: 'PUT',
          headers: init.requiredHeaders,
          body: new Uint8Array(png),
        });
        await TenantContext.run({ organizationId: orgId }, () =>
          activityMediaService.confirmUpload(orgId, init.assetId),
        );
        const row = await TenantContext.run({ organizationId: orgId }, () =>
          prisma.activityMediaAsset.findFirst({ where: { id: init.assetId, organization_id: orgId } }),
        );
        if (row) createdKeysToClean.push(row.key);
        return { assetId: init.assetId, key: row?.key ?? '' };
      };

      const assetA1 = await uploadAndConfirmPng(orgAId, teacherAId);
      const assetA2 = await uploadAndConfirmPng(orgAId, teacherAId);
      const assetB = await uploadAndConfirmPng(orgBId, teacherBId);

      const left1 = randomUUID();
      const left2 = randomUUID();
      const right1 = randomUUID();
      const right2 = randomUUID();

      // Anti-IDOR: referenciar asset de Org B desde Org A -> 422 INVALID_MEDIA_REFERENCE
      await TenantContext.run({ organizationId: orgAId }, async () => {
        await expect(
          activitiesService.createActivity(orgAId, teacherAId, {
            title: 'Cross-tenant image attempt',
            type: ActivityType.game,
            level: Level.A1,
            config: {
              mechanic: GameMechanic.match,
              settings: {
                left: [
                  { id: left1, text: 'Dog', imageAssetId: assetB.assetId },
                  { id: left2, text: 'Cat' },
                ],
                right: [
                  { id: right1, text: 'Perro' },
                  { id: right2, text: 'Gato' },
                ],
              },
            },
            answerKey: {
              solution: { pairs: { [left1]: right1, [left2]: right2 } },
            },
          }),
        ).rejects.toThrow(UnprocessableEntityException);
      });

      // Crear actividad válida en Org A enviando una imageUrl falsa que debe descartarse en BD
      const created = await TenantContext.run({ organizationId: orgAId }, async () => {
        return activitiesService.createActivity(orgAId, teacherAId, {
          title: 'Visual Match Game',
          type: ActivityType.game,
          level: Level.A1,
          config: {
            mechanic: GameMechanic.match,
            settings: {
              left: [
                {
                  id: left1,
                  text: 'Dog',
                  imageAssetId: assetA1.assetId,
                  imageUrl: 'https://evil.example.com/spoofed.png',
                },
                { id: left2, text: 'Cat', icon: 'cat' },
              ],
              right: [
                { id: right1, text: 'Perro' },
                { id: right2, text: 'Gato' },
              ],
            },
          },
          answerKey: {
            solution: { pairs: { [left1]: right1, [left2]: right2 } },
          },
        });
      });

      // BD no guarda imageUrl y vincula activity_id
      const rawGameDetail = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.gameDetail.findFirst({
          where: { activity_id: created.id, organization_id: orgAId },
        }),
      );
      expect(JSON.stringify(rawGameDetail?.config)).not.toContain('evil.example.com');
      expect(JSON.stringify(rawGameDetail?.config)).not.toContain('imageUrl');

      const linkedAsset = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findFirst({
          where: { id: assetA1.assetId, organization_id: orgAId },
        }),
      );
      expect(linkedAsset?.activity_id).toBe(created.id);

      // GET /activities/:id hidrata imageUrl firmada de R2/MinIO
      expect(JSON.stringify(created.config)).toContain(assetA1.assetId);
      expect(JSON.stringify(created.config)).toContain('X-Amz-Signature');

      // Publicar y abrir intento del alumno -> RuntimeView hidrata imageUrl
      const published = await TenantContext.run({ organizationId: orgAId }, () =>
        activitiesService.publishActivity(orgAId, created.id),
      );
      expect(published.status).toBe(ActivityStatus.published);

      const started = await TenantContext.run({ organizationId: orgAId }, () =>
        attemptLifecycleService.startGameAttempt(orgAId, studentAId, created.id),
      );
      expect(JSON.stringify(started.activity.config)).toContain('X-Amz-Signature');

      const fetchedAttempt = await TenantContext.run({ organizationId: orgAId }, () =>
        attemptLifecycleService.getAttempt(orgAId, studentAId, started.attempt.id),
      );
      expect(JSON.stringify(fetchedAttempt.activity.config)).toContain('X-Amz-Signature');

      // Duplicar crea nuevo ActivityMediaAsset clonado en R2 para el clon
      const duplicated = await TenantContext.run({ organizationId: orgAId }, () =>
        activitiesService.duplicateActivity(orgAId, teacherAId, created.id),
      );
      const clonedAssets = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findMany({
          where: { organization_id: orgAId, activity_id: duplicated.id },
        }),
      );
      expect(clonedAssets.length).toBe(1);
      expect(clonedAssets[0]?.id).not.toBe(assetA1.assetId);
      if (clonedAssets[0]?.key) createdKeysToClean.push(clonedAssets[0].key);

      // Verificar que editar el clon para reemplazar la imagen marca solo la del clon como pending_delete
      // y deja intacta la del original
      await TenantContext.run({ organizationId: orgAId }, () =>
        activitiesService.updateActivity(orgAId, duplicated.id, {
          config: {
            mechanic: GameMechanic.match,
            settings: {
              left: [
                { id: left1, text: 'Dog', imageAssetId: assetA2.assetId },
                { id: left2, text: 'Cat', icon: 'cat' },
              ],
              right: [
                { id: right1, text: 'Perro' },
                { id: right2, text: 'Gato' },
              ],
            },
          },
          answerKey: {
            solution: { pairs: { [left1]: right1, [left2]: right2 } },
          },
        }),
      );

      const originalAssetStillReady = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findFirst({
          where: { id: assetA1.assetId, organization_id: orgAId },
        }),
      );
      expect(originalAssetStillReady?.status).toBe(MediaAssetStatus.ready);

      const replacedClonedAsset = await TenantContext.run({ organizationId: orgAId }, () =>
        prisma.activityMediaAsset.findFirst({
          where: { id: clonedAssets[0]!.id, organization_id: orgAId },
        }),
      );
      expect(replacedClonedAsset?.status).toBe(MediaAssetStatus.pending_delete);

      // Crear un pending_upload antiguo (> 7 días) y correr MaintenanceService
      const staleInit = await TenantContext.run({ organizationId: orgAId }, () =>
        activityMediaService.createUploadUrl(orgAId, teacherAId, {
          mimeType: 'image/png',
          sizeBytes: 128,
        }),
      );
      await TenantContext.run({ organizationId: orgAId }, async () => {
        await prisma.activityMediaAsset.update({
          where: { id: staleInit.assetId, organization_id: orgAId },
          data: { created_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
        });
      });

      const periodKey = `spec14-${randomUUID().slice(0, 8)}`;
      await maintenanceService.runIdentityMaintenance(periodKey);

      await TenantContext.run({ organizationId: orgAId }, async () => {
        const purgedPendingDelete = await prisma.activityMediaAsset.findFirst({
          where: { id: clonedAssets[0]!.id, organization_id: orgAId },
        });
        expect(purgedPendingDelete?.status).toBe(MediaAssetStatus.deleted);
        expect(purgedPendingDelete?.deleted_at).not.toBeNull();

        const purgedStaleUpload = await prisma.activityMediaAsset.findFirst({
          where: { id: staleInit.assetId, organization_id: orgAId },
        });
        expect(purgedStaleUpload?.status).toBe(MediaAssetStatus.deleted);
      });
    }, 30_000);
  },
);
