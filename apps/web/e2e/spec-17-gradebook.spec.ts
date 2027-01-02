import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { GradebookStudentRow } from '@upward-english/shared';
import { addSessionCookie } from './session';
import { expectNoHorizontalOverflow, expectTouchTargetMinSize } from './helpers/assertions';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const STUDENT_1_ID = '22222222-2222-4222-8222-222222222221';
const STUDENT_2_ID = '22222222-2222-4222-8222-222222222222';
const ASG_1_ID = '33333333-3333-4333-8333-333333333331';
const ASG_2_ID = '33333333-3333-4333-8333-333333333332';
const ATT_PENDING_ID = '44444444-4444-4444-8444-444444444441';
const ATT_GRADED_ID = '44444444-4444-4444-8444-444444444442';

const teacherToken = `header.${Buffer.from(
  JSON.stringify({ role: 'teacher', exp: Math.floor(Date.now() / 1000) + 3600 }),
).toString('base64url')}.sig`;

function buildGradebookPayload(includeFormer = false, includeCancelled = false, columnOffset = 0) {
  const baseAssignments = [
    {
      assignmentId: ASG_1_ID,
      activityId: '55555555-5555-4555-8555-555555555551',
      activityTitle: 'Daily Routine Quiz',
      activityType: 'fill_blank',
      level: 'A1',
      opensAt: '2026-12-01T13:00:00.000Z',
      dueAt: '2026-12-10T23:00:00.000Z',
      cancelledAt: null,
      obligatedStudentCount: 2,
      submittedCount: 2,
      gradedCount: 1,
      pendingReviewCount: 1,
      averageScore: 4.5,
      completionRatePercent: 100,
    },
    {
      assignmentId: ASG_2_ID,
      activityId: '55555555-5555-4555-8555-555555555552',
      activityTitle: 'My Family Speaking',
      activityType: 'speaking',
      level: 'A1',
      opensAt: '2026-12-05T13:00:00.000Z',
      dueAt: '2026-12-15T23:00:00.000Z',
      cancelledAt: includeCancelled ? null : null,
      obligatedStudentCount: 2,
      submittedCount: 1,
      gradedCount: 0,
      pendingReviewCount: 1,
      averageScore: null,
      completionRatePercent: 50,
    },
  ];

  const students: GradebookStudentRow[] = [
    {
      studentId: STUDENT_1_ID,
      studentName: 'Sofía Pérez',
      level: 'A1',
      isCurrentMember: true,
      averageScore: 4.5,
      completionRatePercent: 100,
      gradedCount: 1,
      obligatedCount: 2,
      cells: {
        [ASG_1_ID]: {
          status: 'graded',
          attemptId: ATT_GRADED_ID,
          attemptNumber: 2,
          score: 4.5,
          passed: true,
          previousGradedScore: null,
          flags: ['offline_sync'],
          gradedAt: '2026-12-08T15:00:00.000Z',
          finishedAt: '2026-12-08T15:00:00.000Z',
        },
        [ASG_2_ID]: {
          status: 'pending_review',
          attemptId: ATT_PENDING_ID,
          attemptNumber: 1,
          score: null,
          passed: null,
          previousGradedScore: null,
          flags: [],
          gradedAt: null,
          finishedAt: '2026-12-12T15:00:00.000Z',
        },
      },
    },
  ];

  if (includeFormer) {
    students.push({
      studentId: STUDENT_2_ID,
      studentName: 'Mateo Trasladado',
      level: 'A1',
      isCurrentMember: false,
      averageScore: null,
      completionRatePercent: 0,
      gradedCount: 0,
      obligatedCount: 1,
      cells: {
        [ASG_1_ID]: {
          status: 'missing_overdue',
          attemptId: null,
          attemptNumber: null,
          score: null,
          passed: null,
          previousGradedScore: null,
          flags: [],
          gradedAt: null,
          finishedAt: null,
        },
        [ASG_2_ID]: {
          status: 'not_applicable',
          attemptId: null,
          attemptNumber: null,
          score: null,
          passed: null,
          previousGradedScore: null,
          flags: [],
          gradedAt: null,
          finishedAt: null,
        },
      },
    });
  }

  return {
    group: { id: GROUP_ID, name: 'Kids A1 Exploradores', archivedAt: null },
    window: { from: '2026-09-26T00:00:00.000Z', to: '2026-12-25T00:00:00.000Z', all: false },
    passingScore: 3.0,
    pagination: { columnOffset, columnLimit: 20, totalAssignments: 25 },
    summary: {
      activeStudentCount: 1,
      includedStudentCount: students.length,
      groupAverageScore: 4.5,
      groupCompletionRatePercent: includeFormer ? 66.7 : 100,
    },
    assignments: baseAssignments,
    students,
  };
}

async function setupTeacherClassroomMocks(page: Page) {
  const hits = {
    assignments: 0,
    gradebook: 0,
    announcements: 0,
    exportRequests: [] as string[],
  };

  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        user: { id: 'tch-1', name: 'Prof. Laura', email: 'laura@upwardenglish.app', role: 'teacher' },
      },
    }),
  );

  await page.route('**/api/v1/feature-flags', (route) =>
    route.fulfill({
      json: {
        flags: { games: true, extra_content: true, announcements: true },
        config: {
          passing_score: 3.0,
          retention_days: 90,
          pending_upload_ttl_days: 7,
          ungraded_reminder_days: 3,
        },
      },
    }),
  );

  await page.route('**/api/v1/groups**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/members')) {
      return route.fulfill({
        json: {
          items: [
            {
              id: STUDENT_1_ID,
              userId: 'u-1',
              name: 'Sofía Pérez',
              email: 'sofia@upwardenglish.app',
              birthDate: '2016-04-10',
              level: 'A1',
              ageSegment: 'kids',
              canSwitchInterface: false,
              approvalStatus: 'approved',
              guardianName: null,
              guardianContact: null,
              groupId: GROUP_ID,
              lockedUntil: null,
            },
          ],
          total: 1,
          offset: 0,
          limit: 100,
        },
      });
    }
    if (url.pathname === `/api/v1/groups/${GROUP_ID}`) {
      return route.fulfill({
        json: {
          id: GROUP_ID,
          name: 'Kids A1 Exploradores',
          archivedAt: null,
          activeStudentCount: 1,
        },
      });
    }
    return route.fulfill({
      json: {
        items: [
          {
            id: GROUP_ID,
            name: 'Kids A1 Exploradores',
            archivedAt: null,
            activeStudentCount: 1,
          },
        ],
        total: 1,
      },
    });
  });

  await page.route('**/api/v1/assignments**', (route) => {
    hits.assignments += 1;
    return route.fulfill({
      json: {
        items: [
          {
            id: ASG_1_ID,
            activity: {
              id: '55555555-5555-4555-8555-555555555551',
              title: 'Daily Routine Quiz',
              type: 'fill_blank',
              level: 'A1',
              version: 1,
              status: 'published',
            },
            group: { id: GROUP_ID, name: 'Kids A1 Exploradores', archivedAt: null },
            opensAt: '2026-12-01T13:00:00.000Z',
            dueAt: '2026-12-10T23:00:00.000Z',
            cancelledAt: null,
            historicalStudentCount: null,
            obligatedStudentCount: 1,
            submittedAttempts: 1,
            availability: 'closed',
            createdAt: '2026-12-01T13:00:00.000Z',
            updatedAt: '2026-12-01T13:00:00.000Z',
          },
        ],
        total: 1,
      },
    });
  });

  await page.route('**/api/v1/announcements**', (route) => {
    hits.announcements += 1;
    return route.fulfill({
      json: {
        items: [
          {
            id: '66666666-6666-4666-8666-666666666661',
            title: 'Traer cuaderno',
            body: 'Nos vemos el viernes a las 4:00 p. m.',
            targetScope: 'targeted',
            targetGroups: [{ id: GROUP_ID, name: 'Kids A1 Exploradores' }],
            targetStudents: [],
            links: [],
            attachments: [],
            isPinned: true,
            pinnedAt: '2026-12-20T12:00:00.000Z',
            editedAt: null,
            createdAt: '2026-12-20T12:00:00.000Z',
            updatedAt: '2026-12-20T12:00:00.000Z',
            readCount: 1,
            totalRecipientsCount: 1,
          },
        ],
        total: 1,
        pinnedCount: 1,
        maxPinned: 3,
        maxAnnouncements: 500,
      },
    });
  });

  await page.route('**/api/v1/stats/groups/*/gradebook/export**', (route) => {
    hits.exportRequests.push(route.request().url());
    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="calificaciones-kids-a1-exploradores-2026-12-25.csv"',
        'Access-Control-Expose-Headers': 'Content-Disposition',
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
      body: '\uFEFFAlumno;Promedio\r\nSofía Pérez;4,5\r\n',
    });
  });

  await page.route('**/api/v1/stats/groups/*/gradebook?**', (route) => {
    hits.gradebook += 1;
    const url = new URL(route.request().url());
    const includeFormer = url.searchParams.get('includeFormerMembers') === 'true';
    const includeCancelled = url.searchParams.get('includeCancelled') === 'true';
    const offset = Number(url.searchParams.get('columnOffset') ?? '0');
    return route.fulfill({ json: buildGradebookPayload(includeFormer, includeCancelled, offset) });
  });

  await page.route('**/api/v1/stats/groups/*', (route) => {
    if (route.request().url().includes('/gradebook')) return route.fallback();
    return route.fulfill({
      json: {
        group: { id: GROUP_ID, name: 'Kids A1 Exploradores' },
        trendMode: '30d',
        summary: {
          groupId: GROUP_ID,
          groupName: 'Kids A1 Exploradores',
          studentCount: 1,
          activeStudentCount: 1,
          averageScore: 4.5,
          assignedCount: 1,
          completedAssignedCount: 1,
          completionRatePercent: 100,
          timeSpentSeconds: 300,
        },
        students: [],
      },
    });
  });

  await page.route('**/api/v1/stats/overview**', (route) =>
    route.fulfill({
      json: {
        organizationSummary: {
          totalApprovedStudents: 1,
          activeStudentsInPeriod: 1,
          averageScore: 4.5,
          completionRatePercent: 100,
          totalTimeSpentSeconds: 300,
          inactiveAlertsCount: 0,
        },
        byLevel: [],
        byGroup: [],
        inactiveAlerts: [],
      },
    }),
  );

  await page.route('**/api/v1/reviews/queue**', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            student: { id: STUDENT_1_ID, displayName: 'Sofía Pérez', ageSegment: 'kids' },
            group: { id: GROUP_ID, name: 'Kids A1 Exploradores' },
            activity: {
              id: '55555555-5555-4555-8555-555555555552',
              title: 'My Family Speaking',
              type: 'speaking',
            },
            assignment: { id: ASG_2_ID, dueAt: '2026-12-15T23:00:00.000Z', cancelledAt: null },
            attempt: {
              attemptId: ATT_PENDING_ID,
              attemptNumber: 1,
              status: 'pending_review',
              score: null,
              stars: 0,
              finishedAt: '2026-12-12T15:00:00.000Z',
              gradedAt: null,
              retryGrantedAt: null,
              retryExtendUntil: null,
              effectiveDueAt: '2026-12-15T23:00:00.000Z',
              canGrantRetry: true,
            },
            review: null,
            mediaAsset: null,
          },
        ],
        total: 1,
        offset: 0,
        limit: 20,
      },
    }),
  );

  await page.route('**/api/v1/reviews/graded**', (route) =>
    route.fulfill({ json: { items: [], total: 0, offset: 0, limit: 20 } }),
  );

  await page.route(`**/api/v1/attempts/${ATT_PENDING_ID}/review-detail`, (route) =>
    route.fulfill({
      json: {
        student: { id: STUDENT_1_ID, displayName: 'Sofía Pérez', ageSegment: 'kids' },
        group: { id: GROUP_ID, name: 'Kids A1 Exploradores' },
        activity: {
          id: '55555555-5555-4555-8555-555555555552',
          title: 'My Family Speaking',
          type: 'speaking',
          level: 'A1',
          version: 1,
        },
        assignment: {
          id: ASG_2_ID,
          opensAt: '2026-12-05T13:00:00.000Z',
          dueAt: '2026-12-15T23:00:00.000Z',
          cancelledAt: null,
        },
        attempt: {
          attemptId: ATT_PENDING_ID,
          attemptNumber: 1,
          status: 'pending_review',
          score: null,
          stars: 0,
          startedAt: '2026-12-12T14:50:00.000Z',
          finishedAt: '2026-12-12T15:00:00.000Z',
          gradedAt: null,
          flags: [],
          retryGrantedAt: null,
          retryExtendUntil: null,
          effectiveDueAt: '2026-12-15T23:00:00.000Z',
          canGrantRetry: true,
        },
        items: [],
        review: null,
        mediaAsset: null,
      },
    }),
  );

  await page.route('**/api/v1/dashboard/pending-summary', (route) =>
    route.fulfill({
      json: { pendingApprovalsCount: 0, pendingReviewsCount: 1, overdueReviewsCount: 0 },
    }),
  );

  return hits;
}

test.describe('SPEC-17: Aula de grupo y sábana de calificaciones (WCAG 2.2 AA)', () => {
  test.beforeEach(async ({ context, baseURL }) => {
    await addSessionCookie(context, teacherToken, baseURL ?? 'http://localhost:3000');
  });

  test('SPEC-17 RF-7/RF-8: tablist WAI-ARIA, carga perezosa, filtros, paginación y descarga CSV', async ({
    page,
  }) => {
    const hits = await setupTeacherClassroomMocks(page);

    await page.goto(`/grupos/${GROUP_ID}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Kids A1 Exploradores' })).toBeVisible();
    await expect(page.getByTestId('teacher-group-tab-alumnos')).toHaveAttribute('aria-selected', 'true');
    expect(hits.assignments).toBe(0);
    expect(hits.gradebook).toBe(0);
    expect(hits.announcements).toBe(0);

    // Navegación con teclado hacia Tareas
    await page.getByTestId('teacher-group-tab-alumnos').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('teacher-group-tab-tareas')).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/tab=tareas/);
    await expect(page.getByTestId('teacher-group-panel-tareas')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Daily Routine Quiz', exact: true })).toBeVisible();
    expect(hits.assignments).toBeGreaterThan(0);

    // Navegación con teclado hacia Calificaciones
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('teacher-group-tab-calificaciones')).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/tab=calificaciones/);
    await expect(page.getByTestId('teacher-gradebook-table')).toBeVisible();

    const gradedCell = page.getByTestId(`teacher-gradebook-cell-${STUDENT_1_ID}-${ASG_1_ID}`);
    await expect(gradedCell).toContainText('4,5');
    await expect(gradedCell).toContainText('Int. 2');
    await expect(gradedCell).toContainText('Tardía');

    // Toggle "Incluir trasladados"
    await page.getByTestId('teacher-gradebook-include-former').click();
    await expect(page.getByText('Mateo Trasladado')).toBeVisible();
    await expect(page.getByText('Trasladado', { exact: true })).toBeVisible();

    // Paginación horizontal
    await expect(page.getByTestId('teacher-gradebook-col-next')).toBeEnabled();
    await page.getByTestId('teacher-gradebook-col-next').click();
    await expect(page.getByTestId('teacher-gradebook-col-prev')).toBeEnabled();

    // Descarga CSV en servidor
    await page.getByTestId('teacher-gradebook-export-format').selectOption('excel_es');
    await page.getByTestId('teacher-gradebook-export-button').click();
    await expect(page.getByRole('status')).toContainText('calificaciones-kids-a1-exploradores-2026-12-25.csv');
    expect(hits.exportRequests.some((u) => u.includes('format=excel_es'))).toBe(true);

    // Tecla End -> Herramientas (última pestaña tras SPEC-21)
    await page.getByTestId('teacher-group-tab-calificaciones').focus();
    await page.keyboard.press('End');
    await expect(page.getByTestId('teacher-group-tab-herramientas')).toHaveAttribute('aria-selected', 'true');
    // Tecla ArrowLeft -> Avisos
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('teacher-group-tab-avisos')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('Traer cuaderno')).toBeVisible();
    await expect(page.getByText('Leído por 1 de 1')).toBeVisible();
    expect(hits.announcements).toBeGreaterThan(0);

    // Tecla Home -> Alumnos
    await page.keyboard.press('Home');
    await expect(page.getByTestId('teacher-group-tab-alumnos')).toHaveAttribute('aria-selected', 'true');
  });

  test('SPEC-17 RF-9: enlace rápido en /estadisticas?tab=groups y deep-link /revision?attemptId=', async ({
    page,
  }) => {
    await setupTeacherClassroomMocks(page);

    await page.goto('/estadisticas?tab=groups');
    const openGradebook = page.getByTestId('stats-group-open-gradebook');
    await expect(openGradebook).toBeVisible();
    await expect(openGradebook).toHaveAttribute('href', `/grupos/${GROUP_ID}?tab=calificaciones`);
    await openGradebook.click();

    await expect(page).toHaveURL(new RegExp(`/grupos/${GROUP_ID}\\?tab=calificaciones`));
    const pendingCell = page.getByTestId(`teacher-gradebook-cell-${STUDENT_1_ID}-${ASG_2_ID}`);
    await expect(pendingCell).toContainText('Pendiente');
    await pendingCell.getByRole('link').click();

    await expect(page).toHaveURL(new RegExp(`/revision\\?attemptId=${ATT_PENDING_ID}`));
    await expect(page.getByRole('tab', { name: /Pendientes/ })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'My Family Speaking' })).toBeVisible();
  });

  test('SPEC-17 RF-10: cero violaciones axe wcag22aa y cero overflow en 360, 800 y 1280', async ({
    page,
  }) => {
    await setupTeacherClassroomMocks(page);

    for (const [width, height] of [
      [360, 800],
      [800, 1280],
      [1280, 800],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const tab of ['alumnos', 'tareas', 'calificaciones', 'avisos'] as const) {
        await page.goto(`/grupos/${GROUP_ID}?tab=${tab}`);
        await expect(page.getByTestId(`teacher-group-tab-${tab}`)).toHaveAttribute(
          'aria-selected',
          'true',
        );
        await expectTouchTargetMinSize(page.getByTestId(`teacher-group-tab-${tab}`), {
          minWidth: 48,
          minHeight: 48,
          label: `teacher-group-tab-${tab}`,
        });
        await expectNoHorizontalOverflow(page);
        const axeResults = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
        expect(axeResults.violations, `Violaciones axe en tab=${tab} @ ${width}x${height}`).toEqual([]);
      }
    }

    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/estadisticas?tab=groups');
    await expectNoHorizontalOverflow(page);
    const statsAxe = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
    expect(statsAxe.violations).toEqual([]);
  });
});
