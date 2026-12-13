import { test, expect } from '@playwright/test';
import { fillAndSubmitLogin, mockUnauthenticatedRefresh } from './helpers/auth';
import { addSessionCookie } from './session';

test.describe('SPEC-01 & SPEC-02: Rutas Públicas y Flujos de Autenticación (ENG-145)', () => {
  test.beforeEach(async ({ page }) => {
    // Monitor uncaught exceptions and page errors
    page.on('pageerror', (err) => {
      // Ignore benign Next dev cache bypass logs
      if (!err.message.includes('cache-bypass')) {
        console.error('Unhandled pageerror in test:', err.message);
      }
    });
  });

  test('1. /login: Renderizado, validación de credenciales inválidas (401), bloqueo (423) y aprobación pendiente', async ({
    page,
    context,
  }) => {
    const unexpectedApi401s: string[] = [];
    page.on('response', (res) => {
      const url = res.url();
      if (
        res.status() === 401 &&
        (url.includes('/api/v1/feature-flags') || url.includes('/api/v1/auth/refresh'))
      ) {
        unexpectedApi401s.push(`${res.status()} ${url}`);
      }
    });

    // Mock silent refresh as 401 so login form displays
    await mockUnauthenticatedRefresh(page);

    // 1.1 Renderizado de login sin sesión previa: cero 401 en feature-flags o auth/refresh
    await page.goto('/login');
    await expect(page.getByTestId('auth-login-form')).toBeVisible();
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
    expect(unexpectedApi401s).toEqual([]);
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: '¿Olvidaste tu contraseña?' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Regístrate aquí' })).toBeVisible();

    // 1.2 Credenciales inválidas (401)
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 401,
        json: { code: 'AUTH_INVALID_CREDENTIALS', message: 'El correo o la contraseña no son correctos' },
      });
    });

    await fillAndSubmitLogin(page, {
      email: 'wrong@upwardenglish.local',
      password: 'WrongPass123',
    });
    await expect(page.getByTestId('auth-alert')).toContainText(
      'El correo o la contraseña no son correctos',
    );

    // 1.3 Cuenta bloqueada (423 AUTH_ACCOUNT_LOCKED tras 10 intentos fallidos)
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 423,
        json: { code: 'AUTH_ACCOUNT_LOCKED', message: 'Demasiados intentos. Intenta de nuevo en unos minutos' },
      });
    });

    await fillAndSubmitLogin(page, {
      email: 'wrong@upwardenglish.local',
      password: 'AttemptTenFail123',
    });
    await expect(page.getByTestId('auth-alert')).toContainText(
      'Demasiados intentos. Intenta de nuevo en unos minutos',
    );

    // 1.4 Cuenta en pending_approval
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 403,
        json: { code: 'ACCOUNT_PENDING_APPROVAL', message: 'Tu cuenta está pendiente de aprobación por tu profesora' },
      });
    });

    await fillAndSubmitLogin(page, {
      email: 'pending@upwardenglish.local',
      password: 'AttemptTenFail123',
    });
    await expect(page.getByTestId('auth-alert')).toContainText(
      'Tu cuenta está pendiente de aprobación por tu profesora',
    );

    // 1.5 Login exitoso redirige a /inicio
    await page.route('**/api/v1/auth/login', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'usr-1', email: 'valid@upwardenglish.local', name: 'Usuario Valido', role: 'teacher' },
          organizationId: 'org-1',
        },
      });
    });

    // Provide mock session responses for /inicio
    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'usr-1', email: 'valid@upwardenglish.local', name: 'Usuario Valido', role: 'teacher' },
          organizationId: 'org-1',
        },
      });
    });
    await page.route('**/api/v1/dashboard/reminders', async (route) => {
      await route.fulfill({
        status: 200,
        json: { pendingRegistrations: 0, overdueReviews: 0, ungradedReminderDays: 3 },
      });
    });

    await addSessionCookie(context, 'token-valid');

    await fillAndSubmitLogin(page, {
      email: 'valid@upwardenglish.local',
      password: 'ValidPass123',
    });
    await expect(page).toHaveURL(/\/inicio/);
  });

  test('2. /registro: Auto-registro de estudiante con validación de política de contraseña y sin enumeración', async ({
    page,
  }) => {
    await page.goto('/registro');
    await expect(page.getByRole('heading', { level: 1, name: 'Crea tu cuenta' })).toBeVisible();
    await expect(page.getByTestId('auth-signup-form')).toBeVisible();

    // 2.1 Validación client-side de política de contraseña (8–16 caracteres, sin espacios)
    await page.getByLabel('Nombre completo del alumno').fill('Sofía Gómez');
    await page.getByLabel('Correo electrónico').fill('sofia@upwardenglish.local');
    await page.getByLabel('Fecha de nacimiento').fill('2016-05-15');
    await page.getByLabel('Contraseña', { exact: true }).fill('short');
    await page.getByRole('checkbox', { name: /Acepto los términos y condiciones/ }).check();
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(page.getByTestId('auth-alert')).toContainText(
      'Usa entre 8 y 16 caracteres, sin espacios',
    );

    // Contraseña con espacios rechazada
    await page.getByLabel('Contraseña', { exact: true }).fill('pass with space');
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();
    await expect(page.getByTestId('auth-alert')).toContainText(
      'Usa entre 8 y 16 caracteres, sin espacios',
    );

    // 2.2 Envío exitoso sin enumeración de correos
    await page.route('**/api/v1/auth/signup', async (route) => {
      await route.fulfill({
        status: 201,
        json: {
          message: 'Recibimos tu solicitud. Revisa tu correo.',
        },
      });
    });

    await page.getByLabel('Contraseña', { exact: true }).fill('SecurePass123');
    await page.getByLabel('Nombre del acudiente').fill('Padre de Sofía');
    await page.getByLabel('Teléfono o correo').fill('padre@correo.com');
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();

    // Mensaje uniforme de confirmación
    await expect(
      page.getByRole('heading', { level: 1, name: 'Solicitud de registro enviada' }),
    ).toBeVisible();
    await expect(page.getByTestId('auth-signup-success')).toContainText(
      'Recibimos tu solicitud. Revisa tu correo.',
    );
    await expect(page.getByRole('link', { name: 'Ir al inicio de sesión' })).toBeVisible();
  });

  test('3. /recuperar-contrasena: Flujo de recuperación sin enumeración de correos', async ({ page }) => {
    await page.goto('/recuperar-contrasena');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recuperar contraseña' }),
    ).toBeVisible();
    await expect(page.getByTestId('auth-forgot-form')).toBeVisible();

    await page.route('**/api/v1/auth/forgot-password', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          message: 'Si el correo tiene una cuenta, recibirás un enlace para restablecer tu contraseña.',
        },
      });
    });

    await page.getByLabel('Correo electrónico').fill('alguien@upwardenglish.local');
    await page.getByRole('button', { name: 'Enviar enlace' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Revisa tu correo' })).toBeVisible();
    await expect(page.getByTestId('auth-forgot-success')).toContainText(
      'Si el correo tiene una cuenta, recibirás un enlace para restablecer tu contraseña.',
    );
    await expect(page.getByRole('link', { name: 'Volver a iniciar sesión' })).toBeVisible();
  });

  test('4. /restablecer/[token]: Restablecimiento con token, manejo de token inválido y éxito', async ({ page }) => {
    // 4.1 Token inválido o expirado
    await page.route('**/api/v1/auth/reset-password', async (route) => {
      await route.fulfill({
        status: 400,
        json: {
          code: 'PASSWORD_RESET_INVALID',
          message: 'El enlace no es válido o ya venció. Solicita uno nuevo',
        },
      });
    });

    await page.goto('/restablecer/token-expirado-123');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Crear nueva contraseña' }),
    ).toBeVisible();
    await expect(page.getByTestId('auth-reset-form')).toBeVisible();

    await page.getByLabel('Nueva contraseña').fill('NewPass1234');
    await page.getByLabel('Confirmar contraseña').fill('NewPass1234');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();

    await expect(page.getByTestId('auth-alert')).toContainText(
      'El enlace no es válido o ya venció. Solicita uno nuevo',
    );
    await expect(page.getByTestId('auth-reset-invalid-action')).toBeVisible();

    // 4.2 Restablecimiento exitoso con token válido
    await page.route('**/api/v1/auth/reset-password', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          message: 'Contraseña actualizada. Inicia sesión.',
        },
      });
    });

    await page.goto('/restablecer/token-valido-456');
    await page.getByLabel('Nueva contraseña').fill('FreshPass890');
    await page.getByLabel('Confirmar contraseña').fill('FreshPass890');
    await page.getByRole('button', { name: 'Guardar contraseña' }).click();

    await expect(
      page.getByRole('heading', { level: 1, name: 'Contraseña actualizada' }),
    ).toBeVisible();
    await expect(page.getByTestId('auth-reset-success')).toContainText(
      'Contraseña actualizada. Inicia sesión.',
    );
    await expect(page.getByRole('link', { name: 'Iniciar sesión', exact: true })).toBeVisible();
  });

  test('5. /recuperar: Redirección transparente a /recuperar-contrasena', async ({ page }) => {
    await page.goto('/recuperar');
    await expect(page).toHaveURL(/\/recuperar-contrasena/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Recuperar contraseña' }),
    ).toBeVisible();
  });
});
