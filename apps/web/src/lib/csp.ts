import { resolveConfiguredObservabilityOrigin } from "./observability-dsn";
import { R2_MEDIA_HOST } from "./speaking-example-audio";

function resolveConfiguredApiOrigin(appEnv: string): string {
  const configured = process.env.API_URL || process.env.NEXT_PUBLIC_API_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // Fallback por entorno si la URL configurada no es válida
    }
  }
  if (appEnv === "production") return "https://api.upwardenglish.app";
  if (appEnv === "staging") return "https://api-staging.upwardenglish.app";
  return "http://localhost:3001";
}

/**
 * Construye la política CSP para todas las respuestas emitidas por proxy.ts
 * (incluyendo Worker/SSR y redirecciones de rol).
 * Permite en `connect-src` únicamente el propio origen, la API configurada,
 * Cloudflare R2 y, cuando existe un DSN válido de observabilidad, su origen exacto.
 */
export function buildContentSecurityPolicy(appEnv: string): string {
  const isLocal = appEnv === "local";
  const r2WildcardHost = `https://*.${R2_MEDIA_HOST}`;
  const apiOrigin = resolveConfiguredApiOrigin(appEnv);
  const observabilityOrigin = resolveConfiguredObservabilityOrigin(appEnv);
  const localHttpSources = isLocal
    ? [
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:9000",
        "http://127.0.0.1:9000",
      ]
    : [];
  const localMediaSources = isLocal ? " http://localhost:9000 http://127.0.0.1:9000" : "";
  const localWsSources = isLocal ? ["ws:"] : [];
  const localScriptEval = isLocal ? " 'unsafe-eval'" : "";
  const imgSources = isLocal
    ? `'self' data: blob: ${r2WildcardHost}${localMediaSources}`
    : `'self' data: blob: ${r2WildcardHost}`;
  const mediaSources = isLocal
    ? `'self' blob: ${r2WildcardHost}${localMediaSources}`
    : `'self' blob: ${r2WildcardHost}`;
  const connectSources = Array.from(
    new Set([
      "'self'",
      apiOrigin,
      r2WildcardHost,
      ...(observabilityOrigin ? [observabilityOrigin] : []),
      ...localHttpSources,
      ...localWsSources,
    ]),
  ).join(" ");

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${localScriptEval}`,
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    `img-src ${imgSources}`,
    `media-src ${mediaSources}`,
    `connect-src ${connectSources}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
