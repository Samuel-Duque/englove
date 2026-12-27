import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const GROUP_ID = '33333333-3333-4333-8333-333333333333';

test.describe('SPEC-25 RF-9: Resúmenes semanales a acudientes E2E + WCAG 2.2 AA', () => {
  test('Docente configura interruptor global y tope diario en /inicio (1280px y 800px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec25', baseURL);
    let flagState = { enabled: false, dailyCap: 50 };

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec25',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/dashboard\/reminders$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          pendingRegistrations: 0,
          overdueReviews: 0,
          ungradedReminderDays: 3,
        }),
      }),
    );

    await page.route(/\/api\/v1\/groups\?/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/feature-flags\/guardian_summaries$/, async (route) => {
      const body = route.request().postDataJSON() as { enabled: boolean; dailyCap: number };
      flagState = { enabled: body.enabled, dailyCap: body.dailyCap };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          flags: {
            games: true,
            extra_content: false,
            announcements: true,
            guardian_summaries: flagState.enabled,
          },
          config: {
            passing_score: 3.0,
            retention_days: 30,
            pending_upload_ttl_days: 7,
            ungraded_reminder_days: 3,
            weekly_goal_actions: 2,
            guardian_summary_daily_cap: flagState.dailyCap,
          },
        }),
      });
    });

    await page.route(/\/api\/v1\/feature-flags$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          flags: {
            games: true,
            extra_content: false,
            announcements: true,
            guardian_summaries: flagState.enabled,
          },
          config: {
            passing_score: 3.0,
            retention_days: 30,
            pending_upload_ttl_days: 7,
            ungraded_reminder_days: 3,
            weekly_goal_actions: 2,
            guardian_summary_daily_cap: flagState.dailyCap,
          },
        }),
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/inicio');

    const card = page.getByTestId('teacher-guardian-summaries-card');
    await expect(card).toBeVisible();
    await expectAccessible(page);

    await page.getByTestId('teacher-guardian-summaries-toggle').click();
    await page.getByTestId('teacher-guardian-summaries-cap-select').selectOption('40');
    await page.getByTestId('teacher-guardian-summaries-save').click();

    await expect(page.getByText('Resúmenes semanales activados (tope de 40 correos al día).')).toBeVisible();
    await expect(page.getByTestId('teacher-guardian-summaries-toggle')).toHaveAttribute('aria-pressed', 'true');

    await page.setViewportSize({ width: 800, height: 1280 });
    await expectAccessible(page);
  });

  test('Docente gestiona correo y reactiva baja del acudiente en /alumnos/[id] (1280px y 360px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec25', baseURL);

    let studentState = {
      id: STUDENT_ID,
      userId: 'usr-spec25',
      name: 'Sofía Morales',
      email: 'sofia@upwardenglish.local',
      birthDate: '2017-05-15',
      level: 'A1',
      ageSegment: 'kids',
      canSwitchInterface: false,
      approvalStatus: 'approved',
      guardianName: 'Laura Morales',
      guardianContact: '+57 300 0000000',
      guardianEmail: 'laura@ejemplo.com',
      guardianSummaryEnabled: false,
      guardianSummaryUnsubscribedAt: '2026-12-20T17:00:00.000Z' as string | null,
      groupId: GROUP_ID,
      lockedUntil: null as string | null,
    };

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec25',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/feature-flags$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          flags: { games: true, extra_content: false, announcements: true, guardian_summaries: false },
          config: { passing_score: 3.0, retention_days: 30, pending_upload_ttl_days: 7, ungraded_reminder_days: 3, weekly_goal_actions: 2, guardian_summary_daily_cap: 50 },
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/students/${STUDENT_ID}/memberships`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/groups\?/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(new RegExp(`/api/v1/students/${STUDENT_ID}$`), async (route) => {
      if (route.request().method() === 'PATCH') {
        const patchBody = route.request().postDataJSON() as {
          guardianEmail?: string | null;
          guardianSummaryEnabled?: boolean;
          confirmResubscribe?: boolean;
        };
        if (patchBody.confirmResubscribe) {
          studentState = {
            ...studentState,
            guardianEmail: patchBody.guardianEmail ?? studentState.guardianEmail,
            guardianSummaryEnabled: Boolean(patchBody.guardianSummaryEnabled),
            guardianSummaryUnsubscribedAt: null,
          };
        }
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(studentState),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/alumnos/${STUDENT_ID}`);

    await expect(page.getByTestId('teacher-student-guardian-summary-status')).toContainText('Dado de baja por acudiente');
    await expectAccessible(page);

    await page.getByRole('button', { name: 'Editar datos' }).click();
    await page.getByTestId('teacher-student-guardian-summary-toggle').check();
    await page.getByRole('button', { name: 'Guardar' }).click();

    await expect(page.getByTestId('teacher-student-resubscribe-confirm')).toBeVisible();
    await page.getByTestId('teacher-student-resubscribe-confirm').click();
    await expect(page.getByTestId('teacher-student-guardian-summary-status')).toContainText('Activado');

    await page.setViewportSize({ width: 360, height: 800 });
    await expectAccessible(page);
  });

  test('Página pública /baja-resumen funciona sin sesión y con sesión activa de alumno (360/800/1280)', async ({
    page,
    context,
    baseURL,
  }) => {
    let callCount = 0;
    await page.route(/\/api\/v1\/public\/weekly-summaries\/unsubscribe$/, async (route) => {
      callCount++;
      if (callCount === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error' }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          unsubscribed: true,
          message: 'Si este correo estaba suscrito, ya no recibirás resúmenes semanales de Upward English.',
        }),
      });
    });

    // Without session
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/baja-resumen?token=validpayloadpart.validsignaturepart');
    await expect(page.getByTestId('public-unsubscribe-card')).toBeVisible();
    await expectAccessible(page);

    // Network error -> retry -> success
    await page.getByTestId('public-unsubscribe-confirm').click();
    await expect(page.getByTestId('public-unsubscribe-retry')).toBeVisible();
    await page.getByTestId('public-unsubscribe-retry').click();
    await expect(page.getByTestId('public-unsubscribe-success')).toBeVisible();

    await page.setViewportSize({ width: 800, height: 1280 });
    await expectAccessible(page);

    // With active student session cookie on shared device -> stays on /baja-resumen
    await addSessionCookie(context, 'mock-student-spec25', baseURL);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/baja-resumen');
    await expect(page.getByTestId('public-unsubscribe-error')).toBeVisible();
    await expectAccessible(page);
  });
});
