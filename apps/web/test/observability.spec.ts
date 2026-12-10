import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SENTRY_CLIENT_OPTIONS,
  _resetWebObservabilityState,
  captureClientError,
  sanitizeWebObservabilityText,
} from '../src/lib/observability';

describe('B3-05 / ENG-131: Observabilidad frontend con rol, release y cero PII', () => {
  beforeEach(() => {
    _resetWebObservabilityState();
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://webkey@sentry.example.invalid/42');
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '0.1.0');
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'staging');
    vi.stubGlobal('window', {
      location: { pathname: '/inicio', search: '?token=secret123' },
      localStorage: {
        getItem: (key: string) => (key === 'upward_english_segment' ? 'kids' : null),
      },
    });
  });

  afterEach(() => {
    _resetWebObservabilityState();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('fija sendDefaultPii: false, incluye release y role, y redacta PII/query strings', () => {
    expect(SENTRY_CLIENT_OPTIONS.sendDefaultPii).toBe(false);
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    const sent = captureClientError(
      new Error('Fallo cargando /api/v1/me?token=abc para kid@colegio.edu'),
      { boundary: 'error-boundary', digest: 'dig-1' },
      { fetchFn },
    );

    expect(sent).toBe(true);
    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe('https://sentry.example.invalid/api/42/envelope/');
    const body = String(init.body);
    expect(body).toContain('"send_default_pii":false');
    expect(body).toContain('"release":"0.1.0"');
    expect(body).toContain('"role":"student"');
    expect(body).toContain('"pathname":"/inicio"');
    expect(body).not.toContain('kid@colegio.edu');
    expect(body).not.toContain('token=abc');
    expect(body).not.toContain('secret123');
  });

  it('no envía eventos si falta DSN y limita a 20 eventos por sesión', () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', '');
    expect(captureClientError(new Error('sin dsn'), { boundary: 'window-error' }, { fetchFn })).toBe(false);

    vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', 'https://webkey@sentry.example.invalid/42');
    for (let i = 0; i < 25; i++) {
      captureClientError(new Error(`err ${i}`), { boundary: 'window-error' }, { fetchFn });
    }
    expect(fetchFn).toHaveBeenCalledTimes(20);
    expect(sanitizeWebObservabilityText('Bearer eyJ12345678.abcdefgh.ijklmnop')).toBe(
      'Bearer [redacted]',
    );
  });
});
