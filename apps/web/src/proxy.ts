import { NextRequest, NextResponse } from "next/server";

interface DecodedJwt {
  role?: string;
  exp?: number;
  typ?: string;
}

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
 * Construye la política CSP y cabeceras HTTP de defensa para todas las respuestas
 * emitidas por proxy.ts (incluyendo Worker/SSR y redirecciones de rol).
 */
function buildContentSecurityPolicy(appEnv: string): string {
  const isLocal = appEnv === "local";
  const r2WildcardHost = "https://*.r2.cloudflarestorage.com";
  const apiOrigin = resolveConfiguredApiOrigin(appEnv);
  const localHttpSources = isLocal
    ? " http://localhost:3001 http://127.0.0.1:3001 http://localhost:9000 http://127.0.0.1:9000"
    : "";
  const localMediaSources = isLocal ? " http://localhost:9000 http://127.0.0.1:9000" : "";
  const localWsSources = isLocal ? " ws:" : "";
  const localScriptEval = isLocal ? " 'unsafe-eval'" : "";
  const imgSources = isLocal ? `'self' data: blob:${localMediaSources}` : "'self' data: blob:";
  const mediaSources = isLocal
    ? `'self' blob: ${r2WildcardHost}${localMediaSources}`
    : `'self' blob: ${r2WildcardHost}`;
  const connectSources = isLocal
    ? `'self' ${apiOrigin} ${r2WildcardHost}${localHttpSources}${localWsSources}`
    : `'self' ${apiOrigin} ${r2WildcardHost}`;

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

function withSecurityHeaders(response: NextResponse): NextResponse {
  const appEnv = process.env.NEXT_PUBLIC_APP_ENV || process.env.APP_ENV || "local";
  response.headers.set("Content-Security-Policy", buildContentSecurityPolicy(appEnv));
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "microphone=(self), camera=(), geolocation=()",
  );
  if (appEnv !== "local") {
    response.headers.set(
      "Strict-Transport-Security",
      "max-age=31536000; includeSubDomains",
    );
  }
  return response;
}

/**
 * Extracts payload fields from a JWT payload without cryptographic verification (Decision A45 & A75).
 * Only used for perimeter UI routing/redirection in proxy.ts; business authorization remains in NestJS.
 */
function decodeJwtPayload(token: string): DecodedJwt | null {
  try {
    const parts = token.split(".");
    const part1 = parts[1];
    if (!part1) return null;
    const base64 = part1.replace(/-/g, "+").replace(/_/g, "/");
    const jsonStr = Buffer.from(base64, "base64").toString("utf8");
    const parsed: unknown = JSON.parse(jsonStr);
    const rec = typeof parsed === "object" && parsed !== null ? parsed : {};
    const roleVal = Reflect.get(rec, "role");
    const expVal = Reflect.get(rec, "exp");
    const typVal = Reflect.get(rec, "typ");
    return {
      role: typeof roleVal === "string" ? roleVal : undefined,
      exp: typeof expVal === "number" ? expVal : undefined,
      typ: typeof typVal === "string" ? typVal : undefined,
    };
  } catch {
    return null;
  }
}

/**
 * Next.js 16 proxy convention (replacing legacy middleware.ts, Decision 81 & 85).
 * Rule G-B03: Runs in Node.js runtime and ONLY inspects cookie presence / decoded role to redirect.
 * It never authorizes business logic or validates JWT cryptographic signatures.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl;

  // Static assets and operational endpoints pass through directly
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/static") ||
    pathname.startsWith("/icons/") ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    /\.(?:ico|png|jpg|jpeg|svg|css|js|woff|woff2|ttf|eot|webp|avif|map|txt|webmanifest|json)$/i.test(
      pathname,
    )
  ) {
    return withSecurityHeaders(NextResponse.next());
  }

  // Session cookie detection: strictly with prefix convention (Decision 58, RF-2).
  // Staging y producción fijan COOKIE_PREFIX en wrangler.jsonc; el fallback local coincide con
  // .env.example (SEC-LOGOUT-01).
  const appEnv = process.env.NEXT_PUBLIC_APP_ENV || process.env.APP_ENV || "local";
  const defaultCookiePrefix =
    appEnv === "production"
      ? "upward_english_"
      : appEnv === "staging"
        ? "upward_english_stg_"
        : "upward_english_local_";
  const cookiePrefix =
    process.env.COOKIE_PREFIX ||
    process.env.NEXT_PUBLIC_COOKIE_PREFIX ||
    defaultCookiePrefix;
  const sessionCookie = request.cookies.get(`${cookiePrefix}access_token`);

  const jwt = sessionCookie ? decodeJwtPayload(sessionCookie.value) : null;
  const nowSec = Math.floor(Date.now() / 1000);
  const isExpired = Boolean(
    jwt && typeof jwt.exp === "number" && jwt.exp <= nowSec,
  );
  const logoutPending =
    request.cookies.get("upward_english_logout_pending")?.value === "1";
  const isSessionValid = Boolean(sessionCookie && !isExpired && !logoutPending);

  const isPublicAuthRoute =
    pathname.startsWith("/login") ||
    pathname.startsWith("/registro") ||
    pathname.startsWith("/recuperar") ||
    pathname.startsWith("/restablecer");

  const isPublicRoute =
    pathname === "/" ||
    pathname === "/terminos" ||
    pathname.startsWith("/terminos/") ||
    pathname === "/offline" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname.startsWith("/icons/") ||
    isPublicAuthRoute;

  // If unauthenticated and attempting private route, redirect to login with safe next parameter (RF-17)
  if (!isSessionValid && !isPublicRoute) {
    const loginUrl = new URL("/login", request.url);
    const search = request.nextUrl.search || "";
    const nextCandidate = `${pathname}${search}`;
    const hasControlChars = Array.from(nextCandidate).some((c) => {
      const code = c.charCodeAt(0);
      return code <= 31 || code === 127;
    });
    if (
      pathname.startsWith("/") &&
      !pathname.startsWith("//") &&
      !pathname.includes("\\") &&
      !hasControlChars &&
      !isPublicAuthRoute
    ) {
      loginUrl.searchParams.set("next", nextCandidate);
    }
    return withSecurityHeaders(NextResponse.redirect(loginUrl));
  }

  // If authenticated and visiting root or public auth routes, redirect to /inicio (H11)
  if (isSessionValid && (isPublicAuthRoute || pathname === "/")) {
    return withSecurityHeaders(NextResponse.redirect(new URL("/inicio", request.url)));
  }

  // Role segregation redirection (Decisions A45, A75, H9)
  if (isSessionValid && jwt) {
    const role = jwt.role;
    if (role === "student") {
      const isTeacherRoute =
        pathname === "/alumnos" ||
        pathname.startsWith("/alumnos/") ||
        pathname === "/actividades" ||
        pathname.startsWith("/actividades/") ||
        pathname === "/asignaciones" ||
        pathname.startsWith("/asignaciones/") ||
        pathname === "/revision" ||
        pathname.startsWith("/revision/") ||
        pathname === "/estadisticas" ||
        pathname.startsWith("/estadisticas/") ||
        pathname === "/grupos" ||
        pathname.startsWith("/grupos/") ||
        pathname === "/contenido-extra" ||
        pathname.startsWith("/contenido-extra/");
      if (isTeacherRoute) {
        return withSecurityHeaders(NextResponse.redirect(new URL("/inicio", request.url)));
      }
    } else if (role === "teacher") {
      const isStudentRoute =
        pathname === "/perfil" ||
        pathname.startsWith("/perfil/") ||
        pathname === "/progreso" ||
        pathname.startsWith("/progreso/") ||
        pathname === "/juegos" ||
        pathname.startsWith("/juegos/") ||
        pathname === "/feedback" ||
        pathname.startsWith("/feedback/") ||
        pathname === "/actividad" ||
        pathname.startsWith("/actividad/") ||
        pathname === "/extra" ||
        pathname.startsWith("/extra/");
      if (isStudentRoute) {
        return withSecurityHeaders(NextResponse.redirect(new URL("/inicio", request.url)));
      }
    }
  }

  return withSecurityHeaders(NextResponse.next());
}
