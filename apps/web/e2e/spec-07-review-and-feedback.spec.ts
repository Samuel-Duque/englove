import { addSessionCookie } from './session';
import { test, expect } from '@playwright/test';

test.describe('SPEC-07: Revisión Docente y Feedback de Alumno (ENG-094 / ENG-145)', () => {
  test('Flujo docente completo: cola con TanStack Query, audio speaking, calificación 0.0-5.0, stickers, reintento e inmutabilidad tras graded', async ({
    page,
    context,
  }) => {
    // 1. Simular sesión de profesora
    await addSessionCookie(context, 'mock-teacher-token');

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-e2e-1',
            email: 'teacher@upwardenglish.local',
            name: 'Profesora Clara',
            role: 'teacher',
          },
          organizationId: 'org-e2e',
        }),
      });
    });

    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: 'grp-1', name: 'Grupo A1 Mañana', level: 'A1', activeStudentsCount: 5 }],
          total: 1,
        }),
      });
    });

    let isGraded = false;

    const mockPendingAttemptItem = {
      student: {
        id: 'std-1',
        displayName: 'Mateo Gómez',
        ageSegment: 'kids',
      },
      group: {
        id: 'grp-1',
        name: 'Grupo A1 Mañana',
      },
      activity: {
        id: 'act-spk-1',
        title: 'Speaking: My Daily Routine',
        type: 'speaking',
      },
      assignment: {
        id: 'asg-spk-1',
        dueAt: '2026-11-02T18:00:00.000Z',
        cancelledAt: null,
      },
      attempt: {
        attemptId: 'att-rev-1',
        attemptNumber: 1,
        status: 'pending_review',
        score: null,
        stars: 0,
        finishedAt: '2026-11-01T12:00:00.000Z',
        gradedAt: null,
        retryGrantedAt: null,
        retryExtendUntil: null,
        effectiveDueAt: '2026-11-02T18:00:00.000Z',
        canGrantRetry: true,
      },
      review: null,
      mediaAsset: {
        id: 'asset-1',
        status: 'ready',
        durationSeconds: 15,
        isConverted: true,
        retentionUntil: '2026-12-01T00:00:00.000Z',
      },
    };

    const mockGradedAttemptItem = {
      ...mockPendingAttemptItem,
      attempt: {
        ...mockPendingAttemptItem.attempt,
        status: 'graded',
        score: 4.5,
        stars: 2,
        gradedAt: '2026-11-02T14:00:00.000Z',
        retryGrantedAt: '2026-11-02T14:00:00.000Z',
      },
      review: {
        id: 'rev-1',
        comment: '¡Excelente fluidez y vocabulario!',
        stickers: ['grammar_star'],
        reviewerId: 'teacher-1',
        createdAt: '2026-11-02T14:00:00.000Z',
        updatedAt: '2026-11-02T14:00:00.000Z',
      },
    };

    await page.route('**/api/v1/reviews/queue*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: isGraded ? [] : [mockPendingAttemptItem],
          total: isGraded ? 0 : 1,
          offset: 0,
          limit: 20,
        }),
      });
    });

    await page.route('**/api/v1/reviews/graded*', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: isGraded ? [mockGradedAttemptItem] : [],
          total: isGraded ? 1 : 0,
          offset: 0,
          limit: 20,
        }),
      });
    });

    await page.route('**/api/v1/attempts/att-rev-1/review-detail', async (route) => {
      const base = isGraded ? mockGradedAttemptItem : mockPendingAttemptItem;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...base,
          items: [
            {
              id: 'spk-item-1',
              prompt: 'Describe your morning routine in 30 seconds.',
              rubricText: 'Usa presente simple y pronunciación clara.',
              maxDurationSeconds: 60,
            },
          ],
          answers: { audioAssetId: 'asset-1' },
          attemptHistory: [],
        }),
      });
    });

    await page.route('**/api/v1/media/asset-1/url', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://mock.r2.cloudflarestorage.com/audio-mock.mp3',
          expiresIn: 300,
          isConverted: true,
        }),
      });
    });

    // 2. Navegar a /revision
    await page.goto('/revision');

    // 3. Verificar que la cola de revisión cargue el intento pendiente
    const queueItem = page.getByTestId('teacher-review-queue-item-att-rev-1');
    await expect(queueItem).toBeVisible({ timeout: 5000 });
    await expect(queueItem).toContainText('Speaking: My Daily Routine');
    await expect(queueItem).toContainText('Mateo Gómez');

    // 4. Seleccionar el intento para calificar
    await queueItem.click();

    // 5. Verificar panel de detalle y audio de speaking
    await expect(page.getByRole('heading', { name: 'Speaking: My Daily Routine' })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('Describe your morning routine in 30 seconds.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Descargar audio' })).toBeVisible();

    // 6. Calificar con nota 4.5, comentario, sticker y reintento
    const scoreInput = page.getByLabel('Calificación (0,0 – 5,0)');
    await expect(scoreInput).toBeVisible();
    await scoreInput.fill('4.5');

    const commentInput = page.getByLabel('Comentario de retroalimentación');
    await expect(commentInput).toBeVisible();
    await commentInput.fill('¡Excelente fluidez y vocabulario!');

    // Seleccionar sticker
    await page.getByRole('button', { name: /Estrella/ }).click();

    // Habilitar reintento (checkbox has sr-only class)
    await page
      .getByRole('switch', { name: 'Permitir nuevo intento al estudiante' })
      .check({ force: true });

    // 7. Enviar calificación
    await page.route('**/api/v1/attempts/att-rev-1/review', async (route) => {
      isGraded = true;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...mockGradedAttemptItem,
          items: [
            {
              id: 'spk-item-1',
              prompt: 'Describe your morning routine in 30 seconds.',
              rubricText: 'Usa presente simple y pronunciación clara.',
              maxDurationSeconds: 60,
            },
          ],
          answers: { audioAssetId: 'asset-1' },
          attemptHistory: [],
        }),
      });
    });

    const [savedReview] = await Promise.all([
      page.waitForResponse((res) =>
        new URL(res.url()).pathname === '/api/v1/attempts/att-rev-1/review' &&
        res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Guardar Revisión y Retroalimentación' }).click(),
    ]);
    expect(savedReview.status()).toBe(200);

    // 8. Cambiar a pestaña Calificados y comprobar inmutabilidad de la nota
    await page.getByRole('tab', { name: /Calificados/ }).click();
    await expect(queueItem).toBeVisible();
    await queueItem.click();

    // En estado graded, la calificación es inmutable y no muestra input editable
    const immutableBox = page.getByTestId('teacher-review-immutable-score');
    await expect(immutableBox).toContainText('🔒 Calificación inmutable:');
    await expect(immutableBox).toContainText('4,5 / 5,0');
    await expect(scoreInput).not.toBeVisible();
  });
});
