import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectTouchTarget(control: Locator) {
  await expect(control).toBeVisible();
  const box = await control.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(48);
  expect(box?.width).toBeGreaterThanOrEqual(48);
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

test.describe('SPEC-19 RF-10: Nota de voz docente en /revision y /feedback', () => {
  test('Profesora graba, sube, confirma y guarda nota de voz docente en /revision con axe limpio', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    // Mock MediaRecorder y getUserMedia en navegador (con duración simulada >= 2 s)
    await page.addInitScript(() => {
      const baseNow = Date.now();
      let nowTick = 0;
      const originalDateNow = Date.now.bind(Date);
      Date.now = () => {
        // Avanza el reloj de grabación al consultar duración dentro del recorder
        return originalDateNow() + nowTick;
      };

      const fakeTrack = { stop: () => {} };
      const fakeStream = { getTracks: () => [fakeTrack] };

      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
          getUserMedia: async () => fakeStream,
        },
      });

      class FakeMediaRecorder {
        static isTypeSupported(mime: string) {
          return mime.includes('audio/webm');
        }
        state: 'inactive' | 'recording' = 'inactive';
        mimeType = 'audio/webm';
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        onstop: (() => void) | null = null;

        start() {
          this.state = 'recording';
          nowTick = 0;
        }
        stop() {
          this.state = 'inactive';
          nowTick = 3_000;
          const payload = new Blob([new Uint8Array(256)], { type: this.mimeType });
          this.ondataavailable?.({ data: payload });
          this.onstop?.();
        }
      }

      Object.defineProperty(window, 'MediaRecorder', {
        configurable: true,
        value: FakeMediaRecorder,
      });
      void baseNow;
    });

    const newAudioAssetId = '11111111-1111-4111-8111-111111111111';
    let uploadUrlCalled = false;
    let putCalled = false;
    let confirmCalled = false;
    let savedTeacherAudioAssetId: string | null | undefined;

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec19',
            email: 'teacher@upwardenglish.local',
            name: 'Profesora Clara',
            role: 'teacher',
          },
          organizationId: 'org-spec19',
        }),
      }),
    );

    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
    );

    await page.route('**/api/v1/groups?*', (route) =>
      route.fulfill({
        json: {
          items: [{ id: 'grp-1', name: 'Grupo A1 Mañana', level: 'A1', activeStudentsCount: 5 }],
          total: 1,
        },
      }),
    );

    const attemptItem = {
      student: { id: 'std-1', displayName: 'Mateo Gómez', ageSegment: 'kids' },
      group: { id: 'grp-1', name: 'Grupo A1 Mañana' },
      activity: { id: 'act-1', title: 'My Morning Routine', type: 'speaking' },
      assignment: { id: 'asg-1', dueAt: '2026-12-30T18:00:00.000Z', cancelledAt: null },
      attempt: {
        attemptId: 'att-spec19-1',
        attemptNumber: 1,
        status: 'graded',
        score: 4.5,
        stars: 3,
        finishedAt: '2026-12-24T15:00:00.000Z',
        gradedAt: '2026-12-24T16:00:00.000Z',
        retryGrantedAt: null,
        retryExtendUntil: null,
        effectiveDueAt: '2026-12-30T18:00:00.000Z',
        canGrantRetry: true,
      },
      review: {
        id: 'rev-1',
        comment: 'Excelente pronunciación.',
        stickers: ['great_job'],
        reviewerId: 'tch-spec19',
        teacherAudio: null,
        createdAt: '2026-12-24T16:00:00.000Z',
        updatedAt: '2026-12-24T16:00:00.000Z',
      },
      mediaAsset: null,
    };

    await page.route('**/api/v1/reviews/queue?*', (route) =>
      route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } }),
    );
    await page.route('**/api/v1/reviews/graded?*', (route) =>
      route.fulfill({ json: { items: [attemptItem], total: 1, offset: 0, limit: 20 } }),
    );
    await page.route('**/api/v1/attempts/att-spec19-1/review-detail', (route) =>
      route.fulfill({
        json: {
          ...attemptItem,
          items: [{ id: 'it-1', prompt: 'Describe your morning.' }],
          answers: {},
          attemptHistory: [],
        },
      }),
    );
    await page.route('**/api/v1/reviews/attempts/att-spec19-1/audio/upload-url', (route) => {
      uploadUrlCalled = true;
      return route.fulfill({
        status: 201,
        json: {
          assetId: newAudioAssetId,
          uploadUrl: 'https://fake.r2.cloudflarestorage.com/review-audio/upload',
          expiresAt: '2026-12-25T20:00:00.000Z',
        },
      });
    });
    await page.route('https://fake.r2.cloudflarestorage.com/review-audio/upload', (route) => {
      putCalled = true;
      return route.fulfill({ status: 200, body: '' });
    });
    await page.route(`**/api/v1/reviews/audio/${newAudioAssetId}/confirm`, (route) => {
      confirmCalled = true;
      return route.fulfill({
        status: 200,
        json: {
          assetId: newAudioAssetId,
          status: 'ready',
          durationSeconds: 3,
        },
      });
    });
    await page.route('**/api/v1/attempts/att-spec19-1/review', async (route) => {
      const payload = JSON.parse(route.request().postData() ?? '{}') as {
        teacherAudioAssetId?: string | null;
      };
      savedTeacherAudioAssetId = payload.teacherAudioAssetId;
      await route.fulfill({
        status: 200,
        json: {
          ...attemptItem,
          review: {
            ...attemptItem.review,
            teacherAudio: {
              id: newAudioAssetId,
              status: 'ready',
              durationSeconds: 3,
              isConverted: true,
              transcodeFailed: false,
              retentionUntil: '2027-01-23T16:00:00.000Z',
            },
          },
          items: [{ id: 'it-1', prompt: 'Describe your morning.' }],
          answers: {},
          attemptHistory: [],
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/revision');
    await page.getByRole('tab', { name: /Calificados/i }).click();
    await expect(page.getByTestId('teacher-review-audio-section')).toBeVisible();
    await expectTouchTarget(page.getByTestId('teacher-review-audio-record'));
    await expectAccessible(page);

    // Flujo interactivo: grabar -> detener -> subir/confirmar -> guardar revisión
    await page.getByTestId('teacher-review-audio-record').click();
    await expect(page.getByTestId('teacher-review-audio-stop')).toBeVisible();
    await page.getByTestId('teacher-review-audio-stop').click();

    await expect(page.getByTestId('teacher-review-audio-player')).toBeVisible();
    expect(uploadUrlCalled).toBe(true);
    expect(putCalled).toBe(true);
    expect(confirmCalled).toBe(true);

    await page.getByRole('button', { name: /Guardar revisión y retroalimentación/i }).click();
    await expect(page.getByText(/guardadas exitosamente/i)).toBeVisible();
    expect(savedTeacherAudioAssetId).toBe(newAudioAssetId);
  });

  test('Alumno Kids y Teens ven reproductor de nota de voz, solicitan URL perezosa y cumplen axe en 360/800/1280', async ({
    page,
    context,
    baseURL,
  }) => {
    for (const ageSegment of ['kids', 'teens'] as const) {
      let playbackUrlRequests = 0;
      await addSessionCookie(context, `mock-${ageSegment}-token`, baseURL);
      await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
        route.fulfill({
          json: {
            user: {
              id: `std-${ageSegment}`,
              name: ageSegment === 'kids' ? 'Sofía Ríos' : 'Valentina Cruz',
              email: `${ageSegment}@spec19.local`,
              role: 'student',
            },
            student: {
              id: `std-${ageSegment}`,
              ageSegment,
              level: 'A2',
              canSwitchInterface: true,
            },
          },
        }),
      );
      await page.route('**/api/v1/feature-flags', (route) =>
        route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
      );
      await page.route('**/api/v1/me/feedback/att-ready/audio-url', (route) => {
        playbackUrlRequests += 1;
        return route.fulfill({
          status: 200,
          json: {
            url: 'https://fake.r2.cloudflarestorage.com/review-audio/ready.mp4',
            expiresAt: '2026-12-25T20:05:00.000Z',
            expiresIn: 300,
            isConverted: true,
            transcodeFailed: false,
            durationSeconds: 25,
            format: 'converted',
            compatibilityWarning: false,
          },
        });
      });
      await page.route('**/api/v1/student/feedback', (route) =>
        route.fulfill({
          json: {
            items: [
              {
                assignmentId: 'asg-ready',
                activityTitle: 'Daily Speaking Practice',
                activityType: 'speaking',
                hasAvailableRetry: false,
                effectiveDueAt: '2026-12-30T18:00:00.000Z',
                latestAttempt: {
                  id: 'att-ready',
                  attemptNumber: 1,
                  score: 4.8,
                  stars: 3,
                  gradedAt: '2026-12-24T16:00:00.000Z',
                  comment: '¡Muy buena entonación!',
                  stickers: [],
                  teacherAudio: {
                    id: 'aud-ready',
                    status: 'ready',
                    durationSeconds: 25,
                    isConverted: true,
                    transcodeFailed: false,
                    retentionUntil: '2027-01-23T16:00:00.000Z',
                  },
                },
                attempts: [],
              },
              {
                assignmentId: 'asg-expired',
                activityTitle: 'Past Simple Story',
                activityType: 'open_question',
                hasAvailableRetry: false,
                effectiveDueAt: '2026-11-30T18:00:00.000Z',
                latestAttempt: {
                  id: 'att-expired',
                  attemptNumber: 1,
                  score: 4.2,
                  stars: 2,
                  gradedAt: '2026-11-01T16:00:00.000Z',
                  comment: 'Buen uso del pasado simple.',
                  stickers: [],
                  teacherAudio: {
                    id: 'aud-expired',
                    status: 'deleted',
                    durationSeconds: 18,
                    isConverted: true,
                    transcodeFailed: false,
                    retentionUntil: null,
                  },
                },
                attempts: [],
              },
            ],
          },
        }),
      );

      for (const viewport of [
        { width: 360, height: 800 },
        { width: 800, height: 1280 },
        { width: 1280, height: 800 },
      ]) {
        await page.setViewportSize(viewport);
        await page.goto('/feedback');
        await expectTouchTarget(page.getByTestId('student-feedback-audio-play'));
        await expect(page.getByTestId('student-feedback-audio-expired')).toBeVisible();
        await expectAccessible(page);
      }

      // Verificar carga perezosa: no se solicita la URL firmada hasta pulsar reproducir
      expect(playbackUrlRequests).toBe(0);
      await page.getByTestId('student-feedback-audio-play').click();
      await expect.poll(() => playbackUrlRequests).toBe(1);
    }
  });
});
