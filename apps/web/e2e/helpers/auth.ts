import type { BrowserContext, Page } from '@playwright/test';
import { sessionCookieName } from '../session';

export interface MockUserSession {
  user: {
    id: string;
    email: string;
    name: string;
    role: 'teacher' | 'student';
  };
  organizationId: string;
  student?: {
    id: string;
    level: string;
    ageSegment: 'kids' | 'teens';
    canSwitchInterface: boolean;
  };
}

/**
 * Construye un JWT sin firma con rol y expiración futura para cookies de prueba en middleware/proxy.
 */
export function makeUnsignedJwtCookie(role: 'teacher' | 'student'): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url');
  return `${header}.${payload}.sig`;
}

/**
 * Inyecta cookies de sesión simuladas (`access_token` y opcionalmente `session_hint`).
 */
export async function addMockSessionCookies(
  context: BrowserContext,
  role: 'teacher' | 'student',
  options?: { token?: string; includeHint?: boolean },
): Promise<void> {
  const cookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    httpOnly?: boolean;
  }> = [
    {
      name: sessionCookieName('access_token'),
      value: options?.token ?? makeUnsignedJwtCookie(role),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
    },
  ];

  if (options?.includeHint !== false) {
    cookies.push({
      name: sessionCookieName('session_hint'),
      value: '1',
      domain: 'localhost',
      path: '/',
    });
  }

  await context.addCookies(cookies);
}

/**
 * Simula que no existe sesión previa al consultar `/api/v1/auth/refresh`.
 */
export async function mockUnauthenticatedRefresh(page: Page): Promise<void> {
  await page.route('**/api/v1/auth/refresh', async (route) => {
    await route.fulfill({ status: 401, json: { code: 'AUTH_UNAUTHORIZED' } });
  });
}

/**
 * Rellena el formulario de inicio de sesión usando etiquetas accesibles y lo envía.
 */
export async function fillAndSubmitLogin(
  page: Page,
  credentials: { email: string; password: string },
): Promise<void> {
  await page.getByLabel('Correo electrónico').fill(credentials.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(credentials.password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}
