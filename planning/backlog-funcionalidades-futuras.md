# Upward English — Backlog evolutivo de funcionalidades (post-SPEC-16)

> **Propósito:** Banco vivo de ideas y funcionalidades inspiradas en referentes educativos tipo Classroom (**Google Classroom**, **Canvas LMS**, **Seesaw**, **ClassDojo**, **Khan Academy**, **Ellii**, **Wordwall**, **Quizizz/Blooket** y **Duolingo for Schools**) para expandir, priorizar e implementar **paulatinamente** en Upward English.
>
> **Última actualización:** 2026-12-23 (tras la redacción de [`SPEC-16 — Avisos de clase`](../specs/SPEC-16-avisos-de-clase.md), Decisión 159).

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
| **FEAT-01** | Avisos de clase (texto, enlaces, imágenes, PDFs y seguimiento de lectura) | Google Classroom (*Stream* + *Material*) | H1 | Alto | Medio | \$0 | **En spec ([`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) — `En revisión`)** |
| **FEAT-02** | Unidades / Temas (*Topics / Modules*) para organizar el currículo | Google Classroom, Canvas | H1 | Muy alto | Medio | \$0 | `Idea` |
| **FEAT-03** | Sábana de calificaciones (*Gradebook Matrix*) por grupo + Exportar CSV | Google Classroom, Khan Academy | H1 | Muy alto | Bajo–Medio | \$0 | `Idea` |
| **FEAT-04** | Vista de Grupo como "Aula completa" con sub-pestañas | Google Classroom, Canvas | H1 | Alto | Bajo–Medio | \$0 | `Idea` |
| **FEAT-05** | Feedback por nota de voz de la profesora en `/revision` | Seesaw, Ellii, Canvas SpeedGrader | H1 | Muy alto | Medio | \$0 | `Idea` |
| **FEAT-06** | Revisión ágil tipo *SpeedGrader*, banco de frases rápidas y rúbrica clicable | Canvas, Google Classroom | H1 | Alto | Bajo–Medio | \$0 | `Idea` |
| **FEAT-07** | Análisis por ítem ("Preguntas donde más falló el grupo") | Quizizz, Kahoot! | H1 | Alto | Bajo | \$0 | `Idea` |
| **FEAT-08** | Reutilización de contenido entre microjuegos (Sets de vocabulario / cambiar mecánica) | Wordwall | H2 | Muy alto | Medio | \$0 | `Idea` |
| **FEAT-09** | Comprensión auditiva (`listening`) y apoyo multimedia (audio/imagen) en actividades no-juego | Ellii, Cambridge One, Seesaw | H2 | Muy alto | Medio–Alto | \$0 | `Idea` |
| **FEAT-10** | Calendario / Agenda de entregas y clonado de asignaciones en lote entre grupos | Google Classroom, Canvas | H2 | Medio–Alto | Medio | \$0 | `Idea` |
| **FEAT-11** | Práctica inteligente ("Repasa tus errores") y meta semanal suave | Khan Academy, Duolingo for Schools | H2 | Medio–Alto | Bajo–Medio | \$0 | `Idea` |
| **FEAT-12** | Toolkit de clase en vivo para la profesora (ruleta, parejas, temporizador, consigna) | ClassDojo | H2 | Medio–Alto | Muy bajo | \$0 | `Idea` |
| **FEAT-13** | Resumen semanal opcional por correo a acudientes (*Guardian Summaries*) | Google Classroom | H3 (Fase 2) | Alto | Medio | Evaluar Resend | `Idea` |
| **FEAT-14** | Portafolio longitudinal de Speaking y mapa de dominio por 4 habilidades (Skills) | Seesaw, Khan Academy, Cambridge One | H3 (Fase 2) | Alto | Medio–Alto | \$0 | `Idea` |

---

## 3. Fichas detalladas de funcionalidades (expandibles)

### FEAT-01 — Avisos de clase (tablón unidireccional + adjuntos)
- **Estado:** En spec → [`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) (`En revisión`, Etapa 17, `ENG-210` a `ENG-216`, Decisión 159).
- **Referentes:** Google Classroom (*Stream* y *Materials*).
- **Ya cubierto en `SPEC-16`:** avisos unidireccionales profesora → toda la organización, grupos o alumnos puntuales; enlaces (`<= 5`), imágenes (`<= 2 MiB`) y PDFs (`<= 10 MiB`) en R2 privado; hasta 3 fijados; conteo y detalle de lecturas (`Leído por X de Y`); bloque en `/inicio` y vista `/avisos` con TTS en Kids.
- **Expansiones futuras diferidas (para una eventual `SPEC-16b` o fase posterior):**
  - Borradores de avisos y programación de publicación futura (`publish_at`).
  - Archivado/papelera de avisos antiguos para no borrar historial del año escolar.
  - Vinculación opcional de un aviso o material PDF a una **Unidad temática** (`FEAT-02`).

---

### FEAT-02 — Unidades / Temas (*Topics / Modules*) para organizar el currículo
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Google Classroom (*Topics* en *Classwork*), Canvas (*Modules*).
- **Problema que resuelve:** Con el crecimiento del catálogo (30–100+ actividades y asignaciones), filtrar solo por nivel `A1`–`B2` y tipo produce listas largas y planas. Tanto la profesora como los alumnos piensan en unidades temáticas (*Unit 1: Greetings & Family*, *Unit 2: Daily Routines*, *Unit 3: Past Simple*).
- **Alcance propuesto:**
  - **Datos:** nueva entidad `Unit` (`organization_id`, `level`, `title`, `description?`, `position`, `archived_at?`) con relación opcional `unit_id` en `Activity` (y opcionalmente en `Assignment`, `ExternalResource` y `Announcement`).
  - **Panel docente:** gestionar unidades (crear, renombrar, reordenar subir/bajar, archivar), filtrar `/actividades` y `/asignaciones` por unidad, y visualizar actividades agrupadas por unidad.
  - **Portal estudiante (Kids y Teens):** agrupar «Mis Misiones» en acordeones por unidad con indicador de avance (`3/4 completadas`) y opción de colapsar unidades anteriores, manteniendo las misiones activas/urgentes siempre visibles arriba (`<= 2` clics).
- **Reutilización y guardrails:** reutiliza el patrón de ordenamiento atómico `position` de `ExternalResource` (`SPEC-10`). `unit_id` debe ser nullable para 100 % retrocompatibilidad con actividades y asignaciones existentes.
- **Decisiones abiertas antes de especificar:**
  - ¿Las unidades pertenecen a un nivel MCER (`A1`–`B2`) o a un grupo concreto? *(Recomendación: por nivel MCER + organización, reutilizables entre grupos del mismo nivel).*
  - ¿Los microjuegos en `/juegos` también muestran etiqueta/filtro de unidad o se mantienen solo por nivel?

---

### FEAT-03 — Sábana de calificaciones (*Gradebook Matrix*) por grupo + Exportar CSV
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Google Classroom (*Grades*), Khan Academy (*Assignments Report*), Canvas (*Gradebook*).
- **Problema que resuelve:** Hoy, para revisar el panorama completo de entregas de un grupo, la profesora debe abrir cada asignación por separado o entrar alumno por alumno. Además, suele necesitar exportar notas a Excel/Sheets para boletines o reportes a padres.
- **Alcance propuesto:**
  - **Panel docente:** vista tabular `Alumnos (filas) × Asignaciones (columnas)` filtrable por grupo, rango de fechas y (cuando exista `FEAT-02`) unidad.
  - **Celdas con doble codificación accesible (color + símbolo + texto/tooltip):**
    - Sin iniciar (`—`), En progreso, Pendiente de revisión (enlace directo a `/revision`), Calificada `0,0–5,0` (diferenciando `>= 3,0` vs `< 3,0`), Abandonada/Vencida, Cancelada.
  - **Promedios:** columna de promedio del alumno en el rango filtrado y fila de promedio/tasa de entrega por asignación.
  - **Exportación CSV:** descarga directa en formato compatible con Excel (UTF-8 con BOM, separador configurable o `;` para locales `es-CO`, sin fórmulas inyectables tipo CSV injection).
- **Reutilización y guardrails:** consulta de solo lectura sobre `GroupMembership`, `Assignment` y `Attempt` filtrada estrictamente por `organization_id`. Cuidar paginación horizontal / ventana de asignaciones para cumplir presupuesto `< 500 ms` en Neon Free y cero desbordamiento en escritorio/tablet (`EditorialTable` con contenedor desplazable accesible `tabIndex={0}`).
- **Decisiones abiertas antes de especificar:**
  - ¿Vive como pestaña dentro de `/grupos/[id]` (`FEAT-04`), dentro de `/estadisticas`, o en ambos?
  - Cuando un alumno tuvo nuevo intento habilitado (`previous_attempt_id`), ¿la celda muestra siempre el último intento calificado con un indicador discreto de reintento?

---

### FEAT-04 — Vista de Grupo como "Aula completa" con sub-pestañas
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Google Classroom (4 pestañas del aula), Canvas LMS.
- **Problema que resuelve:** La barra lateral actual agrupa por módulo transversal (*Actividades*, *Asignaciones*, *Revisión*, *Alumnos*, *Grupos*), pero cuando la profesora gestiona múltiples cohortes necesita entrar a un grupo (`/grupos/[id]`) y tener todo lo de ese grupo en un solo lugar sin saltar entre 5 rutas.
- **Alcance propuesto:**
  - Reorganizar `/grupos/[id]` en sub-pestañas limpias con estética Kids docente (`SPEC-15`):
    1. **Resumen / Avisos** (avisos dirigidos a este grupo + botón «Publicar aviso», enlazando con `SPEC-16`).
    2. **Tareas y Unidades** (asignaciones activas y cerradas del grupo + CTA «Asignar actividad»).
    3. **Calificaciones** (sábana `FEAT-03` filtrada automáticamente al grupo).
    4. **Alumnos** (miembros actuales, último acceso/constancia y acceso a ficha).
    5. **Herramientas** (acceso opcional al *Toolkit* de `FEAT-12`).
- **Reutilización y guardrails:** conserva intactas todas las rutas actuales y el `TeacherNav` global (cero cambios destructivos de URL).
- **Decisiones abiertas antes de especificar:**
  - ¿Qué pestaña se muestra por defecto al abrir `/grupos/[id]` (*Alumnos* como hoy, o *Tareas y Unidades*)?

---

### FEAT-05 — Feedback por nota de voz de la profesora en `/revision`
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Seesaw, Ellii, Canvas SpeedGrader.
- **Problema que resuelve:** En la enseñanza de inglés (sobre todo al revisar `speaking`), corregir pronunciación o entonación solo por texto limita mucho el aprendizaje. Un audio de 15–45 segundos de la profesora modelando la frase correcta y felicitando al alumno es mucho más cercano y pedagógico.
- **Alcance propuesto:**
  - **Backend / Datos:** columna nullable `teacher_audio_asset_id` (o reutilización tipada de `MediaAsset` con `owner_role`/propósito) en `Attempt`, subida directa a R2 prefirmada desde `/revision`, confirmación con `ffprobe` y transcodificación en la cola serial existente (`ffmpeg`, `shell: false`, 1 tarea a la vez).
  - **Panel docente (`/revision`):** grabador de audio opcional (máx. 60–90 s, vista previa antes de enviar, posibilidad de regrabar o quitar) junto al comentario escrito obligatorio y los stickers.
  - **Portal estudiante (`/feedback` y detalle de intento):** reproductor accesible (`>= 48 px`, estilo Kids y Teens) para escuchar el mensaje de voz de la profesora junto al comentario y los stickers.
- **Reutilización y guardrails:** reutiliza casi el 100 % de la tubería de `speaking` (`MediaRecorder` → `upload-url` → R2 → `confirm` → cola serial `ffmpeg` → retención y borrado nocturno). Mantener el tope de duración acotado (p. ej. 90 s) para cuidar RAM de Render 512 MB y almacenamiento en R2 Free.
- **Decisiones abiertas antes de especificar:**
  - ¿El audio de feedback sigue la misma política de retención que el audio de `speaking` (30–90 días) o tiene su propio TTL?
  - ¿Aplica solo a `speaking` y `open_question`, o también a cualquier intento en pestaña «Calificados»?

---

### FEAT-06 — Revisión ágil tipo *SpeedGrader*, banco de frases rápidas y rúbrica clicable
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Canvas *SpeedGrader*, Google Classroom (*Comment Bank* + *Rubrics*).
- **Problema que resuelve:** Revisar decenas de entregas abiertas o de voz manualmente toma tiempo y lleva a escribir comentarios muy similares una y otra vez.
- **Alcance propuesto:**
  - **Navegación continua en `/revision`:** barra superior con contador (`Entrega 3 de 14`), botones `← Anterior` / `Siguiente pendiente →`, filtros rápidos por grupo y actividad, y opción «Guardar y pasar a la siguiente».
  - **Banco de frases rápidas (`FeedbackSnippet`):** chips clicables debajo del cuadro de comentario que insertan frases frecuentes editables por la profesora (incluyendo un set inicial sugerido en español para A1–B2: pronunciación, gramática, vocabulario, aliento).
  - **Rúbrica estructurada opcional (evolución de `SPEC-12`):** además de la rúbrica en texto libre ya existente, permitir criterios estructurados opcionales (p. ej. *Pronunciación*, *Vocabulario*, *Fluidez* con 3–4 niveles) donde hacer clic en cada criterio calcula y sugiere la nota en `0,0–5,0` (siempre ajustable manualmente antes de guardar).
- **Reutilización y guardrails:** respeta estrictamente la inmutabilidad de la nota tras la primera calificación (Decisión 109) y el comentario obligatorio en revisión manual.
- **Decisiones abiertas antes de especificar:**
  - ¿El banco de frases rápidas tiene tope por organización (p. ej. 50 frases) y categorías (aliento, gramática, pronunciación)?
  - Si se usa rúbrica clicable, ¿el alumno ve el desglose de niveles logrados en `/feedback` cuando `showRubricToStudent = true`?

---

### FEAT-07 — Análisis por ítem ("Preguntas donde más falló el grupo")
- **Estado:** `Idea` · **Horizonte:** H1 · **Referentes:** Quizizz Reports, Kahoot! Difficult Questions.
- **Problema que resuelve:** Un promedio grupal de `3,4` en un `fill_blank` o `exam` no revela qué tema gramatical o vocabulario concreto confundió a los estudiantes.
- **Alcance propuesto:**
  - **Backend:** endpoint de agregación (o extensión del detalle de `/api/v1/assignments/:id`) que analiza los intentos completados de `fill_blank` y `exam` y devuelve, por cada ítem/hueco: `% de acierto`, número de respuestas, y opción incorrecta más frecuente (distractor dominante).
  - **Panel docente (`/asignaciones/[id]`):** bloque «Diagnóstico por pregunta» ordenado de menor a mayor acierto, destacando visualmente los ítems con `< 60 %` de acierto para preparar el repaso de la siguiente clase.
- **Reutilización y guardrails:** cero migraciones de base de datos; se calcula a partir de `Attempt.answers` y el snapshot de configuración ya persistido. Exclusivo de `Role.teacher` (nunca expone `answer_key` al alumno ni nombres de quién falló cada pregunta en la vista resumida si no se solicita).
- **Decisiones abiertas antes de especificar:**
  - ¿Se limita inicialmente a `fill_blank` y `exam`, o también incluye un resumen similar en `/estadisticas` para los microjuegos más practicados?

---

### FEAT-08 — Reutilización de contenido entre microjuegos (*Sets* de vocabulario / cambiar mecánica)
- **Estado:** `Idea` · **Horizonte:** H2 · **Referentes:** Wordwall (*Switch Template*), Quizlet.
- **Problema que resuelve:** Crear 3 microjuegos distintos (`match`, `memory`, `timed_choice`) sobre el mismo tema (*Animals*, *Irregular Verbs*) obliga hoy a ingresar las mismas palabras, traducciones e imágenes 3 veces.
- **Alcance propuesto:**
  - **Opción A (ligera, sin entidad nueva):** acción **«Crear otro juego con este contenido»** desde el menú de una actividad `game` (`match` ↔ `memory` ↔ `timed_choice` ↔ `drag_drop`), que abre `/actividades/nueva` prellenada con el mapeo automático de ítems, clonando las imágenes R2 vía el mecanismo `CopyObjectCommand` ya construido en `SPEC-14`.
  - **Opción B (estructural):** entidad `VocabularySet` (pares palabra + definición/imagen/icono) desde la cual se generan o actualizan múltiples microjuegos.
- **Reutilización y guardrails:** aprovecha `GAME_ICON_CATALOG` y el clonado de `ActivityMediaAsset` de `SPEC-14`. Mantiene los contratos Zod vigentes de `packages/shared` sin romper microjuegos existentes.
- **Decisiones abiertas antes de especificar:**
  - ¿Empezar por la **Opción A** (conversión/clonado entre mecánicas en 1 clic, mucho más rápida) antes de evaluar si hace falta `VocabularySet`?

---

### FEAT-09 — Comprensión auditiva (`listening`) y apoyo multimedia en actividades no-juego
- **Estado:** `Idea` · **Horizonte:** H2 · **Referentes:** Ellii, Cambridge One, Seesaw.
- **Problema que resuelve:** Upward English cubre muy bien lectura, escritura y habla (`fill_blank`, `open_question`, `speaking`, `exam`), pero falta el cuarto pilar del MCER: **Listening** (escuchar un audio grabado o subido por la profesora y responder). Además, en `SPEC-14` las imágenes se limitaron a `game`, quedando diferidas para los otros tipos.
- **Alcance propuesto:**
  - **Bloque 1 (multimedia en actividades existentes):** habilitar imagen de apoyo (`ActivityMediaAsset`) y audio docente opcional en el enunciado de `fill_blank`, `open_question`, `speaking` y `exam` (ej. *"Mira la imagen y descríbela hablando"*, *"Escucha el diálogo y completa los espacios"*).
  - **Bloque 2 (actividad `listening` dedicada o modo audio):** soporte para preguntas de comprensión auditiva (opción múltiple o verdadero/falso) con reproductor accesible y botón de velocidad normal/lenta (`1.0×` / `0.8×`), ideal para niveles `A1`–`A2`.
- **Reutilización y guardrails:** reutiliza `ActivityMediaAsset` (`SPEC-14`) y la tubería de audio R2 + `ffmpeg` serial (`SPEC-07`). Audios docentes limitados a duración/peso razonables (p. ej. `<= 5 MiB` / `<= 180 s`) para proteger Render 512 MB y R2 Free.
- **Decisiones abiertas antes de especificar:**
  - ¿Conviene empezar habilitando **audio + imagen como apoyo en los 4 tipos existentes** (evitando introducir un sexto `ActivityType` inmediato) o crear un `ActivityType.listening` nuevo?

---

### FEAT-10 — Calendario / Agenda de entregas y clonado de asignaciones en lote
- **Estado:** `Idea` · **Horizonte:** H2 · **Referentes:** Google Classroom (*Calendar* + *Reuse*), Canvas (*Calendar*).
- **Problema que resuelve:** Sin vista de calendario es difícil detectar semanas sobrecargadas de tareas para un grupo. Y al abrir un nuevo grupo del mismo nivel, re-asignar 15 actividades una por una es tedioso.
- **Alcance propuesto:**
  - **Vista Calendario en `/asignaciones` (docente):** vista mensual/semanal con pills por grupo y código visual de estado, clicables al detalle de la asignación.
  - **Mini-agenda semanal en `/inicio` (estudiante Teens/Kids):** bloque claro *"Esta semana"* con los vencimientos próximos.
  - **Clonado en lote:** seleccionar varias asignaciones de un grupo origen, elegir un grupo destino y una fecha de inicio; el sistema calcula el desplazamiento de `opens_at` y `due_at` y valida atómicamente la regla de no duplicado activo (Decisión 99).
- **Reutilización y guardrails:** respetar estrictamente la regla de duplicado activo y la prohibición de éxito parcial en lotes (Decisión 99). Sin librerías pesadas de calendario que comprometan el límite de `3 MB` gzip del Worker (implementación ligera propia o fecha con utilidades nativas).
- **Decisiones abiertas antes de especificar:**
  - ¿El calendario del estudiante es solo lectura en `/inicio` o una vista dedicada?

---

### FEAT-11 — Práctica inteligente ("Repasa tus errores") y meta semanal suave
- **Estado:** `Idea` · **Horizonte:** H2 · **Referentes:** Khan Academy (*Bonus / Try again*), Duolingo for Schools.
- **Problema que resuelve:** Al equivocarse en 2 de 8 tarjetas de un microjuego, el alumno hoy debe repetir todo el juego completo para repasar justo esas 2 palabras. Y en `/progreso`, algunos niños se motivan mejor con una meta semanal corta y alcanzable.
- **Alcance propuesto:**
  - **Botón «Repasar solo las que fallé»** en la pantalla final de los microjuegos (`match`, `order_words`, `drag_drop`, `timed_choice`) cuando hubo al menos 1 error: lanza una mini-ronda de práctica local (sin generar nota ni alterar el ranking de juegos) enfocada solo en los ítems fallados.
  - **Meta semanal suave en `/progreso`:** indicador visual amigable (p. ej. *"Tu meta de la semana: 2 actividades o juegos"*) alineado con la racha semanal perdonable (Decisión 34 §9), sin penalizaciones ni ansiedad.
- **Reutilización y guardrails:** cero impacto en el cálculo de notas en servidor ni en `ProgressEvent` de ranking; refuerza la filosofía positiva de Upward English.
- **Decisiones abiertas antes de especificar:**
  - ¿La meta semanal es fija por defecto (p. ej. 2 acciones por semana) o configurable por la profesora por grupo/organización?

---

### FEAT-12 — Toolkit de clase en vivo para la profesora
- **Estado:** `Idea` · **Horizonte:** H2 · **Referentes:** ClassDojo *Toolkit*.
- **Problema que resuelve:** Durante la clase presencial o virtual (Zoom/Meet), la profesora abre herramientas externas para elegir al azar quién participa, armar parejas o proyectar un cronómetro.
- **Alcance propuesto:**
  - Modal o vista limpia **«Herramientas de clase»** accesible desde `/grupos/[id]` (usando la lista real de alumnos activos del grupo ya cargada):
    1. **Selector aleatorio de estudiante** (con modo "sin repetir hasta pasar todos").
    2. **Generador de parejas / equipos** (tamaño 2, 3 o 4, con botón «Mezclar de nuevo»).
    3. **Temporizador visual grande** (presets `1m`, `2m`, `5m`, `10m` + aviso sonoro suave usando el `sound.ts` de Web Audio API ya existente).
    4. **Consigna proyectable** (texto grande en alto contraste para compartir pantalla).
- **Reutilización y guardrails:** **100 % frontend**, cero tablas nuevas, cero endpoints nuevos, cero WebSockets, respetando `prefers-reduced-motion` y WCAG 2.2 AA.
- **Decisiones abiertas antes de especificar:**
  - ¿Basta con acceder desde `/grupos/[id]` o también desde un botón rápido en el panel docente `/inicio`?

---

### FEAT-13 — Resumen semanal opcional por correo a acudientes (*Guardian Summaries*)
- **Estado:** `Idea` · **Horizonte:** H3 (Fase 2) · **Referentes:** Google Classroom (*Guardian Summaries*).
- **Problema que resuelve:** Los padres de niños de 7–14 años quieren saber si sus hijos cumplieron sus tareas de inglés sin necesidad de tener usuario propio ni escribirle por WhatsApp a la profesora cada semana.
- **Alcance propuesto:**
  - Job semanal opcional (activable por organización y por alumno) que, si `Student.guardian_contact` es un correo válido y la profesora activó el resumen para ese alumno, envía un correo breve con: misiones completadas en la semana, misiones próximas a vencer y estado de constancia semanal (sin contraseñas ni comparaciones con otros alumnos).
- **Reutilización y guardrails:** vigilar la cuota de **Resend Free** (100 correos/día, 3 000/mes): con 30–100 alumnos son ~30–100 correos/semana (~400/mes), viable incluso en plan gratuito si se distribuye/controla en `ScheduledJobRun`. Respetar [`CONTEXT.md §9`](../.agents/CONTEXT.md): no crea entidad `Guardian` ni consentimiento legal; es un envío informativo al contacto ya registrado.
- **Decisiones abiertas antes de especificar:**
  - ¿Se deja para Fase 2 junto al rol `parent`, o se implementa antes como correo informativo sin cuentas de padres?

---

### FEAT-14 — Portafolio longitudinal de Speaking y mapa de dominio por 4 habilidades
- **Estado:** `Idea` · **Horizonte:** H3 (Fase 2) · **Referentes:** Seesaw (*Portfolios*), Khan Academy (*Mastery*), Cambridge One.
- **Problema que resuelve:** Al cabo de 6 meses de clases, es valiosísimo demostrarle a la familia y al propio niño cuánto mejoró su pronunciación y qué habilidades del inglés domina mejor.
- **Alcance propuesto:**
  - **Etiquetado por habilidad (`skill_tag`):** etiqueta opcional en actividades (`listening`, `speaking`, `reading`, `writing`, `vocabulary`, `grammar`) para mostrar un perfil visual de fortalezas/áreas a reforzar en `/estadisticas/estudiantes/[id]`.
  - **Hitos destacados de Speaking:** permitir a la profesora marcar hasta N audios por alumno como *"Muestra de portafolio"* (exentos de la purga ordinaria de 30–90 días, con tope estricto de cuota por alumno) para comparar su voz al inicio vs. meses después.
- **Reutilización y guardrails:** controlar cuota de almacenamiento en R2 Free (p. ej. máximo 5 audios destacados por alumno, ~5 MB por alumno).
- **Decisiones abiertas antes de especificar:**
  - ¿Los hitos destacados los ve también el alumno en `/progreso` ("Mi portafolio de voz") o inicialmente solo la profesora?

---

## 4. Ruta sugerida de implementación paulatina (propuesta de futuras Specs)

Para entregar valor incremental sin inflar el tamaño de cada etapa ni comprometer estabilidad en producción, las fichas pueden agruparse en bloques cohesivos:

| Etapa sugerida | Spec tentativa | Fichas incluidas | Valor principal que desbloquea |
| :---: | :---: | :--- | :--- |
| **17 (en curso)** | [`SPEC-16`](../specs/SPEC-16-avisos-de-clase.md) | `FEAT-01` | Comunicación profesora → alumnos con avisos, enlaces, imágenes, PDFs y control de lectura. |
| **18** | `SPEC-17` | `FEAT-02` + `FEAT-03` + `FEAT-04` | **Aula estilo Classroom completo:** organización por Unidades, vista de Grupo por pestañas y Sábana de calificaciones + exportar CSV. |
| **19** | `SPEC-18` | `FEAT-05` + `FEAT-06` + `FEAT-07` | **Calificación docente potenciada:** feedback por nota de voz, navegación *SpeedGrader*, frases rápidas, rúbrica clicable y análisis de preguntas más falladas. |
| **20** | `SPEC-19` | `FEAT-08` + `FEAT-11` + `FEAT-12` | **Productividad y práctica diaria:** reutilizar contenido entre microjuegos, "Repasa tus errores", meta semanal suave y Toolkit de clase en vivo. |
| **21** | `SPEC-20` | `FEAT-09` + `FEAT-10` | **4ª habilidad (Listening) y planificación:** audio/imagen en actividades no-juego (`listening`), calendario de entregas y clonado en lote entre grupos. |
| **Fase 2** | `SPEC-21+` | `FEAT-13` + `FEAT-14` + `CONTEXT §2.2` | **Academia y seguimiento a familias:** resúmenes semanales a acudientes, portafolio longitudinal de voz y dominio por 4 habilidades. |

> [!TIP]
> El orden de las Etapas 18–21 es flexible: se recomienda validar con la profesora después de activar `SPEC-16` en producción cuál dolor diario tiene mayor prioridad (por ejemplo, si le urge antes el **feedback en audio + SpeedGrader** de `SPEC-18` o la **sábana de notas + unidades** de `SPEC-17`).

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
