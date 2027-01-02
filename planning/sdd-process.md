# Upward English — Proceso de desarrollo: Spec-Driven Development (SDD)

> **Propósito.** Definir cómo se construye Upward English día a día: qué es una especificación, dónde vive, quién la aprueba, cómo se relaciona con el código, las pruebas y el taskboard. Es **Decidido** (CONTEXT §14, decisión 21). Desarrolla la metodología; no contiene ninguna especificación. La redacción de las specs empieza en la Etapa 0 (SPEC-00 y SPEC-01) y sigue el calendario de §7.
>
> Documentos hermanos: [`architecture-overview.md`](./architecture-overview.md) (cómo está construida la plataforma), [`pbp-development.md`](./pbp-development.md) (etapas), [`taskboard.md`](./taskboard.md) (tareas y estado). La fuente de verdad de producto es `.agents/CONTEXT.md`.
>
> Estado vigente: [CONTEXT](../.agents/CONTEXT.md), [índice de specs](../specs/README.md) y [taskboard](./taskboard.md). Los conteos de pruebas son registros históricos fechados, no pruebas ejecutadas de nuevo.
>
> Registro histórico: 2026-11-08. [`SPEC-11`](../specs/SPEC-11-calidad-y-correcciones.md) y la **Etapa 12 «Calidad y remediación»** se encuentran **Completadas y Verificadas** (decisiones 127 a 137 de CONTEXT §14 formalizadas); todas las tareas de la etapa (ENG-143, ENG-150 a ENG-162 y DOC-09) están en `Hecho` con 566/566 tests en el monorepo y 0 errores en guardrails. `SPEC-01` a `SPEC-11` figuran en `Verificada`. Habilita el paso a la infraestructura de staging y posterior lanzamiento.
>
> Actualización anterior: 2026-10-27. SPEC-01 a SPEC-07 figuran Verificadas y [SPEC-08](../specs/SPEC-08-estadisticas.md) figura `Aprobada` por el líder del proyecto tras cerrar Q-01 a Q-04 mediante las Decisiones 112 a 115 de CONTEXT §14 (tendencia cada 30 días y semanal en vista de grupo, filtro canónico de `game`, ventana exacta de 3 días en `ScheduledJobRun` y filtrado por grupos `A1`, `A2`, `B1`, `B2` en el leaderboard privado); tareas de Etapa 7 (ENG-090 a ENG-096) en Hecho con 407/407 tests monorepo (58 shared, 265 api, 84 web) y suite E2E de revisión y nuevo intento en PostgreSQL real con Docker. Cierre global de Etapa 3/H1, Etapa 5/H2, Etapa 6 y Etapa 7/H3 pendiente de evidencia operativa en staging/onboarding de usuarios y tablets reales.
>
> Actualización anterior: 2026-09-28. Aplica la decisión 65 de CONTEXT §14 (secuencia de las Etapas 0, 1 y 2 condicionada por la aprobación de SPEC-01 y SPEC-02) y asigna a cada spec las decisiones menores pendientes de CONTEXT §15 (P-1 a P-4) que debe cerrar antes de aprobarse.

---

## Índice

1. Qué significa SDD en Upward English
2. Jerarquía de documentos
3. Qué es una spec y qué no
4. Estructura de la carpeta `specs/`
5. Plantilla de especificación
6. Ciclo de vida de una spec
7. Calendario de redacción
8. Relación con el taskboard, las pruebas y el código
9. Reglas para agentes y personas
10. Anti-patrones

---

## 1. Qué significa SDD en Upward English

**La especificación se escribe, se revisa y se aprueba antes de escribir código.** El código implementa la spec; las pruebas verifican la spec; el taskboard rastrea la spec. Si el código y la spec discrepan, se corrige la spec primero (si el cambio es deseado) o el código (si no lo es). Nunca se deja la discrepancia sin resolver.

Por qué SDD para este proyecto:

- **Equipo pequeño y agentes de IA.** Una spec aprobada es el contrato que permite delegar implementación a una persona o a un agente sin releer conversaciones. Es la misma razón por la que existe `CONTEXT.md`.
- **Producto con reglas de negocio precisas** (puntaje en servidor, aislamiento por tenant, privacidad de menores, escala 0,0–5,0). Son reglas fáciles de romper en silencio; la spec las hace verificables.
- **La profesora entra en H1.** Cada etapa entrega algo real a una usuaria real. La spec fija qué se entrega y evita que la etapa crezca sola.

Lo que SDD **no** significa aquí: no es documentación exhaustiva, no es diseño en cascada, no es una spec por cada tarea del taskboard. Una spec cubre una **capacidad** completa (por ejemplo, "identidad y sesión", "ciclo de intento y puntaje") y se escribe justo antes de la etapa que la construye.

---

## 2. Jerarquía de documentos

```
.agents/CONTEXT.md            ← qué se construye y por qué. Decisiones de producto.
planning/architecture-overview.md ← cómo está construida la plataforma. Decisiones técnicas.
planning/sdd-process.md       ← este documento. Cómo se trabaja.
planning/pbp-development.md   ← en qué orden. Etapas e hitos.
planning/taskboard.md         ← qué está hecho, en curso, bloqueado.
specs/                        ← contratos detallados por capacidad. Se derivan de todo lo anterior.
código y pruebas              ← implementan y verifican las specs.
```

Regla de conflicto: manda el documento de arriba. Una spec no puede contradecir `CONTEXT.md` ni `architecture-overview.md`; si necesita hacerlo, primero se propone el cambio en CONTEXT §14 o en architecture §14, y la spec se escribe después.

---

## 3. Qué es una spec y qué no

Una spec **es**:

- Un documento Markdown en `specs/`, con identificador `SPEC-NN`, que describe una capacidad de punta a punta: comportamiento observable, contrato de API, cambios de datos, interfaz, seguridad y criterios de aceptación verificables.
- Escrita en español, con identificadores técnicos en inglés (CONTEXT §16). Usa "tipo de actividad" solo para los seis valores de `ActivityType` y "mecánica de juego" solo para los cinco de `GameMechanic` (decisiones 66 y 166).
- Lo bastante concreta para que dos implementaciones independientes produzcan el mismo comportamiento observable.
- Lo bastante corta para leerse en menos de 20 minutos (con tolerancia operativa de hasta 25 minutos para especificaciones de capacidad consolidadas con tablas extensas de contratos o pruebas; hasta 35 minutos para especificaciones transversales de remediación y calidad como SPEC-11). Si excede la tolerancia, se divide con sufijo (por ejemplo, SPEC-05a, SPEC-05b).

Una spec **no es**:

- Un diseño de clases ni un listado de archivos. Eso lo decide quien implementa, dentro de las convenciones de architecture §13.
- Un mockup de alta fidelidad. La sección de interfaz describe pantallas, estados y flujos; el diseño visual vive en los tokens y en el prototipo (ENG-007, ENG-008).
- Una repetición de CONTEXT o architecture. La spec enlaza a la sección correspondiente y solo añade lo que falta para implementar.

---

## 4. Estructura de la carpeta `specs/`

```
specs/
├── README.md                     # índice: SPEC-NN, título, estado, etapa, tareas que cubre
├── _template.md                  # plantilla de §5
├── SPEC-01-scaffold.md
├── SPEC-02-identidad-y-sesion.md
├── SPEC-03-gestor-de-contenidos.md
├── SPEC-04-asignacion.md
├── SPEC-05-portal-e-intentos.md
├── SPEC-06-microjuegos.md
├── SPEC-07-revision-y-feedback.md
├── SPEC-08-estadisticas.md
├── SPEC-09-pwa-offline-a11y.md
├── SPEC-10-contenido-extra.md
├── SPEC-11-calidad-y-correcciones.md              # Etapa 12: Calidad, correcciones y verificación (Verificada)
├── SPEC-12-mejoras-pedagogicas-y-progreso.md      # Etapa 13: Mejoras pedagógicas, retroalimentación y progreso (Verificada)
├── SPEC-13-inicio-de-sesion-con-google.md         # Etapa 14: Inicio de sesión con Google (Implementada)
├── SPEC-14-experiencia-audiovisual-y-multimedia-de-microjuegos.md # Etapa 15: Experiencia audiovisual y multimedia de microjuegos (Implementada)
├── SPEC-15-diseno-visual-kids-panel-docente.md    # Etapa 16: Diseño visual Kids para el panel docente (Implementada)
├── SPEC-16-avisos-de-clase.md                     # Etapa 17: Avisos de clase (Implementada)
├── SPEC-17-aula-de-grupo-y-sabana-de-calificaciones.md # Etapa 18: Aula de grupo y sábana de calificaciones (Implementada)
├── SPEC-18-unidades-curriculares.md               # Etapa 19: Unidades curriculares (Implementada)
├── SPEC-19-feedback-por-nota-de-voz-docente.md    # Etapa 20: Feedback por nota de voz docente (Implementada)
├── SPEC-20-revision-agil-y-diagnostico-por-item.md # Etapa 21: Revisión ágil y diagnóstico por ítem (Implementada)
├── SPEC-21-productividad-microjuegos-repaso-y-toolkit.md # Etapa 22: Productividad de microjuegos, repaso inteligente y toolkit en vivo (Implementada)
├── SPEC-22-apoyo-multimedia-actividades-y-calendario.md  # Etapa 23: Apoyo multimedia en actividades y calendario de entregas (Implementada)
├── SPEC-23-actividad-listening.md                        # Etapa 24: Tipo de actividad Listening dedicado (Implementada)
├── SPEC-24-mapa-de-habilidades-y-portafolio-de-voz.md    # Etapa 25: Mapa de dominio por habilidades y portafolio de voz (Implementada)
└── SPEC-25-resumenes-semanales-a-acudientes.md           # Etapa 26: Resúmenes semanales opcionales por correo a acudientes (Implementada)
```

- La numeración sigue las etapas de `pbp-development.md`. Si una etapa necesita más de una spec, se usa un sufijo: `SPEC-05a`, `SPEC-05b`.
- El `README.md` de `specs/` es el único índice. Se actualiza en el mismo cambio que crea o cambia de estado una spec.
- Los nombres de archivo van en kebab-case y en español, como el resto de la documentación.

---

## 5. Plantilla de especificación

Todas las secciones son obligatorias. Si una no aplica, se escribe "No aplica" y por qué; no se elimina.

```markdown
# SPEC-NN — <Título de la capacidad>

| Campo                | Valor                                                                    |
| -------------------- | ------------------------------------------------------------------------ |
| Estado               | Borrador / En revisión / Aprobada / Implementada / Verificada / Obsoleta |
| Etapa                | N — <nombre>                                                             |
| Tareas               | ENG-xxx, ENG-yyy                                                         |
| Referencias          | CONTEXT §a, §b · architecture §c, §d                                     |
| Aprobada por / fecha | —                                                                        |

## 1. Contexto y objetivo

Qué problema resuelve esta capacidad y para quién. Dos o tres párrafos.

## 2. Alcance

- Incluye: …
- No incluye (y dónde se cubre): …

## 3. Requisitos funcionales

Lista numerada RF-1, RF-2… Cada requisito lleva al menos un criterio de aceptación en formato
**Dado** <estado inicial> **Cuando** <acción> **Entonces** <resultado observable>.
Los criterios son la fuente directa de las pruebas.

## 4. Reglas de negocio

Reglas que cruzan varios requisitos: límites, cálculos, estados y transiciones, umbrales.
Aquí viven, por ejemplo, la escala 0,0–5,0, el bloqueo por intentos fallidos o la racha perdonable.

## 5. Contrato de API

Por endpoint: método, ruta, roles autorizados, cuerpo de entrada, respuesta, códigos de error
(`code` estable según architecture §13). Se enlaza al esquema Zod de `packages/shared` cuando exista.

## 6. Modelo de datos

Tablas y columnas nuevas o modificadas, enums, índices, migración. Alineado con architecture §6.

## 7. Interfaz

Pantallas, estados (vacío, cargando, error, éxito), navegación y número de clics desde la home,
diferencias Kids / Teens si las hay, textos clave en español.

## 8. Seguridad y privacidad

Qué guard aplica, qué filtra por `organization_id`, qué datos de menores se tocan, qué no se registra en logs.

## 9. Pruebas

Qué pruebas unitarias, de integración y E2E verifican esta spec, mapeadas a los RF.
Qué se prueba en dispositivo real, si aplica.

## 10. Fuera de alcance y decisiones diferidas

Qué se dejó fuera a propósito y en qué spec o fase se retomará.

## 11. Preguntas abiertas

Lista con responsable y fecha. Una spec no pasa a Aprobada con preguntas abiertas que bloqueen un RF.

## 12. Registro de cambios

| Fecha | Cambio | Motivo |
| ----- | ------ | ------ |
```

---

## 6. Ciclo de vida de una spec

```mermaid
flowchart LR
  B[Borrador] --> R[En revisión]
  R -->|cambios| B
  R -->|aprobación| A[Aprobada]
  A --> I[Implementada]
  I --> V[Verificada]
  A -->|cambio de alcance| R
  V -->|reemplazada| O[Obsoleta]
```

| Estado           | Significado                                                                               | Quién lo cambia                                        |
| ---------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Borrador**     | Se está escribiendo. Puede tener huecos y preguntas abiertas.                             | Quien redacta                                          |
| **En revisión**  | Completa según la plantilla. Se revisa contra CONTEXT y architecture.                     | Quien redacta la propone; el líder del proyecto revisa |
| **Aprobada**     | Contrato vinculante. A partir de aquí se puede escribir código.                           | Líder del proyecto                                     |
| **Implementada** | Todas las tareas ENG que cubre están en Hecho en el taskboard.                            | Quien cierra la última tarea                           |
| **Verificada**   | Las pruebas de §9 pasan en CI y, si aplica, la profesora validó la capacidad en staging.  | Quien ejecuta la verificación                          |
| **Obsoleta**     | Reemplazada por otra spec. Se conserva por trazabilidad con enlace a la que la sustituye. | Quien crea la sustituta                                |

**Lectura de evidencias (GOV-01).** Conservar por separado los resultados técnicos fechados y las aceptaciones operativas exigidas en cada spec/hito. El estado histórico `Verificada` no acredita por sí solo onboarding, tablets reales ni aceptación docente en staging. H1/H2/H3 y lanzamiento siguen sujetos a las evidencias pendientes del taskboard; esta aclaración no cambia estados ni sustituye sus criterios de aceptación.

Reglas de transición:

- **Nadie escribe código de producción contra una spec que no esté Aprobada.** Se permite un prototipo desechable para responder una pregunta abierta, y se declara como tal.
- **Cambiar una spec Aprobada** exige volver a "En revisión" con una fila en el registro de cambios. Si el cambio es menor (redacción, un código de error), basta con anotar el cambio y mantener Aprobada.
- **Una spec Implementada que no pasa a Verificada** en la misma etapa bloquea el hito correspondiente.

---

## 7. Calendario de redacción

Las specs se escriben **una etapa por delante** de la implementación, no todas al principio. Así incorporan lo aprendido en la etapa anterior sin frenar el arranque.

| Spec                                 | Se redacta durante | Debe estar Aprobada antes de | Pendientes de CONTEXT §15 que debe cerrar                                 |
| ------------------------------------ | ------------------ | ---------------------------- | ------------------------------------------------------------------------- |
| Plantilla e índice de `specs/`       | Etapa 0            | Etapa 1                      | —                                                                         |
| SPEC-01 Scaffold                     | Etapa 0            | Etapa 1                      | —                                                                         |
| SPEC-02 Identidad y sesión           | Etapa 1            | Etapa 2                      | —                                                                         |
| SPEC-03 Gestor de contenidos         | Etapa 2            | Etapa 3                      | ~~P-4~~ (cerrado, decisiones 84 y 92)                                     |
| SPEC-04 Asignación                   | Etapa 3            | Etapa 4                      | —                                                                         |
| SPEC-05 Portal e intentos            | Etapa 3–4          | Etapa 5                      | ~~P-1~~, ~~P-3~~ (cerrados, decisión 84)                                  |
| SPEC-06 Microjuegos                  | Etapa 5            | Etapa 6                      | —                                                                         |
| SPEC-07 Revisión y feedback          | Etapa 5            | Etapa 7                      | ~~P-2~~ (cerrado, decisión 84)                                            |
| SPEC-08 Estadísticas                 | Etapa 6–7          | Etapa 8                      | —                                                                         |
| SPEC-09 PWA, offline y accesibilidad | Etapa 8            | Etapa 9                      | —                                                                         |
| SPEC-10 Contenido extra              | Cualquier hueco    | Etapa 10                     | —                                                                         |
| SPEC-11 Calidad, correcciones y verificación | Etapa 10 y posteriores (con SPEC-01 a SPEC-10 ya verificadas) | Etapa 12 (se ejecuta antes de cerrar la Etapa 11) | Ninguno abierto: Q-01 a Q-08 de CONTEXT §15 están decididas (decisiones 130 a 137) y la spec está `Verificada` |
| SPEC-12 Mejoras pedagógicas, retroalimentación y progreso | Post-lanzamiento (Ronda 23, decisiones 152 y 153) | Etapa 13 | Ninguno abierto; `Verificada` (2026-12-16) |
| SPEC-13 Inicio de sesión con Google | Al verificar SPEC-12 (Ronda 23, decisión 154) | Etapa 14 | Ninguno abierto; `Implementada` (2026-12-16, prerrequisitos operativos en §11) |
| SPEC-14 Experiencia audiovisual y multimedia de microjuegos | Al cerrar SPEC-13 (Ronda 23, decisión 155) | Etapa 15 | Ninguno abierto; `Implementada` (2026-12-16, validación manual en dispositivos reales pendiente para `Verificada`) |
| SPEC-15 Diseño visual Kids para el panel docente | Post-lanzamiento (Ronda 25, decisiones 157 y 158) | Etapa 16 | Ninguno abierto; `Implementada` (2026-12-17, `Q-01`–`Q-06` y bocetos de 15 pantallas aprobados, `ENG-200`–`ENG-206` en `Hecho`, validación manual en dispositivos reales pendiente para `Verificada`) |
| SPEC-16 Avisos de clase | Post-lanzamiento (Ronda 26, decisión 159) | Etapa 17 | Ninguno abierto; `Implementada` (2026-12-23, `ENG-210`–`ENG-216` en `Hecho`, pendiente validación manual en dispositivos reales) |
| SPEC-17 Aula de grupo y sábana de calificaciones | Post-lanzamiento (Ronda 27, decisión 160) | Etapa 18 | Ninguno abierto; `Implementada` (2026-12-25, `ENG-220`–`ENG-225` en `Hecho`, pendiente validación manual en dispositivos reales y Excel `es-CO`) |
| SPEC-18 Unidades curriculares | Al cerrar SPEC-17 (Ronda 27, decisión 161) | Etapa 19 | Ninguno abierto; `Implementada` (2026-12-25, `ENG-230`–`ENG-236` en `Hecho`, pendiente validación manual en dispositivos reales) |
| SPEC-19 Feedback por nota de voz docente | Al cerrar SPEC-18 (Ronda 28, decisión 162) | Etapa 20 | Ninguno abierto; `Implementada` (2026-12-25, `ENG-240`–`ENG-246` en `Hecho`, pendiente validación manual en dispositivos reales Safari iOS y Android Chrome) |
| SPEC-20 Revisión ágil y diagnóstico por ítem | Al cerrar SPEC-19 (Ronda 29, decisión 163) | Etapa 21 | Ninguno abierto; `Implementada` (2026-12-25, `ENG-250`–`ENG-256` en `Hecho`, pendiente validación manual en dispositivos reales) |
| SPEC-21 Productividad de microjuegos, repaso inteligente y toolkit en vivo | Al cerrar SPEC-20 (Ronda 30, decisión 164) | Etapa 22 | Ninguno abierto; `Implementada` (2026-12-25, `ENG-260`–`ENG-266` en `Hecho`, pendiente validación manual en dispositivos reales) |
| SPEC-22 Apoyo multimedia en actividades y calendario de entregas | Al cerrar SPEC-21 (Ronda 31, decisión 165) | Etapa 23 | Ninguno abierto; `Implementada` (2026-12-26, `ENG-270`–`ENG-276` en `Hecho`, pendiente validación manual en dispositivos reales) |
| SPEC-23 Tipo de actividad Listening dedicado | Al cerrar SPEC-22 (Ronda 31, decisión 166) | Etapa 24 | Ninguno abierto; `Implementada` (2026-12-26, `ENG-280`–`ENG-285` en `Hecho`, pendiente validación manual en dispositivos reales Safari iOS y Android Chrome) |
| SPEC-24 Mapa de dominio por habilidades y portafolio de voz | Al cerrar SPEC-23 (Ronda 32, decisión 167) | Etapa 25 | Ninguno abierto; `Implementada` (2026-12-27, `ENG-290`–`ENG-295` en `Hecho`, pendiente validación manual en dispositivos reales Safari iOS y Android Chrome) |
| SPEC-25 Resúmenes semanales opcionales por correo a acudientes | Al cerrar SPEC-24 (Ronda 34, decisión 168) | Etapa 26 | Ninguno abierto; `Implementada` (2026-12-27, `ENG-300`–`ENG-305` en `Hecho`, pendiente validación manual en correo real y dispositivos reales) |

**La aprobación es la compuerta de inicio (Decidido, CONTEXT §14, decisión 65).** "Debe estar Aprobada antes de" es literal: la Etapa 1 empieza cuando SPEC-01 está Aprobada, y la Etapa 2 cuando SPEC-02 está Aprobada y las dependencias técnicas de la Etapa 1 están entregadas. La Etapa 0 no corre en paralelo con las Etapas 1 y 2 en lo que respecta a esas dependencias; solo la preparación que no las bloquea (cuentas, dominio, repositorio, tokens de diseño, observación con niños) puede solaparse. Lo mismo vale para el resto: redactar la spec de la etapa N+1 durante la etapa N no autoriza a empezar su código.

**SPEC-11 es una spec de remediación (Decidido, decisión 127).** Se rige por este mismo proceso y plantilla (§5), con dos particularidades: (a) su §3 enumera hallazgos de `AUDITORIA.md` y de `testing-issues/` como requisitos (cada RF = un hallazgo o grupo de hallazgos con criterios Dado/Cuando/Entonces) y su §9 incluye la matriz hallazgo → tarea → prueba (decisión 129); (b) cuando corrige una spec ya `Verificada` solo para alinearla con una decisión vigente o con el código, esa spec registra el cambio en su registro de cambios y conserva su estado, y si cambia un RF vuelve a `En revisión` (§6, decisión 128). Todas sus preguntas (Q-01 a Q-08) ya están decididas en las decisiones 130 a 137 y la spec las incorpora (su sección 11 las lista como resueltas); además define qué RF de SPEC-08 cambian por la decisión 137. Sus tareas `ENG` pueden pasar a «En curso» respetando sus dependencias.

**Pendientes P-1 a P-5 cerrados (Decidido, decisiones 84 y 92).** Los pendientes menores P-1 a P-4 de CONTEXT §15 fueron formalizados y confirmados por el líder del proyecto el 2026-10-10 (decisión 84, con P-4 actualizado por la decisión 92). Las specs que los cubren ya no necesitan dejarlos en §11 como preguntas abiertas: pueden redactarse directamente con los valores decididos. P-5 (identidad multi-organización) queda diferido a la compuerta de Fase 2 y no pertenece a ninguna spec del piloto.

A 2026-11-04, SPEC-00 está Hecho, **SPEC-01 — Scaffold figura Verificada** y **SPEC-02 — Identidad y sesión figura Verificada** tras la implementación y verificación completa de las tareas ENG-020, ENG-021, ENG-023 a ENG-029 con 108/108 pruebas unitarias y de integración en monorepo, extensión Prisma conectada y pruebas frontend completas. Los prerrequisitos operativos de su §11 quedan para acreditación en staging. **SPEC-03 — Gestor de contenidos figura Verificada** (aprobada y verificada formalmente por el líder del proyecto el 2026-10-22, tras la implementación completa de todas sus tareas técnicas ENG-030 a ENG-038, ENG-040, ENG-041, ENG-043 a ENG-046 con 188/188 tests en verde y cero violaciones de guardrails). **SPEC-04 — Asignación figura Verificada** tras auditoría integral, confirmación del líder del proyecto (decisiones 98 y 99 formalizadas) y la implementación y verificación completa de la Etapa 4 (ENG-050 a ENG-053; 254/254 tests en monorepo: 151 api, 49 web, 54 shared, verificación concurrente en PostgreSQL real con Docker y suite E2E de asignación). **SPEC-05 — Portal e intentos figura Verificada** tras la aceptación de las propuestas Q-01 a Q-04 de su §11 mediante las Decisiones 100 a 103 de CONTEXT §14 y la implementación y verificación completa de la Etapa 5 (ENG-039 y ENG-060 a ENG-073; 326/326 tests en monorepo: 213 api, 59 web, 54 shared, suite concurrente de intentos en PostgreSQL real con Docker, suite de jobs de mantenimiento con abandono y purga R2, racha semanal con 4 reglas, audios R2 con transcodificación y fallback, borrado en cascada con denominador congelado, propagación de error R2 y redacción de AuditLog, 0 errores de guardrails y builds limpios). **[SPEC-06 — Microjuegos](../specs/SPEC-06-microjuegos.md) figura `Verificada`** (aprobada por el líder del proyecto el 2026-10-25 tras el cierre de las preguntas abiertas `Q-01` a `Q-04` mediante las Decisiones 104 a 107 de CONTEXT §14, e implementada en su totalidad con las tareas ENG-080 a ENG-087 y 370/370 pruebas en verde en monorepo: 58 en shared, 236 en api, 76 en web). **[SPEC-07 — Revisión, feedback, nuevo intento y retención de audios](../specs/SPEC-07-revision-y-feedback.md) figura `Verificada`** (aprobada por el líder del proyecto el 2026-10-26 tras cerrar `Q-01` a `Q-04` con las Decisiones 108 a 111 de CONTEXT §14, e implementada en su totalidad con las tareas ENG-090 a ENG-096 y 407/407 pruebas en verde en monorepo: 58 en shared, 265 en api, 84 en web, y suite E2E en PostgreSQL real). **[SPEC-08 — Estadísticas de rendimiento y constancia](../specs/SPEC-08-estadisticas.md) figura en estado `Verificada`** (2026-10-28, tras la implementación técnica integral de ENG-100 a ENG-104 con 451/451 tests en verde en monorepo: 58 en shared, 298 en api, 95 en web, suite E2E en PostgreSQL real con Docker, presupuesto de latencia < 500 ms con seed de volumen y guardrails en verde). **[SPEC-09 — PWA, offline y accesibilidad](../specs/SPEC-09-pwa-offline-a11y.md) figura en estado `Verificada`** (2026-11-04, tras formalizar las Decisiones 116 a 123 e implementar ENG-110 a ENG-113 con 492/492 pruebas en monorepo, suite Playwright + axe sin violaciones e informe en `planning/informe-etapa-9.md`). **[SPEC-10 — Contenido extra](../specs/SPEC-10-contenido-extra.md) figura en estado `Verificada`** (2026-11-04, tras implementar ENG-120 y ENG-121 con 537 tests en monorepo) y **[SPEC-11 — Calidad, correcciones y verificación](../specs/SPEC-11-calidad-y-correcciones.md) figura en estado `Verificada`** (2026-11-08, tras implementar ENG-143, ENG-150 a ENG-162 y DOC-09 con 566 tests en verde en el monorepo y 0 errores en guardrails). El cierre global de Etapa 3/H1, Etapa 5/H2, Etapa 6 y Etapa 7/H3 queda pendiente de evidencia operativa en staging/onboarding de usuarios y tablets reales antes de cerrar la Etapa 11. El índice vigente está en [`specs/README.md`](../specs/README.md).

---

## 8. Relación con el taskboard, las pruebas y el código

**Taskboard.**

- Cada etapa del taskboard empieza con una tarea `SPEC-NN` que consiste en redactar y aprobar la spec de la etapa. Es dependencia de todas las tareas `ENG` de esa etapa.
- Cada tarea `ENG` referencia la spec que implementa y, cuando aplica, el RF concreto. Una tarea `ENG` sin spec aprobada no puede pasar a "En curso".
- Al cerrar la última tarea `ENG` de una spec, la spec pasa a Implementada; al pasar sus pruebas en CI, a Verificada.

**Pruebas.**

- Los criterios de aceptación (Dado / Cuando / Entonces) se convierten en pruebas con nombre trazable: `RF-3: rechaza un score enviado por el cliente`.
- Los tres flujos E2E de CONTEXT §11 están cubiertos por SPEC-04, SPEC-05 y SPEC-07, y se escriben al cerrar esas etapas (pbp §1.4).
- Una prueba que no corresponde a ningún RF es una señal: o falta un RF en la spec o la prueba sobra.

**Código.**

- Los pull requests enlazan la spec y los RF que cubren. La plantilla de PR (ENG-001) tiene un campo obligatorio para ello.
- La Definición de Hecho (pbp §3) exige spec Aprobada y RF cubiertos por pruebas.
- Los esquemas Zod de `packages/shared` y `schema.prisma` se derivan de las secciones 5 y 6 de la spec. Cuando el código existe, es la referencia autoritativa del _detalle_; la spec sigue siendo la referencia del _comportamiento_.

---

## 9. Reglas para agentes y personas

1. Antes de implementar una tarea, leer en este orden: la spec correspondiente, las secciones de CONTEXT y architecture que enlaza, y la tarea en el taskboard. No empezar por el código.
2. Si la spec no cubre un caso que aparece al implementar, **detenerse y anotarlo en §11 de la spec** (preguntas abiertas). Si el caso es menor y la respuesta es obvia por CONTEXT o architecture, resolverlo y registrarlo en el registro de cambios de la spec. Si no, escalar al líder del proyecto.
3. No inventar comportamiento "razonable" que la spec no pide. Lo no especificado no se construye.
4. Al terminar, actualizar en el mismo cambio: estado de la tarea en el taskboard, estado de la spec si corresponde, y CONTEXT §14/§15 si se cerró un pendiente o cambió una decisión.
5. Toda spec respeta lo Decidido en CONTEXT (§16). Si una spec necesita cambiar una decisión, la ruta es CONTEXT §14 primero.
6. Las specs se escriben para que las lea la próxima persona o agente sin contexto previo. Enlaces en vez de repeticiones; ejemplos concretos en vez de adjetivos.
7. **Apoyo para agentes:** la skill propia `upward-english-spec` (`.agents/skills/upward-english-spec/`) aplica este proceso para crear `specs/` (SPEC-00) y para redactar, revisar o actualizar una spec. Su script `scripts/check-spec.mjs` verifica la estructura contra la plantilla de §5 y los pendientes de CONTEXT §15; no sustituye la revisión semántica ni la aprobación del líder del proyecto. Si la skill y este documento discrepan, manda este documento.

---

## 10. Anti-patrones

| Anti-patrón                                                  | Por qué es un problema                                                        | Qué hacer                                                                          |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Escribir todas las specs antes de la Etapa 1                 | Se vuelven obsoletas antes de implementarse                                   | Una etapa por delante (§7)                                                         |
| Tratar la Etapa 0 como paralela a las Etapas 1 y 2           | Se escribe código del scaffold o de identidad sin SPEC-01 / SPEC-02 Aprobadas | La aprobación de la spec es la compuerta de inicio de cada etapa (§7, decisión 65) |
| Una spec por tarea del taskboard                             | Fragmenta el comportamiento; nadie ve la capacidad completa                   | Una spec por capacidad; tareas enlazan RF                                          |
| Spec sin criterios Dado/Cuando/Entonces                      | No se puede verificar; las pruebas se improvisan                              | Cada RF con al menos un criterio                                                   |
| Cambiar el código y "luego actualizo la spec"                | La spec deja de ser fuente de verdad en horas                                 | Spec primero, aunque sea una fila en el registro de cambios                        |
| Copiar secciones de CONTEXT en la spec                       | Dos fuentes que divergen                                                      | Enlazar la sección                                                                 |
| Spec Aprobada con preguntas abiertas bloqueantes             | El implementador decide por su cuenta                                         | Resolver o recortar alcance antes de aprobar                                       |
| Implementar algo de CONTEXT §2.4 porque "la spec lo insinúa" | Rompe una decisión firme                                                      | Detenerse; proponer en CONTEXT §14                                                 |
