import {
  BadRequestException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import {
  AnnouncementAttachmentUrlResponse,
  Role,
  StudentAnnouncementListResponse,
  StudentAnnouncementReadResponse,
  StudentAnnouncementUnreadCountResponse,
} from '@upward-english/shared';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { NoCacheInterceptor } from '../common/interceptors/no-cache.interceptor';
import { AnnouncementsService } from './announcements.service';
import {
  AttachmentUrlQueryDto,
  ListStudentAnnouncementsQueryDto,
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

@Controller('me/announcements')
@Roles(Role.student)
@UseInterceptors(NoCacheInterceptor)
export class StudentAnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListStudentAnnouncementsQueryDto,
  ): Promise<StudentAnnouncementListResponse> {
    return this.announcementsService.listForStudent(
      user.organizationId,
      user.id,
      query,
    );
  }

  @Get('unread-count')
  @HttpCode(HttpStatus.OK)
  async unreadCount(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<StudentAnnouncementUnreadCountResponse> {
    return this.announcementsService.getUnreadCount(
      user.organizationId,
      user.id,
    );
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
  ): Promise<StudentAnnouncementReadResponse> {
    return this.announcementsService.markAsRead(
      user.organizationId,
      user.id,
      id,
    );
  }

  @Get(':id/attachments/:attachmentId/url')
  @HttpCode(HttpStatus.OK)
  async getAttachmentUrl(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', uuidPipe) id: string,
    @Param('attachmentId', uuidPipe) attachmentId: string,
    @Query() query: AttachmentUrlQueryDto,
  ): Promise<AnnouncementAttachmentUrlResponse> {
    return this.announcementsService.getStudentAttachmentUrl(
      user.organizationId,
      user.id,
      id,
      attachmentId,
      query.disposition ?? 'inline',
    );
  }
}
