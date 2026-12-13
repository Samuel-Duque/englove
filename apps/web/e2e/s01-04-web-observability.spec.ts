import http from 'node:http';
import { test, expect } from '@playwright/test';
import { buildContentSecurityPolicy } from '../src/lib/csp';
import { parseWebSentryDsn } from '../src/lib/observability-dsn';

interface ReceivedEnvelope {
  method: string | undefined;
  url: string | undefined;
  contentType: string | undefined;
  sentryAuth: string | undefined;
  body: string;
}

function startLocalEnvelopeReceiver(): Promise<{
  server: http.Server;
  port: number;
  envelopes: ReceivedEnvelope[];
  close: () => Promise<void>;
}> {
  const envelopes: ReceivedEnvelope[] = [];
  const server = http.createServer((req, res) => {
    const origin = req.headers.origin ?? '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Sentry-Auth');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += String(chunk);
    });
    req.on('end', () => {
      envelopes.push({
        method: req.method,
        url: req.url,
        contentType: req.headers['content-type'],
        sentryAuth: typeof req.headers['x-sentry-auth'] === 'string' ? req.headers['x-sentry-auth'] : undefined,
        body,
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'local-test-ok' }));
    });
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      resolve({
        server,
        port,
        envelopes,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function buildCspForEnv(appEnv: string, dsn: string | undefined): string {
  const prevPublicDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  const prevDsn = process.env.SENTRY_DSN;
  const prevApiUrl = process.env.API_URL;
  try {
    delete process.env.SENTRY_DSN;
    if (dsn === undefined) delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    else process.env.NEXT_PUBLIC_SENTRY_DSN = dsn;

    if (appEnv === 'staging') process.env.API_URL = 'https://api-staging.upwardenglish.app';
    else if (appEnv === 'production') process.env.API_URL = 'https://api.upwardenglish.app';
    else process.env.API_URL = 'http://localhost:3001';

    return buildContentSecurityPolicy(appEnv);
  } finally {
    if (prevPublicDsn === undefined) delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    else process.env.NEXT_PUBLIC_SENTRY_DSN = prevPublicDsn;
    if (prevDsn === undefined) delete process.env.SENTRY_DSN;
    else process.env.SENTRY_DSN = prevDsn;
    if (prevApiUrl === undefined) delete process.env.API_URL;
    else process.env.API_URL = prevApiUrl;
  }
}

test.describe('S01-04 / ENG-131: Observabilidad web y política CSP en Chromium', () => {
  test('1. /login sin DSN no envía sobres de error y conserva interactividad ante errores no controlados', async ({
    page,
  }) => {
    const envelopeRequests: string[] = [];
    page.on('request', (req) => {
      if (req.url().includes('/envelope/')) {
        envelopeRequests.push(req.url());
      }
    });

    await page.route('**/api/v1/auth/refresh', (route) =>
      route.fulfill({ status: 401, json: { code: 'AUTH_UNAUTHORIZED' } }),
    );

    const response = await page.goto('/login');
    expect(response).not.toBeNull();
    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("connect-src 'self'");

    const observedPageErrors: string[] = [];
    page.on('pageerror', (err) => {
      observedPageErrors.push(err.message);
    });

    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('Error sintético sin DSN para kid@colegio.edu');
      }, 0);
      void Promise.reject(new Error('Rechazo sintético sin DSN'));
    });

    await expect.poll(() => observedPageErrors.length, { timeout: 5_000 }).toBeGreaterThanOrEqual(2);
    expect(envelopeRequests).toEqual([]);
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
  });

  test('2. CSP permite POST de observabilidad al origen exacto del DSN y bloquea orígenes no autorizados', async ({
    page,
  }) => {
    const receiver = await startLocalEnvelopeReceiver();
    const localDsn = `http://localkey@127.0.0.1:${receiver.port}/42`;
    const parsedLocal = parseWebSentryDsn(localDsn, { appEnv: 'local' });
    expect(parsedLocal).not.toBeNull();

    const localCsp = buildCspForEnv('local', localDsn);
    const stagingValidDsn = 'https://stgkey@sentry.example.invalid/42';
    const stagingValidCsp = buildCspForEnv('staging', stagingValidDsn);
    const stagingHttpBlockedCsp = buildCspForEnv('staging', localDsn);

    const pageServer = http.createServer((req, res) => {
      const csp =
        req.url === '/staging-valid'
          ? stagingValidCsp
          : req.url === '/staging-http-blocked'
            ? stagingHttpBlockedCsp
            : localCsp;
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': csp,
      });
      res.end('<!doctype html><html lang="es"><body><h1>S01-04 CSP Probe</h1></body></html>');
    });

    await new Promise<void>((resolve) => pageServer.listen(0, '127.0.0.1', () => resolve()));
    const pageAddr = pageServer.address();
    const pagePort = typeof pageAddr === 'object' && pageAddr !== null ? pageAddr.port : 0;

    try {
      // A) Entorno local: receptor HTTP loopback permitido y origen ajeno bloqueado
      await page.goto(`http://127.0.0.1:${pagePort}/local`);
      const localResult = await page.evaluate(
        async ({ endpoint, publicKey, dsn }) => {
          const violations: Array<{ directive: string; blockedURI: string }> = [];
          const listener = (ev: SecurityPolicyViolationEvent) => {
            violations.push({
              directive: ev.effectiveDirective || ev.violatedDirective,
              blockedURI: ev.blockedURI,
            });
          };
          window.addEventListener('securitypolicyviolation', listener);

          const envelope = [
            JSON.stringify({ event_id: 'a'.repeat(32), sent_at: new Date().toISOString(), dsn }),
            JSON.stringify({ type: 'event' }),
            JSON.stringify({
              event_id: 'a'.repeat(32),
              level: 'error',
              release: '0.1.0',
              environment: 'local',
              send_default_pii: false,
              tags: { runtime: 'web', role: 'student', boundary: 'window-error', pathname: '/login' },
            }),
          ].join('\n');

          const allowedResp = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-sentry-envelope',
              'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${publicKey}, sentry_client=upward-english-web/1.0`,
            },
            body: envelope,
          });

          let unauthorizedBlocked = false;
          try {
            await fetch('https://unauthorized.example.invalid/api/42/envelope/', {
              method: 'POST',
              body: envelope,
            });
          } catch {
            unauthorizedBlocked = true;
          }

          await new Promise((r) => setTimeout(r, 150));
          window.removeEventListener('securitypolicyviolation', listener);
          return { allowedStatus: allowedResp.status, unauthorizedBlocked, violations };
        },
        {
          endpoint: parsedLocal!.endpoint,
          publicKey: parsedLocal!.publicKey,
          dsn: localDsn,
        },
      );

      expect(localResult.allowedStatus).toBe(200);
      expect(localResult.unauthorizedBlocked).toBe(true);
      expect(receiver.envelopes).toHaveLength(1);
      expect(receiver.envelopes[0]?.method).toBe('POST');
      expect(receiver.envelopes[0]?.url).toBe('/api/42/envelope/');
      expect(receiver.envelopes[0]?.contentType).toContain('application/x-sentry-envelope');
      expect(receiver.envelopes[0]?.sentryAuth).toContain('sentry_key=localkey');
      expect(receiver.envelopes[0]?.body).toContain('"send_default_pii":false');
      expect(
        localResult.violations.some((v) => v.blockedURI.includes(`127.0.0.1:${receiver.port}`)),
      ).toBe(false);
      expect(
        localResult.violations.some(
          (v) =>
            v.directive === 'connect-src' &&
            v.blockedURI.includes('unauthorized.example.invalid'),
        ),
      ).toBe(true);

      // B) Entorno staging con DSN HTTPS válido: permite el origen configurado y bloquea otros
      let interceptedStagingPost = 0;
      await page.route('https://sentry.example.invalid/api/42/envelope/', async (route) => {
        interceptedStagingPost += 1;
        await route.fulfill({
          status: 200,
          headers: {
            'Access-Control-Allow-Origin': `http://127.0.0.1:${pagePort}`,
            'Access-Control-Allow-Headers': 'Content-Type, X-Sentry-Auth',
            'Access-Control-Allow-Methods': 'POST, OPTIONS',
          },
          body: '{"id":"stg-ok"}',
        });
      });

      await page.goto(`http://127.0.0.1:${pagePort}/staging-valid`);
      const stagingResult = await page.evaluate(async () => {
        const violations: Array<{ directive: string; blockedURI: string }> = [];
        const listener = (ev: SecurityPolicyViolationEvent) => {
          violations.push({
            directive: ev.effectiveDirective || ev.violatedDirective,
            blockedURI: ev.blockedURI,
          });
        };
        window.addEventListener('securitypolicyviolation', listener);

        const okRes = await fetch('https://sentry.example.invalid/api/42/envelope/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-sentry-envelope',
            'X-Sentry-Auth': 'Sentry sentry_version=7, sentry_key=stgkey, sentry_client=upward-english-web/1.0',
          },
          body: '{"type":"event"}\n',
        });

        let evilBlocked = false;
        try {
          await fetch('https://evil.example.invalid/api/42/envelope/', { method: 'POST', body: '{}' });
        } catch {
          evilBlocked = true;
        }

        await new Promise((r) => setTimeout(r, 150));
        window.removeEventListener('securitypolicyviolation', listener);
        return { okStatus: okRes.status, evilBlocked, violations };
      });

      expect(stagingResult.okStatus).toBe(200);
      expect(interceptedStagingPost).toBeGreaterThanOrEqual(1);
      expect(stagingResult.evilBlocked).toBe(true);
      expect(
        stagingResult.violations.some((v) => v.blockedURI.includes('sentry.example.invalid')),
      ).toBe(false);
      expect(
        stagingResult.violations.some(
          (v) => v.directive === 'connect-src' && v.blockedURI.includes('evil.example.invalid'),
        ),
      ).toBe(true);

      // C) Entorno staging con DSN HTTP loopback: CSP lo rechaza y el receptor local no recibe nada nuevo
      const countBeforeBlocked = receiver.envelopes.length;
      await page.goto(`http://127.0.0.1:${pagePort}/staging-http-blocked`);
      const blockedHttpResult = await page.evaluate(async (endpoint) => {
        const violations: Array<{ directive: string; blockedURI: string }> = [];
        const listener = (ev: SecurityPolicyViolationEvent) => {
          violations.push({
            directive: ev.effectiveDirective || ev.violatedDirective,
            blockedURI: ev.blockedURI,
          });
        };
        window.addEventListener('securitypolicyviolation', listener);

        let blocked = false;
        try {
          await fetch(endpoint, { method: 'POST', body: '{}' });
        } catch {
          blocked = true;
        }
        await new Promise((r) => setTimeout(r, 150));
        window.removeEventListener('securitypolicyviolation', listener);
        return { blocked, violations };
      }, parsedLocal!.endpoint);

      expect(blockedHttpResult.blocked).toBe(true);
      expect(receiver.envelopes.length).toBe(countBeforeBlocked);
      expect(
        blockedHttpResult.violations.some(
          (v) =>
            v.directive === 'connect-src' && v.blockedURI.includes(`127.0.0.1:${receiver.port}`),
        ),
      ).toBe(true);
    } finally {
      await new Promise<void>((resolve) => pageServer.close(() => resolve()));
      await receiver.close();
    }
  });
});
