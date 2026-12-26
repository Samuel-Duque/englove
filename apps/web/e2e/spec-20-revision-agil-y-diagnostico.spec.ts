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

const CRIT_1 = '11111111-1111-4111-8111-111111111111';
const CRIT_2 = '22222222-2222-4222-8222-222222222222';
const LVL_1A = '11111111-1111-4111-8111-aaaaaaaaaaaa';
const LVL_1B = '11111111-1111-4111-8111-bbbbbbbbbbbb';
const LVL_2A = '22222222-2222-4222-8222-aaaaaaaaaaaa';
const LVL_2B = '22222222-2222-4222-8222-bbbbbbbbbbbb';

const STRUCTURED_RUBRIC = {
  criteria: [
    {
      id: CRIT_1,
      title: 'Claridad y pronunciación',
      levels: [
        { id: LVL_1A, label: 'Excelente', description: 'Muy clara', points: 5.0 },
        { id: LVL_1B, label: 'En proceso', description: 'Pausas leves', points: 3.0 },
      ],
    },
    {
      id: CRIT_2,
      title: 'Vocabulario',
      levels: [
        { id: LVL_2A, label: 'Amplio', description: 'Usa la unidad', points: 4.5 },
        { id: LVL_2B, label: 'Básico', description: 'Repetitivo', points: 2.5 },
      ],
    },
  ],
};

function makeQueueItem(index: number, assignmentId: string) {
  const num = String(index).padStart(2, '0');
  return {
    student: { id: `std-${num}`, displayName: `Estudiante ${num}`, ageSegment: 'kids' as const },
    group: { id: 'grp-1', name: 'Grupo A1 Mañana' },
    activity: { id: 'act-spk-1', title: 'My Morning Routine', type: 'speaking' as const },
    assignment: { id: assignmentId, dueAt: '2026-12-30T18:00:00.000Z', cancelledAt: null },
    attempt: {
      attemptId: `att-${num}`,
      attemptNumber: 1,
      status: 'pending_review' as const,
      score: null,
      stars: 0,
      finishedAt: '2026-12-25T15:00:00.000Z',
      gradedAt: null,
      retryGrantedAt: null,
      retryExtendUntil: null,
      effectiveDueAt: '2026-12-30T18:00:00.000Z',
      canGrantRetry: false,
    },
    review: null,
    mediaAsset: null,
  };
}

test.describe('SPEC-20: Revisión ágil (SpeedGrader), frases rápidas, rúbrica clicable y diagnóstico por ítem', () => {
  test('RF-6/RF-7/RF-8: SpeedGrader paginado >20, protección isDirty, frases rápidas, rúbrica clicable y axe limpio', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    const assignmentId = '90000000-0000-4000-8000-000000000001';
    const allItems = Array.from({ length: 22 }, (_, i) => makeQueueItem(i + 1, assignmentId));
    const snippets: Array<{
      id: string;
      category: string;
      text: string;
      position: number;
      createdBy: string;
      createdAt: string;
      updatedAt: string;
    }> = [
      {
        id: '80000000-0000-4000-8000-000000000001',
        category: 'encouragement',
        text: '¡Muy buen esfuerzo!',
        position: 0,
        createdBy: 'tch-spec20',
        createdAt: '2026-12-25T10:00:00.000Z',
        updatedAt: '2026-12-25T10:00:00.000Z',
      },
    ];

    let page2Requested = false;
    let submittedScore: number | undefined;

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec20',
            email: 'teacher@upwardenglish.local',
            name: 'Profesora Clara',
            role: 'teacher',
          },
          organizationId: 'org-spec20',
        }),
      }),
    );

    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
    );

    await page.route('**/api/v1/groups?*', (route) =>
      route.fulfill({
        json: { items: [{ id: 'grp-1', name: 'Grupo A1 Mañana', archivedAt: null }], total: 1 },
      }),
    );

    await page.route('**/api/v1/assignments?*', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              id: assignmentId,
              activity: {
                id: 'act-spk-1',
                title: 'My Morning Routine',
                type: 'speaking',
                level: 'A1',
                version: 1,
                status: 'published',
              },
              group: { id: 'grp-1', name: 'Grupo A1 Mañana', archivedAt: null },
              opensAt: '2026-12-20T12:00:00.000Z',
              dueAt: '2026-12-30T18:00:00.000Z',
              cancelledAt: null,
              historicalStudentCount: null,
              availability: 'open',
              createdAt: '2026-12-20T12:00:00.000Z',
              updatedAt: '2026-12-20T12:00:00.000Z',
            },
          ],
          total: 1,
        },
      }),
    );

    await page.route('**/api/v1/review-snippets', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as { category: string; text: string };
        const created = {
          id: `80000000-0000-4000-8000-00000000000${snippets.length + 1}`,
          category: body.category,
          text: body.text,
          position: snippets.length,
          createdBy: 'tch-spec20',
          createdAt: '2026-12-25T12:00:00.000Z',
          updatedAt: '2026-12-25T12:00:00.000Z',
        };
        snippets.push(created);
        await route.fulfill({ status: 201, json: created });
        return;
      }
      await route.fulfill({ json: { items: snippets, total: snippets.length, maxLimit: 50 } });
    });

    await page.route('**/api/v1/reviews/queue?*', async (route) => {
      const url = new URL(route.request().url());
      const offset = Number(url.searchParams.get('offset') ?? '0');
      const limit = Number(url.searchParams.get('limit') ?? '20');
      if (offset >= 20) page2Requested = true;
      await route.fulfill({
        json: {
          items: allItems.slice(offset, offset + limit),
          total: allItems.length,
          offset,
          limit,
        },
      });
    });

    await page.route('**/api/v1/reviews/graded?*', (route) =>
      route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } }),
    );

    await page.route(/\/api\/v1\/attempts\/([^/]+)\/review-detail$/, async (route) => {
      const match = route.request().url().match(/\/attempts\/([^/]+)\/review-detail$/);
      const id = match?.[1] ?? 'att-01';
      const found = allItems.find((item) => item.attempt.attemptId === id) ?? allItems[0]!;
      await route.fulfill({
        json: {
          ...found,
          items: [
            {
              id: 'act-spk-1',
              prompt: 'Talk about your morning routine.',
              showRubricToStudent: true,
              maxDurationSeconds: 60,
            },
          ],
          answers: {},
          structuredRubric: STRUCTURED_RUBRIC,
          attemptHistory: [],
        },
      });
    });

    await page.route(/\/api\/v1\/attempts\/([^/]+)\/review$/, async (route) => {
      const body = route.request().postDataJSON() as { score?: number; comment?: string };
      submittedScore = body.score;
      const match = route.request().url().match(/\/attempts\/([^/]+)\/review$/);
      const id = match?.[1] ?? 'att-01';
      const found = allItems.find((item) => item.attempt.attemptId === id) ?? allItems[0]!;
      await route.fulfill({
        json: {
          ...found,
          attempt: {
            ...found.attempt,
            status: 'graded',
            score: body.score ?? 4.8,
            stars: 3,
            gradedAt: '2026-12-25T16:00:00.000Z',
          },
          review: {
            id: 'rev-1',
            comment: body.comment ?? '',
            stickers: [],
            rubricSelections: [
              { criterionId: CRIT_1, levelId: LVL_1A },
              { criterionId: CRIT_2, levelId: LVL_2A },
            ],
            reviewerId: 'tch-spec20',
            teacherAudio: null,
            createdAt: '2026-12-25T16:00:00.000Z',
            updatedAt: '2026-12-25T16:00:00.000Z',
          },
          items: [],
          answers: {},
          structuredRubric: STRUCTURED_RUBRIC,
          attemptHistory: [],
        },
      });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/revision?assignmentId=${assignmentId}`);

    await expect(page.getByTestId('teacher-review-assignment-filter')).toHaveValue(assignmentId);
    await expect(page.getByTestId('teacher-review-speedgrader-counter')).toContainText(
      'Entrega 1 de 22',
    );
    await expectAccessible(page);

    // Abrir modal de frases rápidas y crear una nueva
    await page.getByTestId('teacher-review-snippets-manage').click();
    const snippetsDialog = page.getByRole('dialog', { name: 'Banco de frases rápidas' });
    await snippetsDialog.getByLabel(/Nueva frase rápida/i).fill('Buena pronunciación final.');
    await snippetsDialog.getByRole('button', { name: 'Agregar frase' }).click();
    await expect(snippetsDialog.getByText('Buena pronunciación final.')).toBeVisible();
    await snippetsDialog.getByRole('button', { name: 'Cerrar', exact: true }).click();

    // Navegar a siguiente y comprobar protección isDirty
    await page.getByTestId('teacher-review-snippet-chip').first().click();
    await page.getByTestId('teacher-review-next').click();
    await expect(page.getByTestId('teacher-review-dirty-modal')).toBeVisible();
    await page.getByRole('button', { name: 'Seguir editando' }).click();
    await expect(page.getByTestId('teacher-review-speedgrader-counter')).toContainText(
      'Entrega 1 de 22',
    );

    // Seleccionar niveles de rúbrica clicable (5.0 y 4.5 -> media 4.8)
    await page.getByTestId('teacher-review-rubric-panel').getByRole('radio', { name: /Excelente/i }).click();
    await page.getByTestId('teacher-review-rubric-panel').getByRole('radio', { name: /Amplio/i }).click();
    await expect(page.getByTestId('teacher-review-rubric-suggested-score')).toContainText('4,8 / 5,0');
    await expect(page.getByLabel(/Calificación \(0,0/i)).toHaveValue('4,8');

    // Guardar y pasar a la siguiente
    await page.getByTestId('teacher-review-save-and-next').click();
    await expect.poll(() => submittedScore).toBe(4.8);
    await expect(page.getByTestId('teacher-review-speedgrader-counter')).toContainText(
      'Entrega 2 de 22',
    );

    // Navegar hasta la página 2 (offset=20)
    await page.getByTestId('teacher-review-queue-item-att-20').click();
    await expect(page.getByTestId('teacher-review-speedgrader-counter')).toContainText(
      'Entrega 20 de 22',
    );
    await page.getByTestId('teacher-review-next').click();
    await expect.poll(() => page2Requested).toBe(true);
    await expect(page.getByTestId('teacher-review-speedgrader-counter')).toContainText(
      'Entrega 21 de 22',
    );

    // Comprobación axe en tablet y móvil
    await page.setViewportSize({ width: 800, height: 1280 });
    await expectAccessible(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await expectAccessible(page);
  });

  test('RF-8: Editor muestra rúbrica clicable y /feedback (Kids y Teens) expone rubricBreakdown condicional con axe limpio', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: { id: 'tch-1', email: 't@local', name: 'Profesora', role: 'teacher' },
          organizationId: 'org-1',
        },
      }),
    );
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
    );
    await page.route('**/api/v1/units?*', (route) => route.fulfill({ json: { items: [], total: 0 } }));

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades/nueva');
    await page.getByRole('radio', { name: /Expresión oral \(Speaking\)/i }).click();
    await expect(page.getByTestId('teacher-rubric-mode-toggle')).toBeVisible();
    await page.getByRole('button', { name: 'Rúbrica clicable por criterios' }).click();
    await page.getByRole('button', { name: 'Cargar plantilla ejemplo' }).click();
    await expect(page.getByTestId('teacher-rubric-criterion-card')).toHaveCount(3);
    await expect(page.getByTestId('teacher-rubric-add-criterion')).toBeVisible();

    // Feedback estudiante Kids con rubricBreakdown
    await addSessionCookie(context, 'mock-student-token', baseURL);
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'stu-1',
            email: 'ana@local',
            name: 'Ana',
            role: 'student',
            ageSegment: 'kids',
          },
          organizationId: 'org-1',
          studentId: 'stu-profile-1',
          ageSegment: 'kids',
        },
      }),
    );
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
    );
    await page.route('**/api/v1/student/feedback', (route) =>
      route.fulfill({
        json: {
          items: [
            {
              assignmentId: 'asg-vis',
              activityTitle: 'My Favorite Pet',
              activityType: 'speaking',
              hasAvailableRetry: false,
              effectiveDueAt: '2026-12-30T18:00:00.000Z',
              latestAttempt: {
                id: 'att-vis',
                attemptNumber: 1,
                score: 4.8,
                stars: 3,
                gradedAt: '2026-12-25T16:00:00.000Z',
                comment: 'Excelente pronunciación.',
                stickers: [],
                teacherAudio: null,
                rubricBreakdown: [
                  {
                    criterionId: CRIT_1,
                    criterionTitle: 'Claridad y pronunciación',
                    levelId: LVL_1A,
                    levelLabel: 'Excelente',
                    levelDescription: 'Muy clara',
                  },
                ],
              },
              attempts: [],
            },
            {
              assignmentId: 'asg-hid',
              activityTitle: 'My School',
              activityType: 'open_question',
              hasAvailableRetry: false,
              effectiveDueAt: '2026-12-30T18:00:00.000Z',
              latestAttempt: {
                id: 'att-hid',
                attemptNumber: 1,
                score: 4.0,
                stars: 2,
                gradedAt: '2026-12-25T15:00:00.000Z',
                comment: 'Buen trabajo.',
                stickers: [],
                teacherAudio: null,
                rubricBreakdown: null,
              },
              attempts: [],
            },
          ],
        },
      }),
    );

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/feedback');
    await expect(page.getByTestId('student-feedback-rubric-breakdown')).toHaveCount(1);
    await expect(page.getByTestId('student-feedback-rubric-criterion')).toContainText(
      'Claridad y pronunciación',
    );
    await expectAccessible(page);
  });

  test('RF-9: Diagnóstico por pregunta visible en fill_blank con alerta <60% y oculto en speaking', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-token', baseURL);

    let speakingItemAnalysisCalled = false;
    const asgFillBlankId = '70000000-0000-4000-8000-000000000001';
    const asgSpeakingId = '70000000-0000-4000-8000-000000000002';

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        json: {
          user: { id: 'tch-1', email: 't@local', name: 'Profesora', role: 'teacher' },
          organizationId: 'org-1',
        },
      }),
    );
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ json: { flags: { games: true, extra_content: true, announcements: true } } }),
    );
    await page.route('**/api/v1/groups/*/members?*', (route) =>
      route.fulfill({ json: { items: [], total: 0 } }),
    );
    await page.route('**/api/v1/reviews/queue?*', (route) =>
      route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } }),
    );
    await page.route('**/api/v1/reviews/graded?*', (route) =>
      route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } }),
    );

    await page.route(`**/api/v1/assignments/${asgFillBlankId}`, (route) =>
      route.fulfill({
        json: {
          id: asgFillBlankId,
          activity: {
            id: 'act-fb',
            title: 'Verb To Be Diagnostic',
            type: 'fill_blank',
            level: 'A1',
            version: 1,
            status: 'published',
          },
          group: { id: 'grp-1', name: 'Grupo A1', archivedAt: null },
          opensAt: '2026-12-20T12:00:00.000Z',
          dueAt: '2026-12-30T18:00:00.000Z',
          cancelledAt: null,
          historicalStudentCount: null,
          availability: 'open',
          createdAt: '2026-12-20T12:00:00.000Z',
          updatedAt: '2026-12-20T12:00:00.000Z',
        },
      }),
    );
    await page.route(`**/api/v1/assignments/${asgFillBlankId}/item-analysis`, (route) =>
      route.fulfill({
        json: {
          assignmentId: asgFillBlankId,
          activityId: 'act-fb',
          activityTitle: 'Verb To Be Diagnostic',
          activityType: 'fill_blank',
          gradedStudentCount: 10,
          evaluatedAt: '2026-12-25T21:00:00.000Z',
          blanks: [
            {
              itemId: 'item-1',
              itemIndex: 1,
              blankId: 'blank-1',
              blankIndex: 1,
              promptPreview: 'She [espacio 1*] happy.',
              correctCount: 4,
              incorrectCount: 5,
              unansweredCount: 1,
              accuracyPercent: 40,
              needsReinforcement: true,
              expectedOptionText: 'is',
              topDistractor: { optionId: 'opt-2', text: 'are', count: 4 },
            },
          ],
        },
      }),
    );

    await page.route(`**/api/v1/assignments/${asgSpeakingId}`, (route) =>
      route.fulfill({
        json: {
          id: asgSpeakingId,
          activity: {
            id: 'act-spk',
            title: 'Speaking Practice',
            type: 'speaking',
            level: 'A1',
            version: 1,
            status: 'published',
          },
          group: { id: 'grp-1', name: 'Grupo A1', archivedAt: null },
          opensAt: '2026-12-20T12:00:00.000Z',
          dueAt: '2026-12-30T18:00:00.000Z',
          cancelledAt: null,
          historicalStudentCount: null,
          availability: 'open',
          createdAt: '2026-12-20T12:00:00.000Z',
          updatedAt: '2026-12-20T12:00:00.000Z',
        },
      }),
    );
    await page.route(`**/api/v1/assignments/${asgSpeakingId}/item-analysis`, async (route) => {
      speakingItemAnalysisCalled = true;
      await route.fulfill({ status: 422, json: { code: 'ITEM_ANALYSIS_UNSUPPORTED_TYPE' } });
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/asignaciones/${asgFillBlankId}`);
    await expect(page.getByTestId('teacher-assignment-item-analysis')).toBeVisible();
    await expect(page.getByTestId('teacher-assignment-item-analysis-row')).toHaveCount(1);
    await expect(page.getByTestId('teacher-assignment-item-analysis-alert')).toContainText(
      'Reforzar en clase',
    );
    await expect(page.getByTestId('teacher-assignment-open-speedgrader')).toHaveAttribute(
      'href',
      `/revision?assignmentId=${asgFillBlankId}`,
    );
    await expectAccessible(page);

    await page.goto(`/asignaciones/${asgSpeakingId}`);
    await expect(page.getByRole('heading', { name: 'Speaking Practice' })).toBeVisible();
    await expect(page.getByTestId('teacher-assignment-item-analysis')).toHaveCount(0);
    expect(speakingItemAnalysisCalled).toBe(false);
  });
});
