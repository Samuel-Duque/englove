# SPEC-19 — Feedback por nota de voz docente

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 20 — Feedback por nota de voz docente |
| Tareas | ENG-240 a ENG-246 |
| Referencias | CONTEXT §2.4, §5.1–§5.2, §6, §7.2, §9, §10, §14 (decisiones 20, 24, 34, 55, 58, 64, 67, 72, 76, 80, 84, 88, 89, 103, 108–111, 133, 134, 141, 142, 149, 150, 155, 157–159, 162), §16–§17 · architecture §3.1, §3.5, §3.6, §4.1–§4.5, §6.2–§6.5, §7.6–§7.7, §8.1–§8.5, §10.2–§10.3, §13 · SPEC-05, SPEC-07, SPEC-11, SPEC-14, SPEC-15, SPEC-16 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-25 |

## 1. Contexto y objetivo

En la enseñanza de inglés a niños y adolescentes (7 a 14 años), la retroalimentación escrita por sí sola resulta limitada para modelar pronunciación, ritmo, entonación y fluidez —especialmente al revisar entregas de `speaking`, pero también al felicitar o explicar correcciones en `open_question`, `fill_blank` y `exam`. Una nota de voz breve de la profesora (`15` a `90` segundos) convierte la postal de feedback en un acompañamiento pedagógico más claro, cercano y efectivo.

Esta especificación inaugura la **Ola 2** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) (`FEAT-05`) y construye dos cimientos reutilizables para futuras olas (`SPEC-22` y `SPEC-24`) bajo presupuesto **`\$0/mes`** (decisiones 149 y 150): (a) un coordinador único serial de transcodificación `ffmpeg` en `MediaModule` que garantiza estrictamente **1 proceso concurrente** en Render Free (512 MB, decisión 64) compartiendo la cola entre `MediaAsset` (speaking del estudiante) y la nueva tabla aislada **`ReviewAudioAsset`** (nota de voz docente), evitando cualquier interferencia o borrado accidental del audio del estudiante; y (b) un reproductor accesible reutilizable (`FeedbackAudioPlayer`, WCAG 2.2 AA) servido mediante URLs prefirmadas de Cloudflare R2 con anti-IDOR estricto por `student_id`.

Con la formalización de la **Ronda 28 (Decisión 162)** en [CONTEXT §14](../.agents/CONTEXT.md) y la actualización de [architecture §3.5](../planning/architecture-overview.md) (confirmando `Q19-01` a `Q19-04`), esta especificación se encuentra **Implementada** (`ENG-240` a `ENG-246` en `Hecho`), pendiente de validación manual en **Safari iOS (iPhone/iPad)** y **Android Chrome (`360 px`)** reales para pasar a `Verificada`.

## 2. Alcance

- **Incluye:**
  - Constantes y contratos Zod en `packages/shared/src/api/reviews.ts` (`REVIEW_AUDIO_MIN_SECONDS = 2`, `REVIEW_AUDIO_MAX_SECONDS = 90`, `REVIEW_AUDIO_MAX_BYTES = 5 MiB`) y extensión retrocompatible `teacherAudio` en vistas docentes y de feedback estudiantil (`ENG-240`).
  - Nuevo modelo Prisma `ReviewAudioAsset` (`34` modelos en total, `33` tablas de tenant con `organization_id` directo), migración aditiva Prisma Migrate y actualización de `apps/api/test/schema.spec.ts` (`ENG-240`).
  - Refactor de la cola serial de `ffmpeg` en `MediaModule` hacia un único coordinador compartido (`SerialAudioTranscodeQueue`, concurrencia máxima `= 1`) con recuperación al arrancar (`onModuleInit`) tanto para `MediaAsset` como para `ReviewAudioAsset` (`ENG-241`).
  - Pipeline completo de subida y confirmación de nota de voz docente en Cloudflare R2 (`POST /reviews/attempts/:attemptId/audio/upload-url`, `POST /reviews/audio/:assetId/confirm` con `HeadObject` + `ffprobe` real + transcodificación MP4/AAC), vinculación/reemplazo/retiro en `POST /attempts/:id/review`, purga nocturna en `MaintenanceService.runAudioRetention` y limpieza física en R2 dentro de `DELETE /students/:id` (`ENG-242`).
  - Endpoints de reproducción firmada (`300 s`): `GET /reviews/attempts/:attemptId/audio-url` para `Role.teacher` y `GET /me/feedback/:attemptId/audio-url` para `Role.student` con validación anti-IDOR estricta por `student_id` y `organization_id` (`ENG-243`).
  - Grabador inline opcional (online-only, sin IndexedDB) en `/revision` (`RevisionInspectorPanel`, estética Kids `SPEC-15`) con subida y confirmación inmediatas al terminar de grabar, vista previa, regrabación y retiro (`ENG-244`).
  - Reproductor accesible `FeedbackAudioPlayer` en `/feedback` (Kids y Teens, tanto en el último intento como en el historial expandible), con mitigación de carrera en Safari/iOS, coordinación con `speechSynthesis` en Kids y estado de expiración por retención (`ENG-245`).
  - Verificación integral en PostgreSQL 18 + MinIO real + `ffprobe`/`ffmpeg` reales (incluyendo prueba de regresión que garantiza no tocar `MediaAsset` del alumno), Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, `check-guardrails.mjs --all`, Worker `<= 3 MB` gzip y actualización de `planning/manual-profesora.md` (`ENG-246`).
- **No incluye (y dónde se cubre):**
  - Carga de archivos de audio pregrabados (`.mp3`/`.m4a`) desde disco para actividades del currículo: se cubre en `SPEC-22` (`FEAT-09a`) y `SPEC-23` (`FEAT-09b`).
  - Grabación offline de notas de voz docentes en IndexedDB: excluida; el panel docente asume sesión en línea (la cola offline IndexedDB es exclusiva del portal del estudiante, `SPEC-09`).
  - Respuestas de audio del estudiante en `/feedback` o mensajería bidireccional de voz: excluidas por diseño (comunicación unidireccional de retroalimentación; sin chat ni muro social, [CONTEXT §2.4](../.agents/CONTEXT.md)).
  - Descarga local de la nota de voz docente por parte del estudiante: excluida en v1; el estudiante solo reproduce en línea mediante URL prefirmada corta.
  - Notas de voz en microjuegos (`ActivityType.game`): excluidas porque los microjuegos son práctica autónoma 24/7 fuera de `Assignment` y de `/revision` (decisiones 111 y 130).
  - Cualquier elemento de [CONTEXT §2.4](../.agents/CONTEXT.md) (WebSockets, pantallas `parent`/`admin`, pagos, consentimiento legal).

## 3. Requisitos funcionales

**RF-1 — Constantes y contratos Zod compartidos para notas de voz docentes.** ENG-240; decisiones 20, 67, 72; architecture §5.1, §13.

- **Dado** el paquete compartido `packages/shared`
  **Cuando** se exportan las constantes y esquemas de nota de voz docente en `packages/shared/src/api/reviews.ts`
  **Entonces** existen `REVIEW_AUDIO_MIN_SECONDS = 2`, `REVIEW_AUDIO_MAX_SECONDS = 90`, `REVIEW_AUDIO_MAX_BYTES = 5 * 1024 * 1024` (`5 MiB`), `ReviewAudioAssetViewSchema` (`id`, `status`, `durationSeconds`, `isConverted`, `transcodeFailed`, `retentionUntil`), `ReviewAudioUploadUrlResponseSchema`, `ReviewAudioConfirmResponseSchema` y `ReviewAudioPlaybackUrlResponseSchema` con tipado estricto sin `any`, y `ReviewFeedbackViewSchema`, `AttemptHistoryItemViewSchema` y `StudentFeedbackAttemptViewSchema` añaden `teacherAudio: ReviewAudioAssetView | null` de forma retrocompatible (`nullable().optional().default(null)`).

**RF-2 — Modelo Prisma `ReviewAudioAsset`, aislamiento de `MediaAsset` y migración aditiva.** ENG-240; decisiones 67, 80, 89; architecture §6.2–§6.5.

- **Dado** `apps/api/prisma/schema.prisma` y la migración generada con Prisma Migrate
  **Cuando** se aplica la migración y se ejecuta `apps/api/test/schema.spec.ts`
  **Entonces** existen exactamente `34` modelos (`33` de tenant con `organization_id` directo y `Organization` sin `organization_id`), `ReviewAudioAsset` (`review_audio_assets`) declara `organization_id` (`onDelete: Restrict`), `review_id` nullable único (`onDelete: SetNull`), `attempt_id` (`onDelete: Cascade`) y `uploaded_by` (`onDelete: Restrict`), con índices `(organization_id, attempt_id)`, `(status, created_at)`, `(retention_until)` y `(uploaded_by)` más restricciones `CHECK (size_bytes > 0)` y `CHECK (transcode_attempts >= 0)`, `MediaAsset` permanece intacto y aislado, y `TenantPrismaExtension` aplica el filtro cerrado por `organization_id` a `ReviewAudioAsset`.

**RF-3 — Coordinador único serial de transcodificación `ffmpeg` y recuperación al arrancar.** ENG-241; decisiones 34 §22, 64, 84, 149, 150; architecture §3.5, §4.5, §11.4.

- **Dado** la instancia única de `apps/api` en Render Free (512 MB) con audios pendientes en `MediaAsset` (speaking del estudiante) y `ReviewAudioAsset` (nota de voz docente)
  **Cuando** se encolan trabajos de ambas tablas simultáneamente o el servicio reinicia ejecutando `onModuleInit()`
  **Entonces** un único coordinador serial en `MediaModule` procesa estrictamente **1 proceso `ffmpeg` concurrente** en todo el proceso (`child_process.spawn` con `shell: false`, salida `audio/mp4` AAC mono `64 kbps`, temporales en `os.tmpdir()` borrados siempre en `finally`, borrado del raw solo tras subir y persistir `converted_key`, máximo `3` intentos con backoff `2 s` / `5 s` y `transcode_failed_at` al agotarlos), `onModuleInit()` recupera hasta `50` pendientes por tabla (`status = ready`, `converted_key = null`, `transcode_failed_at = null`, `transcode_attempts < 3`, orden `created_at ASC`), y `getQueueMetrics()` expone métricas agregadas sin PII.

**RF-4 — Subida prefirmada y confirmación con `ffprobe` real para nota de voz docente.** ENG-242; decisiones 34 §13/§21, 55, 134, 142; architecture §7.6, §13.

- **Dado** una profesora (`Role.teacher`) autenticada con un intento asignado válido (`status IN ('pending_review', 'graded')`, actividad distinta de `game`) en su organización
  **Cuando** invoca `POST /api/v1/reviews/attempts/:attemptId/audio/upload-url` con `{ mimeType, sizeBytes }` válidos (`audio/webm`, `audio/mp4` o `audio/ogg` con codecs opcionales; `1 <= sizeBytes <= 5 MiB`)
  **Entonces** el servidor aplica rate limiting (`30/min` por usuario), marca como `pending_delete` excedentes si existen `>= 5` registros `pending_upload` para ese intento, crea un `ReviewAudioAsset` en `pending_upload` con clave `org/${organizationId}/review-audio/${attemptId}/${assetId}${ext}` y devuelve `201` con `{ assetId, uploadUrl, expiresAt }` (`PUT` prefirmado por `600 s` con `ContentLength` y `ContentType` fijados); si `sizeBytes > 5 MiB`, responde `413 AUDIO_FILE_TOO_LARGE`.
- **Dado** un `ReviewAudioAsset` subido a R2 por la profesora
  **Cuando** invoca `POST /api/v1/reviews/audio/:assetId/confirm`
  **Entonces** el servidor verifica pertenencia al tenant (`404 MEDIA_NOT_FOUND`), disponibilidad (`409 MEDIA_NOT_AVAILABLE` si `deleted` o `pending_delete`; idempotente si ya está `ready`), tamaño real vía `HeadObject` (`<= 5 MiB`, `413 AUDIO_FILE_TOO_LARGE`), *magic bytes* y duración real vía `ffprobe` usando el semáforo compartido `maxConcurrentProbes = 2` (`422 AUDIO_IMPLAUSIBLE_DURATION` si `< 2 s`, `422 AUDIO_EXCEEDS_MAX_DURATION` si `> 90 s`, `422 INVALID_MEDIA_FORMAT` si archivo corrupto/no audio), promueve el objeto a clave confirmada con prefijo SHA-256, actualiza `ReviewAudioAsset` a `status = ready` con `duration_seconds`, **no modifica ningún `MediaAsset` del estudiante** y encola inmediatamente la conversión en la cola serial única `ffmpeg`, respondiendo `200 { assetId, status: 'ready', durationSeconds }`.

**RF-5 — Vinculación, reemplazo y retiro de nota de voz al guardar o editar revisión.** ENG-242; decisiones 67, 72, 84, 108, 109, 162; SPEC-07.

- **Dado** una profesora invocando `POST /api/v1/attempts/:id/review` sobre cualquier intento asignado revisable (`speaking`, `open_question`, `fill_blank`, `exam`; decisión 162)
  **Cuando** envía `teacherAudioAssetId` como UUID v4 válido
  **Entonces** dentro de la transacción de revisión (`SELECT ... FOR UPDATE` sobre `attempts`) el servidor valida que el `ReviewAudioAsset` pertenezca al mismo `organization_id`, al mismo `attempt_id`, esté en `status = ready` y no esté vinculado a otra `Review` (`422 INVALID_REVIEW_AUDIO_REFERENCE` en otro caso), lo enlaza (`review_id = review.id`), fija `retention_until = (attempt.graded_at ?? now) + retention_days` (decisión 162) y marca como `pending_delete` (`review_id = null`) cualquier `ReviewAudioAsset` previo de esa `Review`; si `teacherAudioAssetId` es `null`, desvincula y marca `pending_delete` el audio vigente; si se omite (`undefined`), conserva el audio ya vinculado sin alterarlo.
- **Dado** un intento de actividad manual (`speaking` u `open_question`) o un intento ya `graded`
  **Cuando** la profesora guarda la revisión con nota de voz pero sin comentario escrito en una actividad manual, o intenta enviar `score` en un intento ya `graded`
  **Entonces** el servidor rechaza con `400 COMMENT_REQUIRED` en la actividad manual (decisiones 84 y 162) y con `422 SCORE_NOT_EDITABLE` si intenta alterar la nota tras `graded` (decisión 109); en actividades autocalificadas (`fill_blank`, `exam`) permite guardar el feedback si existe al menos uno de: comentario, sticker o `teacherAudioAssetId`; y `grading-notification` más `ProgressEvent(review_received)` siguen emitiéndose únicamente en la primera revisión (decisión 109), sin incluir nota, comentario ni enlace de audio en el correo.

**RF-6 — Purga nocturna por retención y limpieza física en baja de alumno.** ENG-242; decisiones 27, 34 §14, 76, 103, 162; SPEC-05, SPEC-07.

- **Dado** la ejecución nocturna de `MaintenanceService.runAudioRetention` (`job_key = 'audio_retention'`, `02:00 America/Bogota`)
  **Cuando** existen registros `ReviewAudioAsset` en `ready` con `retention_until < now`, en `pending_delete`, en `pending_upload` con `created_at < now - pending_upload_ttl_days`, o en `ready` sin vincular (`review_id IS NULL`) con `created_at < now - 24 h`
  **Entonces** el job elimina en R2 las claves `key` y `converted_key` (si existe) y actualiza cada fila a `status = deleted` y `deleted_at = now` conservando la `Review`, el comentario y la calificación en `Attempt`; ante un fallo de R2 en un asset puntual, lo deja en `pending_delete` y continúa con los demás.
- **Dado** una profesora ejecutando `DELETE /api/v1/students/:id`
  **Cuando** el alumno tiene intentos con `ReviewAudioAsset` asociados
  **Entonces** la baja en cascada (`executeStudentDeleteCascade`) marca esos `ReviewAudioAsset` como `pending_delete` y borra físicamente en R2 sus claves `key` y `converted_key` antes de ejecutar la cascada relacional atómica (decisión 103), sin dejar objetos huérfanos en R2 ni alterar el congelamiento de `historical_student_count` ni la redacción de `AuditLog`.

**RF-7 — Reproducción firmada para profesora y estudiante con anti-IDOR estricto.** ENG-243; decisiones 55, 58, 89, 162; architecture §3.5, §4.3, §7.6, §8.1.

- **Dado** una profesora (`Role.teacher`) que invoca `GET /api/v1/reviews/attempts/:attemptId/audio-url`
  **Cuando** el intento pertenece a su organización y su `Review` tiene un `ReviewAudioAsset` en estado `ready`
  **Entonces** el servidor responde `200` con `Cache-Control: no-store` y una URL prefirmada `GET` en R2 de `300 s` apuntando a `converted_key ?? key`, junto con `{ url, expiresAt, expiresIn: 300, isConverted, transcodeFailed, durationSeconds, format, compatibilityWarning }`; si no existe, es de otro tenant o está `deleted`/`pending_delete`, responde `404 MEDIA_NOT_FOUND`.
- **Dado** un estudiante (`Role.student`) autenticado que invoca `GET /api/v1/me/feedback/:attemptId/audio-url` (decisión 162)
  **Cuando** el intento pertenece a su `organization_id` y a su propio `student_id`, está en estado `graded` y su `Review` tiene un `ReviewAudioAsset` en estado `ready`
  **Entonces** el servidor responde `200` con `Cache-Control: no-store` y la URL prefirmada `GET` de `300 s` con el mismo formato anterior; si el intento pertenece a otro estudiante, a otra organización, no está `graded` o el audio expiró/no existe, responde `404 MEDIA_NOT_FOUND` (anti-IDOR estricto); un `student` llamando a rutas `/reviews/*` recibe `403 FORBIDDEN`.

**RF-8 — Grabador docente inline en `/revision` (`RevisionInspectorPanel`).** ENG-244; decisiones 133, 141, 157, 158; SPEC-07, SPEC-15.

- **Dado** la profesora en `/revision` (diseño Kids `SPEC-15`, `data-teacher-theme="kids"`) inspeccionando un intento asignado revisable (`speaking`, `open_question`, `fill_blank`, `exam`)
  **Cuando** utiliza el bloque opcional **«Nota de voz para el estudiante (opcional)»**
  **Entonces** puede grabar con `MediaRecorder` (`getSupportedMimeType()`, solo en línea, sin IndexedDB) viendo el contador en vivo `MM:SS / 01:30` con corte automático a los `90 s`, rechaza grabaciones `< 2 s` con aviso claro antes de subir, dispara automáticamente `upload-url` → `PUT` a R2 → `confirm` al finalizar la grabación mientras redacta comentario/stickers, anuncia estados en región `aria-live="polite"`, deshabilita «Guardar» mientras la subida/confirmación sigue en curso, permite reproducir la vista previa, «Grabar de nuevo» o «Quitar nota de voz», y al abrir una entrega ya `graded` con nota de voz permite reproducirla, reemplazarla o quitarla manteniendo la nota inmutable; ante navegador sin `MediaRecorder` o micrófono denegado, muestra aviso claro sin bloquear la calificación escrita.

**RF-9 — Reproductor accesible de nota de voz docente en `/feedback` (Kids y Teens).** ENG-245; decisiones 122, 133, 141, 152, 162; architecture §3.1, §3.5, §10.3.

- **Dado** un estudiante (Kids o Teens) en `/feedback` con al menos un intento calificado (reciente o en el historial expandible) cuyo `teacherAudio` no es `null`
  **Cuando** `teacherAudio.status === 'ready'` y el estudiante pulsa reproducir en `FeedbackAudioPlayer` (`>= 48 × 48 px`, teclado completo)
  **Entonces** el componente solicita perezosamente `GET /api/v1/me/feedback/:attemptId/audio-url`, reproduce el audio sin salir de `/feedback` (manteniendo el techo de `3–4` clics), detiene `window.speechSynthesis.cancel()` en Kids al iniciar el audio (y pausa el audio si el alumno pulsa el botón TTS «Escuchar comentario»), si recibe `isConverted === false && transcodeFailed === false` muestra *«Preparando la nota de voz de tu profe…»* con hasta `3` reintentos automáticos cada `5 s` antes del fallback compatible, y si `teacherAudio.status === 'deleted'` muestra un aviso limpio indicando que la nota de voz expiró y el mensaje escrito se conserva.

**RF-10 — Compuerta de verificación integral, regresión crítica y documentación docente.** ENG-246; decisiones 129, 133, 134, 149, 150; CONTEXT §16.

- **Dado** `ENG-240` a `ENG-245` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, las pruebas en PostgreSQL 18 + MinIO real + `ffprobe`/`ffmpeg` reales, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se demuestra en entorno real que: (a) la cola serial unificada nunca supera `1` proceso `ffmpeg` concurrente; (b) confirmar un `ReviewAudioAsset` nunca altera ni marca `pending_delete` el `MediaAsset` de speaking del estudiante; (c) anti-IDOR rechaza con `404` a otro estudiante u organización; (d) `audio_retention` purga vencidos y huérfanos en R2; (e) `DELETE /students/:id` elimina físicamente ambos tipos de audio en R2; (f) `axe` reporta `0` violaciones WCAG 2.2 AA en `360×800`, `800×1280` y `1280×800`, logout limpia caché en tablets compartidas, el Worker pesa `<= 3 MB` gzip, guardrails devuelve `0` errores y `planning/manual-profesora.md` documenta la grabación y retención de notas de voz docentes.

## 4. Reglas de negocio

1. **Separación estricta de activos de audio (`MediaAsset` vs. `ReviewAudioAsset`):** los audios grabados por estudiantes en `speaking` permanecen exclusivamente en `MediaAsset`, mientras las notas de voz docentes viven en `ReviewAudioAsset` enlazadas `1:1` opcional a `Review` (coherente con Decisión 67: el feedback pertenece a `Review`, la nota pertenece a `Attempt`). Confirmar o reemplazar un `ReviewAudioAsset` jamás altera `MediaAsset`.
2. **Límites de archivo y duración del audio docente:** duración mínima `2 s`, duración máxima `90 s` y tamaño máximo `5 MiB` (`5 242 880` bytes), verificados siempre en servidor mediante `HeadObject` y `ffprobe` real (sin estimación por bytes, decisión 142).
3. **Concurrencia estricta en Render Free 512 MB (Decisión 64, 149 y 150):** existe una única cola serial `ffmpeg` (`concurrencia = 1`) y un único semáforo `ffprobe` (`maxConcurrentProbes = 2`) compartidos para todo el proceso de `apps/api`.
4. **Ciclo de vida de `ReviewAudioAsset`:**

```mermaid
stateDiagram-v2
  [*] --> pending_upload: POST upload-url
  pending_upload --> ready: POST confirm (HeadObject + ffprobe ok)
  pending_upload --> pending_delete: Excedente >=5 o fallo en confirm
  ready --> pending_delete: Reemplazado / quitado en review / DELETE student
  ready --> deleted: Purga nocturna tras retention_until o huerfano >24h
  pending_delete --> deleted: Purga nocturna o DELETE student (R2 borrado)
```

5. **Retención uniforme (Decisión 162, alineado con decisión 27 y `SPEC-07`):** al vincularse en `submitReview`, `retention_until` se fija en `(attempt.graded_at ?? now) + retention_days` (`30` días por defecto, configurable `30–90` días en `games.config`). Al vencer, el job nocturno `audio_retention` borra los objetos de R2 y conserva la fila `ReviewAudioAsset` como `deleted`, preservando siempre nota, comentario y stickers.
6. **Cobertura de actividades y obligatoriedad de texto (Decisión 162 y decisiones 84, 109 y 111):** la nota de voz docente se admite en todos los intentos asignados revisables (`speaking`, `open_question`, `fill_blank`, `exam`) y se excluye en microjuegos (`game`). En `speaking` y `open_question`, el comentario escrito sigue siendo obligatorio para accesibilidad WCAG 2.2 AA y continuidad tras la expiración del audio; en `fill_blank` y `exam`, se permite guardar feedback con nota de voz aunque el comentario y los stickers estén vacíos.
7. **Inmutabilidad de nota y correo único sin contenido sensible (Decisiones 34 §5, 72 y 109):** agregar, reemplazar o quitar una nota de voz al editar una revisión ya `graded` nunca modifica `Attempt.score` ni dispara un segundo correo `grading-notification` ni un segundo `ProgressEvent(review_received)`. El correo `grading-notification` nunca incluye nota, comentario ni enlace directo al audio.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). El tenant y el autor salen exclusivamente del JWT; ningún DTO acepta `organization_id`, `uploaded_by` ni timestamps del servidor. Esquemas Zod en `packages/shared/src/api/reviews.ts` (`ENG-240`).

### 5.1 Endpoints nuevos

| Método y ruta | Roles | Entrada | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /reviews/attempts/:attemptId/audio/upload-url` | `teacher` | Body: `{ mimeType: string, sizeBytes: int (1..5242880) }` | `201 { assetId, uploadUrl, expiresAt }` (`600 s`) | `400 VALIDATION_ERROR`, `401`, `403`, `404 ATTEMPT_NOT_FOUND`, `409 INVALID_ATTEMPT_STATUS`, `413 AUDIO_FILE_TOO_LARGE`, `429 RATE_LIMITED` |
| `POST /reviews/audio/:assetId/confirm` | `teacher` | Sin cuerpo | `200 { assetId, status: 'ready', durationSeconds: number }` | `400`, `401`, `403`, `404 MEDIA_NOT_FOUND`, `409 MEDIA_NOT_AVAILABLE`, `413 AUDIO_FILE_TOO_LARGE`, `422 AUDIO_IMPLAUSIBLE_DURATION`, `422 AUDIO_EXCEEDS_MAX_DURATION`, `422 INVALID_MEDIA_FORMAT` |
| `GET /reviews/attempts/:attemptId/audio-url` | `teacher` | Sin cuerpo | `200 ReviewAudioPlaybackUrlResponse` (`300 s`) | `400`, `401`, `403`, `404 MEDIA_NOT_FOUND` |
| `GET /me/feedback/:attemptId/audio-url` *(Decisión 162)* | `student` | Sin cuerpo | `200 ReviewAudioPlaybackUrlResponse` (`300 s`) | `400 STUDENT_PROFILE_REQUIRED`, `401`, `403`, `404 MEDIA_NOT_FOUND` |

### 5.2 Extensiones en endpoints existentes

| Endpoint | Roles | Cambio exacto |
| --- | --- | --- |
| `POST /attempts/:id/review` | `teacher` | `SubmitReviewDto` añade `teacherAudioAssetId?: string \| null` (`UUID v4` para vincular/reemplazar, `null` para quitar, omitido para conservar). Valida `422 INVALID_REVIEW_AUDIO_REFERENCE`. Respuesta incluye `review.teacherAudio`. |
| `GET /reviews/queue`, `GET /reviews/graded`, `GET /attempts/:id/review-detail` | `teacher` | `review.teacherAudio: ReviewAudioAssetView \| null` (y en `attemptHistory[].review.teacherAudio`). |
| `GET /student/feedback`, `GET /student/assignments/:assignmentId/feedback` | `student` | `latestAttempt.teacherAudio` y `attempts[].teacherAudio: ReviewAudioAssetView \| null` (metadatos sin URL firmada; la URL se pide bajo demanda a `/me/feedback/:attemptId/audio-url`). |

### 5.3 Formas clave de respuesta

```ts
type ReviewAudioAssetView = {
  id: string;
  status: 'pending_upload' | 'ready' | 'pending_delete' | 'deleted';
  durationSeconds: number | null;
  isConverted: boolean;
  transcodeFailed: boolean;
  retentionUntil: string | null; // ISO-8601 UTC
};

type ReviewAudioPlaybackUrlResponse = {
  url: string;
  expiresAt: string; // ISO-8601 UTC (+300 s)
  expiresIn: number; // 300
  isConverted: boolean;
  transcodeFailed: boolean;
  durationSeconds: number | null;
  format: 'converted' | 'raw';
  compatibilityWarning: boolean;
};
```

### 5.4 Códigos de error y rate limiting

- **Código nuevo propuesto para [architecture §13](../planning/architecture-overview.md):** `INVALID_REVIEW_AUDIO_REFERENCE` (`422`, `teacherAudioAssetId` inexistente, de otro tenant/intento, no `ready` o ya vinculado a otra revisión).
- **Códigos reutilizados:** `AUDIO_FILE_TOO_LARGE` (`413`), `AUDIO_IMPLAUSIBLE_DURATION` (`422`), `AUDIO_EXCEEDS_MAX_DURATION` (`422`), `INVALID_MEDIA_FORMAT` (`422`), `MEDIA_NOT_FOUND` (`404`), `MEDIA_NOT_AVAILABLE` (`409`), `ATTEMPT_NOT_FOUND` (`404`), `INVALID_ATTEMPT_STATUS` (`409`), `COMMENT_REQUIRED` (`400`), `COMMENT_OR_STICKERS_REQUIRED` (`400`), `SCORE_NOT_EDITABLE` (`422`), `VALIDATION_ERROR` (`400`), `AUTH_UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `RATE_LIMITED` (`429`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** `POST /reviews/attempts/:attemptId/audio/upload-url` con cubeta dedicada `30 req/min` por usuario (`api:user:review-audio-upload:${user.id}`); el resto usa la cubeta autenticada estándar (`120 req/min` por usuario).

## 6. Modelo de datos

Cambio aditivo mediante **Prisma Migrate** sobre los `33` modelos actuales ([architecture §6.2–§6.5](../planning/architecture-overview.md) + `SPEC-18`), llevando el esquema a **`34` modelos** (`33` de tenant con `organization_id` directo + `Organization`).

### 6.1 Nuevo modelo `ReviewAudioAsset` (`review_audio_assets`)

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | Clave primaria |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | FK `Organization(id)` `onDelete: Restrict` (decisión 89) |
| `review_id` | `String? @unique @db.Uuid` | `NULL` | FK `Review(id)` `onDelete: SetNull` (1:1 opcional con `Review`) |
| `attempt_id` | `String @db.Uuid` | `NOT NULL` | FK `Attempt(id)` `onDelete: Cascade` (permite subir antes de crear `Review`) |
| `uploaded_by` | `String @db.Uuid` | `NOT NULL` | FK `User(id)` `onDelete: Restrict` (decisión 80) |
| `key` | `String @unique` | `NOT NULL` | Clave en R2 (`org/<orgId>/review-audio/<attemptId>/<assetId>.<ext>`) |
| `converted_key` | `String?` | `NULL` | Clave convertida en R2 (`<base>_converted.mp4`) |
| `mime_type` | `String` | `NOT NULL` | MIME grabado (`audio/webm`, `audio/mp4`, `audio/ogg`) |
| `duration_seconds` | `Int?` | `NULL` | Duración entera medida con `ffprobe` (`2..90`) |
| `size_bytes` | `BigInt` | `NOT NULL` | Tamaño confirmado en bytes (`<= 5 MiB`) |
| `status` | `MediaAssetStatus` | `NOT NULL`, default `pending_upload` | Reutiliza enum existente |
| `transcode_attempts` | `Int` | `NOT NULL`, default `0` | Máx. `3` intentos (decisión 84) |
| `transcode_failed_at` | `DateTime? @db.Timestamptz` | `NULL` | Marca fallo definitivo de conversión |
| `retention_until` | `DateTime? @db.Timestamptz` | `NULL` | Fijado en `submitReview` (`graded_at + retention_days`) |
| `deleted_at` | `DateTime? @db.Timestamptz` | `NULL` | Fecha de purga en R2 asignada por servidor |
| `created_at` | `DateTime @default(now()) @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |
| `updated_at` | `DateTime @updatedAt @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |

- **Relaciones inversas en modelos existentes (sin nuevas columnas en tablas existentes):** `Review.audio_asset ReviewAudioAsset?`, `Attempt.review_audio_assets ReviewAudioAsset[]`, `Organization.review_audio_assets ReviewAudioAsset[]`, `User.review_audio_assets ReviewAudioAsset[] @relation("ReviewAudioUploader")`.
- **Índices en `review_audio_assets`:** `@@index([organization_id, attempt_id])`, `@@index([status, created_at])`, `@@index([retention_until])`, `@@index([uploaded_by])`.
- **Restricciones SQL en la migración:** `CHECK (size_bytes > 0)` y `CHECK (transcode_attempts >= 0)`.
- **Tablas sin cambios de columnas:** `MediaAsset`, `Attempt`, `Review`, `Student`, `ScheduledJobRun`.

## 7. Interfaz

Textos en español de Colombia, conformidad WCAG 2.2 AA (decisión 133), objetivos táctiles `>= 48 × 48 px`, cero dependencias npm nuevas y sin cambios en `apps/web/src/lib/csp.ts` (`media-src` ya autoriza `'self' blob: https://*.r2.cloudflarestorage.com`).

### 7.1 Panel docente — `/revision` (`RevisionInspectorPanel`, estética Kids `SPEC-15`)

- **Ubicación:** debajo del campo de comentario y antes de los stickers, en todos los intentos asignados revisables (`speaking`, `open_question`, `fill_blank`, `exam`).
- **Estados:**
  - *Vacío / listo para grabar:* título «Nota de voz para el estudiante (opcional)», ayuda «Graba hasta 1 minuto y 30 segundos para modelar pronunciación o felicitar al estudiante.», botón «Grabar nota de voz».
  - *Grabando:* indicador visual + texto accesible «Grabando…» con contador tabular `00:24 / 01:30` y botón «Detener grabación»; corte automático a los `90 s`.
  - *Subiendo / confirmando:* tras detener una grabación `>= 2 s`, inicia subida y confirmación en segundo plano mostrando «Subiendo nota de voz…» (`role="status"`, `aria-live="polite"`) mientras «Guardar» permanece deshabilitado.
  - *Listo / existente:* reproductor `<audio controls>` con duración (`00:34`), aviso de compatibilidad si `compatibilityWarning`, nota de retención (*«Disponible para el estudiante durante N días tras calificar.»*) y botones «Grabar de nuevo» y «Quitar nota de voz».
  - *Expirado (`status === 'deleted'`):* aviso neutro *«La nota de voz cumplió el periodo de retención y fue eliminada automáticamente de la nube. La calificación y el comentario se conservan.»* con opción de grabar una nueva nota si la profesora edita el feedback.
  - *Sin soporte / error de micrófono o red:* mensaje claro sin bloquear la calificación escrita, con botón «Reintentar subida» si falló el envío a R2.
- **`data-testid` docentes:** `teacher-review-audio-section`, `teacher-review-audio-record`, `teacher-review-audio-stop`, `teacher-review-audio-timer`, `teacher-review-audio-status`, `teacher-review-audio-player`, `teacher-review-audio-rerecord`, `teacher-review-audio-remove`, `teacher-review-audio-expired`.

### 7.2 Portal del estudiante — `/feedback` (`FeedbackAudioPlayer`, Kids y Teens)

- **Navegación:** se integra directamente en las postales/tarjetas de `/feedback` (en el intento reciente y en cada intento del historial expandible), conservando el techo de `3–4` clics ([architecture §3.1](../planning/architecture-overview.md)).
- **Diferencias Kids vs. Teens:**
  - **Kids:** encabezado «Escucha el mensaje de tu profe», botón táctil cálido (`>= 48 × 48 px`) con icono y texto «Reproducir» / «Pausar», barra de progreso y tiempo; cancela automáticamente `window.speechSynthesis.cancel()` al sonar y se pausa si el niño activa el botón TTS «Escuchar comentario».
  - **Teens:** encabezado sobrio «Nota de voz de la profesora», controles accesibles (`>= 48 × 48 px`), duración y progreso.
- **Estados:**
  - *Cargando enlace:* «Cargando nota de voz…».
  - *Convirtiendo (`!isConverted && !transcodeFailed`):* «Preparando la nota de voz de tu profe…» con hasta `3` reintentos cada `5 s`; si continúa sin convertir tras el 3.º intento, ofrece reproducción directa con aviso *«Si no se escucha en este dispositivo, intenta de nuevo en unos minutos.»*.
  - *Listo:* reproducción fluida en línea con teclado completo (`Space`/`Enter` en el botón, barra buscable accesible).
  - *Expirado (`status === 'deleted'`):* en Kids *«La nota de voz de tu profe ya venció y se borró automáticamente. Su mensaje escrito sigue aquí.»*; en Teens *«Nota de voz expirada tras el periodo de retención. El comentario escrito se conserva.»*.
  - *Error de red / URL caducada:* mensaje amigable con botón «Intentar de nuevo» que solicita una nueva URL firmada.
- **`data-testid` estudiante:** `student-feedback-audio-card`, `student-feedback-audio-play`, `student-feedback-audio-preparing`, `student-feedback-audio-expired`, `student-feedback-audio-retry`.

### 7.3 Mensajes de error mapeados en UI

- `AUDIO_FILE_TOO_LARGE`: *«La nota de voz supera el tamaño máximo de 5 MB. Graba un mensaje más corto.»*
- `AUDIO_IMPLAUSIBLE_DURATION`: *«La grabación es muy corta. Graba al menos 2 segundos.»*
- `AUDIO_EXCEEDS_MAX_DURATION`: *«La nota de voz supera el máximo de 1 minuto y 30 segundos.»*
- `INVALID_MEDIA_FORMAT`: *«No pudimos validar el formato de la nota de voz. Intenta grabar de nuevo.»*
- `INVALID_REVIEW_AUDIO_REFERENCE`: *«La nota de voz ya no es válida para esta entrega. Grábala nuevamente antes de guardar.»*
- `MEDIA_NOT_FOUND`: *«La nota de voz ya no está disponible.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; `ReviewAudioAsset` lleva `organization_id` directo y queda cubierta por `TenantPrismaExtension` y filtros explícitos en servicios (prohibido `findUnique` por `id` en código de petición HTTP sin validar `organization_id`). `proxy.ts` no autoriza (decisión 58).
- **Anti-IDOR de reproducción estudiante (Decisión 162):** `GET /api/v1/me/feedback/:attemptId/audio-url` obtiene `studentId` y `organizationId` exclusivamente del JWT y verifica `attempt.student_id === user.studentId && attempt.organization_id === user.organizationId && attempt.status === 'graded'`; cualquier acceso cruzado devuelve `404 MEDIA_NOT_FOUND` sin revelar existencia.
- **Almacenamiento privado y firmas cortas ([architecture §7.6](../planning/architecture-overview.md)):** bucket privado de Cloudflare R2 con URLs prefirmadas de `10 min` para subida (`ContentLength` y `ContentType` firmados) y `5 min` (`300 s`) para reproducción.
- **Seguridad de `ffmpeg`/`ffprobe`:** ejecución exclusivamente mediante `child_process.spawn` con `shell: false`, argumentos en arreglo y rutas temporales controladas en `os.tmpdir()` limpiadas en `finally`.
- **Privacidad de menores y logs ([architecture §8.5](../planning/architecture-overview.md)):** las notas de voz docentes pueden nombrar al menor y se tratan con la misma confidencialidad que el audio de speaking (retención limitada en R2 y borrado físico en `DELETE /students/:id`). Los logs y Sentry registran únicamente `organizationId`, `attemptId`, `assetId` y códigos de error; nunca URLs prefirmadas, nombres, correos ni contenido de audio.
- **Higiene en tablets compartidas y PWA (decisión 122):** `NetworkOnly` en Service Worker para `/api/v1/reviews/*`, `/api/v1/me/feedback/*` y `*.r2.cloudflarestorage.com`; el logout (`clearSharedDeviceSession`) detiene cualquier reproducción en curso y limpia la caché de TanStack Query. Sin `dangerouslySetInnerHTML`.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-19 RF-1: esquemas Zod y constantes de nota de voz docente validan 2..90 s, <= 5 MiB y retrocompatibilidad de teacherAudio en vistas compartidas` |
| RF-2 | Unitaria API (`schema.spec.ts`) | `SPEC-19 RF-2: schema.prisma declara 34 modelos (33 tenant con organization_id), ReviewAudioAsset con onDelete esperado, CHECKs e índices sin alterar MediaAsset` |
| RF-3 | Integración API (PG18 + MinIO + `ffmpeg`) | `SPEC-19 RF-3: SerialAudioTranscodeQueue ejecuta estrictamente 1 proceso ffmpeg concurrente para MediaAsset y ReviewAudioAsset, recupera pendientes al arrancar y aplica fallback tras 3 fallos` |
| RF-4 | Integración API (PG18 + MinIO + `ffprobe`) | `SPEC-19 RF-4: upload-url y confirm validan MIME, <= 5 MiB, ffprobe 2..90 s y formato real sin tocar ni marcar pending_delete ningún MediaAsset del alumno` |
| RF-5 | Integración API (PG18) | `SPEC-19 RF-5: submitReview vincula, reemplaza y quita ReviewAudioAsset con retention_until, exige comentario en manuales, permite solo audio en autocalificados y preserva Attempt.score inmutable` |
| RF-6 | Integración API (PG18 + MinIO) | `SPEC-19 RF-6: runAudioRetention purga ReviewAudioAsset vencidos y huérfanos >24 h en R2 conservando nota/comentario, y DELETE /students/:id elimina físicamente MediaAsset y ReviewAudioAsset en R2` |
| RF-7 | Integración API (PG18 + MinIO) | `SPEC-19 RF-7: /reviews/attempts/:id/audio-url y /me/feedback/:id/audio-url firman 300 s con no-store, bloquean IDOR de otro alumno u organización con 404 y devuelven 403 a student en rutas docentes` |
| RF-8 | Unitaria Web + Playwright | `SPEC-19 RF-8: RevisionInspectorPanel graba con corte a 90 s, sube al detener, bloquea guardar durante subida, permite vista previa/regrabar/quitar y degrada sin MediaRecorder` |
| RF-9 | Unitaria Web + Playwright | `SPEC-19 RF-9: FeedbackAudioPlayer en /feedback (Kids y Teens) carga URL perezosa, coordina cancelación con TTS Kids, reintenta durante conversión y muestra estado expirado` |
| RF-10 | E2E + Axe + Guardrails | `SPEC-19 RF-10: flujo completo docente graba → alumno reproduce en Kids/Teens logra 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, logout limpio en tablet compartida, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** grabar una nota de voz de ~30 s desde escritorio Chrome/Edge en `/revision` sobre una entrega de `speaking` y otra de `fill_blank`, guardar calificación y abrir `/feedback` desde **Safari iOS (iPhone/iPad)** y **Android Chrome (`360 px`)** verificando reproducción fluida MP4/AAC, pausa mutua con TTS en Kids, botones `>= 48 px` y limpieza total al cambiar de cuenta en tablet compartida.

## 10. Fuera de alcance y decisiones diferidas

- **Apoyo de audio/imagen en enunciados de actividades (`FEAT-09a`) y 6.º tipo `ActivityType.listening` (`FEAT-09b`):** diferidos a `SPEC-22` y `SPEC-23` (reutilizando la cola serial `ffmpeg` y patrones de reproductor establecidos aquí).
- **Portafolio longitudinal de voz del estudiante (`FEAT-14`):** diferido a `SPEC-24` (reutilizando el patrón anti-IDOR de reproducción para el alumno).
- **Grabación offline docente en IndexedDB:** descartada para el panel docente.
- **Descarga local de la nota de voz por el estudiante o respuestas de audio del estudiante en `/feedback`:** descartadas para proteger privacidad y evitar mensajería libre entre menores ([CONTEXT §2.4](../.agents/CONTEXT.md)).
- **Notas de voz en microjuegos (`ActivityType.game`):** excluidas por Decisión 111 y 130.

## 11. Preguntas abiertas

| # | Pregunta | Propuesta vigente | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q19-01 | Política de retención en R2 para notas de voz docentes (`ReviewAudioAsset`) | **Cerrada (Decisión 162):** mismo `retention_days` configurable de la organización (`30–90` días desde `graded_at`), igual que `speaking`. | Líder del proyecto | 2026-12-25 | — |
| Q19-02 | Tipos de actividad asignables habilitados para nota de voz docente | **Cerrada (Decisión 162):** habilitada para todos los intentos asignados revisables (`speaking`, `open_question`, `fill_blank` y `exam`); excluido `game`. | Líder del proyecto | 2026-12-25 | — |
| Q19-03 | Obligatoriedad del comentario escrito en revisión manual cuando existe nota de voz | **Cerrada (Decisión 162):** comentario escrito obligatorio en `speaking` y `open_question` (Decisión 84); opcional en autocalificados si hay nota de voz, sticker o comentario. | Líder del proyecto | 2026-12-25 | — |
| Q19-04 | Actualización de `architecture-overview.md §3.5` (habilitar reproducción segura de audio R2 por el estudiante) | **Cerrada (Decisión 162):** `architecture-overview.md §3.5` actualizado para reproducción en línea vía `GET /api/v1/me/feedback/:attemptId/audio-url` (anti-IDOR estricto, `300 s`, `no-store`, sin abrir `csp.ts`). | Líder del proyecto | 2026-12-25 | — |

*(No quedan preguntas abiertas ni pendientes `P-n` en [CONTEXT §15](../.agents/CONTEXT.md). `SPEC-19` está **Aprobada** el 2026-12-25 y habilita `ENG-240` a `ENG-246`.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-25 | Creación del borrador de `SPEC-19` (`Estado: Borrador`, 10 RF trazados a `ENG-240`–`ENG-246`, modelo aislado `ReviewAudioAsset`, cola serial única `ffmpeg`, pipeline R2 + `ffprobe`, reproducción segura docente y estudiante con anti-IDOR, grabador en `/revision` y reproductor accesible en `/feedback`, con `Q19-01`–`Q19-04` abiertas en §11) | Formalización SDD inicial de la Etapa 20 — Feedback por nota de voz docente (inicio de Ola 2 del Plan Maestro SDD; pendiente cierre de Ronda 28 en `CONTEXT §14` y actualización de `architecture §3.5`) |
| 2026-12-25 | Cierre de `Q19-01`–`Q19-04` (Ronda 28, Decisión 162), actualización de `architecture §3.5/§4.1/§4.5/§6.2/§6.4/§6.5/§13/§14.14` y cambio de estado `Borrador` → `Aprobada` | Aprobación explícita del líder del proyecto para iniciar implementación de `ENG-240` a `ENG-246` |
| 2026-12-25 | Implementación completa de `ENG-240` a `ENG-246` y cambio de estado `Aprobada` → `Implementada` (migración `20261225180000_spec19_review_audio_assets` aplicada en PG18 real, `SerialAudioTranscodeQueue`, `ReviewAudioService`, reproducción anti-IDOR docente/estudiante, grabador Kids en `/revision`, `FeedbackAudioPlayer` en `/feedback`, fix `role="img"` en estrellas de `RevisionInspectorPanel`, `spec-19-review-audio.postgres.spec.ts` en PG18+MinIO+`ffmpeg`/`ffprobe` reales, Playwright E2E + `axe` `wcag22aa` `4/4`, Worker `0.766 MB` gzip, `manual-profesora.md` §7) | Cierre técnico de la Etapa 20; pendiente validación manual en dispositivos reales (Safari iOS y Android Chrome) para `Verificada` |
