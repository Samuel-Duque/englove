import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addSessionCookie } from './session';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize } from './helpers/assertions';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const ANN_1_ID = '33333333-3333-4333-8333-333333333331';
const ANN_2_ID = '33333333-3333-4333-8333-333333333332';
const PDF_ATT_ID = '44444444-4444-4444-8444-444444444441';

const teacherToken = `header.${Buffer.from(
  JSON.stringify({ role: 'teacher', exp: Math.floor(Date.now() / 1000) + 3600 }),
).toString('base64url')}.sig`;

const studentToken = `header.${Buffer.from(
  JSON.stringify({ role: 'student', exp: Math.floor(Date.now() / 1000) + 3600 }),
).toString('base64url')}.sig`;

function buildTeacherAnnouncement(overrides: Record<string, unknown> = {}) {
  return {
    id: ANN_1_ID,
    title: 'Recordatorio de clase del viernes',
    body: 'Traer el cuaderno de vocabulario y revisar el PDF adjunto.',
    targetScope: 'all',
    targetGroups: [],
    targetStudents: [],
    links: [{ url: 'https://upwardenglish.app', label: 'Guía de repaso' }],
    attachments: [
      {
        id: PDF_ATT_ID,
        kind: 'pdf',
        originalFilename: 'guia-unidad-2.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 245760,
        width: null,
        height: null,
        previewUrl: null,
      },
    ],
    isPinned: true,
    pinnedAt: '2026-12-23T12:00:00.000Z',
    editedAt: null,
    createdAt: '2026-12-23T12:00:00.000Z',
    updatedAt: '2026-12-23T12:00:00.000Z',
    readCount: 1,
    totalRecipientsCount: 2,
    ...overrides,
  };
}

function buildStudentAnnouncement(overrides: Record<string, unknown> = {}) {
  return {
    id: ANN_1_ID,
    title: 'Recordatorio de clase del viernes',
    body: 'Traer el cuaderno de vocabulario y revisar el PDF adjunto.',
    authorName: 'Prof. Laura Méndez',
    links: [{ url: 'https://upwardenglish.app', label: 'Guía de repaso' }],
    attachments: [
      {
        id: PDF_ATT_ID,
        kind: 'pdf',
        originalFilename: 'guia-unidad-2.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 245760,
        width: null,
        height: null,
        previewUrl: null,
      },
    ],
    isPinned: true,
    pinnedAt: '2026-12-23T12:00:00.000Z',
    editedAt: null,
    createdAt: '2026-12-23T12:00:00.000Z',
    isRead: false,
    readAt: null,
    ...overrides,
  };
}

async function setupTeacherMocks(page: Page) {
  let announcementsEnabled = true;
  let items: Array<Record<string, unknown>> = [buildTeacherAnnouncement()];

  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        user: { id: 'tch-1', name: 'Prof. Laura Méndez', email: 'laura@upwardenglish.app', role: 'teacher' },
        organizationId: 'org-1',
      },
    }),
  );
  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({
      json: {
        flags: { games: true, extra_content: true, announcements: announcementsEnabled },
        config: {
          passing_score: 3,
          retention_days: 30,
          pending_upload_ttl_days: 7,
          ungraded_reminder_days: 3,
        },
      },
    }),
  );
  await page.route('**/api/v1/feature-flags/announcements', async (route) => {
    const body = route.request().postDataJSON() as { enabled: boolean };
    announcementsEnabled = body.enabled;
    await route.fulfill({ json: { key: 'announcements', enabled: announcementsEnabled } });
  });
  await page.route('**/api/v1/groups?archived=false&limit=100', (route) =>
    route.fulfill({
      json: {
        items: [{ id: GROUP_ID, name: 'Kids A1 Explorers', archivedAt: null, activeStudentCount: 2 }],
        total: 1,
      },
    }),
  );
  await page.route(`**/api/v1/groups/${GROUP_ID}`, (route) =>
    route.fulfill({
      json: { id: GROUP_ID, name: 'Kids A1 Explorers', archivedAt: null, activeStudentCount: 2 },
    }),
  );
  await page.route(`**/api/v1/groups/${GROUP_ID}/members*`, (route) =>
    route.fulfill({
      json: {
        items: [{ id: STUDENT_ID, name: 'Ana Kids', approvalStatus: 'approved' }],
        total: 1,
      },
    }),
  );
  await page.route('**/api/v1/students?limit=100', (route) =>
    route.fulfill({
      json: {
        items: [{ id: STUDENT_ID, name: 'Ana Kids', approvalStatus: 'approved', groupId: GROUP_ID }],
        total: 1,
      },
    }),
  );
  await page.route('**/api/v1/announcements?*', (route) =>
    route.fulfill({
      json: {
        items,
        total: items.length,
        pinnedCount: items.filter((i) => i.isPinned).length,
        maxPinned: 3,
        maxAnnouncements: 500,
      },
    }),
  );
  await page.route('**/api/v1/announcements', async (route) => {
    if (route.request().method() === 'POST') {
      const payload = route.request().postDataJSON() as {
        title?: string | null;
        body: string;
        targetScope: 'all' | 'targeted';
        isPinned?: boolean;
      };
      const created = buildTeacherAnnouncement({
        id: ANN_2_ID,
        title: payload.title ?? null,
        body: payload.body,
        targetScope: payload.targetScope,
        isPinned: Boolean(payload.isPinned),
        readCount: 0,
      });
      items = [created, ...items];
      await route.fulfill({ status: 201, json: created });
      return;
    }
    await route.continue();
  });
  await page.route(`**/api/v1/announcements/${ANN_1_ID}/reads`, (route) =>
    route.fulfill({
      json: {
        announcementId: ANN_1_ID,
        readCount: 1,
        totalRecipientsCount: 2,
        readBy: [
          {
            studentId: STUDENT_ID,
            studentName: 'Ana Kids',
            groupName: 'Kids A1 Explorers',
            readAt: '2026-12-23T14:00:00.000Z',
          },
        ],
        unreadBy: [
          {
            studentId: '22222222-2222-4222-8222-222222222223',
            studentName: 'Lucas Explorador',
            groupName: 'Kids A1 Explorers',
          },
        ],
      },
    }),
  );
  await page.route(`**/api/v1/announcements/${ANN_1_ID}/pin`, async (route) => {
    const body = route.request().postDataJSON() as { isPinned: boolean };
    if (body.isPinned) {
      await route.fulfill({
        status: 409,
        json: {
          statusCode: 409,
          code: 'ANNOUNCEMENT_PIN_LIMIT_REACHED',
          message: 'Ya tienes 3 avisos fijados. Quita el fijado de uno para fijar este.',
        },
      });
      return;
    }
    items = items.map((i) => (i.id === ANN_1_ID ? { ...i, isPinned: false } : i));
    await route.fulfill({ json: items.find((i) => i.id === ANN_1_ID) });
  });
  await page.route(`**/api/v1/announcements/${ANN_1_ID}`, async (route) => {
    if (route.request().method() === 'DELETE') {
      items = items.filter((i) => i.id !== ANN_1_ID);
      await route.fulfill({ status: 204 });
      return;
    }
    if (route.request().method() === 'PATCH') {
      const payload = route.request().postDataJSON() as { body?: string; title?: string | null };
      items = items.map((i) =>
        i.id === ANN_1_ID
          ? {
              ...i,
              title: payload.title !== undefined ? payload.title : i.title,
              body: payload.body ?? i.body,
              editedAt: '2026-12-23T15:00:00.000Z',
            }
          : i,
      );
      await route.fulfill({ json: items.find((i) => i.id === ANN_1_ID) });
      return;
    }
    await route.fulfill({ json: items.find((i) => i.id === ANN_1_ID) });
  });
}

async function setupStudentMocks(
  page: Page,
  ageSegment: 'kids' | 'teens',
  options?: { announcementsEnabled?: boolean },
) {
  const announcementsEnabled = options?.announcementsEnabled ?? true;
  let items: Array<Record<string, unknown>> = [buildStudentAnnouncement()];

  await page.addInitScript(() => {
    Object.defineProperties(window.speechSynthesis, {
      getVoices: { value: () => [{ lang: 'es-CO' }] },
      speak: { value: () => undefined },
      cancel: { value: () => undefined },
    });
  });

  const userPayload = {
    user: {
      id: `usr-${ageSegment}`,
      name: ageSegment === 'kids' ? 'Ana Kids' : 'Mateo Teens',
      email: `${ageSegment}@upwardenglish.app`,
      role: 'student',
    },
    student: {
      id: STUDENT_ID,
      ageSegment,
      canSwitchInterface: false,
      level: ageSegment === 'kids' ? 'A1' : 'B1',
    },
    organizationId: 'org-1',
  };

  await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
    route.fulfill({ json: userPayload }),
  );
  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({
      json: {
        flags: { games: true, extra_content: true, announcements: announcementsEnabled },
      },
    }),
  );
  await page.route('**/api/v1/me/assignments', (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.route('**/api/v1/me/games', (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.route('**/api/v1/me/progress', (route) =>
    route.fulfill({
      json: {
        streak: { weeks: 2, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0 },
        badges: [],
        recentEvents: [],
      },
    }),
  );
  await page.route('**/api/v1/me/announcements/unread-count', (route) => {
    if (!announcementsEnabled) {
      return route.fulfill({
        status: 403,
        json: { statusCode: 403, code: 'ANNOUNCEMENTS_DISABLED', message: 'Deshabilitado' },
      });
    }
    return route.fulfill({
      json: { unreadCount: items.filter((i) => !i.isRead).length },
    });
  });
  await page.route('**/api/v1/me/announcements?*', (route) => {
    if (!announcementsEnabled) {
      return route.fulfill({
        status: 403,
        json: { statusCode: 403, code: 'ANNOUNCEMENTS_DISABLED', message: 'Deshabilitado' },
      });
    }
    return route.fulfill({
      json: {
        items,
        total: items.length,
        unreadCount: items.filter((i) => !i.isRead).length,
      },
    });
  });
  await page.route(`**/api/v1/me/announcements/${ANN_1_ID}/read`, (route) => {
    items = items.map((i) =>
      i.id === ANN_1_ID ? { ...i, isRead: true, readAt: '2026-12-23T16:00:00.000Z' } : i,
    );
    return route.fulfill({
      json: { announcementId: ANN_1_ID, readAt: '2026-12-23T16:00:00.000Z' },
    });
  });
  await page.route(`**/api/v1/me/announcements/${ANN_1_ID}/attachments/${PDF_ATT_ID}/url*`, (route) =>
    route.fulfill({
      json: {
        url: 'https://mock-bucket.r2.cloudflarestorage.com/guia-unidad-2.pdf?X-Amz-Signature=ok',
        expiresInSeconds: 300,
        originalFilename: 'guia-unidad-2.pdf',
        mimeType: 'application/pdf',
      },
    }),
  );
}

test.describe('SPEC-16 (ENG-216): Avisos de clase E2E y WCAG 2.2 AA', () => {
  test('Docente /anuncios: lista, crea, consulta lecturas X de Y, cambia visibilidad y elimina', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, teacherToken, baseURL);
    await setupTeacherMocks(page);
    await page.setViewportSize({ width: 1280, height: 800 });

    await page.goto('/anuncios');
    await expect(page.getByRole('heading', { name: 'Avisos', exact: true })).toBeVisible();
    await expect(page.getByTestId('teacher-announcements-list')).toBeVisible();
    await expect(page.getByTestId(`teacher-announcement-card-${ANN_1_ID}`)).toBeVisible();

    // Modal de lecturas X de Y
    await page.getByTestId(`teacher-announcement-reads-${ANN_1_ID}`).click();
    await expect(page.getByText('Ya lo leyeron (1)')).toBeVisible();
    await expect(page.getByText('Pendientes por leer (1)')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar modal' }).click();

    // Crear nuevo aviso
    await page.getByTestId('teacher-announcement-create-button').click();
    await expect(page.getByTestId('teacher-announcement-form')).toBeVisible();
    await page.getByLabel(/Título/i).fill('Nuevo aviso de prueba');
    await page.getByLabel('Mensaje').fill('Recuerden repasar verbos irregulares.');
    await page.getByRole('button', { name: 'Publicar aviso' }).click();
    await expect(page.getByTestId(`teacher-announcement-card-${ANN_2_ID}`)).toBeVisible();

    // Toggle visibilidad
    const toggle = page.getByTestId('teacher-announcement-visibility-toggle');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText('Sección oculta para los estudiantes.')).toBeVisible();

    // Eliminar aviso
    await page.getByTestId(`teacher-announcement-delete-${ANN_1_ID}`).click();
    await page.getByRole('button', { name: 'Eliminar aviso' }).click();
    await expect(page.getByTestId(`teacher-announcement-card-${ANN_1_ID}`)).toBeHidden();

    // Accesibilidad y overflow en los 3 viewports
    for (const vp of [
      { width: 360, height: 800 },
      { width: 800, height: 1280 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await expectNoHorizontalOverflow(page);
    }
    const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('Docente /grupos/[id]: acceso rápido preselecciona el grupo en /anuncios', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, teacherToken, baseURL);
    await setupTeacherMocks(page);
    await page.goto(`/grupos/${GROUP_ID}`);
    await page.getByTestId('teacher-group-new-announcement').click();
    await expect(page).toHaveURL(new RegExp(`/anuncios\\?new=1&groupId=${GROUP_ID}`));
    await expect(page.getByTestId('teacher-announcement-form')).toBeVisible();
    await expect(page.getByRole('checkbox', { name: 'Kids A1 Explorers' })).toBeChecked();
  });

  test('Estudiante Kids: /inicio compacto, badge en StudentNav 360×800, TTS y ¡Entendido! en /avisos', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, studentToken, baseURL);
    await setupStudentMocks(page, 'kids');

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/inicio');
    await expect(page.getByTestId('student-home-announcements')).toBeVisible();
    await expect(page.getByTestId('student-announcements-unread-badge')).toContainText('1');
    await expectTouchTargetMinSize(page.getByTestId('student-nav-announcements'), {
      minWidth: 48,
      minHeight: 48,
      label: 'student-nav-announcements',
    });
    await expectNoHorizontalOverflow(page);

    const axeInicio = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(axeInicio.violations).toEqual([]);

    await page.getByTestId('student-nav-announcements').click();
    await expect(page).toHaveURL(/\/avisos$/);
    await expect(page.getByRole('heading', { name: 'Avisos de tu profe' })).toBeVisible();
    await expect(page.getByTestId(`student-announcement-card-${ANN_1_ID}`)).toBeVisible();
    await expect(page.getByTestId(`student-announcement-pdf-open-${PDF_ATT_ID}`)).toBeVisible();
    await expect(page.getByTestId(`student-announcement-pdf-download-${PDF_ATT_ID}`)).toBeVisible();

    // Confirmar lectura con ¡Entendido!
    await page.getByTestId(`student-announcement-ack-${ANN_1_ID}`).click();
    await expect(page.getByTestId(`student-announcement-ack-${ANN_1_ID}`)).toBeHidden();
    await expect(page.getByTestId('student-announcements-unread-badge')).toBeHidden();

    for (const vp of [
      { width: 360, height: 800 },
      { width: 800, height: 1280 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await expectNoHorizontalOverflow(page);
    }
    const axeAvisos = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(axeAvisos.violations).toEqual([]);
  });

  test('Estudiante Teens: /avisos marca lectura al abrir y pasa axe wcag22aa en 3 viewports', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, studentToken, baseURL);
    await setupStudentMocks(page, 'teens');

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/inicio');
    await expect(page.getByTestId('student-home-announcements')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.goto('/avisos');
    await expect(page.getByRole('heading', { name: 'Avisos', exact: true })).toBeVisible();
    // Al expandir el aviso no leído se marca automáticamente como leído
    await page.getByRole('button', { name: /Recordatorio de clase del viernes/i }).click();
    await expect(page.getByText('Traer el cuaderno de vocabulario y revisar el PDF adjunto.')).toBeVisible();
    await expect(page.getByTestId('student-announcements-unread-badge')).toBeHidden();

    for (const vp of [
      { width: 360, height: 800 },
      { width: 800, height: 1280 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      await expectNoHorizontalOverflow(page);
    }
    const axe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(axe.violations).toEqual([]);
  });

  test('Estudiante: con flag announcements desactivado se oculta nav/bloque y /avisos muestra no disponible', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, studentToken, baseURL);
    await setupStudentMocks(page, 'kids', { announcementsEnabled: false });

    await page.goto('/inicio');
    await expect(page.getByTestId('student-nav-announcements')).toBeHidden();
    await expect(page.getByTestId('student-home-announcements')).toBeHidden();

    await page.goto('/avisos');
    await expect(
      page.getByText('La sección de avisos no está disponible en este momento.'),
    ).toBeVisible();
  });

  test('proxy.ts redirige estudiante fuera de /anuncios y docente fuera de /avisos', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, studentToken, baseURL);
    await setupStudentMocks(page, 'kids');
    await page.goto('/anuncios');
    await expect(page).toHaveURL(/\/inicio$/);

    await addSessionCookie(context, teacherToken, baseURL);
    await setupTeacherMocks(page);
    await page.goto('/avisos');
    await expect(page).toHaveURL(/\/inicio$/);
  });
});
