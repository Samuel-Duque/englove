# Promoción y aprovisionamiento de producción (`ENG-003`, `ENG-004`, `ENG-131`, `ENG-138`)

Procedimiento operativo de lanzamiento en producción sobre Cloudflare Workers Paid, Render Starter, Neon Launch, Cloudflare R2, Resend y Sentry/GlitchTip. Complementa a [Promoción a staging](./despliegue-staging.md) y [Respaldo y restauración](./respaldo-y-restauracion.md).

## 1. Prerrequisitos antes del corte

Antes de habilitar `PRODUCTION_DEPLOY_ENABLED=true`, confirmar todas las compuertas previas:

- [ ] **Staging E2E (`ENG-130`):** primera corrida verde de `staging-e2e` en [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) contra `staging`.
- [ ] **Respaldo y restauración (`ENG-132`):** respaldo real a R2 y ensayo verificado de restauración en staging según [respaldo-y-restauracion.md](./respaldo-y-restauracion.md).
- [ ] **Observabilidad (`ENG-131`):** recepción de errores Web/API sin PII (`send_default_pii: false`) y entrega de alertas comprobadas en staging.
- [ ] **Términos y Condiciones (`SPEC-02 §11`):** texto definitivo, versión y enlace en `/terminos` aprobados por el líder y la clienta (retirar el aviso legal provisional antes de `ENG-139`).
- [ ] **Hitos y decisión go/no-go (`ENG-137`):** aceptación de H1–H3, pruebas en tablets reales (`ENG-008`) y especificaciones `SPEC-01` a `SPEC-11` en `Verificada`.

## 2. Inventario DNS de `upwardenglish.app` (decisión 58)

Estado verificado contra `1.1.1.1` el 12 de diciembre de 2026 y ajustes necesarios antes del lanzamiento:

| Subdominio / Registro | Tipo | Estado / Destino requerido | Nota operativa |
| --- | --- | --- | --- |
| `app.upwardenglish.app` | Custom Domain (Workers) | **Aprovisionar** → Worker `upward-english-web-production` | Origen único de la web autenticada (`WEB_BASE_URL` y `OriginGuard`) |
| `api.upwardenglish.app` | `CNAME` | **Aprovisionar** → `upward-english-api-production.onrender.com` | Nube gris (DNS-only) recomendada; si opera con nube naranja, fijar `TRUST_PROXY` tras verificar `request.ip` en Render |
| `upwardenglish.app` | Redirect / Landing | **Desacoplar de staging** → `301` hacia `https://app.upwardenglish.app` | **Importante:** hoy `env.staging` en [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) reclama `upwardenglish.app` junto a `app-staging.upwardenglish.app` |
| `www.upwardenglish.app` | `CNAME` / Redirect | Opcional → redirect `301` hacia `https://app.upwardenglish.app` | Evita `NXDOMAIN` si alguien antepone `www.` |
| `app-staging.upwardenglish.app` | Custom Domain (Workers) | Ya apunta a staging | Conservar únicamente este host para el Worker de staging tras el corte |
| `api-staging.upwardenglish.app` | `CNAME` | Ya apunta a `upward-english-api-staging.onrender.com` | Mantener separado de producción |
| `send.upwardenglish.app` | `CNAME` + `TXT` + `MX` | Ya verificado (`send.forge.rmta.net`, SPF Resend) | Conservar |
| `resend._domainkey.upwardenglish.app` | `TXT` | Ya verificado (clave pública DKIM) | Conservar |
| `_dmarc.upwardenglish.app` | `TXT` | **Agregar** (`"v=DMARC1; p=none;"` mínimo inicial) | Faltante en la auditoría del 12-12-2026; imprescindible para entregabilidad de `notificaciones@upwardenglish.app` |

### Corte del dominio raíz `upwardenglish.app`

[`OriginGuard`](../apps/api/src/common/guards/origin.guard.ts) acepta un único origen (`WEB_BASE_URL = https://app.upwardenglish.app`). Por ello, toda navegación autenticada de producción debe vivir en `https://app.upwardenglish.app`. Antes de abrir el piloto:

1. Retirar `{ "pattern": "upwardenglish.app", "custom_domain": true }` de `env.staging.routes` en [`apps/web/wrangler.jsonc`](../apps/web/wrangler.jsonc) (dejando staging exclusivamente en `app-staging.upwardenglish.app`) y actualizar `STAGING_WEB_URL` en el environment `staging` de GitHub a `https://app-staging.upwardenglish.app`.
2. Configurar en Cloudflare una Redirect Rule `301` desde `https://upwardenglish.app/*` (y `www.upwardenglish.app/*`) hacia `https://app.upwardenglish.app/$1`.

## 3. Aprovisionamiento por proveedor

### Neon Launch (producción, `ENG-004`, decisión 82)

- Crear proyecto/base de producción en plan **Neon Launch**.
- Desactivar **scale-to-zero** durante el horario de clase para evitar latencia de arranque en frío.
- Confirmar el historial de restauración puntual (PITR) y probar la conexión directa.
- Emitir dos cadenas de conexión distintas (`G-A03`):
  - **Runtime (pooler `-pooler`):** asignar a `DATABASE_URL` únicamente en Render (`upward-english-api-production`).
  - **Migraciones (directa sin `-pooler`):** asignar a `MIGRATION_DATABASE_URL` únicamente en GitHub Actions (`production`).

### Cloudflare R2 (`ENG-004`)

- Crear el bucket privado **`upward-english-prod`** (sin acceso público anónimo).
- Crear credenciales S3 de R2 exclusivas de producción (distintas de `upward-english-staging` y con permisos acotados solo a `upward-english-prod`).
- Configurar política CORS del bucket permitiendo únicamente el origen `https://app.upwardenglish.app` con métodos `PUT` y `GET` para URLs prefirmadas de audio.

### Render Starter (`upward-english-api-production`, `ENG-003`, `ENG-138`)

Aplicar [`render.yaml`](../render.yaml) y verificar manualmente en el servicio `upward-english-api-production`:

- **Plan y escala:** `Starter` (`512 MB` RAM), **`numInstances: 1`**, **autoescalado desactivado**, **`autoDeploy: 'no'`** y health check `/health`. El workflow [`.github/workflows/production-deploy.yml`](../.github/workflows/production-deploy.yml) valida estas cuatro condiciones antes de mutar nada.
- **Custom domain:** asociar `api.upwardenglish.app` con certificado TLS emitido.
- **Prohibido:** no definir `MIGRATION_DATABASE_URL` en Render (`G-A03`).
- **Proxy real (`TRUST_PROXY`):** Render sirve detrás de su borde en Cloudflare; comprobar en logs que `request.ip` registra la IP real del alumno/docente y fijar `TRUST_PROXY` explícito (p. ej. número de saltos) si fuera necesario para no agrupar un aula entera en `RateLimiterGuard`.
- **Actualización PWA (`APP_MIN_VERSION`):** definir opcionalmente `APP_MIN_VERSION` en formato SemVer (`MAJOR.MINOR.PATCH`) cuando se necesite exigir recarga en tablets.

Variables `sync: false` que deben cargarse en Render (`upward-english-api-production`):

| Variable | Origen y regla |
| --- | --- |
| `DATABASE_URL` | Cadena `-pooler` de Neon Launch producción |
| `JWT_SECRET` | Secreto aleatorio nuevo de >= 64 caracteres (`openssl rand -hex 32`), distinto al de staging |
| `R2_ACCOUNT_ID` | ID de cuenta Cloudflare del bucket `upward-english-prod` |
| `R2_BUCKET_NAME` | `upward-english-prod` |
| `R2_ACCESS_KEY_ID` | Access Key R2 exclusiva de producción |
| `R2_SECRET_ACCESS_KEY` | Secret Key R2 exclusiva de producción |
| `RESEND_API_KEY` | API key de Resend para envío real desde `notificaciones@upwardenglish.app` |
| `SENTRY_DSN` | DSN privado del proyecto API producción en Sentry/GlitchTip |

*(Las variables `APP_ENV=production`, `PORT=10000`, `COOKIE_DOMAIN=.upwardenglish.app`, `COOKIE_PREFIX=upward_english_`, `WEB_BASE_URL=https://app.upwardenglish.app` y `MAIL_FROM=notificaciones@upwardenglish.app` ya están fijadas en [`render.yaml`](../render.yaml).)*

### Cloudflare Workers Paid (`upward-english-web-production`)

- Activar plan **Workers Paid** en la cuenta de producción y asociar el dominio personalizado `app.upwardenglish.app`.
- Confirmar tras el primer despliegue que el Worker responde en `https://app.upwardenglish.app/login` con cabecera CSP que incluye `https://api.upwardenglish.app` y el origen HTTPS del DSN de Sentry.

### Observabilidad (`ENG-131`) y monitor externo (`/health`, `ENG-138`)

- **Sentry / GlitchTip:** crear proyectos de producción para API y Web, configurar *Allowed Domains* con `https://app.upwardenglish.app` (`POST`, `OPTIONS`; cabeceras `Content-Type`, `X-Sentry-Auth`), y verificar `send_default_pii: false` y llegada de alertas al equipo.
- **Monitor externo `/health`:** configurar un chequeo HTTP cada 5 minutos contra `https://api.upwardenglish.app/health` (esperando HTTP `200` y `{"status":"ok"}`) con notificación al equipo técnico ante caída.

## 4. Configuración en GitHub Actions

1. En `Settings → Environments → New environment`, crear **`production`** (no usar los entornos vacíos residuales `master - upward-english-api-*`).
2. Activar **Required reviewers** (aprobación humana obligatoria antes de migrar/desplegar) y restringir las ramas permitidas a **`master`**.
3. Cargar en el environment **`production`**:

| Clase | Nombre | Valor esperado |
| --- | --- | --- |
| Secret | `MIGRATION_DATABASE_URL` | Conexión directa (sin `-pooler`) a Neon Launch producción |
| Secret | `RENDER_API_KEY` | API key de Render para desplegar por `commitId` |
| Secret | `CLOUDFLARE_API_TOKEN` | Token acotado a `upward-english-web-production` y sus assets |
| Secret | `R2_BACKUP_ACCESS_KEY_ID` *(o `R2_ACCESS_KEY_ID`)* | Access Key R2 para respaldos (`db-backup.yml`) |
| Secret | `R2_BACKUP_SECRET_ACCESS_KEY` *(o `R2_SECRET_ACCESS_KEY`)* | Secret Key R2 para respaldos (`db-backup.yml`) |
| Variable | `CLOUDFLARE_ACCOUNT_ID` | ID de cuenta Cloudflare |
| Variable | `RENDER_SERVICE_ID` | ID `srv-...` de `upward-english-api-production` |
| Variable | `PROD_API_URL` | `https://api.upwardenglish.app` |
| Variable | `PROD_WEB_URL` | `https://app.upwardenglish.app` |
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
   - Compila con `CLOUDFLARE_ENV=production`, `COOKIE_PREFIX=upward_english_` y presupuesto gzip <= 3 MiB.
   - Ejecuta `pnpm db:migrate` contra Neon producción, despliega ese `commitId` exacto en Render, exige `404` en `/docs` (`G-C07`), publica el Worker y comprueba `https://app.upwardenglish.app/login`.
4. **Si algo falla después de migrar:** no existe reversión automática entre Neon, Render y Cloudflare. Conservar los logs del SHA fallido, corregir hacia adelante o ejecutar el procedimiento de restauración verificada descrito en [respaldo-y-restauracion.md](./respaldo-y-restauracion.md).
