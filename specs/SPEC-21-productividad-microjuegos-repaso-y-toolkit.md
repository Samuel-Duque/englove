# SPEC-21 — Productividad de microjuegos, repaso inteligente y toolkit en vivo

| Campo | Valor |
| --- | --- |
| Estado | Implementada |
| Etapa | 22 — Productividad de microjuegos, repaso inteligente y toolkit en vivo |
| Tareas | ENG-260 a ENG-266 |
| Referencias | CONTEXT §2.4, §5.1–§5.4, §7.2, §10, §14 (decisiones 20, 34, 37, 43, 58, 66, 67, 71, 72, 75, 83, 88, 89, 101, 105, 107, 111, 130, 132, 133, 137, 149, 150, 152, 153, 155, 157, 158, 160, 161, 164), §16–§17 · architecture §3.1, §3.6, §4.3–§4.4, §5.1, §5.3, §7.6, §8.1–§8.5, §9.1, §9.3, §10.3, §13 · SPEC-03, SPEC-06, SPEC-11, SPEC-12, SPEC-14, SPEC-15, SPEC-17, SPEC-18 |
| Aprobada por / fecha | Líder del proyecto / 2026-12-25 |

## 1. Contexto y objetivo

Con el catálogo activo en `https://upwardenglish.app` y los microjuegos enriquecidos con imágenes propias e iconos (`SPEC-14`, decisión 155), esta especificación resuelve tres necesidades cotidianas para la profesora y los alumnos (Kids 7–10 y Teens 11+): reutilizar el contenido e imágenes de un microjuego para generar otro de distinta mecánica de juego sin transcribir datos; permitir que el alumno repase en el acto únicamente los ítems fallados de un microjuego sin alterar estrellas ni ranking docente, acompañado de una meta semanal suave en `/progreso`; y ofrecer un toolkit rápido de clase en vivo dentro del aula de grupo (`/grupos/[id]`, `SPEC-17`).

Esta especificación cubre la **Ola 3** del plan maestro cerrado y conservado en Git ([backlog evolutivo](../planning/backlog-funcionalidades-futuras.md)) (`FEAT-08`, `FEAT-11` y `FEAT-12`) con **cero migraciones Prisma y coste `\$0/mes`** (decisiones 149 y 150). Conserva intactas las invariantes del proyecto: puntuación en servidor (decisiones 24, 132 y 137), racha semanal perdonable sin penalizaciones (decisión 43), terminología de cinco tipos de actividad y cinco mecánicas de juego (decisión 66) y estado del Toolkit exclusivamente en memoria cliente.

Con el cierre de la **Ronda 30 (Decisión 164)** en [CONTEXT §14](../.agents/CONTEXT.md) y el registro de `GAME_CONVERSION_INCOMPATIBLE` en [architecture §13](../planning/architecture-overview.md), esta especificación queda **Aprobada** y habilita la implementación de `ENG-260` a `ENG-266`.

## 2. Alcance

- **Incluye:**
  - Conversor puro `convertGameMechanic()`, constructor local `buildErrorReviewGameConfig()` y contratos Zod en `packages/shared` (`ENG-260`).
  - Endpoint `POST /api/v1/activities/:id/convert-mechanic` con clonado atómico de imágenes en R2 (`CopyObjectCommand` + rollback) creando un borrador `draft` independiente (`ENG-261`).
  - Parámetro `weekly_goal_actions` (`1..7`, defecto `2`) en `FeatureFlag.config` (`key = 'games'`), `PATCH /api/v1/feature-flags/weekly-goal` y campo `weeklyGoal` en `GET /api/v1/me/progress` (`ENG-262`).
  - Modal docente «Crear otro juego con este contenido» en `/actividades` y `/actividades/[id]` + banner de `warnings[]` en `/actividades/[newId]` (`ENG-263`).
  - Botón «Repasar solo las que fallé (N)» en el recibo de microjuegos (mini-ronda 100 % local en `GameRenderer`), tarjeta de meta semanal en `/progreso` (Kids y Teens) y ajuste docente en `/inicio` (`ENG-264`).
  - 5.ª pestaña «Herramientas» (`?tab=herramientas`) en `/grupos/[id]` + acceso rápido en `/inicio`: «Presentes hoy», selector aleatorio sin repetición, equipos `2/3/4`, temporizador visual (`sound.ts`) y consigna proyectable en alto contraste, 100 % en memoria React (`ENG-265`).
  - Pruebas PG18 + MinIO real, unitarias, Playwright + `axe` `wcag22aa`, `check:e2e-quality`, Worker `<= 3 MB` gzip, guardrails `0` errores y `planning/manual-profesora.md` (`ENG-266`).
- **No incluye (y dónde se cubre):**
  - Entidad `VocabularySet` compartida entre varios juegos (Opción B de `FEAT-08`): diferida (`Q21-01`).
  - Conversión hacia o desde `order_words`: excluida por incompatibilidad estructural.
  - «Repasa tus errores» en actividades asignadas (`fill_blank`, `open_question`, `speaking`, `exam`) o en `memory`: excluido (decisiones 25 y 75).
  - Metas semanales por alumno/grupo o notificaciones de incumplimiento: excluidas ([CONTEXT §5.4](../.agents/CONTEXT.md)).
  - Persistencia en servidor o `localStorage` del Toolkit, asistencia histórica (Fase 2, [CONTEXT §2.2](../.agents/CONTEXT.md)), WebSockets o IA en runtime ([CONTEXT §2.4](../.agents/CONTEXT.md)).

## 3. Requisitos funcionales

**RF-1 — Conversor determinista `convertGameMechanic()`, `buildErrorReviewGameConfig()` y contratos Zod en `packages/shared`.** ENG-260; decisiones 20, 66, 88, 155, 164.

- **Dado** un microjuego válido (`GameConfig` + `GameAnswerKey`) en `match`, `memory`, `timed_choice` o `drag_drop` y una mecánica destino distinta dentro de ese conjunto (decisión 164)
  **Cuando** se invoca `convertGameMechanic(sourceConfig, sourceAnswerKey, options)`
  **Entonces** devuelve `{ config, answerKey, warnings, sourceImageAssetIds }` validados con `GameConfigSchema` y `GameAnswerKeySchema`, con UUID v4 nuevos, aplicando la matriz de §4.1 (dirección `forward`/`reverse`, distractores deterministas sin IA, recorte `5000 → 200` chars con warning y agrupación de destinos en `drag_drop`); y rechaza con error tipado si participa `order_words`, si origen y destino coinciden o si faltan ítems/textos únicos.
- **Dado** `packages/shared`
  **Cuando** se exportan `ConvertGameMechanicRequestSchema`, `ConvertGameMechanicResponseSchema`, `UpdateWeeklyGoalRequestSchema` (`1..7`, decisión 164), las extensiones retrocompatibles de `FeatureFlagsResponseSchema` (`weekly_goal_actions`) y `StudentProgressViewSchema` (`weeklyGoal`), y `buildErrorReviewGameConfig(config, correction, answers)`
  **Entonces** no existe ningún `any`; `buildErrorReviewGameConfig` construye el subconjunto de ítems fallados para `match`, `order_words`, `drag_drop` y `timed_choice` (añadiendo `1` ítem acertado de refuerzo cuando `match` o `drag_drop` tienen solo `1` error) y retorna `null` sin errores o en `memory`.

**RF-2 — Endpoint `POST /api/v1/activities/:id/convert-mechanic` con clonado atómico en R2.** ENG-261; decisiones 58, 66, 89, 155, 161, 164; architecture §4.3, §7.6, §13.

- **Dado** una profesora (`Role.teacher`) y un microjuego de su organización (`match`, `memory`, `timed_choice` o `drag_drop`, en cualquier estado)
  **Cuando** envía `POST /api/v1/activities/:id/convert-mechanic` con `{ targetMechanic, title?, direction?, distractorsPerQuestion? }`
  **Entonces** ejecuta `convertGameMechanic()`, valida tope `50` imágenes (`ACTIVITY_IMAGE_MAX_PER_ACTIVITY`), clona imágenes en R2 mediante `ActivityMediaService.prepareClonedGameMediaAssets()` (`CopyObjectCommand` + `cleanupKeys` en rollback), crea en transacción una `Activity` independiente en `draft` (`version = 1`, `parent_id = null`, heredando `level` y `unit_id` si la unidad no está archivada) sin alterar el origen ni sus intentos, y responde `201` con `{ activity, warnings }`.
- **Dado** una petición con actividad inexistente o de otro tenant, `type !== game`, mecánica `order_words`, misma mecánica, contenido insuficiente o rol `student`
  **Cuando** el servidor procesa la solicitud
  **Entonces** responde `404 NOT_FOUND` (inexistente/otro tenant), `422 GAME_CONVERSION_INCOMPATIBLE` (incompatibilidad o mínimos Zod) y `403 FORBIDDEN` (`student`).

**RF-3 — Configuración y cálculo en servidor de la meta semanal suave (`weekly_goal_actions`).** ENG-262; decisiones 37, 43, 71, 83, 89, 164; architecture §4.3, §9.1, §9.3.

- **Dado** una profesora (`Role.teacher`) autenticada
  **Cuando** envía `PATCH /api/v1/feature-flags/weekly-goal` con `{ weeklyGoalActions }` (entero `1..7`, decisión 164)
  **Entonces** actualiza solo `weekly_goal_actions` en `FeatureFlag.config` de `key = 'games'` para su `organization_id`, preserva `games.enabled` y los 4 parámetros canónicos (decisión 83), responde `200` con `OrganizationConfiguration`, devuelve `400 VALIDATION_ERROR` fuera de `1..7` y `403 FORBIDDEN` para `student`.
- **Dado** un estudiante consultando `GET /api/v1/me/progress`
  **Cuando** el servidor evalúa la semana ISO vigente en `America/Bogota`
  **Entonces** usa `games.config.weekly_goal_actions ?? 2` sin error si falta, cuenta sus `ProgressEvent` (`attempt_completed` o `audio_submitted`) dentro de la semana ISO vigente, devuelve `weeklyGoal: { target, completedThisWeek, achieved, weekKey }` y mantiene inalterada la racha semanal perdonable (1 actividad/semana, decisión 43).

**RF-4 — Flujo docente «Crear otro juego con este contenido» y banner de advertencias.** ENG-263; decisiones 133, 155, 157, 158, 164; SPEC-15.

- **Dado** la profesora en `/actividades` o `/actividades/[id]` viendo un microjuego compatible (`match`, `memory`, `timed_choice`, `drag_drop`)
  **Cuando** abre **«Crear otro juego con este contenido»**, elige mecánica destino, título y opciones (`direction`, `distractorsPerQuestion`) en el modal y confirma
  **Entonces** llama a `POST /api/v1/activities/:id/convert-mechanic`, navega a `/actividades/[newId]`, muestra un banner informativo accesible con `warnings[]` si existen ajustes por revisar, y oculta la acción en `order_words` y actividades no-juego.

**RF-5 — Mini-ronda local «Repasar solo las que fallé» en recibo de microjuegos.** ENG-264; decisiones 24, 75, 105, 132, 133, 137, 155; SPEC-06, SPEC-12, SPEC-14.

- **Dado** un estudiante (Kids o Teens) en `AttemptReceiptView` tras terminar en línea un microjuego `match`, `order_words`, `drag_drop` o `timed_choice` con `>= 1` error en `completion.correction`
  **Cuando** pulsa **«Repasar solo las que fallé (N)»**
  **Entonces** inicia una mini-ronda 100 % local en `GameRenderer` vía `buildErrorReviewGameConfig()` (con aviso si incluye `1` refuerzo en `match`/`drag_drop`), muestra el banner **«Ronda de repaso — no cambia tus estrellas»**, ejecuta `0` llamadas HTTP (`0` filas nuevas en `Attempt` o `ProgressEvent`, sin alterar estrellas ni ranking docente), reutiliza `imageUrl` en memoria y cierra con pantalla positiva («Volver a repasar» / «Volver a juegos»).
- **Dado** una actividad asignada (`fill_blank`, `open_question`, `speaking`, `exam`), un microjuego `memory` o una partida con `0` errores
  **Cuando** se renderiza `AttemptReceiptView`
  **Entonces** el botón no aparece y nunca se expone `answer_key`.

**RF-6 — Tarjeta de meta semanal suave en `/progreso` y ajuste docente en `/inicio`.** ENG-264; decisiones 43, 133, 152, 157, 158, 164; SPEC-12, SPEC-15.

- **Dado** un estudiante (Kids o Teens) en `/progreso`
  **Cuando** carga `weeklyGoal` de `GET /api/v1/me/progress`
  **Entonces** ve la tarjeta de meta semanal con `role="progressbar"`, copy adaptado al segmento, aclaración de que la racha semanal solo exige 1 actividad y cero colores rojos o mensajes punitivos cuando `completedThisWeek < target`.
- **Dado** la profesora en `/inicio` docente (bloque «Meta semanal de práctica», `SPEC-15`)
  **Cuando** selecciona un valor `1..7` y pulsa **«Guardar meta»**
  **Entonces** envía `PATCH /api/v1/feature-flags/weekly-goal`, invalida la caché de configuración y anuncia el éxito en `aria-live="polite"`.

**RF-7 — Pestaña «Herramientas» en `/grupos/[id]` y acceso rápido en `/inicio`.** ENG-265; decisiones 133, 157, 158, 160, 164; SPEC-15, SPEC-17.

- **Dado** la profesora en `/grupos/[id]` (o vía `?tab=herramientas` o enlace rápido en la tabla «Grupos activos» de `/inicio`, decisión 164)
  **Cuando** activa la pestaña **«Herramientas»** del `tablist` WAI-ARIA (`Alumnos` sigue por defecto; teclado `ArrowLeft`/`ArrowRight`/`Home`/`End`)
  **Entonces** carga perezosamente `GET /api/v1/groups/:id/members?limit=100`, guarda todo el estado del Toolkit exclusivamente en memoria React (`0` escrituras en almacenamiento persistente del navegador y `0` mutaciones en API) y opera en escritorio (`1280 px`) y tablet (`800 px`).

**RF-8 — Selector aleatorio con «Presentes hoy» y generador de parejas/equipos.** ENG-265; decisiones 107, 133, 157, 158.

- **Dado** la profesora en `/grupos/[id]?tab=herramientas` con alumnos activos
  **Cuando** marca/desmarca alumnos en «Presentes hoy» y pulsa **«Elegir al azar»** con «Sin repetir hasta pasar todos» activo
  **Entonces** solo sortea presentes, no repite hasta completar la ronda («Ya pasaron K de X» + «Reiniciar ronda»), anuncia el elegido en `aria-live="polite"`, omite animación con `prefers-reduced-motion: reduce` y usa sonido opcional silenciable (`sound.ts`).
- **Dado** la profesora eligiendo tamaño (`2`, `3` o `4`) y pulsando **«Armar equipos»** / **«Mezclar de nuevo»**
  **Cuando** hay `>= 2` presentes
  **Entonces** reparte aleatoriamente en tarjetas accesibles evitando equipos de `1` persona si hay `>= 3` presentes; con `< 2` presentes muestra estado informativo claro.

**RF-9 — Temporizador visual grande y consigna proyectable de alto contraste.** ENG-265; decisiones 107, 133, 157, 158.

- **Dado** la profesora en `/grupos/[id]?tab=herramientas`
  **Cuando** elige un preset (`1`, `2`, `5`, `10` min) o duración personalizada (`1..60` min) e inicia el temporizador
  **Entonces** muestra reloj tabular grande `MM:SS`, barra de progreso, controles Iniciar/Pausar/Reiniciar, aviso sonoro opcional al llegar a `00:00` (`sound.ts`) y anuncio `aria-live="assertive"`.
- **Dado** una consigna en texto plano (`1..500` chars sin HTML) y el botón **«Proyectar en pantalla grande»**
  **Cuando** se activa la proyección
  **Entonces** abre un overlay de alto contraste (`>= 7:1`) con opción de mostrar el temporizador activo, y cierra con «Salir de proyección» o `Escape` devolviendo el foco al botón origen.

**RF-10 — Compuerta de verificación integral, regresión y documentación docente.** ENG-266; decisiones 129, 133, 149, 150; CONTEXT §16.

- **Dado** `ENG-260` a `ENG-265` completadas
  **Cuando** corren `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, integración PG18 + MinIO real, Playwright + `axe` `wcag22aa`, `pnpm check:e2e-quality` y `check-guardrails.mjs --all`
  **Entonces** se acredita: cobertura de la matriz de 4 mecánicas y rechazo de `order_words`; clonado R2 con rollback en MinIO; `0` filas en `Attempt`/`ProgressEvent` tras repaso local; racha semanal intacta ante `weeklyGoal`; `0` PII en almacenamiento persistente tras usar Toolkit y soporte `prefers-reduced-motion`; `0` violaciones `axe` (`360`/`800`/`1280`); Worker `<= 3 MB` gzip; guardrails `0` errores y `planning/manual-profesora.md` actualizado.

## 4. Reglas de negocio

1. **Matriz de conversión entre mecánicas de juego (`FEAT-08`, Decisiones 66 y 164):**
   - Excluye `order_words` (origen o destino) y conversión `X → X` (`422 GAME_CONVERSION_INCOMPATIBLE`).
   - **Proyección a pares `(a, b)`** conservando `{ text, icon?, imageAssetId? }`: `match` usa `pairs`; `memory` usa `solution.pairs`; `timed_choice` usa `(prompt, opción correcta)` descartando distractores con warning; `drag_drop` usa `(object, target)` advirtiendo si destinos repetidos se duplican al pasar a `match`/`memory`.
   - **`match` destino:** `2..100` pares; recorta textos `> 200` chars a `199 + '…'` con warning; falla si un recorte queda vacío.
   - **`memory` destino:** `2..50` pares (tope `100` tarjetas); si excede `50`, conserva los primeros `50` con warning; recorte `<= 200` chars igual que `match`.
   - **`timed_choice` destino:** `direction` (`forward`: `a → prompt`, `b → respuesta`; `reverse`: inverso). Exige `>= 2` textos únicos tras `trim().toLowerCase()` en el lado respuesta (`422 GAME_CONVERSION_INCOMPATIBLE` si no). Muestrea determinísticamente (`deterministicShuffle`) hasta `distractorsPerQuestion` (`2` o `3`, defecto `2`) distractores del mismo set (si hay menos textos únicos, usa los disponibles con warning). Fija `timeLimitSeconds = 20` y añade warning para revisar distractores.
   - **`drag_drop` destino:** aplica `direction`, agrupa destinos con igual texto normalizado (`trim().toLowerCase()`), exige `>= 2` objetos y `>= 2` destinos (`422` si queda `< 2`), recorta `> 200` chars con warning y añade warning táctil si resultan `> 6` destinos.
   - **Borrador independiente:** `status = draft`, `version = 1`, `parent_id = null`, hereda `level` y `unit_id` activo (`archived_at === null`, `SPEC-18`) con imágenes R2 clonadas de forma independiente (tope `50`).
2. **Repaso local de errores (`FEAT-11`, Decisiones 24, 132 y 137):** solo en recibo en línea de `match`, `order_words`, `drag_drop` y `timed_choice` con `>= 1` error; excluido en `memory` y en asignaciones. Con exactamente `1` error en `match`/`drag_drop`, añade `1` ítem acertado como refuerzo determinista. Cero peticiones de red; cero escritura en BD o ranking.
3. **Meta semanal suave (`FEAT-11`, Decisiones 43, 83 y 164):** `games.config.weekly_goal_actions` (entero `1..7`, defecto `2`). Cuenta `ProgressEvent` del alumno con `type IN ('attempt_completed', 'audio_submitted')` en la semana ISO vigente (`America/Bogota`, lunes `00:00:00` a domingo `23:59:59.999`). `achieved = completedThisWeek >= target`. No afecta la racha semanal perdonable (1 actividad/semana).
4. **Reparto de equipos y privacidad del Toolkit (`FEAT-12`, Decisión 164):** opera solo sobre alumnos marcados presentes en memoria React. Para `k ∈ {2, 3, 4}` y `n >= 2`: si `n <= k`, `1` equipo; si `n > k` y `n % k === 1`, integra el sobrante en el primer equipo (`k + 1`) evitando equipos de `1`.

## 5. Contrato de API

Prefijo `/api/v1` ([architecture §13](../planning/architecture-overview.md)), guards `JwtAuthGuard` → `RolesGuard` → `TenantContext` + `NoCacheInterceptor` (`Cache-Control: no-store`). Tenant y autor salen del JWT; ningún DTO acepta `organization_id`, `score` ni timestamps (decisiones 24 y 37). Esquemas Zod en `packages/shared` (`ENG-260`).

### 5.1 Endpoints nuevos y extensiones

| Método y ruta | Roles | Entrada | Respuesta | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /activities/:id/convert-mechanic` | `teacher` | `{ targetMechanic, title?, direction?, distractorsPerQuestion? }` | `201 { activity: ActivityEditor, warnings: string[] }` | `400 VALIDATION_ERROR`, `401`, `403`, `404 NOT_FOUND`, `422 GAME_CONVERSION_INCOMPATIBLE`, `422 INVALID_MEDIA_REFERENCE` |
| `PATCH /feature-flags/weekly-goal` | `teacher` | `{ weeklyGoalActions: 1..7 }` | `200 OrganizationConfiguration` | `400 VALIDATION_ERROR`, `401`, `403` |
| `GET /feature-flags` *(extensión)* | `teacher`, `student` | — | `config.weekly_goal_actions: number` (defecto `2`) | Existentes |
| `GET /me/progress` *(extensión)* | `student` | — | `weeklyGoal: { target, completedThisWeek, achieved, weekKey }` | Existentes |

*(El Toolkit `FEAT-12` no crea endpoints; reutiliza `GET /api/v1/groups/:id/members?limit=100`.)*

### 5.2 Formas clave y códigos de error

```ts
type ConvertGameMechanicResponse = { activity: ActivityEditor; warnings: string[] };
type WeeklyGoalProgress = { target: number; completedThisWeek: number; achieved: boolean; weekKey: string };
```

- **Código nuevo registrado en [architecture §13](../planning/architecture-overview.md) (decisión 164):** `GAME_CONVERSION_INCOMPATIBLE` (`422`).
- **Reutilizados:** `NOT_FOUND` (`404`), `INVALID_MEDIA_REFERENCE` (`422`), `VALIDATION_ERROR` (`400`), `AUTH_UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `RATE_LIMITED` (`429`).
- **Rate limiting ([architecture §8.3](../planning/architecture-overview.md)):** cubeta autenticada estándar (`120 req/min` por usuario).

## 6. Modelo de datos

**No aplica — cero tablas nuevas y cero migraciones Prisma.** El esquema se mantiene en **`35` modelos** (`34` de tenant + `Organization`, [architecture §6.2–§6.5](../planning/architecture-overview.md) y `SPEC-20`):

- **`Activity` / `GameDetail` / `ActivityMediaAsset`:** `convert-mechanic` inserta un nuevo borrador (`version = 1`, `parent_id = null`, `organization_id` directo) con copias independientes en `ActivityMediaAsset` y R2 (`SPEC-14`).
- **`FeatureFlag`:** `weekly_goal_actions` (`1..7`, defecto `2` si falta) se almacena en `FeatureFlag.config` de la fila existente `key = 'games'` (decisión 83).
- **`ProgressEvent` / `GroupMembership`:** lecturas indexadas existentes sin nuevas columnas ni contadores mutables (decisión 71).

## 7. Interfaz

Textos en español de Colombia, WCAG 2.2 AA (decisión 133), objetivos táctiles `>= 48 × 48 px` en portal alumno y controles principales docentes, cero dependencias npm nuevas y sin `dangerouslySetInnerHTML`. El panel docente mantiene `data-teacher-theme="kids"` (`SPEC-15`).

### 7.1 Conversión entre microjuegos (`/actividades` y `/actividades/[id]`)

- Botón **«Crear otro juego con este contenido»** visible solo en `game` con mecánica `match`, `memory`, `timed_choice` o `drag_drop`.
- Modal accesible: selector de mecánica destino (sin origen ni `order_words`) con resumen de ajustes, título sugerido (`<= 100` chars), selector de `direction` (cuando destino es `timed_choice` o `drag_drop`) y `distractorsPerQuestion` (`2`/`3` en `timed_choice`). Estados: cargando, error traducido y redirección a `/actividades/[newId]` con banner descartable de `warnings[]`.
- **`data-testid`:** `teacher-game-convert-trigger`, `teacher-game-convert-modal`, `teacher-game-convert-mechanic`, `teacher-game-convert-direction`, `teacher-game-convert-submit`, `teacher-game-convert-warnings`.

### 7.2 Repaso local y meta semanal (`/juegos`, `/progreso` y `/inicio` docente)

- **Recibo de microjuego (`<= 3` clics desde `/inicio`, [architecture §3.1](../planning/architecture-overview.md)):** botón **«Repasar solo las que fallé (N)»** (`>= 48 px`) en `match`, `order_words`, `drag_drop` y `timed_choice` con errores; abre `GameRenderer` con banner **«Ronda de repaso — no cambia tus estrellas»** (y nota si hubo `1` refuerzo) y cierre positivo adaptado (Kids: *«¡Excelente repaso! Cada intento te hace más fuerte.»*; Teens: *«Repaso completado. Ya dominaste los ítems que habías fallado.»*).
- **Meta semanal en `/progreso` (sin sumar ítems a `StudentNav`):** barra `role="progressbar"` no punitiva (Kids: *«Tu meta de esta semana: X de Y misiones o juegos»*; Teens: *«Meta semanal: X de Y actividades o juegos»*) con nota de que la racha semanal solo pide 1 actividad.
- **Bloque docente en `/inicio`:** tarjeta compacta «Meta semanal de práctica» con selector `1..7` y botón «Guardar meta».
- **`data-testid`:** `student-game-review-errors-btn`, `student-game-review-banner`, `student-game-review-complete`, `student-progress-weekly-goal`, `student-progress-weekly-goal-bar`, `teacher-weekly-goal-select`, `teacher-weekly-goal-save`.

### 7.3 Toolkit en vivo (`/grupos/[id]?tab=herramientas` y `/inicio` docente)

- 5.ª pestaña **«Herramientas»** en `/grupos/[id]` (`Alumnos` sigue por defecto, `SPEC-17`) y enlace «Herramientas» por grupo en `/inicio`.
- **«Presentes hoy»:** checkboxes (`>= 44 px` escritorio / `>= 48 px` táctil), «Marcar todos» / «Desmarcar todos» y estado vacío si el grupo no tiene alumnos activos (dejando temporizador y consigna utilizables).
- **Cuatro herramientas:** (1) **Selector aleatorio** con «Sin repetir hasta pasar todos», «Ya pasaron K de X», «Reiniciar ronda» y anuncio `aria-live="polite"`; (2) **Parejas y equipos** (`2`/`3`/`4`, «Armar equipos» / «Mezclar de nuevo»); (3) **Temporizador** (`1`/`2`/`5`/`10` min + `1..60` min, reloj tabular `MM:SS`, barra, Iniciar/Pausar/Reiniciar, sonido silenciable `sound.ts`); (4) **Consigna proyectable** (`<= 500` chars, opción de incluir temporizador, overlay de contraste `>= 7:1` y cierre con «Salir de proyección» o `Escape`).
- **`data-testid`:** `teacher-group-tab-herramientas`, `teacher-home-group-toolkit`, `teacher-toolkit-attendance`, `teacher-toolkit-random-pick`, `teacher-toolkit-random-result`, `teacher-toolkit-random-reset`, `teacher-toolkit-team-size`, `teacher-toolkit-teams-generate`, `teacher-toolkit-timer-display`, `teacher-toolkit-timer-toggle`, `teacher-toolkit-prompt-input`, `teacher-toolkit-prompt-project`, `teacher-toolkit-projection-overlay`.

### 7.4 Mensajes de error mapeados en UI

- `GAME_CONVERSION_INCOMPATIBLE`: *«Este microjuego no se puede convertir a la mecánica elegida con el contenido actual. Revisa que tenga suficientes pares o textos distintos.»*
- `INVALID_MEDIA_REFERENCE`: *«No pudimos copiar una de las imágenes del microjuego origen. Recarga la actividad e intenta de nuevo.»*

## 8. Seguridad y privacidad

- **Guards y tenant ([architecture §4.3 y §8.1](../planning/architecture-overview.md)):** `JwtAuthGuard` → `RolesGuard` → `TenantContext` en toda ruta; `convert-mechanic` y `weekly-goal` son exclusivos de `@Roles(Role.teacher)` filtrando por `organization_id` del JWT (`404` ante recurso ajeno). `GET /me/progress` aísla `ProgressEvent` por `organization_id` y `student_id`. `proxy.ts` no autoriza (decisión 58).
- **Aislamiento de imágenes R2 (`SPEC-14`):** copias independientes bajo `org/:orgId/activity-images/:targetActivityId/...` con `cleanupKeys` en rollback; jamás se comparten `ActivityMediaAsset` entre actividades.
- **Integridad de puntuación y `answer_key` (Decisiones 24, 72 y 75):** el repaso local opera solo en microjuegos ya completados (donde `GamePublicConfig` ya existe en cliente, A6), nunca en actividades asignadas, y sin llamadas de red.
- **Privacidad de menores y cero PII ([architecture §8.5](../planning/architecture-overview.md)):** el Toolkit vive exclusivamente en memoria React (`useState`), sin persistir nombres ni asistencia en almacenamiento del navegador. Logs y Sentry registran solo IDs y códigos de error; textos sanitizados sin HTML (`/<[^>]*>/`) ni `dangerouslySetInnerHTML`; `Cache-Control: no-store`, `NetworkOnly` en SW y limpieza en logout (`clearSharedDeviceSession`).

## 9. Pruebas

| RF | Nivel | Prueba y comprobación principal |
| --- | --- | --- |
| RF-1 | Unitaria Shared | `SPEC-21 RF-1: convertGameMechanic cubre conversiones entre match, memory, timed_choice y drag_drop (forward/reverse, distractores, recorte 5000->200, agrupación), rechaza order_words/misma mecánica, y buildErrorReviewGameConfig añade refuerzo con 1 error` |
| RF-2 | Integración API (PG18 + MinIO) | `SPEC-21 RF-2: POST /activities/:id/convert-mechanic crea borrador heredando level y unit_id activo, clona imágenes en MinIO con rollback ante fallo, rechaza order_words/no-juego (422), aísla tenant (404) y bloquea student (403)` |
| RF-3 | Integración API (PG18) | `SPEC-21 RF-3: PATCH /feature-flags/weekly-goal valida 1..7, conserva parámetros canónicos, bloquea student (403) y GET /me/progress calcula weeklyGoal en semana ISO Bogotá sin alterar la racha de 4 reglas` |
| RF-4 | Unitaria Web + Playwright | `SPEC-21 RF-4: modal Crear otro juego convierte microjuego, redirige al borrador mostrando warnings[] y se oculta en order_words y no-juegos` |
| RF-5 | Unitaria Web + Playwright | `SPEC-21 RF-5: Repasar solo las que fallé abre mini-ronda local con refuerzo de 1 error, genera 0 peticiones HTTP y 0 filas en Attempt/ProgressEvent, y se oculta en memory, asignaciones y 0 errores` |
| RF-6 | Unitaria Web + Playwright | `SPEC-21 RF-6: tarjeta de meta semanal en /progreso (Kids y Teens) renderiza progressbar sin mensajes punitivos y bloque docente en /inicio guarda weekly_goal_actions` |
| RF-7 | Unitaria Web + Playwright | `SPEC-21 RF-7: pestaña Herramientas en /grupos/[id]?tab=herramientas carga perezosamente preservando Alumnos por defecto y enlace en /inicio, sin PII en almacenamiento persistente` |
| RF-8 | Unitaria Web + Playwright | `SPEC-21 RF-8: Toolkit filtra Presentes hoy, sortea sin repetir con aria-live y prefers-reduced-motion, y arma equipos 2/3/4 sin grupos de 1 persona` |
| RF-9 | Unitaria Web + Playwright | `SPEC-21 RF-9: temporizador del Toolkit opera presets y 1..60 min con sonido silenciable y Consigna proyectable mantiene contraste >= 7:1 cerrando con Escape` |
| RF-10 | E2E + Axe + Guardrails | `SPEC-21 RF-10: flujo integral alcanza 0 violaciones axe wcag22aa en 360/800/1280, check:e2e-quality verde, Worker <= 3 MB gzip, guardrails 0 errores y manual-profesora.md actualizado` |

**Validación manual en dispositivos reales (para `Verificada`):** convertir un microjuego real con imágenes de `match` a `timed_choice` (`1280 px`), ejecutar «Repasar solo las que fallé» en móvil Kids y Teens (`360 px`) comprobando estrellas intactas, revisar meta semanal en `/progreso` y probar el Toolkit (asistencia, sorteo, equipos, temporizador y proyección) en tablet/escritorio con `prefers-reduced-motion` y logout en tablet compartida.

## 10. Fuera de alcance y decisiones diferidas

- **`VocabularySet` sincronizado (Opción B de `FEAT-08`):** diferido si supera > 50 sets activos.
- **Conversión con `order_words`:** excluida por estructura de oraciones tokenizadas.
- **Repaso local en `memory` o en actividades asignadas:** excluido (decisiones 25 y 75).
- **Metas individuales o correos de incumplimiento:** excluidos (preserva Resend Free y tono no punitivo).
- **Asistencia persistente en BD:** diferida a Fase 2 ([CONTEXT §2.2](../.agents/CONTEXT.md)).
- **WebSockets en vivo o IA en runtime:** excluidos por [CONTEXT §2.4](../.agents/CONTEXT.md).

## 11. Preguntas abiertas

| # | Pregunta | Propuesta vigente | Responsable | Fecha límite | Bloquea |
| --- | --- | --- | --- | --- | --- |
| Q21-01 | Enfoque y alcance de `FEAT-08` (conversión entre microjuegos) | **Cerrada (Decisión 164):** Opción A sin migraciones: `POST /api/v1/activities/:id/convert-mechanic` clonando imágenes en R2 (`CopyObjectCommand`) hacia un borrador independiente (`version = 1`, `parent_id = null`, heredando `level` y `unit_id` activo) entre las 4 mecánicas compatibles (`match`, `memory`, `timed_choice`, `drag_drop`), excluyendo `order_words`, con distractores deterministas y `warnings[]`. | Líder del proyecto | 2026-12-25 | — |
| Q21-02 | Configuración y alcance de la meta semanal suave (`FEAT-11`) | **Cerrada (Decisión 164):** `weekly_goal_actions` en `FeatureFlag.config` de `key = 'games'` (defecto `2`, entero `1..7`, editable vía `PATCH /api/v1/feature-flags/weekly-goal` desde `/inicio` docente), contando `ProgressEvent` (`attempt_completed` + `audio_submitted`) en semana ISO `America/Bogota` sin afectar la racha semanal perdonable. | Líder del proyecto | 2026-12-25 | — |
| Q21-03 | Ubicación y alcance del Toolkit en vivo (`FEAT-12`) | **Cerrada (Decisión 164):** 5.ª pestaña «Herramientas» (`?tab=herramientas`) en `/grupos/[id]` (conservando `Alumnos` por defecto) + enlace rápido en `/inicio`, 100 % en memoria React (cero persistencia en navegador ni backend nuevo) con «Presentes hoy», selector aleatorio sin repetición, equipos `2/3/4`, temporizador y consigna proyectable. | Líder del proyecto | 2026-12-25 | — |

*(No quedan preguntas abiertas ni pendientes `P-n` en [CONTEXT §15](../.agents/CONTEXT.md). `SPEC-21` está **Aprobada** el 2026-12-25 y habilita `ENG-260` a `ENG-266`.)*

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| --- | --- | --- |
| 2026-12-25 | Creación del borrador de `SPEC-21` (`Estado: Borrador`, 10 RF trazados a `ENG-260`–`ENG-266`, 0 migraciones Prisma, `Q21-01`–`Q21-03` en §11) | Formalización SDD inicial de la Etapa 22 (`FEAT-08` + `FEAT-11` + `FEAT-12`, Ola 3 del Plan Maestro SDD; pendiente cierre de Ronda 30 en `CONTEXT §14`) |
| 2026-12-25 | Cierre de `Q21-01`–`Q21-03` (Ronda 30, Decisión 164), registro de `GAME_CONVERSION_INCOMPATIBLE` en `architecture §13` y cambio de estado `Borrador` → `Aprobada` | Confirmación y aprobación explícita del líder del proyecto (sin iniciar implementación aún) |
| 2026-12-25 | Implementación completa de `ENG-260` a `ENG-266` y cambio de estado `Aprobada` → `Implementada` | Conversor puro y repaso local en `packages/shared`, endpoints `convert-mechanic` y `weekly-goal` con PG18 + MinIO real, UI docente/estudiante, Toolkit en memoria, pruebas Playwright + `axe` `wcag22aa`, Worker `0.915 MB` gzip, guardrails `0` errores y `planning/manual-profesora.md` §12 (pendiente validación manual en dispositivos reales para `Verificada`) |
