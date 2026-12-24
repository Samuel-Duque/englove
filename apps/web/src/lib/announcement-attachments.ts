import {
  ANNOUNCEMENT_ATTACHMENT_ALLOWED_MIME_TYPES,
  ANNOUNCEMENT_IMAGE_MAX_BYTES,
  ANNOUNCEMENT_PDF_MAX_BYTES,
  ANNOUNCEMENT_PDF_MIME_TYPE,
  AnnouncementAttachmentConfirmResponse,
  AnnouncementAttachmentConfirmResponseSchema,
  AnnouncementAttachmentDisposition,
  AnnouncementAttachmentMimeType,
  AnnouncementAttachmentUploadUrlResponseSchema,
  AnnouncementAttachmentUrlResponse,
  AnnouncementAttachmentUrlResponseSchema,
} from '@upward-english/shared';
import { ApiError, apiFetch } from './api';

export function isAllowedAnnouncementAttachmentMime(
  mimeType: string,
): mimeType is AnnouncementAttachmentMimeType {
  const normalized = mimeType.trim().toLowerCase();
  return ANNOUNCEMENT_ATTACHMENT_ALLOWED_MIME_TYPES.some(
    (allowed) => allowed === normalized,
  );
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb} KB`;
}

export function mapAnnouncementErrorMessage(code: string, fallback?: string): string {
  switch (code) {
    case 'ANNOUNCEMENT_PIN_LIMIT_REACHED':
      return 'Ya tienes 3 avisos fijados. Quita el fijado de uno para fijar este.';
    case 'ANNOUNCEMENT_LIMIT_REACHED':
      return 'Alcanzaste el límite de 500 avisos activos.';
    case 'ANNOUNCEMENT_RECIPIENTS_REQUIRED':
      return 'Selecciona al menos un grupo o un alumno.';
    case 'ANNOUNCEMENT_LINKS_LIMIT':
      return 'Puedes agregar hasta 5 enlaces por aviso.';
    case 'ANNOUNCEMENT_ATTACHMENTS_LIMIT':
      return 'Puedes adjuntar hasta 5 archivos por aviso.';
    case 'PDF_FILE_TOO_LARGE':
      return 'El PDF supera el límite de 10 MB.';
    case 'IMAGE_FILE_TOO_LARGE':
      return 'La imagen supera el límite de 2 MB.';
    case 'INVALID_ATTACHMENT_FORMAT':
      return 'Archivo no válido: usa JPG, PNG, WebP o PDF.';
    case 'INVALID_ATTACHMENT_REFERENCE':
      return 'Uno de los archivos adjuntos ya no está disponible. Vuelve a subirlo.';
    case 'ANNOUNCEMENTS_DISABLED':
      return 'La sección de avisos no está disponible en este momento.';
    case 'ANNOUNCEMENT_NOT_FOUND':
      return 'El aviso no existe o ya no está disponible.';
    case 'RATE_LIMITED':
    case 'RATE_LIMIT_EXCEEDED':
      return 'Subiste demasiados archivos seguidos. Espera un momento e inténtalo de nuevo.';
    default:
      return fallback || 'No se pudo completar la operación. Intenta de nuevo.';
  }
}

export function validateAnnouncementAttachmentFile(file: {
  type: string;
  size: number;
}): { valid: true; mimeType: AnnouncementAttachmentMimeType } | { valid: false; code: string; message: string } {
  const mime = file.type.trim().toLowerCase();
  if (!isAllowedAnnouncementAttachmentMime(mime)) {
    return {
      valid: false,
      code: 'INVALID_ATTACHMENT_FORMAT',
      message: mapAnnouncementErrorMessage('INVALID_ATTACHMENT_FORMAT'),
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      code: 'INVALID_ATTACHMENT_FORMAT',
      message: mapAnnouncementErrorMessage('INVALID_ATTACHMENT_FORMAT'),
    };
  }
  const isPdf = mime === ANNOUNCEMENT_PDF_MIME_TYPE;
  const maxBytes = isPdf ? ANNOUNCEMENT_PDF_MAX_BYTES : ANNOUNCEMENT_IMAGE_MAX_BYTES;
  if (file.size > maxBytes) {
    const code = isPdf ? 'PDF_FILE_TOO_LARGE' : 'IMAGE_FILE_TOO_LARGE';
    return {
      valid: false,
      code,
      message: mapAnnouncementErrorMessage(code),
    };
  }
  return { valid: true, mimeType: mime };
}

function putFileWithProgress(
  uploadUrl: string,
  headers: Record<string, string>,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<void> {
  if (typeof XMLHttpRequest === 'undefined') {
    return fetch(uploadUrl, {
      method: 'PUT',
      headers,
      body: file,
    }).then((res) => {
      if (!res.ok) {
        throw new ApiError(res.status, 'MEDIA_UPLOAD_FAILED', 'No se pudo subir el archivo.');
      }
      onProgress?.(100);
    });
  }

  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    for (const [headerName, headerValue] of Object.entries(headers)) {
      xhr.setRequestHeader(headerName, headerValue);
    }
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    });
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new ApiError(xhr.status, 'MEDIA_UPLOAD_FAILED', 'No se pudo subir el archivo.'));
      }
    });
    xhr.addEventListener('error', () => {
      reject(new ApiError(0, 'MEDIA_UPLOAD_FAILED', 'No se pudo conectar con el almacenamiento.'));
    });
    xhr.addEventListener('abort', () => {
      reject(new ApiError(0, 'MEDIA_UPLOAD_FAILED', 'La subida fue cancelada.'));
    });
    xhr.send(file);
  });
}

export async function uploadAnnouncementAttachment(
  file: File,
  onProgress?: (percent: number) => void,
): Promise<AnnouncementAttachmentConfirmResponse> {
  const validation = validateAnnouncementAttachmentFile(file);
  if (!validation.valid) {
    throw new ApiError(
      validation.code === 'PDF_FILE_TOO_LARGE' || validation.code === 'IMAGE_FILE_TOO_LARGE'
        ? 413
        : 422,
      validation.code,
      validation.message,
    );
  }

  try {
    onProgress?.(5);
    const presigned = await apiFetch('/api/v1/announcements/attachments/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        originalFilename: file.name || 'archivo',
        mimeType: validation.mimeType,
        sizeBytes: file.size,
      }),
      schema: AnnouncementAttachmentUploadUrlResponseSchema,
    });

    await putFileWithProgress(
      presigned.uploadUrl,
      presigned.requiredHeaders,
      file,
      (pct) => onProgress?.(Math.max(10, Math.round(pct * 0.9))),
    );

    const confirmed = await apiFetch(
      `/api/v1/announcements/attachments/${presigned.attachmentId}/confirm`,
      {
        method: 'POST',
        schema: AnnouncementAttachmentConfirmResponseSchema,
      },
    );
    onProgress?.(100);
    return confirmed;
  } catch (err) {
    if (err instanceof ApiError) {
      throw new ApiError(
        err.statusCode,
        err.code,
        mapAnnouncementErrorMessage(err.code, err.message),
        err.details,
      );
    }
    throw err;
  }
}

/**
 * Obtiene la URL prefirmada de un adjunto de aviso y la abre/descarga preservando
 * el contexto síncrono del gesto de usuario (compatible con bloqueo de popups en iOS/Safari PWA).
 */
export async function openAnnouncementAttachment(
  endpointPath: string,
  disposition: AnnouncementAttachmentDisposition,
): Promise<void> {
  const popup =
    disposition === 'inline' && typeof window !== 'undefined'
      ? window.open('', '_blank')
      : null;
  if (popup) {
    popup.opener = null;
  }

  try {
    const signed = await apiFetch<AnnouncementAttachmentUrlResponse>(
      `${endpointPath}?disposition=${disposition}`,
      { schema: AnnouncementAttachmentUrlResponseSchema },
    );

    if (disposition === 'attachment') {
      const link = document.createElement('a');
      link.href = signed.url;
      link.download = signed.originalFilename;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
      return;
    }

    if (popup && !popup.closed) {
      popup.location.replace(signed.url);
    } else if (typeof window !== 'undefined') {
      window.location.assign(signed.url);
    }
  } catch (err) {
    if (popup && !popup.closed) {
      popup.close();
    }
    throw err;
  }
}
