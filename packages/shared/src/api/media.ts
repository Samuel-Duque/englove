import { z } from 'zod';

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
