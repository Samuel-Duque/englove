import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MailModule } from '../mail/mail.module';
import { MediaModule } from '../media/media.module';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { ReviewsController } from './reviews.controller';
import { StudentFeedbackController } from './student-feedback.controller';
import { MeFeedbackController } from './me-feedback.controller';
import { ReviewsService } from './reviews.service';
import { StudentFeedbackService } from './student-feedback.service';

@Module({
  imports: [
    PrismaModule,
    FeatureFlagsModule,
    GamificationModule,
    MailModule,
    MediaModule,
    ConfigModule,
  ],
  controllers: [ReviewsController, StudentFeedbackController, MeFeedbackController],
  providers: [ReviewsService, StudentFeedbackService, RateLimiterService],
  exports: [ReviewsService, StudentFeedbackService],
})
export class ReviewsModule {}
