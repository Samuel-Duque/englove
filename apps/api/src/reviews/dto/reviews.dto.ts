import {
  IsOptional,
  IsString,
  IsNumber,
  IsBoolean,
  IsArray,
  IsEnum,
  IsInt,
  IsUUID,
  IsISO8601,
  Min,
  Max,
  MaxLength,
  ArrayMaxSize,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ActivityType, STICKER_CODES, StickerCode } from '@upward-english/shared';

export class RubricSelectionDto {
  @IsString()
  criterionId!: string;

  @IsString()
  levelId!: string;
}

export class ReviewQueryDto {
  @IsOptional()
  @IsUUID('4')
  groupId?: string;

  @IsOptional()
  @IsUUID('4')
  assignmentId?: string;

  @IsOptional()
  @IsEnum(ActivityType)
  type?: ActivityType;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}

export class SubmitReviewDto {
  @IsOptional()
  @IsNumber()
  // guardrails-ignore G-C02: calificacion manual exclusiva del profesor en revision (validada con 422 SCORE_OUT_OF_RANGE en dominio)
  score?: number;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;

  @IsOptional()
  @IsArray()
  @IsEnum(STICKER_CODES, { each: true })
  @ArrayMaxSize(3)
  stickers?: StickerCode[];

  @IsOptional()
  @IsBoolean()
  allowRetry?: boolean;

  @IsOptional()
  @IsString()
  retryExtendUntil?: string | null;

  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsUUID('4')
  teacherAudioAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RubricSelectionDto)
  rubricSelections?: RubricSelectionDto[] | null;
}

export class ReviewAudioUploadUrlDto {
  @IsString()
  @MaxLength(120)
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  sizeBytes!: number;
}

export class GrantRetryDto {
  @IsOptional()
  @IsString()
  retryExtendUntil?: string | null;
}
