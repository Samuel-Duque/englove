import {
  Injectable,
  Logger,
  Optional,
  NotFoundException,
  ConflictException,
  PayloadTooLargeException,
  UnprocessableEntityException,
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
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import {
  ACTIVITY_IMAGE_MAX_BYTES,
  ActivityAudioHydrationInfo,
  ActivityImageConfirmResponse,
  ActivityImageUploadUrlResponse,
  MediaAssetStatus,
  extractActivityMediaAssetIds,
  extractGameImageAssetIds,
  hydrateActivityMediaUrls,
  hydrateGameImageUrls,
  remapActivityMediaAssetIds,
  remapGameImageAssetIds,
  stripActivityMediaUrls,
  stripGameImageUrls,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import { ActivityImageUploadUrlDto } from './dto/media.dto';
import {
  ActivityAudioService,
  PreparedClonedActivityAudioRow,
} from './activity-audio.service';
import { deleteStorageObjectWithStaging, isS3NotFoundError } from './media-storage.helper';
import { probeImageHeader, readHeadBytesFromS3 } from './image-probe.helper';

const UPLOAD_URL_EXPIRES_SECONDS = 300;
const CONFIRM_URL_EXPIRES_SECONDS = 900;
const READ_URL_EXPIRES_SECONDS = 3600;
const HEAD_PROBE_MAX_BYTES = 65_536;
const EXTENDED_HEAD_PROBE_MAX_BYTES = 262_144;
const JPEG_SOI_FIRST = 0xff;
const JPEG_SOI_SECOND = 0xd8;
const MAX_CLONE_COPY_CONCURRENCY = 4;

export interface PreparedClonedAssetRow {
  id: string;
  organization_id: string;
  uploaded_by: string;
  activity_id: string;
  key: string;
  mime_type: string;
  size_bytes: bigint;
  width: number | null;
  height: number | null;
  status: MediaAssetStatus;
}

export interface PreparedClonedGameMedia {
  remappedConfig: unknown;
  assetsToCreate: PreparedClonedAssetRow[];
  copiedKeys: string[];
}

export interface PreparedClonedNonGameMedia {
  remappedConfig: unknown;
  imageAssetsToCreate: PreparedClonedAssetRow[];
  audioAssetsToCreate: PreparedClonedActivityAudioRow[];
  copiedKeys: string[];
  audioIdsToEnqueue: string[];
}

function resolveImageExtension(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

@Injectable()
export class ActivityMediaService {
  private readonly logger = new Logger(ActivityMediaService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Optional() private readonly activityAudioService?: ActivityAudioService,
  ) {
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

  async createUploadUrl(
    organizationId: string,
    userId: string,
    dto: ActivityImageUploadUrlDto,
  ): Promise<ActivityImageUploadUrlResponse> {
    if (dto.sizeBytes > ACTIVITY_IMAGE_MAX_BYTES) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'IMAGE_FILE_TOO_LARGE',
        message: 'La imagen supera el límite de 2 MB',
      });
    }

    if (dto.activityId) {
      const activity = await this.prisma.activity.findFirst({
        where: { id: dto.activityId, organization_id: organizationId },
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
    const ext = resolveImageExtension(dto.mimeType);
    const key = `org/${organizationId}/activity-images/${assetId}.${ext}`;

    await this.prisma.activityMediaAsset.create({
      data: {
        id: assetId,
        organization_id: organizationId,
        uploaded_by: userId,
        activity_id: dto.activityId ?? null,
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

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: UPLOAD_URL_EXPIRES_SECONDS,
    });

    return {
      assetId,
      uploadUrl,
      expiresInSeconds: UPLOAD_URL_EXPIRES_SECONDS,
      requiredHeaders: {
        'Content-Type': dto.mimeType,
      },
    };
  }

  async confirmUpload(
    organizationId: string,
    assetId: string,
  ): Promise<ActivityImageConfirmResponse> {
    const asset = await this.prisma.activityMediaAsset.findFirst({
      where: { id: assetId, organization_id: organizationId },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Imagen no encontrada',
      });
    }

    if (
      asset.status === MediaAssetStatus.deleted ||
      asset.status === MediaAssetStatus.pending_delete
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'La imagen no está disponible',
      });
    }

    if (asset.status === MediaAssetStatus.ready) {
      const imageUrl = await this.signReadUrl(asset.key, CONFIRM_URL_EXPIRES_SECONDS);
      return {
        assetId: asset.id,
        imageUrl,
        expiresInSeconds: CONFIRM_URL_EXPIRES_SECONDS,
        width: asset.width ?? null,
        height: asset.height ?? null,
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
          message: 'La imagen no terminó de subirse. Intenta subirla de nuevo.',
        });
      }
      throw err;
    }

    const actualSize = Number(headRes.ContentLength ?? 0);
    if (actualSize <= 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'La imagen no terminó de subirse. Intenta subirla de nuevo.',
      });
    }

    if (actualSize > ACTIVITY_IMAGE_MAX_BYTES) {
      await this.prisma.activityMediaAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      this.logger.warn(
        `[ActivityMediaService] Imagen excede límite assetId=${asset.id} orgId=${organizationId} code=IMAGE_FILE_TOO_LARGE`,
      );
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'IMAGE_FILE_TOO_LARGE',
        message: 'La imagen supera el límite de 2 MB',
      });
    }

    let headerBytes = await readHeadBytesFromS3(
      this.s3Client,
      this.bucketName,
      asset.key,
      HEAD_PROBE_MAX_BYTES,
    );
    let probed = probeImageHeader(headerBytes);
    if (
      !probed &&
      headerBytes.length >= HEAD_PROBE_MAX_BYTES &&
      headerBytes[0] === JPEG_SOI_FIRST &&
      headerBytes[1] === JPEG_SOI_SECOND
    ) {
      headerBytes = await readHeadBytesFromS3(
        this.s3Client,
        this.bucketName,
        asset.key,
        EXTENDED_HEAD_PROBE_MAX_BYTES,
      );
      probed = probeImageHeader(headerBytes);
    }
    if (!probed) {
      await this.prisma.activityMediaAsset.update({
        where: { id: asset.id, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
      this.logger.warn(
        `[ActivityMediaService] Formato inválido assetId=${asset.id} orgId=${organizationId} code=INVALID_MEDIA_FORMAT`,
      );
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_MEDIA_FORMAT',
        message: 'Solo se permiten imágenes PNG, JPG o WebP válidas',
      });
    }

    await this.prisma.activityMediaAsset.update({
      where: { id: asset.id, organization_id: organizationId },
      data: {
        status: MediaAssetStatus.ready,
        mime_type: probed.mimeType,
        size_bytes: BigInt(actualSize),
        width: probed.width,
        height: probed.height,
      },
    });

    const imageUrl = await this.signReadUrl(asset.key, CONFIRM_URL_EXPIRES_SECONDS, probed.mimeType);
    return {
      assetId: asset.id,
      imageUrl,
      expiresInSeconds: CONFIRM_URL_EXPIRES_SECONDS,
      width: probed.width,
      height: probed.height,
    };
  }

  async hydrateGameConfig(organizationId: string, config: unknown): Promise<unknown> {
    const ids = extractGameImageAssetIds(config);
    if (ids.length === 0) {
      return stripGameImageUrls(config);
    }

    const assets = await this.prisma.activityMediaAsset.findMany({
      where: {
        organization_id: organizationId,
        id: { in: ids },
        status: MediaAssetStatus.ready,
      },
      select: {
        id: true,
        key: true,
        mime_type: true,
      },
    });

    const urlMap = new Map<string, string>();
    await Promise.all(
      assets.map(async (asset) => {
        try {
          const url = await this.signReadUrl(asset.key, READ_URL_EXPIRES_SECONDS, asset.mime_type);
          urlMap.set(asset.id, url);
        } catch {
          this.logger.warn(
            `[ActivityMediaService] No se pudo firmar lectura assetId=${asset.id} orgId=${organizationId}`,
          );
        }
      }),
    );

    return hydrateGameImageUrls(config, urlMap);
  }

  async hydrateActivityConfig(organizationId: string, config: unknown): Promise<unknown> {
    const { imageAssetIds, audioAssetIds } = extractActivityMediaAssetIds(config);
    if (imageAssetIds.length === 0 && audioAssetIds.length === 0) {
      return stripActivityMediaUrls(config);
    }

    const imageUrlMap = new Map<string, string>();
    const imagePromise =
      imageAssetIds.length > 0 && this.prisma.activityMediaAsset
        ? this.prisma.activityMediaAsset
            .findMany({
              where: {
                organization_id: organizationId,
                id: { in: imageAssetIds },
                status: MediaAssetStatus.ready,
              },
              select: { id: true, key: true, mime_type: true },
            })
            .then(async (assets) => {
              await Promise.all(
                assets.map(async (asset) => {
                  try {
                    const url = await this.signReadUrl(
                      asset.key,
                      READ_URL_EXPIRES_SECONDS,
                      asset.mime_type,
                    );
                    imageUrlMap.set(asset.id, url);
                  } catch {
                    this.logger.warn(
                      `[ActivityMediaService] No se pudo firmar lectura imagen assetId=${asset.id} orgId=${organizationId}`,
                    );
                  }
                }),
              );
            })
        : Promise.resolve();

    const audioPromise =
      audioAssetIds.length > 0 && this.activityAudioService
        ? this.activityAudioService.buildHydrationMap(organizationId, audioAssetIds)
        : Promise.resolve(new Map<string, ActivityAudioHydrationInfo>());

    const [, audioInfoMap] = await Promise.all([imagePromise, audioPromise]);
    return hydrateActivityMediaUrls(config, imageUrlMap, audioInfoMap);
  }

  async prepareClonedNonGameMediaAssets(
    organizationId: string,
    userId: string,
    targetActivityId: string,
    config: unknown,
  ): Promise<PreparedClonedNonGameMedia> {
    const baseConfig = stripActivityMediaUrls(config);
    const { imageAssetIds, audioAssetIds } = extractActivityMediaAssetIds(baseConfig);
    if (imageAssetIds.length === 0 && audioAssetIds.length === 0) {
      return {
        remappedConfig: baseConfig,
        imageAssetsToCreate: [],
        audioAssetsToCreate: [],
        copiedKeys: [],
        audioIdsToEnqueue: [],
      };
    }

    const imageIdMap = new Map<string, string>();
    const imageAssetsToCreate: PreparedClonedAssetRow[] = [];
    const copiedKeys: string[] = [];

    try {
      if (imageAssetIds.length > 0 && this.prisma.activityMediaAsset) {
        const sourceImages = await this.prisma.activityMediaAsset.findMany({
          where: {
            organization_id: organizationId,
            id: { in: imageAssetIds },
            status: MediaAssetStatus.ready,
          },
        });

        for (let i = 0; i < sourceImages.length; i += MAX_CLONE_COPY_CONCURRENCY) {
          const batch = sourceImages.slice(i, i + MAX_CLONE_COPY_CONCURRENCY);
          await Promise.all(
            batch.map(async (source) => {
              const newAssetId = randomUUID();
              const ext = resolveImageExtension(source.mime_type);
              const newKey = `org/${organizationId}/activity-images/${newAssetId}.${ext}`;

              await this.s3Client.send(
                new CopyObjectCommand({
                  Bucket: this.bucketName,
                  CopySource: encodeURI(`${this.bucketName}/${source.key}`),
                  Key: newKey,
                  ContentType: source.mime_type,
                  MetadataDirective: 'REPLACE',
                }),
              );
              copiedKeys.push(newKey);

              imageAssetsToCreate.push({
                id: newAssetId,
                organization_id: organizationId,
                uploaded_by: userId,
                activity_id: targetActivityId,
                key: newKey,
                mime_type: source.mime_type,
                size_bytes: source.size_bytes,
                width: source.width,
                height: source.height,
                status: MediaAssetStatus.ready,
              });

              imageIdMap.set(source.id, newAssetId);
            }),
          );
        }
      }

      const audioClone =
        audioAssetIds.length > 0 && this.activityAudioService
          ? await this.activityAudioService.prepareClonedActivityAudioAssets(
              organizationId,
              userId,
              targetActivityId,
              audioAssetIds,
            )
          : {
              idMap: new Map<string, string>(),
              assetsToCreate: [],
              copiedKeys: [],
              assetIdsToEnqueue: [],
            };

      copiedKeys.push(...audioClone.copiedKeys);

      return {
        remappedConfig: remapActivityMediaAssetIds(baseConfig, imageIdMap, audioClone.idMap),
        imageAssetsToCreate,
        audioAssetsToCreate: audioClone.assetsToCreate,
        copiedKeys,
        audioIdsToEnqueue: audioClone.assetIdsToEnqueue,
      };
    } catch (err: unknown) {
      await this.cleanupKeys(copiedKeys);
      throw err;
    }
  }

  enqueueClonedActivityAudios(audioIds: string[]): void {
    if (!this.activityAudioService || audioIds.length === 0) return;
    for (const id of audioIds) {
      this.activityAudioService.enqueueTranscode(id);
    }
  }

  async prepareClonedGameMediaAssets(
    organizationId: string,
    userId: string,
    targetActivityId: string,
    gameConfig: unknown,
  ): Promise<PreparedClonedGameMedia> {
    const ids = extractGameImageAssetIds(gameConfig);
    if (ids.length === 0) {
      return {
        remappedConfig: stripGameImageUrls(gameConfig),
        assetsToCreate: [],
        copiedKeys: [],
      };
    }

    const sourceAssets = await this.prisma.activityMediaAsset.findMany({
      where: {
        organization_id: organizationId,
        id: { in: ids },
        status: MediaAssetStatus.ready,
      },
    });

    const idMap = new Map<string, string>();
    const assetsToCreate: PreparedClonedAssetRow[] = [];
    const copiedKeys: string[] = [];

    try {
      for (let i = 0; i < sourceAssets.length; i += MAX_CLONE_COPY_CONCURRENCY) {
        const batch = sourceAssets.slice(i, i + MAX_CLONE_COPY_CONCURRENCY);
        await Promise.all(
          batch.map(async (source) => {
            const newAssetId = randomUUID();
            const ext = resolveImageExtension(source.mime_type);
            const newKey = `org/${organizationId}/activity-images/${newAssetId}.${ext}`;

            await this.s3Client.send(
              new CopyObjectCommand({
                Bucket: this.bucketName,
                CopySource: encodeURI(`${this.bucketName}/${source.key}`),
                Key: newKey,
                ContentType: source.mime_type,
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
              mime_type: source.mime_type,
              size_bytes: source.size_bytes,
              width: source.width,
              height: source.height,
              status: MediaAssetStatus.ready,
            });

            idMap.set(source.id, newAssetId);
          }),
        );
      }
    } catch (err: unknown) {
      await this.cleanupKeys(copiedKeys);
      throw err;
    }

    return {
      remappedConfig: remapGameImageAssetIds(gameConfig, idMap),
      assetsToCreate,
      copiedKeys,
    };
  }

  async cleanupKeys(keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await Promise.all(
      keys.map((key) =>
        deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key).catch(() => {}),
      ),
    );
  }

  async cloneGameMediaAssets(
    organizationId: string,
    userId: string,
    targetActivityId: string,
    gameConfig: unknown,
    tx: Prisma.TransactionClient | PrismaService,
  ): Promise<unknown> {
    const ids = extractGameImageAssetIds(gameConfig);
    if (ids.length === 0) {
      return stripGameImageUrls(gameConfig);
    }

    const sourceAssets = await tx.activityMediaAsset.findMany({
      where: {
        organization_id: organizationId,
        id: { in: ids },
        status: MediaAssetStatus.ready,
      },
    });

    const idMap = new Map<string, string>();
    const copiedKeys: string[] = [];

    try {
      for (const source of sourceAssets) {
        const newAssetId = randomUUID();
        const ext = resolveImageExtension(source.mime_type);
        const newKey = `org/${organizationId}/activity-images/${newAssetId}.${ext}`;

        await this.s3Client.send(
          new CopyObjectCommand({
            Bucket: this.bucketName,
            CopySource: encodeURI(`${this.bucketName}/${source.key}`),
            Key: newKey,
            ContentType: source.mime_type,
            MetadataDirective: 'REPLACE',
          }),
        );
        copiedKeys.push(newKey);

        await tx.activityMediaAsset.create({
          data: {
            id: newAssetId,
            organization_id: organizationId,
            uploaded_by: userId,
            activity_id: targetActivityId,
            key: newKey,
            mime_type: source.mime_type,
            size_bytes: source.size_bytes,
            width: source.width,
            height: source.height,
            status: MediaAssetStatus.ready,
          },
        });

        idMap.set(source.id, newAssetId);
      }
    } catch (err: unknown) {
      await this.cleanupKeys(copiedKeys);
      throw err;
    }

    return remapGameImageAssetIds(gameConfig, idMap);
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
