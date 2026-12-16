import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize } from './helpers/assertions';
import { addSessionCookie } from './session';

test.describe('SPEC-05: Portal del Alumno y Ciclo de Intentos (ENG-145 / RF-30)', () => {
  test('RF-17: Acceso no autenticado a /inicio redirige a /login con parametro next seguro', async ({ page }) => {
    await page.goto('/inicio');
    await expect(page).toHaveURL(/\/login\?next=%2Finicio/);
    await expect(page.getByLabel('Correo electrónico')).toBeVisible();
    await expect(page.getByLabel('Contraseña', { exact: true })).toBeVisible();
  });

  test('RF-1 & RF-30: Flujo completo estudiante: ver asignación fill_blank, completar actividad y persistencia al recargar', async ({
    page,
    context,
  }) => {
    // 1. Simular cookie de sesión para proxy.ts
    await addSessionCookie(context, 'mock-student-token');

    // 2. Mockear endpoints de API a nivel de red
    const sessionPayload1 = {
      user: {
        id: 'std-e2e-1',
        email: 'student@upwardenglish.local',
        name: 'Juanita Pérez',
        role: 'student',
      },
      student: {
        id: 'std-e2e-1',
        level: 'A1',
        ageSegment: 'kids',
        canSwitchInterface: false,
        group: { id: 'grp-1', name: 'Kids A1 Mañana' },
      },
      organizationId: 'org-e2e',
    };

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessionPayload1),
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(sessionPayload1),
      });
    });

    await page.route('**/api/v1/me', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'std-e2e-1',
            name: 'Juanita Pérez',
            email: 'student@upwardenglish.local',
            role: 'student',
          },
          student: {
            id: 'std-e2e-1',
            level: 'A1',
            ageSegment: 'kids',
            canSwitchInterface: false,
            group: { id: 'grp-1', name: 'Kids A1 Mañana' },
          },
        }),
      });
    });

    await page.route('**/api/v1/feature-flags', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          flags: {
            games: true,
            extra_content: false,
          },
        }),
      });
    });

    let attemptStatus = 'in_progress';
    let attemptScore: number | null = null;

    await page.route('**/api/v1/me/assignments*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'asg-e2e-1',
              activity: {
                id: 'act-e2e-1',
                title: 'Family Members Vocabulary',
                type: 'fill_blank',
                level: 'A1',
              },
              opensAt: '2026-10-01T00:00:00.000Z',
              dueAt: '2026-12-01T18:00:00.000Z',
              cancelledAt: null,
              effectiveDueAt: '2026-12-01T18:00:00.000Z',
              latestAttempt: {
                id: 'att-e2e-1',
                attemptNumber: 1,
                status: attemptStatus,
                score: attemptScore,
                startedAt: '2026-11-01T10:00:00.000Z',
                finishedAt: null,
                gradedAt: null,
              },
              canStart: true,
              canContinue: true,
              retryAvailable: false,
            },
          ],
          total: 1,
          offset: 0,
          limit: 20,
        }),
      });
    });

    await page.route('**/api/v1/attempts/att-e2e-1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: 'att-e2e-1',
            assignmentId: 'asg-e2e-1',
            attemptNumber: 1,
            previousAttemptId: null,
            status: attemptStatus,
            startedAt: '2026-11-01T10:00:00.000Z',
            finishedAt: attemptStatus === 'graded' ? '2026-11-01T10:05:00.000Z' : null,
            gradedAt: attemptStatus === 'graded' ? '2026-11-01T10:05:00.000Z' : null,
            score: attemptScore,
            flags: [],
            effectiveDueAt: '2026-12-01T18:00:00.000Z',
            completeUntil: '2026-12-01T18:00:00.000Z',
          },
          activity: {
            id: 'act-e2e-1',
            title: 'Family Members Vocabulary',
            type: 'fill_blank',
            level: 'A1',
            config: {
              type: 'fill_blank',
              items: [
                {
                  id: 'item-1',
                  prompt: 'My {{blank1}} is a teacher and my {{blank2}} is a doctor.',
                  blanks: [
                    { id: 'blank1' },
                    { id: 'blank2' },
                  ],
                },
              ],
            },
          },
          answers: {},
          mediaId: null,
          correction: null,
          attemptToken: 'mock-attempt-token',
        }),
      });
    });

    await page.route('**/api/v1/attempts/att-e2e-1/complete', async (route) => {
      attemptStatus = 'graded';
      attemptScore = 5.0;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: 'att-e2e-1',
            assignmentId: 'asg-e2e-1',
            attemptNumber: 1,
            previousAttemptId: null,
            status: 'graded',
            startedAt: '2026-11-01T10:00:00.000Z',
            finishedAt: '2026-11-01T10:05:00.000Z',
            gradedAt: '2026-11-01T10:05:00.000Z',
            score: 5.0,
            flags: [],
            effectiveDueAt: '2026-12-01T18:00:00.000Z',
            completeUntil: '2026-12-01T18:00:00.000Z',
          },
          correction: null,
          newBadges: [],
        }),
      });
    });

    await page.route('**/api/v1/me/progress', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          streak: {
            weeks: 3,
            forgivenessAvailable: true,
            activeWeeksSinceForgivenessUsed: 0,
            periodKey: '2026-W44',
          },
          badges: [
            {
              id: 'bdg-1',
              key: 'first_activity',
              name: 'Primera Actividad',
              description: 'Completaste tu primera actividad',
              icon: '🏅',
              awardedAt: '2026-10-25T10:00:00.000Z',
            },
          ],
          activities: [
            {
              attemptId: 'att-e2e-1',
              score: 5.0,
              stars: 3,
            },
          ],
        }),
      });
    });

    // 3. Cargar /inicio en el navegador real
    await page.goto('/inicio');

    // Verificar saludo
    await expect(page.getByRole('heading', { name: /Juanita Pérez/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Family Members Vocabulary')).toBeVisible();

    // 4. Hacer clic en el botón de la asignación para abrir el runner
    await page.getByRole('link', { name: 'Continuar actividad' }).click();
    await expect(page).toHaveURL(/\/actividad\/att-e2e-1/);

    // 5. Verificar que el runner de fill_blank se renderice correctamente en el DOM
    await expect(page.getByText('Completa los espacios en blanco con la palabra correcta:')).toBeVisible();
    const blank1 = page.getByLabel('Espacio 1');
    const blank2 = page.getByLabel('Espacio 2');
    await expect(blank1).toBeVisible();
    await expect(blank2).toBeVisible();

    await blank1.fill('mother');
    await blank2.fill('father');

    // 6. Entregar la actividad
    await page.getByRole('button', { name: 'Entregar actividad' }).click();

    // 7. Verificar pantalla de completado con estrellas (SPEC-05 RF-14, Decision 101: 5.0 = 3 estrellas)
    await expect(page.getByText('¡Misión completada!')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText(/5[.,]0/).first()).toBeVisible();

    // 8. RF-30: Recargar la página y verificar que el intento persiste completado
    await page.reload();
    await expect(page.getByText('¡Misión completada!')).toBeVisible();
    await expect(page.getByText(/5[.,]0/).first()).toBeVisible();

    // 9. Navegar a /progreso y verificar racha y medallas
    await page.goto('/progreso');
    await expect(page.getByText('3 semanas activas', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Primera Actividad' })).toBeVisible();
  });

  test('RF-2 & RF-8: Runner de open_question transiciona a pending_review con aviso docente', async ({
    page,
    context,
  }) => {
    await addSessionCookie(context, 'mock-student-token');

    const sessionPayload2 = {
      user: { id: 'std-e2e-open', name: 'Laura Gómez', email: 'laura@upwardenglish.local', role: 'student' },
      student: { id: 'std-e2e-open', level: 'A2', ageSegment: 'teens', canSwitchInterface: false },
      organizationId: 'org-e2e',
    };
    await page.route('**/api/v1/me', route => route.fulfill({status: 200, json: sessionPayload2}));

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: sessionPayload2,
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: sessionPayload2,
      });
    });

    await page.route('**/api/v1/attempts/att-open-1', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-open-1',
            assignmentId: 'asg-open-1',
            attemptNumber: 1,
            status: 'in_progress',
            effectiveDueAt: '2026-12-01T18:00:00Z',
          },
          activity: {
            id: 'act-open-1',
            title: 'Describe Your Hometown',
            type: 'open_question',
            level: 'A2',
            config: {
              prompt: 'Write at least 3 sentences describing what you like about your hometown.',
            },
          },
          answers: {},
          attemptToken: 'token-open-1',
        },
      });
    });

    await page.route('**/api/v1/attempts/att-open-1/complete', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-open-1',
            status: 'pending_review',
            score: null,
          },
          newBadges: [],
        },
      });
    });

    await page.goto('/actividad/att-open-1');
    await expect(
      page.getByRole('heading', { level: 1, name: /Describe Your Hometown/ }),
    ).toBeVisible();
    await expect(
      page.getByText('Write at least 3 sentences describing what you like about your hometown.'),
    ).toBeVisible();

    const textarea = page.getByRole('textbox', { name: /Tu respuesta en inglés/ });
    await textarea.fill('My hometown is beautiful. It has many parks and nice trees. I love the weather.');

    await page.getByRole('button', { name: 'Entregar actividad' }).click();

    // Mensaje de entrega exitosa en estado pending_review
    await expect(page.getByText('¡Actividad entregada con éxito!')).toBeVisible({ timeout: 5000 });
    await expect(
      page.getByText(
        'Tu respuesta ha quedado registrada. Tu profesora la revisará y calificará en los próximos días.',
      ),
    ).toBeVisible();
  });

  test('Kids conserva una entrega de examen sin conexión y aplaza la actualización durante el intento', async ({
    page,
    context,
  }) => {
    await addSessionCookie(context, 'mock-student-token');
    const profile = {
      user: { id: 'student-exam', name: 'Estudiante de prueba', email: 'exam@upwardenglish.local', role: 'student' },
      student: { id: 'student-exam', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-e2e',
    };
    await page.route('**/api/v1/me', route => route.fulfill({ json: profile }));
    await page.route('**/api/v1/feature-flags', route => route.fulfill({
      json: { flags: { games: true, extra_content: true } },
    }));
    const itemId = '11111111-1111-4111-8111-111111111111';
    const blankId = '22222222-2222-4222-8222-222222222222';
    const optionId = '33333333-3333-4333-8333-333333333333';
    await page.route('**/api/v1/attempts/att-offline-exam', route => route.fulfill({
      headers: { 'X-App-Min-Version': '99.0.0', 'Access-Control-Expose-Headers': 'X-App-Min-Version' },
      json: {
        attempt: { id: 'att-offline-exam', attemptNumber: 1, status: 'in_progress' },
        activity: {
          id: 'act-exam',
          title: 'My first exam',
          type: 'exam',
          level: 'A1',
          config: {
            items: [{
              id: itemId,
              weight: 100,
              prompt: 'I {{' + blankId + '}} a student.',
              blanks: [{
                id: blankId,
                options: [
                  { id: optionId, text: 'am' },
                  { id: '44444444-4444-4444-8444-444444444444', text: 'are' },
                ],
              }],
            }],
          },
        },
        attemptToken: 'test-attempt-token',
      },
    }));
    await page.route('**/api/v1/attempts/att-offline-exam/complete', route => route.abort('internetdisconnected'));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/actividad/att-offline-exam');
    await expect(page.getByRole('heading', { name: 'My first exam' })).toBeVisible();
    const update = page.getByRole('button', { name: 'Actualizar', exact: true });
    await expect(update).toHaveCount(0);
    await context.setOffline(true);
    const answer = page.getByRole('combobox', { name: 'Espacio 1' });
    await expectTouchTargetMinSize(answer, { minWidth: 0, minHeight: 48, label: 'exam combobox' });
    await answer.selectOption({ label: 'am' });
    await expect(page.getByText('Guardado en este dispositivo', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Entregar actividad/ }).click();
    await expect(page.getByRole('heading', { name: 'Guardado en este dispositivo' })).toBeVisible();
    await expect(page.getByText('Tu trabajo se enviará automáticamente cuando vuelva la conexión.')).toBeVisible();
    await expect(page.getByText('Sincronizado con el servidor', { exact: true })).toHaveCount(0);
    await expect(page.getByText(/Nota:/)).toHaveCount(0);
    await expect(page.getByRole('img', { name: /estrellas/ })).toHaveCount(0);
    await expect(update).toBeVisible();
  });

  test('RF-3 & RF-13: Runner de speaking con grabación de audio y subida firmada a R2', async ({
    page,
    context,
  }) => {
    await addSessionCookie(context, 'mock-student-token');

    const sessionPayload3 = {
      user: { id: 'std-e2e-spk', name: 'Tomás Speaking', email: 'tomas@upwardenglish.local', role: 'student' },
      student: { id: 'std-e2e-spk', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-e2e',
    };
    await page.route('**/api/v1/me', route => route.fulfill({status: 200, json: sessionPayload3}));

    await page.route('**/api/v1/feature-flags', route => route.fulfill({
      json: { flags: { games: true, extra_content: true } },
    }));

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: sessionPayload3,
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: sessionPayload3,
      });
    });

    await page.route('**/api/v1/attempts/att-spk-1', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-spk-1',
            assignmentId: 'asg-spk-1',
            attemptNumber: 1,
            status: 'in_progress',
            effectiveDueAt: '2026-12-01T18:00:00Z',
          },
          activity: {
            id: 'act-spk-1',
            title: 'Introduce Yourself in English',
            type: 'speaking',
            level: 'A1',
            config: {
              prompt: 'Say hello and say your name and favorite color.',
              maxDurationSeconds: 300,
            },
          },
          answers: {},
          attemptToken: 'token-spk-1',
        },
      });
    });

    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    let uploadRequests = 0;
    // Mock media upload-url and R2 PUT
    await page.route('**/api/v1/media/upload-url', async (route) => {
      uploadRequests++;
      await route.fulfill({
        status: 201,
        json: {
          mediaId: 'asset-r2-mock-123',
          uploadUrl: 'https://mock.r2.cloudflarestorage.com/bucket/audio-mock.webm',
          expiresAt: '2026-12-01T19:00:00Z',
        },
      });
    });

    await page.route('https://mock.r2.cloudflarestorage.com/bucket/**', async (route) => {
      await route.fulfill({ status: 200 });
    });

    await page.route('**/api/v1/media/*/confirm', async (route) => {
      await route.fulfill({
        status: 200,
        json: { id: 'asset-r2-mock-123', status: 'ready' },
      });
    });

    await page.route('**/api/v1/attempts/att-spk-1/complete', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-spk-1',
            status: 'pending_review',
            score: null,
          },
          newBadges: [],
        },
      });
    });

    // Mock MediaDevices and MediaRecorder in the browser context
    await page.addInitScript(() => {
      class MockMediaRecorder {
        static isTypeSupported(_mimeType: string) {
          return true;
        }
        public mimeType = 'audio/webm';
        public state = 'inactive';
        public ondataavailable: ((e: { data: Blob }) => void) | null = null;
        public onstop: (() => void) | null = null;
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          if (this.ondataavailable) {
            this.ondataavailable({ data: new Blob(['mock audio stream'], { type: 'audio/webm' }) });
          }
          if (this.onstop) {
            this.onstop();
          }
        }
      }
      (window as unknown as { MediaRecorder: unknown }).MediaRecorder = MockMediaRecorder;

      navigator.mediaDevices.getUserMedia = async () => {
        return {
          getTracks: () => [{ stop: () => {} }],
        } as unknown as MediaStream;
      };
    });

    await page.goto('/actividad/att-spk-1');
    await expect(
      page.getByRole('heading', { level: 1, name: /Introduce Yourself in English/ }),
    ).toBeVisible();

    const recordBtn = page.getByRole('button', { name: 'Grabar audio' });
    for (const [width, height] of [[320, 720], [390, 844], [800, 1280], [1280, 800]] as const) {
      await page.setViewportSize({ width, height });
      await expect(recordBtn).toBeVisible();
      await expectTouchTargetMinSize(recordBtn, {
        minWidth: 0,
        minHeight: 56,
        label: `record audio button (${width}x${height})`,
      });
      await expectNoHorizontalOverflow(page);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByText('00:00 / 05:00')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Volver a Mis Misiones' })).toHaveAttribute('href', '/inicio');
    const accessibility = await new AxeBuilder({ page }).include('main').withTags([
      'wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa',
    ]).analyze();
    expect(accessibility.violations).toEqual([]);
    await recordBtn.click();

    await expect(page.getByText('00:02 / 05:00')).toBeVisible();

    // Detener grabación
    const stopBtn = page.getByRole('button', { name: 'Detener grabación' });
    await expect(stopBtn).toBeVisible();
    await stopBtn.click();

    await expect(page.getByText('Grabación lista para enviar')).toBeVisible();
    const preview = page.getByLabel('Escuchar tu grabación');
    await expect(preview).toHaveAttribute('src', /^blob:/);
    await expectTouchTargetMinSize(preview, { minWidth: 0, minHeight: 48, label: 'audio preview' });

    // OFF-01: apertura directa, borrador confirmado y recarga no duplican assets.
    const submitSpeakingBtn = page.getByRole('button', { name: 'Entregar actividad' });
    await expect(submitSpeakingBtn).toBeEnabled();
    expect(uploadRequests).toBe(1);
    await page.reload();
    await expect(page.getByText('Grabación lista para enviar')).toBeVisible();
    await expect(submitSpeakingBtn).toBeEnabled();

    // Entregar actividad oral
    await submitSpeakingBtn.click();
    await expect(page.getByText('¡Actividad entregada con éxito!')).toBeVisible({ timeout: 5000 });
    expect(uploadRequests).toBe(1);
    expect(pageErrors).toEqual([]);
  });

  test('S01-01: Speaking conserva consigna, límites y voz Kids al abrir y reanudar con y sin ejemplo', async ({
    page,
    context,
  }) => {
    await addSessionCookie(context, 'mock-student-token');
    await page.addInitScript(() => {
      class MockSpeechSynthesisUtterance {
        text: string;
        lang = 'en-US';
        rate = 1;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }
      const mockVoices = [{ name: 'English Voice', lang: 'en-US', default: true }];
      Object.defineProperty(window, 'SpeechSynthesisUtterance', {
        value: MockSpeechSynthesisUtterance,
        configurable: true,
      });
      Object.defineProperty(window, 'speechSynthesis', {
        value: {
          getVoices: () => mockVoices,
          addEventListener: () => {},
          removeEventListener: () => {},
          speak: () => {},
          cancel: () => {},
        },
        configurable: true,
      });
    });

    const variants: Array<{
      id: string;
      config: Record<string, unknown>;
    }> = [
      {
        id: 'null',
        config: {
          prompt: 'Describe your day.',
          exampleUrl: null,
          minDurationSeconds: 2,
          maxDurationSeconds: 180,
        },
      },
      {
        id: 'omitted',
        config: {
          prompt: 'Describe your day.',
          minDurationSeconds: 2,
          maxDurationSeconds: 180,
        },
      },
      {
        id: 'https',
        config: {
          prompt: 'Describe your day.',
          exampleUrl: 'https://assets.upwardenglish.edu/samples/day.mp3',
          minDurationSeconds: 2,
          maxDurationSeconds: 180,
        },
      },
    ];

    for (const ageSegment of ['kids', 'teens'] as const) {
      const sessionPayload = {
        user: {
          id: `std-s01-01-${ageSegment}`,
          name: ageSegment === 'kids' ? 'Sofía Kids' : 'Mateo Teens',
          email: `${ageSegment}@upwardenglish.local`,
          role: 'student',
        },
        student: {
          id: `std-s01-01-${ageSegment}`,
          level: 'A2',
          ageSegment,
          canSwitchInterface: false,
        },
        organizationId: 'org-e2e',
      };

      await page.unrouteAll({ behavior: 'ignoreErrors' });
      await page.route('**/api/v1/me', (route) => route.fulfill({ status: 200, json: sessionPayload }));
      await page.route('**/api/v1/auth/session', (route) => route.fulfill({ status: 200, json: sessionPayload }));
      await page.route('**/api/v1/auth/refresh', (route) => route.fulfill({ status: 200, json: sessionPayload }));
      await page.route('**/api/v1/feature-flags', (route) =>
        route.fulfill({ status: 200, json: { flags: { games: true, extra_content: true } } }),
      );

      for (const variant of variants) {
        const attemptId = `att-s01-01-${ageSegment}-${variant.id}`;
        await page.route(`**/api/v1/attempts/${attemptId}`, (route) =>
          route.fulfill({
            status: 200,
            json: {
              attempt: {
                id: attemptId,
                assignmentId: `asg-${attemptId}`,
                attemptNumber: 1,
                status: 'in_progress',
                startedAt: '2026-12-10T10:00:00.000Z',
                effectiveDueAt: '2026-12-15T18:00:00.000Z',
                completeUntil: '2026-12-16T18:00:00.000Z',
              },
              activity: {
                id: `act-${attemptId}`,
                title: 'Daily Routine Speaking',
                type: 'speaking',
                level: 'A2',
                config: variant.config,
              },
              answers: {},
              mediaId: null,
              correction: null,
              attemptToken: `tok-${attemptId}`,
            },
          }),
        );

        const assertSpeakingView = async () => {
          const promptBox = page.getByTestId('speaking-prompt');
          const promptParagraph = promptBox.getByRole('paragraph');
          await expect(promptParagraph).toHaveText('Describe your day.');
          await expect(promptParagraph).toHaveAttribute('lang', 'en');
          await expect(promptBox).not.toContainText('Graba tu voz leyendo la oración en voz alta.');
          await expect(page.getByText('00:00 / 03:00')).toBeVisible();
          await expect(page.getByText('Graba al menos 2 segundos.')).toBeVisible();

          const listenPromptBtn = promptBox.getByRole('button', {
            name: 'Escuchar: Describe your day.',
          });
          if (ageSegment === 'kids') {
            await expect(listenPromptBtn).toBeVisible();
          } else {
            await expect(listenPromptBtn).toHaveCount(0);
          }
        };

        // Apertura
        await page.goto(`/actividad/${attemptId}`);
        await assertSpeakingView();

        // Reanudación / recarga
        await page.reload();
        await assertSpeakingView();
      }
    }
  });
});
