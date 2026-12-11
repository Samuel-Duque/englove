# Bloque 2 — Limpieza y dependencias

**Estado al 10 de diciembre de 2026.** La limpieza y la primera ola de actualizaciones están implementadas en `work/desarrollo`. La segunda ola sigue como propuesta. La [auditoría principal](./README.md) recoge la verificación de integración pendiente.

## Cambios aplicados

| Tarea | Resultado | Commit |
| --- | --- | --- |
| B2-01 | Se retiraron propuestas de diseño, configuraciones y archivos residuales. | `046b5bc` |
| B2-02 | Se consolidaron las etiquetas de actividad y se retiraron utilidades, estilos y variables sin uso. | `436c9d3` |
| B2-03 | Se redujeron las exportaciones de `packages/shared` y se conservaron los contratos usados en pruebas. | `0ab2add` |
| B2-04 | Se retiraron dependencias sin uso, se conectó Prettier y se corrigieron los overrides de pnpm. | `e1aa7e2` |
| B2-05 | Se aplicaron parches y versiones menores. Se ajustó la prueba del contorno de foco en Chromium. | `304ae0f`, `0aa7da7` |
| B2-07 | Se alinearon SPEC-08, las referencias de documentación y el verificador de reglas con la decisión 148. | `b2a5f6b` |

El 10 de diciembre se comprobó que `work/desarrollo` contenía 21 commits posteriores a `master`. Ambas ramas locales se conservaron. Para futuras limpiezas, comprobar la integración y los commits exclusivos en la fecha de ejecución.

## `B2-06` — Hoja de ruta de actualizaciones Major — Ola 2 (1 PR independiente por grupo)

1. **Grupo A — ESLint `9 -> 10` (`9.39.5 -> 10.16.0`):**
   - Elimina el conflicto actual con `@eslint/js@^10.0.1`.
   - Migrar [tooling/eslint/index.js](../../tooling/eslint/index.js#L1-L19) de `tseslint.config(...)` a `defineConfig(...)`, subir `@typescript-eslint/no-explicit-any` de `'warn'` a `'error'` (`G-C12`) y añadir plugins `eslint-plugin-react-hooks` y `eslint-plugin-jsx-a11y` en `apps/web`.
2. **Grupo B — NestJS `11 -> 12` (`@nestjs/{core,common,platform-express,swagger,config}`):**
   - Hoy conviven `@nestjs/cli`, `jwt` y `schedule` en v12 con core en v11, y el lockfile duplica `express@5.2.1` + `express@5.3.0`. Subir todo a v12 unifica Express y Swagger.
3. **Grupo C — Logging y Correo (`pino 9 -> 10`, `pino-http 10 -> 11`, `nestjs-pino 4 -> 5`, `resend 4 -> 6`):**
   - Validar redacción de PII en [app.module.ts](../../apps/api/src/app.module.ts#L31-L76) y firma de envío en `MailService`.
4. **Grupo D — Testing y Bundling (`vitest 4 -> 5`, `tsup 8 -> 9`, `@atlaskit/pragmatic-drag-and-drop 1 -> 4`):**
   - En `@atlaskit/pragmatic-drag-and-drop` validar los 2 juegos afectados (`DragDropGame.tsx` y `OrderWordsGame.tsx`) en navegador táctil.
5. **Grupo E — TypeScript `5.9.3 -> 7.0.2` (último paso):**
   - Corregir primero `"moduleResolution": "node"` (Node10 obsoleto) en [tooling/tsconfig/nestjs.json](../../tooling/tsconfig/nestjs.json#L6) y validar `emitDecoratorMetadata` con NestJS antes de migrar.
6. **Exclusiones explícitas:** **NO** actualizar `prisma` a `8.1.0-dev.12` (prerelease) ni `@types/node` a `26.x` (mantener alineado con Node 24 LTS).

## Verificación del bloque (Checklist DoD — Ejecutada en `work/desarrollo`)

- [x] `pnpm audit --prod --audit-level=moderate` y `pnpm audit` → **`0` vulnerabilidades** (`No known vulnerabilities found`, incluyendo `minimatch`).
- [x] `pnpm guardrails --self-check` → `37/37` reglas sincronizadas (`KNOWN_MAX_DECISION = 148`, alineado con Decisión `148` en `CONTEXT.md`); `pnpm guardrails` → `0` errores (`425` archivos, `24` avisos justificados, `75` supresiones); `check-spec.mjs` → `11/11` specs válidas (`0` errores, `0` avisos).
- [x] `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm check:no-db-push` y `node --test scripts/*.test.mjs` (`14/14`) → `100 %` en verde.
- [x] `pnpm test` tras Ola 1 → `shared` (`71/71`), `web` (`306/306`) y pruebas unitarias de `api` (`445/445` en `38` suites) en verde; `10` suites PostgreSQL/MinIO (`71` tests) omitidas en host local por Docker Desktop inactivo (mismo comportamiento que línea base; pendiente corrida con Docker activo en CI/runner).
- [x] `mocked-ci` (`168/174` + `9/9` en `auth-pages-design.spec.ts` tras ajuste de orden CSS `outline` en Chrome 159) y navegador nativo (`dev:vinext` en `localhost:3000` y `wrangler dev` en `127.0.0.1:8787` con `/sw.js` real de Serwist ~`43,7 KB` sin `DEV_SW_FALLBACK`) → en verde.
- [x] `git status --short` sin archivos residuales ni rutas absolutas locales en documentación.

### Notas de cierre del Bloque 2
- **`B2-02 §4` (`POST /api/v1/attempts/:id/grant-retry`):** se conserva intacto por estar especificado en `SPEC-07` (RF-7) y cubierto por `reviews.spec.ts` y `e2e-review-and-feedback-flow.spec.ts`; queda a criterio del líder decidir en una etapa futura si se expone un botón dedicado post-calificación en UI (actualmente cubierto vía `allowRetry: true` al enviar la revisión).
- **`B2-04 §3` (Prettier):** conectados `.prettierrc` (`@upward-english/prettier-config`), `.prettierignore` y scripts `format`/`format:check` en raíz; no se aplicó reformateo masivo del código histórico ni bloqueo en CI para mantener los PRs limpios.
- **`B2-06` (Ola 2):** permanece como hoja de ruta de PRs independientes por grupo de majors (ESLint 10, NestJS 12, Pino 10/Resend 6, Vitest 5/tsup 9/Pragmatic DnD 4 y TS 7; excluyendo Prisma 8 prerelease y `@types/node` 26).
