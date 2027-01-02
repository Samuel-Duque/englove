import { z } from 'zod';
import {
  ACTIVITY_AUDIO_ALLOWED_MIME_TYPES,
  ACTIVITY_AUDIO_MAX_BYTES,
} from '../activities/media-support';

export const ACTIVITY_IMAGE_ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export type ActivityImageMimeType = (typeof ACTIVITY_IMAGE_ALLOWED_MIME_TYPES)[number];

export const ACTIVITY_IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MiB
export const ACTIVITY_IMAGE_MAX_PER_ACTIVITY = 50;

export const ActivityImageUploadUrlRequestSchema = z.object({
  mimeType: z.enum(ACTIVITY_IMAGE_ALLOWED_MIME_TYPES, {
    message: 'Solo se permiten imágenes PNG, JPEG o WebP',
  }),
  sizeBytes: z
    .number()
    .int('El tamaño debe ser un entero')
    .min(1, 'La imagen no puede estar vacía')
    .max(ACTIVITY_IMAGE_MAX_BYTES, 'La imagen supera el límite de 2 MB'),
  activityId: z.string().uuid('activityId debe ser un UUID v4 válido').optional(),
});

export type ActivityImageUploadUrlRequest = z.infer<typeof ActivityImageUploadUrlRequestSchema>;

export const ActivityImageUploadUrlResponseSchema = z.object({
  assetId: z.string().uuid(),
  uploadUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  requiredHeaders: z.record(z.string(), z.string()),
});

export type ActivityImageUploadUrlResponse = z.infer<typeof ActivityImageUploadUrlResponseSchema>;

export const ActivityImageConfirmResponseSchema = z.object({
  assetId: z.string().uuid(),
  imageUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  width: z.number().int().nullable(),
  height: z.number().int().nullable(),
});

export type ActivityImageConfirmResponse = z.infer<typeof ActivityImageConfirmResponseSchema>;

export function normalizeActivityAudioMimeType(mimeType: string): string {
  return mimeType.toLowerCase().split(';')[0]?.trim() ?? '';
}

export const ActivityAudioUploadUrlRequestSchema = z.object({
  mimeType: z
    .string()
    .trim()
    .min(1)
    .refine(
      (val) =>
        ACTIVITY_AUDIO_ALLOWED_MIME_TYPES.some(
          (allowed) => allowed === normalizeActivityAudioMimeType(val),
        ),
      {
        message: 'Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.',
      },
    ),
  sizeBytes: z
    .number()
    .int('El tamaño debe ser un entero')
    .min(1, 'El archivo de audio no puede estar vacío')
    .max(ACTIVITY_AUDIO_MAX_BYTES, 'El archivo de audio supera el tamaño máximo de 5 MB.'),
  activityId: z.string().uuid('activityId debe ser un UUID v4 válido').optional(),
});

export type ActivityAudioUploadUrlRequest = z.infer<typeof ActivityAudioUploadUrlRequestSchema>;

export const ActivityAudioUploadUrlResponseSchema = z.object({
  assetId: z.string().uuid(),
  uploadUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  requiredHeaders: z.record(z.string(), z.string()),
});

export type ActivityAudioUploadUrlResponse = z.infer<typeof ActivityAudioUploadUrlResponseSchema>;

export const ActivityAudioConfirmResponseSchema = z.object({
  assetId: z.string().uuid(),
  audioUrl: z.string().url(),
  expiresInSeconds: z.number().int().positive(),
  durationSeconds: z.number().int().min(2),
  isConverted: z.boolean(),
  transcodeFailed: z.boolean(),
});

export type ActivityAudioConfirmResponse = z.infer<typeof ActivityAudioConfirmResponseSchema>;

export const ActivityAudioPlaybackUrlResponseSchema = z.object({
  url: z.string().url(),
  // guardrails-ignore G-C03: marca de expiración de solo lectura devuelta por el servidor
  expiresAt: z.string(),
  expiresIn: z.number().int().positive(),
  isConverted: z.boolean(),
  transcodeFailed: z.boolean(),
  durationSeconds: z.number().int().min(0).nullable(),
  format: z.enum(['native', 'converted', 'raw']),
  compatibilityWarning: z.boolean(),
});

export type ActivityAudioPlaybackUrlResponse = z.infer<
  typeof ActivityAudioPlaybackUrlResponseSchema
>;
