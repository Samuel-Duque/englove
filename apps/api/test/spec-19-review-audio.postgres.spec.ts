import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { Logger, NotFoundException } from '@nestjs/common';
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
  AttemptStatus,
  Level,
  MediaAssetStatus,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { MediaService } from '../src/media/media.service';
import { ReviewAudioService } from '../src/media/review-audio.service';
import { SerialAudioTranscodeQueue } from '../src/media/serial-audio-transcode.queue';
import { ReviewsService } from '../src/reviews/reviews.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { executeStudentDeleteCascade } from '../src/students/student-cascade.helper';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { isS3NotFoundError } from '../src/media/media-storage.helper';

const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

function generateMp4Audio(durationSeconds: number, filePath: string): Buffer {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=520:duration=${durationSeconds}`,
      '-c:a',
      'aac',
      '-b:a',
      '32k',
      '-ac',
      '1',
      filePath,
    ],
    { stdio: 'ignore' },
  );
  return fs.readFileSync(filePath);
}

async function waitUntil(
  predicate: () => Promise<boolean>,
  timeoutMs = 15_000,
  intervalMs = 200,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

describeIfPostgres('SPEC-19 (PostgreSQL 18 + MinIO + ffmpeg/ffprobe reales)', () => {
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
    JWT_SECRET: 'spec19-postgres-test-secret-value-at-least-32-chars',
    WEB_BASE_URL: 'http://localhost:3000',
  });

  let queue: SerialAudioTranscodeQueue;
  let mediaService: MediaService;
  let reviewAudioService: ReviewAudioService;
  let reviewsService: ReviewsService;
  let maintenanceService: MaintenanceService;
  let tmpDir: string;
  let sampleAudioBuf: Buffer;

  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const teacherId = randomUUID();
  const studentAId = randomUUID();
  const studentBId = randomUUID();
  const userAId = randomUUID();
  const userBId = randomUUID();
  const groupId = randomUUID();
  const activityId = randomUUID();
  const assignmentId = randomUUID();
  const attemptId = randomUUID();
  const pendingAttemptId = randomUUID();
  const studentMediaId = randomUUID();
  const studentMediaKey = `${orgId}/${studentAId}/${attemptId}/${studentMediaId}.mp4`;

  const createdKeys: string[] = [];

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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec19-pg-minio-'));
    sampleAudioBuf = generateMp4Audio(3, path.join(tmpDir, 'sample.mp4'));

    await prisma.onModuleInit();
    queue = new SerialAudioTranscodeQueue();
    mediaService = new MediaService(prisma, config, undefined, undefined, queue);
    reviewAudioService = new ReviewAudioService(prisma, config, queue);
    reviewsService = new ReviewsService(
      prisma,
      { getConfiguration: async () => ({ config: { retention_days: 30, pending_upload_ttl_days: 7 } }) } as never,
      { evaluateBadges: async () => undefined } as never,
      { sendMail: async () => ({ status: 'sent' }) } as never,
      config,
    );
    maintenanceService = new MaintenanceService(
      prisma,
      {} as never,
      mediaService,
      { getConfiguration: async () => ({ config: { retention_days: 30, pending_upload_ttl_days: 7 } }) } as never,
      {} as never,
      {} as never,
    );

    const passwordHash = await argon2.hash('TestPass123!');
    await TenantContext.runBypass(async () => {
      await prisma.organization.create({
        data: { id: orgId, name: 'SPEC-19 PG Org A', slug: `spec19-pg-a-${orgId.slice(0, 8)}` },
      });
      await prisma.organization.create({
        data: { id: otherOrgId, name: 'SPEC-19 PG Org B', slug: `spec19-pg-b-${otherOrgId.slice(0, 8)}` },
      });
      await prisma.user.create({
        data: {
          id: teacherId,
          organization_id: orgId,
          name: 'Prof SPEC-19',
          email: `prof-${teacherId.slice(0, 8)}@spec19pg.local`,
          password_hash: passwordHash,
          role: Role.teacher,
        },
      });
      await prisma.user.create({
        data: {
          id: userAId,
          organization_id: orgId,
          name: 'Alumno A',
          email: `a-${userAId.slice(0, 8)}@spec19pg.local`,
          password_hash: passwordHash,
          role: Role.student,
        },
      });
      await prisma.user.create({
        data: {
          id: userBId,
          organization_id: orgId,
          name: 'Alumno B',
          email: `b-${userBId.slice(0, 8)}@spec19pg.local`,
          password_hash: passwordHash,
          role: Role.student,
        },
      });
      await prisma.student.create({
        data: {
          id: studentAId,
          organization_id: orgId,
          user_id: userAId,
          birth_date: new Date('2016-05-01'),
          level: Level.A1,
          age_segment: AgeSegment.kids,
          approval_status: ApprovalStatus.approved,
        },
      });
      await prisma.student.create({
        data: {
          id: studentBId,
          organization_id: orgId,
          user_id: userBId,
          birth_date: new Date('2016-05-01'),
          level: Level.A1,
          age_segment: AgeSegment.kids,
          approval_status: ApprovalStatus.approved,
        },
      });
      await prisma.group.create({
        data: { id: groupId, organization_id: orgId, name: 'G1' },
      });
      await prisma.activity.create({
        data: {
          id: activityId,
          organization_id: orgId,
          created_by: teacherId,
          type: ActivityType.speaking,
          level: Level.A1,
          title: 'Speaking SPEC-19 PG',
          status: ActivityStatus.published,
        },
      });
      await prisma.assignment.create({
        data: {
          id: assignmentId,
          organization_id: orgId,
          activity_id: activityId,
          group_id: groupId,
          opens_at: new Date('2026-12-01T00:00:00.000Z'),
          due_at: new Date('2026-12-30T00:00:00.000Z'),
        },
      });
      await prisma.attempt.create({
        data: {
          id: attemptId,
          organization_id: orgId,
          assignment_id: assignmentId,
          student_id: studentAId,
          attempt_number: 1,
          status: AttemptStatus.pending_review,
        },
      });
      await prisma.attempt.create({
        data: {
          id: pendingAttemptId,
          organization_id: orgId,
          assignment_id: assignmentId,
          student_id: studentBId,
          attempt_number: 1,
          status: AttemptStatus.pending_review,
        },
      });

      // Audio de speaking del estudiante real en MinIO
      await s3.send(
        new PutObjectCommand({
          Bucket: r2Bucket,
          Key: studentMediaKey,
          ContentType: 'audio/mp4',
          Body: sampleAudioBuf,
          ContentLength: sampleAudioBuf.length,
        }),
      );
      createdKeys.push(studentMediaKey);

      await prisma.mediaAsset.create({
        data: {
          id: studentMediaId,
          organization_id: orgId,
          attempt_id: attemptId,
          student_id: studentAId,
          key: studentMediaKey,
          mime_type: 'audio/mp4',
          size_bytes: BigInt(sampleAudioBuf.length),
          duration_seconds: 3,
          status: MediaAssetStatus.ready,
        },
      });
    });
  }, 30_000);

  afterAll(async () => {
    queue.onModuleDestroy();
    for (const k of createdKeys) {
      await mediaService.deleteFile(k).catch(() => {});
    }
    await TenantContext.runBypass(async () => {
      await prisma.reviewAudioAsset.deleteMany({ where: { organization_id: orgId } });
      await prisma.mediaAsset.deleteMany({ where: { organization_id: orgId } });
      await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
      await prisma.review.deleteMany({ where: { organization_id: orgId } });
      await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
      await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
      await prisma.activity.deleteMany({ where: { organization_id: orgId } });
      await prisma.group.deleteMany({ where: { organization_id: orgId } });
      await prisma.student.deleteMany({ where: { organization_id: orgId } });
      await prisma.user.deleteMany({ where: { organization_id: orgId } });
      await prisma.scheduledJobRun.deleteMany({
        where: { organization_id: { in: [orgId, otherOrgId] } },
      });
      await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    });
    await prisma.onModuleDestroy();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }, 30_000);

  it('SPEC-19 RF-3/RF-4/RF-5/RF-7: flujo completo PG18 + MinIO + ffprobe/ffmpeg reales sin alterar MediaAsset del estudiante y con anti-IDOR', async () => {
    // 1. Subida prefirmada real + PUT a MinIO + confirmación ffprobe real
    const upload1 = await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.createUploadUrl(orgId, teacherId, attemptId, {
        mimeType: 'audio/mp4',
        sizeBytes: sampleAudioBuf.length,
      }),
    );
    const put1 = await fetch(upload1.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mp4' },
      body: new Uint8Array(sampleAudioBuf),
    });
    expect(put1.status).toBe(200);

    const confirm1 = await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.confirmUpload(orgId, upload1.assetId),
    );
    expect(confirm1.status).toBe(MediaAssetStatus.ready);
    expect(confirm1.durationSeconds).toBe(3);

    // Regresión crítica: el MediaAsset del estudiante permanece intacto en ready
    const studentAssetAfterConfirm = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.mediaAsset.findFirst({ where: { id: studentMediaId, organization_id: orgId } }),
    );
    expect(studentAssetAfterConfirm?.status).toBe(MediaAssetStatus.ready);

    // Esperar a que la cola serial real transcodifique el audio docente a MP4/AAC
    const transcoded = await waitUntil(async () => {
      const row = await TenantContext.runBypass(() =>
        prisma.reviewAudioAsset.findFirst({
          where: { id: upload1.assetId, organization_id: orgId },
        }),
      );
      return Boolean(row?.converted_key);
    });
    expect(transcoded).toBe(true);
    expect(queue.getMetrics().peakConcurrentJobs).toBe(1);

    const asset1Row = await TenantContext.runBypass(() =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload1.assetId, organization_id: orgId } }),
    );
    if (asset1Row?.key) createdKeys.push(asset1Row.key);
    if (asset1Row?.converted_key) createdKeys.push(asset1Row.converted_key);

    // 2. Guardar primera revisión vinculando la nota de voz docente
    await TenantContext.run({ organizationId: orgId }, () =>
      reviewsService.submitReview(orgId, teacherId, attemptId, {
        score: 4.5,
        comment: 'Muy buena pronunciación.',
        teacherAudioAssetId: upload1.assetId,
      }),
    );

    const linked1 = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload1.assetId, organization_id: orgId } }),
    );
    expect(linked1?.review_id).not.toBeNull();
    expect(linked1?.retention_until).not.toBeNull();

    // 3. Reproducción firmada (300 s) y anti-IDOR estricto
    const teacherPlay = await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.getTeacherPlaybackUrl(orgId, attemptId),
    );
    expect(teacherPlay.expiresIn).toBe(300);
    expect(teacherPlay.isConverted).toBe(true);

    const studentPlay = await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.getStudentPlaybackUrl(orgId, studentAId, attemptId),
    );
    expect(studentPlay.expiresIn).toBe(300);
    expect(studentPlay.isConverted).toBe(true);

    await expect(
      TenantContext.run({ organizationId: orgId }, () =>
        reviewAudioService.getStudentPlaybackUrl(orgId, studentBId, attemptId),
      ),
    ).rejects.toThrow(NotFoundException);

    await expect(
      TenantContext.run({ organizationId: otherOrgId }, () =>
        reviewAudioService.getStudentPlaybackUrl(otherOrgId, studentAId, attemptId),
      ),
    ).rejects.toThrow(NotFoundException);

    // 4. Reemplazar nota de voz con un segundo audio => el primero pasa a pending_delete
    const upload2 = await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.createUploadUrl(orgId, teacherId, attemptId, {
        mimeType: 'audio/mp4',
        sizeBytes: sampleAudioBuf.length,
      }),
    );
    const put2 = await fetch(upload2.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'audio/mp4' },
      body: new Uint8Array(sampleAudioBuf),
    });
    expect(put2.status).toBe(200);
    await TenantContext.run({ organizationId: orgId }, () =>
      reviewAudioService.confirmUpload(orgId, upload2.assetId),
    );
    const asset2Row = await TenantContext.runBypass(() =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload2.assetId, organization_id: orgId } }),
    );
    if (asset2Row?.key) createdKeys.push(asset2Row.key);

    await TenantContext.run({ organizationId: orgId }, () =>
      reviewsService.submitReview(orgId, teacherId, attemptId, {
        comment: 'Excelente mejora.',
        teacherAudioAssetId: upload2.assetId,
      }),
    );

    const oldAfterReplace = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload1.assetId, organization_id: orgId } }),
    );
    expect(oldAfterReplace?.status).toBe(MediaAssetStatus.pending_delete);
    expect(oldAfterReplace?.review_id).toBeNull();

    // 5. Purga nocturna audio_retention elimina el pending_delete de MinIO
    await TenantContext.runBypass(() =>
      maintenanceService.runAudioRetention(`spec19-${orgId.slice(0, 8)}`),
    );
    const oldAfterPurge = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload1.assetId, organization_id: orgId } }),
    );
    expect(oldAfterPurge?.status).toBe(MediaAssetStatus.deleted);
    if (asset1Row?.converted_key) {
      expect(await objectExists(asset1Row.converted_key)).toBe(false);
    }

    // 6. Huérfano ready sin vincular > 24 h también se purga
    const orphanId = randomUUID();
    const orphanKey = `org/${orgId}/review-audio/${pendingAttemptId}/${orphanId}.mp4`;
    await s3.send(
      new PutObjectCommand({
        Bucket: r2Bucket,
        Key: orphanKey,
        ContentType: 'audio/mp4',
        Body: sampleAudioBuf,
        ContentLength: sampleAudioBuf.length,
      }),
    );
    createdKeys.push(orphanKey);
    await TenantContext.run({ organizationId: orgId }, () =>
      prisma.reviewAudioAsset.create({
        data: {
          id: orphanId,
          organization_id: orgId,
          attempt_id: pendingAttemptId,
          uploaded_by: teacherId,
          key: orphanKey,
          mime_type: 'audio/mp4',
          size_bytes: BigInt(sampleAudioBuf.length),
          duration_seconds: 3,
          status: MediaAssetStatus.ready,
          review_id: null,
          created_at: new Date(Date.now() - 25 * 60 * 60 * 1000),
        },
      }),
    );
    await TenantContext.runBypass(() =>
      maintenanceService.runAudioRetention(`spec19-orphan-${orgId.slice(0, 8)}`),
    );
    const orphanAfterPurge = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.reviewAudioAsset.findFirst({ where: { id: orphanId, organization_id: orgId } }),
    );
    expect(orphanAfterPurge?.status).toBe(MediaAssetStatus.deleted);
    expect(await objectExists(orphanKey)).toBe(false);

    // 7. DELETE student elimina físicamente en MinIO y PG18 tanto MediaAsset como ReviewAudioAsset
    const studentConverted = (
      await TenantContext.runBypass(() =>
        prisma.mediaAsset.findFirst({ where: { id: studentMediaId, organization_id: orgId } }),
      )
    )?.converted_key;
    const teacherAsset2 = await TenantContext.runBypass(() =>
      prisma.reviewAudioAsset.findFirst({ where: { id: upload2.assetId, organization_id: orgId } }),
    );
    if (teacherAsset2?.converted_key) createdKeys.push(teacherAsset2.converted_key);

    await TenantContext.run({ organizationId: orgId }, () =>
      executeStudentDeleteCascade({
        prisma,
        mediaService,
        logger: new Logger('spec19-test'),
        organizationId: orgId,
        studentId: studentAId,
      }),
    );

    expect(await objectExists(studentMediaKey)).toBe(false);
    if (studentConverted) {
      expect(await objectExists(studentConverted)).toBe(false);
    }
    if (teacherAsset2?.key) {
      expect(await objectExists(teacherAsset2.key)).toBe(false);
    }
    if (teacherAsset2?.converted_key) {
      expect(await objectExists(teacherAsset2.converted_key)).toBe(false);
    }
  }, 45_000);
});
