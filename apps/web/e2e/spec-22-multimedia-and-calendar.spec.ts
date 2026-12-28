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

const GROUP_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GROUP_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACT_1_ID = '11111111-1111-4111-8111-111111111111';
const ASSIGN_1_ID = '22222222-2222-4222-8222-222222222222';
const ATTEMPT_ID = '33333333-3333-4333-8333-333333333333';
const AUDIO_ID = '44444444-4444-4444-8444-444444444444';

test.describe('SPEC-22 RF-10: Apoyo multimedia y calendario de entregas', () => {
  test('Profesora alterna Lista/Calendario y clona lote en /asignaciones con axe limpio (1280px y 800px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    let clonePayload: unknown = null;
    // Fecha determinista en la semana siguiente (hora Bogotá) para que el paso "semana siguiente" siempre muestre el evento
    const bogotaToday = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
    const [bYear, bMonth, bDay] = bogotaToday.split('-').map(Number);
    const todayUtc = new Date(Date.UTC(bYear, bMonth - 1, bDay, 17, 0, 0));
    const offsetFromMonday = (todayUtc.getUTCDay() + 6) % 7;
    const futureOpen = new Date(todayUtc.getTime() + (7 - offsetFromMonday + 2) * 24 * 60 * 60 * 1000).toISOString();
    const futureDue = new Date(todayUtc.getTime() + (7 - offsetFromMonday + 4) * 24 * 60 * 60 * 1000).toISOString();

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec22',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
            organizationId: 'org-spec22',
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/units/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/groups/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            { id: GROUP_A_ID, name: 'Kids A1-A', level: 'A1', activeStudentCount: 8, archivedAt: null },
            { id: GROUP_B_ID, name: 'Kids A1-B', level: 'A1', activeStudentCount: 6, archivedAt: null },
          ],
          total: 2,
        }),
      }),
    );

    await page.route(/\/api\/v1\/assignments\/clone-batch$/, async (route) => {
      clonePayload = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          count: 1,
          items: [
            {
              id: '55555555-5555-4555-8555-555555555555',
              activity: {
                id: ACT_1_ID,
                title: 'Listening Story',
                type: 'fill_blank',
                level: 'A1',
                version: 1,
                status: 'published',
                unit: null,
              },
              group: { id: GROUP_B_ID, name: 'Kids A1-B', archivedAt: null },
              opensAt: futureOpen,
              dueAt: futureDue,
              cancelledAt: null,
              historicalStudentCount: null,
              obligatedStudentCount: 6,
              availability: 'scheduled',
            },
          ],
        }),
      });
    });

    await page.route(/\/api\/v1\/assignments(\?.*)?$/, (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('groupId') === GROUP_B_ID) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [], total: 0 }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: ASSIGN_1_ID,
              activity: {
                id: ACT_1_ID,
                title: 'Listening Story',
                type: 'fill_blank',
                level: 'A1',
                version: 1,
                status: 'published',
                unit: null,
              },
              group: { id: GROUP_A_ID, name: 'Kids A1-A', archivedAt: null },
              opensAt: futureOpen,
              dueAt: futureDue,
              cancelledAt: null,
              historicalStudentCount: null,
              obligatedStudentCount: 8,
              availability: 'scheduled',
            },
          ],
          total: 1,
        }),
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/asignaciones');

    await expect(page.getByTestId('teacher-assignments-view-list')).toHaveAttribute('aria-selected', 'true');
    await page.getByTestId('teacher-assignments-view-calendar').click();
    await expect(page.getByTestId('teacher-calendar-grid')).toBeVisible();
    await expectAccessible(page);

    await page.getByTestId('teacher-calendar-mode-week').click();
    await page.getByTestId('teacher-calendar-next').click();
    await expect(page.getByTestId('teacher-calendar-event').first()).toBeVisible();

    await page.setViewportSize({ width: 800, height: 900 });
    await expectAccessible(page);

    await page.getByTestId('teacher-clone-batch-trigger').click();
    await expect(page.getByTestId('teacher-clone-batch-modal')).toBeVisible();
    await page.getByLabel('Grupo origen').selectOption(GROUP_A_ID);
    await page.getByTestId('teacher-clone-batch-target-group').selectOption(GROUP_B_ID);
    await page.getByRole('checkbox', { name: /Listening Story/i }).check();
    await expect(page.getByTestId('teacher-clone-batch-preview')).toBeVisible();
    await page.getByTestId('teacher-clone-batch-submit').click();

    await expect(page.getByTestId('teacher-clone-batch-modal')).toBeHidden();
    expect(clonePayload).toBeTruthy();
  });

  test('Alumno Kids ve bloque Esta semana en /inicio y ActivityAudioPlayer accesible en 360px', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-student-token', baseURL);

    const soonDue = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const opened = new Date(Date.now() - 3600_000).toISOString();

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'stu-spec22',
            email: 'kid@upwardenglish.local',
            name: 'Sofía',
            role: 'student',
            organizationId: 'org-spec22',
            studentId: 'student-spec22',
            ageSegment: 'kids',
            level: 'A1',
            canSwitchInterface: false,
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/feature-flags/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ flags: { games: true, extra_content: false, announcements: true } }),
      }),
    );

    await page.route(/\/api\/v1\/me\/announcements/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], unreadCount: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/me\/progress/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          streak: { weeks: 2, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0 },
          weeklyGoal: { targetActions: 2, completedActions: 1, reached: false },
          badges: [],
          lockedBadges: [],
          recentStars: [],
        }),
      }),
    );

    await page.route(/\/api\/v1\/me\/assignments/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: ASSIGN_1_ID,
              activity: {
                id: ACT_1_ID,
                title: 'Listening Story',
                type: 'open_question',
                level: 'A1',
                unit: null,
              },
              opensAt: opened,
              dueAt: soonDue,
              effectiveDueAt: soonDue,
              canStart: false,
              canContinue: true,
              retryAvailable: false,
              latestAttempt: { id: ATTEMPT_ID, status: 'in_progress', score: null },
            },
          ],
          unitProgress: [],
        }),
      }),
    );

    await page.route(/\/api\/v1\/me\/games/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      }),
    );

    await page.route(new RegExp(`/api/v1/attempts/${ATTEMPT_ID}$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: ATTEMPT_ID,
            status: 'in_progress',
            startedAt: opened,
            effectiveDueAt: soonDue,
            completeUntil: soonDue,
            score: null,
            flags: [],
          },
          activity: {
            id: ACT_1_ID,
            title: 'Listening Story',
            type: 'open_question',
            level: 'A1',
            config: {
              instructions: 'Listen and answer.',
              media: {
                audioAssetId: AUDIO_ID,
                audioUrl: 'https://example.invalid/sample.mp3',
                audioDurationSeconds: 18,
                audioIsConverted: true,
                audioTranscodeFailed: false,
              },
              items: [{ id: '66666666-6666-4666-8666-666666666666', prompt: 'What did you hear?', maxLength: 500 }],
            },
          },
          answers: {},
          mediaId: null,
          correction: null,
          attemptToken: 'mock-attempt-token',
        }),
      }),
    );

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/inicio');

    await expect(page.getByTestId('student-home-week-agenda')).toBeVisible();
    await expect(page.getByTestId('student-home-week-agenda-item')).toHaveCount(1);
    await expectAccessible(page);

    await page.goto(`/actividad/${ATTEMPT_ID}`);
    await expect(page.getByTestId('student-activity-audio-player')).toBeVisible();
    await page.getByTestId('student-activity-audio-speed-slow').click();
    await expect(page.getByTestId('student-activity-audio-speed-slow')).toHaveAttribute('aria-pressed', 'true');
    await expectAccessible(page);
  });
});
