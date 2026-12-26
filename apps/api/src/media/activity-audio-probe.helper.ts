import {
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  Logger,
} from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  ACTIVITY_AUDIO_MAX_BYTES,
  ACTIVITY_AUDIO_MAX_SECONDS,
  ACTIVITY_AUDIO_MIN_SECONDS,
} from '@upward-english/shared';
import {
  closeReadStreamSafely,
  downloadObjectToTempFile,
  isRecord,
  toConfirmedKey,
  unlinkFileSilently,
} from './media-storage.helper';

export interface ActivityAudioProbeResult {
  duration: number;
  confirmedKey: string;
  sha256: string;
  byteLength: number;
  requiresTranscode: boolean;
  confirmedMimeType: string;
}

interface ParsedFfprobeStream {
  codecType: string;
  codecName: string;
  index: number;
  isAttachedPic: boolean;
}

interface ParsedFfprobeJson {
  streams: ParsedFfprobeStream[];
  formatName: string;
  formatDuration: number;
}

function invalidActivityAudioError(): UnprocessableEntityException {
  return new UnprocessableEntityException({
    statusCode: 422,
    code: 'INVALID_MEDIA_FORMAT',
    message: 'Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.',
  });
}

function assertValidActivityAudioHeader(tempFile: string): void {
  if (!fs.existsSync(tempFile) || fs.statSync(tempFile).size === 0) {
    throw invalidActivityAudioError();
  }

  const fd = fs.openSync(tempFile, 'r');
  const headerBuffer = Buffer.alloc(12);
  const bytesRead = fs.readSync(fd, headerBuffer, 0, 12, 0);
  fs.closeSync(fd);

  if (bytesRead < 3) {
    throw invalidActivityAudioError();
  }

  const isEbml =
    bytesRead >= 4 &&
    headerBuffer[0] === 0x1a &&
    headerBuffer[1] === 0x45 &&
    headerBuffer[2] === 0xdf &&
    headerBuffer[3] === 0xa3;
  const isOgg =
    bytesRead >= 4 &&
    headerBuffer[0] === 0x4f &&
    headerBuffer[1] === 0x67 &&
    headerBuffer[2] === 0x67 &&
    headerBuffer[3] === 0x53;
  const isFtyp = bytesRead >= 8 && headerBuffer.subarray(4, 8).toString('ascii') === 'ftyp';
  const isId3 =
    headerBuffer[0] === 0x49 && headerBuffer[1] === 0x44 && headerBuffer[2] === 0x33;
  const isMp3Sync = headerBuffer[0] === 0xff && ((headerBuffer[1] ?? 0) & 0xe0) === 0xe0;

  if (!isEbml && !isOgg && !isFtyp && !isId3 && !isMp3Sync) {
    throw invalidActivityAudioError();
  }
}

function parseFfprobeJsonOutput(rawJson: string): ParsedFfprobeJson {
  const parsed: unknown = JSON.parse(rawJson);
  if (!isRecord(parsed)) {
    throw new Error('ffprobe JSON root is not an object');
  }

  const rawStreams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const streams: ParsedFfprobeStream[] = [];
  for (const s of rawStreams) {
    if (!isRecord(s)) continue;
    const codecType = typeof s.codec_type === 'string' ? s.codec_type.toLowerCase() : '';
    const codecName = typeof s.codec_name === 'string' ? s.codec_name.toLowerCase() : '';
    const index = typeof s.index === 'number' && Number.isInteger(s.index) ? s.index : -1;
    const disposition = isRecord(s.disposition) ? s.disposition : null;
    const isAttachedPic = disposition?.attached_pic === 1;
    streams.push({ codecType, codecName, index, isAttachedPic });
  }

  const formatObj = isRecord(parsed.format) ? parsed.format : null;
  const formatName =
    typeof formatObj?.format_name === 'string' ? formatObj.format_name.toLowerCase() : '';
  const rawDuration = formatObj?.duration;
  const durationNum =
    typeof rawDuration === 'string' || typeof rawDuration === 'number'
      ? Number(rawDuration)
      : NaN;
  const formatDuration = Number.isFinite(durationNum) && durationNum > 0 ? durationNum : 0;

  return { streams, formatName, formatDuration };
}

function runFfprobeJson(tempFile: string): Promise<ParsedFfprobeJson> {
  return new Promise<ParsedFfprobeJson>((resolve, reject) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'stream=index,codec_type,codec_name:stream_disposition=attached_pic:format=format_name,duration',
        '-of',
        'json',
        tempFile,
      ],
      { shell: false },
    );

    let stdout = '';
    let stderr = '';
    proc.stdout.on('data', (d) => {
      if (stdout.length < 65_536) {
        stdout += d.toString().slice(0, 65_536 - stdout.length);
      }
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
        try {
          resolve(parseFfprobeJsonOutput(stdout));
        } catch (parseErr) {
          reject(parseErr);
        }
        return;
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

function measurePacketDurationFallback(tempFile: string, audioStreamIndex: number): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const proc = spawn(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        String(audioStreamIndex),
        '-show_entries',
        'packet=duration_time',
        '-of',
        'compact=p=0:nk=1',
        tempFile,
      ],
      { shell: false },
    );

    let pending = '';
    let totalDuration = 0;
    let packets = 0;
    let stderr = '';

    const consume = (line: string) => {
      const value = Number(line.trim());
      if (Number.isFinite(value) && value > 0) {
        packets += 1;
        totalDuration += value;
      }
    };

    proc.stdout.on('data', (d) => {
      pending += d.toString();
      const lines = pending.split('\n');
      pending = lines.pop() ?? '';
      for (const line of lines) consume(line);
    });
    proc.stderr.on('data', (d) => {
      if (stderr.length < 4096) {
        stderr += d.toString().slice(0, 4096 - stderr.length);
      }
    });

    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('ffprobe packet fallback timed out'));
    }, 10000);

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) {
        consume(pending);
        if (packets > 0 && totalDuration > 0) {
          resolve(totalDuration);
          return;
        }
      }
      reject(new Error(`ffprobe packet fallback failed (${code}): ${stderr}`));
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function resolveConfirmedMimeAndBypass(
  audioCodec: string,
  formatName: string,
  requestedMimeType: string,
): { requiresTranscode: boolean; confirmedMimeType: string } {
  const formatTokens = formatName
    .toLowerCase()
    .split(',')
    .map((token) => token.trim())
    .filter(Boolean);

  const isNativeMp3 = audioCodec === 'mp3' && formatTokens.includes('mp3');
  if (isNativeMp3) {
    return { requiresTranscode: false, confirmedMimeType: 'audio/mpeg' };
  }

  const isNativeAac =
    audioCodec === 'aac' &&
    (formatTokens.includes('mp4') ||
      formatTokens.includes('m4a') ||
      formatTokens.includes('mov'));
  if (isNativeAac) {
    return { requiresTranscode: false, confirmedMimeType: 'audio/mp4' };
  }

  const baseReq = requestedMimeType.toLowerCase().split(';')[0]?.trim() ?? '';
  if (baseReq === 'audio/ogg') {
    return { requiresTranscode: true, confirmedMimeType: 'audio/ogg' };
  }
  if (baseReq === 'audio/mp4' || baseReq === 'audio/x-m4a' || baseReq === 'audio/m4a') {
    return { requiresTranscode: true, confirmedMimeType: 'audio/mp4' };
  }
  return { requiresTranscode: true, confirmedMimeType: 'audio/webm' };
}

/**
 * Valida un audio docente de apoyo (`ActivityAudioAsset`, SPEC-22 RF-3, §4.2):
 * - Tope 5 MiB y magic bytes válidos (MP3, MP4/M4A, WebM, OGG).
 * - Exactamente 1 stream de audio; admite únicamente carátula estática `attached_pic` como stream extra.
 * - Rechaza cualquier stream de video real con 422 INVALID_MEDIA_FORMAT.
 * - Bypass determinista de ffmpeg para MP3/M4A nativos.
 */
export async function executeProbeActivityAudio(options: {
  s3Client: S3Client;
  bucketName: string;
  key: string;
  requestedMimeType: string;
  logger: Logger;
}): Promise<ActivityAudioProbeResult> {
  const tempFile = path.join(os.tmpdir(), `act_probe_${randomUUID()}.tmp`);

  try {
    const sha256Hex = await downloadObjectToTempFile({
      s3Client: options.s3Client,
      bucketName: options.bucketName,
      key: options.key,
      destPath: tempFile,
      maxBytes: ACTIVITY_AUDIO_MAX_BYTES,
      maxBytesMessage: 'El archivo de audio supera el tamaño máximo de 5 MB.',
    });

    assertValidActivityAudioHeader(tempFile);
    const info = await runFfprobeJson(tempFile);

    const audioStreams = info.streams.filter((s) => s.codecType === 'audio');
    const disallowedStreams = info.streams.filter(
      (s) => s.codecType !== 'audio' && !(s.codecType === 'video' && s.isAttachedPic),
    );

    if (audioStreams.length !== 1 || disallowedStreams.length > 0) {
      options.logger.warn(
        `[activity-audio-probe] Streams inválidos (audio=${audioStreams.length}, disallowed=${disallowedStreams.length})`,
      );
      throw invalidActivityAudioError();
    }

    const audioStream = audioStreams[0]!;
    let duration = info.formatDuration;
    if (duration <= 0) {
      duration = await measurePacketDurationFallback(tempFile, audioStream.index);
    }

    if (duration < ACTIVITY_AUDIO_MIN_SECONDS) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'AUDIO_IMPLAUSIBLE_DURATION',
        message: 'El audio debe durar al menos 2 segundos.',
      });
    }

    if (duration > ACTIVITY_AUDIO_MAX_SECONDS) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'AUDIO_EXCEEDS_MAX_DURATION',
        message: 'El audio supera el máximo de 3 minutos. Recórtalo o graba uno más corto.',
      });
    }

    const { requiresTranscode, confirmedMimeType } = resolveConfirmedMimeAndBypass(
      audioStream.codecName,
      info.formatName,
      options.requestedMimeType,
    );

    const totalBytes = fs.statSync(tempFile).size;
    const confirmedKey = toConfirmedKey(options.key, sha256Hex);
    if (confirmedKey !== options.key) {
      const putStream = fs.createReadStream(tempFile);
      putStream.on('error', () => {
        // Ignorado si se cierra antes de terminar lectura
      });
      try {
        await options.s3Client.send(
          new PutObjectCommand({
            Bucket: options.bucketName,
            Key: confirmedKey,
            ContentType: confirmedMimeType,
            Body: putStream,
            ContentLength: totalBytes,
          }),
        );
      } catch (storageErr: unknown) {
        options.logger.error(
          `[activity-audio-probe] Fallo promoviendo audio confirmado (${storageErr instanceof Error ? storageErr.message : String(storageErr)})`,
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
    }

    return {
      duration,
      confirmedKey,
      sha256: sha256Hex,
      byteLength: totalBytes,
      requiresTranscode,
      confirmedMimeType,
    };
  } catch (err: unknown) {
    if (
      err instanceof PayloadTooLargeException ||
      err instanceof ServiceUnavailableException ||
      err instanceof UnprocessableEntityException
    ) {
      throw err;
    }
    const errCode = isRecord(err) && typeof err.code === 'string' ? err.code : undefined;
    if (errCode === 'ENOENT' || errCode === 'EACCES') {
      options.logger.error(
        `[activity-audio-probe] ffprobe no disponible (${errCode}). Devolviendo 503 AUDIO_PROCESSOR_UNAVAILABLE`,
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'AUDIO_PROCESSOR_UNAVAILABLE',
        message:
          'El procesador de audio no está disponible temporalmente. Intenta de nuevo en unos minutos',
      });
    }
    options.logger.warn(
      `[activity-audio-probe] Error validando audio docente (${err instanceof Error ? err.message : String(err)})`,
    );
    throw invalidActivityAudioError();
  } finally {
    unlinkFileSilently(tempFile);
  }
}
