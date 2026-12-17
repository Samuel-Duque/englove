export interface ParsedSentryDsn {
  endpoint: string;
  publicKey: string;
  projectId: string;
}

const SENSITIVE_KEY_RE =
  /password|secret|token|cookie|authorization|otp|email|answers|payload|birth|guardian|phone|code_verifier|oauth_state|nonce|provider_account_id|uploadUrl|imageUrl|upload_url|image_url/i;
const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const QUERY_RE = /\?[^\s#]+/g;

export function parseSentryDsn(dsn: string | undefined): ParsedSentryDsn | null {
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

export function sanitizeObservabilityText(raw: string): string {
  return raw
    .replace(QUERY_RE, '?[redacted]')
    .replace(EMAIL_RE, '[email-redacted]')
    .replace(JWT_RE, '[jwt-redacted]')
    .replace(BEARER_RE, 'Bearer [redacted]')
    .slice(0, 512);
}

export function sanitizeObservabilityRecord(
  input: Record<string, unknown>,
  depth = 0,
): Record<string, unknown> {
  if (depth > 3) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      continue;
    }
    if (typeof value === 'string') {
      out[key] = sanitizeObservabilityText(value);
    } else if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
      out[key] = value;
    } else if (Array.isArray(value)) {
      out[key] = value.slice(0, 10).map((item) =>
        typeof item === 'string'
          ? sanitizeObservabilityText(item)
          : typeof item === 'number' || typeof item === 'boolean'
            ? item
            : '[redacted]',
      );
    } else if (typeof value === 'object' && value !== null) {
      const nested: Record<string, unknown> = {};
      for (const [nk, nv] of Object.entries(value)) {
        nested[nk] = nv;
      }
      out[key] = sanitizeObservabilityRecord(nested, depth + 1);
    }
  }
  return out;
}

export interface SentryEventPayload {
  eventId: string;
  dsn: string;
  level: 'error' | 'warning' | 'info';
  release: string;
  environment: string;
  message: string;
  errorType?: string;
  tags: Record<string, string>;
  extra?: Record<string, unknown>;
  sendDefaultPii: false;
}

export function buildSentryEnvelope(event: SentryEventPayload): string {
  const sentAt = new Date().toISOString();
  const envelopeHeader = JSON.stringify({
    event_id: event.eventId,
    sent_at: sentAt,
    dsn: event.dsn,
    sdk: { name: 'upward-english.observability', version: event.release },
  });
  const itemHeader = JSON.stringify({ type: 'event' });
  const body = JSON.stringify({
    event_id: event.eventId,
    timestamp: sentAt,
    platform: 'node',
    level: event.level,
    release: event.release,
    environment: event.environment,
    send_default_pii: event.sendDefaultPii,
    tags: event.tags,
    extra: event.extra ? sanitizeObservabilityRecord(event.extra) : undefined,
    message: { formatted: sanitizeObservabilityText(event.message) },
    exception: event.errorType
      ? {
          values: [
            {
              type: sanitizeObservabilityText(event.errorType),
              value: sanitizeObservabilityText(event.message),
            },
          ],
        }
      : undefined,
  });

  return `${envelopeHeader}\n${itemHeader}\n${body}\n`;
}

export async function sendSentryEnvelope(
  dsn: string | undefined,
  event: SentryEventPayload,
  fetchFn: typeof globalThis.fetch = globalThis.fetch,
): Promise<boolean> {
  const parsed = parseSentryDsn(dsn);
  if (!parsed || typeof fetchFn !== 'function') {
    return false;
  }

  try {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3000) : null;
    try {
      const response = await fetchFn(parsed.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-sentry-envelope',
          'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=upward-english/1.0`,
        },
        body: buildSentryEnvelope(event),
        signal: controller?.signal,
      });
      return response.ok;
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
