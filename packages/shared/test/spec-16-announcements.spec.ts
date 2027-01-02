import { describe, it, expect } from 'vitest';
import {
  ANNOUNCEMENT_BODY_MAX_LENGTH,
  ANNOUNCEMENT_IMAGE_MAX_BYTES,
  ANNOUNCEMENT_MAX_ATTACHMENTS,
  ANNOUNCEMENT_MAX_LINKS,
  ANNOUNCEMENT_PDF_MAX_BYTES,
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  AnnouncementAttachmentUploadUrlRequestSchema,
  AnnouncementTargetScope,
  CreateAnnouncementSchema,
  FeatureFlagsResponseSchema,
  isValidAnnouncementLinkUrl,
} from '../src';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';

describe('SPEC-16 RF-1: contratos compartidos de avisos de clase', () => {
  it('valida enlaces http(s) estrictos y rechaza esquemas inseguros o credenciales', () => {
    expect(isValidAnnouncementLinkUrl('https://upwardenglish.app/guia')).toBe(true);
    expect(isValidAnnouncementLinkUrl('http://example.com/recurso')).toBe(true);
    expect(isValidAnnouncementLinkUrl('javascript:alert(1)')).toBe(false);
    expect(isValidAnnouncementLinkUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isValidAnnouncementLinkUrl('ftp://files.example.com/a.pdf')).toBe(false);
    expect(isValidAnnouncementLinkUrl('https://user:pass@example.com')).toBe(false);
    expect(isValidAnnouncementLinkUrl('https://example.com/con espacio')).toBe(false);
    expect(isValidAnnouncementLinkUrl('')).toBe(false);
  });

  it('valida CreateAnnouncementSchema para alcance all y targeted con límites', () => {
    const validAll = CreateAnnouncementSchema.safeParse({
      title: 'Recordatorio',
      body: 'Traer cuaderno mañana.',
      targetScope: AnnouncementTargetScope.all,
      links: [{ url: 'https://example.com', label: 'Guía' }],
      attachmentIds: [UUID_1],
      isPinned: true,
    });
    expect(validAll.success).toBe(true);

    const emptyTargeted = CreateAnnouncementSchema.safeParse({
      body: 'Aviso dirigido',
      targetScope: AnnouncementTargetScope.targeted,
      groupIds: [],
      studentIds: [],
    });
    expect(emptyTargeted.success).toBe(false);

    const tooManyLinks = CreateAnnouncementSchema.safeParse({
      body: 'Muchos enlaces',
      targetScope: AnnouncementTargetScope.all,
      links: Array.from({ length: ANNOUNCEMENT_MAX_LINKS + 1 }, (_, i) => ({
        url: `https://example.com/${i}`,
      })),
    });
    expect(tooManyLinks.success).toBe(false);

    const tooManyAttachments = CreateAnnouncementSchema.safeParse({
      body: 'Muchos adjuntos',
      targetScope: AnnouncementTargetScope.targeted,
      groupIds: [UUID_1],
      attachmentIds: Array.from({ length: ANNOUNCEMENT_MAX_ATTACHMENTS + 1 }, () => UUID_2),
    });
    expect(tooManyAttachments.success).toBe(false);

    const longTitle = CreateAnnouncementSchema.safeParse({
      title: 'A'.repeat(ANNOUNCEMENT_TITLE_MAX_LENGTH + 1),
      body: 'Cuerpo válido',
      targetScope: AnnouncementTargetScope.all,
    });
    expect(longTitle.success).toBe(false);

    const longBody = CreateAnnouncementSchema.safeParse({
      body: 'B'.repeat(ANNOUNCEMENT_BODY_MAX_LENGTH + 1),
      targetScope: AnnouncementTargetScope.all,
    });
    expect(longBody.success).toBe(false);
  });

  it('valida límites de tamaño por tipo MIME en upload-url', () => {
    expect(
      AnnouncementAttachmentUploadUrlRequestSchema.safeParse({
        originalFilename: 'foto.png',
        mimeType: 'image/png',
        sizeBytes: ANNOUNCEMENT_IMAGE_MAX_BYTES,
      }).success,
    ).toBe(true);

    expect(
      AnnouncementAttachmentUploadUrlRequestSchema.safeParse({
        originalFilename: 'foto.png',
        mimeType: 'image/png',
        sizeBytes: ANNOUNCEMENT_IMAGE_MAX_BYTES + 1,
      }).success,
    ).toBe(false);

    expect(
      AnnouncementAttachmentUploadUrlRequestSchema.safeParse({
        originalFilename: 'guia.pdf',
        mimeType: 'application/pdf',
        sizeBytes: ANNOUNCEMENT_PDF_MAX_BYTES,
      }).success,
    ).toBe(true);

    expect(
      AnnouncementAttachmentUploadUrlRequestSchema.safeParse({
        originalFilename: 'guia.pdf',
        mimeType: 'application/pdf',
        sizeBytes: ANNOUNCEMENT_PDF_MAX_BYTES + 1,
      }).success,
    ).toBe(false);

    expect(
      AnnouncementAttachmentUploadUrlRequestSchema.safeParse({
        originalFilename: 'script.svg',
        mimeType: 'image/svg+xml',
        sizeBytes: 100,
      }).success,
    ).toBe(false);
  });

  it('incluye flag announcements en FeatureFlagsResponseSchema', () => {
    const parsed = FeatureFlagsResponseSchema.parse({
      flags: { games: true, extra_content: false, announcements: true },
    });
    expect(parsed.flags?.announcements).toBe(true);
  });
});
