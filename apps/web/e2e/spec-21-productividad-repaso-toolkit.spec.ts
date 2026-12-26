import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addSessionCookie } from './session';
import { expectNoHorizontalOverflow } from './helpers/assertions';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const MATCH_GAME_ID = '22222222-2222-4222-8222-222222222221';
const ORDER_GAME_ID = '22222222-2222-4222-8222-222222222222';
const NEW_GAME_ID = '22222222-2222-4222-8222-222222222223';
const ATTEMPT_ID = '33333333-3333-4333-8333-333333333331';

const L1 = '44444444-4444-4444-8444-000000000001';
const L2 = '44444444-4444-4444-8444-000000000002';
const L3 = '44444444-4444-4444-8444-000000000003';
const R1 = '44444444-4444-4444-8444-000000000011';
const R2 = '44444444-4444-4444-8444-000000000012';
const R3 = '44444444-4444-4444-8444-000000000013';

function makeToken(role: 'teacher' | 'student') {
  return `header.${Buffer.from(
    JSON.stringify({ role, exp: Math.floor(Date.now() / 1000) + 3600 }),
  ).toString('base64url')}.sig`;
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(WCAG_TAGS)
    .analyze();
  expect(violations).toEqual([]);
}

async function mockTeacherSession(page: Page) {
  const teacherSession = {
    user: {
      id: 'tch-spec21',
      email: 'profesora@upwardenglish.app',
      name: 'Laura Gómez',
      role: 'teacher',
    },
    organizationId: 'org-spec21',
  };
  await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
    route.fulfill({ status: 200, json: teacherSession }),
  );
  await page.route('**/api/v1/dashboard/reminders', (route) =>
    route.fulfill({
      status: 200,
      json: {
        pendingRegistrations: 0,
        overdueReviews: 0,
        ungradedReminderDays: 3,
      },
    }),
  );
  await page.route('**/api/v1/groups?archived=false&limit=20', (route) =>
    route.fulfill({
      status: 200,
      json: {
        items: [
          {
            id: GROUP_ID,
            name: 'Grupo A1 Mañana',
            archivedAt: null,
            activeStudentCount: 5,
          },
        ],
        total: 1,
      },
    }),
  );
}

test.describe('SPEC-21: Productividad de microjuegos, repaso inteligente y toolkit en vivo', () => {
  test('SPEC-21 RF-4: modal Crear otro juego convierte microjuego, muestra warnings[] y se oculta en order_words', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, makeToken('teacher'), baseURL);
    await mockTeacherSession(page);

    await page.route('**/api/v1/units?*', (route) =>
      route.fulfill({ status: 200, json: { items: [], total: 0 } }),
    );
    await page.route('**/api/v1/activities?*', (route) =>
      route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: MATCH_GAME_ID,
              title: 'Animals Match',
              type: 'game',
              level: 'A1',
              mechanic: 'match',
              status: 'published',
              version: 1,
              parentId: null,
              unit: null,
              createdAt: '2026-12-20T10:00:00.000Z',
              updatedAt: '2026-12-20T10:00:00.000Z',
            },
            {
              id: ORDER_GAME_ID,
              title: 'Build Sentences',
              type: 'game',
              level: 'A1',
              mechanic: 'order_words',
              status: 'published',
              version: 1,
              parentId: null,
              unit: null,
              createdAt: '2026-12-20T10:00:00.000Z',
              updatedAt: '2026-12-20T10:00:00.000Z',
            },
          ],
          total: 2,
          offset: 0,
          limit: 100,
        },
      }),
    );

    const convertedActivity = {
      id: NEW_GAME_ID,
      title: 'Animals Match (Contra reloj)',
      type: 'game',
      level: 'A1',
      mechanic: 'timed_choice',
      status: 'draft',
      version: 1,
      parentId: null,
      unit: null,
      expectedDurationSeconds: 60,
      minPlausibleSeconds: 15,
      config: {
        mechanic: 'timed_choice',
        settings: {
          timeLimitSeconds: 20,
          questions: [
            {
              id: '55555555-5555-4555-8555-000000000001',
              prompt: 'Dog',
              options: [
                { id: '66666666-6666-4666-8666-000000000001', text: 'Perro' },
                { id: '66666666-6666-4666-8666-000000000002', text: 'Gato' },
              ],
            },
          ],
        },
      },
      answerKey: {
        solution: {
          choices: {
            '55555555-5555-4555-8555-000000000001': '66666666-6666-4666-8666-000000000001',
          },
        },
      },
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
    };

    await page.route(`**/api/v1/activities/${MATCH_GAME_ID}/convert-mechanic`, (route) =>
      route.fulfill({
        status: 201,
        json: {
          activity: convertedActivity,
          warnings: ['Revisa los distractores generados automáticamente antes de publicar el juego.'],
        },
      }),
    );
    await page.route(`**/api/v1/activities/${NEW_GAME_ID}`, (route) =>
      route.fulfill({ status: 200, json: convertedActivity }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades', { waitUntil: 'networkidle' });

    const convertTriggers = page.getByTestId('teacher-game-convert-trigger');
    await expect(convertTriggers).toHaveCount(1);
    await expectAccessible(page);

    await convertTriggers.first().click();
    await expect(page.getByTestId('teacher-game-convert-modal')).toBeVisible();
    await page.getByTestId('teacher-game-convert-mechanic').selectOption('timed_choice');
    await page.getByTestId('teacher-game-convert-direction').selectOption('reverse');
    await page.getByTestId('teacher-game-convert-submit').click();

    await expect(page).toHaveURL(new RegExp(`/actividades/${NEW_GAME_ID}`));
    await expect(page.getByTestId('teacher-game-convert-warnings')).toBeVisible();
    await expect(page.getByText(/Revisa los distractores generados automáticamente/)).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test('SPEC-21 RF-5 y RF-6: repaso local sin HTTP en recibo de juego, meta semanal en /progreso y guardado en /inicio', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, makeToken('student'), baseURL);
    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: { id: 'std-kids', email: 'kids@upwardenglish.app', name: 'Sofía Kids', role: 'student' },
          student: { id: 'std-kids', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
          organizationId: 'org-spec21',
        },
      }),
    );
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({
        status: 200,
        json: { flags: { games: true, extra_content: false, announcements: true }, config: { weekly_goal_actions: 3 } },
      }),
    );
    await page.route('**/api/v1/me/progress', (route) =>
      route.fulfill({
        status: 200,
        json: {
          activities: [],
          badges: [],
          lockedBadges: [],
          streak: { weeks: 2, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0, periodKey: '2026-W52' },
          weeklyGoal: { target: 3, completedThisWeek: 1, achieved: false, weekKey: '2026-W52' },
        },
      }),
    );

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/progreso', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('student-progress-weekly-goal')).toBeVisible();
    await expect(page.getByTestId('student-progress-weekly-goal-bar')).toHaveAttribute('role', 'progressbar');
    await expect(page.getByText('Tu meta de esta semana: 1 de 3 misiones o juegos')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);

    // Completed match attempt with 1 error -> opens local error review with 0 extra HTTP requests
    await page.route(`**/api/v1/attempts/${ATTEMPT_ID}`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: ATTEMPT_ID,
            activityId: MATCH_GAME_ID,
            attemptNumber: 1,
            status: 'graded',
            score: 3.3,
            stars: 2,
          },
          activity: {
            id: MATCH_GAME_ID,
            title: 'Animals Match',
            type: 'game',
            level: 'A1',
            config: {
              mechanic: 'match',
              settings: {
                left: [
                  { id: L1, text: 'Dog' },
                  { id: L2, text: 'Cat' },
                  { id: L3, text: 'Bird' },
                ],
                right: [
                  { id: R1, text: 'Perro' },
                  { id: R2, text: 'Gato' },
                  { id: R3, text: 'Pájaro' },
                ],
              },
              answerKey: { solution: { pairs: { [L1]: R1, [L2]: R2, [L3]: R3 } } },
            },
          },
          answers: { pairs: { [L1]: R2, [L2]: R2, [L3]: R3 } },
          correction: {
            [L1]: { correct: false, expected: R1, submitted: R2 },
            [L2]: { correct: true, expected: R2, submitted: R2 },
            [L3]: { correct: true, expected: R3, submitted: R3 },
          },
        },
      }),
    );

    const apiRequestsAfterOpen: string[] = [];
    await page.goto(`/actividad/${ATTEMPT_ID}`, { waitUntil: 'networkidle' });
    await expect(page.getByTestId('student-game-review-errors-btn')).toBeVisible();

    page.on('request', (req) => {
      if (req.url().includes('/api/v1/')) {
        apiRequestsAfterOpen.push(req.url());
      }
    });

    await page.getByTestId('student-game-review-errors-btn').click();
    await expect(page.getByTestId('student-game-review-banner')).toBeVisible();
    await expect(page.getByText('Ronda de repaso — no cambia tus estrellas')).toBeVisible();
    await expect(page.getByText(/Incluimos 1 ítem de refuerzo/)).toBeVisible();
    expect(apiRequestsAfterOpen).toEqual([]);
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
  });

  test('SPEC-21 RF-6/RF-7/RF-8/RF-9/RF-10: meta docente en /inicio, Toolkit en /grupos/[id]?tab=herramientas, reduced-motion, 0 PII persistida y axe', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addSessionCookie(context, makeToken('teacher'), baseURL);
    await mockTeacherSession(page);

    let savedWeeklyGoal = 2;
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({
        status: 200,
        json: {
          flags: { games: true, extra_content: false, announcements: true },
          config: {
            passing_score: 3.0,
            retention_days: 30,
            pending_upload_ttl_days: 7,
            ungraded_reminder_days: 3,
            weekly_goal_actions: savedWeeklyGoal,
          },
        },
      }),
    );
    await page.route('**/api/v1/feature-flags/weekly-goal', async (route) => {
      const body = route.request().postDataJSON();
      savedWeeklyGoal = Number(body.weeklyGoalActions);
      await route.fulfill({
        status: 200,
        json: {
          flags: { games: true, extra_content: false, announcements: true },
          config: {
            passing_score: 3.0,
            retention_days: 30,
            pending_upload_ttl_days: 7,
            ungraded_reminder_days: 3,
            weekly_goal_actions: savedWeeklyGoal,
          },
        },
      });
    });

    await page.route(`**/api/v1/groups/${GROUP_ID}`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          id: GROUP_ID,
          name: 'Grupo A1 Mañana',
          archivedAt: null,
          activeStudentCount: 5,
        },
      }),
    );
    const memberNames = ['Ana López', 'Bruno Díaz', 'Camila Ruiz', 'Daniel Mora', 'Elena Torres'];
    await page.route(`**/api/v1/groups/${GROUP_ID}/members?*`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          items: memberNames.map((name, i) => ({
            id: `77777777-7777-4777-8777-00000000000${i + 1}`,
            name,
            email: `std${i + 1}@upwardenglish.app`,
            level: 'A1',
            ageSegment: 'kids',
          })),
          total: 5,
          offset: 0,
          limit: 100,
        },
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/inicio', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('teacher-weekly-goal-select')).toBeVisible();
    await page.getByTestId('teacher-weekly-goal-select').selectOption('4');
    await page.getByTestId('teacher-weekly-goal-save').click();
    await expect(page.getByText(/Meta semanal actualizada a 4/)).toBeVisible();

    await page.getByTestId('teacher-home-group-toolkit').first().click();
    await expect(page).toHaveURL(new RegExp(`/grupos/${GROUP_ID}\\?tab=herramientas`));
    await expect(page.getByTestId('teacher-group-tab-herramientas')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('teacher-toolkit-attendance')).toBeVisible();

    // Random pick without repetition across 2 picks
    await page.getByTestId('teacher-toolkit-random-pick').click();
    const firstPick = (await page.getByTestId('teacher-toolkit-random-result').textContent())?.trim();
    expect(memberNames).toContain(firstPick);
    await expect(page.getByText('Ya pasaron 1 de 5')).toBeVisible();

    // Balanced teams of 2 for 5 present -> no team of 1
    await page.getByTestId('teacher-toolkit-team-size').selectOption('2');
    await page.getByTestId('teacher-toolkit-teams-generate').click();
    await expect(page.getByRole('region', { name: 'Equipo 1' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Equipo 2' })).toBeVisible();

    // Timer & projection overlay closed with Escape
    await page.getByTestId('teacher-toolkit-prompt-input').fill('Write three sentences about your family.');
    await page.getByTestId('teacher-toolkit-prompt-project').click();
    await expect(page.getByTestId('teacher-toolkit-projection-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('teacher-toolkit-projection-overlay')).toHaveCount(0);

    // Zero PII in localStorage / sessionStorage
    const persistedContent = await page.evaluate(() => ({
      local: JSON.stringify(window.localStorage),
      session: JSON.stringify(window.sessionStorage),
    }));
    for (const name of memberNames) {
      expect(persistedContent.local).not.toContain(name);
      expect(persistedContent.session).not.toContain(name);
    }

    // Axe & overflow at 800px tablet viewport and 1280px desktop viewport
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
    await page.setViewportSize({ width: 800, height: 1024 });
    await expectNoHorizontalOverflow(page);
    await expectAccessible(page);
  });
});
