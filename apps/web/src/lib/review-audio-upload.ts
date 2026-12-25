import {
  REVIEW_AUDIO_MAX_BYTES,
  REVIEW_AUDIO_MIN_SECONDS,
  ReviewAudioConfirmResponse,
  ReviewAudioConfirmResponseSchema,
  ReviewAudioUploadUrlResponse,
  ReviewAudioUploadUrlResponseSchema,
} from '@upward-english/shared';
import { apiFetch, ApiError } from './api';

export function getSupportedReviewAudioMimeType(): string {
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

export function mapReviewAudioErrorMessage(code?: string): string {
  switch (code) {
    case 'AUDIO_FILE_TOO_LARGE':
      return 'La nota de voz supera el tamaño máximo de 5 MB. Graba un mensaje más corto.';
    case 'AUDIO_IMPLAUSIBLE_DURATION':
      return `La grabación es muy corta. Graba al menos ${REVIEW_AUDIO_MIN_SECONDS} segundos.`;
    case 'AUDIO_EXCEEDS_MAX_DURATION':
      return 'La nota de voz supera el máximo de 1 minuto y 30 segundos.';
    case 'INVALID_MEDIA_FORMAT':
      return 'No pudimos validar el formato de la nota de voz. Intenta grabar de nuevo.';
    case 'INVALID_REVIEW_AUDIO_REFERENCE':
      return 'La nota de voz ya no es válida para esta entrega. Grábala nuevamente antes de guardar.';
    case 'MEDIA_NOT_FOUND':
      return 'La nota de voz ya no está disponible.';
    default:
      return 'No pudimos subir la nota de voz. Revisa tu conexión e intenta de nuevo.';
  }
}

export interface UploadedReviewAudioResult {
  assetId: string;
  durationSeconds: number;
}

/**
 * Sube y confirma una nota de voz docente directamente a R2 (online-only, sin IndexedDB; SPEC-19 RF-8).
 */
export async function uploadAndConfirmReviewAudio(
  attemptId: string,
  blob: Blob,
): Promise<UploadedReviewAudioResult> {
  if (blob.size <= 0) {
    throw new ApiError(422, 'INVALID_MEDIA_FORMAT', mapReviewAudioErrorMessage('INVALID_MEDIA_FORMAT'));
  }
  if (blob.size > REVIEW_AUDIO_MAX_BYTES) {
    throw new ApiError(413, 'AUDIO_FILE_TOO_LARGE', mapReviewAudioErrorMessage('AUDIO_FILE_TOO_LARGE'));
  }

  const mimeType = blob.type || 'audio/webm';
  const uploadData = await apiFetch<ReviewAudioUploadUrlResponse>(
    `/api/v1/reviews/attempts/${attemptId}/audio/upload-url`,
    {
      method: 'POST',
      body: JSON.stringify({ mimeType, sizeBytes: blob.size }),
      schema: ReviewAudioUploadUrlResponseSchema,
    },
  );

  const putRes = await fetch(uploadData.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: blob,
  });

  if (!putRes.ok) {
    throw new ApiError(
      putRes.status || 502,
      'UPLOAD_FAILED',
      'No pudimos subir la nota de voz. Revisa tu conexión e intenta de nuevo.',
    );
  }

  const confirmed = await apiFetch<ReviewAudioConfirmResponse>(
    `/api/v1/reviews/audio/${uploadData.assetId}/confirm`,
    {
      method: 'POST',
      schema: ReviewAudioConfirmResponseSchema,
    },
  );

  return {
    assetId: confirmed.assetId,
    durationSeconds: confirmed.durationSeconds,
  };
}
