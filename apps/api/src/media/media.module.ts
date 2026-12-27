import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MediaService } from './media.service';
import { ActivityMediaService } from './activity-media.service';
import { ActivityAudioService } from './activity-audio.service';
import { ReviewAudioService } from './review-audio.service';
import { PortfolioService } from './portfolio.service';
import { SerialAudioTranscodeQueue } from './serial-audio-transcode.queue';
import { MediaController } from './media.controller';
import { MeAttemptAudioController } from './me-attempt-audio.controller';
import { MePortfolioController } from './me-portfolio.controller';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      // SEC-01: misma clave con la que AttemptsService firma el attemptToken.
      useFactory: (config: ConfigService) => {
        const secret = config.getOrThrow<string>('JWT_SECRET');
        if (!secret.trim()) {
          throw new Error('JWT_SECRET configuration cannot be empty');
        }
        return { secret };
      },
    }),
  ],
  controllers: [MediaController, MeAttemptAudioController, MePortfolioController],
  providers: [
    SerialAudioTranscodeQueue,
    MediaService,
    ActivityAudioService,
    ActivityMediaService,
    ReviewAudioService,
    PortfolioService,
    RateLimiterService,
  ],
  exports: [
    SerialAudioTranscodeQueue,
    MediaService,
    ActivityAudioService,
    ActivityMediaService,
    ReviewAudioService,
    PortfolioService,
  ],
})
export class MediaModule {}
