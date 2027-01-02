import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  FeedbackSnippetListResponse,
  FeedbackSnippetView,
  Role,
} from '@upward-english/shared';
import { Roles } from '../common/decorators/roles.decorator';
import {
  AuthenticatedUser,
  CurrentUser,
} from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import {
  CreateReviewSnippetDto,
  ReorderReviewSnippetsDto,
  ReviewSnippetQueryDto,
  UpdateReviewSnippetDto,
} from './dto/review-snippets.dto';
import { ReviewSnippetsService } from './review-snippets.service';

const uuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'ID debe ser un UUID v4 válido',
    }),
});

@Controller('review-snippets')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class ReviewSnippetsController {
  constructor(private readonly reviewSnippetsService: ReviewSnippetsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ReviewSnippetQueryDto,
  ): Promise<FeedbackSnippetListResponse> {
    return this.reviewSnippetsService.list(user.organizationId, query.category);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateReviewSnippetDto,
  ): Promise<FeedbackSnippetView> {
    return this.reviewSnippetsService.create(user.organizationId, user.id, dto);
  }

  @Put('reorder')
  @HttpCode(HttpStatus.OK)
  async reorder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ReorderReviewSnippetsDto,
  ): Promise<{ items: FeedbackSnippetView[] }> {
    return this.reviewSnippetsService.reorder(user.organizationId, dto);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateReviewSnippetDto,
  ): Promise<FeedbackSnippetView> {
    return this.reviewSnippetsService.update(user.organizationId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    await this.reviewSnippetsService.remove(user.organizationId, id);
  }
}
