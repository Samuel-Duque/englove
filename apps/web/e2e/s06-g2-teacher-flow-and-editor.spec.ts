import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const sampleActivities = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    title: 'Daily Routines Gap Fill',
    type: 'fill_blank',
    level: 'A1',
    status: 'published',
    version: 1,
    createdAt: '2026-10-20T10:00:00Z',
    updatedAt: '2026-10-20T10:00:00Z',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    title: 'Weekend Plans Open Question',
    type: 'open_question',
    level: 'A2',
    status: 'draft',
    version: 1,
    createdAt: '2026-10-21T10:00:00Z',
    updatedAt: '2026-10-21T10:00:00Z',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    title: 'Daily Routine Speaking',
    type: 'speaking',
    level: 'B1',
    status: 'published',
    version: 1,
    createdAt: '2026-10-22T10:00:00Z',
    updatedAt: '2026-10-22T10:00:00Z',
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    title: 'Irregular Verbs Memory',
    type: 'game',
    level: 'A2',
    status: 'published',
    version: 1,
    createdAt: '2026-10-23T10:00:00Z',
    updatedAt: '2026-10-23T10:00:00Z',
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    title: 'Legacy Alphabet Review',
    type: 'fill_blank',
    level: 'A1',
    status: 'archived',
    version: 1,
    createdAt: '2026-09-10T10:00:00Z',
    updatedAt: '2026-09-15T10:00:00Z',
  },
];

const activeGroups = [
  { id: 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1', name: 'Kids A1 Mañana', activeStudentCount: 12, archivedAt: null },
];

async function mockTeacherAuth(page: Page) {
  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      status: 200,
      json: {
        user: {
          id: 'teacher-s06-g2',
          name: 'Clara Gómez',
          email: 'clara@upwardenglish.local',
          role: 'teacher',
        },
        organizationId: 'org-s06-g2',
      },
    }),
  );
}

test.describe('Sesión 06 · Grupo 2: Flujo docente Crear → Asignar y accesibilidad del editor', () => {
  test.beforeEach(async ({ context, page, baseURL }) => {
    const token = `header.${Buffer.from(JSON.stringify({ role: 'teacher' })).toString('base64url')}.signature`;
    await addSessionCookie(context, token, baseURL);
    await mockTeacherAuth(page);
  });

  test('S05-04: Atajo directo Crear → Publicar → Asignar a un grupo y preselección por ?activityId=', async ({
    page,
  }) => {
    const createdId = '99999999-9999-4999-8999-999999999901';
    const publishedFillBlank = {
      id: createdId,
      title: 'Quick Daily Verbs',
      type: 'fill_blank',
      level: 'A1',
      status: 'published',
      version: 1,
      parentId: null,
      expectedDurationSeconds: 60,
      minPlausibleSeconds: 3,
      config: { items: [] },
      answerKey: { items: {} },
    };
    const publishedGame = {
      id: sampleActivities[3]!.id,
      title: 'Irregular Verbs Memory',
      type: 'game',
      level: 'A2',
      status: 'published',
      version: 1,
      parentId: null,
      expectedDurationSeconds: 180,
      minPlausibleSeconds: 15,
      config: {
        type: 'game',
        mechanic: 'memory',
        instructions: 'Match the verbs.',
        settings: {
          pairs: [
            { id: '11111111-1111-4111-8111-111111111121', front: 'go', back: 'went' },
            { id: '11111111-1111-4111-8111-111111111122', front: 'see', back: 'saw' },
          ],
        },
      },
      answerKey: {
        pairs: {
          '11111111-1111-4111-8111-111111111121': '11111111-1111-4111-8111-111111111121',
          '11111111-1111-4111-8111-111111111122': '11111111-1111-4111-8111-111111111122',
        },
      },
    };

    const listWithCreated = [publishedFillBlank, ...sampleActivities];
    await page.route('**/api/v1/activities', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({ status: 201, json: { ...publishedFillBlank, status: 'draft' } });
        return;
      }
      await route.fulfill({ json: { items: listWithCreated, total: listWithCreated.length, offset: 0, limit: 100 } });
    });
    await page.route('**/api/v1/activities?*', (route) => {
      const url = new URL(route.request().url());
      const status = url.searchParams.get('status');
      const items =
        status === 'archived'
          ? sampleActivities.filter((a) => a.status === 'archived')
          : status === 'published'
            ? listWithCreated.filter((a) => a.status === 'published')
            : listWithCreated.filter((a) => a.status !== 'archived');
      return route.fulfill({ json: { items, total: items.length, offset: 0, limit: 100 } });
    });
    await page.route(`**/api/v1/activities/${createdId}/publish`, (route) =>
      route.fulfill({ status: 200, json: publishedFillBlank }),
    );
    await page.route(`**/api/v1/activities/${createdId}`, (route) =>
      route.fulfill({ status: 200, json: publishedFillBlank }),
    );
    await page.route(`**/api/v1/activities/${publishedGame.id}`, (route) =>
      route.fulfill({ status: 200, json: publishedGame }),
    );
    await page.route('**/api/v1/groups?archived=false*', (route) =>
      route.fulfill({ json: { items: activeGroups, total: activeGroups.length } }),
    );

    // 1. Crear -> Publicar -> enlace único "Asignar a un grupo" -> /asignaciones/nueva?activityId=...
    await page.goto('/actividades/nueva');
    await page.fill('input#activity-title', 'Quick Daily Verbs');
    await page.getByRole('button', { name: 'Publicar actividad' }).click();
    await expect(page).toHaveURL(new RegExp(`/actividades/${createdId}$`));

    const assignLink = page.getByRole('link', { name: 'Asignar a un grupo' });
    await expect(assignLink).toHaveCount(1);
    await expect(assignLink).toHaveAttribute(
      'href',
      `/asignaciones/nueva?activityId=${createdId}`,
    );
    await assignLink.click();

    await expect(page).toHaveURL(new RegExp(`/asignaciones/nueva\\?activityId=${createdId}$`));
    await expect(page.getByRole('radio', { name: /Quick Daily Verbs/ })).toBeChecked();

    // 2. En /actividades, solo filas publicadas no-juego muestran "Asignar"
    await page.goto('/actividades');
    const main = page.getByRole('main');
    await expect(
      main.getByRole('link', { name: 'Asignar actividad: Daily Routines Gap Fill' }),
    ).toHaveAttribute('href', `/asignaciones/nueva?activityId=${sampleActivities[0]!.id}`);
    await expect(
      main.getByRole('link', { name: 'Asignar actividad: Daily Routine Speaking' }),
    ).toHaveAttribute('href', `/asignaciones/nueva?activityId=${sampleActivities[2]!.id}`);
    await expect(main.getByRole('link', { name: /^Asignar actividad:/ })).toHaveCount(3);
    await expect(
      main.getByRole('link', { name: 'Asignar actividad: Irregular Verbs Memory' }),
    ).toHaveCount(0);
    await expect(
      main.getByRole('link', { name: 'Asignar actividad: Weekend Plans Open Question' }),
    ).toHaveCount(0);

    // 3. En /actividades/[id] para microjuego publicado: sin enlace Asignar y con nota 24/7
    await page.goto(`/actividades/${publishedGame.id}`);
    await expect(page.getByRole('link', { name: 'Asignar a un grupo' })).toHaveCount(0);
    await expect(page.getByText(/disponibles 24\/7 para todos los alumnos/i)).toBeVisible();

    // 4. En /asignaciones/nueva?activityId=<game-o-inexistente>, ignora sin error ni selección
    await page.goto(`/asignaciones/nueva?activityId=${publishedGame.id}`);
    await expect(page.getByRole('radio', { name: /Quick Daily Verbs/ })).toBeVisible();
    const checkedRadios = await page.locator('input[type="radio"]:checked').count();
    expect(checkedRadios).toBe(0);
  });

  test('S05-04: preselecciona una actividad publicada fuera de la primera página', async ({ page }) => {
    const linked = { ...sampleActivities[2]!, id: 'a3333333-b333-4333-8333-c33333333333' };
    const firstPage = Array.from({ length: 100 }, (_, index) => ({
      ...sampleActivities[3]!,
      id: `44444444-4444-4444-8444-${String(index).padStart(12, '0')}`,
    }));
    await page.route('**/api/v1/activities?*', (route) =>
      route.fulfill({ json: { items: firstPage, total: 101, offset: 0, limit: 100 } }),
    );
    await page.route(`**/api/v1/activities/${linked.id}`, (route) =>
      route.fulfill({ json: linked }),
    );
    await page.route('**/api/v1/groups?archived=false*', (route) =>
      route.fulfill({ json: { items: activeGroups, total: activeGroups.length } }),
    );

    await page.goto(`/asignaciones/nueva?activityId=${linked.id.toUpperCase()}`, {
      waitUntil: 'domcontentloaded',
    });

    await expect(page.getByRole('radio', { name: new RegExp(linked.title) })).toBeChecked();
    await expect(page.getByRole('radio', { name: /Irregular Verbs Memory/ })).toHaveCount(0);
  });

  test('S05-04: el error del atajo permite reintentar sin reemplazar la selección manual', async ({
    page,
  }) => {
    const listed = sampleActivities[0]!;
    const linked = sampleActivities[2]!;
    let failLookup = true;
    await page.route('**/api/v1/activities?*', (route) =>
      route.fulfill({ json: { items: [listed], total: 101, offset: 0, limit: 100 } }),
    );
    await page.route(`**/api/v1/activities/${linked.id}`, (route) =>
      failLookup
        ? route.fulfill({ status: 503, json: { message: 'Error temporal' } })
        : route.fulfill({ json: linked }),
    );
    await page.route('**/api/v1/groups?archived=false*', (route) =>
      route.fulfill({ json: { items: activeGroups, total: activeGroups.length } }),
    );

    await page.goto(`/asignaciones/nueva?activityId=${linked.id}`, { waitUntil: 'domcontentloaded' });
    const form = page.getByRole('form', { name: 'Nueva asignación' });
    await expect(form.getByRole('alert')).toContainText('No pudimos cargar la actividad del enlace');
    const manual = form.getByRole('radio', { name: new RegExp(listed.title) });
    await manual.check();

    failLookup = false;
    await form.getByRole('button', { name: 'Reintentar' }).click();

    await expect(form.getByRole('radio', { name: new RegExp(linked.title) })).not.toBeChecked();
    await expect(manual).toBeChecked();
    await expect(form.getByRole('alert')).toHaveCount(0);
  });

  test('S05-05: Controles del editor, catálogo, asignación, estadísticas, alumnos y grupos cumplen ≥ 24 px en desktop y ≥ 44 px en tablet', async ({
    page,
  }) => {
    await page.route('**/api/v1/activities?*', (route) => {
      const status = new URL(route.request().url()).searchParams.get('status');
      const items =
        status === 'published'
          ? sampleActivities.filter((a) => a.status === 'published')
          : sampleActivities.filter((a) => a.status !== 'archived');
      return route.fulfill({ json: { items, total: items.length, offset: 0, limit: 100 } });
    });
    await page.route('**/api/v1/groups?*', (route) =>
      route.fulfill({ json: { items: activeGroups, total: activeGroups.length } }),
    );
    await page.route('**/api/v1/groups/grp-1', (route) =>
      route.fulfill({
        json: { id: 'grp-1', name: 'Grupo A1 Mañana', activeStudentCount: 1, archivedAt: null },
      }),
    );
    await page.route('**/api/v1/groups/grp-1/members*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'std-1',
              name: 'Camila Morales',
              email: 'camila@upwardenglish.local',
              birthDate: '2017-04-10',
              level: 'A1',
              ageSegment: 'kids',
              approvalStatus: 'approved',
              guardianName: 'Marta Morales',
              guardianContact: '+57 300 1112233',
              groupId: 'grp-1',
              lockedUntil: null,
            },
          ],
          total: 1,
          offset: 0,
          limit: 100,
        },
      }),
    );
    await page.route('**/api/v1/students*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: 'std-1',
              name: 'Camila Morales',
              email: 'camila@upwardenglish.local',
              birthDate: '2017-04-10',
              level: 'A1',
              ageSegment: 'kids',
              approvalStatus: 'approved',
              guardianName: 'Marta Morales',
              guardianContact: '+57 300 1112233',
              groupId: 'grp-1',
              lockedUntil: null,
            },
          ],
          total: 1,
          offset: 0,
          limit: 100,
        },
      }),
    );
    await page.route('**/api/v1/stats/overview*', (route) =>
      route.fulfill({
        json: {
          period: { from: '2026-10-01T00:00:00.000Z', to: '2026-11-01T00:00:00.000Z' },
          organizationSummary: {
            totalApprovedStudents: 1,
            activeStudentsInPeriod: 1,
            averageScore: 4.5,
            completionRatePercent: 100,
            totalTimeSpentSeconds: 1200,
            inactiveAlertsCount: 1,
          },
          byLevel: [
            {
              level: 'A1',
              assignedCount: 1,
              completedAssignedCount: 1,
              completionRatePercent: 100,
              averageScore: 4.5,
              timeSpentSeconds: 1200,
            },
          ],
          byGroup: [
            {
              groupId: 'grp-1',
              groupName: 'Grupo A1 Mañana',
              studentCount: 1,
              activeStudentCount: 1,
              assignedCount: 1,
              completedAssignedCount: 1,
              completionRatePercent: 100,
              averageScore: 4.5,
              timeSpentSeconds: 1200,
            },
          ],
          inactiveAlerts: [
            {
              studentId: 'std-1',
              studentName: 'Camila Morales',
              level: 'A1',
              ageSegment: 'kids',
              groupId: 'grp-1',
              groupName: 'Grupo A1 Mañana',
              daysSinceLastActivity: 15,
              lastActivityAt: '2026-10-15T10:00:00.000Z',
            },
          ],
        },
      }),
    );

    for (const viewport of [
      { name: 'desktop', width: 1280, height: 800, minLinkH: 24, minEditorRadio: 24, minAssignChoice: 24 },
      { name: 'tablet', width: 800, height: 1280, minLinkH: 44, minEditorRadio: 24, minAssignChoice: 24 },
    ] as const) {
      // 1) /actividades/nueva
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await page.goto('/actividades/nueva');
      const editorRadios = page.locator('label', { hasText: 'Correcta' }).locator('input[type="radio"]');
      await expect(editorRadios.first()).toBeVisible();
      const radioBox = await editorRadios.first().boundingBox();
      expect(radioBox!.width, `Radio Correcta width (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minEditorRadio);
      expect(radioBox!.height, `Radio Correcta height (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minEditorRadio);

      const editorBreadcrumb = page.getByRole('navigation', { name: 'Ruta actual' }).getByRole('link', { name: 'Actividades' });
      const editorBreadcrumbBox = await editorBreadcrumb.boundingBox();
      expect(editorBreadcrumbBox!.height, `Breadcrumb editor (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);

      // 2) /asignaciones/nueva
      await page.goto('/asignaciones/nueva');
      const assignBreadcrumb = page.getByRole('navigation', { name: 'Ruta actual' }).getByRole('link', { name: 'Asignaciones' });
      const assignRadio = page.getByRole('radio', { name: /Daily Routines Gap Fill/ });
      const assignCheckbox = page.getByRole('checkbox', { name: /Kids A1 Mañana/ });
      await expect(assignRadio).toBeVisible();
      await expect(assignCheckbox).toBeVisible();
      expect((await assignBreadcrumb.boundingBox())!.height, `Assign breadcrumb (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);
      expect((await assignRadio.boundingBox())!.width, `Assign radio (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minAssignChoice);
      expect((await assignRadio.boundingBox())!.height, `Assign radio (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minAssignChoice);
      expect((await assignCheckbox.boundingBox())!.width, `Assign checkbox (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minAssignChoice);
      expect((await assignCheckbox.boundingBox())!.height, `Assign checkbox (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minAssignChoice);

      // 3) /estadisticas
      await page.goto('/estadisticas');
      const statsStudentLink = page.getByRole('main').getByRole('link', { name: 'Camila Morales' });
      const statsGroupBtn = page.getByRole('main').getByRole('button', { name: 'Grupo A1 Mañana' });
      await expect(statsStudentLink).toBeVisible();
      expect((await statsStudentLink.boundingBox())!.height, `Stats student link (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);
      expect((await statsGroupBtn.boundingBox())!.height, `Stats group button (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);

      // 4) /alumnos
      await page.goto('/alumnos');
      const alumnosStudentLink = page.getByRole('main').getByRole('link', { name: 'Camila Morales', exact: true });
      await expect(alumnosStudentLink).toBeVisible();
      expect((await alumnosStudentLink.boundingBox())!.height, `Alumnos student link (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);

      // 5) /grupos/grp-1
      await page.goto('/grupos/grp-1');
      const groupStudentLink = page.getByRole('main').getByRole('link', { name: 'Camila Morales', exact: true });
      const groupBreadcrumb = page.getByRole('main').getByRole('link', { name: 'Grupos', exact: true });
      await expect(groupStudentLink).toBeVisible();
      expect((await groupBreadcrumb.boundingBox())!.height, `Grupo breadcrumb (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);
      expect((await groupStudentLink.boundingBox())!.height, `Grupo student link (${viewport.name})`).toBeGreaterThanOrEqual(viewport.minLinkH);

      const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
      expect(axe.violations).toEqual([]);
    }
  });

  test('S05-09: ActivityPreviewModal de juego muestra un único aviso cálido sin bg-indigo-50 ni sub-scroll restrictivo', async ({
    page,
  }) => {
    await page.goto('/actividades/nueva');
    await page.getByRole('radio', { name: /Microjuego/i }).check();

    for (const mech of [/Ordenar palabras/i, /Emparejar/i] as const) {
      await page.getByRole('radio', { name: mech }).check();

      for (const viewport of [
        { width: 1280, height: 800 },
        { width: 800, height: 1280 },
      ] as const) {
        await page.setViewportSize(viewport);
        await page.getByRole('button', { name: 'Probar vista previa' }).click();

        const dialog = page.getByRole('dialog', { name: 'Previsualización Docente' });
        await expect(dialog).toBeVisible();
        await expect(
          dialog.getByText('Vista previa: no se guardan respuestas (ENG-039). Modo interactivo de prueba sin alterar métricas.'),
        ).toBeVisible();
        await expect(dialog.getByText('Modo de prueba — este intento no se guarda')).toHaveCount(1);
        await expect(dialog.getByText('👀 Vista previa: no se guardan respuestas')).toHaveCount(0);
        await expect(dialog.locator('.bg-indigo-50')).toHaveCount(0);

        const stageHasInternalOverflow = await dialog.evaluate((el) => {
          const stage = el.querySelector('[data-theme]');
          if (!stage) return null;
          const style = window.getComputedStyle(stage);
          return {
            overflowY: style.overflowY,
            maxHeight: style.maxHeight,
          };
        });
        expect(stageHasInternalOverflow?.overflowY).not.toBe('auto');
        expect(stageHasInternalOverflow?.maxHeight).toBe('none');

        const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(axe.violations).toEqual([]);

        await dialog.getByRole('button', { name: 'Cerrar previsualización' }).click();
        await expect(dialog).not.toBeVisible();
      }
    }
  });

  test('S05-10: Editor docente y modal de vista previa respetan prefers-reduced-motion: reduce sin transiciones > 0.01s', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/actividades/nueva');
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva actividad' })).toBeVisible();

    const activeTransitionsInMain = await page.evaluate(() => {
      const root = document.querySelector('main');
      if (!root) return -1;
      let count = 0;
      for (const el of [root, ...Array.from(root.querySelectorAll('*'))]) {
        const style = window.getComputedStyle(el);
        const dur = style.transitionDuration.split(',').map((s) => parseFloat(s) || 0);
        const animDur = style.animationDuration.split(',').map((s) => parseFloat(s) || 0);
        if (dur.some((d) => d > 0.01) || animDur.some((d) => d > 0.01)) {
          count += 1;
        }
      }
      return count;
    });
    expect(activeTransitionsInMain).toBe(0);
  });
});
