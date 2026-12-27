import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import type { WeeklySummaryUnsubscribeResponse } from '@upward-english/shared';
import { Public } from '../common/decorators/public.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { WeeklySummaryService } from './weekly-summary.service';
import { WeeklySummaryUnsubscribeDto } from './dto/weekly-summary-unsubscribe.dto';

@Controller('public/weekly-summaries')
@Public()
@UseInterceptors(NoCacheInterceptor)
export class PublicWeeklySummariesController {
  constructor(private readonly weeklySummaryService: WeeklySummaryService) {}

  @Post('unsubscribe')
  @HttpCode(HttpStatus.OK)
  async unsubscribe(
    @Body() dto: WeeklySummaryUnsubscribeDto,
    @Query('token') queryToken?: string,
  ): Promise<WeeklySummaryUnsubscribeResponse> {
    const rawToken = dto?.token ?? queryToken;
    return this.weeklySummaryService.unsubscribeByToken(rawToken);
  }
}
