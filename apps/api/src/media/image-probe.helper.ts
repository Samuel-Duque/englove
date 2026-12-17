import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { isByteArrayTransformable, isReadableStream } from './media-storage.helper';

export interface ProbedImageInfo {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  width: number;
  height: number;
}

const MIN_DIMENSION = 16;
const MAX_DIMENSION = 4096;

function isValidDimensions(width: number, height: number): boolean {
  return (
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width >= MIN_DIMENSION &&
    width <= MAX_DIMENSION &&
    height >= MIN_DIMENSION &&
    height <= MAX_DIMENSION
  );
}

function readUInt16BE(buf: Uint8Array, offset: number): number {
  return ((buf[offset] ?? 0) << 8) | (buf[offset + 1] ?? 0);
}

function readUInt16LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8);
}

function readUInt24LE(buf: Uint8Array, offset: number): number {
  return (buf[offset] ?? 0) | ((buf[offset + 1] ?? 0) << 8) | ((buf[offset + 2] ?? 0) << 16);
}

function readUInt32BE(buf: Uint8Array, offset: number): number {
  return (
    (((buf[offset] ?? 0) << 24) >>> 0) +
    ((buf[offset + 1] ?? 0) << 16) +
    ((buf[offset + 2] ?? 0) << 8) +
    (buf[offset + 3] ?? 0)
  );
}

function readUInt32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] ?? 0) +
    ((buf[offset + 1] ?? 0) << 8) +
    ((buf[offset + 2] ?? 0) << 16) +
    (((buf[offset + 3] ?? 0) << 24) >>> 0)
  );
}

function matchesAscii(buf: Uint8Array, offset: number, expected: string): boolean {
  if (offset + expected.length > buf.length) return false;
  for (let i = 0; i < expected.length; i++) {
    if (buf[offset + i] !== expected.charCodeAt(i)) return false;
  }
  return true;
}

function probePng(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.length < 24) return null;
  const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < pngSig.length; i++) {
    if (buf[i] !== pngSig[i]) return null;
  }
  if (!matchesAscii(buf, 12, 'IHDR')) return null;
  const width = readUInt32BE(buf, 16);
  const height = readUInt32BE(buf, 20);
  if (!isValidDimensions(width, height)) return null;
  return { mimeType: 'image/png', width, height };
}

function isJpegSofMarker(marker: number): boolean {
  return (
    (marker >= 0xc0 && marker <= 0xc3) ||
    (marker >= 0xc5 && marker <= 0xc7) ||
    (marker >= 0xc9 && marker <= 0xcb) ||
    (marker >= 0xcd && marker <= 0xcf)
  );
}

function probeJpeg(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 1 < buf.length) {
    if (buf[offset] !== 0xff) {
      return null;
    }
    while (offset < buf.length && buf[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buf.length) break;
    const marker = buf[offset]!;
    offset += 1;

    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (offset + 1 >= buf.length) break;
    const segmentLength = readUInt16BE(buf, offset);
    if (segmentLength < 2) return null;

    if (isJpegSofMarker(marker)) {
      if (offset + 6 >= buf.length) return null;
      const height = readUInt16BE(buf, offset + 3);
      const width = readUInt16BE(buf, offset + 5);
      if (!isValidDimensions(width, height)) return null;
      return { mimeType: 'image/jpeg', width, height };
    }

    offset += segmentLength;
  }
  return null;
}

function probeWebp(buf: Uint8Array): ProbedImageInfo | null {
  if (buf.length < 24) return null;
  if (!matchesAscii(buf, 0, 'RIFF') || !matchesAscii(buf, 8, 'WEBP')) return null;

  if (matchesAscii(buf, 12, 'VP8 ')) {
    if (buf.length < 30) return null;
    if (buf[23] !== 0x9d || buf[24] !== 0x01 || buf[25] !== 0x2a) return null;
    const width = readUInt16LE(buf, 26) & 0x3fff;
    const height = readUInt16LE(buf, 28) & 0x3fff;
    if (!isValidDimensions(width, height)) return null;
    return { mimeType: 'image/webp', width, height };
  }

  if (matchesAscii(buf, 12, 'VP8L')) {
    if (buf.length < 25 || buf[20] !== 0x2f) return null;
    const bits = readUInt32LE(buf, 21);
    const width = (bits & 0x3fff) + 1;
    const height = ((bits >> 14) & 0x3fff) + 1;
    if (!isValidDimensions(width, height)) return null;
    return { mimeType: 'image/webp', width, height };
  }

  if (matchesAscii(buf, 12, 'VP8X')) {
    if (buf.length < 30) return null;
    const width = readUInt24LE(buf, 24) + 1;
    const height = readUInt24LE(buf, 27) + 1;
    if (!isValidDimensions(width, height)) return null;
    return { mimeType: 'image/webp', width, height };
  }

  return null;
}

/**
 * Validates image magic bytes (PNG, JPEG, WebP only; rejects SVG/HTML/arbitrary binaries)
 * and enforces dimensions in [16..4096].
 */
export function probeImageHeader(buf: Uint8Array): ProbedImageInfo | null {
  if (!buf || buf.length < 12) return null;
  return probePng(buf) ?? probeJpeg(buf) ?? probeWebp(buf);
}

export async function readHeadBytesFromS3(
  s3Client: S3Client,
  bucketName: string,
  key: string,
  maxBytes = 65_536,
): Promise<Buffer> {
  const res = await s3Client.send(
    new GetObjectCommand({
      Bucket: bucketName,
      Key: key,
      Range: `bytes=0-${maxBytes - 1}`,
    }),
  );

  if (!res.Body) {
    return Buffer.alloc(0);
  }

  if (isByteArrayTransformable(res.Body)) {
    const bytes = await res.Body.transformToByteArray();
    return Buffer.from(bytes.slice(0, maxBytes));
  }

  const bodyUnknown: unknown = res.Body;
  if (isReadableStream(bodyUnknown)) {
    const chunks: Buffer[] = [];
    let total = 0;
    return await new Promise<Buffer>((resolve, reject) => {
      const stream = bodyUnknown;
      let settled = false;
      const finish = () => {
        if (!settled) {
          settled = true;
          resolve(Buffer.concat(chunks, Math.min(total, maxBytes)));
        }
      };

      stream.on('data', (chunk: unknown) => {
        const bufChunk = Buffer.isBuffer(chunk)
          ? chunk
          : chunk instanceof Uint8Array
            ? Buffer.from(chunk)
            : typeof chunk === 'string'
              ? Buffer.from(chunk)
              : Buffer.alloc(0);
        if (bufChunk.length === 0) return;
        const remaining = maxBytes - total;
        if (remaining > 0) {
          chunks.push(bufChunk.length > remaining ? bufChunk.subarray(0, remaining) : bufChunk);
          total += Math.min(bufChunk.length, remaining);
        }
        if (total >= maxBytes) {
          if ('destroy' in stream && typeof stream.destroy === 'function') {
            stream.destroy();
          }
          finish();
        }
      });
      stream.on('end', finish);
      stream.on('close', finish);
      stream.on('error', (err: unknown) => {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      });
    });
  }

  return Buffer.alloc(0);
}
