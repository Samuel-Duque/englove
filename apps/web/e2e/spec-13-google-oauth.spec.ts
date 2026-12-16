import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize } from './helpers/assertions';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

for (const [width, height] of [
  [1280, 800],
  [390, 844],
] as const) {
  test(`SPEC-13 RF-9: /login muestra botón «Iniciar sesión con Google» accesible >= 48px y sin violaciones axe a ${width}×${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const response = await page.goto('/login');
    expect(response?.status()).toBe(200);

    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).not.toContain('google.com');
    expect(csp).not.toContain('googleapis.com');
    expect(csp).not.toContain('gstatic.com');

    const googleButton = page.getByRole('button', { name: 'Iniciar sesión con Google' });
    await expect(googleButton).toBeVisible();
    await expect(googleButton).toHaveAttribute('data-testid', 'auth-google-login-button');
    await expectTouchTargetMinSize(googleButton, {
      label: `auth-google-login-button at ${width}x${height}`,
    });
    await expectNoHorizontalOverflow(page);

    await googleButton.focus();
    await expect(googleButton).toBeFocused();

    const axeResults = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(axeResults.violations).toEqual([]);
  });
}

test('SPEC-13 RF-9: ?oauthError= muestra alerta en español, limpia la URL conservando next válido y neutraliza códigos desconocidos', async ({
  page,
}) => {
  await page.goto('/login?oauthError=OAUTH_CANCELLED&next=%2Fprogreso');
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toHaveText(
    'Cancelaste el inicio de sesión con Google. Puedes intentarlo de nuevo o entrar con tu correo y contraseña.',
  );
  await expect(page).toHaveURL(/\/login\?next=%2Fprogreso$/);

  const axeWithError = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  expect(axeWithError.violations).toEqual([]);

  await page.goto('/login?oauthError=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&next=//evil.com');
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(
    'No pudimos completar el inicio de sesión con Google. Inténtalo de nuevo o entra con tu correo y contraseña.',
  );
  await expect(page).toHaveURL(/\/login$/);
});

test('SPEC-13 RF-9: pulsar el botón navega al inicio PKCE en API y reconcilia logout_pending antes de redirigir', async ({
  page,
  browser,
}) => {
  // 1) Con logout_pending y fallo de red en /logout, bloquea la navegación hacia Google
  await page.addInitScript(() => {
    window.localStorage.setItem('upward_english_logout_pending', '1');
  });
  await page.route('**/api/v1/auth/logout', (route) => route.abort());
  await page.goto('/login');

  await page.getByRole('button', { name: 'Iniciar sesión con Google' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'No se pudo confirmar el cierre de la sesión',
  );
  await expect(page).toHaveURL(/\/login$/);

  // 2) Sin logout_pending (contexto limpio), redirige al endpoint /api/v1/auth/google preservando next seguro
  const cleanContext = await browser.newContext();
  const cleanPage = await cleanContext.newPage();
  let capturedGoogleStartUrl = '';
  await cleanPage.route('**/api/v1/auth/google**', async (route) => {
    capturedGoogleStartUrl = route.request().url();
    await route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<html><body>OAuth Start Intercepted</body></html>',
    });
  });

  try {
    await cleanPage.goto('/login?next=%2Fjuegos');
    await cleanPage.getByRole('button', { name: 'Iniciar sesión con Google' }).click();
    await expect
      .poll(() => capturedGoogleStartUrl)
      .toContain('/api/v1/auth/google?next=%2Fjuegos');
  } finally {
    await cleanContext.close();
  }
});
