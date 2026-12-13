# Guía de pruebas E2E (`apps/web/e2e`)

## Ejecución

En local, Chromium se abre **visible (headed)** por defecto para facilitar la inspección visual, y arranca con `--force-device-scale-factor=1` para evitar variaciones de redondeo subpíxel en pantallas con escalado DPI (p. ej. 125 % en Windows).

```powershell
# Suite mocked-ci con Chromium visible (por defecto en local)
pnpm --filter @upward-english/web exec playwright test --project=mocked-ci

# Un archivo específico
pnpm --filter @upward-english/web exec playwright test landing-page.spec.ts --project=mocked-ci

# Modo headless en local (PowerShell)
$env:HEADLESS='1'; pnpm --filter @upward-english/web exec playwright test --project=mocked-ci

# Modo interactivo / UI de Playwright o cámara lenta
pnpm --filter @upward-english/web exec playwright test --project=mocked-ci --ui
$env:SLOWMO='250'; pnpm --filter @upward-english/web exec playwright test --project=mocked-ci
```

Proyectos configurados en `apps/web/playwright.config.ts`:
- `mocked-ci`: specs con API simulada mediante `page.route()` (sin backend real).
- `fullstack`: specs `*-local.spec.ts` contra API y BD locales.
- `staging`: specs `staging-*.spec.ts` contra entorno staging.

## Jerarquía de localizadores

Prioriza localizadores accesibles y contratos explícitos antes que selectores CSS o posiciones en el DOM:

1. `page.getByRole(...)` para enlaces, botones, encabezados, radios, pestañas y regiones.
2. `page.getByLabel(...)` o `page.getByPlaceholder(...)` para campos de formulario asociados a `<label>`.
3. `page.getByText(...)` para mensajes, badges o estados visibles únicos.
4. `page.getByTestId(...)` cuando varios elementos comparten texto/rol, hay tarjetas dinámicas o el componente no tiene un nombre accesible único.

Reglas estrictas:
- Prohibido `page.waitForTimeout(...)`: usa aserciones web-first (`expect(locator).toBeVisible()`, `waitForResponse`, etc.).
- Prohibido acciones legadas `page.click(...)`, `page.fill(...)`, `page.type(...)`, `page.check(...)`, `page.selectOption(...)`.
- Prohibido `.locator('[data-testid=...]')`: usa `getByTestId(...)`.

## Convención de `data-testid`

Usa `kebab-case` con prefijo del dominio o componente:
- `landing-*`: cabecera pública y secciones de aterrizaje.
- `auth-*`: formularios de login, registro, recuperación y restablecimiento.
- `teacher-*`, `stats-*`: panel docente, revisión de entregas, contenido extra y estadísticas.
- `student-*`, `speaking-*`, `game-*`: portal del alumno, grabadora/speaking y los 5 microjuegos.

## Helpers compartidos

- `e2e/helpers/assertions.ts`: `expectNoHorizontalOverflow`, `expectTouchTargetMinSize`, `expectAllVisibleTouchTargetsMinSize`, `expectVisibleFocusRing`.
- `e2e/helpers/auth.ts`: `makeUnsignedJwtCookie`, `addMockSessionCookies`, `mockUnauthenticatedRefresh`, `fillAndSubmitLogin`.

## Verificación automática (quality gate)

Antes de cerrar cambios en `apps/web/e2e/`, ejecuta desde la raíz:

```powershell
pnpm check:e2e-quality
```
