# Upward English — Plan de trabajo local por sesiones

**Preparado el 10 de diciembre de 2026 · Actualizado el 11 de diciembre · Sesiones 01 a 10 completadas como entregas locales; revisión docente y aceptación operativa pendientes.**

El objetivo es mejorar la experiencia de la profesora y de los alumnos antes del piloto. Las seis etapas de trabajo se dividen en diez sesiones. Cada una tiene un prompt que puedes copiar en un chat nuevo de Codex abierto en este repositorio.

## Cómo retomar el trabajo

1. Busca la primera sesión pendiente o en curso cuyas dependencias estén resueltas. Copia su prompt completo.
2. Codex debe leer las reglas comunes, la ficha de esa sesión y la última entrada de la bitácora. Si el trabajo quedó a medias, debe comprobar qué existe y continuar desde la primera verificación pendiente.
3. Al terminar, Codex actualiza la tabla y la bitácora de este archivo. Si se necesita intervención del compañero o de la profesora, deja la solicitud concreta en [la guía de aceptación](./pendientes-para-el-lider.md) y continúa con una sesión independiente.

## Seguimiento

| Sesión | Etapa | Trabajo | Requiere | Estado |
| --- | --- | --- | --- | --- |
| [01](#sesión-01) | Auditoría funcional | Recorrer los flujos de ambos roles | Inicio | Hecha |
| [02](#sesión-02) | Correcciones | Recuperar la consigna de Speaking | 01 | Hecha |
| [03](#sesión-03) | Correcciones | Verificar entregas y actualizar asignaciones | 01 | Hecha |
| [04](#sesión-04) | Correcciones | Comprobar las alertas web en local | 01 | Hecha |
| [05](#sesión-05) | Auditoría visual | Revisar panel docente, Kids y Teens | 01 | Hecha |
| [06](#sesión-06) | Mejoras de uso | Resolver los problemas prioritarios de interfaz | 05 y correcciones que afecten esas pantallas | Hecha |
| [07](#sesión-07) | Calidad pedagógica | Revisar ejercicios, feedback y gamificación | 01 | Hecha |
| [08](#sesión-08) | Herramienta MCER | Crear y evaluar la skill de contenido | 07 | Hecha |
| [09](#sesión-09) | Materiales | Preparar el banco de actividades A1–B2 | 08 | Hecha |
| [10](#sesión-10) | Materiales | Redactar el manual de la profesora | 06 y 07 | Hecha |

Estados disponibles: **Pendiente**, **En curso**, **Bloqueada** y **Hecha**. El cierre de una sesión acredita su entrega local. El [taskboard](./taskboard.md) conserva el estado formal de las tareas del piloto.

## Reglas comunes para Codex

- Al comenzar, revisa `git status -sb`, la rama y el commit actual. El punto de partida de este plan fue `work/desarrollo@52d940e` con cambios documentales locales. Respeta el trabajo previo y comprueba qué cambió desde la última sesión.
- Sigue [AGENTS.md](../AGENTS.md), [CONTEXT.md](../.agents/CONTEXT.md), el [proceso SDD](./sdd-process.md) y las [specs vigentes](../specs/README.md). Para la web, consulta también [apps/web/AGENTS.md](../apps/web/AGENTS.md). Usa las skills del proyecto según el alcance de cada sesión.
- Ejecuta solo la sesión solicitada. Codex se encarga de investigar, preparar los archivos, implementar lo autorizado, probar y documentar. Usa datos ficticios y servicios locales ya disponibles. Mantén los cambios en local.
- El compañero se ocupa de despliegues, migraciones, infraestructura, cuentas cloud, pruebas de carga y pruebas en dispositivos físicos. Si falta una dependencia, registra qué prueba queda pendiente y usa datos de prueba locales para avanzar donde sea posible. Distingue simulaciones, navegador de escritorio y validación física.
- Para corregir código, identifica la spec aprobada y el requisito aplicable. Reproduce el fallo, añade una regresión identificada por el hallazgo y comprueba que falla antes y pasa después. Si el comportamiento ya funciona, registra la evidencia. Si hace falta cambiar una decisión de producto, documenta la propuesta para aprobación.
- Verifica los cambios con las pruebas afectadas y las comprobaciones del repositorio que correspondan, incluidas `pnpm guardrails`, `pnpm lint`, `pnpm typecheck`, `pnpm build` y `pnpm test` para cambios de producción. Revisa el diff. Registra qué pasó, qué falló y qué se omitió.
- Al cerrar, conserva el historial de la bitácora y actualiza los hallazgos existentes en la [guía de aceptación](./pendientes-para-el-lider.md#hallazgos-para-trabajar-en-local). Cada hallazgo debe tener un identificador estable, evidencia, impacto, estado y prueba de cierre. Evita duplicar el mismo informe en varios archivos.

## Sesión 01

### Auditoría funcional de profesora y alumno

**Insumos.** [Hallazgos locales](./pendientes-para-el-lider.md#hallazgos-para-trabajar-en-local), SPEC-02 a SPEC-10 y [pruebas de navegador](../apps/web/e2e/).

**Trabajo.** Recorrer el ciclo de creación, publicación, asignación, entrega, calificación y nuevo intento. Incluir inicio y cierre de sesión, grupos, editor, progreso, estadísticas, recursos, microjuegos y recuperación tras una interrupción. Revisar la experiencia de Kids y Teens. En cada recorrido indicar el rol, los pasos, lo esperado, lo observado y el entorno.

**Cierre.** Dejar una matriz de cobertura en la guía de aceptación. Clasificar los cuatro indicios previos como reproducidos, descartados con evidencia o pendientes de verificación. Ordenar los hallazgos por impacto en la clase. Esta sesión es de diagnóstico.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 01 con sus reglas comunes. Audita los flujos locales de profesora, Kids y Teens. Contrasta cada hallazgo con la spec y registra evidencia reproducible en la guía de aceptación. Conserva el código de producto durante esta auditoría. Actualiza el seguimiento y la bitácora del plan.
```

## Sesión 02

### Consigna personalizada de Speaking

**Insumos.** SPEC-03, SPEC-05, [proyección de la API](../apps/api/src/attempts/attempts-helpers.ts), [contrato de Speaking](../packages/shared/src/activities/speaking.ts) y la vista del alumno.

**Trabajo.** Seguir la consigna desde la edición hasta la pantalla del alumno. En la revisión inicial, la API enviaba `exampleUrl: null` al faltar un ejemplo y el esquema aceptaba el campo omitido o una URL HTTPS. Comprobar el comportamiento actual antes de corregirlo, incluidos los intentos ya creados.

**Cierre.** Verificar apertura y reanudación con y sin audio de ejemplo. La consigna coincide con la de la profesora, se respetan los límites de grabación y las URL inválidas siguen rechazándose. Registrar evidencia para ambos temas.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 02 con sus reglas comunes. Reproduce el caso de Speaking sin audio de ejemplo, identifica dónde se pierde la consigna y corrige la causa confirmada con una regresión. Comprueba apertura y reanudación, con y sin ejemplo. Actualiza los hallazgos y la bitácora.
```

## Sesión 03

### Entregas y listado de asignaciones

**Insumos.** SPEC-04, SPEC-07, SPEC-08, [detalle de asignación](../apps/web/src/app/%28teacher%29/asignaciones/%5Bid%5D/asignacion-detail-client.tsx) y [servicio de revisiones](../apps/api/src/reviews/reviews.service.ts).

**Trabajo.** Comprobar dos casos por separado.

1. Crear datos locales con 99, 100 y más de 100 revisiones del mismo grupo, distribuidas entre varias asignaciones. Incluir una entrega relevante en la segunda página y varios intentos del mismo alumno. Comparar el detalle con un recuento independiente.
2. Crear una asignación y volver al listado con y sin filtros. Comprobar el conteo y la visibilidad de la nueva fila según los filtros, sin recargar manualmente.

**Cierre.** Documentar el resultado de cada caso. Verificar que filas, pendientes, calificadas y porcentaje coincidan con los datos de referencia. Cubrir errores de carga parcial y conservar el aislamiento por organización.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 03 con sus reglas comunes. Investiga por separado la paginación de revisiones y la actualización del listado al crear una asignación. Corrige los fallos reproducidos y verifica cada caso con datos conocidos. Si queda uno pendiente, deja el punto exacto para reanudarlo. Actualiza la guía y la bitácora.
```

## Sesión 04

### Alertas web y privacidad en local

**Insumos.** ENG-131, [cliente de observabilidad](../apps/web/src/lib/observability.ts), [política de conexiones](../apps/web/src/proxy.ts) y [guía de alertas](./despliegue-staging.md#comprobación-de-alertas).

**Trabajo.** Comprobar en local qué ocurre con el DSN ausente, válido o inválido. Usar un receptor de prueba local o interceptar la solicitud desde el navegador. Revisar el origen permitido, el manejo de errores y la eliminación de datos personales. Revisar el workflow en lectura para identificar qué configuración debe completar el compañero.

**Cierre.** Registrar qué puede enviar la aplicación, qué bloquea la política de conexión y qué queda por probar en el entorno real. Cualquier corrección local debe limitarse a los orígenes previstos. Dejar al compañero una comprobación concreta de recepción y alertas.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 04 con sus reglas comunes. Comprueba la observabilidad web con datos sintéticos y un destino de prueba local. Corrige los defectos de aplicación cubiertos por la spec. Deja la configuración de infraestructura y el envío real al compañero. Registra pruebas, límites y pendientes en la guía y la bitácora.
```

## Sesión 05

### Auditoría visual del panel docente, Kids y Teens

**Insumos.** Resultados de la sesión 01, SPEC-03 a SPEC-09 y la skill `upward-english-kids-ux` para el portal del alumno.

**Trabajo.** Recorrer en navegador local los tres perfiles en escritorio y dimensiones de tablet simuladas. Revisar jerarquía, legibilidad, contraste, foco, navegación por teclado, movimiento reducido, controles táctiles, desbordamientos y estados de carga, error y lista vacía. Contar los pasos para crear y asignar una actividad. Revisar las cinco mecánicas de juego.

**Cierre.** Entregar una lista priorizada por pantalla con evidencia visual o pasos reproducibles, impacto y criterio de aceptación. Identificar qué problemas se resuelven en un componente compartido. Conservar la interfaz durante el diagnóstico.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 05 con sus reglas comunes. Audita el panel docente, Kids y Teens en navegador local. Documenta los hallazgos visuales y de accesibilidad por pantalla, con evidencia y prioridad. Identifica los cambios que más facilitarían crear y completar actividades. Deja preparada la sesión 06 y actualiza la bitácora.
```

## Sesión 06

### Mejoras de usabilidad

**Insumos.** Lista priorizada de la sesión 05 y requisitos de cada pantalla afectada.

**Trabajo.** Elegir el primer grupo de problemas relacionados que impida o dificulte completar una tarea. Empezar por el editor docente o el recorrido del alumno según el impacto observado. Conservar los temas, permisos, controles de voz y comportamiento de teclado definidos en el proyecto.

**Cierre.** Repetir los recorridos de la sesión 05 y comparar el antes y el después en los perfiles afectados. Si quedan grupos independientes, repetir esta sesión en otro chat e identificar en la bitácora el siguiente grupo pendiente.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta la sesión 06 con sus reglas comunes. Retoma el grupo de hallazgos prioritario que siga abierto en la auditoría visual. Implementa las correcciones autorizadas, comprueba el resultado en navegador y registra el antes y el después. Actualiza la bitácora con los casos cerrados y el próximo grupo, si queda alguno.
```

## Sesión 07

### Calidad pedagógica, feedback y gamificación

**Insumos.** SPEC-03, SPEC-05 a SPEC-08, SPEC-11 y [contratos compartidos de actividades](../packages/shared/src/activities/).

**Trabajo.** Revisar los cinco tipos de actividad y las cinco mecánicas. Evaluar si las consignas son claras, los distractores plausibles, las respuestas correctas inequívocas y el feedback útil para volver a intentar. Revisar cómo se explican estrellas, rachas, misiones e insignias. Distinguir edad del alumno y nivel de inglés.

**Cierre.** Dejar una rúbrica reutilizable con ejemplos de problemas y correcciones por nivel A1–B2. Registrar aparte los defectos reproducibles, las decisiones que debe revisar la profesora y las propuestas que cambiarían reglas de producto.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 07 con sus reglas comunes. Revisa actividades, microjuegos, feedback y gamificación. Prepara una rúbrica para A1–B2 con ejemplos concretos, indica dónde queda guardada y registra en la bitácora las decisiones que requieren revisión pedagógica. Conserva las reglas de calificación y recompensas.
```

## Sesión 08

### Skill de contenido MCER

**Insumos.** Rúbrica de la sesión 07, [alcance de la skill](./skills-propias-pendientes.md#5-upward-english-cefr-content), esquemas y ejemplos existentes en el repositorio.

**Trabajo.** Comprobar si `upward-english-cefr-content` ya existe. Usar `skill-creator` para crearla o completarla. Debe generar y revisar ejemplos adecuados a edad, nivel y objetivo, producir JSON compatible con los contratos reales y explicar los errores detectados. Sincronizar las copias y el registro según AGENTS.md. Mantener esta herramienta en el entorno de desarrollo.

**Cierre.** Probar al menos un caso por nivel, un ejercicio ambiguo y un JSON inválido. Verificar los ejemplos con los esquemas reales, revisar la calidad con la rúbrica y comprobar la sincronización de las copias. Actualizar el inventario cuando corresponda.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 08 con sus reglas comunes. Usa skill-creator para crear o completar upward-english-cefr-content según la rúbrica y los contratos compartidos. Evalúala con ejemplos válidos e inválidos, sincroniza el registro del proyecto y documenta los resultados y sus límites en la bitácora.
```

## Sesión 09

### Banco de actividades A1–B2

**Insumos.** Skill evaluada, rúbrica, contratos compartidos y criterios de ENG-135.

**Trabajo.** Preparar una primera muestra editable para revisión docente. Si todavía falta acordar cantidades, empezar con una actividad por nivel y tipo, 20 en total. Distribuir las cinco mecánicas de juego en el conjunto y añadir un ejemplo complementario cuando haga falta. Organizar por nivel, segmento, objetivo, consigna en inglés y solución o criterio de corrección. Separar la guía docente de lo que vería el alumno.

**Cierre.** Entregar un índice con la cobertura por nivel, tipo y mecánica. Validar los archivos contra los contratos, revisar duplicados y ambigüedades y señalar qué debe decidir la profesora. El mínimo definitivo y la carga de contenido en el panel corresponden a la profesora.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 09 con sus reglas comunes. Usa upward-english-cefr-content para preparar el banco local A1–B2 y su índice. Valida cada actividad, identifica la cobertura y deja el material listo para revisión docente. Registra en la bitácora la carpeta, las cantidades y las decisiones pendientes de ENG-135.
```

## Sesión 10

### Manual de la profesora y cierre del trabajo local

**Insumos.** DOC-06, [criterios de lanzamiento](./pbp-development.md#etapa-11--lanzamiento-del-piloto-context-1211--hito-h4), interfaz vigente y hallazgos de las sesiones anteriores.

**Trabajo.** Redactar en español cercano un manual Markdown que permita a la profesora trabajar sin asistencia. Empezar con el recorrido de su primera actividad y usar nombres reales de botones y pantallas. Incluir capturas con datos ficticios o descripciones verificadas de cada flujo.

- Solicitudes, aprobación, edición, bloqueados, recuperación de contraseña y cambio administrativo de correo.
- Grupos, cinco tipos de actividad, cinco mecánicas de juego, pesos del examen y duración de Speaking.
- Asignaciones, fechas, tolerancia de 24 horas, revisión, descarga de audio, feedback y nuevo intento con plazo.
- Estadísticas de rendimiento y constancia, recordatorios y configuración.

**Cierre.** Contrastar los pasos con el panel local y revisar enlaces. Dejar una prueba de lectura para que la profesora cree su primera actividad en menos de diez minutos y explique las estadísticas. Registrar por separado la entrega del manual, su revisión docente y la evidencia operativa pendiente. Resumir en la bitácora qué queda para el compañero y para la profesora.

```text
Lee planning/plan-de-trabajo-por-sesiones.md y ejecuta únicamente la sesión 10 con sus reglas comunes. Crea o completa el manual Markdown de DOC-06 con la interfaz vigente y comprueba los recorridos locales. Deja organizada la revisión de la profesora y enlaza el manual desde la guía de aceptación. Actualiza el índice de sesiones y resume en la bitácora los entregables y pendientes reales.
```

## Bitácora

Añade una entrada por chat. Si se interrumpe una sesión, conserva la evidencia y especifica la primera acción para retomarla.

```markdown
### Sesión NN · AAAA-MM-DD · Estado

- Rama y commit de partida, con cambios locales relevantes:
- Objetivo alcanzado y hallazgos por ID:
- Archivos creados o modificados y enlaces a evidencias:
- Pruebas ejecutadas, resultados y comprobaciones pendientes:
- Decisiones por confirmar y responsable:
- Próxima sesión o primera acción para reanudar:
```

### Sesión 01 · 2026-12-10 · Hecha

- **Punto de partida.** `work/desarrollo@52d940e`, con la limpieza documental previa y este plan local. Se conservaron los cambios existentes.
- **Entrega.** [Matriz de 13 recorridos y evidencia de la sesión 01](./pendientes-para-el-lider.md#hallazgos-para-trabajar-en-local). Se revisaron profesora, Kids y Teens con datos ficticios en Chromium y pruebas locales de los paquetes. Los cambios de la sesión se concentran en la guía y esta bitácora.
- **Hallazgos.** S01-01 y S01-02 reproducidos. S01-03 descartado en los escenarios probados. S01-04 reproducido con un receptor externo simulado. S01-05 requiere aislar el aviso de identidad de la cola local.
- **Verificación.** Tras recompilar `shared` y web, pasaron 835 pruebas Vitest y 174 de navegador con API simulada. El examen sin conexión envió la respuesta y la entrega al reconectar en ambos temas.
- **Pendiente del compañero.** Aceptación en dispositivos físicos, ENG-130 en staging y recepción real de alertas. La guía conserva los detalles.
- **Continuación.** Abrir la [sesión 02](#sesión-02) y reproducir S01-01 con `exampleUrl: null` en un intento de Speaking antes de corregirlo. Después, atender S01-02 en la sesión 03. Conservar S01-05 para una comprobación de identidad y recuperación al revisar los intentos.

### Sesión 01 · 2026-12-10 · Revalidación con Docker

- Se usaron PostgreSQL 18, MinIO y Mailpit en Docker con una base y un bucket exclusivos. Pasaron las cinco migraciones locales y las 525 pruebas de API, incluidas las 71 omitidas en la primera ejecución. Mailpit recibió tres correos de prueba.
- Chromium ejecutó los 22 casos fullstack con la API local. Pasaron 20 en la suite completa. En la repetición aislada pasaron Inicio docente con registro de respuestas HTTP y el recorrido de grupos con una aserción temporal que usó el rol correcto.
- Quedan por actualizar la aserción de grupos y determinar la causa del error intermitente de Inicio docente. [Resultados de integración](./pendientes-para-el-lider.md#ejecución-y-límites)

### Sesión 02 · 2026-12-10 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando la limpieza documental local, la guía de aceptación y este plan de la sesión 01.
- **Objetivo alcanzado y hallazgos por ID:** Cerrado **S01-01** en local (SPEC-03 RF-5 y SPEC-05 RF-11 a RF-13). Se rastreó el flujo de Speaking desde el editor docente hasta el runner y se reprodujo en rojo en `shared`, `api` y Chromium: `buildRuntimeView` emitía `exampleUrl: null` al abrir y reanudar intentos (incluidos intentos ya existentes, pues `getAttempt` proyecta `speaking_details` en vivo), `toPublicConfig` conservaba `exampleUrl: null` y `SpeakingConfigSchema` lo rechazaba, haciendo que `actividad-runner.tsx` mostrara la consigna genérica y ocultara `ListenButton` en Kids. Se corrigió omitiendo `exampleUrl` cuando está ausente en `buildRuntimeView` y `toPublicConfig`, y normalizando `null → undefined` en `SpeakingConfigSchema` manteniendo el rechazo de URLs no HTTPS o malformadas y los límites 2–300 s. [Detalle en la guía](./pendientes-para-el-lider.md#prioridades-para-la-clase).
- **Archivos creados o modificados y enlaces a evidencias:**
  - Producción: [`apps/api/src/attempts/attempts-helpers.ts`](../apps/api/src/attempts/attempts-helpers.ts), [`packages/shared/src/activities/speaking.ts`](../packages/shared/src/activities/speaking.ts), [`packages/shared/src/activities/registry.ts`](../packages/shared/src/activities/registry.ts).
  - Regresiones S01-01: [`packages/shared/src/activities/speaking.test.ts`](../packages/shared/src/activities/speaking.test.ts), [`apps/api/test/attempts.spec.ts`](../apps/api/test/attempts.spec.ts), [`apps/api/test/attempts-adversarial-regressions.postgres.spec.ts`](../apps/api/test/attempts-adversarial-regressions.postgres.spec.ts), [`apps/web/e2e/spec-05-student-portal-and-attempts.spec.ts`](../apps/web/e2e/spec-05-student-portal-and-attempts.spec.ts).
  - Documentación: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md) y este archivo.
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - Ciclo Rojo → Verde verificado antes y después del fix en `speaking.test.ts`, `attempts.spec.ts` y Playwright `S01-01` (Chromium mostró «Graba tu voz leyendo la oración en voz alta.» antes y «Describe your day.» en las 12 combinaciones después).
  - `pnpm guardrails`: 0 errores (0 errores y 0 avisos en los 3 archivos de producción modificados; 24 avisos preexistentes en el resto del repo).
  - `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit code 0 en todos los paquetes.
  - `pnpm test` (con PostgreSQL 18, MinIO y Mailpit en Docker): `shared` 74/74, `web` 310/310, `api` 526/528 aprobadas en 49 archivos (2 omitidas en `audit-migration-procedure.postgres.spec.ts` por variable de BD de migración separada; la regresión S01-01 en PostgreSQL real pasó).
  - Playwright `mocked-ci` (`spec-05-student-portal-and-attempts.spec.ts` y `teens-actividad.spec.ts`, Chromium escritorio): 9/9 aprobadas, incluidas las 12 combinaciones de S01-01 (Kids y Teens × apertura y recarga × `exampleUrl: null`, omitido y HTTPS, límites `00:00 / 03:00` y `2 s`, y botón de voz Kids).
  - Omitido / pendiente del compañero: validación en dispositivos físicos (ENG-008) y promoción/verificación en staging (ENG-130).
- **Decisiones por confirmar y responsable:** Ninguna decisión nueva de producto; la corrección alinea la proyección con SPEC-03 RF-5 y SPEC-05 RF-11 a RF-13.
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 03](#sesión-03) para investigar por separado la paginación de revisiones (S01-02) y el refresco del listado al crear una asignación (S01-03).

### Sesión 03 · 2026-12-10 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando los cambios previos de las sesiones 01 y 02 (S01-01, guía de aceptación y este plan).
- **Objetivo alcanzado y hallazgos por ID:** Cerrados **S01-02** y **S01-03** en local tras investigarlos por separado (SPEC-04 RF-6/RF-16, SPEC-07 RF-1/RF-12 y SPEC-08 RF-2, todas en `Verificada`):
  - **S01-02 (paginación de revisiones y errores parciales):** Reproducido en rojo en Chromium antes del fix con 99, 100 y 101 revisiones por estado, mezcla de estados con reintento (`#1 calificado + #2 pendiente`) y fallo en la página 2. Se confirmaron tres causas: (1) el detalle solo pedía la página 1 (`limit=100`, sin recorrer `offset`), (2) los errores parciales quedaban ocultos si `members` devolvía filas (mostrando falsos «Sin entregar» y `1/3`), y (3) `ReviewsService.listAttemptsForReviewStatus` ordenaba sin desempate determinista `{ id: 'asc' }`. Corregido con paginación completa de revisiones e integrantes en `assignment-submissions.ts`, desempate `{ id: 'asc' }` en `ReviewsService`, selección estricta del último intento y alerta `role="alert"` + «Datos incompletos» / «Sin confirmar» con botón «Reintentar».
  - **S01-03 (actualización del listado tras crear asignación):** Reproducido en rojo en Chromium reteniendo el `GET /api/v1/assignments` tras el `POST 201`: `invalidateQueries(['teacher', 'assignments'])` dejaba en caché inactiva el conteo previo («1 asignación») y lo mostraba junto al banner «Asignación creada» mientras llegaba la respuesta fresca. Corregido desalojando las consultas con `removeQueries({ queryKey: ['teacher', 'assignments'] })` al crear/cancelar y mostrando «Actualizando…» durante la carga. Verificado con y sin filtros (compatibles e incompatibles), sin recarga manual, tanto con API simulada como con API y PostgreSQL 18 locales. [Detalle en la guía](./pendientes-para-el-lider.md#prioridades-para-la-clase).
- **Archivos creados o modificados y enlaces a evidencias:**
  - Producción: [`apps/api/src/reviews/reviews.service.ts`](../apps/api/src/reviews/reviews.service.ts), [`apps/web/src/app/(teacher)/asignaciones/[id]/assignment-submissions.ts`](../apps/web/src/app/%28teacher%29/asignaciones/%5Bid%5D/assignment-submissions.ts), [`apps/web/src/app/(teacher)/asignaciones/[id]/asignacion-detail-client.tsx`](../apps/web/src/app/%28teacher%29/asignaciones/%5Bid%5D/asignacion-detail-client.tsx), [`apps/web/src/app/(teacher)/asignaciones/nueva/nueva-asignacion-client.tsx`](../apps/web/src/app/%28teacher%29/asignaciones/nueva/nueva-asignacion-client.tsx), [`apps/web/src/app/(teacher)/asignaciones/asignaciones-client.tsx`](../apps/web/src/app/%28teacher%29/asignaciones/asignaciones-client.tsx).
  - Regresiones S01-02 y S01-03: [`apps/web/test/assignment-submissions.spec.ts`](../apps/web/test/assignment-submissions.spec.ts), [`apps/api/test/reviews-pagination.postgres.spec.ts`](../apps/api/test/reviews-pagination.postgres.spec.ts), [`apps/api/test/reviews.spec.ts`](../apps/api/test/reviews.spec.ts), [`apps/web/e2e/teacher-assignment-detail-design.spec.ts`](../apps/web/e2e/teacher-assignment-detail-design.spec.ts), [`apps/web/e2e/teacher-assignments-design.spec.ts`](../apps/web/e2e/teacher-assignments-design.spec.ts), [`apps/web/e2e/teacher-nueva-asignacion-local.spec.ts`](../apps/web/e2e/teacher-nueva-asignacion-local.spec.ts).
  - Documentación: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md) y este archivo.
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - Ciclo Rojo → Verde verificado antes y después de cada fix en Chromium para S01-02 (4/8 en rojo → 8/8 en verde) y S01-03 (0/1 en rojo con `GET` retenido → 1/1 en verde).
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (cambios locales): 0 errores, 0 avisos, 0 suprimidos. `pnpm guardrails` (repo completo): 0 errores (24 avisos preexistentes, 75 suprimidos).
  - `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit code 0 en todos los paquetes.
  - `pnpm test` (con PostgreSQL 18, MinIO y Mailpit en Docker): `shared` 74/74, `web` 319/319 (incluidos 9 nuevos en `assignment-submissions.spec.ts`), `api` 532/534 en 50 archivos (2 omitidas en `audit-migration-procedure.postgres.spec.ts` por BD de migración separada; los 6 casos nuevos en `reviews-pagination.postgres.spec.ts` con 99, 100 y 105 revisiones y aislamiento entre dos organizaciones pasaron en PostgreSQL 18 real).
  - Playwright `mocked-ci` (`teacher-assignment-detail-design`, `teacher-assignments-design`, `teacher-nueva-asignacion-design`, `spec-03-04-teacher-management`, Chromium escritorio): 37/37 aprobadas.
  - Playwright `fullstack` contra API local y base exclusiva `upward_english_audit_20261210` (`teacher-assignments-local`, `teacher-assignment-detail-local`, `teacher-nueva-asignacion-local`): 3/3 aprobadas.
  - Omitido / pendiente del compañero: validación en dispositivos físicos (ENG-008) y promoción/reverificación en staging (ENG-130).
- **Decisiones por confirmar y responsable:** Ninguna decisión nueva de producto; las correcciones respetan íntegramente los contratos vigentes de SPEC-04, SPEC-07 y SPEC-08 sin cambiar la API pública.
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 04](#sesión-04) para comprobar la observabilidad web y la política CSP (S01-04) con un receptor de prueba local.

### Sesión 04 · 2026-12-10 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando los cambios locales de las sesiones 01 a 03 (S01-01, S01-02, S01-03, limpieza documental, guía de aceptación y este plan).
- **Objetivo alcanzado y hallazgos por ID:** Cerrado **S01-04** en aplicación en local (`ENG-131`, `B3-05`, `B1-08`; `CONTEXT §11.2`, `§16`, `architecture §12`, `SPEC-01` y `SPEC-11` en `Verificada`).
  - **Reproducción en rojo (antes del fix):** En Chromium contra `next dev` real con receptor HTTP local (`http://localkey@127.0.0.1:<puerto>/42`), `proxy.ts` omitió el origen del DSN en `connect-src` y Chromium bloqueó el `POST /api/42/envelope/` (`securitypolicyviolation: connect-src`, `0` sobres recibidos). En pruebas unitarias también fallaron: (1) `parseWebSentryDsn` aceptaba `projectId` no numérico, contraseña/query/hash y `http:` en `staging`/`production` o hosts remotos; (2) `sanitizeWebObservabilityText` / `captureClientError` filtraban el token de `/restablecer/[token]` (en `tags.pathname` y `exception.values[0].value`) y asignaciones sensibles (`x-attempt-token`, `password=`, `cookie:`); (3) un fallo síncrono en `fetchFn` escapaba sin capturarse y `fetch` ausente consumía cuota del tope de 20 eventos.
  - **Correcciones en aplicación:** Validación estricta compartida en `observability-dsn.ts` (`https:` obligatorio fuera de `local`; en `local` solo `https:` o loopback `http:`; rechazo de contraseña/query/hash y `projectId` no numérico), incorporación únicamente del origen exacto del DSN válido en `connect-src` dentro de `csp.ts`/`proxy.ts` (deduplicado y sin abrir `https:`, `script-src`, `img-src` ni `media-src`), redacción ampliada (`/restablecer/[redacted]`, `x-attempt-token`, `authorization`, `cookie`, `password`, `token`, `otp`), extracción segura de objetos de error sin serializar propiedades crudas y manejo a prueba de errores síncronos/asíncronos de `fetch`.
  - **Qué puede enviar la app vs qué bloquea la CSP:** Con DSN válido, `captureClientError` envía sobres Sentry (`POST <origin>[<prefix>]/api/<projectId>/envelope/`, `Content-Type: application/x-sentry-envelope`, `X-Sentry-Auth`, `keepalive: true`, máx. 20/sesión) con `send_default_pii: false`, `release`, `environment`, `tags` (`runtime: 'web'`, `role`, `boundary`, `pathname` saneado), `extra.digest` opcional y `exception` saneada sin `user`, cookies, query strings ni tokens. Con DSN ausente o inválido, no realiza ninguna petición ni amplía `connect-src`. La CSP permite únicamente `'self'`, API configurada, `https://*.r2.cloudflarestorage.com` y el origen exacto del DSN válido (más loopback en `local`), bloqueando cualquier otro origen externo y cualquier `http:` en `staging`/`production`.
  - **Lectura de infraestructura (`.github/workflows/ci.yml` sin modificar):** `turbo.json` ya declara `NEXT_PUBLIC_*` en `tasks.build.env` y se comprobó con un `vite build` temporal con DSN sintético que `vinext` inyecta `NEXT_PUBLIC_SENTRY_DSN` tanto en `dist/client/` como en `dist/server/index.js`; falta que el compañero la declare en el environment `staging` (y `production`) y la pase en `jobs.staging-deploy.env` de `ci.yml`, además de `SENTRY_DSN` en Render y CORS/alertas en Sentry/GlitchTip. [Detalle y checklist en la guía](./pendientes-para-el-lider.md#operaciones-y-dispositivos).
- **Archivos creados o modificados y enlaces a evidencias:**
  - Producción: [`apps/web/src/lib/observability-dsn.ts`](../apps/web/src/lib/observability-dsn.ts), [`apps/web/src/lib/csp.ts`](../apps/web/src/lib/csp.ts), [`apps/web/src/lib/observability.ts`](../apps/web/src/lib/observability.ts), [`apps/web/src/proxy.ts`](../apps/web/src/proxy.ts).
  - Regresiones S01-04: [`apps/web/test/observability.spec.ts`](../apps/web/test/observability.spec.ts), [`apps/web/test/proxy-routing.spec.ts`](../apps/web/test/proxy-routing.spec.ts), [`apps/web/e2e/s01-04-web-observability.spec.ts`](../apps/web/e2e/s01-04-web-observability.spec.ts).
  - Documentación: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md), [`planning/despliegue-staging.md`](./despliegue-staging.md) y este archivo.
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - Ciclo Rojo → Verde verificado antes y después del fix en Vitest (`3` fallos → `32/32` aprobadas en `observability.spec.ts` + `proxy-routing.spec.ts`) y en sonda en vivo con Chromium + `next dev` + receptor HTTP local (`0` sobres y bloqueo CSP → `2` sobres recibidos en `/login` y `/restablecer/[redacted]` sin PII, y bloqueo CSP confirmado para `https://unauthorized.example.invalid`).
  - Comprobación de inyección en build `vinext` con DSN sintético (`staging`): coincidencia verificada en `dist/client/` y `dist/server/index.js`, seguida de `pnpm build` limpio sin DSN de prueba.
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (cambios locales): `0` errores, `0` avisos, `0` suprimidos. `pnpm guardrails` (481 archivos): `0` errores (`24` avisos preexistentes, `75` suprimidos).
  - `pnpm lint`, `pnpm typecheck`, `pnpm build`: exit code `0` en todos los paquetes. `node scripts/check-worker-size.mjs`: `626.739 bytes` gzip (`< 3 MiB`). `node --test scripts/ci-pipeline.test.mjs scripts/deploy-render.test.mjs`: `16/16` aprobadas.
  - `pnpm test`: `shared` `74/74` (5 archivos), `web` `322/322` (31 archivos), `api` `532/534` (50 archivos; `2` omitidas en `audit-migration-procedure.postgres.spec.ts` por variable de BD de migración separada).
  - Playwright `mocked-ci` (`e2e/s01-04-web-observability.spec.ts` y `e2e/spec-01-02-auth-and-public-routes.spec.ts`, Chromium escritorio): `7/7` aprobadas.
  - Omitido / pendiente del compañero: configuración de `NEXT_PUBLIC_SENTRY_DSN` en GitHub/`ci.yml`, `SENTRY_DSN` en Render, CORS en Sentry/GlitchTip, recepción real de eventos web/API y verificación de llegada de alertas al equipo (ENG-131), así como promoción a staging (ENG-130) y validación física en tablets (ENG-008).
- **Decisiones por confirmar y responsable:** Ninguna decisión nueva de producto; la corrección implementa el alcance vigente de ENG-131 / B3-05 / B1-08 sin abrir orígenes genéricos ni modificar infraestructura.
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 05](#sesión-05) para realizar la auditoría visual del panel docente, Kids y Teens en navegador local.

### Sesión 05 · 2026-12-10 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando intactos los cambios previos de las sesiones 01–04 (código de S01–S04, guía de aceptación y este plan). No se modificó ningún archivo de código de producción ni de pruebas durante esta sesión diagnóstica.
- **Objetivo alcanzado y hallazgos por ID:** Completada la auditoría visual y de accesibilidad en navegador local (Chromium) para **Docente**, **Kids** y **Teens** en `1280×800`, `800×1280` y `390×844` (estados poblado, vacío, error, carga, barra offline y 5 mecánicas), registrando **11 hallazgos priorizados (`S05-01` a `S05-11`)**, el conteo real de pasos para crear/asignar (`13–20+` acciones en 4 pantallas) y la preparación por grupos de la sesión 06:
  - **Alta:** `S05-01` (barra móvil Teens cubre `Perfil`/`Salir` a `≤ 680 px` por `backdrop-filter: blur(8px)` en `.teens-header`), `S05-02` (`TimedChoiceGame` dispara `OFFLINE_IDENTITY_REQUIRED` y «El guardado local falló» al montar antes de fijarse `currentUserId` en `actividad-runner.tsx`, trazando causa raíz de `S01-05`), `S05-03` (`exampleUrl` de Speaking no se renderiza en `OpenQuestionSpeakingRunner.tsx`), `S05-04` (flujo crear→publicar→asignar sin atajo directo ni `?activityId=`).
  - **Media:** `S05-05` (controles `< 24×24 px` WCAG 2.5.8 y `< 44 px` en panel docente), `S05-06` (Teens `/progreso` y `/feedback` caen a UI Kids si `/me` carga/falla, `/juegos` sin «Reintentar», `h1Count: 0` en errores), `S05-07` (saltos `h1→h4`/`h1→h3` en juegos, «Volver a mi ruta» en juegos Kids y «Arrastra aquí» sin pista táctil), `S05-08` (recorte horizontal en tabla `/asignaciones` a `800×1280` y pestañas/tablas a `390×844`), `S05-09` (doble banner de vista previa con `bg-indigo-50` y recorte vertical en `ActivityPreviewModal`).
  - **Baja:** `S05-10` (transiciones activas bajo `prefers-reduced-motion: reduce` en `activity-editor.module.css`), `S05-11` (doble punto `..` en fechas de reintento, `memoryGrid` 3 cols en Teens `800px`, migas duplicadas y wrap de «Eliminar» en `/actividades`, etiqueta de peso en examen Kids y falta de fallback si falla `safeParse`).
- **Archivos creados o modificados y enlaces a evidencias:**
  - Documentación del repositorio: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md#sesión-05--auditoría-visual-y-de-accesibilidad-del-10-de-diciembre-de-2026) y este archivo.
  - Scripts temporales y capturas PNG de diagnóstico guardados únicamente fuera del repositorio (directorio scratch de la sesión).
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - Sonda Playwright local contra `next dev --turbopack` (`http://localhost:3000`) con API mockeada: `177` registros de ruta/viewport/estado (`audit-results.json`) + sonda complementaria (`audit-extra.json`) para `exam` con UUIDs válidos, `speaking` con `exampleUrl`, cajas de cabecera móvil y estados de error. `0` violaciones `axe-core` (`wcag2a/aa/21/22` con contraste), `100 %` de controles Kids/Teens `≥ 48×48 px` (`SPEC-09 RF-21`), `0` errores de consola y `0` endpoints sin interceptar.
  - Omitido / pendiente fuera de navegador de escritorio: validación física en tablets Android/iPad (ENG-008), observación con 3 niños por segmento (`CONTEXT §8`) y verificación en staging (ENG-130).
- **Decisiones por confirmar y responsable:** Ninguna decisión nueva de producto; todos los hallazgos `S05-01` a `S05-11` se resuelven dentro de `SPEC-03` a `SPEC-09` y `CONTEXT §8/§16`. Se verificó que las menciones al contacto del acudiente en `/perfil` y `/alumnos` responden a `CONTEXT §3/§17` (decisión 34).
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 06](#sesión-06) y atacar primero el **Grupo 1** de la guía de aceptación (`S05-01`, `S05-02` junto con `S01-05`, `S05-03` y `S05-06`), empezando por reproducir en rojo la cabecera móvil Teens a `390×844` y el `OFFLINE_IDENTITY_REQUIRED` de `TimedChoiceGame`.

### Sesión 06 · 2026-12-10 · En curso (Grupo 1 cerrado)

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando los cambios previos de las sesiones 01–05 (`S01-01` a `S01-04`, auditoría visual `S05`, guía de aceptación y este plan).
- **Objetivo alcanzado y hallazgos por ID:** Cerrado en local el **Grupo 1** de la auditoría visual (`S05-01`, `S05-02` junto con `S01-05`, `S05-03` y `S05-06`) alineado con `SPEC-03 RF-5`, `SPEC-05 RF-11/12/13`, `SPEC-06`, `SPEC-09 RF-5/10/19/20/21` y `CONTEXT §16`:
  - **S05-01 (Cabecera móvil Teens):** Antes: `.teens-header .student-links` quedaba en `y = 8` a `390×844` tapando `Perfil` y `Salir` por `backdrop-filter: blur(8px)` / `backdrop-blur-sm`. Después: eliminado `backdrop-filter` de `.teens-header` y `backdrop-blur-sm` de `student-nav.tsx`; verificado en `/inicio` y `/progreso` a `390×844` y `680×844` con `.student-links` abajo (`y > 700`), `Perfil`/`Salir` arriba (`y < 100`), `elementFromPoint` positivo, targets `≥ 48×48 px` y `0` violaciones axe.
  - **S05-02 + S01-05 (Identidad de cola offline y recuperación en `TimedChoiceGame` y `open_question`):** Antes: `TimedChoiceGame` disparaba `OFFLINE_IDENTITY_REQUIRED` al montar y mostraba «El guardado local falló» (`Received: 1`), y `getPendingAttemptAnswers` ignoraba respuestas de actividades no-juego. Después: `attemptData` `queryFn` sincroniza `purgeOtherUsersEntries(userId)` (con respaldo `fetchSharedSession()`), `actividad-runner.tsx` deriva `effectiveUserId` y `resolveActiveUserId()`, `TimedChoiceGame` omite reinicio en `previewMode` y `getPendingAttemptAnswers` restaura cualquier `itemId` válido de eventos `answered`; verificado con `0` `OFFLINE_IDENTITY_REQUIRED`, recuperación offline en `open_question` tras recarga y aislamiento entre dos alumnos (`user-2` recibe vacío).
  - **S05-03 (`exampleUrl` en Speaking):** Antes: `[data-speaking-example]` ausente (`hasExampleAudio: 0`). Después: `actividad-runner.tsx` pasa `speakingConfig?.exampleUrl` y `OpenQuestionSpeakingRunner.tsx` renderiza reproductor `<audio controls>` accesible (solo `https:`) como hermano de `[data-speaking-prompt]`, más respaldo no bloqueante (`role="status"` + enlace `Abrir audio de ejemplo` `≥ 48×48 px`) si falla la carga; verificado en Kids y Teens con WAV válido (`readyState >= 1`, `0` botones `Escuchar` en Teens, `0` violaciones axe), fallo de carga sin bloquear grabación y sin ejemplo (regresión S01-01 intacta).
  - **S05-06 (Tema Teens en carga/error, «Reintentar» en `/juegos` y `<h1>` único en errores):** Antes: al fallar `/me` (`503`), `/progreso` caía a UI Kids (`[data-theme="teens"]` ausente), `/juegos` mostraba errores técnicos crudos sin «Reintentar» y `ErrorState` rendía `<h2>`. Después: añadido `useStudentTheme` (respaldo visual con `getSharedSession()` + `upward_english_segment`, sincronizado al resolver `fetchSharedProfile`), `formatGamesQueryError` + botón «Reintentar» (`≥ 48×48 px`) en `KidsGamesCamp`/`TeensGamesZone`, y `headingLevel="h1"` en vistas de error de `/progreso`, `/feedback`, `/extra`, `/perfil` (render único) y `/actividad/[id]`.
- **Archivos creados o modificados y enlaces a evidencias:**
  - Producción: [`apps/web/src/lib/use-student-theme.ts`](../apps/web/src/lib/use-student-theme.ts), [`apps/web/src/lib/auth-session.ts`](../apps/web/src/lib/auth-session.ts), [`apps/web/src/lib/offline-queue.ts`](../apps/web/src/lib/offline-queue.ts), [`apps/web/src/app/globals.css`](../apps/web/src/app/globals.css), [`apps/web/src/components/student-nav.tsx`](../apps/web/src/components/student-nav.tsx), [`apps/web/src/components/student-shell.tsx`](../apps/web/src/components/student-shell.tsx), [`apps/web/src/components/error-state.tsx`](../apps/web/src/components/error-state.tsx), [`apps/web/src/components/activities/games/TimedChoiceGame.tsx`](../apps/web/src/components/activities/games/TimedChoiceGame.tsx), [`apps/web/src/app/(student)/actividad/[attemptId]/actividad-runner.tsx`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad-runner.tsx), [`apps/web/src/app/(student)/actividad/[attemptId]/runner/OpenQuestionSpeakingRunner.tsx`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/runner/OpenQuestionSpeakingRunner.tsx), [`apps/web/src/app/(student)/actividad/[attemptId]/actividad.module.css`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad.module.css), [`apps/web/src/app/(student)/actividad/[attemptId]/actividad-teens.module.css`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad-teens.module.css), [`apps/web/src/app/(student)/progreso/progreso-client.tsx`](../apps/web/src/app/%28student%29/progreso/progreso-client.tsx), [`apps/web/src/app/(student)/progreso/progreso-kids.tsx`](../apps/web/src/app/%28student%29/progreso/progreso-kids.tsx), [`apps/web/src/app/(student)/progreso/progreso-teens.tsx`](../apps/web/src/app/%28student%29/progreso/progreso-teens.tsx), [`apps/web/src/app/(student)/feedback/feedback-client.tsx`](../apps/web/src/app/%28student%29/feedback/feedback-client.tsx), [`apps/web/src/app/(student)/extra/extra-client.tsx`](../apps/web/src/app/%28student%29/extra/extra-client.tsx), [`apps/web/src/app/(student)/perfil/perfil-client.tsx`](../apps/web/src/app/%28student%29/perfil/perfil-client.tsx), [`apps/web/src/app/(student)/juegos/juegos-client.tsx`](../apps/web/src/app/%28student%29/juegos/juegos-client.tsx), [`apps/web/src/app/(student)/juegos/kids-games-camp.tsx`](../apps/web/src/app/%28student%29/juegos/kids-games-camp.tsx), [`apps/web/src/app/(student)/juegos/teens-games-zone.tsx`](../apps/web/src/app/%28student%29/juegos/teens-games-zone.tsx), [`apps/web/src/app/(student)/juegos/games-camp.module.css`](../apps/web/src/app/%28student%29/juegos/games-camp.module.css), [`apps/web/src/app/(student)/juegos/teens-games.module.css`](../apps/web/src/app/%28student%29/juegos/teens-games.module.css).
  - Regresiones: [`apps/web/e2e/s06-g1-student-portal-usability.spec.ts`](../apps/web/e2e/s06-g1-student-portal-usability.spec.ts), [`apps/web/test/offline-queue.spec.ts`](../apps/web/test/offline-queue.spec.ts), [`apps/web/test/error-state.spec.ts`](../apps/web/test/error-state.spec.ts), [`apps/web/test/microgames-components.spec.ts`](../apps/web/test/microgames-components.spec.ts).
  - Documentación: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md) y este archivo.
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - Ciclo Rojo → Verde verificado antes y después en Playwright `mocked-ci` (`s06-g1-student-portal-usability.spec.ts`: `4 failed` → `4 passed` en 30.9 s).
  - 13 suites Playwright `mocked-ci` afectadas (`spec-05`, `spec-06`, `spec-09`, `spec-10`, `kids-progreso`, `kids-perfil`, `teens-actividad`, `teens-progreso`, `teens-feedback`, `teens-juegos`, `teens-microgames`, `teens-perfil`, `audit-session-regressions`): `44 passed` (1.9 m).
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (cambios locales): `0` errores, `0` avisos, `0` suprimidos. `pnpm guardrails` (483 archivos): `0` errores (`24` avisos preexistentes, `75` suprimidos).
  - `pnpm lint` y `pnpm typecheck`: exit code `0` en todos los paquetes. `pnpm build` (tras los cambios de producción) y `node scripts/check-worker-size.mjs`: `628.060 bytes` gzip (`< 3 MiB`).
  - `pnpm test`: `shared` `74/74` (5 archivos), `web` `325/325` (31 archivos), `api` `532/534` (50 archivos; `2` omitidas en `audit-migration-procedure.postgres.spec.ts` por variable de BD de migración separada).
  - Omitido / pendiente fuera de escritorio: pruebas en dispositivos físicos Android/iPad (ENG-008), observación con participantes reales (`CONTEXT §8`) y promoción a staging (ENG-130).
- **Decisiones por confirmar y responsable:** Ninguna decisión nueva de producto; todos los cambios se mantienen dentro de `SPEC-03` a `SPEC-09` y `CONTEXT §8/§16`.
- **Próxima sesión o primera acción para reanudar:** Continuar con el Grupo 2 y luego el Grupo 3 de la Sesión 06.

### Sesión 06 · 2026-12-10 · En curso (Grupo 2 cerrado)

- **Alcance realizado (Grupo 2 — flujo docente Crear → Asignar y accesibilidad del editor):** cerrados en local `S05-04`, `S05-05`, `S05-09` y `S05-10` con suite de regresión dedicada [`apps/web/e2e/s06-g2-teacher-flow-and-editor.spec.ts`](../apps/web/e2e/s06-g2-teacher-flow-and-editor.spec.ts).
- **Cambios en código y pruebas:**
  - `S05-04`: enlace directo «Asignar a un grupo» → `/asignaciones/nueva?activityId=...` (y aviso 24/7 para `game`) en [`apps/web/src/app/(teacher)/actividades/activity-editor.tsx`](../apps/web/src/app/%28teacher%29/actividades/activity-editor.tsx), acción «Asignar» por fila en [`apps/web/src/app/(teacher)/actividades/actividades-client.tsx`](../apps/web/src/app/%28teacher%29/actividades/actividades-client.tsx) + [`actividades.module.css`](../apps/web/src/app/%28teacher%29/actividades/actividades.module.css), y soporte de `?activityId=` en [`apps/web/src/app/(teacher)/asignaciones/nueva/nueva-asignacion-client.tsx`](../apps/web/src/app/%28teacher%29/asignaciones/nueva/nueva-asignacion-client.tsx) excluyendo borradores, archivadas y juegos.
  - `S05-05`: radios/checkboxes a `24×24 px` y migas/enlaces inline a `min-height: 28px` (desktop) y `44px` (`<= 1023px` / `pointer: coarse`) en [`activity-editor.module.css`](../apps/web/src/app/%28teacher%29/actividades/activity-editor.module.css), [`nueva-asignacion.module.css`](../apps/web/src/app/%28teacher%29/asignaciones/nueva/nueva-asignacion.module.css), [`teacher-portal.module.css`](../apps/web/src/components/teacher-portal.module.css), [`estadisticas.module.css`](../apps/web/src/app/%28teacher%29/estadisticas/estadisticas.module.css), [`alumnos.module.css`](../apps/web/src/app/%28teacher%29/alumnos/alumnos.module.css) y [`grupo-detail.module.css`](../apps/web/src/app/%28teacher%29/grupos/%5Bid%5D/grupo-detail.module.css).
  - `S05-09`: eliminado el segundo banner (`bg-indigo-50` y `👀 Vista previa`) en `MatchGame.tsx`, `OrderWordsGame.tsx`, `DragDropGame.tsx`, `MemoryGame.tsx` y `TimedChoiceGame.tsx` (incluyendo limpieza de la prop `previewMode` sin usar), ajuste del banner cálido único en [`GameRenderer.tsx`](../apps/web/src/components/activities/GameRenderer.tsx) a `text-amber-950`, y `.previewStage` con `overflow: visible` en `activity-editor.module.css`.
  - `S05-10`: añadido bloque `@media (prefers-reduced-motion: reduce)` en `activity-editor.module.css`.
- **Antes / Después medido en Playwright (`mocked-ci`):**
  - `S05-04`: antes `getByRole('link', { name: 'Asignar a un grupo' })` = `0` en `/actividades/[id]`; después enlaza y preselecciona en `/asignaciones/nueva?activityId=...`.
  - `S05-05`: antes radio `Correcta` medía `18×18 px`; después radios/checkboxes ≥ `24 px`, controles en `1280×800` ≥ `24 px` y en `800×1280` ≥ `44 px`.
  - `S05-09`: antes aparecía banner duplicado `👀 Vista previa: no se guardan respuestas` (`1`); después `0` duplicados con un único aviso cálido y sin sub-scroll restrictivo.
  - `S05-10`: antes `19` transiciones activas en `<main>` con `reducedMotion: 'reduce'`; después `0` transiciones/animaciones activas `> 0.01s`.
- **Verificación ejecutada:**
  - `s06-g2-teacher-flow-and-editor.spec.ts` (`--project=mocked-ci`): `4 failed` → `4 passed` (`28.8s` en la re-ejecución final).
  - 9 suites Playwright afectadas (`teacher-activity-new-design`, `teacher-actividad-detail`, `teacher-activities-design`, `teacher-nueva-asignacion-design`, `spec-03-04-teacher-management`, `teacher-alumnos-design`, `teacher-grupos`, `spec-08-stats-and-leaderboard`, `teens-microgames`): `60 passed` (`2.3m`).
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (`0` errores / `0` avisos en diff) y `pnpm guardrails` (`0` errores / `24` avisos preexistentes en 484 archivos).
  - `pnpm lint` y `pnpm typecheck`: exit code `0`.
  - `pnpm build` + `node scripts/check-worker-size.mjs`: exit code `0`, `Worker gzip: 628326 bytes (límite staging: 3 MiB)`.
  - `pnpm test`: `@upward-english/shared` `74 passed (74)`, `@upward-english/web` `325 passed (325)`, `@upward-english/api` `532 passed | 2 skipped (534)` (`audit-migration-procedure.postgres.spec.ts`).
- **Pendiente de infraestructura/hardware:** validación real en staging y prueba en tablet física (`ENG-008`, `ENG-130`, Sesiones 07–08).
- **Próxima sesión o primera acción para reanudar:** Cerrar el Grupo 3 en esta misma sesión 06.

### Sesión 06 · 2026-12-10 · Hecha (Grupo 3 cerrado)

- **Alcance realizado (Grupo 3 — ergonomía de microjuegos, responsive docente y pulido visual):** cerrados en local `S05-07`, `S05-08` y `S05-11`, completando los 11 hallazgos de la Sesión 05 (`S05-01` a `S05-11` más `S01-05`) dentro de `SPEC-03` a `SPEC-09` y `CONTEXT §16`.
- **Cambios en código y pruebas:**
  - `S05-07`: encabezados nivelados a `<h2>` secuencial en [`OrderWordsGame.tsx`](../apps/web/src/components/activities/games/OrderWordsGame.tsx), [`DragDropGame.tsx`](../apps/web/src/components/activities/games/DragDropGame.tsx) y [`TimedChoiceGame.tsx`](../apps/web/src/components/activities/games/TimedChoiceGame.tsx); pista Kids actualizada a `'📥 Arrastra o toca aquí'` en `DragDropGame.tsx`; enlace superior Kids ajustado a «Volver a juegos» cuando `isGame` en [`actividad-runner.tsx`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/actividad-runner.tsx).
  - `S05-08` y `S05-11(c)`: umbral `@container assignments-table` subido a `< 920px` en [`asignaciones.module.css`](../apps/web/src/app/%28teacher%29/asignaciones/asignaciones.module.css); `flex-wrap: wrap` en `.tablist` (y ajuste móvil `< 640px`) de [`estadisticas.module.css`](../apps/web/src/app/%28teacher%29/estadisticas/estadisticas.module.css) y [`alumnos.module.css`](../apps/web/src/app/%28teacher%29/alumnos/alumnos.module.css); tarjetas apiladas `< 740px` con roles ARIA explícitos (`role="table"` en [`teacher-editorial.tsx`](../apps/web/src/components/teacher-editorial.tsx), `rowgroup`/`row`/`rowheader`/`cell` + `.mobileLabel` `aria-hidden` en [`actividades-client.tsx`](../apps/web/src/app/%28teacher%29/actividades/actividades-client.tsx)) y fila única de acciones en escritorio en [`actividades.module.css`](../apps/web/src/app/%28teacher%29/actividades/actividades.module.css); `data-label` y tarjetas apiladas `< 600px` en [`grupo-detail-client.tsx`](../apps/web/src/app/%28teacher%29/grupos/%5Bid%5D/grupo-detail-client.tsx) y [`grupo-detail.module.css`](../apps/web/src/app/%28teacher%29/grupos/%5Bid%5D/grupo-detail.module.css).
  - `S05-11`: eliminación de doble punto en avisos de reintento (`dateFormat.format(due).trim().replace(/\.+$/, '')`) en [`kids-inicio.tsx`](../apps/web/src/app/inicio/kids-inicio.tsx) y [`teens-inicio.tsx`](../apps/web/src/app/inicio/teens-inicio.tsx); grilla par en `memoryGrid` (`2` cols `< 768px`, `4` cols `>= 768px`) en [`teens-game.module.css`](../apps/web/src/components/activities/games/teens-game.module.css); breadcrumb del editor limitado a `isEditing` en [`activity-editor.tsx`](../apps/web/src/app/%28teacher%29/actividades/activity-editor.tsx) (ajustando [`s06-g2-teacher-flow-and-editor.spec.ts`](../apps/web/e2e/s06-g2-teacher-flow-and-editor.spec.ts)); etiqueta `Pregunta N` en Kids dentro de [`FillBlankExamRunner.tsx`](../apps/web/src/app/%28student%29/actividad/%5BattemptId%5D/runner/FillBlankExamRunner.tsx); guardia `hasValidActivityConfig` con `ErrorState` sin «Entregar actividad» en `actividad-runner.tsx`; alineación horizontal del hero Kids en [`kids-inicio.module.css`](../apps/web/src/app/inicio/kids-inicio.module.css).
  - Regresión: [`apps/web/e2e/s06-g3-microgames-responsive-polish.spec.ts`](../apps/web/e2e/s06-g3-microgames-responsive-polish.spec.ts).
- **Antes / Después medido en Playwright (`mocked-ci`):**
  - `S05-07`: antes salto `h1 → h4` (`Received: 3`), «Volver a mi ruta» y `'📥 Arrastra aquí'`; después encabezados `h1 → h2` secuenciales en Kids (`0` saltos `> 1`), «Volver a juegos» → `/juegos`, `'📥 Arrastra o toca aquí'` y `0` violaciones axe.
  - `S05-08`: antes `Ver detalle` en `/asignaciones` (`800×1280`) llegaba a `x = 994.47 px` (`> 800`), pestañas cortadas y tablas anchas en `390×844`; después todos los enlaces y pestañas caben en viewport (`<= 800` / `<= 390`) con `scrollWidth - clientWidth <= 0` y `0` violaciones axe.
  - `S05-11`: antes `... 03:00 p. m..`, 3 columnas en memoria Teens a `640–899 px`, doble `<nav>` en `/actividades/nueva`, botón `Eliminar` saltando a segunda fila en `1280×800`, `(Peso: 50)` visible en Kids y config inválida sin `ErrorState`; después texto con un punto final, grilla par (`2`/`4`), migas únicas, fila única, `Pregunta 1` en Kids, `ErrorState` sin entrega en config rota y CTAs hero en fila a `1280×800`.
- **Verificación ejecutada:**
  - `s06-g3-microgames-responsive-polish.spec.ts` (`--project=mocked-ci`): `3 failed` → `3 passed` (`22.8s` en la ejecución final).
  - 15 suites Playwright afectadas (`s06-g1`, `s06-g2`, `spec-05`, `spec-05-extended`, `spec-06`, `teens-microgames`, `teens-inicio`, `teens-actividad`, `teacher-activities-design`, `teacher-activity-new-design`, `teacher-actividad-detail`, `teacher-assignments-design`, `teacher-alumnos-design`, `teacher-grupos`, `spec-08-stats-and-leaderboard`): `77 passed` (`3.8m`).
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (`0` errores / `0` avisos en diff local) y `pnpm guardrails` (`0` errores / `24` avisos preexistentes en 485 archivos).
  - `pnpm lint` y `pnpm typecheck`: exit code `0`.
  - `pnpm build` + `node scripts/check-worker-size.mjs`: exit code `0`, `Worker gzip: 628695 bytes (límite staging: 3 MiB)`.
  - `pnpm test`: `@upward-english/shared` `74 passed (74)`, `@upward-english/web` `325 passed (325)`, `@upward-english/api` `532 passed | 2 skipped (534)` (`audit-migration-procedure.postgres.spec.ts`).
- **Pendiente de infraestructura/hardware:** validación real en staging y prueba en dispositivos físicos (`ENG-008`, `ENG-130`).
- **Próxima sesión o primera acción para reanudar:** Abrir un nuevo chat con el prompt de la [sesión 07](#sesión-07) (`Calidad pedagógica` — revisar ejercicios, feedback y gamificación).

### Sesión 07 · 2026-12-11 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando intactos todos los cambios locales de código, pruebas y documentación de las sesiones 01–06 (`S01-01` a `S01-05` y `S05-01` a `S05-11`).
- **Objetivo alcanzado y hallazgos por ID:** Completada la revisión pedagógica de los cinco tipos de actividad (`fill_blank`, `open_question`, `speaking`, `game`, `exam`), las cinco mecánicas de juego (`match`, `order_words`, `drag_drop`, `memory`, `timed_choice`), el flujo de feedback (recibo automático y revisión docente) y la gamificación (estrellas académicas vs práctica, racha semanal perdonable, misiones e insignias), conservando intactas todas las reglas vigentes de calificación (`0,0–5,0`, umbral `3,0`, servidor, pesos al `100 %`, inmutabilidad tras `graded`) y recompensas (`SPEC-03`, `SPEC-05`–`SPEC-08`, `SPEC-11`, `CONTEXT §5`).
  - **Rúbrica A1–B2:** creada en [`planning/rubrica-pedagogica-a1-b2.md`](./rubrica-pedagogica-a1-b2.md) con separación explícita entre edad (`kids` 7–10 vs `teens` 11–14+) y nivel MCER (`A1`–`B2`), 6 dimensiones (`D1`–`D6`), restricciones reales de `packages/shared/src/activities/`, 8 ejemplos concretos de problemas y correcciones por nivel/tipo/mecánica y 2 ejemplos de feedback docente para reintento.
  - **Defectos reproducibles registrados aparte (`S07-01` a `S07-05`):** `S07-01` (`Alta`, `answer_key.items` plano en `seed-dev.ts` L381–385 hace que `fill_blank` sembrado califique `0,0`), `S07-02` (`Alta`, `instructions` de `fill_blank`/`exam` no se muestran al alumno y en `exam` ni siquiera se envían desde `activity-editor-helpers.ts` L970), `S07-03` (`Media`, `teens-games-zone.tsx` L84–86 omite `AgeSegment.teens` al pedir mensajes motivadores), `S07-04` (`Media`, `GameEditor.tsx` no permite editar `config.instructions` pese a soportarlo `GameConfigSchema` y `GameRenderer.tsx`) y `S07-05` (`Baja`, `feedback-teens.tsx` L122 marca `lang="en"` en stickers en español).
  - **Propuestas que cambiarían reglas de producto o contratos (`PROP-01` a `PROP-05`):** enriquecimiento de `CorrectionFeedback.tsx`, `rubric` en `Speaking`, guía visual de metas/insignias en `/progreso`, filtro opcional por nivel en `/juegos` (contrastar con Decisión 130) y explicación por ítem tras cierre definitivo.
- **Archivos creados o modificados y enlaces a evidencias:**
  - Creado: [`planning/rubrica-pedagogica-a1-b2.md`](./rubrica-pedagogica-a1-b2.md).
  - Actualizados: [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md#sesión-07--calidad-pedagógica-feedback-y-gamificación-del-11-de-diciembre-de-2026) y este archivo.
  - Código de producción y pruebas (`apps/`, `packages/`): sin modificaciones en esta sesión.
- **Pruebas ejecutadas, resultados y comprobaciones pendientes:**
  - `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs` (tras los cambios documentales de la sesión): verificación de cumplimiento sin errores en los archivos tocados.
  - `git status -sb`: confirma que la Sesión 07 solo añadió/actualizó los 3 archivos de `planning/`.
  - Omitido por alcance (sesión documental sin cambios de código en `apps/` o `packages/`): `pnpm lint`, `pnpm typecheck`, `pnpm build` y `pnpm test`; quedan vigentes los resultados de cierre del Grupo 3 de la Sesión 06 y se re-ejecutarán si se autoriza corregir `S07-01`–`S07-05`.
- **Decisiones por confirmar y responsable:**
  - **Profesora (`DEC-PED-01` a `DEC-PED-06`, detalle en la guía):** (1) idioma de `instructions` en A1–A2 vs B1–B2; (2) uso de traducción EN–ES vs EN–EN en `match`/`memory`/`drag_drop`; (3) mantener `rubric` como guía docente interna o reflejar expectativas en `prompt`/`instructions`; (4) pauta de comentario de reintento y stickers por segmento; (5) rangos de `timeLimitSeconds`, pares en `memory` y duración de `speaking` por edad/nivel; (6) convención de títulos/niveles en `/juegos`, pertinencia de `anniversary_5` en el piloto y unificación del lenguaje de ruta/misiones en Kids.
  - **Profesora y líder de producto (`PROP-01` a `PROP-05`):** aprobar o descartar propuestas que modifiquen contratos (`SPEC-03`, `SPEC-05`, `SPEC-06`, `SPEC-08` y `CONTEXT §14`).
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 08](#sesión-08) para crear y evaluar la skill `upward-english-cefr-content` con `skill-creator`, tomando como insumos [`planning/rubrica-pedagogica-a1-b2.md`](./rubrica-pedagogica-a1-b2.md) y [`planning/skills-propias-pendientes.md`](./skills-propias-pendientes.md#5-upward-english-cefr-content).

### Sesión 08 · 2026-12-11 · Hecha

- **Rama y commit de partida, con cambios locales relevantes:** `work/desarrollo@52d940e`, conservando intactos todos los cambios locales de código, pruebas y documentación de las Sesiones 01–07 (`S01-01`–`S01-05`, `S05-01`–`S05-11` y `rubrica-pedagogica-a1-b2.md`).
- **Objetivo alcanzado y hallazgos por ID:** Creada, evaluada y sincronizada la skill de desarrollo offline **`upward-english-cefr-content`** usando `skill-creator` y tomando como base [`planning/rubrica-pedagogica-a1-b2.md`](./rubrica-pedagogica-a1-b2.md), [`planning/skills-propias-pendientes.md`](./skills-propias-pendientes.md#5-upward-english-cefr-content) y los esquemas reales de [`packages/shared/src/activities/`](../packages/shared/src/activities/) (`SPEC-03`, `SPEC-05`–`SPEC-08`, `SPEC-11`). No se modificó código de producción ni se introdujo IA en runtime.
- **Archivos creados o modificados y enlaces a evidencias:**
  - Skill fuente: [`SKILL.md`](../.agents/skills/upward-english-cefr-content/SKILL.md) (66 líneas), [`contratos-json.md`](../.agents/skills/upward-english-cefr-content/references/contratos-json.md), [`revision-y-trampas.md`](../.agents/skills/upward-english-cefr-content/references/revision-y-trampas.md), [`validate-cefr-content.mjs`](../.agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs) y [`evals.json`](../.agents/skills/upward-english-cefr-content/evals/evals.json).
  - Copias sincronizadas byte a byte: `.claude/skills/upward-english-cefr-content/` y `.kiro/skills/upward-english-cefr-content/`.
  - Registro y documentación del proyecto: [`skills-lock.json`](../skills-lock.json), [`AGENTS.md`](../AGENTS.md), [`planning/skills-propias-pendientes.md`](./skills-propias-pendientes.md#5-upward-english-cefr-content), [`planning/pendientes-para-el-lider.md`](./pendientes-para-el-lider.md#sesión-08--skill-de-contenido-mcer-upward-english-cefr-content-del-11-de-diciembre-de-2026) y este archivo.
  - Artefactos de evaluación (`iteration-1/`, `grading.json` y visor estático `eval-review.html` generado con `eval-viewer/generate_review.py --static`): conservados fuera del repositorio en el directorio scratch de la sesión.
- **Pruebas ejecutadas, resultados y límites:**
  - `uv run --with pyyaml python .agents/skills/skill-creator/scripts/quick_validate.py .agents/skills/upward-english-cefr-content`: `Skill is valid!`.
  - Evaluación sobre los 3 escenarios de `evals.json` + cobertura de las 5 mecánicas de `game` con `validate-cefr-content.mjs --publish` (importando `validateActivityPayload`, `resolveActivityDurations` y `toPublicConfig` desde `packages/shared/dist/index.mjs`):
    - **Eval 1 (A1–B2 válidos + 5 mecánicas):** `activities-a1-b2.json` (`4/4 aprobadas · 0 avisos`: A1 Teens `fill_blank`, A2 Kids `speaking`, B1 Teens `exam`, B2 Teens `open_question` con `sampleReview`) y `games-5-mechanics-smoke.json` (`5/5 aprobadas · 0 avisos`: `match`, `order_words` multi-oración, `drag_drop`, `memory`, `timed_choice`).
    - **Eval 2 (ejercicios ambiguos D1–D3):** `ambiguous-batch.json` diagnosticado (`2/3` en script con bloqueo D3 por texto `"Grande"` duplicado en `memory` y avisos D1/D4/D6, más diagnóstico analítico D2/D3 para condicional B2 sin anclaje temporal y categorías cruzadas en `drag_drop`); `corrected-batch.json` validado en `3/3 aprobadas · 0 avisos`.
    - **Eval 3 (JSON malformado y contratos rotos):** `malformed-syntax.json` rechazado en línea 7 por coma final inválida; `invalid-contracts.json` rechazado `0/3` con `14` errores (`item-1` no UUID, HTML `<b>`, marcador huérfano, opciones duplicadas tras `trim().toLowerCase()`, `minPlausibleSeconds > expectedDurationSeconds`, `answerKey.items` plano `S07-01`, `score` en payload `G-C02`, `answerKey` en `speaking`, `exampleUrl` `http://`, `minDurationSeconds: 5`, `maxDurationSeconds: 420` y `exam` con 1 solo ítem `EXAM_MIN_ITEMS`); `corrected-seed.json` unificado validado en `4/4 aprobadas · 0 avisos`.
    - **Calificación:** `14/14` aserciones aprobadas en `grading.json` (`5/5`, `4/4`, `5/5`).
  - **Sincronización y guardrails:** igualdad byte a byte verificada en los 5 archivos de `.agents/`, `.claude/` y `.kiro/`, enlaces relativos verificados, validador ejecutado desde las 3 ubicaciones, `npx skills ls --json` confirmando `"status": "tracked"` con hash v1 (`06ee88cce329ed23a889103418cee48f7fa4da4decc8a5e3c9ea5fe68ed50b56`), `check-guardrails.mjs` sobre los archivos de la sesión (`0` errores, `0` avisos) y `pnpm guardrails` global (`0` errores).
  - **Límites explícitos:** (1) Los subagentes paralelos A/B de `skill-creator` recibieron `429 RESOURCE_EXHAUSTED`, por lo que las evaluaciones se ejecutaron y calificaron de forma directa/determinista sin benchmark estadístico multi-corrida ni optimización automática de descripción con `claude -p`. (2) `validate-cefr-content.mjs` garantiza el 100 % de los contratos Zod/DTO y detecta bloqueos estructurales/heurísticos, pero la ambigüedad semántica profunda (`D2`/`D3`, como anclaje temporal en condicionales o solapamiento conceptual en `drag_drop`) requiere revisión analítica con la rúbrica y criterio final de la profesora. (3) Herramienta exclusiva de desarrollo offline: no modifica código de `apps/` ni `packages/` ni cierra `ENG-135`.
- **Decisiones por confirmar y responsable:** Siguen abiertas para la profesora **`DEC-PED-01` a `DEC-PED-06`** (para guiar el banco de la Sesión 09 / `ENG-135`) y la autorización del líder/equipo para corregir los defectos de código registrados en Sesión 07 (`S07-01` a `S07-05`).
- **Próxima sesión o primera acción para reanudar:** Abrir la [sesión 09](#sesión-09) para preparar el banco local de actividades A1–B2 (20 actividades iniciales + índice de cobertura) usando `upward-english-cefr-content`.


### Sesión 09 · 2026-12-11 · Hecha

- **Rama y commit de partida:** `work/desarrollo@52d940e56872cab55793a62cca7a094e297e322d`. Se revisó `git status -sb`: seguían los cambios locales de las sesiones 01–08, incluida la skill MCER aún sin confirmar. Se conservaron; esta sesión añade materiales en `planning/` y actualiza únicamente el seguimiento y la guía de aceptación.
- **Objetivo y carpeta:** [Banco local A1–B2](./banco-actividades-a1-b2/README.md), en `planning/banco-actividades-a1-b2/`. Preparado con `upward-english-cefr-content`, sus contratos y la rúbrica de sesión 07. Comprobada la base SDD con `upward-english-spec`: contratos de SPEC-03 y SPEC-05–08 verificados; ENG-135 es carga docente de la etapa 11 y conserva Backlog. No se modifican specs ni código de producción.
- **Cantidades y cobertura:** **21 JSON individuales**: 20 de la muestra inicial (uno por nivel y tipo) + `B1-GT` para la quinta mecánica. A1: 5; A2: 5; B1: 6; B2: 5. Por tipo: 4 `fill_blank` (18 ítems), 4 `open_question`, 4 `speaking`, 5 `game` y 4 `exam` (16 ítems; cuatro por examen, 25 % cada uno). **7 Kids y 14 Teens**. Mecánicas: A1 match, A2 memory, B1 drag_drop y timed_choice, B2 order_words. Cobertura por nivel/tipo completa para la muestra; por segmento y por mecánica/nivel parcial, detallada en el banco.
- **Archivos y evidencia:** [índice](./banco-actividades-a1-b2/indice.md), [guía docente con soluciones, rúbricas, feedback y cuatro guiones de audio](./banco-actividades-a1-b2/guia-docente.md), [hoja del alumno sin claves](./banco-actividades-a1-b2/vista-alumno.md), [revisión analítica D1–D6](./banco-actividades-a1-b2/revision-pedagogica.md), [resultados por actividad](./banco-actividades-a1-b2/validacion.json) y [comprobación/regeneración offline](./banco-actividades-a1-b2/revisar-banco.mjs). Registrado **S09-01** en la [guía de aceptación](./pendientes-para-el-lider.md#sesión-09--banco-local-a1b2-del-11-de-diciembre-de-2026).
- **Verificación ejecutada:** recompilación de `@upward-english/shared` correcta (ESM, CJS y tipos); `node planning/banco-actividades-a1-b2/revisar-banco.mjs` ejecuta el validador de la skill para cada JSON en modo `--publish`: **21/21 aprobadas · 0 avisos**, sin errores. Comprobados 244 UUID declarados y 46 prompts normalizados, sin duplicados exactos, títulos únicos, cobertura, pesos 100 % y separación de campos docentes. Revisión lingüística local de cada clave/distractor y de las relaciones/órdenes; criterios abiertos admiten respuestas diversas. `node .agents/skills/upward-english-guardrails/scripts/check-guardrails.mjs --all` (equivalente al script `pnpm guardrails`): **0 errores, 24 avisos y 75 supresiones** en el repositorio; avisos fuera del material de esta sesión, no resueltos por este trabajo documental. Revisados enlaces locales y diff de los archivos de la sesión.
- **Incidencias de herramientas y límites:** el perfil de PowerShell cambió inicialmente la ruta; se continuó con directorio explícito y sin perfil. `detect-stack.sh` no pudo ejecutarse por restricciones de Bash/WSL y MSYS; se verificaron `package.json` y el paquete compartido directamente. El primer build de pnpm falló por enlaces bloqueados en el sandbox; la repetición autorizada fuera del sandbox terminó bien. El script local tuvo una ruta de importación incorrecta, corregida antes de la validación final. Omitidos lint, typecheck, build global, test y navegador por no cambiar producción: la compilación de shared solo asegura que la validación usa los contratos actuales. Sin carga en panel, grabaciones, alumnado, dispositivos físicos ni staging; los tiempos son estimados. La validación técnica no equivale a aprobación pedagógica.
- **Decisiones pendientes de ENG-135 — profesora:** acordar mínimo por nivel/tipo y distribución por edad; aprobar o ajustar cada ID; confirmar idioma de consignas (**DEC-PED-01**, inglés provisional conforme a la sesión), relación EN–ES/EN–EN (**02**), criterios internos y expectativas en prompt (**03**), feedback/stickers (**04**), tiempos/extensiones/mínimos plausibles y tamaño de tableros (**05**), títulos y comunicación de práctica (**06**). Seleccionar y grabar los cuatro guiones, cargar el contenido aprobado y registrar cantidades e IDs del panel. Todas las actividades siguen `pending_teacher_review`; no se cierra ENG-135 ni se resuelven decisiones de producto o hallazgos S07 por implicación.
- **Continuación:** sesión 09 cerrada como entrega local; siguiente sesión disponible: [10](#sesión-10), que no se ejecutó. La profesora puede revisar el banco en paralelo; tras editar JSON, volver a ejecutar el script offline para actualizar evidencia y documentos derivados.


### Sesión 10 · 2026-12-11 · Hecha

- **Rama y commit de partida:** `work/desarrollo@52d940e56872cab55793a62cca7a094e297e322d`, comprobados con `git status -sb` y `git rev-parse HEAD`. Se conservaron los cambios acumulados de sesiones anteriores; solo se trabajó la sesión 10. No se hizo commit, push ni despliegue.
- **Entrega DOC-06:** [Manual de la profesora](./manual-profesora.md), en español cercano, con primera actividad y descripciones verificadas de acceso, solicitudes/aprobación, ficha, bloqueados, recuperación/cambio de correo, grupos, cinco tipos y cinco mecánicas, pesos, Speaking, fechas y tolerancia, revisión/audio/feedback/reintento, estadísticas, recordatorios y configuración. Incluye los nombres actuales, el atajo «Asignar a un grupo» y los límites de S07-02/04. No inventa una pantalla de Configuración ni una importación del banco.
- **Revisión organizada:** [Hoja docente](./revision-manual-profesora.md) con preparación de datos ficticios, cronómetro para primera actividad <10 minutos sin ayuda, once recorridos, preguntas de estadísticas, espacio de observaciones y aceptación. Todos los resultados humanos quedan «No ejecutado» o «Pendiente». No se contactó ni agendó a la profesora.
- **Seguimiento:** registrado **S10-01** y la matriz de evidencia en la [guía de aceptación](./pendientes-para-el-lider.md#sesion-10-doc-06), desde donde se enlazan ambos documentos. Sesión 10 Hecha como entrega local; DOC-06 pasa de Backlog a **En curso** en el [taskboard](./taskboard.md), con resumen actualizado (1 En curso, 6 Backlog, total 136). Falta la revisión docente para su cierre formal. Las sesiones 01–10 quedan entregadas; no equivale a lanzamiento aprobado.
- **Verificación:** **69/69 pruebas existentes de navegador aprobadas**, en dos tandas (49 en 1,0 min y 20 en 37,4 s), Chromium local con Next, API simulada, datos ficticios, dos workers y cero reintentos. El [registro de la guía](./pendientes-para-el-lider.md#sesion-10-doc-06) conserva archivos, comandos, cobertura y límites. Se contrastaron textos con componentes y reglas con specs vigentes; **325 enlaces locales y sus anclas Markdown comprobados**, sin destinos ausentes; diff documental revisado y `git diff --check` sin errores. Se aplicó `verification-before-completion`. El servidor de pruebas terminó y el puerto 3000 quedó libre.
- **Incidencias y límites:** PowerShell con perfil cambió inicialmente la ruta; se continuó sin perfil y con directorio explícito. Bash/WSL bloqueó `detect-stack.sh`; se leyeron manifiestos y configuración local. pnpm falló inicialmente por `EPERM` del sandbox; las dos ejecuciones autorizadas fuera de él finalizaron con código 0. Sin cambios en producción, specs, dependencias ni configuración: omitidos guardrails, lint, typecheck, build global y Vitest, ya que esta sesión solo añade documentación y reutiliza las pruebas de interfaz. Las capturas no son necesarias: el manual entrega descripciones. No se probaron persistencia API/DB, descarga/reproducción de audio real, correo real, staging ni tablets físicas; la aprobación se recorrió hasta el formulario habilitado, no como alta persistida. Ningún tiempo de onboarding humano fue medido.
- **Pendientes de la profesora:** leer y validar el manual, cronometrar la primera actividad, completar una de cada tipo, interpretar rendimiento/constancia y registrar ajustes; revisar el banco de 21 actividades y DEC-PED-01–06, acordar mínimo y cargar lo aprobado para ENG-135.
- **Pendientes del compañero y del líder:** preparar la sesión docente y registrar por separado el ciclo operativo con cuentas ficticias, audio/correo reales, dispositivos y staging; completar integración/migraciones, ENG-130, alertas, respaldo/restauración, carga y preparación de producción según la guía. S07-01–05 siguen abiertos; no se corrigieron ni cerraron en esta sesión. El líder decide el cierre de DOC-06/H1–H3 y el lanzamiento solo con las evidencias correspondientes.
- **Próxima acción:** ejecutar la hoja de revisión con la profesora y devolver sus observaciones; corregir el manual si hace falta y registrar versión, fecha y aceptación. No hay otra sesión local de este plan pendiente; los hallazgos de producto y las compuertas operativas conservan su seguimiento propio.

### Revalidación de las sesiones 03, 04 y 06 · 2026-12-11

- **Entregas (S01-02).** Si falla una de las fuentes de revisiones, la pantalla distingue las entregas registradas de los casos sin confirmar. Oculta el número de intento, la nota y los totales cuando pueden estar incompletos. Las regresiones cubren fallos de ambos listados, entregas previas y alumnos trasladados. El cálculo provisional para asignaciones abiertas conserva su fuente actual de integrantes. SPEC-04, SPEC-07 y SPEC-08.
- **Alertas (S01-04).** La web envía tipo de error, origen, rol, entorno, versión numérica y plantilla de ruta a través del DSN autorizado. Excluye mensajes libres, nombres, teléfonos, tokens, trazas y valores de rutas dinámicas. CI recibe el DSN público del entorno `staging`. Falta confirmar la recepción real con la configuración de cada servicio. ENG-131, CONTEXT §16.
- **Guardado y audio (S01-05, S05-02, S05-03).** El runner mantiene el estado pendiente por respuesta, avisa de los fallos hasta recuperarlos y espera el commit de IndexedDB. Speaking muestra un enlace directo para modelos HTTPS externos, reproduce en la página los modelos del propio origen o R2 autorizados por CSP y omite la grabadora cuando la configuración es inválida. SPEC-03, SPEC-05 y SPEC-09.
- **Atajo y navegación (S05-04 y UX-01/02).** El atajo resuelve por ID una actividad publicada aunque esté fuera de la primera página. La selección manual conserva prioridad. Las pruebas de navegación esperan a que aparezca el panel docente antes de abrir el menú y verifican su expansión y los objetivos táctiles. La prueba integrada de grupo a estadísticas comprueba la pestaña seleccionada.
- **Evidencia.** 34 pruebas de observabilidad y proxy, 10 de entregas y 73 de cola y componentes aprobaron en sus ejecuciones dirigidas. Chromium aprobó 4 recorridos docentes de asignaciones, 4 anchos de navegación docente y 3 recorridos de alumno. Las suites locales aprobaron 74/74 pruebas compartidas, 328/328 web y 534/534 API. La API usó PostgreSQL 18 y MinIO aislados, cinco migraciones y tres mensajes en Mailpit. Lint, tipos, build de web y API, los 16 casos de scripts de CI y despliegue y la estructura de las 11 specs pasaron. Guardrails global dio 0 errores y 24 avisos históricos.
- **Navegador con API real.** Playwright `fullstack` aprobó los **22/22 casos** en una pasada completa sin reintentos. Pasaron Grupo → Estadísticas e Inicio docente. La evidencia corresponde al código del commit `04b67f0` en la rama del PR [#13](https://github.com/Samuel-Duque/englove/pull/13), con base y servicios locales efímeros.
- **Arranque local en Windows.** En frío, la traza de Chromium midió 62,3 s para el cliente de recarga de Turbopack. La sesión respondió 200 al terminar esa carga y luego se mostró el panel docente. Las pruebas simuladas de navegación y cierre de sesión dan margen a esa espera inicial en Windows y comprueban el encabezado antes de interactuar. Es un ajuste de pruebas del entorno de desarrollo.
- **Pendientes operativos.** Revisión docente del manual y el banco, recepción real de alertas, ENG-130 contra staging y aceptación en dispositivos físicos. [Guía de aceptación](./pendientes-para-el-lider.md#operaciones-y-dispositivos).
