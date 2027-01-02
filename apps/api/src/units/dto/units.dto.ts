import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  Level,
  UNIT_DESCRIPTION_MAX_LENGTH,
  UNIT_TITLE_MAX_LENGTH,
} from '@upward-english/shared';

function parseOptionalBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

function trimIfString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

export class UnitsQueryDto {
  @IsOptional()
  @IsEnum(Level)
  level?: Level;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeArchived?: boolean;
}

export class CreateUnitDto {
  @IsEnum(Level)
  level!: Level;

  @Transform(trimIfString)
  @IsString()
  @MinLength(1)
  @MaxLength(UNIT_TITLE_MAX_LENGTH)
  title!: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Transform(trimIfString)
  @IsString()
  @MaxLength(UNIT_DESCRIPTION_MAX_LENGTH)
  description?: string | null;
}

export class UpdateUnitDto {
  @IsOptional()
  @Transform(trimIfString)
  @IsString()
  @MinLength(1)
  @MaxLength(UNIT_TITLE_MAX_LENGTH)
  title?: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @Transform(trimIfString)
  @IsString()
  @MaxLength(UNIT_DESCRIPTION_MAX_LENGTH)
  description?: string | null;
}

export class ReorderUnitsDto {
  @IsEnum(Level)
  level!: Level;

  @IsArray()
  @IsUUID('4', { each: true })
  unitIds!: string[];
}
