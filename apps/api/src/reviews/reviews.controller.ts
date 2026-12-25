import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  HttpCode,
  HttpStatus,
  UseInterceptors,
  ParseUUIDPipe,
  BadRequestException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ReviewsService } from './reviews.service';
import { ReviewAudioService } from '../media/review-audio.service';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { ReviewAudioUploadUrlDto, ReviewQueryDto } from './dto/reviews.dto';
import {
  Role,
  ReviewListResponse,
  ReviewAudioUploadUrlResponse,
  ReviewAudioConfirmResponse,
  ReviewAudioPlaybackUrlResponse,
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

@Controller('reviews')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class ReviewsController {
  constructor(
    private readonly reviewsService: ReviewsService,
    @Optional() private readonly reviewAudioService?: ReviewAudioService,
    @Optional() private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Get('queue')
  @HttpCode(HttpStatus.OK)
  async getQueue(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReviewQueryDto,
  ): Promise<ReviewListResponse> {
    return this.reviewsService.getQueue(user.organizationId, query);
  }

  @Get('graded')
  @HttpCode(HttpStatus.OK)
  async getGraded(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReviewQueryDto,
  ): Promise<ReviewListResponse> {
    return this.reviewsService.getGraded(user.organizationId, query);
  }

  @Post('attempts/:attemptId/audio/upload-url')
  @HttpCode(HttpStatus.CREATED)
  async createAudioUploadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId', uuidPipe) attemptId: string,
    @Body() dto: ReviewAudioUploadUrlDto,
  ): Promise<ReviewAudioUploadUrlResponse> {
    if (!this.reviewAudioService) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'MEDIA_SERVICE_UNAVAILABLE',
        message: 'Servicio de notas de voz no disponible',
      });
    }
    this.rateLimiterService?.check(`api:user:review-audio-upload:${user.id}`, 30, 60 * 1000);
    return this.reviewAudioService.createUploadUrl(
      user.organizationId,
      user.id,
      attemptId,
      dto,
    );
  }

  @Post('audio/:assetId/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmAudioUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Param('assetId', uuidPipe) assetId: string,
  ): Promise<ReviewAudioConfirmResponse> {
    if (!this.reviewAudioService) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'MEDIA_SERVICE_UNAVAILABLE',
        message: 'Servicio de notas de voz no disponible',
      });
    }
    return this.reviewAudioService.confirmUpload(user.organizationId, assetId);
  }

  @Get('attempts/:attemptId/audio-url')
  @HttpCode(HttpStatus.OK)
  async getAudioPlaybackUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('attemptId', uuidPipe) attemptId: string,
  ): Promise<ReviewAudioPlaybackUrlResponse> {
    if (!this.reviewAudioService) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'MEDIA_SERVICE_UNAVAILABLE',
        message: 'Servicio de notas de voz no disponible',
      });
    }
    return this.reviewAudioService.getTeacherPlaybackUrl(user.organizationId, attemptId);
  }
}
