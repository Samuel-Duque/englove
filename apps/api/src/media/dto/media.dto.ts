import { IsString, IsUUID, IsInt, Min, Max, Matches, IsIn, IsOptional } from 'class-validator';
import { ACTIVITY_IMAGE_ALLOWED_MIME_TYPES } from '@upward-english/shared';

export class MediaUploadUrlDto {
  @IsUUID('4', { message: 'attemptId debe ser un UUID v4 válido' })
  attemptId!: string;

  @IsString({ message: 'mimeType debe ser una cadena válida' })
  @Matches(/^audio\/(webm|mp4|ogg)(\s*;\s*codecs=(?:"[^"]+"|[a-zA-Z0-9.,_-]+))?$/i, {
    message: 'mimeType debe ser audio/webm, audio/mp4 o audio/ogg',
  })
  mimeType!: string;

  @IsInt({ message: 'sizeBytes debe ser un número entero' })
  @Min(1, { message: 'sizeBytes debe ser mayor a 0' })
  @Max(10 * 1024 * 1024, { message: 'sizeBytes no puede superar 10 MB' })
  sizeBytes!: number;
}

export class ActivityImageUploadUrlDto {
  @IsString({ message: 'mimeType debe ser una cadena válida' })
  @IsIn([...ACTIVITY_IMAGE_ALLOWED_MIME_TYPES], {
    message: 'Solo se permiten imágenes PNG, JPEG o WebP',
  })
  mimeType!: string;

  @IsInt({ message: 'sizeBytes debe ser un número entero' })
  @Min(1, { message: 'sizeBytes debe ser mayor a 0' })
  sizeBytes!: number;

  @IsOptional()
  @IsUUID('4', { message: 'activityId debe ser un UUID v4 válido' })
  activityId?: string;
}

export class ActivityAudioUploadUrlDto {
  @IsString({ message: 'mimeType debe ser una cadena válida' })
  @Matches(/^audio\/(mpeg|mp3|mp4|x-m4a|m4a|webm|ogg)(\s*;\s*codecs=(?:"[^"]+"|[a-zA-Z0-9.,_-]+))?$/i, {
    message: 'Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.',
  })
  mimeType!: string;

  @IsInt({ message: 'sizeBytes debe ser un número entero' })
  @Min(1, { message: 'sizeBytes debe ser mayor a 0' })
  sizeBytes!: number;

  @IsOptional()
  @IsUUID('4', { message: 'activityId debe ser un UUID v4 válido' })
  activityId?: string;
}
