import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { AnnouncementsController } from './announcements.controller';
import { StudentAnnouncementsController } from './student-announcements.controller';
import { AnnouncementsService } from './announcements.service';
import { AnnouncementAttachmentsService } from './announcement-attachments.service';

@Module({
  imports: [PrismaModule, FeatureFlagsModule],
  controllers: [AnnouncementsController, StudentAnnouncementsController],
  providers: [AnnouncementsService, AnnouncementAttachmentsService],
  exports: [AnnouncementsService, AnnouncementAttachmentsService],
})
export class AnnouncementsModule {}
