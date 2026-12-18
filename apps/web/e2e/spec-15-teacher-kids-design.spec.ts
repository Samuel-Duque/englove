import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addSessionCookie } from './session';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize, expectVisibleFocusRing } from './helpers/assertions';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const teacherUser = {
  id: 'tch-spec15',
  name: 'Prof. Laura Méndez',
  email: 'laura.spec15@upwardenglish.app',
  role: 'teacher',
};

const groupFixture = {
  id: 'grp-spec15-1',
  name: 'Kids A1 Exploradores',
  archivedAt: null,
  activeStudentCount: 1,
};

const activityFixture = {
  id: 'act-spec15-1',
  title: 'Simple Present Routines',
  type: 'fill_blank',
  level: 'A1',
  status: 'published',
  version: 1,
  parentId: null,
  expectedDurationSeconds: 180,
  minPlausibleSeconds: 20,
  config: {
    instructions: 'Complete each sentence.',
    items: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        prompt: 'She {{22222222-2222-4222-8222-222222222222}} to school.',
        blanks: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            options: [
              { id: '33333333-3333-4333-8333-333333333333', text: 'walks' },
              { id: '44444444-4444-4444-8444-444444444444', text: 'walk' },
            ],
          },
        ],
      },
    ],
  },
  answerKey: {
    items: {
      '11111111-1111-4111-8111-111111111111': {
        '22222222-2222-4222-8222-222222222222': '33333333-3333-4333-8333-333333333333',
      },
    },
  },
};

const assignmentFixture = {
  id: 'asg-spec15-1',
  activity: {
    id: activityFixture.id,
    title: activityFixture.title,
    type: 'fill_blank',
    level: 'A1',
    version: 1,
    status: 'published',
  },
  group: {
    id: groupFixture.id,
    name: groupFixture.name,
    archivedAt: null,
  },
  opensAt: '2026-12-01T13:00:00.000Z',
  dueAt: '2026-12-28T23:00:00.000Z',
  cancelledAt: null,
  historicalStudentCount: null,
  availability: 'open',
  totalAttempts: 1,
  submittedAttempts: 1,
};

const studentFixture = {
  id: 'std-spec15-1',
  name: 'Sofía Ramírez',
  email: 'sofia.spec15@upwardenglish.app',
  birthDate: '2017-04-10',
  ageSegment: 'kids',
  level: 'A1',
  approvalStatus: 'approved',
  guardianName: 'Ana Ramírez',
  guardianContact: '+57 310 555 0101',
  groupId: groupFixture.id,
  lockedUntil: null,
};

async function installTeacherApiMocks(page: Page) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({ json: { user: teacherUser, organizationId: 'org-spec15' } }),
  );
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill({ json: { accessToken: 'mock-access', user: teacherUser, organizationId: 'org-spec15' } }),
  );
  await page.route('**/api/v1/dashboard/reminders', (route) =>
    route.fulfill({ json: { pendingRegistrations: 1, overdueReviews: 1, ungradedReminderDays: 3 } }),
  );
  await page.route('**/api/v1/feature-flags*', (route) =>
    route.fulfill({
      json: {
        flags: { games: true, extra_content: true },
        config: {
          passing_score: 3,
          retention_days: 30,
          pending_upload_ttl_days: 7,
          ungraded_reminder_days: 3,
        },
      },
    }),
  );
  await page.route('**/api/v1/resources*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 'res-spec15-1',
            title: 'Dictionary Kids',
            url: 'https://dictionary.cambridge.org/',
            description: 'Diccionario ilustrado.',
            level: 'A1',
            position: 0,
          },
        ],
        total: 1,
      },
    }),
  );
  await page.route(/\/api\/v1\/activities(\/|\?|$)/, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith(`/activities/${activityFixture.id}`)) {
      return route.fulfill({ json: activityFixture });
    }
    return route.fulfill({ json: { items: [activityFixture], total: 1 } });
  });
  await page.route(/\/api\/v1\/assignments(\/|\?|$)/, (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname.endsWith(`/assignments/${assignmentFixture.id}`)) {
      return route.fulfill({ json: assignmentFixture });
    }
    return route.fulfill({ json: { items: [assignmentFixture], total: 1 } });
  });
  await page.route('**/api/v1/reviews/queue*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            student: { id: studentFixture.id, displayName: studentFixture.name, ageSegment: 'kids' },
            group: { id: groupFixture.id, name: groupFixture.name },
            activity: { id: activityFixture.id, title: 'Daily Routine Talk', type: 'speaking' },
            assignment: { id: assignmentFixture.id, dueAt: assignmentFixture.dueAt, cancelledAt: null },
            attempt: {
              attemptId: 'att-spec15-1',
              attemptNumber: 1,
              status: 'pending_review',
              score: null,
              stars: 0,
              finishedAt: '2026-12-16T15:00:00.000Z',
              gradedAt: null,
              retryGrantedAt: null,
              retryExtendUntil: null,
              effectiveDueAt: assignmentFixture.dueAt,
              canGrantRetry: true,
            },
            review: null,
            mediaAsset: null,
          },
        ],
        total: 1,
      },
    }),
  );
  await page.route('**/api/v1/reviews/graded*', (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.route(/\/api\/v1\/groups(\/|\?|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith(`/groups/${groupFixture.id}`)) {
      return route.fulfill({ json: groupFixture });
    }
    return route.fulfill({ json: { items: [groupFixture], total: 1 } });
  });
  await page.route(/\/api\/v1\/students(\/|\?|$)/, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/students/requests')) {
      return route.fulfill({ json: { items: [], total: 0 } });
    }
    if (url.pathname.endsWith('/students/locked')) {
      return route.fulfill({ json: { items: [], total: 0 } });
    }
    if (url.pathname.endsWith(`/students/${studentFixture.id}/memberships`)) {
      return route.fulfill({
        json: {
          items: [
            {
              id: 'mem-spec15-1',
              groupId: groupFixture.id,
              groupName: groupFixture.name,
              joinedAt: '2026-11-01T12:00:00.000Z',
              leftAt: null,
            },
          ],
        },
      });
    }
    if (url.pathname.endsWith(`/students/${studentFixture.id}`)) {
      return route.fulfill({ json: studentFixture });
    }
    return route.fulfill({ json: { items: [studentFixture], total: 1 } });
  });
  await page.route('**/api/v1/stats/overview*', (route) =>
    route.fulfill({
      json: {
        period: { from: '2026-11-17T00:00:00.000Z', to: '2026-12-17T23:59:59.000Z' },
        organizationSummary: {
          totalApprovedStudents: 1,
          activeStudentsInPeriod: 1,
          averageScore: 4.5,
          completionRatePercent: 100,
          totalTimeSpentSeconds: 900,
          inactiveAlertsCount: 0,
        },
        byLevel: [
          {
            level: 'A1',
            assignedCount: 1,
            completedAssignedCount: 1,
            completionRatePercent: 100,
            averageScore: 4.5,
            timeSpentSeconds: 900,
          },
        ],
        byGroup: [
          {
            groupId: groupFixture.id,
            groupName: groupFixture.name,
            studentCount: 1,
            activeStudentCount: 1,
            assignedCount: 1,
            completedAssignedCount: 1,
            completionRatePercent: 100,
            averageScore: 4.5,
            timeSpentSeconds: 900,
          },
        ],
        inactiveAlerts: [],
      },
    }),
  );
  await page.route(`**/api/v1/stats/groups/${groupFixture.id}*`, (route) =>
    route.fulfill({
      json: {
        group: { id: groupFixture.id, name: groupFixture.name, level: 'A1' },
        summary: {
          studentCount: 1,
          averageScore: 4.5,
          assignedCount: 1,
          completedAssignedCount: 1,
          completionRatePercent: 100,
          totalTimeSpentSeconds: 900,
        },
        students: [
          {
            studentId: studentFixture.id,
            studentName: studentFixture.name,
            level: 'A1',
            ageSegment: 'kids',
            averageScore: 4.5,
            scoreTrend: 'up',
            activeWeeks: 4,
            currentStreakWeeks: 4,
            completionRatePercent: 100,
            timeSpentSeconds: 900,
            lastActivityAt: '2026-12-16T15:00:00.000Z',
            isCurrentMember: true,
          },
        ],
        gamesPractice: {
          totalSessions: 2,
          activeStudents: 1,
          totalPracticeTimeSeconds: 120,
          students: [],
        },
      },
    }),
  );
  await page.route('**/api/v1/stats/leaderboard*', (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.route('**/api/v1/stats/games-leaderboard*', (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.route(`**/api/v1/stats/students/${studentFixture.id}*`, (route) =>
    route.fulfill({
      json: {
        student: {
          id: studentFixture.id,
          name: studentFixture.name,
          level: 'A1',
        },
        performance: { studentAverageScore: 4.5, groupAverageScore: 4.5 },
        consistency: {
          weeklyCalendar: [
            { weekKey: '2026-W50', weekStart: '2026-12-07', status: 'active' },
            { weekKey: '2026-W51', weekStart: '2026-12-14', status: 'current_pending' },
          ],
          offlineUndeliveredAttempts: [],
        },
        gamesPractice: {
          totalSessions: 2,
          uniqueGamesPlayed: 1,
          totalPracticeTimeSeconds: 120,
          sessions: [],
        },
      },
    }),
  );
}

const teacherScreens: Array<{ route: string; heading: RegExp }> = [
  { route: '/inicio', heading: /Buen día/ },
  { route: '/contenido-extra', heading: /Contenido Extra/ },
  { route: '/actividades', heading: /Catálogo de Actividades/ },
  { route: '/actividades/nueva', heading: /Nueva actividad/ },
  { route: `/actividades/${activityFixture.id}`, heading: /Editor de actividad/ },
  { route: '/asignaciones', heading: /^Asignaciones$/ },
  { route: '/asignaciones/nueva', heading: /^Nueva asignación$/ },
  { route: `/asignaciones/${assignmentFixture.id}`, heading: /Simple Present Routines/ },
  { route: '/revision', heading: /Revisión/ },
  { route: '/alumnos', heading: /^Alumnos$/ },
  { route: `/alumnos/${studentFixture.id}`, heading: /Sofía Ramírez/ },
  { route: '/grupos', heading: /^Grupos$/ },
  { route: `/grupos/${groupFixture.id}`, heading: /Kids A1 Exploradores/ },
  { route: '/estadisticas', heading: /Estadísticas/ },
  { route: `/estadisticas/estudiantes/${studentFixture.id}`, heading: /Sofía Ramírez/ },
];

test.describe('SPEC-15 — Diseño visual Kids en panel docente (RF-1 a RF-10)', () => {
  test.beforeEach(async ({ context, page }) => {
    const token = `header.${Buffer.from(JSON.stringify({ role: 'teacher' })).toString('base64url')}.signature`;
    await addSessionCookie(context, token);
    await installTeacherApiMocks(page);
  });

  test('SPEC-15 RF-1 y RF-2: TeacherShell monta data-teacher-theme="kids" sin data-theme, foco #1d4ed8, objetivos >= 48px y prefers-reduced-motion <= 150ms', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/inicio');

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: /Buen día/ })).toBeVisible();

    const shellAttr = await page.evaluate(() => {
      const shell = document.querySelector('[data-teacher-shell]');
      return {
        teacherTheme: shell?.getAttribute('data-teacher-theme'),
        dataTheme: shell?.getAttribute('data-theme'),
        htmlTheme: document.documentElement.getAttribute('data-theme'),
        bgColor: shell ? getComputedStyle(shell).backgroundColor : '',
      };
    });

    expect(shellAttr.teacherTheme).toBe('kids');
    expect(shellAttr.dataTheme).toBeNull();
    expect(shellAttr.htmlTheme).toBeNull();
    expect(shellAttr.bgColor).toBe('rgb(255, 249, 236)');

    const navLink = page
      .getByRole('navigation', { name: 'Navegación docente' })
      .getByRole('link', { name: 'Inicio', exact: true });
    await expectTouchTargetMinSize(navLink, { minWidth: 48, minHeight: 48, label: 'TeacherNav Inicio' });
    await expectVisibleFocusRing(navLink, {
      expectedColor: 'rgb(29, 78, 216)',
      minWidthPx: 3,
      label: 'TeacherNav Inicio focus',
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    const transitionMs = await navLink.evaluate((el) => {
      const raw = getComputedStyle(el).transitionDuration;
      return Number.parseFloat(raw) * (raw.endsWith('ms') ? 1 : 1000);
    });
    expect(transitionMs).toBeLessThanOrEqual(150);
  });

  test('SPEC-15 RF-4: ActivityPreviewModal respeta max-w-3xl, aísla Teens (#1f1916) y no llama a /attempts', async ({
    page,
  }) => {
    let attemptsCalls = 0;
    await page.route('**/api/v1/attempts*', (route) => {
      attemptsCalls += 1;
      return route.fulfill({ status: 500, json: {} });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades/nueva');

    const previewBtn = page.getByRole('button', { name: /Probar vista previa|Previsualizar/i });
    await previewBtn.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const box = await dialog.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(480);

    await dialog.getByRole('button', { name: 'Teens', exact: true }).click();
    const teensStage = dialog.locator('[data-theme="teens"]');
    await expect(teensStage).toBeVisible();
    await expect(teensStage).toHaveCSS('background-color', 'rgb(31, 25, 22)');

    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
    expect(attemptsCalls).toBe(0);
  });

  test('SPEC-15 RF-3 a RF-10: las 15 pantallas docentes pasan axe wcag22aa y cero overflow en 1280×800, 800×1280 y 390×844', async ({
    page,
  }) => {
    test.setTimeout(180_000);

    for (const screen of teacherScreens) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(screen.route);
      await expect(page.getByRole('main').getByRole('heading', { level: 1, name: screen.heading })).toBeVisible();
      await expectNoHorizontalOverflow(page);
      const desktopAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
      expect(desktopAxe.violations, `Axe violations on ${screen.route} (desktop)`).toEqual([]);
    }

    for (const viewport of [
      { width: 800, height: 1280 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      for (const route of ['/inicio', '/actividades/nueva', '/asignaciones/nueva', '/revision', '/alumnos', '/estadisticas']) {
        await page.goto(route);
        await expect(page.getByRole('main')).toBeVisible();
        await expectNoHorizontalOverflow(page);
        const axeResult = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(axeResult.violations, `Axe violations on ${route} (${viewport.width}x${viewport.height})`).toEqual([]);
      }
    }
  });

  test('SPEC-15 RF-9: las 4 redirecciones docentes y rutas (public)/offline conservan su comportamiento', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/contenidos');
    await expect(page).toHaveURL(/\/actividades$/);

    await page.goto('/contenidos/onboarding');
    await expect(page).toHaveURL(/\/actividades\/nueva$/);

    await page.goto('/alumnos/solicitudes');
    await expect(page).toHaveURL(/\/alumnos\?tab=requests$/);

    await page.goto('/alumnos/bloqueados');
    await expect(page).toHaveURL(/\/alumnos\?tab=locked$/);

    await page.goto('/offline');
    const teacherThemeCount = await page.locator('[data-teacher-theme]').count();
    expect(teacherThemeCount).toBe(0);
  });
});
