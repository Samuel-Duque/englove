import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SENTRY_CLIENT_OPTIONS,
  _resetWebObservabilityState,
  captureClientError,
  parseWebSentryDsn,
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

  it('fija sendDefaultPii: false, incluye release y role, y omite texto libre', () => {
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
  });

  it('S01-04: descarta nombres, teléfonos, mensajes, rutas con identificadores y metadatos libres del evento', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', '2.3.4+release-ficticio');
    vi.stubGlobal('window', {
      location: { pathname: '/alumnos/ficha-ficticia', search: '?q=consulta-ficticia' },
      localStorage: { getItem: () => 'teacher' },
    });
    const error = new TypeError('Nombre Ficticio, +57 300 000 0000');
    error.name = 'NombreDeErrorFicticio';
    error.stack = 'pila-ficticia';
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    expect(captureClientError(error, {
      boundary: 'error-boundary',
      role: 'rol-ficticio',
      digest: 'digest-ficticio',
    }, { fetchFn })).toBe(true);

    const [, init] = fetchFn.mock.calls[0]!;
    const payload = String(init.body);
    for (const privateValue of [
      'Nombre Ficticio', '+57 300 000 0000', 'NombreDeErrorFicticio', 'pila-ficticia',
      'ficha-ficticia', 'consulta-ficticia', 'rol-ficticio', 'digest-ficticio', 'release-ficticio',
    ]) {
      expect(payload).not.toContain(privateValue);
    }
    expect(payload).toContain('"role":"teacher"');
    expect(payload).toContain('"pathname":"/alumnos/[id]"');
    expect(payload).toContain('"boundary":"error-boundary"');
    expect(payload).toContain('"type":"TypeError"');
    expect(payload).toContain('"release":"2.3.4"');
  });

  it('S01-04: descarta propiedades de rechazos, rutas y entornos desconocidos', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'entorno-ficticio');
    vi.stubGlobal('window', { location: { pathname: '/ruta-ficticia/dato-ficticio' } });
    const readMessage = vi.fn(() => 'Mensaje Ficticio');
    const rejection = { get message() { return readMessage(); } };
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    expect(captureClientError(rejection, { boundary: 'unhandled-rejection' }, { fetchFn })).toBe(true);
    expect(readMessage).not.toHaveBeenCalled();
    const [, init] = fetchFn.mock.calls[0]!;
    const payload = String(init.body);
    expect(payload).not.toContain('ficticio');
    expect(payload).not.toContain('ficticia');
    expect(payload).toContain('"pathname":"/[unknown]"');
    expect(payload).toContain('"environment":"unknown"');
  });

  it('S01-04: rechaza DSN ausente o inválido (incluyendo http fuera de local y credenciales/query) y acepta orígenes válidos', () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));

    // DSN ausente o malformado
    const invalidStagingDsns = [
      '',
      '   ',
      'not-a-dsn',
      'ftp://key@sentry.example.invalid/42',
      'javascript:alert(1)',
      'https://sentry.example.invalid/42',
      'https://webkey@sentry.example.invalid/',
      'https://webkey@sentry.example.invalid/not-numeric',
      'https://webkey:secret@sentry.example.invalid/42',
      'https://webkey@sentry.example.invalid/42?extra=1',
      'https://webkey@sentry.example.invalid/42#frag',
      'http://localkey@127.0.0.1:4319/42',
      'http://webkey@sentry.example.invalid/42',
    ];

    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'staging');
    for (const dsn of invalidStagingDsns) {
      vi.stubEnv('NEXT_PUBLIC_SENTRY_DSN', dsn);
      expect(parseWebSentryDsn(dsn)).toBeNull();
      expect(
        captureClientError(new Error('error sintético'), { boundary: 'window-error' }, { fetchFn }),
      ).toBe(false);
    }
    expect(fetchFn).not.toHaveBeenCalled();

    // En local se permite loopback HTTP para receptor de prueba, nunca HTTP remoto
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'local');
    expect(parseWebSentryDsn('http://webkey@sentry.example.invalid/42')).toBeNull();
    expect(parseWebSentryDsn('http://localkey@127.0.0.1:4319/42')).toEqual({
      origin: 'http://127.0.0.1:4319',
      endpoint: 'http://127.0.0.1:4319/api/42/envelope/',
      publicKey: 'localkey',
      projectId: '42',
    });

    // En staging/production se acepta HTTPS con o sin prefijo de ruta
    vi.stubEnv('NEXT_PUBLIC_APP_ENV', 'production');
    expect(parseWebSentryDsn('https://webkey@glitchtip.upwardenglish.app/sub/7')).toEqual({
      origin: 'https://glitchtip.upwardenglish.app',
      endpoint: 'https://glitchtip.upwardenglish.app/sub/api/7/envelope/',
      publicKey: 'webkey',
      projectId: '7',
    });
  });

  it('S01-04: omite tokens y cabeceras sensibles y maneja fallos de red o fetch síncrono sin romper la app', async () => {
    vi.stubGlobal('window', {
      location: {
        pathname: '/restablecer/reset-secret-token-999',
        search: '?token=query-secret-1',
      },
      localStorage: {
        getItem: () => 'teacher',
      },
    });

    const receivedBodies: string[] = [];
    const fetchFn = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      receivedBodies.push(String(init?.body ?? ''));
      return new Response(null, { status: 200 });
    });

    const sent = captureClientError(
      new Error(
        'Fallo en /restablecer/reset-secret-token-999 con x-attempt-token: att-secret-42, password=ClaveSecreta9 y cookie: upward_english_access_token=tok123 para profe@colegio.edu',
      ),
      { boundary: 'error-boundary', digest: 'dig-reset' },
      { fetchFn },
    );

    expect(sent).toBe(true);
    expect(receivedBodies).toHaveLength(1);
    const payload = receivedBodies[0]!;
    expect(payload).toContain('"role":"teacher"');
    expect(payload).toContain('"pathname":"/restablecer/[token]"');
    expect(payload).not.toContain('reset-secret-token-999');
    expect(payload).not.toContain('att-secret-42');
    expect(payload).not.toContain('ClaveSecreta9');
    expect(payload).not.toContain('tok123');
    expect(payload).not.toContain('profe@colegio.edu');
    expect(payload).not.toContain('query-secret-1');

    // Fallo síncrono y fallo asíncrono de fetch no deben lanzar ni romper el flujo
    const syncThrowFetch: typeof globalThis.fetch = () => {
      throw new TypeError('CSP or network sync failure');
    };
    expect(() =>
      captureClientError(new Error('sync fail'), { boundary: 'window-error' }, { fetchFn: syncThrowFetch }),
    ).not.toThrow();
    expect(
      captureClientError(new Error('sync fail 2'), { boundary: 'window-error' }, { fetchFn: syncThrowFetch }),
    ).toBe(false);

    const asyncRejectFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    expect(
      captureClientError(
        { message: 'Rechazo para kid@colegio.edu', email: 'oculto@colegio.edu', password: 'secret' },
        { boundary: 'unhandled-rejection' },
        { fetchFn: asyncRejectFetch },
      ),
    ).toBe(true);
    await Promise.resolve();
    const [, rejectedInit] = asyncRejectFetch.mock.calls[0]!;
    const rejectedBody = String(rejectedInit.body);
    expect(rejectedBody).toContain('"type":"NonErrorThrown"');
    expect(rejectedBody).not.toContain('Rechazo para');
    expect(rejectedBody).not.toContain('kid@colegio.edu');
    expect(rejectedBody).not.toContain('oculto@colegio.edu');
    expect(rejectedBody).not.toContain('secret');

    // Si fetch no está disponible no debe consumir cupo de sesión
    _resetWebObservabilityState();
    const originalFetch = globalThis.fetch;
    vi.stubGlobal('fetch', undefined);
    expect(captureClientError(new Error('sin fetch'), { boundary: 'window-error' })).toBe(false);
    vi.stubGlobal('fetch', originalFetch);
    const countFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    for (let i = 0; i < 20; i++) {
      expect(captureClientError(new Error(`ok ${i}`), { boundary: 'window-error' }, { fetchFn: countFetch })).toBe(
        true,
      );
    }
    expect(countFetch).toHaveBeenCalledTimes(20);
  });
});
