import { addSessionCookie } from './session';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const baseAssignment = {
  id: 'asg-plan07-1',
  activity: {
    id: 'act-plan07-1',
    title: 'Daily Routines Speaking',
    type: 'speaking',
    level: 'A2',
    version: 2,
    status: 'published',
  },
  group: {
    id: 'grp-plan07-1',
    name: 'Kids Explorers A2',
    archivedAt: null,
  },
  opensAt: '2026-11-10T13:00:00Z',
  dueAt: '2026-11-30T23:00:00Z',
  cancelledAt: null,
  historicalStudentCount: null,
  availability: 'open',
  totalAttempts: 3,
  submittedAttempts: 2,
};

const mockMembers = {
  items: [
    {
      id: 'stu-1',
      name: 'Lucas Díaz',
      email: 'lucas@example.test',
      level: 'A2',
      ageSegment: 'kids',
      approvalStatus: 'approved',
      groupId: 'grp-plan07-1',
    },
    {
      id: 'stu-2',
      name: 'Sofía Gómez',
      email: 'sofia@example.test',
      level: 'A2',
      ageSegment: 'kids',
      approvalStatus: 'approved',
      groupId: 'grp-plan07-1',
    },
    {
      id: 'stu-3',
      name: 'Mateo Ruiz',
      email: 'mateo@example.test',
      level: 'A2',
      ageSegment: 'kids',
      approvalStatus: 'approved',
      groupId: 'grp-plan07-1',
    },
  ],
  total: 3,
};

const mockQueue = {
  items: [
    {
      student: { id: 'stu-2', displayName: 'Sofía Gómez', ageSegment: 'kids' },
      group: { id: 'grp-plan07-1', name: 'Kids Explorers A2' },
      activity: { id: 'act-plan07-1', title: 'Daily Routines Speaking', type: 'speaking' },
      assignment: { id: 'asg-plan07-1', dueAt: '2026-11-30T23:00:00Z', cancelledAt: null },
      attempt: {
        attemptId: 'att-2',
        attemptNumber: 1,
        status: 'pending_review',
        score: null,
        stars: 0,
        finishedAt: '2026-11-20T16:30:00Z',
        gradedAt: null,
      },
      review: null,
      mediaAsset: null,
    },
  ],
  total: 1,
};

const mockGraded = {
  items: [
    {
      student: { id: 'stu-1', displayName: 'Lucas Díaz', ageSegment: 'kids' },
      group: { id: 'grp-plan07-1', name: 'Kids Explorers A2' },
      activity: { id: 'act-plan07-1', title: 'Daily Routines Speaking', type: 'speaking' },
      assignment: { id: 'asg-plan07-1', dueAt: '2026-11-30T23:00:00Z', cancelledAt: null },
      attempt: {
        attemptId: 'att-1',
        attemptNumber: 1,
        status: 'graded',
        score: 4.5,
        stars: 3,
        finishedAt: '2026-11-18T14:15:00Z',
        gradedAt: '2026-11-19T15:00:00Z',
      },
      review: { id: 'rev-1', comment: 'Great fluency!', stickers: ['great_job'] },
      mediaAsset: null,
    },
  ],
  total: 1,
};

test.beforeEach(async ({ context, page }) => {
  const token = `header.${Buffer.from(JSON.stringify({ role: 'teacher' })).toString('base64url')}.signature`;
  await addSessionCookie(context, token);

  await page.route('**/api/v1/auth/session', (route) =>
    route.fulfill({
      json: {
        user: { id: 'teacher-1', name: 'Clara Gómez', email: 'teacher@example.test', role: 'teacher' },
        organizationId: 'org-1',
      },
    }),
  );
});

for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [820, 1080],
  [390, 844],
  [320, 640],
] as const) {
  test(`Detalle de asignación: layout editorial, enlaces y accesibilidad a ${width} × ${height}`, async ({
    page,
  }) => {
    await page.route('**/api/v1/assignments/asg-plan07-1', (route) =>
      route.fulfill({ json: baseAssignment }),
    );
    await page.route('**/api/v1/groups/grp-plan07-1/members*', (route) =>
      route.fulfill({ json: mockMembers }),
    );
    await page.route('**/api/v1/reviews/queue*', (route) =>
      route.fulfill({ json: mockQueue }),
    );
    await page.route('**/api/v1/reviews/graded*', (route) =>
      route.fulfill({ json: mockGraded }),
    );

    await page.setViewportSize({ width, height });
    await page.goto('/asignaciones/asg-plan07-1');

    const main = page.getByRole('main');
    const heading = main.getByRole('heading', { level: 1, name: 'Daily Routines Speaking' });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAttribute('lang', 'en');
    await expect(main.getByText('Abierta', { exact: true })).toBeVisible();
    await expect(main.getByText('v2', { exact: true })).toBeVisible();
    await expect(main.getByText('2 / 3', { exact: true })).toBeVisible();
    await expect(main.getByText('Hora de Colombia (America/Bogota)')).toBeVisible();

    await expect(
      main.getByRole('navigation', { name: 'Ubicación de la asignación' }).getByRole('link', { name: 'Asignaciones' }),
    ).toHaveAttribute('href', '/asignaciones');
    await expect(main.getByRole('link', { name: 'Ver ficha del grupo' })).toHaveAttribute(
      'href',
      '/grupos/grp-plan07-1',
    );
    await expect(main.getByRole('link', { name: 'Ver editor de actividad' })).toHaveAttribute(
      'href',
      '/actividades/act-plan07-1',
    );
    await expect(main.getByRole('link', { name: 'Ir a revisión' })).toHaveAttribute(
      'href',
      '/revision?assignmentId=asg-plan07-1',
    );

    await expect(main.getByRole('link', { name: 'Lucas Díaz' })).toHaveAttribute(
      'href',
      '/alumnos/stu-1',
    );
    await expect(main.getByText('4,5 / 5,0')).toBeVisible();
    await expect(main.getByText('Por revisar', { exact: true })).toBeVisible();
    await expect(main.getByText('Sin entregar', { exact: true })).toBeVisible();

    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
  });
}

test('Detalle de asignación: modal crítico Decisión 98, gestión de foco y cancelación en vivo', async ({
  page,
}) => {
  let cancelled = false;
  await page.route('**/api/v1/assignments/asg-plan07-1', (route) =>
    route.fulfill({
      json: cancelled
        ? {
            ...baseAssignment,
            cancelledAt: '2026-11-25T18:30:00Z',
            availability: 'cancelled',
          }
        : baseAssignment,
    }),
  );
  await page.route('**/api/v1/assignments/asg-plan07-1/cancel', (route) => {
    cancelled = true;
    return route.fulfill({
      json: {
        ...baseAssignment,
        cancelledAt: '2026-11-25T18:30:00Z',
        availability: 'cancelled',
      },
    });
  });
  await page.route('**/api/v1/groups/grp-plan07-1/members*', (route) =>
    route.fulfill({ json: mockMembers }),
  );
  await page.route('**/api/v1/reviews/queue*', (route) =>
    route.fulfill({ json: mockQueue }),
  );
  await page.route('**/api/v1/reviews/graded*', (route) =>
    route.fulfill({ json: mockGraded }),
  );

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/asignaciones/asg-plan07-1');

  const cancelTrigger = page.getByRole('button', { name: 'Cancelar asignación' });
  await expect(cancelTrigger).toBeVisible();
  await cancelTrigger.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/No borra la asignación/)).toBeVisible();
  await expect(dialog.getByText(/cierre efectivo \+ 24 h/)).toBeVisible();
  await expect(dialog.getByText(/excluye del denominador de cumplimiento/)).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Volver' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(cancelTrigger).toBeFocused();

  await cancelTrigger.click();
  await expect(dialog).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Cancelar asignación' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Asignación cancelada', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar asignación' })).toHaveCount(0);
  await expect(page.getByText('Cancelada', { exact: true })).toBeVisible();
  await expect(page.getByText(/Cancelada el /)).toBeVisible();
  await expect(page.getByText('Excluida', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lucas Díaz' })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
});

test('Detalle de asignación: error 404 muestra alerta editorial y enlace de regreso', async ({
  page,
}) => {
  await page.route('**/api/v1/assignments/asg-missing', (route) =>
    route.fulfill({
      status: 404,
      json: { statusCode: 404, code: 'NOT_FOUND', message: 'Not found' },
    }),
  );

  await page.goto('/asignaciones/asg-missing');
  const alert = page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(
    alert.getByText('No encontramos esta asignación o alguno de los recursos seleccionados'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Volver a asignaciones' })).toHaveAttribute(
    'href',
    '/asignaciones',
  );
  expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
});

type MockReviewRow = {
  student: { id: string; displayName: string; ageSegment: 'kids' | 'teens' };
  group: { id: string; name: string };
  activity: { id: string; title: string; type: 'speaking' | 'fill_blank' };
  assignment: { id: string; dueAt: string; cancelledAt: null };
  attempt: {
    attemptId: string;
    attemptNumber: number;
    status: 'pending_review' | 'graded';
    score: number | null;
    stars: number;
    finishedAt: string;
    gradedAt: string | null;
  };
  review: null;
  mediaAsset: null;
};

function buildFillerReviews(
  count: number,
  status: 'pending_review' | 'graded',
  prefix: string,
): MockReviewRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    student: { id: `stu-other-${prefix}-${idx}`, displayName: `Otro Alumno ${idx}`, ageSegment: 'kids' },
    group: { id: 'grp-plan07-1', name: 'Kids Explorers A2' },
    activity: { id: `act-other-${idx % 4}`, title: `Other Activity ${idx % 4}`, type: 'speaking' },
    assignment: { id: `asg-other-${idx % 6}`, dueAt: '2026-11-30T23:00:00Z', cancelledAt: null },
    attempt: {
      attemptId: `att-other-${prefix}-${idx}`,
      attemptNumber: 1,
      status,
      score: status === 'graded' ? 4.0 : null,
      stars: status === 'graded' ? 2 : 0,
      finishedAt: `2026-11-15T10:${String(idx % 60).padStart(2, '0')}:00Z`,
      gradedAt: status === 'graded' ? `2026-11-16T10:${String(idx % 60).padStart(2, '0')}:00Z` : null,
    },
    review: null,
    mediaAsset: null,
  }));
}

function makeTargetReview(params: {
  studentId: string;
  displayName: string;
  attemptId: string;
  attemptNumber: number;
  status: 'pending_review' | 'graded';
  score: number | null;
}): MockReviewRow {
  return {
    student: { id: params.studentId, displayName: params.displayName, ageSegment: 'kids' },
    group: { id: 'grp-plan07-1', name: 'Kids Explorers A2' },
    activity: { id: 'act-plan07-1', title: 'Daily Routines Speaking', type: 'speaking' },
    assignment: { id: 'asg-plan07-1', dueAt: '2026-11-30T23:00:00Z', cancelledAt: null },
    attempt: {
      attemptId: params.attemptId,
      attemptNumber: params.attemptNumber,
      status: params.status,
      score: params.score,
      stars: params.score !== null && params.score >= 4.5 ? 3 : params.score !== null ? 2 : 0,
      finishedAt: '2026-11-20T16:30:00Z',
      gradedAt: params.status === 'graded' ? '2026-11-21T16:30:00Z' : null,
    },
    review: null,
    mediaAsset: null,
  };
}

for (const totalSize of [99, 100, 101] as const) {
  for (const mode of ['graded', 'pending_review'] as const) {
    test(`S01-02: Detalle de asignación conserva 2/3 y 67 % con ${totalSize} revisiones (${mode}) y entrega en la última posición`, async ({
      page,
    }) => {
      const targetStudent1Attempt1 = makeTargetReview({
        studentId: 'stu-1',
        displayName: 'Lucas Díaz',
        attemptId: `att-s1-1-${mode}-${totalSize}`,
        attemptNumber: 1,
        status: mode,
        score: mode === 'graded' ? 3.5 : null,
      });
      const targetStudent1Attempt2 = makeTargetReview({
        studentId: 'stu-1',
        displayName: 'Lucas Díaz',
        attemptId: `att-s1-2-${mode}-${totalSize}`,
        attemptNumber: 2,
        status: mode,
        score: mode === 'graded' ? 4.8 : null,
      });
      const targetStudent2Attempt1 = makeTargetReview({
        studentId: 'stu-2',
        displayName: 'Sofía Gómez',
        attemptId: `att-s2-1-${mode}-${totalSize}`,
        attemptNumber: 1,
        status: mode,
        score: mode === 'graded' ? 4.2 : null,
      });

      // Coloca los dos intentos de Lucas al principio, rellena con otras asignaciones del grupo
      // y sitúa la entrega de Sofía en la última posición (índice 100 en el caso de 101 -> página 2).
      const fillers = buildFillerReviews(totalSize - 3, mode, `${mode}-${totalSize}`);
      const dataset = [targetStudent1Attempt1, targetStudent1Attempt2, ...fillers, targetStudent2Attempt1];
      expect(dataset).toHaveLength(totalSize);

      const requestedOffsets: number[] = [];

      await page.route('**/api/v1/assignments/asg-plan07-1', (route) =>
        route.fulfill({
          json: {
            ...baseAssignment,
            submittedAttempts: undefined,
            totalAttempts: undefined,
          },
        }),
      );
      await page.route('**/api/v1/groups/grp-plan07-1/members*', (route) =>
        route.fulfill({ json: mockMembers }),
      );
      await page.route('**/api/v1/reviews/queue*', (route) => {
        const url = new URL(route.request().url());
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');
        if (mode === 'pending_review') {
          requestedOffsets.push(offset);
          return route.fulfill({
            json: {
              items: dataset.slice(offset, offset + limit),
              total: dataset.length,
              offset,
              limit,
            },
          });
        }
        return route.fulfill({ json: { items: [], total: 0, offset, limit } });
      });
      await page.route('**/api/v1/reviews/graded*', (route) => {
        const url = new URL(route.request().url());
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');
        if (mode === 'graded') {
          requestedOffsets.push(offset);
          return route.fulfill({
            json: {
              items: dataset.slice(offset, offset + limit),
              total: dataset.length,
              offset,
              limit,
            },
          });
        }
        return route.fulfill({ json: { items: [], total: 0, offset, limit } });
      });

      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto('/asignaciones/asg-plan07-1');

      const main = page.getByRole('main');
      await expect(main.getByText('2 / 3', { exact: true })).toBeVisible();
      await expect(main.getByText('67 % de estudiantes del grupo')).toBeVisible();

      const expectedSummary =
        mode === 'graded'
          ? '2 entregadas · 0 por revisar · 2 calificadas'
          : '2 entregadas · 2 por revisar · 0 calificadas';
      await expect(main.getByText(expectedSummary)).toBeVisible();

      const lucasRow = main.locator('tbody tr', { hasText: 'Lucas Díaz' });
      const sofiaRow = main.locator('tbody tr', { hasText: 'Sofía Gómez' });
      const mateoRow = main.locator('tbody tr', { hasText: 'Mateo Ruiz' });

      await expect(lucasRow.getByText('Intento #2')).toBeVisible();
      if (mode === 'graded') {
        await expect(lucasRow.getByText('Calificada', { exact: true })).toBeVisible();
        await expect(lucasRow.getByText('4,8 / 5,0')).toBeVisible();
        await expect(sofiaRow.getByText('Calificada', { exact: true })).toBeVisible();
        await expect(sofiaRow.getByText('4,2 / 5,0')).toBeVisible();
      } else {
        await expect(lucasRow.getByText('Por revisar', { exact: true })).toBeVisible();
        await expect(sofiaRow.getByText('Por revisar', { exact: true })).toBeVisible();
      }
      await expect(mateoRow.getByText('Sin entregar', { exact: true })).toBeVisible();

      if (totalSize > 100) {
        expect(requestedOffsets).toContain(100);
      } else {
        expect(requestedOffsets).toEqual([0]);
      }
    });
  }
}

test('S01-02: mezcla de estados con reintento (Intento #1 calificado + Intento #2 pendiente) y entrega calificada en página 2', async ({
  page,
}) => {
  const pendingDataset = [
    ...buildFillerReviews(100, 'pending_review', 'mix-p'),
    makeTargetReview({
      studentId: 'stu-1',
      displayName: 'Lucas Díaz',
      attemptId: 'att-mix-s1-2',
      attemptNumber: 2,
      status: 'pending_review',
      score: null,
    }),
  ];
  const gradedDataset = [
    makeTargetReview({
      studentId: 'stu-1',
      displayName: 'Lucas Díaz',
      attemptId: 'att-mix-s1-1',
      attemptNumber: 1,
      status: 'graded',
      score: 2.5,
    }),
    ...buildFillerReviews(99, 'graded', 'mix-g'),
    makeTargetReview({
      studentId: 'stu-2',
      displayName: 'Sofía Gómez',
      attemptId: 'att-mix-s2-1',
      attemptNumber: 1,
      status: 'graded',
      score: 4.9,
    }),
  ];

  await page.route('**/api/v1/assignments/asg-plan07-1', (route) =>
    route.fulfill({
      json: { ...baseAssignment, submittedAttempts: undefined, totalAttempts: undefined },
    }),
  );
  await page.route('**/api/v1/groups/grp-plan07-1/members*', (route) =>
    route.fulfill({ json: mockMembers }),
  );
  await page.route('**/api/v1/reviews/queue*', (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return route.fulfill({
      json: {
        items: pendingDataset.slice(offset, offset + limit),
        total: pendingDataset.length,
        offset,
        limit,
      },
    });
  });
  await page.route('**/api/v1/reviews/graded*', (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return route.fulfill({
      json: {
        items: gradedDataset.slice(offset, offset + limit),
        total: gradedDataset.length,
        offset,
        limit,
      },
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/asignaciones/asg-plan07-1');

  const main = page.getByRole('main');
  await expect(main.getByText('2 / 3', { exact: true })).toBeVisible();
  await expect(main.getByText('67 % de estudiantes del grupo')).toBeVisible();
  await expect(main.getByText('2 entregadas · 1 por revisar · 1 calificada')).toBeVisible();

  const lucasRow = main.locator('tbody tr', { hasText: 'Lucas Díaz' });
  const sofiaRow = main.locator('tbody tr', { hasText: 'Sofía Gómez' });
  const mateoRow = main.locator('tbody tr', { hasText: 'Mateo Ruiz' });

  // Lucas tiene intento #2 pendiente (más reciente que su intento #1 calificado)
  await expect(lucasRow.getByText('Por revisar', { exact: true })).toBeVisible();
  await expect(lucasRow.getByText('Intento #2')).toBeVisible();
  await expect(sofiaRow.getByText('Calificada', { exact: true })).toBeVisible();
  await expect(sofiaRow.getByText('4,9 / 5,0')).toBeVisible();
  await expect(mateoRow.getByText('Sin entregar', { exact: true })).toBeVisible();
});

test('S01-02: fallo parcial al pedir segunda página muestra aviso, evita falsos «Sin entregar» y permite reintentar', async ({
  page,
}) => {
  const gradedDataset = [
    ...buildFillerReviews(100, 'graded', 'err-g'),
    makeTargetReview({
      studentId: 'stu-1',
      displayName: 'Lucas Díaz',
      attemptId: 'att-err-s1-1',
      attemptNumber: 1,
      status: 'graded',
      score: 4.5,
    }),
  ];
  const pendingDataset = [
    makeTargetReview({
      studentId: 'stu-2',
      displayName: 'Sofía Gómez',
      attemptId: 'att-err-s2-1',
      attemptNumber: 1,
      status: 'pending_review',
      score: null,
    }),
  ];

  let failGradedPage2 = true;

  await page.route('**/api/v1/assignments/asg-plan07-1', (route) =>
    route.fulfill({
      json: { ...baseAssignment, submittedAttempts: undefined, totalAttempts: undefined },
    }),
  );
  await page.route('**/api/v1/groups/grp-plan07-1/members*', (route) =>
    route.fulfill({ json: mockMembers }),
  );
  await page.route('**/api/v1/reviews/queue*', (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    return route.fulfill({
      json: {
        items: pendingDataset.slice(offset, offset + limit),
        total: pendingDataset.length,
        offset,
        limit,
      },
    });
  });
  await page.route('**/api/v1/reviews/graded*', (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const limit = Number(url.searchParams.get('limit') ?? '20');
    if (offset >= 100 && failGradedPage2) {
      return route.fulfill({
        status: 500,
        json: { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Error temporal' },
      });
    }
    return route.fulfill({
      json: {
        items: gradedDataset.slice(offset, offset + limit),
        total: gradedDataset.length,
        offset,
        limit,
      },
    });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/asignaciones/asg-plan07-1');

  const main = page.getByRole('main');
  await expect(main.getByRole('alert')).toContainText(/No pudimos cargar todas las entregas/i);
  await expect(main.getByText('Datos incompletos')).toBeVisible();
  await expect(main.getByText('1 / 3', { exact: true })).toHaveCount(0);

  // Lucas no debe mostrarse falsamente como «Sin entregar» mientras falló la carga de calificadas
  const lucasRow = main.locator('tbody tr', { hasText: 'Lucas Díaz' });
  await expect(lucasRow.getByText('Sin entregar', { exact: true })).toHaveCount(0);
  await expect(lucasRow.getByText('Sin confirmar', { exact: true })).toBeVisible();
  const sofiaRow = main.getByRole('row', { name: /Sofía Gómez/ });
  await expect(sofiaRow.getByText('Sin confirmar', { exact: true })).toBeVisible();
  await expect(sofiaRow.getByText('Entrega registrada', { exact: true })).toBeVisible();
  await expect(sofiaRow.getByText('Por revisar', { exact: true })).toHaveCount(0);

  // Al recuperar el endpoint y pulsar Reintentar, aparecen los datos completos
  failGradedPage2 = false;
  await main.getByRole('button', { name: 'Reintentar' }).click();

  await expect(main.getByText('2 / 3', { exact: true })).toBeVisible();
  await expect(main.getByText('67 % de estudiantes del grupo')).toBeVisible();
  await expect(main.getByText('2 entregadas · 1 por revisar · 1 calificada')).toBeVisible();
  await expect(lucasRow.getByText('Calificada', { exact: true })).toBeVisible();
  await expect(lucasRow.getByText('4,5 / 5,0')).toBeVisible();
});
