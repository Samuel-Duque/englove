import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

function makeStudentProfile(id: string, ageSegment: 'kids' | 'teens', name: string) {
  return {
    user: {
      id,
      name,
      email: `${id}@upwardenglish.local`,
      role: 'student',
    },
    student: {
      id,
      ageSegment,
      level: ageSegment === 'kids' ? 'A1' : 'B1',
      canSwitchInterface: ageSegment === 'teens',
      group: { id: `grp-${ageSegment}`, name: `Grupo ${ageSegment}` },
    },
    organizationId: 'org-s06-g3',
  };
}

async function mockStudentApis(
  page: Page,
  profile: ReturnType<typeof makeStudentProfile>,
) {
  await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
    route.fulfill({ status: 200, json: profile }),
  );
  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({
      status: 200,
      json: { flags: { games: true, extra_content: true } },
    }),
  );
  await page.route('**/api/v1/me/assignments*', (route) =>
    route.fulfill({
      status: 200,
      json: { items: [], total: 0, offset: 0, limit: 20 },
    }),
  );
  await page.route('**/api/v1/me/games*', (route) =>
    route.fulfill({
      status: 200,
      json: { items: [], total: 0 },
    }),
  );
  await page.route('**/api/v1/me/progress', (route) =>
    route.fulfill({
      status: 200,
      json: {
        streak: {
          weeks: 2,
          forgivenessAvailable: true,
          activeWeeksSinceForgivenessUsed: 0,
          periodKey: null,
        },
        badges: [],
        activities: [],
      },
    }),
  );
  await page.route('**/api/v1/attempts/*/events', (route) =>
    route.fulfill({ status: 201, json: { ok: true } }),
  );
}

async function mockTeacherAuth(page: Page) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      status: 200,
      json: {
        user: {
          id: 'teacher-s06-g3',
          name: 'Clara Gómez',
          email: 'clara@upwardenglish.local',
          role: 'teacher',
        },
        organizationId: 'org-s06-g3',
      },
    }),
  );
}

async function assertSequentialHeadings(page: Page, contextLabel: string) {
  const levels = await page.locator('main').evaluate((main) =>
    Array.from(main.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((el) =>
      Number(el.tagName.slice(1)),
    ),
  );
  expect(levels.length, `${contextLabel} headings count`).toBeGreaterThanOrEqual(1);
  expect(levels[0], `${contextLabel} first heading must be h1`).toBe(1);
  for (let i = 1; i < levels.length; i += 1) {
    const current = levels[i];
    const previous = levels[i - 1];
    if (current === undefined || previous === undefined) continue;
    expect(
      current - previous,
      `${contextLabel} heading jump h${previous} -> h${current} (${levels.join(',')})`,
    ).toBeLessThanOrEqual(1);
  }
}

test.describe('Sesión 06 · Grupo 3: Ergonomía de microjuegos, responsive docente y pulido visual', () => {
  test('S05-07: Encabezados secuenciales en juegos Kids, enlace "Volver a juegos" y pista táctil en DragDrop', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-kids-s05-07', baseURL);
    await mockStudentApis(page, makeStudentProfile('std-kids-g3', 'kids', 'Mateo Rojas'));

    await page.route('**/api/v1/attempts/att-kids-order', (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-kids-order',
            assignmentId: null,
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-kids-order',
            title: 'Build the Morning Sentence',
            type: 'game',
            level: 'A1',
            config: {
              type: 'game',
              mechanic: 'order_words',
              instructions: 'Ordena las palabras.',
              settings: {
                tokens: [
                  { id: '11111111-1111-4111-8111-111111111101', text: 'I' },
                  { id: '11111111-1111-4111-8111-111111111102', text: 'wake' },
                  { id: '11111111-1111-4111-8111-111111111103', text: 'up' },
                ],
              },
            },
          },
          answers: {},
          attemptToken: 'tok-kids-order',
        },
      }),
    );

    await page.route('**/api/v1/attempts/att-kids-drag', (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-kids-drag',
            assignmentId: null,
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-kids-drag',
            title: 'Sort Fruits and Animals',
            type: 'game',
            level: 'A1',
            config: {
              type: 'game',
              mechanic: 'drag_drop',
              instructions: 'Clasifica cada palabra.',
              settings: {
                objects: [
                  { id: '22222222-2222-4222-8222-222222222201', text: 'Apple' },
                  { id: '22222222-2222-4222-8222-222222222202', text: 'Dog' },
                ],
                targets: [
                  { id: '33333333-3333-4333-8333-333333333301', text: 'Fruits' },
                  { id: '33333333-3333-4333-8333-333333333302', text: 'Animals' },
                ],
              },
            },
          },
          answers: {},
          attemptToken: 'tok-kids-drag',
        },
      }),
    );

    await page.route('**/api/v1/attempts/att-kids-timed', (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-kids-timed',
            assignmentId: null,
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-kids-timed',
            title: 'Quick Color Trivia',
            type: 'game',
            level: 'A1',
            config: {
              type: 'game',
              mechanic: 'timed_choice',
              instructions: 'Elige rápido.',
              settings: {
                timeLimitSeconds: 45,
                questions: [
                  {
                    id: '44444444-4444-4444-8444-444444444401',
                    prompt: 'What color is the sky?',
                    options: [
                      { id: '55555555-5555-4555-8555-555555555501', text: 'Blue' },
                      { id: '55555555-5555-4555-8555-555555555502', text: 'Green' },
                    ],
                  },
                ],
              },
            },
          },
          answers: {},
          attemptToken: 'tok-kids-timed',
        },
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });

    // 1. OrderWordsGame Kids
    await page.goto('/actividad/att-kids-order');
    await expect(page.getByRole('heading', { level: 1, name: 'Build the Morning Sentence' })).toBeVisible();
    await assertSequentialHeadings(page, 'Kids OrderWordsGame');
    const orderBackLink = page.getByRole('main').getByRole('link', { name: 'Volver a juegos' });
    await expect(orderBackLink).toHaveAttribute('href', '/juegos');
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);

    // 2. DragDropGame Kids
    await page.goto('/actividad/att-kids-drag');
    await expect(page.getByRole('heading', { level: 1, name: 'Sort Fruits and Animals' })).toBeVisible();
    await assertSequentialHeadings(page, 'Kids DragDropGame');
    await expect(page.getByRole('main').getByRole('link', { name: 'Volver a juegos' })).toHaveAttribute('href', '/juegos');
    await expect(page.getByRole('main').getByText(/Arrastra o toca aquí/).first()).toBeVisible();
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);

    // 3. TimedChoiceGame Kids
    await page.goto('/actividad/att-kids-timed');
    await expect(page.getByRole('heading', { level: 1, name: 'Quick Color Trivia' })).toBeVisible();
    await assertSequentialHeadings(page, 'Kids TimedChoiceGame');
    await expect(page.getByRole('main').getByRole('link', { name: 'Volver a juegos' })).toHaveAttribute('href', '/juegos');
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
  });

  test('S05-08: Responsive docente sin recorte en /asignaciones (800×1280) y /estadisticas, /alumnos, /actividades, /grupos/[id] (390×844)', async ({
    page,
    context,
    baseURL,
  }) => {
    const token = `header.${Buffer.from(JSON.stringify({ role: 'teacher' })).toString('base64url')}.signature`;
    await addSessionCookie(context, token, baseURL);
    await mockTeacherAuth(page);

    await page.route('**/api/v1/groups?limit=100', (route) =>
      route.fulfill({
        json: {
          items: [{ id: 'grp-1', name: 'Kids Explorers A1', archivedAt: null, activeStudentCount: 10 }],
          total: 1,
        },
      }),
    );
    await page.route('**/api/v1/assignments?*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'asg-1',
              activity: {
                id: 'act-1',
                title: 'Daily Routines Practice',
                type: 'fill_blank',
                level: 'A1',
                version: 2,
                status: 'published',
              },
              group: { id: 'grp-1', name: 'Kids Explorers A1', archivedAt: null },
              opensAt: '2026-11-01T13:00:00.000Z',
              dueAt: '2026-11-30T23:00:00.000Z',
              cancelledAt: null,
              historicalStudentCount: null,
              availability: 'open',
              totalAttempts: 10,
              submittedAttempts: 8,
            },
          ],
          total: 1,
        },
      }),
    );

    // 1. /asignaciones a 800×1280 sin scroll horizontal
    await page.setViewportSize({ width: 800, height: 1280 });
    await page.goto('/asignaciones');
    const detailLink = page.getByRole('link', { name: /Ver detalle de asignación: Daily Routines Practice/ });
    await expect(detailLink).toBeVisible();
    const detailBox = await detailLink.boundingBox();
    expect(detailBox).not.toBeNull();
    expect(detailBox!.x + detailBox!.width).toBeLessThanOrEqual(800);
    const asgRegionOverflow = await page
      .locator('[role="region"][aria-labelledby="assignments-list-heading"]')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(asgRegionOverflow).toBeLessThanOrEqual(0);
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);

    // 2. /estadisticas a 390×844 sin recorte de pestañas
    await page.route('**/api/v1/stats/overview*', (route) =>
      route.fulfill({
        json: {
          period: { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' },
          organizationSummary: {
            totalApprovedStudents: 10,
            activeStudentsInPeriod: 8,
            averageScore: 4.1,
            completionRatePercent: 80,
            totalTimeSpentSeconds: 9000,
            inactiveAlertsCount: 0,
          },
          byLevel: [],
          byGroup: [],
          inactiveAlerts: [],
        },
      }),
    );
    await page.route('**/api/v1/stats/trends*', (route) =>
      route.fulfill({ json: { periodDays: 30, points: [] } }),
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/estadisticas');
    for (const tabName of ['Vista general', 'Leaderboard de Notas', 'Ranking de Juegos']) {
      const tab = page.getByRole('tab', { name: tabName });
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x, `/estadisticas tab ${tabName} left`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `/estadisticas tab ${tabName} right`).toBeLessThanOrEqual(390);
    }
    const statsTablistOverflow = await page.getByRole('tablist').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(statsTablistOverflow).toBeLessThanOrEqual(0);

    // 3. /alumnos a 390×844 sin recorte de pestañas
    await page.route('**/api/v1/students?*', (route) => route.fulfill({ json: { items: [], total: 0 } }));
    await page.route('**/api/v1/students/requests?*', (route) => route.fulfill({ json: { items: [], total: 0 } }));
    await page.route('**/api/v1/students/locked?*', (route) => route.fulfill({ json: { items: [], total: 0 } }));

    await page.goto('/alumnos');
    for (const tabLabel of [/Alumnos activos/, /Solicitudes de registro/, /Bloqueados/]) {
      const tab = page.getByRole('tab', { name: tabLabel });
      await expect(tab).toBeVisible();
      const box = await tab.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x, `/alumnos tab left`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `/alumnos tab right`).toBeLessThanOrEqual(390);
    }
    const studentsTablistOverflow = await page.getByRole('tablist').evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(studentsTablistOverflow).toBeLessThanOrEqual(0);

    // 4. /actividades a 390×844 con acciones dentro del viewport y sin pérdida de celdas ARIA
    await page.route('**/api/v1/activities?*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'act-g3-pub',
              title: 'Colors Fill Blank',
              type: 'fill_blank',
              level: 'A1',
              status: 'published',
              version: 1,
              createdAt: '2026-10-20T10:00:00Z',
              updatedAt: '2026-10-20T10:00:00Z',
            },
            {
              id: 'act-g3-draft',
              title: 'Draft Weekend Writing',
              type: 'open_question',
              level: 'A2',
              status: 'draft',
              version: 1,
              createdAt: '2026-10-21T10:00:00Z',
              updatedAt: '2026-10-21T10:00:00Z',
            },
          ],
          total: 2,
          offset: 0,
          limit: 100,
        },
      }),
    );

    await page.goto('/actividades');
    await expect(page.getByRole('main').getByRole('cell', { name: 'Completar espacios', exact: true })).toBeVisible();
    for (const actionLabel of [
      'Editar actividad: Colors Fill Blank',
      'Asignar actividad: Colors Fill Blank',
      'Eliminar borrador: Draft Weekend Writing',
    ]) {
      const action = page.getByRole('main').locator(`[aria-label="${actionLabel}"]`);
      await expect(action).toBeVisible();
      const box = await action.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x, `${actionLabel} left`).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width, `${actionLabel} right`).toBeLessThanOrEqual(390);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);

    // 5. /grupos/[id] a 390×844 sin scroll horizontal en la tabla de miembros
    await page.route('**/api/v1/groups/grp-1', (route) =>
      route.fulfill({
        json: { id: 'grp-1', name: 'Kids Explorers A1', activeStudentCount: 1, archivedAt: null },
      }),
    );
    await page.route('**/api/v1/groups/grp-1/members*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'std-m1',
              name: 'Camila Morales',
              email: 'camila@upwardenglish.local',
              level: 'A1',
              ageSegment: 'kids',
            },
          ],
          total: 1,
        },
      }),
    );

    await page.goto('/grupos/grp-1');
    await expect(page.getByRole('heading', { level: 1, name: 'Kids Explorers A1' })).toBeVisible();
    const memberRegionOverflow = await page
      .locator('[role="region"][aria-labelledby="group-members-title"]')
      .evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(memberRegionOverflow).toBeLessThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test('S05-11: Pulido de puntos finales, memoryGrid par (800×1280), migas únicas, fila de acciones, Exam Kids y config corrupta', async ({
    page,
    context,
    baseURL,
  }) => {
    // Parte A + E: Kids /inicio (retry sin "..", hero buttons en fila a 1280×800)
    await addSessionCookie(context, 'mock-kids-s05-11', baseURL);
    await mockStudentApis(page, makeStudentProfile('std-kids-11', 'kids', 'Lucía Méndez'));
    await page.route('**/api/v1/me/assignments*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'asg-retry-1',
              dueAt: '2026-12-20T20:00:00.000Z',
              effectiveDueAt: '2026-12-20T20:00:00.000Z',
              canStart: true,
              canContinue: false,
              retryAvailable: true,
              activity: {
                id: 'act-retry-1',
                title: 'Past Simple Review',
                type: 'fill_blank',
                level: 'A1',
              },
              latestAttempt: {
                id: 'att-prev-1',
                status: 'graded',
                score: 3.5,
                attemptNumber: 1,
              },
            },
          ],
          total: 1,
          offset: 0,
          limit: 20,
        },
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/inicio');

    const kidsRetryCallout = page.getByText(/Tu profesora te habilitó un nuevo intento/);
    await expect(kidsRetryCallout).toBeVisible();
    const kidsRetryText = (await kidsRetryCallout.innerText()).trim();
    expect(kidsRetryText).not.toContain('..');
    expect(kidsRetryText).toMatch(/\.$/);

    const gamesBtn = page.getByRole('link', { name: /Ir al campamento de juegos/ });
    const feedbackBtn = page.getByRole('link', { name: /Ver mi feedback/ });
    const gamesBox = await gamesBtn.boundingBox();
    const feedbackBox = await feedbackBtn.boundingBox();
    expect(gamesBox).not.toBeNull();
    expect(feedbackBox).not.toBeNull();
    expect(gamesBox!.height).toBeGreaterThanOrEqual(48);
    expect(feedbackBox!.height).toBeGreaterThanOrEqual(48);
    expect(Math.abs(gamesBox!.y - feedbackBox!.y)).toBeLessThanOrEqual(4);

    // Parte D: Kids Exam (Pregunta 1 sin "(Peso:") y config inválida con ErrorState
    await page.route('**/api/v1/attempts/att-kids-exam', (route) =>
      route.fulfill({
        json: {
          attempt: {
            id: 'att-kids-exam',
            assignmentId: 'asg-exam-1',
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-kids-exam',
            title: 'Unit 2 Mini Check',
            type: 'exam',
            level: 'A1',
            config: {
              items: [
                {
                  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
                  weight: 50,
                  prompt: 'She {{bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1}} at home.',
                  blanks: [
                    {
                      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
                      options: [
                        { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1', text: 'is' },
                        { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2', text: 'are' },
                      ],
                    },
                  ],
                },
                {
                  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
                  weight: 50,
                  prompt: 'They {{bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2}} happy.',
                  blanks: [
                    {
                      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
                      options: [
                        { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3', text: 'are' },
                        { id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4', text: 'is' },
                      ],
                    },
                  ],
                },
              ],
            },
          },
          answers: {},
          attemptToken: 'tok-exam',
        },
      }),
    );

    await page.goto('/actividad/att-kids-exam');
    await expect(page.getByRole('main').getByText('Pregunta 1', { exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByText(/\(Peso:/)).toHaveCount(0);

    await page.route('**/api/v1/attempts/att-kids-broken', (route) =>
      route.fulfill({
        json: {
          attempt: {
            id: 'att-kids-broken',
            assignmentId: 'asg-broken-1',
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-kids-broken',
            title: 'Broken Activity Config',
            type: 'exam',
            level: 'A1',
            config: {
              items: [{ id: 'not-a-uuid' }],
            },
          },
          answers: {},
          attemptToken: 'tok-broken',
        },
      }),
    );

    await page.goto('/actividad/att-kids-broken');
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entregar actividad' })).toHaveCount(0);

    // Parte A (Teens) + B (Teens MemoryGrid 800×1280)
    await mockStudentApis(page, makeStudentProfile('std-teens-11', 'teens', 'Valentina Cruz'));
    await page.route('**/api/v1/me/assignments*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'asg-retry-teens',
              dueAt: '2026-12-20T20:00:00.000Z',
              effectiveDueAt: '2026-12-20T20:00:00.000Z',
              canStart: true,
              canContinue: false,
              retryAvailable: true,
              activity: {
                id: 'act-retry-t',
                title: 'Essay Connector Practice',
                type: 'fill_blank',
                level: 'B1',
              },
              latestAttempt: {
                id: 'att-prev-t',
                status: 'graded',
                score: 3.8,
                attemptNumber: 1,
              },
            },
          ],
          total: 1,
          offset: 0,
          limit: 20,
        },
      }),
    );

    await page.goto('/inicio');
    const teensRetryCallout = page.getByText(/Tu profesora habilitó un nuevo intento/);
    await expect(teensRetryCallout).toBeVisible();
    const teensRetryText = (await teensRetryCallout.innerText()).trim();
    expect(teensRetryText).not.toContain('..');
    expect(teensRetryText).toMatch(/\.$/);

    await page.route('**/api/v1/attempts/att-teens-mem', (route) =>
      route.fulfill({
        json: {
          attempt: {
            id: 'att-teens-mem',
            assignmentId: null,
            attemptNumber: 1,
            status: 'in_progress',
          },
          activity: {
            id: 'act-teens-mem',
            title: 'Phrasal Memory Pairs',
            type: 'game',
            level: 'B1',
            config: {
              type: 'game',
              mechanic: 'memory',
              instructions: 'Encuentra las parejas.',
              settings: {
                cards: [
                  { id: '66666666-6666-4666-8666-666666666601', text: 'Look up' },
                  { id: '66666666-6666-4666-8666-666666666602', text: 'Search' },
                  { id: '66666666-6666-4666-8666-666666666603', text: 'Give up' },
                  { id: '66666666-6666-4666-8666-666666666604', text: 'Quit' },
                ],
              },
            },
          },
          answers: {},
          attemptToken: 'tok-mem',
        },
      }),
    );

    await page.setViewportSize({ width: 800, height: 1280 });
    await page.goto('/actividad/att-teens-mem');
    await expect(page.getByRole('button', { name: 'Empezar ahora' })).toBeVisible();
    const memoryCols = await page.locator('main [data-theme="teens"]').evaluate((root) => {
      const grids = Array.from(root.querySelectorAll('div')).filter((el) => {
        const style = window.getComputedStyle(el);
        return style.display === 'grid' && el.querySelectorAll('button[data-state]').length === 4;
      });
      const grid = grids[0];
      if (!grid) return -1;
      return window.getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).length;
    });
    expect([2, 4]).toContain(memoryCols);

    // Parte C: Docente /actividades/nueva sin doble breadcrumb y fila de acciones en /actividades a 1280×800
    const teacherToken = `header.${Buffer.from(JSON.stringify({ role: 'teacher' })).toString('base64url')}.signature`;
    await addSessionCookie(context, teacherToken, baseURL);
    await mockTeacherAuth(page);
    await page.route('**/api/v1/activities?*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'act-draft-row',
              title: 'Draft Sentence Practice',
              type: 'open_question',
              level: 'A2',
              status: 'draft',
              version: 1,
              createdAt: '2026-10-21T10:00:00Z',
              updatedAt: '2026-10-21T10:00:00Z',
            },
          ],
          total: 1,
          offset: 0,
          limit: 100,
        },
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades/nueva');
    await expect(page.getByRole('navigation', { name: 'Ruta actual' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Migas de pan de la actividad' })).toHaveCount(0);

    await page.goto('/actividades');
    const draftRow = page.getByRole('row').filter({ hasText: 'Draft Sentence Practice' });
    const editBox = await draftRow.getByRole('link', { name: 'Editar actividad: Draft Sentence Practice' }).boundingBox();
    const deleteBox = await draftRow.getByRole('button', { name: 'Eliminar borrador: Draft Sentence Practice' }).boundingBox();
    expect(editBox).not.toBeNull();
    expect(deleteBox).not.toBeNull();
    expect(Math.abs(editBox!.y - deleteBox!.y)).toBeLessThanOrEqual(4);
  });
});
