# SPEC-22 — Apoyo multimedia en actividades y calendario de entregas

| Campo                | Valor                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado               | Implementada                                                                                                                                                                                                                            |
| Etapa                | 23 — Apoyo multimedia en actividades y calendario de entregas                                                                                                                                                                           |
| Tareas               | ENG-270 a ENG-276                                                                                                                                                                                                                       |
| Referencias          | CONTEXT §2.4, §5.1–§5.2, §6, §7.2, §9, §10, §14 (decisiones 20, 34, 37, 55, 58, 64, 66, 67, 75, 80, 84, 88, 89, 98, 99, 133, 134, 142, 149, 150, 151, 155, 157, 158, 161, 162, 164, 165), §16–§17 · architecture §3.1, §3.5, §3.6, §4.1–§4.5, §5.1, §5.3, §6.2–§6.5, §7.6, §8.1–§8.5, §10.2–§10.3, §13 · SPEC-03, SPEC-04, SPEC-05, SPEC-14, SPEC-15, SPEC-18, SPEC-19 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-26                                                                                                                                                                                                         |

## 1. Contexto y objetivo

Upward English cubre lectura, escritura y expresión oral (`fill_blank`, `open_question`, `speaking`, `exam`) más microjuegos (`game`), pero aún carece de apoyo auditivo y visual docente en actividades asignables: en `SPEC-14` las imágenes en Cloudflare R2 se limitaron a `game` y todavía no es posible adjuntar audios docentes (grabados o `.mp3`/`.m4a`) para dictados, comprensión auditiva o modelos de pronunciación. Además, al crecer grupos y unidades (`SPEC-18`), la lista plana en `/asignaciones` dificulta ver semanas saturadas y obliga a re-asignar tareas una por una al abrir un nuevo grupo.

Esta spec inaugura la **Ola 4** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) uniendo **`FEAT-09a`** (imagen + audio docente en `fill_blank`, `open_question`, `speaking` y `exam`) y **`FEAT-10`** (calendario mensual/semanal, clonado atómico en lote y bloque «Esta semana» en `/inicio` alumno), bajo presupuesto **`\$0/mes`** (decisiones 149 y 150). Reutiliza `ActivityMediaAsset` (`SPEC-14`) y `SerialAudioTranscodeQueue` (`SPEC-19`, concurrencia `= 1` en Render Free 512 MB), añadiendo **bypass de `ffmpeg`** para `.mp3`/`.m4a` nativos para ahorrar RAM y CPU.

Entregar *Listening* sobre los tipos asignables actuales valida el uso real con la profesora sin modificar la Decisión 66; el eventual 6.º tipo `ActivityType.listening` queda para `SPEC-23` (`FEAT-09b`). Las preguntas `Q22-01` a `Q22-04` (Ronda 31) quedaron cerradas y aprobadas en la **Decisión 165** (`CONTEXT §14`).

## 2. Alcance

- **Incluye:**
  - Contratos Zod multimedia opcionales en `packages/shared` (`fill_blank`, `open_question`, `speaking`, `exam`), constantes (`2..180 s`, `<= 5 MiB`, `<= 5` audios y `<= 10` imágenes en asignables) y esquemas `clone-batch` (`1..25`) (`ENG-270`).
  - Modelo Prisma `ActivityAudioAsset` (`36` modelos totales / `35` tenant), columna `SpeakingDetail.media Json?`, migración aditiva Prisma Migrate y `schema.spec.ts` (`ENG-270`).
  - Pipeline de audio docente (`POST /media/activity-audio/upload-url`, `confirm` con `HeadObject` + `ffprobe` + bypass `ffmpeg` MP3/M4A + `SerialAudioTranscodeQueue` WebM/OGG), generalización de `ActivityMediaService` (vinculación, convivencia con `example_url`, hidratación `3600 s`, clonado R2 en `duplicateActivity()`, refresco anti-IDOR y purga en `MaintenanceService`) (`ENG-271`).
  - Ventana `from`/`to` (`<= 180` días, `limit <= 200`) en `GET /assignments` y `POST /assignments/clone-batch` atómico con `pg_advisory_xact_lock` ordenados (`ENG-272`).
  - UI docente multimedia (`SPEC-15`): selector de imagen + `TeacherAudioPicker` (micrófono o `.mp3`/`.m4a`) en `FillBlankExamEditor` y `OpenQuestionSpeakingEditor`, más `ActivityPreviewModal` (`ENG-273`).
  - UI estudiante (`Kids`/`Teens`, WCAG 2.2 AA): `ActivityAudioPlayer` (`>= 48 px`, `0.8×`/`1.0×`, pausa mutua con TTS Kids, refresco de firma) e imágenes accesibles en `ActivityRenderer` (`ENG-274`).
  - Calendario (`Lista | Calendario` CSS Grid en `/asignaciones`), modal «Clonar a otro grupo» con vista previa y bloque «Esta semana» en `/inicio` alumno (`ENG-275`).
  - Pruebas PG18 + MinIO + `ffprobe`/`ffmpeg` reales, Playwright + `axe` `wcag22aa`, `check:e2e-quality`, Worker `<= 3 MB` gzip, guardrails `0` errores y `planning/manual-profesora.md` (`ENG-276`).
- **No incluye (y dónde se cubre):**
  - Sexto tipo `ActivityType.listening` con MC/VF autocalificables y `maxPlays`: `SPEC-23` (`FEAT-09b`).
  - Audio docente en microjuegos (`ActivityType.game`): fuera de alcance (`SPEC-14` cubre imágenes/iconos/`sound.ts`).
  - Descarga local de audios por alumnos o caché offline de R2: excluido (`NetworkOnly`, [architecture §10.2](../planning/architecture-overview.md)).
  - Reprogramación drag-and-drop en calendario, edición masiva de fechas existentes, librerías pesadas (`fullcalendar`), exportación `.ics`/Google Calendar, WebSockets o IA en runtime ([CONTEXT §2.4](../.agents/CONTEXT.md)).

## 3. Requisitos funcionales

**RF-1 — Contratos Zod multimedia y `clone-batch` en `packages/shared`.** ENG-270; decisiones 20, 66, 88, 155; architecture §5.1, §13.

- **Dado** `packages/shared`
  **Cuando** se definen `ACTIVITY_AUDIO_MIN_SECONDS = 2`, `ACTIVITY_AUDIO_MAX_SECONDS = 180`, `ACTIVITY_AUDIO_MAX_BYTES = 5 * 1024 * 1024`, `ACTIVITY_NON_GAME_MAX_IMAGES = 10`, `ACTIVITY_NON_GAME_MAX_AUDIOS = 5`, `ASSIGNMENT_CLONE_BATCH_MAX = 25` y `ActivityMediaSupportSchema` (`imageAssetId?`, `imageAlt? <= 200` sin HTML, `imageUrl?`, `audioAssetId?`, `audioUrl?`, `audioDurationSeconds?`, `audioIsConverted?`, `audioTranscodeFailed?`)
  **Entonces** `FillBlankConfigSchema`, `OpenQuestionConfigSchema`, `SpeakingConfigSchema`, `ExamConfigSchema` y `ExamPublishConfigSchema` admiten `media?` en cabecera (y por ítem en `fill_blank`, `open_question`, `exam`, Decisión 165) retrocompatiblemente, validan topes `<= 10` imágenes y `<= 5` audios por actividad, exportan helpers puros `extractActivityMediaAssetIds()`, `stripActivityMediaUrls()`, `hydrateActivityMediaUrls()` y `remapActivityMediaAssetIds()`, y exportan contratos `ActivityAudio*` y `CloneAssignmentsBatch*` sin `any`.

**RF-2 — Modelo Prisma `ActivityAudioAsset`, `SpeakingDetail.media` y migración aditiva.** ENG-270; decisiones 67, 80, 89; architecture §6.2–§6.5.

- **Dado** `apps/api/prisma/schema.prisma` y la migración Prisma Migrate
  **Cuando** se aplica y corre `apps/api/test/schema.spec.ts`
  **Entonces** existen `36` modelos (`35` de tenant con `organization_id` directo y `Organization`), `ActivityAudioAsset` (`activity_audio_assets`) declara sus FKs (`onDelete` explícito), índices y `CHECK (size_bytes > 0)` / `CHECK (transcode_attempts >= 0)` según §6.1, `SpeakingDetail` agrega `media Json?` sin tocar `example_url`, y `TenantPrismaExtension` filtra `ActivityAudioAsset` por `organization_id`.

**RF-3 — Subida prefirmada, confirmación `ffprobe`, bypass `ffmpeg` MP3/M4A y cola serial compartida.** ENG-271; decisiones 34 §13/§21–§22, 55, 64, 84, 142, 149, 150, 162; architecture §3.5, §4.5, §7.6.

- **Dado** una profesora (`Role.teacher`) invocando `POST /api/v1/media/activity-audio/upload-url` con `{ mimeType, sizeBytes, activityId? }` (`audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `audio/webm`, `audio/ogg`; `1..5 MiB`; límite `30/min`)
  **Cuando** el servidor procesa la solicitud
  **Entonces** valida `activityId` en su organización (`404 ACTIVITY_NOT_FOUND`), crea `ActivityAudioAsset` (`pending_upload`) en `org/${organizationId}/activity-audio/${assetId}.${ext}` y responde `201` con URL `PUT` firmada (`300 s`, `ContentLength` y `ContentType` fijados); rechaza `> 5 MiB` con `413 AUDIO_FILE_TOO_LARGE` y `student` con `403 FORBIDDEN`.
- **Dado** un `ActivityAudioAsset` subido a R2
  **Cuando** la profesora invoca `POST /api/v1/media/activity-audio/:id/confirm`
  **Entonces** verifica tenant (`404 MEDIA_NOT_FOUND`), estado (`409 MEDIA_NOT_AVAILABLE` si `deleted`/`pending_delete`; idempotente si `ready`), tamaño vía `HeadObject` (`413`), *magic bytes* y `ffprobe` real (`maxConcurrentProbes = 2`; `422 AUDIO_IMPLAUSIBLE_DURATION` si `< 2 s`, `422 AUDIO_EXCEEDS_MAX_DURATION` si `> 180 s`, `422 INVALID_MEDIA_FORMAT` si corrupto o contiene video real); si es MP3/M4A nativo (§4.2), fija `status = ready` y `requires_transcode = false` **sin encolar `ffmpeg`** (`isConverted: true`); si es WebM/OGG, fija `requires_transcode = true` y encola en `SerialAudioTranscodeQueue` (`kind: 'activity_audio_asset'`, concurrencia `= 1`, recuperación `onModuleInit()` hasta `50` pendientes, `isConverted: false`).

**RF-4 — Ciclo de vida multimedia en actividades asignables, clonado en `duplicateActivity()`, hidratación y purga.** ENG-271; decisiones 55, 67, 75, 89, 155, 162; architecture §5.3, §7.6.

- **Dado** la profesora creando o editando una actividad asignable (`fill_blank`, `open_question`, `speaking`, `exam`) con `imageAssetId`/`audioAssetId`
  **Cuando** guarda la actividad
  **Entonces** valida topes (`422 ACTIVITY_MEDIA_LIMIT_EXCEEDED` si `> 10` imágenes o `> 5` audios), verifica propiedad/tenant/`status = ready`/no vinculado a otra actividad (`422 INVALID_MEDIA_REFERENCE`), elimina cualquier URL enviada por el cliente, vincula los assets a `activity_id`, marca `pending_delete` los desvinculados y mantiene `SpeakingDetail.example_url` retrocompatible.
- **Dado** una actividad asignable leída, duplicada (`POST /activities/:id/duplicate`) o iniciada/reanudada en un `Attempt`
  **Cuando** el servidor responde o ejecuta el job nocturno `audio_retention`
  **Entonces** (a) hidrata `imageUrl` y `audioUrl` (`converted_key ?? key`) por `3600 s` sin exponer claves R2 ni `answer_key`; (b) `duplicateActivity()` clona imágenes y audios en R2 (`CopyObjectCommand` + `cleanupKeys` en rollback) hacia nuevos assets de la versión duplicada; (c) expone `GET /api/v1/media/activity-audio/:id/url` (`teacher`) y `GET /api/v1/me/attempts/:attemptId/activity-audio/:assetId/url` (`student`, anti-IDOR verificando `organization_id`, `student_id`, `status = in_progress` y `activity_id`, `404 MEDIA_NOT_FOUND` en acceso ajeno) con `3600 s` y `Cache-Control: no-store`; y (d) `MaintenanceService.runAudioRetention` purga en R2 solo `ActivityAudioAsset` en `pending_delete` o `pending_upload`/sin actividad (`activity_id IS NULL`) mayores a `pending_upload_ttl_days`, sin borrar audios vinculados.

**RF-5 — Ventana de calendario en `GET /assignments` y `POST /api/v1/assignments/clone-batch` atómico.** ENG-272; decisiones 37, 89, 98, 99, 151; SPEC-04.

- **Dado** una profesora consultando `GET /api/v1/assignments` con `from` y `to` (ISO-8601 con zona horaria, `from <= to`, máximo `180` días, `limit <= 200`)
  **Cuando** ejecuta la consulta
  **Entonces** devuelve asignaciones de su organización solapadas (`opens_at <= to AND due_at >= from`) ordenadas por `due_at ASC, opens_at ASC, id ASC` con `obligatedStudentCount` y `unit` (`< 500 ms` p95), y responde `400 VALIDATION_ERROR` si falta un extremo o el rango es inválido.
- **Dado** una profesora invocando `POST /api/v1/assignments/clone-batch` con `{ sourceAssignmentIds (1..25), targetGroupId, anchorOpensAt }`
  **Cuando** el servidor procesa la transacción
  **Entonces** ordena `activity_id` determinísticamente antes de adquirir `pg_advisory_xact_lock('assign:org:activityId:targetGroupId')`, verifica existencia en tenant (`404 NOT_FOUND`), grupo activo (`409 GROUP_ARCHIVED`), actividades `published` (`409 ACTIVITY_NOT_ASSIGNABLE`), ausencia de `game` (`422 GAME_ASSIGNMENT_NOT_ALLOWED`), ausencia de actividades repetidas en el lote (`400 VALIDATION_ERROR`), desplaza fechas conservando distancias relativas y duraciones (§4.6), rechaza con `422 ASSIGNMENT_CLONE_DATES_EXPIRED` si alguna `newDueAt <= now` o con `409 ASSIGNMENT_ALREADY_ACTIVE` ante conflicto en `targetGroupId` (Decisión 99) **haciendo rollback total (`0` inserciones parciales)**, y responde `201 { items, count }` al tener éxito.

**RF-6 — Editores docentes multimedia y vista previa.** ENG-273; decisiones 133, 155, 157, 158; SPEC-14, SPEC-15.

- **Dado** la profesora en `/actividades/nueva` o `/actividades/[id]` editando `fill_blank`, `open_question`, `speaking` o `exam` (`SPEC-15`)
  **Cuando** usa «Apoyo multimedia (opcional)» en cabecera (o por ítem en `fill_blank`, `open_question`, `exam`, Decisión 165)
  **Entonces** puede subir imagen R2 (`<= 2 MiB`) con `imageAlt` opcional (`<= 200` chars) y grabar audio (`MediaRecorder`, `MM:SS / 03:00`, corte `180 s`, mínimo `2 s`) o subir `.mp3`/`.m4a` (`<= 5 MiB`), ve contadores `X/10` y `Y/5`, estados en `aria-live="polite"`, vista previa y retiro, convive en `speaking` con `exampleUrl` legacy (priorizando audio R2), y previsualiza todo en `ActivityPreviewModal` (Kids/Teens).

**RF-7 — Reproductor `ActivityAudioPlayer` e imágenes accesibles en `ActivityRenderer` (Kids/Teens).** ENG-274; decisiones 122, 133, 155; architecture §3.1, §3.5, §10.3.

- **Dado** un estudiante en `/actividad/[attemptId]` con imagen y/o audio docente en cabecera o ítem
  **Cuando** visualiza y pulsa reproducir en `ActivityAudioPlayer` (`>= 48 × 48 px`, teclado completo)
  **Entonces** las imágenes se muestran responsivas con `alt` accesible, el audio permite reproducciones ilimitadas (Decisión 165) con velocidad **`0.8×` / `1.0×`** (`playbackRate` + `preservesPitch = true`), detiene `window.speechSynthesis.cancel()` en Kids al sonar (y se pausa si el alumno activa TTS), muestra «Preparando el audio de la actividad…» con reintento suave durante conversión, y ante error/URL expirada ofrece «Intentar de nuevo» refrescando vía `/me/attempts/:attemptId/activity-audio/:assetId/url` sin perder respuestas.

**RF-8 — Vista de Calendario (`Lista | Calendario`) y modal «Clonar a otro grupo» en `/asignaciones`.** ENG-275; decisiones 133, 157, 158; SPEC-04, SPEC-15.

- **Dado** la profesora en `/asignaciones` (`SPEC-15`)
  **Cuando** activa **«Calendario»** (`?view=calendario`, `Lista` sigue por defecto; CSS Grid ligero e `Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota' })`)
  **Entonces** consulta `GET /assignments?from&to&limit=200` con filtros activos, alterna Mes/Semana y Anterior/Hoy/Siguiente, muestra pills accesibles (estado + grupo + título) navegables por teclado hacia `/asignaciones/[id]` y estado vacío claro.
- **Dado** la profesora abriendo **«Clonar a otro grupo»**
  **Cuando** elige grupo origen, marca `1..25` asignaciones no canceladas, elige grupo destino activo y `anchorOpensAt`
  **Entonces** ve la vista previa en vivo de fechas en `America/Bogota` con alertas de vencimiento o conflicto activo, envía `POST /assignments/clone-batch`, ante éxito invalida caché con confirmación accesible y ante `409`/`422` mantiene el modal abierto con error traducido.

**RF-9 — Bloque compacto «Esta semana» de solo lectura en `/inicio` del estudiante.** ENG-275; decisiones 133, 152, 159; architecture §3.1, §10.3.

- **Dado** un estudiante (Kids o Teens) en `/inicio` con entregas abiertas o próximas en `7` días (`America/Bogota`)
  **Cuando** carga `/inicio` (Decisión 165)
  **Entonces** ve el bloque **«Esta semana»** integrado sin añadir 7.º ítem a `StudentNav`, con acceso en `1` clic (`<= 2` clics desde `/inicio`, objetivos `>= 48 px` en `360 px`), y sin ruido si no hay entregas próximas.

**RF-10 — Compuerta de verificación integral, regresiones y documentación docente.** ENG-276; decisiones 129, 133, 134, 149, 150; CONTEXT §16.

- **Dado** `ENG-270` a `ENG-275` completadas
  **Cuando** corren `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, integración PG18 + MinIO + `ffprobe`/`ffmpeg` reales, Playwright + `axe` `wcag22aa`, `check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se acredita: bypass verificado de `ffmpeg` en MP3/M4A (`0` invocaciones `ffmpeg`) vs. cola serial `=== 1` en WebM/OGG; clonado R2 en `duplicateActivity()` con rollback; `0` inserciones parciales y `0` deadlocks en `clone-batch` concurrente; anti-IDOR `404` en refresco de audio alumno; pausa mutua TTS Kids + `0.8×`/`1.0×`; `0` violaciones `axe` (`360`/`800`/`1280`); Worker `<= 3 MB` gzip; guardrails `0` errores y `planning/manual-profesora.md` actualizado.

## 4. Reglas de negocio

1. **Topes multimedia en actividades asignables (`FEAT-09a`, Decisión 165):** imágenes `PNG/JPEG/WebP <= 2 MiB` (`[16..4096]` px), máx. **`10`** distintas por actividad (`game` conserva `50`); audios `audio/mpeg`, `audio/mp4`, `audio/x-m4a`, `audio/webm`, `audio/ogg`, `<= 5 MiB`, `2..180 s` medidos con `ffprobe`, máx. **`5`** distintos por actividad.
2. **Bypass determinista de `ffmpeg` (Decisiones 64, 149 y 150):** si `ffprobe` confirma exactamente `1` stream de audio con `codec_name === 'mp3'` (contenedor `mp3`) o `codec_name === 'aac'` (contenedor `mp4`/`m4a`/`mov`), admitiendo como único stream extra una carátula estática `attached_pic` y rechazando video real, se fija `requires_transcode = false` y se omite `SerialAudioTranscodeQueue`. Otros formatos (`webm`/`ogg`) usan `requires_transcode = true` en la cola serial única (`concurrencia = 1`, MP4/AAC `64 kbps`, máx. `3` intentos y fallback a raw, decisión 84).
3. **Ciclo de vida de `ActivityAudioAsset`:**

```mermaid
stateDiagram-v2
  [*] --> pending_upload: POST upload-url
  pending_upload --> ready: POST confirm (HeadObject + ffprobe ok)
  pending_upload --> pending_delete: Error de formato, tamano o duracion
  ready --> pending_delete: Desvinculado al editar actividad
  pending_upload --> deleted: Purga nocturna tras pending_upload_ttl_days
  ready --> deleted: Purga si activity_id IS NULL > pending_upload_ttl_days
  pending_delete --> deleted: Purga nocturna (R2 borrado)
```

4. **Prioridad sobre `SpeakingDetail.example_url`:** si existe `media.audioAssetId`, el alumno ve el reproductor R2; `example_url` queda como respaldo legacy cuando no hay audio R2.
5. **Reproducción en `FEAT-09a` (Decisión 165):** ilimitada durante el intento, con velocidad `0.8×` / `1.0×` (`preservesPitch = true`).
6. **Clonado en lote (`FEAT-10`, Decisiones 98 y 99):** máx. `25` asignaciones por petición; `minOpensAt = min(src.opens_at)`, `newOpensAt = anchorOpensAt + (src.opens_at - minOpensAt)`, `newDueAt = newOpensAt + (src.due_at - src.opens_at)`. Atomicidad estricta: cualquier error revierte todo el lote (`0` éxito parcial). Las asignaciones canceladas no bloquean clonado.
7. **Zona horaria (`America/Bogota`):** API en ISO-8601 UTC; agrupación por día del calendario y «Esta semana» en `America/Bogota`.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). Tenant/autor salen del JWT; ningún DTO acepta `organization_id`, `score` ni timestamps de servidor (decisiones 24 y 37). Esquemas Zod en `packages/shared` (`ENG-270`).

### 5.1 Endpoints nuevos y extensiones

| Método y ruta | Roles | Entrada | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /media/activity-audio/upload-url` | `teacher` | `{ mimeType, sizeBytes (1..5242880), activityId? }` | `201 { assetId, uploadUrl, expiresInSeconds: 300, requiredHeaders }` | `400`, `401`, `403`, `404 ACTIVITY_NOT_FOUND`, `413 AUDIO_FILE_TOO_LARGE`, `429 RATE_LIMITED` |
| `POST /media/activity-audio/:id/confirm` | `teacher` | — | `200 { assetId, audioUrl, expiresInSeconds: 900, durationSeconds, isConverted, transcodeFailed }` | `404 MEDIA_NOT_FOUND`, `409 MEDIA_NOT_AVAILABLE`, `413`, `422 AUDIO_IMPLAUSIBLE_DURATION`, `422 AUDIO_EXCEEDS_MAX_DURATION`, `422 INVALID_MEDIA_FORMAT`, `503 AUDIO_PROCESSOR_UNAVAILABLE` |
| `GET /media/activity-audio/:id/url` | `teacher` | — | `200 ActivityAudioPlaybackUrlResponse` (`3600 s`) | `400`, `401`, `403`, `404 MEDIA_NOT_FOUND` |
| `GET /me/attempts/:attemptId/activity-audio/:assetId/url` *(Decisión 165)* | `student` | — | `200 ActivityAudioPlaybackUrlResponse` (`3600 s`) | `400 STUDENT_PROFILE_REQUIRED`, `401`, `403`, `404 MEDIA_NOT_FOUND` |
| `POST /assignments/clone-batch` | `teacher` | `{ sourceAssignmentIds (1..25), targetGroupId, anchorOpensAt }` | `201 { items: AssignmentView[], count: number }` | `400`, `404 NOT_FOUND`, `409 ACTIVITY_NOT_ASSIGNABLE`, `409 GROUP_ARCHIVED`, `409 ASSIGNMENT_ALREADY_ACTIVE`, `422 GAME_ASSIGNMENT_NOT_ALLOWED`, `422 ASSIGNMENT_CLONE_DATES_EXPIRED` |
| `GET /assignments` *(extensión)* | `teacher` | + `from?`, `to?` (`<= 180` d), `limit <= 200` con ventana | `200 AssignmentListResponse` | `400 VALIDATION_ERROR`, `404 NOT_FOUND` |
| `POST/PATCH /activities`, `POST /activities/:id/duplicate` *(extensión)* | `teacher` | `config.media` / `items[].media` | `ActivityEditor` hidratado (`3600 s`) | + `422 ACTIVITY_MEDIA_LIMIT_EXCEEDED`, `422 INVALID_MEDIA_REFERENCE` |

### 5.2 Formas clave, códigos nuevos y rate limiting

```ts
type ActivityMediaSupport = {
  imageAssetId?: string; imageAlt?: string; imageUrl?: string;
  audioAssetId?: string; audioUrl?: string;
  audioDurationSeconds?: number | null; audioIsConverted?: boolean; audioTranscodeFailed?: boolean;
};
type ActivityAudioPlaybackUrlResponse = {
  url: string; expiresAt: string; expiresIn: number; isConverted: boolean;
  transcodeFailed: boolean; durationSeconds: number | null; format: 'native' | 'converted' | 'raw'; compatibilityWarning: boolean;
};
```

- **Códigos nuevos propuestos para [architecture §13](../planning/architecture-overview.md):** `ACTIVITY_MEDIA_LIMIT_EXCEEDED` (`422`) y `ASSIGNMENT_CLONE_DATES_EXPIRED` (`422`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** `POST /media/activity-audio/upload-url` con `30 req/min` por usuario (`api:user:activity-audio-upload:${user.id}`); resto `120 req/min` estándar.

## 6. Modelo de datos

Cambio aditivo con **Prisma Migrate** sobre los `35` modelos vigentes ([architecture §6.2–§6.5](../planning/architecture-overview.md) y `SPEC-20`) → **`36` modelos** (`35` de tenant + `Organization`). `FEAT-10` no agrega tablas ni columnas.

### 6.1 Nuevo modelo `ActivityAudioAsset` (`activity_audio_assets`)

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | PK |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | FK `Organization(id)` `onDelete: Restrict` (decisión 89) |
| `uploaded_by` | `String @db.Uuid` | `NOT NULL` | FK `User(id)` `onDelete: Restrict` (decisión 80) |
| `activity_id` | `String? @db.Uuid` | `NULL` | FK `Activity(id)` `onDelete: SetNull` |
| `key` | `String @unique` | `NOT NULL` | `org/<orgId>/activity-audio/<assetId>.<ext>` |
| `converted_key` | `String?` | `NULL` | `<base>_converted.mp4` solo si `requires_transcode = true` |
| `mime_type` | `String` | `NOT NULL` | MIME confirmado (`audio/mpeg`, `audio/mp4`, `audio/webm`, `audio/ogg`) |
| `duration_seconds` | `Int?` | `NULL` | Duración `ffprobe` (`2..180`) |
| `size_bytes` | `BigInt` | `NOT NULL` | Bytes confirmados (`<= 5 MiB`) |
| `status` | `MediaAssetStatus` | `NOT NULL`, default `pending_upload` | Enum existente |
| `requires_transcode` | `Boolean` | `NOT NULL`, default `true` | `false` con bypass `ffmpeg` (MP3/M4A) |
| `transcode_attempts` | `Int` | `NOT NULL`, default `0` | Máx. `3` intentos |
| `transcode_failed_at` | `DateTime? @db.Timestamptz` | `NULL` | Fallo definitivo |
| `deleted_at` | `DateTime? @db.Timestamptz` | `NULL` | Purga en R2 |
| `created_at` / `updated_at` | `DateTime @db.Timestamptz` | `NOT NULL` | Timestamps de servidor |

- **Índices:** `(organization_id, activity_id)`, `(organization_id, status, created_at)`, `(uploaded_by)`. **CHECK SQL:** `size_bytes > 0`, `transcode_attempts >= 0`.
- **Columna aditiva en `SpeakingDetail`:** `media Json? @map("media")` (preservando `example_url`). Sin cambios de columnas en `ActivityMediaAsset`, `FillBlankDetail`, `OpenQuestionDetail`, `ExamDetail`, `Assignment` ni `Attempt`.

## 7. Interfaz

Español de Colombia, WCAG 2.2 AA (decisión 133), objetivos táctiles `>= 48 × 48 px` en portal alumno y controles principales docentes, cero librerías npm nuevas, `data-teacher-theme="kids"` (`SPEC-15`) y sin cambios en `csp.ts` (`img-src`/`media-src` ya autorizan R2).

### 7.1 Editores docentes (`/actividades/nueva`, `/actividades/[id]`)

- Bloque «Apoyo multimedia (opcional)» en cabecera de `FillBlankExamEditor` y `OpenQuestionSpeakingEditor` (y por ítem en `fill_blank`, `open_question`, `exam`, Decisión 165) con contadores `Imágenes: X/10 · Audios: Y/5`.
- Imagen R2 (`<= 2 MiB`) con `imageAlt` opcional (`<= 200` chars) y retiro; `TeacherAudioPicker` con «Grabar con micrófono» (`MM:SS / 03:00`, corte `180 s`) o «Subir archivo (.mp3 / .m4a)» (`<= 5 MiB`), vista previa y retiro; `exampleUrl` legacy conservado en `speaking`.
- **`data-testid`:** `teacher-activity-media-section`, `teacher-activity-image-input`, `teacher-activity-image-alt`, `teacher-activity-image-remove`, `teacher-activity-audio-record`, `teacher-activity-audio-stop`, `teacher-activity-audio-file-input`, `teacher-activity-audio-player`, `teacher-activity-audio-remove`, `teacher-activity-media-counter`.

### 7.2 Portal del estudiante (`/actividad/[attemptId]` y `/inicio`)

- **En `/actividad/[attemptId]`:** imágenes responsivas (`object-contain`, `alt` accesible) y `ActivityAudioPlayer` (`>= 48 px`, teclado completo, Kids: «Escucha el audio de tu profe» + «Más lento (0.8×)» / «Normal (1.0×)»; Teens: «Audio de la actividad» + `0.8×`/`1.0×`), pausa mutua con `speechSynthesis` en Kids, estado «Preparando el audio de la actividad…» (3 reintentos cada `5 s`) y «Intentar de nuevo» refrescando URL firmada sin perder respuestas.
- **En `/inicio` (Decisión 165):** bloque compacto «Esta semana» (Kids: «Tu semana de misiones»; Teens: «Agenda de esta semana») en `America/Bogota`, acceso en `1` clic (`<= 2` clics totales), sin 7.º ítem en `StudentNav`.
- **`data-testid`:** `student-activity-media-image`, `student-activity-audio-player`, `student-activity-audio-play`, `student-activity-audio-speed-slow`, `student-activity-audio-speed-normal`, `student-activity-audio-retry`, `student-home-week-agenda`, `student-home-week-agenda-item`.

### 7.3 Calendario y clonado en lote (`/asignaciones`)

- Conmutador `role="tablist"` «Lista | Calendario» (`?view=lista|calendario`, `Lista` por defecto) + botón «Clonar a otro grupo».
- Calendario CSS Grid ligero («Mes | Semana», «Anterior / Hoy / Siguiente», pills accesibles enlazadas a `/asignaciones/[id]` en `America/Bogota`; lista por día en pantallas estrechas).
- Modal «Clonar a otro grupo»: elegir grupo origen y `1..25` asignaciones no canceladas, grupo destino activo y `anchorOpensAt`, vista previa tabular con alertas previas de fechas vencidas o conflictos y botón «Clonar N asignaciones».
- **`data-testid`:** `teacher-assignments-view-list`, `teacher-assignments-view-calendar`, `teacher-calendar-grid`, `teacher-calendar-prev`, `teacher-calendar-today`, `teacher-calendar-next`, `teacher-calendar-mode-month`, `teacher-calendar-mode-week`, `teacher-calendar-event`, `teacher-clone-batch-trigger`, `teacher-clone-batch-modal`, `teacher-clone-batch-target-group`, `teacher-clone-batch-anchor`, `teacher-clone-batch-preview`, `teacher-clone-batch-submit`.

### 7.4 Mensajes de error clave

- `ACTIVITY_MEDIA_LIMIT_EXCEEDED`: *«Esta actividad alcanzó el máximo de 10 imágenes o 5 audios permitidos.»*
- `ASSIGNMENT_CLONE_DATES_EXPIRED`: *«Con la fecha elegida, una o más tareas quedarían ya vencidas. Elige una fecha de inicio más reciente.»*
- `AUDIO_EXCEEDS_MAX_DURATION`: *«El audio supera el máximo de 3 minutos. Recórtalo o graba uno más corto.»*
- `AUDIO_FILE_TOO_LARGE`: *«El archivo de audio supera el tamaño máximo de 5 MB.»*
- `AUDIO_IMPLAUSIBLE_DURATION`: *«El audio debe durar al menos 2 segundos.»*
- `INVALID_MEDIA_FORMAT`: *«Formato no compatible. Sube un archivo MP3 o M4A válido, o graba con el micrófono.»*

## 8. Seguridad y privacidad

- **Guards y tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; `ActivityAudioAsset` con `organization_id` directo y `TenantPrismaExtension`. `proxy.ts` no autoriza (decisión 58).
- **Anti-IDOR de estudiante:** `GET /me/attempts/:attemptId/activity-audio/:assetId/url` valida `organizationId` y `studentId` del JWT, `attempt.status === 'in_progress'` y vínculo con `attempt.activity_id` (`404 MEDIA_NOT_FOUND` en caso contrario).
- **Protección de `answer_key` (Decisión 75):** hidratación multimedia exclusivamente sobre `config` público; `answer_key` jamás se envía al estudiante.
- **R2 privado y subprocesos seguros ([architecture §7.6](../planning/architecture-overview.md)):** firmas `PUT` `300 s` (`ContentLength`/`ContentType` firmados) y `GET` `3600 s`; `ffprobe`/`ffmpeg` solo con `spawn(..., { shell: false })` y limpieza de temporales en `finally`.
- **Privacidad y tablets compartidas ([architecture §8.5](../planning/architecture-overview.md)):** cero PII ni URLs firmadas en logs/Sentry; `Cache-Control: no-store`; `NetworkOnly` en SW; sin `dangerouslySetInnerHTML`; logout (`clearSharedDeviceSession`) detiene audio y limpia caché.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-22 RF-1: esquemas Zod multimedia para fill_blank, open_question, speaking y exam validan topes (<=10 imágenes, <=5 audios), helpers puros y clone-batch (1..25)` |
| RF-2 | Unitaria API (`schema.spec.ts`) | `SPEC-22 RF-2: schema.prisma declara 36 modelos (35 tenant), ActivityAudioAsset con onDelete/índices/CHECKs y SpeakingDetail.media conservando example_url` |
| RF-3 | Integración API (PG18 + MinIO + `ffprobe`/`ffmpeg`) | `SPEC-22 RF-3: activity-audio upload-url y confirm ejecutan bypass verificado de ffmpeg para MP3/M4A válidos (0 llamadas ffmpeg) y encolan WebM/OGG en SerialAudioTranscodeQueue (concurrencia === 1)` |
| RF-4 | Integración API (PG18 + MinIO) | `SPEC-22 RF-4: actividades asignables validan topes/propiedad, duplicateActivity clona imágenes y audios con rollback, refresco alumno aplica anti-IDOR 404 y purga nocturna borra solo huérfanos/pending_delete` |
| RF-5 | Integración API (PG18) | `SPEC-22 RF-5: GET /assignments?from&to filtra solape (<500 ms) y POST /assignments/clone-batch usa advisory locks ordenados con 0 éxito parcial y 0 deadlocks concurrentes` |
| RF-6 | Unitaria Web + Playwright | `SPEC-22 RF-6: editores FillBlankExamEditor y OpenQuestionSpeakingEditor gestionan imagen/audio (grabar y MP3/M4A), contadores X/10 y Y/5, exampleUrl legacy y ActivityPreviewModal` |
| RF-7 | Unitaria Web + Playwright | `SPEC-22 RF-7: ActivityAudioPlayer reproduce con 0.8x/1.0x, pausa TTS Kids, refresca firma sin perder respuestas y renderiza imágenes accesibles` |
| RF-8 | Unitaria Web + Playwright | `SPEC-22 RF-8: /asignaciones alterna Lista/Calendario (Mes/Semana en America/Bogota) y modal Clonar a otro grupo previsualiza fechas/conflictos y clona atómicamente` |
| RF-9 | Unitaria Web + Playwright | `SPEC-22 RF-9: bloque Esta semana en /inicio (Kids y Teens) muestra entregas próximas en 1 clic sin 7.º ítem en StudentNav` |
| RF-10 | E2E + Axe + Guardrails | `SPEC-22 RF-10: flujo integral alcanza 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** probar `.mp3` subido + audio grabado en navegador con velocidad `0.8×`/`1.0×` y pausa mutua TTS en **Safari iOS** y **Android Chrome (`360 px`)**, calendario y clonado en lote en `1280 px`/`800 px`, y logout limpio en tablet compartida.

## 10. Fuera de alcance y decisiones diferidas

- **Sexto tipo `ActivityType.listening` dedicado (`FEAT-09b`) y `maxPlays`:** diferidos a `SPEC-23` (requiere decisión formal ampliando la Decisión 66).
- **Reprogramación por arrastre en calendario o sincronización `.ics`/Google Calendar:** diferida.
- **Audio docente en microjuegos (`ActivityType.game`):** fuera de alcance.
- **WebSockets, descarga offline de R2 o IA en runtime:** excluidos por [CONTEXT §2.4](../.agents/CONTEXT.md).

## 11. Preguntas abiertas

| # | Pregunta | Resolución | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q22-01 | Estrategia `FEAT-09a` → `09b`, topes y granularidad multimedia | **Cerrada (Decisión 165, 2026-12-26):** Entregar `FEAT-09a` en `fill_blank`, `open_question`, `speaking` y `exam` sin tocar `ActivityType` (Decisión 66), con topes `<= 5` audios (`<= 5 MiB`, `2..180 s`, bypass `ffmpeg` MP3/M4A) y `<= 10` imágenes (`<= 2 MiB`), en cabecera y por ítem en `fill_blank`, `open_question` y `exam`. | Líder del proyecto | Cerrada | — |
| Q22-02 | Límite de reproducciones en `SPEC-22` | **Cerrada (Decisión 165, 2026-12-26):** Reproducciones ilimitadas en `FEAT-09a` con velocidad `0.8×`/`1.0×`, difiriendo `maxPlays` a `SPEC-23`. | Líder del proyecto | Cerrada | — |
| Q22-03 | Actualización de `architecture §3.5` y `§13` | **Cerrada (Decisión 165, 2026-12-26):** Autorizada en `architecture §3.5` la reproducción en línea de `ActivityAudioAsset` en intentos activos (`3600 s`, anti-IDOR, `NetworkOnly`, sin abrir `csp.ts`) y registrados `ACTIVITY_MEDIA_LIMIT_EXCEEDED` y `ASSIGNMENT_CLONE_DATES_EXPIRED` en `architecture §13`. | Líder del proyecto | Cerrada | — |
| Q22-04 | Ubicación del calendario del estudiante (`FEAT-10`) | **Cerrada (Decisión 165, 2026-12-26):** Bloque compacto «Esta semana» de solo lectura en `/inicio` (`America/Bogota`, `1` clic), sin 7.º ítem en `StudentNav`. | Líder del proyecto | Cerrada | — |

*(Sin pendientes `P-n` en [CONTEXT §15](../.agents/CONTEXT.md) ni preguntas abiertas bloqueantes tras la Ronda 31 / Decisión 165.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-26 | Creación del borrador de `SPEC-22` (`Estado: Borrador`, 10 RF trazados a `ENG-270`–`ENG-276`, `ActivityAudioAsset` + `SpeakingDetail.media`, bypass `ffmpeg` MP3/M4A, calendario + `clone-batch` atómico y `Q22-01`–`Q22-04` en §11) | Formalización SDD inicial de la Etapa 23 (`FEAT-09a` + `FEAT-10`, Ola 4 del Plan Maestro SDD; pendiente cierre de Ronda 31 en `CONTEXT §14` y actualización de `architecture §3.5` y `§13`) |
| 2026-12-26 | Aprobación formal (`Estado: Aprobada`, `Aprobada por / fecha: Líder del proyecto / 2026-12-26`) y cierre de `Q22-01`–`Q22-04` en §11 | Confirmación explícita del líder del proyecto (Ronda 31, Decisión 165 en `CONTEXT §14`, actualización de `architecture §3.5`, `§6.2`, `§13` y `§14.16`) |
| 2026-12-26 | Implementación integral y cierre técnico (`Estado: Implementada`, `ENG-270`–`ENG-276` en `Hecho`) | Contratos `packages/shared`, migración aditiva `ActivityAudioAsset` + `SpeakingDetail.media` (`36` modelos / `35` tenant), pipeline de audio con bypass `ffmpeg` MP3/M4A + cola serial `=== 1` WebM/OGG, clonado R2 en `duplicateActivity()`, anti-IDOR `3600 s`, calendario `from`/`to` + `clone-batch` atómico, editores docentes, `ActivityAudioPlayer` (`0.8×`/`1.0×`, pausa mutua TTS Kids, contraste `#c2410c`), bloque «Esta semana», pruebas PG18+MinIO+`ffprobe`/`ffmpeg`, E2E Playwright + `axe` `wcag22aa` `2/2` (`360`/`800`/`1280`), Worker `0.81 MB` gzip, `check:e2e-quality` y guardrails `0` errores; pendiente validación manual en dispositivos reales Safari iOS / Android Chrome para `Verificada` |
