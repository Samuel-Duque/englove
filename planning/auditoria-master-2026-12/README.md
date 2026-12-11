# Auditoría de diciembre y verificación previa al piloto

**Estado al 10 de diciembre de 2026.** La auditoría del 8 de diciembre tomó como base `master@ce49510`. Los tres bloques de trabajo previo al piloto están implementados en `work/desarrollo@52d940e`, junto con la corrección posterior del acceso a imágenes AVIF. Para esta versión quedan pendientes la integración y la aceptación operativa. La auditoría de noviembre y la lista auxiliar del bloque 2 se conservan en el historial de Git.

## Cambios y evidencia

| Bloque | Implementado | Pendiente o diferido |
| --- | --- | --- |
| [1. Runtime y seguridad](./bloque-1-fixes-criticos-runtime-y-seguridad.md) | B1-01 a B1-11. Correcciones del entorno web, Service Worker, transacciones, audio y límites de solicitudes. | Validar concurrencia y almacenamiento en las suites de integración. |
| [2. Limpieza y dependencias](./bloque-2-limpieza-codigo-muerto-y-dependencias.md) | Limpieza de código, dependencias de la primera ola, documentación y reglas de verificación. | B2-06 conserva la segunda ola de versiones mayores para cambios independientes. |
| [3. Rendimiento y observabilidad](./bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md) | B3-01 a B3-06. Optimización de compilación, caché, PWA y consultas, módulos más pequeños e instrumentación. | Probar índices, imagen Linux y entrega de alertas. B3-07 queda para después del piloto, sujeto a nuevas decisiones. |

## Verificación pendiente de la versión candidata

1. Validar en el PR hacia `master` las reglas del proyecto, lint, tipos, compilación, pruebas con PostgreSQL 18 y MinIO, imagen Linux y Playwright. Adjuntar la ejecución del [workflow](../../.github/workflows/ci.yml) para el commit evaluado.
2. Comprobar la migración de índices en una base efímera y registrar `EXPLAIN ANALYZE` para estadísticas, asignaciones y autorización. El workflow automatiza la migración. La evaluación de los planes de consulta requiere evidencia adicional.
3. Tras la integración, seguir la [guía de staging](../despliegue-staging.md) y registrar los resultados en la [guía de aceptación](../pendientes-para-el-lider.md). Revisar en particular la configuración de alertas web y los tres flujos de ENG-130.

Los resultados de cada bloque corresponden a su propia ejecución. La tabla siguiente conserva las mediciones previas a las correcciones.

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
