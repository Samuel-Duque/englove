import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { MediaService } from './media.service';
import { ActivityMediaService } from './activity-media.service';
import { ReviewAudioService } from './review-audio.service';
import { SerialAudioTranscodeQueue } from './serial-audio-transcode.queue';
import { MediaController } from './media.controller';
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
  controllers: [MediaController],
  providers: [
    SerialAudioTranscodeQueue,
    MediaService,
    ActivityMediaService,
    ReviewAudioService,
    RateLimiterService,
  ],
  exports: [
    SerialAudioTranscodeQueue,
    MediaService,
    ActivityMediaService,
    ReviewAudioService,
  ],
})
export class MediaModule {}
