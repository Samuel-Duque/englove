import {
  IsEnum,
  IsUUID,
  IsOptional,
  IsString,
  MaxLength,
  Matches,
  IsInt,
  Min,
  Max,
  IsEmail,
  IsBoolean,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import {
  Level,
  AgeSegment,
  ApproveStudentInput,
  UpdateStudentInput,
  StudentListQuery,
  TransferStudentGroupInput,
  ChangeStudentEmailInput,
} from '@upward-english/shared';

export class ApproveStudentDto implements ApproveStudentInput {
  @IsEnum(Level, { message: 'El nivel debe ser A1, A2, B1 o B2' })
  level!: Level;

  @IsUUID('4', { message: 'groupId debe ser un UUID válido' })
  groupId!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de nacimiento debe tener formato YYYY-MM-DD' })
  birthDate?: string;

  @IsOptional()
  @IsEnum(AgeSegment, { message: 'El segmento debe ser kids o teens' })
  ageSegment?: AgeSegment;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'El nombre del acudiente no puede exceder 200 caracteres' })
  guardianName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'El contacto del acudiente no puede exceder 200 caracteres' })
  guardianContact?: string;
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim().toLowerCase();
      return trimmed.length === 0 ? null : trimmed;
    }
    return value;
  })
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsEmail({}, { message: 'El correo del acudiente debe ser un correo electrónico válido' })
  @MaxLength(255, { message: 'El correo del acudiente no puede exceder 255 caracteres' })
  guardianEmail?: string | null;
}

export class UpdateStudentDto implements UpdateStudentInput {
  @IsOptional()
  @IsString()
  @MaxLength(100, { message: 'El nombre no puede exceder 100 caracteres' })
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La fecha de nacimiento debe tener formato YYYY-MM-DD' })
  birthDate?: string;

  @IsOptional()
  @IsEnum(Level, { message: 'El nivel debe ser A1, A2, B1 o B2' })
  level?: Level;

  @IsOptional()
  @IsEnum(AgeSegment, { message: 'El segmento debe ser kids o teens' })
  ageSegment?: AgeSegment;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'El nombre del acudiente no puede exceder 200 caracteres' })
  guardianName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'El contacto del acudiente no puede exceder 200 caracteres' })
  guardianContact?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === undefined) return undefined;
    if (value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim().toLowerCase();
      return trimmed.length === 0 ? null : trimmed;
    }
    return value;
  })
  @ValidateIf((_, value: unknown) => value !== null && value !== undefined)
  @IsEmail({}, { message: 'El correo del acudiente debe ser un correo electrónico válido' })
  @MaxLength(255, { message: 'El correo del acudiente no puede exceder 255 caracteres' })
  guardianEmail?: string | null;

  @IsOptional()
  @IsBoolean({ message: 'guardianSummaryEnabled debe ser un valor booleano' })
  guardianSummaryEnabled?: boolean;

  @IsOptional()
  @IsBoolean({ message: 'confirmResubscribe debe ser un valor booleano' })
  confirmResubscribe?: boolean;
}

export class StudentQueryDto implements StudentListQuery {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset debe ser un entero' })
  @Min(0, { message: 'offset debe ser mayor o igual a 0' })
  offset?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero' })
  @Min(1, { message: 'limit debe ser como mínimo 1' })
  @Max(100, { message: 'limit no puede exceder 100' })
  limit?: number = 20;
}

export class TransferStudentGroupDto implements TransferStudentGroupInput {
  @IsUUID('4', { message: 'groupId debe ser un UUID válido' })
  groupId!: string;

  @IsOptional()
  @IsBoolean()
  confirmLostRetries?: boolean;
}

export class ChangeStudentEmailDto implements ChangeStudentEmailInput {
  @IsEmail({}, { message: 'newEmail debe ser un correo electrónico válido' })
  @MaxLength(255, { message: 'El correo no puede exceder 255 caracteres' })
  newEmail!: string;
}

export class StudentMembershipsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset debe ser un entero' })
  @Min(0, { message: 'offset debe ser mayor o igual a 0' })
  offset?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'limit debe ser un entero' })
  @Min(1, { message: 'limit debe ser como mínimo 1' })
  @Max(100, { message: 'limit no puede exceder 100' })
  limit?: number = 20;
}

export class UpdateInterfaceDto {
  @IsEnum(AgeSegment, { message: 'El segmento debe ser kids o teens' })
  ageSegment!: AgeSegment;
}
