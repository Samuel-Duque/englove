import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  MAX_GUARDIAN_SUMMARY_DAILY_CAP,
  MIN_GUARDIAN_SUMMARY_DAILY_CAP,
  type UpdateGuardianSummariesFlagRequest,
} from '@upward-english/shared';

export class UpdateGuardianSummariesDto implements UpdateGuardianSummariesFlagRequest {
  @IsBoolean({ message: 'enabled debe ser un valor booleano' })
  enabled!: boolean;

  @IsOptional()
  @IsInt({ message: 'dailyCap debe ser un número entero' })
  @Min(MIN_GUARDIAN_SUMMARY_DAILY_CAP, {
    message: `dailyCap debe ser al menos ${MIN_GUARDIAN_SUMMARY_DAILY_CAP}`,
  })
  @Max(MAX_GUARDIAN_SUMMARY_DAILY_CAP, {
    message: `dailyCap no puede exceder ${MAX_GUARDIAN_SUMMARY_DAILY_CAP}`,
  })
  dailyCap?: number;
}
