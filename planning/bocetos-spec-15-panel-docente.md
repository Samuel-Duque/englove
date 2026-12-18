# Bocetos visuales — SPEC-15: Diseño visual Kids para el panel docente

> **Estado:** Aprobado e implementado (vinculado a [`specs/SPEC-15-diseno-visual-kids-panel-docente.md`](../specs/SPEC-15-diseno-visual-kids-panel-docente.md) en estado `Implementada` y Decisiones `157`–`158` en `.agents/CONTEXT.md §14`, `ENG-200`–`ENG-206` en `Hecho`).
> **Prototipo interactivo HTML:** `bocetos-spec-15-panel-docente.html` (presentación navegable en navegador con las 15 pantallas interactivas, conmutador Escritorio / Móvil, pestañas y modales reales).
> **Regla rectora:** Estos bocetos **conservan al 100 % la arquitectura de UI existente** del panel docente (mismas rutas, barra lateral con 2 grupos, barra de utilidades/migas de pan, secciones, KPIs, filtros, tablas, pestañas, formularios, consola dividida, gráficos, modales y contratos `data-testid`). Únicamente adaptan el sistema visual, el dinamismo y la retroalimentación interactiva al lenguaje Kids de Upward English.

---

## 1. Sistema visual Kids aplicado al panel docente

El panel docente adopta el kit visual Kids de `apps/web/src/app/globals.css` mediante `data-teacher-shell=""` y `data-teacher-theme="kids"` en `TeacherShell` (sin montar `data-theme="kids"` en `<html>` ni aplastar modales anchos de `AccessibleModal`).

| Categoría | Token / Regla Kids en `TeacherShell` | Aplicación en el panel docente | Regla de protección para vistas densas |
| --- | --- | --- | --- |
| **Lienzo** | `--app-bg: #fff9ec` + trama de puntos `radial-gradient(circle, rgb(198 71 11 / 7%) 1px, transparent 1.5px)` cada `24px` | Fondo del espacio de trabajo y cabecera móvil | Todas las superficies de lectura, tablas, formularios e inspector conservan fondo sólido `#ffffff`. |
| **Superficies** | `--surface-1: #ffffff`, `--surface-2: #fff2d6`, `--surface-featured: #fff9e6`, degradado hero `#fff0c4 → #ffe0a3` (`130deg`) | Tarjetas principales, panel lateral (`#fff2d6`), hero de bienvenida en `/inicio`, paneles secundarios | En modales destructivos y avisos críticos se usa `#ffe6e1` con tinta `#831712` y tono serio. |
| **Tintas** | `--ink-1: #2b150a`, `--ink-2: #61361f`, `--ink-secondary: #5e3e2c` | Jerarquía tipográfica principal y secundaria (contraste WCAG 2.2 AA ≥ 4,5:1) | Sin texto decorativo de bajo contraste sobre amarillo o crema. |
| **Acentos** | `--orange: #c6470b` (hover `#a53906`), `--yellow: #ffca3a` (`#543200`), `--red: #b9251d` (`#991d16`), `--status-ok-bg: #e6f5ea` (`#14532d`) | CTAs primarios, ítem activo de navegación, badges de estado, acciones destructivas | Estados de peligro (`Eliminar`, `Cancelar asignación`, `Baja definitiva`) mantienen rojo `#b9251d` inequívoco. |
| **Bordes y sombras** | `--kids-border-strong: #4a2511` (`2px–2.5px`), sombra dura `4px 4px 0` / `5px 5px 0`, `--border-dashed: #c78e54`, `--border-soft: #e8c79b`, `--border-control: #9a7b5c` | Contenedores externos (tarjetas, marco de tabla, hero, modales, CTAs) con borde `#4a2511` y sombra dura sin difuminado; divisores de sección con `2px dashed #c78e54` | **Prohibido** aplicar borde `2.5px` + sombra dura a cada fila de tabla o ítem anidado del editor; en el interior se usa `--border-soft` (`1.5px`) sin sombra. |
| **Radios** | `--radius-card: 22px`, `--radius-btn: 14px`, pills `999px` | Tarjetas principales y modales `22px`, botones/inputs `14px`, filtros y badges `999px` | Controles compactos dentro de tablas y editor usan `10px–12px` para evitar desbordes. |
| **Tipografía** | `--font-upward-display` (`Bricolage Grotesque` 700/800) + `--font-upward-ui` (`Plus Jakarta Sans` 400–700) | Títulos, marca, botones y badges en `Bricolage Grotesque`; tablas, formularios, rúbricas e inspector en `Plus Jakarta Sans` | Se preserva `font-variant-numeric: tabular-nums` en fechas, notas (`0,0–5,0`), contadores y temporizadores (`mm:ss`). |
| **Foco y accesibilidad** | `--focus-ring: #1d4ed8` (`outline: 3px solid #1d4ed8; outline-offset: 2px–3px`) | Todo elemento interactivo y regiones desplazables (`tabIndex={0}`) | Objetivos mínimos de `48×48px` en shell, navegación y táctil (`pointer: coarse`); cero desbordamiento horizontal. |
| **Dinamismo** | Micro-interacciones táctiles (`translateY(-2px)` en hover de tarjeta, `translateY(2px)` + sombra `0 1px 0` al presionar CTA, `≤ 250ms`) | Botones táctiles, tarjetas clicables, cambio de pestañas, filtros tipo píldora | Todo movimiento se desactiva con `@media (prefers-reduced-motion: reduce)`; sin animaciones infinitas junto a formularios o calificación; sin sonido por defecto. |
| **Mascota** | `FoxExplorerIllustration` (SVG inline `aria-hidden="true"`) | Solo en el hero de bienvenida de `/inicio` (oculto en `≤ 680px`) y en estados vacíos (80–96px) | Nunca se inserta en tablas, editor de actividades ni consola de `/revision`. |
| **Aislamiento de tema** | `ActivityPreviewModal` mantiene `data-theme="kids"` / `data-theme="teens"` propio | Escenario Teens conserva fondo oscuro `#1f1916` y tokens Teens sin fuga del tema Kids docente | `AccessibleModal` respeta `max-w-3xl` y sus variantes de ancho por modal. |

---

## 2. Shell compartido del panel docente (`TeacherShell` — `ENG-200`)

**Archivos:** `apps/web/src/components/teacher-shell.tsx`, `teacher-nav.tsx`, `teacher-editorial.tsx`, `teacher-portal.module.css`, `offline-status-banner.tsx`, `pwa-update-banner.tsx`, `error-state.tsx`, `ui/modal.tsx`.

### Escritorio (`≥ 1024px`)

```text
+---------------------------+---------------------------------------------------------------+
| SIDEBAR (#FFF2D6, 224/248)| UTILITY BAR (#FFF9EC, borde inferior 2px dashed #C78E54)      |
| borde derecho 2.5px #4A25 | [Actividades / Nueva actividad]   (o estado polling en /inicio|
|                           +---------------------------------------------------------------+
| [✦ Estrella PNG]           | [Banner Offline opcional: #FFE6CC, borde 2px #C6470B, WifiOff]|
|  Upward English           +---------------------------------------------------------------+
|  (Panel Docente)          |                                                               |
| - - - 2px dashed - - - -  |   LIENZO #FFF9EC + TRAMA DE PUNTOS (max-width: 1200px)        |
|                           |                                                               |
| DOCENCIA                  |   <main id="main-content" tabIndex={-1}>                      |
| [▶ Inicio             ]   |      Contenido de la pantalla activa (1..15)                  |
|   Actividades             |   </main>                                                     |
|   Asignaciones            |                                                               |
|   Revisión                |                                                               |
|                           |                                                               |
| GESTIÓN Y SEGUIMIENTO     |                                                               |
|   Alumnos                 |                                                               |
|   Grupos                  |                                                               |
|   Estadísticas            |                                                               |
|   Contenido extra         |                                                               |
|                           |                                                               |
| - - - 2px dashed - - - -  |                                                               |
| Prof. Nombre              | +-----------------------------------------------------------+ |
| [ ↪ Cerrar sesión     ]   | | PwaUpdateBanner (sticky inferior, #FFF0C4, 2.5px #4A2511) | |
+---------------------------+---------------------------------------------------------------+
```

### Móvil (`< 1024px`)

```text
+---------------------------------------------------+
| [Emblema] Upward English (Panel Docente)  [ ☰ 48] |  <- Header #FFF2D6, 2px dashed #C78E54
+---------------------------------------------------+
| (Drawer colapsable data-open="true" al pulsar ☰)  |  <- 2 columnas en ≥600px, Escape cierra
|  DOCENCIA             | GESTIÓN Y SEGUIMIENTO     |
|  [Inicio] [Activ.]    | [Alumnos] [Grupos]        |
|  [Asign.] [Revisión]  | [Estad.]  [Cont. extra]   |
|  - - - - - - - - - - - - - - - - - - - - - - - -  |
|  Prof. Nombre         [ Cerrar sesión ]           |
+---------------------------------------------------+
| Utility bar: Migas de pan (44px touch target)     |
+---------------------------------------------------+
| <main id="main-content"> ... </main>              |
+---------------------------------------------------+
```

**Anotaciones de componentes compartidos:**
- **`TeacherNav`**: Ítem activo (`aria-current`) en píldora táctil naranja (`#c6470b`, texto blanco, `2px solid #4a2511`, sombra `2px 2px 0 #4a2511`, radio `14px`); logotipo oficial de estrella PNG transparente (`upward-star.png`, sin recuadro de fondo) junto al texto `Upward English` con degradado cálido (`.brand-wordmark`) y píldora `Panel Docente`.
- **`TeacherStatusBadge` / `EditorialBadge`**: Píldoras `999px` con borde `1.5px` y rellenos Kids (`ok`: `#e6f5ea/#14532d`, `warm`: `#fff0b3/#543200`, `accent`: `#ffe6cc/#872e06`, `danger`: `#ffe2dd/#831712`, `neutral`: `#fff2d6/#61361f`) conservando el punto de estado.
- **`EditorialTable`**: Marco exterior con `border: 2.5px solid #4a2511`, radio `22px`, sombra `4px 4px 0 #4a2511`, cabecera `#fff2d6` con divisor `2px dashed #c78e54`, filas limpias sobre `#ffffff` separadas por `1px solid #e8c79b`.
- **`EditorialConfirmDialog` / `AccessibleModal`**: Diálogo con `border: 2.5px solid #4a2511`, radio `22px`, sombra `5px 5px 0 #4a2511`, respetando `maxWidthClass` (`max-w-md`, `max-w-[540px]`, `max-w-3xl`).
- **`ErrorState` (`variant="teacher" editorial`)**: Caja `#ffe6e1`, borde `2px solid #b9251d`, radio `16px`, texto `#831712` directo (sin jerga infantil) y botón táctil `Reintentar`.

---

## 3. Bocetos de las 15 pantallas interactivas del panel docente

### Pantalla 1 — `/inicio` (Panel de inicio docente) · `ENG-201`
- **Archivos:** `apps/web/src/app/inicio/{page,inicio-client,teacher-home,inicio-loading}.tsx` · `data-testid`: `data-teacher-shell`.
- **Wireframe:**
```text
[Utility bar: ● Actualizado 14:32:10 · cada 30 s                 (↻ Refrescar)]
+-----------------------------------------------------------------------------+
| HERO CÁLIDO (#FFF0C4 -> #FFE0A3, 2.5px #4A2511, 5px 5px 0, radio 22px)      |
| Buen día, Prof. María                         [+ Nueva actividad]   (Zorro) |
| Jueves, 17 de diciembre de 2026                                      110px  |
+-----------------------------------------------------------------------------+
RECORDATORIOS PRIORITARIOS
+------------------------------------+  +------------------------------------+
| (Franja #FFF0B3 · dashed #C78E54)  |  | (Franja #FFE2DD · dashed #C78E54)  |
| Solicitudes de registro            |  | Entregas sin calificar             |
| [👤]  3                            |  | [📋]  4                            |
| Hay 3 alumnos esperando aprobación |  | Hay 4 entregas hace más de 3 días  |
| Revisar solicitudes →              |  | Nota correo cada 3 d · Ir a rev. → |
+------------------------------------+  +------------------------------------+

GRUPOS ACTIVOS                                            Ver todos los grupos →
+-----------------------------------------------------------------------------+
| Grupo                      | Alumnos activos |                              |
| - - - - - - - - - - - - - -|- - - - - - - - -|- - - - - - - - - - - - - - - |
| Kids A1 — Exploradores     |              12 |                 Ver grupo →  |
| Teens B1 — Vanguard        |               9 |                 Ver grupo →  |
+-----------------------------------------------------------------------------+

ACCESOS RÁPIDOS (grid 1 -> 2 -> 3 -> 4 cols, tarjetas táctiles con hover lift)
[📚 Actividades] [📋 Asignaciones] [✅ Revisión] [👥 Alumnos]
[🧑‍🤝‍🧑 Grupos]     [📊 Estadísticas] [🔗 Contenido extra]
```
- **Anotaciones Kids:** Hero cálido con degradado Kids y `FoxExplorerIllustration` (`aria-hidden="true"`, oculto en `≤ 680px`); tarjetas de recordatorio estilo postal con franja superior tonal (`ok`/`warm`/`danger`) y separador `2px dashed #c78e54`; tiles de accesos rápidos con ícono en recuadro `#fff2d6` borde `2px #4a2511`.
- **Estados:** Skeletons en `#fff2d6` redondeados; aviso inline de datos desactualizados si falla polling con caché previa; `ErrorState` editorial; estado vacío de grupos con marco punteado `#c78e54`, `FoxExplorerIllustration` (88px) y CTA `Crear el primer grupo`.

---

### Pantalla 2 — `/actividades` (Catálogo de Actividades) · `ENG-202`
- **Archivos:** `apps/web/src/app/(teacher)/actividades/{page,actividades-client}.tsx`, `actividades.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Catálogo de Actividades                                      [+ Crear actividad]
Diseña y gestiona actividades pedagógicas y microjuegos (niveles MCER A1–B2).

+-----------------------------------------------------------------------------+
| [Catálogo activo* | Archivadas]  Tipo: [Todos v]  Nivel: [Todos v]  18 act. |
+-----------------------------------------------------------------------------+
| (i) Archivar oculta la actividad del catálogo activo sin cancelar entregas. |
+-----------------------------------------------------------------------------+
| Título (en)             | Tipo       | Nivel | Estado      | Ver. | Acciones|
| - - - - - - - - - - - - |- - - - - - |- - - -|- - - - - - -|- - - |- - - - -|
| Animals & Colors Match  | Microjuego | (A1)  | ● Publicada | v2   | Editar · Duplicar · Archivar
| Simple Present Practice | Completar  | (A2)  | ● Publicada | v1   | Editar · Asignar · Duplicar · Archivar
| Oral Routine Draft      | Speaking   | (B1)  | ● Borrador  | v1   | Editar · Duplicar · Archivar · Eliminar
+-----------------------------------------------------------------------------+
```
- **Anotaciones Kids:** Barra de filtros en tarjeta `#ffffff` con borde `2px #4a2511` y sombra `3px 3px 0`; segmento `Catálogo activo / Archivadas` con píldoras táctiles; callout informativo en `#fff9e6` con borde punteado `#c78e54`; tabla envuelta en marco Kids (`2.5px` + `4px 4px 0`) con filas limpias y píldoras de nivel (`#ffca3a` suave) y `TeacherStatusBadge`.
- **Estados:** Skeleton 4 filas; `ErrorState` editorial; dos estados vacíos (catálogo sin actividades / filtros sin coincidencias con botón `Limpiar filtros` + `FoxExplorerIllustration`); modal `EditorialConfirmDialog` destructivo para `Eliminar borrador`.

---

### Pantalla 3 — `/actividades/nueva` (Crear Nueva Actividad) · `ENG-202`
- **Archivos:** `apps/web/src/app/(teacher)/actividades/nueva/page.tsx`, `activity-editor.tsx`, `activity-editor.module.css`, `editor/*` · `data-testid`: `teacher-visual-picker-toggle`, `teacher-visual-picker-panel`, `teacher-visual-picker-icon-grid`, `teacher-visual-picker-upload-button`.
- **Wireframe:**
```text
← Volver a actividades
Nueva actividad    [● Borrador] [Microjuego]
Diseña y publica actividades MCER (A1–B2) en menos de 10 minutos sin editar código.

+-----------------------------------------------------------------------------+
| 1. TIPO DE ACTIVIDAD (tarjetas radio táctiles; seleccionada = borde naranja)|
| [Completar] [Pregunta abierta] [Speaking] [Microjuego *] [Examen]           |
| - - - Mecánica del microjuego (si Microjuego) - - -                         |
| [Ordenar palabras *] [Emparejar] [Arrastrar] [Memoria] [Contra reloj]       |
+-----------------------------------------------------------------------------+
| 2. INFORMACIÓN BÁSICA                                                       |
| Título * [_______________________] (0/100) | Nivel MCER [A1 v] | Dur. [___] |
| Mínimo plausible (s) [____]                                                 |
+-----------------------------------------------------------------------------+
| CONTENIDO DE LA ACTIVIDAD (dinámico según tipo; ej. Microjuego / Examen)    |
| Consigna [_______________________________________________________________]  |
| +- Oración 1 (subtarjeta --border-soft 1.5px, sin sombra dura) ----------+  |
| | Texto [The dog plays in the garden] · 6 palabras          [Eliminar]   |  |
| | Apoyo visual: [🐶 Perro]  [Cambiar apoyo visual] [Quitar]              |  |
| | +- Panel GameVisualPicker (expandible) ------------------------------+ |  |
| | | [Solo texto] [Icono *] [Imagen]  | Buscar [___] | Cat. [Todas v]   | |  |
| | | [🐶][🐱][🍎][🌞][📚][🚗] ... (rejilla compacta 48px)               | |  |
| | | (En pestaña Imagen: [↑ Subir imagen] PNG/JPG/WebP <= 2 MB, 800x800)| |  |
| | +--------------------------------------------------------------------+ |  |
| +------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------+
[STICKY FOOTER (#FFF2D6, borde superior 2.5px #4A2511)]
[👁 Probar vista previa]              [Guardar borrador] [Publicar actividad]
```
- **Modal `ActivityPreviewModal` (`max-w-3xl`):**
```text
+-----------------------------------------------------------------------------+
| Previsualización Docente                                               [✕]  |
| Vista previa: no se guardan respuestas (ENG-039).                           |
| [🔊 Sonido activo]                                   [ Kids * | Teens ]     |
| +-------------------------------------------------------------------------+ |
| | data-theme="kids" (#FFF9EC / #4A2511)  O  data-theme="teens" (#1F1916!) | |
| | [Nivel A1] [Microjuego] · GameRenderer (previewMode=true) aislado       | |
| +-------------------------------------------------------------------------+ |
|                                                   [Cerrar previsualización] |
+-----------------------------------------------------------------------------+
```
- **Anotaciones Kids:** Se eliminan las 31 redeclaraciones locales de tokens en `activity-editor.module.css` para heredar de `TeacherShell`. Solo las tarjetas de paso (1, 2, Contenido) y el pie fijo llevan `2.5px solid #4a2511` + sombra dura; las oraciones, huecos y opciones internas usan `--border-soft` (`1.5px`) para mantener velocidad de edición. En `ActivityPreviewModal`, cambiar a `Teens` aplica el escenario oscuro `#1f1916` totalmente aislado del tema Kids docente.
- **Estados:** Skeleton de carga; banner de error con salto de foco (`alertRef`); aviso de normalización de pesos (`100,0 %`) en exámenes; límite de imágenes en `GameVisualPicker`.

---

### Pantalla 4 — `/actividades/[id]` (Editar / Ver Actividad) · `ENG-202`
- **Archivos:** `apps/web/src/app/(teacher)/actividades/[id]/{page,actividad-detail-client}.tsx` → `ActivityEditorComponent` · `data-testid`: mismos `teacher-visual-picker-*`.
- **Wireframe (variantes de estado sobre la arquitectura del editor):**
```text
← Volver a actividades                       Actividades / Simple Present vs Continuous
Editor de actividad
Simple Present vs Continuous    [● Publicada] [Completar espacios] Versión 2

[Banner Publicada (#FFF9E6, 2px dashed #C78E54): cambios aplican a nuevos inicios]
                                                        [Asignar a un grupo] (si no-juego)
  — O —
[Banner Archivada (#FFF0B3, 2px #4A2511): solo lectura, fieldset disabled] [Ir al catálogo]
  — O —
[Banner Conflicto ACTIVITY_HAS_ATTEMPTS (#FFE6E1, 2px #B9251D)]        [Duplicar actividad]

[Tarjeta Información básica — select Tipo bloqueado con candado 🔒]
[Tarjeta Contenido de la actividad — FillBlank / Exam / OpenQuestion / Speaking / Game]

[STICKY FOOTER]
[👁 Previsualizar]  --> Borrador:  [Publicar actividad] [Guardar cambios]
                    --> Publicada: [Guardar cambios]
                    --> Archivada: [Volver al catálogo] [↺ Restaurar al catálogo]
```
- **Anotaciones Kids:** Banners de ciclo de vida con bordes y tonos Kids diferenciados (`Publicada` crema/punteado, `Archivada` amarillo suave, `Conflicto` rojo `#ffe6e1`); mantiene todos los campos bloqueados limpiamente cuando `isArchived` está activo.
- **Estados:** `ActividadDetailSkeleton`; tarjeta 404/error (`Actividad no encontrada` + `Volver al catálogo` / `Reintentar`); conflicto por intentos existentes con CTA directo `Duplicar actividad`.

---

### Pantalla 5 — `/asignaciones` (Listado de Asignaciones) · `ENG-203`
- **Archivos:** `apps/web/src/app/(teacher)/asignaciones/{page,asignaciones-client}.tsx`, `asignaciones.module.css` · `data-testid`: ninguno específico (atención a aserciones CSS en `teacher-assignments-design.spec.ts`).
- **Wireframe:**
```text
[Banner opcional ?notice= (#E6F5EA, 2px #14532D): Asignación creada            ✕]
Asignaciones                                                 [+ Nueva asignación]
Gestiona las actividades asignadas a tus grupos y haz seguimiento al cumplimiento.

| (i) Solo se asignan actividades evaluables; los microjuegos quedan abiertos 24/7. |

+-------------------------------------------------------------------------------+
| Grupo: [Todos los grupos v]   Disponibilidad: [Todas v]     (12 asignaciones) |
+-------------------------------------------------------------------------------+
Horarios mostrados en hora de Colombia (America/Bogota).
+-------------------------------------------------------------------------------+
| Actividad        | Grupo      | Apertura     | Cierre       | Estado  | Cumpl.    |      |
| - - - - - - - - -|- - - - - - |- - - - - - - |- - - - - - - |- - - - -|- - - - - -|- - - |
| Past Simple Quiz | Kids A1    | 15 dic 08:00 | 20 dic 18:00 | Abierta | [████ ]12/15| Ver →|
| Speaking Intro   | Teens B1   | 22 dic 08:00 | 28 dic 18:00 | Progr.  | [     ] 0/9 | Ver →|
+-------------------------------------------------------------------------------+
```
- **Anotaciones Kids:** Barras de progreso de cumplimiento adoptan pista redondeada Kids (`#fff2d6`, borde `1.5px #4a2511`, relleno naranja `#c6470b` o verde `#166534` al 100 %); fechas con `tabular-nums`; badge `Programada` en tono `accent` Kids AA-verificado.
- **Estados:** Skeleton 5 filas; aviso parcial si falla el filtro de grupos; `ErrorState` editorial; estado vacío (sin asignaciones / con filtros y botón `Limpiar filtros` + `FoxExplorerIllustration`).

---

### Pantalla 6 — `/asignaciones/nueva` (Programar Nueva Asignación) · `ENG-203`
- **Archivos:** `apps/web/src/app/(teacher)/asignaciones/nueva/{page,nueva-asignacion-client,nueva-asignacion-helpers}.tsx/.ts`, `nueva-asignacion.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Nueva asignación
Selecciona una actividad publicada, uno o varios grupos y define la ventana (Colombia).
| (i) Solo aparecen los 4 tipos evaluables; los microjuegos no requieren asignación. |

+-------------------------------------------------------------------------------+
| (1) Selecciona la actividad                                    [8 disponibles]|
| Nivel MCER: [Todos v]   Tipo: [Todos v]                                       |
| +- Región desplazable (tabIndex=0) -----------------------------------------+ |
| | (●) Simple Present Practice   [Nivel A1] · Completar espacios · v1        | |
| | ( ) Daily Routine Speaking    [Nivel A2] · Expresión oral · v2            | |
| +---------------------------------------------------------------------------+ |
+-------------------------------------------------------------------------------+
| (2) Selecciona los grupos destinatarios                [Seleccionar todos]    |
| [☑ Kids A1 — 12 alumnos]   [☐ Kids A2 — 10 alumnos]   [☑ Teens B1 — 9 alumnos]|
+-------------------------------------------------------------------------------+
| (3) Ventana temporal                         [🕒 Hora Colombia America/Bogota]|
| Apertura [2026-12-18T08:00]           Cierre para empezar [2026-12-24T18:00]  |
| Regla de entrega (+24 h): Última hora para terminar -> 25 dic 2026, 18:00     |
+-------------------------------------------------------------------------------+
| RESUMEN PREVIO A GUARDAR (#FFF9E6, 2px dashed #C78E54)                        |
| Actividad: Simple Present Practice · Grupos (2): Kids A1, Teens B1 · Ventana  |
+-------------------------------------------------------------------------------+
                                             [Cancelar]  [Programar asignación]
```
- **Anotaciones Kids:** Números de paso (`1`, `2`, `3`) en círculos amarillos `#ffca3a` con borde `2px #4a2511`; opciones seleccionadas (`data-selected="true"`) destacadas con `#fff9e6` y borde `2px #c6470b`; caja de tolerancia `+24 h` con estilo callout cálido.
- **Estados:** Skeleton inicial; `ErrorState` editorial; dos tarjetas vacías prerequisito (sin actividades publicadas asignables / sin grupos activos) con `FoxExplorerIllustration` y enlaces a `/actividades/nueva` o `/grupos`; aviso de atajo `?activityId=` no disponible; errores inline por campo con foco en alerta global.

---

### Pantalla 7 — `/asignaciones/[id]` (Detalle de Asignación y Entregas) · `ENG-203`
- **Archivos:** `apps/web/src/app/(teacher)/asignaciones/[id]/{page,asignacion-detail-client,assignment-submissions}.tsx/.ts`, `asignacion-detail.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Asignaciones / Simple Present Practice
[● Abierta] [v1]                                           [Cancelar asignación]
Simple Present Practice
Completar espacios · Nivel A1 · Grupo Kids A1

[KPI Cumplimiento ] [KPI Apertura     ] [KPI Cierre       ] [KPI Tolerancia+24]
[ 12 / 15 (80%)   ] [ 15 dic 08:00    ] [ 20 dic 18:00    ] [ 21 dic 18:00    ]
[ [████████░░]    ] [                 ] [                 ] [                 ]

+-----------------------------------------------------------------------------+
| 🕒 Regla de entrega y tolerancia              [Hora Colombia America/Bogota]|
| Última hora para terminar si empezó a tiempo: 21 dic 2026, 18:00            |
+-----------------------------------------------------------------------------+
+----------------------------------+  +---------------------------------------+
| Grupo destinatario               |  | Actividad en catálogo                 |
| Kids A1 · [Activo] · 15 oblig.   |  | Completar · A1 · [Publicada]          |
| Ver ficha del grupo →            |  | Ver editor de actividad →             |
+----------------------------------+  +---------------------------------------+

Entregas de estudiantes (12 entregadas · 2 por revisar · 10 calificadas)  Ir a revisión →
+-----------------------------------------------------------------------------+
| Estudiante     | Estado       | Calificación | Fecha de entrega | Acción    |
| Sofía Ramírez  | ● Calificada | 4,6 / 5,0    | 16 dic 16:20     | Ver rev. →|
| Mateo López    | ● Por revisar| Pendiente    | 17 dic 09:10     | Revisar → |
| Lucas Gómez    | ● Sin entreg.| —            | —                | Ver ficha→|
+-----------------------------------------------------------------------------+
```
- **Modal destructivo (`¿Cancelar esta asignación?`):** `AccessibleModal` con borde `#4a2511`, sombra `5px 5px 0`, caja de consecuencias irreversibles en `#ffe6e1` borde `2px #b9251d` (tono serio, cero elementos lúdicos), foco inicial en `Volver`, botón peligro `#b9251d`.
- **Estados:** `AssignmentDetailSkeleton`; tarjeta 404/error con `Reintentar`; banner de carga parcial de entregas; estado vacío de entregas.

---

### Pantalla 8 — `/revision` (Consola de Revisión y Retroalimentación) · `ENG-204`
- **Archivos:** `apps/web/src/app/(teacher)/revision/{page,revision-client}.tsx`, `revision.module.css`, `components/{RevisionQueuePanel,RevisionInspectorPanel,revision-helpers}.tsx/.ts` · `data-testid`: `teacher-review-queue-list`, `teacher-review-queue-item-${attemptId}`, `teacher-review-immutable-score`.
- **Wireframe:**
```text
Revisión y Retroalimentación        [● Actualizado 14:32 · cada 30 s] [↻ Refrescar]
[Pendientes (4)* | Calificados (18)]  Grupo [Todos v] Tipo [Todos v] Desde [__] Hasta [__]
(En móvil: [Lista de entregas (4)* | Inspector])

+----------------------------+  +---------------------------------------------------+
| COLA DE ENTREGAS (4)       |  | INSPECTOR DE EVALUACIÓN (Intento #1 · Speaking)   |
| +------------------------+ |  | Daily Routine Talk — Mateo López · Kids A1 · Kids |
| |* Mateo López [Speaking]| |  | +- Grabación de Speaking (#FFF9E6, 2px #4A2511)-+ |
| |  Daily Routine Talk    | |  | | 🎙 0:38 / 2:00 · MP4/AAC    [⬇ Descargar audio]| |
| |  17 dic  [● Atrasada]  | |  | | [ ▶ ━━━━━━●━━━━━━ 0:14 / 0:38  🔊 ]           | |
| +------------------------+ |  | | Retención en nube: 30 días tras calificar     | |
| +------------------------+ |  | +-----------------------------------------------+ |
| |  Valeria C. [Abierta]  | |  | Respuesta + Rúbrica (badge Visible estudiante)    |
| |  My Favorite Season    | |  | Calificación (0,0–5,0): [ 4,5 ] [● Aprobado ≥3,0] |
| |  17 dic  [● Por revis.]| |  |  (o caja bloqueada 🔒 Calificación inmutable)     |
| +------------------------+ |  | Comentario [Obligatorio] (0 / 2000 caracteres)    |
|                            |  | [Textarea con sugerencia pedagógica en 3 partes]  |
|                            |  | Stickers (hasta 3 · Seleccionados: 2 / 3):        |
|                            |  | [⭐ ¡Excelente! ✓] [🎯 Muy preciso ✓] [🔥 Sigue...] |
|                            |  | Habilitar nuevo intento  [ (●) Switch ]           |
|                            |  |  -> Extender hasta [datetime-local] (si vencida!) |
|                            |  | [ Guardar revisión y retroalimentación ]          |
+----------------------------+  +---------------------------------------------------+
```
- **Anotaciones Kids:** Se eliminan las 30 redeclaraciones locales en `revision.module.css`. La tarjeta activa de la cola usa borde `2.5px #c6470b` y fondo `#fff9e6`; las demás usan `--border-soft` para no saturar la vista dividida. Los botones de stickers adoptan estilo táctil Kids **sin rotación inclinada** ni animaciones infinitas para cuidar la lectura sostenida; el reproductor `<audio controls>` y las notas `0,0–5,0` conservan contraste limpio y `tabular-nums`.
- **Estados:** Skeleton dividido; `ErrorState` independiente para cola e inspector; cola vacía con `FoxExplorerIllustration`; advertencia de audio `raw` sin convertir o audio eliminado a los 30 días; validación inline de nota y comentario obligatorio.

---

### Pantalla 9 — `/alumnos` (Gestión de Alumnos — 3 Pestañas) · `ENG-205`
- **Archivos:** `apps/web/src/app/(teacher)/alumnos/{page,alumnos-client}.tsx`, `alumnos.module.css`, `solicitudes/solicitudes.module.css` · `data-testid`: ninguno específico (atención a aserciones CSS en `teacher-locked-design.spec.ts`).
- **Wireframe:**
```text
Alumnos
Directorio de alumnos activos, solicitudes de registro y cuentas bloqueadas.
| (i) Regla contextual: auto-registro/aprobación (o bloqueo 10 intentos -> 10 min) |

[ Alumnos activos* | Solicitudes de registro (3) | Bloqueados (1) ]   Gestionar grupos →

--- PESTAÑA 1: Alumnos activos (7 cols) ---
| Nombre        | Correo          | Nivel | Grupo vigente | Segmento | Acudiente    |           |
| Sofía Ramírez | sofia@mail.com  | [A1]  | Kids A1       | [Kids]   | Ana R. · 310 | Ver ficha→|

--- PESTAÑA 2: Solicitudes de registro (6 cols) + Modal Aprobar alumno ---
| Alumno       | Correo          | Nac. / Seg.   | Acudiente  | Estado    | Acciones            |
| Tomás Pardo  | tomas@mail.com  | 2016 · Kids   | Luis Pardo | Pendiente | [Aprobar][Rechazar] |
  -> Modal Aprobar (AccessibleModal 540px): Nivel MCER*, Segmento*, Grupo inicial*, Acudiente
  -> Modal Rechazar (EditorialConfirmDialog destructivo)

--- PESTAÑA 3: Bloqueados (4 cols, reloj vivo 1s tabular-nums) ---
| Alumno / Correo           | Estado                | Bloqueada hasta          | Acción              |
| Mateo López · mateo@...   | ● Bloqueada (10 min)  | 17 dic 14:42 (06:18 rest)| [Desbloquear cuenta]|
```
- **Anotaciones Kids:** Pestañas con estilo píldora táctil Kids y contadores (`warm` en Solicitudes, `danger` en Bloqueados); tabla exterior con marco Kids y filas internas limpias; reloj regresivo `mm:ss` en `tabular-nums` con alto contraste.
- **Estados:** Skeleton 6 filas en Activos; `ErrorState` editorial por pestaña; 3 estados vacíos con `FoxExplorerIllustration`; aviso en modal de aprobación si no existen grupos activos.

---

### Pantalla 10 — `/alumnos/[id]` (Ficha del Alumno) · `ENG-205`
- **Archivos:** `apps/web/src/app/(teacher)/alumnos/[id]/{page,alumno-detail-client}.tsx`, `components/{StudentDetailCards,StudentDetailModals}.tsx`, `student-detail.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Alumnos / Sofía Ramírez
Sofía Ramírez    [Nivel MCER A1] [Segmento Kids]                  [Ver estadísticas →]

+------------------------------------------------------------------------------------+
| 1. Datos personales y acudiente                                     [Editar datos] |
| Nombre: Sofía Ramírez · Nac.: 2016-05-12 · Acudiente: Ana Ramírez · 310 555 0101   |
| (Alterna inline a formulario de edición con Guardar / Cancelar)                    |
+------------------------------------------------------------------------------------+
| 2. Grupo asignado                                                                  |
| Grupo actual: Kids A1  | Destino: [Kids A2 v]  [Cambiar de grupo]                  |
| Historial de membresías: Tabla 4 cols (Grupo | Ingreso | Salida | Vigente/Finaliz.)|
+------------------------------------------------------------------------------------+
| 3. Seguridad y soporte de acceso                                                   |
| Correo de acceso: sofia@mail.com                                                   |
| [Enviar enlace de recuperación de contraseña]   [Cambiar correo de acceso]         |
+------------------------------------------------------------------------------------+
| 4. Zona de peligro (borde 2.5px #B9251D, relleno #FFE6E1 — serio, sin mascota)     |
| La baja elimina de forma definitiva cuenta, respuestas y audios.                   |
| [Dar de baja al estudiante]                                                        |
+------------------------------------------------------------------------------------+
```
- **4 Modales (`StudentDetailModals`):**
  1. `Cambiar correo de acceso` (`AccessibleModal`, checkbox obligatorio de verificación de identidad).
  2. `Confirmar baja definitiva` (`AccessibleModal`, lista de 4 impactos irreversibles + input de texto exacto `ELIMINAR` que desbloquea el botón rojo).
  3. `Pérdida definitiva de reintentos` (`AccessibleModal` ante `UNCONSUMED_RETRY_WARNING`, lista actividades afectadas + `Confirmar traslado definitivo`).
  4. `Recuperación de contraseña` (`ConfirmDialog`).
- **Estados:** `StudentDetailSkeleton` (4 tarjetas); tarjeta 404; errores parciales de grupos/membresías.

---

### Pantalla 11 — `/grupos` (Directorio de Grupos) · `ENG-205`
- **Archivos:** `apps/web/src/app/(teacher)/grupos/{page,grupos-client}.tsx`, `grupos.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Grupos                                                               [+ Nuevo grupo]
Organiza tus grupos y consulta sus alumnos vigentes.

[Formulario colapsable Crear grupo: Nombre [____________]  [Cancelar] [Crear grupo]]

[ Activos* | Archivados | Todos ]                                         (4 grupos)

+----------------------------------------------------------------------------------+
| Nombre del grupo      | Estado   | Alumnos vigentes | Acciones                   |
| - - - - - - - - - - - |- - - - - |- - - - - - - - - |- - - - - - - - - - - - - - |
| Kids A1 — Explorad.   | ● Activo |               12 | Ver detalle → · Renombrar · Archivar · Eliminar |
| [Input inline rename] | ● Activo |                9 | [Cancelar] [Guardar]       |
+----------------------------------------------------------------------------------+
```
- **Anotaciones Kids:** Formulario inline de creación en tarjeta `#fff9e6` borde `2px dashed #c78e54`; filtros en píldoras táctiles; acciones de fila compactas (`10px` radio) para evitar saltos bruscos de línea.
- **Estados:** `GroupsLoading`; alerta enfocable con atajo `Ir a Alumnos` cuando se intenta archivar un grupo con alumnos vigentes; estado vacío con `FoxExplorerIllustration`; `EditorialConfirmDialog` para archivar y eliminar.

---

### Pantalla 12 — `/grupos/[id]` (Detalle del Grupo) · `ENG-205`
- **Archivos:** `apps/web/src/app/(teacher)/grupos/[id]/{page,grupo-detail-client}.tsx`, `grupo-detail.module.css` · `data-testid`: ninguno específico.
- **Wireframe:**
```text
Grupos / Kids A1 — Exploradores
Kids A1 — Exploradores   [● Activo]  12 alumnos activos
[Renombrar] [Ver asignaciones] [Ver estadísticas] [Archivar grupo] [Eliminar grupo]

[Formulario colapsable Renombrar grupo (si activo)]
| Antes de archivar: traslada primero a sus alumnos activos desde su ficha. |

+----------------------------------------------------------------------------------+
| Alumnos miembros vigentes (12)                                                   |
| Nombre          | Correo          | Nivel MCER | Segmento | Acción               |
| Sofía Ramírez   | sofia@mail.com  | A1         | Kids     | Ver ficha →          |
| Mateo López     | mateo@mail.com  | A1         | Kids     | Ver ficha →          |
|                                                         [Anterior] [Siguiente]   |
+----------------------------------------------------------------------------------+
```
- **Anotaciones Kids:** Cabecera con jerarquía clara separando acciones neutras (`Renombrar`, `Ver asignaciones`, `Ver estadísticas`) de acciones de ciclo de vida (`Archivar`, `Eliminar` en rojo); callout punteado informativo cuando `activeCount > 0`.
- **Estados:** `GroupDetailLoading`; error 404 + `Volver a grupos`; lista vacía para grupo activo o archivado; `ConfirmDialog` destructivo para archivar/eliminar.

---

### Pantalla 13 — `/estadisticas` (Estadísticas y Desempeño — 4 Pestañas) · `ENG-206`
- **Archivos:** `apps/web/src/app/(teacher)/estadisticas/{page,estadisticas-client}.tsx`, `estadisticas.module.css`, `components/{OverviewTab,GroupsTab,LeaderboardsTab,stats-formatters}.tsx` · `data-testid`: `stats-kpi-average-score`, `stats-kpi-completion-rate`, `stats-inactive-alerts`, `stats-inactive-alert-card`, `stats-leaderboard-privacy-banner`, `stats-leaderboard-level-filters`.
- **Wireframe:**
```text
Estadísticas y Desempeño            [● Actualizado 14:32 · cada 30 s] [↻ Refrescar]
Periodo: [Últimos 7 d | Últimos 30 d* | Últimos 90 d | Personalizado] (Desde/Hasta)
[ Vista General* | Por Grupo | Leaderboard de Notas | Ranking de Juegos ]

--- PESTAÑA 1: Vista General ---
[Alumnos: 28][Activos: 24][Promedio: 4,2][Cumpl.: 86%][Tiempo: 14h 20m][Riesgo: 2]
+ Alumnos en riesgo (≥ 14 días inactivos) (#FFE6E1, borde 2px #B9251D) -----------+
| [Lucas Gómez · Kids A1 · A1 · 18 días]  [Elena Ruiz · Teens B1 · B1 · 15 días]  |
+---------------------------------------------------------------------------------+
[Tabla 8 cols: Desglose por Nivel MCER A1–B2]  [Tabla 8 cols: Comparativa Grupos]

--- PESTAÑA 2: Por Grupo ---
Grupo: [Kids A1 v]   Tendencia comparada: [Cada 30 días* | Semanal (7 días)]
[6 KPI cards del grupo]
+ Desempeño académico del grupo (0,0–5,0) — SVG GroupScoreTrendChart -------------+
| 5,0 -------------------------------------------------                           |
| 3,0 - - - - - - ●───● - - - - - - - - - (Umbral 3,0, #C78E54 dashed)            |
| 0,0 ____________●____________________________________ (trazo #C6470B, puntos)   |
+---------------------------------------------------------------------------------+
[Callout Práctica en Juegos (#FFF9E6, 2px dashed #C78E54): 3 mini-KPIs + tabla]
[Tabla 10 cols ordenable (aria-sort): Alumno, Nivel, Seg., Prom., Tend., Sem., Racha, Cumpl., Tiempo, Últ.]

--- PESTAÑA 3 (Leaderboard de Notas) & PESTAÑA 4 (Ranking de Juegos) ---
| 🔒 Aviso de confidencialidad docente (#FFF0B3, borde 2px #4A2511)               |
Nivel: [Todos* | A1 | A2 | B1 | B2]    Grupo: [Todos los grupos v]
[Tabla 9 cols (Notas) o 10 cols (Juegos) — filas top 3 con acento suave #FFF9E6]
```
- **Anotaciones Kids:** Los colores hexadecimales fijos de `GroupScoreTrendChart` se alinean a tokens Kids (`#4a2511` / `#61361f` ejes, `#c78e54` línea punteada `3,0`, `#c6470b` curva y puntos con aro `#ffffff`). Las tablas de 8–10 columnas conservan `Plus Jakarta Sans`, `tabular-nums`, desplazamiento horizontal accesible (`tabIndex={0}`) y filas sin sombras duras.
- **Estados:** Skeleton 6 KPIs + tabla; banner de error con `Reintentar ahora`; mensajes vacíos en gráfico y tablas.

---

### Pantalla 14 — `/estadisticas/estudiantes/[id]` (Ficha Estadística Individual) · `ENG-206`
- **Archivos:** `apps/web/src/app/(teacher)/estadisticas/estudiantes/[id]/{page,estudiante-stats-client}.tsx`, `estudiante-stats.module.css` · `data-testid`: `offline-undelivered-attempts-section`.
- **Wireframe:**
```text
Estadísticas / Sofía Ramírez
Sofía Ramírez   [Nivel A1] [Kids] Kids A1 · Registro 10/10/2026
                                   [Ver ficha de alumno →] [↻ Refrescar] [cada 30 s]

Filtros: Desde [___] Hasta [___] Tipo [Todos v] Nivel [Todos v] [Limpiar filtros]

=== RENDIMIENTO (Umbral de aprobación 3,0) ===
[Prom. alumno: 4,6] [Prom. grupo: 4,1] [Tasa aprob.: 92%] [Completadas: 12]
[Tabla 8 cols: Evolución de notas (0,0–5,0) — Actividad, Tipo, Nivel, Intento, Nota, Estado, Obs., Fecha]
[Desglose por tipo de actividad]       [Desglose por nivel MCER]

=== CONSTANCIA ===
[Racha vigente: 6 sem.] [Perdón: Disponible] [Cumplimiento: 92%] [Tiempo: 3h 40m]
+ Calendario de constancia — Últimas 12 semanas ISO (Hora Bogotá) ----------------+
| [2026-W40  3 ent. Activa ✓] [2026-W41  0 ent. Perdón 🛡️] ... [2026-W51 En curso ⏳]|
+---------------------------------------------------------------------------------+
[Desglose tiempo de estudio: Por Día | Por Semana* | Por Mes + tabla 3 cols]
[Callout opcional: ⚠ Entregas que no llegaron a tiempo (offline-undelivered-...)]

=== PRÁCTICA EN JUEGOS (#FFF9E6, borde 2px dashed #C78E54) ===
[Partidas: 19] [Juegos distintos: 5] [Tiempo práctica: 52 min]
[Tabla 4 cols: Desglose por mecánica]  [Tabla 5 cols: Historial cronológico]
```
- **Anotaciones Kids:** Las 12 tarjetas semanales del calendario adoptan el lenguaje de sellos Kids (`Activa ✓` `#e6f5ea`, `Perdón aplicado 🛡️` `#fff0b3`, `En curso ⏳` `#ffe6cc`, `Inactiva` `#fff2d6`) sobre bordes suaves `--border-soft` para mantener legibilidad compacta; se unifican los 7 tokens locales de `estudiante-stats.module.css` con `TeacherShell`.
- **Estados:** Skeletons de identidad, 4 métricas y 12 semanas; tarjeta de error con `Reintentar` y `Volver a estadísticas`; mensajes vacíos por sección.

---

### Pantalla 15 — `/contenido-extra` (Contenido Extra) · `ENG-201`
- **Archivos:** `apps/web/src/app/(teacher)/contenido-extra/{page,contenido-extra-client}.tsx`, `contenido-extra.module.css` · `data-testid`: `teacher-extra-hidden-banner`, `teacher-extra-visibility-toggle`.
- **Wireframe:**
```text
[Banner opcional si oculto (#FFF0B3, 2px dashed #C78E54): Sección oculta] [Habilitar sección]

Contenido Extra          [✓ Visible para estudiantes] [4 / 200 enlaces] [+ Nuevo enlace]
Enlaces externos para que los estudiantes practiquen inglés.

Filtros: [ Todos* | General | Nivel A1 | Nivel A2 | Nivel B1 | Nivel B2 ]

+----------------------------------------------------------------------------------+
| (1) British Council — Kids Songs  [Nivel A1]       [Subir ↑][Bajar ↓]            |
|     Canciones cortas con letra · learnenglishkids.britishcouncil.org             |
|                                                    [Abrir ↗] [Editar] [Eliminar] |
+----------------------------------------------------------------------------------+
| (2) Cambridge Dictionary          [General]        [Subir ↑][Bajar ↓]            |
|     Diccionario ilustrado · dictionary.cambridge.org                             |
|                                                    [Abrir ↗] [Editar] [Eliminar] |
+----------------------------------------------------------------------------------+
```
- **Modales:** `AccessibleModal` (`Nuevo / Editar enlace`: título, URL `https://` validada, nivel, descripción) y `ConfirmDialog` destructivo (`¿Eliminar enlace?`).
- **Anotaciones Kids:** Insignia numérica de posición `(1)` en pastilla amarilla `#ffca3a` borde `2px #4a2511`; píldoras de filtro por nivel y toggle de visibilidad táctiles; lista con filas tipo ficha en `#ffffff` dentro de bordes limpios.
- **Estados:** `ContenidoExtraSkeleton` / `ResourceSkeleton`; alerta de capacidad `200 / 200`; `ErrorState` editorial independiente (flags / catálogo / filtro); estado vacío con `FoxExplorerIllustration` y CTA `Agregar primer enlace`.

---

## 4. Rutas de redirección y fronteras de alcance

- **4 rutas de redirección en servidor dentro de `(teacher)/` (no renderizan interfaz propia):**
  1. `/contenidos` → redirige a `/actividades`
  2. `/contenidos/onboarding` → redirige a `/actividades/nueva`
  3. `/alumnos/solicitudes` → redirige a `/alumnos?tab=requests`
  4. `/alumnos/bloqueados` → redirige a `/alumnos?tab=locked`
- **Fuera de alcance de estos bocetos (pantallas públicas o de sistema compartidas):** `/`, `/login`, `/registro`, `/recuperar-contrasena`, `/recuperar`, `/restablecer/[token]`, `/terminos`, `/offline` y boundaries raíz `error.tsx`/`global-error.tsx`/`not-found.tsx`. El banner global `PwaUpdateBanner` sí adapta su presentación cuando se monta dentro de `TeacherShell` (`body:has([data-teacher-shell])`).
