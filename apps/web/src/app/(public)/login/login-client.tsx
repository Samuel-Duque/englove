"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  getAuthErrorMessage,
  getOAuthErrorMessage,
} from "../../../lib/auth-errors";
import {
  setSharedSession,
  requestSharedRefresh,
  clearSharedProfile,
  isLogoutPending,
} from "../../../lib/auth-session";
import {
  expireSessionHintCookies,
  reconcilePendingLogout,
} from "../../../lib/auth-hygiene";
import { clearSharedFeatureFlags } from "../../../lib/feature-flags-client";
import { getQueryClient } from "../../../lib/query-client";
import type { SessionView } from "@upward-english/shared";
import { AuthAlert, AuthHeading, AuthLoading, AuthPage } from "../auth-page";
import styles from "../auth-page.module.css";

export function resolveClientCookiePrefix(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.NEXT_PUBLIC_COOKIE_PREFIX?.trim();
  if (configured) return configured;
  const appEnv = env.NEXT_PUBLIC_APP_ENV || env.APP_ENV || "local";
  if (appEnv === "production") return "upward_english_";
  if (appEnv === "staging") return "upward_english_stg_";
  return "upward_english_local_";
}

function isSafeNextDestination(next: string | null | undefined): boolean {
  if (
    !next ||
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\")
  ) {
    return false;
  }
  const hasControlChars = Array.from(next).some((c) => {
    const code = c.charCodeAt(0);
    return code <= 31 || code === 127;
  });
  if (hasControlChars) {
    return false;
  }
  const isPublicAuthRoute =
    next.startsWith("/login") ||
    next.startsWith("/registro") ||
    next.startsWith("/recuperar-contrasena") ||
    next.startsWith("/restablecer");
  return !isPublicAuthRoute;
}

export function buildGoogleOAuthStartUrl(
  apiUrl: string,
  nextParam?: string | null,
): string {
  const base = `${apiUrl.replace(/\/+$/, "")}/api/v1/auth/google`;
  if (nextParam && isSafeNextDestination(nextParam)) {
    return `${base}?next=${encodeURIComponent(nextParam)}`;
  }
  return base;
}

export interface DemoAccount {
  label: string;
  email: string;
  password: string;
}

export function LoginClient({
  demoAccounts,
  googleOAuthEnabled = false,
}: {
  demoAccounts: readonly DemoAccount[];
  googleOAuthEnabled?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams?.get("next");
  const oauthErrorParam = searchParams?.get("oauthError");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    getOAuthErrorMessage(oauthErrorParam),
  );
  const [isRedirectingGoogle, setIsRedirectingGoogle] = useState(false);
  const hadOAuthErrorRef = useRef(Boolean(oauthErrorParam));

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

  useEffect(() => {
    if (!oauthErrorParam) {
      return;
    }
    hadOAuthErrorRef.current = true;
    const resolved = getOAuthErrorMessage(oauthErrorParam);
    if (resolved) {
      setErrorMessage(resolved);
    }
    const cleanUrl =
      nextParam && isSafeNextDestination(nextParam)
        ? `/login?next=${encodeURIComponent(nextParam)}`
        : "/login";
    router.replace(cleanUrl, { scroll: false });
  }, [oauthErrorParam, nextParam, router]);

  // Silent refresh check on load via useQuery (RF-17, §7, H12, QA-04)
  const { isLoading: isCheckingSession } = useQuery({
    queryKey: ["auth", "silent-refresh", nextParam],
    queryFn: async () => {
      if (isLogoutPending()) {
        const confirmed = await reconcilePendingLogout();
        setErrorMessage(
          confirmed
            ? null
            : "No se pudo confirmar el cierre de sesión. Reintenta cuando haya conexión; la cuenta anterior permanece bloqueada en este dispositivo.",
        );
        return false;
      }
      if (oauthErrorParam || hadOAuthErrorRef.current) {
        return false;
      }
      // Only attempt silent refresh if there is an active session hint (QA-02, P0-02)
      const activeHintCookie = `${resolveClientCookiePrefix()}session_hint`;
      let hasStaleHint = false;
      const hasSessionHint =
        typeof window !== "undefined" &&
        document.cookie.split(";").some((c) => {
          const [key, val] = c.split("=").map((s) => s.trim());
          if (!key || val !== "1") return false;
          if (key === activeHintCookie || key === "session_hint") {
            return true;
          }
          if (key.endsWith("_session_hint") || key.includes("session_hint")) {
            hasStaleHint = true;
          }
          return false;
        });

      if (hasStaleHint && !hasSessionHint) {
        expireSessionHintCookies();
      }

      if (!hasSessionHint) {
        return false;
      }

      try {
        const refreshed = await requestSharedRefresh();
        if (refreshed) {
          const destination =
            nextParam && isSafeNextDestination(nextParam)
              ? nextParam
              : "/inicio";
          router.replace(destination);
          return true;
        }
        expireSessionHintCookies();
      } catch {
        expireSessionHintCookies();
      }

      return false;
    },
    staleTime: Infinity,
    refetchInterval: () => (isLogoutPending() ? 10000 : false),
    refetchOnWindowFocus: true,
    retry: false,
  });

  const loginMutation = useMutation({
    mutationFn: async ({
      emailVal,
      passwordVal,
    }: {
      emailVal: string;
      passwordVal: string;
    }) => {
      if (isLogoutPending() && !(await reconcilePendingLogout())) {
        throw new Error(
          "No se pudo confirmar el cierre de la sesión anterior. Reintenta cuando haya conexión.",
        );
      }
      const res = await fetch(`${apiUrl}/api/v1/auth/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: window.location.origin,
        },
        body: JSON.stringify({ email: emailVal, password: passwordVal }),
        credentials: "include",
      }).catch(() => {
        throw new Error("No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.");
      });

      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const code =
          data &&
          typeof data === "object" &&
          "code" in data &&
          typeof data.code === "string"
            ? data.code
            : undefined;
        throw new Error(getAuthErrorMessage(code));
      }

      const session: SessionView = await res.json();
      return session;
    },
    onSuccess: async (data) => {
      await setSharedSession(data);
      clearSharedProfile();
      clearSharedFeatureFlags();

      // Reset query cache to avoid showing stale data from previous user
      getQueryClient().clear();

      // Redirection
      const destination =
        nextParam && isSafeNextDestination(nextParam) ? nextParam : "/inicio";
      router.push(destination);
    },
    onError: (err: Error) => {
      setErrorMessage(
        err.message ||
          "Ocurrió un error inesperado. Intenta de nuevo más tarde",
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginMutation.isPending || isRedirectingGoogle) return;
    setErrorMessage(null);
    loginMutation.mutate({ emailVal: email, passwordVal: password });
  };

  const handleGoogleLogin = async () => {
    if (loginMutation.isPending || isRedirectingGoogle) return;
    setErrorMessage(null);
    setIsRedirectingGoogle(true);

    if (isLogoutPending()) {
      const confirmed = await reconcilePendingLogout();
      if (!confirmed) {
        setIsRedirectingGoogle(false);
        setErrorMessage(
          "No se pudo confirmar el cierre de la sesión anterior. Reintenta cuando haya conexión.",
        );
        return;
      }
    }

    window.location.assign(buildGoogleOAuthStartUrl(apiUrl, nextParam));
  };

  if (isCheckingSession) {
    return <AuthLoading message="Comprobando tu sesión…" />;
  }

  return (
    <AuthPage variant="login">
      <AuthHeading
        title="Inicia sesión"
        description="Aprende inglés jugando con tu profesora y compañeros."
      />

      {errorMessage && <AuthAlert message={errorMessage} />}

      <form onSubmit={handleSubmit} className={styles.form} data-testid="auth-login-form">
        <div>
          <label htmlFor="email-input" className={styles.label}>Correo electrónico</label>
          <input
            id="email-input"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={styles.input}
            placeholder="tu-correo@ejemplo.com"
          />
        </div>

        <div>
          <label htmlFor="password-input" className={styles.label}>Contraseña</label>
          <input
            id="password-input"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={styles.input}
            placeholder="••••••••"
          />
        </div>

        <Link href="/recuperar-contrasena" className={`${styles.link} ${styles.recovery}`}>
          ¿Olvidaste tu contraseña?
        </Link>

        <button
          type="submit"
          disabled={loginMutation.isPending || isRedirectingGoogle}
          aria-busy={loginMutation.isPending}
          className={styles.primary}
        >
          {loginMutation.isPending ? "Entrando…" : "Entrar"}
        </button>
      </form>

      {googleOAuthEnabled && (
        <>
          <div className={styles.divider} role="separator" aria-label="o">
            <span>o</span>
          </div>

          <button
            type="button"
            data-testid="auth-google-login-button"
            disabled={loginMutation.isPending || isRedirectingGoogle}
            aria-busy={isRedirectingGoogle}
            onClick={handleGoogleLogin}
            className={styles.googleButton}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.54-5.17 3.54-8.88z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.07 7.94-2.91l-3.88-3.01c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.38-2.28V6.61H1.27A12 12 0 0 0 0 12c0 1.93.46 3.76 1.27 5.39l4.01-3.11z"
              />
              <path
                fill="#EA4335"
                d="M12 4.77c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.94 1.19 15.23 0 12 0A12 12 0 0 0 1.27 6.61l4.01 3.11C6.23 6.88 8.88 4.77 12 4.77z"
              />
            </svg>
            <span>
              {isRedirectingGoogle
                ? "Redirigiendo a Google…"
                : "Iniciar sesión con Google"}
            </span>
          </button>
        </>
      )}

      <div className={styles.footer}>
        ¿No tienes una cuenta de estudiante?
        <Link href="/registro" className={styles.link}>Regístrate aquí</Link>
      </div>

      {demoAccounts.length > 0 && (
        <div className={styles.dev}>
          <p className="font-bold">Credenciales de prueba (Dev)</p>
          <div className={styles.devOptions}>
            {demoAccounts.map(({ label, email, password }) => (
              <button
                key={email}
                type="button"
                onClick={() => {
                  setEmail(email);
                  setPassword(password);
                  setErrorMessage(null);
                }}
                className={styles.devButton}
              >
                <div className="font-bold">{label}</div>
                <div>{email}</div>
              </button>
            ))}
          </div>
        </div>
      )}
    </AuthPage>
  );
}
