import {
  ACTIVITY_IMAGE_ALLOWED_MIME_TYPES,
  ACTIVITY_IMAGE_MAX_BYTES,
  ActivityImageConfirmResponse,
  ActivityImageConfirmResponseSchema,
  ActivityImageUploadUrlResponseSchema,
} from '@upward-english/shared';
import { ApiError, apiFetch } from './api';

export type AllowedActivityImageMime = (typeof ACTIVITY_IMAGE_ALLOWED_MIME_TYPES)[number];

export interface ActivityImageValidationResult {
  valid: boolean;
  code?: 'IMAGE_FILE_TOO_LARGE' | 'INVALID_MEDIA_FORMAT';
  message?: string;
}

const MAX_DIMENSION_PX = 800;

export function isAllowedActivityImageMime(mimeType: string): mimeType is AllowedActivityImageMime {
  return ACTIVITY_IMAGE_ALLOWED_MIME_TYPES.some((allowed) => allowed === mimeType);
}

export function mapActivityImageErrorMessage(code: string, fallback?: string): string {
  switch (code) {
    case 'IMAGE_FILE_TOO_LARGE':
      return 'La imagen supera el tamaño máximo permitido de 2 MB.';
    case 'INVALID_MEDIA_FORMAT':
      return 'Formato no compatible. Usa una imagen PNG, JPEG o WebP válida.';
    case 'INVALID_MEDIA_REFERENCE':
      return 'Una imagen adjunta no es válida o ya no está disponible. Vuelve a subirla antes de guardar.';
    case 'MEDIA_NOT_AVAILABLE':
      return 'El almacenamiento de imágenes no está disponible en este momento.';
    case 'RATE_LIMIT_EXCEEDED':
      return 'Subiste demasiadas imágenes seguidas. Espera un momento e inténtalo de nuevo.';
    default:
      return fallback || 'No se pudo procesar la imagen. Intenta con otro archivo PNG, JPEG o WebP.';
  }
}

export function validateActivityImageFile(file: {
  type: string;
  size: number;
}): ActivityImageValidationResult {
  if (!isAllowedActivityImageMime(file.type)) {
    return {
      valid: false,
      code: 'INVALID_MEDIA_FORMAT',
      message: mapActivityImageErrorMessage('INVALID_MEDIA_FORMAT'),
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      code: 'INVALID_MEDIA_FORMAT',
      message: mapActivityImageErrorMessage('INVALID_MEDIA_FORMAT'),
    };
  }
  if (file.size > ACTIVITY_IMAGE_MAX_BYTES) {
    return {
      valid: false,
      code: 'IMAGE_FILE_TOO_LARGE',
      message: mapActivityImageErrorMessage('IMAGE_FILE_TOO_LARGE'),
    };
  }
  return { valid: true };
}

function loadHtmlImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file).then((bitmap) => ({
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => {
        if (typeof bitmap.close === 'function') bitmap.close();
      },
    }));
  }

  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof URL.createObjectURL !== 'function') {
      reject(new Error('No image loader available'));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Image decode failed'));
    };
    img.src = objectUrl;
  });
}

/**
 * Redimensiona proporcionalmente hasta 800x800 px y re-codifica en canvas para
 * eliminar metadatos EXIF. Si el entorno/navegador no soporta canvas o la
 * decodificación falla, conserva el archivo original para que el servidor lo valide.
 */
export async function resizeAndStripExif(file: File): Promise<{
  blob: Blob;
  mimeType: AllowedActivityImageMime;
}> {
  const targetMime: AllowedActivityImageMime = isAllowedActivityImageMime(file.type)
    ? file.type
    : 'image/jpeg';

  if (typeof document === 'undefined' || !isAllowedActivityImageMime(file.type)) {
    return { blob: file, mimeType: targetMime };
  }

  try {
    const loaded = await loadHtmlImage(file);
    try {
      const { width, height } = loaded;
      if (width <= 0 || height <= 0) {
        return { blob: file, mimeType: targetMime };
      }

      const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(width, height));
      const targetWidth = Math.max(16, Math.round(width * scale));
      const targetHeight = Math.max(16, Math.round(height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return { blob: file, mimeType: targetMime };
      }

      loaded.draw(ctx, targetWidth, targetHeight);

      const encodedBlob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob(
          (result) => resolve(result),
          targetMime,
          targetMime === 'image/png' ? undefined : 0.86,
        );
      });

      if (!encodedBlob || encodedBlob.size <= 0) {
        return { blob: file, mimeType: targetMime };
      }

      const encodedMime: AllowedActivityImageMime = isAllowedActivityImageMime(encodedBlob.type)
        ? encodedBlob.type
        : targetMime;

      // Si el archivo original ya estaba dentro del tamaño y la re-codificación PNG lo infló, conservar solo si no hace falta encoger dimensiones
      if (
        scale === 1 &&
        encodedBlob.size > file.size &&
        encodedBlob.size > ACTIVITY_IMAGE_MAX_BYTES &&
        file.size <= ACTIVITY_IMAGE_MAX_BYTES
      ) {
        return { blob: file, mimeType: targetMime };
      }

      return { blob: encodedBlob, mimeType: encodedMime };
    } finally {
      loaded.cleanup();
    }
  } catch {
    return { blob: file, mimeType: targetMime };
  }
}

export async function uploadActivityImage(
  file: File,
  options?: { activityId?: string },
): Promise<ActivityImageConfirmResponse> {
  if (!isAllowedActivityImageMime(file.type)) {
    throw new ApiError(400, 'INVALID_MEDIA_FORMAT', mapActivityImageErrorMessage('INVALID_MEDIA_FORMAT'));
  }

  const processed = await resizeAndStripExif(file);
  const validation = validateActivityImageFile({
    type: processed.mimeType,
    size: processed.blob.size,
  });

  if (!validation.valid) {
    const code = validation.code || 'INVALID_MEDIA_FORMAT';
    throw new ApiError(
      code === 'IMAGE_FILE_TOO_LARGE' ? 413 : 400,
      code,
      validation.message || mapActivityImageErrorMessage(code),
    );
  }

  try {
    const presigned = await apiFetch('/api/v1/media/activity-images/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        mimeType: processed.mimeType,
        sizeBytes: processed.blob.size,
        ...(options?.activityId ? { activityId: options.activityId } : {}),
      }),
      schema: ActivityImageUploadUrlResponseSchema,
    });

    const putRes = await fetch(presigned.uploadUrl, {
      method: 'PUT',
      headers: presigned.requiredHeaders,
      body: processed.blob,
    });

    if (!putRes.ok) {
      throw new ApiError(
        putRes.status,
        'MEDIA_UPLOAD_FAILED',
        'No se pudo subir la imagen al almacenamiento.',
      );
    }

    return await apiFetch(`/api/v1/media/activity-images/${presigned.assetId}/confirm`, {
      method: 'POST',
      schema: ActivityImageConfirmResponseSchema,
    });
  } catch (err) {
    if (err instanceof ApiError) {
      throw new ApiError(
        err.statusCode,
        err.code,
        mapActivityImageErrorMessage(err.code, err.message),
        err.details,
      );
    }
    throw err;
  }
}
