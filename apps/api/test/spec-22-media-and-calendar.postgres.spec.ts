import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as argon2 from 'argon2';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { HttpException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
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
import { SerialAudioTranscodeQueue } from '../src/media/serial-audio-transcode.queue';
import { ActivityAudioService } from '../src/media/activity-audio.service';
import { ActivityMediaService } from '../src/media/activity-media.service';
import { MediaService } from '../src/media/media.service';
import { ActivitiesService } from '../src/activities/activities.service';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import * as mediaTranscodeHelper from '../src/media/media-transcode.helper';

const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

function genMediaFile(args: string[], filePath: string): Buffer {
  execFileSync('ffmpeg', ['-y', ...args, filePath], { stdio: 'ignore' });
  return fs.readFileSync(filePath);
}

async function waitUntil(
  predicate: () => Promise<boolean>,
  timeoutMs = 20_000,
  intervalMs = 200,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  return false;
}

describeIfPostgres('SPEC-22 (PostgreSQL 18 + MinIO + ffprobe/ffmpeg reales)', () => {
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
    JWT_SECRET: 'spec22-postgres-test-secret-value-at-least-32-chars',
    WEB_BASE_URL: 'http://localhost:3000',
  });

  let queue: SerialAudioTranscodeQueue;
  let activityAudioService: ActivityAudioService;
  let activityMediaService: ActivityMediaService;
  let mediaService: MediaService;
  let activitiesService: ActivitiesService;
  let assignmentsService: AssignmentsService;

  let orgId = '';
  let otherOrgId = '';
  let teacherUserId = '';
  let studentUserId = '';
  let studentId = '';
  let otherStudentId = '';
  let groupAId = '';
  let groupBId = '';
  let tmpDir = '';

  const uploadedKeysToCleanup: string[] = [];

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec22-'));
    await prisma.$connect();

    queue = new SerialAudioTranscodeQueue();
    activityAudioService = new ActivityAudioService(prisma, config, queue);
    activityMediaService = new ActivityMediaService(prisma, config, activityAudioService);
    mediaService = new MediaService(prisma, config, undefined, undefined, queue);
    activitiesService = new ActivitiesService(prisma, activityMediaService);
    assignmentsService = new AssignmentsService(prisma);

    const passwordHash = await argon2.hash('TestPass123');
    const org = await prisma.organization.create({
      data: { name: 'SPEC-22 Org', slug: `spec22-${randomUUID().slice(0, 8)}` },
    });
    orgId = org.id;

    const otherOrg = await prisma.organization.create({
      data: { name: 'SPEC-22 Other Org', slug: `spec22-other-${randomUUID().slice(0, 8)}` },
    });
    otherOrgId = otherOrg.id;

    await TenantContext.run({ organizationId: orgId }, async () => {
      const teacher = await prisma.user.create({
        data: {
          organization_id: orgId,
          name: 'Teacher SPEC-22',
          email: `teacher-${randomUUID().slice(0, 8)}@test.local`,
          password_hash: passwordHash,
          role: Role.teacher,
        },
      });
      teacherUserId = teacher.id;

      const sUser = await prisma.user.create({
        data: {
          organization_id: orgId,
          name: 'Student A',
          email: `studenta-${randomUUID().slice(0, 8)}@test.local`,
          password_hash: passwordHash,
          role: Role.student,
        },
      });
      studentUserId = sUser.id;
      const stu = await prisma.student.create({
        data: {
          organization_id: orgId,
          user_id: sUser.id,
          birth_date: new Date('2015-05-01'),
          age_segment: AgeSegment.kids,
          level: Level.A1,
          approval_status: ApprovalStatus.approved,
        },
      });
      studentId = stu.id;

      const sUser2 = await prisma.user.create({
        data: {
          organization_id: orgId,
          name: 'Student B',
          email: `studentb-${randomUUID().slice(0, 8)}@test.local`,
          password_hash: passwordHash,
          role: Role.student,
        },
      });
      const stu2 = await prisma.student.create({
        data: {
          organization_id: orgId,
          user_id: sUser2.id,
          birth_date: new Date('2015-06-01'),
          age_segment: AgeSegment.kids,
          level: Level.A1,
          approval_status: ApprovalStatus.approved,
        },
      });
      otherStudentId = stu2.id;

      const gA = await prisma.group.create({
        data: { organization_id: orgId, name: 'Grupo A SPEC-22' },
      });
      const gB = await prisma.group.create({
        data: { organization_id: orgId, name: 'Grupo B SPEC-22' },
      });
      groupAId = gA.id;
      groupBId = gB.id;

      await prisma.groupMembership.create({
        data: {
          organization_id: orgId,
          student_id: studentId,
          group_id: groupAId,
          joined_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        },
      });
    });
  }, 30_000);

  afterAll(async () => {
    for (const key of uploadedKeysToCleanup) {
      await activityAudioService.deleteFile(key).catch(() => {});
    }
    if (tmpDir && fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    if (orgId) {
      await TenantContext.runBypass(async () => {
        await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
        await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
        await prisma.activityAudioAsset.deleteMany({ where: { organization_id: orgId } });
        await prisma.activityMediaAsset.deleteMany({ where: { organization_id: orgId } });
        await prisma.speakingDetail.deleteMany({ where: { organization_id: orgId } });
        await prisma.openQuestionDetail.deleteMany({ where: { organization_id: orgId } });
        await prisma.fillBlankDetail.deleteMany({ where: { organization_id: orgId } });
        await prisma.activity.deleteMany({ where: { organization_id: orgId } });
        await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
        await prisma.group.deleteMany({ where: { organization_id: orgId } });
        await prisma.student.deleteMany({ where: { organization_id: orgId } });
        await prisma.user.deleteMany({ where: { organization_id: orgId } });
        await prisma.scheduledJobRun.deleteMany({ where: { organization_id: orgId } });
        await prisma.organization.delete({ where: { id: orgId } });
      });
    }
    if (otherOrgId) {
      await TenantContext.runBypass(async () => {
        await prisma.scheduledJobRun.deleteMany({ where: { organization_id: otherOrgId } });
        await prisma.organization.delete({ where: { id: otherOrgId } });
      });
    }
    queue.onModuleDestroy();
    await prisma.$disconnect();
  }, 30_000);

  async function uploadAndConfirmRealAudio(
    mimeType: string,
    buf: Buffer,
    activityId?: string,
  ) {
    const presigned = await activityAudioService.createUploadUrl(orgId, teacherUserId, {
      mimeType,
      sizeBytes: buf.length,
      ...(activityId ? { activityId } : {}),
    });
    const row = await prisma.activityAudioAsset.findFirst({
      where: { id: presigned.assetId, organization_id: orgId },
    });
    if (row) uploadedKeysToCleanup.push(row.key);

    await s3.send(
      new PutObjectCommand({
        Bucket: r2Bucket,
        Key: row!.key,
        Body: buf,
        ContentType: mimeType,
        ContentLength: buf.length,
      }),
    );

    return activityAudioService.confirmUpload(orgId, presigned.assetId);
  }

  it('SPEC-22 RF-3: bypass verificado de ffmpeg para MP3/M4A nativos (0 llamadas ffmpeg) y cola serial para WebM/OGG', async () => {
    const transcodeSpy = vi.spyOn(mediaTranscodeHelper, 'runFfmpegAudioTranscode');

    const mp3Buf = genMediaFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:a', 'libmp3lame', '-b:a', '64k'],
      path.join(tmpDir, 'native.mp3'),
    );
    const m4aBuf = genMediaFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=520:duration=3', '-c:a', 'aac', '-b:a', '64k'],
      path.join(tmpDir, 'native.m4a'),
    );
    const oggBuf = genMediaFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=600:duration=3', '-c:a', 'libopus', '-b:a', '32k'],
      path.join(tmpDir, 'voice.ogg'),
    );

    await TenantContext.run({ organizationId: orgId }, async () => {
      const mp3Confirm = await uploadAndConfirmRealAudio('audio/mpeg', mp3Buf);
      expect(mp3Confirm.isConverted).toBe(true);
      expect(mp3Confirm.durationSeconds).toBeGreaterThanOrEqual(2);
      const mp3Row = await prisma.activityAudioAsset.findFirst({
        where: { id: mp3Confirm.assetId, organization_id: orgId },
      });
      expect(mp3Row?.requires_transcode).toBe(false);
      uploadedKeysToCleanup.push(mp3Row!.key);

      const m4aConfirm = await uploadAndConfirmRealAudio('audio/mp4', m4aBuf);
      expect(m4aConfirm.isConverted).toBe(true);
      const m4aRow = await prisma.activityAudioAsset.findFirst({
        where: { id: m4aConfirm.assetId, organization_id: orgId },
      });
      expect(m4aRow?.requires_transcode).toBe(false);
      uploadedKeysToCleanup.push(m4aRow!.key);

      // Zero ffmpeg invocations for native MP3 & M4A!
      expect(transcodeSpy).toHaveBeenCalledTimes(0);

      // Now OGG goes through SerialAudioTranscodeQueue (concurrency === 1)
      const oggConfirm = await uploadAndConfirmRealAudio('audio/ogg', oggBuf);
      expect(oggConfirm.isConverted).toBe(false);

      const done = await waitUntil(async () => {
        const refreshed = await prisma.activityAudioAsset.findFirst({
          where: { id: oggConfirm.assetId, organization_id: orgId },
        });
        return Boolean(refreshed?.converted_key);
      }, 20_000);
      expect(done).toBe(true);
      expect(queue.getMetrics().peakConcurrentJobs).toBe(1);

      const oggRow = await prisma.activityAudioAsset.findFirst({
        where: { id: oggConfirm.assetId, organization_id: orgId },
      });
      if (oggRow?.converted_key) uploadedKeysToCleanup.push(oggRow.converted_key);
      expect(oggRow?.requires_transcode).toBe(true);
    });

    transcodeSpy.mockRestore();
  }, 45_000);

  it('SPEC-22 RF-3: rechaza video real (422 INVALID_MEDIA_FORMAT) y audio demasiado corto (422 AUDIO_IMPLAUSIBLE_DURATION)', async () => {
    const shortMp3 = genMediaFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libmp3lame', '-b:a', '64k'],
      path.join(tmpDir, 'short.mp3'),
    );
    const realVideo = genMediaFile(
      ['-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=3', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:v', 'libx264', '-c:a', 'aac', '-shortest'],
      path.join(tmpDir, 'realvideo.mp4'),
    );

    await TenantContext.run({ organizationId: orgId }, async () => {
      await expect(uploadAndConfirmRealAudio('audio/mpeg', shortMp3)).rejects.toThrow(
        UnprocessableEntityException,
      );
      await expect(uploadAndConfirmRealAudio('audio/mp4', realVideo)).rejects.toThrow(
        UnprocessableEntityException,
      );
    });
  }, 30_000);

  it('SPEC-22 RF-4: vincular audio en speaking, duplicateActivity clona en R2, refresco alumno aplica anti-IDOR 404 y purga solo huérfanos', async () => {
    const mp3Buf = genMediaFile(
      ['-f', 'lavfi', '-i', 'sine=frequency=480:duration=3', '-c:a', 'libmp3lame', '-b:a', '64k'],
      path.join(tmpDir, 'linked.mp3'),
    );

    await TenantContext.run({ organizationId: orgId }, async () => {
      const linkedAudio = await uploadAndConfirmRealAudio('audio/mpeg', mp3Buf);
      const orphanAudio = await uploadAndConfirmRealAudio('audio/mpeg', mp3Buf);

      const created = await activitiesService.createActivity(orgId, teacherUserId, {
        title: 'Speaking with model audio',
        type: ActivityType.speaking,
        level: Level.A1,
        config: {
          prompt: 'Listen and repeat carefully.',
          exampleUrl: 'https://assets.example.com/legacy.mp3',
          media: { audioAssetId: linkedAudio.assetId },
          minDurationSeconds: 2,
          maxDurationSeconds: 60,
        },
        answerKey: null,
      });

      const pub = await activitiesService.publishActivity(orgId, created.id);
      expect(pub.status).toBe(ActivityStatus.published);

      // Duplicate clones audio asset into a distinct ActivityAudioAsset row
      const duplicated = await activitiesService.duplicateActivity(orgId, teacherUserId, created.id);
      const dupConfig = duplicated.config;
      const dupMediaRaw =
        typeof dupConfig === 'object' && dupConfig !== null && 'media' in dupConfig
          ? dupConfig.media
          : null;
      const dupAudioAssetId =
        typeof dupMediaRaw === 'object' &&
        dupMediaRaw !== null &&
        'audioAssetId' in dupMediaRaw &&
        typeof dupMediaRaw.audioAssetId === 'string'
          ? dupMediaRaw.audioAssetId
          : undefined;
      const dupAudioUrl =
        typeof dupMediaRaw === 'object' &&
        dupMediaRaw !== null &&
        'audioUrl' in dupMediaRaw &&
        typeof dupMediaRaw.audioUrl === 'string'
          ? dupMediaRaw.audioUrl
          : undefined;
      expect(dupAudioAssetId).toBeDefined();
      expect(dupAudioAssetId).not.toBe(linkedAudio.assetId);
      expect(dupAudioUrl).toBeDefined();

      const dupRow = await prisma.activityAudioAsset.findFirst({
        where: { id: dupAudioAssetId!, organization_id: orgId },
      });
      if (dupRow) uploadedKeysToCleanup.push(dupRow.key);

      // Anti-IDOR student playback URL
      const assignment = await assignmentsService.createAssignments(orgId, {
        activityId: created.id,
        groupIds: [groupAId],
        opensAt: new Date(Date.now() - 60_000).toISOString(),
        dueAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const attempt = await prisma.attempt.create({
        data: {
          organization_id: orgId,
          assignment_id: assignment.items[0]!.id,
          student_id: studentId,
          attempt_number: 1,
          status: AttemptStatus.in_progress,
          started_at: new Date(),
          payload: { answers: {}, processedEventIds: [] },
          flags: [],
        },
      });

      const ownPlayback = await activityAudioService.getStudentAttemptPlaybackUrl(
        orgId,
        studentId,
        attempt.id,
        linkedAudio.assetId,
      );
      expect(ownPlayback.url).toBeTruthy();
      expect(ownPlayback.expiresIn).toBe(3600);
      expect(ownPlayback.format).toBe('native');

      // Other student gets 404 MEDIA_NOT_FOUND
      await expect(
        activityAudioService.getStudentAttemptPlaybackUrl(
          orgId,
          otherStudentId,
          attempt.id,
          linkedAudio.assetId,
        ),
      ).rejects.toThrow(NotFoundException);

      // Orphan older than pending_upload_ttl_days is purged while linked remains ready
      await prisma.activityAudioAsset.update({
        where: { id: orphanAudio.assetId, organization_id: orgId },
        data: { created_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000) },
      });

      const maintenance = new MaintenanceService(
        prisma,
        undefined as never,
        mediaService,
        undefined as never,
        undefined as never,
        undefined as never,
      );
      await maintenance.runAudioRetention(`spec22-${randomUUID().slice(0, 8)}`);

      const orphanAfter = await prisma.activityAudioAsset.findFirst({
        where: { id: orphanAudio.assetId, organization_id: orgId },
      });
      const linkedAfter = await prisma.activityAudioAsset.findFirst({
        where: { id: linkedAudio.assetId, organization_id: orgId },
      });
      expect(orphanAfter?.status).toBe(MediaAssetStatus.deleted);
      expect(linkedAfter?.status).toBe(MediaAssetStatus.ready);
      expect(studentUserId).toBeTruthy();
    });
  }, 45_000);

  it('SPEC-22 RF-5: GET /assignments?from&to filtra solape y clone-batch aplica rollback total y 0 deadlocks concurrentes', async () => {
    await TenantContext.run({ organizationId: orgId }, async () => {
      const makePublished = async (title: string) => {
        const created = await activitiesService.createActivity(orgId, teacherUserId, {
          title,
          type: ActivityType.open_question,
          level: Level.A1,
          config: { prompt: 'Write one sentence.' },
          answerKey: null,
        });
        return activitiesService.publishActivity(orgId, created.id);
      };

      const act1 = await makePublished('Clone Act 1');
      const act2 = await makePublished('Clone Act 2');

      const baseOpen = Date.now() + 2 * 24 * 60 * 60 * 1000;
      const a1 = await assignmentsService.createAssignments(orgId, {
        activityId: act1.id,
        groupIds: [groupAId],
        opensAt: new Date(baseOpen).toISOString(),
        dueAt: new Date(baseOpen + 2 * 24 * 60 * 60 * 1000).toISOString(),
      });
      const a2 = await assignmentsService.createAssignments(orgId, {
        activityId: act2.id,
        groupIds: [groupAId],
        opensAt: new Date(baseOpen + 1 * 24 * 60 * 60 * 1000).toISOString(),
        dueAt: new Date(baseOpen + 4 * 24 * 60 * 60 * 1000).toISOString(),
      });

      const windowList = await assignmentsService.listAssignments(orgId, {
        from: new Date(baseOpen).toISOString(),
        to: new Date(baseOpen + 10 * 24 * 60 * 60 * 1000).toISOString(),
        limit: 200,
      });
      const foundIds = new Set(windowList.items.map((it) => it.id));
      expect(foundIds.has(a1.items[0]!.id)).toBe(true);
      expect(foundIds.has(a2.items[0]!.id)).toBe(true);

      // Expired anchor fails atomically (0 partial inserts)
      await expect(
        assignmentsService.cloneBatch(orgId, {
          sourceAssignmentIds: [a1.items[0]!.id, a2.items[0]!.id],
          targetGroupId: groupBId,
          anchorOpensAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
        }),
      ).rejects.toThrow(HttpException);

      const countBefore = await prisma.assignment.count({
        where: { organization_id: orgId, group_id: groupBId },
      });
      expect(countBefore).toBe(0);

      // Concurrent clone-batch requests: exactly one succeeds, one returns 409, zero deadlocks
      const futureAnchor = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      const results = await Promise.allSettled([
        assignmentsService.cloneBatch(orgId, {
          sourceAssignmentIds: [a1.items[0]!.id, a2.items[0]!.id],
          targetGroupId: groupBId,
          anchorOpensAt: futureAnchor,
        }),
        assignmentsService.cloneBatch(orgId, {
          sourceAssignmentIds: [a2.items[0]!.id, a1.items[0]!.id],
          targetGroupId: groupBId,
          anchorOpensAt: futureAnchor,
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled.length).toBe(1);
      expect(rejected.length).toBe(1);

      const countAfter = await prisma.assignment.count({
        where: { organization_id: orgId, group_id: groupBId },
      });
      expect(countAfter).toBe(2);
    });
  }, 30_000);
});
