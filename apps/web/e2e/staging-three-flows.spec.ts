import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  ActivityEditorSchema,
  CreateAssignmentResponseSchema,
} from '@upward-english/shared';
import {
  computeOpenBogotaWindow,
  escapeRegExp,
  resolveStagingConfig,
  resolveStudentActiveGroup,
  signInViaLoginUi,
  waitForStagingHealth,
  type StagingConfig,
  type StudentActiveGroup,
} from './staging-helpers';

test.describe.serial('ENG-130: Tres flujos E2E contra staging', () => {
  let config: StagingConfig;
  let teacherContext: BrowserContext | null = null;
  let studentContext: BrowserContext | null = null;
  let teacherPage: Page | null = null;
  let studentPage: Page | null = null;
  let targetGroup: StudentActiveGroup;

  const runTag = `E2E-STG-${Date.now().toString(36)}`;
  const fillBlankTitle = `[${runTag}] Fill Blank`;
  const openQuestionTitle = `[${runTag}] Open Question`;
  const studentAnswerText = `My staging answer for ${runTag}.`;
  const teacherCommentText = `Excelente trabajo en staging (${runTag}).`;
  const createdActivityIds: string[] = [];
  const createdAssignmentIds: string[] = [];

  async function assignPublishedActivityToTargetGroup(
    page: Page,
    activityTitle: string,
  ): Promise<void> {
    await page.getByRole('link', { name: 'Asignar a un grupo' }).click();
    await expect(page).toHaveURL(/\/asignaciones\/nueva\?activityId=/, { timeout: 30_000 });

    const groupCheckbox = page.getByRole('checkbox', {
      name: new RegExp(escapeRegExp(targetGroup.groupName)),
    });
    await expect(groupCheckbox).toBeVisible({ timeout: 30_000 });
    await groupCheckbox.check();

    const { opensAt, dueAt } = computeOpenBogotaWindow();
    await page.getByLabel('Apertura').fill(opensAt);
    await page.getByLabel('Cierre para empezar').fill(dueAt);

    const createAssignmentPromise = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/v1/assignments' &&
        res.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Programar asignación' }).click();
    const createAssignmentRes = await createAssignmentPromise;
    expect(createAssignmentRes.status()).toBe(201);

    const parsedAssignment = CreateAssignmentResponseSchema.parse(
      await createAssignmentRes.json(),
    );
    const createdId = parsedAssignment.items[0]?.id;
    expect(createdId).toBeTruthy();
    if (createdId) {
      createdAssignmentIds.push(createdId);
    }

    await expect(page).toHaveURL(/\/asignaciones\?notice=/, { timeout: 30_000 });
    await page.reload();

    const detailLinkName = `Ver detalle de asignación: ${activityTitle} para ${targetGroup.groupName}`;
    const detailLink = page.getByRole('main').getByRole('link', { name: detailLinkName }).first();
    if ((await detailLink.count()) === 0) {
      await page.getByRole('main').getByLabel('Grupo').selectOption(targetGroup.groupId);
      await page.getByRole('main').getByLabel('Disponibilidad').selectOption('open');
    }
    await expect(detailLink).toBeVisible({ timeout: 30_000 });
  }

  test.beforeAll(async ({ browser, playwright }) => {
    test.setTimeout(120_000);
    config = resolveStagingConfig();

    const healthContext = await playwright.request.newContext();
    try {
      await waitForStagingHealth(healthContext, config.apiOrigin);
    } finally {
      await healthContext.dispose();
    }

    teacherContext = await browser.newContext({ baseURL: config.webOrigin });
    studentContext = await browser.newContext({ baseURL: config.webOrigin });
    teacherPage = await teacherContext.newPage();
    studentPage = await studentContext.newPage();

    await signInViaLoginUi(teacherPage, config.teacher, config.webOrigin);
    await signInViaLoginUi(studentPage, config.student, config.webOrigin);

    targetGroup = await resolveStudentActiveGroup(
      teacherPage,
      config.apiOrigin,
      config.student.email,
    );
  });

  test.afterAll(async () => {
    test.setTimeout(120_000);
    const activeTeacher = teacherPage;
    if (activeTeacher && config) {
      const originHeaders = { Origin: config.webOrigin };
      for (const assignmentId of createdAssignmentIds) {
        try {
          await activeTeacher.request.post(
            `${config.apiOrigin}/api/v1/assignments/${assignmentId}/cancel`,
            { headers: originHeaders },
          );
        } catch {
          console.warn(`Aviso ENG-130: no se pudo cancelar asignación ${assignmentId}`);
        }
      }
      for (const activityId of createdActivityIds) {
        try {
          await activeTeacher.request.post(
            `${config.apiOrigin}/api/v1/activities/${activityId}/archive`,
            { headers: originHeaders },
          );
        } catch {
          console.warn(`Aviso ENG-130: no se pudo archivar actividad ${activityId}`);
        }
      }
      try {
        await activeTeacher.request.post(`${config.apiOrigin}/api/v1/auth/logout`, {
          headers: originHeaders,
        });
      } catch {
        console.warn('Aviso ENG-130: fallo logout docente en limpieza');
      }
    }

    if (studentPage && config) {
      try {
        await studentPage.request.post(`${config.apiOrigin}/api/v1/auth/logout`, {
          headers: { Origin: config.webOrigin },
        });
      } catch {
        console.warn('Aviso ENG-130: fallo logout estudiante en limpieza');
      }
    }

    await teacherContext?.close();
    await studentContext?.close();
  });

  test('Flujo 1 (ENG-053): profesora crea, publica y asigna fill_blank y open_question', async () => {
    test.setTimeout(120_000);
    if (!teacherPage) throw new Error('Sesión docente no inicializada.');

    // 1. Crear, publicar y asignar fill_blank
    await teacherPage.goto('/actividades/nueva');
    await teacherPage.locator('#activity-title').fill(fillBlankTitle);
    await teacherPage
      .locator('#fb-instructions')
      .fill('Elige la palabra correcta para completar la oración.');
    await teacherPage.locator('#fb-prompt-0').fill('The [espacio 1] is sleeping.');
    await teacherPage.getByLabel('Opción 1 espacio 1 oración 1').fill('cat');
    await teacherPage.getByLabel('Opción 2 espacio 1 oración 1').fill('dog');
    await teacherPage.getByLabel('Marcar opción 1 como correcta para espacio 1 oración 1').check();

    const fbCreatePromise = teacherPage.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/v1/activities' &&
        res.request().method() === 'POST',
    );
    const fbPublishPromise = teacherPage.waitForResponse((res) =>
      /\/api\/v1\/activities\/[^/]+\/publish$/.test(new URL(res.url()).pathname),
    );
    await teacherPage.getByRole('button', { name: 'Publicar actividad' }).click();

    const [fbCreateRes, fbPublishRes] = await Promise.all([fbCreatePromise, fbPublishPromise]);
    expect(fbCreateRes.status()).toBe(201);
    expect(fbPublishRes.status()).toBe(200);
    const fbPublished = ActivityEditorSchema.parse(await fbPublishRes.json());
    createdActivityIds.push(fbPublished.id);
    await expect(teacherPage).toHaveURL(new RegExp(`/actividades/${fbPublished.id}$`), {
      timeout: 30_000,
    });

    await assignPublishedActivityToTargetGroup(teacherPage, fillBlankTitle);

    // 2. Crear, publicar y asignar open_question
    await teacherPage.goto('/actividades/nueva');
    await teacherPage.getByRole('radio', { name: /Pregunta abierta/i }).check();
    await teacherPage.locator('#activity-title').fill(openQuestionTitle);
    await teacherPage
      .locator('#oq-prompt-0')
      .fill('Write one sentence about your favorite hobby.');

    const oqCreatePromise = teacherPage.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === '/api/v1/activities' &&
        res.request().method() === 'POST',
    );
    const oqPublishPromise = teacherPage.waitForResponse((res) =>
      /\/api\/v1\/activities\/[^/]+\/publish$/.test(new URL(res.url()).pathname),
    );
    await teacherPage.getByRole('button', { name: 'Publicar actividad' }).click();

    const [oqCreateRes, oqPublishRes] = await Promise.all([oqCreatePromise, oqPublishPromise]);
    expect(oqCreateRes.status()).toBe(201);
    expect(oqPublishRes.status()).toBe(200);
    const oqPublished = ActivityEditorSchema.parse(await oqPublishRes.json());
    createdActivityIds.push(oqPublished.id);
    await expect(teacherPage).toHaveURL(new RegExp(`/actividades/${oqPublished.id}$`), {
      timeout: 30_000,
    });

    await assignPublishedActivityToTargetGroup(teacherPage, openQuestionTitle);
  });

  test('Flujo 2 (ENG-072): alumno completa fill_blank y open_question', async () => {
    test.setTimeout(120_000);
    if (!studentPage) throw new Error('Sesión de estudiante no inicializada.');

    await studentPage.goto('/inicio');
    const fbCard = studentPage.locator('article').filter({ hasText: fillBlankTitle }).first();
    const oqCard = studentPage.locator('article').filter({ hasText: openQuestionTitle }).first();

    await expect(fbCard).toBeVisible({ timeout: 30_000 });
    await expect(oqCard).toBeVisible({ timeout: 30_000 });

    // 1. Completar fill_blank (autocalificada)
    const startFbPromise = studentPage.waitForResponse(
      (res) =>
        /\/api\/v1\/assignments\/[^/]+\/attempts$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'POST',
    );
    await fbCard.getByRole('button', { name: /Empezar actividad/i }).click();
    expect((await startFbPromise).status()).toBe(201);
    await expect(studentPage).toHaveURL(/\/actividad\/[^/]+$/, { timeout: 30_000 });

    const blankSelect = studentPage.getByLabel('Espacio 1');
    await expect(blankSelect).toBeVisible({ timeout: 30_000 });
    await blankSelect.selectOption({ label: 'cat' });

    const completeFbPromise = studentPage.waitForResponse(
      (res) =>
        /\/api\/v1\/attempts\/[^/]+\/complete$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'POST',
    );
    await studentPage.getByRole('button', { name: 'Entregar actividad' }).click();
    expect((await completeFbPromise).status()).toBe(200);
    await expect(studentPage.getByText(/5,0/)).toBeVisible({ timeout: 30_000 });

    await studentPage.goto('/progreso');
    await expect(studentPage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
    await expect(studentPage.getByRole('main').getByRole('alert')).toHaveCount(0);

    // 2. Completar open_question (revisión manual)
    await studentPage.goto('/inicio');
    await expect(oqCard).toBeVisible({ timeout: 30_000 });

    const startOqPromise = studentPage.waitForResponse(
      (res) =>
        /\/api\/v1\/assignments\/[^/]+\/attempts$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'POST',
    );
    await oqCard.getByRole('button', { name: /Empezar actividad/i }).click();
    expect((await startOqPromise).status()).toBe(201);
    await expect(studentPage).toHaveURL(/\/actividad\/[^/]+$/, { timeout: 30_000 });

    const answerInput = studentPage.getByRole('textbox', { name: /Tu respuesta en inglés/i });
    await expect(answerInput).toBeVisible({ timeout: 30_000 });
    await answerInput.fill(studentAnswerText);

    const completeOqPromise = studentPage.waitForResponse(
      (res) =>
        /\/api\/v1\/attempts\/[^/]+\/complete$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'POST',
    );
    await studentPage.getByRole('button', { name: 'Entregar actividad' }).click();
    expect((await completeOqPromise).status()).toBe(200);
    await expect(
      studentPage.getByRole('heading', { level: 1, name: '¡Actividad entregada con éxito!' }),
    ).toBeVisible({ timeout: 30_000 });
  });

  test('Flujo 3 (ENG-094): profesora califica entrega y alumno consulta feedback', async () => {
    test.setTimeout(120_000);
    if (!teacherPage || !studentPage) {
      throw new Error('Sesiones docente y estudiante no inicializadas.');
    }

    await teacherPage.goto('/revision');
    const queueButton = teacherPage
      .getByRole('button', { name: new RegExp(escapeRegExp(openQuestionTitle)) })
      .first();

    if ((await queueButton.count()) === 0) {
      const refreshPromise = teacherPage.waitForResponse(
        (res) => new URL(res.url()).pathname === '/api/v1/reviews/queue',
      );
      await teacherPage.getByRole('button', { name: 'Refrescar' }).click();
      await refreshPromise;
    }

    await expect(queueButton).toBeVisible({ timeout: 30_000 });

    const detailPromise = teacherPage.waitForResponse((res) =>
      /^\/api\/v1\/attempts\/[^/]+\/review-detail$/.test(new URL(res.url()).pathname),
    );
    await queueButton.click();
    expect((await detailPromise).status()).toBe(200);

    await expect(teacherPage.getByText(studentAnswerText)).toBeVisible({ timeout: 30_000 });
    await teacherPage.locator('#score-input').fill('4,5');
    await teacherPage.locator('#comment-input').fill(teacherCommentText);
    await teacherPage
      .locator('fieldset')
      .filter({ hasText: 'Stickers de celebración y ánimo' })
      .getByRole('button')
      .first()
      .click();

    const reviewPromise = teacherPage.waitForResponse(
      (res) =>
        /^\/api\/v1\/attempts\/[^/]+\/review$/.test(new URL(res.url()).pathname) &&
        res.request().method() === 'POST',
    );
    await teacherPage
      .getByRole('button', { name: 'Guardar revisión y retroalimentación' })
      .click();
    expect((await reviewPromise).status()).toBe(200);

    await expect(teacherPage.getByText('🔒 Calificación inmutable:')).toBeVisible({
      timeout: 30_000,
    });

    await studentPage.goto('/feedback');
    const feedbackCard = studentPage
      .locator('article')
      .filter({ hasText: openQuestionTitle })
      .first();
    await expect(feedbackCard).toBeVisible({ timeout: 30_000 });
    await expect(feedbackCard).toContainText('4,5');
    await expect(feedbackCard).toContainText(teacherCommentText);
  });
});
