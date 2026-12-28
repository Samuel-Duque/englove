# SPEC-17 — Aula de grupo y sábana de calificaciones

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 18 — Aula de grupo y sábana de calificaciones |
| Tareas | ENG-220 a ENG-225 |
| Referencias | CONTEXT §2.4, §3, §5.1, §6, §8, §10, §13, §14 (decisiones 20, 24, 34, 58, 67, 73, 81, 88, 98, 109, 117, 133, 137, 141, 149, 150, 151, 157–160), §16–§17 · architecture §3.1–§3.3, §3.6, §3.8, §4.1–§4.3, §6.4–§6.5, §8.1–§8.5, §9.4, §10.2–§10.3, §13, §14.13 · SPEC-03, SPEC-04, SPEC-07, SPEC-08, SPEC-15, SPEC-16 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-25 |

## 1. Contexto y objetivo

Cuando la profesora gestiona varios grupos activos, el panel docente actual exige saltar entre cinco rutas transversales (`/grupos/[id]`, `/asignaciones`, `/anuncios`, `/revision` y `/estadisticas`) para conocer el panorama de un mismo grupo. Además, revisar quién entregó cada tarea y consolidar notas en una hoja de cálculo para boletines o reportes obliga hoy a abrir cada asignación o cada ficha de estudiante por separado.

Esta especificación materializa la **Decisión 160** (Ronda 27, 2026-12-25, [CONTEXT §14](../.agents/CONTEXT.md)) e implementa la primera entrega de la Ola 1 del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) (`FEAT-03` + `FEAT-04`): reorganiza `/grupos/[id]` como un **aula completa por pestañas** (`Alumnos`, `Tareas`, `Calificaciones` y `Avisos`) bajo el lenguaje visual Kids docente ([SPEC-15](./SPEC-15-diseno-visual-kids-panel-docente.md)) e incorpora una **sábana matricial de calificaciones por grupo con exportación CSV segura en servidor** compatible con Excel en español de Colombia. Todo se entrega con **cero tablas nuevas, cero migraciones Prisma y coste `\$0/mes`** (decisiones 149 y 150), respetando `<= 3 MB` gzip en Cloudflare Workers Free y `< 500 ms` en Neon Free.

## 2. Alcance

- **Incluye:**
  - Contratos Zod compartidos en `packages/shared/src/api/gradebook.ts` (estados de celda, consultas, respuesta matricial y utilidades puras de formateo/neutralización anti *CSV Injection*) (`ENG-220`).
  - Endpoint docente de solo lectura `GET /api/v1/stats/groups/:id/gradebook` en `StatsModule` con 3 consultas indexadas, regla canónica de solape de `GroupMembership` (decisión 151), último intento calificado, umbral `passing_score` de la organización, exclusión de `ActivityType.game` (decisión 137) y paginación horizontal (`ENG-221`).
  - Endpoint docente de exportación `GET /api/v1/stats/groups/:id/gradebook/export` en servidor (formato `excel_es` con `;` y coma decimal `4,5` por defecto, opción `csv_standard` con `,` y `.`, `UTF-8 BOM`, neutralización anti *CSV Injection*, `Cache-Control: no-store` y tope seguro `100 × 200`) (`ENG-222`).
  - Refactor de `/grupos/[id]` en un `tablist` WAI-ARIA accesible (`Alumnos` por defecto, `Tareas`, `Calificaciones` y `Avisos` enlazando `SPEC-16`) con carga perezosa por pestaña y sincronización `?tab=...` en URL, conservando todas las rutas globales intactas (`ENG-223`).
  - Interfaz de la sábana de calificaciones en `/grupos/[id]?tab=calificaciones` (`EditorialTable` con primera columna fija, doble codificación accesible, enlaces directos a `/revision`, filtros de ventana/trasladados/canceladas, descarga CSV y enlace rápido desde `/estadisticas`) (`ENG-224`).
  - Verificación integral (PostgreSQL 18 real, presupuesto `< 500 ms` con `100 × 50`, pruebas de *CSV Injection* y `es-CO`, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, `check-guardrails.mjs`, Worker `<= 3 MB` gzip y actualización de `planning/manual-profesora.md`) (`ENG-225`).
- **No incluye (y dónde se cubre):**
  - Filtro de la sábana por Unidad temática (`Unit`) ni agrupación de `Tareas` por Unidad: se añade en `SPEC-18` (`FEAT-02`).
  - Pestaña «Herramientas» (Toolkit de clase en vivo en `/grupos/[id]`): se activa en `SPEC-21` (`FEAT-12`).
  - Edición de calificaciones en línea dentro de la sábana: las calificaciones se emiten exclusivamente por scoring del servidor o en `/revision` manteniendo inmutabilidad (decisiones 24 y 109).
  - Librerías pesadas de planillas (`xlsx`, `exceljs`, `ag-grid`) o exportación a PDF: excluidas para preservar el límite `<= 3 MB` gzip en Cloudflare Workers Free.
  - Acceso para estudiantes o acudientes a la sábana o al CSV, WebSockets / tiempo real, o creación de una entidad `Guardian`: excluidos ([CONTEXT §2.4 y §3](../.agents/CONTEXT.md), decisiones 35, 36 y 160).

## 3. Requisitos funcionales

**RF-1 — Contratos compartidos de sábana de calificaciones y sanitizador anti CSV Injection.** ENG-220; decisiones 20, 24, 151, 160; architecture §5.1, §13.

- **Dado** el paquete compartido `packages/shared`
  **Cuando** se exportan los esquemas Zod y tipos en `packages/shared/src/api/gradebook.ts`
  **Entonces** existen `GradebookCellStatusSchema` (`graded`, `pending_review`, `in_progress`, `not_started_open`, `missing_overdue`, `abandoned`, `not_applicable`, `cancelled`), `GradebookExportFormatSchema` (`excel_es`, `csv_standard`), `GroupGradebookResponseSchema`, `sanitizeCsvCell(value)` y `formatCsvDecimal(value, format)` con tipado estricto sin `any`; `sanitizeCsvCell` antepone `'` cuando el texto (ignorando espacios iniciales) empieza por `=`, `+`, `-`, `@`, `\t` o `\r`, y escapa comillas dobles según RFC 4180.

**RF-2 — Consulta matricial de sábana por grupo con solape de membresías y sin N+1.** ENG-221; decisiones 73, 98, 137, 151, 160; architecture §4.3, §9.4.

- **Dado** una profesora (`Role.teacher`) y un grupo perteneciente a su organización
  **Cuando** invoca `GET /api/v1/stats/groups/:id/gradebook` sin parámetros de fecha
  **Entonces** el servidor aplica ventana por defecto de los últimos **90 días** (`America/Bogota`), ejecuta como máximo 3 consultas indexadas filtradas por `organization_id` (membresías de alumnos `approved`, asignaciones del grupo con `activity.type != game` y sus intentos), pagina horizontalmente hasta `columnLimit = 20` asignaciones ordenadas por `due_at DESC, id ASC` (o `ASC` si se solicita), y responde `200 GroupGradebookResponse` con `passingScore` leído de `games.config`, columnas, filas de alumnos y celdas tipadas.
- **Dado** un alumno que ingresó al grupo después de `due_at` o salió antes o en `opens_at` de una asignación (sin solape según Decisión 151)
  **Cuando** se construye la matriz
  **Entonces** su celda tiene `status = 'not_applicable'` y **no** entra ni en el denominador de tasa de entrega ni en el promedio del alumno ni de la asignación.

**RF-3 — Clasificación exacta de estados de celda, reintentos, canceladas y trasladados.** ENG-221; decisiones 60, 98, 109, 117, 151, 160; architecture §7.5, §9.4.

- **Dado** un alumno obligado por solape sobre una asignación no cancelada
  **Cuando** se resuelve el estado de su celda en servidor usando el reloj actual `now()`
  **Entonces** se clasifica exactamente como: (a) `graded` si su último intento está `graded` (mostrando `score` `0.0–5.0`, `attemptNumber`, `flags` incluida `offline_sync` y `passed = score >= passingScore`); (b) `pending_review` si el intento más reciente está `pending_review` (incluyendo `previousGradedScore` si hubo un intento anterior calificado); (c) `in_progress` si el intento más reciente está `in_progress` dentro de su tolerancia de 24 h; (d) `abandoned` si el intento más reciente está `abandoned` o excedió `completeUntil` sin completarse (incluyendo `previousGradedScore` si existía); (e) `not_started_open` si no tiene intentos y `now() <= due_at`; y (f) `missing_overdue` si no tiene intentos y `now() > due_at`.
- **Dado** `includeFormerMembers` (por defecto `false`) e `includeCancelled` (por defecto `false`)
  **Cuando** están en `false`
  **Entonces** solo aparecen filas con membresía vigente (`left_at IS NULL`) y columnas con `cancelled_at IS NULL`; cuando `includeFormerMembers = true` se incluyen alumnos trasladados (`isCurrentMember = false`) que tuvieron solape con al menos una asignación del rango; cuando `includeCancelled = true` se incluyen columnas canceladas con celdas `cancelled` (conservando `score` si hubo intento calificado) pero **excluidas** de todos los promedios y tasas de entrega (Decisión 98).

**RF-4 — Cálculo determinista de promedios y tasas de cumplimiento.** ENG-221; decisiones 24, 98, 137, 151, 160; architecture §4.4, §9.4.

- **Dado** la matriz calculada sobre el rango filtrado (excluyendo siempre asignaciones canceladas y microjuegos `game`)
  **Cuando** el servidor calcula los agregados por alumno y por asignación
  **Entonces** cada fila expone `averageScore` (media simple redondeada a 1 decimal de la nota del último intento `graded` por cada asignación no cancelada donde tuvo solape y al menos un intento calificado, o `null` si no tiene notas) y `completionRatePercent` (`entregas graded o pending_review / asignaciones obligadas no canceladas * 100`, redondeado a 1 decimal, o `null` si 0 obligadas); y cada columna expone `averageScore`, `obligatedStudentCount` (Decisión 151), `submittedCount`, `gradedCount`, `pendingReviewCount` y `completionRatePercent`.

**RF-5 — Exportación CSV en servidor compatible con Excel Colombia y segura.** ENG-222; decisiones 34, 149, 150, 160; architecture §8.5, §13.

- **Dado** una profesora que invoca `GET /api/v1/stats/groups/:id/gradebook/export` con filtros válidos y `format=excel_es` (por defecto) o `format=csv_standard`
  **Cuando** el rango filtrado contiene `<= 100` alumnos y `<= 200` asignaciones (sin truncar por la paginación web de 20 columnas)
  **Entonces** responde `200` con `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="calificaciones-<slug>-<YYYY-MM-DD>.csv"`, `Cache-Control: no-store, no-cache, must-revalidate`, prefijo `UTF-8 BOM` (`\uFEFF`), separador `;` y coma decimal (`4,5`) en `excel_es` (o `,` y punto decimal `4.5` en `csv_standard`), neutralización anti *CSV Injection* en toda celda textual, filas por alumno con su promedio y `% entrega`, y fila resumen final de promedios del grupo, sin escribir nombres ni notas en logs ni en Sentry.
- **Dado** un rango que supera `100` alumnos o `200` asignaciones
  **Cuando** se invoca el endpoint de exportación
  **Entonces** responde `422 GRADEBOOK_EXPORT_LIMIT_EXCEEDED` con mensaje claro invitando a acotar el rango de fechas, sin generar archivo parcial.

**RF-6 — Seguridad RBAC, aislamiento multi-tenant y validación de parámetros.** ENG-221, ENG-222; decisiones 34 §7, 58, 160; architecture §4.3, §8.1, §8.3.

- **Dado** un usuario con rol `student`, un grupo inexistente o perteneciente a otra organización, o parámetros de fecha inválidos/invertidos (`from > to`)
  **Cuando** invoca `GET /api/v1/stats/groups/:id/gradebook` o `/gradebook/export`
  **Entonces** un `student` recibe `403 FORBIDDEN` (acceso solo por RBAC, sin feature flags); un grupo ajeno al tenant o inexistente recibe `404 GROUP_NOT_FOUND`; fechas inválidas, `from > to` o `columnLimit` fuera de `1..50` reciben `400 VALIDATION_ERROR`; y superar el límite de exportación recibe `429 RATE_LIMITED`.

**RF-7 — Vista de Grupo como "Aula completa" con sub-pestañas accesibles (`/grupos/[id]`).** ENG-223; decisiones 133, 141, 157–160; architecture §3.1, §3.3; SPEC-15, SPEC-16.

- **Dado** la profesora en `/grupos/[id]` dentro de `TeacherShell` (`data-teacher-theme="kids"`)
  **Cuando** navega por el detalle del grupo
  **Entonces** la cabecera conserva nombre, estado activo/archivado y acciones de gestión (renombrar, archivar, eliminar), seguida de un `tablist` WAI-ARIA (`role="tablist"`, flechas izquierda/derecha, `Home`/`End`, objetivos `>= 48 × 48 px`) sincronizado con `?tab=alumnos|tareas|calificaciones|avisos`:
  - **`Alumnos`** (pestaña por defecto cuando no hay `?tab` o es inválido): muestra miembros vigentes, búsqueda/paginación y enlaces a fichas preservando los `data-testid` existentes.
  - **`Tareas`**: consulta perezosamente (`enabled: activeTab === 'tareas'`) las asignaciones del grupo (`GET /api/v1/assignments?groupId=:id`) con estado, `obligatedStudentCount`, enlaces a `/asignaciones/[id]` y CTA «Asignar actividad» hacia `/asignaciones/nueva?groupId=:id`.
  - **`Calificaciones`**: consulta perezosamente la sábana del grupo (`RF-8`).
  - **`Avisos`**: consulta perezosamente (`enabled: activeTab === 'avisos'`) los avisos visibles para este grupo (`GET /api/v1/announcements?groupId=:id`, `SPEC-16`) con conteo de lecturas y CTA «Publicar aviso a este grupo» hacia `/anuncios?new=1&groupId=:id`.
  Y todas las rutas globales (`/asignaciones`, `/anuncios`, `/estadisticas`) siguen intactas.

**RF-8 — Interfaz de Sábana de calificaciones, filtros, doble codificación y descarga CSV.** ENG-224; decisiones 133, 141, 157, 160; architecture §3.3, §10.3; SPEC-15.

- **Dado** la profesora en `/grupos/[id]?tab=calificaciones` (o llegando desde el enlace rápido «Ver sábana de notas» en `/estadisticas?tab=groups`)
  **Cuando** visualiza la sábana del grupo
  **Entonces** dispone de controles de rango (`30 días`, `90 días` por defecto, `Todo el historial`, rango personalizado), toggles «Incluir trasladados» y «Mostrar canceladas», paginación horizontal de columnas (`20` por página) y tabla `EditorialTable` (`tabIndex={0}`) con columna izquierda fija (`position: sticky`) para el nombre del alumno, fila superior de encabezados (título + fecha de cierre en `America/Bogota`), fila resumen de promedios/% entrega por tarea y columna final de promedio/% entrega por alumno.
- **Dado** las celdas de la sábana
  **Cuando** se renderizan los distintos estados
  **Entonces** cada estado usa doble codificación accesible (color + icono/símbolo + etiqueta legible por lector de pantalla, nunca solo color), las notas muestran coma decimal (`4,5`) diferenciando `>= passingScore` vs `< passingScore`, badge discreto `Int. N` en reintentos e indicador `offline_sync` cuando aplique; hacer clic en `Pendiente` o `Calificada` navega directo a `/revision?attemptId={attemptId}` (o detalle del intento), y el bloque «Exportar CSV» ofrece selector `Excel (Colombia ;)` / `CSV estándar (,)` con descarga directa y nota breve de cuidado de datos personales de estudiantes.

**RF-9 — Integración con `/revision?attemptId=` y enlace desde `/estadisticas`.** ENG-224; decisiones 157, 160; SPEC-07, SPEC-08, SPEC-15.

- **Dado** la profesora haciendo clic en una celda con `attemptId` desde la sábana de calificaciones
  **Cuando** navega a `/revision?attemptId={attemptId}`
  **Entonces** `/revision` selecciona automáticamente la pestaña correspondiente (`Pendientes` o `Calificados`) y abre ese intento en el inspector si pertenece a la organización (sin romper el comportamiento actual cuando no hay `attemptId` en la URL); y en `/estadisticas?tab=groups` cada grupo seleccionado muestra un acceso directo «Abrir sábana de calificaciones» hacia `/grupos/[id]?tab=calificaciones`.

**RF-10 — Compuertas de calidad, rendimiento Neon Free, WCAG 2.2 AA, Worker y manual docente.** ENG-225; decisiones 129, 133, 149, 150, 160; CONTEXT §16.

- **Dado** `ENG-220` a `ENG-224` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** pasan todas las pruebas en PostgreSQL 18 real (incluyendo p95 `< 500 ms` con `100` alumnos × `50` asignaciones y pruebas de *CSV Injection*), `/grupos/[id]` (sus 4 pestañas) y `/estadisticas` logran `0` violaciones `axe` y `0` overflow horizontal no controlado en `360×800`, `800×1280` y `1280×800`, el Worker pesa `<= 3 MB` gzip, guardrails arroja `0` errores y `planning/manual-profesora.md` documenta el Aula de grupo y la Sábana + Exportar CSV.

## 4. Reglas de negocio

1. **Solape canónico de membresías (Decisiones 73, 151 y 160):** un alumno `approved` está obligado en una asignación de un grupo si existe al menos una fila `GroupMembership` suya en ese grupo tal que `joined_at <= due_at`, `left_at IS NULL OR left_at > opens_at` y `left_at IS NULL OR joined_at < left_at`. Si no existe solape, la celda es `not_applicable` y no participa en ningún promedio ni denominador.
2. **Prioridad de resolución de celda (Decisiones 60, 98, 109 y 160):**
   ```mermaid
   stateDiagram-v2
     [*] --> cancelled: assignment.cancelled_at != null
     [*] --> not_applicable: sin solape GroupMembership
     [*] --> graded: ultimo intento graded
     [*] --> pending_review: ultimo intento pending_review
     [*] --> in_progress: ultimo intento in_progress <= completeUntil
     [*] --> abandoned: ultimo intento abandoned o > completeUntil
     [*] --> not_started_open: sin intentos y now <= due_at
     [*] --> missing_overdue: sin intentos y now > due_at
   ```
3. **Reintentos y nota canónica (Decisiones 61, 74 y 160):** cuando un alumno tiene varios intentos sobre una asignación, la calificación académica de esa asignación para promedios es el **último intento `graded`** (mayor `attempt_number` con `status = graded`). Si existe un intento posterior aún `in_progress`, `pending_review` o `abandoned`, la celda muestra el estado del último intento y conserva `previousGradedScore` para transparencia docente.
4. **Exclusión de microjuegos y canceladas (Decisiones 98 y 137):** `ActivityType.game` nunca aparece en la sábana ni en el CSV. Las asignaciones con `cancelled_at != null` se ocultan por defecto y, aunque `includeCancelled = true` las muestre para consulta histórica, jamás suman al promedio ni a la tasa de entrega.
5. **Umbral de aprobación y redondeo (Decisiones 24, 83 y 160):** `passingScore` se obtiene de `FeatureFlagsService.getConfiguration(organizationId).config.passing_score` (por defecto `3.0`); todo promedio y porcentaje se redondea a 1 decimal en servidor.
6. **Seguridad y localidad del CSV (Decisión 160):** en `excel_es` el delimitador es `;` y los decimales usan coma (`4,5`) para evitar conversión a fechas en Excel `es-CO`; en `csv_standard` el delimitador es `,` y los decimales usan punto (`4.5`). Todo texto que tras `trimStart()` empiece por `=`, `+`, `-`, `@`, `\t` o `\r` se neutraliza anteponiendo `'` antes de escapar comillas dobles. Tope de exportación: `100` filas de alumnos y `200` columnas de asignaciones (`422 GRADEBOOK_EXPORT_LIMIT_EXCEEDED`).

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard(Role.teacher)` → `TenantContext` + `NoCacheInterceptor` (sin feature flags para `stats`, decisión 34 §7; tenant exclusivo del JWT; sin timestamps ni `score` de entrada). Esquemas Zod en `packages/shared/src/api/gradebook.ts` (`ENG-220`).

### 5.1 Endpoints (`StatsController`, `@Roles(Role.teacher)`)

| Método y ruta | Query params | Respuesta |
| --- | --- | --- |
| `GET /stats/groups/:id/gradebook` | `from?` (ISO-8601), `to?` (ISO-8601), `all?` (`true\|false`, defecto `false`), `includeCancelled?` (`true\|false`, defecto `false`), `includeFormerMembers?` (`true\|false`, defecto `false`), `sortColumns?` (`due_desc\|due_asc`, defecto `due_desc`), `columnOffset?` (`>=0`, defecto `0`), `columnLimit?` (`1..50`, defecto `20`) | `200 GroupGradebookResponse` |
| `GET /stats/groups/:id/gradebook/export` | Mismos filtros (`from?`, `to?`, `all?`, `includeCancelled?`, `includeFormerMembers?`, `sortColumns?`) + `format?` (`excel_es\|csv_standard`, defecto `excel_es`) | `200 text/csv; charset=utf-8` (adjunto con BOM, sin paginación de 20, tope `100 × 200`) |

### 5.2 Forma de `GroupGradebookResponse`

```ts
{
  group: { id: string; name: string; archivedAt: string | null };
  window: { from: string | null; to: string | null; all: boolean };
  passingScore: number; // 0.0–5.0 desde games.config
  pagination: { columnOffset: number; columnLimit: number; totalAssignments: number };
  summary: {
    activeStudentCount: number;
    includedStudentCount: number;
    groupAverageScore: number | null;
    groupCompletionRatePercent: number | null;
  };
  assignments: Array<{
    assignmentId: string;
    activityId: string;
    activityTitle: string;
    activityType: 'fill_blank' | 'open_question' | 'speaking' | 'exam';
    level: 'A1' | 'A2' | 'B1' | 'B2';
    opensAt: string;
    dueAt: string;
    cancelledAt: string | null;
    obligatedStudentCount: number;
    submittedCount: number;
    gradedCount: number;
    pendingReviewCount: number;
    averageScore: number | null;
    completionRatePercent: number | null;
  }>;
  students: Array<{
    studentId: string;
    studentName: string; // desde User.name
    level: 'A1' | 'A2' | 'B1' | 'B2' | null;
    isCurrentMember: boolean;
    averageScore: number | null;
    completionRatePercent: number | null;
    gradedCount: number;
    obligatedCount: number;
    cells: Record<string, {
      status: 'graded' | 'pending_review' | 'in_progress' | 'not_started_open' | 'missing_overdue' | 'abandoned' | 'not_applicable' | 'cancelled';
      attemptId: string | null;
      attemptNumber: number | null;
      score: number | null;
      passed: boolean | null;
      previousGradedScore: number | null;
      flags: string[];
      gradedAt: string | null;
      finishedAt: string | null;
    }>;
  }>;
}
```

### 5.3 Errores y rate limiting

- **Código nuevo ([architecture §13](../planning/architecture-overview.md)):** `GRADEBOOK_EXPORT_LIMIT_EXCEEDED` (`422`, cuando la exportación supera `100` alumnos o `200` asignaciones).
- **Códigos existentes reutilizados:** `VALIDATION_ERROR` (`400`), `AUTH_UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `GROUP_NOT_FOUND` (`404`), `RATE_LIMITED` (`429`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** `120 req/min` autenticado en `/gradebook` y `20 req/min` por usuario en `/gradebook/export`.

## 6. Modelo de datos

**No aplica migración de base de datos (`0` tablas nuevas, `0` columnas nuevas, `0` cambios en `apps/api/prisma/schema.prisma`).** Toda la capacidad opera como consulta de solo lectura sobre los 32 modelos vigentes ([architecture §6.4–§6.5](../planning/architecture-overview.md)):

- `Group` y `GroupMembership` (filtrando `student.approval_status = 'approved'` y `organization_id`, usando `@@index([group_id, student_id])` y `@@index([organization_id, student_id])`).
- `Assignment` y `Activity` (filtrando `group_id`, `organization_id`, `activity.type != 'game'` y ventana de fechas sobre `@@index([group_id, opens_at, due_at])`).
- `Attempt` (filtrando `organization_id` y `assignment_id IN (...)`, aprovechando `@@unique([assignment_id, student_id, attempt_number])`).
- `FeatureFlag` (`games.config.passing_score` vía `FeatureFlagsService`).

## 7. Interfaz

Interfaz exclusiva del panel docente (`(teacher)`), estética Kids de `SPEC-15` (`data-teacher-theme="kids"`), textos en español de Colombia y conformidad estricta WCAG 2.2 AA (decisión 133). No modifica el portal del estudiante ni el conteo de clics del alumno.

- **Aula de grupo (`/grupos/[id]`):**
  - **Pestañas (`role="tablist"`, `aria-label="Secciones del grupo"`):** `Alumnos` (defecto), `Tareas`, `Calificaciones`, `Avisos`. Navegación con flechas, `Home`/`End`, objetivos `>= 48 × 48 px` y desplazamiento horizontal suave en móvil (`360 px`).
  - **Estados:** esqueleto de carga por pestaña, estado vacío contextual (*«Este grupo aún no tiene asignaciones en el periodo seleccionado»*, *«No hay avisos publicados para este grupo»*), `ErrorState` con reintento y conservación del flujo existente de renombrar/archivar/eliminar grupo en la cabecera.
  - **`data-testid`:** `teacher-group-tablist`, `teacher-group-tab-alumnos`, `teacher-group-tab-tareas`, `teacher-group-tab-calificaciones`, `teacher-group-tab-avisos`, `teacher-group-panel-tareas`, `teacher-group-panel-calificaciones`, `teacher-group-panel-avisos`, manteniendo intacto `teacher-group-new-announcement` (`SPEC-16`).
- **Sábana de calificaciones (`/grupos/[id]?tab=calificaciones`):**
  - **Barra de herramientas:** selector de periodo (`30 días`, `90 días`, `Todo`, `Personalizado`), checkboxes accesibles «Incluir trasladados» y «Mostrar canceladas», selector de formato CSV (`Excel (Colombia ;)` / `CSV estándar (,)`) y botón «Exportar CSV» con nota informativa (*«El archivo incluye nombres y notas del grupo. Descárgalo solo en un dispositivo personal.»*).
  - **Tabla (`EditorialTable`):** primera columna de alumno fija (`position: sticky`), encabezados con nombre de actividad, tipo y fecha de cierre (`America/Bogota`), paginación horizontal (`← Anteriores` / `Siguientes →`, indicando «Mostrando tareas X–Y de Z»).
  - **Doble codificación de celdas:**
    - `graded`: nota `4,5` + icono de aprobado (`>= passingScore`) o refuerzo (`< passingScore`) + badge `Int. N` si `attemptNumber > 1` + marca `Tardía` si `offline_sync`.
    - `pending_review`: badge «Pendiente» + icono reloj (clic lleva a `/revision?attemptId=...`).
    - `in_progress`: badge «En curso» + icono lápiz.
    - `not_started_open`: `—` con texto accesible «Sin iniciar (abierta)».
    - `missing_overdue`: badge «Sin entrega» + icono alerta.
    - `abandoned`: badge «Abandonada» + icono pausa/cierre.
    - `not_applicable`: `N/A` atenuado con texto accesible «No pertenecía al grupo en esas fechas».
    - `cancelled`: «Cancelada» (tachado sutil, excluida de promedios).
  - **`data-testid`:** `teacher-gradebook-toolbar`, `teacher-gradebook-period`, `teacher-gradebook-include-former`, `teacher-gradebook-include-cancelled`, `teacher-gradebook-export-format`, `teacher-gradebook-export-button`, `teacher-gradebook-table`, `teacher-gradebook-cell-${studentId}-${assignmentId}`, `teacher-gradebook-col-prev`, `teacher-gradebook-col-next`, `stats-group-open-gradebook`.
- **Mensajes de error mapeados:** `GRADEBOOK_EXPORT_LIMIT_EXCEEDED` (*«Hay demasiadas tareas o alumnos en este rango para exportar en un solo archivo. Acota las fechas e intenta de nuevo.»*), `GROUP_NOT_FOUND` (*«No encontramos este grupo.»*), `VALIDATION_ERROR` (*«Revisa las fechas seleccionadas antes de continuar.»*).

## 8. Seguridad y privacidad

- **Autorización y tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard(Role.teacher)` → `TenantContext`; prohibido `findUnique` sin `organization_id`; ningún endpoint expone datos de otra organización (`404 GROUP_NOT_FOUND`). `proxy.ts` sigue limitándose a redirigir por rol (decisión 58).
- **Datos de menores y exportación ([architecture §8.5](../planning/architecture-overview.md)):** el CSV contiene nombres (`User.name`) y calificaciones de menores; se entrega siempre bajo sesión docente verificada, con `Cache-Control: no-store`, `NetworkOnly` en el Service Worker (sin Cache Storage) y aviso explícito al descargar.
- **Anti *CSV Injection*:** neutralización obligatoria en servidor sobre nombre de grupo, nombre de alumno, título de actividad y cualquier celda de texto.
- **Cero PII en logs y Sentry:** los logs y reportes solo pueden registrar `organizationId`, `groupId`, `format`, `studentCount`, `assignmentCount` y códigos de error; jamás nombres, correos, notas ni contenido del CSV.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-17 RF-1: esquemas Zod de gradebook validan estados y sanitizeCsvCell neutraliza fórmulas =/+/-/@/tab/CR y formatea decimales excel_es y csv_standard` |
| RF-2 | Integración API (PostgreSQL 18) | `SPEC-17 RF-2: GET /stats/groups/:id/gradebook aplica ventana de 90d, excluye game, pagina 20 columnas y marca not_applicable sin solape de GroupMembership` |
| RF-3 | Integración API (PostgreSQL 18) | `SPEC-17 RF-3: clasifica los 8 estados de celda (reintentos, offline_sync, missing_overdue vs not_started_open, abandoned, cancelled y includeFormerMembers)` |
| RF-4 | Integración API (PostgreSQL 18) | `SPEC-17 RF-4: calcula promedios y tasas de cumplimiento por alumno y por asignación excluyendo not_applicable, canceladas y microjuegos usando passingScore organizacional` |
| RF-5 | Integración API (PostgreSQL 18) | `SPEC-17 RF-5: GET /stats/groups/:id/gradebook/export genera CSV con BOM UTF-8, formato excel_es (; y coma decimal), neutraliza CSV Injection, Cache-Control no-store y rechaza >200 asignaciones con 422` |
| RF-6 | Integración API (PostgreSQL 18) | `SPEC-17 RF-6: student recibe 403, grupo de otro tenant recibe 404 GROUP_NOT_FOUND, fechas invertidas reciben 400 VALIDATION_ERROR y exceso de exportaciones recibe 429` |
| RF-7 | Unitaria Web + Playwright | `SPEC-17 RF-7: /grupos/[id] navega por tablist accesible (Alumnos por defecto, Tareas, Calificaciones, Avisos) con teclado, sincroniza ?tab= y hace carga perezosa` |
| RF-8 | Unitaria Web + Playwright | `SPEC-17 RF-8: sábana en /grupos/[id]?tab=calificaciones renderiza EditorialTable sticky, doble codificación de estados, filtros, paginación horizontal y descarga CSV` |
| RF-9 | Unitaria Web + Playwright | `SPEC-17 RF-9: clic en celda de sábana abre /revision?attemptId=... seleccionando el intento y /estadisticas?tab=groups enlaza a /grupos/[id]?tab=calificaciones` |
| RF-10 | Rendimiento PG18 + Axe + Guardrails | `SPEC-17 RF-10: gradebook con 100 alumnos x 50 asignaciones responde < 500 ms, /grupos/[id] (4 pestañas) pasa axe wcag22aa con 0 violaciones en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** abrir `/grupos/[id]` en escritorio (`1280 px`) y tablet (`800 px`), recorrer las 4 pestañas, descargar el CSV en formato `Excel (Colombia ;)` y verificar en Microsoft Excel / LibreOffice Calc / Google Sheets que las tildes (`UTF-8 BOM`), columnas (`;`) y notas (`4,5`) se importan como números reales y no como fechas.

## 10. Fuera de alcance y decisiones diferidas

- **Filtro por Unidad temática (`Unit`) en sábana y pestaña `Tareas`:** diferido a `SPEC-18` (`FEAT-02`).
- **Pestaña «Herramientas» (Toolkit de clase en vivo):** diferida a `SPEC-21` (`FEAT-12`).
- **Calificación rápida en línea desde la sábana:** excluida para preservar la revisión con feedback completo e inmutabilidad de nota (`SPEC-07`, Decisión 109).
- **Exportación `.xlsx` / PDF con librerías pesadas:** excluida para proteger el límite `<= 3 MB` gzip en Cloudflare Workers Free.
- **Vista de sábana para estudiantes o acudientes y tiempo real vía WebSockets:** excluidos ([CONTEXT §2.4 y §3](../.agents/CONTEXT.md)).

## 11. Preguntas abiertas

Ninguna bloqueante a la fecha de esta versión. Las cuatro definiciones de diseño (`Q17-01` a `Q17-04`) quedaron formalizadas por el líder del proyecto en la **Decisión 160** (Ronda 27, 2026-12-25, [CONTEXT §14](../.agents/CONTEXT.md)), sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md). La aprobación formal de esta especificación habilita el paso a `Aprobada` y el inicio de `ENG-220` a `ENG-225` ([sdd-process §6 y §7](../planning/sdd-process.md)).

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-25 | Creación de `SPEC-17` en estado `En revisión` (10 RF trazados a `ENG-220`–`ENG-225`, contrato API de sábana y CSV `es-CO` en `StatsModule`, 0 migraciones Prisma, `tablist` accesible en `/grupos/[id]` y plan de pruebas bajo Decisión 160) | Formalización SDD de la Etapa 18 — Aula de grupo y sábana de calificaciones (Ola 1 del Plan Maestro SDD) |
| 2026-12-25 | Aprobación formal de SPEC-17 (Estado: Aprobada) | Confirmación explícita del líder del proyecto; habilita inicio de ENG-220 a ENG-225 |
| 2026-12-25 | Implementación completa (`ENG-220`–`ENG-225` en `Hecho`, Estado: `Implementada`) | Contratos `packages/shared/src/api/gradebook.ts`, `GradebookService` y endpoints en `StatsModule` con exportación CSV `es-CO` segura, refactor de `/grupos/[id]` en 4 pestañas WAI-ARIA, sábana con doble codificación, `/revision?attemptId=`, enlace desde `/estadisticas?tab=groups` y `manual-profesora.md`. Evidencia: `lint` y `typecheck` OK, monorepo `1077` passed / `2` skipped (`90` shared, `576` api con `spec-17-gradebook.postgres.spec.ts` `6/6` en PostgreSQL 18 real y `100×50` p95 `< 500 ms`, `411` web), Playwright+Axe `wcag22aa` `13/13` (`SPEC-15`, `SPEC-16`, `SPEC-17`, `0` overflow en `360`/`800`/`1280`), `check:e2e-quality` `0` violaciones, Worker `0.87 MB` gzip (`<= 3.00 MB`) y `check-guardrails.mjs` `0` errores. Pendiente validación manual en dispositivos reales y Excel `es-CO` para `Verificada` |
