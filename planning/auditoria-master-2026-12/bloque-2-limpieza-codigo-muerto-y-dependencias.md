# Bloque 2 — Limpieza de Código Muerto, Higiene y Actualización de Dependencias

- **Objetivo:** Dejar el repositorio limpio de artefactos residuales, código y exports muertos, enlaces rotos y conflictos de dependencias/overrides, dejando además definida la hoja de ruta segura de actualizaciones (Ola 1 inmediata y Ola 2 por migraciones major).
- **Alcance:** Higiene de archivos/ramas, limpieza en `apps/web`, `apps/api` y `packages/shared`, reparación de documentación, corrección de `pnpm-workspace.yaml` y actualización de dependencias Ola 1 (`B2-01` a `B2-07`).
- **Fuera de alcance:** Cambios funcionales de runtime/seguridad ([Bloque 1](./bloque-1-fixes-criticos-runtime-y-seguridad.md)) y optimizaciones de `turbo.json`/PWA/BD o escalado ([Bloque 3](./bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md)).

---

## Resumen de tareas

| ID | Área | Qué se resuelve | Impacto directo |
| :--- | :--- | :--- | :--- |
| `B2-01` | Higiene Repo / Git | Retirar `design-proposals/` (`6,06 MB`), residuos Magic UI, `apps/api/.dockerignore`, PDF/logs y ramas viejas | Menos peso, cero basura en árbol |
| `B2-02` | Código muerto `web` / `api` | Consolidar 11 mapas de `ActivityType`, borrar helpers/CSS sin uso, limpiar env fantasmas y revisar `/grant-retry` | Menos duplicación y env limpio |
| `B2-03` | `packages/shared` | Retirar 2 valores y 36 tipos con `0` consumidores (protegiendo los 10 helpers exclusivos de tests) | Contrato compartido más limpio |
| `B2-04` | Deps y `pnpm-workspace.yaml` | Desinstalar 5 deps sin uso, resolver Prettier muerto, corregir override `cross-spawn@8` y parchar `minimatch` | `pnpm audit` a `0` (prod y dev) |
| `B2-05` | Actualización Ola 1 (Segura) | Subir parches y minors alineados (`vinext`, `next`, `vite`, `@types/react`, `argon2`, `@aws-sdk`, `tailwindcss`) | Stack al día sin breaking changes |
| `B2-06` | Hoja de ruta Ola 2 (Majors) | Plan por PRs independientes: ESLint 10, NestJS 12, Pino 10, Resend 6, Vitest 5, TS 7 (excl. Prisma 8 dev / `@types/node` 26) | Cero conflictos de peers |
| `B2-07` | Documentación y Guardrails | Reparar 4 enlaces rotos, unificar estado `SPEC-08`, actualizar `README.md`/`taskboard.md` y `KNOWN_MAX_DECISION = 147` | Trazabilidad SDD consistente |

---

## Detalle ejecutable por tarea

### `B2-01` — Limpieza de archivos residuales, PDFs y ramas Git
1. **Propuestas de diseño (`6,06 MB`, 49 archivos, 0 imports):**
   - Borrar de inmediato los 3 PNG en `design-proposals/landing-assets/` (`5,19 MB`), que son **100 % idénticos** por SHA-256 a `apps/web/public/landing/*.png`.
   - Retirar o archivar fuera del repositorio principal el resto de `design-proposals/` (hoy contiene 95+ rutas absolutas locales).
2. **Residuos de Magic UI MCP (0 componentes instalados; Framer Motion prohibido por Decisión 105):**
   - Eliminar [components.json](../../components.json), [apps/web/components.json](../../apps/web/components.json) y [.codex/config.toml](../../.codex/config.toml).
3. **`.dockerignore` muerto en `apps/api`:**
   - Eliminar [apps/api/.dockerignore](../../apps/api/.dockerignore) porque tanto [render.yaml](../../render.yaml#L10) (`dockerContext: .`) como [ci.yml](../../.github/workflows/ci.yml#L108) construyen desde la raíz y usan el [.dockerignore](../../.dockerignore) raíz.
4. **Higiene local y `.gitignore`:**
   - Retirar del árbol `Upward-English-Proyecto-Construccion-Software.pdf` (`747 KB`, sin trackear) y `apps/web/debug.log`.
   - Limpiar el espacio suelto en [.gitignore](../../.gitignore#L55).
5. **Poda de ramas Git:**
   - Ramas locales ya integradas en `master` seguras de eliminar: `UI-2`, `chore/domain-app-and-spec-08`, `fix/session-ui2-and-e2e`, `work/desarrollo`.
   - Revisar/archivar remotas históricas: `origin/backup/all-work-with-audit`, `origin/backup/pre-consolidation-audit`, `origin/codex/actualizar-guia-staging`, `origin/UI`.
   - *(Mantener sincronizadas las 3 copias de skills `.agents/skills`, `.claude/skills` y `.kiro/skills`, hoy verificadas al 100 % en espejo con 434 archivos cada una.)*

### `B2-02` — Limpieza de código muerto y variables fantasma en `apps/web` y `apps/api`
1. **Consolidar diccionarios de `ActivityType` en `apps/web`:**
   - Reemplazar las 11 definiciones locales divergentes (`'Espacios'` / `'Completar espacios'` / `'✍️ Espacios'`) importando desde el módulo hoy huérfano [activity-labels.ts](../../apps/web/src/lib/activity-labels.ts#L1-L11).
   - Evaluar en `feedback-kids.tsx`, `feedback-teens.tsx`, `actividades-client.tsx`, `activity-editor.tsx`, `asignaciones-client.tsx`, `nueva-asignacion-client.tsx`, `asignacion-detail-client.tsx`, `estudiante-stats-client.tsx`, `revision-client.tsx`, `kids-inicio.tsx` y `teens-inicio.tsx`.
2. **Eliminar funciones y CSS muertos en `apps/web`:**
   - Eliminar `getSessionEpochSnapshot()` ([auth-session.ts](../../apps/web/src/lib/auth-session.ts#L78)) y `setSharedProfile()` ([auth-session.ts](../../apps/web/src/lib/auth-session.ts#L607)) — `0` llamadores en producción ni tests.
   - Retirar 5 clases CSS sin uso: `.teenLoading` y `.teensError` en [perfil-kids.module.css](../../apps/web/src/app/%28student%29/perfil/perfil-kids.module.css#L226-L242), `.speakingGuide` (definida dos veces en `L241` y `L252`) y `.textareaMono` en [activity-editor.module.css](../../apps/web/src/app/%28teacher%29/actividades/activity-editor.module.css#L241-L260), y `.skeletonHero` en [teens-inicio.module.css](../../apps/web/src/app/inicio/teens-inicio.module.css#L414).
3. **Retirar variables de entorno fantasma en backend (`0` lecturas en `apps/api/src/`):**
   - `NEXT_PUBLIC_API_URL` en [env.validation.ts](../../apps/api/src/config/env.validation.ts#L28), [render.yaml](../../render.yaml#L38), [turbo.json](../../turbo.json#L25) y la aserción acoplada en [ci-pipeline.test.mjs](../../scripts/ci-pipeline.test.mjs) (junto con `ci.yml:50`).
   - `R2_PUBLIC_URL` en [env.validation.ts](../../apps/api/src/config/env.validation.ts#L24), [render.yaml](../../render.yaml#L30) y [.env.example](../../.env.example#L23) (contradice el uso exclusivo de URLs prefirmadas privadas).
   - `MAILPIT_API_URL` en [env.validation.ts](../../apps/api/src/config/env.validation.ts#L36) (solo si no se usa en pruebas locales).
   - `APP_PUBLIC_URL` en [reviews.spec.ts](../../apps/api/test/reviews.spec.ts#L104) (reemplazar por `WEB_BASE_URL`).
4. **Auditar endpoint huérfano `POST /api/v1/attempts/:id/grant-retry`:**
   - [attempts.controller.ts](../../apps/api/src/attempts/attempts.controller.ts#L157) implementa este endpoint, pero `apps/web/src/` nunca lo invoca (la profesora solo marca `allowRetry: true` al enviar `POST /attempts/:id/review`). Decidir con el líder de proyecto si falta el botón post-calificación en UI o si el endpoint debe retirarse.

### `B2-03` — Depuración de exports muertos en `packages/shared`
- De `318` exports actuales:
  1. **Eliminar 2 valores runtime sin consumidor:** `ActivitySchemas` ([registry.ts](../../packages/shared/src/activities/registry.ts#L39)) y `MediaUploadUrlResponseSchema` ([api/attempts.ts](../../packages/shared/src/api/attempts.ts#L232)).
  2. **Quitar `export` o eliminar 36 tipos/interfaces con `0` referencias** en `activities/{exam,fill-blank,game,open-question}.ts`, `contract.ts` y `api/{activities,assignments,attempts,auth,groups,resources,reviews}.ts`.
  3. **Reducir sobre-exportación interna:** dejar privados los `73` símbolos auxiliares usados únicamente dentro de `packages/shared/src/` (p. ej. `seededRandom` y sub-esquemas internos).
  4. **⚠️ PROTEGER 10 exports exclusivos de tests (NO borrar):** `parseFillBlankSimpleSyntax`, `ExamItemSchema`, `ExamPublishConfigSchema`, `FillBlankBlankSchema`, `FillBlankItemSchema`, `calculateFillBlankScore`, `calculateMemoryScore`, `gamePercentToStars`, `AttemptFlag` (valor y tipo). Documentarlos como soporte de pruebas si se mantienen exportados.

### `B2-04` — Dependencias sin uso, Prettier y corrección de `pnpm-workspace.yaml`
1. **Desinstalar en [apps/web/package.json](../../apps/web/package.json):**
   - `@radix-ui/react-slot` (`L19`), `clsx` (`L23`), `tailwind-merge` (`L29`), `@cloudflare/workers-types` (`L35`) — `0` usos reales.
   - `babel-plugin-react-compiler` (`^19.0.0-beta-e552027-20250112`, `L49`) — sin uso porque `vinext` compila con `@vitejs/plugin-react` + `oxc-transform-react` (y la versión beta oculta `1.0.0` estable en `pnpm outdated`).
   - Mover `@vinext/cloudflare` (`L21`) de `dependencies` a `devDependencies` (o retirarlo si CI despliega siempre con `wrangler deploy`).
2. **Eliminar duplicados en [package.json](../../package.json#L27-L31):** `@eslint/js` y `typescript-eslint` ya están en [tooling/eslint/package.json](../../tooling/eslint/package.json#L7-L8).
3. **Resolver Prettier sin conectar:** actualmente existe [tooling/prettier/package.json](../../tooling/prettier/package.json) y `prettier` en raíz sin `.prettierrc*` ni script `format`. Elegir una de dos:
   - **Opción recomendada:** crear `.prettierrc` raíz heredando `@upward-english/prettier-config` y añadir `"format:check": "prettier --check ."` en CI; o
   - Retirar `tooling/prettier` y la dependencia `prettier` si no se va a usar.
4. **Corregir overrides en [pnpm-workspace.yaml](../../pnpm-workspace.yaml#L7-L20):**
   - **Corregir bug de override:** `'cross-spawn@>=7.0.0 <7.1.0': '>=7.1.0'` (`L14`) hoy fuerza **`cross-spawn@8.0.0`** (major breaking) dentro de `eslint@9` → cambiar a `'^7.1.0'` (o retirar si ya resuelve `>=7.1.0 <8.0.0`).
   - **Cerrar vulnerabilidad dev (`GHSA-3924-r96c-gp9w`):** subir `'minimatch@>=7.0.0 <11.0.8': '>=11.0.8'` (`L13`) a `'minimatch@>=7.0.0 <11.0.10': '>=11.0.10'`.
   - **Limpiar pines exactos innecesarios:** reemplazar `'fast-uri'` (`L12`) y `'body-parser'` (`L8`) por `>=` o retirarlos si los padres ya resuelven versiones parcheadas; mantener obligatoriamente `effect`, `esbuild`, `multer`, `fflate`, `js-yaml` y `ws`.

### `B2-05` — Actualización de dependencias — Ola 1 (Parches y Minors seguros)

| Paquete | Actual | Destino | Workspace | Beneficio |
| :--- | :--- | :--- | :--- | :--- |
| `vinext` / `@vinext/cloudflare` | `1.2.1` / `1.3.0` | `1.4.8` / `1.5.1` | `web` | Resuelve conflicto de peer (`vinext ^1.4.0`) + parches SSR/Workers |
| `next` | `16.4.6` | `16.5.1` | `web` | Parches y alineación de tipos |
| `vite` / `@vitejs/plugin-react` / `@vitejs/plugin-rsc` | `8.3.5` / `6.1.2` / `0.5.38` | `8.4.1` / `6.3.1` / `0.5.41` | `web` | Estabilidad de compilador React OXC y RSC |
| `@cloudflare/vite-plugin` / `wrangler` | `1.66.0` / `4.156.0` | `1.72.1` / `4.171.1` | `web` | Soporte actualizado de `workerd` y despliegue |
| `@types/react` / `@types/react-dom` | `19.0.10` / `19.0.4` | `19.3.3` / `19.3.0` | `web` | Alineación exacta con `react@19.3.1` |
| `@tanstack/react-query` / `lucide-react` | `5.105.0` / `1.59.0` | `5.108.6` / `1.88.0` | `web` | Correcciones menores |
| `tailwindcss` / `@tailwindcss/{vite,postcss}` | `4.3.3` (`^4.0.9`) | `4.3.5` (`^4.3.5`) | `web` | Unificar rango semver en `apps/web/package.json` |
| `argon2` / `class-validator` | `0.41.1` / `0.14.4` | `0.45.2` / `0.15.1` | `api` | Seguridad y validación |
| `@aws-sdk/client-s3` / `s3-request-presigner` | `3.1152.0` | `3.1186.0` | `api` | Parches SDK S3/R2 |
| `@nestjs/{jwt,schedule,cli}` | `12.0.x` | `12.0.latest` | `api` | Parches menores v12 |
| `@prisma/client`, `prisma`, `@prisma/config`, `@prisma/adapter-pg` | `^7.0.0` / `^7.10.1` | `^7.10.1` (uniforme) | `api` | Eliminar deriva de rangos en Prisma 7 |
| `turbo` / `prettier` / `typescript-eslint` / `@playwright/test` / `@axe-core/playwright` | `2.11.9` / `3.9.10` / `8.71.2` / `1.64.1` / `4.14.0` | `2.11.14` / `3.10.2` / `8.75.0` / `1.65.2` / `4.14.1` | raíz / `eslint` / `web` | Tooling y E2E al día |

### `B2-06` — Hoja de ruta de actualizaciones Major — Ola 2 (1 PR independiente por grupo)

1. **Grupo A — ESLint `9 -> 10` (`9.39.5 -> 10.16.0`):**
   - Elimina el conflicto actual con `@eslint/js@^10.0.1`.
   - Migrar [tooling/eslint/index.js](../../tooling/eslint/index.js#L1-L19) de `tseslint.config(...)` a `defineConfig(...)`, subir `@typescript-eslint/no-explicit-any` de `'warn'` a `'error'` (`G-C12`) y añadir plugins `eslint-plugin-react-hooks` y `eslint-plugin-jsx-a11y` en `apps/web`.
2. **Grupo B — NestJS `11 -> 12` (`@nestjs/{core,common,platform-express,swagger,config}`):**
   - Hoy conviven `@nestjs/cli`, `jwt` y `schedule` en v12 con core en v11, y el lockfile duplica `express@5.2.1` + `express@5.3.0`. Subir todo a v12 unifica Express y Swagger.
3. **Grupo C — Logging y Correo (`pino 9 -> 10`, `pino-http 10 -> 11`, `nestjs-pino 4 -> 5`, `resend 4 -> 6`):**
   - Validar redacción de PII en [app.module.ts](../../apps/api/src/app.module.ts#L31-L76) y firma de envío en `MailService`.
4. **Grupo D — Testing y Bundling (`vitest 4 -> 5`, `tsup 8 -> 9`, `@atlaskit/pragmatic-drag-and-drop 1 -> 4`):**
   - En `@atlaskit/pragmatic-drag-and-drop` validar los 2 juegos afectados (`DragDropGame.tsx` y `OrderWordsGame.tsx`) en navegador táctil.
5. **Grupo E — TypeScript `5.9.3 -> 7.0.2` (último paso):**
   - Corregir primero `"moduleResolution": "node"` (Node10 obsoleto) en [tooling/tsconfig/nestjs.json](../../tooling/tsconfig/nestjs.json#L6) y validar `emitDecoratorMetadata` con NestJS antes de migrar.
6. **Exclusiones explícitas:** **NO** actualizar `prisma` a `8.1.0-dev.12` (prerelease) ni `@types/node` a `26.x` (mantener alineado con Node 24 LTS).

### `B2-07` — Reparación de documentación, enlaces rotos y guardrails
1. **Reparar 4 enlaces rotos** hacia archivos históricos eliminados (convertir a referencia histórica en texto plano):
   - [architecture-overview.md](../../planning/architecture-overview.md#L1048) (`./poc-eng-140-informe.md`)
   - [despliegue-staging.md](../../planning/despliegue-staging.md#L40) (`remediacion-auditoria-2026-11-11.md`)
   - [pbp-development.md](../../planning/pbp-development.md#L9) (`../odd/tasks/audit-2026-11-11.md`)
   - [SPEC-01-scaffold.md](../../specs/SPEC-01-scaffold.md#L267) (`../planning/poc-eng-140-informe.md`)
2. **Resolver contradicciones documentales:**
   - Unificar el estado de `SPEC-08` entre [specs/README.md](../../specs/README.md#L22) (`Verificada`), [AGENTS.md](../../AGENTS.md#L3) y [README.md](../../README.md#L354).
   - Actualizar versiones de stack y rango de decisiones (`1–147`) en [README.md](../../README.md#L102-L132).
   - Limpiar fila duplicada de `SPEC-07` y estados `ENG-007`/`ENG-008` en [taskboard.md](../../planning/taskboard.md), y marcar [auditoria-integral-estado-actual.md](../auditoria-integral-estado-actual.md) como histórico superado por `planning/auditoria-master-2026-12/`.
3. **Actualizar guardrails:**
   - Revisar decisiones `146–147` en [CONTEXT.md](../../.agents/CONTEXT.md) y subir `KNOWN_MAX_DECISION` de `145` a `147` en las 3 copias de [check-guardrails.mjs](../../.agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs) (`.agents/`, `.claude/`, `.kiro/`).

---

## Verificación del bloque (Checklist DoD — Ejecutada en `work/desarrollo`)

- [x] `pnpm audit --prod --audit-level=moderate` y `pnpm audit` → **`0` vulnerabilidades** (`No known vulnerabilities found`, incluyendo `minimatch`).
- [x] `pnpm guardrails --self-check` → `37/37` reglas sincronizadas (`KNOWN_MAX_DECISION = 148`, alineado con Decisión `148` en `CONTEXT.md`); `pnpm guardrails` → `0` errores (`425` archivos, `24` avisos justificados, `75` supresiones); `check-spec.mjs` → `11/11` specs válidas (`0` errores, `0` avisos).
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm check:no-db-push` y `node --test scripts/*.test.mjs` (`14/14`) → `100 %` en verde.
- [x] `pnpm test` tras Ola 1 → `shared` (`71/71`), `web` (`306/306`) y pruebas unitarias de `api` (`445/445` en `38` suites) en verde; `10` suites PostgreSQL/MinIO (`71` tests) omitidas en host local por Docker Desktop inactivo (mismo comportamiento que línea base; pendiente corrida con Docker activo en CI/runner).
- [x] `mocked-ci` (`168/174` + `9/9` en `auth-pages-design.spec.ts` tras ajuste de orden CSS `outline` en Chrome 159) y navegador nativo (`dev:vinext` en `localhost:3000` y `wrangler dev` en `127.0.0.1:8787` con `/sw.js` real de Serwist ~`43,7 KB` sin `DEV_SW_FALLBACK`) → en verde.
- [x] `git status --short` sin archivos residuales ni rutas absolutas locales en documentación.

### Notas de cierre del Bloque 2
- **`B2-02 §4` (`POST /api/v1/attempts/:id/grant-retry`):** se conserva intacto por estar especificado en `SPEC-07` (RF-7) y cubierto por `reviews.spec.ts` y `e2e-review-and-feedback-flow.spec.ts`; queda a criterio del líder decidir en una etapa futura si se expone un botón dedicado post-calificación en UI (actualmente cubierto vía `allowRetry: true` al enviar la revisión).
- **`B2-04 §3` (Prettier):** conectados `.prettierrc` (`@upward-english/prettier-config`), `.prettierignore` y scripts `format`/`format:check` en raíz; no se aplicó reformateo masivo del código histórico ni bloqueo en CI para mantener los PRs limpios.
- **`B2-06` (Ola 2):** permanece como hoja de ruta de PRs independientes por grupo de majors (ESLint 10, NestJS 12, Pino 10/Resend 6, Vitest 5/tsup 9/Pragmatic DnD 4 y TS 7; excluyendo Prisma 8 prerelease y `@types/node` 26).
