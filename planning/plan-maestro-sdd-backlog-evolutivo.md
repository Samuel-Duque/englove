# Upward English — Plan Maestro SDD de Implementación y Evaluación (`SPEC-17` a `SPEC-25`)

> **Propósito:** Plan operativo, ordenado y verificable para redactar en formato SDD ([`planning/sdd-process.md`](./sdd-process.md)), implementar y evaluar las **13 funcionalidades evolutivas** (`FEAT-02` a `FEAT-14`) auditadas en [`planning/backlog-funcionalidades-futuras.md`](./backlog-funcionalidades-futuras.md), respetando en todo momento las invariantes de [`.agents/CONTEXT.md`](../.agents/CONTEXT.md) (§2.4, §14 y §16) y el presupuesto de infraestructura **`\$0/mes`** (Decisiones 149 y 150).
>
> **Fecha de elaboración:** 2026-12-25 (post-implementación de [`SPEC-16 — Avisos de clase`](../specs/SPEC-16-avisos-de-clase.md), Decisión 159, `ENG-210`–`ENG-216` en `Hecho`).
>
> **Regla SDD obligatoria:** Este plan **no autoriza código de producción directo**. Cada bloque `SPEC-NN` sigue estrictamente el flujo: **cierre de decisiones en `CONTEXT.md §14` → redacción de `specs/SPEC-NN-*.md` + `check-spec.mjs` → aprobación del líder (`Aprobada`) → implementación de tareas `ENG-NNN` → evaluación técnica y manual (`Verificada`)**.

---

## 1. Resumen ejecutivo de evaluación (13 iniciativas auditadas)

Todas las iniciativas de [`backlog-funcionalidades-futuras.md`](./backlog-funcionalidades-futuras.md) fueron auditadas contra el código vigente (`apps/api/prisma/schema.prisma` con 32 modelos, servicios de NestJS, `packages/shared`, `apps/web` y `csp.ts`). **Las 13 son viables en `\$0/mes`** aplicando los ajustes técnicos identificados en la auditoría:

| Ficha | Funcionalidad | Impacto | Migración Prisma | Riesgo técnico | Ola / Spec | Rango `ENG` | Ajuste crítico detectado en auditoría |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **FEAT-03** | Sábana de calificaciones + Exportar CSV | Muy alto | **No** | Bajo | Ola 1 · `SPEC-17` | `ENG-220`–`225` | Estado `not_applicable` por solape `GroupMembership` (Dec. 151), CSV en backend `es-CO` (`;` + `,` decimal) y anti CSV-injection. |
| **FEAT-04** | Vista de Grupo como "Aula completa" | Alto | **No** | Bajo | Ola 1 · `SPEC-17` | `ENG-220`–`225` | Carga perezosa por pestaña (`?tab=...`), 100 % compatible con `SPEC-15`/`SPEC-16`; da hogar inmediato a `FEAT-03`. |
| **FEAT-02** | Unidades / Temas curriculares | Muy alto | Sí (`Unit`) | Medio | Ola 1 · `SPEC-18` | `ENG-230`–`236` | `unit_id` solo en `Activity` (sin duplicar en `Assignment`), validar `Unit.level === Activity.level`, `unitProgress[]` server-side y `<= 2` clics en `/inicio`. |
| **FEAT-05** | Feedback por nota de voz docente | Muy alto | Sí (`ReviewAudioAsset`) | Medio–Alto | Ola 2 · `SPEC-19` | `ENG-240`–`246` | **NO** mezclar en `MediaAsset` (borraría audio del alumno); tabla `ReviewAudioAsset`, **una sola cola serial `ffmpeg`** (512 MB) y endpoint alumno anti-IDOR. |
| **FEAT-06** | *SpeedGrader*, frases rápidas y rúbrica clicable | Alto | Sí (`FeedbackSnippet` + JSON) | Bajo–Medio | Ola 2 · `SPEC-20` | `ENG-250`–`256` | Filtro `assignmentId?`, blindar `isDirty` contra polling 30 s, rúbrica clicable solo sugiere nota (`Attempt.score` inmutable, Dec. 67/109). |
| **FEAT-07** | Análisis por ítem ("Preguntas más falladas") | Alto | **No** | Bajo | Ola 2 · `SPEC-20` | `ENG-250`–`256` | Último intento `graded` por alumno, leer ambos formatos de `answers` de `ScoringService`, separar omisiones vs. distractor dominante. |
| **FEAT-08** | Reutilización entre microjuegos (Opción A) | Muy alto | **No** | Bajo–Medio | Ola 3 · `SPEC-21` | `ENG-260`–`266` | Endpoint backend `convert-mechanic` con `CopyObjectCommand` (prellenar en FE fallaría con `INVALID_MEDIA_REFERENCE`), excluir `order_words` y controlar recorte `5000 → 200` chars. |
| **FEAT-11** | «Repasa tus errores» + meta semanal suave | Medio–Alto | **No** | Bajo | Ola 3 · `SPEC-21` | `ENG-260`–`266` | Práctica 100 % local en `GameRenderer` (cero impacto en notas/ranking), refuerzo automático si solo hubo 1 error en `match`/`drag_drop`, meta en `FeatureFlag.config`. |
| **FEAT-12** | Toolkit de clase en vivo docente | Medio–Alto | **No** | Muy bajo | Ola 3 · `SPEC-21` | `ENG-260`–`266` | 100 % frontend, estado solo en memoria React (cero PII en `localStorage`), filtro «Presentes hoy», alto contraste proyectable y `prefers-reduced-motion`. |
| **FEAT-09a** | Apoyo multimedia (imagen + audio) en 4 tipos | Muy alto | Sí (`ActivityAudioAsset`) | Medio–Alto | Ola 4 · `SPEC-22` | `ENG-270`–`276` | Sin romper Decisión 66; **bypass `ffmpeg` para MP3/M4A válidos** (ahorra RAM Render), clonar en `duplicateActivity`, TTL `3600 s` y cancelar TTS Kids al sonar audio. |
| **FEAT-10** | Calendario de entregas + clonado en lote | Medio–Alto | **No** | Medio | Ola 4 · `SPEC-22` | `ENG-270`–`276` | Replicar `pg_advisory_xact_lock` ordenados (Decisión 99, cero éxito parcial), cuadrícula CSS Grid sin librerías pesadas, mini-agenda en `/inicio` (sin 7.º ítem en `StudentNav`). |
| **FEAT-09b** | Sexto tipo `ActivityType.listening` dedicado | Muy alto | Sí (`ListeningDetail` + enum) | Medio–Alto | Ola 4 · `SPEC-23` | `ENG-280`–`285` | Exige nueva decisión formal ampliando Decisión 66; añade opción múltiple y V/F auditivos autocalificables en `ScoringService`, `ActivitiesService`, `StatsService` y editores. |
| **FEAT-14** | Mapa de 6 habilidades + Portafolio de voz | Alto | Sí (`SkillTag` + `MediaAsset`) | Medio | Ola 5 · `SPEC-24` | `ENG-290`–`295` | Tope atómico 5 audios/alumno (~500 MB/100 alumnos en R2 Free), **excluir `is_portfolio_highlight = true` de purga nocturna**, pero SÍ borrar en `DELETE /students/:id`. |
| **FEAT-13** | Resúmenes semanales opcionales a acudientes | Alto | Sí (columnas `Student`) | Medio | Ola 5 · `SPEC-25` | `ENG-300`–`305` | Separar `guardian_email` + opt-in por alumno (sin `Guardian`/`ConsentRecord`), **sin notas numéricas**, baja firmada en 1 clic y tope diario `<= 60` para blindar Resend Free. |

---

## 2. Arquitectura de Olas y grafo de dependencias

El orden en **5 Olas / 9 Specs** está diseñado para que cada ola construya cimientos reutilizados por la siguiente, alternando specs de **0 migraciones** (entrega rápida y riesgo mínimo) con specs de datos bien acotadas:

```mermaid
flowchart LR
  S16["SPEC-16 (Implementada) - Avisos y R2 PDF/Img"] --> S17["Ola 1: SPEC-17 (0 mig.) - FEAT-03 Sabana+CSV y FEAT-04 Aula Grupo"]
  S17 --> S18["Ola 1: SPEC-18 - FEAT-02 Unidades (Activity.unit_id)"]
  S18 --> S19["Ola 2: SPEC-19 - FEAT-05 Voz docente (Cola ffmpeg y Player alumno)"]
  S17 -. "deep-link /revision" .-> S20["Ola 2: SPEC-20 - FEAT-06 SpeedGrader/Rubrica y FEAT-07 Analisis item"]
  S19 --> S20
  S17 -. "pestana Herramientas" .-> S21["Ola 3: SPEC-21 (0 mig.) - FEAT-08 Clonar, FEAT-11 Repaso y FEAT-12 Toolkit"]
  S19 -. "cola ffmpeg y player" .-> S22["Ola 4: SPEC-22 - FEAT-09a Audio/Img 4 tipos y FEAT-10 Calendario/Lote"]
  S21 --> S22
  S22 --> S23["Ola 4: SPEC-23 - FEAT-09b ActivityType.listening (amplia Dec. 66)"]
  S19 -. "player alumno anti-IDOR" .-> S24["Ola 5: SPEC-24 - FEAT-14 Habilidades y Portafolio Speaking"]
  S23 --> S24
  S24 --> S25["Ola 5: SPEC-25 - FEAT-13 Resumenes semanales (Resend Free blindado)"]
```

**Ventajas clave de esta secuencia:**
1. **Valor inmediato en producción sin tocar esquema (`SPEC-17`):** la profesora recibe Aula por pestañas + Sábana de calificaciones + Exportar CSV en la primera entrega.
2. **Un solo refactor de audio (`SPEC-19` → `SPEC-22` → `SPEC-24`):** extraer la cola serial única `ffmpeg` y el reproductor accesible para estudiantes en `SPEC-19` elimina duplicación en `SPEC-22` (`FEAT-09a`) y `SPEC-24` (`FEAT-14b`).
3. **Specs legibles en `< 20` minutos (`sdd-process.md §3`):** ninguna spec agrupa más de 1 migración estructural compleja ni supera 7 tareas `ENG`.
4. **Compuerta de aprendizaje antes de romper Decisión 66:** `SPEC-22` (`FEAT-09a`) valida Listening real con la profesora antes de introducir el 6.º `ActivityType.listening` en `SPEC-23` (`FEAT-09b`).

---

## 3. Plan detallado de implementación por Ola y Spec

Cada spec incluye: **decisiones previas a registrar en `CONTEXT.md §14`**, **alcance y desglose de tareas `ENG`**, y **criterios específicos de evaluación**.

---

### Ola 1 — Gestión académica tipo Classroom (`SPEC-17` y `SPEC-18`)

#### `SPEC-17` (Etapa 18) — Vista de Grupo por pestañas y Sábana de calificaciones + CSV (`FEAT-03` + `FEAT-04`)
- **Decisiones previas (Ronda 27 en `CONTEXT.md §14`):**
  - `Q17-01`: Pestaña por defecto en `/grupos/[id]` → **Alumnos** (preserva continuidad E2E; `?tab=tareas|calificaciones|avisos|herramientas`).
  - `Q17-02`: Alumnos trasladados (`left_at != null`) en la sábana → ocultos por defecto con toggle «Incluir trasladados».
  - `Q17-03`: Rango por defecto de la sábana → últimos **90 días**, con selector (`30d`, `90d`, `Todo`, personalizado).
  - `Q17-04`: Formato CSV por defecto → Excel Colombia (`;` + coma decimal `4,5` + `UTF-8 BOM`), con opción estándar (`,` + `.`).
- **Migración Prisma:** **Ninguna (`0` tablas).**
- **Desglose de tareas planificadas:**
  - `SPEC-17`: Redactar y aprobar `specs/SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md`.
  - `ENG-220`: Contratos Zod en `packages/shared/src/api/gradebook.ts` (estados de celda incluyendo `not_applicable`, `not_started_open`, `missing_overdue`, `abandoned`, `cancelled`, `passingScore`) y utilidades puras de formateo/sanitización anti CSV-injection.
  - `ENG-221`: Backend `GradebookService` en `StatsModule` (`GET /api/v1/stats/groups/:groupId/gradebook` con 3 queries indexadas, regla canónica Decisión 151 de solape, último intento calificado, exclusión de `game` y canceladas en promedios, paginación horizontal `columnLimit=20`).
  - `ENG-222`: Exportación CSV en servidor (`GET /api/v1/stats/groups/:groupId/gradebook/export` con `UTF-8 BOM`, `es-CO` `;`/`,`, neutralización `= + - @ \t \r`, tope `100 × 200`, `Cache-Control: no-store`, cero PII en logs).
  - `ENG-223`: Refactor accesible de `/grupos/[id]` (`FEAT-04`) con `tablist` WAI-ARIA, carga perezosa por pestaña (`Alumnos`, `Tareas`, `Calificaciones`, `Avisos` enlazando `SPEC-16`) y sincronización `?tab=...` en URL bajo estética Kids (`SPEC-15`).
  - `ENG-224`: UI de la sábana de calificaciones (`EditorialTable` con primera columna `sticky`, doble codificación accesible color + icono + texto, enlaces a `/revision`, filtros, toggles y descarga CSV con aviso de privacidad) + enlace rápido desde `/estadisticas`.
  - `ENG-225`: Cierre y verificación `SPEC-17`: pruebas PG18 (solape de membresías, trasladados, reintentos, canceladas, CSV injection y latencia `< 500 ms` con `100 × 50`), Playwright E2E + `axe` `wcag22aa`, `check-guardrails.mjs`, Worker `<= 3 MB` gzip y actualización de `manual-profesora.md`.

#### `SPEC-18` (Etapa 19) — Unidades / Temas curriculares (`FEAT-02`)
- **Decisiones previas (Ronda 27/28 en `CONTEXT.md §14`):**
  - `Q18-01`: Alcance de `Unit` → `(organization_id, level)` reutilizable entre grupos del mismo nivel MCER.
  - `Q18-02`: Entidades vinculadas en v1 → únicamente `Activity.unit_id` (heredada por `Assignment` y al duplicar/versionar; `ExternalResource`/`Announcement` diferidos).
  - `Q18-03`: Microjuegos `/juegos` → etiqueta/filtro visual opcional de unidad manteniendo acceso libre 24/7 (Decisión 130).
- **Migración Prisma:** Modelo `Unit` (`33` modelos) + `Activity.unit_id` nullable (`onDelete: SetNull`) + índices + `schema.spec.ts`.
- **Desglose de tareas planificadas:**
  - `SPEC-18`: Redactar y aprobar `specs/SPEC-18-unidades-curriculares.md`.
  - `ENG-230`: Esquemas Zod `packages/shared/src/api/units.ts`, modelo Prisma `Unit`, migración Prisma Migrate aditiva, actualización de `ActivitySummary`/`AssignmentCard` y `schema.spec.ts`.
  - `ENG-231`: Módulo NestJS `UnitsModule` (CRUD, tope 100 activas / 30 por nivel, `PUT /api/v1/units/reorder` atómico por `level`, archive/restore sin borrar historial).
  - `ENG-232`: Integración en `ActivitiesModule`, `AssignmentsModule`, `GradebookService` (`unitId` filtro en `/actividades`, `/asignaciones`, sábana `FEAT-03` y validación estricta `Unit.level === Activity.level` + herencia al versionar).
  - `ENG-233`: Agregado `unitProgress[]` server-side en `StudentAssignmentsQueryService` (`completedCount`/`totalCount` sobre asignaciones no canceladas del grupo vigente con solape de membresía) y filtro de unidad en `listStudentGames`.
  - `ENG-234`: UI docente: gestor ligero de unidades por nivel en `/actividades`, selector de unidad en `ActivityMetadataSection`, agrupación/filtro en `/actividades`, `/asignaciones`, `/grupos/[id]?tab=tareas` y sábana `FEAT-03`.
  - `ENG-235`: UI estudiante (Kids y Teens): bloque superior «Misiones activas» sin colapsar (`<= 2` clics) + vista agrupada por unidad con avance (`3/4 completadas`) y acordeones accesibles (`aria-expanded`), más filtro opcional por unidad en `/juegos`.
  - `ENG-236`: Cierre y verificación `SPEC-18`: pruebas PG18 (mismatch de nivel, reordenamiento concurrente, archivado, `unitProgress`), Playwright E2E + `axe` `wcag22aa` verificando `<= 2` clics en Kids/Teens, guardrails y `manual-profesora.md`.

---

### Ola 2 — Calificación docente potenciada y diagnóstico (`SPEC-19` y `SPEC-20`)

#### `SPEC-19` (Etapa 20) — Feedback por nota de voz docente (`FEAT-05`)
- **Decisiones previas (Ronda 28 en `CONTEXT.md §14`):**
  - `Q19-01`: Retención del audio de feedback → mismo `retention_days` de la organización (`30–90` días desde `graded_at`).
  - `Q19-02`: Tipos cubiertos → todos los intentos asignados revisables (`speaking`, `open_question`, `fill_blank` y `exam`).
  - `Q19-03`: Comentario escrito en revisión manual → se mantiene obligatorio (Decisión 84 + accesibilidad WCAG 2.2 AA).
  - `Q19-04`: Actualizar `architecture-overview.md §3.5` habilitando reproducción segura de audios R2 para el estudiante en `/feedback`.
- **Migración Prisma:** Modelo `ReviewAudioAsset` (`34` modelos) + `schema.spec.ts`.
- **Desglose de tareas planificadas:**
  - `SPEC-19`: Redactar y aprobar `specs/SPEC-19-feedback-por-nota-de-voz-docente.md`.
  - `ENG-240`: Constantes y contratos Zod en `packages/shared` (`2..90 s`, `<= 5 MiB`), modelo Prisma `ReviewAudioAsset`, migración aditiva y `schema.spec.ts`.
  - `ENG-241`: Refactor limpio de la cola serial de `ffmpeg` (`SerialAudioTranscodeQueue` compartida en `MediaModule`: **estrictamente 1 proceso `ffmpeg` concurrente** en Render 512 MB + recuperación al arrancar para `MediaAsset` y `ReviewAudioAsset`).
  - `ENG-242`: Pipeline R2 de audio docente (`POST /reviews/attempts/:attemptId/audio/upload-url`, `POST /reviews/audio/:assetId/confirm` con `HeadObject` + `ffprobe` real + transcodificación serial), vinculación en `ReviewsService.submitReview` (primera revisión y edición respetando Decisión 109), purga nocturna en `MaintenanceService` y limpieza física en `DELETE /students/:id`.
  - `ENG-243`: Endpoints de reproducción firmada (`GET /reviews/attempts/:attemptId/audio-url` docente y `GET /me/feedback/:attemptId/audio-url` estudiante con anti-IDOR estricto por `student_id`).
  - `ENG-244`: UI docente en `/revision` (`RevisionInspectorPanel`): grabador online-only (`MediaRecorder`, contador `00:00 / 01:30`, preview, regrabar/quitar, subida inmediata al terminar de grabar para ganarle a la carrera del correo).
  - `ENG-245`: UI estudiante en `/feedback` (`FeedbackAudioPlayer` reutilizable, `>= 48 px`, teclado completo, cancela `speechSynthesis` al reproducir, estado «Preparando nota de voz…» con reintento suave para iOS y estado «Nota de voz expirada»).
  - `ENG-246`: Cierre y verificación `SPEC-19`: pruebas PG18 + MinIO real + `ffmpeg` real (regresión explícita: subir audio docente **NO** marca `pending_delete` el audio de speaking del alumno; `DELETE /students/:id` limpia ambos en R2; anti-IDOR alumno B ≠ alumno A), Playwright E2E + `axe`, guardrails y `manual-profesora.md`.

#### `SPEC-20` (Etapa 21) — *SpeedGrader*, frases rápidas, rúbrica clicable y diagnóstico por ítem (`FEAT-06` + `FEAT-07`)
- **Decisiones previas (Ronda 29 en `CONTEXT.md §14`):**
  - `Q20-01`: Banco de frases rápidas → máx. 50 frases por organización, 5 categorías, 8 frases pedagógicas iniciales (`DEC-PED-04`).
  - `Q20-02`: Rúbrica clicable → opt-in junto a texto libre; solo sugiere nota (Decisión 67/109 intactas); visible al alumno solo si `showRubricToStudent = true`.
  - `Q20-03`: Análisis por ítem (`FEAT-07`) → v1 acotado a asignaciones `fill_blank` y `exam` sobre el último intento `graded` por estudiante.
- **Migración Prisma:** Modelo `FeedbackSnippet` (`35` modelos) + columnas opcionales `SpeakingDetail.structured_rubric` (`Json?`) y `Review.rubric_selections` (`Json?`).
- **Desglose de tareas planificadas:**
  - `SPEC-20`: Redactar y aprobar `specs/SPEC-20-revision-agil-y-diagnostico-por-item.md`.
  - `ENG-250`: Esquemas Zod en `packages/shared` (`FeedbackSnippet`, `StructuredRubricSchema`, `RubricSelectionSchema`, `AssignmentItemAnalysisSchema`), migración Prisma aditiva, seed de 8 frases iniciales y `schema.spec.ts`.
  - `ENG-251`: Backend `FeedbackSnippet` CRUD + `reorder` atómico, filtro `assignmentId?` en `ReviewsService` (`/reviews/queue`, `/reviews/graded`), persistencia y exposición condicional de `rubric_selections` en `StudentFeedbackService`.
  - `ENG-252`: Backend `GET /api/v1/assignments/:id/item-analysis` (`@Roles(Role.teacher)`, extractor dual compatible con `ScoringService`, último intento `graded` por alumno, `unansweredCount` separado de `topDistractor`, orden `accuracyPercent ASC`).
  - `ENG-253`: UI *SpeedGrader* y banco de frases en `/revision` (barra `Entrega X de Y`, `← Anterior` / `Siguiente →`, «Guardar y pasar a la siguiente» con pre-cálculo seguro frente al polling 30 s, protección `isDirty`, chips clicables y modal CRUD de frases).
  - `ENG-254`: UI de rúbrica clicable en `OpenQuestionSpeakingEditor`, selector de niveles en `RevisionInspectorPanel` (cálculo sugerido `0,0–5,0`) y vista de desglose para el alumno en `/feedback` cuando `showRubricToStudent = true`.
  - `ENG-255`: UI «Diagnóstico por pregunta» en `/asignaciones/[id]` (barras accesibles, alerta `< 60 %` doble codificada, distractor dominante y enlace directo a `/revision?assignmentId=...`).
  - `ENG-256`: Cierre y verificación `SPEC-20`: pruebas PG18 (inmutabilidad de nota, ambos formatos de `answers`, últimos intentos, anti-IDOR), Playwright E2E + `axe` `wcag22aa`, guardrails y `manual-profesora.md`.

---

### Ola 3 — Productividad docente, práctica inteligente y clase en vivo (`SPEC-21`)

#### `SPEC-21` (Etapa 22) — Reutilización entre microjuegos, «Repasa tus errores», meta semanal y Toolkit en vivo (`FEAT-08` + `FEAT-11` + `FEAT-12`)
- **Decisiones previas (Ronda 29/30 en `CONTEXT.md §14`):**
  - `Q21-01`: `FEAT-08` → Opción A (`convert-mechanic` a borrador clonando imágenes R2) soportando `match`, `memory`, `timed_choice` y `drag_drop` (excluyendo `order_words`).
  - `Q21-02`: `FEAT-11` → Meta semanal suave editable por organización en `FeatureFlag.config` (`weekly_goal_actions`, defecto `2`, rango `1..7`), sin penalizar la racha perdonable.
  - `Q21-03`: `FEAT-12` → Pestaña «Herramientas» en `/grupos/[id]` + acceso rápido opcional en `/inicio`, 100 % en memoria React (cero `localStorage`).
- **Migración Prisma:** **Ninguna (`0` tablas).**
- **Desglose de tareas planificadas:**
  - `SPEC-21`: Redactar y aprobar `specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md`.
  - `ENG-260`: Mapper determinista `convertGameMechanic()` en `packages/shared` (matriz completa de conversión, dirección `forward`/`reverse`, distractores deterministas, control de recorte `5000 → 200` chars y `warnings[]`) + pruebas unitarias exhaustivas.
  - `ENG-261`: Backend `POST /api/v1/activities/:id/convert-mechanic` (`@Roles(Role.teacher)`, validación de compatibilidad, clonado atómico R2 vía `ActivityMediaService.prepareClonedGameMediaAssets()`, creación de borrador `draft` independiente heredando `level` y `unit_id`).
  - `ENG-262`: Backend `weeklyGoal` en `GET /api/v1/me/progress` + ajuste de `weekly_goal_actions` (`1..7`) en `FeatureFlagsController`/`Service`.
  - `ENG-263`: UI docente para `FEAT-08`: acción «Crear otro juego con este contenido» + modal de mecánica destino/dirección + banner de `warnings[]` en `/actividades/[newId]`.
  - `ENG-264`: UI estudiante para `FEAT-11`: botón «Repasar solo las que fallé» en recibo de microjuegos (mini-ronda 100 % local en `GameRenderer`, refuerzo automático si solo hubo 1 error en `match`/`drag_drop`, cero escritura en servidor/ranking) + tarjeta de meta semanal suave en `/progreso` (Kids y Teens).
  - `ENG-265`: UI docente para `FEAT-12`: pestaña «Herramientas» en `/grupos/[id]` (selector aleatorio sin repetición + filtro «Presentes hoy», generador de parejas/equipos 2/3/4, temporizador grande con `sound.ts` y consigna proyectable de alto contraste).
  - `ENG-266`: Cierre y verificación `SPEC-21`: pruebas PG18 + MinIO real (clonado R2 con rollback ante fallo), pruebas unitarias de conversión, Playwright E2E + `axe` `wcag22aa` + `prefers-reduced-motion`, verificación cero PII en `localStorage`, Worker `<= 3 MB` gzip, guardrails y `manual-profesora.md`.

---

### Ola 4 — Cuarta habilidad (*Listening*), apoyo multimedia y planificación (`SPEC-22` y `SPEC-23`)

#### `SPEC-22` (Etapa 23) — Apoyo multimedia en actividades no-juego y Calendario + clonado en lote (`FEAT-09a` + `FEAT-10`)
- **Decisiones previas (Ronda 30 en `CONTEXT.md §14`):**
  - `Q22-01`: `FEAT-09a` primero (audio + imagen docente en `fill_blank`, `open_question`, `speaking`, `exam`, sin cambiar `ActivityType`), máx. 5 audios (`<= 5 MiB`, `2..180 s`) y 10 imágenes (`<= 2 MiB`) por actividad, reproducciones ilimitadas en `09a`.
  - `Q22-02`: `FEAT-10` calendario estudiante → bloque compacto «Esta semana» de solo lectura en `/inicio` (sin 7.ª entrada en `StudentNav`).
- **Migración Prisma:** Modelo `ActivityAudioAsset` (`36` modelos; o extensión de `ActivityMediaAsset` con discriminador) + `schema.spec.ts`.
- **Desglose de tareas planificadas:**
  - `SPEC-22`: Redactar y aprobar `specs/SPEC-22-apoyo-multimedia-actividades-y-calendario.md`.
  - `ENG-270`: Esquemas Zod multimedia opcionales en `fill-blank.ts`, `open-question.ts`, `speaking.ts`, `exam.ts` + contratos `clone-batch` + modelo `ActivityAudioAsset` + migración Prisma + `schema.spec.ts`.
  - `ENG-271`: Pipeline de audio docente en `MediaModule` (`POST /media/activity-audio/upload-url`, `confirm` con `HeadObject` + `ffprobe` + **bypass `ffmpeg` para MP3/M4A nativos** + cola serial compartida solo para WebM/OGG), generalización de `ActivityMediaService` (imágenes y audios para los 4 tipos + clonado R2 en `duplicateActivity` + hidratación `3600 s` + purga huérfanos en `MaintenanceService`).
  - `ENG-272`: Backend `POST /api/v1/assignments/clone-batch` (máx. 25 por lote, advisory locks ordenados, atomicidad estricta Decisión 99, cálculo de fechas `America/Bogota`) y filtro de ventana de solape `from`/`to` en `GET /api/v1/assignments`.
  - `ENG-273`: UI docente multimedia: subida de imagen y grabador/cargador de audio `.mp3`/`.m4a` en `FillBlankExamEditor` y `OpenQuestionSpeakingEditor` (conviviendo con `exampleUrl` legacy en `speaking`).
  - `ENG-274`: UI estudiante multimedia: `ActivityAudioPlayer` (`>= 48 px`, `0.8×`/`1.0×` con `playbackRate` + `preservesPitch`, pausa automática de TTS Kids, manejo de red/reintento) e imágenes accesibles en `ActivityRenderer`.
  - `ENG-275`: UI de Calendario (`Lista | Calendario` mensual/semanal con CSS Grid ligero en `/asignaciones`), modal «Clonar en lote a otro grupo» con vista previa de fechas/conflictos, y bloque «Esta semana» en `/inicio` alumno.
  - `ENG-276`: Cierre y verificación `SPEC-22`: pruebas PG18 + MinIO + `ffprobe`/`ffmpeg` (verificar bypass MP3/M4A, clonado en `duplicateActivity`, deadlocks/atomicidad en `clone-batch`), Playwright E2E + `axe`, Worker `<= 3 MB` gzip, guardrails y `manual-profesora.md`.

#### `SPEC-23` (Etapa 24) — Tipo de actividad `listening` dedicado (`FEAT-09b`)
- **Compuerta previa:** Validar adopción de `SPEC-22` con la profesora y aprobar formalmente en `CONTEXT.md §14` (Ronda 31) la **ampliación de la Decisión 66** de 5 a **6 tipos de actividad** (`ActivityType.listening`).
- **Migración Prisma:** Enum `ActivityType` (+ `listening`) + tabla 1:1 `ListeningDetail` (`37` modelos) + `schema.spec.ts`.
- **Desglose de tareas planificadas:**
  - `SPEC-23`: Redactar y aprobar `specs/SPEC-23-actividad-listening.md`.
  - `ENG-280`: Esquemas Zod `packages/shared/src/activities/listening.ts` (audio principal `audioAssetId`, `maxPlays?: number | null`, preguntas de opción múltiple y Verdadero/Falso, `explanation?`, `answerKey` separado), migración Prisma `ListeningDetail` y `schema.spec.ts`.
  - `ENG-281`: Soporte integral en backend (`ActivitiesService`, `ScoringService` determinista `0,0–5,0`, `AttemptCompletionService`, `ReviewsService`, `StatsService` y `item-analysis` de `FEAT-07`).
  - `ENG-282`: Editor docente `ListeningEditor` (audio + preguntas MC/VF + vista previa Kids/Teens en `ActivityPreviewModal`).
  - `ENG-283`: Renderizador `ListeningRunner` (reutilizando `ActivityAudioPlayer` con `0.8×`/`1.0×` y contador opcional de reproducciones) + recibo y `CorrectionFeedback` en `/feedback`.
  - `ENG-284`: Actualizar etiquetas (`activity-labels.ts`), filtros de `/actividades`, `/asignaciones`, `/revision`, `/estadisticas` y skill `upward-english-cefr-content`.
  - `ENG-285`: Cierre y verificación `SPEC-23`: pruebas integrales PG18 + MinIO, Playwright E2E + `axe` `wcag22aa`, guardrails y `manual-profesora.md`.

---

### Ola 5 — Seguimiento longitudinal y puente a familias (`SPEC-24` y `SPEC-25`)

#### `SPEC-24` (Etapa 25) — Mapa de dominio por habilidades y Portafolio de Speaking (`FEAT-14`)
- **Decisiones previas (Ronda 31 en `CONTEXT.md §14`):**
  - `Q24-01`: Visibilidad de «Mi portafolio de voz» para el estudiante en `/progreso` → **Sí** (reutilizando reproductor anti-IDOR de `SPEC-19`).
  - `Q24-02`: Tope de audios destacados por estudiante → **5 audios** (`~5 MB/alumno`, ~5 % de R2 Free con 100 alumnos).
- **Migración Prisma:** Enum `SkillTag` (`listening | speaking | reading | writing | vocabulary | grammar`), `Activity.skill_tags`, y columnas de portafolio en `MediaAsset` (`is_portfolio_highlight`, `portfolio_pinned_at`, `portfolio_note`).
- **Desglose de tareas planificadas:**
  - `SPEC-24`: Redactar y aprobar `specs/SPEC-24-mapa-de-habilidades-y-portafolio-de-voz.md`.
  - `ENG-290`: Enum `SkillTag`, contratos Zod en `packages/shared`, migración Prisma aditiva e índice `(organization_id, student_id, is_portfolio_highlight)` + `schema.spec.ts`.
  - `ENG-291`: Etiquetado `skillTags` (máx. 3 por actividad) en `ActivitiesModule` y agregación `skillMastery[]` en `StudentStatsService` (excluyendo `game`, inferencia opcional `speaking` si está vacío).
  - `ENG-292`: Endpoints de portafolio (`PATCH /reviews/media/:mediaId/portfolio` con tope atómico 5/alumno `409 PORTFOLIO_LIMIT_REACHED`, `GET /students/:id/portfolio`, `GET /me/portfolio` + URL prefirmada anti-IDOR) y blindaje en `MaintenanceService` (excluir `is_portfolio_highlight = true` de purga por retención; mantener borrado físico en `DELETE /students/:id` y gracia de 7 días al desmarcar vencidos).
  - `ENG-293`: UI docente: selector `skillTags` en `ActivityMetadataSection`, botón «Guardar en portafolio» en `/revision`, y bloques «Dominio por habilidades» (barras accesibles) + «Portafolio longitudinal de voz» en `/estadisticas/estudiantes/[id]`.
  - `ENG-294`: UI estudiante: sección «Mi portafolio de voz» en `/progreso` (Kids y Teens) con línea de tiempo comparativa y reproductor accesible.
  - `ENG-295`: Cierre y verificación `SPEC-24`: pruebas PG18 + MinIO (regresión obligatoria de exclusión en purga nocturna, tope atómico 5, borrado físico en `DELETE /students/:id`, anti-IDOR), Playwright E2E + `axe`, guardrails y `manual-profesora.md`.

#### `SPEC-25` (Etapa 26) — Resúmenes semanales opcionales por correo a acudientes (`FEAT-13`)
- **Decisiones previas (Ronda 32 en `CONTEXT.md §14`):**
  - `Q25-01`: Contenido del correo → **solo cumplimiento y constancia** (entregadas, pendientes próximas, racha semanal), **sin notas numéricas** ni feedback textual (coherente con Decisión 34 §5).
  - `Q25-02`: Horario del cron → viernes `17:00 America/Bogota` (con continuación escalonada sábado si supera tope diario de 50–60 correos para proteger Resend Free).
- **Migración Prisma:** Columnas opcionales en `Student` (`guardian_email`, `guardian_summary_enabled`, `guardian_summary_unsubscribed_at`) + tabla de idempotencia `GuardianSummaryDelivery` (`38` modelos) + `FeatureFlag` `guardian_summaries` (`enabled = false`).
- **Desglose de tareas planificadas:**
  - `SPEC-25`: Redactar y aprobar `specs/SPEC-25-resumenes-semanales-a-acudientes.md`.
  - `ENG-300`: Contratos Zod en `packages/shared`, migración Prisma aditiva (sin `Guardian` ni `ConsentRecord`), seed del flag `guardian_summaries` (`enabled = false`) y `schema.spec.ts`.
  - `ENG-301`: Servicio `GuardianSummariesService` + plantilla HTML/texto en `apps/api/src/mail/templates.ts` (cero notas numéricas, enlace HMAC firmado de baja en 1 clic) + cron en `MaintenanceService` con tope diario configurable (`50/día`), omisión de semanas sin actividad/pendientes e idempotencia por `(orgId, studentId, isoWeek)`.
  - `ENG-302`: Endpoint público firmado `GET/POST /api/v1/public/guardian-summaries/unsubscribe` (sin enumeración, marca `guardian_summary_enabled = false` y `guardian_summary_unsubscribed_at = now()`) + gestión en `StudentsModule` y `FeatureFlagsModule`.
  - `ENG-303`: UI docente en `/alumnos/[id]` (`Correo del acudiente` + switch opt-in + estado «Dado de baja por acudiente») + interruptor global en configuración + página pública limpia de confirmación de baja `/baja-resumen`.
  - `ENG-304`: Pruebas integrales PG18 + Mailpit real (verificar cero correos si `enabled = false`, cero duplicados ante re-ejecución, respeto estricto al tope diario, baja en 1 clic, cero notas numéricas en el HTML/texto y cero PII en logs).
  - `ENG-305`: Cierre y verificación `SPEC-25`: Playwright E2E + `axe` `wcag22aa`, guardrails (verificar ausencia total de `Guardian`/`ConsentRecord`), Worker `<= 3 MB` gzip y `manual-profesora.md`.

---

## 4. Protocolo operativo SDD para cada Spec (`SPEC-17` a `SPEC-25`)

Antes de pasar de una spec a la siguiente, se ejecuta siempre este ciclo cerrado de 5 pasos:

1. **Paso A — Cierre de decisiones (`CONTEXT.md §14`):** confirmar con el líder las 2–4 preguntas `QNN-XX` de la spec, registrar una nueva Ronda en `.agents/CONTEXT.md §14` y actualizar las secciones afectadas de `CONTEXT.md` / `architecture-overview.md`.
2. **Paso B — Redacción y validación estructural (`upward-english-spec`):**
   - Leer `.agents/skills/upward-english-spec/SKILL.md` y redactar `specs/SPEC-NN-<slug>.md` con las 12 secciones obligatorias (`specs/_template.md`) y criterios **Dado / Cuando / Entonces**.
   - Ejecutar el validador determinista: `node .agents/skills/upward-english-spec/scripts/check-spec.mjs specs/SPEC-NN-<slug>.md`.
   - Actualizar `specs/README.md`, `planning/pbp-development.md`, `planning/taskboard.md` y el estado de la ficha en `planning/backlog-funcionalidades-futuras.md` (`En spec (SPEC-NN)`).
3. **Paso C — Compuerta de aprobación:** presentar la spec al líder en estado `En revisión`. **No se escribe código de producción** hasta cambiar su estado a `Aprobada`.
4. **Paso D — Implementación por tareas `ENG-NNN`:**
   - Respetar el orden de dependencias (`shared` + Prisma → API + pruebas PG18/MinIO/Mailpit → Web + E2E/axe → cierre).
   - Ejecutar `upward-english-guardrails` antes de cerrar cada PR/etapa (`node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs`).
   - Aplicar `upward-english-kids-ux` en cualquier cambio del portal alumno o microjuegos.
5. **Paso E — Promoción `Implementada` → `Verificada`:** al pasar todas las compuertas automáticas (§5.1) se marca `Implementada`; tras la sesión de aceptación en dispositivos reales con la profesora (§5.3) se promueve a `Verificada`.

---

## 5. Plan Maestro de Evaluación y Compuertas de Calidad

### 5.1 Compuerta automatizada obligatoria (en TODA Spec `SPEC-17` a `SPEC-25`)

Ninguna tarea de cierre (`ENG-225`, `236`, `246`, `256`, `266`, `276`, `285`, `295`, `305`) pasa a `Hecho` sin evidencia verde de todos estos comandos:

| Compuerta | Comando / Verificación | Criterio de aprobación |
| :--- | :--- | :--- |
| Tipado y linter | `pnpm typecheck` y `pnpm lint` | 0 errores; cero `any`, `@ts-ignore`, `@ts-nocheck` ni `as Type` ciegos |
| Pruebas monorepo | `pnpm test` (`shared`, `api`, `web`) | 100 % en verde; cobertura de todos los RF (`Dado/Cuando/Entonces`) |
| Esquema y tenant | `apps/api/test/schema.spec.ts` + PG18 real | Toda tabla nueva con `organization_id` directo, `onDelete` explícito e índices |
| Guardrails del proyecto | `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` | **0 errores** (Neon, R2, Render 1 instancia, `ffmpeg` serial, sin PII en logs) |
| Calidad E2E y A11y | `pnpm check:e2e-quality` + Playwright + `axe` (`wcag22aa`) | 0 violaciones WCAG 2.2 AA en `360×800`, `800×1280` y `1280×800`; `data-testid` válidos |
| Presupuesto Worker Free | Build `vinext` en `apps/web` | Bundle comprimido **`<= 3 MB` gzip** (margen vigilado tras cada spec) |
| Rendimiento Neon Free | Pruebas con seed de volumen (100 alumnos) en endpoints de consulta | Latencia p95 **`< 500 ms`** sin N+1 |
| Documentación | `planning/manual-profesora.md`, `specs/README.md`, `planning/taskboard.md` | Sincronizados en el mismo cierre |

### 5.2 Matriz de pruebas críticas de riesgo por Spec

| Spec | Pruebas de regresión e integración obligatorias (evitan los riesgos auditados) |
| :---: | :--- |
| **`SPEC-17`** | Solape exacto `GroupMembership` (`not_applicable` vs `missing_overdue`), alumno trasladado, reintentos, exclusión de canceladas y `game`, neutralización CSV Injection (`=SUM(A1)`, `+cmd`, `-1+1`, `@SUM`), formato Excel Colombia (`;` + `,` decimal + BOM), `Cache-Control: no-store`, `< 500 ms` con `100 × 50`. |
| **`SPEC-18`** | Rechazo `422 UNIT_LEVEL_MISMATCH`, reordenamiento atómico concurrente por `level`, archivado sin romper actividades existentes, `unitProgress[]` exacto incluyendo entregas ya completadas, verificación E2E de `<= 2` clics desde `/inicio` en Kids y Teens. |
| **`SPEC-19`** | Subida MinIO real + `ffprobe` + `ffmpeg` serial (concurrencia `=== 1`), **regresión explícita: confirmar `ReviewAudioAsset` NO marca `pending_delete` el `MediaAsset` de speaking del alumno**, anti-IDOR alumno B ≠ A en `/me/feedback/:id/audio-url`, borrado físico en R2 al ejecutar `DELETE /students/:id`, edición manteniendo `score` inmutable. |
| **`SPEC-20`** | Inmutabilidad de `Attempt.score` tras primera calificación con rúbrica clicable, `item-analysis` leyendo ambos formatos de `answers` (`[itemId][blankId]` y legacy `[blankId]`), último intento `graded` por alumno, `isDirty` protegido frente a polling 30 s. |
| **`SPEC-21`** | Pruebas unitarias de conversión en las 4 mecánicas + rechazo de `order_words` + recorte `5000 → 200` chars + clonado R2 con rollback ante fallo en MinIO, mini-ronda «Repasa tus errores» generando **0** filas en `Attempt`/`ProgressEvent`, 0 PII en `localStorage` tras usar Toolkit. |
| **`SPEC-22`** | Bypass verificado de `ffmpeg` al subir `.mp3`/`.m4a` válidos vs. transcodificación para `.webm`/`.ogg`, clonado de imágenes y audios en `duplicateActivity()`, deadlocks/atomicidad en `clone-batch` concurrente (`0` éxito parcial, Decisión 99), pausa automática de TTS Kids al reproducir audio. |
| **`SPEC-23`** | Consistencia de `ActivityType.listening` en todos los módulos (`Activities`, `Assignments`, `Scoring`, `Reviews`, `Stats`, `item-analysis`), ocultamiento absoluto de `answer_key` al estudiante, `maxPlays` si se configura. |
| **`SPEC-24`** | **Regresión crítica en `MaintenanceService`:** purga nocturna por `retention_until` respeta `is_portfolio_highlight = true`; `DELETE /students/:id` sí purga físicamente en R2; tope atómico concurrente de 5 audios/alumno (`409 PORTFOLIO_LIMIT_REACHED`); anti-IDOR en `/me/portfolio`. |
| **`SPEC-25`** | Mailpit real: 0 envíos si flag o opt-in está apagado, idempotencia ante re-ejecución del cron, respeto del tope diario (`<= 50–60`), enlace de baja HMAC funcional en 1 clic, aserción explícita de ausencia de notas numéricas en HTML/texto y 0 referencias a `Guardian`/`ConsentRecord`. |

### 5.3 Compuerta de evaluación manual y pedagógica (`Implementada` → `Verificada`)

Al concluir cada **Ola** (o cada Spec desplegada a `https://upwardenglish.app`), ejecutar una sesión corta de validación real con la profesora y en dispositivos reales (anexando evidencia a [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md)):

1. **Dispositivos obligatorios:** iPhone/iPad (**Safari iOS**, crítico en `SPEC-19`, `SPEC-22`, `SPEC-23` y `SPEC-24` por reproducción de audio MP4/AAC), Android móvil/tablet (`360 px` / `800 px`, objetivos táctiles `>= 48 px` y tabla `sticky` en `SPEC-17`), y escritorio docente (`1280 px`).
2. **Prueba de higiene de tablet compartida:** iniciar sesión como Alumno A → usar la nueva capacidad → cerrar sesión → iniciar sesión como Alumno B y comprobar 0 fugas de caché, audio o estado UI.
3. **Validación pedagógica y de uso real:** confirmar con la profesora que el flujo cumple el objetivo de ahorro de tiempo (p. ej. exportar la sábana y abrirla correctamente en Excel Colombia en `SPEC-17`, grabar una nota de voz de 30 s en `/revision` en `SPEC-19`, convertir un juego de vocabulario en `< 1` min en `SPEC-21`).

---

## 6. Tablero de decisiones abiertas para arrancar por Ola

Para desbloquear la redacción inmediata sin frenar el ritmo, puedes aprobar las decisiones por Ola (o todas las recomendadas de la Ola 1 ahora mismo):

| Ola | Specs | Decisiones a confirmar (ver detalle y recomendación en `backlog-funcionalidades-futuras.md`) | Estado |
| :---: | :---: | :--- | :---: |
| **Ola 1** | `SPEC-17` + `SPEC-18` | `Q17-01`–`04` (pestaña por defecto `Alumnos`, trasladados ocultos con toggle, 90d, CSV `es-CO`) · `Q18-01`–`03` (`Unit` por `level`, solo `Activity.unit_id` en v1, filtro visual en `/juegos`) | **Lista para decidir y arrancar** |
| **Ola 2** | `SPEC-19` + `SPEC-20` | `Q19-01`–`04` (retención `30–90d`, todos los intentos revisables, comentario escrito obligatorio, actualizar `architecture §3.5`) · `Q20-01`–`03` (50 frases/5 categorías, rúbrica visible solo con `showRubricToStudent`, `item-analysis` solo `fill_blank`/`exam`) | Pendiente (al cerrar Ola 1) |
| **Ola 3** | `SPEC-21` | `Q21-01`–`03` (`convert-mechanic` Opción A 4 mecánicas, meta semanal `2` editable `1..7`, Toolkit en `/grupos/[id]` + `/inicio`) | Pendiente (al cerrar Ola 2) |
| **Ola 4** | `SPEC-22` + `SPEC-23` | `Q22-01`–`02` (`09a` en 4 tipos, reproducciones ilimitadas, mini-agenda en `/inicio`) · Ampliación de Decisión 66 para `ActivityType.listening` (`SPEC-23`) | Pendiente (al cerrar Ola 3) |
| **Ola 5** | `SPEC-24` + `SPEC-25` | `Q24-01`–`02` (portafolio visible al alumno, máx. 5 audios/alumno) · `Q25-01`–`02` (resumen sin notas numéricas, viernes `17:00 America/Bogota`) | Pendiente (al cerrar Ola 4) |
