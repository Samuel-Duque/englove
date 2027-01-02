import { ConflictException, PayloadTooLargeException } from '@nestjs/common';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function isReadableStream(val: unknown): val is NodeJS.ReadableStream {
  if (typeof val !== 'object' || val === null) return false;
  return 'pipe' in val && typeof val.pipe === 'function';
}

export interface ByteArrayTransformable {
  transformToByteArray: () => Promise<Uint8Array>;
}

export function isByteArrayTransformable(val: unknown): val is ByteArrayTransformable {
  if (typeof val !== 'object' || val === null) return false;
  return 'transformToByteArray' in val && typeof val.transformToByteArray === 'function';
}

export function resolveRawAudioExtension(mimeType?: string | null): string {
  const normalized = (mimeType ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (
    normalized === 'audio/mp4' ||
    normalized === 'audio/aac' ||
    normalized === 'audio/m4a' ||
    normalized === 'audio/x-m4a'
  ) {
    return 'mp4';
  }
  if (normalized === 'audio/ogg' || normalized === 'audio/opus') {
    return 'ogg';
  }
  if (normalized === 'audio/wav' || normalized === 'audio/x-wav') {
    return 'wav';
  }
  if (normalized === 'audio/mpeg' || normalized === 'audio/mp3') {
    return 'mp3';
  }
  return 'webm';
}

export function isS3NotFoundError(err: unknown): boolean {
  const s3Name = isRecord(err) && typeof err.name === 'string' ? err.name : undefined;
  const metadata = isRecord(err) && isRecord(err.$metadata) ? err.$metadata : undefined;
  const httpStatus =
    typeof metadata?.httpStatusCode === 'number' ? metadata.httpStatusCode : undefined;
  return s3Name === 'NoSuchKey' || s3Name === 'NotFound' || httpStatus === 404;
}

export function extractConfirmedHashPrefix(key: string): string | null {
  const match = /_confirmed_([0-9a-f]{16})(?:\.[^.]+)?$/i.exec(key);
  return match?.[1] ? match[1].toLowerCase() : null;
}

export function toConfirmedKey(stagingKey: string, sha256Hex: string): string {
  if (extractConfirmedHashPrefix(stagingKey) !== null) {
    return stagingKey;
  }
  const prefix = sha256Hex.slice(0, 16).toLowerCase();
  return /\.[^.]+$/.test(stagingKey)
    ? stagingKey.replace(/(\.[^.]+)$/, `_confirmed_${prefix}$1`)
    : `${stagingKey}_confirmed_${prefix}`;
}

export function toStagingKey(confirmedOrStagingKey: string): string {
  return confirmedOrStagingKey.replace(/_confirmed_[0-9a-f]{16}(?=(\.[^.]+)?$)/i, '');
}

export function toConvertedKey(key: string): string {
  const baseKey = toStagingKey(key);
  return /\.[^.]+$/.test(baseKey)
    ? baseKey.replace(/\.[^.]+$/, '_converted.mp4')
    : `${baseKey}_converted.mp4`;
}

export function inferContentTypeFromKey(key: string): string {
  if (/\.mp3$/i.test(key)) return 'audio/mpeg';
  if (/\.mp4$/i.test(key) || /\.m4a$/i.test(key)) return 'audio/mp4';
  if (/\.ogg$/i.test(key)) return 'audio/ogg';
  return 'audio/webm';
}

export async function closeReadStreamSafely(stream: fs.ReadStream): Promise<void> {
  if (stream.closed) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    stream.once('close', done);
    stream.once('error', done);
    stream.destroy();
    if (stream.closed) {
      done();
    }
  });
}

export function unlinkFileSilently(filePath: string): void {
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // best-effort cleanup
    }
  }
}

export async function downloadObjectToTempFile(options: {
  s3Client: S3Client;
  bucketName: string;
  key: string;
  destPath: string;
  maxBytes?: number;
  maxBytesMessage?: string;
  writeEmptyWhenMissingBody?: boolean;
}): Promise<string> {
  const getRes = await options.s3Client.send(
    new GetObjectCommand({
      Bucket: options.bucketName,
      Key: options.key,
    }),
  );

  const sha256 = createHash('sha256');
  const maxBytes = options.maxBytes;
  const maxBytesMessage = options.maxBytesMessage ?? 'El archivo de audio supera 10 MB';

  if (getRes.Body) {
    if (isReadableStream(getRes.Body)) {
      let downloadedBytes = 0;
      const hashAndLimit = new Transform({
        transform(chunk: Buffer, _encoding, callback) {
          downloadedBytes += chunk.length;
          if (maxBytes !== undefined && downloadedBytes > maxBytes) {
            callback(
              new PayloadTooLargeException({
                statusCode: 413,
                code: 'AUDIO_FILE_TOO_LARGE',
                message: maxBytesMessage,
              }),
            );
            return;
          }
          sha256.update(chunk);
          callback(null, chunk);
        },
      });
      await pipeline(getRes.Body, hashAndLimit, fs.createWriteStream(options.destPath));
    } else if (isByteArrayTransformable(getRes.Body)) {
      const bytes = await getRes.Body.transformToByteArray();
      if (maxBytes !== undefined && bytes.length > maxBytes) {
        throw new PayloadTooLargeException({
          statusCode: 413,
          code: 'AUDIO_FILE_TOO_LARGE',
          message: maxBytesMessage,
        });
      }
      const buf = Buffer.from(bytes);
      sha256.update(buf);
      fs.writeFileSync(options.destPath, buf);
    } else if (options.writeEmptyWhenMissingBody) {
      fs.writeFileSync(options.destPath, Buffer.from([]));
    }
  } else if (options.writeEmptyWhenMissingBody) {
    fs.writeFileSync(options.destPath, Buffer.from([]));
  }

  return sha256.digest('hex');
}

export async function assertConvertedObjectAvailableHelper(
  s3Client: S3Client,
  bucketName: string,
  convertedKey: string,
): Promise<void> {
  try {
    const headRes = await s3Client.send(
      new HeadObjectCommand({
        Bucket: bucketName,
        Key: convertedKey,
      }),
    );
    if (Number(headRes?.ContentLength ?? 0) <= 0) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El archivo de audio confirmado no está disponible',
      });
    }
  } catch (err: unknown) {
    if (err instanceof ConflictException) {
      throw err;
    }
    if (isS3NotFoundError(err)) {
      throw new ConflictException({
        statusCode: 409,
        code: 'MEDIA_NOT_AVAILABLE',
        message: 'El archivo de audio confirmado no está disponible',
      });
    }
    throw err;
  }
}

export async function deleteStorageObjectWithStaging(
  s3Client: S3Client,
  bucketName: string,
  key: string,
): Promise<void> {
  try {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: bucketName,
        Key: key,
      }),
    );
  } catch (err: unknown) {
    if (!isS3NotFoundError(err)) {
      throw err;
    }
  }

  const stagingKey = toStagingKey(key);
  if (stagingKey !== key) {
    await s3Client
      .send(
        new DeleteObjectCommand({
          Bucket: bucketName,
          Key: stagingKey,
        }),
      )
      .catch(() => {});
  }
}
