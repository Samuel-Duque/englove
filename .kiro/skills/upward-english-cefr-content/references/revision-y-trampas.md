# Guía de revisión pedagógica, trampas semánticas y hallazgos vigentes

Complementa [`planning/rubrica-pedagogica-a1-b2.md`](../../../../planning/rubrica-pedagogica-a1-b2.md) con patrones de error que pasan (o fallan) en producción y la plantilla de auditoría.

## 1. Trampas semánticas frecuentes (válidas en Zod, pero `Bloqueantes` en clase)

Un JSON puede pasar `validateActivityPayload` al 100 % y aun así ser injusto para el alumno. Revisa siempre estos 7 patrones:

1. **Hueco sin anclaje temporal o causal (`fill_blank` / `exam` / `timed_choice`, `D3`):**
   - *Fallo:* `"The dog {{b1}} very {{b2}}."` con `["happy", "sad"]`, o `"If I {{b1}} earlier, I {{b2}} the bus."` con opciones de 2.º y 3.º condicional a la vez.
   - *Corrección:* añade causa o marcador temporal inequívoco (`"My puppy gets a new ball, so it..."`, `"Yesterday morning I arrived late. If I..."`).
2. **Tarjetas repetidas o sinónimos cruzados en `memory` y `match` (`D3`):**
   - *Fallo:* pares `["Big", "Grande"]` y `["Large", "Grande"]`, o definiciones genéricas que aplican a dos palabras de la columna izquierda.
   - *Corrección:* texto único en cada tarjeta del tablero y relación semántica 1:1 estricta.
3. **Categorías no excluyentes en `drag_drop` (`D3`):**
   - *Fallo:* destinos `"Past actions"` vs `"School"` con objetos como `"studied yesterday"` o `"went to class"`.
   - *Corrección:* clasifica bajo un único eje gramatical o léxico disjunto (`"Present Simple"` vs `"Past Simple"`, `"Countable"` vs `"Uncountable"`).
4. **Orden múltiple válido en `order_words` (`D3`):**
   - *Fallo:* `["I", "like", "dogs", "and", "cats"]` (`dogs and cats` = `cats and dogs`) o adverbios móviles sin puntuación (`["Yesterday", "we", "played", "tennis"]` donde `"We played tennis yesterday"` también es inglés natural).
   - *Corrección:* evita listas coordinadas simétricas y pega mayúscula inicial + signo final (`.` o `?`) a los tokens extremos (`"Yesterday,"` ... `"tennis."`), verificando que ninguna otra permutación de esos tokens exactos forme una oración bien puntuada.
5. **Velocidad lectora confundida con nivel de inglés en `timed_choice` (`D1` / `D4`):**
   - *Fallo:* `timeLimitSeconds: 5` con enunciados de 25 palabras.
   - *Corrección:* máximo ~18 palabras por pregunta y `20–30 s` en Kids A1–A2 (`15–20 s` en Teens B1–B2).
6. **Confusión entre `level` y `age_segment` (`D1`):**
   - *Fallo:* poner cuentos de hadas o diminutivos a un alumno **Teens A1**, o exigir ensayo abstracto sobre mercado laboral a **Kids A2**.
   - *Corrección:* cruza la tabla §2.1 (edad) con §2.2 (MCER) de `planning/rubrica-pedagogica-a1-b2.md`.
7. **Consignas abiertas sin andamiaje ni rúbrica observable (`open_question` / `speaking`, `D1` / `D5`):**
   - *Fallo:* `"Write about social media"` con `rubric: "Grammar and vocabulary"`, o `"Talk about your past"` con `maxDurationSeconds: 300` para un niño de 8 años.
   - *Corrección:* especifica número de ideas/palabras, conectores o tiempos esperados, tope realista de grabación y `rubric` desglosada sobre `5,0` puntos.
8. **Listening con audio sin `explanation`, `maxPlays` punitivo o transcript filtrado (`listening`, `D1` / `D4` / `D5`):**
   - *Fallo:* `maxPlays: 1` para Kids A1, `showTranscriptAfterClose: true` sin `transcript`, o intentar publicar sin `media.audioAssetId` (`422 LISTENING_AUDIO_REQUIRED`).
   - *Corrección:* usa `maxPlays: null` o `2–3` en Kids, incluye `explanation` por pregunta para feedback tras cierre definitivo y valida que `toPublicConfig()` omita `answerKey`, `explanation`, `transcript` y `showTranscriptAfterClose`.

## 2. Defectos del repositorio y decisiones docentes a tener en cuenta

Al generar o revisar contenido en el estado actual del proyecto (Sesión 07 / Sesión 08), respeta estas realidades:

- **`S07-01` (`seed-dev.ts`):** ejemplo real de `answer_key.items` plano en `fill_blank` que provoca nota `0,0`. Nunca copies ese patrón; usa siempre `{ items: { [itemId]: { [blankId]: optionId } } }`.
- **`S07-02` y `S07-04` (`instructions` en `fill_blank`, `exam` y `game`):** incluye `config.instructions` limpias porque el contrato las soporta, pero redacta `title` y `prompt` de forma que el alumno entienda la tarea aunque `instructions` aún no se muestre en `FillBlankExamRunner`.
- **`DEC-PED-01` a `DEC-PED-06` (pendientes de confirmar con la profesora):**
  - Mientras la profesora confirma `DEC-PED-01` y `DEC-PED-02`, usa instrucciones claras en español en `A1–A2` (y español o inglés directo en `B1–B2`), pares EN–ES solo en `A1` (y apoyo puntual en `A2`), y definiciones/contexto EN–EN en `B1–B2`, anotando en `teacherGuide.pendingTeacherDecisions` qué decisión aplica.
  - Por `DEC-PED-03`, recuerda que `rubric` es interna para `/revision`; las pistas de extensión y estructura deben figurar en `prompt`.
  - Por `DEC-PED-06` y `DEC 130`, pon títulos descriptivos con nivel en los microjuegos (`"A1 · ..."` / `"B2 · ..."`) para orientar al alumno en `/juegos`.

## 3. Plantilla de informe para Modo B (Auditoría y corrección)

Usa esta estructura concisa al revisar un ejercicio o JSON:

```markdown
### Diagnóstico de contenido MCER

- **Ficha:** `<nivel>` · `<segmento>` · `<tipo / mecánica>` · **Estado global:** `<Cumple | Mejorable | Bloqueante>`
- **Validación de contrato (`validate-cefr-content.mjs --publish`):** `<APROBADO | FALLÓ: resumen de errores>`

| Dimensión | Estado | Hallazgo concreto | Cómo corregirlo |
| --- | --- | --- | --- |
| D1. Consigna y objetivo | ... | ... | ... |
| D2. Distractores | ... | ... | ... |
| D3. Inequívocidad | ... | ... | ... |
| D4. Contrato `shared` | ... | ... | ... |
| D5–D6. Feedback / gamificación | ... | ... | ... |

### Versión corregida y verificada
(JSON corregido + confirmación de `validate-cefr-content.mjs --publish` en 0 errores)
```
