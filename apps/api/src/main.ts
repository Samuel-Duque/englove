try {
  process.loadEnvFile?.();
} catch {
  try {
    process.loadEnvFile?.('../../.env');
  } catch {
    // Optional .env files; environment variables can be provided by the runtime
  }
}
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, RequestMethod } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import * as express from 'express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { ObservabilityService } from './common/observability/observability.service';
import { isSwaggerDocsEnabled, resolveTrustProxySetting } from './common/utils/identity.utils';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, bodyParser: false });

  const configService = app.get(ConfigService);
  const appEnv = configService.get<string>('APP_ENV', 'local');
  const port = configService.get<number>('PORT', 3001);
  const webBaseUrl = configService.get<string>('WEB_BASE_URL', 'http://localhost:3000');

  // Trust proxy configured by environment: disabled in local/direct access, trusted private proxy hops in staging/production (RT-05)
  const trustProxy = resolveTrustProxySetting(appEnv, configService.get<string>('TRUST_PROXY'));
  app.set('trust proxy', trustProxy);

  // Security headers with Helmet (Rule G-C10, SPEC-02 RF-16, ISSUE-01)
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  // Cookie parser for reading session cookies (Rule G-B11)
  app.use(cookieParser());

  // Body parser with 1 MB limit (Rule G-C10, Architecture §8.3, RF-04)
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ limit: '1mb', extended: true }));

  // Structured logging
  app.useLogger(app.get(Logger));

  // Global validation pipe with whitelist (Rule G-C03: strips any unexpected client fields)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  // Global safe exception filter returning { statusCode, code, message } (RF-5, Rule G-C10)
  app.useGlobalFilters(new AllExceptionsFilter(app.get(ObservabilityService)));

  const appMinVersion = configService.get<string>('APP_MIN_VERSION');

  // CORS configuration with explicit origin allowlist (Rule G-B11, SPEC-09 RF-7, SPEC-17 RF-5)
  app.enableCors({
    origin: [webBaseUrl],
    credentials: true,
    exposedHeaders: appMinVersion
      ? ['X-App-Min-Version', 'Content-Disposition']
      : ['Content-Disposition'],
  });

  // Global prefix /api/v1 with root exceptions for /health and /docs (Rule G-C07, Decision 83)
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health', method: RequestMethod.ALL },
      { path: 'docs', method: RequestMethod.ALL },
      { path: 'docs/(.*)', method: RequestMethod.ALL },
    ],
  });

  // Swagger Documentation: enabled only in local/test; disabled (404) in staging (consolidated production) and production (Rule G-C07, Decisions 83 & 150)
  if (isSwaggerDocsEnabled(appEnv)) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Upward English API')
      .setDescription('API de plataforma educativa Upward English')
      .setVersion('1.0')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document);
  }

  // Graceful shutdown
  app.enableShutdownHooks();

  // Listen on 0.0.0.0 (RF-6, Architecture §11.3)
  await app.listen(port, '0.0.0.0');
}

bootstrap();
