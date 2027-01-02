# SPEC-20 — Revisión ágil y diagnóstico por ítem

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 21 — Revisión ágil y diagnóstico por ítem |
| Tareas | ENG-250 a ENG-256 |
| Referencias | CONTEXT §2.4, §5.1–§5.3, §7.2, §10, §14 (decisiones 20, 24, 34, 37, 58, 67, 72, 75, 80, 84, 88, 89, 108, 109, 111, 133, 149, 150, 152, 153, 157, 158, 160, 162, 163), §16–§17 · architecture §3.1, §3.6, §4.3–§4.4, §5.1, §5.3, §6.2–§6.5, §7.7, §8.1–§8.5, §10.3, §13, §14.15 · SPEC-04, SPEC-05, SPEC-07, SPEC-12, SPEC-15, SPEC-17, SPEC-19 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-25 |

## 1. Contexto y objetivo

Al crecer la matrícula activa (de ~10 a 30–100 estudiantes en el horizonte del piloto, decisión 86), dos cuellos de botella frenan el trabajo semanal de la profesora en evaluación y retroalimentación: (a) revisar decenas de entregas abiertas (`open_question`) y de voz (`speaking`) en `/revision` exige saltar manualmente entre entregas, redactar comentarios pedagógicos repetitivos y traducir a mano criterios de rúbrica a la escala colombiana `0,0–5,0`; y (b) al revisar el desempeño de una asignación autocalificada (`fill_blank` o `exam`), un promedio grupal aislado no revela en qué pregunta o hueco concreto se concentraron los errores ni cuál distractor confundió al grupo.

Esta especificación cierra la **Ola 2** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) reuniendo las iniciativas **`FEAT-06`** (*SpeedGrader*, banco de frases rápidas y rúbrica clicable) y **`FEAT-07`** (análisis por ítem «Preguntas donde más falló el grupo») bajo presupuesto **`\$0/mes`** (decisiones 149 y 150). Conserva intactas las invariantes del proyecto: `Attempt.score` y `Attempt.graded_at` siguen siendo la fuente única e inmutable de calificación tras `graded` (decisiones 67, 72 y 109), la rúbrica clicable convive con la rúbrica en texto libre de `SPEC-12` (`DEC-PED-03`), las notas de voz docentes de `SPEC-19` conviven sin interferencias en `/revision` y `/feedback`, y la carga en Neon Free se mantiene en `< 500 ms` sin N+1 ni nuevas dependencias npm pesadas.

Con la formalización de la **Ronda 29 (Decisión 163)** en [CONTEXT §14](../.agents/CONTEXT.md) y la actualización de [architecture §13 y §14.15](../planning/architecture-overview.md) (confirmando `Q20-01` a `Q20-03`), esta especificación queda **Aprobada** y habilita la implementación ordenada de `ENG-250` a `ENG-256`.

## 2. Alcance

- **Incluye:**
  - Contratos Zod y constantes compartidas en `packages/shared` para el banco de frases rápidas (`FeedbackSnippet`), la rúbrica estructurada clicable (`StructuredRubricSchema`, `RubricSelectionsSchema`, cálculo puro `calculateSuggestedRubricScore`) y el análisis por ítem (`AssignmentItemAnalysisResponseSchema`) (`ENG-250`).
  - Migración aditiva con Prisma Migrate añadiendo el modelo `FeedbackSnippet` (`35` modelos totales, `34` de tenant con `organization_id` directo) y las columnas JSON opcionales `SpeakingDetail.structured_rubric` y `Review.rubric_selections`, seed inicial idempotente de 8 frases pedagógicas (`DEC-PED-04`) y actualización de `apps/api/test/schema.spec.ts` (`ENG-250`).
  - Endpoints docentes de gestión de frases rápidas (`/api/v1/review-snippets` CRUD + `PUT /reorder` atómico), filtro `assignmentId?` en `/reviews/queue` y `/reviews/graded`, validación/persistencia de `rubricSelections` en `POST /attempts/:id/review` y exposición condicional de `rubricBreakdown` en `StudentFeedbackService` solo si `showRubricToStudent = true` (`ENG-251`).
  - Endpoint docente `GET /api/v1/assignments/:id/item-analysis` para asignaciones `fill_blank` y `exam` sobre el último intento `graded` por estudiante, compatible con los dos formatos históricos de `answers` de `ScoringService`, separando omisiones (`unansweredCount`) de distractores reales (`topDistractor`) y ordenado por acierto ascendente (`ENG-252`).
  - Modo *SpeedGrader* en `/revision` (diseño Kids `SPEC-15`): filtro por asignación y deep-link `/revision?attemptId=...&assignmentId=...`, cabecera `Entrega X de Y`, navegación `← Anterior` / `Siguiente →` con paginación continua `> 20`, atajos de teclado seguros, protección `isDirty` frente al polling de `30 s`, botón «Guardar y pasar a la siguiente», panel de chips de frases rápidas y modal CRUD (`ENG-253`).
  - Selector de «Rúbrica en texto libre» vs. «Rúbrica clicable por criterios» en `OpenQuestionSpeakingEditor`, selector de niveles con nota sugerida editable en `RevisionInspectorPanel` y tarjeta de desglose en `/feedback` (Kids y Teens) cuando `showRubricToStudent = true` (`ENG-254`).
  - Bloque «Diagnóstico por pregunta» en `/asignaciones/[id]` con barras accesibles, alerta doble codificada `< 60 %`, distractor dominante y enlace directo a `/revision?assignmentId=...` (`ENG-255`).
  - Pruebas integrales en PostgreSQL 18 real, pruebas unitarias Web, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality`, `check-guardrails.mjs --all`, verificación de Worker `<= 3 MB` gzip y actualización de `planning/manual-profesora.md` (`ENG-256`).
- **No incluye (y dónde se cubre):**
  - Análisis por ítem de microjuegos (`ActivityType.game`) o de actividades de respuesta libre/audio (`open_question`, `speaking`): diferido; los microjuegos son práctica autónoma 24/7 fuera de `Assignment` (decisión 111) y las respuestas manuales no tienen distractores deterministas.
  - Análisis por ítem de `ActivityType.listening`: se integrará al introducir el 6.º tipo en `SPEC-23` (`FEAT-09b`).
  - Modificación de `Attempt.score` tras `graded` mediante edición de niveles de rúbrica: excluida (inmutabilidad firme de nota, decisiones 72 y 109).
  - Generación automática de comentarios o rúbricas con IA en runtime: excluida por arquitectura del proyecto ([CONTEXT §2.4](../.agents/CONTEXT.md)).
  - Exportación CSV del diagnóstico por ítem o frases compartidas entre distintas organizaciones: diferidas a Fase 2 ([CONTEXT §2.2](../.agents/CONTEXT.md)).
  - Cualquier elemento de [CONTEXT §2.4](../.agents/CONTEXT.md) (WebSockets, pantallas `parent`/`admin`, pagos, consentimiento legal).

## 3. Requisitos funcionales

**RF-1 — Contratos Zod, constantes de frases rápidas, rúbrica estructurada y análisis por ítem.** ENG-250; decisiones 20, 67, 72, 152, 153; architecture §5.1, §13.

- **Dado** el paquete compartido `packages/shared`
  **Cuando** se exportan los esquemas y utilidades puras en `packages/shared/src/api/reviews.ts`, `packages/shared/src/activities/open-question.ts`, `packages/shared/src/activities/speaking.ts` y `packages/shared/src/api/item-analysis.ts`
  **Entonces** existen `FEEDBACK_SNIPPET_CATEGORIES = ['encouragement', 'pronunciation', 'grammar', 'vocabulary', 'general']` (decisión 163), `FEEDBACK_SNIPPET_MAX_PER_ORG = 50`, `FEEDBACK_SNIPPET_MAX_LENGTH = 300`, `DEFAULT_FEEDBACK_SNIPPETS` (8 frases pedagógicas alineadas con `DEC-PED-04`), `StructuredRubricSchema` (`1..6` criterios × `2..4` niveles, textos sin HTML, `points` en `0.0..5.0` con máximo 1 decimal), `RubricSelectionsSchema` (sin `criterionId` duplicados), la función pura `calculateSuggestedRubricScore(rubric, selections)` que devuelve la media aritmética de los niveles seleccionados redondeada a 1 decimal en `0.0..5.0` (o `null` si no hay selecciones), la extensión retrocompatible de `OpenQuestionConfigSchema`, `SpeakingConfigSchema`, `AttemptReviewDetailViewSchema` y `StudentFeedbackAttemptViewSchema` (`structuredRubric`, `rubricSelections`, `rubricBreakdown`), y `AssignmentItemAnalysisResponseSchema`, todo con tipado estricto sin `any`.

**RF-2 — Modelo Prisma `FeedbackSnippet`, columnas opcionales de rúbrica, seed y migración aditiva.** ENG-250; decisiones 67, 80, 89; architecture §6.2–§6.5.

- **Dado** `apps/api/prisma/schema.prisma` y la migración aditiva generada con Prisma Migrate
  **Cuando** se aplica la migración, se ejecuta el seed idempotente y corre `apps/api/test/schema.spec.ts`
  **Entonces** existen exactamente `35` modelos (`34` de tenant con `organization_id` directo y `Organization` sin `organization_id`), el enum `FeedbackSnippetCategory` (`encouragement`, `pronunciation`, `grammar`, `vocabulary`, `general`), el modelo `FeedbackSnippet` (`feedback_snippets`) con `organization_id` (`onDelete: Restrict`), `created_by` (`onDelete: Restrict`), `position` con `CHECK (position >= 0)` e índices `(organization_id, position)` y `(created_by)`, las columnas opcionales `SpeakingDetail.structured_rubric Json?` y `Review.rubric_selections Json?` (manteniendo a `Review` sin nota ni fecha de calificación, decisión 72), `TenantPrismaExtension` aplica filtro cerrado por `organization_id` a `FeedbackSnippet`, y el seed crea las 8 frases pedagógicas iniciales únicamente si la organización aún tiene `0` frases registradas.

**RF-3 — CRUD y reordenamiento atómico del banco de frases rápidas (`/api/v1/review-snippets`).** ENG-251; decisiones 20, 58, 89; architecture §4.3, §13.

- **Dado** una profesora (`Role.teacher`) autenticada en su organización
  **Cuando** consulta `GET /api/v1/review-snippets` (con `category?` opcional), crea con `POST /api/v1/review-snippets`, edita con `PATCH /api/v1/review-snippets/:id`, reordena con `PUT /api/v1/review-snippets/reorder` o elimina con `DELETE /api/v1/review-snippets/:id`
  **Entonces** el listado devuelve `200` ordenado por `position ASC, created_at ASC, id ASC`; la creación valida texto `1..300` sin HTML y tope atómico de `50` frases por organización (decisión 163; `409 FEEDBACK_SNIPPET_LIMIT_REACHED` al intentar crear la 51.ª); el reordenamiento valida en transacción que `orderedIds` sea una permutación exacta de todos los IDs de la organización (`400 VALIDATION_ERROR` en otro caso); editar o eliminar una frase inexistente o de otra organización responde `404 FEEDBACK_SNIPPET_NOT_FOUND`; y cualquier `Role.student` recibe `403 FORBIDDEN`.

**RF-4 — Filtro `assignmentId?` en revisión, persistencia de `rubricSelections` y visibilidad condicional en `/feedback`.** ENG-251; decisiones 67, 72, 84, 109, 152, 153, 162; SPEC-07, SPEC-12, SPEC-19.

- **Dado** una profesora consultando `GET /api/v1/reviews/queue` o `GET /api/v1/reviews/graded` con `assignmentId` (UUID v4)
  **Cuando** ejecuta la petición
  **Entonces** el servidor filtra las entregas de esa asignación dentro de su `organization_id` (devolviendo `items: [], total: 0` si el `assignmentId` no existe o pertenece a otra organización, sin revelar existencia) y conserva el ordenamiento determinista (`finished_at ASC, id ASC` en pendientes; `graded_at DESC, id ASC` en calificados).
- **Dado** una profesora guardando o editando feedback mediante `POST /api/v1/attempts/:id/review` con `rubricSelections`
  **Cuando** envía `rubricSelections` válidos respecto a la `structuredRubric` de la actividad (`open_question` o `speaking`)
  **Entonces** el servidor valida integridad de `criterionId`/`levelId` (`422 INVALID_RUBRIC_SELECTIONS` si hay referencias inválidas, duplicadas o si la actividad no define `structuredRubric`), persiste `Review.rubric_selections` dentro de la misma transacción (`SELECT ... FOR UPDATE`), nunca sobrescribe ni modifica `Attempt.score` desde `rubricSelections` (enviar `score` en un intento ya `graded` sigue devolviendo `422 SCORE_NOT_EDITABLE`, decisiones 72 y 109), mantiene obligatorio el comentario escrito en actividades manuales (`400 COMMENT_REQUIRED`, decisión 84) y no reenvía `grading-notification` en ediciones posteriores.
- **Dado** un estudiante consultando `GET /api/v1/student/feedback` o `GET /api/v1/student/assignments/:assignmentId/feedback`
  **Cuando** el intento `graded` tiene `Review.rubric_selections` guardado
  **Entonces** el servidor devuelve `rubricBreakdown` (título de criterio, etiqueta y descripción del nivel alcanzado, sin exponer puntos internos si no se muestran o mostrando etiqueta/descripción clara) **únicamente** si `showRubricToStudent === true` (decisión 163; `DEC-PED-03`); cuando `showRubricToStudent === false`, devuelve `rubricBreakdown: null`.

**RF-5 — Endpoint de diagnóstico por ítem `GET /api/v1/assignments/:id/item-analysis`.** ENG-252; decisiones 58, 75, 89, 111; architecture §4.3, §4.4, §5.3, §13.

- **Dado** una profesora (`Role.teacher`) consultando `GET /api/v1/assignments/:id/item-analysis` sobre una asignación de su organización cuya actividad es `fill_blank` o `exam` (decisión 163)
  **Cuando** existen `N >= 0` estudiantes con al menos un intento en estado `graded` para esa asignación
  **Entonces** el servidor selecciona exclusivamente el **último intento `graded`** (`MAX(attempt_number)`) por estudiante, lee `Attempt.payload.answers` con el mismo extractor dual de `ScoringService` (`answers[itemId][blankId]` y fallback legacy `answers[blankId]` para `fill_blank`), calcula por cada hueco `correctCount`, `incorrectCount`, `unansweredCount` (omisiones separadas de opciones incorrectas), `accuracyPercent` (`0..100` entero), `needsReinforcement` (`gradedStudentCount > 0 && accuracyPercent < 60`), `expectedOptionText` (resuelto en servidor) y `topDistractor` (`{ optionId, text, count } | null`, solo sobre respuestas incorrectas válidas), ordena la salida por `accuracyPercent ASC, itemIndex ASC, blankIndex ASC`, y responde `200` con `Cache-Control: no-store` sin PII individual de estudiantes.
- **Dado** una petición al mismo endpoint con una asignación de otro tenant, inexistente, de tipo no soportado (`open_question`, `speaking`, `game`) o invocada por un estudiante
  **Cuando** el servidor procesa la solicitud
  **Entonces** responde `404 ASSIGNMENT_NOT_FOUND` para inexistente/otro tenant, `422 ITEM_ANALYSIS_UNSUPPORTED_TYPE` para tipos distintos de `fill_blank` y `exam`, y `403 FORBIDDEN` para `Role.student`.

**RF-6 — Navegación *SpeedGrader*, protección `isDirty` y «Guardar y pasar a la siguiente» en `/revision`.** ENG-253; decisiones 133, 157, 158, 160, 162; SPEC-07, SPEC-15, SPEC-17, SPEC-19.

- **Dado** la profesora en `/revision` (estética Kids `SPEC-15`, `data-teacher-theme="kids"`), incluyendo llegada por deep-link `/revision?attemptId=...&assignmentId=...`
  **Cuando** filtra por asignación o recorre la cola con la barra *SpeedGrader* (`Entrega X de Y`, `← Anterior`, `Siguiente →` o atajos `Alt+ArrowLeft` / `Alt+ArrowRight` fuera de campos editables y modales)
  **Entonces** la interfaz sincroniza `assignmentId` con las consultas `/reviews/queue` y `/reviews/graded`, carga automáticamente la página siguiente o anterior cuando el total excede `20` entregas, bloquea cualquier sobrescritura del formulario por el polling de `30 s` mientras `isDirty === true`, solicita confirmación en `AccessibleModal` antes de abandonar una entrega con cambios sin guardar, y al pulsar **«Guardar y pasar a la siguiente»** pre-calcula `nextAttemptId` antes de mutar (respetando `isTeacherAudioBusy` de `SPEC-19`), guarda la revisión y selecciona automáticamente la siguiente entrega pendiente o muestra un estado claro al vaciar la cola filtrada.

**RF-7 — Panel de chips de frases rápidas y modal CRUD en `/revision`.** ENG-253; decisiones 133, 152, 157, 158; SPEC-15.

- **Dado** la profesora editando el feedback de una entrega en `RevisionInspectorPanel`
  **Cuando** filtra por categoría y hace clic en un chip de frase rápida o abre el modal **«Gestionar frases»**
  **Entonces** pulsar un chip inserta el texto en la posición actual del cursor del `textarea` de comentario (o al final con separación limpia si no había foco) sin borrar lo escrito previamente, respeta el límite de `2 000` caracteres anunciando en `aria-live="polite"` si se alcanza el tope, y el modal accesible permite crear, editar, reordenar con botones «Subir»/«Bajar» por teclado y eliminar frases mostrando el indicador `X / 50` y manejando `409 FEEDBACK_SNIPPET_LIMIT_REACHED`.

**RF-8 — Editor de rúbrica clicable, calificación asistida en `/revision` y desglose en `/feedback`.** ENG-254; decisiones 67, 72, 109, 133, 152, 153, 157, 158; SPEC-12, SPEC-15, SPEC-19.

- **Dado** la profesora creando o editando una actividad `open_question` o `speaking` en `OpenQuestionSpeakingEditor`
  **Cuando** elige **«Rúbrica clicable por criterios»** (conviviendo con **«Rúbrica en texto libre»**, sin migrar ni romper actividades existentes)
  **Entonces** puede configurar de `1` a `6` criterios con `2` a `4` niveles (`0,0–5,0`) cada uno, ver una vista previa del cálculo sugerido y controlar el interruptor `showRubricToStudent`.
- **Dado** la profesora evaluando en `/revision` una entrega cuya actividad tiene `structuredRubric`
  **Cuando** selecciona niveles en los grupos `radiogroup` accesibles (`>= 48 px`)
  **Entonces** en la primera calificación manual se calcula y sugiere automáticamente el puntaje redondeado a 1 decimal (`0,0–5,0`) en `scoreInput`, editable libremente antes de guardar; en entregas ya `graded`, los niveles son editables como retroalimentación descriptiva con el aviso explícito de que la nota ya guardada no cambia; y en `/feedback` (Kids y Teens), el estudiante ve la tarjeta de criterios alcanzados únicamente cuando `showRubricToStudent === true`.

**RF-9 — Bloque «Diagnóstico por pregunta» en `/asignaciones/[id]`.** ENG-255; decisiones 133, 157, 158; SPEC-04, SPEC-15.

- **Dado** la profesora en `/asignaciones/[id]` viendo una asignación de `fill_blank` o `exam`
  **Cuando** la pantalla consulta `GET /api/v1/assignments/:id/item-analysis`
  **Entonces** muestra el bloque **«Diagnóstico por pregunta»** con el subtítulo *«Calculado sobre el último intento calificado de N estudiantes»*, el botón **«Revisar entregas en SpeedGrader»** enlazado a `/revision?assignmentId=...`, el estado vacío cuando `N = 0` o `ErrorState` con reintento ante fallo, y para `N >= 1` lista cada hueco ordenado de menor a mayor acierto con barra accesible, conteos de aciertos/errores/omisiones, respuesta esperada, distractor más elegido (cuando existe) y alerta doblemente codificada (icono + insignia «Reforzar en clase» + contraste `>= 4.5:1`) cuando `accuracyPercent < 60`; para asignaciones de `open_question` o `speaking`, el bloque no se renderiza ni llama al endpoint.

**RF-10 — Compuerta de verificación integral, regresión y documentación docente.** ENG-256; decisiones 129, 133, 149, 150; CONTEXT §16.

- **Dado** `ENG-250` a `ENG-255` completadas
  **Cuando** se ejecutan `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, las pruebas de integración en PostgreSQL 18 real, Playwright E2E + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se verifica con evidencia reproducible que: (a) `Attempt.score` permanece inmutable ante ediciones de `rubricSelections`; (b) `item-analysis` lee ambos formatos de `answers`, usa el último intento `graded`, separa omisiones y responde `< 500 ms` con volumen; (c) el aislamiento multi-tenant y RBAC rechazan cruces con `404`/`403`; (d) `isDirty` protege el formulario de `/revision` frente al polling de `30 s`; (e) `axe` reporta `0` violaciones WCAG 2.2 AA en `360×800`, `800×1280` y `1280×800`; (f) el Worker compilado pesa `<= 3 MB` gzip, guardrails reporta `0` errores y `planning/manual-profesora.md` documenta *SpeedGrader*, frases rápidas, rúbrica clicable y diagnóstico por pregunta.

## 4. Reglas de negocio

1. **Fuente única e inmutable de la calificación (Decisiones 24, 67, 72 y 109):** `Attempt.score` (`0,0–5,0` con un decimal) y `Attempt.graded_at` siguen siendo la única fuente de calificación. `calculateSuggestedRubricScore` es estrictamente una ayuda de interfaz previa al primer guardado; el servidor nunca calcula ni sobrescribe `Attempt.score` a partir de `Review.rubric_selections`, y rechaza con `422 SCORE_NOT_EDITABLE` cualquier envío de `score` sobre un intento ya `graded`.
2. **Cálculo de nota sugerida por rúbrica (Decisión 163):** dado un conjunto no vacío de niveles seleccionados `S` dentro de los criterios de `structuredRubric`, el puntaje sugerido es la media aritmética de los `points` seleccionados redondeada a una décima (`Math.round((sum / count) * 10) / 10`), acotada a `[0.0, 5.0]`. Si la profesora no ha seleccionado todos los criterios, el cálculo promedia los seleccionados e indica cuántos criterios faltan por marcar.
3. **Convivencia de rúbrica texto libre y rúbrica clicable (`SPEC-12` y `DEC-PED-03`):** una actividad `open_question` o `speaking` puede tener solo texto libre (`rubric`), solo `structuredRubric`, ambos o ninguno. Las actividades ya existentes no requieren migración de datos. El interruptor `showRubricToStudent` (por defecto `false`) controla la visibilidad al estudiante tanto antes de responder como en el desglose de `/feedback` (`rubricBreakdown`).
4. **Reglas del banco de frases rápidas (Decisión 163):** máximo `50` frases por organización, texto plano de `1..300` caracteres (sin HTML ni etiquetas `<...>`), `5` categorías cerradas (`encouragement`, `pronunciation`, `grammar`, `vocabulary`, `general`), orden determinista `position ASC, created_at ASC, id ASC`. Las 8 frases de seed solo se insertan si la organización tiene `0` frases (si la profesora borra todas sus frases manualmente después, el seed no corre en runtime y no las reinyecta).
5. **Reglas del diagnóstico por ítem (Decisión 163):**
   - Aplica en v1 únicamente a `ActivityType.fill_blank` y `ActivityType.exam`.
   - Universo: exactamente el último intento `status = 'graded'` (`MAX(attempt_number)`) por `student_id` perteneciente a la asignación (aunque la asignación siga abierta o tenga reintentos posteriores `in_progress`).
   - Un hueco se cuenta como `correctCount` si el `optionId` elegido coincide con `answer_key.items[itemId][blankId]`; como `incorrectCount` si eligió otro `optionId` válido del hueco; y como `unansweredCount` si omitió el hueco, envió vacío o un valor no reconocido.
   - `topDistractor` se calcula únicamente sobre los `optionId` incorrectos con `count >= 1` (nunca cuenta omisiones); ante empate de conteo, gana la primera opción en el orden definido en `blank.options`.
   - Umbral de alerta docente: `needsReinforcement = gradedStudentCount > 0 && accuracyPercent < 60`.
6. **Protección de borrador docente en `/revision`:** el estado `isDirty` se activa al modificar `scoreInput`, `commentInput`, `selectedStickers`, `rubricSelections`, `allowRetry`, `retryExtendUntil` o `pendingTeacherAudioId` respecto al estado hidratado del intento. Mientras `isDirty === true`, el polling cada `30 s` refresca las listas y contadores pero nunca reinicia el formulario del inspector.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). El tenant y el autor salen exclusivamente del JWT; ningún DTO acepta `organization_id`, `created_by` ni timestamps del servidor (decisión 37). Esquemas Zod en `packages/shared/src/api/reviews.ts` y `packages/shared/src/api/item-analysis.ts` (`ENG-250`).

### 5.1 Endpoints nuevos

| Método y ruta | Roles | Entrada | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `GET /review-snippets` | `teacher` | Query: `category?` | `200 { items: FeedbackSnippetView[], total: number, maxLimit: 50 }` | `400 VALIDATION_ERROR`, `401`, `403` |
| `POST /review-snippets` | `teacher` | Body: `{ category, text }` (`1..300` sin HTML) | `201 FeedbackSnippetView` | `400 VALIDATION_ERROR`, `401`, `403`, `409 FEEDBACK_SNIPPET_LIMIT_REACHED` |
| `PATCH /review-snippets/:id` | `teacher` | Body: `{ category?, text? }` | `200 FeedbackSnippetView` | `400 VALIDATION_ERROR`, `401`, `403`, `404 FEEDBACK_SNIPPET_NOT_FOUND` |
| `PUT /review-snippets/reorder` | `teacher` | Body: `{ orderedIds: UUID[] }` | `200 { items: FeedbackSnippetView[] }` | `400 VALIDATION_ERROR`, `401`, `403` |
| `DELETE /review-snippets/:id` | `teacher` | Sin cuerpo | `204 No Content` | `400 VALIDATION_ERROR`, `401`, `403`, `404 FEEDBACK_SNIPPET_NOT_FOUND` |
| `GET /assignments/:id/item-analysis` | `teacher` | Sin cuerpo | `200 AssignmentItemAnalysisResponse` | `400 VALIDATION_ERROR`, `401`, `403`, `404 ASSIGNMENT_NOT_FOUND`, `422 ITEM_ANALYSIS_UNSUPPORTED_TYPE` |

### 5.2 Extensiones en endpoints existentes

| Endpoint | Roles | Cambio exacto |
| --- | --- | --- |
| `GET /reviews/queue`, `GET /reviews/graded` | `teacher` | `ReviewQueryDto` añade `assignmentId?: UUID v4` para filtrar entregas de una asignación concreta dentro del tenant. |
| `GET /attempts/:id/review-detail` | `teacher` | Añade `structuredRubric: StructuredRubric \| null` (en el detalle de actividad) y `review.rubricSelections: RubricSelection[] \| null`. |
| `POST /attempts/:id/review` | `teacher` | `SubmitReviewDto` añade `rubricSelections?: RubricSelection[] \| null`. Valida integridad (`422 INVALID_RUBRIC_SELECTIONS`), persiste en `Review.rubric_selections` y devuelve `review.rubricSelections`. Nunca modifica `Attempt.score` desde `rubricSelections`. |
| `POST /activities`, `PATCH /activities/:id`, `GET /activities/:id` | `teacher` | Aceptan y devuelven `structuredRubric?: StructuredRubric \| null` en `open_question` (`config`) y `speaking` (`SpeakingDetail.structured_rubric`), heredado en `duplicateActivity`. |
| `GET /student/feedback`, `GET /student/assignments/:assignmentId/feedback` | `student` | Cada intento devuelve `rubricBreakdown: StudentRubricBreakdownItem[] \| null`, poblado únicamente cuando `showRubricToStudent === true` y existen selecciones guardadas. |

### 5.3 Formas clave de respuesta

```ts
type FeedbackSnippetCategory = 'encouragement' | 'pronunciation' | 'grammar' | 'vocabulary' | 'general';

type StructuredRubric = {
  criteria: Array<{
    id: string; // UUID
    title: string; // 1..100 sin HTML
    levels: Array<{
      id: string; // UUID
      label: string; // 1..60 sin HTML
      description?: string; // <= 300 sin HTML
      points: number; // 0.0..5.0 (1 decimal)
    }>; // 2..4 niveles
  }>; // 1..6 criterios
};

type AssignmentItemAnalysisResponse = {
  assignmentId: string;
  activityId: string;
  activityTitle: string;
  activityType: 'fill_blank' | 'exam';
  gradedStudentCount: number;
  evaluatedAt: string; // ISO-8601 UTC (reloj del servidor)
  blanks: Array<{
    itemId: string;
    itemIndex: number; // 1-based
    blankId: string;
    blankIndex: number; // 1-based
    promptPreview: string;
    correctCount: number;
    incorrectCount: number;
    unansweredCount: number;
    accuracyPercent: number; // 0..100
    needsReinforcement: boolean; // gradedStudentCount > 0 && accuracyPercent < 60
    expectedOptionText: string;
    topDistractor: { optionId: string; text: string; count: number } | null;
  }>;
};
```

### 5.4 Códigos de error y rate limiting

- **Códigos nuevos registrados en [architecture §13](../planning/architecture-overview.md) (decisión 163):**
  - `FEEDBACK_SNIPPET_LIMIT_REACHED` (`409`, se alcanzó el tope de `50` frases rápidas en la organización).
  - `FEEDBACK_SNIPPET_NOT_FOUND` (`404`, frase rápida inexistente o de otra organización).
  - `INVALID_RUBRIC_SELECTIONS` (`422`, criterios/niveles inexistentes, duplicados o actividad sin rúbrica estructurada).
  - `ITEM_ANALYSIS_UNSUPPORTED_TYPE` (`422`, diagnóstico por ítem solicitado para una actividad distinta de `fill_blank` o `exam`).
- **Códigos reutilizados:** `ASSIGNMENT_NOT_FOUND` (`404`), `ATTEMPT_NOT_FOUND` (`404`), `COMMENT_REQUIRED` (`400`), `SCORE_NOT_EDITABLE` (`422`), `SCORE_OUT_OF_RANGE` (`422`), `VALIDATION_ERROR` (`400`), `AUTH_UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `RATE_LIMITED` (`429`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** todos los endpoints usan la cubeta autenticada estándar (`120 req/min` por usuario).

## 6. Modelo de datos

Cambio aditivo mediante **Prisma Migrate** sobre los `34` modelos actuales ([architecture §6.2–§6.5](../planning/architecture-overview.md) + `SPEC-19`), llevando el esquema a **`35` modelos** (`34` de tenant con `organization_id` directo + `Organization`).

### 6.1 Nuevo enum `FeedbackSnippetCategory` y modelo `FeedbackSnippet` (`feedback_snippets`)

- **Enum `FeedbackSnippetCategory`:** `encouragement`, `pronunciation`, `grammar`, `vocabulary`, `general`.

| Columna | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- |
| `id` | `String @id @default(uuid()) @db.Uuid` | `NOT NULL` | Clave primaria |
| `organization_id` | `String @db.Uuid` | `NOT NULL` | FK `Organization(id)` `onDelete: Restrict` (decisión 89) |
| `category` | `FeedbackSnippetCategory` | `NOT NULL` | Categoría cerrada (decisión 163) |
| `text` | `String @db.VarChar(300)` | `NOT NULL` | Texto plano de la frase rápida |
| `position` | `Int` | `NOT NULL`, default `0` | Orden en el panel (`CHECK (position >= 0)`) |
| `created_by` | `String @db.Uuid` | `NOT NULL` | FK `User(id)` `onDelete: Restrict` (decisión 80) |
| `created_at` | `DateTime @default(now()) @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |
| `updated_at` | `DateTime @updatedAt @db.Timestamptz` | `NOT NULL` | Timestamp del servidor |

- **Relaciones inversas:** `Organization.feedback_snippets FeedbackSnippet[]`, `User.feedback_snippets FeedbackSnippet[] @relation("FeedbackSnippetCreator")`.
- **Índices en `feedback_snippets`:** `@@index([organization_id, position])`, `@@index([created_by])`.
- **Restricción SQL en migración:** `CHECK (position >= 0)`.

### 6.2 Columnas aditivas en tablas existentes

| Modelo (`tabla`) | Columna nueva | Tipo Prisma / PG | Nulabilidad / Defecto | Notas |
| --- | --- | --- | --- | --- |
| `SpeakingDetail` (`speaking_details`) | `structured_rubric` | `Json?` | `NULL` | Rúbrica clicable opcional (`StructuredRubricSchema`); convive con `rubric: String?` (`SPEC-12`) |
| `Review` (`reviews`) | `rubric_selections` | `Json?` | `NULL` | Selecciones de nivel por criterio (`RubricSelectionsSchema`); `Review` sigue sin nota ni fecha de calificación (decisión 72) |

- **Tablas sin cambios de columnas:** `OpenQuestionDetail` (almacena `structuredRubric?` dentro de su columna `config: Json` existente), `Attempt`, `Assignment`, `Activity`, `ReviewAudioAsset`, `MediaAsset`. No se requieren nuevos índices en `attempts` para `item-analysis`, pues `@@unique([assignment_id, student_id, attempt_number])` ya cubre la lectura indexada por `assignment_id`.

## 7. Interfaz

Textos en español de Colombia, conformidad WCAG 2.2 AA (decisión 133), objetivos táctiles `>= 48 × 48 px` en controles interactivos móviles/tablet, cero dependencias npm nuevas y cero HTML crudo (`dangerouslySetInnerHTML` prohibido). El panel docente mantiene el diseño Kids (`data-teacher-theme="kids"`, `SPEC-15`).

### 7.1 Revisión ágil (*SpeedGrader*) y banco de frases — `/revision`

- **Cabecera *SpeedGrader* y filtros:**
  - Selector adicional «Asignación» en la barra de filtros (sincronizado con `?assignmentId=...` en URL; botón «Limpiar filtros» limpia también `assignmentId`).
  - Barra de navegación rápida sobre el inspector: indicador tabular `Entrega X de Y`, botones `← Anterior` y `Siguiente →` (deshabilitados en extremos y anunciando posición) y ayuda discreta de atajos (`Alt + ← / →`).
  - Al pulsar `← Anterior`, `Siguiente →`, otra fila de la cola o cambiar filtros con `isDirty === true`, se abre un `AccessibleModal` (*«Tienes cambios sin guardar en esta entrega. ¿Quieres descartarlos y continuar?»* con «Seguir editando» y «Descartar y salir»).
  - En pestaña Pendientes, junto a «Guardar calificación», botón primario destacado **«Guardar y pasar a la siguiente»** (deshabilitado mientras envía o mientras sube una nota de voz de `SPEC-19`). Al terminar la última entrega filtrada, muestra mensaje de confirmación *«¡Listo! Calificaste todas las entregas pendientes de este filtro.»*.
- **Panel de frases rápidas y modal CRUD:**
  - Bloque compacto encima del campo de comentario con chips de filtro por categoría (`Todas`, `Aliento`, `Pronunciación`, `Gramática`, `Vocabulario`, `General`), chips clicables de inserción y botón «Gestionar frases».
  - Modal CRUD («Banco de frases rápidas», contador `X / 50`): formulario de nueva frase (categoría + texto `<= 300`), lista con edición en línea, botones «Subir»/«Bajar» por teclado y eliminación con confirmación. Estado vacío: *«Aún no tienes frases rápidas guardadas. Crea la primera para agilizar tus comentarios.»*.
- **Rúbrica clicable en el inspector:**
  - Si la actividad tiene `structuredRubric`, aparece un bloque «Rúbrica de evaluación» con cada criterio como `fieldset`/`legend` y sus niveles como opciones seleccionables (`radiogroup` / botones con `aria-pressed`).
  - En primera calificación manual, muestra resumen *«Puntaje sugerido por rúbrica: X,X / 5,0»* y aplica el valor editable a `scoreInput`. En intentos ya `graded`, muestra aviso *«La nota ya fue publicada y no cambia; puedes ajustar los niveles descriptivos de la rúbrica.»*.
- **`data-testid` en `/revision`:** `teacher-review-assignment-filter`, `teacher-review-speedgrader-counter`, `teacher-review-prev`, `teacher-review-next`, `teacher-review-save-and-next`, `teacher-review-dirty-modal`, `teacher-review-snippets-bar`, `teacher-review-snippet-chip`, `teacher-review-snippets-manage`, `teacher-review-rubric-panel`, `teacher-review-rubric-suggested-score`.

### 7.2 Editor de rúbrica clicable — `/actividades/nueva` y `/actividades/[id]`

- En `OpenQuestionSpeakingEditor`, conmutador accesible entre «Rúbrica en texto libre» y «Rúbrica clicable por criterios» (permitiendo conservar texto libre existente sin pérdida), constructor de hasta `6` criterios × `2..4` niveles (`0,0–5,0`), botón «Cargar plantilla ejemplo» (3 criterios estándar en español) y vista previa del puntaje sugerido.
- **`data-testid` en editor:** `teacher-rubric-mode-toggle`, `teacher-rubric-add-criterion`, `teacher-rubric-criterion-card`, `teacher-rubric-add-level`.

### 7.3 Desglose de rúbrica en portal estudiante — `/feedback` (Kids y Teens)

- Cuando `rubricBreakdown` no es `null` (`showRubricToStudent === true`), se muestra debajo del comentario escrito y junto a stickers/nota de voz de `SPEC-19` sin añadir clics extra (`<= 3–4` clics desde `/inicio`, [architecture §3.1](../planning/architecture-overview.md)):
  - **Kids:** tarjeta cálida «Cómo te fue en cada parte» listando criterio + insignia del nivel alcanzado + descripción breve (compatible con `ListenButton` TTS si existe en la postal).
  - **Teens:** lista limpia «Desglose de criterios» con criterio, nivel alcanzado y descripción.
- **`data-testid` estudiante:** `student-feedback-rubric-breakdown`, `student-feedback-rubric-criterion`.

### 7.4 Diagnóstico por pregunta — `/asignaciones/[id]`

- Bloque **«Diagnóstico por pregunta»** visible solo cuando `assignment.activity.type` es `fill_blank` o `exam`:
  - Cabecera con subtítulo *«Calculado sobre el último intento calificado de N estudiantes»* y botón **«Revisar entregas en SpeedGrader»** → `/revision?assignmentId=<id>`.
  - Estados: cargando (skeleton), vacío (`N = 0`: *«Aún no hay entregas calificadas para generar el diagnóstico por pregunta.»*), error (`ErrorState` con botón «Intentar de nuevo») y éxito con tarjetas/filas ordenadas por acierto ascendente: enunciado resumido, porcentaje `XX %` + barra visual accesible (`aria-label`), conteos «Aciertos: X · Errores: Y · Sin responder: Z», respuesta esperada, distractor más elegido (*«Error más frecuente: "…" (K alumnos)»*) e insignia doblemente codificada (icono de alerta + texto «Reforzar en clase») cuando `< 60 %`.
- **`data-testid` en `/asignaciones/[id]`:** `teacher-assignment-item-analysis`, `teacher-assignment-item-analysis-row`, `teacher-assignment-item-analysis-alert`, `teacher-assignment-open-speedgrader`.

### 7.5 Mensajes de error mapeados en UI

- `FEEDBACK_SNIPPET_LIMIT_REACHED`: *«Alcanzaste el máximo de 50 frases rápidas. Edita o elimina una existente para crear otra.»*
- `FEEDBACK_SNIPPET_NOT_FOUND`: *«No encontramos esa frase rápida. Actualiza la lista e intenta de nuevo.»*
- `INVALID_RUBRIC_SELECTIONS`: *«Las selecciones de la rúbrica no coinciden con los criterios de esta actividad. Recarga la entrega e intenta de nuevo.»*
- `ITEM_ANALYSIS_UNSUPPORTED_TYPE`: *«El diagnóstico por pregunta está disponible únicamente para actividades de completar espacios y exámenes.»*

## 8. Seguridad y privacidad

- **Guards y aislamiento multi-tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en todos los endpoints; `FeedbackSnippet` incluye `organization_id` directo y queda protegida por `TenantPrismaExtension` y filtros explícitos en servicio (prohibido `findUnique` por `id` sin `organization_id`). `proxy.ts` no autoriza (decisión 58).
- **Protección de claves de respuesta (`answer_key`, decisión 75):** `GET /api/v1/assignments/:id/item-analysis` es exclusivo de `@Roles(Role.teacher)` (`403 FORBIDDEN` para estudiantes) y resuelve `expectedOptionText` exclusivamente en servidor. Ningún endpoint estudiantil expone `answer_key` ni el diagnóstico grupal.
- **Privacidad de menores y ausencia de PII ([architecture §8.5](../planning/architecture-overview.md)):** el diagnóstico por ítem devuelve únicamente conteos agregados (`correctCount`, `incorrectCount`, `unansweredCount`, `topDistractor.count`), sin listar nombres, correos ni identificadores de estudiantes. Los logs y Sentry registran solo `organizationId`, `assignmentId`, `attemptId`, `snippetId` y códigos de error; nunca textos de comentarios, frases, respuestas ni datos de alumnos.
- **Prevención de XSS e higiene en tablets compartidas:** todos los textos de frases rápidas, títulos/niveles de rúbrica y enunciados rechazan etiquetas HTML en Zod y se renderizan como texto plano React (sin `dangerouslySetInnerHTML`). Las rutas de API usan `Cache-Control: no-store` y `NetworkOnly` en Service Worker; el cierre de sesión limpia la caché de TanStack Query (`clearSharedDeviceSession`).

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-20 RF-1: esquemas Zod de FeedbackSnippet, StructuredRubric, RubricSelections, calculateSuggestedRubricScore y AssignmentItemAnalysis validan límites, rechazan HTML y preservan retrocompatibilidad` |
| RF-2 | Unitaria API (`schema.spec.ts`) | `SPEC-20 RF-2: schema.prisma declara 35 modelos (34 tenant con organization_id), FeedbackSnippet con onDelete/índices/CHECK, columnas opcionales de rúbrica y Review sin nota ni fecha de calificación` |
| RF-3 | Integración API (PG18) | `SPEC-20 RF-3: /review-snippets ejecuta CRUD, tope atómico de 50 (409 FEEDBACK_SNIPPET_LIMIT_REACHED), reorder transaccional, aislamiento multi-tenant (404) y RBAC student (403)` |
| RF-4 | Integración API (PG18) | `SPEC-20 RF-4: filtro assignmentId en /reviews/queue y /graded, persistencia/validación de rubricSelections (422 INVALID_RUBRIC_SELECTIONS), Attempt.score inmutable (422 SCORE_NOT_EDITABLE) y exposición condicional de rubricBreakdown según showRubricToStudent` |
| RF-5 | Integración API (PG18) | `SPEC-20 RF-5: GET /assignments/:id/item-analysis usa último intento graded por alumno, lee ambos formatos de answers de ScoringService, separa unansweredCount vs topDistractor, ordena por accuracyPercent ASC, rechaza tipos no soportados (422), aísla tenants (404), bloquea student (403) y responde < 500 ms` |
| RF-6 | Unitaria Web + Playwright | `SPEC-20 RF-6: SpeedGrader en /revision sincroniza assignmentId, navega Anterior/Siguiente con paginación >20, protege isDirty ante polling 30 s, confirma descarte y ejecuta Guardar y pasar a la siguiente sin carreras` |
| RF-7 | Unitaria Web + Playwright | `SPEC-20 RF-7: chips de frases rápidas insertan en posición de cursor sin sobrescribir ni exceder 2000 chars y modal CRUD crea, edita, reordena por teclado y elimina frases respetando tope 50` |
| RF-8 | Unitaria Web + Playwright | `SPEC-20 RF-8: OpenQuestionSpeakingEditor alterna rúbrica libre/clicable, RevisionInspectorPanel sugiere nota 0,0–5,0 editable (e inmutable tras graded) y /feedback (Kids y Teens) muestra rubricBreakdown solo si showRubricToStudent = true` |
| RF-9 | Unitaria Web + Playwright | `SPEC-20 RF-9: bloque Diagnóstico por pregunta en /asignaciones/[id] muestra barras, omisiones, distractor dominante, alerta doble codificada <60 %, enlace a /revision?assignmentId=... y permanece oculto en open_question/speaking` |
| RF-10 | E2E + Axe + Guardrails | `SPEC-20 RF-10: recorrido integral SpeedGrader + frases + rúbrica clicable + feedback alumno + diagnóstico por ítem logra 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** calificar 3 entregas seguidas en `/revision` usando *SpeedGrader*, insertar una frase rápida, marcar criterios de una rúbrica clicable en escritorio (`1280 px`) y tablet (`800 px`), comprobar el desglose en `/feedback` desde móvil Kids/Teens (`360 px`), y revisar el bloque «Diagnóstico por pregunta» en `/asignaciones/[id]` sobre una asignación real de `fill_blank` o `exam`.

## 10. Fuera de alcance y decisiones diferidas

- **Diagnóstico por ítem en microjuegos (`ActivityType.game`):** diferido porque los microjuegos son práctica autónoma 24/7 fuera de `Assignment` con intentos repetidos (decisiones 111 y 130).
- **Diagnóstico por ítem para `ActivityType.listening`:** se incorporará al construir el 6.º tipo de actividad en `SPEC-23` (`FEAT-09b`).
- **Rúbricas con pesos diferenciados por criterio o cálculo automático de nota en servidor desde rúbrica:** diferidas; en v1 todos los criterios ponderan por igual en la sugerencia de UI y `Attempt.score` conserva el control explícito docente y su inmutabilidad tras `graded` (decisiones 72 y 109).
- **Frases rápidas compartidas entre organizaciones o exportables:** diferidas a Fase 2 ([CONTEXT §2.2](../.agents/CONTEXT.md)).
- **Asistencia con IA en runtime para redactar feedback o rúbricas:** excluida ([CONTEXT §2.4](../.agents/CONTEXT.md)).

## 11. Preguntas abiertas

| # | Pregunta | Propuesta vigente | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q20-01 | Tope, categorías y seed inicial del banco de frases rápidas (`FeedbackSnippet`) | **Cerrada (Decisión 163):** tope de `50` frases por organización, `5` categorías cerradas (`encouragement` / Aliento, `pronunciation` / Pronunciación, `grammar` / Gramática, `vocabulary` / Vocabulario, `general` / General) y `8` frases pedagógicas iniciales en seed (`DEC-PED-04`) solo si la organización tiene `0` frases. | Líder del proyecto | 2026-12-25 | — |
| Q20-02 | Convivencia y visibilidad de la rúbrica clicable (`structuredRubric` / `rubricSelections`) | **Cerrada (Decisión 163):** opt-in junto a la rúbrica en texto libre (`SPEC-12`), `1..6` criterios × `2..4` niveles con puntaje `0,0–5,0` que solo sugiere nota editable en UI (`Attempt.score` único e inmutable tras `graded`, Decisiones 67 y 109), y `rubricBreakdown` visible en `/feedback` únicamente cuando `showRubricToStudent = true` (`DEC-PED-03`). | Líder del proyecto | 2026-12-25 | — |
| Q20-03 | Alcance inicial del diagnóstico por ítem (`GET /api/v1/assignments/:id/item-analysis`) | **Cerrada (Decisión 163):** v1 acotado exclusivamente a asignaciones de `fill_blank` y `exam` (`422 ITEM_ANALYSIS_UNSUPPORTED_TYPE` en otros tipos), calculado sobre el último intento `graded` por estudiante y resaltando huecos con `< 60 %` de acierto. | Líder del proyecto | 2026-12-25 | — |

*(No quedan preguntas abiertas ni pendientes `P-n` en [CONTEXT §15](../.agents/CONTEXT.md). `SPEC-20` está **Aprobada** el 2026-12-25 y habilita `ENG-250` a `ENG-256`.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-25 | Creación del borrador de `SPEC-20` (`Estado: Borrador`, 10 RF trazados a `ENG-250`–`ENG-256`, modelo `FeedbackSnippet`, columnas opcionales `SpeakingDetail.structured_rubric` y `Review.rubric_selections`, *SpeedGrader* con protección `isDirty`, banco de frases rápidas, rúbrica clicable y diagnóstico por ítem `fill_blank`/`exam`, con `Q20-01`–`Q20-03` abiertas en §11) | Formalización SDD inicial de la Etapa 21 — Revisión ágil y diagnóstico por ítem (`FEAT-06` + `FEAT-07`, cierre de Ola 2 del Plan Maestro SDD; pendiente cierre de Ronda 29 en `CONTEXT §14`) |
| 2026-12-25 | Cierre de `Q20-01`–`Q20-03` (Ronda 29, Decisión 163), actualización de `architecture §13` y `§14.15` y cambio de estado `Borrador` → `Aprobada` | Confirmación y aprobación explícita del líder del proyecto (sin iniciar implementación aún) |
| 2026-12-25 | Implementación completa de `ENG-250` a `ENG-256` y cambio de estado `Aprobada` → `Implementada` | Contratos `packages/shared`, migración Prisma aditiva (`35` modelos), backend `/review-snippets` + `rubricSelections`/`rubricBreakdown` + `/assignments/:id/item-analysis`, UI *SpeedGrader*/frases/rúbrica clicable/diagnóstico por pregunta, pruebas PG18 real + Web + Playwright/axe (`wcag22aa`), Worker `0.78 MB` gzip, guardrails `0` errores y `planning/manual-profesora.md` actualizado; pendiente validación manual en dispositivos reales para `Verificada` |
