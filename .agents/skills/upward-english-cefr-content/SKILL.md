---
name: upward-english-cefr-content
description: "Genera, revisa y valida actividades pedagógicas, microjuegos, bancos A1-B2, seeds locales y ejemplos de feedback docente para Upward English (niños y adolescentes de 7 a 14 años). Úsala siempre que haya que crear o auditar ejercicios de fill_blank, open_question, speaking, exam, listening o las cinco mecánicas de game (match, order_words, drag_drop, memory, timed_choice), preparar el banco inicial ENG-135 o seeds de prueba, comprobar que un JSON cumpla los contratos Zod de packages/shared, o detectar consignas vagas, distractores débiles, respuestas ambiguas y desajustes entre nivel MCER (A1-B2) y segmento de edad (Kids vs Teens). Herramienta exclusiva de desarrollo offline: no introduce IA en runtime ni sustituye la autoría final de la profesora."
---

# upward-english-cefr-content — Contenido MCER A1–B2 para Upward English

Genera, audita y corrige actividades, microjuegos, seeds y pautas de feedback docente alineados con los niveles **A1, A2, B1 y B2** del MCER, diferenciando edad (**Kids 7–10** vs **Teens 11–14+**) y garantizando compatibilidad exacta con los contratos reales de `packages/shared`.

## Alcance y límites

- **Solo entorno de desarrollo y materiales offline:** nunca propongas ni conectes llamadas a APIs de IA en el runtime del producto (CONTEXT §2.4 y `planning/skills-propias-pendientes.md` §5). Toda calificación oficial ocurre de forma determinista en el servidor o por revisión manual de la profesora (`0,0–5,0`, umbral `3,0`).
- **Apoyo docente, no reemplazo:** el material generado es editable y sirve para pruebas, seeds o borradores de revisión docente (`ENG-135`). Separa siempre **lo que ve el alumno** (`publicPreview` / `toPublicConfig`) de la **guía docente y clave** (`answerKey`, `teacherNotes`, explicación de distractores y `explanation` posterior al cierre).
- **Jerarquía normativa:** `.agents/CONTEXT.md` → `planning/architecture-overview.md` → `specs/SPEC-03`, `SPEC-05` a `SPEC-08` y `SPEC-12` → `packages/shared/src/activities/` → `planning/rubrica-pedagogica-a1-b2.md`. Enlaza a esas fuentes en vez de duplicarlas.
- **Compuerta de producción:** si te piden modificar código de `apps/` o `packages/`, esquemas Zod o `seed-dev.ts`, carga antes `../upward-english-guardrails/SKILL.md` y verifica la spec aprobada con `../upward-english-spec/SKILL.md`.

## Camino corto

1. **Fija la ficha pedagógica antes de redactar ítems:** `level` (`A1` | `A2` | `B1` | `B2`), `targetSegment` (`kids` | `teens`), `type` (`fill_blank` | `open_question` | `speaking` | `game` | `exam` | `listening`, y `mechanic` si es `game`) y **un único objetivo comunicativo/gramatical** del nivel.
2. **Separa inglés (`level`) de presentación (`targetSegment`):** un alumno **Teens A1** necesita gramática básica con temas adolescentes (música, deportes, tecnología, horarios) sin tono infantil; un alumno **Kids A2** necesita pasado/comparativos con referentes cercanos (mascota, familia, colegio), frases breves y ejemplo claro.
3. **Construye el JSON con los contratos reales:** consulta [Contratos y plantillas JSON](references/contratos-json.md) para no cometer errores frecuentes (p. ej. `answerKey.items` anidado por `itemId` y `blankId`, `minDurationSeconds: 2`, `exampleUrl` solo `https://`, `exam` con `≥ 2` ítems al publicar, `order_words` con `sentences`).
4. **Verifica siempre con el script determinista** antes de entregar cualquier JSON o diagnóstico:

```bash
node .agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs <ruta-archivo.json> --publish
```

5. **Evalúa las dimensiones D1–D6** con la [Rúbrica pedagógica A1–B2](../../../planning/rubrica-pedagogica-a1-b2.md) y [Guía de revisión y trampas](references/revision-y-trampas.md) para cazar ambigüedades semánticas que ningún esquema Zod detecta por sí solo.

| Necesidad | Lectura bajo demanda |
| --- | --- |
| Estructura exacta de `config` y `answerKey`, UUIDs v4, duraciones y sobre de banco/seed | [Contratos y plantillas JSON](references/contratos-json.md) |
| Criterios MCER A1–B2, perfiles Kids/Teens, dimensiones `D1`–`D6` y feedback docente | [`planning/rubrica-pedagogica-a1-b2.md`](../../../planning/rubrica-pedagogica-a1-b2.md) |
| Trampas de ambigüedad (`D2`/`D3`), defectos conocidos (`S07-01`..`S07-05`) y formato de auditoría | [Guía de revisión y trampas](references/revision-y-trampas.md) |

## Reglas esenciales de generación y revisión

- **D1 · Consigna clara y accionable:** verbo concreto, sin etiquetas HTML (`<...>` es rechazado por Zod), indicando qué hacer y cuánto producir. Respeta `DEC-PED-01`: consignas operativas en **español** para **A1–A2** y en **inglés** a partir de **B1–B2** (todos los tipos de actividad y las 5 mecánicas de `game` editan y muestran `instructions`).
- **D2 · Distractores plausibles:** misma categoría gramatical, longitud parecida y errores reales de hispanohablantes (ej. `for` vs `since`, pasado regularizado, tercera persona, falso amigo). Usa `3–4` opciones por hueco desde A2 (`2–3` aceptable en Kids A1). Prohibidos distractores absurdos o duplicados tras `trim().toLowerCase()`. En `match`/`memory`/`drag_drop`, usa EN–ES en `A1` y progresa a sinónimos, antónimos o definiciones en inglés desde `A2`/`B1` (`DEC-PED-02`).
- **D3 · Clave 100 % inequívoca:** cada hueco, pregunta, par, categoría u oración debe admitir **una sola respuesta correcta**:
  - En `fill_blank` / `exam` / `timed_choice`, ancla el contexto temporal o causal (ej. `"Yesterday morning..."` para forzar *Past Simple* o 3er condicional; causa explícita para adjetivos de estado).
  - En `order_words`, evita adverbios móviles (`yesterday`, `often`, `always`) o listas coordinadas permutables (`dogs and cats`) salvo que la puntuación pegada al token inicial/final fije una única posición válida.
  - En `drag_drop`, usa categorías mutuamente excluyentes bajo un solo eje (no mezcles tiempo verbal con tema como `"Past actions"` vs `"School"`).
  - En `memory` y `match`, verifica correspondencia biyectiva 1:1 en significado: nunca repitas textos ni incluyas sinónimos cruzados que harían válido otro emparejamiento.
- **D4 · Contratos compartidos intactos (`packages/shared`):**
  - Todos los `id` internos son **UUID** válidos (`z.string().uuid()`); `title` tiene `1..100` caracteres (`CreateActivityDto`).
  - `fill_blank` y `exam`: cada hueco en `blanks` aparece como `{{blankId}}` **exactamente una vez** en `prompt`, sin marcadores huérfanos, cada ítem puede incluir `explanation` opcional (`≤ 1000`, sin HTML, revelada solo tras el cierre definitivo), y `answerKey.items` es `{ [itemId]: { [blankId]: optionId } }` (nunca plano `blankId -> optionId` como el bug `S07-01`). En `exam` publicado: mínimo `2` ítems con suma de `weight > 0` (preferir suma explícita `100`).
  - `open_question` y `speaking`: **prohibido** enviar `answerKey` (debe omitirse; ni `{}` ni `null` al crear). Ambos admiten `rubric` opcional (`≤ 2000`, sin HTML) y `showRubricToStudent` (`false` por defecto; actívalo cuando los criterios guíen al alumno sin regalar respuestas). En `open_question`, define `rubric` observable por puntos en `0,0–5,0` (no el genérico `"Grammar, vocabulary, and coherence"`). En `speaking`, `minDurationSeconds` es literal `2`, `maxDurationSeconds` en `2..300` ajustado a las metas (`15–45 s` Kids, `30–90 s` Teens o según complejidad) y `exampleUrl` solo `https://...` (omítelo si no hay audio real; en Kids/A1–A2 deja el guion modelo para que la profesora lo grabe).
  - `listening` (`SPEC-23`, Decisión 166): `media.audioAssetId` obligatorio para publicar (`422 LISTENING_AUDIO_REQUIRED`; en `--draft` es opcional), `1..30` preguntas (`multiple_choice` con `2..6` opciones únicas o `true_false` con `2` opciones), `maxPlays` (`null` o `1..10`, recomendado `2–3` o `null` en Kids), `transcript?` (`<= 5000`, sin HTML) + `showTranscriptAfterClose` (`false` por defecto) y `explanation?` por pregunta (revelados solo tras cierre definitivo sin reintento pendiente). `answerKey.questions` es `{ [questionId]: optionId }` biyectivo.
  - `game`: práctica abierta 24/7 en `/juegos` sin `Assignment` ni efecto en el promedio académico (`DEC 130`, `DEC 132`, `DEC 137`), con `instructions` editable (`≤ 2000`, sin HTML). Ajusta `timed_choice.timeLimitSeconds` a la lectura real (`25–30 s` A1–A2; `15–25 s` B1–B2 con enunciados `≤ 18` palabras) y `memory` a `4–6` pares en Kids (`8–12` cartas) y `6–10` en Teens (`12–20` cartas).
- **D5 y D6 · Feedback y gamificación:** en ejemplos de revisión docente (`open_question` / `speaking` o reintento en autocalificados), aplica la fórmula de 3 partes (**logro concreto + 1–2 focos de mejora + pista sin regalar la respuesta literal**) y `1–2` códigos válidos de `STICKERS` (`great_job`, `good_pronunciation`, `creative_answer`, `grammar_star`, `super_effort`, `keep_practicing`; máx. 3). Distingue siempre estrellas académicas (`Attempt.score`) de estrellas de práctica (`/juegos`) y nunca menciones rankings visibles para alumnos.

## Modos de trabajo y formato de salida

### Modo A · Generar actividad, lote o banco (`ENG-135` / seeds)
1. Redacta el archivo JSON siguiendo el sobre estándar de [Contratos y plantillas JSON](references/contratos-json.md) (`metadata` docente separado del payload `{ title, type, level, expectedDurationSeconds, minPlausibleSeconds, config, answerKey? }`).
2. Ejecuta `validate-cefr-content.mjs --publish` sobre el JSON generado y corrige cualquier error o advertencia estructural.
3. Revisa manualmente D1–D6 (unicidad semántica, distractores, nivel vs segmento y criterios `DEC-PED-01`–`DEC-PED-06` cerrados en `CONTEXT §14` Decisión 152).
4. Entrega: **(a)** resumen pedagógico (nivel, segmento, objetivo, vista del alumno vs guía docente), **(b)** JSON validado (o ruta del archivo), y **(c)** resultado literal del validador + veredicto `D1–D6`.

### Modo B · Auditar / corregir un ejercicio o JSON existente
1. Corre primero `validate-cefr-content.mjs --publish` sobre el JSON (o extrae el bloque JSON a un archivo temporal) para capturar todos los fallos de contrato (`D4`) y heurísticas automáticas.
2. Analiza el contenido frente a `D1`–`D6` buscando ambigüedades lingüísticas (`D3`), distractores débiles (`D2`), desajustes edad/nivel o errores de feedback/gamificación (`D5`/`D6`).
3. Reporta cada hallazgo clasificado como **`Bloqueante`**, **`Mejorable`** o **`Cumple`**, indicando:
   - **Dimensión / Regla** (`D1`–`D6` y esquema/función de `packages/shared`).
   - **Evidencia exacta** (campo/ID problemático y por qué falla en el servidor, en el runner o en clase).
   - **Corrección propuesta** + **JSON corregido y revalidado en verde** con `validate-cefr-content.mjs --publish` cuando el usuario pida versión corregida o ejemplo válido de reemplazo.
