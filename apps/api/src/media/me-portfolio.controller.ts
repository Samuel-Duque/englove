import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  UseInterceptors,
} from '@nestjs/common';
import {
  PortfolioAudioPlaybackUrlResponse,
  Role,
  StudentPortfolioResponse,
} from '@upward-english/shared';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { PortfolioService } from './portfolio.service';

@Controller('me/portfolio')
@Roles(Role.student)
@UseInterceptors(NoCacheInterceptor)
export class MePortfolioController {
  constructor(
    private readonly portfolioService: PortfolioService,
    @Optional() private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async getMyPortfolio(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentPortfolioResponse> {
    if (!user.studentId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'STUDENT_PROFILE_REQUIRED',
        message: 'Se requiere perfil de estudiante para consultar tu portafolio de voz',
      });
    }
    return this.portfolioService.getStudentOwnPortfolio(user.organizationId, user.studentId);
  }

  @Get(':mediaId/audio-url')
  @HttpCode(HttpStatus.OK)
  async getMyPortfolioAudioUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param(
      'mediaId',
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
    mediaId: string,
  ): Promise<PortfolioAudioPlaybackUrlResponse> {
    if (!user.studentId) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'STUDENT_PROFILE_REQUIRED',
        message: 'Se requiere perfil de estudiante para escuchar tu portafolio de voz',
      });
    }
    this.rateLimiterService?.check(`api:user:portfolio-audio-url:${user.id}`, 60, 60 * 1000);
    return this.portfolioService.getStudentPortfolioAudioUrl(
      user.organizationId,
      user.studentId,
      mediaId,
    );
  }
}
