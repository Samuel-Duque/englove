import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MailModule } from '../mail/mail.module';
import { WeeklySummaryService } from './weekly-summary.service';
import { PublicWeeklySummariesController } from './public-weekly-summaries.controller';

@Module({
  imports: [PrismaModule, FeatureFlagsModule, GamificationModule, MailModule, ConfigModule],
  controllers: [PublicWeeklySummariesController],
  providers: [WeeklySummaryService],
  exports: [WeeklySummaryService],
})
export class WeeklySummariesModule {}
