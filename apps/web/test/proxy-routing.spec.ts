import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../src/proxy";

describe("RF-17: proxy routing and redirect logic", () => {
  it("SEG-01: pending logout ignores retained HttpOnly session cookies on login and private routes", async () => {
    const headers = {
      cookie: "upward_english_local_access_token=valid-jwt-token; upward_english_logout_pending=1",
    };
    const login = await proxy(
      new NextRequest("http://localhost:3000/login", { headers }),
    );
    expect(login.headers.get("location")).toBeNull();
    const privateRoute = await proxy(
      new NextRequest("http://localhost:3000/inicio", { headers }),
    );
    expect(privateRoute.headers.get("location")).toContain("/login");
  });
  it("allows static assets and assets with extensions to pass through", async () => {
    const req = new NextRequest("http://localhost:3000/_next/static/chunk.js");
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();
  });

  it("allows optimized landing .avif and .webp assets without auth redirect", async () => {
    for (const assetPath of [
      "/landing/hero-expedition.avif",
      "/landing/hero-expedition.webp",
    ]) {
      const req = new NextRequest(`http://localhost:3000${assetPath}`);
      const res = await proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("allows public /email/*.jpg assets without auth redirect", async () => {
    for (const assetPath of [
      "/email/signup-received-fox.jpg",
      "/email/account-approved-fox.jpg",
    ]) {
      const req = new NextRequest(`http://localhost:3000${assetPath}`);
      const res = await proxy(req);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("allows public routes like / without redirecting to login", async () => {
    const req = new NextRequest("http://localhost:3000/");
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects unauthenticated private route to /login with next query param", async () => {
    const req = new NextRequest("http://localhost:3000/inicio");
    const res = await proxy(req);
    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    expect(location).toContain("/login?next=%2Finicio");
  });

  it("does not append next if next would be a public auth route", async () => {
    const req = new NextRequest("http://localhost:3000/login");
    const res = await proxy(req);
    // /login is a public route, should not redirect unauthenticated user
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects authenticated user on public auth route to /inicio", async () => {
    const req = new NextRequest("http://localhost:3000/login", {
      headers: {
        cookie: "upward_english_local_access_token=valid-jwt-token",
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("allows authenticated user on private route to pass through", async () => {
    const req = new NextRequest("http://localhost:3000/inicio", {
      headers: {
        cookie: "upward_english_local_access_token=valid-jwt-token",
      },
    });
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();
  });

  it("RF-2: ignores cookies without prefix and redirects private route to /login", async () => {
    const req = new NextRequest("http://localhost:3000/inicio", {
      headers: {
        cookie: "access_token=valid-token",
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?next=%2Finicio");
  });

  it("RF-2: ignores cookies without prefix on public auth routes without redirecting to /inicio", async () => {
    const req = new NextRequest("http://localhost:3000/registro", {
      headers: {
        cookie: "access_token=valid-token",
      },
    });
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();
  });

  it("RF-2: redirects expired prefixed token on private route to /login", async () => {
    const pastSec = Math.floor(Date.now() / 1000) - 300;
    const expiredPayload = Buffer.from(
      JSON.stringify({ role: "student", exp: pastSec }),
    ).toString("base64url");
    const expiredToken = `header.${expiredPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/inicio", {
      headers: {
        cookie: `upward_english_local_access_token=${expiredToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/login?next=%2Finicio");
  });

  it("preserves query parameters in next parameter when redirecting private routes", async () => {
    const req = new NextRequest(
      "http://localhost:3000/actividades/123?level=A1&page=2",
    );
    const res = await proxy(req);
    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    expect(location).toContain(
      "/login?next=%2Factividades%2F123%3Flevel%3DA1%26page%3D2",
    );
  });

  it("allows public routes like /recuperar and /restablecer without redirecting to login", async () => {
    const reqRecuperar = new NextRequest("http://localhost:3000/recuperar");
    const resRecuperar = await proxy(reqRecuperar);
    expect(resRecuperar.headers.get("location")).toBeNull();

    const reqReset = new NextRequest(
      "http://localhost:3000/restablecer/sample-token",
    );
    const resReset = await proxy(reqReset);
    expect(resReset.headers.get("location")).toBeNull();
  });

  it("rejects open-redirect attempts with backslashes without setting next param", async () => {
    const req = new NextRequest("http://localhost:3000/\\evil.com");
    const res = await proxy(req);
    expect(res.status).toBe(307);
    const location = res.headers.get("location");
    // Location redirects to /login without any next query param
    expect(location).toBe("http://localhost:3000/login");
  });

  it("redirects authenticated user on root / to /inicio", async () => {
    const req = new NextRequest("http://localhost:3000/", {
      headers: {
        cookie: "upward_english_local_access_token=valid-jwt-token",
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("redirects student accessing teacher routes like /alumnos to /inicio", async () => {
    const studentPayload = Buffer.from(
      JSON.stringify({ role: "student" }),
    ).toString("base64url");
    const studentToken = `header.${studentPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/alumnos", {
      headers: {
        cookie: `upward_english_local_access_token=${studentToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("redirects teacher accessing student routes like /perfil to /inicio", async () => {
    const teacherPayload = Buffer.from(
      JSON.stringify({ role: "teacher" }),
    ).toString("base64url");
    const teacherToken = `header.${teacherPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/perfil", {
      headers: {
        cookie: `upward_english_local_access_token=${teacherToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("T-01: redirects student accessing /contenido-extra to /inicio", async () => {
    const studentPayload = Buffer.from(
      JSON.stringify({ role: "student" }),
    ).toString("base64url");
    const studentToken = `header.${studentPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/contenido-extra", {
      headers: {
        cookie: `upward_english_local_access_token=${studentToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("T-01: redirects teacher accessing /extra to /inicio", async () => {
    const teacherPayload = Buffer.from(
      JSON.stringify({ role: "teacher" }),
    ).toString("base64url");
    const teacherToken = `header.${teacherPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/extra", {
      headers: {
        cookie: `upward_english_local_access_token=${teacherToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/inicio");
  });

  it("T-01: allows teacher accessing /contenido-extra and student accessing /extra", async () => {
    const teacherPayload = Buffer.from(
      JSON.stringify({ role: "teacher" }),
    ).toString("base64url");
    const teacherToken = `header.${teacherPayload}.sig`;
    const reqTeacher = new NextRequest(
      "http://localhost:3000/contenido-extra",
      {
        headers: {
          cookie: `upward_english_local_access_token=${teacherToken}`,
        },
      },
    );
    const resTeacher = await proxy(reqTeacher);
    expect(resTeacher.headers.get("location")).toBeNull();

    const studentPayload = Buffer.from(
      JSON.stringify({ role: "student" }),
    ).toString("base64url");
    const studentToken = `header.${studentPayload}.sig`;
    const reqStudent = new NextRequest("http://localhost:3000/extra", {
      headers: {
        cookie: `upward_english_local_access_token=${studentToken}`,
      },
    });
    const resStudent = await proxy(reqStudent);
    expect(resStudent.headers.get("location")).toBeNull();
  });

  it("allows teacher to access /actividades and /actividades/nueva without redirecting", async () => {
    const teacherPayload = Buffer.from(
      JSON.stringify({ role: "teacher" }),
    ).toString("base64url");
    const teacherToken = `header.${teacherPayload}.sig`;
    const req = new NextRequest("http://localhost:3000/actividades", {
      headers: {
        cookie: `upward_english_local_access_token=${teacherToken}`,
      },
    });
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();

    const reqNueva = new NextRequest(
      "http://localhost:3000/actividades/nueva",
      {
        headers: {
          cookie: `upward_english_local_access_token=${teacherToken}`,
        },
      },
    );
    const resNueva = await proxy(reqNueva);
    expect(resNueva.headers.get("location")).toBeNull();
  });

  it("redirects student accessing /actividades to /inicio but allows /actividad/123", async () => {
    const studentPayload = Buffer.from(
      JSON.stringify({ role: "student" }),
    ).toString("base64url");
    const studentToken = `header.${studentPayload}.sig`;
    const reqTeacherSection = new NextRequest(
      "http://localhost:3000/actividades",
      {
        headers: {
          cookie: `upward_english_local_access_token=${studentToken}`,
        },
      },
    );
    const resTeacherSection = await proxy(reqTeacherSection);
    expect(resTeacherSection.status).toBe(307);
    expect(resTeacherSection.headers.get("location")).toContain("/inicio");

    const reqStudentRunner = new NextRequest(
      "http://localhost:3000/actividad/attempt-123",
      {
        headers: {
          cookie: `upward_english_local_access_token=${studentToken}`,
        },
      },
    );
    const resStudentRunner = await proxy(reqStudentRunner);
    expect(resStudentRunner.headers.get("location")).toBeNull();
  });

  it("allows unauthenticated access to PWA assets and /offline per RF-1", async () => {
    const urls = [
      "http://localhost:3000/manifest.webmanifest",
      "http://localhost:3000/sw.js",
      "http://localhost:3000/favicon.ico",
      "http://localhost:3000/icons/icon-192.png",
      "http://localhost:3000/icons/icon-512.png",
      "http://localhost:3000/icons/icon-512-maskable.png",
      "http://localhost:3000/icons/apple-touch-icon.png",
      "http://localhost:3000/offline",
    ];
    for (const url of urls) {
      const req = new NextRequest(url);
      const res = await proxy(req);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("allows authenticated access to /offline without redirecting to /inicio", async () => {
    const req = new NextRequest("http://localhost:3000/offline", {
      headers: {
        cookie: "upward_english_local_access_token=valid-token",
      },
    });
    const res = await proxy(req);
    expect(res.headers.get("location")).toBeNull();
  });

  it("aplica cabeceras de seguridad HTTP y CSP en rutas públicas, autenticadas y redirecciones", async () => {
    const prevPublicEnv = process.env.NEXT_PUBLIC_APP_ENV;
    const prevAppEnv = process.env.APP_ENV;
    try {
      process.env.NEXT_PUBLIC_APP_ENV = "staging";
      process.env.APP_ENV = "staging";

      const publicRes = await proxy(new NextRequest("http://localhost:3000/login"));
      expect(publicRes.headers.get("x-frame-options")).toBe("DENY");
      expect(publicRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(publicRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
      const stagingCsp = publicRes.headers.get("content-security-policy") ?? "";
      expect(stagingCsp).toContain("frame-ancestors 'none'");
      expect(stagingCsp).toContain("object-src 'none'");
      expect(stagingCsp).not.toContain("http://localhost:3001");
      expect(stagingCsp).not.toContain("'unsafe-eval'");

      const redirectRes = await proxy(new NextRequest("http://localhost:3000/inicio"));
      expect(redirectRes.status).toBe(307);
      expect(redirectRes.headers.get("x-frame-options")).toBe("DENY");
      expect(redirectRes.headers.get("content-security-policy")).toContain("default-src 'self'");

      process.env.NEXT_PUBLIC_APP_ENV = "local";
      const localAuthRes = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "upward_english_local_access_token=valid-token" },
        }),
      );
      expect(localAuthRes.headers.get("location")).toBeNull();
      expect(localAuthRes.headers.get("x-content-type-options")).toBe("nosniff");
      expect(localAuthRes.headers.get("content-security-policy")).toContain("http://localhost:3001");
      expect(localAuthRes.headers.get("content-security-policy")).toContain("http://127.0.0.1:9000");
    } finally {
      if (prevPublicEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
      else process.env.NEXT_PUBLIC_APP_ENV = prevPublicEnv;
      if (prevAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = prevAppEnv;
    }
  });

  it("SEC-LOGOUT-01: alinea el fallback de COOKIE_PREFIX en local con .env.example y respeta staging/production y overrides explícitos", async () => {
    const prevCookiePrefix = process.env.COOKIE_PREFIX;
    const prevPublicCookiePrefix = process.env.NEXT_PUBLIC_COOKIE_PREFIX;
    const prevAppEnv = process.env.APP_ENV;
    const prevPublicAppEnv = process.env.NEXT_PUBLIC_APP_ENV;

    try {
      delete process.env.COOKIE_PREFIX;
      delete process.env.NEXT_PUBLIC_COOKIE_PREFIX;
      delete process.env.APP_ENV;
      delete process.env.NEXT_PUBLIC_APP_ENV;

      // En local sin COOKIE_PREFIX, reconoce upward_english_local_access_token e ignora upward_english_access_token
      const localOk = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "upward_english_local_access_token=valid-jwt-token" },
        }),
      );
      expect(localOk.headers.get("location")).toBeNull();

      const prodCookieInLocal = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "upward_english_access_token=valid-jwt-token" },
        }),
      );
      expect(prodCookieInLocal.status).toBe(307);
      expect(prodCookieInLocal.headers.get("location")).toContain("/login");

      // En staging sin COOKIE_PREFIX explícito, cae a upward_english_stg_
      process.env.NEXT_PUBLIC_APP_ENV = "staging";
      const stagingOk = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "upward_english_stg_access_token=valid-jwt-token" },
        }),
      );
      expect(stagingOk.headers.get("location")).toBeNull();

      // En production sin COOKIE_PREFIX explícito, cae a upward_english_
      process.env.NEXT_PUBLIC_APP_ENV = "production";
      const prodOk = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "upward_english_access_token=valid-jwt-token" },
        }),
      );
      expect(prodOk.headers.get("location")).toBeNull();

      // COOKIE_PREFIX explícito prevalece siempre
      process.env.COOKIE_PREFIX = "custom_prefix_";
      const customOk = await proxy(
        new NextRequest("http://localhost:3000/inicio", {
          headers: { cookie: "custom_prefix_access_token=valid-jwt-token" },
        }),
      );
      expect(customOk.headers.get("location")).toBeNull();
    } finally {
      if (prevCookiePrefix === undefined) delete process.env.COOKIE_PREFIX;
      else process.env.COOKIE_PREFIX = prevCookiePrefix;
      if (prevPublicCookiePrefix === undefined) delete process.env.NEXT_PUBLIC_COOKIE_PREFIX;
      else process.env.NEXT_PUBLIC_COOKIE_PREFIX = prevPublicCookiePrefix;
      if (prevAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = prevAppEnv;
      if (prevPublicAppEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
      else process.env.NEXT_PUBLIC_APP_ENV = prevPublicAppEnv;
    }
  });

  it("B1-08: endurece CSP sin Google Fonts ni https:/wss: abiertos y añade Permissions-Policy y HSTS fuera de local", async () => {
    const prevPublicEnv = process.env.NEXT_PUBLIC_APP_ENV;
    const prevAppEnv = process.env.APP_ENV;
    const prevApiUrl = process.env.API_URL;
    const prevPublicApiUrl = process.env.NEXT_PUBLIC_API_URL;

    try {
      delete process.env.API_URL;
      delete process.env.NEXT_PUBLIC_API_URL;

      // 1) local: permite localhost/127.0.0.1 + ws:, sin Google Fonts ni HSTS
      process.env.NEXT_PUBLIC_APP_ENV = "local";
      process.env.APP_ENV = "local";
      const localRes = await proxy(new NextRequest("http://localhost:3000/login"));
      const localCsp = localRes.headers.get("content-security-policy") ?? "";
      expect(localCsp).not.toContain("fonts.googleapis.com");
      expect(localCsp).not.toContain("fonts.gstatic.com");
      expect(localCsp).toContain("http://localhost:3001");
      expect(localCsp).toContain("ws:");
      expect(localRes.headers.get("permissions-policy")).toBe(
        "microphone=(self), camera=(), geolocation=()",
      );
      expect(localRes.headers.get("strict-transport-security")).toBeNull();

      // 2) staging: restringe connect-src/media-src al API configurado y R2, sin https:/wss: abiertos, con HSTS
      process.env.NEXT_PUBLIC_APP_ENV = "staging";
      process.env.APP_ENV = "staging";
      process.env.API_URL = "https://api-staging.upwardenglish.app";
      const stagingRes = await proxy(new NextRequest("https://app-staging.upwardenglish.app/login"));
      const stagingCsp = stagingRes.headers.get("content-security-policy") ?? "";
      expect(stagingCsp).not.toContain("fonts.googleapis.com");
      expect(stagingCsp).not.toContain("fonts.gstatic.com");
      expect(stagingCsp).not.toMatch(/\bhttps:\b/);
      expect(stagingCsp).not.toMatch(/\bwss:\b/);
      expect(stagingCsp).toContain("img-src 'self' data: blob:");
      expect(stagingCsp).toContain("media-src 'self' blob: https://*.r2.cloudflarestorage.com");
      expect(stagingCsp).toContain(
        "connect-src 'self' https://api-staging.upwardenglish.app https://*.r2.cloudflarestorage.com",
      );
      expect(stagingRes.headers.get("permissions-policy")).toBe(
        "microphone=(self), camera=(), geolocation=()",
      );
      expect(stagingRes.headers.get("strict-transport-security")).toBe(
        "max-age=31536000; includeSubDomains",
      );

      // 3) production: usa api.upwardenglish.app + R2 y HSTS
      process.env.NEXT_PUBLIC_APP_ENV = "production";
      process.env.APP_ENV = "production";
      process.env.API_URL = "https://api.upwardenglish.app";
      const prodRes = await proxy(new NextRequest("https://app.upwardenglish.app/login"));
      const prodCsp = prodRes.headers.get("content-security-policy") ?? "";
      expect(prodCsp).not.toMatch(/\bhttps:\b/);
      expect(prodCsp).not.toMatch(/\bwss:\b/);
      expect(prodCsp).toContain(
        "connect-src 'self' https://api.upwardenglish.app https://*.r2.cloudflarestorage.com",
      );
      expect(prodRes.headers.get("strict-transport-security")).toBe(
        "max-age=31536000; includeSubDomains",
      );
    } finally {
      if (prevPublicEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
      else process.env.NEXT_PUBLIC_APP_ENV = prevPublicEnv;
      if (prevAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = prevAppEnv;
      if (prevApiUrl === undefined) delete process.env.API_URL;
      else process.env.API_URL = prevApiUrl;
      if (prevPublicApiUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL;
      else process.env.NEXT_PUBLIC_API_URL = prevPublicApiUrl;
    }
  });

  it("S01-04: agrega solo el origen exacto del DSN válido a connect-src y bloquea DSNs inválidos o http fuera de local", async () => {
    const prevPublicEnv = process.env.NEXT_PUBLIC_APP_ENV;
    const prevAppEnv = process.env.APP_ENV;
    const prevApiUrl = process.env.API_URL;
    const prevPublicSentry = process.env.NEXT_PUBLIC_SENTRY_DSN;
    const prevSentry = process.env.SENTRY_DSN;

    try {
      delete process.env.SENTRY_DSN;

      // 1) staging con DSN HTTPS válido: añade solo el origen exacto a connect-src (no a script-src/img-src/media-src)
      process.env.NEXT_PUBLIC_APP_ENV = "staging";
      process.env.APP_ENV = "staging";
      process.env.API_URL = "https://api-staging.upwardenglish.app";
      process.env.NEXT_PUBLIC_SENTRY_DSN = "https://webkey@o12345.ingest.us.sentry.io/42";

      const stagingValid = await proxy(new NextRequest("https://app-staging.upwardenglish.app/login"));
      const stagingValidCsp = stagingValid.headers.get("content-security-policy") ?? "";
      expect(stagingValidCsp).toContain(
        "connect-src 'self' https://api-staging.upwardenglish.app https://*.r2.cloudflarestorage.com https://o12345.ingest.us.sentry.io",
      );
      expect(stagingValidCsp).not.toContain("webkey");
      expect(stagingValidCsp).not.toContain("/42");
      expect(stagingValidCsp).not.toMatch(/\bhttps:\b/);
      expect(stagingValidCsp).toContain("script-src 'self' 'unsafe-inline';");

      // 2) staging con DSN inválido o HTTP: no añade ningún origen extra
      for (const badDsn of [
        "",
        "not-a-url",
        "https://no-key.example.invalid/42",
        "https://key@no-project.example.invalid/",
        "https://key:secret@sentry.example.invalid/42",
        "http://localkey@127.0.0.1:4319/42",
        "http://key@remote.example.invalid/42",
      ]) {
        process.env.NEXT_PUBLIC_SENTRY_DSN = badDsn;
        const res = await proxy(new NextRequest("https://app-staging.upwardenglish.app/login"));
        const csp = res.headers.get("content-security-policy") ?? "";
        expect(csp).toContain(
          "connect-src 'self' https://api-staging.upwardenglish.app https://*.r2.cloudflarestorage.com;",
        );
      }

      // 3) production con GlitchTip HTTPS con prefijo de ruta: añade solo su origen
      process.env.NEXT_PUBLIC_APP_ENV = "production";
      process.env.APP_ENV = "production";
      process.env.API_URL = "https://api.upwardenglish.app";
      process.env.NEXT_PUBLIC_SENTRY_DSN = "https://prodkey@glitchtip.upwardenglish.app/ingest/7";
      const prodValid = await proxy(new NextRequest("https://app.upwardenglish.app/login"));
      const prodCsp = prodValid.headers.get("content-security-policy") ?? "";
      expect(prodCsp).toContain(
        "connect-src 'self' https://api.upwardenglish.app https://*.r2.cloudflarestorage.com https://glitchtip.upwardenglish.app;",
      );

      // 4) local permite receptor loopback HTTP y rechaza HTTP remoto
      process.env.NEXT_PUBLIC_APP_ENV = "local";
      process.env.APP_ENV = "local";
      process.env.API_URL = "http://localhost:3001";
      process.env.NEXT_PUBLIC_SENTRY_DSN = "http://localkey@127.0.0.1:4319/42";
      const localLoopback = await proxy(new NextRequest("http://localhost:3000/login"));
      expect(localLoopback.headers.get("content-security-policy") ?? "").toContain(
        "http://127.0.0.1:4319",
      );

      process.env.NEXT_PUBLIC_SENTRY_DSN = "http://key@remote-http.example.invalid/42";
      const localRemoteHttp = await proxy(new NextRequest("http://localhost:3000/login"));
      expect(localRemoteHttp.headers.get("content-security-policy") ?? "").not.toContain(
        "remote-http.example.invalid",
      );
    } finally {
      if (prevPublicEnv === undefined) delete process.env.NEXT_PUBLIC_APP_ENV;
      else process.env.NEXT_PUBLIC_APP_ENV = prevPublicEnv;
      if (prevAppEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = prevAppEnv;
      if (prevApiUrl === undefined) delete process.env.API_URL;
      else process.env.API_URL = prevApiUrl;
      if (prevPublicSentry === undefined) delete process.env.NEXT_PUBLIC_SENTRY_DSN;
      else process.env.NEXT_PUBLIC_SENTRY_DSN = prevPublicSentry;
      if (prevSentry === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prevSentry;
    }
  });

  it("SPEC-16 RF-9/RF-10: segrega /anuncios (docente) y /avisos (estudiante) por claim de rol", async () => {
    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    const studentToken = `header.${Buffer.from(JSON.stringify({ role: "student", exp: futureSec })).toString("base64url")}.sig`;
    const teacherToken = `header.${Buffer.from(JSON.stringify({ role: "teacher", exp: futureSec })).toString("base64url")}.sig`;

    const studentToAnuncios = await proxy(
      new NextRequest("http://localhost:3000/anuncios", {
        headers: { cookie: `upward_english_local_access_token=${studentToken}` },
      }),
    );
    expect(studentToAnuncios.status).toBe(307);
    expect(studentToAnuncios.headers.get("location")).toContain("/inicio");

    const teacherToAnuncios = await proxy(
      new NextRequest("http://localhost:3000/anuncios", {
        headers: { cookie: `upward_english_local_access_token=${teacherToken}` },
      }),
    );
    expect(teacherToAnuncios.headers.get("location")).toBeNull();

    const teacherToAvisos = await proxy(
      new NextRequest("http://localhost:3000/avisos", {
        headers: { cookie: `upward_english_local_access_token=${teacherToken}` },
      }),
    );
    expect(teacherToAvisos.status).toBe(307);
    expect(teacherToAvisos.headers.get("location")).toContain("/inicio");

    const studentToAvisos = await proxy(
      new NextRequest("http://localhost:3000/avisos", {
        headers: { cookie: `upward_english_local_access_token=${studentToken}` },
      }),
    );
    expect(studentToAvisos.headers.get("location")).toBeNull();
  });

  it("SPEC-25 RF-8: permite /baja-resumen sin sesión y con sesión activa de alumno o profesora sin redirigir", async () => {
    const anonRes = await proxy(
      new NextRequest("http://localhost:3000/baja-resumen?token=abc.def"),
    );
    expect(anonRes.headers.get("location")).toBeNull();

    const futureSec = Math.floor(Date.now() / 1000) + 3600;
    const studentToken = `header.${Buffer.from(JSON.stringify({ role: "student", exp: futureSec })).toString("base64url")}.sig`;
    const teacherToken = `header.${Buffer.from(JSON.stringify({ role: "teacher", exp: futureSec })).toString("base64url")}.sig`;

    const studentRes = await proxy(
      new NextRequest("http://localhost:3000/baja-resumen?token=abc.def", {
        headers: { cookie: `upward_english_local_access_token=${studentToken}` },
      }),
    );
    expect(studentRes.headers.get("location")).toBeNull();

    const teacherRes = await proxy(
      new NextRequest("http://localhost:3000/baja-resumen?token=abc.def", {
        headers: { cookie: `upward_english_local_access_token=${teacherToken}` },
      }),
    );
    expect(teacherRes.headers.get("location")).toBeNull();
  });
});
