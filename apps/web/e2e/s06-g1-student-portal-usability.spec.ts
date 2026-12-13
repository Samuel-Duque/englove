import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { expectTouchTargetMinSize } from './helpers/assertions';
import { addSessionCookie } from './session';

function createSilentWavBuffer(): Buffer {
  const sampleRate = 8000;
  const dataSize = 1600; // 0.2s mono 8-bit PCM
  const buf = Buffer.alloc(44 + dataSize, 0x80);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8, 'ascii');
  buf.write('fmt ', 12, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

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
    organizationId: 'org-s06-g1',
  };
}

async function mockCommonStudentApis(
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
}

test.describe('Sesión 06 · Grupo 1: Portal del alumno y completitud de actividades', () => {
  test('S05-01: Cabecera móvil Teens deja la barra inferior abajo y Perfil/Salir accesibles sin solapamiento a 390×844 y 680×844', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teens-s05-01', baseURL);
    await mockCommonStudentApis(page, makeStudentProfile('std-teens-nav', 'teens', 'Valentina Cruz'));

    for (const routePath of ['/inicio', '/progreso'] as const) {
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 680, height: 844 },
      ] as const) {
        await page.setViewportSize(viewport);
        await page.goto(routePath);
        await expect(page.locator('[data-theme="teens"]')).toBeVisible();

        const navLinks = page.getByTestId('student-nav-links');
        const profileLink = page.getByTestId('student-profile-link');
        const logoutBtn = page.getByTestId('student-logout-button');

        await expect(navLinks).toBeVisible();
        await expect(profileLink).toBeVisible();
        await expect(logoutBtn).toBeVisible();

        const navBox = await navLinks.boundingBox();
        const profileBox = await profileLink.boundingBox();
        const logoutBox = await logoutBtn.boundingBox();

        expect(navBox, `${routePath} ${viewport.width}px navBox`).not.toBeNull();
        expect(profileBox, `${routePath} ${viewport.width}px profileBox`).not.toBeNull();
        expect(logoutBox, `${routePath} ${viewport.width}px logoutBox`).not.toBeNull();

        expect(navBox!.y, `Barra inferior en ${routePath} (${viewport.width}px)`).toBeGreaterThan(700);
        expect(profileBox!.y).toBeLessThan(100);
        expect(logoutBox!.y).toBeLessThan(100);
        await expectTouchTargetMinSize(profileLink, {
          label: `${routePath} ${viewport.width}px profileLink`,
        });
        await expectTouchTargetMinSize(logoutBtn, {
          label: `${routePath} ${viewport.width}px logoutBtn`,
        });

        const overlapsNav = (box: NonNullable<typeof profileBox>) =>
          !(
            box.x + box.width <= navBox!.x ||
            navBox!.x + navBox!.width <= box.x ||
            box.y + box.height <= navBox!.y ||
            navBox!.y + navBox!.height <= box.y
          );
        expect(overlapsNav(profileBox!)).toBe(false);
        expect(overlapsNav(logoutBox!)).toBe(false);

        const hitChecks = await page.evaluate(() => {
          const checkCenter = (selector: string) => {
            const el = document.querySelector(selector);
            if (!el) return false;
            const rect = el.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
            return Boolean(hit && (hit === el || el.contains(hit)));
          };
          return {
            profileHit: checkCenter('[data-testid="student-profile-link"]'),
            logoutHit: checkCenter('[data-testid="student-logout-button"]'),
          };
        });
        expect(hitChecks).toEqual({ profileHit: true, logoutHit: true });

        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
      }
    }
  });

  test('S11-01, S05-02 y S01-05: reintento de sesión, recarga offline y aislamiento por alumno', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-s05-02', baseURL);

    const consoleWarningsAndErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning' || msg.type() === 'error') {
        consoleWarningsAndErrors.push(msg.text());
      }
    });

    const q1Id = '55555555-5555-4555-8555-555555555501';
    const a1Id = '66666666-6666-4666-8666-666666666601';
    const a2Id = '66666666-6666-4666-8666-666666666602';
    const q2Id = '55555555-5555-4555-8555-555555555502';
    const b1Id = '66666666-6666-4666-8666-666666666603';
    const b2Id = '66666666-6666-4666-8666-666666666604';

    // Caso A (S05-02): TimedChoiceGame en Kids y Teens (apertura y recarga)
    for (const ageSegment of ['kids', 'teens'] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      const profile = makeStudentProfile(`std-timed-${ageSegment}`, ageSegment, `Alumno ${ageSegment}`);
      await mockCommonStudentApis(page, profile);
      await page.route('**/api/v1/attempts/att-game-timed/events', (route) =>
        route.fulfill({ status: 201, json: { ok: true } }),
      );
      await page.route('**/api/v1/attempts/att-game-timed', (route) =>
        route.fulfill({
          status: 200,
          json: {
            attempt: { id: 'att-game-timed', assignmentId: null, attemptNumber: 1, status: 'in_progress' },
            activity: {
              id: 'act-game-timed',
              title: 'Quick Quiz Sprint',
              type: 'game',
              level: 'A2',
              config: {
                type: 'game',
                mechanic: 'timed_choice',
                instructions: 'Choose the best option.',
                settings: {
                  timeLimitSeconds: 20,
                  questions: [
                    {
                      id: q1Id,
                      prompt: 'She ____ to school every day.',
                      options: [
                        { id: a1Id, text: 'walks' },
                        { id: a2Id, text: 'walk' },
                      ],
                    },
                    {
                      id: q2Id,
                      prompt: 'They ____ happy yesterday.',
                      options: [
                        { id: b1Id, text: 'were' },
                        { id: b2Id, text: 'was' },
                      ],
                    },
                  ],
                },
              },
            },
            answers: { choices: { [q1Id]: a1Id } },
            mediaId: null,
            correction: null,
            attemptToken: 'tok-timed',
          },
        }),
      );

      await page.goto('/actividad/att-game-timed');
      await expect(page.getByText('Pregunta 1 de 2', { exact: true })).toBeVisible();
      await expect(page.getByText('El guardado local falló')).toHaveCount(0);

      await page.reload();
      await expect(page.getByText('Pregunta 1 de 2', { exact: true })).toBeVisible();
      await expect(page.getByText('El guardado local falló')).toHaveCount(0);
    }

    // Caso B (S01-05): open_question con /me demorado, escritura inmediata offline, recarga y aislamiento de alumno
    let activeUser = makeStudentProfile('std-s01-05-u1', 'teens', 'Alumno Uno');
    let identityReady = false;
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ status: 200, json: { flags: { games: true, extra_content: true } } }),
    );
    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill(identityReady ? { status: 200, json: activeUser } : { status: 503, json: {} });
    });
    await page.route('**/api/v1/attempts/att-s01-05-open', (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: { id: 'att-s01-05-open', assignmentId: 'asg-open', attemptNumber: 1, status: 'in_progress' },
          activity: {
            id: 'act-open-s01-05',
            title: 'My Favorite Place',
            type: 'open_question',
            level: 'B1',
            config: {
              items: [
                {
                  id: '77777777-7777-4777-8777-777777777701',
                  prompt: 'Describe your favorite place in town.',
                },
              ],
            },
          },
          answers: {},
          mediaId: null,
          correction: null,
          attemptToken: 'tok-open-s01-05',
        },
      }),
    );
    await page.route('**/api/v1/attempts/att-s01-05-open/events', (route) =>
      route.abort('internetdisconnected'),
    );

    await page.goto('/actividad/att-s01-05-open');
    await expect(page.getByText('No pudimos confirmar tu sesión. Intenta de nuevo.')).toBeVisible();
    identityReady = true;
    await page.getByRole('button', { name: 'Reintentar' }).click();
    const textarea = page.getByRole('textbox', { name: /Tu respuesta en inglés/ });
    await expect(textarea).toBeVisible();

    await context.setOffline(true);
    const savedText = 'The botanical garden is quiet and green.';
    await textarea.fill(savedText);
    await expect(page.getByText('Guardado en este dispositivo', { exact: true })).toBeVisible();
    await expect(page.getByText('El guardado local falló')).toHaveCount(0);

    // Recargar con el mismo alumno (aún offline, sin persistir en API): debe restaurar desde cola local
    await context.setOffline(false);
    await page.reload();
    await expect(textarea).toHaveValue(savedText);

    // Cambiar al alumno 2 y recargar: no debe heredar respuestas del alumno 1
    activeUser = makeStudentProfile('std-s01-05-u2', 'teens', 'Alumna Dos');
    await page.reload();
    await expect(textarea).toHaveValue('');

    const identityErrors = consoleWarningsAndErrors.filter((text) =>
      text.includes('OFFLINE_IDENTITY_REQUIRED'),
    );
    expect(identityErrors).toEqual([]);
  });

  test('S05-02: un guardado ajeno conserva el fallo y el reintento exige confirmar IndexedDB', async ({
    page,
    context,
    baseURL,
  }) => {
    const firstId = '77777777-7777-4777-8777-777777777702';
    const secondId = '77777777-7777-4777-8777-777777777703';
    const abortedText = 'Save this updated first response.';
    await page.addInitScript(({ firstId, secondId, abortedText }) => {
      let failedFirst = false;
      let abortedUpdate = false;
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
        const candidate = this.name === 'pendingEvents' && typeof value === 'object' && value !== null && 'payload' in value
          ? value.payload : null;
        const payload = typeof candidate === 'object' && candidate !== null ? candidate : {};
        const itemId = 'itemId' in payload ? payload.itemId : undefined;
        if (itemId === firstId && !failedFirst) {
          failedFirst = true;
          throw new DOMException('Guardado rechazado en la prueba', 'QuotaExceededError');
        }
        const request = key === undefined ? add.call(this, value) : add.call(this, value, key);
        if (itemId === secondId) {
          this.transaction.addEventListener('complete', () => {
            sessionStorage.setItem('test-second-response-committed', 'yes');
          });
        }
        if (itemId === firstId && 'answer' in payload && payload.answer === abortedText && !abortedUpdate) {
          abortedUpdate = true;
          request.addEventListener('success', () => this.transaction.abort());
        }
        return request;
      };
    }, { firstId, secondId, abortedText });
    await addSessionCookie(context, 'mock-s05-02-save', baseURL);
    await mockCommonStudentApis(page, makeStudentProfile('std-s05-02-save', 'teens', 'Alumno de prueba'));
    const attemptId = 'att-s05-02-save';
    await page.route(`**/api/v1/attempts/${attemptId}`, (route) =>
      route.fulfill({
        status: 200,
        json: {
          attempt: { id: attemptId, assignmentId: 'asg-open', attemptNumber: 1, status: 'in_progress' },
          activity: {
            id: 'act-open-s05-02-save',
            title: 'Two Short Answers',
            type: 'open_question',
            level: 'B1',
            config: { items: [
              { id: firstId, prompt: 'Describe your favorite place.' },
              { id: secondId, prompt: 'Describe your favorite food.' },
            ] },
          },
          answers: {},
          mediaId: null,
          correction: null,
          attemptToken: 'tok-s05-02-save',
        },
      }),
    );
    await page.route(`**/api/v1/attempts/${attemptId}/events`, (route) =>
      route.abort('internetdisconnected'),
    );

    await page.goto(`/actividad/${attemptId}`, { waitUntil: 'domcontentloaded' });
    const first = page.getByRole('textbox', { name: 'Tu respuesta en inglés para pregunta 1' });
    const second = page.getByRole('textbox', { name: 'Tu respuesta en inglés para pregunta 2' });
    await expect(first).toBeVisible();
    await context.setOffline(true);

    const saveError = page.getByText('El guardado local falló', { exact: true });
    const saved = page.getByText('Guardado en este dispositivo', { exact: true });
    const retry = page.getByRole('button', { name: 'Reintentar guardado' });
    await first.fill('First response');
    await expect(saveError).toBeVisible();
    await second.fill('Second response');
    await page.waitForFunction(() => sessionStorage.getItem('test-second-response-committed') === 'yes');
    await expect(saveError).toBeVisible();
    await expect(saved).toHaveCount(0);
    await retry.click();
    await expect(saved).toBeVisible();

    await first.fill(abortedText);
    await expect(saveError).toBeVisible();
    await expect(saved).toHaveCount(0);
    await retry.click();
    await expect(saved).toBeVisible();

    await context.setOffline(false);
    await page.reload();
    await expect(first).toHaveValue(abortedText);
    await expect(second).toHaveValue('Second response');
  });

  test('S05-03: Speaking muestra y reproduce exampleUrl HTTPS en Kids y Teens, falla sin bloquear y conserva S01-01 sin ejemplo', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-s05-03', baseURL);
    const wavBuffer = createSilentWavBuffer();
    const validSampleUrl = 'https://demo.r2.cloudflarestorage.com/samples/day.wav';
    const brokenSampleUrl = 'https://demo.r2.cloudflarestorage.com/samples/missing.wav';
    const externalSampleUrl = 'https://example.test/samples/day.wav';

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

    for (const ageSegment of ['kids', 'teens'] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      const profile = makeStudentProfile(`std-spk-${ageSegment}`, ageSegment, `Speaking ${ageSegment}`);
      await mockCommonStudentApis(page, profile);

      await page.route(validSampleUrl, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'audio/wav',
          body: wavBuffer,
        }),
      );
      await page.route(brokenSampleUrl, (route) => route.abort('failed'));

      const mockSpeakingAttempt = (attemptId: string, exampleUrl?: string | null, maxDurationSeconds = 180) =>
        page.route(`**/api/v1/attempts/${attemptId}`, (route) =>
          route.fulfill({
            status: 200,
            json: {
              attempt: { id: attemptId, assignmentId: `asg-${attemptId}`, attemptNumber: 1, status: 'in_progress' },
              activity: {
                id: `act-${attemptId}`,
                title: 'Daily Routine Speaking',
                type: 'speaking',
                level: 'A2',
                config: {
                  prompt: 'Describe your day.',
                  ...(exampleUrl !== undefined ? { exampleUrl } : {}),
                  minDurationSeconds: 2,
                  maxDurationSeconds,
                },
              },
              answers: {},
              mediaId: null,
              correction: null,
              attemptToken: `tok-${attemptId}`,
            },
          }),
        );

      // 1) Con exampleUrl HTTPS válido
      await mockSpeakingAttempt(`att-spk-valid-${ageSegment}`, validSampleUrl);
      await page.goto(`/actividad/att-spk-valid-${ageSegment}`, { waitUntil: 'domcontentloaded' });

      const promptBox = page.getByTestId('speaking-prompt');
      const promptParagraph = promptBox.getByRole('paragraph');
      await expect(promptParagraph).toHaveText('Describe your day.');
      const exampleBox = page.getByTestId('speaking-example');
      await expect(exampleBox).toBeVisible();
      const exampleAudio = exampleBox.locator('audio[controls][aria-label="Escuchar ejemplo de tu profesora"]');
      await expect(exampleAudio).toBeVisible();
      await expect(exampleAudio).toHaveAttribute('src', validSampleUrl);
      await expectTouchTargetMinSize(exampleAudio, {
        minWidth: 0,
        minHeight: 48,
        label: `speaking example audio (${ageSegment})`,
      });
      await expect
        .poll(() => exampleAudio.evaluate((el: HTMLAudioElement) => el.readyState))
        .toBeGreaterThanOrEqual(1);

      if (ageSegment === 'teens') {
        await expect(page.getByRole('main').getByRole('button', { name: /Escuchar/i })).toHaveCount(0);
      } else {
        await expect(
          promptBox.getByRole('button', { name: 'Escuchar: Describe your day.' }),
        ).toBeVisible();
      }

      const axe = await new AxeBuilder({ page })
        .include('main')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(axe.violations).toEqual([]);

      // 2) Con exampleUrl roto: aviso no bloqueante + enlace accesible + Grabar audio habilitado
      await mockSpeakingAttempt(`att-spk-broken-${ageSegment}`, brokenSampleUrl);
      await page.goto(`/actividad/${`att-spk-broken-${ageSegment}`}`, { waitUntil: 'domcontentloaded' });
      await expect(exampleBox.getByRole('status')).toBeVisible();
      const fallbackLink = exampleBox.getByRole('link', {
        name: 'Abrir audio de ejemplo',
      });
      await expect(fallbackLink).toBeVisible();
      await expect(fallbackLink).toHaveAttribute('href', brokenSampleUrl);
      await expect(fallbackLink).toHaveAttribute('target', '_blank');
      await expectTouchTargetMinSize(fallbackLink, {
        minWidth: 0,
        minHeight: 48,
        label: `speaking fallback link (${ageSegment})`,
      });
      await expect(page.getByRole('button', { name: 'Grabar audio' })).toBeEnabled();

      // 3) Sin exampleUrl: cero reproductor de ejemplo, consigna S01-01 intacta
      await mockSpeakingAttempt(`att-spk-none-${ageSegment}`, null);
      await page.goto(`/actividad/att-spk-none-${ageSegment}`, { waitUntil: 'domcontentloaded' });
      await expect(promptParagraph).toHaveText('Describe your day.');
      await expect(exampleBox).toHaveCount(0);

      // 4) Un origen HTTPS externo se ofrece en un enlace y no se intenta embeber.
      await mockSpeakingAttempt(`att-spk-external-${ageSegment}`, externalSampleUrl);
      await page.goto(`/actividad/att-spk-external-${ageSegment}`, { waitUntil: 'domcontentloaded' });
      const externalLink = exampleBox.getByRole('link', { name: 'Abrir audio de ejemplo' });
      await expect(externalLink).toHaveAttribute('href', externalSampleUrl);
      await expect(externalLink).toHaveAttribute('target', '_blank');
      await expect(externalLink).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(exampleBox.locator('audio')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Grabar audio' })).toBeEnabled();

      // 5) Config inválida: mensaje recuperable y ningún control de grabación o entrega.
      await mockSpeakingAttempt(`att-spk-invalid-${ageSegment}`, undefined, 301);
      await page.goto(`/actividad/att-spk-invalid-${ageSegment}`, { waitUntil: 'domcontentloaded' });
      await expect(page.getByText('No pudimos cargar el contenido de esta actividad.', { exact: false })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reintentar' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Grabar audio' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Entregar actividad' })).toHaveCount(0);
      await expect(promptParagraph).toHaveCount(0);
    }
  });

  test('S05-06: /progreso y /feedback mantienen tema Teens en carga/error, /juegos ofrece Reintentar amigable y errores conservan h1 único', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-s05-06', baseURL);

    const teensProfile = makeStudentProfile('std-s05-06-teens', 'teens', 'Mateo Teens');
    await mockCommonStudentApis(page, teensProfile);

    // Establecer sesión Teens previa (como al navegar desde /inicio)
    await page.goto('/inicio');
    await expect(page.locator('[data-theme="teens"]')).toBeVisible();

    // 1) /progreso: /me falla (503) y /me/progress demora y falla (503) -> carga y error Teens + h1 único + recuperación
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    let failMe = true;
    let failProgress = true;
    let releaseProgress: () => void = () => {};
    let progressGate = new Promise<void>((resolve) => {
      releaseProgress = resolve;
    });

    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ status: 200, json: { flags: { games: true, extra_content: true } } }),
    );
    await page.route('**/api/v1/me', (route) =>
      failMe
        ? route.fulfill({ status: 503, json: { statusCode: 503, code: 'UNAVAILABLE', message: 'Sin conexión' } })
        : route.fulfill({ status: 200, json: teensProfile }),
    );
    await page.route('**/api/v1/me/progress', async (route) => {
      await progressGate;
      if (failProgress) {
        await route.fulfill({ status: 503, json: { statusCode: 503, code: 'UNAVAILABLE', message: 'Sin conexión' } });
      } else {
        await route.fulfill({
          status: 200,
          json: {
            streak: { weeks: 2, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0, periodKey: null },
            badges: [],
            activities: [],
          },
        });
      }
    });

    await page.goto('/progreso');
    await expect(page.locator('[data-theme="teens"]')).toBeVisible();
    await expect(page.getByText('Cargando tu progreso…')).toBeVisible();
    await expect(page.getByText('Abriendo tu diario de logros…')).toHaveCount(0);

    releaseProgress();
    const progressMain = page.getByRole('main');
    await expect(progressMain.getByRole('heading', { level: 1, name: 'Atención' })).toBeVisible();
    await expect(progressMain.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.getByText('¡Ups!')).toHaveCount(0);

    failMe = false;
    failProgress = false;
    progressGate = Promise.resolve();
    await progressMain.getByRole('button', { name: 'Reintentar' }).click();
    await expect(progressMain.getByRole('heading', { level: 1, name: 'Tu Progreso y Logros' })).toBeVisible();

    // 2) /feedback: /me falla (503) y /student/feedback demora y falla (503) -> carga y error Teens + h1 único + recuperación
    failMe = true;
    let failFeedback = true;
    let releaseFeedback: () => void = () => {};
    let feedbackGate = new Promise<void>((resolve) => {
      releaseFeedback = resolve;
    });
    await page.route('**/api/v1/student/feedback', async (route) => {
      await feedbackGate;
      if (failFeedback) {
        await route.fulfill({ status: 503, json: { statusCode: 503, code: 'UNAVAILABLE', message: 'Sin conexión' } });
      } else {
        await route.fulfill({ status: 200, json: { items: [] } });
      }
    });

    await page.goto('/feedback');
    await expect(page.locator('[data-theme="teens"]')).toBeVisible();
    await expect(page.getByText('Cargando tu retroalimentación…')).toBeVisible();
    await expect(page.getByText('Trayendo las postales de tu profesora…')).toHaveCount(0);

    releaseFeedback();
    const feedbackMain = page.getByRole('main');
    await expect(feedbackMain.getByRole('heading', { level: 1, name: 'Atención' })).toBeVisible();
    await expect(feedbackMain.getByRole('heading', { level: 1 })).toHaveCount(1);

    failMe = false;
    failFeedback = false;
    feedbackGate = Promise.resolve();
    await feedbackMain.getByRole('button', { name: 'Reintentar' }).click();
    await expect(feedbackMain.getByRole('heading', { level: 1, name: 'Mi Feedback' })).toBeVisible();
    await expect(feedbackMain.getByRole('heading', { level: 2, name: 'Aún no tienes actividades calificadas' })).toBeVisible();

    // 3) /extra y /perfil y /actividad/[id]: error mantiene h1 único
    await page.route('**/api/v1/resources', (route) =>
      route.fulfill({ status: 503, json: { statusCode: 503, code: 'UNAVAILABLE', message: 'Sin conexión' } }),
    );
    await page.goto('/extra');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);

    failMe = true;
    await page.goto('/perfil');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);

    failMe = false;
    await page.route('**/api/v1/attempts/att-error-h1', (route) =>
      route.fulfill({ status: 503, json: { statusCode: 503, code: 'UNAVAILABLE', message: 'Sin conexión' } }),
    );
    await page.goto('/actividad/att-error-h1');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toHaveCount(1);

    // 4) /juegos (Kids y Teens): error técnico crudo de /me/games muestra mensaje amigable en español + Reintentar >= 48x48 + recuperación
    for (const ageSegment of ['teens', 'kids'] as const) {
      await page.unrouteAll({ behavior: 'ignoreErrors' });
      const segmentProfile = makeStudentProfile(`std-games-${ageSegment}`, ageSegment, `Gamer ${ageSegment}`);
      let gamesFail = true;
      await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
        route.fulfill({ status: 200, json: segmentProfile }),
      );
      await page.route('**/api/v1/feature-flags', (route) =>
        route.fulfill({ status: 200, json: { flags: { games: true, extra_content: true } } }),
      );
      await page.route('**/api/v1/me/games*', (route) => {
        if (gamesFail) {
          return route.fulfill({
            status: 503,
            contentType: 'text/plain',
            body: 'Service Unavailable',
          });
        }
        return route.fulfill({
          status: 200,
          json: {
            total: 1,
            items: [
              {
                id: 'game-retry-1',
                title: 'Recovered Match',
                mechanic: 'match',
                level: 'A2',
                expectedDurationSeconds: 180,
                minPlausibleSeconds: 15,
                bestStars: 0,
                lastStars: 0,
                bestScore: null,
                bestMaxScore: 5.0,
                attemptsCount: 0,
                lastPlayedAt: null,
                status: 'not_started',
                inProgressAttemptId: null,
              },
            ],
          },
        });
      });

      await page.goto('/juegos');
      const main = page.getByRole('main');
      const alertText = main.getByRole('alert');
      await expect(alertText).toBeVisible();
      await expect(alertText).not.toContainText('Error 503');
      await expect(alertText).not.toContainText('Service Unavailable');

      const retryBtn = main.getByRole('button', { name: 'Reintentar', exact: true });
      const closeBtn = main.getByRole('button', { name: 'Cerrar', exact: true });
      await expect(retryBtn).toBeVisible();
      await expect(closeBtn).toBeVisible();
      await expectTouchTargetMinSize(retryBtn, { label: `games error retry (${ageSegment})` });
      await expectTouchTargetMinSize(closeBtn, { label: `games error close (${ageSegment})` });

      gamesFail = false;
      await retryBtn.click();
      await expect(main.getByRole('heading', { name: 'Recovered Match' })).toBeVisible();
      await expect(alertText).toHaveCount(0);
    }
  });
});
