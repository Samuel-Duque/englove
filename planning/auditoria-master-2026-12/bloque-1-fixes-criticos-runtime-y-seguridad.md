# Bloque 1 — Fixes Críticos de Runtime, Integridad y Seguridad

- **Estado:** B1-01 a B1-11 implementados en `work/desarrollo`. Falta la verificación con PostgreSQL y MinIO descrita al final.
- **Alcance original:** ejecución local, Service Worker, integridad de transacciones y audios, seguridad y acceso desde redes escolares. Los hallazgos y las ubicaciones del código corresponden a `master@ce49510`, antes de las correcciones y la reorganización del bloque 3.
- **Fuera de alcance:** Limpieza de código muerto y actualización de dependencias ([Bloque 2](./bloque-2-limpieza-codigo-muerto-y-dependencias.md)), optimizaciones estructurales de `turbo.json` o escalado multi-colegio ([Bloque 3](./bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md)).
- **Regla de cierre (Etapa 12, decisiones 127–129):** Cada tarea debe incluir su prueba de regresión nombrada por el ID del hallazgo (ej. `B1-03`, `B1-05`).

---

## Hallazgos originales en `ce49510`

| ID | Severidad | Área | Problema concreto | Archivo principal |
| :--- | :---: | :--- | :--- | :--- |
| `B1-01` | **Crítica** | Frontend / Dev | `dev:vinext` devuelve `HTTP 500: WeakRef is not defined` en todas las rutas SSR | [wrangler.jsonc](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/wrangler.jsonc#L5-L8) |
| `B1-02` | **Crítica** | PWA / Workers | `GET /sw.js` sirve `DEV_SW_FALLBACK` en Cloudflare Workers y `NEXT_PUBLIC_APP_VERSION` queda fija en `0.0.1` | [route.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/sw.js/route.ts#L16-L36) |
| `B1-03` | **Alta** | API / Prisma | Lectura fuera de `tx` dentro de `$transaction` provoca lectura obsoleta y deadlock de pool | [students.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/students/students.service.ts#L845-L863) |
| `B1-04` | **Alta** | Media / R2 | `probeDuration` borra el staging en R2 antes del commit en BD y usa un `Map` compartido | [media.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/media/media.service.ts#L610-L674) |
| `B1-05` | **Alta** | Seguridad | `cleanupExpired` purga buckets de rate-limit a los 10 min rompiendo ventanas de 15 y 60 min | [rate-limiter.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/rate-limiting/rate-limiter.service.ts#L84-L92) |
| `B1-06` | **Alta** | Disponibilidad | Rate limit por IP bloquea aulas de 20–30 alumnos detrás de NAT escolar al entrar o refrescar | [auth.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/auth/auth.service.ts#L319) |
| `B1-07` | **Alta** | Seguridad / DoS | `submitEvents` permite crecimiento ilimitado de `Attempt.payload` JSONB | [attempts.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/attempts/attempts.service.ts#L1063-L1098) |
| `B1-08` | **Media** | Seguridad Web | CSP permite `https:` abierto en `connect-src`/`img-src`/`media-src` y omite `Permissions-Policy` / HSTS | [proxy.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/proxy.ts#L23-L46) |
| `B1-09` | **Media** | Seguridad / Auth | Filtro `G-A06` omitido en `resources`, `connect` anidado en Prisma, `role` en `/me` y `login-client.tsx` | [resources.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/resources/resources.service.ts#L234-L239) |
| `B1-10` | **Media** | Operación API | Cron ignora `pending_upload_ttl_days`, extensión `.webm` hardcodeada, `setTimeout` sin limpiar y logs 500 opacos | [maintenance.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/maintenance/maintenance.service.ts#L85) |
| `B1-11` | **Baja** | UX / A11y | `prefers-reduced-motion` Kids sin `!important`, `min-h-6` en 3 juegos y texto duplicado en `/offline` | [globals.css](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/globals.css#L265-L267) |

---

## Plan aplicado el 8 de diciembre

### `B1-01` — Reparar arranque SSR de `dev:vinext` (`WeakRef is not defined`)
- **Evidencia:** Al navegar a `/`, `/login`, `/registro`, `/recuperar-contrasena` u `/offline` bajo `pnpm --filter @upward-english/web dev:vinext`, todas las páginas fallan con `HTTP 500` porque `react-server-dom-webpack@19.3.1` invoca `WeakRef` en un runtime `workerd` configurado con `compatibility_date: "2024-09-23"` ([wrangler.jsonc](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/wrangler.jsonc#L5-L8)). Además, alternar `next dev` y `vite` muta [next-env.d.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/next-env.d.ts#L1-L7).
- **Acción:**
  1. Actualizar `compatibility_date` en [apps/web/wrangler.jsonc](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/wrangler.jsonc#L5-L8) a una fecha vigente soportada por la versión instalada de `wrangler`/`workerd` (y verificar que `WeakRef` quede habilitado sin flags obsoletos).
  2. Definir estrategia única para desarrollo local (`dev` vs `dev:vinext` en [apps/web/package.json](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/package.json#L7-L14)) para que [next-env.d.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/next-env.d.ts#L1-L7) no quede sucio en `git status`.
- **Prueba requerida:** Arrancar `dev:vinext` y verificar `HTTP 200` sin errores de consola en `/`, `/login` y `/offline` en el navegador.

### `B1-02` — Servir el Service Worker real de Serwist en Cloudflare Workers e inyectar versión
- **Evidencia:** En `wrangler dev`, `GET /sw.js` devuelve `DEV_SW_FALLBACK` (solo listener `SKIP_WAITING`) porque [route.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/sw.js/route.ts#L16-L36) busca `dist/client/sw.js` con `fs.existsSync(...)`, inexistente en el isolate de Cloudflare Workers. Además, [apps/web/package.json](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/package.json#L3) mantiene `"version": "0.0.1"` y [.github/workflows/ci.yml](../../.github/workflows/ci.yml#L206-L219) no inyecta `NEXT_PUBLIC_APP_VERSION` (solo `DEPLOY_COMMIT`), dejando fija la revisión de `/offline` en [vite.config.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/vite.config.ts#L10-L45).
- **Acción:**
  1. Garantizar que el asset compilado `dist/client/sw.js` se sirva directamente desde el binding `ASSETS` de Cloudflare Workers (o que el handler lea vía `env.ASSETS.fetch(...)` cuando esté disponible) manteniendo `Cache-Control: no-cache, no-store, must-revalidate` y `Service-Worker-Allowed: /` (p. ej. mediante `apps/web/public/_headers` y ajuste de `route.ts`).
  2. Conservar la prohibición de `self.skipWaiting()` automático (Decisión `135`).
  3. Pasar `NEXT_PUBLIC_APP_VERSION` (o leer `DEPLOY_COMMIT` / versión SemVer del release) en [ci.yml](../../.github/workflows/ci.yml#L206-L219) y [vite.config.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/vite.config.ts#L10-L45) para que la revisión de `/offline` rote en cada despliegue.
- **Prueba requerida:** Regresión unitaria de `route.ts` / `_headers` + verificación en `wrangler dev` de que `GET /sw.js` entrega el bundle Serwist real (no `DEV_SW_FALLBACK`) con las cabeceras requeridas.

### `B1-03` — Corregir lectura fuera de `tx` dentro de `$transaction` (lectura obsoleta y deadlock)
- **Evidencia:** En [students.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/students/students.service.ts#L845-L863) (`transferStudentGroup`) y [L756](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/students/students.service.ts#L756), así como en [groups.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/groups/groups.service.ts#L231) (`archiveGroup`), se ejecutan mutaciones sobre `tx` y antes de cerrar la transacción se llama a `this.getStudent(...)` / `this.getGroup(...)`, que consultan usando `this.prisma` (segunda conexión del pool `max: 5` bajo `READ COMMITTED`).
- **Acción:**
  1. Mover el `return this.getStudent(...)` / `return this.getGroup(...)` **fuera** del bloque `this.prisma.$transaction(...)` (después del `await this.prisma.$transaction(...)`), o pasar `tx` explícitamente a la lectura interna.
  2. Auditar cualquier otra llamada a métodos `this.get*` dentro de `$transaction` en `apps/api/src/`.
- **Prueba requerida:** Test de regresión `B1-03` verificando que `PUT /api/v1/students/:id/group` devuelve el **nuevo** `groupId` tras transferir y que 5+ transferencias concurrentes con `max: 5` no bloquean el pool.

### `B1-04` — Evitar pérdida de audio en R2 antes del commit en BD (`confirmUpload`)
- **Evidencia:** [media.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/media/media.service.ts#L1399-L1410) borra el objeto staging `key` en R2 dentro de `probeDuration` y guarda el resultado en el mapa en memoria `frozenProbeByKey` **antes** de que [L645-L674](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/media/media.service.ts#L645-L674) ejecute la transacción SQL. Un fallo transitorio en Neon deja el audio borrado de R2 y el intento atascado en `409 MEDIA_NOT_UPLOADED`.
- **Acción:**
  1. Devolver `{ duration, confirmedKey, sha256, byteLength }` directamente como valor de retorno de `probeDuration` (eliminando el estado compartido mutable `frozenProbeByKey`).
  2. Ejecutar `await this.deleteFile(originalStagingKey)` **únicamente después** de que el `$transaction` confirme `status = ready` con `key = confirmedKey`. Si el `$transaction` falla, limpiar el `_confirmed_*` huérfano y conservar el staging original para permitir reintento.
- **Prueba requerida:** Test unitario `B1-04` simulando fallo del `$transaction` tras `probeDuration` y comprobando que el objeto staging original NO se borra y que un segundo `confirmUpload` tiene éxito.

### `B1-05` — Corregir purga prematura de ventanas de rate-limit en `RateLimiterService`
- **Evidencia:** [rate-limiter.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/rate-limiting/rate-limiter.service.ts#L84-L92) elimina cualquier registro con `now - record.lastUpdated > 10 * 60 * 1000`, mientras `auth.service.ts` usa ventanas de `15 min` (`login:ip`) y `60 min` (`signup:ip`, `forgot:ip`, `forgot:email`, `email_change:user`). Un atacante espera 10 min + 1 s y reinicia su cuota horaria.
- **Acción:**
  1. Almacenar `windowMs` (o `maxWindowMs`) en `RateRecord` al registrar cada hit.
  2. En `cleanupExpired()`, eliminar solo cuando `now - record.lastUpdated > record.windowMs`.
- **Prueba requerida:** Test unitario `B1-05` con reloj simulado (`vi.useFakeTimers`) avanzando 11 minutos en un bucket de 60 minutos y comprobando que el límite sigue vigente.

### `B1-06` — Eliminar auto-DoS en aulas escolares detrás de NAT (`login`, `signup`, `/auth/refresh`)
- **Evidencia:** En un aula con 20–30 alumnos compartiendo una misma IP pública NAT:
  - `login:ip:${ip}` en [auth.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/auth/auth.service.ts#L319) bloquea al estudiante #11 tras `10` logins exitosos en 15 minutos.
  - `signup:ip:${ip}` ([L790](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/auth/auth.service.ts#L790)) bloquea el registro grupal tras `10/hora`.
  - [rate-limiter.guard.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/rate-limiting/rate-limiter.guard.ts#L66-L71) aplica `30 req/min` por IP a cualquier request sin cookie `access_token`, incluyendo `POST /auth/refresh` cuando caduca el access token de 15 min y `GET /auth/session`.
- **Acción:**
  1. Contabilizar `login:ip` únicamente ante intentos fallidos (o elevar techo IP acorde al aula y mantener el límite estricto por `ip + email` / `failed_login_count` en usuario).
  2. Ajustar `RateLimiterGuard` para que `POST /auth/refresh` y `GET /auth/session` tengan una cubeta compatible con oleadas simultáneas de 30–50 alumnos tras un único NAT escolar (y elevar `signup:ip` con protección anti-abuso equilibrada).
- **Prueba requerida:** Test de regresión `B1-06` simulando 30 alumnos autenticándose y refrescando sesión desde la misma IP sin `429`, manteniendo bloqueo ante fuerza bruta contra un mismo correo/IP fallida.

### `B1-07` — Acotar tamaño acumulado de `Attempt.payload` en `submitEvents`
- **Evidencia:** [attempts.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/attempts/attempts.service.ts#L1063-L1098) limita cada evento individual (`10 KB`) y el total de `processedEventIds` (`10.000`), pero `answers[ev.itemId] = { ...existing, ...ev.answer }` no valida el peso total del JSON acumulado, permitiendo inflar una fila `attempts.payload` a decenas de MB.
- **Acción:** Validar antes de `tx.attempt.update(...)` el número máximo de claves en `answers` (alineado con `completeAttempt`, ej. `<= 200` ítems) y el tamaño JSON serializado total de `payload` (ej. `<= 128 KB`), rechazando excesos con `422 VALIDATION_ERROR`.
- **Prueba requerida:** Test de regresión `B1-07` verificando rechazo `422` cuando la suma acumulada supera el límite sin romper intentos válidos multi-evento.

### `B1-08` — Endurecer CSP y cabeceras HTTP en `proxy.ts`
- **Evidencia:** [proxy.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/proxy.ts#L23-L46) permite `connect-src 'self' https: wss:`, `img-src 'self' data: blob: https:`, `media-src 'self' blob: https:`, mantiene orígenes de `fonts.googleapis.com` y `fonts.gstatic.com` ya innecesarios (fuentes locales vía `vinext`), y no envía `Permissions-Policy` ni `Strict-Transport-Security`.
- **Acción:**
  1. En `staging`/`production`, restringir `connect-src` y `media-src` al origen configurado de `API_URL` y al host de R2 (`https://*.r2.cloudflarestorage.com`) en vez de `https:` abierto.
  2. Retirar `https://fonts.googleapis.com` y `https://fonts.gstatic.com` de `style-src` / `font-src` (también en [sw.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/sw.ts#L78-L91)).
  3. Añadir `Permissions-Policy: microphone=(self), camera=(), geolocation=()` y `Strict-Transport-Security` cuando `appEnv !== 'local'`.
- **Prueba requerida:** Actualizar/ampliar `apps/web/test/proxy-routing.spec.ts` verificando las directivas exactas en `local`, `staging` y `production`.

### `B1-09` — Cierre de brechas menores de Tenant, Auth y Cookies
- **Evidencia y acción puntual por archivo:**
  1. [resources.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/resources/resources.service.ts#L234-L239): añadir `organization_id: organizationId` explícito en `where` de `externalResource.update` (`G-A06`).
  2. [tenant-prisma.extension.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/tenant/tenant-prisma.extension.ts#L201-L267) y [L441](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/tenant/tenant-prisma.extension.ts#L441): validar referencias `connect` / `connectOrCreate` en `applyTenantCreate` o documentar restricción de alcance, y exigir en `assertRawQueryTenantScope` coincidencia más estricta (no solo `SELECT organization_id`) sobre consultas no de sistema.
  3. [me.controller.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/auth/me.controller.ts#L45): decorar explícitamente con `@Roles(Role.student)` (o discriminar respuesta de perfil docente sin payload sintético de alumno).
  4. [jwt-auth.guard.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/guards/jwt-auth.guard.ts#L154): resolver `role` desde `session.user.role` en BD en vez de confiar solo en el claim del JWT.
  5. [identity.utils.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/utils/identity.utils.ts#L60): documentar y verificar en staging si `api.upwardenglish.app` operará DNS-only (nube gris) o tras proxy Cloudflare (nube naranja) para fijar `TRUST_PROXY` correctamente.
  6. [login-client.tsx](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/%28public%29/login/login-client.tsx#L80): alinear fallback local de `COOKIE_PREFIX` a `"upward_english_local_"` igual que `proxy.ts`.
- **Prueba requerida:** Pruebas unitarias en `resources.spec.ts`, `wp02-security-regression.postgres.spec.ts` / `jwt-auth.guard` y `auth-forms.spec.ts`.

### `B1-10` — Correcciones operativas de mantenimiento, descarga raw, health y filtro 500
- **Evidencia y acción:**
  1. [maintenance.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/maintenance/maintenance.service.ts#L85) y [L227](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/maintenance/maintenance.service.ts#L227): leer `pending_upload_ttl_days` de `featureFlagsService.getConfiguration(org.id)` en lugar de `sevenDaysAgo` fijo.
  2. [media.service.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/media/media.service.ts#L758): derivar extensión real según `asset.mime_type` (`.mp4`, `.ogg`, `.webm`) al servir `format === 'raw'`.
  3. [health.controller.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/health/health.controller.ts#L20-L27): limpiar el `setTimeout` de 5 s en `finally`.
  4. [all-exceptions.filter.ts](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/api/src/common/all-exceptions.filter.ts#L160): registrar en log interno de servidor el nombre de clase de error y código técnico (sin PII ni volcado al cliente HTTP) para poder diagnosticar 500 en producción.
- **Prueba requerida:** Tests unitarios en `maintenance.spec.ts`, `media.spec.ts` y `health.spec.ts`.

### `B1-11` — Ajustes puntuales UX / A11y detectados
- **Evidencia y acción:**
  1. [globals.css](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/globals.css#L265-L267): homologar la regla `@media (prefers-reduced-motion: reduce)` de `.student-shell-kids` con Teens (`animation: none !important; transition: none !important;`).
  2. [DragDropGame.tsx](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/components/activities/games/DragDropGame.tsx#L431), [MatchGame.tsx](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/components/activities/games/MatchGame.tsx#L370) y [OrderWordsGame.tsx](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/components/activities/games/OrderWordsGame.tsx#L625): reemplazar clases base `min-h-6 min-w-6` por `min-h-12 min-w-12` (`48×48 px` garantizados independientemente del CSS module padre).
  3. [offline-client.tsx](https://github.com/Samuel-Duque/englove/blob/ce49510c1c1e0c2acca0c514a4f19cd85ea22992/apps/web/src/app/offline/offline-client.tsx#L48-L58): evitar repetir exactamente el texto del `<h1>` al inicio del `<p>` en Kids/Teens.
- **Prueba requerida:** `microgames-components.spec.ts` y verificación visual en navegador sobre `/offline`.

---

## Verificación del bloque (Checklist DoD)

- [x] `pnpm guardrails` (`--all` y `--self-check`) → `0` errores (`24` avisos legítimos, `75` supresiones; `148` decisiones y `37/37` reglas sincronizadas).
- [x] `pnpm lint` y `pnpm typecheck` → `100 %` en verde (`4/4` tareas de lint y `6/6` tareas de typecheck).
- [x] `pnpm --filter @upward-english/shared test` (`5/5` archivos, `71/71` tests) y `pnpm --filter @upward-english/web test` (`29/29` archivos, `306/306` tests) → `100 %` en verde.
- [x] `pnpm --filter @upward-english/api test` (modo unitario local) → `38/38` archivos unitarios en verde (`445/445` tests, incluidas regresiones unitarias `B1-03` a `B1-10`).
- [ ] Con Docker local activo (`postgres:18` + `minio`), `REQUIRE_POSTGRES_TESTS=1 RUN_AUDIT_MIGRATION_POSTGRES=1 pnpm --filter @upward-english/api test` → **pendiente de entorno con Docker activo** (en esta máquina Windows el motor Docker Desktop no estuvo disponible y se omitieron las `10` suites PostgreSQL/MinIO, `71` tests incluyendo la regresión de concurrencia real `B1-03` en `wp02-security-regression.postgres.spec.ts`).
- [x] `pnpm --filter @upward-english/web test:e2e -- --project=mocked-ci` → `174/174` pruebas Playwright + `axe` WCAG 2.2 AA en verde.
- [x] En navegador nativo: `pnpm --filter @upward-english/web dev:vinext` responde `HTTP 200` sin `WeakRef is not defined` en `/`, `/login`, `/registro`, `/recuperar-contrasena` y `/offline` (sin texto duplicado); y `wrangler dev` entrega en `GET /sw.js` el worker real de Serwist (`Cache-Control: no-cache, no-store, must-revalidate`, `Service-Worker-Allowed: /`) con `0` errores de consola.

---

## Evidencia de ejecución del Bloque 1 (`work/desarrollo`)

- **Fecha de cierre en `work/desarrollo`:** `2026-12-08`
- **Hallazgos implementados y cubiertos con prueba de regresión:** `B1-01` a `B1-11` completos.
- **Compuertas adicionales verificadas:** `check-spec.mjs specs/SPEC-*.md` (`11/11`, `0` errores), `pnpm check:no-db-push` (`OK`), `node --test scripts/ci-pipeline.test.mjs scripts/deploy-render.test.mjs` (`14/14`), `pnpm build` + `node scripts/check-worker-size.mjs` (`Worker gzip: 602952 bytes < 3 MiB`).
- **Pendiente operativo para CI / entorno con Docker:** ejecutar la corrida completa de `apps/api` con PostgreSQL 18 + MinIO activos (`REQUIRE_POSTGRES_TESTS=1 RUN_AUDIT_MIGRATION_POSTGRES=1 pnpm --filter @upward-english/api test`).
