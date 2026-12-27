import {
  ACTIVITY_AUDIO_ALLOWED_MIME_TYPES,
  ACTIVITY_AUDIO_MAX_BYTES,
  ACTIVITY_AUDIO_MAX_SECONDS,
  ACTIVITY_AUDIO_MIN_SECONDS,
  ActivityAudioConfirmResponse,
  ActivityAudioConfirmResponseSchema,
  ActivityAudioUploadUrlResponseSchema,
  normalizeActivityAudioMimeType,
} from '@upward-english/shared';
import { ApiError, apiFetch } from './api';

export function getSupportedActivityAudioMimeType(): string {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? '';
}

export function mapActivityAudioErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case 'ACTIVITY_MEDIA_LIMIT_EXCEEDED':
      return 'Esta actividad alcanzó el máximo de 10 imágenes o 5 audios permitidos.';
    case 'LISTENING_AUDIO_REQUIRED':
      return 'Agrega un audio principal (grabado o en MP3/M4A) antes de publicar esta actividad de Listening.';
    case 'AUDIO_MAX_PLAYS_REACHED':
      return 'Ya usaste todas las reproducciones permitidas para este audio. Puedes terminar de responder y entregar tu actividad.';
    case 'AUDIO_FILE_TOO_LARGE':
      return 'El archivo de audio supera el tamaño máximo de 5 MB.';
    case 'AUDIO_IMPLAUSIBLE_DURATION':
      return `El audio debe durar al menos ${ACTIVITY_AUDIO_MIN_SECONDS} segundos.`;
    case 'AUDIO_EXCEEDS_MAX_DURATION':
      return `El audio supera el máximo de ${Math.round(ACTIVITY_AUDIO_MAX_SECONDS / 60)} minutos. Recórtalo o graba uno más corto.`;
    case 'INVALID_MEDIA_FORMAT':
      return 'Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.';
    case 'INVALID_MEDIA_REFERENCE':
      return 'Uno de los archivos multimedia no pudo verificarse. Vuelve a subirlo antes de guardar.';
    case 'MEDIA_NOT_FOUND':
      return 'El archivo de audio ya no está disponible.';
    case 'MEDIA_NOT_AVAILABLE':
      return 'El audio no terminó de subirse. Intenta de nuevo.';
    case 'AUDIO_PROCESSOR_UNAVAILABLE':
      return 'El procesador de audio no está disponible temporalmente. Intenta en unos minutos.';
    case 'RATE_LIMITED':
      return 'Subiste demasiados audios seguidos. Espera un momento e intenta de nuevo.';
    default:
      return fallback || 'No pudimos subir el audio. Revisa tu conexión e intenta de nuevo.';
  }
}

export function isAllowedActivityAudioMime(mimeType: string): boolean {
  const base = normalizeActivityAudioMimeType(mimeType);
  if (base === 'audio/mp3' || base === 'audio/m4a') return true;
  return ACTIVITY_AUDIO_ALLOWED_MIME_TYPES.some((allowed) => allowed === base);
}

export async function uploadAndConfirmActivityAudio(
  fileOrBlob: Blob,
  options?: { activityId?: string },
): Promise<ActivityAudioConfirmResponse> {
  if (!Number.isFinite(fileOrBlob.size) || fileOrBlob.size <= 0) {
    throw new ApiError(422, 'INVALID_MEDIA_FORMAT', mapActivityAudioErrorMessage('INVALID_MEDIA_FORMAT'));
  }
  if (fileOrBlob.size > ACTIVITY_AUDIO_MAX_BYTES) {
    throw new ApiError(413, 'AUDIO_FILE_TOO_LARGE', mapActivityAudioErrorMessage('AUDIO_FILE_TOO_LARGE'));
  }

  let mimeType = fileOrBlob.type || 'audio/webm';
  if (fileOrBlob instanceof File && !fileOrBlob.type) {
    const lower = fileOrBlob.name.toLowerCase();
    if (lower.endsWith('.mp3')) mimeType = 'audio/mpeg';
    else if (lower.endsWith('.m4a') || lower.endsWith('.mp4')) mimeType = 'audio/mp4';
    else if (lower.endsWith('.ogg')) mimeType = 'audio/ogg';
  }
  if (!isAllowedActivityAudioMime(mimeType)) {
    throw new ApiError(422, 'INVALID_MEDIA_FORMAT', mapActivityAudioErrorMessage('INVALID_MEDIA_FORMAT'));
  }

  try {
    const presigned = await apiFetch('/api/v1/media/activity-audio/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        mimeType,
        sizeBytes: fileOrBlob.size,
        ...(options?.activityId ? { activityId: options.activityId } : {}),
      }),
      schema: ActivityAudioUploadUrlResponseSchema,
    });

    const putRes = await fetch(presigned.uploadUrl, {
      method: 'PUT',
      headers: presigned.requiredHeaders,
      body: fileOrBlob,
    });

    if (!putRes.ok) {
      throw new ApiError(
        putRes.status || 502,
        'MEDIA_UPLOAD_FAILED',
        'No pudimos subir el audio al almacenamiento.',
      );
    }

    return await apiFetch(`/api/v1/media/activity-audio/${presigned.assetId}/confirm`, {
      method: 'POST',
      schema: ActivityAudioConfirmResponseSchema,
    });
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      throw new ApiError(
        err.statusCode,
        err.code,
        mapActivityAudioErrorMessage(err.code, err.message),
        err.details,
      );
    }
    throw err;
  }
}
