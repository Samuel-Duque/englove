import { describe, expect, it } from 'vitest';
import {
  buildSentryEnvelope,
  sanitizeObservabilityRecord,
  sanitizeObservabilityText,
} from '../src/common/observability/sentry-envelope';

describe('SPEC-14: Redacción de URLs prefirmadas en observabilidad (RF-5 / Guardrail)', () => {
  it('SPEC-14 RF-5: sanitizeObservabilityRecord redacta claves uploadUrl, imageUrl, upload_url e image_url', () => {
    const cleaned = sanitizeObservabilityRecord({
      assetId: '00000000-0000-4000-8000-000000000001',
      uploadUrl: 'https://bucket.r2.cloudflarestorage.com/org/abc.png?X-Amz-Signature=secret123',
      imageUrl: 'https://bucket.r2.cloudflarestorage.com/org/abc.png?X-Amz-Signature=secret456',
      upload_url: 'https://minio.local/upward-english-dev/x.png?X-Amz-Credential=dev',
      image_url: 'https://minio.local/upward-english-dev/y.png?X-Amz-Signature=sig',
      nested: {
        imageUrl: 'https://secret.example/nested?sig=1',
        mechanic: 'memory',
      },
    });

    expect(cleaned['assetId']).toBe('00000000-0000-4000-8000-000000000001');
    expect(cleaned['uploadUrl']).toBeUndefined();
    expect(cleaned['imageUrl']).toBeUndefined();
    expect(cleaned['upload_url']).toBeUndefined();
    expect(cleaned['image_url']).toBeUndefined();
    expect(cleaned['nested']).toEqual({ mechanic: 'memory' });
  });

  it('SPEC-14 RF-5: sanitizeObservabilityText y buildSentryEnvelope eliminan querystrings de firma S3/R2', () => {
    const raw =
      'PUT failed https://acct.r2.cloudflarestorage.com/upward/file.webp?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef';
    expect(sanitizeObservabilityText(raw)).not.toContain('deadbeef');
    expect(sanitizeObservabilityText(raw)).toContain('?[redacted]');

    const envelope = buildSentryEnvelope({
      eventId: '1234567890abcdef1234567890abcdef',
      dsn: 'https://publicKey123@o123.ingest.sentry.io/456',
      level: 'error',
      release: '1.0.0',
      environment: 'production',
      message: raw,
      tags: { route: '/api/v1/media/activity-images/confirm' },
      extra: {
        uploadUrl: 'https://secret.r2.cloudflarestorage.com/foo?X-Amz-Signature=topsecret',
        imageUrl: 'https://secret.r2.cloudflarestorage.com/bar?X-Amz-Signature=topsecret2',
        hint: 'keep-me',
      },
      sendDefaultPii: false,
    });

    expect(envelope).not.toContain('topsecret');
    expect(envelope).not.toContain('deadbeef');
    expect(envelope).toContain('keep-me');
  });
});
