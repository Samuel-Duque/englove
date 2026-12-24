import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  AnnouncementAttachmentConfirmResponse,
  AnnouncementAttachmentUploadUrlResponse,
  AnnouncementAttachmentUrlResponse,
  AnnouncementReadsDetailResponse,
  Role,
  TeacherAnnouncementListResponse,
  TeacherAnnouncementView,
} from '@upward-english/shared';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { AnnouncementAttachmentsService } from './announcement-attachments.service';
import { AnnouncementsService } from './announcements.service';
import {
  AnnouncementAttachmentUploadUrlDto,
  AttachmentUrlQueryDto,
  CreateAnnouncementDto,
  ListAnnouncementsQueryDto,
  PinAnnouncementDto,
  UpdateAnnouncementDto,
} from './dto/announcements.dto';

const uuidPipe = new ParseUUIDPipe({
  version: '4',
  exceptionFactory: () =>
    new BadRequestException({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'ID debe ser un UUID v4 válido',
    }),
});

@Controller('announcements')
@Roles(Role.teacher)
@UseInterceptors(NoCacheInterceptor)
export class AnnouncementsController {
  constructor(
    private readonly announcementsService: AnnouncementsService,
    private readonly attachmentsService: AnnouncementAttachmentsService,
    @Optional() private readonly rateLimiterService?: RateLimiterService,
  ) {}

  @Post('attachments/upload-url')
  @HttpCode(HttpStatus.CREATED)
  async createAttachmentUploadUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AnnouncementAttachmentUploadUrlDto,
  ): Promise<AnnouncementAttachmentUploadUrlResponse> {
    this.rateLimiterService?.check(
      `api:user:announcement-attachment-upload:${user.id}`,
      30,
      60 * 1000,
    );
    return this.attachmentsService.createUploadUrl(
      user.organizationId,
      user.id,
      dto,
    );
  }

  @Post('attachments/:id/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<AnnouncementAttachmentConfirmResponse> {
    return this.attachmentsService.confirmUpload(user.organizationId, id);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListAnnouncementsQueryDto,
  ): Promise<TeacherAnnouncementListResponse> {
    return this.announcementsService.listForTeacher(user.organizationId, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAnnouncementDto,
  ): Promise<TeacherAnnouncementView> {
    return this.announcementsService.create(user.organizationId, user.id, dto);
  }

  @Get(':id')
  @HttpCode(HttpStatus.OK)
  async getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<TeacherAnnouncementView> {
    return this.announcementsService.getForTeacher(user.organizationId, id);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.OK)
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: UpdateAnnouncementDto,
  ): Promise<TeacherAnnouncementView> {
    return this.announcementsService.update(user.organizationId, id, dto);
  }

  @Patch(':id/pin')
  @HttpCode(HttpStatus.OK)
  async togglePin(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Body() dto: PinAnnouncementDto,
  ): Promise<TeacherAnnouncementView> {
    return this.announcementsService.togglePin(
      user.organizationId,
      id,
      dto.isPinned,
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<void> {
    return this.announcementsService.remove(user.organizationId, id);
  }

  @Get(':id/reads')
  @HttpCode(HttpStatus.OK)
  async getReads(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<AnnouncementReadsDetailResponse> {
    return this.announcementsService.getReadsDetail(user.organizationId, id);
  }

  @Get(':id/attachments/:attachmentId/url')
  @HttpCode(HttpStatus.OK)
  async getAttachmentUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Param('attachmentId', uuidPipe) attachmentId: string,
    @Query() query: AttachmentUrlQueryDto,
  ): Promise<AnnouncementAttachmentUrlResponse> {
    return this.announcementsService.getTeacherAttachmentUrl(
      user.organizationId,
      id,
      attachmentId,
      query.disposition ?? 'inline',
    );
  }
}
