import { AnnouncementAttachmentKind } from '@upward-english/shared';

const MAX_SANITIZED_FILENAME_LENGTH = 120;

export function resolveAttachmentExtension(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'application/pdf':
      return 'pdf';
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    default:
      return 'jpg';
  }
}

export function resolveAttachmentKind(mimeType: string): AnnouncementAttachmentKind | null {
  switch (mimeType.toLowerCase()) {
    case 'application/pdf':
      return AnnouncementAttachmentKind.pdf;
    case 'image/jpeg':
    case 'image/png':
    case 'image/webp':
      return AnnouncementAttachmentKind.image;
    default:
      return null;
  }
}

function stripControlCharsAndUnsafe(value: string): string {
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 31 || code === 127) {
      continue;
    }
    const ch = value[i] ?? '';
    if (ch === '"' || ch === "'" || ch === ';' || ch === '\\' || ch === '/') {
      out += '_';
      continue;
    }
    out += ch;
  }
  return out;
}

/**
 * Sanitiza nombres de archivo aportados por el cliente para evitar path traversal,
 * inyección de cabeceras CRLF/comillas y extensiones engañosas.
 */
export function sanitizeAttachmentFilename(
  raw: string,
  kind: AnnouncementAttachmentKind,
  mimeType: string,
): string {
  const expectedExt = resolveAttachmentExtension(mimeType);
  const basename = raw.split(/[\\/]/).pop() ?? '';
  const cleaned = stripControlCharsAndUnsafe(basename)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');

  const dotIdx = cleaned.lastIndexOf('.');
  const rawStem = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const stem = rawStem.replace(/\.+$/, '').trim() || (kind === AnnouncementAttachmentKind.pdf ? 'documento' : 'imagen');

  const suffix = `.${expectedExt}`;
  const maxStemLength = Math.max(1, MAX_SANITIZED_FILENAME_LENGTH - suffix.length);
  const truncatedStem = stem.slice(0, maxStemLength).trim() || (kind === AnnouncementAttachmentKind.pdf ? 'documento' : 'imagen');
  return `${truncatedStem}${suffix}`;
}

function encodeRfc5987ValueChars(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Genera cabecera Content-Disposition segura (fallback ASCII + filename* UTF-8).
 */
export function buildContentDisposition(
  disposition: 'inline' | 'attachment',
  filename: string,
): string {
  const safeName = stripControlCharsAndUnsafe(filename).trim() || 'archivo';
  const asciiFallback = safeName
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '_')
    .replace(/["\\;]/g, '_')
    .trim() || 'archivo';
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encodeRfc5987ValueChars(safeName)}`;
}

/**
 * Verifica la firma binaria mágica de un documento PDF (`%PDF-1.` o `%PDF-2.`)
 * en offset 0, rechazando HTML, scripts, ejecutables o ZIP renombrados a `.pdf`.
 */
export function probePdfHeader(buf: Uint8Array): boolean {
  if (!buf || buf.length < 7) {
    return false;
  }
  const hasMagic =
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d;   // -
  if (!hasMagic) {
    return false;
  }
  const major = buf[5];
  const dot = buf[6];
  return (major === 0x31 || major === 0x32) && dot === 0x2e;
}
