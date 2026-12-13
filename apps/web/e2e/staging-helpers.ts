import { setTimeout as delay } from 'node:timers/promises';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import {
  GroupListResponseSchema,
  StudentListResponseSchema,
} from '@upward-english/shared';

function isHealthOk(payload: unknown): boolean {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    Reflect.get(payload, 'status') === 'ok'
  );
}

export interface StagingCredentials {
  email: string;
  password: string;
}

export interface StagingConfig {
  webOrigin: string;
  apiOrigin: string;
  teacher: StagingCredentials;
  student: StagingCredentials;
}

export interface StudentActiveGroup {
  studentId: string;
  studentName: string;
  groupId: string;
  groupName: string;
}

function validateTargetOrigin(rawValue: string, envName: string, allowLocal: boolean): string {
  let parsed: URL;
  try {
    parsed = new URL(rawValue.trim());
  } catch {
    throw new Error(`${envName} debe ser una URL válida.`);
  }
  const isLocalhost = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
  const allowedProtocol =
    parsed.protocol === 'https:' || (allowLocal && isLocalhost && parsed.protocol === 'http:');
  if (!allowedProtocol || parsed.username || parsed.password) {
    throw new Error(
      `${envName} debe ser un origen HTTPS sin credenciales${allowLocal ? ' (o localhost HTTP en modo local)' : ''}.`,
    );
  }
  return parsed.origin;
}

/**
 * Lee y valida desde variables de entorno la configuración requerida para ENG-130.
 */
export function resolveStagingConfig(): StagingConfig {
  const requiredKeys = [
    'PLAYWRIGHT_TEST_BASE_URL',
    'NEXT_PUBLIC_API_URL',
    'STAGING_E2E_TEACHER_EMAIL',
    'STAGING_E2E_TEACHER_PASSWORD',
    'STAGING_E2E_STUDENT_EMAIL',
    'STAGING_E2E_STUDENT_PASSWORD',
  ] as const;

  const missingKeys = requiredKeys.filter((key) => !process.env[key]?.trim());
  if (missingKeys.length > 0) {
    throw new Error(
      `Faltan variables de entorno requeridas para la suite de staging: ${missingKeys.join(', ')}`,
    );
  }

  const allowLocal = process.env.STAGING_ALLOW_LOCAL === '1';
  const webOrigin = validateTargetOrigin(
    process.env.PLAYWRIGHT_TEST_BASE_URL ?? '',
    'PLAYWRIGHT_TEST_BASE_URL',
    allowLocal,
  );
  const apiOrigin = validateTargetOrigin(
    process.env.NEXT_PUBLIC_API_URL ?? '',
    'NEXT_PUBLIC_API_URL',
    allowLocal,
  );

  return {
    webOrigin,
    apiOrigin,
    teacher: {
      email: (process.env.STAGING_E2E_TEACHER_EMAIL ?? '').trim(),
      password: process.env.STAGING_E2E_TEACHER_PASSWORD ?? '',
    },
    student: {
      email: (process.env.STAGING_E2E_STUDENT_EMAIL ?? '').trim(),
      password: process.env.STAGING_E2E_STUDENT_PASSWORD ?? '',
    },
  };
}

/**
 * Espera a que GET /health en staging responda HTTP 200 (absorbe cold starts de Render Free).
 */
export async function waitForStagingHealth(
  request: APIRequestContext,
  apiOrigin: string,
  timeoutMs = 90_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastReason = 'sin respuesta';

  while (Date.now() < deadline) {
    try {
      const response = await request.get(`${apiOrigin}/health`, { timeout: 25_000 });
      if (response.status() === 200) {
        const body: unknown = await response.json();
        if (isHealthOk(body)) {
          return;
        }
        lastReason = 'cuerpo de /health inesperado';
      } else {
        lastReason = `HTTP ${response.status()}`;
      }
    } catch (error: unknown) {
      lastReason = error instanceof Error ? error.message : 'error de red';
    }
    await delay(3_000);
  }

  throw new Error(`La API de staging no respondió saludable a tiempo (${lastReason}).`);
}

/**
 * Autentica un usuario a través del formulario real de /login validando CORS, cookies y proxy.ts.
 */
export async function signInViaLoginUi(
  page: Page,
  credentials: StagingCredentials,
  expectedOrigin: string,
): Promise<void> {
  await page.goto('/login');
  const emailInput = page.getByLabel('Correo electrónico');
  await expect(emailInput).toBeVisible({ timeout: 30_000 });
  await emailInput.fill(credentials.email);
  await page.getByLabel('Contraseña', { exact: true }).fill(credentials.password);

  const loginResponsePromise = page.waitForResponse((res) => {
    const url = new URL(res.url());
    return url.pathname === '/api/v1/auth/login' && res.request().method() === 'POST';
  });

  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const loginResponse = await loginResponsePromise;
  expect(loginResponse.status(), `Login falló con HTTP ${loginResponse.status()}`).toBe(200);

  await expect(page).toHaveURL(/\/inicio$/, { timeout: 30_000 });
  const currentUrl = new URL(page.url());
  expect(currentUrl.origin).toBe(expectedOrigin);
}

function formatBogotaInput(utcMs: number): string {
  // America/Bogota opera de forma fija en UTC-5 sin cambio de horario.
  const bogota = new Date(utcMs - 5 * 60 * 60 * 1000);
  const year = bogota.getUTCFullYear();
  const month = String(bogota.getUTCMonth() + 1).padStart(2, '0');
  const day = String(bogota.getUTCDate()).padStart(2, '0');
  const hours = String(bogota.getUTCHours()).padStart(2, '0');
  const minutes = String(bogota.getUTCMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/**
 * Calcula una ventana abierta de asignación en hora Colombia (opensAt: -30 min, dueAt: +7 días).
 */
export function computeOpenBogotaWindow(): { opensAt: string; dueAt: string } {
  const nowMs = Date.now();
  return {
    opensAt: formatBogotaInput(nowMs - 30 * 60 * 1000),
    dueAt: formatBogotaInput(nowMs + 7 * 24 * 60 * 60 * 1000),
  };
}

/**
 * Resuelve desde el panel docente el estudiante de prueba aprobado y su grupo activo.
 */
export async function resolveStudentActiveGroup(
  teacherPage: Page,
  apiOrigin: string,
  studentEmail: string,
): Promise<StudentActiveGroup> {
  const normalizedEmail = studentEmail.trim().toLowerCase();
  const pageSize = 100;
  let offset = 0;
  let total = Infinity;
  let matchedStudent: {
    id: string;
    name: string;
    approvalStatus?: string;
    groupId?: string | null;
  } | null = null;

  while (offset < total) {
    const response = await teacherPage.request.get(
      `${apiOrigin}/api/v1/students?limit=${pageSize}&offset=${offset}`,
    );
    expect(
      response.status(),
      `No se pudo listar estudiantes (HTTP ${response.status()})`,
    ).toBe(200);
    const parsed = StudentListResponseSchema.parse(await response.json());
    total = parsed.total;

    const candidate = parsed.items.find(
      (item) => (item.email ?? '').trim().toLowerCase() === normalizedEmail,
    );
    if (candidate) {
      matchedStudent = candidate;
      break;
    }

    if (parsed.items.length === 0) break;
    offset += parsed.items.length;
  }

  if (!matchedStudent) {
    throw new Error(
      'No se encontró la cuenta de estudiante de prueba en la organización de la profesora.',
    );
  }
  if (matchedStudent.approvalStatus !== 'approved') {
    throw new Error('La cuenta de estudiante de prueba debe estar en estado approved.');
  }
  if (!matchedStudent.groupId) {
    throw new Error('La cuenta de estudiante de prueba no pertenece a ningún grupo activo.');
  }

  let groupOffset = 0;
  let groupTotal = Infinity;
  while (groupOffset < groupTotal) {
    const groupRes = await teacherPage.request.get(
      `${apiOrigin}/api/v1/groups?archived=false&limit=${pageSize}&offset=${groupOffset}`,
    );
    expect(
      groupRes.status(),
      `No se pudo listar grupos activos (HTTP ${groupRes.status()})`,
    ).toBe(200);
    const parsedGroups = GroupListResponseSchema.parse(await groupRes.json());
    groupTotal = parsedGroups.total;

    const activeGroup = parsedGroups.items.find((g) => g.id === matchedStudent.groupId);
    if (activeGroup) {
      return {
        studentId: matchedStudent.id,
        studentName: matchedStudent.name,
        groupId: activeGroup.id,
        groupName: activeGroup.name,
      };
    }

    if (parsedGroups.items.length === 0) break;
    groupOffset += parsedGroups.items.length;
  }

  throw new Error('El grupo asignado al estudiante de prueba no existe o está archivado.');
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
