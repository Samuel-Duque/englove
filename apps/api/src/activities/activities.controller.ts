import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  ParseUUIDPipe,
  BadRequestException,
  ForbiddenException,
  Optional,
} from '@nestjs/common';
import { ActivitiesService } from './activities.service';
import { AttemptsService } from '../attempts/attempts.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import {
  CreateActivityDto,
  UpdateActivityDto,
  ActivityQueryDto,
  ConvertGameMechanicDto,
} from './dto/activities.dto';
import {
  Role,
  ActivityEditor,
  ActivityListResponse,
  ConvertGameMechanicResponse,
  RuntimeView,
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

@Controller('activities')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class ActivitiesController {
  constructor(
    private readonly activitiesService: ActivitiesService,
    private readonly attemptsService: AttemptsService,
    @Optional() private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Post(':id/attempts')
  @Roles(Role.student)
  @HttpCode(HttpStatus.CREATED)
  async startGameAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<RuntimeView> {
    if (!user.studentId) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'AUTH_FORBIDDEN',
        message: 'Solo accesible para estudiantes',
      });
    }
    return this.attemptsService.startGameAttempt(user.organizationId, user.studentId, id);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async listActivities(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ActivityQueryDto,
  ): Promise<ActivityListResponse> {
    return this.activitiesService.listActivities(user.organizationId, query);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<ActivityEditor> {
    return this.activitiesService.getActivity(user.organizationId, id);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateActivityDto,
  ): Promise<ActivityEditor> {
    return this.activitiesService.createActivity(user.organizationId, user.id, dto);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async updateActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateActivityDto,
  ): Promise<ActivityEditor> {
    return this.activitiesService.updateActivity(user.organizationId, id, dto);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  async publishActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<ActivityEditor> {
    return this.activitiesService.publishActivity(user.organizationId, id);
  }

  @Post(':id/duplicate')
  @HttpCode(HttpStatus.CREATED)
  async duplicateActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<ActivityEditor> {
    return this.activitiesService.duplicateActivity(user.organizationId, user.id, id);
  }

  @Post(':id/convert-mechanic')
  @HttpCode(HttpStatus.CREATED)
  async convertGameMechanic(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: ConvertGameMechanicDto,
  ): Promise<ConvertGameMechanicResponse> {
    this.rateLimiterService?.check(`activity-convert:${user.id}`, 20, 60 * 1000);
    return this.activitiesService.convertGameMechanic(user.organizationId, user.id, id, dto);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  async archiveActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<ActivityEditor> {
    return this.activitiesService.archiveActivity(user.organizationId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  async restoreActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<ActivityEditor> {
    return this.activitiesService.restoreActivity(user.organizationId, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.activitiesService.deleteActivity(user.organizationId, id);
  }
}
