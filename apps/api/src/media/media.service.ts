import {
  Injectable,
  Logger,
  Optional,
  OnModuleInit,
  OnModuleDestroy,
  NotFoundException,
  ConflictException,
  BadRequestException,
  UnauthorizedException,
  PayloadTooLargeException,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { PrismaService } from '../prisma/prisma.service';
import { AttemptStatus, MediaAsset } from '@prisma/client';
import { TenantContext } from '../common/tenant/tenant.context';
import { ObservabilityService } from '../common/observability/observability.service';
import { MediaUploadUrlDto } from './dto/media.dto';
import {
  MediaAssetStatus,
  MediaUploadUrlResponse,
  MediaPlaybackUrlResponse,
  MediaConfirmResponse,
  ActivityType,
} from '@upward-english/shared';
import {
  assertConvertedObjectAvailableHelper,
  closeReadStreamSafely,
  deleteStorageObjectWithStaging,
  downloadObjectToTempFile,
  extractConfirmedHashPrefix,
  isRecord,
  isS3NotFoundError,
  resolveRawAudioExtension,
  toConvertedKey,
  unlinkFileSilently,
} from './media-storage.helper';
import { ProbeDurationResult, executeProbeDuration } from './media-probe.helper';
import { checkFfmpegBinaryAvailable, runFfmpegAudioTranscode } from './media-transcode.helper';

export type { ProbeDurationResult };
export { resolveRawAudioExtension };

@Injectable()
export class MediaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MediaService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly transcodeQueue: string[] = [];
  private isProcessingQueue = false;
  private isShuttingDown = false;
  private activeProbes = 0;
  private readonly maxConcurrentProbes = 2;
  private readonly probeWaitQueue: Array<() => void> = [];
  private readonly retryTimers = new Set<ReturnType<typeof setTimeout>>();
  private totalTranscodeFailures = 0;
  private consecutiveTranscodeFailures = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly jwtService?: JwtService,
    @Optional() private readonly observability?: ObservabilityService,
  ) {
    this.observability?.registerMediaMetricsProvider(() => this.getQueueMetrics());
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

  async onModuleInit(): Promise<void> {
    try {
      // guardrails-ignore G-A06: recuperacion de arranque entre organizaciones en instancia unica
      const pendingConversions = await TenantContext.runBypass(() =>
        // guardrails-ignore G-A06: consulta global limitada a pendientes bajo bypass del worker de recuperación
        this.prisma.mediaAsset.findMany({
          where: {
            status: MediaAssetStatus.ready,
            converted_key: null,
            transcode_failed_at: null,
            transcode_attempts: { lt: 3 },
          },
          orderBy: { created_at: 'asc' },
          take: 50,
        }),
      );

      for (const asset of pendingConversions) {
        this.enqueueTranscode(asset.id);
      }
      if (pendingConversions.length > 0) {
        this.logger.log(`Recuperación de arranque: ${pendingConversions.length} conversiones encoladas`);
      }
    } catch {
      this.logger.error('No se pudieron recuperar las conversiones de audio pendientes al arrancar');
    }
  }

  onModuleDestroy(): void {
    this.isShuttingDown = true;
    for (const timer of this.retryTimers) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
  }

  getQueueMetrics(): {
    queuedCount: number;
    isProcessing: boolean;
    activeProbes: number;
    maxConcurrentProbes: number;
    totalTranscodeFailures: number;
    consecutiveTranscodeFailures: number;
  } {
    return {
      queuedCount: this.transcodeQueue.length,
      isProcessing: this.isProcessingQueue,
      activeProbes: this.activeProbes,
      maxConcurrentProbes: this.maxConcurrentProbes,
      totalTranscodeFailures: this.totalTranscodeFailures,
      consecutiveTranscodeFailures: this.consecutiveTranscodeFailures,
    };
  }

  verifyAttemptToken(
    token: string,
    studentId: string,
    organizationId: string,
    expectedAttemptId?: string,
  ): { attemptId: string; studentId: string; organizationId: string } {
    if (!token) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Token de intento ausente',
      });
    }

    // SEC-01: el attemptToken lo firma AttemptsService con JWT_SECRET; sin variable alternativa ni
    // fallback literal (G-C11). Se resuelve aquí para que un JWT_SECRET ausente o vacío falle de forma explícita.
    const jwtSecret = this.configService.getOrThrow<string>('JWT_SECRET');
    if (!jwtSecret.trim()) {
      throw new Error('JWT_SECRET configuration cannot be empty');
    }
    const jwt = this.jwtService || new JwtService({ secret: jwtSecret });
    let payload: {
      attemptId: string;
      studentId: string;
      organizationId: string;
      typ: string;
    };

    try {
      payload = jwt.verify(token, { secret: jwtSecret, ignoreExpiration: true });
    } catch {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Token de intento alterado o inválido',
      });
    }

    if (
      payload.studentId !== studentId ||
      payload.organizationId !== organizationId ||
      payload.typ !== 'attempt' ||
      (expectedAttemptId && payload.attemptId !== expectedAttemptId)
    ) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AUTH_UNAUTHORIZED',
        message: 'Token de intento discordante o tipo inválido',
      });
    }

    return payload;
  }

  private async markExpiredSpeakingAttemptAbandoned(
    organizationId: string,
    studentId: string,
    attempt: { id: string; status: AttemptStatus; flags: string[] },
  ): Promise<void> {
    if (
      attempt.status === AttemptStatus.in_progress ||
      attempt.status === AttemptStatus.abandoned
    ) {
      const currentFlags = attempt.flags || [];
      const newFlags = currentFlags.includes('offline_sync')
        ? currentFlags
        : [...currentFlags, 'offline_sync'];

      await this.prisma.attempt.update({
        where: { id: attempt.id, organization_id: organizationId, student_id: studentId },
        data: { status: 'abandoned', flags: newFlags },
      });
    }
  }

  async createUploadUrl(
    organizationId: string,
    studentId: string,
    dto: MediaUploadUrlDto,
    attemptToken?: string,
  ): Promise<MediaUploadUrlResponse> {
    if (attemptToken) {
      this.verifyAttemptToken(attemptToken, studentId, organizationId, dto.attemptId);
    }

    if (dto.sizeBytes > 10 * 1024 * 1024) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'PAYLOAD_TOO_LARGE',
        message: 'La grabación supera 10 MB',
      });
    }

    const attempt = await this.prisma.attempt.findFirst({
      where: { id: dto.attemptId, student_id: studentId, organization_id: organizationId },
      include: {
        assignment: { include: { activity: true } },
        previous_attempt: true,
      },
    });

    if (!attempt) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento no encontrado',
      });
    }

    const assignment = attempt.assignment;
    if (!assignment || assignment.activity.type !== ActivityType.speaking) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ATTEMPT_NOT_SPEAKING',
        message: 'Este intento no corresponde a una actividad de speaking',
      });
    }

    const effectiveDueAt = attempt.previous_attempt?.retry_extend_until ?? assignment.due_at;
    const completeUntil = new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000);

    if (new Date() > completeUntil) {
      await this.markExpiredSpeakingAttemptAbandoned(organizationId, studentId, attempt);
      throw new ConflictException({
        statusCode: 409,
        code: 'ATTEMPT_CLOSED',
        message: 'La actividad ya está cerrada',
      });
    }

    if (attempt.status !== 'in_progress') {
      throw new ConflictException({
        statusCode: 409,
        code: 'ATTEMPT_NOT_IN_PROGRESS',
        message: 'El intento no está en curso',
      });
    }

    const pendingAssets = await this.prisma.mediaAsset.findMany({
      where: {
        attempt_id: attempt.id,
        organization_id: organizationId,
        status: MediaAssetStatus.pending_upload,
      },
      orderBy: { created_at: 'asc' },
    });

    if (pendingAssets.length >= 5) {
      const toDelete = pendingAssets.slice(0, pendingAssets.length - 4);
      await this.prisma.mediaAsset.updateMany({
        where: { id: { in: toDelete.map((a) => a.id) }, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
    }

    let ext = '.webm';
    if (dto.mimeType.includes('mp4')) ext = '.mp4';
    else if (dto.mimeType.includes('ogg')) ext = '.ogg';

    const assetId = randomUUID();
    const key = `${organizationId}/${studentId}/${attempt.id}/${assetId}${ext}`;

    await this.prisma.mediaAsset.create({
      data: {
        id: assetId,
        organization_id: organizationId,
        student_id: studentId,
        attempt_id: attempt.id,
        key,
        mime_type: dto.mimeType,
        size_bytes: BigInt(dto.sizeBytes),
        status: MediaAssetStatus.pending_upload,
      },
    });

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: dto.mimeType,
      ContentLength: dto.sizeBytes,
    });

    const expiresSeconds = 600;
    const uploadUrl = await getSignedUrl(this.s3Client, command, { expiresIn: expiresSeconds });
    return {
      mediaId: assetId,
      uploadUrl,
      expiresAt: new Date(Date.now() + expiresSeconds * 1000).toISOString(),
    };
  }

  async confirmUploadEndpoint(
    organizationId: string,
    studentId: string,
    mediaId: string,
    attemptToken: string,
  ): Promise<MediaConfirmResponse> {
    const payload = this.verifyAttemptToken(attemptToken, studentId, organizationId);
    const attempt = await this.prisma.attempt.findFirst({
      where: { id: payload.attemptId, student_id: studentId, organization_id: organizationId },
      include: {
        assignment: { include: { activity: { include: { speaking_detail: true } } } },
        activity: { include: { speaking_detail: true } },
        previous_attempt: true,
      },
    });

    if (!attempt) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ATTEMPT_NOT_FOUND',
        message: 'Intento no encontrado',
      });
    }

    const assignment = attempt.assignment;
    const act = attempt.activity ?? assignment?.activity;
    if (!act || act.type !== ActivityType.speaking) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'ATTEMPT_NOT_SPEAKING',
        message: 'Este intento no corresponde a una actividad de speaking',
      });
    }

    const effectiveDueAt = attempt.previous_attempt?.retry_extend_until ?? assignment?.due_at;
    if (effectiveDueAt) {
      const completeUntil = new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000);
      if (new Date() > completeUntil) {
        await this.markExpiredSpeakingAttemptAbandoned(organizationId, studentId, attempt);
        throw new ConflictException({
          statusCode: 409,
          code: 'ATTEMPT_CLOSED',
          message: 'La actividad ya está cerrada',
        });
      }
    }

    if (attempt.status !== 'in_progress') {
      throw new ConflictException({
        statusCode: 409,
        code: 'ATTEMPT_NOT_IN_PROGRESS',
        message: 'El intento no está en curso',
      });
    }

    const maxDurationSeconds = act.speaking_detail?.max_duration_seconds ?? 120;
    const confirmed = await this.confirmUpload(
      organizationId,
      studentId,
      payload.attemptId,
      mediaId,
      maxDurationSeconds,
    );
    return {
      mediaId: confirmed.id,
      status: confirmed.status,
      durationSeconds: confirmed.duration_seconds ?? 0,
    };
  }

  async confirmUpload(
    organizationId: string,
    studentId: string,
    attemptId: string,
    mediaId: string,
    maxDurationSeconds: number = 120,
    forcedDurationSeconds?: number,
  ) {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id: mediaId, organization_id: organizationId },
    });

    if (!asset || asset.student_id !== studentId || asset.attempt_id !== attemptId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Archivo de audio no encontrado para este intento',
      });
    }

    if (asset.status === MediaAssetStatus.deleted || asset.status === MediaAssetStatus.pending_delete) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El archivo de audio no está disponible',
      });
    }

    if (asset.status === MediaAssetStatus.ready) {
      return this.validateReadyAsset(
        organizationId,
        studentId,
        asset,
        maxDurationSeconds,
        forcedDurationSeconds,
      );
    }

    const actualSize = await this.resolveUploadedSizeBytes(
      organizationId,
      studentId,
      asset,
      forcedDurationSeconds,
    );
    const originalStagingKey = asset.key;
    let probeResult: ProbeDurationResult;
    try {
      probeResult =
        forcedDurationSeconds !== undefined
          ? { duration: forcedDurationSeconds }
          : await this.probeDuration(originalStagingKey, actualSize);
    } catch (err: unknown) {
      if (err instanceof ServiceUnavailableException) {
        throw err;
      }
      if (err instanceof PayloadTooLargeException) {
        await this.deleteFile(originalStagingKey).catch(() => {});
      }
      await this.prisma.mediaAsset.update({
        where: { id: asset.id, organization_id: organizationId, student_id: studentId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw err;
    }

    const { duration } = probeResult;
    const confirmedKeyToPromote =
      probeResult.confirmedKey && probeResult.confirmedKey !== originalStagingKey
        ? probeResult.confirmedKey
        : undefined;

    if (duration < 2 || duration > maxDurationSeconds) {
      if (confirmedKeyToPromote) {
        await this.deleteFile(confirmedKeyToPromote).catch(() => {});
      }
      await this.prisma.mediaAsset.update({
        where: { id: asset.id, organization_id: organizationId, student_id: studentId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      if (duration < 2) {
        throw new UnprocessableEntityException({
          statusCode: 422,
          // guardrails-ignore G-C06: constante de negocio para duracion inverosimil segun SPEC-05 RF-10
          code: 'AUDIO_IMPLAUSIBLE_DURATION',
          message: 'Graba al menos 2 segundos',
        });
      }
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'AUDIO_EXCEEDS_MAX_DURATION',
        message: 'La grabación supera el tiempo permitido',
      });
    }

    let updated;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        // guardrails-ignore G-A06: Bloqueo transaccional anti-carrera P2002 para activos de speaking
        const previousReady = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM media_assets
          WHERE attempt_id = ${attemptId}::uuid
            AND organization_id = ${organizationId}::uuid
            AND status = 'ready'
            AND id != ${asset.id}::uuid
          FOR UPDATE
        `;

        if (previousReady.length > 0) {
          await tx.mediaAsset.updateMany({
            where: { id: { in: previousReady.map((r) => r.id) }, organization_id: organizationId },
            data: { status: MediaAssetStatus.pending_delete },
          });
        }

        return await tx.mediaAsset.update({
          where: { id: asset.id, organization_id: organizationId, student_id: studentId },
          data: {
            ...(confirmedKeyToPromote && probeResult.byteLength !== undefined
              ? { key: confirmedKeyToPromote, size_bytes: BigInt(probeResult.byteLength) }
              : {}),
            status: MediaAssetStatus.ready,
            duration_seconds: Math.round(duration),
          },
        });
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

    this.enqueueTranscode(updated.id);
    return updated;
  }

  private async validateReadyAsset(
    organizationId: string,
    studentId: string,
    asset: MediaAsset,
    maxDurationSeconds: number,
    forcedDurationSeconds?: number,
  ): Promise<MediaAsset> {
    const dur = asset.duration_seconds ?? 0;
    if (dur < 2 || dur > maxDurationSeconds) {
      await this.prisma.mediaAsset.update({
        where: { id: asset.id, organization_id: organizationId, student_id: studentId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: dur < 2 ? 'AUDIO_IMPLAUSIBLE_DURATION' : 'AUDIO_EXCEEDS_MAX_DURATION',
        message: dur < 2 ? 'Graba al menos 2 segundos' : 'La grabación supera el tiempo permitido',
      });
    }
    if (forcedDurationSeconds !== undefined) return asset;

    if (typeof asset.converted_key === 'string' && asset.converted_key.length > 0) {
      await assertConvertedObjectAvailableHelper(this.s3Client, this.bucketName, asset.converted_key);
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
            message: 'El archivo de audio confirmado no está disponible',
          });
        }
      } catch (err: unknown) {
        if (err instanceof ConflictException) throw err;
        if (isS3NotFoundError(err)) {
          const refreshed = await this.prisma.mediaAsset.findFirst({
            where: { id: asset.id, organization_id: organizationId, student_id: studentId },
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
            message: 'El archivo de audio confirmado no está disponible',
          });
        }
        throw err;
      }
    }
    return asset;
  }

  private async resolveUploadedSizeBytes(
    organizationId: string,
    studentId: string,
    asset: { id: string; key: string; size_bytes: bigint },
    forcedDurationSeconds?: number,
  ): Promise<number> {
    let actualSize = Number(asset.size_bytes);
    if (forcedDurationSeconds === undefined) {
      let headRes;
      try {
        headRes = await this.s3Client.send(
          new HeadObjectCommand({ Bucket: this.bucketName, Key: asset.key }),
        );
      } catch (err: unknown) {
        const errObj = isRecord(err) ? err : undefined;
        const metadata = isRecord(errObj?.$metadata) ? errObj.$metadata : undefined;
        const isNotFound =
          errObj?.name === 'NotFound' ||
          errObj?.name === 'NoSuchKey' ||
          metadata?.httpStatusCode === 404;

        if (isNotFound) {
          throw new ConflictException({
            statusCode: 409,
            code: 'MEDIA_NOT_UPLOADED',
            message: 'La subida no terminó. Intenta enviarla de nuevo',
          });
        }
        throw err;
      }
      actualSize = Number(headRes?.ContentLength ?? asset.size_bytes);
    }
    if (actualSize > 10 * 1024 * 1024) {
      await this.deleteFile(asset.key);
      await this.prisma.mediaAsset.update({
        where: { id: asset.id, organization_id: organizationId, student_id: studentId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'AUDIO_FILE_TOO_LARGE',
        message: 'El archivo de audio supera 10 MB',
      });
    }
    return actualSize;
  }

  private async buildMediaUrlResponse(
    organizationId: string,
    mediaId: string,
    asAttachment: boolean,
  ): Promise<MediaPlaybackUrlResponse> {
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id: mediaId, organization_id: organizationId },
    });

    if (
      !asset ||
      asset.status === MediaAssetStatus.deleted ||
      asset.status === MediaAssetStatus.pending_delete ||
      asset.status !== MediaAssetStatus.ready
    ) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Audio no encontrado o eliminado',
      });
    }

    const key = asset.converted_key || asset.key;
    const format = asset.converted_key ? 'converted' : 'raw';
    const compatibilityWarning = !asset.converted_key;
    const downloadExtension =
      format === 'converted' ? 'mp4' : resolveRawAudioExtension(asset.mime_type);

    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ...(asAttachment
        ? { ResponseContentDisposition: `attachment; filename="${asset.id}.${downloadExtension}"` }
        : {}),
    });

    const expiresSeconds = 300;
    const url = await getSignedUrl(this.s3Client, command, { expiresIn: expiresSeconds });

    return {
      url,
      expiresAt: new Date(Date.now() + expiresSeconds * 1000).toISOString(),
      expiresIn: expiresSeconds,
      isConverted: Boolean(asset.converted_key),
      durationSeconds: asset.duration_seconds ?? null,
      format,
      compatibilityWarning,
    };
  }

  async getPlaybackUrl(organizationId: string, mediaId: string): Promise<MediaPlaybackUrlResponse> {
    return this.buildMediaUrlResponse(organizationId, mediaId, false);
  }

  async getDownloadUrl(organizationId: string, mediaId: string): Promise<MediaPlaybackUrlResponse> {
    return this.buildMediaUrlResponse(organizationId, mediaId, true);
  }

  async deleteFile(key: string): Promise<void> {
    return deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
  }

  private enqueueTranscode(assetId: string): void {
    if (!this.transcodeQueue.includes(assetId)) {
      this.transcodeQueue.push(assetId);
    }
    this.processQueue();
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessingQueue || this.isShuttingDown) return;
    this.isProcessingQueue = true;

    try {
      while (this.transcodeQueue.length > 0 && !this.isShuttingDown) {
        const assetId = this.transcodeQueue.shift();
        if (!assetId) continue;

        try {
          // guardrails-ignore G-A06: procesamiento serial de transcodificación en background worker sin contexto HTTP
          await TenantContext.runBypass(() => this.transcodeAsset(assetId));
          this.consecutiveTranscodeFailures = 0;
          this.observability?.resetAlertCounter('media', 'transcode_consecutive_failures');
        } catch {
          this.totalTranscodeFailures += 1;
          this.consecutiveTranscodeFailures += 1;
          this.logger.error(`Error transcodificando asset ${assetId}`);
          this.observability?.captureOperationalAlert(
            'media',
            'transcode_consecutive_failures',
            { assetId, totalTranscodeFailures: this.totalTranscodeFailures },
            3,
          );
          try {
            // guardrails-ignore G-A06: reintento del worker serial con ID interno, fuera del contexto HTTP
            const current = await TenantContext.runBypass(() =>
              // guardrails-ignore G-A11: consulta de intentos de transcodificación por ID interno de asset
              this.prisma.mediaAsset.findUnique({
                where: { id: assetId },
                select: { transcode_attempts: true, transcode_failed_at: true },
              }),
            );
            if (
              current &&
              current.transcode_attempts < 3 &&
              !current.transcode_failed_at &&
              !this.isShuttingDown
            ) {
              const backoffMs = current.transcode_attempts <= 1 ? 2_000 : 5_000;
              await this.waitForRetryBackoff(backoffMs);
              if (!this.isShuttingDown) {
                this.transcodeQueue.push(assetId);
              }
            }
          } catch {
            this.logger.error(
              `No se pudo comprobar el reintento de transcodificación del asset ${assetId}`,
            );
          }
        }
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  private waitForRetryBackoff(delayMs: number): Promise<void> {
    if (delayMs <= 0 || this.isShuttingDown) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer);
        resolve();
      }, delayMs);
      this.retryTimers.add(timer);
    });
  }

  private async acquireProbeSlot(): Promise<void> {
    if (this.activeProbes < this.maxConcurrentProbes) {
      this.activeProbes += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.probeWaitQueue.push(() => {
        this.activeProbes += 1;
        resolve();
      });
    });
  }

  private releaseProbeSlot(): void {
    this.activeProbes = Math.max(0, this.activeProbes - 1);
    const next = this.probeWaitQueue.shift();
    if (next) next();
  }

  private async transcodeAsset(assetId: string): Promise<void> {
    // guardrails-ignore G-A11: tarea en segundo plano procesada por id de asset interno
    const asset = await this.prisma.mediaAsset.findUnique({ where: { id: assetId } });

    if (!asset || asset.status !== MediaAssetStatus.ready || asset.converted_key || asset.transcode_failed_at) {
      return;
    }

    if (asset.transcode_attempts >= 3) {
      await this.prisma.mediaAsset.update({
        where: { id: asset.id, organization_id: asset.organization_id },
        data: { transcode_failed_at: new Date() },
      });
      this.observability?.captureOperationalAlert('media', 'transcode_exhausted', {
        assetId: asset.id,
        organizationId: asset.organization_id,
      });
      return;
    }

    await this.prisma.mediaAsset.update({
      where: { id: asset.id, organization_id: asset.organization_id },
      data: { transcode_attempts: { increment: 1 } },
    });

    const convertedKey = toConvertedKey(asset.key);
    const ffmpegAvailable = await this.checkFfmpegAvailable();
    if (!ffmpegAvailable) {
      this.logger.warn(
        `ffmpeg no disponible en este entorno. Asset ${asset.id} conservará raw como fallback`,
      );
      return;
    }

    const tmpDir = os.tmpdir();
    const rawLocalPath = path.join(tmpDir, `raw_${asset.id}.tmp`);
    const convertedLocalPath = path.join(tmpDir, `conv_${asset.id}.mp4`);

    try {
      const downloadedSha256 = await downloadObjectToTempFile({
        s3Client: this.s3Client,
        bucketName: this.bucketName,
        key: asset.key,
        destPath: rawLocalPath,
        writeEmptyWhenMissingBody: true,
      });

      const expectedPrefix = extractConfirmedHashPrefix(asset.key);
      if (expectedPrefix && !downloadedSha256.startsWith(expectedPrefix)) {
        await this.prisma.mediaAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { status: MediaAssetStatus.pending_delete },
        });
        throw new Error('Confirmed media digest mismatch before transcode');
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

      if (typeof this.prisma.mediaAsset.updateMany === 'function') {
        const persisted = await this.prisma.mediaAsset.updateMany({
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
      } else {
        await this.prisma.mediaAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { converted_key: convertedKey },
        });
      }

      await this.deleteFile(asset.key);
    } catch (err: unknown) {
      if (asset.transcode_attempts + 1 >= 3) {
        await this.prisma.mediaAsset.update({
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

  private checkFfmpegAvailable(): Promise<boolean> {
    return checkFfmpegBinaryAvailable();
  }

  private async probeDuration(key: string, _sizeBytes?: number): Promise<ProbeDurationResult> {
    await this.acquireProbeSlot();
    try {
      return await executeProbeDuration({
        s3Client: this.s3Client,
        bucketName: this.bucketName,
        key,
        logger: this.logger,
      });
    } finally {
      this.releaseProbeSlot();
    }
  }
}
