import {
  Logger,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  closeReadStreamSafely,
  downloadObjectToTempFile,
  inferContentTypeFromKey,
  isRecord,
  toConfirmedKey,
  unlinkFileSilently,
} from './media-storage.helper';

export interface ProbeDurationResult {
  duration: number;
  confirmedKey?: string;
  sha256?: string;
  byteLength?: number;
}

const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

type InvalidFormatErrorCode = 'AUDIO_IMPLAUSIBLE_DURATION' | 'INVALID_MEDIA_FORMAT';

function buildInvalidFormatError(invalidFormatCode: InvalidFormatErrorCode): UnprocessableEntityException {
  if (invalidFormatCode === 'INVALID_MEDIA_FORMAT') {
    return new UnprocessableEntityException({
      statusCode: 422,
      code: 'INVALID_MEDIA_FORMAT',
      message: 'El formato de la nota de voz no es válido',
    });
  }
  return new UnprocessableEntityException({
    statusCode: 422,
    code: 'AUDIO_IMPLAUSIBLE_DURATION',
    message: 'Graba al menos 2 segundos',
  });
}

function assertValidAudioHeader(
  tempFile: string,
  invalidFormatCode: InvalidFormatErrorCode = 'AUDIO_IMPLAUSIBLE_DURATION',
): void {
  if (!fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) {
    throw buildInvalidFormatError(invalidFormatCode);
  }

  const fd = fs.openSync(tempFile, 'r');
  const headerBuffer = Buffer.alloc(12);
  const bytesRead = fs.readSync(fd, headerBuffer, 0, 12, 0);
  fs.closeSync(fd);

  if (bytesRead < 4) {
    throw buildInvalidFormatError(invalidFormatCode);
  }

  const isEbml =
    headerBuffer[0] === 0x1a &&
    headerBuffer[1] === 0x45 &&
    headerBuffer[2] === 0xdf &&
    headerBuffer[3] === 0xa3;
  const isOgg =
    headerBuffer[0] === 0x4f &&
    headerBuffer[1] === 0x67 &&
    headerBuffer[2] === 0x67 &&
    headerBuffer[3] === 0x53;
  const isFtyp = bytesRead >= 8 && headerBuffer.subarray(4, 8).toString('ascii') === 'ftyp';

  if (!isEbml && !isOgg && !isFtyp) {
    throw buildInvalidFormatError(invalidFormatCode);
  }
}

function measureAudioDurationWithFfprobe(tempFile: string): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=codec_type:format=duration:packet=stream_index,duration_time',
        '-of',
        'compact=p=0:nk=0',
        tempFile,
      ],
      { shell: false },
    );

    let pending = '';
    let audioStreamCount = 0;
    let nonAudioStreamCount = 0;
    let formatDuration = 0;
    let packetDuration = 0;
    let audioPackets = 0;

    const consumeLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let lineStreamIndex: number | null = null;
      let lineDurationTime = 0;
      for (const field of trimmed.split('|')) {
        if (!field) continue;
        const eqIdx = field.indexOf('=');
        if (eqIdx <= 0) continue;
        const entryKey = field.slice(0, eqIdx).trim();
        const raw = field.slice(eqIdx + 1).trim();
        if (entryKey === 'codec_type') {
          if (raw === 'audio') audioStreamCount++;
          else nonAudioStreamCount++;
        } else if (entryKey === 'stream_index') {
          const idx = Number(raw);
          if (Number.isInteger(idx) && idx >= 0) lineStreamIndex = idx;
        } else if (entryKey === 'duration') {
          const value = Number(raw);
          if (Number.isFinite(value) && value > 0) formatDuration = value;
        } else if (entryKey === 'duration_time') {
          const value = Number(raw);
          if (Number.isFinite(value) && value > 0) lineDurationTime = value;
        }
      }
      if (lineStreamIndex === 0) {
        audioPackets++;
        if (lineDurationTime > 0) packetDuration += lineDurationTime;
      }
    };

    let stderr = '';
    proc.stdout.on('data', (d) => {
      pending += d.toString();
      const lines = pending.split('\n');
      pending = lines.pop() || '';
      for (const line of lines) consumeLine(line);
    });
    proc.stderr.on('data', (d) => {
      if (stderr.length < 4096) {
        stderr += d.toString().slice(0, 4096 - stderr.length);
      }
    });

    let killed = false;
    let killTimer: NodeJS.Timeout | null = null;
    const timer = setTimeout(() => {
      killed = true;
      try {
        proc.kill('SIGTERM');
      } catch {
        // ignore
      }
      killTimer = setTimeout(() => {
        try {
          proc.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 2000);
      reject(new Error('ffprobe timed out after 10s'));
    }, 10000);

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      if (killed) return;
      if (code === 0) {
        consumeLine(pending);
        if (nonAudioStreamCount > 0 || audioStreamCount !== 1) {
          reject(
            new Error(
              `Invalid media streams detected (audio=${audioStreamCount}, nonAudio=${nonAudioStreamCount})`,
            ),
          );
          return;
        }
        const measured = formatDuration || packetDuration;
        if (audioPackets > 0 && measured > 0) {
          resolve(measured);
          return;
        }
      }
      reject(new Error(`ffprobe failed with code ${code}: ${stderr}`));
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      reject(err);
    });
  });
}

export async function executeProbeDuration(options: {
  s3Client: S3Client;
  bucketName: string;
  key: string;
  logger: Logger;
  maxBytes?: number;
  maxBytesMessage?: string;
  invalidFormatCode?: InvalidFormatErrorCode;
}): Promise<ProbeDurationResult> {
  const tempFile = path.join(os.tmpdir(), `probe_${randomUUID()}.tmp`);
  const invalidFormatCode = options.invalidFormatCode ?? 'AUDIO_IMPLAUSIBLE_DURATION';

  try {
    const sha256Hex = await downloadObjectToTempFile({
      s3Client: options.s3Client,
      bucketName: options.bucketName,
      key: options.key,
      destPath: tempFile,
      maxBytes: options.maxBytes ?? MAX_AUDIO_BYTES,
      maxBytesMessage: options.maxBytesMessage,
    });

    assertValidAudioHeader(tempFile, invalidFormatCode);
    const duration = await measureAudioDurationWithFfprobe(tempFile);

    if (duration >= 2) {
      const totalBytes = fs.statSync(tempFile).size;
      const confirmedKey = toConfirmedKey(options.key, sha256Hex);
      if (confirmedKey !== options.key) {
        const putStream = fs.createReadStream(tempFile);
        putStream.on('error', () => {
          // Error esperado si el descriptor se destruye antes de completar lectura
        });
        try {
          await options.s3Client.send(
            new PutObjectCommand({
              Bucket: options.bucketName,
              Key: confirmedKey,
              ContentType: inferContentTypeFromKey(options.key),
              Body: putStream,
              ContentLength: totalBytes,
            }),
          );
        } catch (storageErr: unknown) {
          options.logger.error(
            `Fallo transitorio promoviendo audio confirmado a clave inmutable (${storageErr instanceof Error ? storageErr.message : String(storageErr)})`,
          );
          throw new ServiceUnavailableException({
            statusCode: 503,
            code: 'AUDIO_PROCESSOR_UNAVAILABLE',
            message:
              'El procesador de audio no está disponible temporalmente. Intenta de nuevo en unos minutos',
          });
        } finally {
          await closeReadStreamSafely(putStream);
        }
        return {
          duration,
          confirmedKey,
          sha256: sha256Hex,
          byteLength: totalBytes,
        };
      }
    }

    return { duration };
  } catch (err: unknown) {
    if (err instanceof PayloadTooLargeException || err instanceof ServiceUnavailableException) {
      throw err;
    }
    const errCode = isRecord(err) && typeof err.code === 'string' ? err.code : undefined;
    const errMessage = err instanceof Error ? err.message : String(err);
    if (errCode === 'ENOENT' || errCode === 'EACCES') {
      options.logger.error(
        `Procesador ffprobe no disponible al validar asset (${errCode}). Devolviendo 503 AUDIO_PROCESSOR_UNAVAILABLE`,
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'AUDIO_PROCESSOR_UNAVAILABLE',
        message: 'El procesador de audio no está disponible temporalmente. Intenta de nuevo en unos minutos',
      });
    }
    options.logger.warn(
      `ffprobe no pudo medir duración del asset (${errMessage}). Rechazando con ${invalidFormatCode}`,
    );
    throw buildInvalidFormatError(invalidFormatCode);
  } finally {
    unlinkFileSilently(tempFile);
  }
}
