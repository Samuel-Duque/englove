# Auditoría Integral en `master` (`ce49510`) — Plan de Ejecución en 3 Bloques

- **Fecha de auditoría:** `2026-12-08`
- **Rama y commit base:** `master` (`ce49510`, sincronizada con `origin/master`)
- **Naturaleza del documento:** Diagnóstico y hoja de ruta ejecutable sin modificaciones sobre código de producción.
- **Trazabilidad documental:** Este plan sustituye como diagnóstico vigente al reporte histórico [auditoria-integral-estado-actual.md](../auditoria-integral-estado-actual.md) (`2026-11-26`, `UI-2@35db103`), cuyos hallazgos `CI-BLOCK-01`, `CI-BLOCK-02`, `DEPLOY-WEB-01`, `TEST-API-01`, `QA-E2E-01`, `SEC-TENANT-01`, `SEC-01` (`JWT_ATTEMPT_SECRET`) y `SEC-02` ya quedaron resueltos en `master`.

---

## Línea base verificada en `master` (`ce49510`)

| Compuerta / Entorno | Resultado | Evidencia observada |
| :--- | :---: | :--- |
| `pnpm guardrails` (`--all` y `--self-check`) | ✅ `0` errores | `472` archivos escaneados, `0` errores, `24` avisos legítimos, `75` supresiones. Aviso `KNOWN_MAX_DECISION = 145` frente a Decisión `147` de [CONTEXT.md](../../.agents/CONTEXT.md). |
| `check-spec.mjs specs/SPEC-*.md` | ✅ `11/11` | Todas las specs estructuralmente válidas en estado `Verificada`, `0` errores, `0` avisos. |
| `pnpm check:no-db-push` + `node --test scripts/*.test.mjs` | ✅ `14/14` | Todas las pruebas de CI/CD y despliegue en verde. |
| `pnpm lint` y `pnpm typecheck` | ✅ `100 %` | `4/4` tareas de lint y `5/5` de typecheck en verde (`turbo 2.11.9`). |
| `@upward-english/shared test` y `@upward-english/web test` | ✅ `100 %` | `71/71` tests en `shared`; `299/299` tests (`29` archivos) en `web`. |
| `@upward-english/api test` (sin Docker local activo) | ⚠️ `430/500` | `38/38` suites unitarias pasan (`430` tests); `10` suites PostgreSQL/MinIO (`70` tests) omitidas porque Docker Desktop no estaba iniciado. |
| `pnpm audit --prod --audit-level=moderate` / `pnpm audit` | ✅ Prod / ⚠️ Dev | Producción: `0` vulnerabilidades (`exit 0`). Árbol completo: `1 Low` en dev (`minimatch@11.0.9`, `GHSA-3924-r96c-gp9w`). |
| Navegador nativo en `pnpm --filter @upward-english/web dev:vinext` | ❌ `HTTP 500` | Todas las rutas SSR fallan con `WeakRef is not defined` en `workerd` (`compatibility_date: "2024-09-23"`). |
| Navegador nativo en `wrangler dev` (`dist/server/wrangler.json`) | ⚠️ `HTTP 200` parcial | `/`, `/login`, `/registro`, `/recuperar-contrasena` y `/offline` renderizan en `1280px` y `768px`; `/inicio` y `/panel` redirigen a `/login?next=...`. **Pero** `/sw.js` entrega `DEV_SW_FALLBACK` y las 3 imágenes de `/landing/` pesan `5,19 MB`. |

---

## Mapa de los 3 bloques ejecutables

| Bloque | Documento | Foco principal | Prioridad | Riesgo | Criterio de salida |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **Bloque 1** | [bloque-1-fixes-criticos-runtime-y-seguridad.md](./bloque-1-fixes-criticos-runtime-y-seguridad.md) | Fixes críticos de runtime (`dev:vinext`, `/sw.js`), concurrencia/integridad (`$transaction`, R2) y brechas de seguridad/disponibilidad NAT | **P0 — Inmediato** | Alto (protege datos, auth escolar y PWA) | **Implementado en `work/desarrollo` (`B1-01` a `B1-11`):** `dev:vinext`, `/sw.js` real en `wrangler dev`, `mocked-ci` (`174/174`), `web` (`306/306`), `shared` (`71/71`) y unitarios `api` (`445/445`) en verde; pendiente corrida con Docker Postgres 18/MinIO activos (`10` suites omitidas por Docker inactivo en host). |
| **Bloque 2** | [bloque-2-limpieza-codigo-muerto-y-dependencias.md](./bloque-2-limpieza-codigo-muerto-y-dependencias.md) | Limpieza de código/archivos muertos, higiene de repositorio, reparación documental, overrides `pnpm` y actualización de dependencias (Ola 1 + hoja de ruta Ola 2) | **P1 — Corto plazo** | Medio | **Implementado en `work/desarrollo` (`B2-01` a `B2-07`, con `B2-06` como hoja de ruta Ola 2):** `pnpm audit` en `0` (prod y dev), `guardrails` (`0` errores, `37/37` sincronizadas, `KNOWN_MAX_DECISION = 148`), `check-spec` (`11/11`), `lint`/`typecheck`/`build`/`scripts/*.test.mjs` (`14/14`), `shared` (`71/71`), `web` (`306/306`), unitarios `api` (`445/445`, `71` omitidas por Docker inactivo), `mocked-ci` y navegador nativo (`dev:vinext` + `wrangler dev` `/sw.js`) en verde. |
| **Bloque 3** | [bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md](./bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md) | Optimización de `turbo.json`, Docker/Render 512 MB, PWA (`~2,16 MiB`), PostgreSQL 18, observabilidad (`ENG-131`), descomposición de 12 monolitos y hoja de ruta de escalado | **P2 — Pre-piloto / Post-piloto** | Medio / Arquitectónico | **Implementado en `work/desarrollo` (`B3-01` a `B3-06`, dejando `B3-07` sin implementar como hoja de ruta post-piloto):** Worker `625.777 B` gzip, SW `2.213,3 KiB` (`147` entradas, `19` `.woff2`, `0` `/landing/`), `12/12` monolitos `< 1.000` líneas, `lint`/`typecheck`/`guardrails`/`web` en verde; pendiente corrida de integración Postgres 18/MinIO y `docker build` en CI o con Docker Desktop activo. |

---

## Orden recomendado de ejecución y política de PRs

1. **Regla SDD y Etapa 12:** Conforme a [AGENTS.md](../../AGENTS.md) y [CONTEXT.md](../../.agents/CONTEXT.md) (decisiones `127–129`), los cambios correctivos de los bloques **no añaden funcionalidades nuevas ni elementos fuera del piloto (§2.4)**, y cada fix requiere una **prueba de regresión nombrada por el hallazgo**. Cualquier cambio de arquitectura post-piloto (Bloque 3, sección `B3-07`) requiere primero registrar una decisión nueva en `CONTEXT.md §14`.
2. **Secuencia sugerida de ramas y PRs (slices <= 400 líneas):**
   - **PRs del Bloque 1 primero** (`B1-01` a `B1-11`): resuelven el bloqueo de desarrollo local (`dev:vinext`), el Service Worker real en Cloudflare Workers, el deadlock en transferencia de grupos, la pérdida potencial de audios en R2 y las brechas de rate-limiting/NAT escolar y JSONB DoS.
   - **PRs del Bloque 2 en segundo lugar** (`B2-01` a `B2-07`): reducen la superficie del repo (`~11 MB` de duplicados/propuestas), eliminan dependencias y exports sin uso, corrigen `cross-spawn@8.0.0` / `minimatch` y suben dependencias seguras (Ola 1) antes de planear los majors (Ola 2).
   - **PRs del Bloque 3 al cierre** (`B3-01` a `B3-06`, dejando `B3-07` como hoja de ruta post-piloto): optimizan caché de Turborepo, presupuesto de 512 MB en Render, tamaño de precaché PWA e índices PostgreSQL 18.
3. **Verificación obligatoria en cada bloque:** Ninguna tarea pasa a cerrada sin ejecutar `pnpm guardrails`, `pnpm lint`, `pnpm typecheck`, `pnpm build` y `pnpm test` (con Docker PostgreSQL 18 + MinIO activos para la API).

---

## Próximo paso

Completados los 3 bloques pre-piloto (`B1-01` a `B1-11`, `B2-01` a `B2-07` con `B2-06` como hoja de ruta Ola 2, y `B3-01` a `B3-06` con `B3-07` como hoja de ruta post-piloto) en `work/desarrollo`: ejecutar la suite completa de integración de `api` y `docker build` en CI o con Docker Desktop activo, y preparar el PR hacia `master`.
