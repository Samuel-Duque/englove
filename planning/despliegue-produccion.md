# Promoción y aprovisionamiento de producción (`ENG-003`, `ENG-004`, `ENG-131`, `ENG-138`)

> [!IMPORTANT]
> **Regla operativa vigente (2026-12-13, decisiones 149 y 150 — `ENG-138` cerrada):**
> - **`staging` es producción de ahora en adelante:** Al ya estar corriendo `staging` (`https://upwardenglish.app` y `https://api-staging.upwardenglish.app`), haber sido el entorno que empezó a utilizar la profesora y ser nulo el salto técnico entre `staging` y `production` al mantenerse todas las plataformas en plan gratuito, **`staging` pasa a ser oficialmente el entorno de producción** y se cierra `ENG-138` sin aprovisionar un entorno paralelo separado. El flujo activo de despliegue en `master` es `staging-deploy` en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) (ver [despliegue-staging.md](./despliegue-staging.md)).
> - **Plan gratuito hasta aviso de la profesora:** Toda la infraestructura permanece en el **plan gratuito** de todas las plataformas (**Cloudflare Workers Free**, **Render Free**, **Neon Free**, **Cloudflare R2 Free**, **Resend Free** y **Sentry/GlitchTip Free**) **hasta aviso de la profesora**.
> - **Estado de este documento y de `production-deploy.yml`:** Este runbook y [`.github/workflows/production-deploy.yml`](../.github/workflows/production-deploy.yml) (junto con las referencias a `upward-english-api-production`, `api.upwardenglish.app`, `upward-english-prod`, `Workers Paid`, `Render Starter` y `Neon Launch`) se conservan **inactivos** únicamente como guía de referencia en caso de que la profesora autorice en el futuro aprovisionar un entorno separado de pago.
> - **Dominio web del proyecto:** `https://upwardenglish.app` (así se encuentra en la web). La URL `app-staging.upwardenglish.app` queda **descartada**.

Procedimiento operativo de lanzamiento en producción sobre Cloudflare Workers Free, Render Free, Neon Free, Cloudflare R2 Free, Resend Free y Sentry/GlitchTip Free (hasta aviso de la profesora). Complementa a [Promoción a staging](./despliegue-staging.md) y [Respaldo y restauración](./respaldo-y-restauracion.md).

## 1. Prerrequisitos antes del corte

Antes de habilitar `PRODUCTION_DEPLOY_ENABLED=true`, confirmar todas las compuertas previas:

- [ ] **Staging E2E (`ENG-130`):** primera corrida verde de `staging-e2e` en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) contra `staging`.
- [ ] **Respaldo y restauración (`ENG-132`):** respaldo real a R2 y ensayo verificado de restauración en staging según [respaldo-y-restauracion.md](./respaldo-y-restauracion.md).
- [ ] **Observabilidad (`ENG-131`):** recepción de errores Web/API sin PII (`send_default_pii: false`) y entrega de alertas comprobadas en staging.
- [ ] **Términos y Condiciones (`SPEC-02 §11`):** texto definitivo, versión y enlace en `/terminos` aprobados por el líder y la clienta (retirar el aviso legal provisional antes de `ENG-139`).
- [ ] **Hitos y decisión go/no-go (`ENG-137`):** aceptación de H1–H3, pruebas en tablets reales (`ENG-008`) y especificaciones `SPEC-01` a `SPEC-11` en `Verificada`.

## 2. Inventario DNS de `upwardenglish.app` (decisión 58 y actualización 2026-12-13)

Estado verificado contra `1.1.1.1` el 12 de diciembre de 2026 y ajustes necesarios antes del corte a producción:

| Subdominio / Registro | Tipo | Estado / Destino requerido | Nota operativa |
| --- | --- | --- | --- |
| `upwardenglish.app` | Custom Domain (Workers) | **Dominio web principal del proyecto** (`https://upwardenglish.app`) | Actualmente enlazado en `env.staging.routes` de [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc); al cortar a producción, asociarlo al Worker `upward-english-web-production` y alinear `WEB_BASE_URL` y `OriginGuard` |
| `app-staging.upwardenglish.app` | Custom Domain (Workers) | **Descartada** (2026-12-13) | Retirar de `env.staging.routes` en [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc), no usarla en `STAGING_WEB_URL`, CORS ni Allowed Domains |
| `app.upwardenglish.app` | Custom Domain (Workers) | **Histórico / pendiente de alinear** | Aún figura en `env.production.routes` de [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) y `WEB_BASE_URL` de [`render.yaml`](../render.yaml); alinear hacia `https://upwardenglish.app` (o redirigir `301` hacia `https://upwardenglish.app/$1` si llegara a configurarse) |
| `api.upwardenglish.app` | `CNAME` | **Aprovisionar** → `upward-english-api-production.onrender.com` | Nube gris (DNS-only) recomendada; si opera con nube naranja, fijar `TRUST_PROXY` tras verificar `request.ip` en Render |
| `www.upwardenglish.app` | `CNAME` / Redirect | Opcional → redirect `301` hacia `https://upwardenglish.app` | Evita `NXDOMAIN` si alguien antepone `www.` |
| `api-staging.upwardenglish.app` | `CNAME` | Ya apunta a `upward-english-api-staging.onrender.com` | Mantener separado de producción |
| `send.upwardenglish.app` | `CNAME` + `TXT` + `MX` | Ya verificado (`send.forge.rmta.net`, SPF Resend) | Conservar |
| `resend._domainkey.upwardenglish.app` | `TXT` | Ya verificado (clave pública DKIM) | Conservar |
| `_dmarc.upwardenglish.app` | `TXT` | **Agregar** (`"v=DMARC1; p=none;"` mínimo inicial) | Faltante en la auditoría del 12-12-2026; imprescindible para entregabilidad de `notificaciones@upwardenglish.app` |

### Corte y alineación del dominio web `upwardenglish.app`

[`OriginGuard`](../apps/api/src/common/guards/origin.guard.ts) acepta un único origen (`WEB_BASE_URL`). Dado que el dominio web del proyecto es `https://upwardenglish.app` y `app-staging.upwardenglish.app` queda descartada, antes de habilitar el despliegue a producción:

1. Retirar `app-staging.upwardenglish.app` de `env.staging.routes` en [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) y migrar `{ "pattern": "upwardenglish.app", "custom_domain": true }` a `env.production.routes` (sustituyendo a `app.upwardenglish.app`). Si `staging` necesitara una URL web pública aparte, definir un subdominio controlado distinto o usar el host `*.workers.dev` únicamente para revisión estática (sin sesión compartida, ver `architecture-overview.md §8.2`).
2. Alinear `WEB_BASE_URL` en [`render.yaml`](../render.yaml) (servicio `upward-english-api-production`) y `PROD_WEB_URL` en GitHub Actions a `https://upwardenglish.app`, y configurar opcionalmente una Redirect Rule `301` desde `https://www.upwardenglish.app/*` hacia `https://upwardenglish.app/$1`.

## 3. Aprovisionamiento por proveedor (plan gratuito hasta aviso de la profesora)

### Neon Free (producción, `ENG-004`, actualización 2026-12-13)

- Crear proyecto/base de producción en plan **Neon Free** (vigente hasta aviso de la profesora).
- **Límites operativos aceptados en Free:** el cómputo se suspende tras `5` minutos de inactividad (despertar en cientos de milisegundos, mayor tras 7 días), almacenamiento de `0,5 GB` y ventana PITR de **`21.600 s` (`6` horas)**, compensada con el respaldo semanal en R2 (`ENG-132`).
- Probar la conexión directa y emitir dos cadenas de conexión distintas (`G-A03`):
  - **Runtime (pooler `-pooler`):** asignar a `DATABASE_URL` únicamente en Render (`upward-english-api-production`).
  - **Migraciones (directa sin `-pooler`):** asignar a `MIGRATION_DATABASE_URL` únicamente en GitHub Actions (`production`).
- *Referencia posterior al aviso de la profesora:* cuando se autorice pasar a **Neon Launch**, desactivar *scale-to-zero* durante el horario de clase y ampliar el historial PITR a `7` días (`604.800 s`).

### Cloudflare R2 Free (`ENG-004`)

- Crear el bucket privado **`upward-english-prod`** dentro de la capa **R2 Free** (`10 GB` incluidos, sin acceso público anónimo).
- Crear credenciales S3 de R2 exclusivas de producción (distintas de `upward-english-staging` y con permisos acotados solo a `upward-english-prod`).
- Configurar política CORS del bucket permitiendo únicamente el origen activo (`https://upwardenglish.app` una vez alineada la configuración) con métodos `PUT` y `GET` para URLs prefirmadas de audio.

### Render Free (`upward-english-api-production`, `ENG-003`, `ENG-138`)

Aplicar la configuración equivalente de [`render.yaml`](../render.yaml) en plan gratuito y verificar manualmente en el servicio `upward-english-api-production`:

- **Plan vigente hasta aviso de la profesora:** **`free`** (`512 MB` RAM), **`numInstances: 1`**, **autoescalado desactivado**, **`autoDeploy: 'no'`** y health check `/health`. El workflow [`.github/workflows/production-deploy.yml`](../.github/workflows/production-deploy.yml) (`scripts/deploy-render.mjs --check`) valida `autoDeploy: 'no'`, `numInstances === 1` y autoescalado desactivado antes de mutar nada (no exige `starter`).
- **Nota de configuración actual:** [`render.yaml`](../render.yaml) ya no declara `upward-english-api-production` ni ningún plan de pago Starter (se retiraron para evitar cobros por sincronización automática del Blueprint); si en el futuro se aprovisiona un entorno separado de producción, configurarlo explícitamente en **Render Free** (o en `starter` solo tras aprobación explícita de la profesora) y con `WEB_BASE_URL: https://upwardenglish.app`.
- **Límites operativos aceptados en Render Free:** suspensión de la instancia tras `15` minutos sin tráfico (~60 s de arranque en frío; los `@Cron` de `@nestjs/schedule` no corren mientras la instancia duerme) y tope de `5 GB/mes` de ancho de banda en el workspace Hobby (los audios suben directo a R2, no por la API).
- *Referencia posterior al aviso de la profesora:* migrar a **Render Starter** ($7/mes, `0,5` CPU y `512 MB`, siempre activo) cuando la profesora confirme el paso a plan de pago para eliminar arranques en frío y garantizar ejecución continua de `@Cron`.
- **Custom domain:** asociar `api.upwardenglish.app` con certificado TLS emitido.
- **Prohibido:** no definir `MIGRATION_DATABASE_URL` en Render (`G-A03`).
- **Proxy real (`TRUST_PROXY`):** Render sirve detrás de su borde en Cloudflare; comprobar en logs que `request.ip` registra la IP real del alumno/docente y fijar `TRUST_PROXY` explícito (p. ej. número de saltos) si fuera necesario para no agrupar un aula entera en `RateLimiterGuard`.
- **Actualización PWA (`APP_MIN_VERSION`):** definir opcionalmente `APP_MIN_VERSION` en formato SemVer (`MAJOR.MINOR.PATCH`) cuando se necesite exigir recarga en tablets.

Variables `sync: false` que deben cargarse en Render (`upward-english-api-production`):

| Variable | Origen y regla |
| --- | --- |
| `DATABASE_URL` | Cadena `-pooler` de Neon Free producción (Neon Launch tras aviso de la profesora) |
| `JWT_SECRET` | Secreto aleatorio nuevo de >= 64 caracteres (`openssl rand -hex 32`), distinto al de staging |
| `R2_ACCOUNT_ID` | ID de cuenta Cloudflare del bucket `upward-english-prod` |
| `R2_BUCKET_NAME` | `upward-english-prod` |
| `R2_ACCESS_KEY_ID` | Access Key R2 exclusiva de producción |
| `R2_SECRET_ACCESS_KEY` | Secret Key R2 exclusiva de producción |
| `RESEND_API_KEY` | API key de Resend (plan Free hasta aviso de la profesora) para envío real desde `notificaciones@upwardenglish.app` |
| `SENTRY_DSN` | DSN privado del proyecto API producción en Sentry/GlitchTip (plan Free hasta aviso de la profesora) |

*(Las variables `APP_ENV=production`, `PORT=10000`, `COOKIE_DOMAIN=.upwardenglish.app`, `COOKIE_PREFIX=upward_english_` y `MAIL_FROM=notificaciones@upwardenglish.app` ya están fijadas en [`render.yaml`](../render.yaml); `WEB_BASE_URL` figura allí todavía como `https://app.upwardenglish.app` y debe alinearse a `https://upwardenglish.app` junto con `apps/web/wrangler.jsonc`.)*

### Cloudflare Workers Free (`upward-english-web-production`)

- Mantener la cuenta de producción en el plan **Cloudflare Workers Free** hasta aviso de la profesora (límite de bundle comprimido **<= 3 MiB** —validado en CI por `scripts/check-worker-size.mjs`— y `10 ms` de CPU por petición) y asociar el dominio web del proyecto `upwardenglish.app`.
- Confirmar tras el primer despliegue que el Worker responde en `https://upwardenglish.app/login` con cabecera CSP que incluye `https://api.upwardenglish.app` y el origen HTTPS del DSN de Sentry/GlitchTip.
- *Referencia posterior al aviso de la profesora:* pasar a **Workers Paid** (`10 MiB` de bundle) únicamente si la profesora autoriza el salto a planes de pago o el bundle supera `3 MiB`.

### Resend Free, Sentry / GlitchTip Free (`ENG-131`) y monitor externo (`/health`, `ENG-138`)

- **Resend Free:** conservar la capa gratuita de Resend sobre el dominio verificado `upwardenglish.app` (`notificaciones@upwardenglish.app`) hasta aviso de la profesora.
- **Sentry / GlitchTip Free:** crear proyectos de producción en plan gratuito para API y Web, configurar *Allowed Domains* con `https://upwardenglish.app` (`POST`, `OPTIONS`; cabeceras `Content-Type`, `X-Sentry-Auth`), y verificar `send_default_pii: false` y llegada de alertas al equipo.
- **Monitor externo `/health`:** configurar un chequeo HTTP cada 5 minutos contra `https://api.upwardenglish.app/health` (esperando HTTP `200` y `{"status":"ok"}`) con notificación al equipo técnico ante caída (teniendo en cuenta que en Render Free puede provocar despertares tras inactividad).

## 4. Configuración en GitHub Actions

1. En `Settings → Environments → New environment`, crear **`production`** (no usar los entornos vacíos residuales `master - upward-english-api-*`).
2. Activar **Required reviewers** (aprobación humana obligatoria antes de migrar/desplegar) y restringir las ramas permitidas a **`master`**.
3. Cargar en el environment **`production`**:

| Clase | Nombre | Valor esperado |
| --- | --- | --- |
| Secret | `MIGRATION_DATABASE_URL` | Conexión directa (sin `-pooler`) a Neon Free producción (Neon Launch tras aviso) |
| Secret | `RENDER_API_KEY` | API key de Render para desplegar por `commitId` |
| Secret | `CLOUDFLARE_API_TOKEN` | Token acotado a `upward-english-web-production` y sus assets |
| Secret | `R2_BACKUP_ACCESS_KEY_ID` *(o `R2_ACCESS_KEY_ID`)* | Access Key R2 para respaldos (`db-backup.yml`) |
| Secret | `R2_BACKUP_SECRET_ACCESS_KEY` *(o `R2_SECRET_ACCESS_KEY`)* | Secret Key R2 para respaldos (`db-backup.yml`) |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | ID de cuenta Cloudflare |
| Variable | `RENDER_SERVICE_ID` | ID `srv-...` de `upward-english-api-production` |
| Variable | `PROD_API_URL` | `https://api.upwardenglish.app` |
| Variable | `PROD_WEB_URL` | `https://upwardenglish.app` |
| Variable | `NEXT_PUBLIC_SENTRY_DSN` | DSN público `https://...` del proyecto Web producción |
| Variable | `R2_BACKUP_BUCKET_NAME` *(o `R2_BUCKET_NAME`)* | `upward-english-prod` (o bucket privado dedicado a backups) |

4. En `Settings → Secrets and variables → Actions → Variables` (nivel **Repository**), habilitar únicamente cuando todo lo anterior esté verificado:
   - `PRODUCTION_DEPLOY_ENABLED = true`
   - `DB_BACKUP_ENABLED = true`

## 5. Ejecución de la promoción y recuperación ante fallos

1. Verificar que el commit objetivo en `master` pasó todas las compuertas de [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) y `staging-e2e`.
2. Abrir `Actions → Despliegue controlado a producción (ENG-138) → Run workflow` sobre **`master`**:
   - Escribir `PRODUCCION` en `confirm_production`.
   - Indicar la versión SemVer en `app_version` (p. ej. `1.0.0`).
3. Aprobar la compuerta del environment `production`. El job serializado (`cancel-in-progress: false`):
   - Valida confirmación, SemVer, HTTPS, `autoDeploy: 'no'`, `numInstances === 1` y autoescalado desactivado antes de tocar infraestructura.
   - Compila con `CLOUDFLARE_ENV=production`, `COOKIE_PREFIX=upward_english_` y presupuesto gzip <= 3 MiB (compatible con Cloudflare Workers Free).
   - Ejecuta `pnpm db:migrate` contra Neon producción, despliega ese `commitId` exacto en Render, exige `404` en `/docs` (`G-C07`), publica el Worker y comprueba `https://upwardenglish.app/login` (con `PROD_WEB_URL` alineada).
4. **Si algo falla después de migrar:** no existe reversión automática entre Neon, Render y Cloudflare. Conservar los logs del SHA fallido, corregir hacia adelante o ejecutar el procedimiento de restauración verificada descrito en [respaldo-y-restauracion.md](./respaldo-y-restauracion.md).
