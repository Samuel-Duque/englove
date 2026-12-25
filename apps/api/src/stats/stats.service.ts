import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { GamificationService } from '../gamification/gamification.service';
import { FeatureFlagsService } from '../feature-flags/feature-flags.service';
import {
  GamesLeaderboardResponse,
  GamesPracticeSummary,
  GradebookExportFormat,
  GroupGradebookResponse,
  GroupStatsResponse,
  LeaderboardResponse,
  StatsOverviewResponse,
  StudentStatsResponse,
} from '@upward-english/shared';
import {
  StatsOverviewQueryDto,
  StatsGroupQueryDto,
  StatsLeaderboardQueryDto,
  StatsStudentQueryDto,
  StatsGradebookQueryDto,
  StatsGradebookExportQueryDto,
} from './dto/stats-query.dto';
import { OverviewStatsService } from './overview-stats.service';
import { GroupStatsService } from './group-stats.service';
import { StudentStatsService } from './student-stats.service';
import { LeaderboardStatsService } from './leaderboard-stats.service';
import { GradebookService } from './gradebook.service';
import { computeGamesPracticeSummary } from './stats-helpers';

@Injectable()
export class StatsService {
  private readonly overviewStats: OverviewStatsService;
  private readonly groupStats: GroupStatsService;
  private readonly studentStats: StudentStatsService;
  private readonly leaderboardStats: LeaderboardStatsService;
  private readonly gradebookService: GradebookService;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gamificationService: GamificationService,
    featureFlagsService: FeatureFlagsService,
    @Optional() overviewStats?: OverviewStatsService,
    @Optional() groupStats?: GroupStatsService,
    @Optional() studentStats?: StudentStatsService,
    @Optional() leaderboardStats?: LeaderboardStatsService,
    @Optional() gradebookService?: GradebookService,
  ) {
    this.overviewStats = overviewStats ?? new OverviewStatsService(prisma);
    this.groupStats = groupStats ?? new GroupStatsService(prisma, gamificationService);
    this.studentStats =
      studentStats ?? new StudentStatsService(prisma, gamificationService, featureFlagsService);
    this.leaderboardStats =
      leaderboardStats ?? new LeaderboardStatsService(prisma, gamificationService);
    this.gradebookService =
      gradebookService ?? new GradebookService(prisma, featureFlagsService);
  }

  async getOverview(
    organizationId: string,
    query: StatsOverviewQueryDto,
  ): Promise<StatsOverviewResponse> {
    return this.overviewStats.getOverview(organizationId, query);
  }

  async getGroupStats(
    organizationId: string,
    groupId: string,
    query: StatsGroupQueryDto,
  ): Promise<GroupStatsResponse> {
    return this.groupStats.getGroupStats(organizationId, groupId, query);
  }

  async getLeaderboard(
    organizationId: string,
    query: StatsLeaderboardQueryDto,
  ): Promise<LeaderboardResponse> {
    return this.leaderboardStats.getLeaderboard(organizationId, query);
  }

  async getStudentStats(
    organizationId: string,
    studentId: string,
    query: StatsStudentQueryDto,
  ): Promise<StudentStatsResponse> {
    return this.studentStats.getStudentStats(organizationId, studentId, query);
  }

  async computeGamesPractice(
    organizationId: string,
    studentIds: string[],
    from: Date,
    to: Date,
    includeSessions = false,
  ): Promise<GamesPracticeSummary> {
    return computeGamesPracticeSummary(
      this.prisma,
      this.gamificationService,
      organizationId,
      studentIds,
      from,
      to,
      includeSessions,
    );
  }

  async getGamesLeaderboard(
    organizationId: string,
    query: StatsLeaderboardQueryDto,
  ): Promise<GamesLeaderboardResponse> {
    return this.leaderboardStats.getGamesLeaderboard(organizationId, query);
  }

  async getGroupGradebook(
    organizationId: string,
    groupId: string,
    query: StatsGradebookQueryDto,
  ): Promise<GroupGradebookResponse> {
    return this.gradebookService.getGroupGradebook(organizationId, groupId, query);
  }

  async exportGroupGradebookCsv(
    organizationId: string,
    groupId: string,
    query: StatsGradebookExportQueryDto,
  ): Promise<{ filename: string; content: string; format: GradebookExportFormat }> {
    return this.gradebookService.exportGroupGradebookCsv(organizationId, groupId, query);
  }
}
