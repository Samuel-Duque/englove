import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addSessionCookie } from './session';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize } from './helpers/assertions';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const UNIT_1_ID = '11111111-1111-4111-8111-111111111111';
const UNIT_2_ID = '22222222-2222-4222-8222-222222222222';
const UNIT_A2_ID = '33333333-3333-4333-8333-333333333333';
const GROUP_ID = '44444444-4444-4444-8444-444444444444';
const ACT_1_ID = '55555555-5555-4555-8555-555555555551';
const ACT_2_ID = '55555555-5555-4555-8555-555555555552';
const ASG_1_ID = '66666666-6666-4666-8666-666666666661';
const GAME_1_ID = '77777777-7777-4777-8777-777777777771';
const GAME_2_ID = '77777777-7777-4777-8777-777777777772';
const STUDENT_1_ID = '88888888-8888-4888-8888-888888888881';

const teacherToken = `header.${Buffer.from(
  JSON.stringify({ role: 'teacher', exp: Math.floor(Date.now() / 1000) + 3600 }),
).toString('base64url')}.sig`;

const studentToken = `header.${Buffer.from(
  JSON.stringify({ role: 'student', exp: Math.floor(Date.now() / 1000) + 3600 }),
).toString('base64url')}.sig`;

const unit1Ref = {
  id: UNIT_1_ID,
  title: 'Unit 1: Greetings',
  level: 'A1',
  position: 0,
  archivedAt: null,
};

const unit2Ref = {
  id: UNIT_2_ID,
  title: 'Unit 2: Family',
  level: 'A1',
  position: 1,
  archivedAt: null,
};

const unitA2Ref = {
  id: UNIT_A2_ID,
  title: 'Unit 1: Routines',
  level: 'A2',
  position: 0,
  archivedAt: null,
};

interface MockUnitView {
  id: string;
  title: string;
  level: string;
  position: number;
  archivedAt: string | null;
  description: string | null;
  activitiesCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

function asUnitView(
  ref: typeof unit1Ref,
  description: string | null,
  activitiesCount: number,
): MockUnitView {
  return {
    ...ref,
    description,
    activitiesCount,
    createdBy: 'teacher-1',
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  };
}

async function setupTeacherMocks(page: Page) {
  let units: MockUnitView[] = [
    asUnitView(unit1Ref, 'Saludos y presentaciones', 1),
    asUnitView(unit2Ref, 'Miembros de la familia', 0),
    asUnitView(unitA2Ref, 'Rutinas diarias', 0),
  ];
  let lastExportUrl = '';
  let lastActivitiesUrl = '';
  let lastAssignmentsUrl = '';

  await addSessionCookie(page.context(), teacherToken);

  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'teacher-1',
          name: 'Prof. Laura',
          email: 'laura@upwardenglish.app',
          role: 'teacher',
        },
        student: null,
      }),
    }),
  );

  await page.route('**/api/v1/units**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();

    if (method === 'GET') {
      const level = url.searchParams.get('level');
      const includeArchived = url.searchParams.get('includeArchived') === 'true';
      const items = units
        .filter((u) => (!level ? true : u.level === level))
        .filter((u) => (includeArchived ? true : u.archivedAt === null))
        .sort((a, b) => a.level.localeCompare(b.level) || a.position - b.position);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items, total: items.length }),
      });
      return;
    }

    if (method === 'POST' && url.pathname.endsWith('/units')) {
      const body: unknown = req.postDataJSON();
      const rec = typeof body === 'object' && body !== null ? body : {};
      const title = String(Reflect.get(rec, 'title') ?? 'New Unit');
      const level = String(Reflect.get(rec, 'level') ?? 'A1');
      const created = {
        id: '99999999-9999-4999-8999-999999999999',
        title,
        level,
        position: units.filter((u) => u.level === level && u.archivedAt === null).length,
        archivedAt: null,
        description: null,
        activitiesCount: 0,
        createdBy: 'teacher-1',
        createdAt: '2026-12-25T12:00:00.000Z',
        updatedAt: '2026-12-25T12:00:00.000Z',
      };
      units = [...units, created];
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(created),
      });
      return;
    }

    if (method === 'PUT' && url.pathname.endsWith('/reorder')) {
      const body: unknown = req.postDataJSON();
      const rec = typeof body === 'object' && body !== null ? body : {};
      const unitIdsRaw = Reflect.get(rec, 'unitIds');
      const unitIds = Array.isArray(unitIdsRaw) ? unitIdsRaw.map(String) : [];
      units = units.map((u) => {
        const idx = unitIds.indexOf(u.id);
        return idx >= 0 ? { ...u, position: idx } : u;
      });
      const level = String(Reflect.get(rec, 'level') ?? 'A1');
      const items = units
        .filter((u) => u.level === level && u.archivedAt === null)
        .sort((a, b) => a.position - b.position);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items, total: items.length }),
      });
      return;
    }

    if (method === 'POST' && url.pathname.endsWith('/archive')) {
      const segments = url.pathname.split('/');
      const id = segments[segments.length - 2] ?? '';
      let target: MockUnitView | undefined = units[0];
      units = units.map((u) => {
        if (u.id === id) {
          const updated: MockUnitView = { ...u, archivedAt: '2026-12-25T14:00:00.000Z' };
          target = updated;
          return updated;
        }
        return u;
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(target),
      });
      return;
    }

    await route.fulfill({ status: 204 });
  });

  await page.route('**/api/v1/activities**', async (route) => {
    const url = new URL(route.request().url());
    lastActivitiesUrl = url.toString();
    const unitFilter = url.searchParams.get('unitId');
    const allItems = [
      {
        id: ACT_1_ID,
        title: 'Hello Practice',
        type: 'fill_blank',
        level: 'A1',
        status: 'published',
        version: 1,
        parentId: null,
        unit: unit1Ref,
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z',
      },
      {
        id: ACT_2_ID,
        title: 'General Review',
        type: 'open_question',
        level: 'A1',
        status: 'published',
        version: 1,
        parentId: null,
        unit: null,
        createdAt: '2026-12-02T12:00:00.000Z',
        updatedAt: '2026-12-02T12:00:00.000Z',
      },
    ];
    const filtered = allItems.filter((item) => {
      if (!unitFilter) return true;
      if (unitFilter === 'none') return item.unit === null;
      return item.unit?.id === unitFilter;
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: filtered, total: filtered.length, offset: 0, limit: 100 }),
    });
  });

  await page.route(`**/api/v1/groups/${GROUP_ID}`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: GROUP_ID,
        name: 'Grupo A1 Mañana',
        archivedAt: null,
        activeStudentCount: 1,
        createdAt: '2026-12-01T12:00:00.000Z',
        updatedAt: '2026-12-01T12:00:00.000Z',
      }),
    }),
  );

  await page.route(`**/api/v1/groups/${GROUP_ID}/members**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: STUDENT_1_ID,
            name: 'Sofía Pérez',
            email: 'sofia@upwardenglish.app',
            level: 'A1',
            ageSegment: 'kids',
          },
        ],
        total: 1,
      }),
    }),
  );

  await page.route('**/api/v1/groups?limit=100', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: GROUP_ID,
            name: 'Grupo A1 Mañana',
            archivedAt: null,
            activeStudentCount: 1,
          },
        ],
        total: 1,
      }),
    }),
  );

  await page.route('**/api/v1/assignments**', async (route) => {
    const url = new URL(route.request().url());
    lastAssignmentsUrl = url.toString();
    const unitFilter = url.searchParams.get('unitId');
    const items = [
      {
        id: ASG_1_ID,
        activity: {
          id: ACT_1_ID,
          title: 'Hello Practice',
          type: 'fill_blank',
          level: 'A1',
          version: 1,
          status: 'published',
          unit: unit1Ref,
        },
        group: { id: GROUP_ID, name: 'Grupo A1 Mañana', archivedAt: null },
        opensAt: '2026-12-01T13:00:00.000Z',
        dueAt: '2026-12-30T23:00:00.000Z',
        cancelledAt: null,
        availability: 'open',
        obligatedStudentCount: 1,
        submittedAttempts: 0,
      },
    ].filter((it) => (!unitFilter ? true : unitFilter === 'none' ? it.activity.unit === null : it.activity.unit?.id === unitFilter));
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items, total: items.length, offset: 0, limit: 100 }),
    });
  });

  await page.route(`**/api/v1/stats/groups/${GROUP_ID}/gradebook**`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        group: { id: GROUP_ID, name: 'Grupo A1 Mañana', archivedAt: null },
        window: { from: null, to: null, all: true },
        passingScore: 3.0,
        pagination: { columnOffset: 0, columnLimit: 20, totalAssignments: 1 },
        summary: {
          activeStudentCount: 1,
          includedStudentCount: 1,
          groupAverageScore: 4.5,
          groupCompletionRatePercent: 100,
        },
        assignments: [
          {
            assignmentId: ASG_1_ID,
            activityId: ACT_1_ID,
            activityTitle: 'Hello Practice',
            activityType: 'fill_blank',
            level: 'A1',
            unit: unit1Ref,
            opensAt: '2026-12-01T13:00:00.000Z',
            dueAt: '2026-12-30T23:00:00.000Z',
            cancelledAt: null,
            obligatedStudentCount: 1,
            submittedCount: 1,
            gradedCount: 1,
            pendingReviewCount: 0,
            averageScore: 4.5,
            completionRatePercent: 100,
          },
        ],
        students: [
          {
            studentId: STUDENT_1_ID,
            studentName: 'Sofía Pérez',
            level: 'A1',
            isCurrentMember: true,
            averageScore: 4.5,
            completionRatePercent: 100,
            gradedCount: 1,
            obligatedCount: 1,
            cells: {
              [ASG_1_ID]: {
                status: 'graded',
                attemptId: 'att-1',
                attemptNumber: 1,
                score: 4.5,
                passed: true,
                previousGradedScore: null,
                flags: [],
                gradedAt: '2026-12-10T12:00:00.000Z',
                finishedAt: '2026-12-10T12:00:00.000Z',
              },
            },
          },
        ],
      }),
    }),
  );

  // Registrada después para tener precedencia LIFO sobre gradebook**
  await page.route(`**/api/v1/stats/groups/${GROUP_ID}/gradebook/export**`, async (route) => {
    lastExportUrl = route.request().url();
    await route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="calificaciones-grupo-a1.csv"',
      },
      body: '\uFEFFAlumno;Nivel\r\nSofía Pérez;A1\r\n',
    });
  });

  return {
    getLastExportUrl: () => lastExportUrl,
    getLastActivitiesUrl: () => lastActivitiesUrl,
    getLastAssignmentsUrl: () => lastAssignmentsUrl,
  };
}

async function setupStudentMocks(page: Page, ageSegment: 'kids' | 'teens') {
  await addSessionCookie(page.context(), studentToken);

  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'student-user-1',
          name: ageSegment === 'kids' ? 'Sofía' : 'Mateo',
          email: 'student@upwardenglish.app',
          role: 'student',
        },
        student: {
          id: STUDENT_1_ID,
          ageSegment,
          canSwitchInterface: ageSegment === 'teens',
          level: 'A1',
        },
      }),
    }),
  );

  await page.route('**/api/v1/me/profile', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'student-user-1',
          name: ageSegment === 'kids' ? 'Sofía' : 'Mateo',
          email: 'student@upwardenglish.app',
          role: 'student',
        },
        student: {
          id: STUDENT_1_ID,
          ageSegment,
          canSwitchInterface: ageSegment === 'teens',
          level: 'A1',
          birthDate: ageSegment === 'kids' ? '2017-01-01' : '2013-01-01',
        },
      }),
    }),
  );

  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        flags: { games: true, extra_content: true, announcements: false },
      }),
    }),
  );

  await page.route('**/api/v1/me/progress', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        activities: [],
        badges: [],
        lockedBadges: [],
        streak: {
          weeks: 2,
          forgivenessAvailable: true,
          activeWeeksSinceForgivenessUsed: 0,
          periodKey: '2026-W52',
        },
      }),
    }),
  );

  await page.route('**/api/v1/me/assignments', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: ASG_1_ID,
            activity: {
              id: ACT_1_ID,
              title: 'Hello Practice',
              type: 'fill_blank',
              level: 'A1',
              version: 1,
              unit: unit1Ref,
            },
            opensAt: '2026-12-01T13:00:00.000Z',
            dueAt: '2026-12-30T23:00:00.000Z',
            cancelledAt: null,
            effectiveDueAt: '2026-12-30T23:00:00.000Z',
            latestAttempt: null,
            canStart: true,
            canContinue: false,
            retryAvailable: false,
          },
        ],
        total: 1,
        offset: 0,
        limit: 20,
        unitProgress: [
          { unit: unit2Ref, completedCount: 2, totalCount: 2, pendingCount: 0 },
          { unit: unit1Ref, completedCount: 1, totalCount: 2, pendingCount: 1 },
        ],
      }),
    }),
  );

  await page.route('**/api/v1/me/games', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: GAME_1_ID,
            title: 'Greetings Memory',
            mechanic: 'memory',
            level: 'A1',
            bestStars: 3,
            lastStars: 3,
            attemptsCount: 2,
            status: 'completed',
            unit: unit1Ref,
          },
          {
            id: GAME_2_ID,
            title: 'Family Match',
            mechanic: 'match',
            level: 'A1',
            bestStars: 0,
            lastStars: 0,
            attemptsCount: 0,
            status: 'not_started',
            unit: unit2Ref,
          },
        ],
        total: 2,
      }),
    }),
  );
}

test.describe('SPEC-18 (ENG-236): Unidades curriculares E2E y WCAG 2.2 AA', () => {
  test('SPEC-18 RF-8: gestor de unidades en /actividades, selector con limpieza al cambiar nivel y filtros en /actividades, /asignaciones y sábana', async ({
    page,
  }) => {
    const spies = await setupTeacherMocks(page);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades');

    await expect(page.getByRole('heading', { name: 'Catálogo de Actividades' })).toBeVisible();
    await page.getByTestId('teacher-units-open').click();
    await expect(page.getByTestId('teacher-units-modal')).toBeVisible();

    // Crear nueva unidad
    await page.getByTestId('teacher-units-title-input').fill('Unit 3: Animals');
    await page.getByTestId('teacher-units-submit').click();
    await expect(page.getByText('Unidad "Unit 3: Animals" creada.')).toBeVisible();

    // Reordenar con botón Bajar (objetivo >= 48px)
    await expectTouchTargetMinSize(page.getByTestId(`teacher-unit-move-down-${UNIT_1_ID}`));
    await page.getByTestId(`teacher-unit-move-down-${UNIT_1_ID}`).click();
    await expect(page.getByText('Orden de unidades actualizado.')).toBeVisible();

    // Archivar unidad
    await page.getByTestId(`teacher-unit-archive-${UNIT_2_ID}`).click();
    await expect(
      page.getByText('Unidad archivada. Sus actividades e historial se conservan.'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Cerrar modal' }).click();

    // Filtrar catálogo por unidad
    await page.getByTestId('teacher-activities-unit-filter').selectOption(UNIT_1_ID);
    await expect(page.getByText('Hello Practice')).toBeVisible();
    await expect(page.getByText('General Review')).toHaveCount(0);
    expect(spies.getLastActivitiesUrl()).toContain(`unitId=${UNIT_1_ID}`);

    // Axe wcag22aa en /actividades (1280x800)
    const actAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(actAxe.violations).toEqual([]);

    // Editor: elegir unidad A1 y cambiar nivel -> limpia selector con aviso
    await page.goto('/actividades/nueva');
    await page.getByTestId('teacher-activity-unit-select').selectOption(UNIT_1_ID);
    await expect(page.getByTestId('teacher-activity-unit-select')).toHaveValue(UNIT_1_ID);
    await page.getByLabel(/Nivel MCER/i).selectOption('A2');
    await expect(page.getByTestId('teacher-activity-unit-select')).toHaveValue('');
    await expect(
      page.getByText('Se quitó la unidad porque pertenece al nivel anterior.'),
    ).toBeVisible();

    // Filtro en /asignaciones
    await page.goto('/asignaciones');
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/assignments') &&
          res.url().includes(`unitId=${UNIT_1_ID}`),
      ),
      page.getByTestId('teacher-assignments-unit-filter').selectOption(UNIT_1_ID),
    ]);
    await expect(page.getByText('Hello Practice')).toBeVisible();
    expect(spies.getLastAssignmentsUrl()).toContain(`unitId=${UNIT_1_ID}`);

    // Sábana de calificaciones en /grupos/[id]?tab=calificaciones propaga unitId al CSV
    await page.goto(`/grupos/${GROUP_ID}?tab=calificaciones`);
    await page.getByTestId('teacher-gradebook-unit-filter').selectOption(UNIT_1_ID);
    await expect(page.getByTestId('teacher-gradebook-table')).toBeVisible();
    await page.getByTestId('teacher-gradebook-export-button').click();
    await expect(page.getByText(/Archivo descargado:/)).toBeVisible();
    expect(spies.getLastExportUrl()).toContain(`unitId=${UNIT_1_ID}`);

    const gbAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(gbAxe.violations).toEqual([]);
  });

  for (const segment of ['kids', 'teens'] as const) {
    for (const vp of [
      { width: 360, height: 800 },
      { width: 800, height: 1280 },
      { width: 1280, height: 800 },
    ]) {
      test(`SPEC-18 RF-9/RF-10: /inicio (${segment}) y /juegos cumplen <= 2 clics, acordeones, filtro y 0 violaciones axe en ${vp.width}x${vp.height}`, async ({
        page,
      }) => {
        await setupStudentMocks(page, segment);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize(vp);

        await page.goto('/inicio');
        const section = page.getByTestId('student-unit-progress-section');
        await expect(section).toBeVisible();

        // Misión activa visible directamente arriba (1 clic para iniciar -> <= 2 clics total)
        await expect(page.getByRole('button', { name: 'Empezar actividad' })).toBeVisible();
        await expect(page.getByTestId('student-card-unit-badge').first()).toBeVisible();

        // Acordeón: unidad con pendientes expandida, completada colapsada
        await expect(page.getByTestId(`student-unit-accordion-${UNIT_1_ID}`)).toHaveAttribute(
          'aria-expanded',
          'true',
        );
        await expect(page.getByTestId(`student-unit-accordion-${UNIT_2_ID}`)).toHaveAttribute(
          'aria-expanded',
          'false',
        );
        await expectTouchTargetMinSize(page.getByTestId(`student-unit-accordion-${UNIT_1_ID}`));
        await expectNoHorizontalOverflow(page);

        const homeAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(homeAxe.violations).toEqual([]);

        // /juegos: filtro visual por unidad sin bloquear acceso 24/7
        await page.goto('/juegos');
        await expect(page.getByTestId('student-games-unit-filter')).toBeVisible();
        await expect(page.getByText('Greetings Memory')).toBeVisible();
        await expect(page.getByText('Family Match')).toBeVisible();

        await page
          .getByTestId('student-games-unit-filter')
          .getByRole('button', { name: 'Unit 2: Family' })
          .click();
        await expect(page.getByText('Family Match')).toBeVisible();
        await expect(page.getByText('Greetings Memory')).toHaveCount(0);
        await expectNoHorizontalOverflow(page);

        const gamesAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(gamesAxe.violations).toEqual([]);
      });
    }
  }
});
