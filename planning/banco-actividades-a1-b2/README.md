# Banco local A1–B2 · Sesión 09

**11 de diciembre de 2026 · Muestra editable pendiente de revisión docente · ENG-135 sigue en Backlog.**

Entrega: **21 actividades**, las 20 iniciales de la sesión (una por nivel y tipo) y un juego B1 complementario para cubrir la quinta mecánica. No es un currículo completo ni el mínimo definitivo del piloto. No se cargó ni publicó contenido en el panel.

## Archivos para revisar

- [Índice por nivel, segmento, tipo, mecánica y objetivo](./indice.md): enlaza los 21 JSON editables en `A1/`, `A2/`, `B1/` y `B2/`.
- [Hoja de lectura del alumno](./vista-alumno.md): consignas en inglés, enunciados y opciones; sin claves ni rúbricas docentes. Es una representación textual, no una prueba del navegador.
- [Guía docente](./guia-docente.md): soluciones legibles, explicación de distractores, criterios sobre 5,0, feedback ilustrativo, cuatro guiones de Speaking y espacio de aprobación por ID.
- [Revisión pedagógica D1–D6](./revision-pedagogica.md): evaluación analítica y límites de la muestra.
- [Validación por archivo](./validacion.json): resultados del validador de la skill y comprobaciones de cobertura, duplicados y separación de contenido.

Cada JSON conserva `bankId`, `targetSegment`, `pedagogicalGoal` y `teacherGuide` fuera de `activity`. Solo `activity` tiene el formato de creación; no existe aquí un importador al panel. No pegar el sobre completo en la API. Los identificadores del banco no son IDs de actividades ya cargadas. Mantener los UUID internos al editar textos y volver a validar si se cambia la estructura.

## Cobertura real

| Nivel | fill_blank | open_question | speaking | game | exam | Total | Kids / Teens |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | 1 | 1 | 1 | 1 | 1 | 5 | 3 / 2 |
| A2 | 1 | 1 | 1 | 1 | 1 | 5 | 4 / 1 |
| B1 | 1 | 1 | 1 | 2 | 1 | 6 | 0 / 6 |
| B2 | 1 | 1 | 1 | 1 | 1 | 5 | 0 / 5 |
| **Total** | **4** | **4** | **4** | **5** | **4** | **21** | **7 / 14** |

| Mecánica | ID | Tamaño |
| --- | --- | --- |
| match | A1-GA | 4 pares EN–ES |
| memory | A2-GA | 4 pares verbo–pasado; 8 cartas |
| drag_drop | B1-GA | 6 oraciones; 2 tiempos verbales excluyentes |
| order_words | B2-GA | 3 oraciones; 9 tokens cada una |
| timed_choice | B1-GT | 4 preguntas; 20 segundos por pregunta |

Las cuatro actividades `fill_blank` tienen **18 ítems** en conjunto (4, 4, 5 y 5). Los cuatro exámenes tienen **16 ítems**, cuatro por examen y peso de 25 % cada uno. Hay cuatro preguntas de escritura y cuatro tareas orales. Los cinco juegos cubren cada mecánica una vez **en el conjunto**, no cinco mecánicas en cada nivel.

**Brechas deliberadas:** no hay muestras Kids B1/B2 ni todos los tipos en ambos segmentos por nivel; tampoco se cubren todas las estructuras del MCER. La edad no determina el nivel: A1 incluye Teens y A2 incluye Kids. Selección de temas, nivel final y cantidad necesaria dependen del grupo real.

## Revisión de ENG-135 que debe completar la profesora

1. Acordar el **mínimo definitivo por nivel y tipo**, distribución por segmento y qué actividades del banco se usarán; esta muestra no sustituye ese acuerdo.
2. Revisar cada ID en la guía: aprobar, pedir ajustes o descartar; anotar fecha y versión. Completar las decisiones [DEC-PED-01 a DEC-PED-06](../pendientes-para-el-lider.md#decisiones-que-requieren-revisión-pedagógica-de-la-profesora-dec-ped-01-a-dec-ped-06).
3. **DEC-PED-01:** las consignas están en inglés por el alcance explícito de la sesión; decidir si A1/A2 requieren apoyo operativo en español. Esto no resuelve la política de idioma del producto.
4. **DEC-PED-02:** aprobar EN–ES en A1 match; A2 memory usa verbos y pasados en inglés; B1/B2 usan estructuras en inglés. **DEC-PED-03:** aprobar las rúbricas internas y las expectativas resumidas en cada prompt. La rúbrica de Speaking permanece en la guía, fuera de su contrato.
5. **DEC-PED-04:** ajustar feedback a la respuesta real, nunca copiar elogios sin evidencia. **DEC-PED-05:** probar tiempos de lectura, tamaño de los juegos, extensiones y mínimos plausibles; las duraciones son estimaciones. Speaking propone máximos de 60/90/150/180 s, no mínimos de habla ni criterios automáticos de nota. Grabar, escuchar y aprobar los cuatro modelos; `exampleUrl` se omite hasta tener audio real.
6. **DEC-PED-06:** aprobar títulos con nivel y comunicación de práctica. El banco no decide la insignia de cinco años ni otros cambios de producto. La profesora carga y comprueba el contenido aprobado en el panel y registra IDs reales, nivel, tipo y cantidades para cerrar ENG-135.

## Verificación reproducible

Desde la raíz del repositorio:

```text
pnpm --filter @upward-english/shared build
node planning/banco-actividades-a1-b2/revisar-banco.mjs
```

El segundo comando valida **cada archivo** con `validate-cefr-content.mjs <archivo> --publish --json`, exige cero avisos y regenera índice, guía, hoja del alumno y evidencia. Para revisar solo una actividad sin regenerar documentos:

```text
node .agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs planning/banco-actividades-a1-b2/A1/A1-FB.json --publish
```

Resultado de cierre: `Validación MCER (publish): 21/21 aprobadas · 0 aviso(s)`. La palabra «aprobadas» describe validación técnica; **no aprobación docente ni publicación real**. Se comprobaron 244 UUID declarados y 46 prompts sin duplicados exactos, títulos únicos, pesos de examen y ausencia de campos internos en la hoja del alumno. No certifica todas las equivalencias semánticas posibles; la revisión analítica está separada.

La hoja de lectura elimina claves de juegos y rúbricas que podrían viajar en la proyección técnica, porque no forman parte del enunciado visible. El runtime de juegos sí usa la clave para feedback inmediato. No se modificó `toPublicConfig` ni ningún contrato.

## Fuentes y límites

Se aplicaron la [sesión 09](../plan-de-trabajo-por-sesiones.md#sesión-09), la [rúbrica local](../rubrica-pedagogica-a1-b2.md), la [skill de contenido](../../.agents/skills/upward-english-cefr-content/SKILL.md), los [contratos compartidos](../../packages/shared/src/activities/) y los criterios de [lanzamiento](../pbp-development.md#etapa-11--lanzamiento-del-piloto-context-1211--hito-h4). El material es original, con situaciones ficticias, sin datos de alumnos ni investigación externa necesaria.

S07-01 a S07-05 conservan sus estados anteriores. Para S07-01, todas las claves del banco están anidadas; para S07-02, los títulos y estímulos permiten entender la tarea sin depender solo de `instructions`. S07-04 sigue limitando la edición de instrucciones de juegos en el panel: comprobar títulos y consignas al cargar. Los guiones no son grabaciones y no se probó el material con alumnos, en tablets ni en staging. No hay cambios de producción, de specs, de reglas de calificación ni de recompensas. La sesión 10 no se ejecutó.
