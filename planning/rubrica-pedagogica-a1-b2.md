# Upward English — Rúbrica pedagógica A1–B2

> **Corte:** 2026-12-16 (`SPEC-12`, decisiones 152 y 153) · **Sesión 07 + evolución `SPEC-12`.**
> **Propósito:** Criterio reusable para diseñar, revisar y aprobar actividades, microjuegos, retroalimentación y mensajería de gamificación por nivel MCER (**A1, A2, B1, B2**) y segmento de edad (**Kids 7–10** y **Teens 11–14+**). Sirve como referencia directa para la revisión docente, la skill `upward-english-cefr-content` y el banco de actividades (`ENG-135`).
> **Fuentes normativas:** [`.agents/CONTEXT.md`](../.agents/CONTEXT.md) (§5, §7.3, §8, §14, §16), [`specs/SPEC-03`](../specs/SPEC-03-gestor-de-contenidos.md), [`specs/SPEC-05`](../specs/SPEC-05-portal-e-intentos.md), [`specs/SPEC-06`](../specs/SPEC-06-microjuegos.md), [`specs/SPEC-07`](../specs/SPEC-07-revision-y-feedback.md), [`specs/SPEC-08`](../specs/SPEC-08-estadisticas.md), [`specs/SPEC-11`](../specs/SPEC-11-calidad-y-correcciones.md), [`specs/SPEC-12`](../specs/SPEC-12-mejoras-pedagogicas-y-progreso.md) y [`packages/shared/src/activities/`](../packages/shared/src/activities/).

---

## 1. Reglas de calificación y recompensas que se conservan intactas

Esta rúbrica evalúa **calidad pedagógica y claridad comunicativa** sin alterar ninguna regla de producto ni de servidor:

- **Calificación oficial (`0,0–5,0`):** Toda nota académica se calcula en el servidor (o la asigna manualmente la profesora en `open_question` y `speaking`) en escala colombiana `0,0–5,0` con un decimal y umbral de aprobación `3,0`. Tras la primera calificación (`status = 'graded'`), la nota es **inmutable** (`SPEC-07 RF-5`); solo pueden editarse comentario y stickers.
- **Exámenes ponderados (`exam`):** Solo admiten ítems de `fill_blank` (`min 2` para publicar). Los pesos se normalizan automáticamente al `100 %` en servidor; un ítem omitido vale `0` y su peso entra en el denominador (`SPEC-03`, `SPEC-05`).
- **Estrellas académicas (`0–3`):** Derivadas exclusivamente de `Attempt.score` (`scoreToStars`): `0,0` o nulo → `0` estrellas; `0,1–2,9` → `1` estrella; `3,0–4,4` → `2` estrellas; `4,5–5,0` → `3` estrellas.
- **Microjuegos (`game`) y estrellas de práctica:** Viven abiertos 24/7 en `/juegos` sin `Assignment`, fecha límite ni límite de intentos (`CONTEXT §5.3`, Decisión 111 y 130). Su puntaje interno `0,0–5,0` se convierte a **estrellas de práctica** (`0 %` → `0`; `1–59 %` → `1`; `60–89 %` → `2`; `≥ 90 %` → `3`), **no entra en las notas académicas ni en el promedio** y ordena únicamente el ranking privado de juegos de la profesora (`DEC 132`, `DEC 137`).
- **Racha semanal perdonable e insignias:** La racha cuenta semanas activas ISO en `America/Bogota` con al menos un evento `attempt_completed` o `audio_submitted`. Con racha `> 0`, un único **escudo de perdón** absorbe una semana inactiva y se recupera tras **2 semanas activas consecutivas** (`GamificationService`). Las insignias dependen de `BadgeRule` (`first_activity`, `first_audio`, `streak_4`, `streak_8`, `streak_12`, `anniversary_5`). El leaderboard de notas y el ranking de juegos son privados para la profesora.

---

## 2. Separación entre edad (`age_segment`) y nivel de inglés (`level`)

En Upward English el **nivel MCER** (`A1`–`B2`) define **qué inglés se evalúa** (gramática, vocabulario, complejidad discursiva) y el **segmento de edad** (`kids` 7–10 años vs `teens` 11–14+ años) define **cómo se presenta y dosifica la tarea** (carga cognitiva, tono, soporte de lectura y temas). Nunca deben confundirse: un estudiante **Kids** puede estar en **A2**, y un estudiante **Teens** puede iniciar en **A1**.

### 2.1 Perfil pedagógico por segmento de edad

| Criterio | Kids / Junior (7–10 años) | Teens (11–14+ años) |
| --- | --- | --- |
| **Interfaz y apoyos reales** | Tema lúdico, botones `≥ 48 px`, `ListenButton` (TTS `en-US` en consignas y títulos; `es-CO` en comentarios), `soundEnabled = true` por defecto en juegos, confeti celebratorio. | Tema limpio tipo estudio, sin botón `Escuchar`, `soundEnabled = false` por defecto en juegos; puede alternar a tema Kids desde `/perfil` si `can_switch_interface = true`. |
| **Carga de lectura por ítem** | Oraciones cortas (`5–12` palabras en A1; `8–16` en A2). Evitar bloques largos sin pausas visuales. | Oraciones y párrafos breves funcionales (`8–20` palabras en A1–A2; hasta `25–35` en B1–B2). |
| **Temática y registro** | Vida cotidiana infantil: familia, colegio, animales, juegos, comida, hobbies, superhéroes, naturaleza. | Vida adolescente: música, series, deporte, tecnología, viajes, metas, escuela secundaria, opiniones. **Evitar tono infantil** aun en A1. |
| **Dosificación por actividad** | `fill_blank`: `4–6` ítems (máx. 1–2 huecos/ítem); `memory`: `4–6` parejas (`8–12` tarjetas); `order_words`: `4–7` palabras/oración; `timed_choice`: `≥ 20–30 s`/pregunta. | `fill_blank`: `5–10` ítems; `memory`: `6–8` parejas (`12–16` tarjetas); `order_words`: `6–12` palabras/oración; `timed_choice`: `15–25 s`/pregunta. |
| **Consignas y ejemplos** | Consignas operativas en **español** para **A1–A2** (`DEC-PED-01`), con ejemplo modelo corto y audio modelo en `speaking` (`exampleUrl`) siempre que sea posible. Pares EN–ES en A1, progresando a sinónimos, antónimos y categorías desde A2/B1 (`DEC-PED-02`). | Consigna directa y sobria: en español para **A1–A2** y **en inglés a partir de B1–B2** (`DEC-PED-01`), especificando extensión mínima esperada. |

### 2.2 Progresión por nivel MCER (`A1`–`B2`)

| Nivel | Enfoque gramatical y funcional | Léxico y temáticas clave | Meta orientativa en `open_question` y `speaking` |
| --- | --- | --- | --- |
| **A1** (Acceso) | `be`, `have got`, *Present Simple* (rutinas/gustos), `can/can't`, `there is/are`, artículos, pronombres, preposiciones básicas (`in`, `on`, `at`), imperativos simples. | Saludos, colores, números, familia, escuela, animales, comida, clima, objetos cotidianos. | `open_question`: `2–3` oraciones simples (`15–35` palabras). `speaking`: `10–25 s` (`maxDurationSeconds: 60`). |
| **A2** (Plataforma) | *Past Simple* (regulares e irregulares frecuentes), *Present Continuous* vs *Simple*, *going to*, comparativos y superlativos, contables/incontables (`some/any/much/many`), conectores `and, but, because, so`. | Rutinas pasadas, vacaciones, compras, salud, barrio, planes de fin de semana, descripciones. | `open_question`: `1` párrafo corto de `4–6` oraciones (`40–70` palabras). `speaking`: `25–45 s` (`maxDurationSeconds: 90–120`). |
| **B1** (Umbral) | *Present Perfect* (experiencias, `for/since`), *Past Continuous* + *Simple*, primer condicional, modales de obligación/consejo (`must, have to, should`), voz pasiva simple, relativos (`who, which, that`), *used to*. | Experiencias, aprendizaje, tecnología, medio ambiente, cine/libros, toma de decisiones, narración con secuencia. | `open_question`: `1–2` párrafos (`70–120` palabras) con razón y ejemplo. `speaking`: `45–75 s` (`maxDurationSeconds: 120–150`). |
| **B2** (Avanzado) | Segundo y tercer condicional, *Past Perfect*, voz pasiva en varios tiempos, estilo indirecto (*reported speech*), modales de deducción (`must/might/can't have`), conectores de contraste y concesión (`although, despite, however`), colocaciones y *phrasal verbs*. | Argumentación, pros y contras, ética digital, cultura, futuro laboral/académico, hipótesis, matices de opinión. | `open_question`: texto estructurado (`120–180+` palabras) con postura, argumentos y cierre. `speaking`: `60–120 s` (`maxDurationSeconds: 150–180`). |

> **Criterio para perfiles cruzados:** En **Kids A2**, mantener complejidad lingüística A2 con temáticas cercanas (un fin de semana en familia, mascota, excursión escolar) y apoyo de voz/ejemplo. En **Teens A1**, usar vocabulario A1 con referentes adolescentes (playlist, videojuegos, deportes, horarios de clase) sin dibujos ni diminutivos infantiles.

---

## 3. Dimensiones de evaluación de la rúbrica

Cada actividad o paquete evaluado se califica por dimensión con tres estados:
- **Cumple:** Lista para asignar o publicar sin ajustes pedagógicos.
- **Mejorable:** Funciona técnicamente, pero presenta ambigüedad leve, distractores débiles o desajuste de edad/feedback; conviene editar antes de usar en clase.
- **Bloqueante:** Genera respuesta doble válida, falla la validación Zod/servidor, confunde al alumno o impide completar/calificar con justicia; **no publicar hasta corregir**.

| Dimensión | Qué verificar | Cumple | Mejorable | Bloqueante |
| --- | --- | --- | --- | --- |
| **D1. Consigna y objetivo** | Verbo de acción, idioma por nivel (`DEC-PED-01`: español `A1–A2`, inglés desde `B1`), relación con un objetivo MCER único, ausencia de HTML (`<tag>`), ajuste al segmento y separación entre instrucción y estímulo. | El alumno sabe qué hacer, en qué idioma responder y cuánto producir sin ayuda externa (`fill_blank`, `exam`, `open_question` y `game` muestran `instructions` al alumno). | Consigna genérica («Completa») o desajuste de idioma frente al nivel (`B1–B2` en español o `A1` complejo en inglés). | Consigna contradictoria, ausente, en nivel muy superior al objetivo o con HTML rechazado por Zod. |
| **D2. Plausibilidad de distractores** (`fill_blank`, `exam`, `timed_choice`) | Misma categoría gramatical, extensión similar, errores típicos reales de hispanohablantes, texto único tras `trim().toLowerCase()`. | Todos los distractores parecen posibles a primera lectura y obligan a pensar la regla objetivo. | 1 distractor obvio o poco natural (ej. idioma distinto, palabra absurda) o pistas visuales por longitud/mayúsculas. | Opciones duplicadas (rechazadas por Zod), dos opciones igualmente válidas o pista que delata la respuesta. |
| **D3. Inequívocidad de la clave** | Una sola respuesta correcta en `fill_blank`, `exam`, `match`, `order_words`, `drag_drop`, `memory` y `timed_choice`. | Exactamente una solución correcta verificable por contexto sintáctico y semántico. | Ligera ambigüedad estilística resuelta por contexto débil (ej. tiempo verbal posible en otro contexto). | Dos parejas/categorías/órdenes válidos (`order_words` con adverbios móviles, `drag_drop` solapado, `memory` ambiguo). |
| **D4. Adecuación a contratos (`shared`)** | Límites reales de [`packages/shared/src/activities/`](../packages/shared/src/activities/). | Cumple 100 % esquemas Zod, UUIDs, pesos en `exam`, `minDurationSeconds: 2` y `exampleUrl` HTTPS si aplica. | Valores extremos poco pedagógicos aunque válidos en Zod (ej. `timed_choice` de 5 s con enunciado largo, `memory` de 2 parejas muy trivial). | `answer_key` mal estructurado (como `S07-01`), `exam` con `< 2` ítems o suma de pesos `<= 0`, marcadores `{{id}}` huérfanos/duplicados. |
| **D5. Utilidad del feedback para reintento** | Comentario docente, rúbrica visible/oculta, `stickers` y lectura del recibo automático. | Al habilitar reintento, el alumno sabe **qué acertó**, **qué corregir** y **cómo mejorar** sin recibir la respuesta copiada. | Feedback genérico («Bien», «Mejora la gramática») o uso de stickers sin relación con la entrega. | Comentario desmotivador, punitivo, ausente en revisión manual (obligatorio en `open_question`/`speaking`) o que regala la respuesta literal antes del reintento. |
| **D6. Claridad de gamificación** | Distinción entre nota (`0,0–5,0`), estrellas académicas, estrellas de práctica en `/juegos`, racha semanal, escudo e insignias. | Tono acorde a `kids`/`teens`; deja claro que los microjuegos no afectan la nota y cómo se cuida la racha semanal. | Mensaje que mezcla «nota» con «práctica libre» o usa tono Kids en Teens (`S07-03`). | Prometer puntos/ranking público entre alumnos (prohibido: el leaderboard es privado docente) o penalizar por semana inactiva en racha 0. |

### Restricciones técnicas obligatorias por tipo y mecánica (`packages/shared`)

| Tipo / mecánica | Regla técnica real del contrato | Criterio pedagógico complementario |
| --- | --- | --- |
| `fill_blank` | `items` `1..100`; por ítem, `prompt` `1..5000` sin HTML, `explanation` opcional (`≤ 1000`, sin HTML, revelada solo tras cierre definitivo), `blanks` `1..20` con marcadores únicos `{{uuid}}`; por hueco, `2..20` opciones distintas tras `trim().toLowerCase()`; `answer_key.items` anidado `[itemId][blankId] = optionId`. | Usar `3–4` opciones por hueco desde A2 (`2–3` en Kids A1). Añadir `explanation` cuando refuerce la regla gramatical después del cierre (`PROP-05`). |
| `exam` | Mínimo `2` ítems al publicar (`ExamPublishConfigSchema`); cada ítem es `fill_blank` con `explanation` opcional (`≤ 1000`) y `weight` (`0..100`) normalizado al `100 %` (`normalizeExamWeights`). | Asignar mayor peso a ítems integradores (ej. 2 huecos o lectura breve) y pesos iguales a ítems equivalentes; evitar ítems con peso `0` al publicar. |
| `open_question` | Soporta `items` `1..50` (o `prompt` único), `rubric` opcional (`≤ 2000`), `showRubricToStudent` (`false` por defecto) y `maxLength` `1..10000` (default `2000`). | Definir siempre `rubric` concreta (criterios observables, no solo «Grammar»). Activar **Mostrar criterios al estudiante** (`DEC-PED-03`) cuando ayude a encuadrar la extensión o estructura esperada. |
| `speaking` | `prompt` `1..5000` sin HTML; `rubric` opcional (`≤ 2000`, sin HTML), `showRubricToStudent` (`false` por defecto), `exampleUrl` HTTPS opcional; `minDurationSeconds` fijo en `2`; `maxDurationSeconds` `2..300` (default `120`). | Proveer `exampleUrl` en A1–A2 (modelo de pronunciación y ritmo). Ajustar `maxDurationSeconds` según rango orientativo (`DEC-PED-05`: Kids `15–45 s`, Teens `30–90 s`, ampliable). |
| `game: match` | `left.length === right.length` (`2..100`), `pairs: Record<leftId, rightId>`. | `4–8` pares por partida; evitar que una palabra inglesa encaje con dos traducciones o definiciones del bloque derecho. |
| `game: order_words` | Multi-oración `sentences` (`1..50`, cada una `≥ 2` tokens) o legado `tokens`; evalúa posición exacta por texto normalizado. | `4–10` palabras (Kids A1–A2) hasta `14` (Teens B1–B2). Incluir signos de puntuación pegados al último token o evitar ambigüedad de posición de adverbios (`often`, `yesterday`). |
| `game: drag_drop` | `objects` (`2..100`) y `targets` (`2..100`); `placements: Record<objectId, targetId>`. | `2–4` categorías excluyentes y `4–12` objetos. Verificar que ningún objeto sea ambiguo entre dos destinos. |
| `game: memory` | `cards` par (`4..100`), `pairs: [idA, idB][]` (`≥ 2`); puntaje `foundPairs / (totalPairs + failedSelections)`. | `4–6` pares en Kids, `6–8` en Teens. Cada par debe tener vínculo único (palabra–traducción, presente–pasado irregular único, antónimo único). |
| `game: timed_choice` | `timeLimitSeconds` `5..120` (default `20`), `questions` `1..100`, opciones únicas `2..20`. | `20–30 s` en Kids A1–A2; `12–20 s` en Teens B1–B2. Enunciados de `≤ 18` palabras para no penalizar velocidad lectora sobre conocimiento del inglés. |

---

## 4. Feedback y gamificación: criterios de calidad

### 4.1 Retroalimentación inmediata (`CorrectionFeedback.tsx`) vs revisión docente (`RevisionInspectorPanel.tsx`)

1. **En actividades autocalificadas (`fill_blank`, `exam`) y microjuegos (`game`):**
   - Desde `SPEC-12` (`PROP-01` y `PROP-05`), `CorrectionFeedback.tsx` muestra en `fill_blank`/`exam` cada enunciado con la opción elegida por el alumno marcada como `Correcto` / `Incorrecto` (sin revelar jamás `answer_key`) y, **solo tras el cierre definitivo sin reintentos pendientes**, muestra la explicación docente (`¿Por qué?`) si fue redactada. En microjuegos traduce los UUIDs `submitted`/`expected` a texto legible (`match`, `order_words`, `drag_drop`, `timed_choice`) y conserva el resumen en `memory`.
   - **Implicación pedagógica:** Cuando la profesora habilite un nuevo intento en `fill_blank` o `exam` (desde la pestaña `Calificados` en `/revision`), debe escribir un comentario breve orientado a la pista sin regalar la respuesta, y aprovechar `explanation` en ítems clave para reforzar la regla una vez vencido el plazo definitivo.
   - En microjuegos (`game`), el estudiante ve estrellas (`0–3`) y el mensaje motivador normativo de `getGameMotivationMessage` (`scoring.ts`). Como puede repetir al instante con «Jugar de nuevo», el diseño debe evitar tableros frustrantes (tiempos imposibles o parejas confusas).

2. **En revisión manual (`open_question` y `speaking`):**
   - El comentario es **obligatorio** (`SPEC-07`), se complementa con **hasta 3 stickers** de `STICKERS` (`great_job`, `good_pronunciation`, `creative_answer`, `grammar_star`, `super_effort`, `keep_practicing`) y opcionalmente con la habilitación de **un nuevo intento** (con `retryExtendUntil` sugerido cuando la fecha original ya cerró o está próxima a vencer).
   - **Fórmula de comentario accionable (3 partes, 2–4 líneas):**
     1. **Acierto concreto:** qué logró el alumno (vocabulario, idea clara, pronunciación comprensible).
     2. **Foco único o doble de mejora:** el error más relevante para su nivel MCER (sin corregir absolutamente todo si abruma en A1–A2).
     3. **Pista / acción para reintentar o continuar:** cómo mejorarlo o qué revisar antes de grabar/escribir de nuevo.
   - **Criterio de stickers según perfil y nota:**
     - Usar `good_pronunciation` solo en `speaking` (o lectura en voz alta); `grammar_star` cuando haya buen uso estructural; `creative_answer` para ideas originales en `open_question`/`speaking`; `super_effort` y `keep_practicing` para sostener motivación cuando la nota es `< 3,5` o al habilitar reintento; `great_job` en entregas logradas (`≥ 4,0`). No saturar con 3 stickers por defecto en toda entrega: `1–2` bien elegidos comunican mejor que `3` repetidos.

### 4.2 Comunicación de estrellas, rachas e insignias

- **Estrellas académicas vs estrellas de práctica:** Explicar siempre que en misiones/actividades las estrellas resumen la nota (`3 ★` desde `4,5`; `2 ★` desde `3,0`; `1 ★` si es `> 0,0`), mientras que en `/juegos` las estrellas miden precisión de práctica (`≥ 90 %` → `3 ★`; `≥ 60 %` → `2 ★`) y **nunca bajan el promedio** (`SPEC-12` incorpora esta leyenda directamente en `/progreso` junto con las insignias «Por desbloquear», manteniendo oculta `anniversary_5` hasta que se desbloquee).
- **Racha semanal y escudo de perdón:** El alumno ve en `/inicio` y `/progreso`: (a) basta completar **1 actividad asignada o partida de microjuego en la semana** (lunes a domingo en hora de Colombia) para sumar semana activa; (b) si una semana no puede entrar, su **escudo activo** protege la racha y se recarga completando **2 semanas activas seguidas**.
- **Misiones e insignias (`DEC-PED-06`):** En Kids, todas las actividades asignadas usan de forma unificada la metáfora **«Mis Misiones»** y **«Misión NN»** (`/inicio`, `/progreso`, `/feedback` y runner); los microjuegos viven en el **Campamento de Microjuegos** (`/juegos`) con filtro visual opcional `Todos | A1 | A2 | B1 | B2` destacando **«Tu nivel»** sin restringir el acceso libre (Decisión 130).

---

## 5. Ejemplos concretos de problemas y correcciones (A1–B2)

A continuación se presentan **8 ejemplos de actividades/microjuegos** (2 por nivel A1–B2, cubriendo los 5 tipos y las 5 mecánicas) y **2 ejemplos de feedback docente** para reintento.

### Nivel A1

#### Ejemplo 1 · A1 · Kids (7–10) · `fill_blank`
- **Ejemplo con problema:**
  - `instructions`: `"Choose"`
  - `prompt`: `"The dog {{b1}} very {{b2}}."`
  - `blanks`: `b1` → `["is", "are", "elephant"]`; `b2` → `["happy", "sad"]`
- **Diagnóstico (`Bloqueante`):**
  1. **D1:** `instructions` demasiado vaga.
  2. **D2:** `"elephant"` es distractor absurdo (sustantivo frente a verbos).
  3. **D3:** `b2` admite tanto `"happy"` como `"sad"` por falta de contexto; ambas oraciones son gramaticalmente y semánticamente correctas.
- **Versión corregida (`Cumple`):**
  - `instructions`: `"Elige la forma correcta del verbo to be y el adjetivo que describe la situación."`
  - `prompt`: `"My puppy gets a new ball, so it {{b1}} very {{b2}} today."`
  - `blanks`:
    - `b1`: `["is", "am", "are"]` (clave: `"is"`)
    - `b2`: `["happy", "angry", "sleepy"]` (clave: `"happy"`)
  - *Por qué mejora:* Misma categoría gramatical en los distractores, contexto claro que hace inequívoco `"happy"` y vocabulario cotidiano para 7–10 años.

#### Ejemplo 2 · A1 · Kids (7–10) · `game: memory` + `game: order_words`
- **Ejemplo con problema (`memory`):**
  - Parejas: `["Big", "Grande"]`, `["Large", "Grande"]`, `["Small", "Pequeño"]`, `["Little", "Chico"]`.
- **Diagnóstico (`Bloqueante`):**
  - **D3:** Dos tarjetas distintas tienen el mismo texto `"Grande"` (y en español `"Pequeño"`/`"Chico"` son cuasi-sinónimos). Al voltear `"Big"` + `"Grande"` (la del par de `"Large"`), el sistema la marca como error aunque lingüísticamente sea cierta.
- **Versión corregida (`Cumple`, `memory` A1 Kids, 4 parejas = 8 tarjetas):**
  - Parejas 1:1 únicas: `["Dog", "Perro"]`, `["Cat", "Gato"]`, `["Bird", "Pájaro"]`, `["Fish", "Pez"]`.
  - *(Complemento `order_words` A1 Kids)*: evitar tokens `["I", "like", "dogs", "and", "cats"]` (permite `dogs and cats` o `cats and dogs`); usar `["My", "little", "brother", "likes", "soccer."]` con un único orden natural SVO.

---

### Nivel A2

#### Ejemplo 3 · A2 · Teens (11–14+) · `game: drag_drop`
- **Ejemplo con problema:**
  - Destinos (`targets`): `["Past actions", "School"]`
  - Objetos (`objects`): `["went to class", "visited grandma", "notebook", "studied yesterday"]`
- **Diagnóstico (`Bloqueante`):**
  - **D3:** Las categorías se cruzan (criterio temporal vs lugar). `"went to class"` y `"studied yesterday"` pertenecen legítimamente a ambos destinos.
- **Versión corregida (`Cumple`):**
  - `instructions`: `"Clasifica cada verbo según si está en presente o en pasado simple."`
  - `targets`: `["Present Simple", "Past Simple"]`
  - `objects`:
    - `Present Simple`: `"watch"`, `"go"`, `"study"`, `"play"`
    - `Past Simple`: `"watched"`, `"went"`, `"studied"`, `"played"`
  - *Por qué mejora:* Criterio gramatical único y mutuamente excluyente para A2, con mezcla balanceada de verbos regulares e irregulares.

#### Ejemplo 4 · A2 · Kids (7–10) · `speaking`
- **Ejemplo con problema:**
  - `prompt`: `"Talk about your past."`
  - `exampleUrl`: ausente · `maxDurationSeconds`: `300`
- **Diagnóstico (`Mejorable` → riesgo de bloqueo en niños):**
  1. **D1 / Edad:** Consigna demasiado amplia y abstracta para 8–10 años; el niño no sabe qué contar ni cuántas ideas decir.
  2. **D4:** `300 s` (5 minutos) intimida en A2 Kids; `exampleUrl` ausente quita modelo de pronunciación en pasado.
- **Versión corregida (`Cumple`):**
  - `prompt`: `"Tell us 3 things you did last weekend. You can say where you went, what you ate, and who you were with. Example: 'Last Saturday I visited my grandma, I ate pizza, and I played with my cousin.'"`
  - `exampleUrl`: `"https://.../a2-weekend-example.mp3"` (audio breve de 15 s grabado por la profesora)
  - `minDurationSeconds`: `2`, `maxDurationSeconds`: `60`

---

### Nivel B1

#### Ejemplo 5 · B1 · Teens (11–14+) · `exam`
- **Ejemplo con problema:**
  - Ítem 1 (`weight: 90`): `"She {{b1}} in Bogotá since 2022."` → `["has lived", "lived"]`
  - Ítem 2 (`weight: 10`): `"I {{b2}} a movie yesterday."` → `["watched", "have watched"]`
- **Diagnóstico (`Mejorable`):**
  1. **D2:** Solo 2 opciones por hueco en B1 Teens facilita acertar al azar (`50 %`).
  2. **D3 / D4:** Pesos desproporcionados (`90 %` vs `10 %`) para dos ítems de igual complejidad (1 hueco cada uno); un solo error en el ítem 1 deja la nota en `0,5 / 5,0`.
- **Versión corregida (`Cumple`):**
  - Balancear a **4–5 ítems** de `20–25 %` cada uno (o si son 2 ítems integradores, `50 % / 50 %`) y usar **3–4 opciones** contrastando tiempos de B1:
  - Ítem 1 (`weight: 50`): `"She {{b1}} in Bogotá since 2022, so she knows the city well."` → `["has lived", "lived", "is living", "lives"]` (clave: `"has lived"`).
  - Ítem 2 (`weight: 50`): `"While we {{b2}} to school yesterday, it started to rain."` → `["were walking", "walked", "have walked", "walk"]` (clave: `"were walking"`).

#### Ejemplo 6 · B1 · Teens (11–14+) · `game: timed_choice` + `game: match`
- **Ejemplo con problema (`timed_choice`):**
  - `timeLimitSeconds`: `5`
  - `prompt`: `"Read the situation carefully: Maria started studying English three years ago and she still studies it today at the academy. Which sentence expresses this correctly?"`
  - `options`: `["She studies English for three years", "She has studied English for three years", "She studied English since three years"]`
- **Diagnóstico (`Bloqueante`):**
  1. **D4 / D1:** `5 s` es insuficiente para leer 26 palabras en L2 más 3 opciones largas; mide velocidad de lectura extrema, no dominio de *Present Perfect*.
- **Versión corregida (`Cumple`):**
  - `timeLimitSeconds`: `20`
  - `prompt`: `"Maria started studying English in 2023 and still studies today. Choose the best sentence:"`
  - `options`:
    - `"She has studied English for three years."` (correcta)
    - `"She studied English for three years."` (distractor de *Past Simple*)
    - `"She has studied English since three years."` (distractor típico `for` vs `since`)
    - `"She is studying English since 2023."` (distractor de tiempo continuo)
  - *(Complemento `match` B1 Teens)*: emparejar *phrasal verbs* con definición en inglés (`"give up" → "stop trying"`, `"look after" → "take care of"`, `"find out" → "discover information"`, `"turn down" → "refuse an offer"`), verificando que ninguna definición aplique a dos verbos.

---

### Nivel B2

#### Ejemplo 7 · B2 · Teens (11–14+) · `open_question`
- **Ejemplo con problema:**
  - `prompt`: `"Write about social media."`
  - `rubric`: `"Grammar, vocabulary, and coherence."` (valor por defecto del editor)
- **Diagnóstico (`Mejorable`):**
  1. **D1:** Consigna demasiado abierta; no exige función comunicativa B2 (contrastar posturas, justificar, usar conectores de concesión o hipótesis) y permite respuestas de nivel A2.
  2. **D4 / D5:** La rúbrica por defecto no da criterios verificables a la profesora ni guía el feedback.
- **Versión corregida (`Cumple`):**
  - `instructions`: `"Escribe una opinión breve en inglés (120–160 palabras) con al menos un argumento a favor, uno en contra y una conclusión."`
  - `prompt`: `"Do smartphones help teenagers learn better at school, or do they cause more distraction? Explain both views and state your opinion using contrast connectors (e.g., although, however, on the other hand)."`
  - `rubric`: `"B2 (0,0–5,0): 1) Postura clara con argumento a favor y en contra (1,5 pts); 2) Conectores de contraste/concesión bien puntuados (1,5 pts); 3) Vocabulario académico/temático preciso sin calcos literales (1,0 pt); 4) Control gramatical consistente en tiempos y modales (1,0 pt)."`
  - `maxLength`: `2000`

#### Ejemplo 8 · B2 · Teens (11–14+) · `fill_blank`
- **Ejemplo con problema:**
  - `prompt`: `"If I {{b1}} earlier, I {{b2}} the bus."`
  - `blanks`: `b1` → `["had left", "left"]`; `b2` → `["wouldn't have missed", "wouldn't miss"]`
- **Diagnóstico (`Mejorable` → `Bloqueante` si falta contexto temporal):**
  - **D3:** Sin anclaje en el pasado (`yesterday morning`), la oración admite tanto segundo condicional (hábito hipotético presente: *If I left earlier, I wouldn't miss the bus*) como tercer condicional (arrepentimiento pasado). Por tanto `left` + `wouldn't miss` también es correcta.
- **Versión corregida (`Cumple`):**
  - `prompt`: `"Yesterday morning I arrived late because of the rain. If I {{b1}} home twenty minutes earlier, I {{b2}} the school bus."`
  - `blanks`:
    - `b1`: `["had left", "left", "would leave", "have left"]` (clave: `"had left"`)
    - `b2`: `["wouldn't have missed", "wouldn't miss", "didn't miss", "hadn't missed"]` (clave: `"wouldn't have missed"`)
  - *Por qué mejora:* El marco explícito `"Yesterday morning"` fuerza el tercer condicional y los distractores reflejan confusiones reales entre segundo condicional, pasado simple y *would* en la cláusula *if*.

---

### Ejemplos de feedback docente orientado a reintento

#### Feedback 1 · Kids (7–10) · A1 · `speaking` (`nota: 2,5 / 5,0` + reintento habilitado)
- **Feedback pobre (`Bloqueante`):**
  - Comentario: `"Mal, te faltaron cosas y pronunciaste mal. Repite."` · Stickers: ninguno.
  - *Problema:* Desmotiva a un niño de 8 años, no explica qué dijo bien ni qué corregir en el audio.
- **Feedback corregido (`Cumple`):**
  - Comentario: `"¡Muy bien por animarte a hablar en inglés! Se entendió súper claro tu nombre y tu edad. Para tu nuevo intento, recuerda decir tu color favorito con la frase completa 'My favorite color is...' y pronuncia despacio la palabra 'favorite'. ¡Escucha de nuevo el audio de ejemplo antes de grabar!"`
  - Stickers: `super_effort` (`🚀 ¡Súper esfuerzo!`) + `keep_practicing` (`💪 ¡Sigue practicando!`).
  - Reintento: habilitado con `retryExtendUntil` explícito (+3 días en hora Colombia).

#### Feedback 2 · Teens (11–14+) · B1 · `open_question` (`nota: 3,2 / 5,0` + reintento opcional)
- **Feedback pobre (`Mejorable`):**
  - Comentario: `"Good job, check past tense: 'I goed' is wrong, write 'I went'."` · Stickers: `great_job`, `grammar_star`, `creative_answer`.
  - *Problema:* Entrega la corrección directa en lugar de hacer reflexionar, contradice el `3,2` con 3 stickers de máximo logro y no orienta la coherencia del párrafo.
- **Feedback corregido (`Cumple`):**
  - Comentario: `"Lograste explicar muy bien qué actividad disfrutaste más y usaste vocabulario variado sobre tu viaje. Revisa dos detalles: 1) hay un verbo irregular en pasado después de 'Last Sunday I...' que escribiste con '-ed'/'-d' en lugar de su forma irregular; 2) une tus últimas dos ideas con 'because' o 'so'. Si quieres subir tu nota, tienes habilitado un nuevo intento hasta el viernes."`
  - Stickers: `creative_answer` (`💡 ¡Respuesta muy creativa!`) + `keep_practicing` (`💪 ¡Sigue practicando!`).

---

## 6. Lista rápida de verificación (antes de publicar o generar banco)

1. **Nivel vs edad:** ¿El inglés corresponde a `A1–B2` y la longitud, tono y temática corresponden a `Kids (7–10)` o `Teens (11–14+)`?
2. **Consigna:** ¿Tiene verbo de acción claro, sin HTML, y aclara en qué idioma y qué extensión responder?
3. **Unicidad:** ¿Cada hueco, pareja, categoría, orden de palabras o tarjeta tiene **una sola** respuesta correcta inequívoca?
4. **Distractores:** ¿Son de la misma categoría gramatical, plausibles para hispanohablantes y distintos tras `trim().toLowerCase()`?
5. **Esquema y duración:** ¿Cumple los límites de `packages/shared` (UUIDs, `exam ≥ 2` ítems sumando `100 %`, `speaking` `2–300 s` y `exampleUrl` HTTPS si aplica, `memory` par `≥ 4`, `timed_choice` legible en su límite)?
6. **Feedback y gamificación:** ¿El comentario docente aporta logro + foco de mejora + pista, usa `≤ 3` stickers coherentes y respeta que los microjuegos dan estrellas de práctica sin afectar notas?
