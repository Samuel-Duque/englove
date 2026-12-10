import { getSharedSession } from './auth-session';
import { USER_SEGMENT_KEY } from './user-segment';

export const SENTRY_CLIENT_OPTIONS = {
  sendDefaultPii: false,
} as const;

const MAX_EVENTS_PER_SESSION = 20;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const QUERY_RE = /\?[^\s#]+/g;

let sentEventCount = 0;

export function _resetWebObservabilityState(): void {
  sentEventCount = 0;
}

export interface ParsedWebSentryDsn {
  endpoint: string;
  publicKey: string;
  projectId: string;
}

export function parseWebSentryDsn(dsn: string | undefined): ParsedWebSentryDsn | null {
  if (!dsn || dsn.trim() === '') return null;
  try {
    const parsed = new URL(dsn.trim());
    if ((parsed.protocol !== 'https:' && parsed.protocol !== 'http:') || !parsed.username) {
      return null;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    const projectId = segments.pop();
    if (!projectId) return null;
    const prefix = segments.length > 0 ? `/${segments.join('/')}` : '';
    return {
      endpoint: `${parsed.origin}${prefix}/api/${projectId}/envelope/`,
      publicKey: parsed.username,
      projectId,
    };
  } catch {
    return null;
  }
}

export function sanitizeWebObservabilityText(raw: string): string {
  return raw
    .replace(QUERY_RE, '?[redacted]')
    .replace(EMAIL_RE, '[email-redacted]')
    .replace(JWT_RE, '[jwt-redacted]')
    .replace(BEARER_RE, 'Bearer [redacted]')
    .slice(0, 512);
}

function resolveClientRoleTag(explicitRole?: string): string {
  if (explicitRole) return explicitRole;
  const sessionRole = getSharedSession()?.user?.role;
  if (sessionRole) return sessionRole;
  if (typeof window !== 'undefined') {
    try {
      const seg = window.localStorage?.getItem(USER_SEGMENT_KEY);
      if (seg === 'teacher') return 'teacher';
      if (seg === 'kids' || seg === 'teens') return 'student';
    } catch {
      // Ignore storage access restrictions
    }
  }
  return 'anonymous';
}

function createEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32, '0').slice(0, 32);
}

export interface ClientErrorContext {
  boundary: 'error-boundary' | 'global-error' | 'window-error' | 'unhandled-rejection';
  role?: string;
  digest?: string;
}

export function captureClientError(
  error: unknown,
  context: ClientErrorContext,
  options?: { fetchFn?: typeof globalThis.fetch },
): boolean {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() ?? '';
  const parsed = parseWebSentryDsn(dsn);
  if (!parsed || sentEventCount >= MAX_EVENTS_PER_SESSION) {
    return false;
  }

  sentEventCount += 1;
  const release = process.env.NEXT_PUBLIC_APP_VERSION?.trim() || '0.1.0';
  const environment = process.env.NEXT_PUBLIC_APP_ENV?.trim() || 'local';
  const role = resolveClientRoleTag(context.role);

  const errorType =
    error instanceof Error ? error.name || 'Error' : typeof error;
  const rawMessage =
    error instanceof Error ? error.message || error.name : String(error ?? 'Unknown error');
  const message = sanitizeWebObservabilityText(rawMessage);
  const pathname =
    typeof window !== 'undefined' && window.location?.pathname
      ? sanitizeWebObservabilityText(window.location.pathname)
      : '/';

  const eventId = createEventId();
  const sentAt = new Date().toISOString();
  const envelopeHeader = JSON.stringify({
    event_id: eventId,
    sent_at: sentAt,
    dsn,
    sdk: { name: 'upward-english.web.observability', version: release },
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const body = JSON.stringify({
    event_id: eventId,
    timestamp: sentAt,
    platform: 'javascript',
    level: 'error',
    release,
    environment,
    send_default_pii: SENTRY_CLIENT_OPTIONS.sendDefaultPii,
    tags: {
      runtime: 'web',
      role,
      boundary: context.boundary,
      pathname,
    },
    extra: context.digest ? { digest: sanitizeWebObservabilityText(context.digest) } : undefined,
    exception: {
      values: [
        {
          type: sanitizeWebObservabilityText(errorType),
          value: message,
        },
      ],
    },
  });

  const envelope = `${envelopeHeader}\n${itemHeader}\n${body}\n`;
  const fetchFn = options?.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return false;
  }

  void Promise.resolve(
    fetchFn(parsed.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=upward-english-web/1.0`,
      },
      body: envelope,
      keepalive: true,
    }),
  ).catch(() => {
    // Observability failures must never break user flows
  });

  return true;
}
