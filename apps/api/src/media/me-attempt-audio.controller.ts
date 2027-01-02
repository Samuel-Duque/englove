import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  UseInterceptors,
} from '@nestjs/common';
import { ActivityAudioPlaybackUrlResponse, Role } from '@upward-english/shared';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { ActivityAudioService } from './activity-audio.service';

function createUuidPipe(): ParseUUIDPipe {
  return new ParseUUIDPipe({
    version: '4',
    exceptionFactory: () =>
      new BadRequestException({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'ID debe ser un UUID v4 válido',
      }),
  });
}

@Controller('me/attempts')
@Roles(Role.student)
@UseInterceptors(NoCacheInterceptor)
export class MeAttemptAudioController {
  constructor(private readonly activityAudioService: ActivityAudioService) {}

  @Get(':attemptId/activity-audio/:assetId/url')
  @HttpCode(HttpStatus.OK)
  async getActivityAudioPlaybackUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId', createUuidPipe()) attemptId: string,
    @Param('assetId', createUuidPipe()) assetId: string,
  ): Promise<ActivityAudioPlaybackUrlResponse> {
    if (!user.studentId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'STUDENT_PROFILE_REQUIRED',
        message: 'Se requiere perfil de estudiante para escuchar el audio de la actividad',
      });
    }

    return this.activityAudioService.getStudentAttemptPlaybackUrl(
      user.organizationId,
      user.studentId,
      attemptId,
      assetId,
    );
  }
}
