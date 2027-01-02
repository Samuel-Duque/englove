# Upward English — Backlog evolutivo de funcionalidades (post-SPEC-16)

> **Propósito:** Banco vivo de ideas y funcionalidades inspiradas en referentes educativos tipo Classroom (**Google Classroom**, **Canvas LMS**, **Seesaw**, **ClassDojo**, **Khan Academy**, **Ellii**, **Wordwall**, **Quizizz/Blooket** y **Duolingo for Schools**) para expandir, priorizar e implementar **paulatinamente** en Upward English.
>
> **Última actualización:** 2026-12-27 (las **14 iniciativas `FEAT-01` a `FEAT-14`** se encuentran **100 % implementadas** en `SPEC-16` a `SPEC-25`; el plan maestro de ejecución ya cumplió su función y se conserva en Git).
>
> **Propuestas diferidas aún pendientes de redacción o decisión:** (1) expansiones de `FEAT-01` / `SPEC-16b` (borradores/programación de avisos, archivado y vínculo opcional de avisos y `ExternalResource` a una `Unit`); (2) `FEAT-07` v2 (análisis por ítem para microjuegos); (3) `FEAT-08` Opción B (cambio de mecánica en vivo sin clonar, solo si se requiere); (4) integración del emblema de marca `public/brand/upward-english-logo*.png` en sustitución de `UpwardCompassEmblem`; (5) 5.ª skill propia `upward-english-activity-type`; y (6) elementos de Fase 2 / escalado `B3-07`.

---

## 1. Reglas de uso y encaje con SDD

1. **Este documento no reemplaza a `.agents/CONTEXT.md` ni autoriza código directo.** Es un repositorio de iniciativas en exploración. Antes de implementar cualquier `FEAT-NN`, se deben cerrar sus preguntas abiertas con el líder/profesora, registrar las decisiones en [`.agents/CONTEXT.md §14`](../.agents/CONTEXT.md), redactar y aprobar su `SPEC-NN` según [`planning/sdd-process.md`](./sdd-process.md) y crear sus tareas `ENG-NNN` en [`planning/taskboard.md`](./taskboard.md).
2. **Invariantes que toda iniciativa debe respetar mientras siga vigente el plan gratuito (Decisiones 149 y 150):**
   - Coste de infraestructura **\$0/mes** (Cloudflare Workers Free `<= 3 MB` gzip, Render Free 512 MB con cola serial de `ffmpeg`, Neon Free, Cloudflare R2 Free y Resend Free).
   - **Sin WebSockets** en el piloto ([`CONTEXT.md §2.4`](../.agents/CONTEXT.md)), **sin IA en runtime**, **sin leaderboard público** para estudiantes y **sin chat libre** entre menores.
   - `organization_id` directo en toda tabla de tenant (anti-IDOR), notas y timestamps exclusivamente en servidor (escala `0,0–5,0`), accesibilidad **WCAG 2.2 AA** y cero PII en logs/Sentry ([`CONTEXT.md §16`](../.agents/CONTEXT.md)).
3. **Ciclo de estado de cada ficha:** `Idea` → `En refinamiento` → `En spec (SPEC-NN)` → `Implementada` / `Descartada`.

---

## 2. Tablero maestro de iniciativas

| ID | Funcionalidad | Referentes | Horizonte | Impacto | Esfuerzo | Coste infra | Estado actual |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| **FEAT-01** | Avisos de clase (texto, enlaces, imágenes, PDFs y seguimiento de lectura) | Google Classroom (*Stream* + *Material*) | H1 | Alto | Medio | \$0 | **Implementada ([`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) — `ENG-210`–`216` en `Hecho`, pendiente validación manual)** |
| **FEAT-02** | Unidades / Temas (*Topics / Modules*) para organizar el currículo | Google Classroom, Canvas | H1 | Muy alto | Medio | \$0 | **Implementada ([`SPEC-18`](../specs/SPEC-18-unidades-curriculares.md) — `ENG-230`–`236` en `Hecho`, pendiente validación manual)** |
| **FEAT-03** | Sábana de calificaciones (*Gradebook Matrix*) por grupo + Exportar CSV | Google Classroom, Khan Academy | H1 | Muy alto | Bajo–Medio | \$0 | **Implementada ([`SPEC-17`](../specs/SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md) — `ENG-220`–`225` en `Hecho`, pendiente validación manual y Excel `es-CO`)** |
| **FEAT-04** | Vista de Grupo como "Aula completa" con sub-pestañas | Google Classroom, Canvas | H1 | Alto | Bajo–Medio | \$0 | **Implementada ([`SPEC-17`](../specs/SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md) — `ENG-220`–`225` en `Hecho`, pendiente validación manual)** |
| **FEAT-05** | Feedback por nota de voz de la profesora en `/revision` | Seesaw, Ellii, Canvas SpeedGrader | H1 | Muy alto | Medio | \$0 | **Implementada ([`SPEC-19`](../specs/SPEC-19-feedback-por-nota-de-voz-docente.md) — `ENG-240`–`246` en `Hecho`, pendiente validación Safari iOS/Android)** |
| **FEAT-06** | Revisión ágil tipo *SpeedGrader*, banco de frases rápidas y rúbrica clicable | Canvas, Google Classroom | H1 | Alto | Bajo–Medio | \$0 | **Implementada ([`SPEC-20`](../specs/SPEC-20-revision-agil-y-diagnostico-por-item.md) — `ENG-250`–`256` en `Hecho`, pendiente validación manual)** |
| **FEAT-07** | Análisis por ítem ("Preguntas donde más falló el grupo") | Quizizz, Kahoot! | H1 | Alto | Bajo | \$0 | **Implementada ([`SPEC-20`](../specs/SPEC-20-revision-agil-y-diagnostico-por-item.md) — `ENG-250`–`256` en `Hecho`, pendiente validación manual)** |
| **FEAT-08** | Reutilización de contenido entre microjuegos (cambio de mecánica vía borrador clonado) | Wordwall | H2 | Muy alto | Bajo–Medio | \$0 | **Implementada ([`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) — `ENG-260`–`266` en `Hecho`, pendiente validación manual)** |
| **FEAT-09** | Apoyo multimedia (imagen + audio docente) en actividades no-juego (`09a`) y tipo `listening` dedicado (`09b`) | Ellii, Cambridge One, Seesaw | H2 | Muy alto | Medio (`09a`) / Medio–Alto (`09b`) | \$0 | **Implementada (`09a` en [`SPEC-22`](../specs/SPEC-22-apoyo-multimedia-actividades-y-calendario.md) y `09b` en [`SPEC-23`](../specs/SPEC-23-actividad-listening.md); pendiente validación Safari iOS/Android)** |
| **FEAT-10** | Calendario / Agenda de entregas y clonado atómico de asignaciones en lote | Google Classroom, Canvas | H2 | Medio–Alto | Medio | \$0 | **Implementada ([`SPEC-22`](../specs/SPEC-22-apoyo-multimedia-actividades-y-calendario.md) — `ENG-270`–`276` en `Hecho`, pendiente validación manual)** |
| **FEAT-11** | Práctica inteligente ("Repasa tus errores") y meta semanal suave | Khan Academy, Duolingo for Schools | H2 | Medio–Alto | Bajo–Medio | \$0 | **Implementada ([`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) — `ENG-260`–`266` en `Hecho`, pendiente validación manual)** |
| **FEAT-12** | Toolkit de clase en vivo para la profesora (ruleta, parejas, temporizador, consigna) | ClassDojo | H2 | Medio–Alto | Muy bajo | \$0 | **Implementada ([`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) — `ENG-260`–`266` en `Hecho`, pendiente validación manual)** |
| **FEAT-13** | Resumen semanal opcional por correo a acudientes (*Guardian Summaries*) | Google Classroom | H3 (Fase 2) | Alto | Medio | \$0 *(con cuota blindada Resend Free)* | **Implementada ([`SPEC-25`](../specs/SPEC-25-resumenes-semanales-a-acudientes.md) — `ENG-300`–`305` en `Hecho`, pendiente validación correo real)** |
| **FEAT-14** | Portafolio longitudinal de Speaking y mapa de dominio por 6 habilidades (`skill_tags`) | Seesaw, Khan Academy, Cambridge One | H3 (Fase 2) | Alto | Medio–Alto | \$0 | **Implementada ([`SPEC-24`](../specs/SPEC-24-mapa-de-habilidades-y-portafolio-de-voz.md) — `ENG-290`–`295` en `Hecho`, pendiente validación Safari iOS/Android)** |

---

## 3. Fichas detalladas de funcionalidades (expandibles)

### FEAT-01 — Avisos de clase (tablón unidireccional + adjuntos)
- **Estado:** Implementada → [`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) (`Implementada`, Etapa 17, `ENG-210` a `ENG-216` en `Hecho`, Decisión 159; pendiente validación manual en dispositivos reales para `Verificada`).
- **Referentes:** Google Classroom (*Stream* y *Materials*).
- **Ya cubierto en `SPEC-16`:** avisos unidireccionales profesora → toda la organización, grupos o alumnos puntuales; enlaces (`<= 5`), imágenes (`<= 2 MiB`) y PDFs (`<= 10 MiB`) en R2 privado; hasta 3 fijados; conteo y detalle de lecturas (`Leído por X de Y`); bloque en `/inicio` y vista `/avisos` con TTS en Kids.
- **Expansiones futuras diferidas (para una eventual `SPEC-16b` o fase posterior):**
  - Borradores de avisos y programación de publicación futura (`publish_at`).
  - Archivado/papelera de avisos antiguos para no borrar historial del año escolar.
  - Vinculación opcional de un aviso o material PDF a una **Unidad temática** (`FEAT-02`).

---

### FEAT-02 — Unidades / Temas (*Topics / Modules*) para organizar el currículo
- **Estado:** Implementada → [`SPEC-18`](../specs/SPEC-18-unidades-curriculares.md) (`Implementada`, Etapa 19, `ENG-230`–`ENG-236` en `Hecho`, Decisión 161; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H1 · **Impacto:** Muy alto · **Esfuerzo:** Medio · **Coste infra:** \$0
- **Referentes:** Google Classroom (*Topics* en *Classwork*), Canvas (*Modules*).
- **Dependencias:** Ninguna obligatoria (habilita filtro opcional por unidad en `FEAT-03` y futura vinculación en `FEAT-01`/`SPEC-16b` y `ExternalResource`).
- **Problema que resuelve:** Con el crecimiento del catálogo (30–100+ actividades y asignaciones), filtrar solo por nivel `A1`–`B2` y tipo produce listas largas y planas. Tanto la profesora como los alumnos piensan en unidades temáticas (*Unit 1: Greetings & Family*, *Unit 2: Daily Routines*, *Unit 3: Past Simple*).
- **Veredicto de auditoría técnica (correcciones clave sobre la idea inicial):**
  1. **Evitar doble fuente de verdad entre `Activity.unit_id` y `Assignment.unit_id`:** la propuesta inicial sugería `unit_id` opcional tanto en `Activity` como en `Assignment`, lo que generaría desincronización si la profesora reorganiza una actividad o la versiona (`parent_id`). **Decisión recomendada:** `unit_id` vive únicamente en **`Activity`** (fuente única de verdad; se hereda automáticamente al duplicar/versionar) y `Assignment` deriva su unidad desde `assignment.activity.unit`. Dejar `ExternalResource.unit_id` y `Announcement.unit_id` para un segundo paso si la profesora los pide, para no acoplar 4 módulos a la vez.
  2. **Coherencia estricta `Unit.level === Activity.level`:** si una unidad es de nivel `A1`, el backend debe rechazar (`422 UNIT_LEVEL_MISMATCH`) vincularla a una actividad `B1`, y si la profesora cambia el `level` de una actividad en borrador, exigir limpiar o reasignar `unit_id`.
  3. **Trampa del indicador `3/4 completadas` en `GET /me/assignments?scope=available`:** el endpoint actual (`StudentAssignmentsQueryService`) en `scope=available` devuelve **solo** asignaciones activas/iniciables o en curso (excluye las ya completadas). Para mostrar progreso por unidad en `/inicio` sin N+1 ni consultas pesadas, el backend debe calcular y devolver un resumen agregado `unitProgress[]` (`completedCount`, `totalCount` sobre asignaciones no canceladas del grupo vigente con solape de membresía del alumno) en una sola respuesta o endpoint acotado.
  4. **Regla de navegación `<= 2` clics (`CONTEXT §5.2` / `architecture §3.1`):** meter misiones activas dentro de acordeones colapsados elevaría la ruta a 3 clics (viola el contrato del portal alumno). En `/inicio` (Kids y Teens), las **misiones activas/urgentes deben quedar visibles directamente sin colapsar** (o la unidad en curso expandida por defecto), y las unidades anteriores/completadas colapsadas abajo.
- **Alcance propuesto verificado:**
  - **Datos y migración (Prisma + `packages/shared`):**
    - Nuevo modelo `Unit` (`id`, `organization_id`, `level: Level`, `title` `<= 100` chars, `description?` `<= 300` chars, `position: Int`, `archived_at: DateTime?`, `created_by`, `created_at`, `updated_at`), índice `@@index([organization_id, level, archived_at, position])`, registrado en `apps/api/test/schema.spec.ts` y validado por `tenant-prisma.extension.ts`.
    - Columna nullable `Activity.unit_id` (`@db.Uuid`, `onDelete: SetNull`) con `@@index([organization_id, unit_id])` — 100 % retrocompatible con todas las actividades existentes (agrupadas bajo «Sin unidad» cuando es `null`).
    - Contratos Zod en `packages/shared/src/api/units.ts` (`CreateUnitSchema`, `UpdateUnitSchema`, `ReorderUnitsSchema`, `UnitViewSchema`) y extensión de `ActivitySummary` / `AssignmentCard` con `unit: { id, title, level, position } | null`.
  - **Backend y API (NestJS — nuevo módulo plano `UnitsModule`):**
    - `GET /api/v1/units` (filtros `level?`, `includeArchived?`; orden determinista `position ASC, created_at ASC, id ASC`).
    - `POST /api/v1/units` (tope estricto: máx. 100 unidades activas por organización / 30 por nivel, `409 UNIT_LIMIT_REACHED`).
    - `PATCH /api/v1/units/:id`, `PUT /api/v1/units/reorder` (reordenamiento atómico dentro de un mismo `level`, reutilizando el patrón exacto de `ExternalResource` de `SPEC-10`), `POST /api/v1/units/:id/archive` y `POST /api/v1/units/:id/restore`. Sin borrado físico si existen actividades vinculadas (solo archivar; las actividades ya vinculadas siguen operativas y visibles, pero no se puede asignar una unidad archivada a nuevas actividades).
    - Extensión de filtros `unitId` (o `unitId=none` para «Sin unidad») en `GET /api/v1/activities` y `GET /api/v1/assignments`.
  - **Panel docente (estética Kids `SPEC-15`):**
    - Gestor ligero de unidades por nivel `A1`–`B2` (pestaña o modal/panel dentro de `/actividades`, sin agregar otra entrada que recargue la navegación lateral) con creación, edición, botones «Subir»/«Bajar» accesibles por teclado y archivado/restauración.
    - Selector opcional «Unidad» en `ActivityMetadataSection` (filtrado dinámicamente por el `level` seleccionado) y vista agrupada/filtrable en `/actividades` y `/asignaciones`.
  - **Portal estudiante (Kids y Teens + WCAG 2.2 AA):**
    - Cuando el grupo tiene asignaciones con unidad asignada, `/inicio` mantiene el bloque superior «Misiones activas» (`<= 2` clics) con etiqueta discreta de unidad y añade una vista/sección agrupada por unidad con avance real (`3/4 completadas`) y acordeones accesibles (`button` + `aria-expanded` + `aria-controls`, objetivos `>= 48 px`). Si la profesora no ha creado unidades, la vista actual no cambia ni añade ruido visual.
- **Guardrails y presupuesto (`$0/mes`):**
  - `organization_id` directo en `Unit` y validación anti-IDOR al vincular `unitId` en `ActivitiesService` (el `unitId` debe pertenecer al mismo `organization_id`, estar activo y coincidir en `level`).
  - `data-testid` en `kebab-case` (`teacher-units-*`, `student-unit-*`), cero dependencias npm nuevas, impacto nulo en bundle Worker (`<= 3 MB` gzip) y consultas indexadas `< 500 ms` en Neon Free.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Alcance de la unidad:** ¿Pertenece a `(organization_id, level)` reutilizable entre grupos del mismo nivel? *(Recomendación: **Sí**, por `level` MCER + organización; evita duplicar unidades al abrir un segundo grupo A1).*
  2. **Alcance inicial de entidades vinculadas:** ¿En la primera spec (`SPEC-17`/`18`) vinculamos solo `Activity.unit_id` (y `Assignment` hereda) dejando `ExternalResource` y `Announcement` para después? *(Recomendación: **Sí**, reduce complejidad y riesgo a la mitad).*
  3. **Microjuegos (`/juegos`):** ¿Muestran etiqueta/filtro opcional de unidad igual que el filtro CEFR de `SPEC-12`, manteniendo acceso libre 24/7 a todos los juegos (Decisión 130)? *(Recomendación: **Sí**, filtro visual opcional sin restringir acceso).*

---

### FEAT-03 — Sábana de calificaciones (*Gradebook Matrix*) por grupo + Exportar CSV
- **Estado:** Implementada → [`SPEC-17`](../specs/SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md) (`Implementada`, Etapa 18, `ENG-220`–`ENG-225` en `Hecho`, Decisión 160; pendiente validación manual en dispositivos reales y Excel `es-CO` para `Verificada`) · **Horizonte:** H1 · **Impacto:** Muy alto · **Esfuerzo:** Bajo–Medio · **Coste infra:** \$0
- **Referentes:** Google Classroom (*Grades*), Khan Academy (*Assignments Report*), Canvas (*Gradebook*).
- **Dependencias:** **Ninguna** (cero migraciones Prisma; lista para construirse inmediatamente y admite luego filtro por unidad de `FEAT-02` y encaje como pestaña de `FEAT-04`).
- **Problema que resuelve:** Hoy, para revisar el panorama completo de entregas de un grupo, la profesora debe abrir cada asignación por separado o entrar alumno por alumno. Además, suele necesitar exportar notas a Excel/Sheets para boletines o reportes a padres.
- **Veredicto de auditoría técnica (correcciones clave sobre la idea inicial):**
  1. **Regla obligatoria de solape de membresías (`GroupMembership`, Decisiones 73 y 151):** un alumno que ingresó al grupo *después* de vencer una tarea (`joined_at > due_at`) o se trasladó *antes* de abrirla (`left_at <= opens_at`) **NO debe aparecer como `Sin iniciar (—)`** ni penalizar su promedio/tasa de entrega. Debe existir el estado explícito **`not_applicable` («No pertenecía al grupo»)** usando exactamente la regla canónica de la Decisión 151 (`joined_at <= due_at && (left_at IS NULL || left_at > opens_at) && (left_at IS NULL || joined_at < left_at)`).
  2. **Separar «Sin iniciar (abierta)» vs «Vencida sin entrega»:** en el borrador inicial solo había «Sin iniciar» y «Abandonada/Vencida». Para la profesora es crucial diferenciar una tarea aún abierta sin empezar (`not_started_open`) de una ya vencida sin entrega (`missing_overdue`) o iniciada y vencida tras +24 h (`abandoned`).
  3. **Semántica exacta de canceladas, reintentos, umbral de aprobación y microjuegos:**
     - Asignaciones con `cancelled_at != null` (Decisión 98): ocultas por defecto (con toggle «Mostrar canceladas»); si se muestran, se etiquetan «Cancelada» y se **excluyen** de promedios y tasas de entrega.
     - Reintentos (`attempt_number` / `previous_attempt_id`): la nota canónica es el **último intento calificado** (misma regla de `GroupStatsService`), con badge discreto (`Int. 2`). Si existe un intento posterior `in_progress` o `pending_review`, la celda muestra el estado más reciente junto a la nota previa si existía.
     - Umbral de aprobación: leer **`passing_score` de `FeatureFlag`/configuración de organización** (por defecto `3,0`), nunca hardcodear `3.0`.
     - Exclusión absoluta de `ActivityType.game` (Decisión 137) y marca visual de `offline_sync` (Decisión 117) cuando aplique.
  4. **Trampa real de Excel en Colombia (`es-CO`) al exportar CSV:** si se exporta con separador `;` y decimales con punto (`4.5`), Excel configurado en español de Colombia convierte `4.5` en fecha (`4-may`). **El exportador CSV debe usar separador `;` + coma decimal (`4,5`) por defecto** (con opción de formato estándar `,` + `.` para Google Sheets/inglés), `UTF-8` con BOM (`\uFEFF`), y **neutralización estricta contra CSV Injection** (anteponer `'` a cualquier texto que inicie tras espacios por `=`, `+`, `-`, `@`, `\t`, `\r`).
  5. **Generación del CSV en servidor (no desde la página truncada del cliente):** si la tabla web pagina columnas horizontalmente (ej. 20 asignaciones por vista para mantener fluidez y `< 500 ms`), el botón «Exportar CSV» debe consultar un endpoint dedicado del backend que exporte **todo el rango filtrado** (hasta un tope seguro de 100 alumnos × 200 asignaciones), con `Cache-Control: no-store` (es PII de menores) y `Content-Disposition: attachment`.
- **Alcance propuesto verificado:**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma.** Reutiliza los índices existentes `assignments(group_id, opens_at, due_at)` y el índice único `attempts(assignment_id, student_id, attempt_number)`.
  - **Backend y API (NestJS — extensión de `StatsModule` bajo `@Roles(Role.teacher)`):**
    - `GET /api/v1/stats/groups/:groupId/gradebook` (`from?`, `to?`, `includeCancelled?`, `includeFormerMembers?`, `unitId?` futuro, `columnOffset`, `columnLimit=20`).
      - Ejecuta 3 consultas indexadas (cero N+1): (1) grupo + `GroupMembership` de alumnos `approved`; (2) `Assignment` del grupo en el rango (`activity.type != game`); (3) `Attempt` de esas asignaciones filtrado por `organization_id`.
      - Devuelve: lista de columnas (`assignments[]` con promedio de columna, `obligatedStudentCount`, tasa de entrega y `dueAt`), filas (`students[]` con bandera `isCurrentMember`, promedio ponderado simple de notas calificadas en el rango y tasa de cumplimiento propia), matriz `cells[studentId][assignmentId]` con estado tipado (`graded`, `pending_review`, `in_progress`, `not_started_open`, `missing_overdue`, `abandoned`, `not_applicable`, `cancelled`) + `attemptId` + `attemptNumber` + `score` + `flags`, y `passingScore` de la organización.
    - `GET /api/v1/stats/groups/:groupId/gradebook/export` (`format=excel_es|csv_standard` + mismos filtros): transmite CSV sanitizado en streaming/buffer acotado con `Cache-Control: no-store`, sin registrar nombres ni notas en logs/Sentry.
  - **Panel docente (estética Kids `SPEC-15`):**
    - Vista accesible desde `/grupos/[id]` (enlace/pestaña «Calificaciones») y enlace rápido desde `/estadisticas`.
    - Tabla `EditorialTable` (`tabIndex={0}`, primera columna de alumno `position: sticky`, encabezados con título abreviado + fecha de cierre + tooltip completo) con doble codificación accesible (color + icono/símbolo + texto legible por lector de pantalla, nunca solo color).
    - Celdas interactivas: clic en `Pendiente de revisión` navega directo a `/revision?attemptId=...` (o detalle de intento); clic en `Calificada` abre el detalle en `/revision` o `/estadisticas/estudiantes/[id]`.
    - Filtros de rango (`30d`, `90d`, `Todo el periodo` o rango personalizado), toggles «Mostrar trasladados» y «Mostrar canceladas», paginación horizontal limpia y botón «Exportar CSV (Excel)» con aviso discreto de manejo cuidadoso de datos de alumnos.
- **Guardrails y presupuesto (`$0/mes`):**
  - Acceso exclusivo `Role.teacher` (sin feature flags `stats`, Decisión 34 §7), filtro `organization_id` explícito en las 3 queries, `NetworkOnly` en Service Worker, presupuesto de latencia `< 500 ms` verificado con seed de volumen (100 alumnos × 50 asignaciones) en Neon Free, sin librerías pesadas de planilla (`xlsx`/`ag-grid` prohibidos para cuidar el límite `<= 3 MB` gzip del Worker).
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Ubicación principal:** ¿Se monta directamente en `/grupos/[id]` (como nueva sección/pestaña «Calificaciones» adelantando la base de `FEAT-04`) con enlace desde `/estadisticas`? *(Recomendación: **Sí**, evita duplicar pantallas y prepara `FEAT-04`).*
  2. **Alumnos trasladados (`left_at != null`):** ¿Ocultos por defecto con toggle «Incluir alumnos trasladados del grupo»? *(Recomendación: **Sí**, mantiene limpia la vista diaria y preserva auditoría histórica cuando se activa).*
  3. **Rango temporal por defecto:** ¿Últimos 90 días (un trimestre escolar) con opción de cambiar a 30 días o todo el histórico? *(Recomendación: **Sí**, 90 días por defecto evita cargar años enteros en la primera carga).*

---

### FEAT-04 — Vista de Grupo como "Aula completa" con sub-pestañas
- **Estado:** Implementada → [`SPEC-17`](../specs/SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md) (`Implementada`, Etapa 18, `ENG-220`–`ENG-225` en `Hecho`, Decisión 160; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H1 · **Impacto:** Alto · **Esfuerzo:** Bajo–Medio · **Coste infra:** \$0
- **Referentes:** Google Classroom (4 pestañas del aula), Canvas LMS.
- **Dependencias:** Ninguna (reutiliza endpoints de `SPEC-04`, `SPEC-08`, `SPEC-16` y sirve de contenedor directo para `FEAT-03`, `FEAT-02` y `FEAT-12`).
- **Problema que resuelve:** La barra lateral actual agrupa por módulo transversal (*Actividades*, *Asignaciones*, *Revisión*, *Alumnos*, *Grupos*), pero cuando la profesora gestiona múltiples cohortes necesita entrar a un grupo (`/grupos/[id]`) y tener todo lo de ese grupo en un solo lugar sin saltar entre 5 rutas.
- **Veredicto de auditoría técnica:**
  1. **Construir junto con `FEAT-03` (`SPEC-17`) evita retrabajo:** hoy [grupo-detail-client.tsx](../apps/web/src/app/(teacher)/grupos/[id]/grupo-detail-client.tsx) solo carga ficha del grupo, miembros y el acceso rápido a avisos (`SPEC-16`). Montar la estructura de sub-pestañas en `SPEC-17` da casa inmediata a **Calificaciones (`FEAT-03`)**, **Avisos (`SPEC-16`)**, **Tareas (`SPEC-04`)** y **Alumnos**, y deja el hueco limpio para enchufar Unidades (`FEAT-02`) y Herramientas (`FEAT-12`) sin reescribir `/grupos/[id]`.
  2. **Carga perezosa por pestaña (`enabled: activeTab === '...'`) + estado en URL (`?tab=...`):** disparar 4–5 queries a la vez al abrir `/grupos/[id]` degradaría latencia en Neon Free y LCP. Cada pestaña debe consultar sus datos solo al activarse y sincronizar `?tab=alumnos|tareas|calificaciones|avisos|herramientas` para soportar deep-links y navegación Atrás/Adelante.
  3. **Preservación total de rutas, `TeacherNav` y `data-testid` (`SPEC-15`):** cero cambios destructivos en `/asignaciones`, `/anuncios` ni `/estadisticas`; las acciones de renombrar/archivar grupo permanecen accesibles en la cabecera del grupo.
- **Alcance propuesto verificado:**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma.**
  - **Backend:** reutiliza `GET /groups/:id`, `GET /groups/:id/members`, `GET /assignments?groupId=...`, `GET /announcements?groupId=...`, `GET /stats/groups/:id` y `GET /stats/groups/:id/gradebook` (`FEAT-03`).
  - **Panel docente (`/grupos/[id]`, estética Kids `SPEC-15`):**
    - Componente de pestañas WAI-ARIA (`role="tablist"`, flechas izq./der., `Home`/`End`, objetivos `>= 48 px`, scrollable en tablet/móvil):
      1. **Alumnos** (pestaña por defecto para 100 % continuidad con E2E existentes: miembros vigentes, resumen de constancia y acceso a ficha).
      2. **Tareas** (asignaciones activas y cerradas del grupo, agrupables por Unidad tras `SPEC-18`, + CTA «Asignar actividad» preseleccionando el grupo).
      3. **Calificaciones** (sábana `FEAT-03` filtrada automáticamente al grupo + botón «Exportar CSV»).
      4. **Avisos** (avisos de `SPEC-16` dirigidos a este grupo o a todos + CTA «Publicar aviso» preseleccionando el grupo).
      5. **Herramientas** (se activa al entregar `FEAT-12` en `SPEC-21`).
- **Guardrails y presupuesto (`$0/mes`):** cero dependencias npm nuevas, `data-testid` `teacher-group-tab-*` preservando los existentes, WCAG 2.2 AA verificado con `axe`.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Pestaña por defecto:** ¿Mantener **Alumnos** como pestaña inicial por defecto (100 % compatible con pruebas E2E actuales) o abrir en **Tareas**? *(Recomendación: **Alumnos** por defecto, con enlace directo `?tab=calificaciones` desde `/estadisticas` y `?tab=avisos` desde `/anuncios`).*

---

### FEAT-05 — Feedback por nota de voz de la profesora en `/revision`
- **Estado:** Implementada → [`SPEC-19`](../specs/SPEC-19-feedback-por-nota-de-voz-docente.md) (`Implementada`, Etapa 20, `ENG-240`–`ENG-246` en `Hecho`, Decisión 162; pendiente validación manual Safari iOS y Android Chrome para `Verificada`) · **Horizonte:** H1 · **Impacto:** Muy alto · **Esfuerzo:** Medio · **Coste infra:** \$0
- **Referentes:** Seesaw, Ellii, Canvas SpeedGrader.
- **Dependencias:** Ninguna obligatoria (comparte la misma cola serial única de `ffmpeg` con `MediaService` y prepara la tubería de reproducción de audio en portal alumno que también aprovechará `FEAT-09`).
- **Problema que resuelve:** En la enseñanza de inglés (sobre todo al revisar `speaking`), corregir pronunciación o entonación solo por texto limita mucho el aprendizaje. Un audio de 15–45 segundos de la profesora modelando la frase correcta y felicitando al alumno es mucho más cercano y pedagógico.
- **Veredicto de auditoría técnica (6 hallazgos críticos que obligan a corregir el planteamiento inicial):**
  1. **NO reutilizar la tabla `MediaAsset` ni poner la columna en `Attempt`:** al auditar `apps/api/prisma/schema.prisma` y `apps/api/src/media/media.service.ts`, `MediaAsset` está rígidamente acoplada al speaking del alumno (`student_id` es `NOT NULL`, `confirmUpload` marca como `pending_delete` **todos los demás `MediaAsset` `ready` del mismo `attempt_id`**, y `ReviewsService` aplica `retention_until` a todos los `MediaAsset` del intento). Mezclar audio docente ahí provocaría **borrado accidental del audio del alumno**. Además, por Decisión 67, el feedback pertenece a **`Review`**, no a `Attempt`. **Planteamiento correcto:** tabla dedicada **`ReviewAudioAsset`** (análoga a `ActivityMediaAsset` de `SPEC-14` y `AnnouncementAttachment` de `SPEC-16`) enlazada 1:1 opcional con `Review` (o vía `attempt_id` antes de crear `Review`).
  2. **Una sola cola serial de `ffmpeg` en todo el proceso (Render Free 512 MB):** aunque use tabla dedicada, **PROHIBIDO** crear un segundo worker `ffmpeg` paralelo. Se debe extraer/compartir un único coordinador serial en memoria (`SerialTranscodeExecutor` / extensión tipada de `MediaService`) que ejecute estrictamente **1 proceso `ffmpeg` a la vez** en todo el servidor y recupere ambos tipos de audio al arrancar (`onModuleInit`), manteniendo `shell: false`, `os.tmpdir()` limpiado en `finally`, máx. 3 intentos y fallback a raw.
  3. **Actualización explícita de `architecture-overview.md §3.5` y anti-IDOR de reproducción alumno:** hoy `architecture §3.5` afirma *"El alumno no reproduce audios"* y `GET /media/:id/url` es exclusivo de `Role.teacher`. Buena noticia verificada en `apps/web/src/lib/csp.ts`: `media-src` **ya autoriza** `'self' blob: https://*.r2.cloudflarestorage.com` (sin abrir CSP). Para el alumno, crear endpoint dedicado **`GET /api/v1/me/feedback/:attemptId/audio-url`** que valide estrictamente `attempt.student_id === currentUser.studentId && organization_id === currentUser.organizationId` (anti-IDOR).
  4. **Condición de carrera correo ↔ transcodificación en Safari/iOS:** al guardar la primera revisión se envía el correo `grading-notification`. Si la profesora grabó WebM en Chrome y el alumno abre `/feedback` en iPad segundos después, el MP4 aún podría estar convirtiéndose. **Mitigación doble:** (a) iniciar la subida + `confirm` + transcodificación **en cuanto la profesora termina de grabar** (mientras escribe el comentario y selecciona stickers, un audio de 30 s suele terminar de convertirse antes de pulsar «Guardar»); (b) en la UI del alumno, si `isConverted === false && !transcodeFailed`, mostrar estado amigable *«Preparando la nota de voz de tu profe…»* con reintento suave (máx. 3 intentos cada 5 s) en lugar de fallar en Safari.
  5. **Edición posterior de la revisión (Decisión 109) y baja del alumno (`DELETE /students/:id`):** al editar una revisión ya `graded`, la profesora puede añadir, reemplazar o quitar la nota de voz (manteniendo `score` inmutable; el audio reemplazado/quitado pasa a `pending_delete` para purga nocturna en R2). Asimismo, la cascada atómica de `DELETE /students/:id` (`ENG-070`) debe incluir la eliminación física en R2 de los `ReviewAudioAsset` asociados a los intentos del alumno borrado.
  6. **Accesibilidad y TTS en Kids:** si el estudiante reproduce el audio de la profesora mientras suena el TTS del navegador, detener `window.speechSynthesis.cancel()` automáticamente. Mantener el comentario escrito obligatorio en `open_question`/`speaking` (Decisión 84) asegura accesibilidad WCAG 2.2 AA si el alumno no tiene audífonos o el audio expiró por retención.
- **Alcance propuesto verificado:**
  - **Datos y migración (Prisma + `packages/shared`):**
    - Nuevo modelo `ReviewAudioAsset` (`id`, `organization_id`, `review_id? @unique`, `attempt_id`, `uploaded_by`, `key`, `converted_key?`, `mime_type`, `duration_seconds?`, `size_bytes`, `status: MediaAssetStatus`, `transcode_attempts`, `transcode_failed_at?`, `retention_until?`, `deleted_at?`, `created_at`, `updated_at`), con `onDelete: Cascade` desde `Attempt` y `SetNull` desde `Review`, índices `(organization_id, attempt_id)`, `(status, created_at)` y `(retention_until)`.
    - Constantes en `packages/shared`: `REVIEW_AUDIO_MIN_SECONDS = 2`, `REVIEW_AUDIO_MAX_SECONDS = 90`, `REVIEW_AUDIO_MAX_BYTES = 5 * 1024 * 1024` (5 MiB; un audio de 90 s convertido a AAC 64 kbps pesa `~0,7 MiB` en R2).
  - **Backend y API (NestJS):**
    - `POST /api/v1/reviews/attempts/:attemptId/audio/upload-url` (`@Roles(Role.teacher)`, prefijo R2 `org/:orgId/review-audio/:attemptId/:assetId.<ext>`, rate limit acotado).
    - `POST /api/v1/reviews/audio/:assetId/confirm` (`@Roles(Role.teacher)`, `HeadObject` `<= 5 MiB`, `ffprobe` real `2..90 s` con el mismo semáforo `maxConcurrentProbes = 2`, promoción de clave y encolado en la cola serial única `ffmpeg`).
    - Extender `SubmitReviewDto` con `teacherAudioAssetId?: string | null` (validar propiedad de tenant + `attempt_id` + `status === ready`, vincular a `Review`, fijar `retention_until` al calificar y marcar anteriores como `pending_delete`).
    - `GET /api/v1/reviews/attempts/:attemptId/audio-url` (`@Roles(Role.teacher)`) y `GET /api/v1/me/feedback/:attemptId/audio-url` (`@Roles(Role.student)`, anti-IDOR por `student_id`).
    - Actualizar `MaintenanceService` (purga de `pending_upload` huérfanos, `pending_delete` y vencidos por `retention_until`) y `DELETE /students/:id`.
  - **Panel docente (`/revision`, estética Kids `SPEC-15`):**
    - Grabador inline opcional (reutilizando detección `getSupportedMimeType()` de `speaking`) con contador `00:00 / 01:30`, vista previa de audio grabado, botón «Grabar de nuevo» y «Quitar audio», indicando estado de subida/confirmación antes de guardar la revisión. Solo online (no usa IndexedDB de alumnos).
  - **Portal estudiante (`/feedback` y detalle de intento, Kids y Teens):**
    - Tarjeta de reproductor accesible (`>= 48 px`, teclado completo, indicador de duración) con etiqueta amigable («Escucha el mensaje de tu profe» en Kids / «Nota de voz de la profesora» en Teens), aviso de compatibilidad si `compatibilityWarning` y estado limpio «Nota de voz expirada» cuando fue purgada por retención.
- **Guardrails y presupuesto (`$0/mes`):**
  - Cola serial única `ffmpeg` (`1` tarea concurrente en 512 MB), `NetworkOnly` en Service Worker para URLs R2, cero PII en logs/Sentry, limpieza de caché TanStack Query al cerrar sesión en tablets compartidas.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Política de retención:** ¿Mismo `retention_days` configurable que `speaking` (30–90 días desde `graded_at`)? *(Recomendación: **Sí**, uniforme y protege R2 Free).*
  2. **Tipos de actividad cubiertos:** ¿Habilitado para cualquier intento asignado en `/revision` (`speaking`, `open_question`, y también `fill_blank`/`exam` en pestaña «Calificados»)? *(Recomendación: **Sí**, el esfuerzo técnico es idéntico y resulta muy útil para felicitar o explicar errores en exámenes).*
  3. **Comentario escrito obligatorio:** ¿Se mantiene el comentario escrito obligatorio en `speaking`/`open_question` aun cuando exista nota de voz? *(Recomendación: **Sí**, garantiza accesibilidad WCAG 2.2 AA y coherencia con la Decisión 84; permitir texto breve de 1 línea como complemento del audio).*

---

### FEAT-06 — Revisión ágil tipo *SpeedGrader*, banco de frases rápidas y rúbrica clicable
- **Estado:** Implementada → [`SPEC-20`](../specs/SPEC-20-revision-agil-y-diagnostico-por-item.md) (`Implementada`, Etapa 21, `ENG-250`–`ENG-256` en `Hecho`, Decisión 163; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H1 · **Impacto:** Alto · **Esfuerzo:** Bajo–Medio · **Coste infra:** \$0
- **Referentes:** Canvas *SpeedGrader*, Google Classroom (*Comment Bank* + *Rubrics*).
- **Dependencias:** Se construye sobre `/revision` (`SPEC-07` + `SPEC-15`) y convive limpiamente con `FEAT-05` (nota de voz docente).
- **Problema que resuelve:** Revisar decenas de entregas abiertas o de voz manualmente toma tiempo y lleva a escribir comentarios muy similares una y otra vez.
- **Veredicto de auditoría técnica:**
  1. **Filtro faltante por `assignmentId` y deep-link desde `FEAT-03`:** hoy `ReviewQueryDto` filtra por `groupId`, `type`, `from`, `to`, pero **no por `assignmentId`**. Añadir `assignmentId?` (validado en tenant) permite calificar todas las entregas de una misma tarea de corrido y soportar enlaces directos `/revision?attemptId=...&assignmentId=...` desde la sábana de notas (`FEAT-03`).
  2. **Carrera entre «Guardar y pasar a la siguiente» y polling cada 30 s:** en [revision-client.tsx](../apps/web/src/app/(teacher)/revision/revision-client.tsx), la entrega recién calificada sale de la cola `pending_review`. Se debe capturar `nextAttemptId` de la cola ordenada *antes* de mutar, bloquear el sobrescrito del formulario mientras haya cambios sin guardar (`isDirty`), y soportar paginación continua si hay `> 20` pendientes.
  3. **Convivencia segura de rúbrica clicable con `rubric` texto libre (`SPEC-12`) y Decisión 67/109:** NO reemplazar ni romper las rúbricas en texto plano ya creadas. Añadir `structuredRubric?` opcional en `OpenQuestionConfigSchema` y `SpeakingDetail.structured_rubric` (JSON nullable) + `Review.rubric_selections` (JSON nullable). Al clicar niveles en `/revision`, el frontend **calcula y sugiere** el valor en `scoreInput` (`0,0–5,0` con un decimal, editable antes de guardar), preservando estrictamente que **`Attempt.score` es la única fuente de nota** (Decisión 67) e **inmutable** tras la primera calificación (Decisión 109).
- **Alcance propuesto verificado:**
  - **Datos y migración (Prisma + `packages/shared`):**
    - Nuevo modelo `FeedbackSnippet` (`id`, `organization_id`, `category`, `text` `<= 300` chars, `position`, `created_by`, `created_at`, `updated_at`), índice `(organization_id, position)`, tope 50 frases por organización, seed inicial opcional con 8 frases pedagógicas (`DEC-PED-04`).
    - Columnas opcionales `SpeakingDetail.structured_rubric: Json?` y `Review.rubric_selections: Json?`; campo opcional `structuredRubric` en `OpenQuestionConfigSchema` (máx. 6 criterios × 4 niveles).
  - **Backend (`ReviewsModule`):** CRUD ligero `/api/v1/review-snippets` + `PUT /api/v1/review-snippets/reorder`, filtro `assignmentId?` en `/reviews/queue` y `/reviews/graded`, validación Zod de `rubricSelections` en `SubmitReviewDto` y exposición al alumno en `StudentFeedbackService` solo cuando `showRubricToStudent = true`.
  - **Panel docente (`/revision` + `OpenQuestionSpeakingEditor`):**
    - Cabecera *SpeedGrader*: contador `Entrega X de Y`, botones `← Anterior` / `Siguiente →`, atajos de teclado opcionales seguros (nunca cuando el foco está en un input/textarea), filtro por asignación y botón «Guardar y pasar a la siguiente».
    - Panel compacto de chips de **Frases rápidas** (con filtro por categoría y modal de gestión CRUD) que inserta al cursor/final del comentario sin sobrescribir texto previo.
    - En el editor de `open_question` y `speaking`: opción «Rúbrica en texto libre» (actual) o «Rúbrica clicable por criterios» (con vista previa del puntaje sugerido).
- **Guardrails y presupuesto (`$0/mes`):** inmutabilidad de nota tras primera calificación (Decisión 109), comentario obligatorio en manuales (Decisión 84), `organization_id` directo en `FeedbackSnippet`, sin HTML crudo (`dangerouslySetInnerHTML` prohibido), WCAG 2.2 AA.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Tope y categorías del banco de frases:** ¿Tope de 50 frases por organización con 5 categorías (`aliento`, `pronunciacion`, `gramatica`, `vocabulario`, `general`) y 8 frases sugeridas en seed? *(Recomendación: **Sí**).*
  2. **Visibilidad de rúbrica clicable para el alumno:** ¿Mostrar los niveles alcanzados en `/feedback` únicamente cuando `showRubricToStudent = true`? *(Recomendación: **Sí**, consistente con `DEC-PED-03` y `SPEC-12`).*

---

### FEAT-07 — Análisis por ítem ("Preguntas donde más falló el grupo")
- **Estado:** Implementada → [`SPEC-20`](../specs/SPEC-20-revision-agil-y-diagnostico-por-item.md) (`Implementada`, Etapa 21, `ENG-250`–`ENG-256` en `Hecho`, Decisión 163; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H1 · **Impacto:** Alto · **Esfuerzo:** Bajo · **Coste infra:** \$0
- **Referentes:** Quizizz Reports, Kahoot! Difficult Questions.
- **Dependencias:** Ninguna (0 migraciones Prisma; encaja muy bien en la misma spec de evaluación docente que `FEAT-06`).
- **Problema que resuelve:** Un promedio grupal de `3,4` en un `fill_blank` o `exam` no revela qué tema gramatical o vocabulario concreto confundió a los estudiantes.
- **Veredicto de auditoría técnica:**
  1. **Reintentos múltiples por alumno:** si un alumno tuvo 2 intentos en la misma asignación, el diagnóstico debe tomar el **último intento `graded` por estudiante** (coherente con `GroupStatsService` y `FEAT-03`) e indicarlo explícitamente en la UI («Calculado sobre el último intento calificado de N alumnos»).
  2. **Compatibilidad con los dos formatos de `Attempt.payload.answers`:** en [scoring.service.ts](../apps/api/src/scoring/scoring.service.ts#L126-L137), `fill_blank` soporta `answers[itemId][blankId]` y el formato legacy `answers[blankId]`. El agregador debe reutilizar el mismo extractor tolerante para evitar falsos ceros en intentos históricos.
  3. **Separar omisiones de distractores reales:** reportar `unansweredCount` aparte de `topDistractor` (`{ optionId, text, count }`) para distinguir «no respondió» de «cayó en la trampa X».
- **Alcance propuesto verificado:**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma.**
  - **Backend (`AssignmentsModule` o `StatsModule`, `@Roles(Role.teacher)`):**
    - `GET /api/v1/assignments/:id/item-analysis`: valida `organization_id` y que `activity.type` sea `fill_blank` o `exam` (`422 ITEM_ANALYSIS_UNSUPPORTED_TYPE` en otros tipos).
    - Agrega sobre los últimos intentos `graded` por estudiante y devuelve, por cada ítem y cada hueco: `promptPreview`, `correctCount`, `incorrectCount`, `unansweredCount`, `accuracyPercent` (`0–100`), `expectedOptionText`, `topDistractor` (`{ text, count } | null`) y ordenamiento por `accuracyPercent ASC`.
  - **Panel docente (`/asignaciones/[id]`, estética Kids `SPEC-15`):**
    - Bloque colapsable/destacado «Diagnóstico por pregunta» visible en asignaciones de `fill_blank` y `exam` con `>= 1` entrega calificada; resalta ítems `< 60 %` con doble codificación (icono + badge «Reforzar en clase» + color accesible) y barras de acierto limpias.
- **Guardrails y presupuesto (`$0/mes`):** exclusivo `Role.teacher`, nunca expone `answer_key` a estudiantes, sin PII de alumnos individuales en la vista agregada, consulta única acotada `< 500 ms` en Neon Free.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Alcance inicial:** ¿Limitar `FEAT-07` en v1 a asignaciones de `fill_blank` y `exam` (donde el dato es 100 % determinista), dejando un eventual análisis agregado de microjuegos para después? *(Recomendación: **Sí**, evita ruido con intentos de práctica repetidos en `/juegos`).*

---

### FEAT-08 — Reutilización de contenido entre microjuegos (cambio de mecánica vía borrador clonado)
- **Estado:** Implementada → [`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) (`Implementada`, Etapa 22, `ENG-260`–`ENG-266` en `Hecho`, Decisión 164; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H2 · **Impacto:** Muy alto · **Esfuerzo:** Bajo–Medio (Opción A) · **Coste infra:** \$0
- **Referentes:** Wordwall (*Switch Template*), Quizlet.
- **Dependencias:** Ninguna (aprovecha directamente `ActivityMediaService.prepareClonedGameMediaAssets()` y `GAME_ICON_CATALOG` de `SPEC-14`).
- **Problema que resuelve:** Crear 3 microjuegos distintos (`match`, `memory`, `timed_choice`) sobre el mismo tema (*Animals*, *Irregular Verbs*) obliga hoy a ingresar las mismas palabras, traducciones e imágenes 3 veces.
- **Veredicto de auditoría técnica (2 hallazgos críticos que corrigen el diseño de la Opción A):**
  1. **Bug latente de propiedad de imágenes R2 si se hace prellenado solo en frontend:** el borrador inicial proponía abrir `/actividades/nueva` prellenada con el contenido del juego origen. Al auditar `apps/api/src/activities/activities.service.ts` (`syncGameMediaAssets`, líneas 120–129), un `ActivityMediaAsset` vinculado a `sourceActivityId` (`linkedActivityId !== null && linkedActivityId !== newActivityId`) es **rechazado con `422 INVALID_MEDIA_REFERENCE`** al intentar guardar otra actividad! **Planteamiento correcto:** realizar la conversión en backend mediante un endpoint dedicado **`POST /api/v1/activities/:id/convert-mechanic`** (análogo a `duplicateActivity`), que transforma el JSON con un mapper puro de `packages/shared`, clona las imágenes en R2 usando `ActivityMediaService.prepareClonedGameMediaAssets()` (`CopyObjectCommand` + rollback automático), crea la nueva `Activity` en estado **`draft`** (con `version = 1`, `parent_id = null`, porque es un juego distinto, no una nueva versión del mismo) y redirige a `/actividades/[newId]` para revisión antes de publicar.
  2. **Matriz estricta de compatibilidad y reglas Zod entre mecánicas (`packages/shared/src/activities/game.ts`):** no todas las conversiones son simétricas ni sin pérdida; se deben fijar las reglas exactas:
     - **`order_words` queda excluida** de conversión automática (su estructura de oraciones tokenizadas no corresponde a pares vocabulario/concepto).
     - **`match` ↔ `memory`:** conversión **sin pérdida 1:1** (conserva texto, `icon` e `imageAssetId` de ambos lados del par; exige `>= 2` pares).
     - **`match` / `memory` → `timed_choice`:** conversión **enriquecida** donde cada par origina una pregunta (`prompt` del lado A, respuesta correcta del lado B) y 2–3 distractores se muestrean determinísticamente de otros pares del lado B. **Prerrequisito Zod:** deben existir al menos **2 (idealmente 3+) textos distintos** tras `trim().toLowerCase()` en el lado de respuesta para cumplir la validación de unicidad de `TimedChoiceQuestionSchema`; permitir elegir dirección (`A → B` o `B → A`).
     - **`timed_choice` → `match` / `memory`:** conversión **con pérdida controlada** (descarta distractores, conserva `prompt ↔ respuesta correcta`). **Trampa Zod detectada:** `TimedChoiceQuestion.prompt` admite hasta `5 000` caracteres, pero `MatchItem.text` y `MemoryCard.text` tienen tope de **`200` caracteres**! El mapper debe recortar limpiamente (con `warnings[]` visibles en el borrador) o bloquear si el recorte generara textos vacíos/duplicados.
     - **`match` / `memory` ↔ `drag_drop`:** de `drag_drop` a `match`/`memory` solo es limpio si los targets no se repiten excesivamente (o se deduplica/advierte); de `match`/`memory` a `drag_drop` agrupar targets con el mismo texto y advertir si resultan `> 6` zonas de destino (ergonomía táctil en `360 px`).
- **Alcance propuesto verificado (Opción A recomendada; Opción B `VocabularySet` diferida):**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma.**
  - **Paquete compartido (`packages/shared`):** módulo puro `convertGameMechanic(sourceConfig, sourceAnswerKey, options)` con pruebas unitarias exhaustivas para cada par válido/inválido, devolviendo `{ config, answerKey, warnings: string[] }`, validado inmediatamente contra `GameConfigSchema` y `GameAnswerKeySchema`.
  - **Backend (`ActivitiesModule`):** `POST /api/v1/activities/:id/convert-mechanic` (`@Roles(Role.teacher)`) con `{ targetMechanic, title?, direction?: 'forward' | 'reverse', distractorsPerQuestion?: 2 | 3 | 4 }`. Valida `type === game`, tenant, compatibilidad de mecánica (`422 GAME_CONVERSION_INCOMPATIBLE`), clona imágenes R2 en lote (`CopyObjectCommand`, máx. `ACTIVITY_IMAGE_MAX_PER_ACTIVITY = 50`) y crea un borrador `draft` independiente (heredando `level`, `unit_id` si existe `FEAT-02` e `instructions` sugeridas para la nueva mecánica).
  - **Panel docente (estética Kids `SPEC-15`):**
    - Acción **«Crear otro juego con este contenido»** en el menú de acciones de `/actividades` y dentro de `/actividades/[id]` (solo para `type === game` y mecánicas compatibles).
    - Modal breve: selector de mecánica destino (con explicación clara de qué se conserva y qué se ajusta), título sugerido, selector de dirección cuando destino sea `timed_choice` o `drag_drop`. Al confirmar, abre `/actividades/[newId]` mostrando un banner informativo con los `warnings[]` (ej. *"Revisa los distractores generados automáticamente antes de publicar"*).
- **Guardrails y presupuesto (`$0/mes`):**
  - Cero tablas nuevas, cero llamadas a IA en runtime (generación de distractores 100 % determinista desde el mismo set), clonado R2 atómico con `cleanupKeys` en caso de fallo de transacción, sin afectar intentos ni estadísticas del juego origen.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Opción A vs Opción B (`VocabularySet`):** ¿Implementar primero **Opción A** (`convert-mechanic` sin migraciones) y evaluar `VocabularySet` solo si la profesora llega a mantener > 50 sets sincronizados? *(Recomendación: **Sí**, entrega ~80 % del valor Wordwall con menos de la mitad del esfuerzo).*
  2. **Alcance de pares soportados en v1:** ¿Soportar las 4 mecánicas compatibles (`match`, `memory`, `timed_choice`, `drag_drop`, excluyendo `order_words`) o comenzar con el triángulo de máximo valor pedagógico (`match` ↔ `memory` ↔ `timed_choice`)? *(Recomendación: incluir las 4 con advertencias claras en `drag_drop`, ya que el mapper puro es ligero y muy testeable).*

---

### FEAT-09 — Apoyo multimedia (imagen + audio docente) en actividades no-juego (`09a`) y tipo `listening` dedicado (`09b`)
- **Estado:** Implementada → `09a` en [`SPEC-22`](../specs/SPEC-22-apoyo-multimedia-actividades-y-calendario.md) (`ENG-270`–`ENG-276`, Decisión 165) y `09b` en [`SPEC-23`](../specs/SPEC-23-actividad-listening.md) (`ENG-280`–`ENG-285`, Decisión 166); pendiente validación manual Safari iOS y Android Chrome para `Verificada` · **Horizonte:** H2 · **Impacto:** Muy alto · **Esfuerzo:** Medio (`09a`) / Medio–Alto (`09b`) · **Coste infra:** \$0
- **Referentes:** Ellii, Cambridge One, Seesaw.
- **Dependencias:** Se beneficia directamente de la cola serial compartida de `ffmpeg` y el patrón de reproductor accesible en portal alumno definidos en `FEAT-05`.
- **Problema que resuelve:** Upward English cubre lectura, escritura y habla (`fill_blank`, `open_question`, `speaking`, `exam`), pero falta el cuarto pilar del MCER: **Listening** (escuchar un audio grabado o subido por la profesora y responder). Además, en `SPEC-14` las imágenes propias R2 se habilitaron solo para `game`, quedando pendientes en los otros 4 tipos.
- **Veredicto de auditoría técnica (4 hallazgos clave que estructuran correctamente esta iniciativa):**
  1. **Dividir explícitamente en `FEAT-09a` (apoyo multimedia en los 4 tipos existentes) y `FEAT-09b` (sexto `ActivityType.listening`):** según `CONTEXT §16` y Decisión 66, introducir un sexto valor en `ActivityType` exige nueva decisión formal en §14, nueva tabla 1:1 `ListeningDetail`, nuevo scorer y tocar todos los `switch` exhaustivos en `ActivitiesService`, `ScoringService`, `ReviewsService`, `StatsService`, `ActivityRenderer`, `ActivityEditor`, filtros y estadísticas. En cambio, **`FEAT-09a` entrega Listening pedagógico real hoy mismo** sobre los 4 tipos ya probados (dictado/completar huecos por audio en `fill_blank`, comprensión abierta de un audio en `open_question`, modelo de pronunciación grabado por la profe en `speaking`, y exámenes con sección de escucha en `exam`) **sin romper la Decisión 66**. Luego `FEAT-09b` añade `ActivityType.listening` con opción múltiple / Verdadero-Falso si la profesora necesita autocalificación tipo Cambridge sin huecos.
  2. **Optimización clave para Render Free 512 MB (bypass `ffmpeg` para MP3/M4A subidos):** en `SPEC-07` todo audio del alumno se transcodifica porque el navegador graba WebM/OGG. En `FEAT-09`, la profesora podrá **grabar en navegador** (WebM/OGG → requiere pasar por la cola serial `ffmpeg` a MP4/AAC para funcionar en Safari/iOS) **O subir un archivo `.mp3` / `.m4a`** ya listo (pistas de libros/material propio). Como `audio/mpeg` (MP3) y `audio/mp4` (AAC) son reproducibles nativamente en todos los navegadores modernos (Chrome, Safari iOS/macOS, Firefox, Edge), tras validar con `ffprobe` (`2..180 s`, `<= 5 MiB`, codec `mp3` o `aac`), **se salta `ffmpeg` completamente**, ahorrando CPU y RAM en Render Free!
  3. **Convivencia con `SpeakingDetail.example_url` y clonado al versionar (`duplicateActivity`):**
     - `SpeakingDetail` ya tiene `example_url` (URL externa HTTPS). Al añadir `audioAssetId` gestionado en R2, mantener `example_url` como legacy/retrocompatible (priorizando `audioAssetId` si existe; en el editor ofrecer «Grabar o subir audio» en R2 como flujo principal).
     - `ActivityMediaAsset` hoy solo tiene columnas de imagen (`width`, `height`) y `ActivitiesService.duplicateActivity()` solo clona imágenes de `game`. Al extender multimedia a los 4 tipos, **es obligatorio** extender `prepareClonedGameMediaAssets` → `prepareClonedActivityMediaAssets` para clonar tanto imágenes como audios docentes vía `CopyObjectCommand` al crear nuevas versiones (`v1` → `v2`), evitando borrar archivos usados por intentos antiguos!
  4. **Expiración de URLs prefirmadas en exámenes largos + colisión con TTS Kids:**
     - Usar TTL de lectura de **`3600 s` (1 hora)** (como `ActivityMediaService`) + soporte de refresco si un examen supera 1 hora, y mantener `NetworkOnly` en Service Worker con mensaje claro y botón «Reintentar» si cae la red.
     - Reproductor reutilizable `ActivityAudioPlayer` (`>= 48 px`, teclado completo, selector nativo `playbackRate` **`0.8×` / `1.0×`** con `preservesPitch = true` — cero dependencias npm) que cancela `window.speechSynthesis` al reproducirse para no superponerse con el TTS de consignas Kids.
- **Alcance propuesto verificado:**
  - **Fase `FEAT-09a` (Recomendada primero — Apoyo multimedia en `fill_blank`, `open_question`, `speaking` y `exam`):**
    - **Datos:** nueva tabla `ActivityAudioAsset` (o extensión tipada de `ActivityMediaAsset` con discriminador `kind: image | audio`, `converted_key?`, `duration_seconds?`, `transcode_attempts`, `transcode_failed_at?`). En esquemas Zod de `packages/shared`, campos opcionales `media?: { imageAssetId?, imageUrl?, audioAssetId?, audioUrl? }` a nivel de actividad (enunciado general) y opcionalmente por ítem en `fill_blank`, `open_question` y `exam` (tope: máx. 10 imágenes y máx. 5 audios por actividad; cada audio `<= 5 MiB` y `2..180 s`).
    - **Backend:** endpoints docentes `POST /api/v1/media/activity-audio/upload-url` y `POST /api/v1/media/activity-audio/:id/confirm` (`ffprobe` + bypass `ffmpeg` si ya es MP3/M4A válido + cola serial compartida `ffmpeg` si es WebM/OGG), hidratación de URLs prefirmadas `3600 s` en lectura docente y al iniciar/reanudar un `Attempt` (sin exponer claves R2 ni `answer_key`), clonado en `duplicateActivity` y limpieza nocturna de huérfanos en `MaintenanceService`.
    - **Frontend (Docente + Alumno):** reutilizar `GameVisualPicker` (sin iconos, modo imagen R2) + nuevo `TeacherAudioPicker` (grabar micrófono o subir `.mp3`/`.m4a`) en `FillBlankExamEditor` y `OpenQuestionSpeakingEditor`; en `ActivityRenderer`, mostrar imagen responsiva (sin recortes agresivos, `alt` opcional o descriptivo accesible) y `ActivityAudioPlayer` (`0.8×` / `1.0×`).
  - **Fase `FEAT-09b` (Posterior, tras validar `09a` — Sexto tipo `ActivityType.listening`):**
    - Nueva decisión en `CONTEXT §14` ampliando la Decisión 66, tabla `ListeningDetail` (`config` con `audioAssetId`, modo `maxPlays?: number | null`, `questions[]` de opción múltiple o Verdadero/Falso, y `answer_key` separado), scorer determinista en `ScoringService` y nuevo editor/renderizador.
- **Guardrails y presupuesto (`$0/mes`):**
  - `CSP` (`apps/web/src/lib/csp.ts`) ya cubre `img-src` y `media-src` para `https://*.r2.cloudflarestorage.com` sin abrir nuevos orígenes.
  - Cola serial única `ffmpeg` (`1` tarea a la vez en Render 512 MB), validación `HeadObject` + `ffprobe` real, tope `5 MiB` / `180 s` por audio (cuota R2 Free de 10 GB da margen para miles de audios), `data-testid` `kebab-case` y WCAG 2.2 AA.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Enfoque en dos pasos (`09a` → `09b`):** ¿Ejecutar primero `FEAT-09a` (audio + imagen en los 4 tipos existentes, sin tocar `ActivityType`) y dejar `FEAT-09b` (`ActivityType.listening` con opción múltiple / V-F) como paso posterior? *(Recomendación: **Sí**, desbloquea Listening en las 4 mecánicas existentes con mucho menor riesgo y valida el uso real con la profesora).*
  2. **Granularidad multimedia en `09a`:** ¿Permitir imagen/audio solo en la cabecera de la actividad (más simple), o también por ítem en `fill_blank`, `open_question` y `exam`? *(Recomendación: cabecera en los 4 tipos + imagen/audio opcional por ítem en `fill_blank` y `exam`, con tope máx. 5 audios y 10 imágenes por actividad).*
  3. **Límite opcional de reproducciones:** ¿En `09a` el audio se puede escuchar ilimitadamente (ideal para práctica A1–B2), dejando un eventual `maxPlays` solo para `exam` o `09b`? *(Recomendación: **Ilimitado en `09a`** para evitar ansiedad en niños de 7–14 años).*

---

### FEAT-10 — Calendario / Agenda de entregas y clonado atómico de asignaciones en lote
- **Estado:** Implementada → [`SPEC-22`](../specs/SPEC-22-apoyo-multimedia-actividades-y-calendario.md) (`Implementada`, Etapa 23, `ENG-270`–`ENG-276` en `Hecho`, Decisión 165; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H2 · **Impacto:** Medio–Alto · **Esfuerzo:** Medio · **Coste infra:** \$0
- **Referentes:** Google Classroom (*Calendar* + *Reuse*), Canvas (*Calendar*).
- **Dependencias:** Ninguna (0 migraciones Prisma; reutiliza los advisory locks de `AssignmentsService` de `SPEC-04`).
- **Problema que resuelve:** Sin vista de calendario es difícil detectar semanas sobrecargadas de tareas para un grupo. Y al abrir un nuevo grupo del mismo nivel, re-asignar 15 actividades una por una es tedioso.
- **Veredicto de auditoría técnica:**
  1. **Atomicidad y prevención de deadlocks en clonado en lote (Decisión 99):** el endpoint `POST /api/v1/assignments/clone-batch` (tope 25 asignaciones por lote) debe replicar exactamente el patrón de [assignments.service.ts](../apps/api/src/assignments/assignments.service.ts#L165-L185): ordenar `activityIds` determinísticamente antes de tomar `pg_advisory_xact_lock('assign:org:act:targetGroup')`, validar que el grupo destino no esté archivado, que todas las actividades sigan `published` y `type !== game`, que ninguna fecha calculada quede vencida (`due_at > now` y `opens_at < due_at`), y abortar toda la transacción (`409 ASSIGNMENT_DUPLICATE_ACTIVE` con detalle de conflictos) si cualquiera choca — **cero éxito parcial**.
  2. **Presupuesto de bundle (`<= 3 MB` gzip en Workers Free):** prohibido instalar librerías pesadas (`fullcalendar`, `react-big-calendar`). Implementar cuadrícula mensual/semanal ligera propia con CSS Grid e `Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota' })`.
  3. **Ergonomía de `StudentNav` en `360 px`:** NO añadir una 7.ª entrada a la barra de navegación del alumno (ya llega a 6 con `SPEC-16`). La mini-agenda «Esta semana» vive integrada como bloque compacto dentro de `/inicio`, manteniendo `<= 2` clics hasta la actividad.
- **Alcance propuesto verificado:**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma.**
  - **Backend (`AssignmentsModule`):**
    - Extender `GET /api/v1/assignments` con filtro de solape de ventana `from`/`to` (`opens_at <= to AND due_at >= from`) y vista compacta para poblar el mes sin paginar por páginas de 20.
    - `POST /api/v1/assignments/clone-batch` con `{ sourceAssignmentIds, targetGroupId, anchorOpensAt }` (desplaza cada asignación conservando su intervalo relativo respecto a la primera seleccionada y su duración `due_at - opens_at`, con vista previa previa en UI).
  - **Panel docente (`/asignaciones`, estética Kids `SPEC-15`):** conmutador `Lista | Calendario` (mensual/semanal con pills por grupo y estado, clicables a `/asignaciones/[id]`) y acción «Clonar asignaciones a otro grupo» con paso de vista previa de fechas y conflictos antes de confirmar.
  - **Portal estudiante (`/inicio`):** bloque ligero «Esta semana» (solo lectura, con fechas en zona `America/Bogota` y acceso directo a la misión en 1 clic).
- **Guardrails y presupuesto (`$0/mes`):** estricta atomicidad Decisión 99, sin librerías de calendario pesadas, `data-testid` `teacher-calendar-*`, WCAG 2.2 AA (navegación por teclado en celdas del calendario).
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Calendario del estudiante:** ¿Bloque compacto «Esta semana» de solo lectura dentro de `/inicio` (sin ruta extra ni nuevo botón en `StudentNav`)? *(Recomendación: **Sí**, mantiene simpleza y objetivos `>= 48 px` en `360 px`).*

---

### FEAT-11 — Práctica inteligente ("Repasa tus errores") y meta semanal suave
- **Estado:** Implementada → [`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) (`Implementada`, Etapa 22, `ENG-260`–`ENG-266` en `Hecho`, Decisión 164; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H2 · **Impacto:** Medio–Alto · **Esfuerzo:** Bajo–Medio · **Coste infra:** \$0
- **Referentes:** Khan Academy (*Bonus / Try again*), Duolingo for Schools.
- **Dependencias:** Ninguna (0 migraciones Prisma; reutiliza `GameRenderer` en modo simulación local y `CorrectionFeedback` de `SPEC-12`).
- **Problema que resuelve:** Al equivocarse en 2 de 8 tarjetas de un microjuego, el alumno hoy debe repetir todo el juego completo para repasar justo esas 2 palabras. Y en `/progreso`, algunos niños se motivan mejor con una meta semanal corta y alcanzable.
- **Veredicto de auditoría técnica:**
  1. **Mínimos Zod y caso de 1 solo error en `match` / `drag_drop`:** en `order_words` y `timed_choice`, una mini-ronda de 1 solo ítem fallado es válida; en `match` y `drag_drop` se necesitan `>= 2` ítems para emparejar/colocar. Si el alumno falló solo 1 par, la mini-ronda local debe incluir automáticamente 1–2 ítems acertados como «refuerzo» (etiquetados discretamente) para mantener la mecánica jugable. En `memory` (donde toda partida termina emparejando todo), excluir o activar solo cuando hubo `>= 2` pares con `>= 3` intentos errados.
  2. **Aislamiento total respecto a notas, ranking y `answer_key`:** la mini-ronda «Repasar solo las que fallé» se ejecuta **100 % en memoria cliente** (modo práctica local sobre `GameRenderer`, sin `POST /attempts`, sin escribir `Attempt` ni `ProgressEvent` ni alterar el ranking de juegos de la Decisión 137), construida exclusivamente desde `CompletionView.correction` del microjuego ya finalizado (nunca expone `answer_key` en actividades asignadas).
  3. **Meta semanal suave sin ansiedad ni castigo:** parámetro `weekly_goal_actions` (por defecto `2`, rango `1..7`) en el JSON de configuración de `FeatureFlag` de la organización (**0 tablas nuevas**). Mide los `ProgressEvent` (`attempt_completed` + `audio_submitted`) de la semana ISO actual en `America/Bogota`; **no rompe la racha semanal perdonable** (Decisión 34 §9 sigue requiriendo solo 1 actividad/semana).
- **Alcance propuesto verificado:**
  - **Datos y migración:** **0 tablas nuevas y 0 migraciones Prisma** (reutiliza `FeatureFlag.config`).
  - **Backend (`ProgressModule` + `FeatureFlagsModule`):** añadir `weeklyGoal: { target, completedThisWeek, achieved }` en `GET /api/v1/me/progress` y permitir a la profesora ajustar `weekly_goal_actions` (`1..7`) en configuración.
  - **Portal estudiante (`/juegos` y `/progreso`, Kids y Teens):**
    - Botón «Repasar solo las que fallé (N)» en el recibo final de `match`, `order_words`, `drag_drop` y `timed_choice` cuando hubo errores, con banner claro *«Ronda de repaso — no cambia tus estrellas»* y celebración positiva al completar.
    - Tarjeta motivacional suave en `/progreso`: barra de progreso visual («Tu meta de esta semana: 1 de 2 misiones o juegos») con mensaje alentador, sin alertas rojas ni penalizaciones.
- **Guardrails y presupuesto (`$0/mes`):** cero impacto en scoring servidor o ranking privado, `prefers-reduced-motion` y WCAG 2.2 AA.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Configuración de la meta semanal:** ¿Valor por defecto `2` acciones/semana, editable por la profesora a nivel de organización (`1..7`)? *(Recomendación: **Sí**, simple y sin crear tablas extra).*

---

### FEAT-12 — Toolkit de clase en vivo para la profesora
- **Estado:** Implementada → [`SPEC-21`](../specs/SPEC-21-productividad-microjuegos-repaso-y-toolkit.md) (`Implementada`, Etapa 22, `ENG-260`–`ENG-266` en `Hecho`, Decisión 164; pendiente validación manual en dispositivos reales para `Verificada`) · **Horizonte:** H2 · **Impacto:** Medio–Alto · **Esfuerzo:** Muy bajo · **Coste infra:** \$0
- **Referentes:** ClassDojo *Toolkit*.
- **Dependencias:** Ninguna (100 % frontend; encaja como pestaña «Herramientas» en `/grupos/[id]` de `FEAT-04`).
- **Problema que resuelve:** Durante la clase presencial o virtual (Zoom/Meet), la profesora abre herramientas externas para elegir al azar quién participa, armar parejas o proyectar un cronómetro.
- **Veredicto de auditoría técnica:**
  1. **Cero PII en `localStorage`:** el estado de «quién ya participó», «ausentes hoy» y la consigna proyectable debe vivir **solo en memoria React** (nunca persistir listas de nombres de menores en `localStorage`).
  2. **Modo clase real (ausencias + proyección + `reduced-motion`):** añadir checkboxes rápidos «Presentes hoy» para no sortear a alumnos ausentes; ofrecer vista limpia de alto contraste (`>= 7:1`) con opción de pantalla completa para compartir en Zoom/proyector; reutilizar `apps/web/src/lib/sound.ts` (Web Audio API nativo con botón silencio) y omitir animación de giro si `prefers-reduced-motion: reduce`.
- **Alcance propuesto verificado:**
  - **Datos y backend:** **0 tablas, 0 migraciones, 0 endpoints nuevos, 0 WebSockets.** Consume la lista ya cargada de `GET /groups/:id/members`.
  - **Panel docente (`/grupos/[id]?tab=herramientas`, estética Kids `SPEC-15`):**
    1. **Selector aleatorio de estudiante** (modo «Sin repetir hasta pasar todos» + filtro de presentes hoy + botón «Reiniciar ronda»).
    2. **Generador de parejas / equipos** (tamaño 2, 3 o 4, maneja impares repartiendo sobrantes limpiamente, botón «Mezclar de nuevo»).
    3. **Temporizador visual grande** (presets `1m`, `2m`, `5m`, `10m` + personalizado hasta `60m`, pausa/reinicio, aviso sonoro opcional con `sound.ts`).
    4. **Consigna proyectable** (texto grande de alto contraste para proyectar o compartir pantalla, con cierre rápido por `Esc`).
- **Guardrails y presupuesto (`$0/mes`):** 0 dependencias npm nuevas, cero impacto en Worker bundle, WCAG 2.2 AA completo.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Punto de acceso:** ¿Vivir en la pestaña «Herramientas» de `/grupos/[id]` más un acceso rápido opcional desde `/inicio` eligiendo el grupo? *(Recomendación: **Sí**, en `/grupos/[id]?tab=herramientas` como casa principal y botón rápido en el hero/tarjetas de grupos de `/inicio`).*

---

### FEAT-13 — Resumen semanal opcional por correo a acudientes (*Guardian Summaries*)
- **Estado:** Implementada → [`SPEC-25`](../specs/SPEC-25-resumenes-semanales-a-acudientes.md) (`Implementada`, Etapa 26, `ENG-300`–`ENG-305` en `Hecho`, Decisión 168; pendiente validación manual en correo real para `Verificada`) · **Horizonte:** H3 (Fase 2) · **Impacto:** Alto · **Esfuerzo:** Medio · **Coste infra:** \$0 *(con cuota blindada Resend Free)*
- **Referentes:** Google Classroom (*Guardian Summaries*).
- **Dependencias:** Ninguna obligatoria (reutiliza `MailService` con Resend + `ScheduledJobRun` de `MaintenanceService`).
- **Problema que resuelve:** Los padres de niños de 7–14 años quieren saber si sus hijos cumplieron sus tareas de inglés sin necesidad de tener usuario propio ni escribirle por WhatsApp a la profesora cada semana.
- **Veredicto de auditoría técnica (3 blindajes obligatorios antes de implementar):**
  1. **Separar correo del acudiente vs. `guardian_contact` (WhatsApp/teléfono) + opt-in explícito:** hoy `Student.guardian_contact` guarda frecuentemente un número de teléfono. Añadir campos opcionales `guardian_email: String?`, `guardian_summary_enabled: Boolean @default(false)` y `guardian_summary_unsubscribed_at: DateTime?` en `Student` (solo editables por la profesora, sin crear entidad `Guardian` ni consentimiento legal, respetando Decisión 34 §1–§2) + `FeatureFlag` `guardian_summaries` (`enabled: false` por defecto).
  2. **Protección estricta de cuota Resend Free (100 correos/día, 3 000/mes):** con 30 alumnos son ~30 correos/semana (~120/mes, sin problema), pero al crecer a 100 alumnos disparar 100 correos juntos el mismo día saturaría el límite diario dejando sin correo a recuperaciones de contraseña o aprobaciones! **Mitigación obligatoria:** tope diario configurable (ej. máx. **50–60 resúmenes/día**, reservando cuota para correos transaccionales), envío escalonado por lote/día si hay `> 50` suscritos, **omitir envío si no hubo ni tareas completadas ni vencimientos próximos** en la semana, y clave de idempotencia `guardian-summary:<orgId>:<studentId>:<isoWeek>` registrada en BD/Resend para impedir duplicados tras reinicios de Render.
  3. **Privacidad de menores y baja en 1 clic (*Unsubscribe*):** por coherencia con la Decisión 34 §5 (correos sin notas numéricas ni feedback textual), enviar solo **resumen de cumplimiento y constancia** (nombre de pila del alumno, misiones entregadas en la semana, misiones pendientes próximas a vencer y estado de racha semanal — **sin notas numéricas ni comparaciones**). Incluir enlace firmado HMAC de baja inmediata en 1 clic (sin requerir login) que marca `guardian_summary_enabled = false` y `guardian_summary_unsubscribed_at = now()`, protegiendo la reputación del dominio `upwardenglish.app` en Resend.
- **Alcance propuesto verificado:**
  - **Datos y migración (Prisma):** 3 columnas opcionales en `Student` (`guardian_email`, `guardian_summary_enabled`, `guardian_summary_unsubscribed_at`), `FeatureFlag` `guardian_summaries` (`enabled = false`), y tabla ligera de registro de envío semanal (o `ScheduledJobRun` por semana + registro por estudiante para idempotencia parcial si se escalona en 2 días).
  - **Backend (`MaintenanceService` + `MailService` + `StudentsModule`):** cron semanal (p. ej. viernes `17:00 America/Bogota` con continuación sábado si supera el tope diario), plantilla HTML/texto limpia en `apps/api/src/mail/templates.ts` (reutilizando `email-layout.ts` y Mailpit en local), endpoint público firmado `GET/POST /api/v1/public/guardian-summaries/unsubscribe?token=...` con respuesta clara y sin enumeración.
  - **Panel docente (`/alumnos/[id]` y configuración):** campo `Correo del acudiente` + switch «Enviar resumen semanal por correo» (mostrando si el acudiente se dio de baja), más interruptor global de la organización.
- **Guardrails y presupuesto (`$0/mes`):** cero entidad `Guardian`/`ConsentRecord`, cero PII en logs/Sentry, cero notas numéricas en correo, cuota Resend Free protegida con tope diario, Mailpit verificado en local.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Contenido del correo:** ¿Incluir solo cumplimiento (entregadas, pendientes próximas y racha semanal) **sin notas numéricas** para respetar el principio de privacidad de la Decisión 34 §5? *(Recomendación: **Sí**, sin notas numéricas en correo).*
  2. **Día y hora de envío:** ¿Viernes a las `17:00 America/Bogota` (para que la familia acompañe pendientes del fin de semana)? *(Recomendación: **Sí**).*

---

### FEAT-14 — Portafolio longitudinal de Speaking y mapa de dominio por 6 habilidades (`skill_tags`)
- **Estado:** Implementada → [`SPEC-24`](../specs/SPEC-24-mapa-de-habilidades-y-portafolio-de-voz.md) (`Implementada`, Etapa 25, `ENG-290`–`ENG-295` en `Hecho`, Decisión 167; pendiente validación manual Safari iOS y Android Chrome para `Verificada`) · **Horizonte:** H3 (Fase 2) · **Impacto:** Alto · **Esfuerzo:** Medio–Alto · **Coste infra:** \$0
- **Referentes:** Seesaw (*Portfolios*), Khan Academy (*Mastery*), Cambridge One.
- **Dependencias:** Aprovecha el reproductor accesible para alumnos y patrón anti-IDOR de `FEAT-05` (y `FEAT-09a` si se etiquetan actividades de Listening).
- **Problema que resuelve:** Al cabo de 6 meses de clases, es valiosísimo demostrarle a la familia y al propio niño cuánto mejoró su pronunciación y qué habilidades del inglés domina mejor.
- **Veredicto de auditoría técnica:**
  1. **Dividir internamente en dos pilares desacoplados (`14a` y `14b`):**
     - **`14a` — Mapa de dominio por habilidades (`skill_tags`):** enum `SkillTag` (`listening | speaking | reading | writing | vocabulary | grammar`) como arreglo `skill_tags SkillTag[] @default([])` en `Activity` (retrocompatible; si una actividad `speaking` no tiene tags explícitos, puede inferir `speaking` en lectura). En `/estadisticas/estudiantes/[id]` usar barras comparativas limpias con promedio `0,0–5,0` + conteo de actividades evaluadas (más accesible bajo WCAG 2.2 AA que un gráfico de radar complejo).
     - **`14b` — Portafolio longitudinal de Speaking:** columnas en `MediaAsset`: `is_portfolio_highlight: Boolean @default(false)`, `portfolio_pinned_at: DateTime?`, `portfolio_note: String?` (`<= 300` chars). Tope estricto y atómico: **máximo 5 audios destacados por estudiante** (`~5 MB/alumno` en AAC 64 kbps → `~500 MB` para 100 alumnos = apenas 5 % de los 10 GB gratuitos de R2 Free!).
  2. **Blindaje crítico en `MaintenanceService` y `DELETE /students/:id`:**
     - La purga nocturna por `retention_until` DEBE filtrar **`is_portfolio_highlight: false`** (con prueba de regresión obligatoria en PostgreSQL real para garantizar que nunca se borre una muestra destacada).
     - En `DELETE /students/:id`, la cascada atómica **SÍ debe eliminar físicamente en R2** los audios de portafolio del alumno eliminado (privacidad de menores, cero huérfanos).
     - Si la profesora desmarca un audio cuyo `retention_until` ya expiró, advertir en diálogo de confirmación que el audio se eliminará en 7 días (fijando `retention_until = now + 7d`) en lugar de perderlo al instante por un clic accidental.
- **Alcance propuesto verificado:**
  - **Datos y migración (Prisma + `packages/shared`):** enum `SkillTag`, columna `Activity.skill_tags`, columnas de portafolio en `MediaAsset` + índice `(organization_id, student_id, is_portfolio_highlight)`.
  - **Backend (`ActivitiesModule`, `ReviewsModule`, `StatsModule`, `StudentsModule`):**
    - Multi-selector opcional `skillTags` (máx. 3 por actividad) en creación/edición de `Activity` (heredado al duplicar).
    - Extensión de `GET /api/v1/stats/students/:id` con `skillMastery[]` (promedio y cantidad de intentos calificados asignados por habilidad, excluyendo `game` por Decisión 137).
    - `PATCH /api/v1/reviews/media/:mediaId/portfolio` (`@Roles(Role.teacher)`, `{ highlighted: boolean, note?: string }`, validando atómicamente tope de 5 por alumno con `409 PORTFOLIO_LIMIT_REACHED`), `GET /api/v1/students/:id/portfolio` (`@Roles(Role.teacher)`) y (si se habilita al alumno) `GET /api/v1/me/portfolio` + URL prefirmada anti-IDOR por `student_id`.
  - **Panel docente y portal estudiante:**
    - Selector de etiquetas de habilidad en `ActivityMetadataSection`, botón «Guardar en portafolio de voz» en `/revision` y línea de tiempo comparativa (fecha + nivel + nota docente + reproductor) + bloque «Dominio por habilidades» en `/estadisticas/estudiantes/[id]`.
    - Opcional en `/progreso` del estudiante: sección «Mi portafolio de voz» para escuchar cómo hablaba hace meses vs. hoy (reutilizando el reproductor accesible de `FEAT-05`).
- **Guardrails y presupuesto (`$0/mes`):** tope de 5 audios por alumno (protege R2 Free), exclusión verificada en `MaintenanceService`, borrado físico en `DELETE /students/:id`, anti-IDOR por `student_id`, `NetworkOnly` en Service Worker y WCAG 2.2 AA.
- **Decisiones abiertas antes de especificar (con recomendación):**
  1. **Visibilidad para el estudiante:** ¿Mostrar «Mi portafolio de voz» también al alumno en `/progreso` desde el día 1 (altísimo valor motivacional para Kids/Teens)? *(Recomendación: **Sí**, aprovechando el reproductor seguro ya construido en `FEAT-05`).*
  2. **Tope por estudiante:** ¿Máximo **5 audios destacados** por alumno (suficiente para 1 muestra por bimestre/nivel)? *(Recomendación: **Sí**, 5 audios = ~5 MB/alumno en R2 Free).*

---

## 4. Ruta maestra SDD de implementación integral (todas las iniciativas `FEAT-02`–`FEAT-14`)

El plan maestro de ejecución y evaluación de las **5 Olas / 9 Specs** (`SPEC-17` a `SPEC-25`, `ENG-220`–`ENG-305`) se ejecutó completamente y se conserva en el historial de Git. Resumen de las **5 Olas / 9 Specs** (`SPEC-17` a `SPEC-25`):

| Ola | Etapa | Spec SDD | Fichas incluidas | Tareas reservadas | Migración Prisma | Valor principal que desbloquea |
| :---: | :---: | :---: | :--- | :---: | :---: | :--- |
| — | **17 (código cerrado)** | [`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) | `FEAT-01` | `ENG-210`–`216` | Aplicada | Avisos unidireccionales con enlaces, imágenes, PDFs y lecturas (`Implementada`, pendiente validación manual). |
| **Ola 1** | **18** | `SPEC-17` | **`FEAT-03`** + **`FEAT-04`** | `ENG-220`–`225` | **No (0 tablas)** | **Aula de grupo por pestañas + Sábana de calificaciones + Exportar CSV (`es-CO`).** |
| **Ola 1** | **19** | `SPEC-18` | **`FEAT-02`** | `ENG-230`–`236` | Sí (`Unit` + `Activity.unit_id`) | **Unidades / Temas curriculares** en catálogo, asignaciones, sábana `FEAT-03`, `/juegos` y `/inicio` (`<= 2` clics). |
| **Ola 2** | **20** | `SPEC-19` | **`FEAT-05`** | `ENG-240`–`246` | Sí (`ReviewAudioAsset`) | **Feedback por nota de voz docente** + cola serial `ffmpeg` compartida + reproductor accesible alumno. |
| **Ola 2** | **21** | `SPEC-20` | **`FEAT-06`** + **`FEAT-07`** | `ENG-250`–`256` | Sí (`FeedbackSnippet` + rúbrica JSON) | **Revisión *SpeedGrader*, frases rápidas, rúbrica clicable y diagnóstico de preguntas más falladas.** |
| **Ola 3** | **22** | `SPEC-21` | **`FEAT-08` (Op. A)** + **`FEAT-11`** + **`FEAT-12`** | `ENG-260`–`266` | **No (0 tablas)** | **Conversión entre microjuegos + «Repasa tus errores» + meta semanal suave + Toolkit de clase en vivo.** |
| **Ola 4** | **23** | `SPEC-22` | **`FEAT-09a`** + **`FEAT-10`** | `ENG-270`–`276` | Sí (`ActivityAudioAsset`) | **Imagen + audio docente en los 4 tipos existentes (bypass `ffmpeg` MP3/M4A) + Calendario y clonado en lote.** |
| **Ola 4** | **24** | `SPEC-23` | **`FEAT-09b`** | `ENG-280`–`285` | Sí (`ListeningDetail` + enum) | **Sexto tipo `ActivityType.listening` dedicado** (opción múltiple y Verdadero/Falso autocalificables). |
| **Ola 5** | **25** | `SPEC-24` | **`FEAT-14`** (`14a` + `14b`) | `ENG-290`–`295` | Sí (`SkillTag` + portafolio `MediaAsset`) | **Mapa de dominio por 6 habilidades + Portafolio longitudinal de voz (máx. 5 audios/alumno).** |
| **Ola 5** | **26** | `SPEC-25` | **`FEAT-13`** | `ENG-300`–`305` | Sí (columnas opt-in en `Student`) | **Resúmenes semanales opcionales a acudientes** con baja en 1 clic y cuota diaria blindada en Resend Free. |

> [!TIP]
> **Por qué este orden es óptimo:**
> 1. **Ola 1** entrega el Aula tipo Classroom completo (`FEAT-03` + `FEAT-04` con **0 migraciones** primero, seguido de `FEAT-02` Unidades enchufándose sobre esa base).
> 2. **Ola 2** construye la infraestructura compartida de audio alumno (`FEAT-05` con cola serial única `ffmpeg` + reproductor anti-IDOR) y completa la suite docente de calificación (`FEAT-06` + `FEAT-07`).
> 3. **Ola 3** entrega 3 mejoras de productividad y práctica diaria con **0 migraciones Prisma** (`FEAT-08` + `FEAT-11` + `FEAT-12`).
> 4. **Ola 4** reutiliza el reproductor y la cola serial de Ola 2 para desbloquear *Listening* (`FEAT-09a` primero, luego `FEAT-09b` si se aprueba ampliar Decisión 66) junto con Calendario/clonado en lote (`FEAT-10`).
> 5. **Ola 5** capitaliza toda la historia acumulada en Portafolio/Habilidades (`FEAT-14`) y cierra con Resúmenes a acudientes (`FEAT-13`) protegiendo Resend Free.

---

## 5. Líneas rojas (qué NO incorporar de otros Classroom)

Mantener estas exclusiones evita complejidad innecesaria y protege la experiencia de niños de 7–14 años:

- **Sin leaderboard público para alumnos** (contradice `CONTEXT.md §3` y `§5.4`).
- **Sin rachas diarias punitivas ni sistemas de "vidas"** (se preserva la racha semanal perdonable).
- **Sin comentarios abiertos o chat libre entre estudiantes** (riesgo de moderación entre menores).
- **Sin modos sincrónicos en tiempo real con WebSockets** mientras la API opere en el piloto / Render Free 512 MB (`CONTEXT.md §2.4`).
- **Sin IA generativa en runtime** (protege costes, latencia y privacidad de menores; la IA se mantiene solo como herramienta offline de autoría y desarrollo).
- **Sin códigos complejos de activación de libros** (el acceso se mantiene con correo/contraseña o Google + aprobación docente).

---

## 6. Plantilla para agregar nuevas ideas

Copia este bloque al final de la sección 3 cuando surjan nuevas ideas con la profesora o en sesiones de producto:

```markdown
### FEAT-XX — Nombre corto de la funcionalidad
- **Estado:** `Idea` · **Horizonte:** H1 / H2 / H3 · **Referentes:** …
- **Problema que resuelve:** …
- **Alcance propuesto:**
  - **Panel docente:** …
  - **Portal estudiante (Kids y Teens):** …
  - **Backend / Datos:** …
- **Reutilización y guardrails:** …
- **Decisiones abiertas antes de especificar:**
  - …
```
