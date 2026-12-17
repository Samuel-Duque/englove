# SPEC-13 — Inicio de sesión con Google

| Campo                | Valor                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado               | Implementada                                                                                                                                                                                                                            |
| Etapa                | 14 — Inicio de sesión con Google                                                                                                                                                                                                        |
| Tareas               | ENG-180, ENG-181, ENG-182, ENG-183, ENG-184                                                                                                                                                                                             |
| Referencias          | CONTEXT §4, §4.1, §10, §14 (decisiones 33, 58, 59, 62, 63, 64, 68, 93, 94, 133, 139, 145, 148, 149, 150, 154), §16 · architecture §3.1, §3.6, §4.3, §6.2–§6.5, §7.1, §7.3–§7.4, §8.1–§8.5, §13 · SPEC-01, SPEC-02, SPEC-03, SPEC-05, SPEC-09 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-16                                                                                                                                                                                                         |

## 1. Contexto y objetivo

Tras el lanzamiento de Upward English en `https://upwardenglish.app` y el cierre verificado de [SPEC-12](./SPEC-12-mejoras-pedagogicas-y-progreso.md), la profesora y los estudiantes Kids (7–10 años) y Teens (11–14+ años) que ya cuentan con una cuenta habilitada en la plataforma suelen olvidar o teclear con dificultad su contraseña en tablets táctiles y navegadores compartidos.

Esta especificación materializa la decisión 154 (`QOL-01`, [CONTEXT §14](../.agents/CONTEXT.md#ronda-23--2026-12-16-corrección-prop-s11-02-decisiones-pedagógicas-y-evolución-post-lanzamiento)) incorporando el botón **«Iniciar sesión con Google»** en `/login` mediante **OAuth 2.0 Authorization Code + PKCE (`S256`)** gestionado íntegramente en el backend NestJS, sin cargar scripts externos de Google en el frontend ni relajar la política CSP.

El mecanismo reduce la fricción de entrada conservando intactas todas las invariantes de identidad de [SPEC-02](./SPEC-02-identidad-y-sesion.md): no crea cuentas automáticamente, no sustituye el auto-registro con aprobación docente (`/registro`), mantiene `User.password_hash` obligatorio, emite las mismas cookies `httpOnly` sobre `.upwardenglish.app` y desvincula automáticamente la cuenta de Google si cambia `User.email`.

## 2. Alcance

- **Incluye:**
  - Modelo aditivo `UserOAuthAccount` y enum `OAuthProvider` (`google`) en Prisma y `packages/shared`, con migración Prisma Migrate y pruebas de esquema (`ENG-180`).
  - Validación de variables de entorno `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_CALLBACK_URL` al arranque de la API, con desactivación limpia cuando no estén configuradas (`ENG-180`).
  - Endpoints públicos `GET /api/v1/auth/google` y `GET /api/v1/auth/google/callback` implementando OAuth 2.0 Authorization Code + PKCE (`S256`), cookie de estado cifrada AES-256-GCM, intercambio server-to-server y verificación criptográfica RS256 de `id_token` contra JWKS de Google exigiendo `email_verified === true` y `nonce` (`ENG-181`).
  - Resolución exclusiva de cuentas existentes y habilitadas (`teacher` o `student` `approved`), vinculación automática segura en `UserOAuthAccount`, emisión de `AuthSession` + cookies estándar de SPEC-02, respeto a bloqueo activo (`locked_until`) y cuentas pendientes (`pending_approval`), desvinculación atómica al cambiar `User.email` (flujo OTP y cambio administrativo docente) y borrado en cascada (`ENG-182`).
  - Botón accesible «Iniciar sesión con Google» en `/login` sin scripts de terceros ni apertura de CSP, reconciliación previa de cierre de sesión pendiente en tablets compartidas y traducción segura de `?oauthError=` por lista blanca (`ENG-183`).
  - Plan de pruebas unitarias, integración PostgreSQL 18, Playwright + `axe` WCAG 2.2 AA, verificación de guardrails y documentación operativa de credenciales en `.env.example` y `render.yaml` (`ENG-184`).
- **No incluye (y dónde se cubre):**
  - Auto-registro o creación automática de cuentas mediante Google: prohibido por decisión 154; el alta sigue ocurriendo únicamente por `/registro` con aprobación docente ([CONTEXT §4.1](../.agents/CONTEXT.md#41-registro-autónomo-del-estudiante-y-aprobación--decidido-2026-09-21-decisión-33)).
  - Eliminación o nulabilidad de `User.password_hash`: prohibido por decisión 154; el login con correo y contraseña y la recuperación permanecen obligatorios.
  - Pantalla o endpoint manual de vincular/desvincular Google desde `/perfil` (diferido en §10).
  - Otros proveedores OAuth (Microsoft, Apple, GitHub) o Google One Tap / SDK GIS en cliente (diferido/excluido en §10).
  - Upgrade audiovisual de microjuegos (`QOL-02`, decisión 155 → futura `SPEC-14`) ni elementos de [CONTEXT §2.4](../.agents/CONTEXT.md#24-explícitamente-fuera-del-piloto--decidido) (tiempo real, pagos, consentimiento legal, `localStorage` para tokens, iframes).

## 3. Requisitos funcionales

**RF-1 — Inicio del flujo OAuth 2.0 + PKCE desde NestJS y desactivación segura sin credenciales.** ENG-180, ENG-181, ENG-183; decisión 154, SPEC-02 RF-17.

- **Dado** un entorno con `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_CALLBACK_URL` configurados
  **Cuando** el navegador realiza una navegación de nivel superior a `GET /api/v1/auth/google` (opcionalmente con `?next=/ruta`)
  **Entonces** el backend genera criptográficamente `state` (32 bytes), `nonce` (32 bytes) y `code_verifier` PKCE (32 bytes en base64url), calcula `code_challenge = BASE64URL(SHA256(code_verifier))`, sanea `next` admitiendo solo rutas internas del mismo origen fuera de rutas públicas de auth (default `/inicio`), cifra `{ state, codeVerifier, nonce, next, exp }` con AES-256-GCM en la cookie host-only `${COOKIE_PREFIX}oauth_state` (`HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth/google`, `maxAge=600 s`, `secure: appEnv !== 'local' || webBaseUrl.startsWith('https://')`), añade `Cache-Control: no-store` y redirige con `302` a `https://accounts.google.com/o/oauth2/v2/auth` con `response_type=code`, `scope=openid email`, `code_challenge_method=S256`, `prompt=select_account`, `redirect_uri=GOOGLE_CALLBACK_URL`, `state` y `nonce`.
- **Dado** un entorno donde las tres variables `GOOGLE_*` están ausentes o vacías
  **Cuando** llega una petición a `GET /api/v1/auth/google` o `GET /api/v1/auth/google/callback`
  **Entonces** el backend responde `302` (`Cache-Control: no-store`) hacia `${WEB_BASE_URL}/login?oauthError=OAUTH_PROVIDER_DISABLED`, sin emitir cookies de sesión ni devolver `500`.

**RF-2 — Validación criptográfica del callback, PKCE, `state`, `nonce` y firma RS256 de `id_token`.** ENG-181; decisión 154, architecture §8.2.

- **Dado** un retorno del navegador a `GET /api/v1/auth/google/callback` con `?error=access_denied`
  **Cuando** el backend procesa el callback
  **Entonces** expira inmediatamente `${COOKIE_PREFIX}oauth_state` (`maxAge=0`), no contacta al endpoint de tokens de Google ni crea sesiones, y redirige con `302` (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`) a `${WEB_BASE_URL}/login?oauthError=OAUTH_CANCELLED`.
- **Dado** un retorno a `GET /api/v1/auth/google/callback` donde falte `${COOKIE_PREFIX}oauth_state`, su contenido cifrado sea inválido o haya caducado (`exp <= now()`), `state` no coincida en tiempo constante (`timingSafeEqual`), falte `code`, falle o venza el timeout (10 s) del intercambio `POST https://oauth2.googleapis.com/token` con `code_verifier`, o falle la verificación RS256 del `id_token` contra las JWKS vigentes de Google (`iss` en `https://accounts.google.com` o `accounts.google.com`, `aud === GOOGLE_CLIENT_ID`, `exp` vigente con tolerancia ≤ 60 s, `nonce` exacto y `sub` no vacío)
  **Entonces** el backend expira `${COOKIE_PREFIX}oauth_state`, no crea filas en `UserOAuthAccount` ni `AuthSession`, y redirige con `302` (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`) a `${WEB_BASE_URL}/login?oauthError=OAUTH_FAILED`.

**RF-3 — Exigencia de `email_verified === true` y rechazo de correos no habilitados sin auto-registro.** ENG-181, ENG-182; decisiones 33, 59 y 154.

- **Dado** un `id_token` firmado y válido cuyo claim `email_verified` no es estrictamente booleano `true` o cuyo `email` falta
  **Cuando** el backend evalúa la identidad recibida
  **Entonces** expira `${COOKIE_PREFIX}oauth_state`, no busca ni vincula ninguna cuenta y redirige con `302` a `${WEB_BASE_URL}/login?oauthError=OAUTH_EMAIL_UNVERIFIED`.
- **Dado** un `id_token` válido con `email_verified === true` cuyo par `('google', sub)` no existe en `UserOAuthAccount` y cuyo `email` normalizado no corresponde a ningún `User` existente o pertenece a un rol sin pantallas en el piloto (`parent` o `admin`)
  **Cuando** el backend resuelve el usuario
  **Entonces** no crea ningún `User`, `Student`, `UserOAuthAccount` ni `AuthSession`, y redirige con `302` a `${WEB_BASE_URL}/login?oauthError=OAUTH_ACCOUNT_NOT_FOUND`.

**RF-4 — Vinculación automática segura y emisión de sesión estándar con cookies de SPEC-02.** ENG-181, ENG-182; decisiones 58, 68, 139, 145 y 154; SPEC-02 RF-1 y RF-3.

- **Dado** una profesora (`role = teacher`) o un alumno aprobado (`role = student`, `approval_status = approved`) sin bloqueo activo, resuelto por `UserOAuthAccount('google', sub)` o por coincidencia de `User.email` normalizado cuando aún no tiene vínculo `google`
  **Cuando** completa `GET /api/v1/auth/google/callback` con `id_token` válido y `email_verified === true`
  **Entonces** dentro de `TenantContext.run({ organizationId: user.organization_id })`, el backend: (a) crea el vínculo `UserOAuthAccount(organization_id, user_id, 'google', sub)` si aún no existía (idempotente ante concurrencia); (b) limpia `failed_login_count = 0` y `locked_until = null` si estaban presentes; (c) crea una `AuthSession` estándar (30 días para `teacher`, 90 días para `student`); (d) expira `${COOKIE_PREFIX}oauth_state`; (e) emite las tres cookies de SPEC-02 (`${COOKIE_PREFIX}access_token`, `${COOKIE_PREFIX}refresh_token` con `Path=/api/v1/auth` y `${COOKIE_PREFIX}session_hint=1`) con `Domain=COOKIE_DOMAIN`, `SameSite=Lax` y `secure` según entorno; y (f) redirige con `302` (`Cache-Control: no-store`, `Referrer-Policy: no-referrer`) a `${WEB_BASE_URL}${safeNext}`. Nunca persiste tokens de Google ni modifica `User.name` ni `User.password_hash`.

**RF-5 — Bloqueo activo, cuentas pendientes y conflicto de vínculo Google.** ENG-182; decisiones 33, 94 y 154; SPEC-02 RF-2 y RF-4.

- **Dado** un `User` con bloqueo activo (`locked_until > now()`) que completa el callback de Google
  **Cuando** el backend evalúa el acceso (precedencia igual a SPEC-02 RF-4: bloqueo antes que aprobación)
  **Entonces** no vincula `UserOAuthAccount`, no modifica `failed_login_count` ni `locked_until`, no crea `AuthSession` y redirige con `302` a `${WEB_BASE_URL}/login?oauthError=AUTH_ACCOUNT_LOCKED`. Si el bloqueo ya venció (`locked_until <= now()`), lo limpia antes de continuar.
- **Dado** un `Student` en estado `pending_approval` sin bloqueo activo
  **Cuando** intenta entrar con Google usando el correo de su solicitud
  **Entonces** no crea `UserOAuthAccount` ni `AuthSession` y redirige con `302` a `${WEB_BASE_URL}/login?oauthError=ACCOUNT_PENDING_APPROVAL`.
- **Dado** un `User` elegible que ya posee una fila en `UserOAuthAccount` para `provider = 'google'` con un `provider_account_id` distinto del `sub` recibido
  **Cuando** intenta iniciar sesión con esa otra cuenta de Google
  **Entonces** no sobrescribe el vínculo ni crea sesión y redirige con `302` a `${WEB_BASE_URL}/login?oauthError=OAUTH_ACCOUNT_CONFLICT`.

**RF-6 — Desvinculación automática y atómica al cambiar `User.email`.** ENG-182; decisiones 62, 63 y 154; SPEC-02 RF-14, SPEC-03.

- **Dado** un usuario con vínculo activo en `UserOAuthAccount`
  **Cuando** confirma un cambio propio de correo vía `POST /api/v1/me/email-change/confirm` (OTP) o la profesora aplica un cambio administrativo vía `POST /api/v1/students/:id/change-email`
  **Entonces** dentro de la misma transacción Prisma que actualiza `User.email`, se eliminan todos los registros `UserOAuthAccount` del usuario filtrando por `organization_id` y `user_id`; un intento posterior con la cuenta de Google anterior recibe `OAUTH_ACCOUNT_NOT_FOUND` y no puede acceder, mientras la cuenta sigue pudiendo entrar con su nuevo correo y contraseña o vincular una cuenta de Google verificada que coincida con el nuevo correo.

**RF-7 — Esquema multi-tenant, borrado en cascada y compatibilidad con autenticación clásica.** ENG-180, ENG-182; decisiones 59, 67, 93 y 154; CONTEXT §16.

- **Dado** el modelo `UserOAuthAccount` en `schema.prisma` con `organization_id` directo, `onDelete: Restrict` hacia `Organization` y `onDelete: Cascade` hacia `User`
  **Cuando** se elimina un alumno vía `DELETE /api/v1/students/:id` o se rechaza una solicitud vía `POST /api/v1/students/:id/reject`
  **Entonces** las filas de `user_oauth_accounts` del usuario se eliminan sin dejar huérfanos, `User.password_hash` conserva restricción `NOT NULL`, y `POST /api/v1/auth/login`, `/registro`, `/recuperar-contrasena`, `/restablecer/[token]` y `/api/v1/auth/refresh` conservan su contrato exacto de SPEC-02.

**RF-8 — Rate limiting adaptado a aulas tras NAT y validación de entorno al arranque.** ENG-180, ENG-181; decisiones 64, 148 y 154; SPEC-01 RF-3, SPEC-02 RF-16.

- **Dado** un aula de 20–40 estudiantes detrás de una misma IP NAT que inician sesión con Google simultáneamente
  **Cuando** invocan `GET /api/v1/auth/google` y `GET /api/v1/auth/google/callback`
  **Entonces** ambos endpoints comparten la cubeta dedicada de continuidad/acceso escolar (`120 / min` por IP, sin saturar la cubeta anónima general de `30 / min`) y respetan el límite de abuso `60 inicios / 15 min` por IP en `/auth/google`; al superar cualquier umbral responden `429 RATE_LIMITED` con cabecera `Retry-After` entera positiva.
- **Dado** un arranque del backend con configuración parcial de Google OAuth (solo una o dos de `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`, o una URL no HTTP(S) válida en `GOOGLE_CALLBACK_URL`)
  **Cuando** se ejecuta `validateEnvironment`
  **Entonces** el arranque falla antes de escuchar reportando únicamente los nombres de las variables inválidas o faltantes, nunca sus valores ni secretos.

**RF-9 — Interfaz accesible en `/login`, manejo seguro de errores y tablets compartidas.** ENG-183; decisiones 133 y 154; SPEC-02 RF-17, RF-18, RF-20; SPEC-09.

- **Dado** un usuario en `/login` con `GOOGLE_OAUTH_ENABLED=true` en el entorno web
  **Cuando** se renderiza la pantalla
  **Entonces** ve el botón **«Iniciar sesión con Google»** (altura mínima `48 px`, contraste WCAG 2.2 AA, icono SVG local en línea sin recursos externos, soporte de teclado y `aria-busy` durante la redirección) separado del formulario de correo/contraseña mediante un divisor «o»; al pulsarlo, si existe un cierre de sesión pendiente sin confirmar (`isLogoutPending()`), ejecuta primero `reconcilePendingLogout()` y bloquea la navegación con el aviso correspondiente si falla la red.
- **Dado** un retorno a `/login?oauthError=<CODE>`
  **Cuando** se monta `LoginClient`
  **Entonces** traduce exclusivamente los códigos permitidos de `AUTH_ERROR_MAP` a su mensaje estático en español dentro de `<AuthAlert role="alert">` (cualquier código desconocido se mapea al texto genérico de `OAUTH_FAILED`, sin inyectar texto de la query), limpia `oauthError` de la URL visible conservando solo un `next` interno válido, y la pantalla mantiene `0` violaciones `axe` (`wcag22aa`).

**RF-10 — Privacidad, seguridad, CSP sin relajación y operación.** ENG-183, ENG-184; CONTEXT §10, §16; decisiones 58, 133, 149, 150 y 154.

- **Dado** la ejecución completa de los flujos exitosos y fallidos de Google OAuth
  **Cuando** se auditan cabeceras, logs, cliente compartido, guardrails y artefactos de despliegue
  **Entonces** `apps/web/src/lib/csp.ts` no incorpora ningún dominio de Google en `script-src`, `connect-src`, `img-src` ni `form-action`; ningún log ni evento de Sentry registra `code`, `id_token`, `code_verifier`, `state`, `email`, `name` ni `sub`; al hidratar la sesión tras el callback en una tablet compartida se purga IndexedDB de usuarios previos (`purgeOtherUsersEntries`) y se sincroniza el cambio de cuenta entre pestañas (`syncBoundSessionEpoch`); `check-guardrails.mjs` arroja `0` errores; el bundle Cloudflare Worker se mantiene `< 3 MB` gzip; y `.env.example` junto con `render.yaml` documentan las variables `GOOGLE_*` sin secretos.

## 4. Reglas de negocio

- **Prerrequisito estricto de cuenta habilitada (decisión 154):** solo pueden autenticarse con Google usuarios `User` existentes con `role = teacher` o `role = student` cuyo `Student.approval_status = approved`. El sistema jamás crea cuentas nuevas ni aprueba solicitudes a través de Google.
- **Prioridad de validaciones en callback (decisiones 94 y 154):**
  1. Disponibilidad del proveedor (`GOOGLE_*` configurados) → `OAUTH_PROVIDER_DISABLED`.
  2. Cancelación explícita de Google (`error=access_denied`) → `OAUTH_CANCELLED`.
  3. Integridad de cookie cifrada `${COOKIE_PREFIX}oauth_state`, caducidad (`10 min`) y coincidencia constante de `state` → `OAUTH_FAILED`.
  4. Intercambio PKCE (`S256`) y verificación RS256 de `id_token` (`iss`, `aud`, `exp`, `nonce`, `sub`) → `OAUTH_FAILED`.
  5. Verificación estricta `email_verified === true` → `OAUTH_EMAIL_UNVERIFIED`.
  6. Resolución de cuenta: primero por `UserOAuthAccount('google', sub)`; si no existe, por `User.email` normalizado (minúsculas y recorte exterior, decisión 59). Si no existe `User` o su rol es `parent`/`admin` → `OAUTH_ACCOUNT_NOT_FOUND`.
  7. Si el usuario resuelto por correo ya tiene otro `UserOAuthAccount('google', otroSub)` → `OAUTH_ACCOUNT_CONFLICT`.
  8. Bloqueo de cuenta: si `locked_until > now()` → `AUTH_ACCOUNT_LOCKED` (precede a aprobación, sin modificar contador/plazo); si `locked_until <= now()`, se limpia antes de seguir.
  9. Aprobación de alumno: si `role = student` y `approval_status !== approved` → `ACCOUNT_PENDING_APPROVAL`.
  10. Vinculación (si no existía), creación de `AuthSession` (30 d `teacher` / 90 d `student`) y emisión de cookies de SPEC-02.
- **Unicidad de vínculos:** un `provider_account_id` de Google solo puede vincularse a un `User` globalmente (`@@unique([provider, provider_account_id])`), y un `User` solo puede tener una cuenta de Google vinculada a la vez (`@@unique([user_id, provider])`).
- **Desvinculación por cambio de correo (decisiones 62, 63 y 154):** cualquier actualización de `User.email` (por OTP del estudiante o cambio administrativo de la profesora) elimina `UserOAuthAccount` de ese usuario dentro de la misma transacción. El restablecimiento de contraseña (`reset-password`) revoca sesiones (`SPEC-02 RF-12`) pero conserva el vínculo Google porque el correo no cambió.
- **Selector de cuenta en tablets compartidas:** la URL de autorización incluye siempre `prompt=select_account` para evitar que Google seleccione silenciosamente la cuenta del hermano o estudiante anterior en un dispositivo compartido.
- **Límites de tasa (decisiones 64 y 148):** `GET /api/v1/auth/google` y `GET /api/v1/auth/google/callback` utilizan la cubeta NAT de acceso escolar (`120 / min` por IP) más un tope de inicio en `/auth/google` de `60 / 15 min` por IP, evaluados en memoria en la instancia única de Render.
- **Caché de JWKS de Google:** las claves públicas RS256 de `https://www.googleapis.com/oauth2/v3/certs` se cachean en memoria respetando `Cache-Control: max-age` (mínimo 5 min, máximo 24 h); ante un `kid` desconocido se realiza como máximo un refresco inmediato (con cooldown anti-abuso de 60 s) antes de rechazar con `OAUTH_FAILED`.

```mermaid
stateDiagram-v2
  [*] --> InicioGoogle: GET /auth/google
  InicioGoogle --> RedireccionGoogle: state + PKCE + cookie cifrada
  RedireccionGoogle --> Callback: GET /auth/google/callback
  Callback --> ErrorLogin: cancelado / state o token invalido / email_verified!=true
  Callback --> ResolucionCuenta: id_token RS256 valido
  ResolucionCuenta --> ErrorLogin: no existe / conflicto / bloqueado / pendiente
  ResolucionCuenta --> SesionEmitida: teacher o student approved
  SesionEmitida --> DestinoApp: cookies httpOnly + 302 a safeNext
  ErrorLogin --> PantallaLogin: 302 a /login?oauthError=CODE
```

## 5. Contrato de API

Todos los endpoints viven bajo `/api/v1`, están decorados con `@Public()` y `@UseInterceptors(NoCacheInterceptor)` (`Cache-Control: no-store`). No reciben `organization_id`, `role`, `score` ni marcas de tiempo del cliente.

| Método y ruta | Acceso / entrada | Respuesta de éxito | Respuesta de error |
| --- | --- | --- | --- |
| `GET /api/v1/auth/google` | Público; query opcional `?next=/ruta` (saneada: solo ruta interna fuera de `/login`, `/registro`, `/recuperar*`, `/restablecer*`; inválida → `/inicio`) | `302 Found` hacia `https://accounts.google.com/o/oauth2/v2/auth?...` + `Set-Cookie: ${COOKIE_PREFIX}oauth_state=<AEAD>; HttpOnly; SameSite=Lax; Path=/api/v1/auth/google; Max-Age=600` (+ `Secure` fuera de local HTTP) + `Cache-Control: no-store` | Si deshabilitado: `302` a `${WEB_BASE_URL}/login?oauthError=OAUTH_PROVIDER_DISABLED`. Si supera rate limit: `429 RATE_LIMITED` + `Retry-After`. |
| `GET /api/v1/auth/google/callback` | Público; query `code`, `state` (o `error`) + cookie `${COOKIE_PREFIX}oauth_state` | `302 Found` hacia `${WEB_BASE_URL}${safeNext}` + limpieza de `${COOKIE_PREFIX}oauth_state` + emisión de cookies `${COOKIE_PREFIX}access_token`, `${COOKIE_PREFIX}refresh_token` y `${COOKIE_PREFIX}session_hint=1` + `Cache-Control: no-store` + `Referrer-Policy: no-referrer` | `302 Found` hacia `${WEB_BASE_URL}/login?oauthError=<CODE>` (+ `&next=...` si `safeNext !== '/inicio'`) + limpieza de `${COOKIE_PREFIX}oauth_state` + `Cache-Control: no-store` + `Referrer-Policy: no-referrer`. Rate limit: `429 RATE_LIMITED` + `Retry-After`. |

Endpoints existentes modificados sin cambiar su forma JSON de entrada ni salida:

- `POST /api/v1/me/email-change/confirm` (`student`, SPEC-02): además de actualizar `User.email` y revocar demás sesiones, elimina `UserOAuthAccount` del usuario dentro de la misma transacción.
- `POST /api/v1/students/:id/change-email` (`teacher`, SPEC-03): además de actualizar `User.email`, registrar `AuditLog` y revocar sesiones, elimina `UserOAuthAccount` del estudiante dentro de la misma transacción.
- `DELETE /api/v1/students/:id` (`teacher`, SPEC-05): incluye eliminación explícita de `UserOAuthAccount` antes de eliminar `Student` y `User`.

**Códigos `oauthError` nuevos (a sincronizar en `architecture §13` y `apps/web/src/lib/auth-errors.ts`):**

| `code` | Condición |
| --- | --- |
| `OAUTH_PROVIDER_DISABLED` | Google OAuth no está configurado en el servidor |
| `OAUTH_CANCELLED` | El usuario canceló la autorización en Google (`error=access_denied`) |
| `OAUTH_FAILED` | Cookie/state inválido o expirado, fallo de red con Google o `id_token` inválido |
| `OAUTH_EMAIL_UNVERIFIED` | Google devolvió `email_verified !== true` |
| `OAUTH_ACCOUNT_NOT_FOUND` | El correo verificado no corresponde a una cuenta habilitada (`teacher`/`student`) |
| `OAUTH_ACCOUNT_CONFLICT` | La cuenta de Upward English ya está vinculada a otro `sub` de Google |

Se reutilizan sin cambios los códigos ya existentes `ACCOUNT_PENDING_APPROVAL`, `AUTH_ACCOUNT_LOCKED` y `RATE_LIMITED`.

**Contratos compartidos (`packages/shared`):** se exporta `OAuthProvider = { google: 'google' } as const` (y su tipo) en `packages/shared/src/enums.ts` alineado con el enum de Prisma.

## 6. Modelo de datos

Cambio aditivo mediante una nueva migración de Prisma Migrate (sin alterar migraciones previas) sobre [schema.prisma](../apps/api/prisma/schema.prisma), respetando las reglas de `architecture §6.2–§6.5` y decisión 67:

- **Enum nuevo `OAuthProvider`:** valor inicial `google`.
- **Modelo nuevo `UserOAuthAccount` (`@@map("user_oauth_accounts")`):**
  - `id String @id @default(uuid()) @db.Uuid`
  - `organization_id String @db.Uuid`
  - `user_id String @db.Uuid`
  - `provider OAuthProvider`
  - `provider_account_id String`
  - `created_at DateTime @default(now()) @db.Timestamptz`
  - `updated_at DateTime @updatedAt @db.Timestamptz`
  - Relaciones con `onDelete` explícito:
    - `organization Organization @relation(fields: [organization_id], references: [id], onDelete: Restrict)`
    - `user User @relation(fields: [user_id], references: [id], onDelete: Cascade)`
  - Restricciones e índices:
    - `@@unique([provider, provider_account_id])` (unicidad global de cuenta externa)
    - `@@unique([user_id, provider])` (una sola cuenta Google por usuario)
    - `@@index([organization_id, user_id])` (consulta y borrado filtrados por tenant)
- **Modelos relacionados actualizados:** `Organization` y `User` añaden la relación inversa `oauth_accounts UserOAuthAccount[]`. `User.password_hash` permanece `String` obligatorio (`NOT NULL`). No se almacenan correos duplicados ni tokens de Google en base de datos.
- **Pruebas de esquema (`apps/api/test/schema.spec.ts`):** se actualiza el conteo total de 25 a 26 modelos (25 modelos de tenant con `organization_id` obligatorio + `Organization`), conservando todas las aserciones de entidades retiradas y `onDelete` explícito.

## 7. Interfaz

| Ruta | Perfil | Cambios de UI y estados |
| --- | --- | --- |
| `/login` | Público (neutro para profesora, Kids y Teens) | Cuando `GOOGLE_OAUTH_ENABLED=true` en el entorno web (`apps/web/src/app/(public)/login/page.tsx` RSC), se muestra debajo del formulario de correo/contraseña un separador visual «o» y el botón secundario **«Iniciar sesión con Google»** con icono SVG local en línea (`aria-hidden="true"`). Estado cargando: cambia texto a «Redirigiendo a Google…», deshabilita el botón y marca `aria-busy="true"`. Estado error: muestra `<AuthAlert>` con el mensaje en español correspondiente a `?oauthError=`. Estado éxito: navegación directa del navegador hacia `safeNext` (`/inicio` por defecto) sin parpadeo ni segundo paso. |

- **Navegación y clics:** `/login` no cuenta en los techos pedagógicos; el acceso con Google toma 1 clic en Upward English + selección de cuenta en Google → destino directo `/inicio`.
- **Diferencias Kids / Teens / Docente:** `/login` es pantalla pública neutral (SPEC-02 §7); tras la redirección a `/inicio`, cada perfil recibe su tema habitual (`Kids`, `Teens` o panel docente) al hidratarse la sesión.
- **Mapa de mensajes en español de Colombia (sin detalles técnicos, añadidos a `AUTH_ERROR_MAP`):**
  - `OAUTH_PROVIDER_DISABLED` → «El inicio de sesión con Google no está disponible en este momento. Entra con tu correo y contraseña.»
  - `OAUTH_CANCELLED` → «Cancelaste el inicio de sesión con Google. Puedes intentarlo de nuevo o entrar con tu correo y contraseña.»
  - `OAUTH_FAILED` → «No pudimos completar el inicio de sesión con Google. Inténtalo de nuevo o entra con tu correo y contraseña.»
  - `OAUTH_EMAIL_UNVERIFIED` → «Tu cuenta de Google no tiene el correo verificado. Entra con tu correo y contraseña.»
  - `OAUTH_ACCOUNT_NOT_FOUND` → «No encontramos una cuenta habilitada con ese correo de Google. Si eres estudiante nuevo, regístrate primero con correo y contraseña.»
  - `OAUTH_ACCOUNT_CONFLICT` → «Esta cuenta ya está vinculada a otro acceso de Google. Entra con tu correo y contraseña o habla con tu profesora.»
  - `ACCOUNT_PENDING_APPROVAL`, `AUTH_ACCOUNT_LOCKED` y `RATE_LIMITED` conservan exactamente sus textos vigentes de SPEC-02 §7.
- **Dispositivos y accesibilidad (WCAG 2.2 AA, decisión 133):** prioridad táctil en tablets/smartphones con objetivo `≥ 48 px`, contraste AA en reposo/hover/foco, foco visible por teclado (`Tab` / `Enter` / `Space`), error anunciado en región `role="alert"`, y cero scripts externos.

## 8. Seguridad y privacidad

- **Aislamiento multi-tenant y `TenantContext`:** al igual que `POST /auth/login` (decisión 59), el callback realiza únicamente la búsqueda inicial de resolución de identidad (`UserOAuthAccount` por `(provider, provider_account_id)` o `User` por `email` normalizado) en `TenantContext.runBypass` acotado, y ejecuta inmediatamente todas las comprobaciones, vinculaciones, limpieza de bloqueo y creación de `AuthSession` dentro de `TenantContext.run({ organizationId: user.organization_id })` filtrando explícitamente por `organization_id`. Las eliminaciones por cambio de correo y borrado en cascada exigen siempre `organization_id` y `user_id`.
- **Protección CSRF, fijación e inyección de código:**
  - `state` (256 bits) + `nonce` (256 bits) + PKCE `S256` (`code_verifier` de 256 bits) vinculados a la cookie `HttpOnly`, `SameSite=Lax`, host-only, `Path=/api/v1/auth/google`, cifrada con AES-256-GCM (clave derivada con SHA-256/HKDF desde `JWT_SECRET` y dominio propio de propósito), con expiración estricta de 10 minutos y borrado inmediato al primer uso.
  - Verificación criptográfica completa RS256 de `id_token` mediante JWKS oficial de Google (nunca decodificación sin firma).
  - `redirect_uri` tomado exclusivamente de `GOOGLE_CALLBACK_URL` (nunca de cabeceras `Host` ni parámetros del cliente).
  - Validación de `next` contra open-redirect (solo ruta relativa interna segura).
- **CSP y cookies (decisiones 58, 81, 139, 145 y 154):** cero cambios en `apps/web/src/lib/csp.ts`; `proxy.ts` sigue limitándose a redirigir por rol; las cookies de sesión mantienen `Domain=COOKIE_DOMAIN`, `HttpOnly`, `SameSite=Lax` y `Secure` obligatorio fuera de local HTTP.
- **Privacidad de menores y minimización de datos (CONTEXT §9, §10 y §16):**
  - Scope mínimo `openid email` (no se solicita `profile`, contactos ni acceso offline).
  - No se almacenan tokens de Google ni datos de perfil de Google; solo `(provider, provider_account_id)` vinculado al `User`.
  - Cero PII ni secretos en logs y Sentry: nunca registrar `code`, `id_token`, `access_token`, `code_verifier`, `state`, `email`, `name` ni `sub`. Solo códigos de error normalizados e IDs internos no sensibles.
  - En tablets compartidas: `prompt=select_account` en Google, reconciliación de `isLogoutPending()` antes de iniciar OAuth, y limpieza automática de IndexedDB de otros usuarios + difusión de época entre pestañas al hidratar la sesión tras el callback.
- **Mapa de controles (`architecture §8.1`):** extiende las filas de cookies `httpOnly`, cuenta bloqueada hasta aprobación, cambio de correo verificado/administrativo, rate limiting, RBAC/tenant, borrado en cascada, secretos en variables de entorno y errores sin detalles técnicos.

## 9. Pruebas

Plan de verificación automatizada (cada prueba nombrada con prefijo `SPEC-13 RF-n:`; el intercambio de código y las JWKS de Google se simulan en el límite HTTP externo usando claves RSA efímeras reales en pruebas):

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Integración API | `SPEC-13 RF-1: GET /auth/google emite cookie cifrada AES-256-GCM, PKCE S256, state, nonce, prompt=select_account y redirige a OAUTH_PROVIDER_DISABLED si no está configurado` |
| RF-2 | Integración API | `SPEC-13 RF-2: callback rechaza cancelación, cookie ausente/corrupta/expirada, state discordante, fallo de token y firma/iss/aud/exp/nonce inválidos limpiando cookie` |
| RF-3 | Integración API | `SPEC-13 RF-3: callback rechaza email_verified falso/ausente (OAUTH_EMAIL_UNVERIFIED) y correo inexistente o rol reservado sin crear User ni Student` |
| RF-4 | Integración API (PostgreSQL 18) | `SPEC-13 RF-4: callback vincula UserOAuthAccount idempotentemente para teacher y student approved, crea AuthSession y emite cookies estándar sin guardar tokens de Google` |
| RF-5 | Integración API (PostgreSQL 18) | `SPEC-13 RF-5: callback respeta locked_until activo (AUTH_ACCOUNT_LOCKED), limpia bloqueo vencido, rechaza pending_approval y bloquea OAUTH_ACCOUNT_CONFLICT` |
| RF-6 | Integración API (PostgreSQL 18) | `SPEC-13 RF-6: cambio de correo por OTP y cambio administrativo docente eliminan UserOAuthAccount en la misma transacción e impiden acceso con el Google previo` |
| RF-7 | Unitaria / Integración API (PostgreSQL 18) | `SPEC-13 RF-7: schema.spec.ts valida 26 modelos con organization_id y onDelete; borrado en cascada y rechazo no dejan huérfanos y login clásico sigue intacto` |
| RF-8 | Integración API / Unitaria Config | `SPEC-13 RF-8: cubeta NAT escolar permite ráfaga de aula sin 429 prematuro, aplica 429 + Retry-After en abuso, y validateEnvironment rechaza configuración parcial sin exponer valores` |
| RF-9 | Unitaria Web / Playwright E2E + Axe | `SPEC-13 RF-9: /login renderiza botón accesible >=48px, reconcilia logout_pending, traduce solo códigos allowlist de oauthError, limpia URL y pasa axe WCAG 2.2 AA con 0 violaciones` |
| RF-10 | Integración API / Web / Guardrails | `SPEC-13 RF-10: csp.ts sin dominios de Google, cero PII/tokens en logs, purga de IndexedDB en cambio de cuenta tras callback, check-guardrails.mjs 0 errores y Worker < 3 MB gzip` |

**Validación manual en entorno real (`https://upwardenglish.app`, tras configurar credenciales de Google Cloud Console):**

- Probar en navegador móvil/tablet (Android Chrome y Safari/iOS) acceso con una cuenta de profesora y una cuenta de alumno aprobado, cancelación en Google, correo no registrado y cambio de alumno en el mismo dispositivo verificando `prompt=select_account` y limpieza de caché/IndexedDB.

## 10. Fuera de alcance y decisiones diferidas

- **Creación automática de cuentas o auto-registro con Google:** excluido explícitamente por decisión 154; el registro autónomo con T&C y aprobación docente en `/registro` sigue siendo la única vía de alta (decisión 33).
- **Cuentas sin contraseña (`password_hash` nullable):** excluido por decisión 154; la contraseña sigue siendo obligatoria como respaldo y control operativo.
- **Gestión manual de vínculos OAuth en `/perfil` (vincular/desvincular manualmente):** diferido; en esta etapa la vinculación es automática en el primer acceso verificado y la desvinculación es automática al cambiar `User.email`.
- **Google One Tap / SDK cliente (`gsi/client`) / ventanas emergentes o iframes:** excluido por decisión 154 para preservar CSP estricta y compatibilidad en tablets/PWAs.
- **Otros proveedores OAuth (Microsoft, Apple, GitHub) o multi-organización (`P-5`):** diferidos a Fase 2 ([CONTEXT §2.2](../.agents/CONTEXT.md#22-fase-2--academia)).
- **Upgrade audiovisual de microjuegos (`QOL-02`, decisión 155):** se especificará en `SPEC-14`.
- **Elementos de [CONTEXT §2.4](../.agents/CONTEXT.md#24-explícitamente-fuera-del-piloto--decidido):** siguen fuera de alcance.

## 11. Preguntas abiertas

**Ninguna pregunta funcional bloqueante.** La decisión 154 ([CONTEXT §14 Ronda 23](../.agents/CONTEXT.md#ronda-23--2026-12-16-corrección-prop-s11-02-decisiones-pedagógicas-y-evolución-post-lanzamiento)) define el alcance y las reglas de producto, y no hay pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md#15-pendientes-abiertos).

**Prerrequisitos operativos para activar en producción (`https://upwardenglish.app`):** no bloquean la aprobación del contrato ni la implementación/pruebas automatizadas (la API arranca con Google OAuth desactivado si faltan las variables), pero son necesarios antes de encender el botón en producción:

| Prerrequisito operativo | Detalle | Responsable | Momento exigible |
| --- | --- | --- | --- |
| Cliente OAuth 2.0 en Google Cloud Console | Crear cliente Web con pantalla de autorización en producción (scope mínimo `openid email`) y Redirect URI autorizada `https://api-staging.upwardenglish.app/api/v1/auth/google/callback` (y `http://localhost:3001/api/v1/auth/google/callback` para local) | Líder del proyecto | Antes de activar el botón en producción |
| Variables en Render y Cloudflare Workers | Cargar `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_CALLBACK_URL` en Render (`upward-english-api-staging`, entorno consolidado de producción por decisión 150) y `GOOGLE_OAUTH_ENABLED=true` en `apps/web/wrangler.jsonc` | Líder del proyecto / equipo técnico | Al cerrar `ENG-184` para activación en producción |

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-16 | Creación del borrador y pase a `En revisión`: 10 RF, reglas de negocio, contrato HTTP OAuth 2.0 + PKCE, modelo `UserOAuthAccount`, interfaz `/login`, seguridad, plan de pruebas y prerrequisitos operativos | Tarea SPEC-13 del taskboard; materializa decisión 154 (`QOL-01`) para aprobación del líder antes de iniciar ENG-180 a ENG-184 |
| 2026-12-16 | Estado En revisión → Aprobada | Aprobación explícita del líder del proyecto; implementación (`ENG-180` a `ENG-184`) en espera de configuración de Google OAuth |
| 2026-12-16 | Estado Aprobada → Implementada | Implementación completa de `ENG-180` a `ENG-184` y verificación automatizada de `RF-1` a `RF-10` (PostgreSQL 18 + PKCE/RS256, Web + Playwright `axe` WCAG 2.2 AA, Worker `< 3 MB` gzip y guardrails `0` errores); pendiente validación manual en `https://upwardenglish.app` tras cargar credenciales en Render |
