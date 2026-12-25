import { Module } from '@nestjs/common';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';
import { OverviewStatsService } from './overview-stats.service';
import { GroupStatsService } from './group-stats.service';
import { StudentStatsService } from './student-stats.service';
import { LeaderboardStatsService } from './leaderboard-stats.service';
import { GradebookService } from './gradebook.service';
import { PrismaModule } from '../prisma/prisma.module';
import { GamificationModule } from '../gamification/gamification.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [PrismaModule, GamificationModule, FeatureFlagsModule, AuthModule],
  controllers: [StatsController],
  providers: [
    OverviewStatsService,
    GroupStatsService,
    StudentStatsService,
    LeaderboardStatsService,
    GradebookService,
    StatsService,
  ],
  exports: [StatsService],
})
export class StatsModule {}
