import {
  Controller,
  Get,
  Patch,
  Body,
  HttpCode,
  HttpStatus,
  UseInterceptors,
} from '@nestjs/common';
import { FeatureFlagsService, OrganizationConfiguration } from './feature-flags.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { Role } from '@upward-english/shared';
import { UpdateExtraContentDto } from './dto/update-extra-content.dto';
import { UpdateWeeklyGoalDto } from './dto/update-weekly-goal.dto';
import { UpdateGuardianSummariesDto } from './dto/update-guardian-summaries.dto';

@Controller('feature-flags')
@Roles(Role.teacher, Role.student)
@UseInterceptors(NoCacheInterceptor)
export class FeatureFlagsController {
  constructor(private readonly featureFlagsService: FeatureFlagsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async getFeatureFlags(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrganizationConfiguration> {
    return this.featureFlagsService.getConfiguration(user.organizationId);
  }

  @Patch('extra_content')
  @Roles(Role.teacher)
  @HttpCode(HttpStatus.OK)
  async updateExtraContent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateExtraContentDto,
  ): Promise<OrganizationConfiguration> {
    return this.featureFlagsService.updateExtraContentFlag(
      user.organizationId,
      dto.enabled,
    );
  }

  @Patch('announcements')
  @Roles(Role.teacher)
  @HttpCode(HttpStatus.OK)
  async updateAnnouncements(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateExtraContentDto,
  ): Promise<{ key: 'announcements'; enabled: boolean }> {
    return this.featureFlagsService.updateAnnouncementsFlag(
      user.organizationId,
      dto.enabled,
    );
  }

  @Patch('weekly-goal')
  @Roles(Role.teacher)
  @HttpCode(HttpStatus.OK)
  async updateWeeklyGoal(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateWeeklyGoalDto,
  ): Promise<OrganizationConfiguration> {
    return this.featureFlagsService.updateWeeklyGoalActions(
      user.organizationId,
      dto.weeklyGoalActions,
    );
  }

  @Patch('guardian_summaries')
  @Roles(Role.teacher)
  @HttpCode(HttpStatus.OK)
  async updateGuardianSummaries(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateGuardianSummariesDto,
  ): Promise<OrganizationConfiguration> {
    return this.featureFlagsService.updateGuardianSummariesFlag(
      user.organizationId,
      dto.enabled,
      dto.dailyCap,
    );
  }
}
