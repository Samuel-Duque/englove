import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from '../prisma/prisma.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MailModule } from '../mail/mail.module';
import { MediaModule } from '../media/media.module';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { ReviewsController } from './reviews.controller';
import { ReviewSnippetsController } from './review-snippets.controller';
import { StudentFeedbackController } from './student-feedback.controller';
import { MeFeedbackController } from './me-feedback.controller';
import { ReviewsService } from './reviews.service';
import { ReviewSnippetsService } from './review-snippets.service';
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
  controllers: [
    ReviewsController,
    ReviewSnippetsController,
    StudentFeedbackController,
    MeFeedbackController,
  ],
  providers: [
    ReviewsService,
    ReviewSnippetsService,
    StudentFeedbackService,
    RateLimiterService,
  ],
  exports: [ReviewsService, ReviewSnippetsService, StudentFeedbackService],
})
export class ReviewsModule {}
