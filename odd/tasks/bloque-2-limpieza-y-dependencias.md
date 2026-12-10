# Bloque 2 — Limpieza de Código Muerto, Higiene y Actualización de Dependencias

- **Rama:** `work/desarrollo` (actualizada sobre `master` `ce49510` + Bloque 1)
- **Fuente:** `planning/auditoria-master-2026-12/bloque-2-limpieza-codigo-muerto-y-dependencias.md`

## Specs

- `S1`: `B2-01` — Retirar `design-proposals/`, residuos Magic UI (`components.json`, `apps/web/components.json`, `.codex/config.toml`), `apps/api/.dockerignore`, `apps/web/debug.log`, limpiar `.gitignore#L55`, podar ramas locales integradas en `master` (`UI-2`, `chore/domain-app-and-spec-08`, `fix/session-ui2-and-e2e`).
- `S2`: `B2-02` — Consolidar mapas de `ActivityType` en `apps/web/src/lib/activity-labels.ts`; eliminar `getSessionEpochSnapshot()` y `setSharedProfile()` en `auth-session.ts`; retirar 5 clases CSS sin uso; retirar variables de entorno fantasma (`NEXT_PUBLIC_API_URL`, `R2_PUBLIC_URL`, `MAILPIT_API_URL` si no se usa, `APP_PUBLIC_URL` -> `WEB_BASE_URL`); auditar `POST /api/v1/attempts/:id/grant-retry` (mantener por `SPEC-07` RF-7 y documentar).
- `S3`: `B2-03` — Eliminar `ActivitySchemas` y `MediaUploadUrlResponseSchema`, retirar/quitar `export` a 36 tipos/interfaces sin consumidor y reducir sobre-exportación interna en `packages/shared`, protegiendo los 10 exports exclusivos de tests.
- `S4`: `B2-04` — Desinstalar 5 deps sin uso en `apps/web`, mover `@vinext/cloudflare` a `devDependencies`, eliminar duplicados `@eslint/js` y `typescript-eslint` en raíz, conectar Prettier (`.prettierrc` + `format:check`), corregir overrides en `pnpm-workspace.yaml` (`cross-spawn`, `minimatch`, `fast-uri`, `body-parser`).
- `S5`: `B2-05` & `B2-06` — Actualizar dependencias Ola 1 (parches y minors seguros) y verificar hoja de ruta Ola 2.
- `S6`: `B2-07` — Reparar 4 enlaces rotos, unificar estado de `SPEC-08`, actualizar `README.md` y `taskboard.md`, marcar `auditoria-integral-estado-actual.md` como histórico, actualizar `KNOWN_MAX_DECISION` en las 3 copias de `check-guardrails.mjs`.
- `S7`: Verificación integral (`pnpm guardrails`, `pnpm audit`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `node --test scripts/*.test.mjs`, `pnpm test`, y navegador nativo) + actualización de documentos de auditoría.

## Tasks

- [x] `T1` (`S1`, inline): Higiene de repositorio y ramas (`B2-01`) — commit: `046b5bc`
- [x] `T2` (`S2`, inline): Limpieza de código muerto y env fantasmas en `web` y `api` (`B2-02`) — commit: `436c9d3`
- [x] `T3` (`S3`, inline): Depuración de exports en `packages/shared` (`B2-03`) — commit: `0ab2add`
- [x] `T4` (`S4`, inline): Dependencias, Prettier y overrides `pnpm-workspace.yaml` (`B2-04`) — commit: `e1aa7e2`
- [x] `T5` (`S5`, inline): Actualización de dependencias Ola 1 (`B2-05`) — commit: `304ae0f`
- [x] `T6` (`S6`, inline): Reparación documental y guardrails (`B2-07`) — commit: pendiente de hash (cierre final)
- [x] `T7` (`S7`, inline + browser): Verificación completa, navegador nativo (`0aa7da7` en E2E Chrome 159) y cierre documental — commit: pendiente de hash (cierre final)

## Log

- `L1`: Solicitud del usuario: "Implementa en la totalidad el bloque 2 de la auditoria master. Después del desarrollo testea de todas las formas que veas convenientes incluyendo el testeo a través del navegador nativo. Utiliza todas las skills que veas necesarias para el desarrollo, recuerda modificar todos los documentos que lo necesiten. El desarrollo se va a hacer en la rama work/desarrollo, verifica que esté al día con master para después hacer el PR de forma optima."
