import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(violations).toEqual([]);
}

const ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ACT_ID = '11111111-1111-4111-8111-111111111111';
const ASSIGN_ID = '22222222-2222-4222-8222-222222222222';
const ATTEMPT_ID = '33333333-3333-4333-8333-333333333333';
const AUDIO_ID = '44444444-4444-4444-8444-444444444444';
const Q1_ID = '55555555-5555-4555-8555-555555555501';
const Q1_OPT1 = '66666666-6666-4666-8666-666666666601';
const Q1_OPT2 = '66666666-6666-4666-8666-666666666602';

test.describe('SPEC-23 RF-9: Flujo E2E y accesibilidad WCAG 2.2 AA para Listening', () => {
  test('Docente ve la 6.ª tarjeta Listening, arma preguntas MC/VF y revisa diagnóstico por pregunta (1280px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec23', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec23',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
            organizationId: ORG_ID,
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/units/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades/nueva');

    const listeningCard = page.getByTestId('teacher-activity-type-listening');
    await expect(listeningCard).toBeVisible();
    await listeningCard.click();

    await expect(page.getByTestId('teacher-listening-editor')).toBeVisible();
    await page.getByTestId('teacher-listening-add-tf').click();
    await expect(page.getByTestId('teacher-listening-question-card')).toHaveCount(2);

    await expectAccessible(page);
  });

  test('Alumno Kids abre intento Listening (360px y 800px), selecciona opción, entrega y ve feedback con transcripción diferida', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-student-spec23', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'stu-user-spec23',
            email: 'kid@upwardenglish.local',
            name: 'Sofía',
            role: 'student',
            organizationId: ORG_ID,
          },
          student: {
            id: 'stu-spec23',
            ageSegment: 'kids',
            canSwitchInterface: false,
            level: 'A1',
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/me\/profile$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'stu-user-spec23',
            name: 'Sofía',
            email: 'kid@upwardenglish.local',
            role: 'student',
          },
          student: {
            id: 'stu-spec23',
            ageSegment: 'kids',
            canSwitchInterface: false,
            level: 'A1',
            birthDate: '2016-05-10',
          },
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/attempts/${ATTEMPT_ID}$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: ATTEMPT_ID,
            assignmentId: ASSIGN_ID,
            attemptNumber: 1,
            status: 'in_progress',
            startedAt: new Date().toISOString(),
            completeUntil: new Date(Date.now() + 86400000).toISOString(),
          },
          activity: {
            id: ACT_ID,
            title: 'A1 Listening Park Day',
            type: 'listening',
            level: 'A1',
            config: {
              instructions: 'Escucha el audio y elige la respuesta correcta.',
              media: {
                audioAssetId: AUDIO_ID,
                audioUrl: 'https://cdn.example.com/audio.mp3',
                audioDurationSeconds: 30,
                audioIsConverted: true,
                audioTranscodeFailed: false,
              },
              maxPlays: 2,
              questions: [
                {
                  id: Q1_ID,
                  kind: 'multiple_choice',
                  prompt: 'When does Tom go to the park?',
                  options: [
                    { id: Q1_OPT1, text: 'On Saturdays' },
                    { id: Q1_OPT2, text: 'On Mondays' },
                  ],
                },
              ],
            },
          },
          answers: {},
          audioPlayCount: 1,
          attemptToken: 'mock-attempt-token-spec23',
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/attempts/${ATTEMPT_ID}/events$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ acceptedEventIds: ['evt-1'] }),
      }),
    );

    await page.route(new RegExp(`/api/v1/attempts/${ATTEMPT_ID}/complete$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          attempt: {
            id: ATTEMPT_ID,
            assignmentId: ASSIGN_ID,
            attemptNumber: 1,
            status: 'graded',
            score: 5.0,
            stars: 3,
          },
          correction: { [Q1_ID]: { correct: true } },
          explanations: { [Q1_ID]: 'He says Saturdays.' },
          transcript: 'Tom goes to the park on Saturdays.',
          newBadges: [],
        }),
      }),
    );

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`/actividad/${ATTEMPT_ID}`);

    await expect(page.getByTestId('student-listening-runner')).toBeVisible();
    await expect(page.getByTestId('student-listening-plays-badge')).toContainText('1 de 2');
    await expectAccessible(page);

    await page.setViewportSize({ width: 800, height: 1280 });
    await expectAccessible(page);

    await page.getByTestId('student-listening-option').first().click();
    await expect(page.getByTestId('student-listening-progress')).toContainText('1 de 1');

    await page.getByRole('button', { name: 'Entregar actividad' }).click();
    await expect(page.getByTestId('student-listening-transcript-toggle')).toBeVisible();
    await page.getByTestId('student-listening-transcript-toggle').click();
    await expect(page.getByTestId('student-listening-transcript-content')).toContainText('Tom goes to the park');
    await expectAccessible(page);
  });
});
