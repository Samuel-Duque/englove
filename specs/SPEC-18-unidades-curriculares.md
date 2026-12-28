# SPEC-18 — Unidades curriculares

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 19 — Unidades curriculares |
| Tareas | ENG-230 a ENG-236 |
| Referencias | CONTEXT §2.4, §5.1–§5.3, §6, §7.2, §8, §14 (decisiones 20, 34, 58, 66, 67, 73, 75, 80, 81, 88, 89, 95, 98, 126, 130, 133, 141, 149, 150, 151, 152, 157–161), §16–§17 · architecture §3.1–§3.3, §3.6, §3.8, §4.1–§4.3, §6.2–§6.5, §8.1–§8.5, §10.2–§10.3, §13 · SPEC-03, SPEC-04, SPEC-05, SPEC-06, SPEC-10, SPEC-12, SPEC-15, SPEC-17 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-25 |

## 1. Contexto y objetivo

A medida que el catálogo de Upward English crece a decenas de actividades y asignaciones por nivel MCER (`A1`–`B2`), una lista plana filtrada únicamente por nivel y tipo dificulta que la profesora planifique secuencias didácticas coherentes y que los estudiantes comprendan cómo se conectan sus tareas dentro de un mismo tema (*Unit 1: Greetings & Family*, *Unit 2: Daily Routines*, *Unit 3: Past Simple*).

Esta especificación formaliza la **Decisión 161** (Ronda 27, 2026-12-25, [CONTEXT §14](../.agents/CONTEXT.md)) y completa la **Ola 1** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) (`FEAT-02`): incorpora la entidad **Unidad curricular (`Unit`)** por organización y nivel MCER, vinculada exclusivamente desde `Activity.unit_id` (fuente única de verdad heredada por `Assignment` y por duplicación/versionado), junto con gestión ligera en `/actividades`, filtros transversales (incluyendo `/asignaciones`, `/grupos/[id]` y la sábana de `SPEC-17`), progreso agregado por unidad en `/inicio` preservando el techo de `<= 2` clics para Kids y Teens, y etiqueta/filtro visual opcional en `/juegos` sin restringir el acceso libre 24/7 (decisión 130). Todo opera con coste `\$0/mes` (decisiones 149 y 150), cero dependencias npm nuevas, bundle `<= 3 MB` gzip en Cloudflare Workers Free y latencia `< 500 ms` en Neon Free.

## 2. Alcance

- **Incluye:**
  - Contratos Zod y constantes en `packages/shared/src/api/units.ts`, más la extensión retrocompatible `unit: UnitRef | null` en `ActivitySummary`, `ActivityEditor`, `AssignmentView`, `AssignmentCard`, `StudentGameCard` y `GradebookAssignmentColumn`, y `unitProgress[]` en `AssignmentCardListResponse` (`ENG-230`).
  - Modelo Prisma `Unit` (`33` modelos en total, `32` tablas de tenant con `organization_id` directo), columna nullable `Activity.unit_id` (`onDelete: SetNull`), índices dedicados, migración aditiva Prisma Migrate y actualización de `apps/api/test/schema.spec.ts` (`ENG-230`).
  - Módulo NestJS `UnitsModule` con CRUD docente, topes por organización (`100` activas) y por nivel (`30` activas), reordenamiento atómico por nivel (`PUT /api/v1/units/reorder`) y ciclo de archivo/restauración sin perder historial (`ENG-231`).
  - Validación estricta `Unit.level === Activity.level` y herencia de `unit_id` al duplicar en `ActivitiesModule`, más filtro `unitId` (o `none`) en `GET /activities`, `GET /assignments`, `GET /stats/groups/:id/gradebook` y `/gradebook/export` (`ENG-232`).
  - Cálculo agregado `unitProgress[]` en servidor dentro de `StudentAssignmentsQueryService` (`GET /me/assignments?scope=available`) con solape de membresía (decisión 151) y enriquecimiento de unidad en `GET /me/games` (`ENG-233`).
  - Interfaz docente bajo estética Kids (`SPEC-15`): gestor de unidades por nivel en `/actividades`, selector opcional en `ActivityMetadataSection` y filtros/etiquetas de unidad en `/actividades`, `/asignaciones`, `/grupos/[id]?tab=tareas` y `/grupos/[id]?tab=calificaciones` (`ENG-234`).
  - Interfaz del portal del estudiante (Kids y Teens): bloque superior de misiones activas siempre expandido (`<= 2` clics), sección de avance por unidad con acordeones accesibles cuando existen unidades con tareas y filtro visual opcional por unidad en `/juegos` (`ENG-235`).
  - Verificación integral en PostgreSQL 18 real, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, `check-guardrails.mjs --all`, verificación de Worker `<= 3 MB` gzip y actualización de `planning/manual-profesora.md` (`ENG-236`).
- **No incluye (y dónde se cubre):**
  - Columna duplicada `Assignment.unit_id`: excluida por Decisión 161 (`Q18-02`); `Assignment` deriva siempre su unidad de `Activity.unit`.
  - Vinculación de `ExternalResource` (`SPEC-10`) o `Announcement` (`SPEC-16`) a una unidad: diferida a una iteración posterior tras validar adopción docente (`Q18-02`).
  - Bloques prerrequisito obligatorios (desbloquear Unidad 2 solo al aprobar Unidad 1) o notas/promedios propios por unidad en `/estadisticas`: diferidos a etapas futuras si la profesora los solicita.
  - Restricción de acceso a microjuegos por unidad o nivel: excluida para preservar el espacio autónomo 24/7 (decisiones 130 y 161 `Q18-03`).
  - Cualquier elemento de [CONTEXT §2.4](../.agents/CONTEXT.md) (WebSockets, pantallas `parent`/`admin`, pagos, consentimiento legal).

## 3. Requisitos funcionales

**RF-1 — Contratos compartidos de unidades y extensión retrocompatible de vistas.** ENG-230; decisiones 20, 66, 161; architecture §5.1, §13.

- **Dado** el paquete compartido `packages/shared`
  **Cuando** se exporta `packages/shared/src/api/units.ts` y se actualizan `activities.ts`, `assignments.ts`, `attempts.ts` y `gradebook.ts`
  **Entonces** existen las constantes `UNIT_MAX_ACTIVE_PER_ORG = 100`, `UNIT_MAX_ACTIVE_PER_LEVEL = 30`, `UNIT_TITLE_MAX_LENGTH = 100`, `UNIT_DESCRIPTION_MAX_LENGTH = 300`, los esquemas `UnitRefSchema`, `UnitViewSchema`, `UnitListResponseSchema`, `CreateUnitSchema`, `UpdateUnitSchema`, `ReorderUnitsSchema` y `UnitProgressSummarySchema` con tipado estricto sin `any`, y todas las tarjetas/resúmenes existentes incorporan `unit: UnitRef | null` de forma retrocompatible (`optional().default(null)`) y `AssignmentCardListResponseSchema` añade `unitProgress: UnitProgressSummary[]` (`optional().default([])`).

**RF-2 — Esquema Prisma `Unit`, relación `Activity.unit_id` y migración aditiva.** ENG-230; decisiones 67, 80, 89, 161; architecture §6.2–§6.5.

- **Dado** `apps/api/prisma/schema.prisma` y la migración generada con Prisma Migrate
  **Cuando** se aplica la migración y se ejecuta `apps/api/test/schema.spec.ts`
  **Entonces** existen exactamente `33` modelos (`32` de tenant con `organization_id` directo y `Organization` sin `organization_id`), `Unit` declara `onDelete: Restrict` hacia `Organization` y `User`, `Activity.unit_id` es nullable con `onDelete: SetNull`, existen los índices `units(organization_id, level, archived_at, position)` y `activities(organization_id, unit_id)`, todas las actividades previas quedan válidas con `unit_id = null` y `TenantPrismaExtension` aplica el filtro cerrado por `organization_id` a `Unit`.

**RF-3 — Gestión docente de unidades (`UnitsModule`): listado, creación, edición y topes.** ENG-231; decisiones 20, 89, 161; architecture §4.1, §4.3, §13.

- **Dado** una profesora (`Role.teacher`) autenticada
  **Cuando** invoca `POST /api/v1/units` con `{ level, title, description? }` válido (`title` entre 1 y 100 caracteres tras `trim()`, `description` opcional hasta 300 caracteres)
  **Entonces** el servidor asigna `position = MAX(position de activas en ese organization_id y level) + 1` (o `0` si es la primera), persiste la unidad con `organization_id` del JWT y `created_by = user.id`, y responde `201 UnitView` con `activitiesCount = 0`.
- **Dado** una organización que ya alcanzó `100` unidades activas o `30` unidades activas en el `level` indicado
  **Cuando** la profesora intenta crear una nueva unidad en ese nivel
  **Entonces** responde `409 UNIT_LIMIT_REACHED` sin insertar filas.
- **Dado** una profesora que consulta `GET /api/v1/units` (con `level?` e `includeArchived?` por defecto `false`) o edita con `PATCH /api/v1/units/:id` (`{ title?, description? }`)
  **Entonces** `GET` devuelve únicamente las unidades de su organización ordenadas por `position ASC, created_at ASC, id ASC` con `activitiesCount`, y `PATCH` actualiza `title`/`description` sin permitir mutar `level`.

**RF-4 — Reordenamiento atómico por nivel, archivo, restauración y baja segura.** ENG-231; decisiones 64, 80, 126, 161; architecture §4.3, §6.2, §13.

- **Dado** una profesora con varias unidades activas en un mismo `level`
  **Cuando** invoca `PUT /api/v1/units/reorder` con `{ level, unitIds }` conteniendo exactamente todos los IDs de unidades activas de ese `level` en su organización
  **Entonces** el servidor adquiere bloqueo transaccional por `(organization_id, level)`, valida ausencia de duplicados (`400 VALIDATION_ERROR`), pertenencia al tenant (`404 UNIT_NOT_FOUND`), coincidencia de `level` (`422 UNIT_LEVEL_MISMATCH`) y completitud de activas (`400 VALIDATION_ERROR`), y actualiza `position = 0..n-1` atómicamente devolviendo `200 UnitListResponse`.
- **Dado** una profesora que invoca `POST /api/v1/units/:id/archive` sobre una unidad activa
  **Cuando** se procesa la solicitud (incluso si la unidad tiene actividades vinculadas)
  **Entonces** el servidor fija `archived_at = now()` (idempotente si ya estaba archivada) sin desvincular `Activity.unit_id` ni alterar asignaciones en curso o históricas.
- **Dado** una profesora que invoca `POST /api/v1/units/:id/restore` o `DELETE /api/v1/units/:id`
  **Cuando** restaura una unidad archivada dentro de los topes (`100` org / `30` nivel)
  **Entonces** `restore` devuelve `200` con `archivedAt = null` y la ubica al final de su nivel (`409 UNIT_NOT_ARCHIVED` si ya estaba activa; `409 UNIT_LIMIT_REACHED` si supera topes); y `DELETE` elimina físicamente con `204` solo si `activitiesCount === 0` (`409 UNIT_HAS_ACTIVITIES` si tiene alguna actividad vinculada, incluso archivada).

**RF-5 — Vinculación `Activity.unit_id`, validación de nivel, herencia al duplicar y filtros docentes.** ENG-232; decisiones 66, 95, 160, 161; SPEC-03, SPEC-04, SPEC-17.

- **Dado** una profesora creando (`POST /api/v1/activities`) o editando (`PATCH /api/v1/activities/:id`) una actividad con `unitId`
  **Cuando** `unitId` no es `null`
  **Entonces** el servidor verifica que la unidad exista en su organización (`404 UNIT_NOT_FOUND`), que esté activa (`422 UNIT_ARCHIVED`, salvo cuando una edición de actividad mantiene sin cambios su `unit_id` previo ya archivado) y que `unit.level === effectiveLevel` (`422 UNIT_LEVEL_MISMATCH`); si un `PATCH` en borrador cambia `level` sin limpiar ni reasignar `unitId` al nuevo nivel, responde `422 UNIT_LEVEL_MISMATCH`.
- **Dado** una actividad vinculada a una unidad
  **Cuando** la profesora la duplica (`POST /api/v1/activities/:id/duplicate`)
  **Entonces** la copia hereda `unit_id` si la unidad está activa (`archived_at IS NULL`), o nace con `unit_id = null` si la unidad origen estaba archivada; y restaurar una actividad archivada (`POST /api/v1/activities/:id/restore`) sigue operando aunque su `unit_id` apunte a una unidad archivada.
- **Dado** la profesora consultando `GET /api/v1/activities`, `GET /api/v1/assignments`, `GET /api/v1/stats/groups/:id/gradebook` o `GET /api/v1/stats/groups/:id/gradebook/export`
  **Cuando** envía `unitId=<uuid>` o `unitId=none`
  **Entonces** el servidor filtra las filas/columnas cuya actividad pertenezca a esa unidad (o `unit_id IS NULL` para `none`), validando UUID v4 o `'none'` (`400 VALIDATION_ERROR` en otro valor).

**RF-6 — Progreso agregado por unidad (`unitProgress[]`) para el alumno y etiqueta/filtro en `/me/games`.** ENG-233; decisiones 73, 98, 130, 151, 161; SPEC-05, SPEC-06, SPEC-11.

- **Dado** un estudiante (`Role.student`) con grupo vigente que invoca `GET /api/v1/me/assignments?scope=available`
  **Cuando** el servidor resuelve sus asignaciones accionables
  **Entonces** cada `AssignmentCard` incluye `activity.unit: UnitRef | null` y la respuesta expone `unitProgress[]`, calculado en servidor sin N+1 sobre todas las asignaciones no canceladas (`cancelled_at IS NULL`, `activity.type !== 'game'`, `opens_at <= now()`) de su grupo vigente con las que el estudiante tiene solape de `GroupMembership` (decisión 151): por cada unidad entrega `completedCount` (asignaciones con al menos un intento `graded` o `pending_review` del estudiante), `totalCount` y `pendingCount` (accionables ahora), ordenando unidades activas por `position ASC, created_at ASC, id ASC`, luego unidades archivadas con tareas del grupo y finalmente `unit: null` («Sin unidad») solo si existen asignaciones con unidad en ese grupo; si ninguna asignación del grupo tiene unidad asignada, `unitProgress` es `[]`.
- **Dado** un estudiante que invoca `GET /api/v1/me/games` (con `flags.games === true`)
  **Cuando** existen microjuegos publicados con o sin unidad asignada
  **Entonces** se siguen devolviendo todos los microjuegos publicados de la organización sin filtrar por nivel ni grupo (decisión 130), enriqueciendo cada tarjeta con `unit: UnitRef | null` (mostrando la unidad vinculada cuando esté activa, o `null` si la unidad está archivada o no existe).

**RF-7 — Seguridad RBAC, aislamiento multi-tenant y cero exposición indebida.** ENG-231, ENG-232, ENG-233; decisiones 58, 75, 89, 161; architecture §4.3, §8.1.

- **Dado** un usuario con rol `student` o un usuario `teacher` de otra organización
  **Cuando** el `student` invoca cualquier endpoint de `/api/v1/units*` o el `teacher` intenta leer/modificar/reordenar/vincular una unidad perteneciente a otro tenant
  **Entonces** el `student` recibe `403 FORBIDDEN`, el `teacher` de otro tenant recibe `404 UNIT_NOT_FOUND` (anti-IDOR sin filtrar existencia), ningún DTO acepta `organization_id` ni timestamps del cliente, y ningún endpoint de estudiante expone `answer_key` ni datos de otros alumnos.

**RF-8 — Interfaz docente: gestor de unidades, selector en editor y filtros en panel.** ENG-234; decisiones 133, 141, 157, 158, 160, 161; SPEC-15, SPEC-17.

- **Dado** la profesora en `/actividades` (dentro de `TeacherShell` con `data-teacher-theme="kids"`, sin agregar ítems a `TeacherNav`)
  **Cuando** abre el gestor **«Unidades»** (`teacher-units-open`)
  **Entonces** puede filtrar por nivel `A1`–`B2`, crear y editar unidades, reordenarlas con botones accesibles **«Subir» / «Bajar»** (`>= 48 × 48 px`, teclado completo), alternar «Mostrar archivadas», archivar/restaurar y eliminar unidades vacías (`0` actividades) con diálogo accesible (`AccessibleModal`), mostrando el conteo de actividades por unidad.
- **Dado** la profesora en `/actividades/nueva` o `/actividades/[id]` (`ActivityMetadataSection`)
  **Cuando** elige o cambia el nivel MCER
  **Entonces** el selector opcional **«Unidad (opcional)»** lista solo las unidades activas de ese nivel más «Sin unidad» (y conserva una etiqueta de solo lectura si una actividad existente apunta a una unidad archivada); si cambia el nivel de un borrador que tenía unidad, se limpia el selector automáticamente con el aviso *«Se quitó la unidad porque pertenece al nivel anterior.»*.
- **Dado** la profesora en `/actividades`, `/asignaciones`, `/grupos/[id]?tab=tareas` y `/grupos/[id]?tab=calificaciones`
  **Cuando** utiliza el filtro de unidad (`Todas`, unidad específica o `Sin unidad`)
  **Entonces** las listas y la sábana de calificaciones (`SPEC-17`) muestran la etiqueta de unidad y filtran los resultados, y el botón «Exportar CSV» en la sábana propaga el `unitId` activo al endpoint de exportación.

**RF-9 — Interfaz del portal del estudiante (Kids y Teens): misiones activas en `<= 2` clics, avance por unidad y filtro en `/juegos`.** ENG-235; decisiones 130, 133, 152, 161; architecture §3.1, §10.3.

- **Dado** un estudiante (Kids o Teens) en `/inicio` con asignaciones accionables
  **Cuando** carga su pantalla principal
  **Entonces** las misiones/actividades activas permanecen visibles directamente en el bloque superior sin colapsar (preservando el acceso en `<= 2` clics desde `/inicio`), mostrando una insignia discreta con el nombre de la unidad cuando `activity.unit !== null`.
- **Dado** un estudiante en `/inicio` cuyo `unitProgress` contiene al menos una unidad
  **Cuando** visualiza la sección **«Tus unidades»** (Kids) o **«Unidades del curso»** (Teens)
  **Entonces** ve cada unidad con barra de progreso y texto legible (`X de Y completadas`, doble codificación accesible) dentro de acordeones nativos (`<button type="button" aria-expanded aria-controls>`, objetivos `>= 48 × 48 px`), con la primera unidad con pendientes (`pendingCount > 0`) expandida por defecto y las completadas colapsadas; si `unitProgress` está vacío, la sección no se renderiza y `/inicio` conserva su vista actual sin ruido visual.
- **Dado** un estudiante en `/juegos` (Kids o Teens) cuando al menos un microjuego publicado tiene unidad asignada
  **Cuando** utiliza el selector/chips opcionales de unidad (junto al filtro de nivel `A1`–`B2` de `SPEC-12`)
  **Entonces** filtra visualmente las tarjetas por unidad (por defecto «Todas») y cada tarjeta muestra la etiqueta de su unidad sin impedir jugar ningún microjuego publicado de la organización.

**RF-10 — Compuertas de calidad, rendimiento Neon Free, WCAG 2.2 AA, Worker y manual docente.** ENG-236; decisiones 129, 133, 149, 150, 161; CONTEXT §16.

- **Dado** `ENG-230` a `ENG-235` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** pasan todas las pruebas en PostgreSQL 18 real (incluyendo `UNIT_LEVEL_MISMATCH`, reordenamiento concurrente por nivel, archivado/restauración, herencia al duplicar, `unitProgress[]` con solape de membresía y p95 `< 500 ms` con seed de volumen), las pruebas E2E verifican `<= 2` clics desde `/inicio` en Kids y Teens y `0` violaciones `axe` en `360×800`, `800×1280` y `1280×800`, el logout en tablet compartida limpia la caché de unidades, el Worker pesa `<= 3 MB` gzip, guardrails devuelve `0` errores y `planning/manual-profesora.md` documenta la gestión y uso de unidades curriculares.

## 4. Reglas de negocio

1. **Alcance y unicidad de nivel (Decisión 161 `Q18-01`):** toda `Unit` pertenece a `(organization_id, level)` y es reutilizable por todos los grupos de ese nivel dentro de la organización. El campo `level` de una unidad es **inmutable** tras su creación para preservar la integridad del ordenamiento por nivel y de las actividades ya vinculadas.
2. **Fuente única de verdad en `Activity.unit_id` (Decisión 161 `Q18-02`):** `Assignment` no almacena `unit_id`; siempre hereda la unidad desde `assignment.activity.unit`. Cualquier actividad vinculada debe cumplir `unit.organization_id === activity.organization_id` y `unit.level === activity.level`.
3. **Topes operativos por organización y nivel (Decisión 161):** máximo `100` unidades activas (`archived_at IS NULL`) por organización y `30` activas por nivel MCER (`A1`–`B2`). Las unidades archivadas no consumen el tope de activas, pero restaurarlas sí valida ambos topes.
4. **Ciclo de vida de una unidad (`active` ↔ `archived`):**
   - Archivar una unidad (`archived_at = now()`) no desvincula actividades existentes ni afecta asignaciones ni historial. No se puede asignar una unidad archivada a nuevas actividades ni a cambios de unidad en actividades existentes.
   - Una unidad solo puede eliminarse físicamente (`DELETE`) si tiene `0` actividades vinculadas (`activitiesCount === 0`, contando `draft`, `published` y `archived`); en caso contrario la profesora debe archivarla (`409 UNIT_HAS_ACTIVITIES`).
5. **Reordenamiento por nivel (Decisión 126 aplicada a `Unit`):** `position` es un entero no negativo relativo a `(organization_id, level)`. `PUT /units/reorder` opera únicamente sobre las unidades activas del `level` indicado y reasigna `0..n-1` dentro de una transacción serializada con `pg_advisory_xact_lock` sobre un hash determinista de `(organization_id, level)`.
6. **Cálculo de `unitProgress[]` para el estudiante (Decisiones 73, 98, 151 y 161):**
   - Universo: asignaciones de su grupo vigente con `cancelled_at IS NULL`, `activity.type !== 'game'`, `opens_at <= now()` y solape de `GroupMembership` del estudiante (`joined_at <= due_at`, `left_at IS NULL OR left_at > opens_at`, `left_at IS NULL OR joined_at < left_at`).
   - Completada: al menos un intento del estudiante sobre esa asignación con `status IN ('graded', 'pending_review')`.
   - Pendiente: asignación actualmente accionable (`canStart || canContinue || retryAvailable`).
   - Si ninguna asignación del universo tiene `activity.unit_id != null`, `unitProgress` se devuelve vacío `[]` para evitar mostrar un único acordeón «Sin unidad» sin valor pedagógico.
7. **Microjuegos y unidades (Decisiones 130 y 161 `Q18-03`):** vincular un microjuego a una unidad sirve exclusivamente para ordenación docente y etiquetado/filtro visual opcional en `/juegos`; jamás oculta ni bloquea un microjuego publicado al estudiante.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor`. El tenant sale exclusivamente del JWT; ningún DTO acepta `organization_id`, `score` ni timestamps de auditoría del servidor. Esquemas Zod en `packages/shared/src/api/units.ts` (`ENG-230`).

### 5.1 Endpoints de `UnitsModule` (`UnitsController`, `@Roles(Role.teacher)`)

| Método y ruta | Entrada / Query | Respuesta | Errores principales |
| --- | --- | --- | --- |
| `GET /units` | Query: `level?` (`A1\|A2\|B1\|B2`), `includeArchived?` (`true\|false`, defecto `false`) | `200 { items: UnitView[], total: number }` | `400`, `401`, `403` |
| `POST /units` | Body: `{ level: Level, title: string (1..100), description?: string \| null (<=300) }` | `201 UnitView` | `400`, `401`, `403`, `409 UNIT_LIMIT_REACHED` |
| `PATCH /units/:id` | Body: `{ title?: string (1..100), description?: string \| null (<=300) }` | `200 UnitView` | `400`, `401`, `403`, `404 UNIT_NOT_FOUND` |
| `PUT /units/reorder` | Body: `{ level: Level, unitIds: string[] }` | `200 { items: UnitView[], total: number }` | `400 VALIDATION_ERROR`, `404 UNIT_NOT_FOUND`, `422 UNIT_LEVEL_MISMATCH` |
| `POST /units/:id/archive` | Sin cuerpo | `200 UnitView` | `400`, `401`, `403`, `404 UNIT_NOT_FOUND` |
| `POST /units/:id/restore` | Sin cuerpo | `200 UnitView` | `404 UNIT_NOT_FOUND`, `409 UNIT_NOT_ARCHIVED`, `409 UNIT_LIMIT_REACHED` |
| `DELETE /units/:id` | Sin cuerpo | `204 No Content` | `404 UNIT_NOT_FOUND`, `409 UNIT_HAS_ACTIVITIES` |

### 5.2 Extensiones en endpoints existentes

| Endpoint | Roles | Cambio exacto |
| --- | --- | --- |
| `POST /activities`, `PATCH /activities/:id` | `teacher` | Campo opcional `unitId?: string \| null` (UUID v4 o `null`). Valida `404 UNIT_NOT_FOUND`, `422 UNIT_ARCHIVED`, `422 UNIT_LEVEL_MISMATCH`. Respuesta incluye `unit: UnitRef \| null`. |
| `GET /activities`, `GET /assignments` | `teacher` | Query param opcional `unitId?: string` (UUID v4 o `'none'`). Cada ítem incluye `unit` (en `ActivitySummary` / `AssignmentView.activity`). |
| `GET /stats/groups/:id/gradebook`, `.../export` | `teacher` | Query param opcional `unitId?: string` (UUID v4 o `'none'`). Cada columna en `assignments[]` incluye `unit: UnitRef \| null`. |
| `GET /me/assignments` | `student` | Cada `AssignmentCard.activity` incluye `unit: UnitRef \| null`; cuando `scope=available`, añade `unitProgress: UnitProgressSummary[]`. |
| `GET /me/games` | `student` | Cada `StudentGameCard` incluye `unit: UnitRef \| null` (unidad activa vinculada o `null`). |

### 5.3 Formas clave de respuesta

```ts
type UnitRef = {
  id: string;
  title: string;
  level: 'A1' | 'A2' | 'B1' | 'B2';
  position: number;
  archivedAt: string | null;
};

type UnitView = UnitRef & {
  description: string | null;
  activitiesCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type UnitProgressSummary = {
  unit: UnitRef | null; // null = "Sin unidad"
  completedCount: number;
  totalCount: number;
  pendingCount: number;
};
```

### 5.4 Códigos de error y rate limiting

- **Códigos nuevos propuestos para [architecture §13](../planning/architecture-overview.md):** `UNIT_NOT_FOUND` (`404`), `UNIT_LEVEL_MISMATCH` (`422`), `UNIT_ARCHIVED` (`422`), `UNIT_NOT_ARCHIVED` (`409`), `UNIT_LIMIT_REACHED` (`409`) y `UNIT_HAS_ACTIVITIES` (`409`).
- **Códigos reutilizados:** `VALIDATION_ERROR` (`400`), `AUTH_UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `RATE_LIMITED` (`429`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** cubeta estándar autenticada (`120 req/min` por usuario).

## 6. Modelo de datos

Cambio aditivo mediante **Prisma Migrate** sobre los 32 modelos actuales ([architecture §6.2–§6.5](../planning/architecture-overview.md)), llevando el esquema a **33 modelos** (`32` de tenant + `Organization`).

### 6.1 Nuevo modelo `Unit` (`units`)

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | Clave primaria |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | FK `Organization(id)` `onDelete: Restrict` (decisión 89) |
| `level` | `Level` | `NOT NULL` | Nivel MCER (`A1`–`B2`), inmutable tras creación |
| `title` | `String @db.VarChar(100)` | `NOT NULL` | Título de la unidad |
| `description` | `String? @db.VarChar(300)` | `NULL` | Resumen pedagógico opcional |
| `position` | `Int @default(0)` | `NOT NULL` | Orden dentro de `(organization_id, level)` |
| `archived_at` | `DateTime? @db.Timestamptz` | `NULL` | Fecha de archivo asignada por servidor |
| `created_by` | `String @db.Uuid` | `NOT NULL` | FK `User(id)` `onDelete: Restrict` (decisión 80) |
| `created_at` | `DateTime @default(now()) @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |
| `updated_at` | `DateTime @updatedAt @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |

- **Índices en `units`:** `@@index([organization_id, level, archived_at, position])`, `@@index([created_by])`.
- **Restricción SQL en la migración:** `CHECK (position >= 0)`.

### 6.2 Modificación en `Activity` (`activities`)

- Nueva columna nullable: `unit_id String? @db.Uuid @map("unit_id")`.
- Relación: `unit Unit? @relation(fields: [unit_id], references: [id], onDelete: SetNull)` (y relación inversa `activities Activity[]` en `Unit`, más `units Unit[]` en `Organization` y `units Unit[] @relation("UnitCreator")` en `User`).
- Nuevo índice en `activities`: `@@index([organization_id, unit_id])`.
- Entidades existentes sin cambios de columnas: `Assignment`, `Attempt`, `Group`, `GroupMembership`, `ExternalResource`, `Announcement`.

## 7. Interfaz

Textos en español de Colombia, conformidad WCAG 2.2 AA (decisión 133), objetivos táctiles `>= 48 × 48 px` y cero dependencias npm nuevas.

### 7.1 Panel docente (`(teacher)`, estética Kids `SPEC-15`)

- **Gestor de unidades en `/actividades`:** botón «Unidades» en la barra de acciones abre un diálogo/panel accesible (`AccessibleModal`, sin agregar entradas a `TeacherNav`) con selector de nivel `A1`–`B2`, formulario rápido de creación/edición (título + descripción opcional), lista ordenada con botones **«Subir» / «Bajar»**, conteo de actividades (`N actividades`), toggle «Mostrar archivadas» y acciones «Archivar», «Restaurar» y «Eliminar» (solo habilitada con `0` actividades). Estados: cargando, vacío (*«Aún no has creado unidades para el nivel A1. Crea la primera para organizar tus actividades.»*), error (`ErrorState`) y éxito.
- **Editor de actividad (`/actividades/nueva` y `/actividades/[id]`):** selector opcional **«Unidad (opcional)»** junto al selector de nivel en `ActivityMetadataSection`, filtrado por el `level` activo + opción «Sin unidad». Al cambiar el nivel de un borrador con unidad asignada, la selección se limpia con aviso claro.
- **Filtros y etiquetas transversales:**
  - `/actividades`: filtro por unidad (coordinado con el filtro de nivel) + badge de unidad en cada fila/tarjeta.
  - `/asignaciones` y `/grupos/[id]?tab=tareas`: filtro por unidad + badge de unidad en cada asignación.
  - `/grupos/[id]?tab=calificaciones` (`SPEC-17`): filtro por unidad en `teacher-gradebook-toolbar` que filtra columnas y se propaga a la descarga CSV.
- **`data-testid` docentes:** `teacher-units-open`, `teacher-units-modal`, `teacher-units-level-select`, `teacher-units-create-form`, `teacher-units-title-input`, `teacher-units-description-input`, `teacher-units-submit`, `teacher-unit-row-${unitId}`, `teacher-unit-move-up-${unitId}`, `teacher-unit-move-down-${unitId}`, `teacher-unit-archive-${unitId}`, `teacher-unit-restore-${unitId}`, `teacher-unit-delete-${unitId}`, `teacher-activity-unit-select`, `teacher-activities-unit-filter`, `teacher-assignments-unit-filter`, `teacher-gradebook-unit-filter`.

### 7.2 Portal del estudiante (`(student)`, Kids y Teens)

- **`/inicio` (techo `<= 2` clics intacto, [architecture §3.1](../planning/architecture-overview.md)):**
  - Bloque superior **«Misiones activas»** (Kids) / **«Actividades activas»** (Teens) siempre visible sin colapsar; cada tarjeta con unidad muestra una insignia discreta (`<span lang="en">` si corresponde al título de la unidad).
  - Sección **«Tus unidades»** (Kids, tono cálido con estrella/check y barra visual táctil) / **«Unidades del curso»** (Teens, limpio y sobrio) renderizada únicamente cuando `unitProgress.length > 0`: cada unidad usa un botón acordeón nativo (`aria-expanded`, `aria-controls`, `>= 48 × 48 px`) con doble codificación (barra + texto `3 de 4 completadas` + icono de completado cuando `completedCount === totalCount`). La primera unidad con `pendingCount > 0` inicia expandida; las ya completadas inician colapsadas.
- **`/juegos` (acceso 24/7 intacto):** cuando al menos un microjuego publicado tiene `unit !== null`, aparece un selector/chips de unidad (`Todas` + unidades presentes en los microjuegos visibles) junto al filtro de nivel `A1`–`B2` (`SPEC-12`), y cada tarjeta muestra la etiqueta de unidad.
- **`data-testid` estudiante:** `student-unit-progress-section`, `student-unit-accordion-${unitId}`, `student-unit-panel-${unitId}`, `student-card-unit-badge`, `student-games-unit-filter`.

### 7.3 Mensajes de error mapeados en UI

- `UNIT_LIMIT_REACHED`: *«Alcanzaste el límite de unidades activas permitido. Archiva alguna unidad antigua para crear otra.»*
- `UNIT_LEVEL_MISMATCH`: *«La unidad seleccionada pertenece a otro nivel MCER. Elige una unidad del mismo nivel o deja la actividad sin unidad.»*
- `UNIT_ARCHIVED`: *«Esta unidad está archivada. Restáurala o elige una unidad activa.»*
- `UNIT_HAS_ACTIVITIES`: *«Esta unidad tiene actividades vinculadas y no se puede eliminar. Puedes archivarla sin perder el historial.»*
- `UNIT_NOT_FOUND`: *«No encontramos esta unidad.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; `Unit` tiene `organization_id` directo y queda cubierta por `TenantPrismaExtension` y filtros explícitos en servicios (prohibido `findUnique` por `id` sin `organization_id`). `proxy.ts` sigue limitándose a redirigir por rol (decisión 58).
- **Anti-IDOR:** vincular `Activity.unit_id` o reordenar/modificar una unidad de otra organización responde siempre `404 UNIT_NOT_FOUND`; en `GET /me/assignments` y `GET /me/games` el `student_id` y `organization_id` salen únicamente del JWT.
- **Privacidad de menores y logs ([architecture §8.5](../planning/architecture-overview.md)):** las unidades contienen contenido curricular de la profesora, no PII de menores; `unitProgress[]` agrega únicamente conteos propios del alumno autenticado. Los logs registran solo `organizationId`, `unitId`, `level` y códigos de error.
- **Higiene en tablets compartidas y PWA (decisión 122):** `NetworkOnly` en Service Worker para `/api/v1/units*`, `/me/assignments` y `/me/games`, y vaciado completo de TanStack Query al cerrar sesión (`clearSharedDeviceSession`). Sin `dangerouslySetInnerHTML`.

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-18 RF-1: esquemas Zod de units.ts validan límites de título/descripción y retrocompatibilidad de unit y unitProgress en vistas compartidas` |
| RF-2 | Unitaria API (`schema.spec.ts`) | `SPEC-18 RF-2: schema.prisma declara 33 modelos (32 tenant con organization_id), Unit con onDelete Restrict, Activity.unit_id SetNull e índices de migración` |
| RF-3 | Integración API (PostgreSQL 18) | `SPEC-18 RF-3: UnitsModule crea, lista por nivel en orden position ASC con activitiesCount, edita título/descripción y rechaza >30 por nivel o >100 por org con 409 UNIT_LIMIT_REACHED` |
| RF-4 | Integración API (PostgreSQL 18) | `SPEC-18 RF-4: PUT /units/reorder reordena atómicamente bajo concurrencia por nivel, archive conserva actividades vinculadas, restore valida topes y DELETE rechaza con 409 UNIT_HAS_ACTIVITIES` |
| RF-5 | Integración API (PostgreSQL 18) | `SPEC-18 RF-5: ActivitiesService rechaza 422 UNIT_LEVEL_MISMATCH y 422 UNIT_ARCHIVED, hereda unit_id activo al duplicar y filtra por unitId/none en activities, assignments y gradebook` |
| RF-6 | Integración API (PostgreSQL 18) | `SPEC-18 RF-6: GET /me/assignments calcula unitProgress[] exacto con solape de GroupMembership incluyendo entregas completadas y GET /me/games expone unit sin restringir juegos 24/7` |
| RF-7 | Integración API (PostgreSQL 18) | `SPEC-18 RF-7: student recibe 403 en /units y teacher de otro tenant recibe 404 UNIT_NOT_FOUND en gestión, reorder y vinculación de actividad` |
| RF-8 | Unitaria Web + Playwright | `SPEC-18 RF-8: gestor de unidades en /actividades crea/reordena/archiva con teclado, selector en ActivityMetadataSection limpia al cambiar nivel y filtros operan en actividades, asignaciones y sábana` |
| RF-9 | Unitaria Web + Playwright | `SPEC-18 RF-9: /inicio Kids y Teens mantienen misiones activas en <= 2 clics, renderizan acordeones accesibles con X/Y completadas cuando hay unidades y /juegos filtra visualmente por unidad` |
| RF-10 | Rendimiento PG18 + Axe + Guardrails | `SPEC-18 RF-10: /me/assignments y /units responden < 500 ms con volumen, /actividades, /grupos/[id] y /inicio (Kids/Teens) logran 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** crear 2 unidades en nivel `A1`, vincular actividades, asignarlas a un grupo y comprobar en escritorio docente (`1280 px`), tablet (`800 px`) y móvil estudiante (`360 px`, Kids y Teens) que las misiones activas se inician en `<= 2` clics, el avance `X de Y` se actualiza al entregar y la higiene de logout en tablet compartida no deja estado del alumno previo.

## 10. Fuera de alcance y decisiones diferidas

- **`Assignment.unit_id` separado:** excluido por Decisión 161 (`Q18-02`) para mantener `Activity.unit_id` como fuente única de verdad.
- **Vinculación de `ExternalResource` y `Announcement` a unidades:** diferida a una iteración posterior tras validar adopción docente (`Q18-02`).
- **Prerrequisitos secuenciales entre unidades y reportes estadísticos por unidad:** diferidos a evaluación post-Ola 1.
- **Restricción de microjuegos por unidad o nivel del alumno:** excluida (decisiones 130 y 161 `Q18-03`).
- **Elementos de [CONTEXT §2.4](../.agents/CONTEXT.md):** excluidos del piloto y de esta etapa.

## 11. Preguntas abiertas

Ninguna bloqueante a la fecha de esta versión. Las tres definiciones de diseño (`Q18-01` a `Q18-03`) quedaron formalizadas por el líder del proyecto en la **Decisión 161** (Ronda 27, 2026-12-25, [CONTEXT §14](../.agents/CONTEXT.md)), sin pendientes `P-n` abiertos en [CONTEXT §15](../.agents/CONTEXT.md). La aprobación formal de esta especificación habilita el paso a `Aprobada` y el inicio de `ENG-230` a `ENG-236` ([sdd-process §6 y §7](../planning/sdd-process.md)).

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-25 | Creación de `SPEC-18` en estado `En revisión` (10 RF trazados a `ENG-230`–`ENG-236`, modelo Prisma `Unit` + `Activity.unit_id`, módulo `UnitsModule`, filtros transversales incluyendo sábana `SPEC-17`, `unitProgress[]` server-side en `<= 2` clics y filtro opcional en `/juegos` bajo Decisión 161) | Formalización SDD de la Etapa 19 — Unidades curriculares (cierre de Ola 1 del Plan Maestro SDD) |
| 2026-12-25 | Aprobación formal por el líder del proyecto (`Estado: Aprobada`) | Autorización explícita para iniciar la implementación de `ENG-230` a `ENG-236` |
| 2026-12-25 | Implementación completa (`Estado: Implementada`, `ENG-230`–`ENG-236` en `Hecho`): migración `20261225120000_spec18_curricular_units`, `UnitsModule`, filtros `unitId`, `unitProgress[]` server-side, gestor/filtros docentes, acordeones y filtro `/juegos` Kids/Teens, `manual-profesora.md` actualizado. Evidencia: `shared` 94/94, `web` 415/415, `api` 583 passed (2 skipped, 0 failed en PG18), `e2e/spec-18-units.spec.ts` 7/7 (`axe` `wcag22aa` 0 violaciones en `360`/`800`/`1280`), `check:e2e-quality` 0 violaciones, Worker `799 237` bytes gzip (`0.762 MB`), `check-guardrails.mjs --all` 0 errores. | Cierre técnico de la Etapa 19 — Unidades curriculares (pendiente validación manual en dispositivos reales para `Verificada`) |
