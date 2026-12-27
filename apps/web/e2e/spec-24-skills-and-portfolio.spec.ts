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
const STUDENT_ID = '22222222-2222-4222-8222-222222222222';
const MEDIA_ID_1 = '11111111-1111-4111-8111-111111111101';
const ATTEMPT_ID_1 = '33333333-3333-4333-8333-333333333301';
const ACTIVITY_ID_1 = '44444444-4444-4444-8444-444444444401';

test.describe('SPEC-24 RF-9: Habilidades y portafolio de voz E2E + WCAG 2.2 AA', () => {
  test('Docente etiqueta habilidades en /actividades/nueva y filtra en /actividades (1280px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec24', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec24',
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

    await page.route(/\/api\/v1\/activities\?/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, offset: 0, limit: 100 }),
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/actividades/nueva');

    await expect(page.getByTestId('teacher-activity-skill-tags')).toBeVisible();
    await page.getByTestId('teacher-activity-skill-tag-speaking').click();
    await page.getByTestId('teacher-activity-skill-tag-vocabulary').click();
    await page.getByTestId('teacher-activity-skill-tag-grammar').click();
    await expect(page.getByTestId('teacher-activity-skill-tag-reading')).toBeDisabled();
    await expectAccessible(page);

    await page.goto('/actividades');
    await expect(page.getByTestId('teacher-activities-skill-filter')).toBeVisible();
    await expectAccessible(page);
  });

  test('Docente consulta Dominio por habilidades y Portafolio longitudinal de voz en ficha estadística (1280px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec24', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec24',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
            organizationId: ORG_ID,
          },
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/stats/students/${STUDENT_ID}`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          student: {
            id: STUDENT_ID,
            name: 'Sofía Morales',
            level: 'A1',
            ageSegment: 'kids',
            groupId: 'grp-1',
            groupName: 'Kids A1',
            joinedAt: '2026-09-01T10:00:00.000Z',
          },
          performance: {
            passingScore: 3.0,
            studentAverageScore: 4.3,
            groupAverageScore: 3.9,
            totalGradedActivities: 3,
            passedCount: 2,
            needsImprovementCount: 1,
            passRatePercent: 66.7,
            scoreSeries: [],
            byActivityType: [],
            byGameMechanic: [],
            byLevel: [],
          },
          consistency: {
            currentStreakWeeks: 3,
            bestStreakWeeks: 4,
            forgivenessAvailable: true,
            activeWeeksInPeriod: 3,
            completedActivitiesInPeriod: 3,
            assignedCount: 3,
            completedAssignedCount: 3,
            completionRatePercent: 100,
            totalTimeSpentSeconds: 900,
            weeklyCalendar: [],
            dailyTime: [],
            weeklyTime: [],
            monthlyTime: [],
            offlineUndeliveredAttempts: [],
          },
          skillMastery: [
            { skill: 'listening', gradedCount: 2, averageScore: 4.5, passedCount: 2, needsImprovementCount: 0 },
            { skill: 'speaking', gradedCount: 1, averageScore: 4.0, passedCount: 1, needsImprovementCount: 0 },
            { skill: 'reading', gradedCount: 0, averageScore: null, passedCount: 0, needsImprovementCount: 0 },
            { skill: 'writing', gradedCount: 1, averageScore: 2.5, passedCount: 0, needsImprovementCount: 1 },
            { skill: 'vocabulary', gradedCount: 0, averageScore: null, passedCount: 0, needsImprovementCount: 0 },
            { skill: 'grammar', gradedCount: 0, averageScore: null, passedCount: 0, needsImprovementCount: 0 },
          ],
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/students/${STUDENT_ID}/portfolio$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          studentId: STUDENT_ID,
          count: 1,
          maxItems: 5,
          items: [
            {
              mediaId: MEDIA_ID_1,
              attemptId: ATTEMPT_ID_1,
              activityId: ACTIVITY_ID_1,
              activityTitle: 'My Daily Routine',
              level: 'A1',
              score: 4.5,
              recordedAt: '2026-11-10T15:00:00.000Z',
              pinnedAt: '2026-11-12T15:00:00.000Z',
              note: 'Muy buena pronunciación.',
              durationSeconds: 15,
              isConverted: true,
              transcodeFailed: false,
              retentionUntil: '2026-12-10T15:00:00.000Z',
              status: 'ready',
            },
          ],
        }),
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/estadisticas/estudiantes/${STUDENT_ID}`);

    await expect(page.getByTestId('stats-student-skill-mastery')).toBeVisible();
    await expect(page.getByTestId('stats-student-skill-row-listening')).toContainText('4,5 / 5,0');
    await expect(page.getByTestId('stats-student-portfolio')).toBeVisible();
    await expect(page.getByTestId('stats-student-portfolio-item')).toHaveCount(1);
    await expectAccessible(page);
  });

  test('Docente gestiona portafolio en /revision y abre modal de gracia de 7 días al desmarcar audio vencido (1280px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-teacher-spec24', baseURL);

    await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          user: {
            id: 'tch-spec24',
            email: 'teacher@upwardenglish.local',
            name: 'Profe Ana',
            role: 'teacher',
            organizationId: ORG_ID,
          },
        }),
      }),
    );

    await page.route(/\/api\/v1\/groups/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/assignments/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0 }),
      }),
    );

    await page.route(/\/api\/v1\/review-snippets/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, maxLimit: 50 }),
      }),
    );

    const reviewItem = {
      student: { id: STUDENT_ID, displayName: 'Sofía Morales', ageSegment: 'kids' },
      group: { id: 'grp-1', name: 'Kids A1' },
      activity: { id: ACTIVITY_ID_1, title: 'My Daily Routine', type: 'speaking' },
      assignment: {
        id: '55555555-5555-4555-8555-555555555555',
        dueAt: '2026-11-30T23:00:00.000Z',
        cancelledAt: null,
      },
      attempt: {
        attemptId: ATTEMPT_ID_1,
        attemptNumber: 1,
        status: 'graded',
        score: 4.5,
        stars: 3,
        finishedAt: '2026-10-15T15:00:00.000Z',
        gradedAt: '2026-10-16T15:00:00.000Z',
        retryGrantedAt: null,
        retryExtendUntil: null,
        effectiveDueAt: '2026-11-30T23:00:00.000Z',
        canGrantRetry: false,
      },
      review: {
        id: '66666666-6666-4666-8666-666666666666',
        comment: 'Excelente trabajo.',
        stickers: [],
        rubricSelections: null,
        reviewerId: 'tch-spec24',
        teacherAudio: null,
        createdAt: '2026-10-16T15:00:00.000Z',
        updatedAt: '2026-10-16T15:00:00.000Z',
      },
      mediaAsset: {
        id: MEDIA_ID_1,
        status: 'ready',
        durationSeconds: 18,
        isConverted: true,
        retentionUntil: '2026-11-15T15:00:00.000Z',
        isPortfolioHighlight: true,
        portfolioPinnedAt: '2026-10-17T15:00:00.000Z',
        portfolioNote: 'Muy clara pronunciación.',
      },
      studentPortfolioCount: 2,
    };

    await page.route(/\/api\/v1\/reviews\/queue/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [], total: 0, offset: 0, limit: 20 }),
      }),
    );

    await page.route(/\/api\/v1\/reviews\/graded/, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [reviewItem], total: 1, offset: 0, limit: 20 }),
      }),
    );

    await page.route(new RegExp(`/api/v1/attempts/${ATTEMPT_ID_1}/review-detail$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...reviewItem,
          items: [{ id: ACTIVITY_ID_1, prompt: 'Describe your morning routine.', maxDurationSeconds: 120 }],
          answers: {},
          structuredRubric: null,
          attemptHistory: [],
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/media/${MEDIA_ID_1}/url$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          url: 'https://example.invalid/audio.mp4',
          expiresAt: '2027-01-01T00:00:00.000Z',
          expiresIn: 300,
          isConverted: true,
          durationSeconds: 18,
          format: 'converted',
          compatibilityWarning: false,
        }),
      }),
    );

    await page.route(new RegExp(`/api/v1/reviews/media/${MEDIA_ID_1}/portfolio$`), (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mediaId: MEDIA_ID_1,
          studentId: STUDENT_ID,
          isPortfolioHighlight: false,
          portfolioPinnedAt: null,
          portfolioNote: null,
          studentPortfolioCount: 1,
          maxItems: 5,
          retentionUntil: '2027-01-03T15:00:00.000Z',
          gracePeriodApplied: true,
        }),
      }),
    );

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/revision?attemptId=${ATTEMPT_ID_1}`);

    await expect(page.getByTestId('teacher-review-portfolio-count')).toContainText('2/5');
    await expect(page.getByTestId('teacher-review-portfolio-note')).toHaveValue(
      'Muy clara pronunciación.',
    );
    await expectAccessible(page);

    await page.getByRole('button', { name: 'Quitar del portafolio' }).click();
    await expect(page.getByTestId('teacher-review-portfolio-remove-confirm')).toBeVisible();
    await page.getByTestId('teacher-review-portfolio-remove-confirm').click();
    await expect(page.getByTestId('teacher-review-portfolio-count')).toContainText('1/5');
  });

  test('Alumno Kids y Teens ven Mi portafolio de voz en /progreso (360px y 800px)', async ({
    page,
    context,
    baseURL,
  }) => {
    await addSessionCookie(context, 'mock-student-spec24', baseURL);

    for (const variant of [
      { segment: 'kids', width: 360, height: 800 },
      { segment: 'teens', width: 800, height: 1280 },
    ] as const) {
      await page.route(/\/api\/v1\/(?:me|auth\/session|auth\/refresh)$/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            user: {
              id: 'stu-user-spec24',
              email: 'student@upwardenglish.local',
              name: 'Sofía',
              role: 'student',
              organizationId: ORG_ID,
            },
            student: {
              id: STUDENT_ID,
              ageSegment: variant.segment,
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
              id: 'stu-user-spec24',
              name: 'Sofía',
              email: 'student@upwardenglish.local',
              role: 'student',
            },
            student: {
              id: STUDENT_ID,
              ageSegment: variant.segment,
              canSwitchInterface: false,
              level: 'A1',
              birthDate: variant.segment === 'kids' ? '2016-05-10' : '2012-05-10',
            },
          }),
        }),
      );

      await page.route(/\/api\/v1\/me\/progress$/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            streak: { weeks: 2, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 0 },
            badges: [],
            lockedBadges: [],
            activities: [],
          }),
        }),
      );

      await page.route(/\/api\/v1\/me\/portfolio$/, (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            studentId: STUDENT_ID,
            count: 1,
            maxItems: 5,
            items: [
              {
                mediaId: MEDIA_ID_1,
                attemptId: ATTEMPT_ID_1,
                activityId: ACTIVITY_ID_1,
                activityTitle: 'My Favorite Food',
                level: 'A1',
                score: 4.5,
                recordedAt: '2026-12-01T15:00:00.000Z',
                pinnedAt: '2026-12-02T15:00:00.000Z',
                note: 'Excelente entonación.',
                durationSeconds: 18,
                isConverted: true,
                transcodeFailed: false,
                retentionUntil: '2027-01-01T15:00:00.000Z',
                status: 'ready',
              },
            ],
          }),
        }),
      );

      await page.setViewportSize({ width: variant.width, height: variant.height });
      await page.goto('/progreso');

      await expect(page.getByTestId('student-portfolio-section')).toBeVisible();
      await expect(page.getByTestId('student-portfolio-item')).toHaveCount(1);
      const playBox = await page.getByTestId('student-portfolio-play-button').boundingBox();
      expect(playBox?.height ?? 0).toBeGreaterThanOrEqual(48);
      await expectAccessible(page);
    }
  });
});
