import { IsOptional, IsString, MaxLength } from 'class-validator';

export class WeeklySummaryUnsubscribeDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  token?: string;
}
