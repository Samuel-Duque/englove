import {
  Injectable,
  Logger,
  Optional,
  BadRequestException,
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ReviewAudioAsset } from '@prisma/client';
import {
  ActivityType,
  AttemptStatus,
  MediaAssetStatus,
  REVIEW_AUDIO_MAX_BYTES,
  REVIEW_AUDIO_MAX_SECONDS,
  REVIEW_AUDIO_MIN_SECONDS,
  ReviewAudioConfirmResponse,
  ReviewAudioPlaybackUrlResponse,
  ReviewAudioUploadUrlResponse,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ObservabilityService } from '../common/observability/observability.service';
import {
  assertConvertedObjectAvailableHelper,
  closeReadStreamSafely,
  deleteStorageObjectWithStaging,
  downloadObjectToTempFile,
  extractConfirmedHashPrefix,
  isS3NotFoundError,
  toConvertedKey,
  unlinkFileSilently,
} from './media-storage.helper';
import { ProbeDurationResult, executeProbeDuration } from './media-probe.helper';
import { checkFfmpegBinaryAvailable, runFfmpegAudioTranscode } from './media-transcode.helper';
import { SerialAudioTranscodeQueue } from './serial-audio-transcode.queue';

const ALLOWED_BASE_MIME_TYPES = new Set(['audio/webm', 'audio/mp4', 'audio/ogg']);

function normalizeBaseMimeType(mimeType: string): string {
  return mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
}

function resolveTeacherAudioExtension(baseMimeType: string): string {
  if (baseMimeType === 'audio/mp4') return '.mp4';
  if (baseMimeType === 'audio/ogg') return '.ogg';
  return '.webm';
}

@Injectable()
export class ReviewAudioService {
  private readonly logger = new Logger(ReviewAudioService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly serialQueue: SerialAudioTranscodeQueue;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Optional() serialQueue?: SerialAudioTranscodeQueue,
    @Optional() private readonly observability?: ObservabilityService,
  ) {
    this.serialQueue = serialQueue ?? new SerialAudioTranscodeQueue(this.observability);
    this.serialQueue.registerHandler('review_audio_asset', {
      transcode: (assetId) => this.transcodeAsset(assetId),
      readRetryState: (assetId) =>
        // guardrails-ignore G-A11: consulta de reintento por ID interno del worker serial
        this.prisma.reviewAudioAsset.findUnique({
          where: { id: assetId },
          select: { transcode_attempts: true, transcode_failed_at: true },
        }),
    });

    const accountId = this.configService.get<string>('R2_ACCOUNT_ID') || 'mock-account';
    const accessKeyId = this.configService.get<string>('R2_ACCESS_KEY_ID') || 'mock-key';
    const secretAccessKey = this.configService.get<string>('R2_SECRET_ACCESS_KEY') || 'mock-secret';
    this.bucketName = this.configService.get<string>('R2_BUCKET_NAME') || 'upward-english-dev';
    const r2Endpoint = this.configService.get<string>('R2_ENDPOINT');
    const endpoint = r2Endpoint || `https://${accountId}.r2.cloudflarestorage.com`;

    this.s3Client = new S3Client({
      endpoint,
      region: 'auto',
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: Boolean(r2Endpoint),
    });
  }

  async deleteFile(key: string): Promise<void> {
    return deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
  }

  async createUploadUrl(
    organizationId: string,
    teacherUserId: string,
    attemptId: string,
    input: { mimeType: string; sizeBytes: number },
  ): Promise<ReviewAudioUploadUrlResponse> {
    if (input.sizeBytes > REVIEW_AUDIO_MAX_BYTES) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'AUDIO_FILE_TOO_LARGE',
        message: 'La nota de voz supera el tamaño máximo de 5 MB',
      });
    }

    const baseMime = normalizeBaseMimeType(input.mimeType);
    if (!ALLOWED_BASE_MIME_TYPES.has(baseMime)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Formato de audio no permitido. Usa audio/webm, audio/mp4 o audio/ogg',
      });
    }

    const attempt = await this.prisma.attempt.findFirst({
      where: { id: attemptId, organization_id: organizationId },
      include: {
        assignment: { include: { activity: { select: { id: true, type: true } } } },
      },
    });

    if (!attempt || !attempt.assignment || attempt.assignment.activity.type === ActivityType.game) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento de actividad asignada no encontrado',
      });
    }

    if (
      attempt.status !== AttemptStatus.pending_review &&
      attempt.status !== AttemptStatus.graded
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'INVALID_ATTEMPT_STATUS',
        message: 'El intento no está en un estado válido para adjuntar nota de voz',
      });
    }

    const pendingAssets = await this.prisma.reviewAudioAsset.findMany({
      where: {
        organization_id: organizationId,
        attempt_id: attempt.id,
        status: MediaAssetStatus.pending_upload,
      },
      orderBy: { created_at: 'asc' },
    });

    if (pendingAssets.length >= 5) {
      const toDelete = pendingAssets.slice(0, pendingAssets.length - 4);
      await this.prisma.reviewAudioAsset.updateMany({
        where: {
          id: { in: toDelete.map((a) => a.id) },
          organization_id: organizationId,
        },
        data: { status: MediaAssetStatus.pending_delete },
      });
    }

    const assetId = randomUUID();
    const ext = resolveTeacherAudioExtension(baseMime);
    const key = `org/${organizationId}/review-audio/${attempt.id}/${assetId}${ext}`;

    await this.prisma.reviewAudioAsset.create({
      data: {
        id: assetId,
        organization_id: organizationId,
        attempt_id: attempt.id,
        uploaded_by: teacherUserId,
        key,
        mime_type: baseMime,
        size_bytes: BigInt(input.sizeBytes),
        status: MediaAssetStatus.pending_upload,
      },
    });

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: input.mimeType,
      ContentLength: input.sizeBytes,
    });

    const expiresSeconds = 600;
    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: expiresSeconds });

    return {
      assetId,
      uploadUrl,
      expiresAt: new Date(Date.now() + expiresSeconds * 1000).toISOString(),
    };
  }

  async confirmUpload(
    organizationId: string,
    assetId: string,
  ): Promise<ReviewAudioConfirmResponse> {
    const asset = await this.prisma.reviewAudioAsset.findFirst({
      where: { id: assetId, organization_id: organizationId },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Nota de voz no encontrada',
      });
    }

    if (
      asset.status === MediaAssetStatus.deleted ||
      asset.status === MediaAssetStatus.pending_delete
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'La nota de voz no está disponible',
      });
    }

    if (asset.status === MediaAssetStatus.ready) {
      const readyAsset = await this.validateReadyAsset(organizationId, asset);
      return {
        assetId: readyAsset.id,
        status: MediaAssetStatus.ready,
        durationSeconds: readyAsset.duration_seconds ?? 0,
      };
    }

    const actualSize = await this.resolveUploadedSizeBytes(organizationId, asset);
    if (actualSize <= 0) {
      await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_MEDIA_FORMAT',
        message: 'No pudimos validar el formato de la nota de voz',
      });
    }

    const originalStagingKey = asset.key;
    let probeResult: ProbeDurationResult;
    try {
      probeResult = await this.serialQueue.runWithProbeSlot(() =>
        executeProbeDuration({
          s3Client: this.s3Client,
          bucketName: this.bucketName,
          key: originalStagingKey,
          logger: this.logger,
          maxBytes: REVIEW_AUDIO_MAX_BYTES,
          maxBytesMessage: 'La nota de voz supera el tamaño máximo de 5 MB',
          invalidFormatCode: 'INVALID_MEDIA_FORMAT',
        }),
      );
    } catch (err: unknown) {
      if (err instanceof ServiceUnavailableException) {
        throw err;
      }
      if (err instanceof PayloadTooLargeException) {
        await this.deleteFile(originalStagingKey).catch(() => {});
      }
      await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw err;
    }

    const { duration } = probeResult;
    const confirmedKeyToPromote =
      probeResult.confirmedKey && probeResult.confirmedKey !== originalStagingKey
        ? probeResult.confirmedKey
        : undefined;

    if (duration < REVIEW_AUDIO_MIN_SECONDS || duration > REVIEW_AUDIO_MAX_SECONDS) {
      if (confirmedKeyToPromote) {
        await this.deleteFile(confirmedKeyToPromote).catch(() => {});
      }
      await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      if (duration < REVIEW_AUDIO_MIN_SECONDS) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'AUDIO_IMPLAUSIBLE_DURATION',
          message: 'La grabación es muy corta. Graba al menos 2 segundos',
        });
      }
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'AUDIO_EXCEEDS_MAX_DURATION',
        message: 'La nota de voz supera el máximo de 1 minuto y 30 segundos',
      });
    }

    const durationSeconds = Math.round(duration);
    let updated: ReviewAudioAsset;
    try {
      updated = await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: {
          ...(confirmedKeyToPromote && probeResult.byteLength !== undefined
            ? { key: confirmedKeyToPromote, size_bytes: BigInt(probeResult.byteLength) }
            : {}),
          status: MediaAssetStatus.ready,
          duration_seconds: durationSeconds,
        },
      });
    } catch (txErr: unknown) {
      if (confirmedKeyToPromote) {
        await this.deleteFile(confirmedKeyToPromote).catch(() => {});
      }
      throw txErr;
    }

    if (confirmedKeyToPromote) {
      await this.deleteFile(originalStagingKey).catch(() => {});
    }

    this.serialQueue.enqueue('review_audio_asset', updated.id);

    return {
      assetId: updated.id,
      status: MediaAssetStatus.ready,
      durationSeconds,
    };
  }

  async getTeacherPlaybackUrl(
    organizationId: string,
    attemptId: string,
  ): Promise<ReviewAudioPlaybackUrlResponse> {
    const attempt = await this.prisma.attempt.findFirst({
      where: {
        id: attemptId,
        organization_id: organizationId,
        assignment_id: { not: null },
      },
      include: {
        review: {
          include: {
            audio_asset: true,
          },
        },
      },
    });

    const audio = attempt?.review?.audio_asset ?? null;
    if (!audio || audio.status !== MediaAssetStatus.ready) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'La nota de voz ya no está disponible',
      });
    }

    return this.buildPlaybackUrlResponse(audio);
  }

  async getStudentPlaybackUrl(
    organizationId: string,
    studentId: string,
    attemptId: string,
  ): Promise<ReviewAudioPlaybackUrlResponse> {
    const attempt = await this.prisma.attempt.findFirst({
      where: {
        id: attemptId,
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.graded,
        assignment_id: { not: null },
      },
      include: {
        review: {
          include: {
            audio_asset: true,
          },
        },
      },
    });

    const audio = attempt?.review?.audio_asset ?? null;
    if (!audio || audio.status !== MediaAssetStatus.ready) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'La nota de voz ya no está disponible',
      });
    }

    return this.buildPlaybackUrlResponse(audio);
  }

  private async buildPlaybackUrlResponse(
    asset: ReviewAudioAsset,
  ): Promise<ReviewAudioPlaybackUrlResponse> {
    const key = asset.converted_key ?? asset.key;
    const isConverted = Boolean(asset.converted_key);
    const format = isConverted ? 'converted' : 'raw';
    const transcodeFailed = Boolean(asset.transcode_failed_at);
    const compatibilityWarning = !isConverted;

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
    });

    const expiresSeconds = 300;
    const url = await getSignedUrl(this.s3Client, command, { expiresIn: expiresSeconds });

    return {
      url,
      expiresAt: new Date(Date.now() + expiresSeconds * 1000).toISOString(),
      expiresIn: expiresSeconds,
      isConverted,
      transcodeFailed,
      durationSeconds: asset.duration_seconds ?? null,
      format,
      compatibilityWarning,
    };
  }

  private async resolveUploadedSizeBytes(
    organizationId: string,
    asset: ReviewAudioAsset,
  ): Promise<number> {
    let headRes;
    try {
      headRes = await this.s3Client.send(
        new HeadObjectCommand({
          Bucket: this.bucketName,
          Key: asset.key,
        }),
      );
    } catch (err: unknown) {
      if (isS3NotFoundError(err)) {
        throw new ConflictException({
          statusCode: 409,
          code: 'MEDIA_NOT_AVAILABLE',
          message: 'La nota de voz no fue subida correctamente a almacenamiento',
        });
      }
      throw err;
    }

    const actualSize = Number(headRes?.ContentLength ?? asset.size_bytes);
    if (actualSize > REVIEW_AUDIO_MAX_BYTES) {
      await this.deleteFile(asset.key).catch(() => {});
      await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'AUDIO_FILE_TOO_LARGE',
        message: 'La nota de voz supera el tamaño máximo de 5 MB',
      });
    }
    return actualSize;
  }

  private async validateReadyAsset(
    organizationId: string,
    asset: ReviewAudioAsset,
  ): Promise<ReviewAudioAsset> {
    if (typeof asset.converted_key === 'string' && asset.converted_key.length > 0) {
      await assertConvertedObjectAvailableHelper(
        this.s3Client,
        this.bucketName,
        asset.converted_key,
      );
      return asset;
    }
    if (typeof asset.key === 'string' && extractConfirmedHashPrefix(asset.key) !== null) {
      try {
        const headRes = await this.s3Client.send(
          new HeadObjectCommand({ Bucket: this.bucketName, Key: asset.key }),
        );
        if (Number(headRes?.ContentLength ?? -1) !== Number(asset.size_bytes)) {
          throw new ConflictException({
            statusCode: 409,
            code: 'MEDIA_NOT_AVAILABLE',
            message: 'La nota de voz confirmada no está disponible',
          });
        }
      } catch (err: unknown) {
        if (err instanceof ConflictException) throw err;
        if (isS3NotFoundError(err)) {
          const refreshed = await this.prisma.reviewAudioAsset.findFirst({
            where: { id: asset.id, organization_id: organizationId },
          });
          if (
            refreshed &&
            refreshed.status === MediaAssetStatus.ready &&
            typeof refreshed.converted_key === 'string' &&
            refreshed.converted_key.length > 0
          ) {
            await assertConvertedObjectAvailableHelper(
              this.s3Client,
              this.bucketName,
              refreshed.converted_key,
            );
            return refreshed;
          }
          throw new ConflictException({
            statusCode: 409,
            code: 'MEDIA_NOT_AVAILABLE',
            message: 'La nota de voz confirmada no está disponible',
          });
        }
        throw err;
      }
    }
    return asset;
  }

  private async transcodeAsset(assetId: string): Promise<void> {
    // guardrails-ignore G-A11: tarea en segundo plano procesada por id interno de ReviewAudioAsset
    const asset = await this.prisma.reviewAudioAsset.findUnique({ where: { id: assetId } });

    if (
      !asset ||
      asset.status !== MediaAssetStatus.ready ||
      asset.converted_key ||
      asset.transcode_failed_at
    ) {
      return;
    }

    if (asset.transcode_attempts >= 3) {
      await this.prisma.reviewAudioAsset.update({
        where: { id: asset.id, organization_id: asset.organization_id },
        data: { transcode_failed_at: new Date() },
      });
      this.observability?.captureOperationalAlert('media', 'review_audio_transcode_exhausted', {
        assetId: asset.id,
        organizationId: asset.organization_id,
      });
      return;
    }

    await this.prisma.reviewAudioAsset.update({
      where: { id: asset.id, organization_id: asset.organization_id },
      data: { transcode_attempts: { increment: 1 } },
    });

    const convertedKey = toConvertedKey(asset.key);
    const ffmpegAvailable = await checkFfmpegBinaryAvailable();
    if (!ffmpegAvailable) {
      this.logger.warn(
        `ffmpeg no disponible en este entorno. ReviewAudioAsset ${asset.id} conservará raw como fallback`,
      );
      return;
    }

    const tmpDir = os.tmpdir();
    const rawLocalPath = path.join(tmpDir, `review_raw_${asset.id}.tmp`);
    const convertedLocalPath = path.join(tmpDir, `review_conv_${asset.id}.mp4`);

    try {
      const downloadedSha256 = await downloadObjectToTempFile({
        s3Client: this.s3Client,
        bucketName: this.bucketName,
        key: asset.key,
        destPath: rawLocalPath,
        maxBytes: REVIEW_AUDIO_MAX_BYTES,
        maxBytesMessage: 'La nota de voz supera el tamaño máximo de 5 MB',
        writeEmptyWhenMissingBody: true,
      });

      const expectedPrefix = extractConfirmedHashPrefix(asset.key);
      if (expectedPrefix && !downloadedSha256.startsWith(expectedPrefix)) {
        await this.prisma.reviewAudioAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { status: MediaAssetStatus.pending_delete },
        });
        throw new Error('Confirmed review audio digest mismatch before transcode');
      }

      await runFfmpegAudioTranscode(rawLocalPath, convertedLocalPath);

      const convertedStat = fs.statSync(convertedLocalPath);
      const convertedStream = fs.createReadStream(convertedLocalPath);
      convertedStream.on('error', () => {
        // Error esperado si el descriptor se destruye antes de completar lectura
      });
      try {
        await this.s3Client.send(
          new PutObjectCommand({
            Bucket: this.bucketName,
            Key: convertedKey,
            ContentType: 'audio/mp4',
            Body: convertedStream,
            ContentLength: convertedStat.size,
          }),
        );
      } finally {
        await closeReadStreamSafely(convertedStream);
      }

      const persisted = await this.prisma.reviewAudioAsset.updateMany({
        where: {
          id: asset.id,
          organization_id: asset.organization_id,
          status: MediaAssetStatus.ready,
        },
        data: { converted_key: convertedKey },
      });

      if (persisted.count === 0) {
        await this.deleteFile(convertedKey).catch(() => {});
        return;
      }

      await this.deleteFile(asset.key);
    } catch (err: unknown) {
      if (asset.transcode_attempts + 1 >= 3) {
        await this.prisma.reviewAudioAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { transcode_failed_at: new Date() },
        });
      }
      throw err;
    } finally {
      unlinkFileSilently(rawLocalPath);
      unlinkFileSilently(convertedLocalPath);
    }
  }
}
