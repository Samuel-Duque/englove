import { describe, it, expect, vi, afterEach } from 'vitest';
import { ArgumentsHost } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ObservabilityService } from '../src/common/observability/observability.service';
import { AllExceptionsFilter } from '../src/common/all-exceptions.filter';
import {
  buildSentryEnvelope,
  parseSentryDsn,
  sanitizeObservabilityRecord,
  sanitizeObservabilityText,
} from '../src/common/observability/sentry-envelope';
import { PrismaService } from '../src/prisma/prisma.service';

describe('B3-05 / ENG-131: Observabilidad piloto sin PII y alertas operativas', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parseSentryDsn y sanitizeObservabilityText eliminan PII, tokens, correos y query strings', () => {
    const parsed = parseSentryDsn('https://publickey123@o123.ingest.sentry.io/456789');
    expect(parsed).toEqual({
      endpoint: 'https://o123.ingest.sentry.io/api/456789/envelope/',
      publicKey: 'publickey123',
      projectId: '456789',
    });

    const dirty =
      'Error en /api/v1/auth/reset?token=secret123 para maria@colegio.edu con Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3OCJ9.sig123456789';
    const clean = sanitizeObservabilityText(dirty);
    expect(clean).not.toContain('secret123');
    expect(clean).not.toContain('maria@colegio.edu');
    expect(clean).not.toContain('eyJhbGci');
    expect(clean).toContain('?[redacted]');
    expect(clean).toContain('[email-redacted]');

    const sanitizedObj = sanitizeObservabilityRecord({
      organizationId: 'org-1',
      email: 'student@colegio.edu',
      password: 'secret',
      token: 'abc',
      cookie: 'session=1',
      url: '/api/v1/attempts?x-attempt-token=xyz',
    });
    expect(sanitizedObj).toEqual({
      organizationId: 'org-1',
      url: '/api/v1/attempts?[redacted]',
    });
  });

  it('envía eventos Sentry con sendDefaultPii: false al capturar 500 en AllExceptionsFilter y sin PII', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const config = new ConfigService({
      SENTRY_DSN: 'https://key123@sentry.example.invalid/99',
      APP_ENV: 'staging',
      APP_VERSION: '0.1.0',
    });
    const mockPrisma = {
      getPoolMetrics: () => ({ totalCount: 2, idleCount: 1, waitingCount: 0 }),
    } as unknown as PrismaService;

    const obs = new ObservabilityService(config, mockPrisma);
    obs.setFetchImplementation(fetchMock);
    obs.registerMediaMetricsProvider(() => ({
      queuedCount: 1,
      isProcessing: true,
      activeProbes: 1,
      maxConcurrentProbes: 2,
      totalTranscodeFailures: 0,
      consecutiveTranscodeFailures: 0,
    }));
    obs.recordHttpLatency(120, 200);
    obs.recordHttpLatency(340, 500);

    expect(obs.getSentryConfig().sendDefaultPii).toBe(false);
    expect(obs.getMetricsSnapshot()).toEqual({
      http: { totalRequests: 2, errors5xx: 1, p50Ms: 120, p95Ms: 340 },
      pool: { totalCount: 2, idleCount: 1, waitingCount: 0 },
      mediaQueue: {
        queuedCount: 1,
        isProcessing: true,
        activeProbes: 1,
        maxConcurrentProbes: 2,
        totalTranscodeFailures: 0,
        consecutiveTranscodeFailures: 0,
      },
    });

    const filter = new AllExceptionsFilter(obs);
    vi.spyOn(filter['logger'], 'error').mockImplementation(() => {});

    const status = vi.fn().mockReturnThis();
    const json = vi.fn();
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          originalUrl: '/api/v1/attempts/att-1?token=secret',
          user: { role: 'student', organizationId: 'org-1', email: 'kid@colegio.edu' },
        }),
        getResponse: () => ({
          status,
          json,
          setHeader: vi.fn(),
          getHeader: vi.fn(),
        }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(new Error('DB failure for kid@colegio.edu'), host);
    await Promise.resolve();

    expect(status).toHaveBeenCalledWith(500);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0]!;
    const body = String(init.body);
    expect(body).toContain('"send_default_pii":false');
    expect(body).not.toContain('kid@colegio.edu');
    expect(body).not.toContain('token=secret');
    expect(body).toContain('"role":"student"');
  });

  it('emite alertas operativas tras umbral de fallos en MediaService y MaintenanceService', () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const config = new ConfigService({
      SENTRY_DSN: 'https://key123@sentry.example.invalid/99',
      APP_ENV: 'production',
      APP_VERSION: '1.0.0',
    });
    const obs = new ObservabilityService(config);
    obs.setFetchImplementation(fetchMock);
    vi.spyOn(obs['logger'], 'warn').mockImplementation(() => {});

    // Umbral 3 para fallos consecutivos de media
    expect(obs.captureOperationalAlert('media', 'transcode_consecutive_failures', { assetId: 'a1' }, 3)).toBe(false);
    expect(obs.captureOperationalAlert('media', 'transcode_consecutive_failures', { assetId: 'a2' }, 3)).toBe(false);
    expect(obs.captureOperationalAlert('media', 'transcode_consecutive_failures', { assetId: 'a3' }, 3)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Reseteo tras éxito vuelve a exigir 3 fallos
    obs.resetAlertCounter('media', 'transcode_consecutive_failures');
    expect(obs.captureOperationalAlert('media', 'transcode_consecutive_failures', { assetId: 'a4' }, 3)).toBe(false);

    // Mantenimiento alerta al primer fallo
    expect(obs.captureOperationalAlert('maintenance', 'audio_retention_failed', { organizationId: 'org-1' })).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const envelope = buildSentryEnvelope({
      eventId: '1'.repeat(32),
      dsn: 'https://key123@sentry.example.invalid/99',
      level: 'error',
      release: '1.0.0',
      environment: 'production',
      message: 'msg',
      tags: { runtime: 'api' },
      sendDefaultPii: false,
    });
    expect(envelope).toContain('"send_default_pii":false');
  });
});
