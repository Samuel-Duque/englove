import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import {
  sanitizeObservabilityRecord,
  sanitizeObservabilityText,
  sendSentryEnvelope,
} from './sentry-envelope';

export interface MediaQueueSnapshot {
  queuedCount: number;
  isProcessing: boolean;
  activeProbes: number;
  maxConcurrentProbes: number;
  totalTranscodeFailures: number;
  consecutiveTranscodeFailures: number;
}

export interface PoolMetricsSnapshot {
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

export interface ObservabilityMetricsSnapshot {
  http: {
    totalRequests: number;
    errors5xx: number;
    p50Ms: number | null;
    p95Ms: number | null;
  };
  pool: PoolMetricsSnapshot | null;
  mediaQueue: MediaQueueSnapshot | null;
}

export interface UnhandledExceptionContext {
  method: string;
  url: string;
  statusCode?: number;
  role?: string;
  organizationId?: string;
  safeTechCode?: string;
}

const MAX_LATENCY_SAMPLES = 200;

@Injectable()
export class ObservabilityService {
  private readonly logger = new Logger(ObservabilityService.name);
  private readonly sentryOptions = { sendDefaultPii: false as const };
  private readonly latencySamples: number[] = [];
  private totalRequests = 0;
  private errors5xx = 0;
  private readonly consecutiveAlerts = new Map<string, number>();
  private mediaMetricsProvider: (() => MediaQueueSnapshot) | null = null;
  private fetchImpl: typeof globalThis.fetch = globalThis.fetch;

  constructor(
    @Optional() private readonly configService?: ConfigService,
    @Optional() private readonly prisma?: PrismaService,
  ) {}

  getSentryConfig(): { dsn: string; environment: string; release: string; sendDefaultPii: false } {
    const dsn = this.configService?.get<string>('SENTRY_DSN') ?? process.env.SENTRY_DSN ?? '';
    const environment =
      this.configService?.get<string>('APP_ENV') ?? process.env.APP_ENV ?? 'local';
    const release =
      this.configService?.get<string>('APP_VERSION') ?? process.env.APP_VERSION ?? '0.1.0';
    return {
      dsn: dsn.trim(),
      environment,
      release,
      sendDefaultPii: this.sentryOptions.sendDefaultPii,
    };
  }

  setFetchImplementation(fetchFn: typeof globalThis.fetch): void {
    this.fetchImpl = fetchFn;
  }

  registerMediaMetricsProvider(provider: () => MediaQueueSnapshot): void {
    this.mediaMetricsProvider = provider;
  }

  recordHttpLatency(durationMs: number, statusCode: number): void {
    const safeDuration = Number.isFinite(durationMs) && durationMs >= 0 ? Math.round(durationMs) : 0;
    this.totalRequests += 1;
    if (statusCode >= 500) {
      this.errors5xx += 1;
    }
    this.latencySamples.push(safeDuration);
    if (this.latencySamples.length > MAX_LATENCY_SAMPLES) {
      this.latencySamples.shift();
    }
  }

  getMetricsSnapshot(): ObservabilityMetricsSnapshot {
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const percentile = (p: number): number | null => {
      if (sorted.length === 0) return null;
      const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * p) - 1));
      return sorted[idx] ?? null;
    };

    const pool =
      this.prisma && typeof this.prisma.getPoolMetrics === 'function'
        ? this.prisma.getPoolMetrics()
        : null;

    return {
      http: {
        totalRequests: this.totalRequests,
        errors5xx: this.errors5xx,
        p50Ms: percentile(0.5),
        p95Ms: percentile(0.95),
      },
      pool,
      mediaQueue: this.mediaMetricsProvider ? this.mediaMetricsProvider() : null,
    };
  }

  captureUnhandledException(exception: unknown, context: UnhandledExceptionContext): void {
    const config = this.getSentryConfig();
    const errorClass =
      exception instanceof Error
        ? exception.name || exception.constructor.name
        : typeof exception;
    const sanitizedPath = sanitizeObservabilityText((context.url || '').split('?')[0] ?? '');
    const metrics = this.getMetricsSnapshot();

    if (!config.dsn) {
      return;
    }

    const eventId = randomUUID().replace(/-/g, '');
    void sendSentryEnvelope(
      config.dsn,
      {
        eventId,
        dsn: config.dsn,
        level: 'error',
        release: config.release,
        environment: config.environment,
        sendDefaultPii: false,
        errorType: errorClass,
        message: `${context.method} ${sanitizedPath} [${errorClass}${context.safeTechCode ? ` ${context.safeTechCode}` : ''}]`,
        tags: {
          runtime: 'api',
          method: context.method,
          role: context.role ?? 'anonymous',
          ...(context.safeTechCode ? { tech_code: context.safeTechCode } : {}),
        },
        extra: sanitizeObservabilityRecord({
          sanitizedPath,
          statusCode: context.statusCode ?? 500,
          organizationId: context.organizationId,
          metrics,
        }),
      },
      this.fetchImpl,
    );
  }

  resetAlertCounter(component: 'media' | 'maintenance', alertKey: string): void {
    this.consecutiveAlerts.delete(`${component}:${alertKey}`);
  }

  captureOperationalAlert(
    component: 'media' | 'maintenance',
    alertKey: string,
    metadata: Record<string, unknown> = {},
    threshold = 1,
  ): boolean {
    const key = `${component}:${alertKey}`;
    const nextCount = (this.consecutiveAlerts.get(key) ?? 0) + 1;
    this.consecutiveAlerts.set(key, nextCount);

    if (nextCount < threshold) {
      return false;
    }

    const sanitizedExtra = sanitizeObservabilityRecord({
      ...metadata,
      consecutiveCount: nextCount,
      metrics: this.getMetricsSnapshot(),
    });

    this.logger.warn(
      `[ObservabilityAlert] component=${component} alertKey=${alertKey} consecutive=${nextCount}`,
    );

    const config = this.getSentryConfig();
    if (!config.dsn) {
      return true;
    }

    const eventId = randomUUID().replace(/-/g, '');
    void sendSentryEnvelope(
      config.dsn,
      {
        eventId,
        dsn: config.dsn,
        level: component === 'maintenance' || nextCount >= 3 ? 'error' : 'warning',
        release: config.release,
        environment: config.environment,
        sendDefaultPii: false,
        message: `Operational alert ${component}:${alertKey} (count=${nextCount})`,
        tags: {
          runtime: 'api',
          component,
          alert_key: alertKey,
        },
        extra: sanitizedExtra,
      },
      this.fetchImpl,
    );
    return true;
  }
}
