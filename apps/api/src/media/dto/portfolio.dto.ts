import { IsBoolean, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { PORTFOLIO_NOTE_MAX_LENGTH } from '@upward-english/shared';

export class UpdatePortfolioMediaDto {
  @IsBoolean()
  highlighted!: boolean;

  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsString()
  @MaxLength(PORTFOLIO_NOTE_MAX_LENGTH)
  note?: string | null;
}
