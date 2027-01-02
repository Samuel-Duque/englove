import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsInt, IsISO8601, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { ActivityType, GradebookExportFormat, GradebookSortColumns, Level } from '@upward-english/shared';
import { IsUnitFilter } from '../../units/dto/unit-filter.validator';

function parseOptionalBoolean({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

export class StatsOverviewQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class StatsGroupQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsIn(['30d', '7d'])
  trendMode?: '30d' | '7d';

  @IsOptional()
  @IsIn([
    'studentName',
    'averageScore',
    'activeWeeksInPeriod',
    'currentStreakWeeks',
    'completionRatePercent',
    'timeSpentSeconds',
    'lastActivityAt',
  ])
  sortBy?: string;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder?: 'asc' | 'desc';
}

export class StatsLeaderboardQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsUUID()
  groupId?: string;

  @IsOptional()
  @IsEnum(Level)
  level?: Level;
}

export class StatsStudentQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsEnum(ActivityType)
  type?: ActivityType;

  @IsOptional()
  @IsEnum(Level)
  level?: Level;
}

export class StatsGradebookQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  all?: boolean;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeCancelled?: boolean;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeFormerMembers?: boolean;

  @IsOptional()
  @IsIn(['due_desc', 'due_asc'])
  sortColumns?: GradebookSortColumns;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  columnOffset?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  columnLimit?: number;

  @IsOptional()
  @IsUnitFilter()
  unitId?: string;
}

export class StatsGradebookExportQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  all?: boolean;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeCancelled?: boolean;

  @IsOptional()
  @Transform(parseOptionalBoolean)
  @IsBoolean()
  includeFormerMembers?: boolean;

  @IsOptional()
  @IsIn(['due_desc', 'due_asc'])
  sortColumns?: GradebookSortColumns;

  @IsOptional()
  @IsIn(['excel_es', 'csv_standard'])
  format?: GradebookExportFormat;

  @IsOptional()
  @IsUnitFilter()
  unitId?: string;
}
