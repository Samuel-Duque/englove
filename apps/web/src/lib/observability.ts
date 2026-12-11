import { getSharedSession } from './auth-session';
import {
  parseWebSentryDsn,
  resolveObservabilityAppEnv,
  type ParsedWebSentryDsn,
} from './observability-dsn';
import { USER_SEGMENT_KEY } from './user-segment';

export { parseWebSentryDsn, type ParsedWebSentryDsn };

export const SENTRY_CLIENT_OPTIONS = {
  sendDefaultPii: false,
} as const;

const MAX_EVENTS_PER_SESSION = 20;
const APP_VERSION_CORE_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}(?=$|[-+])/;
const APP_ENVIRONMENTS = ['local', 'staging', 'production'];
const ERROR_BOUNDARIES = ['error-boundary', 'global-error', 'window-error', 'unhandled-rejection'] as const;
const ERROR_TYPES = [
  [TypeError, 'TypeError'],
  [RangeError, 'RangeError'],
  [ReferenceError, 'ReferenceError'],
  [SyntaxError, 'SyntaxError'],
  [URIError, 'URIError'],
  [Error, 'Error'],
] as const;

// Solo se envían rutas conocidas. Los segmentos variables quedan en su plantilla.
const STATIC_PATHS = new Set([
  '/', '/login', '/registro', '/recuperar', '/recuperar-contrasena', '/terminos', '/offline',
  '/inicio', '/progreso', '/perfil', '/feedback', '/extra', '/juegos',
  '/actividades', '/actividades/nueva', '/alumnos', '/alumnos/bloqueados', '/alumnos/solicitudes',
  '/asignaciones', '/asignaciones/nueva', '/contenido-extra', '/contenidos', '/contenidos/onboarding',
  '/estadisticas', '/grupos', '/revision',
]);
const DYNAMIC_PATHS = new Map([
  ['/actividad', '/actividad/[attemptId]'],
  ['/actividades', '/actividades/[id]'],
  ['/alumnos', '/alumnos/[id]'],
  ['/asignaciones', '/asignaciones/[id]'],
  ['/estadisticas/estudiantes', '/estadisticas/estudiantes/[id]'],
  ['/grupos', '/grupos/[id]'],
  ['/juegos', '/juegos/[activityId]'],
  ['/restablecer', '/restablecer/[token]'],
]);

let sentEventCount = 0;

export function _resetWebObservabilityState(): void {
  sentEventCount = 0;
}

function resolvePathnameTag(): string {
  const pathname = typeof window === 'undefined' ? '' : window.location?.pathname ?? '';
  const normalized = pathname === '/' ? pathname : pathname.replace(/\/$/, '');
  if (STATIC_PATHS.has(normalized)) return normalized;
  const parent = normalized.slice(0, normalized.lastIndexOf('/'));
  return DYNAMIC_PATHS.get(parent) ?? '/[unknown]';
}

function resolveErrorType(error: unknown): string {
  try {
    for (const [ErrorClass, type] of ERROR_TYPES) {
      if (error instanceof ErrorClass) return type;
    }
  } catch {
    // Un valor rechazado puede fallar incluso al consultar su prototipo.
  }
  return 'NonErrorThrown';
}

function resolveClientRoleTag(explicitRole?: string): string {
  if (explicitRole === 'teacher' || explicitRole === 'student' || explicitRole === 'anonymous') {
    return explicitRole;
  }
  const sessionRole = getSharedSession()?.user?.role;
  if (sessionRole === 'teacher' || sessionRole === 'student') return sessionRole;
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
  boundary: (typeof ERROR_BOUNDARIES)[number];
  role?: string;
  /** Entrada de compatibilidad con las fronteras de error. No se incluye en el evento. */
  digest?: string;
}

export function captureClientError(
  error: unknown,
  context: ClientErrorContext,
  options?: { fetchFn?: typeof globalThis.fetch },
): boolean {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() ?? '';
  const appEnv = resolveObservabilityAppEnv();
  const parsed = parseWebSentryDsn(dsn, { appEnv });
  if (!parsed || sentEventCount >= MAX_EVENTS_PER_SESSION) {
    return false;
  }

  const fetchFn = options?.fetchFn ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    return false;
  }

  const appVersion = process.env.NEXT_PUBLIC_APP_VERSION?.trim() ?? '';
  const release = APP_VERSION_CORE_RE.exec(appVersion)?.[0] ?? '0.1.0';
  const environment = APP_ENVIRONMENTS.includes(appEnv) ? appEnv : 'unknown';
  const role = resolveClientRoleTag(context.role);
  const boundary = ERROR_BOUNDARIES.includes(context.boundary) ? context.boundary : 'unknown';
  const errorType = resolveErrorType(error);
  const pathname = resolvePathnameTag();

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
      boundary,
      pathname,
    },
    exception: {
      values: [
        {
          type: errorType,
          value: `${boundary} at ${pathname}`,
        },
      ],
    },
  });

  const envelope = `${envelopeHeader}\n${itemHeader}\n${body}\n`;

  try {
    const requestPromise = fetchFn(parsed.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${parsed.publicKey}, sentry_client=upward-english-web/1.0`,
      },
      body: envelope,
      keepalive: true,
    });
    sentEventCount += 1;
    void Promise.resolve(requestPromise).catch(() => {
      // Observability failures must never break user flows
    });
    return true;
  } catch {
    return false;
  }
}
