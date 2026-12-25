import {
  Controller,
  Get,
  Param,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  ParseUUIDPipe,
  BadRequestException,
} from '@nestjs/common';
import { ReviewAudioService } from '../media/review-audio.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { Role, ReviewAudioPlaybackUrlResponse } from '@upward-english/shared';

@Controller('me/feedback')
@Roles(Role.student)
@UseInterceptors(NoCacheInterceptor)
export class MeFeedbackController {
  constructor(private readonly reviewAudioService: ReviewAudioService) {}

  @Get(':attemptId/audio-url')
  @HttpCode(HttpStatus.OK)
  async getTeacherAudioPlaybackUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param(
      'attemptId',
      new ParseUUIDPipe({
        version: '4',
        exceptionFactory: () =>
          new BadRequestException({
            statusCode: 400,
            code: 'VALIDATION_ERROR',
            message: 'ID debe ser un UUID v4 válido',
          }),
      }),
    )
    attemptId: string,
  ): Promise<ReviewAudioPlaybackUrlResponse> {
    if (!user.studentId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'STUDENT_PROFILE_REQUIRED',
        message: 'Se requiere perfil de estudiante para escuchar la nota de voz',
      });
    }

    return this.reviewAudioService.getStudentPlaybackUrl(
      user.organizationId,
      user.studentId,
      attemptId,
    );
  }
}
