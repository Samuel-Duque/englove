# Respaldo y restauración de PostgreSQL 18 (ENG-132)

Procedimiento técnico de respaldo semanal hacia Cloudflare R2 privado, verificación de historial PITR en Neon y ensayo de restauración fuera del proceso de la API (`CONTEXT §11.2`, `§12.11`, `architecture-overview.md §11.3`).

## 1. Historial de restauración (PITR) en Neon

- **Entorno activo de producción (consolidado desde `staging`, decisiones 149 y 150):** opera en **Neon Free** (proyecto `hidden-pond-08485990` / `Englove`) hasta aviso de la profesora, por lo que conserva **`21.600 s` (`6` horas)** de historial de restauración PITR y depende del respaldo semanal `pg_dump` hacia R2 (`upward-english-staging`) para retención superior.
- **Referencia posterior al aviso de la profesora (Neon Launch):** al autorizarse el paso a planes de pago, ampliar/verificar PITR hasta **`7` días (`604.800 s`)**.
- **Comprobación rápida vía API de Neon** (sin imprimir llaves):
  ```powershell
  $headers = @{ Authorization = "Bearer $env:NEON_API_KEY"; Accept = "application/json" }
  Invoke-RestMethod -Uri "https://console.neon.tech/api/v2/projects/<project_id>" -Headers $headers |
    Select-Object -ExpandProperty project |
    Select-Object id, name, pg_version, history_retention_seconds
  ```
- **Recuperación PITR en Neon:** desde la consola de Neon o su API (`POST /projects/{id}/branches`), crear una rama apuntando a `parent_timestamp` anterior al incidente, validar los datos antes de promover y actualizar las cadenas de conexión solo tras confirmar integridad.

## 2. Respaldo semanal automatizado en GitHub Actions (`db-backup.yml`)

El workflow [`.github/workflows/db-backup.yml`](../.github/workflows/db-backup.yml) se ejecuta:
- **Semanalmente:** cada domingo a las `08:00 UTC` (`03:00 America/Bogota`), si la variable de repositorio `DB_BACKUP_ENABLED` es `'true'`, respaldando por defecto el environment **`staging`** (entorno de producción consolidado por decisión 150).
- **Manualmente (`workflow_dispatch`):** eligiendo `target_environment` (`staging` o `production`, con `staging` por defecto) y `verify_restore` (`true` por defecto).

### Configuración requerida por environment (`staging` / `production`)

| Clase | Nombre | Uso |
|---|---|---|
| Variable de repositorio | `DB_BACKUP_ENABLED` | `'true'` para activar la ejecución programada semanal |
| Secret del environment | `MIGRATION_DATABASE_URL` | Conexión directa a Neon (sin `-pooler`, obligatoria por `G-A03`) |
| Variable del environment | `R2_ACCOUNT_ID` o `CLOUDFLARE_ACCOUNT_ID` | Cuenta propietaria del bucket R2 |
| Variable del environment | `R2_BACKUP_BUCKET_NAME` o `R2_BUCKET_NAME` | Bucket privado destino en R2 (respaldo o propio del entorno) |
| Secret del environment | `R2_BACKUP_ACCESS_KEY_ID` o `R2_ACCESS_KEY_ID` | Credencial acotada al bucket R2 (escritura/lectura/borrado de retención) |
| Secret del environment | `R2_BACKUP_SECRET_ACCESS_KEY` o `R2_SECRET_ACCESS_KEY` | Secreto S3 del token de R2 |

### Política de retención y formato
- **Formato:** PostgreSQL custom comprimido (`pg_dump --format=custom --compress=gzip:6 --no-owner --no-privileges`) con `postgres:18-alpine@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58` (PostgreSQL `18.7`).
- **Clave en R2:** `backups/db/<entorno>/upward-english-<entorno>-<YYYYMMDDTHHMMSSZ>.dump`, con metadatos `sha256`, `app_env` y `format: pg_custom`.
- **Integridad:** tras `pg_dump`, se verifica `pg_restore --list`, se calcula `sha256`, se sube al bucket privado y se valida `HeadObject` (`ContentLength` y `sha256`).
- **Retención:** `BACKUP_RETENTION_COUNT=8` (conserva los últimos 8 respaldos semanales por entorno y elimina los más antiguos).

## 3. Runbook manual (`scripts/db-backup.mjs`)

### Comprobar acceso al bucket sin mutar datos
```bash
node scripts/db-backup.mjs --check
```

### Generar y subir respaldo manual
```bash
APP_ENV=staging \
MIGRATION_DATABASE_URL="postgresql://..." \
R2_ACCOUNT_ID="..." \
R2_BUCKET_NAME="upward-english-staging" \
R2_ACCESS_KEY_ID="..." \
R2_SECRET_ACCESS_KEY="..." \
PG_DOCKER_IMAGE="postgres:18-alpine@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58" \
node scripts/db-backup.mjs backup
```

### Restaurar de forma segura en una base destino limpia
El script prohíbe restaurar si `RESTORE_DATABASE_URL` coincide con la base origen, si usa un host `-pooler.` de Neon o si falta `--confirm-target-db=<nombre_db>`.

```bash
APP_ENV=staging \
MIGRATION_DATABASE_URL="postgresql://..." \
RESTORE_DATABASE_URL="postgresql://..." \
R2_ACCOUNT_ID="..." \
R2_BUCKET_NAME="upward-english-staging" \
R2_ACCESS_KEY_ID="..." \
R2_SECRET_ACCESS_KEY="..." \
PG_DOCKER_IMAGE="postgres:18-alpine@sha256:160c9d77c84f677c94b26bd4756374f9e5a482a2d225b727776e4d8ad864bf58" \
node scripts/db-backup.mjs restore --latest --confirm-target-db=<nombre_db>
```
Para restaurar un snapshot específico en vez del más reciente, reemplazar `--latest` por `--key=backups/db/...dump`.

## 4. Evidencia del ensayo local (12 de diciembre de 2026)

- **Origen:** `upward_english_load` en Docker PostgreSQL `18.6` (`seed:volume` + `10` audios transcodificados).
- **Destino S3 local:** bucket privado `upward-english-dev` en MinIO (`http://127.0.0.1:9000`).
- **Resultados verificados:**
  - `node scripts/db-backup.mjs --check` → `Check OK`.
  - `node scripts/db-backup.mjs backup` → `backups/db/local/upward-english-local-20261213T030629Z.dump` (`111.612` bytes, `sha256=86b69925ea8943e2c5677e3e585376533aa7a5355af876e9cc2e4b7aa74de139`, `retenidos=1`).
  - `node scripts/db-backup.mjs restore --latest` (sin `--confirm-target-db`) → abortó con código `1`.
  - `node scripts/db-backup.mjs restore --latest --confirm-target-db=upward_english_restore_drill` → restaurado y verificado al **100 %** frente a la base origen: `_prisma_migrations=5`, `organizations=1`, `users=101`, `students=100`, `groups=4`, `group_memberships=100`, `activities=3`, `assignments=12`, `attempts=119`, `media_assets=19`, `progress_events=139`.
- **Estado operativo de `ENG-132` (cerrada 2026-12-13 / 2026-12-14):** los secretos y variables de R2 quedaron configurados en GitHub, `DB_BACKUP_ENABLED=true` está activo y el workflow `.github/workflows/db-backup.yml` quedó verificado con respaldo y restauración real en verde sobre `staging` hacia el bucket privado `upward-english-staging` (`verify_restore: true`, ejecución exitosa en `master` el 2026-12-14).
