# SPEC-24 — Mapa de dominio por habilidades y portafolio de voz

| Campo                | Valor                                                                                                                                                                                                                                |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Estado               | Implementada                                                                                                                                                                                                                         |
| Etapa                | 25 — Mapa de dominio por habilidades y portafolio de voz                                                                                                                                                                             |
| Tareas               | ENG-290 a ENG-295                                                                                                                                                                                                                    |
| Referencias          | CONTEXT §2.4, §5.1–§5.4, §6, §7.2, §9, §10, §13, §14 (decisiones 20, 24, 34, 37, 55, 58, 64, 66, 67, 72, 80, 84, 88, 89, 100, 101, 109, 133, 137, 149, 150, 151, 157, 158, 160, 161, 162, 165, 166, 167), §16–§17 · architecture §3.1, §3.5, §3.6, §4.3–§4.4, §6.2–§6.5, §7.6–§7.7, §8.1–§8.5, §10.2–§10.3, §13 · SPEC-03, SPEC-05, SPEC-07, SPEC-08, SPEC-12, SPEC-15, SPEC-19, SPEC-23 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-27                                                                                                                                                                                                      |

## 1. Contexto y objetivo

Tras completar las Olas 1 a 4 del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) (`SPEC-17` a `SPEC-23`), la profesora cuenta con seis tipos de actividad (incluido `listening`), unidades curriculares, sábana de calificaciones, notas de voz docentes y diagnóstico por pregunta. Sin embargo, al evaluar la evolución de un alumno de 7 a 14 años a lo largo de varios meses, persisten dos vacíos pedagógicos: (1) las estadísticas individuales solo agrupan por tipo de actividad y nivel MCER, sin mostrar qué habilidades del inglés (*Listening*, *Speaking*, *Reading*, *Writing*, *Vocabulary*, *Grammar*) domina mejor o necesita reforzar; y (2) las grabaciones de `speaking` del estudiante se purgan automáticamente al vencer `retention_days` (`30–90` días, decisión 27), perdiendo la evidencia longitudinal que permite demostrarle al propio niño y a su familia cuánto ha mejorado su pronunciación.

Esta spec abre la **Ola 5** especificando **`FEAT-14`** en dos pilares desacoplados que operan con presupuesto de infraestructura **`\$0/mes`** (decisiones 149 y 150): **`14a` Mapa de dominio por 6 habilidades (`SkillTag`)** sobre `Activity.skill_tags` con agregación server-side en la ficha estadística del estudiante, y **`14b` Portafolio longitudinal de voz** sobre `MediaAsset`, protegido por un tope estricto de `5` audios destacados por estudiante (`~5 MB/alumno` en AAC 64 kbps, `< 5 %` de Cloudflare R2 Free para 100 estudiantes) y blindado frente a la purga nocturna por retención sin debilitar el borrado físico total en `DELETE /students/:id`.

Las preguntas `Q24-01` a `Q24-03` (Ronda 33) —incluida la actualización de [architecture §3.5](../planning/architecture-overview.md) para autorizar la reproducción en línea por el estudiante de sus propios audios destacados en `/progreso`— quedaron cerradas y aprobadas en la **Decisión 167** ([CONTEXT §14](../.agents/CONTEXT.md)).

## 2. Alcance

- **Incluye:**
  - Enum `SkillTag` (`listening`, `speaking`, `reading`, `writing`, `vocabulary`, `grammar`), etiquetas en español y contratos Zod en `packages/shared` (`SkillTag`, `Activity.skillTags`, `SkillMasteryItem`, `PortfolioItemView`, `UpdatePortfolioMediaRequest`, `StudentPortfolioResponse`, `PortfolioAudioPlaybackUrlResponse`) (`ENG-290`).
  - Migración aditiva Prisma Migrate (`SkillTag`, `Activity.skill_tags`, y columnas de portafolio en `MediaAsset`: `is_portfolio_highlight`, `portfolio_pinned_at`, `portfolio_note` + índice compuesto `(organization_id, student_id, is_portfolio_highlight)`) manteniendo `37` modelos (`36` de tenant) y validación en `schema.spec.ts` (`ENG-290`).
  - Soporte de `skillTags` (`0..3` etiquetas únicas) en `ActivitiesModule` (creación, edición, consulta, herencia en `duplicateActivity()` y `convert-mechanic`) y agregado `skillMastery[]` en `StudentStatsService` (`GET /api/v1/stats/students/:id`, excluyendo `ActivityType.game` por Decisión 137) (`ENG-291`).
  - Endpoints y lógica del portafolio de voz: `PATCH /api/v1/reviews/media/:mediaId/portfolio` (tope atómico de `5` audios/alumno con `409 PORTFOLIO_LIMIT_REACHED` y gracia de `7` días al desmarcar audios con retención vencida), `GET /api/v1/students/:id/portfolio` (docente), `GET /api/v1/me/portfolio` y `GET /api/v1/me/portfolio/:mediaId/audio-url` (estudiante, anti-IDOR estricto; `Q24-01`), exposición del estado de portafolio en `/reviews/queue` y `/reviews/graded`, exclusión obligatoria de `is_portfolio_highlight = true` en `MaintenanceService.runAudioRetention()` y conservación del borrado físico en R2 dentro de `DELETE /api/v1/students/:id` (`ENG-292`).
  - UI docente (`SPEC-15`, diseño Kids): multi-selector de habilidades (`0..3`) en `ActivityMetadataSection`, control «Guardar en portafolio de voz» con nota docente y confirmación de gracia en `/revision`, y bloques «Dominio por habilidades» (barras horizontales accesibles) y «Portafolio longitudinal de voz» en `/estadisticas/estudiantes/[id]` (`ENG-293`).
  - UI estudiante (Kids y Teens, WCAG 2.2 AA): sección «Mi portafolio de voz» en `/progreso` (`Q24-01`) con línea de tiempo comparativa y reproductor accesible en línea sin descarga local (`ENG-294`).
  - Verificación integral PG18 + MinIO real, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, Worker `<= 3 MB` gzip, guardrails `0` errores y actualización de `planning/manual-profesora.md` (`ENG-295`).
- **No incluye (y dónde se cubre):**
  - Portafolio de respuestas escritas, imágenes o proyectos fuera de `MediaAsset` (`speaking`): diferido a evolución posterior.
  - Descarga local de audios del portafolio por estudiantes o almacenamiento en Cache Storage (`NetworkOnly`, [architecture §10.2](../planning/architecture-overview.md)).
  - Compartir audios del portafolio mediante enlaces públicos o envío por correo a familias (privacidad de menores, [CONTEXT §9](../.agents/CONTEXT.md); resúmenes sin notas en `SPEC-25`).
  - Gráficos de radar/telaraña complejos o comparativas públicas entre compañeros ([CONTEXT §3](../.agents/CONTEXT.md) y WCAG 2.2 AA).
  - Resúmenes semanales por correo a acudientes (`SPEC-25`, `FEAT-13`).

## 3. Requisitos funcionales

**RF-1 — Enum `SkillTag`, contratos Zod compartidos y migración Prisma aditiva.** ENG-290; decisiones 20, 67, 80, 88, 89; architecture §6.2–§6.5.

- **Dado** `packages/shared` y `apps/api/prisma/schema.prisma` con la migración aditiva Prisma Migrate aplicada
  **Cuando** se validan esquemas compartidos y corre `apps/api/test/schema.spec.ts`
  **Entonces** existe el enum `SkillTag` con exactamente seis valores (`listening`, `speaking`, `reading`, `writing`, `vocabulary`, `grammar`), `Activity` añade `skill_tags SkillTag[] @default([])`, `MediaAsset` añade `is_portfolio_highlight Boolean @default(false)`, `portfolio_pinned_at DateTime? @db.Timestamptz` y `portfolio_note String? @db.VarChar(300)` con índice compuesto `(organization_id, student_id, is_portfolio_highlight)`, el esquema mantiene `37` modelos (`36` tablas de tenant con `organization_id` directo) sin alterar `onDelete` vigentes, y los esquemas Zod rechazan más de `3` etiquetas o duplicados en `skillTags` y notas de portafolio `> 300` caracteres o con HTML.

**RF-2 — Etiquetado de habilidades (`skillTags`) en el gestor de actividades.** ENG-291; decisiones 66, 95, 161, 164, 166; SPEC-03, SPEC-18, SPEC-21.

- **Dado** una profesora (`Role.teacher`) creando, editando, duplicando o convirtiendo actividades mediante `POST /api/v1/activities`, `PATCH /api/v1/activities/:id`, `POST /api/v1/activities/:id/duplicate` o `POST /api/v1/activities/:id/convert-mechanic`
  **Cuando** envía `skillTags` opcionales (`0..3` valores de `SkillTag` sin duplicados)
  **Entonces** la API persiste `Activity.skill_tags` en orden deduplicado y lo expone en listados y vistas de detalle; si `skillTags` excede `3` valores, incluye duplicados o un valor fuera del enum responde `400 VALIDATION_ERROR`; `duplicateActivity()` y `convert-mechanic` heredan `skill_tags` al nuevo borrador; `GET /api/v1/activities` admite filtro opcional `skillTag` del mismo tenant; un `student` recibe `403 FORBIDDEN` en rutas mutantes y una actividad de otra organización responde `404 NOT_FOUND`.

**RF-3 — Cálculo server-side de `skillMastery[]` en estadísticas individuales.** ENG-291; decisiones 24, 72, 137, 151, 166, 167; SPEC-08.

- **Dado** una profesora (`Role.teacher`) consultando `GET /api/v1/stats/students/:id` con filtros opcionales `from`, `to`, `type` y `level`
  **Cuando** `StudentStatsService` agrega los últimos intentos `graded` por asignación dentro del período (excluyendo estrictamente `ActivityType.game` según Decisión 137)
  **Entonces** la respuesta incluye `skillMastery` con exactamente `6` entradas (una por cada valor de `SkillTag` en orden canónico), cada una con `skill`, `gradedCount`, `averageScore` (`0.0–5.0` redondeado a `1` decimal o `null` si `gradedCount === 0`), `passedCount` y `needsImprovementCount` usando `passing_score` de la organización; una actividad con varias `skill_tags` aporta su calificación a cada habilidad etiquetada; si una actividad tiene `skill_tags = []`, según Decisión 167 se infiere `['speaking']` para `ActivityType.speaking` y `['listening']` para `ActivityType.listening` sin inferir etiqueta para `fill_blank`, `open_question` ni `exam`; la consulta responde `< 500 ms` en p95 con volumen de 100 alumnos, un `student` recibe `403 FORBIDDEN` y un estudiante de otra organización responde `404 STUDENT_NOT_FOUND`.

**RF-4 — Curación docente del portafolio longitudinal de voz con tope atómico de 5 audios y gracia de 7 días.** ENG-292; decisiones 27, 55, 64, 67, 109, 167; SPEC-07.

- **Dado** una profesora (`Role.teacher`) invocando `PATCH /api/v1/reviews/media/:mediaId/portfolio` con `{ highlighted: boolean, note?: string | null }`
  **Cuando** el `MediaAsset` pertenece a su organización
  **Entonces** (a) rechaza con `404 MEDIA_NOT_FOUND` si no existe o es de otra organización, y con `422 PORTFOLIO_MEDIA_NOT_ELIGIBLE` si `status !== 'ready'`, la actividad del intento no es `speaking` o `attempt.status` es `in_progress`/`abandoned`; (b) al solicitar `highlighted: true` sobre un audio aún no destacado, adquiere bloqueo transaccional por `(organizationId, studentId)` y verifica que el conteo actual de audios del alumno con `is_portfolio_highlight = true` y `status = 'ready'` sea `< 5` (Decisión 167), devolviendo `409 PORTFOLIO_LIMIT_REACHED` si ya tiene `5` (garantizando atomicidad ante dos peticiones concurrentes); (c) al destacar, persiste `is_portfolio_highlight = true`, `portfolio_pinned_at = now()` (del servidor) y `portfolio_note` saneada (`<= 300` chars sin HTML o `null`); si ya estaba destacado y `highlighted: true`, actualiza únicamente `portfolio_note` preservando `portfolio_pinned_at`; (d) al desmarcar (`highlighted: false`), establece `is_portfolio_highlight = false`, `portfolio_pinned_at = null`, `portfolio_note = null`, y si `retention_until` es anterior a `now + 7 días`, fija `retention_until = now + 7 días` devolviendo `gracePeriodApplied: true`; y (e) los listados `GET /api/v1/reviews/queue` y `GET /api/v1/reviews/graded` exponen `isPortfolioHighlight`, `portfolioPinnedAt`, `portfolioNote` en `mediaAsset` y `studentPortfolioCount` del estudiante.

**RF-5 — Consulta y reproducción segura del portafolio para docente y estudiante (anti-IDOR).** ENG-292; decisiones 55, 58, 162, 167; architecture §3.5, §7.6, §8.1.

- **Dado** una profesora (`Role.teacher`) consultando `GET /api/v1/students/:id/portfolio`
  **Cuando** el estudiante pertenece a su organización
  **Entonces** recibe `200` con `maxItems: 5`, `count` y `items[]` de audios `ready` con `is_portfolio_highlight = true` ordenados cronológicamente (`recordedAt ASC, pinnedAt ASC`), incluyendo `mediaId`, `attemptId`, `activityTitle`, `level`, `score`, `recordedAt`, `pinnedAt`, `note`, `durationSeconds`, `isConverted`, `transcodeFailed` y `status`, sin exponer claves R2 ni URLs firmadas masivas (reproducción bajo demanda vía `GET /api/v1/media/:mediaId/url`).
- **Dado** un estudiante (`Role.student`, Decisión 167) consultando `GET /api/v1/me/portfolio` y `GET /api/v1/me/portfolio/:mediaId/audio-url`
  **Cuando** solicita su lista de portafolio o la URL de reproducción de un audio
  **Entonces** `/me/portfolio` devuelve únicamente sus propios `MediaAsset` (`student_id = currentUser.studentId`, `organization_id = currentUser.organizationId`) en estado `ready` con `is_portfolio_highlight = true` cuyo intento esté `graded`, ordenados cronológicamente; `/me/portfolio/:mediaId/audio-url` emite URL prefirmada R2 de `300 s` (prefiriendo `converted_key`, `Content-Disposition` inline, `Cache-Control: no-store`) solo si se cumplen todas esas condiciones, y responde `404 MEDIA_NOT_FOUND` si el `mediaId` pertenece a otro estudiante, a otra organización, fue desmarcado (`is_portfolio_highlight = false`), no está `ready` o pertenece a un intento no `graded` (anti-IDOR estricto).

**RF-6 — Blindaje en retención nocturna (`MaintenanceService`) y borrado físico en baja de alumno (`DELETE /students/:id`).** ENG-292; decisiones 27, 55, 64, 76, 103, 167; SPEC-05, SPEC-07.

- **Dado** el job nocturno `audio_retention` en `MaintenanceService` ejecutándose con `now > retention_until`
  **Cuando** evalúa `MediaAsset` en estado `ready` cuya fecha `retention_until` ya venció
  **Entonces** filtra estrictamente `is_portfolio_highlight: false` y **nunca** elimina de R2 ni marca `deleted` un `MediaAsset` con `is_portfolio_highlight = true`; cuando dicho audio es desmarcado (`is_portfolio_highlight = false`), solo se purga una vez superada la nueva `retention_until` (incluyendo la gracia de `7` días).
- **Dado** una profesora ejecutando `DELETE /api/v1/students/:id` (`executeStudentDeleteCascade`)
  **Cuando** el estudiante posee audios con `is_portfolio_highlight = true`
  **Entonces** la baja en cascada **sí** elimina físicamente en R2 (`key` y `converted_key`) y en base de datos el 100 % de los `MediaAsset` del alumno, incluidos los destacados en el portafolio, sin dejar objetos huérfanos en R2 ni fugas de PII.

**RF-7 — Interfaz docente: etiquetas de habilidad, curación en `/revision` y bloques de dominio/portafolio en ficha estadística.** ENG-293; decisiones 133, 157, 158; SPEC-15.

- **Dado** la profesora operando el panel docente (`data-teacher-theme="kids"`, `SPEC-15`)
  **Cuando** crea/edita una actividad en `/actividades/nueva` o `/actividades/[id]`, revisa una entrega `speaking` en `/revision`, o consulta `/estadisticas/estudiantes/[id]`
  **Entonces** (a) en `ActivityMetadataSection` dispone de un selector multi-opción accesible (`0..3` habilidades de `SkillTag` con contador `X/3`); (b) en `RevisionInspectorPanel` (`/revision`) ve el botón «Guardar en portafolio de voz» o el estado «En portafolio de voz (X/5)» con campo opcional de nota (`<= 300` chars), bloqueo explicativo si el alumno alcanzó `5/5` con enlace a su ficha, y modal de confirmación con aviso de gracia de `7` días al desmarcar un audio con retención vencida; y (c) en `/estadisticas/estudiantes/[id]` visualiza el bloque «Dominio por habilidades» (6 barras horizontales accesibles con doble codificación color + texto + promedio `X,X / 5,0` + conteo) y el bloque «Portafolio longitudinal de voz (X/5)» con línea de tiempo, reproductor en línea (`>= 48 px`), edición de nota y retiro con confirmación.

**RF-8 — Interfaz estudiante: «Mi portafolio de voz» en `/progreso` (Kids y Teens).** ENG-294; decisiones 122, 133, 152, 162, 167; architecture §3.1, §3.5, §10.3.

- **Dado** un estudiante (`Kids` o `Teens`) abriendo `/progreso` (`<= 1` clic desde `StudentNav`, sin añadir un nuevo ítem de navegación)
  **Cuando** tiene `1..5` audios destacados en su portafolio (o `0` en estado vacío)
  **Entonces** visualiza la sección «Mi portafolio de voz» diferenciada por tema (Kids cálido y motivacional; Teens limpio y evolutivo), mostrando cronológicamente cada grabación con mes/fecha en `America/Bogota`, título de actividad, nivel MCER, nota docente opcional y reproductor accesible en línea (`>= 48 × 48 px`, teclado completo, cancelación mutua con `speechSynthesis` Kids, manejo de transcodificación pendiente con reintento suave, botón «Intentar de nuevo» si caduca la firma y cero botón de descarga); si tiene `0` audios muestra un estado vacío alentador; al cerrar sesión (`clearSharedDeviceSession`) detiene el audio activo y limpia toda caché de TanStack Query e IndexedDB.

**RF-9 — Compuerta de verificación integral, regresiones críticas y documentación docente.** ENG-295; decisiones 129, 133, 134, 149, 150; CONTEXT §16.

- **Dado** `ENG-290` a `ENG-294` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, pruebas de integración en PostgreSQL 18 + MinIO real, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se verifica: (a) regresión obligatoria de `MaintenanceService.runAudioRetention()` preservando `is_portfolio_highlight = true` con `retention_until` vencido y purgando tras desmarcar una vez vencida la gracia de 7 días; (b) tope atómico concurrente de `5` audios (`409 PORTFOLIO_LIMIT_REACHED`); (c) borrado físico en R2 de audios de portafolio al ejecutar `DELETE /students/:id`; (d) anti-IDOR estricto alumno B ≠ alumno A en `/me/portfolio` y `/me/portfolio/:mediaId/audio-url`; (e) `skillMastery[]` excluyendo `game` y `< 500 ms` con volumen; (f) `0` violaciones `axe` `wcag22aa` en `360×800`, `800×1280` y `1280×800`; (g) Worker `<= 3 MB` gzip; (h) guardrails `0` errores; y (i) `planning/manual-profesora.md` actualizado con guía de habilidades y portafolio de voz.

## 4. Reglas de negocio

1. **Catálogo cerrado de 6 habilidades (`SkillTag`):** `listening` (*Comprensión auditiva*), `speaking` (*Expresión oral*), `reading` (*Comprensión lectora*), `writing` (*Expresión escrita*), `vocabulary` (*Vocabulario*) y `grammar` (*Gramática*). Cada actividad admite entre `0` y `3` etiquetas únicas.
2. **Cálculo de dominio por habilidades (`skillMastery[]`, Decisiones 24, 72, 137 y 167):** se calcula exclusivamente en servidor sobre el conjunto `scoreSeries` de `StudentStatsService` (último intento `graded` por asignación dentro de `[from, to]`, excluyendo `ActivityType.game` y asignaciones canceladas con las reglas vigentes de `SPEC-08`). Una actividad con 2 etiquetas aporta su nota a ambas habilidades; el promedio por habilidad se redondea a `1` decimal en escala `0,0–5,0` (`null` si `gradedCount === 0`). Si `Activity.skill_tags` está vacío, `speaking` infiere `['speaking']` y `listening` infiere `['listening']`; los demás tipos no infieren etiqueta.
3. **Tope y elegibilidad del portafolio de voz (Decisión 167):**
   - Solo son elegibles `MediaAsset` en `status = 'ready'` vinculados a un `Attempt` de actividad `ActivityType.speaking` en estado `pending_review` o `graded`.
   - Máximo **`5` audios destacados simultáneos por estudiante** dentro de la organización, garantizado atómicamente en transacción (bloqueo `SELECT ... FOR UPDATE` sobre la fila `Student` del mismo tenant o `pg_advisory_xact_lock` derivado de `organizationId:studentId`).
   - El portafolio no altera `Attempt.score`, estrellas, insignias, racha ni `ProgressEvent` (cero efecto en gamificación o notas).
4. **Ciclo de retención y ventana de gracia (Decisión 167):**

```mermaid
stateDiagram-v2
  [*] --> NormalReady: Audio confirmado (status=ready)
  NormalReady --> Destacado: Profesora marca portafolio (count < 5)
  NormalReady --> Purgado: Cron audio_retention tras retention_until
  Destacado --> Destacado: Cron audio_retention omite highlight=true
  Destacado --> NormalReady: Profesora desmarca (retention_until >= now+7d)
  Destacado --> Gracia7d: Profesora desmarca (retention_until < now+7d)
  Gracia7d --> Destacado: Profesora vuelve a destacar (count < 5)
  Gracia7d --> Purgado: Cron audio_retention tras +7 dias
  Destacado --> EliminadoBaja: DELETE /students/:id (borrado fisico R2)
  NormalReady --> EliminadoBaja: DELETE /students/:id (borrado fisico R2)
```

5. **Visibilidad estudiantil y privacidad (Decisiones 55, 162 y 167):** el estudiante solo ve y reproduce en línea sus propios audios marcados `is_portfolio_highlight = true` cuyo intento esté `graded` (si la profesora destaca un audio durante revisión antes de guardar la calificación, el alumno lo verá en `/progreso` recién cuando el intento pase a `graded`). Nunca existe descarga local ni enlace compartible para estudiantes.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). El tenant y la identidad salen exclusivamente del JWT; ningún DTO acepta `organization_id`, `score` ni timestamps de servidor (decisiones 24 y 37).

### 5.1 Endpoints nuevos y extendidos

| Método y ruta | Roles | Entrada / Extensión | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /activities`, `PATCH /activities/:id` | `teacher` | Campo opcional `skillTags?: SkillTag[]` (`0..3` únicos) | `ActivityEditor` con `skillTags: SkillTag[]` | `400 VALIDATION_ERROR`, `401`, `403`, `404`, `409 ACTIVITY_HAS_ATTEMPTS` |
| `GET /activities` | `teacher` | Query opcional `skillTag?: SkillTag` | `ActivityListResponse` con `skillTags` por ítem | `400 VALIDATION_ERROR`, `401`, `403` |
| `GET /stats/students/:id` | `teacher` | Query vigente (`from`, `to`, `type`, `level`) | `StudentStatsResponse` extendido con `skillMastery: SkillMasteryItem[]` | `400`, `401`, `403`, `404 STUDENT_NOT_FOUND` |
| `GET /reviews/queue`, `GET /reviews/graded` | `teacher` | Query vigente | `mediaAsset` añade `isPortfolioHighlight`, `portfolioPinnedAt`, `portfolioNote`; ítem añade `studentPortfolioCount` | `400`, `401`, `403` |
| `PATCH /reviews/media/:mediaId/portfolio` | `teacher` | `{ highlighted: boolean, note?: string \| null }` (`note <= 300` sin HTML) | `200 PortfolioToggleResponse` (`mediaId`, `studentId`, `isPortfolioHighlight`, `portfolioPinnedAt`, `portfolioNote`, `studentPortfolioCount`, `maxItems: 5`, `retentionUntil`, `gracePeriodApplied`) | `400 VALIDATION_ERROR`, `401`, `403`, `404 MEDIA_NOT_FOUND`, `409 PORTFOLIO_LIMIT_REACHED`, `422 PORTFOLIO_MEDIA_NOT_ELIGIBLE` |
| `GET /students/:id/portfolio` | `teacher` | — | `200 StudentPortfolioResponse` (`studentId`, `count`, `maxItems: 5`, `items: PortfolioItemView[]`) | `400`, `401`, `403`, `404 STUDENT_NOT_FOUND` |
| `GET /me/portfolio` | `student` | — | `200 StudentPortfolioResponse` (solo propios `graded` + `ready` + `highlighted`) | `400 STUDENT_PROFILE_REQUIRED`, `401`, `403` |
| `GET /me/portfolio/:mediaId/audio-url` | `student` | — | `200 PortfolioAudioPlaybackUrlResponse` (`url`, `expiresIn: 300`, `expiresAt`, `mimeType`, `durationSeconds`, `isConverted`, `transcodeFailed`) | `400`, `401`, `403`, `404 MEDIA_NOT_FOUND`, `409 MEDIA_NOT_AVAILABLE`, `429 RATE_LIMITED` |

### 5.2 Contratos Zod en `packages/shared` y códigos de error nuevos

Se exportan en `packages/shared/src/enums.ts` (`SkillTag`), `packages/shared/src/api/portfolio.ts` y extensiones en `packages/shared/src/api/activities.ts`, `reviews.ts` y `stats.ts`:

```ts
type SkillTag = 'listening' | 'speaking' | 'reading' | 'writing' | 'vocabulary' | 'grammar';

type SkillMasteryItem = {
  skill: SkillTag;
  gradedCount: number;
  averageScore: number | null; // 0.0..5.0 (1 decimal) o null
  passedCount: number;
  needsImprovementCount: number;
};

type PortfolioItemView = {
  mediaId: string;
  attemptId: string;
  activityId: string;
  activityTitle: string;
  level: Level;
  score: number | null; // 0.0..5.0 (1 decimal)
  recordedAt: string; // ISO-8601 UTC (attempt.finished_at ?? media.created_at)
  pinnedAt: string; // ISO-8601 UTC (media.portfolio_pinned_at)
  note: string | null; // <= 300 chars texto plano
  durationSeconds: number | null;
  isConverted: boolean;
  transcodeFailed: boolean;
  retentionUntil: string | null;
  status: MediaAssetStatus;
};
```

- **Códigos nuevos propuestos para [architecture §13](../planning/architecture-overview.md):** `PORTFOLIO_LIMIT_REACHED` (`409`) y `PORTFOLIO_MEDIA_NOT_ELIGIBLE` (`422`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** se aplican los límites vigentes (`120 req/min` autenticado; cubeta dedicada de `60 req/min` por usuario en `GET /me/portfolio/:mediaId/audio-url`).

## 6. Modelo de datos

Cambio aditivo con **Prisma Migrate** sobre los `37` modelos vigentes (`SPEC-23`, [architecture §6.2–§6.5](../planning/architecture-overview.md)). No se crean tablas nuevas (`37` modelos totales, `36` tablas de tenant con `organization_id` directo + `Organization`).

### 6.1 Nuevo enum `SkillTag` y columna en `Activity`

- **Enum `SkillTag`:** `listening`, `speaking`, `reading`, `writing`, `vocabulary`, `grammar`.
- **Modelo `Activity` (`activities`):**

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `skill_tags` | `SkillTag[] @default([]) @map("skill_tags")` | `NOT NULL DEFAULT '{}'` | `0..3` etiquetas únicas validadas en aplicación y Zod |

### 6.2 Columnas e índice de portafolio en `MediaAsset` (`media_assets`)

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `is_portfolio_highlight` | `Boolean @default(false) @map("is_portfolio_highlight")` | `NOT NULL DEFAULT false` | Excluye el registro de la purga por `retention_until` en `MaintenanceService` |
| `portfolio_pinned_at` | `DateTime? @db.Timestamptz @map("portfolio_pinned_at")` | `NULL` | Timestamp asignado por servidor al destacar; `null` si no destacado |
| `portfolio_note` | `String? @db.VarChar(300) @map("portfolio_note")` | `NULL` | Comentario pedagógico breve en texto plano sin HTML |

- **Índice nuevo en `MediaAsset`:** `@@index([organization_id, student_id, is_portfolio_highlight])` para validar el tope de `5` audios y listar el portafolio en `< 5 ms`.
- **Integridad:** se conservan sin cambios las FK y `onDelete` vigentes (`organization_id` `Restrict`, `attempt_id` `Cascade`, `student_id` `Cascade`). Ningún otro modelo cambia.

## 7. Interfaz

Español de Colombia, conformidad **WCAG 2.2 AA** (decisión 133), objetivos táctiles `>= 48 × 48 px` en portal alumno y controles principales docentes, `data-teacher-theme="kids"` en panel docente (`SPEC-15`), cero dependencias npm nuevas y sin cambios en `csp.ts` (R2 ya está permitido en `media-src` por `SPEC-19`).

### 7.1 Panel docente (`SPEC-15`, diseño Kids)

1. **Editor de actividad (`/actividades/nueva`, `/actividades/[id]` — `ActivityMetadataSection`):**
   - Grupo `fieldset`/`legend` «Habilidades trabajadas (opcional, máx. 3)» con 6 botones toggle (`aria-pressed`, `>= 44 px`, `48 px` en táctil): *Comprensión auditiva (Listening)*, *Expresión oral (Speaking)*, *Comprensión lectora (Reading)*, *Expresión escrita (Writing)*, *Vocabulario (Vocabulary)* y *Gramática (Grammar)*. Al tener `3` seleccionadas, las restantes se deshabilitan suavemente con texto de ayuda «Máximo 3 habilidades por actividad».
   - Filtro opcional por habilidad en `/actividades`.
   - `data-testid`: `teacher-activity-skill-tags`, `teacher-activity-skill-tag-<skill>`, `teacher-activities-skill-filter`.
2. **Inspector de revisión (`/revision` — `RevisionInspectorPanel`):**
   - Para entregas `speaking` con `mediaAsset.status === 'ready'`, bloque «Portafolio de voz» junto al reproductor del alumno: botón «Guardar en portafolio de voz» (o «Guardado en portafolio · X/5»), caja opcional «Nota para el portafolio (opcional, máx. 300 caracteres)» y botón «Quitar del portafolio».
   - Si el alumno ya tiene `5/5` y este audio no está destacado, el botón se deshabilita con mensaje: *«Este estudiante ya tiene 5 audios en su portafolio. Libera un espacio desde su ficha estadística.»* (con enlace directo a `/estadisticas/estudiantes/[id]#portafolio-voz`).
   - Al quitar un audio cuya `retention_until` ya venció o vence en `< 7` días, modal accesible de confirmación: *«Este audio superó su periodo habitual de retención. Si lo quitas del portafolio, se conservará 7 días más antes de eliminarse definitivamente.»*
   - `data-testid`: `teacher-review-portfolio-toggle`, `teacher-review-portfolio-note`, `teacher-review-portfolio-count`, `teacher-review-portfolio-remove-confirm`.
3. **Ficha estadística del estudiante (`/estadisticas/estudiantes/[id]`):**
   - **Bloque «Dominio por habilidades»:** 6 filas con etiqueta en español, barra horizontal proporcional (`0,0–5,0`) con doble codificación (color por umbral `passing_score` + etiqueta textual «Aprobado» / «Por reforzar» / «Sin actividades aún»), promedio con coma (`4,3`) y conteo (`N actividades`). Estados: cargando, error con reintento, sin datos en el período y éxito.
   - **Bloque «Portafolio longitudinal de voz (X/5)» (`#portafolio-voz`):** lista cronológica «Antes → Hoy» con fecha (`America/Bogota`), nivel MCER, título, nota `0,0–5,0`, nota docente editable inline, reproductor accesible (vía `GET /media/:mediaId/url`) y acción «Quitar del portafolio». Estado vacío: *«Aún no has guardado audios en el portafolio de voz de este estudiante. Puedes destacar hasta 5 grabaciones de Speaking desde Revisión.»*
   - `data-testid`: `stats-student-skill-mastery`, `stats-student-skill-row-<skill>`, `stats-student-portfolio`, `stats-student-portfolio-item`, `stats-student-portfolio-play`, `stats-student-portfolio-note-input`, `stats-student-portfolio-remove`.

### 7.2 Portal del estudiante (`/progreso` — Kids y Teens, Decisión 167)

- **Navegación:** `<= 1` clic desde `StudentNav` («Progreso» / «Mi Progreso»); no añade ítem nuevo a `StudentNav` (architecture §3.1).
- **Sección «Mi portafolio de voz»:**
  - **Kids:** encabezado cálido «Mi portafolio de voz — ¡Escucha cómo mejoras!» con tarjetas redondeadas ordenadas del más antiguo al más reciente, fecha amigable, nivel, nota de tu profe (con `ListenButton` TTS coordinado para pausarse al reproducir el audio) y reproductor de botón grande (`>= 48 × 48 px`). Estado vacío: *«Cuando tu profe guarde tus mejores audios de Speaking, podrás escucharlos aquí para ver cuánto has mejorado.»*
  - **Teens:** encabezado limpio «Portafolio de voz» con línea de tiempo compacta (fecha, actividad, nivel, nota docente y reproductor accesible `>= 48 px`, sin TTS automático). Estado vacío: *«Todavía no tienes grabaciones destacadas en tu portafolio de voz.»*
  - **Estados del reproductor:** cargando URL, «Preparando audio…» con reintento suave (`5 s`, máx. `3` veces) si aún se transcodifica para Safari iOS, aviso de compatibilidad si `transcodeFailed`, error recuperable con «Intentar de nuevo» y cero control de descarga.
  - `data-testid`: `student-portfolio-section`, `student-portfolio-empty`, `student-portfolio-item`, `student-portfolio-play-button`, `student-portfolio-retry-button`.

### 7.3 Mensajes de error clave

- `PORTFOLIO_LIMIT_REACHED`: *«Este estudiante ya alcanzó el máximo de 5 audios en su portafolio de voz. Quita uno desde su ficha para guardar este.»*
- `PORTFOLIO_MEDIA_NOT_ELIGIBLE`: *«Solo se pueden guardar en el portafolio audios de Speaking listos y entregados.»*
- `MEDIA_NOT_FOUND` (estudiante en `/me/portfolio`): *«Este audio ya no está disponible en tu portafolio.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; todas las consultas a `Activity`, `Student`, `Attempt` y `MediaAsset` filtran por `organization_id` del JWT (`TenantPrismaExtension`), prohibiendo `findUnique` sin tenant. `proxy.ts` solo redirige por rol y nunca autoriza (decisión 58).
- **Anti-IDOR estricto para audios de menores (Decisión 167):** `GET /api/v1/me/portfolio` y `GET /api/v1/me/portfolio/:mediaId/audio-url` exigen simultáneamente `organization_id = currentUser.organizationId`, `student_id = currentUser.studentId`, `is_portfolio_highlight = true`, `status = 'ready'` y `attempt.status = 'graded'`. Ningún alumno puede acceder al portafolio ni a los audios de otro alumno (`404 MEDIA_NOT_FOUND`).
- **Archivos privados en Cloudflare R2 ([architecture §7.6](../planning/architecture-overview.md)):** el bucket permanece estrictamente privado; las URLs firmadas son de corta duración (`300 s`), emitidas bajo demanda por ítem, sin cabeceras `attachment` para estudiantes, con `Cache-Control: no-store` y `NetworkOnly` en Service Worker.
- **Borrado efectivo y cero huérfanos en R2 (Decisión 103):** `DELETE /api/v1/students/:id` elimina físicamente todos los audios del alumno en R2 (incluidos los destacados en portafolio) antes de la cascada en PostgreSQL.
- **Cero PII en logs y tablets compartidas ([architecture §8.5](../planning/architecture-overview.md)):** nunca registrar nombres de menores, notas pedagógicas (`portfolio_note`) ni URLs firmadas en logs o Sentry (solo `mediaId`, `studentId`, `organizationId`); sin `dangerouslySetInnerHTML`; `clearSharedDeviceSession` al hacer logout detiene cualquier reproducción en curso y limpia TanStack Query e IndexedDB.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared + API (`schema.spec.ts`) | `SPEC-24 RF-1: enum SkillTag (6 valores), contratos Zod (max 3 skillTags sin duplicados, portfolio_note <= 300 sin HTML) y schema.prisma (37 modelos / 36 tenant, columnas e índice de portafolio en MediaAsset)` |
| RF-2 | Integración API (PG18) | `SPEC-24 RF-2: ActivitiesService persiste y filtra skillTags (0..3), rechaza >3/duplicados (400), hereda skill_tags en duplicateActivity y convert-mechanic, y aplica 403 student / 404 cross-tenant` |
| RF-3 | Integración API (PG18) | `SPEC-24 RF-3: StudentStatsService calcula skillMastery[] de 6 habilidades sobre último intento graded excluyendo game, aplica inferencia speaking/listening en vacíos, y responde <500 ms con volumen` |
| RF-4 | Integración API (PG18) | `SPEC-24 RF-4: PATCH /reviews/media/:mediaId/portfolio valida elegibilidad (422), aplica tope atómico concurrente de 5 audios (409 PORTFOLIO_LIMIT_REACHED), actualiza nota idempotente y aplica gracia de 7 días al desmarcar vencidos` |
| RF-5 | Integración API (PG18 + MinIO) | `SPEC-24 RF-5: GET /students/:id/portfolio, GET /me/portfolio y GET /me/portfolio/:mediaId/audio-url ordenan cronológicamente, emiten URL firmada 300 s inline y rechazan con 404 cross-student, cross-tenant, no-highlighted o pending_review` |
| RF-6 | Integración API (PG18 + MinIO) | `SPEC-24 RF-6: MaintenanceService.runAudioRetention() omite MediaAsset con is_portfolio_highlight=true aunque retention_until haya vencido, purga tras vencer gracia de 7 días al desmarcar, y DELETE /students/:id borra físicamente en R2 audios de portafolio` |
| RF-7 | Unitaria Web + Playwright | `SPEC-24 RF-7: UI docente permite seleccionar 0..3 skillTags en ActivityMetadataSection, guardar/quitar audios en /revision con modal de gracia 7d y visualizar Dominio por habilidades + Portafolio longitudinal en /estadisticas/estudiantes/[id]` |
| RF-8 | Unitaria Web + Playwright | `SPEC-24 RF-8: /progreso (Kids y Teens) renderiza Mi portafolio de voz con reproductor accesible >=48px, pausa mutua TTS Kids, estado vacío, cero descarga y limpieza al hacer logout` |
| RF-9 | E2E + Axe + Guardrails | `SPEC-24 RF-9: flujo completo habilidades y portafolio alcanza 0 violaciones axe wcag22aa en 360/800/1280, pnpm check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** validar grabación y reproducción de audios destacados en `/estadisticas/estudiantes/[id]` y `/progreso` (incluyendo formato MP4/AAC convertido tras transcodificación), pausa mutua TTS Kids, confirmación de gracia al desmarcar y cierre de sesión limpio en tablet compartida en **Safari iOS**, **Android Chrome (`360 px`)** y escritorio docente (`1280 px`).

## 10. Fuera de alcance y decisiones diferidas

- **Portafolio de respuestas abiertas, archivos o evidencias distintas a audio `speaking`:** diferido a Fase 2 si la profesora lo solicita.
- **Enlace público o descarga de audios del portafolio para compartir por WhatsApp/correo:** excluido por privacidad de menores ([CONTEXT §9](../.agents/CONTEXT.md)).
- **Resúmenes semanales opcionales por correo a acudientes:** diferidos a `SPEC-25` (`FEAT-13`, cierre de la Ola 5).
- **Muro social, comentarios entre alumnos o comparativas públicas de habilidades:** excluidos del piloto ([CONTEXT §2.4 y §3](../.agents/CONTEXT.md)).
- **Evaluación o etiquetado automático de pronunciación/habilidades con IA en runtime:** excluido del piloto ([CONTEXT §2.4](../.agents/CONTEXT.md)).

## 11. Preguntas abiertas

| # | Pregunta | Resolución | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q24-01 | Visibilidad de «Mi portafolio de voz» para el estudiante en `/progreso` y actualización de `architecture-overview.md §3.5` | **Cerrada (Decisión 167, 2026-12-27):** Habilitada la sección «Mi portafolio de voz» en `/progreso` (Kids y Teens) desde el día 1 y actualizada `architecture §3.5` para autorizar que el estudiante reproduzca en línea únicamente sus propios audios `MediaAsset` marcados `is_portfolio_highlight = true` cuyo intento esté `graded` mediante `GET /api/v1/me/portfolio/:mediaId/audio-url` (`300 s`, anti-IDOR estricto, sin descarga, `Cache-Control: no-store`, `NetworkOnly`). | Líder del proyecto | Cerrada | — |
| Q24-02 | Tope máximo de audios destacados por estudiante y política de gracia al desmarcar | **Cerrada (Decisión 167, 2026-12-27):** Fijado tope atómico de **5 audios destacados por estudiante** (`409 PORTFOLIO_LIMIT_REACHED`), exclusión `is_portfolio_highlight: false` en `MaintenanceService.runAudioRetention()`, ventana de gracia de **7 días** (`retention_until = max(retention_until, now + 7d)`) al desmarcar audios vencidos o próximos a vencer, y conservación del borrado físico en R2 dentro de `DELETE /students/:id`. | Líder del proyecto | Cerrada | — |
| Q24-03 | Inferencia por defecto de `skill_tags` para actividades históricas sin etiquetas explícitas en `skillMastery[]` | **Cerrada (Decisión 167, 2026-12-27):** En `GET /api/v1/stats/students/:id`, cuando `Activity.skill_tags` esté vacío (`[]`), se infiere `['speaking']` para `ActivityType.speaking` y `['listening']` para `ActivityType.listening`, sin inferir etiqueta para `fill_blank`, `open_question` ni `exam`; cuando la actividad tiene `1..3` etiquetas explícitas, se usan solo esas. | Líder del proyecto | Cerrada | — |

*(Sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md) ni preguntas abiertas bloqueantes tras la Ronda 33 / Decisión 167.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-27 | Creación del borrador de `SPEC-24` (`Estado: Borrador`, 9 RF trazados a `ENG-290`–`ENG-295`, enum `SkillTag`, `Activity.skill_tags`, columnas de portafolio en `MediaAsset`, `skillMastery[]`, curación con tope atómico 5 y gracia 7d, blindaje de `MaintenanceService` y `DELETE /students/:id`, UI docente/estudiante y preguntas `Q24-01`–`Q24-03` en §11) | Formalización SDD inicial de la Etapa 25 (`FEAT-14`, arranque de la Ola 5 del Plan Maestro SDD; requiere confirmación del líder en `Q24-01`–`Q24-03` y actualización de `architecture §3.5` vía `CONTEXT §14` antes de pasar a `En revisión` / `Aprobada`) |
| 2026-12-27 | Aprobación formal (`Estado: Aprobada`, `Aprobada por / fecha: Líder del proyecto / 2026-12-27`) y cierre de `Q24-01`–`Q24-03` en §11 | Confirmación explícita del líder del proyecto (Ronda 33, Decisión 167 en `CONTEXT §14`, actualización de `architecture §3.5` y `§13`) |
| 2026-12-27 | Implementación completa (`Estado: Implementada`, `ENG-290`–`ENG-295` en `Hecho`): contratos Zod, migración Prisma aditiva, API de `skillTags`, `skillMastery[]` y portafolio longitudinal de voz con tope atómico `5`/gracia `7d`/anti-IDOR/blindaje de retención/baja física en R2, UI docente y estudiante (`/progreso`), pruebas unitarias + PG18/MinIO reales + Playwright E2E `axe` `wcag22aa` (`360`/`800`/`1280`), Worker `0.82 MB` gzip, guardrails `0` errores y `manual-profesora.md` | Pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para pasar a `Verificada` |
