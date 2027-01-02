import { z } from 'zod';
import {
  AnnouncementAttachmentKind,
  AnnouncementTargetScope,
  MediaAssetStatus,
} from './enums';

declare const URL: {
  new (url: string, base?: string): {
    protocol: string;
    hostname: string;
    username: string;
    password: string;
  };
};

export const ANNOUNCEMENT_TITLE_MAX_LENGTH = 120;
export const ANNOUNCEMENT_BODY_MAX_LENGTH = 3000;
export const ANNOUNCEMENT_MAX_LINKS = 5;
export const ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH = 80;
export const ANNOUNCEMENT_LINK_URL_MAX_LENGTH = 2048;
export const ANNOUNCEMENT_MAX_ATTACHMENTS = 5;
export const ANNOUNCEMENT_MAX_PINNED = 3;
export const ANNOUNCEMENT_MAX_ACTIVE = 500;
export const ANNOUNCEMENT_IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB
export const ANNOUNCEMENT_PDF_MAX_BYTES = 10 * 1024 * 1024; // 10 MiB

export const ANNOUNCEMENT_IMAGE_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export type AnnouncementImageMimeType =
  (typeof ANNOUNCEMENT_IMAGE_ALLOWED_MIME_TYPES)[number];

export const ANNOUNCEMENT_PDF_MIME_TYPE = 'application/pdf' as const;

export const ANNOUNCEMENT_ATTACHMENT_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;
export type AnnouncementAttachmentMimeType =
  (typeof ANNOUNCEMENT_ATTACHMENT_ALLOWED_MIME_TYPES)[number];

export const ANNOUNCEMENT_ATTACHMENT_DISPOSITIONS = [
  'inline',
  'attachment',
] as const;
export type AnnouncementAttachmentDisposition =
  (typeof ANNOUNCEMENT_ATTACHMENT_DISPOSITIONS)[number];

/**
 * Validador puro para enlaces de avisos de clase en http:// o https:// (SPEC-16 §3 RF-2, decisión 159).
 * Bloquea esquemas inseguros (javascript:, data:, file:, ftp:), espacios y credenciales embebidas.
 */
export function isValidAnnouncementLinkUrl(raw: unknown): boolean {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > ANNOUNCEMENT_LINK_URL_MAX_LENGTH) {
    return false;
  }
  if (/\s/.test(trimmed)) return false;
  try {
    if (typeof URL === 'undefined') return false;
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (!parsed.hostname || parsed.hostname.trim() === '') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    return true;
  } catch {
    return false;
  }
}

export const AnnouncementLinkSchema = z.object({
  url: z
    .string()
    .trim()
    .min(1, 'La URL es obligatoria')
    .max(
      ANNOUNCEMENT_LINK_URL_MAX_LENGTH,
      `La URL no puede superar ${ANNOUNCEMENT_LINK_URL_MAX_LENGTH} caracteres`,
    )
    .refine(isValidAnnouncementLinkUrl, {
      message: 'Usa un enlace válido que comience con http:// o https://',
    }),
  label: z
    .string()
    .trim()
    .max(
      ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH,
      `La etiqueta no puede superar ${ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH} caracteres`,
    )
    .optional(),
});
export type AnnouncementLink = z.infer<typeof AnnouncementLinkSchema>;

export const CreateAnnouncementSchema = z
  .object({
    title: z
      .string()
      .trim()
      .max(
        ANNOUNCEMENT_TITLE_MAX_LENGTH,
        `El título no puede superar ${ANNOUNCEMENT_TITLE_MAX_LENGTH} caracteres`,
      )
      .nullable()
      .optional(),
    body: z
      .string()
      .trim()
      .min(1, 'Escribe el mensaje del aviso')
      .max(
        ANNOUNCEMENT_BODY_MAX_LENGTH,
        `El mensaje no puede superar ${ANNOUNCEMENT_BODY_MAX_LENGTH} caracteres`,
      ),
    targetScope: z.nativeEnum(AnnouncementTargetScope),
    groupIds: z.array(z.string().uuid()).optional().default([]),
    studentIds: z.array(z.string().uuid()).optional().default([]),
    links: z
      .array(AnnouncementLinkSchema)
      .max(
        ANNOUNCEMENT_MAX_LINKS,
        `Puedes agregar hasta ${ANNOUNCEMENT_MAX_LINKS} enlaces`,
      )
      .optional()
      .default([]),
    attachmentIds: z
      .array(z.string().uuid())
      .max(
        ANNOUNCEMENT_MAX_ATTACHMENTS,
        `Puedes adjuntar hasta ${ANNOUNCEMENT_MAX_ATTACHMENTS} archivos`,
      )
      .optional()
      .default([]),
    isPinned: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (
      data.targetScope === AnnouncementTargetScope.targeted &&
      data.groupIds.length === 0 &&
      data.studentIds.length === 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['targetScope'],
        message: 'Selecciona al menos un grupo o un alumno',
      });
    }
  });
export type CreateAnnouncementInput = z.infer<typeof CreateAnnouncementSchema>;

export const UpdateAnnouncementSchema = z.object({
  title: z
    .string()
    .trim()
    .max(
      ANNOUNCEMENT_TITLE_MAX_LENGTH,
      `El título no puede superar ${ANNOUNCEMENT_TITLE_MAX_LENGTH} caracteres`,
    )
    .nullable()
    .optional(),
  body: z
    .string()
    .trim()
    .min(1, 'Escribe el mensaje del aviso')
    .max(
      ANNOUNCEMENT_BODY_MAX_LENGTH,
      `El mensaje no puede superar ${ANNOUNCEMENT_BODY_MAX_LENGTH} caracteres`,
    )
    .optional(),
  targetScope: z.nativeEnum(AnnouncementTargetScope).optional(),
  groupIds: z.array(z.string().uuid()).optional(),
  studentIds: z.array(z.string().uuid()).optional(),
  links: z
    .array(AnnouncementLinkSchema)
    .max(
      ANNOUNCEMENT_MAX_LINKS,
      `Puedes agregar hasta ${ANNOUNCEMENT_MAX_LINKS} enlaces`,
    )
    .optional(),
  attachmentIds: z
    .array(z.string().uuid())
    .max(
      ANNOUNCEMENT_MAX_ATTACHMENTS,
      `Puedes adjuntar hasta ${ANNOUNCEMENT_MAX_ATTACHMENTS} archivos`,
    )
    .optional(),
  isPinned: z.boolean().optional(),
});
export type UpdateAnnouncementInput = z.infer<typeof UpdateAnnouncementSchema>;

export const PinAnnouncementSchema = z.object({
  isPinned: z.boolean(),
});
export type PinAnnouncementInput = z.infer<typeof PinAnnouncementSchema>;

export const AnnouncementAttachmentUploadUrlRequestSchema = z
  .object({
    originalFilename: z
      .string()
      .trim()
      .min(1, 'El nombre del archivo es obligatorio')
      .max(255, 'El nombre del archivo es demasiado largo'),
    mimeType: z.enum(ANNOUNCEMENT_ATTACHMENT_ALLOWED_MIME_TYPES, {
      message: 'Archivo no válido: usa JPG, PNG, WebP o PDF.',
    }),
    sizeBytes: z
      .number()
      .int('El tamaño debe ser un entero')
      .min(1, 'El archivo no puede estar vacío'),
  })
  .superRefine((data, ctx) => {
    const isPdf = data.mimeType === ANNOUNCEMENT_PDF_MIME_TYPE;
    const maxBytes = isPdf ? ANNOUNCEMENT_PDF_MAX_BYTES : ANNOUNCEMENT_IMAGE_MAX_BYTES;
    if (data.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['sizeBytes'],
        message: isPdf
          ? 'El PDF supera el límite de 10 MB.'
          : 'La imagen supera el límite de 2 MB.',
      });
    }
  });
export type AnnouncementAttachmentUploadUrlRequest = z.infer<
  typeof AnnouncementAttachmentUploadUrlRequestSchema
>;

export const AnnouncementAttachmentUploadUrlResponseSchema = z.object({
  attachmentId: z.string().uuid(),
  kind: z.nativeEnum(AnnouncementAttachmentKind),
  uploadUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  requiredHeaders: z.record(z.string(), z.string()),
});
export type AnnouncementAttachmentUploadUrlResponse = z.infer<
  typeof AnnouncementAttachmentUploadUrlResponseSchema
>;

export const AnnouncementAttachmentConfirmResponseSchema = z.object({
  id: z.string().uuid(),
  kind: z.nativeEnum(AnnouncementAttachmentKind),
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
  status: z.nativeEnum(MediaAssetStatus),
});
export type AnnouncementAttachmentConfirmResponse = z.infer<
  typeof AnnouncementAttachmentConfirmResponseSchema
>;

export const AnnouncementAttachmentUrlResponseSchema = z.object({
  url: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  originalFilename: z.string(),
  mimeType: z.string(),
});
export type AnnouncementAttachmentUrlResponse = z.infer<
  typeof AnnouncementAttachmentUrlResponseSchema
>;

export const AnnouncementAttachmentViewSchema = z.object({
  id: z.string().uuid(),
  kind: z.nativeEnum(AnnouncementAttachmentKind),
  originalFilename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  width: z.number().int().nullable().optional().default(null),
  height: z.number().int().nullable().optional().default(null),
  previewUrl: z.string().nullable().optional().default(null),
});
export type AnnouncementAttachmentView = z.infer<
  typeof AnnouncementAttachmentViewSchema
>;

export const AnnouncementTargetGroupRefSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
});
export type AnnouncementTargetGroupRef = z.infer<
  typeof AnnouncementTargetGroupRefSchema
>;

export const AnnouncementTargetStudentRefSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  groupName: z.string().nullable().optional().default(null),
});
export type AnnouncementTargetStudentRef = z.infer<
  typeof AnnouncementTargetStudentRefSchema
>;

export const TeacherAnnouncementViewSchema = z.object({
  id: z.string().uuid(),
  title: z.string().nullable(),
  body: z.string(),
  targetScope: z.nativeEnum(AnnouncementTargetScope),
  targetGroups: z.array(AnnouncementTargetGroupRefSchema),
  targetStudents: z.array(AnnouncementTargetStudentRefSchema),
  links: z.array(AnnouncementLinkSchema),
  attachments: z.array(AnnouncementAttachmentViewSchema),
  isPinned: z.boolean(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  pinnedAt: z.string().nullable(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  editedAt: z.string().nullable(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  updatedAt: z.string(),
  readCount: z.number().int().nonnegative(),
  totalRecipientsCount: z.number().int().nonnegative(),
});
export type TeacherAnnouncementView = z.infer<
  typeof TeacherAnnouncementViewSchema
>;

export const TeacherAnnouncementListResponseSchema = z.object({
  items: z.array(TeacherAnnouncementViewSchema),
  total: z.number().int().nonnegative(),
  pinnedCount: z.number().int().nonnegative(),
  maxPinned: z.number().int().positive(),
  maxAnnouncements: z.number().int().positive(),
});
export type TeacherAnnouncementListResponse = z.infer<
  typeof TeacherAnnouncementListResponseSchema
>;

export const AnnouncementReadEntrySchema = z.object({
  studentId: z.string().uuid(),
  studentName: z.string(),
  groupName: z.string().nullable(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  readAt: z.string(),
});
export type AnnouncementReadEntry = z.infer<typeof AnnouncementReadEntrySchema>;

export const AnnouncementUnreadEntrySchema = z.object({
  studentId: z.string().uuid(),
  studentName: z.string(),
  groupName: z.string().nullable(),
});
export type AnnouncementUnreadEntry = z.infer<
  typeof AnnouncementUnreadEntrySchema
>;

export const AnnouncementReadsDetailResponseSchema = z.object({
  announcementId: z.string().uuid(),
  readCount: z.number().int().nonnegative(),
  totalRecipientsCount: z.number().int().nonnegative(),
  readBy: z.array(AnnouncementReadEntrySchema),
  unreadBy: z.array(AnnouncementUnreadEntrySchema),
});
export type AnnouncementReadsDetailResponse = z.infer<
  typeof AnnouncementReadsDetailResponseSchema
>;

export const StudentAnnouncementViewSchema = z.object({
  id: z.string().uuid(),
  title: z.string().nullable(),
  body: z.string(),
  authorName: z.string(),
  links: z.array(AnnouncementLinkSchema),
  attachments: z.array(AnnouncementAttachmentViewSchema),
  isPinned: z.boolean(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  pinnedAt: z.string().nullable(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  editedAt: z.string().nullable(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  createdAt: z.string(),
  isRead: z.boolean(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  readAt: z.string().nullable(),
});
export type StudentAnnouncementView = z.infer<
  typeof StudentAnnouncementViewSchema
>;

export const StudentAnnouncementListResponseSchema = z.object({
  items: z.array(StudentAnnouncementViewSchema),
  total: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative(),
});
export type StudentAnnouncementListResponse = z.infer<
  typeof StudentAnnouncementListResponseSchema
>;

export const StudentAnnouncementUnreadCountResponseSchema = z.object({
  unreadCount: z.number().int().nonnegative(),
});
export type StudentAnnouncementUnreadCountResponse = z.infer<
  typeof StudentAnnouncementUnreadCountResponseSchema
>;

export const StudentAnnouncementReadResponseSchema = z.object({
  announcementId: z.string().uuid(),
  // guardrails-ignore G-C03: timestamps de solo lectura devueltos por el servidor
  readAt: z.string(),
});
export type StudentAnnouncementReadResponse = z.infer<
  typeof StudentAnnouncementReadResponseSchema
>;

export const UpdateAnnouncementsFlagResponseSchema = z.object({
  key: z.literal('announcements'),
  enabled: z.boolean(),
});
export type UpdateAnnouncementsFlagResponse = z.infer<
  typeof UpdateAnnouncementsFlagResponseSchema
>;
