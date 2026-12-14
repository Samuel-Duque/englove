# Bloque 3 — Optimización de Monorepo, PWA, BD, Monolitos y Hoja de Ruta de Escalado

- **Estado en `work/desarrollo` (`2026-12-09`):** **`B3-01` a `B3-06` implementados** (`0dc5242`, `b2c4008`, `7fce562`, `db91f18`, `ada1b74`, `e80f894`, `8f1b7de`, `f0bbda9`); **`B3-07` NO implementado** (conservado estrictamente como hoja de ruta post-piloto pendiente de decisiones nuevas en `CONTEXT.md §14`). Verificados en Docker el 12 de diciembre de 2026: `EXPLAIN ANALYZE` de `B3-04`, `docker build` de `B3-02` y simulacro `k6` bajo límites de Render Starter (`512 MB / 0,5 vCPU`).
- **Objetivo:** Llevar el repositorio a su forma operativa más eficiente dentro de la arquitectura actual (caché Turborepo, 512 MB en Render, precaché PWA en tablets, índices/consultas PostgreSQL 18 y observabilidad piloto) y dejar trazada la hoja de ruta técnica para escalar más allá del piloto (500 → 5.000+ alumnos y multi-colegio).
- **Alcance:** Tareas de optimización pre/post-piloto (`B3-01` a `B3-06`) + guía arquitectónica de escalado (`B3-07`).
- **Regla SDD:** `B3-01` a `B3-05` no alteran invariantes ni reglas de negocio; `B3-06` es refactor interno modular ejecutado sin cambiar contratos HTTP ni UI; **`B3-07` requiere decisiones nuevas aprobadas en [CONTEXT.md](../../.agents/CONTEXT.md) §14** antes de implementarse (p. ej. Redis, workers separados, multi-colegio o `Role.admin`).

---

## Resumen de tareas

| ID | Área | Qué optimiza | Requiere decisión nueva en `CONTEXT §14` |
| :--- | :--- | :--- | :---: |
| `B3-01` | Monorepo (`turbo.json`) | Caché de `db:generate`, `inputs` por tarea, quitar `build` de `test` | No |
| `B3-02` | Render 512 MB y Docker | Contexto `.dockerignore` (-20 MB), digest `@sha256:`, heap `256 MB`, semáforo `probeDuration` y backoff | No |
| `B3-03` | PWA, Landing y Web | Comprimir PNGs landing a WebP/AVIF, excluir `landing/**` del SW + incluir `woff2` (`~2 MB`), chunk `auth-session` | No |
| `B3-04` | PostgreSQL 18 y Prisma | Índices faltantes, timeouts en `pg.Pool`, acotar `StatsService`, `select` mínimos y 1 query en `JwtAuthGuard` | No |
| `B3-05` | Observabilidad piloto | Integrar Sentry (`sendDefaultPii: false`) y métricas de cola/pool/latencia (`ENG-131`) | No |
| `B3-06` | Deuda estructural | Plan de descomposición progresiva de los 6 monolitos > 1.300 líneas (hasta 3.904 líneas) | No |
| `B3-07` | **Escalabilidad Post-Piloto** | Redis, worker de media dedicado, SQL agregaciones/paginación, multi-colegio y multi-docente | **Sí** |

---

## Detalle ejecutable (`B3-01` a `B3-06`)

### `B3-01` — Optimizar pipeline y caché en `turbo.json` (**Implementado en `0dc5242`**)
- **Evidencia original:** En [turbo.json](../../turbo.json), `db:generate` tenía `"cache": false` bloqueando caché de `build` y `typecheck`; `test` dependía de `"build"`; `build.outputs` conservaba `.next/**` muerto; y ninguna tarea filtraba `inputs`.
- **Acción ejecutada:**
  1. Caché habilitada en `db:generate` con `inputs: ["prisma/schema.prisma", "prisma.config.ts"]` y `outputs: ["node_modules/.prisma/**", "$TURBO_ROOT$/node_modules/.pnpm/@prisma+client*/node_modules/.prisma/**"]`.
  2. `test.dependsOn` actualizado de `["build", "^build"]` a `["^build", "db:generate"]` (CI sigue ejecutando `pnpm build` antes de `pnpm test`).
  3. Retirado `.next/**` de `build.outputs`, definido `outputs: []` en `lint`/`typecheck`, añadidos `inputs` acotados y `globalDependencies: [".nvmrc", "pnpm-workspace.yaml"]`. Validado con pruebas en [scripts/ci-pipeline.test.mjs](../../scripts/ci-pipeline.test.mjs).

### `B3-02` — Presupuesto de 512 MB en Render, `MediaService` y Docker (`PERF-MEM-01`) (**Implementado en `b2c4008`**)
- **Evidencia original:** [apps/api/Dockerfile](../../apps/api/Dockerfile) usaba `node:24-alpine` sin digest `@sha256:`, `--max-old-space-size=320` y sin `HEALTHCHECK`; [.dockerignore](../../.dockerignore) no excluía `~20 MB` ajenos a la API; `MediaService.probeDuration` y `processQueue` carecían de límite de concurrencia/backoff.
- **Acción ejecutada:**
  1. Fijado digest `node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4`, `NODE_OPTIONS="--max-old-space-size=256"` y `HEALTHCHECK` contra `/health`.
  2. Excluidos en [.dockerignore](../../.dockerignore) artefactos web, skills, propuestas de diseño, `planning/`, `specs/`, PDFs y reportes Playwright.
  3. Añadidos `OnModuleDestroy`, semáforo `maxConcurrentProbes = 2`, backoff corto (`2 s`, `5 s`) y tope de lote `50` en recuperación al arranque de [MediaService](../../apps/api/src/media/media.service.ts).
  4. Definidos los servicios `upward-english-api-staging` (Free) y `upward-english-api-production` (Starter, instancia única, `autoDeployTrigger: 'off'`) en [render.yaml](../../render.yaml) *(nota operativa vigente del 2026-12-13: producción operará en el **plan gratuito** de todas las plataformas —Render Free, Neon Free, Cloudflare Workers Free, R2 Free, Resend Free y Sentry/GlitchTip Free— **hasta aviso de la profesora**, conservando Starter/Launch/Paid como referencia posterior al aviso)*.

### `B3-03` — Precaché PWA (`~2 MB`), fuentes offline y bundle Web (`PERF-PWA-01`, `PERF-WEB-01`) (**Implementado en `7fce562`**)
- **Evidencia original:** `dist/client/sw.js` precacheaba `6.946 KiB` (74 % por 3 PNGs de `public/landing/`), omitía `.woff2`, limitaba `static-font-assets` a `8` y `auth-session.ts` importaba el barrel completo de `@upward-english/shared`.
- **Acción y métricas verificadas:**
  1. Imágenes de `apps/web/public/landing/` convertidas a `<picture>` con AVIF y WebP (`hero-expedition`: `42.157 B` AVIF / `102.770 B` WebP; `speaking-journey`: `39.249 B` AVIF / `105.150 B` WebP; `games-adventure`: `30.659 B` AVIF / `82.270 B` WebP).
  2. En [vite.config.ts](../../apps/web/vite.config.ts), añadido `"landing/**"` a `globIgnores` e incluido `woff2` en `globPatterns`. Resultado observado tras `pnpm build`: `dist/client/sw.js` (`45.655 B`) precachea **`147` entradas (`2.213,3 KiB`)**, con **`19` fuentes `.woff2`** y **`0` archivos de `/landing/`**; Worker comprimido **`625.777 bytes` gzip** (`< 3 MiB`).
  3. En [sw.ts](../../apps/web/src/sw.ts), retirada la regla `google-fonts`, ampliado `static-font-assets` a `maxEntries: 16` y añadido soporte `.avif` en `static-image-assets`.
  4. [auth-session.ts](../../apps/web/src/lib/auth-session.ts) importa ahora desde `@upward-english/shared/api`, e `inicio-client.tsx` aprovecha `SessionStudent.level` evitando la cascada extra a `/api/v1/me` en `/inicio`.
  5. Evaluación de `dev:vinext` para E2E: tras medir `mocked-ci` contra `vite dev` (13 fallos), se conserva `pnpm dev:next` (`next dev --turbopack` + `@tailwindcss/postcss`) en [playwright.config.ts](../../apps/web/playwright.config.ts) y [apps/web/package.json](../../apps/web/package.json).

### `B3-04` — PostgreSQL 18, `pg.Pool`, índices faltantes y consultas (`PERF-DB-01`, `PERF-DB-02`) (**Implementado en `db91f18`**)
- **Acción ejecutada:**
  1. Creada migración SQL aditiva [20261209000000_b3_04_perf_indexes/migration.sql](../../apps/api/prisma/migrations/20261209000000_b3_04_perf_indexes/migration.sql) con `9` índices (`groups(organization_id, archived_at)`, `group_memberships(organization_id, student_id)`, `group_memberships(student_id)`, `activities(parent_id)`, `activities(created_by)`, `assignments(organization_id, cancelled_at, due_at)`, `reviews(reviewer_id)`, `badge_awards(badge_rule_id)`, `external_resources(organization_id, position)`) y eliminación del índice redundante `attempts_previous_attempt_id_idx`.
  2. Configurados `connectionTimeoutMillis: 10_000`, `idleTimeoutMillis: 30_000`, métricas del pool y puerto local fallback `5433` en [prisma.service.ts](../../apps/api/src/prisma/prisma.service.ts) y [prisma.config.ts](../../apps/api/prisma.config.ts).
  3. Acotado rango máximo en `parseDateRange` (`<= 366` días) en estadísticas y reemplazados `include: { user: true }` / `activity: true` por `select` mínimos.
  4. Anidado `student: { select: { id: true, approval_status: true } }` en la consulta de `authSession` en [jwt-auth.guard.ts](../../apps/api/src/common/guards/jwt-auth.guard.ts).

### `B3-05` — Observabilidad mínima de piloto (`ENG-131`) (**Implementado en `ada1b74`**)
- **Acción ejecutada:** Integrado reporte Sentry sin PII (`sendDefaultPii: false`, saneamiento de query strings, correos, headers `Bearer` y JWT) en backend ([observability.service.ts](../../apps/api/src/common/observability/observability.service.ts), [observability.interceptor.ts](../../apps/api/src/common/observability/observability.interceptor.ts), [sentry-envelope.ts](../../apps/api/src/common/observability/sentry-envelope.ts)) y frontend ([observability.ts](../../apps/web/src/lib/observability.ts)), con tags de `role` y versión/entorno, buffer circular de latencias HTTP (`p50`/`p95`), métricas de pool PG / cola de media y alertas ante `5xx` y fallos repetidos en `MediaService` / `MaintenanceService`.

- **Aceptación pendiente (10 de diciembre).** Verificar la entrega de eventos web y API. El flujo de compilación web y la política de conexiones requieren la [comprobación de alertas](../despliegue-staging.md#comprobación-de-alertas).

### `B3-06` — Descomposición modular de monolitos (`12` archivos originales > 1.000 líneas) (**Implementado en `e80f894`, `8f1b7de`, `f0bbda9`**)
Refactor interno modular completado sin alterar contratos HTTP, textos de UI, reglas de tenant ni aserciones estrictas (`0` `as Type`):
1. [activity-editor.tsx](../../apps/web/src/app/%28teacher%29/actividades/activity-editor.tsx): `3.903 → 920` líneas (`editor/types.ts`, `activity-editor-helpers.ts`, `sentence-ops.ts`, `ActivityMetadataSection.tsx`, `FillBlankExamEditor.tsx`, `OpenQuestionSpeakingEditor.tsx`, `GameEditor.tsx`, `ActivityPreviewModal.tsx`).
2. [attempts.service.ts](../../apps/api/src/attempts/attempts.service.ts): `2.175 → 162` líneas (`attempts-helpers.ts`, `attempt-lifecycle.service.ts`, `attempt-completion.service.ts`, `attempt-events.service.ts`, `student-assignments-query.service.ts`).
3. [stats.service.ts](../../apps/api/src/stats/stats.service.ts): `1.942 → 103` líneas (`stats-helpers.ts`, `overview-stats.service.ts`, `group-stats.service.ts`, `student-stats.service.ts`, `leaderboard-stats.service.ts`).
4. [actividad-runner.tsx](../../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad-runner.tsx): `1.691 → 990` líneas (`runner/runner-helpers.ts`, `AttemptReceiptView.tsx`, `FillBlankExamRunner.tsx`, `OpenQuestionSpeakingRunner.tsx`).
5. [media.service.ts](../../apps/api/src/media/media.service.ts): `1.449 → 945` líneas (`media-storage.helper.ts`, `media-probe.helper.ts`, `media-transcode.helper.ts`).
6. [auth.service.ts](../../apps/api/src/auth/auth.service.ts): `1.364 → 740` líneas (`auth-cookies.helper.ts`, `auth-recovery.service.ts`).
7. [revision-client.tsx](../../apps/web/src/app/%28teacher%29/revision/revision-client.tsx): `1.369 → 740` líneas (`revision/components/revision-helpers.ts`, `RevisionQueuePanel.tsx`, `RevisionInspectorPanel.tsx`).
8. [estadisticas-client.tsx](../../apps/web/src/app/%28teacher%29/estadisticas/estadisticas-client.tsx): `1.328 → 404` líneas (`components/stats-formatters.tsx`, `OverviewTab.tsx`, `GroupsTab.tsx`, `LeaderboardsTab.tsx`).
9. [reviews.service.ts](../../apps/api/src/reviews/reviews.service.ts): `1.258 → 714` líneas (`reviews-mapper.helper.ts`, `student-feedback.service.ts`).
10. [students.service.ts](../../apps/api/src/students/students.service.ts): `1.175 → 447` líneas (`student-cascade.helper.ts`, `student-group-transfer.service.ts`).
11. [offline-queue.ts](../../apps/web/src/lib/offline-queue.ts): `1.089 → 618` líneas (`offline-queue-db.ts`).
12. [alumno-detail-client.tsx](../../apps/web/src/app/%28teacher%29/alumnos/%5Bid%5D/alumno-detail-client.tsx): `1.063 → 535` líneas (`components/StudentDetailCards.tsx`, `StudentDetailModals.tsx`).

---

## `B3-07` — Hoja de ruta post-piloto (**NO implementada**): Qué tener en cuenta para Escalar el Proyecto (500 → 5.000+ Alumnos y Multi-Colegio)

> **Nota arquitectónica y de planes (actualizada 2026-12-13):** La arquitectura actual fue diseñada intencionalmente para el piloto (`1` colegio, `1` profesora, `10–30` concurrentes, techo `100` alumnos en contenedor `512 MB` con instancia única). Por decisión operativa vigente (2026-12-13), producción permanece en el **plan gratuito** de todas las plataformas de despliegue (**Render Free** `512 MB` con suspensión tras 15 min de inactividad, **Neon Free**, **Cloudflare Workers Free** `3 MiB`, **R2 Free**, **Resend Free** y **Sentry/GlitchTip Free**) **hasta aviso de la profesora**; **Render Starter** (`512 MB`, siempre activo) y **Neon Launch** quedan como referencia posterior a ese aviso. Al superar los límites del piloto se rompen los siguientes componentes en orden de impacto; cada cambio requiere primero una decisión en [CONTEXT.md](../../.agents/CONTEXT.md) §14.

### Umbrales estimados de ruptura

| Escala | Primer cuello de botella en código actual | Impacto |
| :--- | :--- | :--- |
| **~30 alumnos en 1 aula** | `login:ip` (`10/15m`), `signup:ip` (`10/h`), `api:ip` anónimo (`30/m`) | Bloqueo `429` masivo en colegios con NAT única *(cubierto en `B1-06`)* |
| **~150–250 req/s o 100 audios simultáneos** | Cola serial `ffmpeg` en proceso web + `argonSemaphore(3)` + `pg.Pool({ max: 5 })` + 2–4 queries/request | Retraso de 20–30 min en *Speaking*, cola de logins >30 s, saturación del pool |
| **~500–5.000 alumnos (~200k intentos)** | `StatsService` carga todos los alumnos, intentos y `progress_events` en RAM; crons hacen 5–8 queries/alumno | OOM en `512 MB` al abrir estadísticas/rankings; crons exceden timeout de 1 h |
| **>= 2 colegios o >= 2 docentes independientes** | `auth.service.ts:808` usa `organization.findFirst()`; `Role.admin` sin endpoints; `User.email @unique` global; `WEB_BASE_URL` único | Registros van al colegio equivocado; todas las profesoras ven todo y reciben correos ajenos |

### Los 4 pilares obligatorios de diseño para escalar

1. **Desacoplar el estado en memoria para poder escalar horizontalmente (`> 1` instancia API):**
   - **Rate limiting distribuido:** migrar [RateLimiterService](../../apps/api/src/common/rate-limiting/rate-limiter.service.ts#L27) desde `Map` local (tope `10.000` claves) a **Redis** con ventana deslizante atómica y claves por `ip + email` / `userId`.
   - **Worker de Media independiente:** extraer transcodificación `ffmpeg`/`ffprobe` fuera del servidor HTTP a un servicio worker dedicado con cola durable (**BullMQ/Redis**, **Cloudflare Queues** o tabla SQL con `SELECT ... FOR UPDATE SKIP LOCKED`) y disco efímero real.
   - **Lock distribuido en `@Cron`:** en [maintenance.service.ts](../../apps/api/src/maintenance/maintenance.service.ts), reemplazar `upsert` no atómico en `runWeeklyStreaks` / `runMonthlyAgeReview` por `pg_try_advisory_lock` o `INSERT ... ON CONFLICT DO NOTHING` antes de ejecutar trabajos entre réplicas.
   - **Picos de `argon2id` a hora de entrada:** dimensionar vCPU o mover verificación/hashing a `worker_threads` / múltiples réplicas de API para no encolar por `argonSemaphore(3)` ([auth.service.ts](../../apps/api/src/auth/auth.service.ts#L93)).

2. **Base de datos orientada a agregaciones SQL y paginación real:**
   - **Reescribir `StatsService` y listados sin paginación:** trasladar `getOverview`, `getGroupStats`, `getLeaderboard`, `getGamesLeaderboard` ([stats.service.ts](../../apps/api/src/stats/stats.service.ts)), `listStudentAssignments` / `getStudentProgress` (`attempts.service.ts`), `getStudentFeedback` (`reviews.service.ts`) y `getReminders` (`PendingSummaryService`) de cruces $O(S \times E)$ en Node.js a `GROUP BY` / CTEs en PostgreSQL, paginación por cursor y tablas resumen/vistas materializadas.
   - **Eliminar N+1 en crons y cascadas:** convertir `runWeeklyStreaks` y `deleteStudentCascade` (`students.service.ts`) en operaciones por lotes (`batch`).
   - **Pool, caché y réplicas:** parametrizar `DATABASE_POOL_MAX` por entorno, cachear `FeatureFlags` por organización con TTL corto (30–60 s) y evaluar *read replicas* de Neon para analítica docente.
   - **Índices liderados por `organization_id`:** garantizar `organization_id` como primera columna en índices compuestos de alto tráfico (`auth_sessions`, `media_assets`, `group_memberships`, `assignments`, `attempts`, `external_resources`) e índices parciales para colas de media.

3. **Arquitectura Multi-Colegio y Multi-Docente real:**
   - **Tenant resolution en registro:** eliminar `organization.findFirst()` de [auth.service.ts](../../apps/api/src/auth/auth.service.ts#L808) e introducir código de colegio, invitación firmada o subdominio (`colegio.upwardenglish.app`).
   - **Aislamiento docente y panel `Role.admin`:** crear asignación explícita docente-grupo (`group_teachers`) para que cada profesora gestione solo sus cursos y reciba alertas únicamente de sus grupos, más endpoints de aprovisionamiento para `Role.admin`.
   - **Membresías múltiples:** si un docente puede enseñar en varios colegios con el mismo correo, desacoplar `User.email @unique` ([schema.prisma](../../apps/api/prisma/schema.prisma#L127)) hacia una relación `OrganizationMembership(user_id, organization_id, role)`.
   - **CORS y `OriginGuard` multi-origen:** pasar de una única cadena `WEB_BASE_URL` en [main.ts](../../apps/api/src/main.ts#L67) y [origin.guard.ts](../../apps/api/src/common/guards/origin.guard.ts#L16-L17) a una lista/patrón validado de dominios autorizados por organización.

4. **Correos, cuotas externas, Workers Paid y pruebas de carga:**
   - **Cola durable de correos (Resend):** sacar el envío de correo transaccional de los requests HTTP y de `setTimeout` en memoria ([mail.service.ts](../../apps/api/src/mail/mail.service.ts)), añadiendo backoff para el límite de tasa de Resend y manejo de webhooks de rebote.
   - **Infraestructura y presupuestos:** migrar de los planes gratuitos vigentes hasta aviso de la profesora (**Render Free** `512 MB`, **Neon Free**, **Cloudflare Workers Free** `3 MiB`, **R2 Free**, **Resend Free**, **Sentry/GlitchTip Free** —o su primer salto posterior al aviso hacia **Render Starter** / **Neon Launch**—) a planes pagados de mayor escala (`Workers Paid 10 MiB`, instancias API con autoscaling horizontal + Redis), vigilar cuotas de almacenamiento/cómputo en Neon y R2 con retención automatizada, y ejecutar pruebas `k6` simulando *bell-time* y entregas simultáneas de voz antes de cada salto de escala.

---

## Verificación del bloque (Checklist DoD)

- [x] `pnpm build` + `node scripts/check-worker-size.mjs` → Worker comprimido en `625.777 bytes` gzip (`< 3 MiB`) y `dist/client/sw.js` bajando de `6.946 KiB` a `2.213,3 KiB` (`147` entradas, `19` `.woff2`, `0` `/landing/`).
- [x] `pnpm db:migrate` en base PostgreSQL 18 efímera + `EXPLAIN ANALYZE` en consultas de `StatsService`, `Assignments` y `JwtAuthGuard` — verificado el 2026-12-12 sobre `upward_english_load` en Docker PostgreSQL 18 (`seed:volume`: 100 alumnos, 100 intentos, 100 eventos, 4 grupos/asignaciones; 5 migraciones aplicadas limpiamente, los 9 índices nuevos presentes en `pg_indexes` y `attempts_previous_attempt_id_idx` ausente; ejecución real `< 0,25 ms` por consulta con `Seq Scan` sobre 1–4 páginas por tamaño de tabla, y enlace de `Index Scan` confirmado con `SET enable_seqscan = off` en `groups_organization_id_archived_at_idx`, `group_memberships_student_id_idx`, `assignments_organization_id_cancelled_at_due_at_idx` y `external_resources_organization_id_position_idx`).
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm guardrails` (`0` errores) y suites unitarias/E2E `mocked-ci` en verde (con `10` suites de integración Postgres/MinIO omitidas localmente mientras Docker Desktop esté inactivo).
- [x] Contexto Docker de `apps/api` reducido en `.dockerignore` y `docker build -f apps/api/Dockerfile .` — verificado el 2026-12-12: contexto enviado `2,18 MB`, imagen `upward-english-api:pilot-load` compilada en verde y validada con `ffmpeg 9.1`, `ffprobe 9.1`, `@prisma/client`, `argon2` y `@upward-english/shared`.
- [x] `B3-07` conservado íntegramente sin implementar como hoja de ruta post-piloto, supeditado a decisiones nuevas en [CONTEXT.md](../../.agents/CONTEXT.md) §14.
