import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthRecoveryService } from './auth-recovery.service';
import { AuthController } from './auth.controller';
import { MeController } from './me.controller';
import { PrismaModule } from '../prisma/prisma.module';
import { MailModule } from '../mail/mail.module';
import { RateLimiterService } from '../common/rate-limiting/rate-limiter.service';
import { AttemptsModule } from '../attempts/attempts.module';

@Module({
  imports: [
    PrismaModule,
    MailModule,
    ConfigModule,
    AttemptsModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: { expiresIn: '15m' },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [AuthService, AuthRecoveryService, RateLimiterService],
  exports: [AuthService, AuthRecoveryService, JwtModule, RateLimiterService],
})
export class AuthModule {}
