import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  formatFileSize,
  mapAnnouncementErrorMessage,
  openAnnouncementAttachment,
  validateAnnouncementAttachmentFile,
} from '../src/lib/announcement-attachments';
import { clearSharedDeviceSession } from '../src/lib/auth-hygiene';
import { QueryClient } from '@tanstack/react-query';

describe('SPEC-16: helpers y privacidad de avisos en frontend', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it('valida tamaños y formatos MIME permitidos para imágenes y PDFs', () => {
    expect(
      validateAnnouncementAttachmentFile({ type: 'image/png', size: 1024 }).valid,
    ).toBe(true);
    expect(
      validateAnnouncementAttachmentFile({ type: 'application/pdf', size: 5 * 1024 * 1024 }).valid,
    ).toBe(true);

    const bigImg = validateAnnouncementAttachmentFile({
      type: 'image/jpeg',
      size: 2 * 1024 * 1024 + 1,
    });
    expect(bigImg.valid).toBe(false);
    if (!bigImg.valid) {
      expect(bigImg.code).toBe('IMAGE_FILE_TOO_LARGE');
    }

    const bigPdf = validateAnnouncementAttachmentFile({
      type: 'application/pdf',
      size: 10 * 1024 * 1024 + 1,
    });
    expect(bigPdf.valid).toBe(false);
    if (!bigPdf.valid) {
      expect(bigPdf.code).toBe('PDF_FILE_TOO_LARGE');
    }

    const badMime = validateAnnouncementAttachmentFile({
      type: 'image/svg+xml',
      size: 200,
    });
    expect(badMime.valid).toBe(false);
    if (!badMime.valid) {
      expect(badMime.code).toBe('INVALID_ATTACHMENT_FORMAT');
    }
  });

  it('mapea los códigos de error exactos de SPEC-16 §7', () => {
    expect(mapAnnouncementErrorMessage('ANNOUNCEMENT_PIN_LIMIT_REACHED')).toBe(
      'Ya tienes 3 avisos fijados. Quita el fijado de uno para fijar este.',
    );
    expect(mapAnnouncementErrorMessage('ANNOUNCEMENT_LIMIT_REACHED')).toBe(
      'Alcanzaste el límite de 500 avisos activos.',
    );
    expect(mapAnnouncementErrorMessage('PDF_FILE_TOO_LARGE')).toBe(
      'El PDF supera el límite de 10 MB.',
    );
    expect(mapAnnouncementErrorMessage('IMAGE_FILE_TOO_LARGE')).toBe(
      'La imagen supera el límite de 2 MB.',
    );
    expect(mapAnnouncementErrorMessage('INVALID_ATTACHMENT_FORMAT')).toBe(
      'Archivo no válido: usa JPG, PNG, WebP o PDF.',
    );
    expect(mapAnnouncementErrorMessage('ANNOUNCEMENTS_DISABLED')).toBe(
      'La sección de avisos no está disponible en este momento.',
    );
  });

  it('formatea pesos de archivo en KB y MB', () => {
    expect(formatFileSize(512)).toBe('1 KB');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2,5 MB');
  });

  it('clearSharedDeviceSession limpia avisos cacheados en TanStack Query (logoutSharedDevice)', async () => {
    const qc = new QueryClient();
    qc.setQueryData(['student', 'announcements', 'list'], { items: [{ id: 'a-1' }] });
    qc.setQueryData(['student', 'announcements', 'unread-count'], { unreadCount: 2 });
    await clearSharedDeviceSession(qc, { broadcast: false });
    expect(qc.getQueryData(['student', 'announcements', 'list'])).toBeUndefined();
    expect(qc.getQueryData(['student', 'announcements', 'unread-count'])).toBeUndefined();
  });

  it('openAnnouncementAttachment preabre ventana en inline antes del fetch y cierra si falla (iOS/Safari PWA)', async () => {
    const replaceSpy = vi.fn();
    const closeSpy = vi.fn();
    const fakePopup = {
      opener: {} as unknown,
      closed: false,
      close: closeSpy,
      location: { replace: replaceSpy },
    };

    const openSpy = vi.fn(() => fakePopup);
    vi.stubGlobal('window', {
      open: openSpy,
      location: { assign: vi.fn() },
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          url: 'https://r2.example.com/signed.pdf',
          expiresInSeconds: 300,
          originalFilename: 'guia.pdf',
          mimeType: 'application/pdf',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await openAnnouncementAttachment('/api/v1/me/announcements/a1/attachments/att1/url', 'inline');
    expect(openSpy).toHaveBeenCalledWith('', '_blank');
    expect(fakePopup.opener).toBeNull();
    expect(replaceSpy).toHaveBeenCalledWith('https://r2.example.com/signed.pdf');
    expect(closeSpy).not.toHaveBeenCalled();

    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ statusCode: 404, code: 'ANNOUNCEMENT_NOT_FOUND', message: 'No encontrado' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    await expect(
      openAnnouncementAttachment('/api/v1/me/announcements/a1/attachments/att1/url', 'inline'),
    ).rejects.toThrow();
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
