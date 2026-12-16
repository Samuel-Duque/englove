import AxeBuilder from '@axe-core/playwright';
import { test, expect, Page } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers/assertions';
import { addSessionCookie } from './session';

// PNG 1x1 válido para probar carga real de imagen sin depender de red externa
const PNG_1X1_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const UUID_5 = '55555555-5555-4555-8555-555555555555';
const UUID_6 = '66666666-6666-4666-8666-666666666666';
const UUID_IMG_OK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_IMG_BROKEN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

async function setupStudentMocks(
  page: Page,
  ageSegment: 'kids' | 'teens',
  attemptId: string,
  activity: Record<string, unknown>,
  initialAnswers: Record<string, unknown> = {},
) {
  const userPayload = {
    user: {
      id: `std-${ageSegment}`,
      email: `${ageSegment}@upwardenglish.local`,
      name: ageSegment === 'kids' ? 'Sofía Kids' : 'Mateo Teens',
      role: 'student',
    },
    student: {
      id: `std-${ageSegment}`,
      level: ageSegment === 'kids' ? 'A1' : 'B1',
      ageSegment,
      canSwitchInterface: false,
      group: { id: 'grp-1', name: `Grupo ${ageSegment}` },
    },
    organizationId: 'org-e2e',
  };

  await page.addInitScript(() => {
    Object.defineProperties(window.speechSynthesis, {
      getVoices: { value: () => [{ lang: 'en-US' }] },
      speak: { value: () => undefined },
      cancel: { value: () => undefined },
    });
  });

  await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
    route.fulfill({ status: 200, json: userPayload }),
  );
  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({ status: 200, json: { flags: { games: true, extra_content: false } } }),
  );
  await page.route('https://mock-bucket.r2.cloudflarestorage.com/ok.png*', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1_BUFFER }),
  );
  await page.route('https://mock-bucket.r2.cloudflarestorage.com/broken.png*', (route) =>
    route.fulfill({ status: 404, body: 'Not Found' }),
  );

  await page.route(`**/api/v1/attempts/${attemptId}`, async (route) => {
    if (route.request().method() === 'GET') {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: attemptId,
            assignmentId: 'asg-1',
            attemptNumber: 1,
            previousAttemptId: null,
            status: 'in_progress',
            startedAt: '2026-12-01T10:00:00.000Z',
            finishedAt: null,
            gradedAt: null,
            score: null,
            flags: [],
            effectiveDueAt: '2026-12-30T18:00:00.000Z',
            completeUntil: '2026-12-30T18:00:00.000Z',
          },
          activity,
          answers: initialAnswers,
          mediaId: null,
          correction: null,
          attemptToken: 'mock-token',
        },
      });
      return;
    }
    await route.fulfill({ status: 200, json: { ok: true } });
  });
}

test.describe('SPEC-14: Microjuegos audiovisuales y multimedia (ENG-195)', () => {
  test('Kids Match con iconos, imagen R2 válida, degradación de imagen rota y WCAG 2.2 AA', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-student-token', baseURL);
    await setupStudentMocks(page, 'kids', 'att-s14-match', {
      id: 'act-s14-match',
      title: 'Visual Match Kids',
      type: 'game',
      level: 'A1',
      config: {
        mechanic: 'match',
        instructions: 'Une cada palabra con su imagen o icono.',
        settings: {
          left: [
            {
              id: UUID_1,
              text: 'Apple',
              imageAssetId: UUID_IMG_OK,
              imageUrl: 'https://mock-bucket.r2.cloudflarestorage.com/ok.png?X-Amz-Signature=ok',
            },
            {
              id: UUID_2,
              text: 'Dog',
              imageAssetId: UUID_IMG_BROKEN,
              imageUrl:
                'https://mock-bucket.r2.cloudflarestorage.com/broken.png?X-Amz-Signature=bad',
            },
          ],
          right: [
            { id: UUID_3, text: 'Manzana', icon: 'apple' },
            { id: UUID_4, text: 'Perro', icon: 'dog' },
          ],
        },
      },
    });

    await page.goto('/actividad/att-s14-match');
    await expect(page.getByTestId('game-match-board')).toBeVisible();
    await expect(page.getByTestId('game-hud')).toBeVisible();
    await expect(page.getByTestId('game-fox-mascot')).toBeVisible();

    // Preserva nombres accesibles exactos pese a los apoyos visuales
    await expect(page.getByRole('button', { name: 'Apple', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dog', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Manzana', exact: true })).toBeVisible();

    // La imagen rota degrada mostrando icono ImageOff dentro del botón manteniendo texto legible
    await expect(
      page.getByTestId(`game-match-left-${UUID_2}`).getByTestId('game-item-image-fallback'),
    ).toBeVisible();

    await expectNoHorizontalOverflow(page);
    const axeResults = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test('Teens Memory y OrderWords/DragDrop/TimedChoice con reducedMotion, racha y 0 violaciones WCAG 2.2 AA', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await addSessionCookie(context, 'mock-teens-token', baseURL);

    // 1. Teens Memory: HUD sin mascota SVG, progreso y contraste AA
    await setupStudentMocks(page, 'teens', 'att-s14-memory', {
      id: 'act-s14-memory',
      title: 'Visual Memory Teens',
      type: 'game',
      level: 'B1',
      config: {
        mechanic: 'memory',
        settings: {
          cards: [
            { id: UUID_1, text: 'Bike', icon: 'bike' },
            { id: UUID_2, text: 'Bici', icon: 'bike' },
            { id: UUID_3, text: 'Plane', icon: 'plane' },
            { id: UUID_4, text: 'Avión', icon: 'plane' },
          ],
        },
      },
    });

    await page.goto('/actividad/att-s14-memory');
    await expect(page.getByTestId('game-memory-board')).toBeVisible();
    await expect(page.getByTestId('game-hud')).toBeVisible();
    await expect(page.getByTestId('game-fox-mascot')).toHaveCount(0);

    await page.getByRole('button', { name: '¡Listo, empezar ahora!' }).click();
    await expect(page.getByRole('button', { name: /Tarjeta oculta/ }).first()).toBeVisible();
    await page.getByRole('button', { name: /Tarjeta oculta/ }).first().click();
    await expectNoHorizontalOverflow(page);

    const axeTeens = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axeTeens.violations).toEqual([]);

    // 2. Kids DragDrop y TimedChoice y OrderWords con apoyos visuales
    await setupStudentMocks(page, 'kids', 'att-s14-drag', {
      id: 'act-s14-drag',
      title: 'Visual DragDrop Kids',
      type: 'game',
      level: 'A1',
      config: {
        mechanic: 'drag_drop',
        settings: {
          targets: [
            { id: UUID_1, text: 'Fruits', icon: 'apple' },
            { id: UUID_2, text: 'Animals', icon: 'dog' },
          ],
          objects: [
            { id: UUID_3, text: 'Banana', icon: 'banana' },
            { id: UUID_4, text: 'Cat', icon: 'cat' },
          ],
        },
      },
    });

    await page.goto('/actividad/att-s14-drag');
    await expect(page.getByTestId('game-drag-drop-board')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Banana', exact: true })).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await setupStudentMocks(page, 'kids', 'att-s14-order', {
      id: 'act-s14-order',
      title: 'Visual OrderWords Kids',
      type: 'game',
      level: 'A1',
      config: {
        mechanic: 'order_words',
        settings: {
          sentences: [
            {
              id: UUID_5,
              icon: 'sun',
              tokens: [
                { id: UUID_1, text: 'Sun' },
                { id: UUID_2, text: 'is' },
                { id: UUID_3, text: 'bright' },
              ],
            },
          ],
        },
      },
    });
    await page.goto('/actividad/att-s14-order');
    await expect(page.getByTestId('game-order-words-board')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sun', exact: true })).toBeVisible();

    await setupStudentMocks(page, 'kids', 'att-s14-timed', {
      id: 'act-s14-timed',
      title: 'Visual TimedChoice Kids',
      type: 'game',
      level: 'A2',
      config: {
        mechanic: 'timed_choice',
        settings: {
          timeLimitSeconds: 20,
          questions: [
            {
              id: UUID_6,
              prompt: 'Which animal flies?',
              icon: 'bird',
              options: [
                { id: UUID_1, text: 'Bird', icon: 'bird' },
                { id: UUID_2, text: 'Fish', icon: 'fish' },
              ],
            },
          ],
        },
      },
    });
    await page.goto('/actividad/att-s14-timed');
    await expect(page.getByTestId('game-timed-choice-board')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Bird', exact: true })).toBeVisible();
  });

  test('Editor docente selecciona icono e imagen real y previsualiza Kids/Teens sin llamar a /attempts', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'tch-e2e-1',
            email: 'profe@upwardenglish.local',
            name: 'Prof. Elena',
            role: 'teacher',
          },
          organizationId: 'org-e2e',
        },
      }),
    );

    let attemptsRequests = 0;
    await page.route('**/api/v1/attempts**', (route) => {
      attemptsRequests += 1;
      return route.fulfill({ status: 500, json: { message: 'Should not be called in preview' } });
    });

    await page.route('**/api/v1/media/activity-images/upload-url', (route) =>
      route.fulfill({
        status: 201,
        json: {
          assetId: UUID_IMG_OK,
          uploadUrl: 'https://mock-bucket.r2.cloudflarestorage.com/put-test',
          requiredHeaders: { 'Content-Type': 'image/png' },
          expiresInSeconds: 300,
        },
      }),
    );
    await page.route('https://mock-bucket.r2.cloudflarestorage.com/put-test*', (route) =>
      route.fulfill({ status: 200 }),
    );
    await page.route(`**/api/v1/media/activity-images/${UUID_IMG_OK}/confirm`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          assetId: UUID_IMG_OK,
          imageUrl: 'https://mock-bucket.r2.cloudflarestorage.com/ok.png?X-Amz-Signature=ok',
          expiresInSeconds: 900,
          width: 1,
          height: 1,
        },
      }),
    );
    await page.route('https://mock-bucket.r2.cloudflarestorage.com/ok.png*', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1X1_BUFFER }),
    );

    await page.goto('/actividades/nueva');
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva actividad' })).toBeVisible();

    await page.getByRole('radio', { name: /Microjuego/i }).check();
    await page.getByRole('radio', { name: /Emparejar/i }).check();

    // Seleccionar icono curado en pareja 1 izquierda
    await page
      .getByRole('button', { name: 'Añadir icono o imagen de elemento izquierdo pareja 1' })
      .click();
    const axePickerOpen = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axePickerOpen.violations).toEqual([]);
    await page.getByLabel('Buscar icono para elemento izquierdo pareja 1').fill('Manzana');
    await page.getByRole('button', { name: 'Manzana' }).click();
    await expect(page.getByText('Manzana').first()).toBeVisible();

    // Subir imagen PNG en pareja 1 derecha
    await page
      .getByRole('button', { name: 'Añadir icono o imagen de elemento derecho pareja 1' })
      .click();
    await page
      .getByRole('group', { name: 'Modo de apoyo visual para elemento derecho pareja 1' })
      .getByRole('button', { name: 'Imagen' })
      .click();

    await page
      .getByLabel('Seleccionar archivo de imagen para elemento derecho pareja 1')
      .setInputFiles({
        name: 'apple.png',
        mimeType: 'image/png',
        buffer: PNG_1X1_BUFFER,
      });

    await expect(page.getByText('Imagen adjunta')).toBeVisible();

    // Abrir previsualización y alternar Kids/Teens + sonido
    await page.getByRole('button', { name: 'Probar vista previa' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId('game-match-board')).toBeVisible();
    await expect(dialog.getByTestId('game-fox-mascot')).toBeVisible();

    const soundToggle = dialog.getByRole('button', {
      name: /Sonido activo|Silencio/,
    });
    await expect(soundToggle).toHaveAttribute('aria-pressed', 'true');
    await soundToggle.click();
    await expect(soundToggle).toHaveAttribute('aria-pressed', 'false');

    await dialog.getByRole('button', { name: 'Teens', exact: true }).click();
    await expect(dialog.getByTestId('game-fox-mascot')).toHaveCount(0);

    expect(attemptsRequests).toBe(0);

    const axeEditor = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(axeEditor.violations).toEqual([]);
  });
});
