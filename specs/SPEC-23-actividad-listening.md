# SPEC-23 — Tipo de actividad Listening dedicado

| Campo                | Valor                                                                                                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estado               | Implementada                                                                                                                                                                                                                            |
| Etapa                | 24 — Tipo de actividad Listening dedicado                                                                                                                                                                                               |
| Tareas               | ENG-280 a ENG-285                                                                                                                                                                                                                       |
| Referencias          | CONTEXT §2.4, §5.1–§5.3, §6, §7.2–§7.3, §9, §10, §14 (decisiones 20, 24, 34, 37, 55, 58, 64, 66, 67, 72, 75, 80, 84, 88, 89, 100, 101, 109, 133, 134, 137, 149, 150, 151, 152, 153, 155, 157, 158, 160, 161, 162, 163, 165, 166), §16–§17 · architecture §3.1, §3.5, §3.6, §4.1–§4.5, §5.1, §5.3, §6.2–§6.5, §7.5–§7.7, §8.1–§8.5, §9.4, §10.2–§10.3, §13 · SPEC-03, SPEC-04, SPEC-05, SPEC-07, SPEC-08, SPEC-12, SPEC-15, SPEC-17, SPEC-18, SPEC-19, SPEC-20, SPEC-22 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-26                                                                                                                                                                                                         |

## 1. Contexto y objetivo

Con [`SPEC-22`](./SPEC-22-apoyo-multimedia-actividades-y-calendario.md) (`FEAT-09a`, Decisión 165), la profesora ya puede adjuntar imágenes y audios docentes a los tipos de actividad asignables actuales (`fill_blank`, `open_question`, `speaking` y `exam`). Sin embargo, cuando necesita evaluar comprensión auditiva estilo Cambridge —una pista de audio principal acompañada de preguntas de **opción múltiple** y **Verdadero / Falso** autocalificables en escala `0,0–5,0`, con límite opcional de reproducciones (`maxPlays`)— ninguno de esos tipos cubre el formato sin forzar oraciones con huecos (`fill_blank`) ni calificación manual (`open_question`).

Esta spec completa la **Ola 4** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) especificando **`FEAT-09b`**: un sexto valor **`ActivityType.listening`** dedicado a comprensión auditiva, asignable a grupos (como `fill_blank`, `open_question`, `speaking` y `exam`), autocalificable de forma determinista en servidor y totalmente integrado en revisión docente, estadísticas, sábana de calificaciones (`SPEC-17`), unidades (`SPEC-18`), notas de voz docentes (`SPEC-19`) y diagnóstico por pregunta (`SPEC-20`), manteniendo coste de infraestructura **`\$0/mes`** (decisiones 149 y 150) al reutilizar `ActivityAudioAsset`, `ActivityMediaAsset`, `SerialAudioTranscodeQueue`, `TeacherAudioPicker` y `ActivityAudioPlayer` entregados en `SPEC-22`.

Las preguntas `Q23-01` a `Q23-03` (Ronda 32) —incluida la ampliación formal de la **Decisión 66** de 5 a 6 tipos de actividad— quedaron cerradas y aprobadas en la **Decisión 166** ([CONTEXT §14](../.agents/CONTEXT.md)).

## 2. Alcance

- **Incluye:**
  - Ampliación de `ActivityType` con `listening` (Decisión 166) y contratos Zod completos en `packages/shared/src/activities/listening.ts` (`audioAssetId` principal, imagen opcional de cabecera y por pregunta, `maxPlays?: number | null`, `transcript?` + `showTranscriptAfterClose?` opcionales, preguntas `multiple_choice` y `true_false`, `explanation?` y `answerKey` separado), más integración en `registry.ts`, `durations.ts` y `media-support.ts` (`ENG-280`).
  - Migración aditiva Prisma Migrate (`ALTER TYPE "ActivityType" ADD VALUE 'listening'` + tabla 1:1 `ListeningDetail` / `listening_details`, `37` modelos totales y `36` tablas de tenant), `omit` global de `answer_key` en `PrismaService`, `TenantPrismaExtension` y `schema.spec.ts` (`ENG-280`).
  - Soporte integral en backend: `ActivitiesService` (CRUD, publicación validando audio principal y preguntas, archivo/restauración, duplicación con clonado R2 en `duplicateActivity()`), `AssignmentsService` (asignación y `clone-batch`), `AttemptLifecycleService` / `AttemptEventsService` (inicio/reanudación sin `answer_key`, persistencia idempotente de `answers` y contador `audioPlayCount` cuando `maxPlays != null`), `ScoringService` + `AttemptCompletionService` (autocalificación `0,0–5,0`, `implausible_duration`, estrellas, `ProgressEvent` y revelación diferida de `explanations`/`transcript`), `ReviewsService` / `StudentFeedbackService`, `StatsService` / `GradebookService` y ampliación de `GET /api/v1/assignments/:id/item-analysis` (`SPEC-20`) (`ENG-281`).
  - Editor docente `ListeningEditor` en `/actividades/nueva` y `/actividades/[id]` (`SPEC-15`) reutilizando `TeacherAudioPicker` y selector de imagen R2, preservando UUIDs al editar (decisión 140), más vista previa interactiva Kids/Teens en `ActivityPreviewModal` (`ENG-282`).
  - Renderizador `ListeningRunner` en `/actividad/[attemptId]` reutilizando `ActivityAudioPlayer` (`>= 48 px`, `0.8×`/`1.0×`, pausa mutua TTS Kids, contador opcional `maxPlays` sin penalizar errores de red) y `CorrectionFeedback` extendido en recibo y `/feedback` (`ENG-283`).
  - Etiquetas en `activity-labels.ts`, selector de 6 tipos al crear actividad, filtros transversales en `/actividades`, `/asignaciones`, `/asignaciones/[id]` (diagnóstico por pregunta), `/revision` y `/estadisticas`, y actualización de la skill `upward-english-cefr-content` (`ENG-284`).
  - Verificación integral PG18 + MinIO + `ffprobe`/`ffmpeg` reales, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, Worker `<= 3 MB` gzip, guardrails `0` errores y `planning/manual-profesora.md` (`ENG-285`).
- **No incluye (y dónde se cubre):**
  - Microjuegos auditivos o inclusión de `listening` en `/juegos` (`ActivityType.game` conserva sus 5 mecánicas y práctica libre 24/7; Decisión 130).
  - Ítems `listening` dentro de `ActivityType.exam` (los exámenes siguen compuestos exclusivamente por ítems `fill_blank`, Decisión 70, aunque pueden usar el audio de apoyo de `SPEC-22`).
  - Subtítulos sincronizados palabra por palabra, transcripción automática con IA en runtime o generación de voz sintética en servidor ([CONTEXT §2.4](../.agents/CONTEXT.md)).
  - Descarga local del audio por estudiantes o almacenamiento offline en Cache Storage (`NetworkOnly`, [architecture §10.2](../planning/architecture-overview.md)).
  - Mapa de 6 habilidades (`SkillTag`) y portafolio de voz (`SPEC-24`, `FEAT-14`).

## 3. Requisitos funcionales

**RF-1 — Contratos Zod de `ActivityType.listening`, proyección pública y utilidades multimedia en `packages/shared`.** ENG-280; decisiones 20, 66, 75, 79, 88, 153, 165, 166; architecture §5.1, §5.3.

- **Dado** `packages/shared` con `ActivityType.listening = 'listening'`
  **Cuando** se valida un payload con `validateActivityPayload(ActivityType.listening, config, answerKey, isPublishing)`
  **Entonces** `ListeningConfigSchema` exige `questions` (`1..30` preguntas de tipo `'multiple_choice'` con `2..6` opciones de textos únicos tras `trim().toLowerCase()`, o `'true_false'` con exactamente `2` opciones), `media?` (`ActivityMediaSupportSchema`, permitiendo máximo `1` `audioAssetId` principal en cabecera y hasta `10` imágenes distintas sumando cabecera y `questions[].media`), `maxPlays?: number | null` (`1..10` o `null`, defecto `null`, Decisión 166), `instructions? <= 2000`, `transcript? <= 5000` sin HTML y `showTranscriptAfterClose?: boolean` (defecto `false`, Decisión 166); valida `ListeningAnswerKeySchema` (`{ questions: Record<questionId, optionId> }`) exigiendo biyección exacta con los `question.id` y opciones existentes; en `isPublishing === true` rechaza la ausencia de `media.audioAssetId` con `code = 'LISTENING_AUDIO_REQUIRED'`; `toPublicConfig(ActivityType.listening, config)` elimina `answerKey`, `answer_key`, `transcript`, `showTranscriptAfterClose` y `questions[].explanation`; `extractActivityMediaAssetIds` / `stripActivityMediaUrls` / `hydrateActivityMediaUrls` / `remapActivityMediaAssetIds` procesan también `questions[].media`; y `resolveActivityDurations` devuelve duraciones por defecto válidas (`minPlausibleSeconds <= expectedDurationSeconds`).

**RF-2 — Migración Prisma `ActivityType.listening` y modelo 1:1 `ListeningDetail`.** ENG-280; decisiones 67, 75, 80, 89; architecture §6.2–§6.5.

- **Dado** `apps/api/prisma/schema.prisma` y la migración aditiva Prisma Migrate
  **Cuando** se aplica la migración y corre `apps/api/test/schema.spec.ts`
  **Entonces** el enum `ActivityType` contiene el valor `listening`, existen `37` modelos (`36` tablas de tenant con `organization_id` directo y `Organization`), `ListeningDetail` (`listening_details`) declara `organization_id` (`onDelete: Restrict`), `activity_id @unique` (`onDelete: Cascade`), `config Json` y `answer_key Json`, `PrismaService` incluye `listeningDetail: { answer_key: true }` en `omit`, y `TenantPrismaExtension` exige `organization_id` en toda consulta a `ListeningDetail`.

**RF-3 — Gestión docente, publicación, duplicación con clonado R2 y asignación de actividades `listening`.** ENG-281; decisiones 55, 67, 89, 95, 99, 161, 165; SPEC-03, SPEC-04, SPEC-22.

- **Dado** una profesora (`Role.teacher`) creando, editando, publicando o duplicando una actividad con `type: 'listening'`
  **Cuando** invoca `POST /api/v1/activities`, `PATCH /api/v1/activities/:id`, `POST /api/v1/activities/:id/publish`, `POST /api/v1/activities/:id/restore` o `POST /api/v1/activities/:id/duplicate`
  **Entonces** (a) permite guardar en `draft` sin audio principal pero rechaza `publish` y `restore` sin `media.audioAssetId` en estado `ready` y del mismo tenant con `422 LISTENING_AUDIO_REQUIRED` o `422 INVALID_MEDIA_REFERENCE`; (b) rechaza `> 1` audio o `> 10` imágenes con `422 ACTIVITY_MEDIA_LIMIT_EXCEEDED` y bloquea edición in-situ de `published` con intentos (`409 ACTIVITY_HAS_ATTEMPTS`); (c) hidrata URLs firmadas `3600 s` en lectura docente sin exponer claves R2; (d) `duplicateActivity()` clona audio principal e imágenes en R2 (`CopyObjectCommand` + `cleanupKeys` en rollback) y copia `ListeningDetail.config` + `answer_key` hacia el nuevo borrador; (e) `POST /api/v1/assignments` y `POST /api/v1/assignments/clone-batch` aceptan actividades `listening` publicadas bajo las reglas vigentes de `SPEC-04` y `SPEC-22`; y (f) un `student` recibe `403 FORBIDDEN` en endpoints docentes y un recurso de otra organización responde `404 NOT_FOUND`.

**RF-4 — Ejecución de intento `listening`, control persistente de `maxPlays` y autocalificación `0,0–5,0` en servidor.** ENG-281; decisiones 24, 37, 44, 60, 72, 75, 100, 101, 153, 165; architecture §4.4, §7.5.

- **Dado** un estudiante (`Role.student`) con membresía vigente iniciando o reanudando un intento de una asignación `listening` (`POST /api/v1/assignments/:id/attempts` o `GET /api/v1/attempts/:id`)
  **Cuando** carga el `RuntimeView` y envía eventos (`POST /api/v1/attempts/:id/events`)
  **Entonces** recibe `config` filtrado por `toPublicConfig` (sin `answer_key`, sin `explanation` y sin `transcript`), con `media` hidratado (`3600 s`) y `audioPlayCount` actual leído desde `Attempt.payload`; los eventos de respuesta (`itemId = question.id`, `answer = optionId`) y el evento idempotente de reproducción (`itemId = '__audio_play'`, dedup por `clientEventId` bajo `SELECT ... FOR UPDATE`) se combinan atómicamente; cuando `config.maxPlays !== null` y `audioPlayCount >= config.maxPlays`, `GET /api/v1/me/attempts/:attemptId/activity-audio/:assetId/url` responde `409 AUDIO_MAX_PLAYS_REACHED` (Decisión 166); y la recarga del navegador conserva exactamente el `audioPlayCount` persistido.
- **Dado** el estudiante enviando `POST /api/v1/attempts/:id/complete` con su `x-attempt-token` dentro de la ventana válida
  **Cuando** `ScoringService.calculateListening()` evalúa el intento en servidor (ignorando cualquier puntaje o timestamp enviado por el cliente)
  **Entonces** calcula `fraction = correctQuestions / totalQuestions` (preguntas omitidas = `0`), convierte a `score` en escala `0,0–5,0` con un decimal, agrega `implausible_duration` si `durationSeconds < minPlausibleSeconds`, persiste `status = 'graded'`, `score`, `graded_at` y `finished_at` con reloj del servidor, emite `ProgressEvent(attempt_completed, value = score)` y evalúa insignias/racha, devuelve `CompletionView` con `stars` (`0–3`), `correction[questionId] = { correct: boolean }` (sin `answer_key`), y devuelve `explanations` y `transcript` únicamente si la asignación está cerrada definitivamente sin reintentos pendientes (`SPEC-12`, Decisión 153 `PROP-05`).

**RF-5 — Integración en revisión docente, feedback del estudiante, estadísticas, sábana CSV y diagnóstico por pregunta.** ENG-281; decisiones 72, 84, 109, 137, 151, 160, 162, 163; SPEC-07, SPEC-08, SPEC-17, SPEC-20.

- **Dado** intentos `graded` de asignaciones `listening`
  **Cuando** la profesora consulta `/api/v1/reviews/graded`, califica/comenta en `POST /api/v1/reviews`, concede reintento en `POST /api/v1/attempts/:id/grant-retry`, consulta `GET /api/v1/stats/*` o `GET /api/v1/stats/groups/:id/gradebook(/export)`, o consulta `GET /api/v1/assignments/:id/item-analysis`
  **Entonces** (a) `listening` se trata como autocalificado: `Attempt.score` es inmutable (`422 SCORE_NOT_EDITABLE`), permite añadir comentario, stickers (`0–3`) y nota de voz docente opcional (`SPEC-19`), y admite `grant-retry`; (b) el estudiante ve su feedback, estrellas, `CorrectionFeedback` y (solo tras cierre definitivo sin reintentos pendientes) `explanations` y `transcript` en `GET /api/v1/me/feedback`; (c) `StatsService` y `GradebookService` (incluido CSV `es-CO`) incluyen `listening` en promedios académicos, tasas de cumplimiento, desglose `byType` y serie cronológica, excluyéndolo siempre de «Práctica en juegos»; y (d) `GET /api/v1/assignments/:id/item-analysis` soporta `ActivityType.listening` mapeando cada pregunta (`question.id`) con `correctCount`, `incorrectCount`, `unansweredCount`, `accuracyPercent`, `needsReinforcement` (`< 60 %`), `expectedOptionText` y `topDistractor` ordenados por `accuracyPercent ASC` (`< 500 ms` p95, cero PII individual).

**RF-6 — Editor docente `ListeningEditor` y vista previa interactiva Kids/Teens.** ENG-282; decisiones 133, 140, 152, 157, 158, 165; SPEC-03, SPEC-15, SPEC-22.

- **Dado** la profesora en `/actividades/nueva` o `/actividades/[id]` eligiendo **«Comprensión auditiva (Listening)»** (`SPEC-15`)
  **Cuando** configura la actividad
  **Entonces** dispone de: (a) bloque «Audio principal de la actividad» reutilizando `TeacherAudioPicker` (grabar micrófono `2..180 s` o subir `.mp3`/`.m4a` `<= 5 MiB`, con aviso claro si intenta publicar sin audio); (b) imagen de cabecera opcional (`<= 2 MiB`, `imageAlt <= 200`); (c) selector «Límite de reproducciones» (`Ilimitadas` por defecto o entero `1..10`); (d) bloque opcional «Transcripción (opcional)» + casilla «Mostrar transcripción al alumno tras el cierre definitivo» (Decisión 166); (e) constructor de preguntas (`1..30`) que permite agregar preguntas de **Opción múltiple** (`2..6` opciones) o **Verdadero / Falso** (`2` opciones `True` / `False`), marcar exactamente una respuesta correcta, adjuntar imagen opcional por pregunta (mostrando contador `Imágenes: X/10`), escribir `explanation` opcional («¿Por qué?») y reordenar/eliminar preguntas preservando los UUIDs de preguntas y opciones existentes al editar (decisión 140); y (f) previsualización interactiva Kids/Teens en `ActivityPreviewModal` simulando reproducción, contador `maxPlays` (con botón «Reiniciar contador») y selección de respuestas sin escribir en servidor.

**RF-7 — Renderizador `ListeningRunner` y `CorrectionFeedback` en el portal del estudiante (Kids y Teens).** ENG-283; decisiones 101, 122, 133, 152, 153, 165; architecture §3.1, §3.5, §10.3.

- **Dado** un estudiante (Kids o Teens) abriendo un intento `listening` en `/actividad/[attemptId]` (`<= 2` clics desde `/inicio`)
  **Cuando** reproduce el audio y responde las preguntas
  **Entonces** visualiza la imagen opcional de cabecera y `ActivityAudioPlayer` (`>= 48 × 48 px`, velocidad `0.8×`/`1.0×` con `preservesPitch = true`, pausa mutua con TTS Kids y refresco automático de firma sin perder respuestas); cuando `maxPlays != null`, ve el indicador accesible en `aria-live="polite"` («Reproducciones usadas: X de N» / «Te quedan R reproducciones»), pausar y reanudar la misma reproducción no consume otra unidad, un error de red antes de iniciar reproducción no descuenta unidad, y al agotarse `maxPlays` el control se deshabilita con mensaje claro sin bloquear el envío de respuestas; cada pregunta se presenta con `fieldset`/`legend` accesible y botones/radios táctiles `>= 48 px`, soporte completo de teclado y progreso «Respondidas X de Y»; al entregar y en `/feedback`, `CorrectionFeedback` muestra cada enunciado, opción elegida y ✅/❌ sin revelar `answer_key`, más «¿Por qué?» y «Transcripción del audio» únicamente cuando el servidor los envía tras el cierre definitivo.

**RF-8 — Integración transversal en la interfaz docente/estudiante y actualización de `upward-english-cefr-content`.** ENG-284; decisiones 66, 133, 157, 158, 160, 163, 166.

- **Dado** los listados, filtros y paneles de la plataforma y la skill offline `upward-english-cefr-content`
  **Cuando** la profesora o un agente consulta tipos de actividad
  **Entonces** `ACTIVITY_TYPE_LABELS` expone `'Comprensión auditiva (Listening)'`, el selector de `/actividades/nueva` muestra los 6 tipos de actividad, los filtros de tipo en `/actividades`, `/asignaciones`, `/revision` y `/estadisticas` (incluido desglose `byType` en ficha del estudiante) muestran `listening`, `/asignaciones/[id]` habilita el bloque «Diagnóstico por pregunta» (`SPEC-20`) para `listening`, y la skill `upward-english-cefr-content` (en `.agents/`, `.claude/` y `.kiro/`, más `validate-cefr-content.mjs`) soporta generación y validación determinista de actividades `listening` A1–B2.

**RF-9 — Compuerta de verificación integral, regresiones y documentación docente.** ENG-285; decisiones 129, 133, 134, 149, 150; CONTEXT §16.

- **Dado** `ENG-280` a `ENG-284` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, pruebas de integración PG18 + MinIO + `ffprobe`/`ffmpeg` reales, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se verifica: (a) ocultamiento estricto de `answer_key`, `explanation` y `transcript` en intento activo (`PrismaService` `omit` + `toPublicConfig`); (b) scoring determinista `0,0–5,0` para MC y V/F con omisiones = `0`; (c) persistencia de `audioPlayCount` tras recarga y rechazo `409 AUDIO_MAX_PLAYS_REACHED` al agotar `maxPlays`; (d) clonado R2 en `duplicateActivity()` con rollback; (e) diagnóstico por pregunta (`item-analysis`) y sábana/CSV `es-CO` incluyendo `listening` en `< 500 ms`; (f) `0` violaciones `axe` `wcag22aa` en `360×800`, `800×1280` y `1280×800`; (g) Worker `<= 3 MB` gzip; (h) guardrails `0` errores; y (i) `planning/manual-profesora.md` actualizado con guía de creación de actividades *Listening*.

## 4. Reglas de negocio

1. **Seis tipos de actividad y cinco mecánicas de juego (Decisión 166 — amplía Decisión 66):** `ActivityType` incluye `fill_blank`, `open_question`, `speaking`, `game`, `exam` y `listening`. `listening` es asignable (pasa por `Assignment`), autocalificable en servidor y entra en promedios académicos y tasas de cumplimiento (`StatsService`, `GradebookService`); nunca aparece en `/juegos`.
2. **Audio principal obligatorio para publicar y límites multimedia (Decisión 165):** una actividad `listening` admite `0` o `1` audio principal (`media.audioAssetId`, `2..180 s`, `<= 5 MiB`, bypass `ffmpeg` para MP3/M4A nativos y `SerialAudioTranscodeQueue` para WebM/OGG) y hasta `10` imágenes distintas (`<= 2 MiB`, PNG/JPEG/WebP) sumando cabecera (`media.imageAssetId`) y preguntas (`questions[].media.imageAssetId`). Guardar `draft` sin audio es válido; `publish` y `restore` exigen `media.audioAssetId` en estado `ready` (`422 LISTENING_AUDIO_REQUIRED`).
3. **Preguntas y puntaje determinista (Decisiones 24, 72 y 101):** `1..30` preguntas (`multiple_choice` de `2..6` opciones; `true_false` de `2` opciones). Todas las preguntas tienen igual peso: `fraction = aciertos / totalPreguntas` (preguntas sin responder valen `0` y permanecen en el denominador); `score = Math.round(fraction * 50) / 10` en `0,0–5,0`; estrellas `0–3` según Decisión 101. Si `durationSeconds < minPlausibleSeconds`, se añade `'implausible_duration'` a `Attempt.flags`.
4. **Control de reproducciones `maxPlays` (Decisión 166):**
   - `maxPlays = null` (defecto): reproducciones ilimitadas.
   - `maxPlays = N` (`1..10`): el servidor persiste `audioPlayCount` en `Attempt.payload` vía evento idempotente `itemId = '__audio_play'` (dedup por `clientEventId` bajo `SELECT ... FOR UPDATE`). Pausar y reanudar una reproducción ya iniciada no incrementa el contador; un error de carga/red antes de reproducir no descuenta unidad. Al alcanzar `audioPlayCount >= maxPlays`, la UI bloquea nuevas reproducciones y el endpoint de refresco de firma responde `409 AUDIO_MAX_PLAYS_REACHED`.
5. **Revelación diferida de `explanation` y `transcript` (Decisión 166, alineado con Decisión 153 `PROP-05`):** mientras la asignación esté abierta o exista un nuevo intento habilitado/en curso, `toPublicConfig` y los endpoints de intento/feedback omiten `answer_key`, `explanation` y `transcript`. Solo cuando la asignación superó su cierre efectivo + 24 h (o fue cancelada) y no hay reintento pendiente ni en curso, el servidor devuelve `explanations` (y `transcript` si `showTranscriptAfterClose === true`).
6. **Ciclo de revisión e inmutabilidad (Decisiones 84, 109 y 162):** como autocalificado, `Attempt.score` y `Attempt.graded_at` son inmutables tras `complete` (`422 SCORE_NOT_EDITABLE`). La profesora puede añadir comentario, `0–3` stickers y/o nota de voz docente (`SPEC-19`), así como conceder un nuevo intento (`grant-retry`, cuyo `Attempt` hijo inicia con `audioPlayCount = 0`).

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). Tenant/autor salen del JWT; ningún DTO acepta `organization_id`, `score` ni timestamps de servidor (decisiones 24 y 37). No se crean endpoints nuevos de media: se reutilizan los de `SPEC-22` (`/media/activity-audio/*`, `/media/activity-images/*`, `/me/attempts/:attemptId/activity-audio/:assetId/url`).

### 5.1 Extensiones de endpoints existentes

| Método y ruta | Roles | Entrada / Extensión | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /activities`, `PATCH /activities/:id` | `teacher` | `type: 'listening'`, `config: ListeningConfig`, `answerKey: ListeningAnswerKey` | `ActivityEditor` con `media` hidratado (`3600 s`) | `400`, `401`, `403`, `404`, `409 ACTIVITY_HAS_ATTEMPTS`, `422 ACTIVITY_MEDIA_LIMIT_EXCEEDED`, `422 INVALID_MEDIA_REFERENCE` |
| `POST /activities/:id/publish`, `POST /activities/:id/restore` | `teacher` | — | `ActivityView` (`published`) | `404`, `409`, `422 LISTENING_AUDIO_REQUIRED`, `422 INVALID_MEDIA_REFERENCE` |
| `POST /activities/:id/duplicate` | `teacher` | — | Nuevo `draft` con `ListeningDetail` y assets R2 clonados | `404`, `502`/`503` si falla copia R2 (con rollback) |
| `POST /assignments`, `POST /assignments/clone-batch` | `teacher` | Acepta actividades `listening` publicadas | `AssignmentView` / `{ items, count }` | Reglas de `SPEC-04` y `SPEC-22` |
| `POST /assignments/:id/attempts`, `GET /attempts/:id` | `student` | — | `RuntimeView` con `config` público (sin `answer_key`/`explanation`/`transcript`) + `audioPlayCount: number` | `404`, `409 ATTEMPT_NOT_OPEN`, `409 ATTEMPT_CLOSED` |
| `POST /attempts/:id/events` | `student` | Acepta `itemId = question.id` (`answer: optionId`) e `itemId = '__audio_play'` (`answer: { playNumber }`) | `200 { acceptedEventIds, audioPlayCount? }` | `409 ATTEMPT_CLOSED`, `409 ATTEMPT_NOT_IN_PROGRESS`, `422 INVALID_ACTIVITY_PAYLOAD` |
| `GET /me/attempts/:attemptId/activity-audio/:assetId/url` | `student` | — | `200 ActivityAudioPlaybackUrlResponse` (`3600 s`) | `404 MEDIA_NOT_FOUND`, `409 AUDIO_MAX_PLAYS_REACHED` *(si `maxPlays != null` agotado)* |
| `POST /attempts/:id/complete` | `student` | `{ answers?: Record<questionId, optionId> }` + `x-attempt-token` | `200 CompletionView` (`score`, `stars`, `correction`, `explanations?`, `transcript?`, `newBadges`) | `401`, `404`, `409 ATTEMPT_CLOSED`, `413 PAYLOAD_TOO_LARGE` |
| `GET /assignments/:id/item-analysis` | `teacher` | Acepta `activity.type === 'listening'` (además de `fill_blank` y `exam`) | `200 AssignmentItemAnalysisResponse` (`activityType: 'fill_blank' \| 'exam' \| 'listening'`) | `404 ASSIGNMENT_NOT_FOUND`, `422 ITEM_ANALYSIS_UNSUPPORTED_TYPE` |

### 5.2 Contratos Zod en `packages/shared/src/activities/listening.ts` y códigos nuevos

```ts
type ListeningQuestionKind = 'multiple_choice' | 'true_false';
type ListeningQuestion = {
  id: string; // UUID
  kind: ListeningQuestionKind;
  prompt: string; // 1..1000 chars sin HTML
  options: Array<{ id: string; text: string }>; // MC: 2..6; VF: exactamente 2
  explanation?: string; // <= 1000 chars sin HTML (omitido en toPublicConfig)
  media?: { imageAssetId?: string; imageAlt?: string; imageUrl?: string };
};
type ListeningConfig = {
  instructions?: string; // <= 2000 chars
  media?: ActivityMediaSupport; // audioAssetId principal + imageAssetId opcional
  maxPlays?: number | null; // null (ilimitado) o entero 1..10
  transcript?: string; // <= 5000 chars sin HTML (omitido en toPublicConfig)
  showTranscriptAfterClose?: boolean; // default false
  questions: ListeningQuestion[]; // 1..30
};
type ListeningAnswerKey = {
  questions: Record<string, string>; // questionId -> optionId correcto
};
```

- **Códigos nuevos propuestos para [architecture §13](../planning/architecture-overview.md):** `LISTENING_AUDIO_REQUIRED` (`422`) y `AUDIO_MAX_PLAYS_REACHED` (`409`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** se aplican los límites vigentes (`30 req/min` en `POST /media/activity-audio/upload-url`; `120 req/min` estándar en endpoints autenticados).

## 6. Modelo de datos

Cambio aditivo con **Prisma Migrate** sobre los `36` modelos vigentes (`SPEC-22`, [architecture §6.2–§6.5](../planning/architecture-overview.md)) → **`37` modelos** (`36` tablas de tenant con `organization_id` directo + `Organization`).

### 6.1 Ampliación del enum `ActivityType` y nuevo modelo `ListeningDetail` (`listening_details`)

- **Enum `ActivityType`:** añadir valor `listening` (`ALTER TYPE "ActivityType" ADD VALUE 'listening'`).
- **Relación en `Organization` y `Activity`:** `Organization.listening_details ListeningDetail[]` y `Activity.listening_detail ListeningDetail?`.

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | PK |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | FK `Organization(id)` `onDelete: Restrict` (decisión 89) |
| `activity_id` | `String @unique @db.Uuid` | `NOT NULL` | FK `Activity(id)` `onDelete: Cascade` (decisión 80) |
| `config` | `Json` | `NOT NULL` | `ListeningConfig` sanitizado sin URLs transitorias |
| `answer_key` | `Json @map("answer_key")` | `NOT NULL` | `ListeningAnswerKey`, omitido por defecto en `PrismaService` (decisión 75) |
| `created_at` | `DateTime @default(now()) @db.Timestamptz` | `NOT NULL` | Timestamp de servidor |
| `updated_at` | `DateTime @updatedAt @db.Timestamptz` | `NOT NULL` | Timestamp de servidor |

- **Índices y restricciones:** índice único implícito en `activity_id` + índice compuesto `(organization_id, activity_id)`. Sin cambios de columnas en `Attempt`, `Assignment`, `Review`, `ActivityAudioAsset` ni `ActivityMediaAsset` (`audioPlayCount` se guarda en `Attempt.payload` bajo bloqueo atómico `SELECT ... FOR UPDATE`, decisión 67 / A70).

## 7. Interfaz

Español de Colombia, conformidad **WCAG 2.2 AA** (decisión 133), objetivos táctiles `>= 48 × 48 px` en portal alumno y controles principales docentes, `data-teacher-theme="kids"` en panel docente (`SPEC-15`), cero dependencias npm nuevas y sin cambios en `csp.ts`.

### 7.1 Editor docente (`ListeningEditor` en `/actividades/nueva` y `/actividades/[id]`)

- **Selector de creación (`/actividades/nueva`):** incorpora la 6.ª tarjeta **«Comprensión auditiva (Listening)»** con descripción breve («Audio principal con preguntas de opción múltiple o Verdadero/Falso autocalificables»).
- **Bloques del editor:**
  1. **Audio principal (obligatorio para publicar):** `TeacherAudioPicker` (grabar micrófono `MM:SS / 03:00` o subir `.mp3`/`.m4a` `<= 5 MiB`), vista previa y reemplazo, más selector **«Límite de reproducciones»** (`Ilimitadas` por defecto, o `1` a `10`) e **Imagen de cabecera (opcional)** con `imageAlt <= 200`.
  2. **Preguntas (`1..30`):** botón «Agregar opción múltiple» y «Agregar Verdadero / Falso»; cada tarjeta permite editar el enunciado, gestionar opciones (`2..6` en MC; `2` fijas `True`/`False` en V/F), marcar la opción correcta, adjuntar imagen opcional (con contador global `Imágenes: X/10`), escribir explicación opcional («¿Por qué?») y subir/bajar/eliminar pregunta.
  3. **Transcripción (opcional, colapsable):** campo de texto plano `<= 5000` caracteres y casilla «Mostrar transcripción al alumno cuando cierre la entrega» (Decisión 166).
- **Estados:** vacío inicial con `1` pregunta MC lista para editar; guardando; error de validación en línea (`aria-live="polite"`); aviso claro si intenta publicar sin audio; éxito con vista previa Kids/Teens en `ActivityPreviewModal`.
- **`data-testid`:** `teacher-activity-type-listening`, `teacher-listening-editor`, `teacher-listening-max-plays`, `teacher-listening-transcript`, `teacher-listening-show-transcript`, `teacher-listening-add-mc`, `teacher-listening-add-tf`, `teacher-listening-question-card`, `teacher-listening-question-prompt`, `teacher-listening-option-input`, `teacher-listening-option-correct`, `teacher-listening-preview-reset-plays`.

### 7.2 Portal del estudiante (`ListeningRunner` en `/actividad/[attemptId]` y `/feedback`)

- **Navegación:** `<= 2` clics desde `/inicio` igual que cualquier misión asignada (architecture §3.1).
- **Zona superior fija/destacada:** consigna (con botón TTS `ListenButton` en Kids, coordinado con el audio para pausarse mutuamente), imagen de cabecera opcional y `ActivityAudioPlayer` (`>= 48 × 48 px`, `0.8×`/`1.0×` con `preservesPitch = true`).
  - **Kids:** «Escucha el audio de tu profe» + insignia cálida «Te quedan X de N escuchas» (si `maxPlays != null`) o «Puedes escucharlo las veces que necesites».
  - **Teens:** «Audio de la actividad» + indicador limpio «Reproducciones restantes: X / N» (si `maxPlays != null`).
  - Al llegar a `0` restantes: «Ya usaste todas tus reproducciones. Ahora revisa tus respuestas y entrega.» (el botón reproducir queda deshabilitado con `aria-disabled="true"`).
- **Zona de preguntas:** indicador «Respondidas X de Y», tarjetas con `fieldset`/`legend`, imagen opcional responsiva y opciones como botones/radios táctiles de al menos `48 px` de alto, navegables con `Tab` y flechas.
- **Recibo y `/feedback`:** `CorrectionFeedback` muestra cada pregunta con enunciado, opción elegida y ✅/❌ (doble codificación icono + texto + color, nunca `answer_key`). Cuando el servidor envía `explanations` y/o `transcript` (tras cierre definitivo sin reintentos pendientes), se muestran los bloques «¿Por qué?» y un acordeón accesible «Ver transcripción del audio».
- **`data-testid`:** `student-listening-runner`, `student-listening-plays-badge`, `student-listening-question`, `student-listening-option`, `student-listening-progress`, `student-listening-transcript-toggle`, `student-listening-transcript-content`.

### 7.3 Mensajes de error clave

- `LISTENING_AUDIO_REQUIRED`: *«Agrega un audio principal (grabado o en MP3/M4A) antes de publicar esta actividad de Listening.»*
- `AUDIO_MAX_PLAYS_REACHED`: *«Ya usaste todas las reproducciones permitidas para este audio. Puedes terminar de responder y entregar tu actividad.»*
- `ACTIVITY_MEDIA_LIMIT_EXCEEDED`: *«Esta actividad de Listening admite 1 audio principal y máximo 10 imágenes.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; `ListeningDetail` lleva `organization_id` directo y queda cubierto por `TenantPrismaExtension`. `proxy.ts` solo redirige por rol y nunca autoriza (decisión 58).
- **Protección estricta de `answer_key`, `explanation` y `transcript` (Decisiones 75 y 153):** `PrismaService` omite `listeningDetail.answer_key` globalmente; solo `ScoringService`, `ActivitiesService` (rol `teacher`) y `AssignmentItemAnalysisService` (rol `teacher`) seleccionan `answer_key` explícitamente. `toPublicConfig` garantiza que ningún intento activo reciba claves, explicaciones ni transcripción.
- **Anti-IDOR y control de `maxPlays` en servidor:** `GET /me/attempts/:attemptId/activity-audio/:assetId/url` verifica `organization_id`, `student_id`, `attempt.status === 'in_progress'`, pertenencia del `assetId` a `attempt.activity_id` y que `audioPlayCount < maxPlays` cuando aplique. El puntaje se calcula exclusivamente en servidor (decisiones 24 y 72) y las marcas de tiempo son siempre del servidor (decisión 37).
- **Privacidad de menores y dispositivos compartidos ([architecture §8.5](../planning/architecture-overview.md)):** cero PII, respuestas ni URLs firmadas en logs/Sentry; `Cache-Control: no-store`; `NetworkOnly` en Service Worker para API y R2; sin `dangerouslySetInnerHTML`; `clearSharedDeviceSession` al hacer logout detiene audio activo y limpia IndexedDB y caché de TanStack Query.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-23 RF-1: esquemas Zod de ActivityType.listening validan MC (2..6), VF (2), maxPlays, transcript, LISTENING_AUDIO_REQUIRED en publish, toPublicConfig sin answer_key/explanation/transcript y media-support sobre questions[].media` |
| RF-2 | Unitaria API (`schema.spec.ts`) | `SPEC-23 RF-2: schema.prisma declara 37 modelos (36 tenant), enum ActivityType.listening, ListeningDetail con onDelete explícito y PrismaService omite listeningDetail.answer_key` |
| RF-3 | Integración API (PG18 + MinIO) | `SPEC-23 RF-3: ActivitiesService y AssignmentsService gestionan listening (draft sin audio, 422 LISTENING_AUDIO_REQUIRED en publish, duplicateActivity clona audio/imágenes en R2 con rollback, asignación y clone-batch, 403 student y 404 cross-tenant)` |
| RF-4 | Integración API (PG18 + MinIO) | `SPEC-23 RF-4: intento listening oculta answer_key/transcript, persiste audioPlayCount atómicamente tras recarga, responde 409 AUDIO_MAX_PLAYS_REACHED al agotar maxPlays y ScoringService califica MC/VF en 0,0–5,0 con omisiones a 0 y revelación diferida` |
| RF-5 | Integración API (PG18) | `SPEC-23 RF-5: listening integra con ReviewsService (422 SCORE_NOT_EDITABLE, nota de voz docente, grant-retry reinicia audioPlayCount), StatsService, GradebookService (+ CSV es-CO) y GET /assignments/:id/item-analysis (<500 ms)` |
| RF-6 | Unitaria Web + Playwright | `SPEC-23 RF-6: ListeningEditor crea y edita preguntas MC y VF preservando UUIDs, gestiona audio principal, maxPlays, transcript e imágenes (X/10) y previsualiza Kids/Teens en ActivityPreviewModal` |
| RF-7 | Unitaria Web + Playwright | `SPEC-23 RF-7: ListeningRunner reproduce con ActivityAudioPlayer (0.8x/1.0x, pausa mutua TTS Kids), descuenta maxPlays sin penalizar error de red, conserva contador tras recarga y renderiza CorrectionFeedback con revelación diferida` |
| RF-8 | Unitaria Web + Script skill | `SPEC-23 RF-8: activity-labels, selector de 6 tipos, filtros transversales, diagnóstico por pregunta en /asignaciones/[id] y validate-cefr-content.mjs soportan ActivityType.listening` |
| RF-9 | E2E + Axe + Guardrails | `SPEC-23 RF-9: flujo completo listening (docente crea/publica/asigna → alumno escucha/entrega → docente revisa diagnóstico) alcanza 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** validar una actividad `listening` con audio `.mp3` subido y otra grabada en navegador (con `maxPlays = 2` y con `maxPlays = null`), velocidad `0.8×`/`1.0×`, pausa mutua TTS Kids, recarga en mitad del intento y diagnóstico por pregunta en **Safari iOS**, **Android Chrome (`360 px`)** y escritorio docente (`1280 px`), más cierre de sesión limpio en tablet compartida.

## 10. Fuera de alcance y decisiones diferidas

- **Inclusión de `listening` en microjuegos (`/juegos`) o en ítems de `ActivityType.exam`:** fuera de alcance (decisiones 70 y 130).
- **Transcripción automática o generación de audio con IA en runtime:** excluida ([CONTEXT §2.4](../.agents/CONTEXT.md)).
- **Subtítulos sincronizados por marca de tiempo (WebVTT / karaoke):** diferidos a una evolución posterior si la profesora los solicita.
- **Mapa de 6 habilidades (`SkillTag`) y portafolio longitudinal de voz:** diferidos a `SPEC-24` (`FEAT-14`, Ola 5).
- **Resúmenes semanales por correo a acudientes:** diferidos a `SPEC-25` (`FEAT-13`, Ola 5).

## 11. Preguntas abiertas

| # | Pregunta | Resolución | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q23-01 | Ampliación de la Decisión 66 (`CONTEXT §14`, `§16`, `§17`) de 5 a **6 tipos de actividad** para incorporar `ActivityType.listening` | **Cerrada (Decisión 166, 2026-12-26):** Registrada en `CONTEXT §14` (Ronda 32) la ampliación formal de la Decisión 66 a 6 valores de `ActivityType` (`fill_blank`, `open_question`, `speaking`, `game`, `exam`, `listening`), manteniendo las 5 mecánicas de `GameMechanic` intactas y tratando `listening` como tipo asignable y autocalificable. | Líder del proyecto | Cerrada | — |
| Q23-02 | Valor por defecto y aplicación de `maxPlays` en `listening` | **Cerrada (Decisión 166, 2026-12-26):** `maxPlays = null` (reproducciones ilimitadas) por defecto, con opción docente `1..10`; cuando se configura límite, el servidor persiste `audioPlayCount` en `Attempt.payload` (vía evento idempotente `'__audio_play'`, sin contar pausas/reanudaciones ni fallos de red) y responde `409 AUDIO_MAX_PLAYS_REACHED` al agotarse. | Líder del proyecto | Cerrada | — |
| Q23-03 | Campo opcional `transcript` + revelación diferida (`showTranscriptAfterClose`) | **Cerrada (Decisión 166, 2026-12-26):** Incluido `transcript` opcional (`<= 5000` chars sin HTML) y `showTranscriptAfterClose` (defecto `false`), oculto durante intentos activos y revelado en `/feedback` únicamente tras cierre definitivo sin reintentos pendientes (misma regla que `explanation`, Decisión 153 `PROP-05`). | Líder del proyecto | Cerrada | — |

*(Sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md) ni preguntas abiertas bloqueantes tras la Ronda 32 / Decisión 166.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-26 | Creación del borrador de `SPEC-23` (`Estado: Borrador`, 9 RF trazados a `ENG-280`–`ENG-285`, `ActivityType.listening` + `ListeningDetail`, MC/VF autocalificables `0,0–5,0`, `maxPlays` persistente, `item-analysis`, y preguntas `Q23-01`–`Q23-03` en §11) | Formalización SDD inicial de la Etapa 24 (`FEAT-09b`, cierre de la Ola 4 del Plan Maestro SDD; requiere confirmación del líder en `Q23-01`–`Q23-03` y ampliación formal de la Decisión 66 en `CONTEXT §14` antes de pasar a `En revisión` / `Aprobada`) |
| 2026-12-26 | Aprobación formal (`Estado: Aprobada`, `Aprobada por / fecha: Líder del proyecto / 2026-12-26`) y cierre de `Q23-01`–`Q23-03` en §11 | Confirmación explícita del líder del proyecto (Ronda 32, Decisión 166 en `CONTEXT §14`, actualización de `CONTEXT §16–§17` y `architecture §13` y `§14.17`) |
| 2026-12-27 | Implementación completa de `ENG-280` a `ENG-285` (`Estado: Implementada`): `ActivityType.listening`, `ListeningDetail` (`37` modelos / `36` tenant), migración `20261227120000_spec23_listening_activity`, contratos Zod/API, scoring `0,0–5,0`, `maxPlays` atómico + `409 AUDIO_MAX_PLAYS_REACHED`, clonado R2, `ListeningEditor`, `ListeningRunner`, revelación diferida de `explanations`/`transcript`, `item-analysis`, filtros transversales, skill `upward-english-cefr-content` y `manual-profesora.md` | Verificado en `shared` (120/120), `web` (441/441), `schema.spec.ts` (15/15), `spec-23-listening.postgres.spec.ts` (PG18 + MinIO + `ffprobe`/`ffmpeg` reales), E2E Playwright + `axe` `wcag22aa` (2/2 en `360`/`800`/`1280`), `check:e2e-quality` (0), Worker `0,81 MB` gzip y guardrails (0 errores); pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para `Verificada` |
