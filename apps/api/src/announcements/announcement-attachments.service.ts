import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHash, randomUUID } from 'node:crypto';
import {
  ANNOUNCEMENT_IMAGE_MAX_BYTES,
  ANNOUNCEMENT_PDF_MAX_BYTES,
  AnnouncementAttachmentConfirmResponse,
  AnnouncementAttachmentDisposition,
  AnnouncementAttachmentKind,
  AnnouncementAttachmentUploadUrlResponse,
  AnnouncementAttachmentUrlResponse,
  MediaAssetStatus,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  deleteStorageObjectWithStaging,
  isS3NotFoundError,
  toConfirmedKey,
} from '../media/media-storage.helper';
import { probeImageHeader, readHeadBytesFromS3 } from '../media/image-probe.helper';
import {
  buildContentDisposition,
  probePdfHeader,
  resolveAttachmentExtension,
  resolveAttachmentKind,
  sanitizeAttachmentFilename,
} from './announcement-attachments.helper';

const UPLOAD_URL_EXPIRES_SECONDS = 300;
const DELIVERY_URL_EXPIRES_SECONDS = 300;
const HEAD_PROBE_MAX_BYTES = 65_536;
const EXTENDED_HEAD_PROBE_MAX_BYTES = 262_144;
const JPEG_SOI_FIRST = 0xff;
const JPEG_SOI_SECOND = 0xd8;

export interface AttachmentUploadUrlInput {
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
}

export interface SignableAttachmentRecord {
  id: string;
  key: string;
  kind: AnnouncementAttachmentKind;
  original_filename: string;
  mime_type: string;
}

@Injectable()
export class AnnouncementAttachmentsService {
  private readonly logger = new Logger(AnnouncementAttachmentsService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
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
    dto: AttachmentUploadUrlInput,
  ): Promise<AnnouncementAttachmentUploadUrlResponse> {
    const normalizedMime = dto.mimeType.trim().toLowerCase();
    const kind = resolveAttachmentKind(normalizedMime);
    if (!kind) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_ATTACHMENT_FORMAT',
        message: 'Archivo no válido: usa JPG, PNG, WebP o PDF.',
      });
    }

    if (!Number.isInteger(dto.sizeBytes) || dto.sizeBytes <= 0) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_ATTACHMENT_FORMAT',
        message: 'El archivo no puede estar vacío.',
      });
    }

    if (kind === AnnouncementAttachmentKind.image && dto.sizeBytes > ANNOUNCEMENT_IMAGE_MAX_BYTES) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'IMAGE_FILE_TOO_LARGE',
        message: 'La imagen supera el límite de 2 MB.',
      });
    }

    if (kind === AnnouncementAttachmentKind.pdf && dto.sizeBytes > ANNOUNCEMENT_PDF_MAX_BYTES) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'PDF_FILE_TOO_LARGE',
        message: 'El PDF supera el límite de 10 MB.',
      });
    }

    const attachmentId = randomUUID();
    const ext = resolveAttachmentExtension(normalizedMime);
    const key = `org/${organizationId}/announcement-attachments/${attachmentId}.${ext}`;
    const sanitizedName = sanitizeAttachmentFilename(dto.originalFilename, kind, normalizedMime);

    await this.prisma.announcementAttachment.create({
      data: {
        id: attachmentId,
        organization_id: organizationId,
        uploaded_by: userId,
        announcement_id: null,
        kind,
        original_filename: sanitizedName,
        key,
        mime_type: normalizedMime,
        size_bytes: BigInt(dto.sizeBytes),
        status: MediaAssetStatus.pending_upload,
      },
    });

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: normalizedMime,
      ContentLength: dto.sizeBytes,
    });

    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: UPLOAD_URL_EXPIRES_SECONDS,
    });

    return {
      attachmentId,
      kind,
      uploadUrl,
      expiresInSeconds: UPLOAD_URL_EXPIRES_SECONDS,
      requiredHeaders: {
        'Content-Type': normalizedMime,
      },
    };
  }

  private async rejectAndCleanupStaging(
    organizationId: string,
    attachmentId: string,
    key: string,
  ): Promise<void> {
    try {
      await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
      await this.prisma.announcementAttachment.update({
        where: { id: attachmentId, organization_id: organizationId },
        data: {
          status: MediaAssetStatus.deleted,
          deleted_at: new Date(),
        },
      });
    } catch {
      await this.prisma.announcementAttachment.update({
        where: { id: attachmentId, organization_id: organizationId },
        data: { status: MediaAssetStatus.pending_delete },
      });
    }
  }

  async confirmUpload(
    organizationId: string,
    attachmentId: string,
  ): Promise<AnnouncementAttachmentConfirmResponse> {
    const asset = await this.prisma.announcementAttachment.findFirst({
      where: { id: attachmentId, organization_id: organizationId },
    });

    if (!asset) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'INVALID_ATTACHMENT_REFERENCE',
        message: 'Adjunto no encontrado',
      });
    }

    if (
      asset.status === MediaAssetStatus.deleted ||
      asset.status === MediaAssetStatus.pending_delete
    ) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El adjunto no está disponible',
      });
    }

    if (asset.status === MediaAssetStatus.ready) {
      return {
        id: asset.id,
        kind: asset.kind,
        originalFilename: asset.original_filename,
        mimeType: asset.mime_type,
        sizeBytes: Number(asset.size_bytes),
        width: asset.width ?? null,
        height: asset.height ?? null,
        status: MediaAssetStatus.ready,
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
          message: 'El archivo no terminó de subirse. Intenta subirlo de nuevo.',
        });
      }
      throw err;
    }

    const actualSize = Number(headRes.ContentLength ?? 0);
    if (actualSize <= 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El archivo no terminó de subirse. Intenta subirlo de nuevo.',
      });
    }

    const maxBytes =
      asset.kind === AnnouncementAttachmentKind.pdf
        ? ANNOUNCEMENT_PDF_MAX_BYTES
        : ANNOUNCEMENT_IMAGE_MAX_BYTES;
    if (actualSize > maxBytes) {
      await this.rejectAndCleanupStaging(organizationId, asset.id, asset.key);
      const isPdf = asset.kind === AnnouncementAttachmentKind.pdf;
      this.logger.warn(
        `[AnnouncementAttachmentsService] Adjunto excede límite attachmentId=${asset.id} orgId=${organizationId} kind=${asset.kind}`,
      );
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: isPdf ? 'PDF_FILE_TOO_LARGE' : 'IMAGE_FILE_TOO_LARGE',
        message: isPdf ? 'El PDF supera el límite de 10 MB.' : 'La imagen supera el límite de 2 MB.',
      });
    }

    let headerBytes = await readHeadBytesFromS3(
      this.s3Client,
      this.bucketName,
      asset.key,
      HEAD_PROBE_MAX_BYTES,
    );

    let validatedMime: string;
    let width: number | null = null;
    let height: number | null = null;

    if (asset.kind === AnnouncementAttachmentKind.pdf) {
      if (!probePdfHeader(headerBytes)) {
        await this.rejectAndCleanupStaging(organizationId, asset.id, asset.key);
        this.logger.warn(
          `[AnnouncementAttachmentsService] PDF inválido attachmentId=${asset.id} orgId=${organizationId}`,
        );
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'INVALID_ATTACHMENT_FORMAT',
          message: 'Archivo no válido: usa JPG, PNG, WebP o PDF.',
        });
      }
      validatedMime = 'application/pdf';
    } else {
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
        await this.rejectAndCleanupStaging(organizationId, asset.id, asset.key);
        this.logger.warn(
          `[AnnouncementAttachmentsService] Imagen inválida attachmentId=${asset.id} orgId=${organizationId}`,
        );
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'INVALID_ATTACHMENT_FORMAT',
          message: 'Archivo no válido: usa JPG, PNG, WebP o PDF.',
        });
      }
      validatedMime = probed.mimeType;
      width = probed.width;
      height = probed.height;
    }

    const sanitizedName = sanitizeAttachmentFilename(
      asset.original_filename,
      asset.kind,
      validatedMime,
    );

    const hashDigest = createHash('sha256')
      .update(headerBytes)
      .update(asset.id)
      .digest('hex');
    const confirmedKey = toConfirmedKey(asset.key, hashDigest);

    if (confirmedKey !== asset.key) {
      await this.s3Client.send(
        new CopyObjectCommand({
          Bucket: this.bucketName,
          CopySource: encodeURI(`${this.bucketName}/${asset.key}`),
          Key: confirmedKey,
          ContentType: validatedMime,
          MetadataDirective: 'REPLACE',
        }),
      );
      await this.s3Client
        .send(
          new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: asset.key,
          }),
        )
        .catch(() => {
          this.logger.warn(
            `[AnnouncementAttachmentsService] No se pudo borrar clave staging attachmentId=${asset.id} orgId=${organizationId}`,
          );
        });
    }

    await this.prisma.announcementAttachment.update({
      where: { id: asset.id, organization_id: organizationId },
      data: {
        key: confirmedKey,
        status: MediaAssetStatus.ready,
        mime_type: validatedMime,
        original_filename: sanitizedName,
        size_bytes: BigInt(actualSize),
        width,
        height,
      },
    });

    return {
      id: asset.id,
      kind: asset.kind,
      originalFilename: sanitizedName,
      mimeType: validatedMime,
      sizeBytes: actualSize,
      width,
      height,
      status: MediaAssetStatus.ready,
    };
  }

  async signDeliveryUrl(
    attachment: SignableAttachmentRecord,
    disposition: AnnouncementAttachmentDisposition = 'inline',
  ): Promise<AnnouncementAttachmentUrlResponse> {
    const command = new GetObjectCommand({
      Bucket: this.bucketName,
      Key: attachment.key,
      ResponseContentType: attachment.mime_type,
      ResponseContentDisposition: buildContentDisposition(
        disposition,
        attachment.original_filename,
      ),
    });

    const url = await getSignedUrl(this.s3Client, command, {
      expiresIn: DELIVERY_URL_EXPIRES_SECONDS,
    });

    return {
      url,
      expiresInSeconds: DELIVERY_URL_EXPIRES_SECONDS,
      originalFilename: attachment.original_filename,
      mimeType: attachment.mime_type,
    };
  }

  async signImagePreviewUrl(attachment: SignableAttachmentRecord): Promise<string | null> {
    if (attachment.kind !== AnnouncementAttachmentKind.image) {
      return null;
    }
    try {
      const signed = await this.signDeliveryUrl(attachment, 'inline');
      return signed.url;
    } catch {
      this.logger.warn(
        `[AnnouncementAttachmentsService] No se pudo firmar vista previa attachmentId=${attachment.id}`,
      );
      return null;
    }
  }

  async deleteFile(key: string): Promise<void> {
    await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
  }

  async deleteObjectBestEffort(
    organizationId: string,
    attachmentId: string,
    key: string,
  ): Promise<void> {
    try {
      await deleteStorageObjectWithStaging(this.s3Client, this.bucketName, key);
      await this.prisma.announcementAttachment.updateMany({
        where: { id: attachmentId, organization_id: organizationId },
        data: {
          status: MediaAssetStatus.deleted,
          deleted_at: new Date(),
        },
      });
    } catch {
      this.logger.warn(
        `[AnnouncementAttachmentsService] Borrado R2 diferido a cron attachmentId=${attachmentId} orgId=${organizationId}`,
      );
      await this.prisma.announcementAttachment.updateMany({
        where: { id: attachmentId, organization_id: organizationId },
        data: {
          status: MediaAssetStatus.pending_delete,
        },
      });
    }
  }
}
