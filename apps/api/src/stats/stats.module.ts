import { Module } from '@nestjs/common';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';
import { OverviewStatsService } from './overview-stats.service';
import { GroupStatsService } from './group-stats.service';
import { StudentStatsService } from './student-stats.service';
import { LeaderboardStatsService } from './leaderboard-stats.service';
import { PrismaModule } from '../prisma/prisma.module';
import { GamificationModule } from '../gamification/gamification.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';

@Module({
  imports: [PrismaModule, GamificationModule, FeatureFlagsModule],
  controllers: [StatsController],
  providers: [
    OverviewStatsService,
    GroupStatsService,
    StudentStatsService,
    LeaderboardStatsService,
    StatsService,
  ],
  exports: [StatsService],
})
export class StatsModule {}
