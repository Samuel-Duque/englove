import {
  Injectable,
  Logger,
  OnModuleInit,
  Optional,
  BadRequestException,
  ConflictException,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CopyObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ActivityAudioAsset } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  ACTIVITY_AUDIO_ALLOWED_MIME_TYPES,
  ACTIVITY_AUDIO_MAX_BYTES,
  ActivityAudioConfirmResponse,
  ActivityAudioHydrationInfo,
  ActivityAudioPlaybackUrlResponse,
  ActivityAudioUploadUrlResponse,
  ActivityType,
  AttemptStatus,
  MediaAssetStatus,
  normalizeActivityAudioMimeType,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ObservabilityService } from '../common/observability/observability.service';
import { TenantContext } from '../common/tenant/tenant.context';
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
import { checkFfmpegBinaryAvailable, runFfmpegAudioTranscode } from './media-transcode.helper';
import { executeProbeActivityAudio } from './activity-audio-probe.helper';
import { SerialAudioTranscodeQueue } from './serial-audio-transcode.queue';

const UPLOAD_URL_EXPIRES_SECONDS = 300;
const CONFIRM_URL_EXPIRES_SECONDS = 900;
const READ_URL_EXPIRES_SECONDS = 3600;
const MAX_RECOVERY_BATCH = 50;
const MAX_CLONE_COPY_CONCURRENCY = 4;

export interface PreparedClonedActivityAudioRow {
  id: string;
  organization_id: string;
  uploaded_by: string;
  activity_id: string;
  key: string;
  converted_key: string | null;
  mime_type: string;
  duration_seconds: number | null;
  size_bytes: bigint;
  status: MediaAssetStatus;
  requires_transcode: boolean;
  transcode_attempts: number;
  transcode_failed_at: Date | null;
}

export interface PreparedClonedActivityAudios {
  idMap: Map<string, string>;
  assetsToCreate: PreparedClonedActivityAudioRow[];
  copiedKeys: string[];
  assetIdsToEnqueue: string[];
}

function resolveActivityAudioExtension(baseMime: string): string {
  switch (baseMime) {
    case 'audio/mpeg':
    case 'audio/mp3':
      return 'mp3';
    case 'audio/mp4':
    case 'audio/x-m4a':
    case 'audio/m4a':
      return 'm4a';
    case 'audio/ogg':
      return 'ogg';
    default:
      return 'webm';
  }
}

function normalizeUploadMimeType(rawMime: string): string {
  const base = normalizeActivityAudioMimeType(rawMime);
  if (base === 'audio/mp3') return 'audio/mpeg';
  if (base === 'audio/m4a') return 'audio/x-m4a';
  return base;
}

@Injectable()
export class ActivityAudioService implements OnModuleInit {
  private readonly logger = new Logger(ActivityAudioService.name);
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
    this.serialQueue.registerHandler('activity_audio_asset', {
      transcode: (assetId) => this.transcodeAsset(assetId),
      readRetryState: (assetId) =>
        // guardrails-ignore G-A11: consulta de reintento por ID interno del worker serial
        this.prisma.activityAudioAsset.findUnique({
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

  async onModuleInit(): Promise<void> {
    if (!this.prisma.activityAudioAsset) return;
    try {
      // guardrails-ignore G-A06: recuperación global de transcodificaciones pendientes al arrancar (decisión 64 y 165)
      const pending = await TenantContext.runBypass(() =>
        this.prisma.activityAudioAsset.findMany({
          where: {
            status: MediaAssetStatus.ready,
            requires_transcode: true,
            converted_key: null,
            transcode_failed_at: null,
            transcode_attempts: { lt: 3 },
          },
          select: { id: true },
          orderBy: { created_at: 'asc' },
          take: MAX_RECOVERY_BATCH,
        }),
      );
      for (const row of pending) {
        this.serialQueue.enqueue('activity_audio_asset', row.id);
      }
      if (pending.length > 0) {
        this.logger.log(
          `[ActivityAudioService] Recuperadas ${pending.length} transcodificaciones pendientes al arrancar`,
        );
      }
    } catch (err: unknown) {
      this.logger.error(
        `[ActivityAudioService] Error recuperando transcodificaciones pendientes: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  enqueueTranscode(assetId: string): void {
    this.serialQueue.enqueue('activity_audio_asset', assetId);
  }

  async createUploadUrl(
    organizationId: string,
    userId: string,
    input: { mimeType: string; sizeBytes: number; activityId?: string },
  ): Promise<ActivityAudioUploadUrlResponse> {
    if (input.sizeBytes > ACTIVITY_AUDIO_MAX_BYTES) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'AUDIO_FILE_TOO_LARGE',
        message: 'El archivo de audio supera el tamaño máximo de 5 MB.',
      });
    }

    const normalizedBase = normalizeUploadMimeType(input.mimeType);
    const isAllowed = ACTIVITY_AUDIO_ALLOWED_MIME_TYPES.some(
      (allowed) => allowed === normalizedBase,
    );
    if (!isAllowed) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.',
      });
    }

    if (input.activityId) {
      const activity = await this.prisma.activity.findFirst({
        where: { id: input.activityId, organization_id: organizationId },
        select: { id: true },
      });
      if (!activity) {
        throw new NotFoundException({
          statusCode: 404,
          code: 'ACTIVITY_NOT_FOUND',
          message: 'Actividad no encontrada',
        });
      }
    }

    const assetId = randomUUID();
    const ext = resolveActivityAudioExtension(normalizedBase);
    const key = `org/${organizationId}/activity-audio/${assetId}.${ext}`;
    const signedContentType =
      normalizedBase === 'audio/x-m4a' ? 'audio/mp4' : normalizedBase;

    await this.prisma.activityAudioAsset.create({
      data: {
        id: assetId,
        organization_id: organizationId,
        uploaded_by: userId,
        activity_id: input.activityId ?? null,
        key,
        mime_type: signedContentType,
        size_bytes: BigInt(input.sizeBytes),
        status: MediaAssetStatus.pending_upload,
        requires_transcode: true,
      },
    });

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: input.mimeType,
      ContentLength: input.sizeBytes,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: UPLOAD_URL_EXPIRES_SECONDS,
    });

    return {
      assetId,
      uploadUrl,
      expiresInSeconds: UPLOAD_URL_EXPIRES_SECONDS,
      requiredHeaders: {
        'Content-Type': input.mimeType,
      },
    };
  }

  async confirmUpload(
    organizationId: string,
    assetId: string,
  ): Promise<ActivityAudioConfirmResponse> {
    const asset = await this.prisma.activityAudioAsset.findFirst({
      where: { id: assetId, organization_id: organizationId },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Audio no encontrado',
      });
    }

    if (
      asset.status === MediaAssetStatus.deleted ||
      asset.status === MediaAssetStatus.pending_delete
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El audio no está disponible',
      });
    }

    if (asset.status === MediaAssetStatus.ready) {
      const readKey = asset.converted_key ?? asset.key;
      const contentType = asset.converted_key ? 'audio/mp4' : asset.mime_type;
      const audioUrl = await this.signReadUrl(readKey, CONFIRM_URL_EXPIRES_SECONDS, contentType);
      return {
        assetId: asset.id,
        audioUrl,
        expiresInSeconds: CONFIRM_URL_EXPIRES_SECONDS,
        durationSeconds: asset.duration_seconds ?? 2,
        isConverted: !asset.requires_transcode || Boolean(asset.converted_key),
        transcodeFailed: Boolean(asset.transcode_failed_at),
      };
    }

    let headRes: { ContentLength?: number };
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
          message: 'El audio no terminó de subirse. Intenta subirlo de nuevo.',
        });
      }
      throw err;
    }

    const actualSize = Number(headRes.ContentLength ?? 0);
    if (actualSize <= 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El audio no terminó de subirse. Intenta subirlo de nuevo.',
      });
    }

    if (actualSize > ACTIVITY_AUDIO_MAX_BYTES) {
      await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, asset.key).catch(
        () => undefined,
      );
      await this.prisma.activityAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'AUDIO_FILE_TOO_LARGE',
        message: 'El archivo de audio supera el tamaño máximo de 5 MB.',
      });
    }

    let probeResult;
    try {
      probeResult = await this.serialQueue.runWithProbeSlot(() =>
        executeProbeActivityAudio({
          s3Client: this.s3Client,
          bucketName: this.bucketName,
          key: asset.key,
          requestedMimeType: asset.mime_type,
          logger: this.logger,
        }),
      );
    } catch (err: unknown) {
      if (!(err instanceof ServiceUnavailableException)) {
        await this.prisma.activityAudioAsset.update({
          where: { id: asset.id, organization_id: organizationId },
          data: { status: MediaAssetStatus.pending_delete },
        });
      }
      throw err;
    }

    const durationSeconds = Math.round(probeResult.duration);
    try {
      await this.prisma.activityAudioAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: {
          status: MediaAssetStatus.ready,
          key: probeResult.confirmedKey,
          mime_type: probeResult.confirmedMimeType,
          size_bytes: BigInt(probeResult.byteLength),
          duration_seconds: durationSeconds,
          requires_transcode: probeResult.requiresTranscode,
        },
      });
    } catch (err: unknown) {
      if (probeResult.confirmedKey !== asset.key) {
        await deleteStorageObjectWithStaging(
          this.s3Client,
          this.bucketName,
          probeResult.confirmedKey,
        ).catch(() => undefined);
      }
      throw err;
    }

    if (probeResult.confirmedKey !== asset.key) {
      await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, asset.key).catch(
        () => {},
      );
    }

    if (probeResult.requiresTranscode) {
      this.serialQueue.enqueue('activity_audio_asset', asset.id);
    }

    const audioUrl = await this.signReadUrl(
      probeResult.confirmedKey,
      CONFIRM_URL_EXPIRES_SECONDS,
      probeResult.confirmedMimeType,
    );

    return {
      assetId: asset.id,
      audioUrl,
      expiresInSeconds: CONFIRM_URL_EXPIRES_SECONDS,
      durationSeconds,
      isConverted: !probeResult.requiresTranscode,
      transcodeFailed: false,
    };
  }

  async transcodeAsset(assetId: string): Promise<void> {
    // guardrails-ignore G-A11: transcodificación interna en worker serial sin contexto HTTP
    const asset = await this.prisma.activityAudioAsset.findUnique({ where: { id: assetId } });
    if (
      !asset ||
      asset.status !== MediaAssetStatus.ready ||
      !asset.requires_transcode ||
      asset.converted_key ||
      asset.transcode_failed_at
    ) {
      return;
    }

    if (asset.transcode_attempts >= 3) {
      await this.prisma.activityAudioAsset.update({
        where: { id: asset.id, organization_id: asset.organization_id },
        data: { transcode_failed_at: new Date() },
      });
      return;
    }

    const attempts = asset.transcode_attempts + 1;
    await this.prisma.activityAudioAsset.update({
      where: { id: asset.id, organization_id: asset.organization_id },
      data: { transcode_attempts: attempts },
    });

    const rawLocalPath = path.join(os.tmpdir(), `act_raw_${randomUUID()}.tmp`);
    const convertedLocalPath = path.join(os.tmpdir(), `act_conv_${randomUUID()}.mp4`);
    let putStream: fs.ReadStream | null = null;

    try {
      const ffmpegOk = await checkFfmpegBinaryAvailable();
      if (!ffmpegOk) {
        throw new Error('ffmpeg binary not available');
      }

      const downloadedSha256 = await downloadObjectToTempFile({
        s3Client: this.s3Client,
        bucketName: this.bucketName,
        key: asset.key,
        destPath: rawLocalPath,
        maxBytes: ACTIVITY_AUDIO_MAX_BYTES,
        maxBytesMessage: 'El archivo de audio supera el tamaño máximo de 5 MB.',
      });

      const expectedPrefix = extractConfirmedHashPrefix(asset.key);
      if (expectedPrefix && !downloadedSha256.startsWith(expectedPrefix)) {
        await this.prisma.activityAudioAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { status: MediaAssetStatus.pending_delete },
        });
        throw new Error('Confirmed activity audio digest mismatch before transcode');
      }

      await runFfmpegAudioTranscode(rawLocalPath, convertedLocalPath);

      const convertedKey = toConvertedKey(asset.key);
      const convertedSize = fs.statSync(convertedLocalPath).size;
      putStream = fs.createReadStream(convertedLocalPath);
      putStream.on('error', () => {});

      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: convertedKey,
          ContentType: 'audio/mp4',
          ContentLength: convertedSize,
          Body: putStream,
        }),
      );
      await closeReadStreamSafely(putStream);
      putStream = null;

      await assertConvertedObjectAvailableHelper(this.s3Client, this.bucketName, convertedKey);

      await this.prisma.activityAudioAsset.update({
        where: { id: asset.id, organization_id: asset.organization_id },
        data: {
          converted_key: convertedKey,
          transcode_failed_at: null,
        },
      });

      await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, asset.key).catch(
        () => {},
      );
    } catch (err: unknown) {
      if (attempts >= 3) {
        await this.prisma.activityAudioAsset.update({
          where: { id: asset.id, organization_id: asset.organization_id },
          data: { transcode_failed_at: new Date() },
        });
      }
      throw err;
    } finally {
      if (putStream) {
        await closeReadStreamSafely(putStream);
      }
      unlinkFileSilently(rawLocalPath);
      unlinkFileSilently(convertedLocalPath);
    }
  }

  private async buildPlaybackResponse(
    asset: Pick<
      ActivityAudioAsset,
      | 'key'
      | 'converted_key'
      | 'mime_type'
      | 'requires_transcode'
      | 'transcode_failed_at'
      | 'duration_seconds'
    >,
  ): Promise<ActivityAudioPlaybackUrlResponse> {
    const readKey = asset.converted_key ?? asset.key;
    const isNative = !asset.requires_transcode;
    const isConverted = isNative || Boolean(asset.converted_key);
    const transcodeFailed = Boolean(asset.transcode_failed_at);
    const contentType = asset.converted_key ? 'audio/mp4' : asset.mime_type;
    const format: ActivityAudioPlaybackUrlResponse['format'] = isNative
      ? 'native'
      : asset.converted_key
        ? 'converted'
        : 'raw';
    const url = await this.signReadUrl(readKey, READ_URL_EXPIRES_SECONDS, contentType);

    return {
      url,
      expiresAt: new Date(Date.now() + READ_URL_EXPIRES_SECONDS * 1000).toISOString(),
      expiresIn: READ_URL_EXPIRES_SECONDS,
      isConverted,
      transcodeFailed,
      durationSeconds: asset.duration_seconds ?? null,
      format,
      compatibilityWarning: format === 'raw' && transcodeFailed,
    };
  }

  async getTeacherPlaybackUrl(
    organizationId: string,
    assetId: string,
  ): Promise<ActivityAudioPlaybackUrlResponse> {
    const asset = await this.prisma.activityAudioAsset.findFirst({
      where: {
        id: assetId,
        organization_id: organizationId,
        status: MediaAssetStatus.ready,
      },
      select: {
        key: true,
        converted_key: true,
        mime_type: true,
        requires_transcode: true,
        transcode_failed_at: true,
        duration_seconds: true,
      },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Audio no encontrado',
      });
    }

    return this.buildPlaybackResponse(asset);
  }

  async getStudentAttemptPlaybackUrl(
    organizationId: string,
    studentId: string,
    attemptId: string,
    assetId: string,
  ): Promise<ActivityAudioPlaybackUrlResponse> {
    const attempt = await this.prisma.attempt.findFirst({
      where: {
        id: attemptId,
        organization_id: organizationId,
        student_id: studentId,
        status: AttemptStatus.in_progress,
      },
      select: {
        payload: true,
        activity_id: true,
        activity: {
          select: {
            type: true,
            listening_detail: { select: { config: true } },
          },
        },
        assignment: {
          select: {
            activity_id: true,
            activity: {
              select: {
                type: true,
                listening_detail: { select: { config: true } },
              },
            },
          },
        },
      },
    });

    const activityId = attempt?.activity_id ?? attempt?.assignment?.activity_id ?? null;
    const activityMeta = attempt?.activity ?? attempt?.assignment?.activity ?? null;
    if (!attempt || !activityId) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Audio no encontrado',
      });
    }

    if (activityMeta?.type === ActivityType.listening) {
      const rawCfg = activityMeta.listening_detail?.config;
      const rawMaxPlays =
        typeof rawCfg === 'object' && rawCfg !== null && 'maxPlays' in rawCfg
          ? rawCfg.maxPlays
          : null;
      const maxPlays =
        typeof rawMaxPlays === 'number' && Number.isInteger(rawMaxPlays) && rawMaxPlays >= 1
          ? rawMaxPlays
          : null;
      const rawPayload = attempt.payload;
      const rawUsed =
        typeof rawPayload === 'object' && rawPayload !== null && 'audioPlayCount' in rawPayload
          ? rawPayload.audioPlayCount
          : 0;
      const audioPlayCount =
        typeof rawUsed === 'number' && Number.isInteger(rawUsed) && rawUsed >= 0 ? rawUsed : 0;

      if (maxPlays !== null && audioPlayCount >= maxPlays) {
        throw new ConflictException({
          statusCode: 409,
          code: 'AUDIO_MAX_PLAYS_REACHED',
          message:
            'Ya usaste todas las reproducciones permitidas para este audio. Puedes terminar de responder y entregar tu actividad.',
        });
      }
    }

    const asset = await this.prisma.activityAudioAsset.findFirst({
      where: {
        id: assetId,
        organization_id: organizationId,
        activity_id: activityId,
        status: MediaAssetStatus.ready,
      },
      select: {
        key: true,
        converted_key: true,
        mime_type: true,
        requires_transcode: true,
        transcode_failed_at: true,
        duration_seconds: true,
      },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Audio no encontrado',
      });
    }

    return this.buildPlaybackResponse(asset);
  }

  async buildHydrationMap(
    organizationId: string,
    audioAssetIds: string[],
  ): Promise<Map<string, ActivityAudioHydrationInfo>> {
    const infoMap = new Map<string, ActivityAudioHydrationInfo>();
    if (audioAssetIds.length === 0 || !this.prisma.activityAudioAsset) {
      return infoMap;
    }

    const assets = await this.prisma.activityAudioAsset.findMany({
      where: {
        organization_id: organizationId,
        id: { in: audioAssetIds },
        status: MediaAssetStatus.ready,
      },
      select: {
        id: true,
        key: true,
        converted_key: true,
        mime_type: true,
        requires_transcode: true,
        transcode_failed_at: true,
        duration_seconds: true,
      },
    });

    await Promise.all(
      assets.map(async (asset) => {
        try {
          const readKey = asset.converted_key ?? asset.key;
          const contentType = asset.converted_key ? 'audio/mp4' : asset.mime_type;
          const url = await this.signReadUrl(readKey, READ_URL_EXPIRES_SECONDS, contentType);
          infoMap.set(asset.id, {
            url,
            durationSeconds: asset.duration_seconds ?? null,
            isConverted: !asset.requires_transcode || Boolean(asset.converted_key),
            transcodeFailed: Boolean(asset.transcode_failed_at),
          });
        } catch {
          this.logger.warn(
            `[ActivityAudioService] No se pudo firmar lectura assetId=${asset.id} orgId=${organizationId}`,
          );
        }
      }),
    );

    return infoMap;
  }

  async prepareClonedActivityAudioAssets(
    organizationId: string,
    userId: string,
    targetActivityId: string,
    audioAssetIds: string[],
  ): Promise<PreparedClonedActivityAudios> {
    const idMap = new Map<string, string>();
    const assetsToCreate: PreparedClonedActivityAudioRow[] = [];
    const copiedKeys: string[] = [];
    const assetIdsToEnqueue: string[] = [];

    if (audioAssetIds.length === 0 || !this.prisma.activityAudioAsset) {
      return { idMap, assetsToCreate, copiedKeys, assetIdsToEnqueue };
    }

    const sourceAssets = await this.prisma.activityAudioAsset.findMany({
      where: {
        organization_id: organizationId,
        id: { in: audioAssetIds },
        status: MediaAssetStatus.ready,
      },
    });

    try {
      for (let i = 0; i < sourceAssets.length; i += MAX_CLONE_COPY_CONCURRENCY) {
        const batch = sourceAssets.slice(i, i + MAX_CLONE_COPY_CONCURRENCY);
        await Promise.all(
          batch.map(async (source) => {
            const newAssetId = randomUUID();
            const copyFromConverted = Boolean(source.converted_key);
            const sourceKey = copyFromConverted && source.converted_key ? source.converted_key : source.key;
            const targetMime = copyFromConverted ? 'audio/mp4' : source.mime_type;
            const ext = resolveActivityAudioExtension(targetMime);
            const newKey = `org/${organizationId}/activity-audio/${newAssetId}.${ext}`;
            const targetRequiresTranscode = copyFromConverted ? false : source.requires_transcode;

            await this.s3Client.send(
              new CopyObjectCommand({
                Bucket: this.bucketName,
                CopySource: encodeURI(`${this.bucketName}/${sourceKey}`),
                Key: newKey,
                ContentType: targetMime,
                MetadataDirective: 'REPLACE',
              }),
            );
            copiedKeys.push(newKey);

            assetsToCreate.push({
              id: newAssetId,
              organization_id: organizationId,
              uploaded_by: userId,
              activity_id: targetActivityId,
              key: newKey,
              converted_key: null,
              mime_type: targetMime,
              duration_seconds: source.duration_seconds,
              size_bytes: source.size_bytes,
              status: MediaAssetStatus.ready,
              requires_transcode: targetRequiresTranscode,
              transcode_attempts: 0,
              transcode_failed_at: null,
            });

            if (targetRequiresTranscode) {
              assetIdsToEnqueue.push(newAssetId);
            }
            idMap.set(source.id, newAssetId);
          }),
        );
      }
    } catch (err: unknown) {
      await this.cleanupKeys(copiedKeys);
      throw err;
    }

    return { idMap, assetsToCreate, copiedKeys, assetIdsToEnqueue };
  }

  async cleanupKeys(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await Promise.all(
      keys.map((key) =>
        deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key).catch(() => {}),
      ),
    );
  }

  async deleteFile(key: string): Promise<void> {
    return deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
  }

  private async signReadUrl(
    key: string,
    expiresInSeconds: number,
    contentType?: string,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ...(contentType ? { ResponseContentType: contentType } : {}),
    });
    return getSignedUrl(this.s3Client, command, { expiresIn: expiresInSeconds });
  }
}
