# Promoción a staging (entorno activo de producción)

> [!IMPORTANT]
> **Decisión operativa vigente (2026-12-13, [CONTEXT §14 decisiones 149 y 150](../.agents/CONTEXT.md#ronda-22--2026-12-13-dominio-web-definitivo-y-plan-gratuito-en-producción)):** **`staging` es oficialmente el entorno de producción de ahora en adelante**, operando en el **plan gratuito** de todas las plataformas (`Cloudflare Workers Free`, `Render Free`, `Neon Free`, `R2 Free`, `Resend Free` y `Sentry/GlitchTip Free`) hasta aviso de la profesora. No modificar `CLOUDFLARE_ENV: staging`, `COOKIE_PREFIX: upward_english_stg_` ni `API_URL` en `ci.yml` / `wrangler.jsonc` sin migrar primero los recursos externos, para no interrumpir la aplicación activa en `master`.

Procedimiento de SPEC-01 RF-18. La [guía de aceptación](./pendientes-para-el-lider.md#evidencia-por-versión) conserva los despliegues confirmados y el resultado de cada recorrido. La última promoción registrada en `master` corresponde a `0a8612a` (PR #18 integrado el 14 de diciembre de 2026); los cambios posteriores de Ronda 23 (`PROP-S11-02` y `SPEC-12` a `SPEC-14`) se encuentran verificados en `work/desarrollo` pendientes de promoción a `master`.

## Configuración previa

Crear el environment `staging` en GitHub y aplicar sus restricciones de acceso. Configurar:

| Clase | Nombre | Uso |
|---|---|---|
| Secret | `MIGRATION_DATABASE_URL` | Conexión directa a Neon **staging**, con privilegios para migrar; nunca runtime API |
| Secret | `RENDER_API_KEY` | Promover el servicio de staging |
| Secret | `CLOUDFLARE_API_TOKEN` | Editar únicamente el Worker de staging y sus assets |
| Variable del environment | `RENDER_SERVICE_ID` | Servicio Render de staging, no producción |
| Variable del environment | `CLOUDFLARE_ACCOUNT_ID` | Cuenta que aloja el Worker |
| Variable del environment | `STAGING_API_URL` | Origen HTTPS real de la API, sin ruta ni credenciales |
| Variable del environment | `STAGING_WEB_URL` | Origen HTTPS real del frontend (el dominio web del proyecto es `https://upwardenglish.app`, actualmente asignado en `env.staging.routes` de `apps/web/wrangler.jsonc`; `app-staging.upwardenglish.app` queda descartada) |
| Variable del repositorio | `STAGING_DEPLOY_ENABLED` | `true` únicamente tras aprovisionar y revisar los destinos anteriores |
| Secret Render (API) | `SENTRY_DSN` | DSN de Sentry/GlitchTip para alertas `5xx` y fallos repetidos sin PII (`sendDefaultPii: false`, B3-05 / `ENG-131`) |
| Variable del entorno `staging` | `NEXT_PUBLIC_SENTRY_DSN` | DSN público de Sentry/GlitchTip. El job lo pasa a la compilación web para capturar errores sin datos personales (ENG-131). |
| Variable del repositorio | `STAGING_E2E_ENABLED` | `true` para habilitar el job `staging-e2e` (ENG-130) tras desplegar o mediante `workflow_dispatch` (`staging_e2e`) |
| Secrets del environment `staging` | `STAGING_E2E_TEACHER_EMAIL`, `STAGING_E2E_TEACHER_PASSWORD`, `STAGING_E2E_STUDENT_EMAIL`, `STAGING_E2E_STUDENT_PASSWORD` | Cuentas dedicadas de profesora y estudiante aprobado con grupo activo para ejecutar los tres flujos E2E en staging sin hardcodear credenciales |

El flag de habilitación es del repositorio: el `if` del job se evalúa antes de cargar el environment. Sin él, CI comprueba código e imagen, pero no migra ni publica. No interpretar un job omitido como despliegue aprobado.

Aplicar el blueprint [`render.yaml`](../render.yaml) teniendo en cuenta la decisión operativa vigente (2026-12-13): tanto `staging` como `production` permanecen en el **plan gratuito** de todas las plataformas de despliegue (Render Free, Neon Free, Cloudflare Workers Free, R2 Free, Resend Free y Sentry/GlitchTip Free) **hasta aviso de la profesora** (`render.yaml` conserva todavía `upward-english-api-production` con `plan: starter` como configuración histórica pendiente de alinear, y `upward-english-api-staging` en `plan: free`, ambos con `autoDeployTrigger: 'off'` y `numInstances: 1`). La API de Render debe informar `autoDeploy: 'no'`; el preflight lo comprueba antes de migrar. El servicio debe usar este repositorio, `apps/api/Dockerfile` (digest fijado `@sha256:`, `NODE_OPTIONS="--max-old-space-size=256"` y `HEALTHCHECK` contra `/health`) y una instancia. Configurar fuera del repositorio sus credenciales runtime, dominio, cookies, CORS, R2 privado, correo, `SENTRY_DSN` y conexión pooler. Mantener inventario de subdominios bajo control del proyecto (`app-staging.upwardenglish.app` queda descartada como dominio web; el dominio web del proyecto es `upwardenglish.app`). Verificar además si `api-staging.upwardenglish.app` (y `api.upwardenglish.app`) opera en DNS-only (nube gris, `TRUST_PROXY` por defecto `loopback, linklocal, uniquelocal`) o tras proxy Cloudflare (nube naranja, fijando `TRUST_PROXY` al número exacto de saltos, p. ej. `2`, tras comprobar la IP real recibida por NestJS).

## Ejecución y evidencia

1. Un push a `develop` o `master`, o una ejecución manual sobre esas ramas, verifica lint, tipos, guardrails, pruebas con PostgreSQL 18 efímero, build, tamaño gzip y Docker Linux. Playwright debe pasar y conserva evidencia ante fallos. No hay promoción desde PR.
2. Solo después de todas las compuertas se adquiere el bloqueo de staging. `cancel-in-progress: false` evita interrumpir una migración con otro commit; migración y ambas publicaciones están en el mismo job serializado.
3. El job hace checkout del SHA del evento, verifica configuración y autodeploy, construye con `CLOUDFLARE_ENV=staging` y prefijos `upward_english_stg_`, y empaqueta sin publicar. Turbo recibe esas variables explícitamente (`CLOUDFLARE_ENV`, `API_URL`, `COOKIE_PREFIX`, `DEPLOY_COMMIT`, `NEXT_PUBLIC_*`); `NEXT_PUBLIC_APP_VERSION` conserva formato SemVer para comparar con `APP_MIN_VERSION` y `DEPLOY_COMMIT` rota la revisión de `/offline` en el Service Worker servido desde `ASSETS` + `public/_headers`. No se reutiliza un build de otro entorno.
4. Aplica migraciones con la conexión directa (incluyendo índices aditivos de `20261209000000_b3_04_perf_indexes`). Publica ese mismo SHA en Render mediante `commitId`; espera `live`, comprueba `commit.id` y `/health`. Después publica el Worker construido y comprueba `/login`.
5. Conservar los logs del SHA, los resultados de los gates y la evidencia de aceptación en staging. La consulta Render y los thresholds de Worker son comprobaciones, no sustituyen cookies/audio/PWA/dispositivos reales.
6. **Puerta E2E post-despliegue (`staging-e2e`, ENG-130):** si `STAGING_E2E_ENABLED == 'true'`, tras completarse `staging-deploy` (o manualmente con `workflow_dispatch` activando `staging_e2e` sin re-desplegar), el job `staging-e2e` corre `pnpm test:e2e --project=staging` ([`staging-three-flows.spec.ts`](../apps/web/e2e/staging-three-flows.spec.ts)) contra `STAGING_WEB_URL` y `STAGING_API_URL`, verificando creación/publicación/asignación, entrega de `fill_blank` y `open_question`, revisión docente y lectura de feedback del alumno, con cancelación/archivo automático de limpieza y subida de artefactos `playwright-staging-<sha>`.

El código de promoción se prueba con respuestas sintéticas en `scripts/deploy-render.test.mjs`; los invariantes del workflow están en `scripts/ci-pipeline.test.mjs`. La documentación oficial de [Render para un commit concreto](https://render.com/docs/deploys#deploying-a-specific-commit) y [Blueprints](https://render.com/docs/blueprint-spec) define `commitId` y la desactivación de autodeploy.

## Fallos y recuperación

- Un error de configuración, gate, build o empaquetado impide migrar.
- Si falla la migración, el job no despliega. Conservar diagnóstico y estado de Prisma; no reescribir migraciones aplicadas ni repetir procedimientos destructivos por ensayo/error.
- Si la API o el Worker fallan después de migrar, el job falla y no revierte automáticamente el esquema. No hay publicación atómica entre proveedores. Revisar compatibilidad con la versión anterior y corregir hacia adelante; una restauración requiere el procedimiento y respaldo ensayados de ENG-132.
- Si Render llega a otro SHA, no se publica el Worker. Si se supera el tiempo de espera, comprobar el despliegue existente antes de lanzar otro.
- Nunca asumir que volver al commit anterior revierte datos o migraciones. La migración histórica de descarte de juegos mantiene el tratamiento de DAT-01 descrito en la remediación anterior (`remediacion-auditoria-2026-11-11.md`, archivo histórico en Git); los tests del envoltorio no autorizan SQL manual sobre una base existente.

## Comprobación de alertas

El [workflow de staging](../.github/workflows/ci.yml) pasa `NEXT_PUBLIC_SENTRY_DSN` a la compilación. La [política CSP](../apps/web/src/lib/csp.ts) permite el origen exacto del DSN HTTPS en `connect-src`. Para habilitar la recepción, configurar la variable del entorno GitHub, `SENTRY_DSN` en Render y CORS / Allowed Domains en Sentry/GlitchTip para el origen de `STAGING_WEB_URL`, con `POST`/`OPTIONS` y las cabeceras `Content-Type` y `X-Sentry-Auth`. Tras desplegar, registrar un evento de cada servicio con entorno, rol cuando corresponda, versión y `send_default_pii: false`. Confirmar que llegan las alertas al equipo y que el evento web contiene solo la plantilla de ruta y los campos permitidos del [cliente](../apps/web/src/lib/observability.ts).
