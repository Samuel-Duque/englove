# SPEC-15 — Diseño visual Kids para el panel docente

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | Etapa 16 — Diseño visual Kids para el panel docente |
| Tareas | ENG-200 a ENG-206 |
| Referencias | CONTEXT §2.4, §3, §5.1–§5.2, §6, §8, §10, §11.2, §14 (decisiones 15, 16, 20, 34, 51, 58, 82, 107, 122, 128, 133, 141, 143, 149, 150, 155, 157, 158), §16–§17 · architecture §3.1–§3.3, §3.6–§3.8, §10.3, §11.3, §12, §14.11 · SPEC-01, SPEC-03, SPEC-04, SPEC-07, SPEC-08, SPEC-09, SPEC-10, SPEC-11, SPEC-14 · `planning/bocetos-spec-15-panel-docente.md` |
| Aprobada por / fecha | Líder del proyecto · 2026-12-17 |

## 1. Contexto y objetivo

El portal del estudiante Kids (7–10 años) usa un lenguaje visual cálido y táctil —lienzo crema con trama de puntos, tarjetas redondeadas con bordes firmes y sombras duras desplazadas, divisores discontinuos y pastillas expresivas— mientras que el panel de la profesora (`TeacherShell` y sus 15 pantallas interactivas) mantiene el estilo editorial neutro definido inicialmente en [CONTEXT §8](../.agents/CONTEXT.md) y [architecture §3.3](../planning/architecture-overview.md).

Esta especificación materializa la **Decisión 157** (Ronda 25, 2026-12-17, [CONTEXT §14](../.agents/CONTEXT.md)) para adaptar el panel docente completo al sistema visual Kids, haciéndolo más cálido, dinámico e interactivo sin sacrificar legibilidad ni velocidad en computador ([CONTEXT §3](../.agents/CONTEXT.md)). El cambio es estrictamente visual en `apps/web`: conserva el 100 % de la arquitectura de pantallas, rutas, grupos de navegación, flujos, `data-testid`, conformidad WCAG 2.2 AA (decisión 133), aislamiento Kids/Teens en `ActivityPreviewModal` (`SPEC-14`) y presupuesto de Cloudflare Workers Free (`<= 3 MB` gzip, decisiones 149 y 150). Los bocetos de las 15 pantallas viven en [`planning/bocetos-spec-15-panel-docente.md`](../planning/bocetos-spec-15-panel-docente.md).

## 2. Alcance

- **Incluye:**
  - Sistema compartido de tokens Kids en `TeacherShell`, navegación (`TeacherNav`, `TeacherBreadcrumbs`), `PwaUpdateBanner`, `TeacherOfflineStatusBanner`, `TeacherEditorial`, `ErrorState` y `AccessibleModal` preservando anchos `max-w-3xl` y copia docente (`ENG-200`).
  - Adaptación visual Kids de las **15 pantallas interactivas activas** del panel docente:
    - `/inicio` y `/contenido-extra` (`ENG-201`).
    - `/actividades`, `/actividades/nueva`, `/actividades/[id]`, `GameVisualPicker` y aislamiento de `ActivityPreviewModal`, eliminando redeclaraciones locales de tokens en `activity-editor.module.css` (`ENG-202`).
    - `/asignaciones`, `/asignaciones/nueva` y `/asignaciones/[id]` (`ENG-203`).
    - `/revision` (cola, inspector, audio, stickers y switch de reintento), eliminando redeclaraciones locales en `revision.module.css` (`ENG-204`).
    - `/alumnos` (3 pestañas), `/alumnos/[id]` (4 tarjetas y 4 modales), `/grupos` y `/grupos/[id]` (`ENG-205`).
    - `/estadisticas` (4 pestañas y `GroupScoreTrendChart` SVG) y `/estadisticas/estudiantes/[id]` (calendario 12 semanas), pruebas E2E/`axe` `wcag22aa` en las 15 pantallas (actualizando aserciones CSS en `teacher-assignments-design.spec.ts` y `teacher-locked-design.spec.ts`) y verificación de bundle Worker (`ENG-206`).
- **No incluye (y dónde se cubre):**
  - Rutas compartidas `(public)` (`/`, `/login`, `/recuperar-contrasena`, `/restablecer/[token]`, `/terminos`; `SPEC-02`/`SPEC-13`) y `/offline` (`SPEC-09`): permanecen en su estilo actual.
  - Redirecciones de servidor sin UI (`/contenidos`, `/contenidos/onboarding`, `/alumnos/solicitudes`, `/alumnos/bloqueados`): se mantienen intactas.
  - Cambios en `apps/api`, Prisma, `packages/shared`, `proxy.ts`, CSP, scoring, roles o permisos.
  - `age_segment`/`can_switch_interface`/`PATCH /api/v1/me/interface` en docentes (`SPEC-02`/`SPEC-05`), TTS en controles docentes (`SPEC-09`), nuevas dependencias npm, `domMax`/prop `layout` ni elementos fuera del piloto ([CONTEXT §2.4](../.agents/CONTEXT.md)).

## 3. Requisitos funcionales

**RF-1 — Tokens visuales Kids en `TeacherShell`, navegación, banners y componentes base.** ENG-200; decisiones 20, 51, 58, 133, 157; architecture §3.1, §3.3, §3.6, §3.7.

- **Dado** una profesora autenticada en cualquier ruta envuelta por `TeacherShell` (`apps/web/src/components/teacher-shell.tsx`)
  **Cuando** se renderiza la interfaz en escritorio (`>= 1024 px`), tablet (`800 × 1280`) o móvil (`390 × 844`)
  **Entonces** `TeacherShell` mantiene `data-teacher-shell=""` y añade `data-teacher-theme="kids"` (sin colocar `data-theme="kids"` en `TeacherShell` ni en `<html>`), aplica los tokens canónicos Kids (`#fff9ec` con trama de puntos `24 px`, superficies `#ffffff`/`#fff2d6`/`#fff9e6`, tintas `#2b150a`/`#61361f`, acentos `#c6470b`/`#ffca3a`/`#b9251d`/`#14532d`, borde `#4a2511`, divisor discontinuo `#c78e54`, borde suave `#e8c79b`, foco `#1d4ed8` de `3 px`), resuelve la colisión semántica de `--border-strong` (`#cbb499` editorial vs. `#4a2511` Kids) mapeando explícitamente los tokens en `.shell`, conserva `resolveUserSegment()` / `syncUserSegment('teacher')` intactos (manteniendo copia docente directa en `PwaUpdateBanner` y `TeacherOfflineStatusBanner`), y estiliza `TeacherNav` (mismos 2 grupos `Docencia` y `Gestión y seguimiento`, 8 enlaces, `UpwardCompassEmblem` táctil, enlace activo en pastilla naranja con sombra `2px 2px 0 #4a2511`, drawer móvil con `Escape` y retorno de foco, `Cerrar sesión`), `TeacherBreadcrumbs`, `TeacherStatusBadge` (14 tipos), `EditorialBadge` (5 tonos), `EditorialTable` (`role="region"`, `tabIndex={0}`), `ErrorState variant="teacher" editorial` y `PwaUpdateBanner` vía `:global(body):has([data-teacher-shell])`.
- **Dado** cualquier modal docente sobre `AccessibleModal` (`EditorialConfirmDialog`, `ConfirmDialog`, `ActivityPreviewModal` con `max-w-3xl`)
  **Cuando** se abre dentro de `TeacherShell`
  **Entonces** adopta el marco táctil Kids (`2.5px solid #4a2511`, radio `22px`, sombra `5px 5px 0 #4a2511`) sin que `[data-theme="kids"] .student-modal { max-width: 480px }` recorte anchos amplios (`max-w-3xl` u otros `dialogClassName`), y conserva trampa de foco, `Escape`, `data-initial-focus` y bloqueo `isPending`.

**RF-2 — Jerarquía visual en vistas densas, tipografía legible y semántica seria en modales destructivos.** ENG-200 a ENG-206; decisiones 133, 157; architecture §3.3, §10.3.

- **Dado** cualquier vista docente con tablas, formularios extensos o paneles divididos
  **Cuando** se aplica el diseño visual Kids
  **Entonces** títulos, botones principales y pastillas usan `Bricolage Grotesque` (`--font-upward-display`) mientras tablas, inputs y formularios densos conservan `Plus Jakarta Sans` (`--font-upward-ui`) y `tabular-nums` en notas (`0,0–5,0`), fechas y contadores; bordes de `2px`–`2.5px solid #4a2511` y sombras duras (`4px 4px 0` / `5px 5px 0`) se reservan a contenedores exteriores y botones CTA (`0 3px 0 #4a2511` con hundimiento `translateY(2px)` solo si `prefers-reduced-motion: no-preference`), usando `--border-soft` (`#e8c79b`) o `--border-control` (`#9a7b5c`) sin sombra en filas internas e ítems repetidos; se prohíben rotaciones decorativas (`±1.5deg`), bucles infinitos (`repeat: Infinity`) y botones TTS en etiquetas docentes; y todo modal destructivo o irreversible (cancelación, rechazo, eliminación, cambio de correo, baja con `ELIMINAR`, `UNCONSUMED_RETRY_WARNING`) usa semántica roja de alto contraste (`#b9251d`, `#ffe6e1`/`#831712`) sin ilustraciones festivas ni confeti.

**RF-3 — Adaptación visual Kids de `/inicio` y `/contenido-extra`.** ENG-201; decisiones 124–126, 157; SPEC-01, SPEC-10.

- **Dado** la profesora en `/inicio` (`apps/web/src/app/inicio/teacher-home.tsx`)
  **Cuando** la vista carga con datos, vacía, desactualizada o con error
  **Entonces** conserva `TeacherShell`, barra de utilidades (sondeo 30 s Bogotá + `Refrescar`), hero cálido (`#fff0c4` → `#ffe0a3`, borde `2.5px`, sombra `5px 5px 0`) con `Buen día, {name}`, CTA `Nueva actividad` y `FoxExplorerIllustration` opcional (`aria-hidden="true"`, oculta `<= 680 px`, Q-03), 2 tarjetas KPI (`Solicitudes de registro`, `Entregas sin calificar`), tabla `Grupos activos`, cuadrícula `Accesos rápidos` (7 destinos) y estados de carga, vacío y error alineados al kit Kids.
- **Dado** la profesora en `/contenido-extra`
  **Cuando** alterna visibilidad, filtra por nivel, crea, edita, reordena o elimina enlaces
  **Entonces** conserva `teacher-extra-hidden-banner`, `teacher-extra-visibility-toggle`, `{total} / 200 enlaces` (`tabular-nums`), 6 pastillas de filtro, lista reordenable (`Subir ↑`/`Bajar ↓`, `Abrir ↗`, `Editar`, `Eliminar`), modal `https://` y diálogo destructivo `¿Eliminar enlace?` con estética Kids.

**RF-4 — Adaptación visual Kids del catálogo/editor de actividades, `GameVisualPicker` y aislamiento de `ActivityPreviewModal`.** ENG-202; decisiones 66, 140, 155, 157; SPEC-03, SPEC-14.

- **Dado** `/actividades`, `/actividades/nueva`, `/actividades/[id]` y sus hojas CSS (`actividades.module.css`, `activity-editor.module.css`)
  **Cuando** se aplica el sistema visual Kids
  **Entonces** se eliminan las redeclaraciones locales de paleta editorial en `activity-editor.module.css` y los hexadecimales fijos de los esqueletos Suspense para heredar los tokens de `TeacherShell`; `/actividades` conserva conmutador `Catálogo activo`/`Archivadas`, filtros, tabla de 6 cols (`lang="en"`) y diálogo destructivo de borrador; `/actividades/nueva` y `/actividades/[id]` conservan los 5 tipos de actividad, 5 mecánicas, `promptCursorRef`, normalización `100,0 %`, modo archivado solo lectura, duplicación ante `ACTIVITY_HAS_ATTEMPTS`, pie fijo sin tapar campos y `GameVisualPicker` con `teacher-visual-picker-toggle`, `teacher-visual-picker-panel`, `teacher-visual-picker-icon-grid` y `teacher-visual-picker-upload-button`.
- **Dado** `ActivityPreviewModal` abierto desde `/actividades/nueva` o `/actividades/[id]`
  **Cuando** la profesora alterna entre `Kids` y `Teens`
  **Entonces** el modal conserva `max-w-3xl`, ningún selector docente invade `[data-theme="kids"]` ni `[data-theme="teens"]` dentro de `.previewStage`, el modo `Teens` preserva su escenario oscuro `#1f1916` (`.previewStageTeens`) y su HUD arcade sin filtraciones, y mantiene `0` llamadas a `/api/v1/attempts`.

**RF-5 — Adaptación visual Kids de `/asignaciones`, `/asignaciones/nueva` y `/asignaciones/[id]`.** ENG-203; decisiones 98, 99, 151, 157; SPEC-04.

- **Dado** la profesora gestionando asignaciones en `/asignaciones`, `/asignaciones/nueva` y `/asignaciones/[id]`
  **Cuando** consulta, programa o cancela una asignación
  **Entonces** `asignaciones.module.css`, `nueva-asignacion.module.css` y `asignacion-detail.module.css` consumen los tokens Kids de `TeacherShell`; `/asignaciones` preserva `?notice=`, callout de microjuegos, filtros en URL, tabla de 7 cols y barra `Cumplimiento` (`tabular-nums`); `/asignaciones/nueva` preserva los 3 pasos (`data-selected="true"` contrastado, selección de grupos, fechas Bogotá `+24 h`), `Resumen previo a guardar`, vacíos de prerrequisito y foco en errores; y `/asignaciones/[id]` preserva los 4 KPI, tarjetas de contexto, tabla `Entregas de estudiantes`, `partialNotice` y modal destructivo serio `¿Cancelar esta asignación?`.

**RF-6 — Adaptación visual Kids de `/revision` eliminando redeclaraciones locales de tokens.** ENG-204; decisiones 108–111, 157; SPEC-07.

- **Dado** la profesora en `/revision` (`revision-client.tsx`, `RevisionQueuePanel`, `RevisionInspectorPanel`, `revision.module.css`)
  **Cuando** revisa o califica entregas en escritorio (`>= 1024 px`) o móvil (`390 × 844`)
  **Entonces** se eliminan las redeclaraciones locales de paleta editorial en `revision.module.css` para heredar los tokens Kids de `TeacherShell`; se preservan el split-pane de desplazamiento independiente sin overflow a `1024 px`/`1280 px`, el conmutador móvil, sondeo 30 s, pestañas `Pendientes`/`Calificados`, 4 filtros, `teacher-review-queue-list`, `teacher-review-queue-item-${attemptId}`, `teacher-review-immutable-score`, `<audio controls>` legible y operable por teclado (raw/MP4 + descarga + retención 30 días), rúbrica/historial `<details>`, nota `0,0–5,0` (`tabular-nums`), comentario (2000 chars), hasta 3 stickers (`aria-pressed`, sin inclinación) y switch `role="switch"` de reintento.

**RF-7 — Adaptación visual Kids de `/alumnos`, `/alumnos/[id]`, `/grupos` y `/grupos/[id]`.** ENG-205; decisiones 63, 77, 93, 96, 131, 157; SPEC-02, SPEC-03, SPEC-05.

- **Dado** la profesora administrando alumnos y grupos en `/alumnos`, `/alumnos/[id]`, `/grupos` y `/grupos/[id]`
  **Cuando** navega por pestañas, fichas, membresías o modales administrativos
  **Entonces** `alumnos.module.css`, `solicitudes.module.css`, `student-detail.module.css`, `grupos.module.css` y `grupo-detail.module.css` adoptan los tokens Kids de `TeacherShell`; `/alumnos` preserva sus 3 pestañas en URL (`students`, `requests`, `locked`), contador vivo `mm:ss restantes` (`tabular-nums`), `Desbloquear cuenta`, modal `Aprobar alumno` y diálogo destructivo `Rechazar solicitud`; `/alumnos/[id]` preserva sus 4 tarjetas y 4 modales serios (correo, baja con texto `ELIMINAR`, `UNCONSUMED_RETRY_WARNING`, recuperación); y `/grupos` y `/grupos/[id]` preservan formularios inline, filtros, atajo `Ir a Alumnos`, paginación y modales de archivo/eliminación.

**RF-8 — Adaptación visual Kids de `/estadisticas` y `/estadisticas/estudiantes/[id]`.** ENG-206; decisiones 112–115, 132, 137, 157; SPEC-08, SPEC-11.

- **Dado** la profesora analizando métricas en `/estadisticas` y `/estadisticas/estudiantes/[id]`
  **Cuando** filtra periodos, cambia entre las 4 pestañas o revisa la ficha individual
  **Entonces** `estadisticas.module.css` y `estudiante-stats.module.css` heredan los tokens Kids preservando tablas desplazables de 8–10 cols (`tabIndex={0}`, `aria-sort`, `tabular-nums`, sin overflow de página), los 7 `data-testid` (`stats-kpi-average-score`, `stats-kpi-completion-rate`, `stats-inactive-alerts`, `stats-inactive-alert-card`, `stats-leaderboard-privacy-banner`, `stats-leaderboard-level-filters`, `offline-undelivered-attempts-section`), los banners de confidencialidad y el calendario ISO de 12 semanas; y el SVG `GroupScoreTrendChart` (`stats-formatters.tsx`) reemplaza sus hexadecimales fijos por tokens de alto contraste Kids conservando la escala `0,0–5,0`, la línea discontinua `3,0` y su `role="img"` con `aria-label`.

**RF-9 — Redirecciones de servidor, fronteras excluidas y preservación arquitectónica.** ENG-200 a ENG-206; decisiones 58, 141, 143, 157; architecture §3.1, §3.2.

- **Dado** el mapa completo de rutas de `apps/web`
  **Cuando** se entrega la Etapa 16
  **Entonces** las 4 redirecciones de servidor bajo `(teacher)/` (`/contenidos` → `/actividades`, `/contenidos/onboarding` → `/actividades/nueva`, `/alumnos/solicitudes` → `/alumnos?tab=requests`, `/alumnos/bloqueados` → `/alumnos?tab=locked`) mantienen su redirección sin UI propia; `(public)` y `/offline` conservan su diseño actual; todas las rutas docentes conservan hojas RSC `page.tsx` + `*-client.tsx`, TanStack Query y `react-hook-form` + Zod; y no se modifica ningún archivo en `apps/api/`, `packages/shared/` ni `apps/web/src/proxy.ts`.

**RF-10 — Compuertas WCAG 2.2 AA, pruebas E2E actualizadas, movimiento reducido y bundle Worker.** ENG-206; decisiones 82, 133, 149, 150, 155, 157; CONTEXT §16; SPEC-09.

- **Dado** el monorepo tras completar `ENG-200` a `ENG-206`
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, Playwright + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** las 15 pantallas docentes y `ActivityPreviewModal` (`Kids`/`Teens`) logran `0` violaciones `axe` `wcag22aa`, `0` overflow horizontal en `1280 × 800`, `800 × 1280` y `390 × 844`, contraste `>= 4.5:1` texto / `>= 3:1` controles y foco `#1d4ed8`, objetivos `>= 48 × 48 px` en navegación/móvil (`>= 24 × 24 px` / `40–44 px` en controles inline de escritorio) y degradación `<= 150 ms` con `prefers-reduced-motion: reduce`; `teacher-assignments-design.spec.ts` y `teacher-locked-design.spec.ts` actualizan sus aserciones exactas de color CSS a los tokens Kids manteniendo `tabular-nums` y contraste AA; el Worker comprimido se mantiene `<= 3 MB` gzip (objetivo `<= 1.2 MB` gzip, cero dependencias npm nuevas); y `check-guardrails.mjs` finaliza con `0` errores.

## 4. Reglas de negocio

1. **Cero regresiones funcionales (Decisión 157):** no cambian rutas, permisos, flujos, cálculo de notas en servidor (`0,0–5,0`), estrellas de práctica, timestamps del servidor ni contratos `data-testid`.
2. **Aislamiento de 4 riesgos técnicos:**
   - Atributo dedicado `data-teacher-theme="kids"` (nunca `data-theme="kids"` en `TeacherShell` ni `<html>`), evitando el recorte `max-width: 480px` de `.student-modal` sobre modales docentes `max-w-3xl`, protegiendo `resolveUserSegment()` para mantener copia docente en `PwaUpdateBanner`/`TeacherOfflineStatusBanner`, e impidiendo filtraciones sobre `ActivityPreviewModal` (`[data-theme="teens"]` `#1f1916` y `[data-theme="kids"]`).
   - Herencia única de tokens desde `TeacherShell` en los 15 módulos CSS docentes, eliminando la colisión de `--border-strong` y las redeclaraciones locales en `activity-editor.module.css`, `revision.module.css` y `estudiante-stats.module.css`.
3. **Densidad y seriedad operativa:** marcos exteriores y CTA con bordes `2–2.5 px` y sombras duras; filas internas e ítems de editor con `--border-soft`/`--border-control` y `Plus Jakarta Sans` + `tabular-nums`; modales destructivos en rojo de alto contraste sin mascota ni confeti.
4. **Movimiento, mascota y audio (Decisión 158 — Q-02 y Q-03):** transiciones CSS/Tailwind ligeras (`<= 250 ms`, sin nuevas dependencias npm ni cambios en `SPEC-14 RF-6`) respetando `prefers-reduced-motion`; `FoxExplorerIllustration` solo en hero de `/inicio` y estados vacíos (`aria-hidden="true"`, oculta `<= 680 px`, nunca en tablas ni inspector); sonido y confeti desactivados por defecto sin interferir con el audio de `/revision` y sin TTS.
5. **Presupuesto de plan gratuito (Decisiones 149 y 150):** cero paquetes npm nuevos y Worker `<= 3 MB` gzip (objetivo `<= 1.2 MB` gzip, base `0.727 MB` gzip).

## 5. Contrato de API

No aplica — cambio exclusivamente visual en `apps/web` sin altas, bajas ni modificaciones en endpoints `/api/v1` de `apps/api` ni esquemas de `packages/shared`. `PATCH /api/v1/me/interface` sigue reservado a estudiantes habilitados (`SPEC-02`/`SPEC-05`), y la aplicación docente es incondicional con `data-teacher-theme="kids"` (Decisión 158, Q-06).

## 6. Modelo de datos

No aplica — no se crean ni alteran tablas, columnas, enums ni migraciones en `apps/api/prisma/schema.prisma`. El docente no incorpora `age_segment` ni `can_switch_interface`, y `apps/api/test/schema.spec.ts` conserva sus 27 modelos.

## 7. Interfaz

Se conservan los 2 grupos de navegación en `TeacherNav` (`Docencia`: Inicio, Actividades, Asignaciones, Revisión; `Gestión y seguimiento`: Alumnos, Grupos, Estadísticas, Contenido extra — `<= 2` clics desde `/inicio`), prioridad de computador con soporte táctil y los bocetos detallados en [`planning/bocetos-spec-15-panel-docente.md`](../planning/bocetos-spec-15-panel-docente.md).

### 7.1 Las 15 pantallas docentes interactivas

| # | Ruta | Tarea | Adaptación visual Kids y estados clave |
| --- | --- | --- | --- |
| 1 | `/inicio` | `ENG-201` | Hero cálido (`#fff0c4` → `#ffe0a3`) con saludo, CTA y `FoxExplorerIllustration` opcional; barra 30 s + `Refrescar`; 2 KPI táctiles; tabla `Grupos activos`; `Accesos rápidos` (7 destinos); esqueletos, aviso desactualizado, vacío y `ErrorState`. |
| 2 | `/actividades` | `ENG-202` | Cabecera + `Crear actividad`; alertas; filtros (`Catálogo activo`/`Archivadas`, Tipo, Nivel); callout; tabla 6 cols (`lang="en"`, `TeacherStatusBadge`); modal destructivo borrador; esqueletos, 2 vacíos y `ErrorState`. |
| 3 | `/actividades/nueva` | `ENG-202` | Editor de 5 tipos/5 mecánicas heredando tokens Kids (sin redeclaración local), ítems con `--border-soft`, `GameVisualPicker` (`teacher-visual-picker-*`), pie fijo y `ActivityPreviewModal` (`max-w-3xl`, `Teens` `#1f1916` aislado). |
| 4 | `/actividades/[id]` | `ENG-202` | Editor #3 con breadcrumb, versión, banner publicada (`Asignar a un grupo`), archivada solo lectura, duplicación `ACTIVITY_HAS_ATTEMPTS`, `ActividadDetailSkeleton` y tarjeta 404/error. |
| 5 | `/asignaciones` | `ENG-203` | Aviso `?notice=`, callout microjuegos, filtros URL (`Grupo`, `Disponibilidad`), nota Bogotá, tabla 7 cols con barra `Cumplimiento` (`tabular-nums`) y `TeacherStatusBadge`; esqueletos, vacíos y `ErrorState`. |
| 6 | `/asignaciones/nueva` | `ENG-203` | 3 pasos en tarjetas táctiles (radio `data-selected="true"`, grid de grupos, fechas Bogotá `+24 h`) + `Resumen previo a guardar`; esqueletos, vacíos de prerrequisito/filtro y foco en errores. |
| 7 | `/asignaciones/[id]` | `ENG-203` | Breadcrumb, cabecera + `Cancelar asignación`, 4 KPI, callout, 2 tarjetas de contexto, tabla `Entregas de estudiantes`, `partialNotice`, 404/error y modal destructivo serio `¿Cancelar esta asignación?`. |
| 8 | `/revision` | `ENG-204` | Split 2 paneles (escritorio) y conmutador móvil heredando tokens Kids; sondeo 30 s, pestañas `Pendientes`/`Calificados`, 4 filtros, cola (`teacher-review-queue-*`) e inspector (`<audio controls>`, rúbrica, `<details>`, nota `0,0–5,0`/`teacher-review-immutable-score`, comentario, 3 stickers sin inclinación, `role="switch"`). |
| 9 | `/alumnos` | `ENG-205` | Callout contextual, 3 pestañas URL (`Alumnos activos`, `Solicitudes de registro`, `Bloqueados`), tablas 7/6/4 cols, contador `mm:ss restantes` (`tabular-nums`), `Desbloquear cuenta`, modal `Aprobar alumno` y `EditorialConfirmDialog` de rechazo. |
| 10 | `/alumnos/[id]` | `ENG-205` | Breadcrumb, cabecera + `Ver estadísticas →`, 4 tarjetas (`Datos personales y acudiente`, `Grupo asignado` + historial, `Seguridad y soporte de acceso`, `Zona de peligro`) y 4 modales serios (correo, `ELIMINAR`, `UNCONSUMED_RETRY_WARNING`, recuperación). |
| 11 | `/grupos` | `ENG-205` | Cabecera + `+ Nuevo grupo`, formulario inline, 3 filtros, tabla 4 cols con renombrado inline, atajo `Ir a Alumnos` y modales de archivo/eliminación; esqueleto, error y vacío. |
| 12 | `/grupos/[id]` | `ENG-205` | Breadcrumb, cabecera con acciones, renombrado inline, callout, tabla 5 cols de miembros vigentes paginada (`Anterior`/`Siguiente`) y modales `ConfirmDialog`; esqueleto, 404/error y vacío. |
| 13 | `/estadisticas` | `ENG-206` | Sondeo 30 s, periodo (`7d`/`30d`/`90d`/Personalizado), 4 pestañas ARIA, KPIs, alertas de inactividad, `GroupScoreTrendChart` SVG con tokens Kids y línea `3,0`, tablas 8–10 cols (`aria-sort`, `tabular-nums`, `stats-*`) y banners de confidencialidad. |
| 14 | `/estadisticas/estudiantes/[id]` | `ENG-206` | Breadcrumb, cabecera, 4 filtros y 3 secciones: `Rendimiento`, `Constancia` (calendario 12 semanas + tiempos + `offline-undelivered-attempts-section`) y `Práctica en juegos`; esqueletos, error y vacíos. |
| 15 | `/contenido-extra` | `ENG-201` | `teacher-extra-hidden-banner`, `teacher-extra-visibility-toggle`, `{total} / 200 enlaces`, 6 filtros de nivel, lista reordenable (`Subir ↑`/`Bajar ↓`), modal `https://` y diálogo destructivo `¿Eliminar enlace?`. |

### 7.2 Redirecciones, fronteras y accesibilidad

- **4 redirecciones de servidor sin UI:** `/contenidos` → `/actividades`, `/contenidos/onboarding` → `/actividades/nueva`, `/alumnos/solicitudes` → `/alumnos?tab=requests`, `/alumnos/bloqueados` → `/alumnos?tab=locked`.
- **Rutas compartidas y `PwaUpdateBanner`:** `(public)` y `/offline` quedan fuera de alcance; `PwaUpdateBanner` se estiliza únicamente dentro de `TeacherShell` (`:global(body):has([data-teacher-shell])`) manteniendo copia docente directa (`user-segment.ts`, Q-04).
- **Textos y WCAG 2.2 AA (decisión 133):** se conservan todos los textos vigentes en español de Colombia (`architecture §3.6`), contraste `>= 4.5:1` / `>= 3:1`, foco `#1d4ed8`, `aria-hidden="true"` en ilustraciones, `lang="en"` en contenido en inglés, cero overflow y degradación con `prefers-reduced-motion: reduce`.

## 8. Seguridad y privacidad

- **Autorización y tenant ([architecture §4.3](../planning/architecture-overview.md), [CONTEXT §16](../.agents/CONTEXT.md)):** sin cambios en `proxy.ts`, guards de NestJS (`JwtAuthGuard` → `RolesGuard` → `TenantContext`) ni filtrado por `organization_id`.
- **Datos de menores y observabilidad ([architecture §8.5](../planning/architecture-overview.md)):** sin campos nuevos de PII, sin PII en logs ni Sentry, y sin cambios en R2 privado ni confidencialidad de rankings (`SPEC-08`, `SPEC-11`).
- **Tablets compartidas y XSS (`SPEC-09`, decisión 122):** `Cerrar sesión` conserva `logoutSharedDevice` (IndexedDB, caché y `queryClient.clear()`); cero tokens en almacenamiento web del navegador, cero `dangerouslySetInnerHTML`, cero `'use cache'` en datos autenticados y CSP (`csp.ts`) intacta.
- **Frontera de microjuegos (`SPEC-06 RF-1`, `SPEC-14 RF-9`):** `components/activities/` mantiene prohibidos `lib/api` y `@tanstack/react-query`, y `ActivityPreviewModal` mantiene `previewMode = true`. Mapa de controles (`architecture §8.1`) sin alteraciones.

## 9. Pruebas

Pruebas automatizadas con prefijo `SPEC-15 RF-n:`:

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Web + Playwright | `SPEC-15 RF-1: TeacherShell monta data-teacher-theme="kids" sin data-theme="kids", preserva copia docente en PwaUpdateBanner/TeacherOfflineStatusBanner, navega en escritorio/móvil y AccessibleModal respeta max-w-3xl sin recorte a 480px` |
| RF-2 | Unitaria Web + Playwright | `SPEC-15 RF-2: vistas densas usan Plus Jakarta Sans y tabular-nums sin sombras duras internas, omiten animaciones infinitas/TTS y conservan semántica roja de alto contraste en modales destructivos` |
| RF-3 | Playwright (desktop + mobile) | `SPEC-15 RF-3: /inicio y /contenido-extra aplican diseño Kids en hero, KPIs, accesos rápidos, filtros y reordenamiento preservando teacher-extra-hidden-banner y teacher-extra-visibility-toggle` |
| RF-4 | Playwright + Unitaria Web | `SPEC-15 RF-4: /actividades, /actividades/nueva y /actividades/[id] heredan tokens sin redeclaración local, preservan teacher-visual-picker-* y ActivityPreviewModal aísla data-theme="teens" (#1f1916) y Kids sin llamadas a /attempts` |
| RF-5 | Playwright (desktop + mobile) | `SPEC-15 RF-5: /asignaciones, /asignaciones/nueva y /asignaciones/[id] aplican tokens Kids preservando los 3 pasos y resumen, tolerancia +24 h, barra Cumplimiento y modal destructivo de cancelación` |
| RF-6 | Playwright (desktop + mobile) | `SPEC-15 RF-6: /revision hereda tokens sin redeclaración local, preserva split-pane sin overflow a 1024px, audio controls, teacher-review-*, stickers sin inclinación y switch de reintento` |
| RF-7 | Playwright (desktop + mobile) | `SPEC-15 RF-7: /alumnos (3 pestañas y contador mm:ss tabular-nums), /alumnos/[id] (4 tarjetas y 4 modales incluido ELIMINAR), /grupos y /grupos/[id] aplican estilo Kids sin regresiones` |
| RF-8 | Playwright + Unitaria Web | `SPEC-15 RF-8: /estadisticas (4 pestañas y GroupScoreTrendChart SVG con tokens Kids y línea 3,0) y /estadisticas/estudiantes/[id] (calendario 12 semanas) preservan los 7 data-testid y cero overflow` |
| RF-9 | Integración Web + Playwright | `SPEC-15 RF-9: las 4 redirecciones de servidor bajo (teacher)/ redirigen sin UI propia, (public) y /offline conservan su estilo y no hay cambios en API/Prisma/proxy.ts` |
| RF-10 | Build + Playwright Axe + Guardrails | `SPEC-15 RF-10: las 15 pantallas docentes y ActivityPreviewModal pasan axe wcag22aa con 0 violaciones y 0 overflow en 1280×800/800×1280/390×844, prefers-reduced-motion <= 150 ms, teacher-assignments-design y teacher-locked-design pasan con tokens Kids, Worker <= 3 MB gzip y check-guardrails.mjs arroja 0 errores` |

**Validación manual en dispositivos reales (para pasar a `Verificada`):** recorrer las 15 pantallas con la profesora en computador (`1280 × 800`), tablet (`800 × 1280`) y móvil (`390 × 844`), revisando legibilidad en `/actividades/nueva`, `/revision` (con audio) y `/estadisticas`, claridad de modales destructivos en `/alumnos/[id]` y contraste del preview `Teens` en `ActivityPreviewModal`.

## 10. Fuera de alcance y decisiones diferidas

- **Rutas compartidas `(public)` y `/offline`:** fuera de alcance (`SPEC-02`, `SPEC-09`, `SPEC-13`).
- **Preferencia persistida de tema docente en backend o `localStorage`:** excluida en el alcance vigente (`Q-06` resuelta por Decisión 158: aplicación incondicional mediante `data-teacher-theme="kids"` en `TeacherShell`).
- **TTS en controles docentes y `domMax`/prop `layout`:** excluidos (`CONTEXT §5.2`, decisiones 149, 150, 155).
- **Cambios de arquitectura de información, nuevas pantallas o elementos de [CONTEXT §2.4](../.agents/CONTEXT.md):** fuera de alcance (incluido consentimiento legal, decisión 36).

## 11. Preguntas abiertas

### Conflictos resueltos por Decisión 157 y sub-decisiones cerradas por Decisión 158

La **Decisión 157** (Ronda 25, 2026-12-17, [CONTEXT §14](../.agents/CONTEXT.md)) aprueba la adaptación visual Kids del panel docente y sustituye las cláusulas de tema exclusivamente neutro en [CONTEXT §8](../.agents/CONTEXT.md), [architecture §3.1 y §3.3](../planning/architecture-overview.md), [SPEC-03 §7](./SPEC-03-gestor-de-contenidos.md) y [SPEC-04 §7](./SPEC-04-asignacion.md). Mediante la **Decisión 158** (Ronda 25, 2026-12-17), el líder del proyecto aceptó las propuestas `Q-01` a `Q-06` y aprobó los 15 bocetos de [`planning/bocetos-spec-15-panel-docente.md`](../planning/bocetos-spec-15-panel-docente.md), sin preguntas bloqueantes ni pendientes `P-n` abiertos:

| # | Pregunta | Resolución vigente | Responsable | Estado | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q-01 | Aprobación de los 15 bocetos visuales de [`planning/bocetos-spec-15-panel-docente.md`](../planning/bocetos-spec-15-panel-docente.md) bajo la macro-decisión ya aprobada (`Decisión 157`) | Aprobar los 15 bocetos visuales preservando el 100 % de pantallas, navegación, flujos y `data-testid` | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |
| Q-02 | Alcance de animaciones en `(teacher)`: CSS/Tailwind puro vs. `motion/react` | CSS/Tailwind puro (`<= 250 ms`, desactivado con `prefers-reduced-motion`, cero crecimiento JS y sin tocar `SPEC-14 RF-6`) | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |
| Q-03 | Mascota (`FoxExplorerIllustration`/`GameFoxMascot`), sonido (`sound.ts`) y confeti (`confetti.ts`) en `(teacher)` (Decisiones 107 y 155) | `FoxExplorerIllustration` discreta en hero `/inicio` y estados vacíos (`aria-hidden="true"`, oculta `<= 680 px`, nunca en tablas ni inspector); sonido/confeti desactivados por defecto (sin interferir con `/revision`) y sin TTS | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |
| Q-04 | Tono de textos en `ErrorState`, `PwaUpdateBanner`, `TeacherOfflineStatusBanner` y estados vacíos (`architecture §3.6/§3.7`, `SPEC-01 §7`, `SPEC-09 §7`) | Estilo visual Kids manteniendo intacto el copy docente directo en español de Colombia y `resolveUserSegment()` | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |
| Q-05 | Frontera de rutas compartidas `(public)`/`/offline` y adaptación visual de `PwaUpdateBanner` dentro de `TeacherShell` | Mantener `(public)` y `/offline` fuera de alcance en su estilo actual y adaptar `PwaUpdateBanner` visualmente solo dentro de `TeacherShell` | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |
| Q-06 | Aplicación incondicional del diseño Kids en `TeacherShell` frente a un conmutador Neutro/Kids | Aplicación incondicional con `data-teacher-theme="kids"` en `TeacherShell`, sin cambios en API, Prisma ni `localStorage` | Líder del proyecto | Resuelta (Decisión 158, 2026-12-17) | — |

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-17 | Creación del borrador inicial de `SPEC-15`: 10 RF trazados a `ENG-200`–`ENG-206`, reglas de densidad y aislamiento técnico, 15 pantallas interactivas y 4 redirecciones, plan de pruebas y preguntas `Q-01`–`Q-06` bajo Decisión 157 | Redacción de `SPEC-15` (Etapa 16 — Diseño visual Kids para el panel docente) para revisión y aprobación del líder junto con `planning/bocetos-spec-15-panel-docente.md` |
| 2026-12-17 | Cierre de `Q-01`–`Q-06` y aprobación de los 15 bocetos de `planning/bocetos-spec-15-panel-docente.md` (Decisión 158); `SPEC-15` pasa a `Aprobada` | Confirmación del líder del proyecto habilitando la implementación de `ENG-200` a `ENG-206` |
| 2026-12-17 | Implementación completa de `ENG-200` a `ENG-206`; `SPEC-15` pasa a `Implementada` (`apps/web` Vitest 402/402, `packages/shared` 82/82, Playwright E2E + `axe` WCAG 2.2 AA 118/118, Worker `0.822 MB` gzip, `lint` y `typecheck` 0 errores, `guardrails` 0 errores, `check:e2e-quality` 0 violaciones) | Entrega integral de la Etapa 16; pendiente validación manual en dispositivos reales con la profesora para `Verificada` |
