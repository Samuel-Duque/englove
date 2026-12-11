import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AttemptsService } from './attempts.service';
import { AttemptLifecycleService } from './attempt-lifecycle.service';
import { AttemptCompletionService } from './attempt-completion.service';
import { AttemptEventsService } from './attempt-events.service';
import { StudentAssignmentsQueryService } from './student-assignments-query.service';
import { AttemptsController } from './attempts.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { ScoringModule } from '../scoring/scoring.module';
import { GamificationModule } from '../gamification/gamification.module';
import { MediaModule } from '../media/media.module';
import { FeatureFlagsModule } from '../feature-flags/feature-flags.module';
import { ReviewsModule } from '../reviews/reviews.module';

@Module({
  imports: [
    PrismaModule,
    ConfigModule,
    ScoringModule,
    GamificationModule,
    MediaModule,
    FeatureFlagsModule,
    ReviewsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [AttemptsController],
  providers: [
    AttemptLifecycleService,
    AttemptCompletionService,
    AttemptEventsService,
    StudentAssignmentsQueryService,
    AttemptsService,
  ],
  exports: [AttemptsService],
})
export class AttemptsModule {}
