# SPEC-12 — Mejoras pedagógicas, retroalimentación y progreso

| Campo | Valor |
| --- | --- |
| Estado | Verificada |
| Etapa | 13 — Mejoras pedagógicas, retroalimentación y progreso |
| Tareas | ENG-170, ENG-171, ENG-172, ENG-173, ENG-174, ENG-175, ENG-176 |
| Referencias | CONTEXT §5.1–§5.4, §7.2–§7.3, §8, §10, §14 (decisiones 101, 108, 111, 130, 132, 137, 152, 153), §16 · architecture §3.1, §3.6, §4.3–§4.4, §5.3, §6.2–§6.5, §7.5–§7.7, §8, §10.3, §13 · SPEC-03, SPEC-05, SPEC-06, SPEC-07 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-16 |

## 1. Contexto y objetivo

Tras el lanzamiento de Upward English en `https://upwardenglish.app`, la revisión pedagógica A1–B2 (Sesión 07) y la ronda de decisiones del líder (CONTEXT §14, decisiones 152 y 153) identificaron un conjunto cohesivo de mejoras de alto impacto educativo para la profesora y para los estudiantes Kids (7–10 años) y Teens (11–14+ años).

Esta especificación consolida esas mejoras sin alterar la escala colombiana `0,0–5,0`, la inmutabilidad de notas ni el acceso libre a microjuegos: enriquece el recibo de corrección, incorpora rúbricas opcionales con visibilidad controlada para el alumno en `speaking` y `open_question`, añade explicaciones pedagógicas reveladas solo tras el cierre definitivo en `fill_blank` y `exam`, convierte `/progreso` en una guía comprensible de insignias, racha y estrellas, agrega un filtro visual opcional por nivel en `/juegos`, habilita consignas editables en microjuegos y unifica el vocabulario Kids bajo «Mis Misiones».

## 2. Alcance

- **Incluye:**
  - Recibo de corrección enriquecido en `fill_blank`, `exam` y las cinco mecánicas de `game` (`PROP-01`).
  - Campo `rubric` opcional en `speaking` (`PROP-02`) y selector opcional `showRubricToStudent` en `open_question` y `speaking` (`DEC-PED-03`).
  - Campo opcional `explanation` por ítem en `fill_blank` y `exam`, visible al estudiante solo tras el cierre definitivo sin reintentos pendientes (`PROP-05`).
  - Catálogo de insignias pendientes en `/progreso` excluyendo `anniversary_5`, más guía visual de racha semanal, escudo de perdón y umbrales de estrellas (`PROP-03`, `DEC-PED-06`).
  - Filtro visual opcional por nivel `A1`–`B2` en `/juegos` manteniendo acceso libre a todos los microjuegos publicados (`PROP-04`, `DEC-PED-06`).
  - Campo editable opcional `instructions` en `GameEditor.tsx` (`S07-04`, `DEC-PED-01`), mejoras de detección bilingüe `es-CO`/`en-US` en `speech.ts` (`DEC-PED-01`, `DEC-PED-02`), ayudas orientativas no bloqueantes en editor y `/revision` (`DEC-PED-04`, `DEC-PED-05`), unificación de copy Kids bajo «Mis Misiones» (`DEC-PED-06`) y actualización documental (rúbrica, manual docente y skill CEFR).
- **No incluye (y dónde se cubre):**
  - Corrección del denominador por solape en `/asignaciones/[id]` (`PROP-S11-02`, ya cubierta en enmienda de [SPEC-04](./SPEC-04-asignacion.md)).
  - Inicio de sesión con Google (`QOL-01`, se especificará en `SPEC-13`).
  - Upgrade audiovisual, `motion/react`, sonidos polifónicos, iconos e imágenes R2 en microjuegos (`QOL-02`, se especificará en `SPEC-14`).
  - Texto legal definitivo de Términos y Condiciones (`terminos/page.tsx`, pendiente con la clienta).
  - Cualquier elemento de [CONTEXT §2.4](../.agents/CONTEXT.md#24-explícitamente-fuera-del-piloto--decidido) (tiempo real, leaderboard público de alumnos, IA en runtime, pagos).

## 3. Requisitos funcionales

**RF-1 — Recibo de corrección enriquecido en `fill_blank` y `exam`.** ENG-170; decisión 153 (`PROP-01`), SPEC-05.

- **Dado** un estudiante que completa un intento de `fill_blank` o `exam`
  **Cuando** visualiza la pantalla de resultado (`AttemptReceiptView` / `CorrectionFeedback`)
  **Entonces** ve, por cada ítem y hueco, el enunciado con la opción que eligió marcada como «Correcto» o «Incorrecto» (en lugar de solo «Espacio 1: Correcto»), y **nunca** recibe ni visualiza la respuesta correcta (`answer_key`) ni el identificador de la opción correcta.

**RF-2 — Recibo de corrección legible en microjuegos.** ENG-170; decisión 153 (`PROP-01`), SPEC-06.

- **Dado** un estudiante que completa una partida de `match`, `order_words`, `drag_drop` o `timed_choice`
  **Cuando** visualiza el recibo de corrección tras finalizar
  **Entonces** `CorrectionFeedback` traduce los UUIDs de `submitted` y `expected` a sus textos legibles (pareja esperada, oración ordenada, destino esperado u opción correcta), conservando el resumen de parejas encontradas e intentos fallidos en `memory` y las estrellas de práctica (`0–3`) sin mostrarlas como nota académica.

**RF-3 — Rúbrica opcional y visibilidad controlada en `speaking` y `open_question`.** ENG-171; decisiones 152 (`DEC-PED-03`) y 153 (`PROP-02`), SPEC-03 y SPEC-07.

- **Dado** la profesora creando o editando una actividad `speaking` o `open_question`
  **Cuando** rellena opcionalmente `rubric` (máx. 2000 caracteres, sin HTML) y selecciona opcionalmente `showRubricToStudent` (`false` por defecto)
  **Entonces** el servidor persiste ambos valores y la profesora siempre ve `rubric` en `/revision` y vista previa; si `showRubricToStudent === true` y `rubric` no está vacío, el estudiante ve el bloque «Criterios de evaluación» dentro del runner de la actividad; si `showRubricToStudent === false`, el servidor omite `rubric` de la vista pública del estudiante.

**RF-4 — Explicación pedagógica por ítem revelada solo tras el cierre definitivo.** ENG-172; decisión 153 (`PROP-05`), SPEC-03 y SPEC-05.

- **Dado** la profesora editando una actividad `fill_blank` o `exam`
  **Cuando** escribe opcionalmente `explanation` (máx. 1000 caracteres, sin HTML) en uno o más ítems
  **Entonces** el servidor guarda `explanation` en la configuración del detalle y la **omite estrictamente** de `toPublicConfig`, `RuntimeView`, `POST /attempts/:id/complete` y `GET /me/attempts/:id` mientras la asignación esté abierta, tenga ventana de tolerancia activa o el alumno tenga un reintento habilitado sin consumir o un intento `in_progress`.
- **Dado** un intento calificado de `fill_blank` o `exam` cuya asignación ya superó definitivamente `effectiveDueAt + 24 h` (o fue cancelada sin ventana vigente) y sin reintentos habilitados sin consumir
  **Cuando** el alumno consulta su retroalimentación o detalle del intento (`GET /api/v1/me/feedback` o vista de intento calificado)
  **Entonces** el servidor incluye `explanations` por `itemId` únicamente para los ítems que tengan explicación redactada y la interfaz la muestra bajo el título «¿Por qué?» junto a la corrección del ítem.

**RF-5 — Guía visual de insignias pendientes, racha y estrellas en `/progreso`.** ENG-173; decisiones 152 (`DEC-PED-06`) y 153 (`PROP-03`), SPEC-05 y SPEC-08.

- **Dado** un estudiante autenticado que abre `/progreso` (Kids o Teens)
  **Cuando** `GET /api/v1/me/progress` responde `200`
  **Entonces** además de `badges` (otorgadas), recibe `lockedBadges` con las reglas `BadgeRule` activas de su organización aún no otorgadas al alumno **excluyendo** `anniversary_5` (oculta hasta desbloquearse), y la pantalla muestra: (a) insignias desbloqueadas, (b) insignias «Por desbloquear» con su meta sin exponer datos de otros alumnos, (c) guía breve de cómo funciona la racha semanal y el escudo de perdón (aclarando que los microjuegos también suman semana activa), y (d) tabla/leyenda clara de estrellas académicas (`0,0–5,0`) vs estrellas de práctica (`0 %`, `1–59 %`, `60–89 %`, `≥ 90 %`).

**RF-6 — Filtro visual opcional por nivel MCER en `/juegos`.** ENG-174; decisiones 130, 152 (`DEC-PED-06`) y 153 (`PROP-04`), SPEC-06.

- **Dado** un estudiante autenticado que abre `/juegos` (Kids o Teens) con `flags.games === true`
  **Cuando** carga el catálogo
  **Entonces** ve por defecto la pestaña/píldora `Todos` con todos los microjuegos publicados de la organización (sin ocultar juegos por nivel en el servidor) y dispone de píldoras de filtro visual `Todos`, `A1`, `A2`, `B1`, `B2`, señalando con una etiqueta discreta cuál corresponde a su `Student.level` actual («Tu nivel») si lo tiene asignado; al elegir un nivel, filtra localmente las tarjetas y muestra estado vacío contextual con botón «Ver todos los juegos» si no hay juegos en ese nivel.

**RF-7 — Campo editable de consignas en `GameEditor` y mejora de detección de voz.** ENG-175; decisión 152 (`DEC-PED-01`, `DEC-PED-02`), hallazgo `S07-04`.

- **Dado** la profesora creando o editando un microjuego (`game`) de cualquiera de las 5 mecánicas
  **Cuando** escribe o modifica el campo opcional «Consigna para el estudiante» (`instructions`, máx. 2000 caracteres, sin HTML)
  **Entonces** el editor muestra la guía contextual según el nivel elegido (español sugerido en `A1`–`A2`; inglés sugerido desde `B1`), persiste `config.instructions` al guardar/duplicar y en Kids `ListenButton` detecta adecuadamente español (`es-CO`) frente a inglés (`en-US`) ampliando la lista de verbos imperativos en `speech.ts`.

**RF-8 — Pautas orientativas no bloqueantes en el editor y en `/revision`.** ENG-175; decisión 152 (`DEC-PED-04`, `DEC-PED-05`).

- **Dado** la profesora creando actividades `timed_choice`, `memory` o `speaking` o calificando en `/revision`
  **Cuando** abre el formulario correspondiente
  **Entonces** visualiza sugerencias orientativas breves y no bloqueantes: rangos de tiempo/tamaño por edad y nivel en el editor (`DEC-PED-05`) y recordatorio discreto de feedback en 3 partes + 1–2 stickers coherentes en `/revision` (`DEC-PED-04`), sin impedirle guardar ningún valor válido por contrato Zod.

**RF-9 — Unificación de vocabulario Kids bajo «Mis Misiones».** ENG-174; decisión 152 (`DEC-PED-06`).

- **Dado** un estudiante en tema Kids navegando por `/inicio`, `/actividad/[attemptId]` y la barra superior/inferior
  **Cuando** lee enlaces, botones de retorno y encabezados de tareas asignadas
  **Entonces** toda referencia a la lista de tareas asignadas usa de forma coherente **«Mis Misiones»** (y «Misión 01», «Misión 02»… en las tarjetas), eliminando la mezcla previa de «Ir a mi ruta» y «Parada 01», sin cambiar rutas URL (`/inicio`, `/juegos`, `/progreso`, `/feedback`) ni romper pruebas de accesibilidad.

**RF-10 — Autorización, aislamiento multi-tenant, privacidad y documentación.** ENG-176; CONTEXT §10, §16, decisiones 89, 133, 152 y 153.

- **Dado** cualquier endpoint nuevo o ampliado de §5
  **Cuando** se invoca sin sesión (`401 AUTH_UNAUTHORIZED`), con rol indebido (`403 FORBIDDEN`) o con IDs de otra organización (`404 NOT_FOUND`)
  **Entonces** el backend aplica `JwtAuthGuard` → `RolesGuard` → `TenantContext` y filtra explícitamente por `organization_id` (y `student_id` en rutas `/me/*`); ninguna vista ni log expone PII ni `answer_key`; la suite Playwright + `axe` pasa con 0 violaciones WCAG 2.2 AA; y se actualizan [rubrica-pedagogica-a1-b2.md](../planning/rubrica-pedagogica-a1-b2.md), [manual-profesora.md](../planning/manual-profesora.md) y la skill `upward-english-cefr-content`.

## 4. Reglas de negocio

- **Integridad de `answer_key` y `explanation` (decisiones 75 y 153):** `answer_key` jamás se envía al alumno en `fill_blank` ni `exam`. El campo `explanation` de un ítem solo se entrega al estudiante cuando **todas** estas condiciones se cumplen en reloj del servidor:
  1. El intento del estudiante está en `status = 'graded'`.
  2. La asignación asociada no tiene `retry_granted_at` sin consumir para ese estudiante ni otro intento `in_progress` en esa asignación.
  3. Se superó el cierre efectivo con tolerancia (`now > effectiveDueAt + 24 h`) o la asignación fue cancelada y ya expiró la ventana de finalización de los intentos en curso (`now > dueAt + 24 h`).
- **Visibilidad de `rubric` (decisión 152):** `showRubricToStudent` tiene valor por defecto `false` para preservar el comportamiento actual en todas las actividades ya publicadas. Solo cuando es explícitamente `true` y `rubric` tiene contenido no vacío se proyecta al estudiante.
- **Insignias ocultas en `/progreso` (decisión 152):** el catálogo secreto inicial contiene `anniversary_5`. Sigue evaluándose normalmente en `GamificationService` (`active: true`); simplemente se filtra de `lockedBadges` mientras no esté presente en `BadgeAward` del estudiante. Una vez desbloqueada, aparece normalmente en `badges`.
- **Acceso libre a microjuegos (decisiones 130 y 153):** el filtro por nivel en `/juegos` es estrictamente visual en cliente; `GET /api/v1/me/games` continúa devolviendo todos los microjuegos publicados de la organización sin filtrar por `Student.level`.
- **Calificación y estrellas intactas (decisiones 24, 101 y 132):** ningún cambio de esta spec altera la fórmula de notas `0,0–5,0`, la inmutabilidad tras la primera calificación ni el cálculo de estrellas de práctica.

## 5. Contrato de API

Todos los endpoints mantienen `/api/v1`, `JwtAuthGuard` → `RolesGuard` → `TenantContext`, `ValidationPipe({ whitelist: true, transform: true })` y esquemas Zod en `packages/shared`.

| Método y ruta | Roles | Cambio de contrato | Códigos de error |
| --- | --- | --- | --- |
| `POST /api/v1/activities` y `PUT /api/v1/activities/:id` | `teacher` | Aceptan en `config`: (a) `SpeakingConfigSchema`: `rubric?: string` (`≤ 2000`, sin HTML) y `showRubricToStudent?: boolean` (default `false`); (b) `OpenQuestionConfigSchema`: `showRubricToStudent?: boolean` (default `false`); (c) `FillBlankItemSchema` y `ExamItemSchema`: `explanation?: string` (`≤ 1000`, sin HTML); (d) `GameConfigSchema`: conserva `instructions?: string` (`≤ 2000`, sin HTML). | `400 VALIDATION_ERROR`, `422 INVALID_ACTIVITY_PAYLOAD`, `401`, `403`, `404` |
| `GET /api/v1/activities/:id` y `/api/v1/reviews/*` | `teacher` | Devuelven `rubric` y `showRubricToStudent` en `speaking` y `open_question`, y `explanation` en `fill_blank`/`exam` para edición y revisión docente. | `401`, `403`, `404` |
| `POST /api/v1/assignments/:id/attempts`, `GET /api/v1/me/attempts/:id` y `POST /api/v1/attempts/:id/complete` | `student` | En `RuntimeView`: (a) omite `rubric` si `showRubricToStudent !== true`; (b) omite siempre `explanation` de `items`; (c) en `CompletionView` y `GET /api/v1/me/attempts/:id` para intentos `graded` añade `explanations?: Record<string, string>` únicamente cuando se cumpla la regla de cierre definitivo de §4. | `401`, `403`, `404`, `409` |
| `GET /api/v1/me/feedback` | `student` | En ítems de retroalimentación de `fill_blank`/`exam`, incluye `explanations?: Record<string, string>` solo si cumple la regla de cierre definitivo de §4 (nunca si hay reintento pendiente o ventana abierta). | `401`, `403` |
| `GET /api/v1/me/progress` | `student` | Amplía `StudentProgressViewSchema` con `lockedBadges: Array<{ key: string; name: string; description: string; icon: string }>` (default `[]`), filtrado a `BadgeRule` activas del tenant no otorgadas al alumno y excluyendo `anniversary_5`. | `401`, `403` |

No se crean endpoints públicos nuevos ni códigos de error fuera del catálogo de `architecture §13`.

## 6. Modelo de datos

- **`SpeakingDetail` (`speaking_details`):** se añaden dos columnas aditivas mediante migración Prisma Migrate nueva (sin modificar migraciones previas):
  - `rubric String? @db.Text` (nullable, default `null`).
  - `show_rubric_to_student Boolean @default(false) @map("show_rubric_to_student")`.
- **`OpenQuestionDetail`, `FillBlankDetail`, `ExamDetail`, `GameDetail`:** sin cambios de esquema SQL; los campos opcionales `showRubricToStudent` (en `OpenQuestionDetail.config`) y `explanation` (en cada ítem de `FillBlankDetail.config` y `ExamDetail.config`) viven en la columna `config` (`Json`) validada por Zod en `packages/shared`, manteniendo retrocompatibilidad total con actividades existentes.
- **`BadgeRule`:** sin cambios de esquema SQL; la ocultación de `anniversary_5` en `lockedBadges` se gobierna por regla de negocio en servidor (§4).
- Toda relación y restricción `organization_id` y `onDelete` de [schema.prisma](../apps/api/prisma/schema.prisma) permanece intacta.

## 7. Interfaz

| Ruta | Perfil | Cambios de UI y estados |
| --- | --- | --- |
| `/actividad/[attemptId]` (`AttemptReceiptView` / `CorrectionFeedback`) | Kids y Teens | Muestra enunciado resumido + opción elegida en `fill_blank`/`exam` con ícono + etiqueta de texto (no solo color) y textos legibles `submitted`/`expected` en juegos. En `open_question`/`speaking`, si llega `rubric`, muestra tarjeta colapsable/clara «Criterios de evaluación». Si el intento está cerrado definitivamente y llegan `explanations`, muestra bloque «¿Por qué?» por ítem. |
| `/progreso` | Kids y Teens | Galería dividida en «Insignias ganadas» y «Por desbloquear» (estilo silueta/bloqueada con descripción de meta; sin `anniversary_5`). Tarjeta de ayuda «Cómo funcionan tus estrellas y tu racha» explicando semana activa (lunes–domingo, incluye microjuegos), escudo de perdón y tramos `0–3` estrellas. Estados vacío, carga y error conservan tema Kids/Teens y `<h1>` único. |
| `/juegos` | Kids y Teens | Barra de filtros de nivel (`Todos`, `A1`, `A2`, `B1`, `B2`) con controles `≥ 48×48 px` y etiqueta «Tu nivel» en el nivel del alumno. Estado vacío filtrado: «No hay juegos publicados en el nivel [X] todavía.» + botón «Ver todos los juegos». Navegación sigue en ≤ 2–3 clics desde `/inicio`. |
| `/inicio`, barra de navegación y runner Kids | Kids | Unificación de etiquetas a **«Mis Misiones»** y **«Misión NN»** (reemplazando «Ir a mi ruta» y «Parada NN»). Teens conserva su terminología actual. |
| `/actividades/nueva` y `/actividades/[id]` | Docente | Campo opcional «Rúbrica o criterios de evaluación» + checkbox «Mostrar criterios al estudiante» en `speaking` y `open_question`; campo opcional «Explicación posterior al cierre» por oración en `fill_blank` y `exam`; campo opcional «Consigna para el estudiante» en `GameEditor` con guía `A1–A2` español / `B1–B2` inglés; notas orientativas de tiempos/tamaños (`DEC-PED-05`). |
| `/revision` (`RevisionInspectorPanel`) | Docente | Muestra `rubric` también en `speaking` (con indicador si fue visible al alumno) y micro-ayuda discreta de feedback en 3 partes + 1–2 stickers (`DEC-PED-04`). |

Accesibilidad: cumplimiento WCAG 2.2 AA (decisión 133), objetivos táctiles `≥ 48 px` en alumno (`≥ 24 px` escritorio / `44 px` táctil en docente), contraste AA, soporte de teclado completo en filtros y paneles, y respeto estricto de `prefers-reduced-motion`.

## 8. Seguridad y privacidad

- **Guards y aislamiento:** toda ruta modificada pasa por `JwtAuthGuard` → `RolesGuard` → `TenantContext` (`architecture §4.3`), exigiendo `organization_id` explícito en `BadgeRule`, `Activity`, `Attempt` y `Review`, y `student_id = currentUser.studentId` en rutas `/me/*` (anti-IDOR, CONTEXT §16).
- **Integridad académica:** `toPublicConfig` y `buildRuntimeView` continúan excluyendo `answer_key`; `explanation` se filtra en servidor (nunca se oculta solo en CSS/JS del cliente) y no se envía mientras exista posibilidad de entrega o reintento; `rubric` se filtra en servidor cuando `showRubricToStudent` es `false`.
- **Privacidad de menores:** `lockedBadges` solo devuelve reglas genéricas de la organización del alumno (sin nombres ni conteos de otros estudiantes). Los campos nuevos (`rubric`, `explanation`, `instructions`) prohíben HTML (`!/<[^>]*>/`) y se renderizan como texto plano sin `dangerouslySetInnerHTML`. Cero PII en logs y Sentry.

## 9. Pruebas

Plan de verificación (cada prueba nombrada con prefijo `SPEC-12 RF-n:`):

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Web / Integración API | `SPEC-12 RF-1: CorrectionFeedback muestra enunciado y opción elegida en fill_blank y exam sin exponer answer_key` |
| RF-2 | Unitaria Web | `SPEC-12 RF-2: CorrectionFeedback traduce UUIDs submitted/expected a texto legible en match, order_words, drag_drop y timed_choice y conserva resumen de memory` |
| RF-3 | Unitaria Shared / Integración API / UI | `SPEC-12 RF-3: Speaking y open_question persisten rubric y showRubricToStudent; oculta rubric al alumno si false y la expone si true; siempre visible en /revision` |
| RF-4 | Unitaria Shared / Integración API / UI | `SPEC-12 RF-4: explanation se omite durante ventana abierta, tolerancia 24 h o reintento pendiente y se revela únicamente tras cierre definitivo` |
| RF-5 | Integración API / UI | `SPEC-12 RF-5: /me/progress devuelve lockedBadges del tenant excluyendo anniversary_5 y /progreso renderiza insignias pendientes y guía de racha y estrellas` |
| RF-6 | Unitaria Web / Playwright E2E | `SPEC-12 RF-6: filtro visual A1–B2 en /juegos mantiene Todos por defecto, destaca Tu nivel y conserva acceso libre a todos los microjuegos publicados` |
| RF-7 | Unitaria Web | `SPEC-12 RF-7: GameEditor edita y guarda config.instructions en las 5 mecánicas y speech.ts detecta es-CO vs en-US en consignas A1–B2` |
| RF-8 | Unitaria Web | `SPEC-12 RF-8: editor y /revision muestran ayudas orientativas DEC-PED-04 y DEC-PED-05 sin bloquear guardado de valores válidos` |
| RF-9 | Unitaria Web / Playwright E2E | `SPEC-12 RF-9: portal Kids unifica etiquetas bajo Mis Misiones y Misión NN sin romper rutas ni accesibilidad` |
| RF-10 | Integración API / Guardrails / Axe | `SPEC-12 RF-10: aislamiento multi-tenant 401/403/404, 0 violaciones axe WCAG 2.2 AA, 0 errores check-guardrails.mjs y build Worker < 3 MB gzip` |

## 10. Fuera de alcance y decisiones diferidas

- Inicio de sesión con Google (`QOL-01`, decisión 154) → `SPEC-13`.
- Mejora audiovisual de microjuegos (`motion/react`, audio polifónico, iconos e imágenes R2, mascota reactiva; `QOL-02`, decisión 155) → `SPEC-14`.
- Texto definitivo de Términos y Condiciones → pendiente legal con la clienta fuera de esta spec.
- Elementos excluidos del piloto (`CONTEXT §2.4`: tiempo real, leaderboard visible para alumnos, IA en runtime, pagos, consentimiento legal) → permanecen excluidos.

## 11. Preguntas abiertas

Ninguna a la fecha de esta versión. Todas las decisiones pedagógicas y de producto (`DEC-PED-01` a `DEC-PED-06` y `PROP-01` a `PROP-05`) fueron resueltas por el líder del proyecto en [CONTEXT §14 Ronda 23](../.agents/CONTEXT.md#ronda-23--2026-12-16-corrección-prop-s11-02-decisiones-pedagógicas-y-evolución-post-lanzamiento) (decisiones 152 y 153).

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-16 | Creación del borrador y pase a `En revisión`: 10 RF, contratos de API, migración aditiva de `SpeakingDetail`, interfaz Kids/Teens/Docente y plan de pruebas | Tarea SPEC-12 del taskboard; materializa decisiones 152 y 153 (`DEC-PED-01`–`06` y `PROP-01`–`05`) para aprobación del líder antes de implementar |
| 2026-12-16 | Estado En revisión → Aprobada | Aprobación explícita del líder del proyecto para iniciar ENG-170 a ENG-176 |
| 2026-12-16 | Estado Aprobada → Verificada | Implementadas y verificadas ENG-170 a ENG-176: `shared` 78/78, `api` 540/542 (2 opt-in `RUN_AUDIT_MIGRATION_POSTGRES` omitidas) sobre PostgreSQL 18 aislado (`upward_english_test_s12`, 6 migraciones), `web` 378/378, `typecheck` 5/5, `lint` 4/4, `build` Worker `635453` bytes gzip (`< 3 MiB`), `check-guardrails.mjs` 0 errores y documentación sincronizada |
