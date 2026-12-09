# Bloque 3 — Optimización de Monorepo, PWA, BD, Monolitos y Hoja de Ruta de Escalado

- **Objetivo:** Llevar el repositorio a su forma operativa más eficiente dentro de la arquitectura actual (caché Turborepo, 512 MB en Render, precaché PWA en tablets, índices/consultas PostgreSQL 18 y observabilidad piloto) y dejar trazada la hoja de ruta técnica para escalar más allá del piloto (500 → 5.000+ alumnos y multi-colegio).
- **Alcance:** Tareas de optimización pre/post-piloto (`B3-01` a `B3-06`) + guía arquitectónica de escalado (`B3-07`).
- **Regla SDD:** `B3-01` a `B3-05` no alteran invariantes ni reglas de negocio; `B3-06` es refactor interno modular recomendado post-estabilización de staging; **`B3-07` requiere decisiones nuevas aprobadas en [CONTEXT.md](../../.agents/CONTEXT.md) §14** antes de implementarse (p. ej. Redis, workers separados, multi-colegio o `Role.admin`).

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

### `B3-01` — Optimizar pipeline y caché en `turbo.json`
- **Evidencia:** En [turbo.json](../../turbo.json#L5-L40), `db:generate` tiene `"cache": false` (`L39`) y bloquea caché de `build` y `typecheck`; `test` depende de `"build"` (`L28`) obligando a compilar el Worker Vite/Serwist en cada `pnpm test`; `build.outputs` conserva `.next/**` muerto; y ninguna tarea filtra `inputs` (editar `README.md` o `e2e/` invalida `build` y `lint`).
- **Acción:**
  1. Habilitar caché en `db:generate` con `inputs: ["prisma/schema.prisma", "prisma.config.ts"]` y `outputs: ["node_modules/.prisma/**"]` (verificando resolución en `node_modules/.pnpm` o manteniendo script idempotente rápido).
  2. Cambiar `test.dependsOn` de `["build", "^build"]` a `["^build", "db:generate"]` (CI sigue ejecutando `pnpm build` antes de `pnpm test` explícitamente en [ci.yml](../../.github/workflows/ci.yml#L96-L98)).
  3. Retirar `.next/**` de `build.outputs`, definir `outputs: []` en `typecheck`, añadir `inputs` acotados a código fuente en `build`/`lint`/`typecheck` y declarar `globalDependencies: [".nvmrc", "pnpm-workspace.yaml"]`.

### `B3-02` — Presupuesto de 512 MB en Render, `MediaService` y Docker (`PERF-MEM-01`)
- **Evidencia:** [apps/api/Dockerfile](../../apps/api/Dockerfile#L2-L40) usa `node:24-alpine` sin digest `@sha256:`, fija `--max-old-space-size=320` y carece de `HEALTHCHECK`; [.dockerignore](../../.dockerignore) no excluye ~20 MB de `.agents/.claude/.kiro`, `design-proposals/`, `apps/web/`, `planning/`, `specs/` ni PDFs; [media.service.ts](../../apps/api/src/media/media.service.ts#L1150) ejecuta `probeDuration` sin límite de concurrencia (escribiendo hasta 10 MiB c/u en `/tmp` sobre RAM) y `processQueue` (`L878-L911`) reintenta a `0 ms`.
- **Acción:**
  1. Fijar digest `@sha256:` en `FROM node:24-alpine` (`Dockerfile:2,32`), bajar `NODE_OPTIONS="--max-old-space-size=256"` y añadir `HEALTHCHECK` contra `/health`.
  2. Excluir en [.dockerignore](../../.dockerignore) raíces no requeridas por la API (`apps/web/`, `.agents/`, `.claude/`, `.kiro/`, `design-proposals/`, `planning/`, `specs/`, `HU/`, `*.pdf`, `test-results/`, `playwright-report/`).
  3. Añadir semáforo `max = 2` en `MediaService.probeDuration`, backoff exponencial corto (`2 s`, `5 s`) entre reintentos de `processQueue` y tope de lote en la recuperación al arranque (`media.service.ts:102`).
  4. Añadir servicio/notas de producción en [render.yaml](../../render.yaml).

### `B3-03` — Precaché PWA (`~2 MB`), fuentes offline y bundle Web (`PERF-PWA-01`, `PERF-WEB-01`)
- **Evidencia:** El build actual genera `dist/client/sw.js` (`45.888 B`) precacheando `6.946 KiB`, de los cuales `5.186.326 B` (74 %) son 3 PNGs de `apps/web/public/landing/` que el portal autenticado no necesita, mientras `globPatterns` en [vite.config.ts](../../apps/web/vite.config.ts#L61-L69) omite `woff2` (12 fuentes auto-hospedadas). Además, [sw.ts](../../apps/web/src/sw.ts#L99) limita `static-font-assets` a `maxEntries: 8` (expulsando 4 de 12 fuentes), y [auth-session.ts](../../apps/web/src/lib/auth-session.ts#L1) importa desde el barrel `@upward-english/shared` inflando el chunk compartido (`158,8 KB`).
- **Acción:**
  1. Convertir `hero-expedition.png`, `speaking-journey.png` y `games-adventure.png` a WebP/AVIF (<180 KB c/u) y actualizar referencias en la landing.
  2. En [vite.config.ts](../../apps/web/vite.config.ts#L61-L69), añadir `"landing/**"` a `globIgnores` e incluir `woff2` en `globPatterns` (`"**/*.{js,css,ico,png,woff2,webmanifest}"`).
  3. En [sw.ts](../../apps/web/src/sw.ts#L78-L125), retirar la regla muerta `google-fonts`, subir `static-font-assets` `maxEntries` a `16` y soportar `.avif` en `static-image-assets`.
  4. Cambiar [auth-session.ts](../../apps/web/src/lib/auth-session.ts#L1) para importar desde `@upward-english/shared/api`, e incluir `level` en `SessionStudent` para evitar la cascada de 3 oleadas en `/inicio` (`inicio-client.tsx`).
  5. Evaluar eliminar `next dev --turbopack` + `@tailwindcss/postcss` en favor de `dev:vinext` único (una vez resuelto `B1-01`), garantizando 100 % de paridad con React Compiler y Workers.

### `B3-04` — PostgreSQL 18, `pg.Pool`, índices faltantes y consultas (`PERF-DB-01`, `PERF-DB-02`)
- **Evidencia:** [schema.prisma](../../apps/api/prisma/schema.prisma) omite índices en tablas de tenant y FKs `ON DELETE RESTRICT`, y mantiene un índice duplicado `@@index([previous_attempt_id])` (`L436` sobre columna ya `@unique` en `L414`); [prisma.service.ts](../../apps/api/src/prisma/prisma.service.ts#L12-L13) abre `new Pool({ connectionString, max: 5 })` sin timeouts y con puerto fallback `5432`; [stats.service.ts](../../apps/api/src/stats/stats.service.ts#L85-L106) no acota rango máximo de fechas ni proyecta columnas mínimas (`include: { user: true }` carga `password_hash` en memoria); y [jwt-auth.guard.ts](../../apps/api/src/common/guards/jwt-auth.guard.ts#L89-L149) hace 2 queries secuenciales por request de alumno.
- **Acción:**
  1. Crear migración SQL aditiva con índices faltantes: `Group(organization_id, archived_at)`, `ExternalResource(organization_id, position)`, `Assignment(organization_id, cancelled_at, due_at)`, `GroupMembership(student_id)` / `(organization_id, student_id)` e índices en FKs `ON DELETE RESTRICT` (`Activity.parent_id`, `Activity.created_by`, `Review.reviewer_id`, `BadgeAward.badge_rule_id`), y eliminar `attempts_previous_attempt_id_idx`.
  2. Configurar `connectionTimeoutMillis: 10_000`, `idleTimeoutMillis: 30_000` y puerto local fallback `5433` en [prisma.service.ts](../../apps/api/src/prisma/prisma.service.ts#L12-L13).
  3. Limitar `parseDateRange` a `<= 366` días y reemplazar `include: { user: true }` / `activity: true` por `select` mínimos en `stats.service.ts`, `reviews.service.ts`, `students.service.ts` y `me.controller.ts`.
  4. Anidar `student: { select: { id: true, approval_status: true } }` dentro de la consulta de `authSession` en `JwtAuthGuard` (reduce a la mitad las consultas a Neon en rutas de alumnos).

### `B3-05` — Observabilidad mínima de piloto (`ENG-131`)
- **Evidencia:** Actualmente hay `0` integración con Sentry o métricas, y `AllExceptionsFilter` no expone contexto interno de fallos 500.
- **Acción:** Configurar Sentry en `apps/api` y `apps/web` con `sendDefaultPii: false` (`G-C10`), redacción de tokens/cookies y alerta ante errores 500 o fallos repetidos en `MediaService` / `MaintenanceService`.

### `B3-06` — Plan de descomposición de monolitos (> 1.000 líneas — `15` archivos)
Ejecutar **solo después** de cerrar el lanzamiento/estabilización de staging, sin cambiar contratos HTTP ni UI:
1. [activity-editor.tsx](../../apps/web/src/app/%28teacher%29/actividades/activity-editor.tsx) (`3.904` líneas) → extraer editores por `ActivityType` (`FillBlankEditor`, `OpenQuestionEditor`, `SpeakingEditor`, `GameEditor`, `ExamEditor`) + hook de estado/borrador.
2. [attempts.service.ts](../../apps/api/src/attempts/attempts.service.ts) (`2.176` líneas) → separar `AttemptLifecycleService`, `AttemptEventsService` y `StudentAssignmentsQueryService`.
3. [stats.service.ts](../../apps/api/src/stats/stats.service.ts) (`1.943` líneas) → separar por vista (`OverviewStatsService`, `GroupStatsService`, `LeaderboardStatsService`).
4. [actividad-runner.tsx](../../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad-runner.tsx) (`1.692` líneas), [media.service.ts](../../apps/api/src/media/media.service.ts) (`1.450`), [auth.service.ts](../../apps/api/src/auth/auth.service.ts) (`1.365`), [revision-client.tsx](../../apps/web/src/app/%28teacher%29/revision/revision-client.tsx) (`1.370`), [estadisticas-client.tsx](../../apps/web/src/app/%28teacher%29/estadisticas/estadisticas-client.tsx) (`1.329`), [reviews.service.ts](../../apps/api/src/reviews/reviews.service.ts) (`1.259`), [students.service.ts](../../apps/api/src/students/students.service.ts) (`1.176`), [offline-queue.ts](../../apps/web/src/lib/offline-queue.ts) (`1.090`), [alumno-detail-client.tsx](../../apps/web/src/app/%28teacher%29/alumnos/%5Bid%5D/alumno-detail-client.tsx) (`1.064`).

---

## `B3-07` — Qué tener en cuenta para Escalar el Proyecto (500 → 5.000+ Alumnos y Multi-Colegio)

> **Nota arquitectónica:** La arquitectura actual fue diseñada intencionalmente para el piloto (`1` colegio, `1` profesora, `10–30` concurrentes, techo `100` alumnos en Render Starter `512 MB` con instancia única). Al superar esos límites se rompen los siguientes componentes en orden de impacto; cada cambio requiere primero una decisión en [CONTEXT.md](../../.agents/CONTEXT.md) §14.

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
   - **Infraestructura y presupuestos:** migrar de Render Starter 512 MB / Cloudflare Workers Free (`3 MiB`) a planes pagados (`Workers Paid 10 MiB`, instancias API con autoscaling horizontal + Redis), vigilar cuotas de almacenamiento/cómputo en Neon y R2 con retención automatizada, y ejecutar pruebas `k6` simulando *bell-time* y entregas simultáneas de voz antes de cada salto de escala.

---

## Verificación del bloque (Checklist DoD)

- [ ] `pnpm build` + `node scripts/check-worker-size.mjs` → bundle comprimido del Worker en presupuesto y `dist/client/sw.js` bajando de `6,95 MB` a `~2 MB` con fuentes `.woff2` precacheadas.
- [ ] `pnpm db:migrate` en base PostgreSQL 18 efímera + `EXPLAIN ANALYZE` en consultas de `StatsService`, `Assignments` y `JwtAuthGuard` sin *Sequential Scans* innecesarios.
- [ ] `pnpm lint`, `pnpm typecheck` y `pnpm test` completos en verde tras cada cambio.
- [ ] Contexto Docker de `apps/api` reducido y `docker build -f apps/api/Dockerfile .` exitoso con `HEALTHCHECK` operativo.
- [ ] Cualquier punto de `B3-07` que se decida abordar cuenta primero con su decisión aprobada en [CONTEXT.md](../../.agents/CONTEXT.md) §14 y spec actualizada.
