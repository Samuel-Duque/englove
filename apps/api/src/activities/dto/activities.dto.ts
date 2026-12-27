import {
  IsString,
  IsEnum,
  IsOptional,
  IsInt,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  Min,
  Max,
  MinLength,
  MaxLength,
  IsDefined,
  IsUUID,
  ValidateIf,
  IsIn,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  ACTIVITY_MAX_SKILL_TAGS,
  ActivityStatus,
  ActivityType,
  GameMechanic,
  Level,
  SkillTag,
} from '@upward-english/shared';
import { IsUnitFilter } from '../../units/dto/unit-filter.validator';

export class CreateActivityDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title!: string;

  @IsEnum(ActivityType)
  type!: ActivityType;

  @IsEnum(Level)
  level!: Level;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID('4')
  unitId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ACTIVITY_MAX_SKILL_TAGS)
  @ArrayUnique()
  @IsEnum(SkillTag, { each: true })
  skillTags?: SkillTag[];

  @IsDefined()
  config!: unknown;

  @IsOptional()
  answerKey?: unknown;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedDurationSeconds?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  minPlausibleSeconds?: number | null;
}

export class UpdateActivityDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title?: string;

  @IsOptional()
  @IsEnum(Level)
  level?: Level;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID('4')
  unitId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(ACTIVITY_MAX_SKILL_TAGS)
  @ArrayUnique()
  @IsEnum(SkillTag, { each: true })
  skillTags?: SkillTag[];

  @IsOptional()
  config?: unknown;

  @IsOptional()
  answerKey?: unknown;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  expectedDurationSeconds?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  minPlausibleSeconds?: number | null;
}

export class ActivityQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsEnum(Level)
  level?: Level;

  @IsOptional()
  @IsEnum(ActivityType)
  type?: ActivityType;

  @IsOptional()
  @IsEnum(ActivityStatus)
  status?: ActivityStatus;

  @IsOptional()
  @IsUnitFilter()
  unitId?: string;

  @IsOptional()
  @IsEnum(SkillTag)
  skillTag?: SkillTag;
}

export class ConvertGameMechanicDto {
  @IsEnum(GameMechanic)
  targetMechanic!: GameMechanic;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  title?: string;

  @IsOptional()
  @IsIn(['forward', 'reverse'])
  direction?: 'forward' | 'reverse';

  @IsOptional()
  @IsInt()
  @IsIn([2, 3])
  distractorsPerQuestion?: 2 | 3;
}
