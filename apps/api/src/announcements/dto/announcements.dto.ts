import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  ANNOUNCEMENT_ATTACHMENT_DISPOSITIONS,
  ANNOUNCEMENT_BODY_MAX_LENGTH,
  ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH,
  ANNOUNCEMENT_LINK_URL_MAX_LENGTH,
  ANNOUNCEMENT_TITLE_MAX_LENGTH,
  AnnouncementAttachmentDisposition,
  AnnouncementTargetScope,
  isValidAnnouncementLinkUrl,
} from '@upward-english/shared';

@ValidatorConstraint({ name: 'isValidAnnouncementLinkUrl', async: false })
export class IsValidAnnouncementLinkUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidAnnouncementLinkUrl(value);
  }

  defaultMessage(): string {
    return 'Usa un enlace válido que comience con http:// o https://';
  }
}

export class AnnouncementLinkDto {
  @IsString({ message: 'La URL debe ser una cadena de texto' })
  @MaxLength(ANNOUNCEMENT_LINK_URL_MAX_LENGTH, {
    message: `La URL no puede superar ${ANNOUNCEMENT_LINK_URL_MAX_LENGTH} caracteres`,
  })
  @Validate(IsValidAnnouncementLinkUrlConstraint)
  url!: string;

  @IsOptional()
  @IsString({ message: 'La etiqueta debe ser texto' })
  @MaxLength(ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH, {
    message: `La etiqueta no puede superar ${ANNOUNCEMENT_LINK_LABEL_MAX_LENGTH} caracteres`,
  })
  label?: string;
}

export class AnnouncementAttachmentUploadUrlDto {
  @IsString({ message: 'originalFilename es obligatorio' })
  @MinLength(1, { message: 'originalFilename no puede estar vacío' })
  @MaxLength(255, { message: 'originalFilename es demasiado largo' })
  originalFilename!: string;

  @IsString({ message: 'mimeType es obligatorio' })
  mimeType!: string;

  @IsInt({ message: 'sizeBytes debe ser un entero' })
  sizeBytes!: number;
}

export class CreateAnnouncementDto {
  @IsOptional()
  @IsString({ message: 'El título debe ser texto' })
  @MaxLength(ANNOUNCEMENT_TITLE_MAX_LENGTH, {
    message: `El título no puede superar ${ANNOUNCEMENT_TITLE_MAX_LENGTH} caracteres`,
  })
  title?: string | null;

  @IsString({ message: 'El cuerpo del aviso es obligatorio' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Escribe el mensaje del aviso' })
  @MaxLength(ANNOUNCEMENT_BODY_MAX_LENGTH, {
    message: `El mensaje no puede superar ${ANNOUNCEMENT_BODY_MAX_LENGTH} caracteres`,
  })
  body!: string;

  @IsEnum(AnnouncementTargetScope, {
    message: 'targetScope debe ser all o targeted',
  })
  targetScope!: AnnouncementTargetScope;

  @IsOptional()
  @IsArray({ message: 'groupIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada groupId debe ser un UUID v4 válido' })
  groupIds?: string[];

  @IsOptional()
  @IsArray({ message: 'studentIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada studentId debe ser un UUID v4 válido' })
  studentIds?: string[];

  @IsOptional()
  @IsArray({ message: 'links debe ser un arreglo' })
  @ValidateNested({ each: true })
  @Type(() => AnnouncementLinkDto)
  links?: AnnouncementLinkDto[];

  @IsOptional()
  @IsArray({ message: 'attachmentIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada attachmentId debe ser un UUID v4 válido' })
  attachmentIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'isPinned debe ser booleano' })
  isPinned?: boolean;
}

export class UpdateAnnouncementDto {
  @IsOptional()
  @IsString({ message: 'El título debe ser texto' })
  @MaxLength(ANNOUNCEMENT_TITLE_MAX_LENGTH, {
    message: `El título no puede superar ${ANNOUNCEMENT_TITLE_MAX_LENGTH} caracteres`,
  })
  title?: string | null;

  @IsOptional()
  @IsString({ message: 'El cuerpo del aviso debe ser texto' })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(1, { message: 'Escribe el mensaje del aviso' })
  @MaxLength(ANNOUNCEMENT_BODY_MAX_LENGTH, {
    message: `El mensaje no puede superar ${ANNOUNCEMENT_BODY_MAX_LENGTH} caracteres`,
  })
  body?: string;

  @IsOptional()
  @IsEnum(AnnouncementTargetScope, {
    message: 'targetScope debe ser all o targeted',
  })
  targetScope?: AnnouncementTargetScope;

  @IsOptional()
  @IsArray({ message: 'groupIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada groupId debe ser un UUID v4 válido' })
  groupIds?: string[];

  @IsOptional()
  @IsArray({ message: 'studentIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada studentId debe ser un UUID v4 válido' })
  studentIds?: string[];

  @IsOptional()
  @IsArray({ message: 'links debe ser un arreglo' })
  @ValidateNested({ each: true })
  @Type(() => AnnouncementLinkDto)
  links?: AnnouncementLinkDto[];

  @IsOptional()
  @IsArray({ message: 'attachmentIds debe ser un arreglo' })
  @IsUUID('4', { each: true, message: 'Cada attachmentId debe ser un UUID v4 válido' })
  attachmentIds?: string[];

  @IsOptional()
  @IsBoolean({ message: 'isPinned debe ser booleano' })
  isPinned?: boolean;
}

export class PinAnnouncementDto {
  @IsBoolean({ message: 'isPinned debe ser booleano' })
  isPinned!: boolean;
}

export class ListAnnouncementsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;

  @IsOptional()
  @IsString()
  groupId?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => value === 'true' || value === true)
  @IsBoolean()
  pinnedOnly?: boolean;
}

export class ListStudentAnnouncementsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class AttachmentUrlQueryDto {
  @IsOptional()
  @IsEnum(ANNOUNCEMENT_ATTACHMENT_DISPOSITIONS, {
    message: 'disposition debe ser inline o attachment',
  })
  disposition?: AnnouncementAttachmentDisposition;
}
