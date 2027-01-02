# Contratos reales y plantillas JSON (`packages/shared`)

Fuentes de verdad en código:
- `packages/shared/src/enums.ts` (`Level`, `AgeSegment`, `ActivityType`, `GameMechanic`)
- `packages/shared/src/activities/registry.ts` (`validateActivityPayload`, `toPublicConfig`)
- `packages/shared/src/activities/fill-blank.ts`, `exam.ts`, `open-question.ts`, `speaking.ts`, `game.ts`, `durations.ts`
- `apps/api/src/activities/dto/activities.dto.ts` (`CreateActivityDto`)
- `packages/shared/src/api/reviews.ts` (`STICKER_CODES`, `STICKERS`)

## Índice
1. [Sobre estándar para bancos y seeds offline](#1-sobre-estándar-para-bancos-y-seeds-offline)
2. [Reglas comunes de `CreateActivityDto` y UUIDs](#2-reglas-comunes-de-createactivitydto-y-uuids)
3. [Contratos por tipo de actividad (`config` y `answerKey`)](#3-contratos-por-tipo-de-actividad-config-y-answerkey)
4. [Contratos de las 5 mecánicas de `game`](#4-contratos-de-las-5-mecánicas-de-game)
5. [Guía docente y feedback de ejemplo (`teacherGuide`)](#5-guía-docente-y-feedback-de-ejemplo-teacherguide)

---

## 1. Sobre estándar para bancos y seeds offline

Para preparar muestras docentes (como `ENG-135` en la Sesión 09) o seeds verificables sin mezclar notas internas con el payload de la API, usa este formato (individual o `{ "activities": [ ... ] }`):

```json
{
  "targetSegment": "kids",
  "pedagogicalGoal": "Present Simple affirmative (3rd person singular -s/-es) in daily pet routines",
  "teacherGuide": {
    "rationale": "Diseñado para Kids A1 (7-10 años) con oraciones de 8-11 palabras y contexto causal claro.",
    "distractorNotes": "Contrasta -s de tercera persona con forma base y gerundio sin auxiliar.",
    "pendingTeacherDecisions": ["DEC-PED-01"]
  },
  "activity": {
    "title": "A1 Kids: My Puppy's Day",
    "type": "fill_blank",
    "level": "A1",
    "expectedDurationSeconds": 180,
    "minPlausibleSeconds": 15,
    "config": { ... },
    "answerKey": { ... }
  }
}
```

- El objeto dentro de `"activity"` coincide **exactamente** con `CreateActivityDto` (`POST /api/v1/activities`): `{ title, type, level, config, answerKey?, expectedDurationSeconds?, minPlausibleSeconds? }`.
- El script `scripts/validate-cefr-content.mjs` acepta tanto:
  1. Un objeto `CreateActivityDto` directo (`{ title, type, level, config, ... }`),
  2. Un sobre con `{ targetSegment, pedagogicalGoal, teacherGuide, activity: { ... } }`,
  3. Un banco/lote `{ activities: [ ... ] }` o un array `[ ... ]`.
- Al proyectar lo que ve el alumno, `toPublicConfig(type, config, answerKey)` elimina `answerKey` en los 4 tipos calificados (`fill_blank`, `open_question`, `speaking`, `exam`, regla `G-C04`) y solo la adjunta en `game` para feedback inmediato de práctica.

---

## 2. Reglas comunes de `CreateActivityDto` y UUIDs

- **`title`**: string obligatorio, **`1..100` caracteres** (`@MinLength(1) @MaxLength(100)`). Recomendación para `/juegos` (`DEC-PED-06`): incluir prefijo o pista de nivel/tema (p. ej. `"A1 · Pet Pairs"` o `"B1 · Phrasal Verbs Sprint"`) porque `/juegos` muestra todos los juegos publicados sin filtro de nivel (`DEC 130`).
- **`type`**: `"fill_blank" | "open_question" | "speaking" | "game" | "exam" | "listening"`.
- **`level`**: `"A1" | "A2" | "B1" | "B2"`.
- **`expectedDurationSeconds` y `minPlausibleSeconds`**: enteros positivos opcionales (`>= 1`), siempre cumpliendo **`minPlausibleSeconds <= expectedDurationSeconds`** (`resolveActivityDurations`). Si un intento dura menos que `minPlausibleSeconds`, el servidor marca `implausible_duration`.
- **UUIDs estrictos:** todos los identificadores de ítems, huecos, opciones, oraciones, tokens, objetos, destinos, tarjetas y preguntas usan `z.string().uuid()` (formato estándar `xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx`, hex `0-9a-f`). **Nunca** uses IDs como `"item-1"`, `"b1"`, `"opt-a"` o hex con letras `g-z`: Zod los rechaza de inmediato.
- **Cero HTML:** ningún `prompt` admite etiquetas `<...>` (`!/<[^>]*>/.test(v)`).

---

## 3. Contratos por tipo de actividad (`config` y `answerKey`)

### 3.1 `fill_blank`
- **`config`** (`FillBlankConfigSchema`):
  - `instructions?`: string (`<= 2000`). *Nota `S07-02`: actualmente el runner del alumno no renderiza `instructions` en `fill_blank`, así que el `title` y el `prompt` deben ser autoexplicativos.*
  - `items`: array (`1..100`) de:
    - `id`: UUID
    - `prompt`: string (`1..5000`, sin HTML) que contiene `{{blankId}}` **exactamente 1 vez** por cada hueco de `blanks` y ningún `{{...}}` huérfano.
    - `blanks`: array (`1..20`) de `{ id: UUID, options: [{ id: UUID, text: string(1..200) }] }` (`2..20` opciones; textos únicos tras `trim().toLowerCase()`).
- **`answerKey`** (`FillBlankAnswerKeySchema`, **obligatoria**):
  - **Mapa anidado de 2 niveles** `itemId -> blankId -> optionId`:
  ```json
  {
    "items": {
      "11111111-1111-4111-8111-000000000001": {
        "22222222-2222-4222-8222-000000000001": "33333333-3333-4333-8333-000000000001"
      }
    }
  }
  ```
  - **Trampa mortal (`S07-01`):** nunca escribas `"items": { "<blankId>": "<optionId>" }` plano; falla `FillBlankAnswerKeySchema` y califica `0,0`.

### 3.2 `exam`
- **`config`** (`ExamPublishConfigSchema` al publicar):
  - `instructions?`: string (`<= 2000`). *(Ver nota `S07-02`: no depender solo de este campo).*
  - `items`: array (**`2..100` obligatorio para publicar**; en borrador `0..100`) de:
    - `id`: UUID
    - `weight`: número `0..100`. La suma total de `weight` debe ser `> 0`; preferir que sumen exactamente **`100`** (el servidor normaliza en décimas con `normalizeExamWeights`, rompiendo empates desde el último ítem). Evita `weight: 0` en ítems publicados.
    - `prompt` y `blanks`: idénticos a `fill_blank`.
- **`answerKey`** (`ExamAnswerKeySchema`, **obligatoria**):
  - Igual que `fill_blank`: `{ "items": { "<itemId>": { "<blankId>": "<optionId>" } } }` cubriendo todos los ítems y huecos sin sobrantes.

### 3.3 `open_question`
- **`answerKey`**: **prohibida** (omitir la propiedad `answerKey` por completo; si envías `{}` o cualquier objeto, `validateActivityPayload` lanza `ActivityValidationError`).
- **`config`** (`OpenQuestionConfigSchema`):
  - Admite formato multi-pregunta moderno (`items`: `1..50`) o pregunta única (`prompt`, `rubric?`, `maxLength?`). **Preferir `items` explícito** para uniformidad:
  ```json
  {
    "instructions": "Responde en inglés con un párrafo de 70 a 100 palabras.",
    "items": [
      {
        "id": "11111111-1111-4111-8111-000000000010",
        "prompt": "Tell us about an unforgettable school trip or family outing...",
        "rubric": "B1 (0,0-5,0): 1) Uso adecuado de Past Simple y Present Perfect (2,0 pts); 2) Conectores de secuencia y razón (1,5 pts); 3) Vocabulario pertinente y extensión de 70-100 palabras (1,5 pts).",
        "maxLength": 1500
      }
    ]
  }
  ```
  - *Nota `DEC-PED-03`:* `rubric` solo la ve la profesora en `/revision`; incluye siempre las expectativas clave (idioma, extensión, conectores o tiempo verbal) dentro de `prompt`/`instructions`.

### 3.4 `speaking`
- **`answerKey`**: **prohibida** (omitir la propiedad `answerKey`).
- **`config`** (`SpeakingConfigSchema`):
  - `prompt`: string (`1..5000`, sin HTML). Debe detallar qué decir, cuántas ideas incluir y un breve ejemplo escrito en A1–A2.
  - `exampleUrl?`: URL **`https://...`** válida o **omitido** (no usar `http://`, rutas relativas ni URLs ficticias inválidas; si aún no hay archivo subido en R2, omite `exampleUrl` y deja `teacherGuide.audioModelScript` para que la profesora lo grabe).
  - `minDurationSeconds`: literal **`2`** (cualquier otro número falla `z.literal(2)`).
  - `maxDurationSeconds`: entero **`2..300`** (default `120`; ajustar por nivel: A1 `45–60`, A2 `60–90`, B1 `90–150`, B2 `150–180`).

### 3.5 `listening` (`SPEC-23`, Decisión 166)
- **`config`** (`ListeningConfigSchema`):
  - `instructions?`: string (`<= 2000`, sin HTML).
  - `media?`: `{ audioAssetId?: UUID, imageAssetId?: UUID, imageAlt?: string(<= 200) }`. **`audioAssetId` obligatorio para publicar** (`LISTENING_AUDIO_REQUIRED`); máximo `1` audio y `10` imágenes distintas sumando cabecera y preguntas.
  - `maxPlays?`: entero `1..10` o `null` (ilimitadas por defecto).
  - `transcript?`: string (`<= 5000`, sin HTML) + `showTranscriptAfterClose?`: boolean (defecto `false`). Ambos se omiten en `toPublicConfig()`.
  - `questions`: array (`1..30`) de `{ id: UUID, kind: 'multiple_choice' | 'true_false', prompt: string(1..1000), options: [{ id: UUID, text: string(1..300) }], explanation?: string(<= 1000), media?: { imageAssetId?: UUID, imageAlt?: string } }`. En `true_false` exactamente `2` opciones; en `multiple_choice` `2..6` opciones con textos únicos.
- **`answerKey`** (`ListeningAnswerKeySchema`, **obligatoria**): `{ "questions": { "<questionId>": "<optionId>" } }` biyectivo.

---

## 4. Contratos de las 5 mecánicas de `game`

En todas las mecánicas:
- `type` es `"game"`.
- `config` es `{ mechanic: "<mecánica>", instructions?: "...", settings: { ... } }`.
- `answerKey` es `{ solution: { ... } }` (**obligatoria**).

### 4.1 `match` (Emparejar)
- `config.settings`:
  - `left`: `[{ id: UUID, text: string(1..200) }]` (`2..100`)
  - `right`: `[{ id: UUID, text: string(1..200) }]` (`2..100`, `left.length === right.length`)
- `answerKey.solution`:
  - `pairs`: `{ "<leftId>": "<rightId>" }` — biyección exacta: todos los `leftId` presentes y cada `rightId` usado **exactamente una vez**.

### 4.2 `order_words` (Ordenar palabras)
- **Usar formato multi-oración vigente (`sentences`)**:
- `config.settings`:
  - `sentences`: `[{ id: UUID, tokens: [{ id: UUID, text: string(1..200) }] }]` (`1..50` oraciones; cada oración con `2..100` tokens).
  - *(Consejo)*: presenta `tokens` en un orden o listado limpio y define el orden correcto exacto en `answerKey.solution.sentences` (el juego baraja de forma determinista por intento garantizando un orden distinto a la solución). Pega el punto o signo `?` al último token (`"soccer."`) y mayúscula inicial al primero (`"My"`) para eliminar ambigüedades de orden.
- `answerKey.solution`:
  - `sentences`: `{ "<sentenceId>": ["<tokenId1>", "<tokenId2>", ...] }` — permutación completa sin duplicados ni faltantes de los `tokens` de cada oración.

### 4.3 `drag_drop` (Arrastrar y soltar en categorías)
- `config.settings`:
  - `objects`: `[{ id: UUID, text: string(1..200) }]` (`2..100`)
  - `targets`: `[{ id: UUID, text: string(1..200) }]` (`2..100`)
- `answerKey.solution`:
  - `placements`: `{ "<objectId>": "<targetId>" }` — cada `objectId` de `objects` debe apuntar a un `targetId` existente en `targets`.

### 4.4 `memory` (Memoria de parejas)
- `config.settings`:
  - `cards`: `[{ id: UUID, text: string(1..200) }]` (**par** entre `4` y `100`; recomendado: Kids `8–12` cartas = `4–6` pares; Teens `12–16` cartas = `6–8` pares).
- `answerKey.solution`:
  - `pairs`: `[ ["<cardIdA>", "<cardIdB>"], ... ]` — partición exacta de todas las cartas en tuplas de 2 IDs distintos (`cardIdA !== cardIdB`), sin cartas repetidas ni sueltas.

### 4.5 `timed_choice` (Contra reloj)
- `config.settings`:
  - `timeLimitSeconds`: entero `5..120` (recomendado: Kids A1–A2 `20–30`; Teens A1–A2 `18–25`; Teens B1–B2 `15–20`).
  - `questions`: `1..100` objetos `{ id: UUID, prompt: string(1..5000, sin HTML), options: [{ id: UUID, text: string(1..200) }] }` (`2..20` opciones distintas tras `trim().toLowerCase()`).
- `answerKey.solution`:
  - `choices`: `{ "<questionId>": "<optionId>" }` — cada pregunta mapeada a una opción perteneciente a su propio `options`.

---

## 5. Guía docente y feedback de ejemplo (`teacherGuide`)

Cuando generes materiales para revisión docente o ejemplos de calificación (`SPEC-07`), puedes incluir en `teacherGuide.sampleReview` (fuera de `activity`):

```json
"sampleReview": {
  "scenario": "Entrega con idea comprensible pero verbos irregulares regularizados ('goed') · nota sugerida 3,2 y reintento habilitado",
  "comment": "Explicaste con claridad a dónde fuiste el fin de semana y con quién compartiste. Antes de tu nuevo intento, revisa el pasado irregular del verbo 'go' después de 'On Saturday I...' y une tus dos últimas frases con 'because'. ¡Anímate a enviar tu versión mejorada!",
  "stickers": ["super_effort", "keep_practicing"]
}
```

Códigos válidos únicos de `STICKER_CODES` (máximo 3 por revisión):
- `great_job` (`🌟 ¡Excelente trabajo!`)
- `good_pronunciation` (`🎙️ ¡Muy buena pronunciación!`, solo para `speaking`)
- `creative_answer` (`💡 ¡Respuesta muy creativa!`)
- `grammar_star` (`📚 ¡Estrella de la gramática!`)
- `super_effort` (`🚀 ¡Súper esfuerzo!`)
- `keep_practicing` (`💪 ¡Sigue practicando!`)
