export interface ParsedWebSentryDsn {
  origin: string;
  endpoint: string;
  publicKey: string;
  projectId: string;
}

const NUMERIC_PROJECT_ID_RE = /^\d+$/;

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return normalized === 'localhost' || normalized === '127.0.0.1' || normalized === '[::1]' || normalized === '::1';
}

export function resolveObservabilityAppEnv(explicitAppEnv?: string): string {
  const candidate =
    explicitAppEnv?.trim() ||
    process.env.NEXT_PUBLIC_APP_ENV?.trim() ||
    process.env.APP_ENV?.trim() ||
    'local';
  return candidate;
}

/**
 * Parsea y valida un DSN público de Sentry/GlitchTip para el cliente web y la CSP.
 * - Fuera de `local` solo acepta `https:`.
 * - En `local` acepta `https:` o `http:` exclusivamente en loopback para receptores de prueba.
 * - Rechaza contraseñas, query strings, fragmentos o `projectId` no numérico.
 */
export function parseWebSentryDsn(
  dsn: string | undefined,
  options?: { appEnv?: string },
): ParsedWebSentryDsn | null {
  if (!dsn || dsn.trim() === '') return null;
  try {
    const parsed = new URL(dsn.trim());
    if (!parsed.username || parsed.password !== '' || parsed.search !== '' || parsed.hash !== '') {
      return null;
    }

    const appEnv = resolveObservabilityAppEnv(options?.appEnv);
    if (parsed.protocol === 'http:') {
      if (appEnv !== 'local' || !isLoopbackHostname(parsed.hostname)) {
        return null;
      }
    } else if (parsed.protocol !== 'https:') {
      return null;
    }

    const segments = parsed.pathname.split('/').filter(Boolean);
    const projectId = segments.pop();
    if (!projectId || !NUMERIC_PROJECT_ID_RE.test(projectId)) {
      return null;
    }

    const prefix = segments.length > 0 ? `/${segments.join('/')}` : '';
    return {
      origin: parsed.origin,
      endpoint: `${parsed.origin}${prefix}/api/${projectId}/envelope/`,
      publicKey: parsed.username,
      projectId,
    };
  } catch {
    return null;
  }
}

export function resolveConfiguredObservabilityOrigin(
  appEnv: string,
  dsn: string | undefined = process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN,
): string | null {
  const parsed = parseWebSentryDsn(dsn, { appEnv });
  return parsed ? parsed.origin : null;
}
