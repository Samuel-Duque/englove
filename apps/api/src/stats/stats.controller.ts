import {
  BadRequestException,
  Controller,
  Get,
  Param,
  Query,
  Res,
  Optional,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { StatsService } from './stats.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import {
  StatsOverviewQueryDto,
  StatsGroupQueryDto,
  StatsLeaderboardQueryDto,
  StatsStudentQueryDto,
  StatsGradebookQueryDto,
  StatsGradebookExportQueryDto,
} from './dto/stats-query.dto';
import {
  Role,
  StatsOverviewResponse,
  GroupStatsResponse,
  GroupGradebookResponse,
  LeaderboardResponse,
  StudentStatsResponse,
  GamesLeaderboardResponse,
} from '@upward-english/shared';

const uuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'ID debe ser un UUID v4 válido',
    }),
});

@Controller('stats')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class StatsController {
  constructor(
    private readonly statsService: StatsService,
    @Optional() private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Get('overview')
  @HttpCode(HttpStatus.OK)
  async getOverview(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StatsOverviewQueryDto,
  ): Promise<StatsOverviewResponse> {
    return this.statsService.getOverview(user.organizationId, query);
  }

  @Get('groups/:id/gradebook/export')
  @HttpCode(HttpStatus.OK)
  async exportGroupGradebook(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Query() query: StatsGradebookExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<string> {
    this.rateLimiterService?.check(`api:user:gradebook-export:${user.id}`, 20, 60 * 1000);
    const { filename, content } = await this.statsService.exportGroupGradebookCsv(
      user.organizationId,
      id,
      query,
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    return content;
  }

  @Get('groups/:id/gradebook')
  @HttpCode(HttpStatus.OK)
  async getGroupGradebook(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Query() query: StatsGradebookQueryDto,
  ): Promise<GroupGradebookResponse> {
    return this.statsService.getGroupGradebook(user.organizationId, id, query);
  }

  @Get('groups/:id')
  @HttpCode(HttpStatus.OK)
  async getGroupStats(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Query() query: StatsGroupQueryDto,
  ): Promise<GroupStatsResponse> {
    return this.statsService.getGroupStats(user.organizationId, id, query);
  }

  @Get('leaderboard')
  @HttpCode(HttpStatus.OK)
  async getLeaderboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StatsLeaderboardQueryDto,
  ): Promise<LeaderboardResponse> {
    return this.statsService.getLeaderboard(user.organizationId, query);
  }

  @Get('games-leaderboard')
  @HttpCode(HttpStatus.OK)
  async getGamesLeaderboard(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: StatsLeaderboardQueryDto,
  ): Promise<GamesLeaderboardResponse> {
    return this.statsService.getGamesLeaderboard(user.organizationId, query);
  }

  @Get('students/:id')
  @HttpCode(HttpStatus.OK)
  async getStudentStats(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Query() query: StatsStudentQueryDto,
  ): Promise<StudentStatsResponse> {
    return this.statsService.getStudentStats(user.organizationId, id, query);
  }
}
