import { describe, it, expect, vi, afterEach } from 'vitest';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { Readable } from 'node:stream';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ActivityType,
  AttemptStatus,
  MediaAssetStatus,
  REVIEW_AUDIO_MAX_BYTES,
  Role,
} from '@upward-english/shared';
import { SerialAudioTranscodeQueue } from '../src/media/serial-audio-transcode.queue';
import { ReviewAudioService } from '../src/media/review-audio.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { MeFeedbackController } from '../src/reviews/me-feedback.controller';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { executeStudentDeleteCascade } from '../src/students/student-cascade.helper';
import { Logger } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';
import { ReviewsController } from '../src/reviews/reviews.controller';

function generateSyntheticAudioFile(durationSeconds: number, filePath: string): Buffer {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `sine=frequency=440:duration=${durationSeconds}`,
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

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SPEC-19 RF-3 a RF-7: pruebas unitarias e integración de audio docente', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const otherOrgId = '22222222-2222-4222-8222-222222222222';
  const teacherId = '33333333-3333-4333-8333-333333333333';
  const studentId = '44444444-4444-4444-8444-444444444444';
  const otherStudentId = '55555555-5555-4555-8555-555555555555';
  const attemptId = '66666666-6666-4666-8666-666666666666';
  const reviewId = '77777777-7777-4777-8777-777777777777';
  const assetId = '88888888-8888-4888-8888-888888888888';

  it('SPEC-19 RF-3: SerialAudioTranscodeQueue ejecuta estrictamente 1 proceso ffmpeg concurrente para MediaAsset y ReviewAudioAsset', async () => {
    const queue = new SerialAudioTranscodeQueue();
    let active = 0;
    let maxActive = 0;
    const order: string[] = [];

    const makeWork = (label: string, ms: number) => async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      order.push(`start:${label}`);
      await new Promise((resolve) => setTimeout(resolve, ms));
      order.push(`end:${label}`);
      active -= 1;
    };

    queue.registerHandler('media_asset', {
      transcode: (id) => makeWork(`media:${id}`, 25)(),
      readRetryState: async () => ({ transcode_attempts: 3, transcode_failed_at: new Date() }),
    });
    queue.registerHandler('review_audio_asset', {
      transcode: (id) => makeWork(`review:${id}`, 25)(),
      readRetryState: async () => ({ transcode_attempts: 3, transcode_failed_at: new Date() }),
    });

    queue.enqueue('media_asset', 'm1');
    queue.enqueue('review_audio_asset', 'r1');
    queue.enqueue('media_asset', 'm2');
    queue.enqueue('review_audio_asset', 'r2');

    await new Promise((resolve) => setTimeout(resolve, 180));

    expect(maxActive).toBe(1);
    expect(queue.getMetrics().peakConcurrentJobs).toBe(1);
    expect(order).toEqual([
      'start:media:m1',
      'end:media:m1',
      'start:review:r1',
      'end:review:r1',
      'start:media:m2',
      'end:media:m2',
      'start:review:r2',
      'end:review:r2',
    ]);
    queue.onModuleDestroy();
  });

  it('SPEC-19 RF-4: upload-url y confirm validan <= 5 MiB, ffprobe real 2..90 s y formato real sin tocar MediaAsset', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec19-probe-'));
    try {
      const validBuf = generateSyntheticAudioFile(3, path.join(tmpDir, 'valid.mp4'));
      const shortBuf = generateSyntheticAudioFile(1, path.join(tmpDir, 'short.mp4'));
      const longBuf = generateSyntheticAudioFile(92, path.join(tmpDir, 'long.mp4'));

      const store = new Map<string, Buffer>();
      const mediaAssetUpdateSpy = vi.fn();
      const reviewAssetRow = {
        id: assetId,
        organization_id: orgId,
        review_id: null,
        attempt_id: attemptId,
        uploaded_by: teacherId,
        key: `org/${orgId}/review-audio/${attemptId}/${assetId}.mp4`,
        converted_key: null,
        mime_type: 'audio/mp4',
        duration_seconds: null,
        size_bytes: BigInt(validBuf.length),
        status: MediaAssetStatus.pending_upload,
        transcode_attempts: 0,
        transcode_failed_at: null,
        retention_until: null,
        deleted_at: null,
        created_at: new Date(),
        updated_at: new Date(),
      };

      const prismaMock = {
        attempt: {
          findFirst: vi.fn().mockResolvedValue({
            id: attemptId,
            organization_id: orgId,
            status: AttemptStatus.pending_review,
            assignment: { activity: { id: 'act-1', type: ActivityType.speaking } },
          }),
        },
        mediaAsset: {
          update: mediaAssetUpdateSpy,
          updateMany: mediaAssetUpdateSpy,
        },
        reviewAudioAsset: {
          findMany: vi.fn().mockResolvedValue([]),
          create: vi.fn().mockResolvedValue(reviewAssetRow),
          findFirst: vi.fn().mockImplementation(async () => ({ ...reviewAssetRow })),
          update: vi.fn().mockImplementation(async (args: { data: Record<string, unknown> }) => {
            Object.assign(reviewAssetRow, args.data);
            return { ...reviewAssetRow };
          }),
          updateMany: vi.fn().mockResolvedValue({ count: 1 }),
          findUnique: vi.fn().mockImplementation(async () => ({ ...reviewAssetRow })),
        },
      };

      const queue = new SerialAudioTranscodeQueue();
      const service = new ReviewAudioService(
        prismaMock as unknown as PrismaService,
        new ConfigService({ R2_ENDPOINT: 'http://127.0.0.1:9000', R2_BUCKET_NAME: 'test-bucket' }),
        queue,
      );
      queue.onModuleDestroy(); // Avoid background ffmpeg run during unit assertions

      vi.spyOn(service['s3Client'], 'send').mockImplementation(async (command: unknown) => {
        const cmd = command as { constructor?: { name?: string }; input?: { Key?: string; Body?: NodeJS.ReadableStream } };
        const name = cmd?.constructor?.name;
        const key = cmd?.input?.Key ?? '';
        if (name === 'HeadObjectCommand') {
          const buf = store.get(key);
          if (!buf) {
            throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
          }
          return { ContentLength: buf.length };
        }
        if (name === 'GetObjectCommand') {
          const buf = store.get(key);
          if (!buf) {
            throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
          }
          return { Body: Readable.from(buf) };
        }
        if (name === 'PutObjectCommand') {
          if (cmd.input?.Body && typeof cmd.input.Body !== 'string') {
            store.set(key, Buffer.from(validBuf));
          }
          return {};
        }
        if (name === 'DeleteObjectCommand') {
          store.delete(key);
          return {};
        }
        return {};
      });

      // > 5 MiB => 413 AUDIO_FILE_TOO_LARGE
      await expect(
        service.createUploadUrl(orgId, teacherId, attemptId, {
          mimeType: 'audio/mp4',
          sizeBytes: REVIEW_AUDIO_MAX_BYTES + 1,
        }),
      ).rejects.toThrow(PayloadTooLargeException);

      // Valid upload-url
      const uploadRes = await service.createUploadUrl(orgId, teacherId, attemptId, {
        mimeType: 'audio/mp4',
        sizeBytes: validBuf.length,
      });
      expect(uploadRes.assetId).toBeTruthy();

      // Corrupt => 422 INVALID_MEDIA_FORMAT
      store.set(reviewAssetRow.key, Buffer.from('not-a-valid-audio-file'));
      reviewAssetRow.status = MediaAssetStatus.pending_upload;
      await expect(service.confirmUpload(orgId, assetId)).rejects.toThrow(
        UnprocessableEntityException,
      );
      try {
        reviewAssetRow.status = MediaAssetStatus.pending_upload;
        await service.confirmUpload(orgId, assetId);
      } catch (err: unknown) {
        expect((err as UnprocessableEntityException).getResponse()).toMatchObject({
          code: 'INVALID_MEDIA_FORMAT',
        });
      }

      // < 2 s => 422 AUDIO_IMPLAUSIBLE_DURATION
      store.set(reviewAssetRow.key, shortBuf);
      reviewAssetRow.status = MediaAssetStatus.pending_upload;
      await expect(service.confirmUpload(orgId, assetId)).rejects.toMatchObject({
        response: { code: 'AUDIO_IMPLAUSIBLE_DURATION' },
      });

      // > 90 s => 422 AUDIO_EXCEEDS_MAX_DURATION
      store.set(reviewAssetRow.key, longBuf);
      reviewAssetRow.status = MediaAssetStatus.pending_upload;
      await expect(service.confirmUpload(orgId, assetId)).rejects.toMatchObject({
        response: { code: 'AUDIO_EXCEEDS_MAX_DURATION' },
      });

      // Valid 3 s => 200 ready sin tocar MediaAsset
      store.set(reviewAssetRow.key, validBuf);
      reviewAssetRow.status = MediaAssetStatus.pending_upload;
      const confirmed = await service.confirmUpload(orgId, assetId);
      expect(confirmed.status).toBe(MediaAssetStatus.ready);
      expect(confirmed.durationSeconds).toBeGreaterThanOrEqual(2);
      expect(confirmed.durationSeconds).toBeLessThanOrEqual(90);
      expect(mediaAssetUpdateSpy).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 30_000);

  it('SPEC-19 RF-5: submitReview vincula, reemplaza y quita nota de voz, exige comentario en manuales y permite solo audio en autocalificados', async () => {
    const newAudioId = '99999999-9999-4999-8999-999999999999';
    const reviewAudioFindFirst = vi.fn().mockResolvedValue({
      id: newAudioId,
      organization_id: orgId,
      attempt_id: attemptId,
      review_id: null,
      status: MediaAssetStatus.ready,
    });
    const reviewAudioUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const reviewAudioUpdate = vi.fn().mockResolvedValue({ id: newAudioId });

    const tx = {
      $queryRaw: vi.fn().mockResolvedValue([{ id: attemptId, status: AttemptStatus.graded }]),
      review: {
        findFirst: vi.fn().mockResolvedValue({
          id: reviewId,
          comment: null,
          stickers: [],
          audio_asset: null,
        }),
        update: vi.fn().mockResolvedValue({ id: reviewId }),
        create: vi.fn().mockResolvedValue({ id: reviewId }),
      },
      reviewAudioAsset: {
        findFirst: reviewAudioFindFirst,
        updateMany: reviewAudioUpdateMany,
        update: reviewAudioUpdate,
      },
      progressEvent: { create: vi.fn() },
    };

    const prismaMock = {
      attempt: {
        findFirst: vi.fn().mockResolvedValue({
          id: attemptId,
          organization_id: orgId,
          student_id: studentId,
          status: AttemptStatus.graded,
          score: new Prisma.Decimal(4.5),
          graded_at: new Date('2026-12-25T12:00:00.000Z'),
          student: { id: studentId, age_segment: 'kids', user: { name: 'Ana', email: 'ana@test.local' } },
          assignment: {
            id: 'asg-1',
            due_at: new Date('2026-12-30T12:00:00.000Z'),
            cancelled_at: null,
            group: { id: 'grp-1', name: 'Grupo A1' },
            activity: { id: 'act-1', title: 'Fill Blank Test', type: ActivityType.fill_blank },
          },
          review: { id: reviewId, comment: null, stickers: [], audio_asset: null },
          media_assets: [],
        }),
      },
      $transaction: vi.fn(async (cb: (client: unknown) => Promise<unknown>) => cb(tx)),
    };

    const service = new ReviewsService(
      prismaMock as unknown as PrismaService,
      { getConfiguration: vi.fn().mockResolvedValue({ config: { retention_days: 30 } }) } as never,
      { evaluateBadges: vi.fn().mockResolvedValue(undefined) } as never,
      { sendMail: vi.fn().mockResolvedValue({ status: 'sent' }) } as never,
      new ConfigService({ WEB_BASE_URL: 'http://localhost:3000' }),
    );
    vi.spyOn(service, 'getReviewDetail').mockResolvedValue({} as never);

    // Autocalificado con solo nota de voz docente => permitido
    await service.submitReview(orgId, teacherId, attemptId, {
      teacherAudioAssetId: newAudioId,
    });
    expect(reviewAudioUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { review_id: null, status: MediaAssetStatus.pending_delete },
      }),
    );
    expect(reviewAudioUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: newAudioId, organization_id: orgId },
        data: expect.objectContaining({ review_id: reviewId }),
      }),
    );

    // Quitar nota de voz pasando null
    reviewAudioUpdateMany.mockClear();
    await service.submitReview(orgId, teacherId, attemptId, {
      comment: 'Excelente',
      teacherAudioAssetId: null,
    });
    expect(reviewAudioUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ review_id: reviewId }),
        data: { review_id: null, status: MediaAssetStatus.pending_delete },
      }),
    );

    // Actividad manual sin comentario pero con nota de voz => 400 COMMENT_REQUIRED
    prismaMock.attempt.findFirst.mockResolvedValueOnce({
      id: attemptId,
      organization_id: orgId,
      student_id: studentId,
      status: AttemptStatus.graded,
      score: new Prisma.Decimal(4.0),
      graded_at: new Date('2026-12-25T12:00:00.000Z'),
      student: { id: studentId, age_segment: 'kids', user: { name: 'Ana', email: 'ana@test.local' } },
      assignment: {
        id: 'asg-1',
        due_at: new Date('2026-12-30T12:00:00.000Z'),
        cancelled_at: null,
        group: { id: 'grp-1', name: 'Grupo A1' },
        activity: { id: 'act-1', title: 'Speaking Test', type: ActivityType.speaking },
      },
      review: { id: reviewId, comment: 'Previo', stickers: [], audio_asset: null },
      media_assets: [],
    });
    await expect(
      service.submitReview(orgId, teacherId, attemptId, {
        comment: '',
        teacherAudioAssetId: newAudioId,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('SPEC-19 RF-6: runAudioRetention purga ReviewAudioAsset vencidos/huérfanos y DELETE student borra ambos en R2', async () => {
    const deleteFile = vi.fn().mockResolvedValue(undefined);
    const updateReviewAudio = vi.fn().mockResolvedValue({});
    const deleteManyReviewAudio = vi.fn().mockResolvedValue({ count: 1 });

    const prismaRetentionMock = {
      organization: { findMany: vi.fn().mockResolvedValue([{ id: orgId }]) },
      scheduledJobRun: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({}),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      mediaAsset: { findMany: vi.fn().mockResolvedValue([]) },
      reviewAudioAsset: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: assetId,
            key: `org/${orgId}/review-audio/${attemptId}/${assetId}.mp4`,
            converted_key: `org/${orgId}/review-audio/${attemptId}/${assetId}_converted.mp4`,
          },
        ]),
        update: updateReviewAudio,
      },
    };

    const maintenance = new MaintenanceService(
      prismaRetentionMock as unknown as PrismaService,
      {} as never,
      { deleteFile } as never,
      { getConfiguration: vi.fn().mockResolvedValue({ config: { pending_upload_ttl_days: 7 } }) } as never,
      {} as never,
      {} as never,
    );

    await TenantContext.runBypass(() => maintenance.runAudioRetention('2026-12-25'));
    expect(deleteFile).toHaveBeenCalledTimes(2);
    expect(updateReviewAudio).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: MediaAssetStatus.deleted }),
      }),
    );

    // Cascade delete student removes both MediaAsset and ReviewAudioAsset from R2 and DB
    deleteFile.mockClear();
    const prismaCascadeMock = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: studentId,
          user_id: 'usr-1',
          user: { id: 'usr-1', name: 'Ana', email: 'ana@test.local', locked_until: null },
          memberships: [],
          attempts: [{ id: attemptId }],
          media_assets: [{ id: 'm-1', key: 'student/raw.webm', converted_key: 'student/conv.mp4' }],
        }),
      },
      mediaAsset: { updateMany: vi.fn(), update: vi.fn(), deleteMany: vi.fn() },
      reviewAudioAsset: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: assetId,
            key: 'teacher/raw.webm',
            converted_key: 'teacher/conv.mp4',
            status: MediaAssetStatus.ready,
          },
        ]),
        updateMany: vi.fn(),
        update: vi.fn(),
        deleteMany: deleteManyReviewAudio,
      },
      $transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          auditLog: { findMany: vi.fn().mockResolvedValue([]) },
          reviewAudioAsset: { deleteMany: deleteManyReviewAudio },
          review: { deleteMany: vi.fn() },
          progressEvent: { deleteMany: vi.fn() },
          badgeAward: { deleteMany: vi.fn() },
          attempt: { deleteMany: vi.fn() },
          groupMembership: { deleteMany: vi.fn() },
          mediaAsset: { deleteMany: vi.fn() },
          authSession: { deleteMany: vi.fn() },
          passwordResetToken: { deleteMany: vi.fn() },
          emailChangeRequest: { deleteMany: vi.fn() },
          student: { delete: vi.fn() },
          user: { delete: vi.fn() },
        }),
      ),
    };

    await executeStudentDeleteCascade({
      prisma: prismaCascadeMock as unknown as PrismaService,
      mediaService: { deleteFile } as never,
      logger: new Logger('test'),
      organizationId: orgId,
      studentId,
    });

    expect(deleteFile).toHaveBeenCalledWith('student/raw.webm');
    expect(deleteFile).toHaveBeenCalledWith('student/conv.mp4');
    expect(deleteFile).toHaveBeenCalledWith('teacher/raw.webm');
    expect(deleteFile).toHaveBeenCalledWith('teacher/conv.mp4');
    expect(deleteManyReviewAudio).toHaveBeenCalled();
  });

  it('SPEC-19 RF-7: reproducción firmada 300 s con anti-IDOR estricto (404 otro alumno/org) y roles declarados', async () => {
    const reflector = new Reflector();
    expect(reflector.get<Role[]>(ROLES_KEY, ReviewsController)).toEqual([Role.teacher]);
    expect(reflector.get<Role[]>(ROLES_KEY, MeFeedbackController)).toEqual([Role.student]);

    const readyAudio = {
      id: assetId,
      organization_id: orgId,
      attempt_id: attemptId,
      review_id: reviewId,
      key: `org/${orgId}/review-audio/${attemptId}/${assetId}.webm`,
      converted_key: `org/${orgId}/review-audio/${attemptId}/${assetId}_converted.mp4`,
      duration_seconds: 18,
      status: MediaAssetStatus.ready,
      transcode_failed_at: null,
    };

    const prismaMock = {
      attempt: {
        findFirst: vi.fn().mockImplementation(async (args: { where: Record<string, unknown> }) => {
          if (
            args.where.organization_id === orgId &&
            args.where.id === attemptId &&
            (args.where.student_id === undefined || args.where.student_id === studentId)
          ) {
            return { id: attemptId, review: { audio_asset: readyAudio } };
          }
          return null;
        }),
      },
      reviewAudioAsset: { findUnique: vi.fn() },
    };

    const queue = new SerialAudioTranscodeQueue();
    const service = new ReviewAudioService(
      prismaMock as unknown as PrismaService,
      new ConfigService({ R2_ENDPOINT: 'http://127.0.0.1:9000', R2_BUCKET_NAME: 'test-bucket' }),
      queue,
    );
    queue.onModuleDestroy();

    const teacherPlayback = await service.getTeacherPlaybackUrl(orgId, attemptId);
    expect(teacherPlayback.expiresIn).toBe(300);
    expect(teacherPlayback.isConverted).toBe(true);
    expect(teacherPlayback.format).toBe('converted');
    expect(teacherPlayback.url).toContain('X-Amz-Expires=300');

    const studentPlayback = await service.getStudentPlaybackUrl(orgId, studentId, attemptId);
    expect(studentPlayback.expiresIn).toBe(300);
    expect(studentPlayback.url).toContain('X-Amz-Expires=300');

    // Anti-IDOR: otro estudiante u otra organización => 404 MEDIA_NOT_FOUND
    await expect(service.getStudentPlaybackUrl(orgId, otherStudentId, attemptId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getStudentPlaybackUrl(otherOrgId, studentId, attemptId)).rejects.toThrow(
      NotFoundException,
    );
    await expect(service.getTeacherPlaybackUrl(otherOrgId, attemptId)).rejects.toThrow(
      NotFoundException,
    );

    // Media asset no disponible
    const pendingAudio = { ...readyAudio, status: MediaAssetStatus.pending_delete };
    prismaMock.attempt.findFirst.mockResolvedValueOnce({
      id: attemptId,
      review: { audio_asset: pendingAudio },
    });
    await expect(service.getStudentPlaybackUrl(orgId, studentId, attemptId)).rejects.toThrow(
      NotFoundException,
    );

    // Sanity check ConflictException import unused protection
    expect(ConflictException).toBeDefined();
  });
});
