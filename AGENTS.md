# Upward English — Guía para agentes

Plataforma web gamificada para enseñar inglés a niños de 7 a 14 años. Las etapas 1–13 están implementadas y cerradas (`SPEC-01` a `SPEC-12` figuran como `Verificada` en `specs/README.md`), `SPEC-13` (Etapa 14 — Inicio de sesión con Google, decisión 154) figura como `Implementada` con `ENG-180` a `ENG-184` en `Hecho` (pendiente validación manual en producción tras activar credenciales OAuth), `SPEC-14` (Etapa 15 — Experiencia audiovisual y multimedia de microjuegos, decisión 155) figura como `Implementada` con `ENG-190` a `ENG-195` en `Hecho` (pendiente validación manual en dispositivos reales para `Verificada`), `SPEC-15` (Etapa 16 — Diseño visual Kids para el panel docente, decisiones 157 y 158) figura como `Implementada` con `ENG-200` a `ENG-206` en `Hecho` y sus bocetos aprobados en `planning/bocetos-spec-15-panel-docente.md` (pendiente validación manual en dispositivos reales para `Verificada`), `SPEC-16` (Etapa 17 — Avisos de clase, decisión 159) figura como `Implementada` con `ENG-210` a `ENG-216` en `Hecho` (pendiente validación manual en dispositivos reales para `Verificada`), `SPEC-17` (Etapa 18 — Aula de grupo y sábana de calificaciones, decisión 160) figura como `Implementada` con `ENG-220` a `ENG-225` en `Hecho` (pendiente validación manual en dispositivos reales y Excel `es-CO` para `Verificada`), `SPEC-18` (Etapa 19 — Unidades curriculares, decisión 161) figura como `Implementada` con `ENG-230` a `ENG-236` en `Hecho` (pendiente validación manual en dispositivos reales para `Verificada`), `SPEC-19` (Etapa 20 — Feedback por nota de voz docente, decisión 162) figura como `Implementada` con `ENG-240` a `ENG-246` en `Hecho` (pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para `Verificada`), y `SPEC-20` (Etapa 21 — Revisión ágil y diagnóstico por ítem, decisión 163) figura como `Implementada` con `ENG-250` a `ENG-256` en `Hecho` (pendiente validación manual en dispositivos reales para `Verificada`), `SPEC-21` (Etapa 22 — Productividad de microjuegos, repaso inteligente y toolkit en vivo, decisión 164) figura como `Implementada` con `ENG-260` a `ENG-266` en `Hecho` (pendiente validación manual en dispositivos reales para `Verificada`), y `SPEC-22` (Etapa 23 — Apoyo multimedia en actividades y calendario de entregas, decisión 165) figura como `Implementada` con `ENG-270` a `ENG-276` en `Hecho` (pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para `Verificada`), y `SPEC-23` (Etapa 24 — Tipo de actividad Listening dedicado, decisión 166) figura como `Implementada` con `ENG-280` a `ENG-285` en `Hecho` (pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para `Verificada`), y `SPEC-24` (Etapa 25 — Mapa de dominio por habilidades y portafolio de voz, decisión 167) figura como `Implementada` con `ENG-290` a `ENG-295` en `Hecho` (pendiente validación manual en dispositivos reales Safari iOS y Android Chrome para `Verificada`), y `SPEC-25` (Etapa 26 — Resúmenes semanales opcionales por correo a acudientes, decisión 168) figura como `Implementada` con `ENG-300` a `ENG-305` en `Hecho` (pendiente validación manual en correo real y dispositivos reales para `Verificada`). La plataforma ya opera en `https://upwardenglish.app` con contenido inicial (`ENG-135`) y alumnos reales (`ENG-139`), quedando pendiente con la clienta organizar el texto definitivo de Términos y Condiciones (`apps/web/src/app/(public)/terminos/page.tsx`). Consultar `planning/taskboard.md` y `planning/pendientes-para-el-lider.md` para el detalle. No se escribe código de producción sin spec aprobada.

## Dónde está cada cosa

Lee estos documentos antes de trabajar (en este orden de autoridad si hay conflicto):

1. `.agents/CONTEXT.md` — fuente única de verdad.
   - §2.4: lo que queda **fuera del piloto**.
   - §14: registro de decisiones (1–161).
   - §15: pendientes abiertos (sin P-n abiertos para el piloto; preguntas Q-01 a Q-08 de SPEC-11 todas decididas).
   - §16: **convenciones obligatorias para agentes**.
   - §17: **glosario** del dominio.
2. `planning/architecture-overview.md` — arquitectura.
3. `planning/sdd-process.md` — proceso SDD y plantilla de spec (§5).
4. `planning/pbp-development.md` — etapas e hitos.
5. `planning/taskboard.md` — tareas.
6. `specs/` — contratos y estados actuales; la verificación histórica no sustituye re-verificar una enmienda ni aceptar staging.

Para preparar el piloto, consultar `planning/pendientes-para-el-lider.md` (evidencias y responsables), `planning/despliegue-staging.md` (runbook activo de despliegue continuo de producción, consolidado desde staging), `planning/despliegue-produccion.md` (guía de referencia diferida para un eventual entorno separado de pago), `planning/respaldo-y-restauracion.md` (respaldos semanales `ENG-132`) y `planning/auditoria-master-2026-12/bloque-3-optimizacion-turbo-pwa-bd-y-escalado.md` (verificación `B3-04` y hoja de ruta post-piloto `B3-07`). Los informes sustituidos se conservan en Git.

Otros documentos: `planning/skills-propias-pendientes.md` (4 de 5 skills propias creadas: `upward-english-spec`, `upward-english-guardrails`, `upward-english-kids-ux` y `upward-english-cefr-content`; queda pendiente `upward-english-activity-type`).

## Para las skills que buscan `GLOSSARY.md` y `docs/adr/`

Este repo no tiene esos archivos. Sus equivalentes son:

- Glosario → `.agents/CONTEXT.md` §17.
- Decisiones (ADR) → `.agents/CONTEXT.md` §14.

Si una skill pide crear un ADR o un término de glosario, añádelo en esas secciones; no crees `GLOSSARY.md` ni `docs/adr/` sin preguntar.

## Reglas clave (resumen de CONTEXT.md §16)

- Identificadores de código en inglés; documentación y textos de UI en español.
- Tipado estricto sin `any`, `@ts-ignore`, `@ts-nocheck` ni aserciones ciegas (`as Type`). Contratos únicos en `packages/shared`.
- Validación en dos niveles: `class-validator` para envoltura HTTP con `whitelist: true` (sin `forbidNonWhitelisted`); `Zod` en `packages/shared` para actividades.
- Toda consulta filtra por `organization_id`. Prohibido `findUnique` por id en tablas de tenant sin validar `organization_id` (anti-IDOR); aislar `student_id` en peticiones de alumnos.
- La nota se calcula siempre en el servidor, en escala 0.0–5.0.
- Los timestamps los pone el servidor, nunca el cliente.
- Frontend en Cloudflare Workers: Server Components (RSC) por defecto; TanStack Query para la API; jamás `'use cache'` en datos autenticados.
- `proxy.ts` (nunca `middleware.ts`) solo redirige por rol; la autorización de negocio es exclusiva de NestJS.
- Archivos en Cloudflare R2 con URLs prefirmadas validadas; transcodificación `ffmpeg` estructurada (`shell: false`) y cola serial (1 tarea en 512 MB).
- Privacidad y seguridad: cero PII en logs y Sentry; sin `dangerouslySetInnerHTML`; limpiar IndexedDB y caché al hacer logout en tablets compartidas.
- No reintroducir `Guardian`, `ConsentRecord` ni Supabase Storage (los archivos van a Cloudflare R2).
- No construir nada de la lista fuera de alcance del piloto (§2.4).
- Dominio web, entorno único y planes de despliegue (actualización operativa 2026-12-13, decisiones 149 y 150): el dominio web del proyecto es `upwardenglish.app` (`app-staging.upwardenglish.app` queda descartada), toda la infraestructura permanece en el **plan gratuito** de todas las plataformas (Cloudflare Workers Free, Render Free, Neon Free, Cloudflare R2 Free, Resend Free, Sentry/GlitchTip Free) **hasta aviso de la profesora**, y **`staging` pasa a ser oficialmente el entorno de producción de ahora en adelante** (cierra `ENG-138` sin aprovisionar un entorno paralelo y sin alterar el pipeline activo `staging-deploy` en `master`).
- Etapa 12 (decisiones 127 a 129): las tareas de corrección no añaden funcionalidades (única excepción: ENG-162, decisión 137) y no pasan a `Hecho` sin una prueba de regresión nombrada por el hallazgo. Decisiones vigentes de la etapa: 130 a 145 (microjuegos abiertos a todos sin `Assignment`, descarte de intentos de juego de prueba, estrellas de práctica, ranking de juegos privado de la profesora, WCAG 2.2 AA, MinIO y Mailpit locales, Serwist real, sesión continua y coordinación de refresh, editor multi-oración/huecos, migración integral a TanStack Query, ffprobe real con /media/:id/confirm, y cookies seguras por entorno, entre otras).
- Pruebas E2E Playwright y `data-testid` (`apps/web/e2e/README.md`): exponer `data-testid` en `kebab-case` por dominio (`landing-*`, `auth-*`, `teacher-*`, `stats-*`, `student-*`, `speaking-*`, `game-*`) en elementos interactivos/dinámicos del frontend; en E2E usar `getByRole` → `getByLabel`/`getByPlaceholder` → `getByText` → `getByTestId` (sin `waitForTimeout`, acciones legadas `page.click/fill` ni `.locator('[data-testid=...')`) y validar con `pnpm check:e2e-quality`.

## Skills

Las skills del proyecto están en `.agents/skills/` (con copias versionadas en `.claude/skills/` y `.kiro/skills/`) y registradas en `skills-lock.json`. Para restaurarlas en otro equipo: `npx skills experimental_install`.

Skills propias del proyecto (fuente en `.agents/skills/`; al modificarlas, actualiza también sus copias en `.claude/skills/` y `.kiro/skills/`):

- `upward-english-spec`: redactar, revisar o actualizar specs `SPEC-NN` y crear `specs/` (SPEC-00). Úsala antes de tocar cualquier archivo de `specs/` y antes de empezar una tarea `ENG`, para comprobar que su spec está Aprobada. Incluye `scripts/check-spec.mjs` para verificar la estructura de una spec.
- `upward-english-guardrails`: verificar de forma automatizada e interactiva las invariantes de persistencia (Neon y Prisma), despliegue (Cloudflare Workers con `vinext`, Render en instancia única y Cloudflare R2) y negocio (`CONTEXT.md` §16 y `architecture-overview.md`). Úsala antes de escribir o cerrar código de producción y junto con `code-review` y `security-review`. Incluye `scripts/check-guardrails.mjs` y el catálogo `references/reglas.md`.
- `upward-english-kids-ux` (también identificable como `englove-kids-ux`): diseñar, implementar o revisar UX del portal del alumno Kids/Teens y microjuegos, respetando permisos de tema, interacción táctil/teclado, movimiento reducido, voz y WCAG 2.2 AA. Entrada breve y referencias de interacción/verificación bajo demanda; no sustituye contenido MCER ni revisiones exclusivas del panel o backend.
- `upward-english-cefr-content`: generar, revisar y validar actividades, microjuegos, bancos A1–B2, seeds locales y ejemplos de feedback docente alineados con `planning/rubrica-pedagogica-a1-b2.md` y los contratos de `packages/shared`, separando edad (Kids/Teens) y nivel MCER. Incluye `scripts/validate-cefr-content.mjs` para verificación determinista offline; no introduce IA en runtime ni sustituye la autoría final de la profesora (`ENG-135`).

## Monitoreo y CLIs de staging

- Las credenciales de API para monitorear o consultar staging (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `NEON_API_KEY` y `RENDER_API_KEY`) están definidas en `.env.staging`. Como la shell no las carga automáticamente, cárgalas al entorno del proceso desde `.env.staging` (sin imprimir valores) antes de ejecutar `wrangler`, `neon` o consultas a la API de Render (`https://api.render.com/v1/`).

