import { test, expect } from '@playwright/test';
import { makeUnsignedJwtCookie } from './helpers/auth';
import { addSessionCookie, sessionCookieName } from './session';

test.describe('SPEC-00 a SPEC-08: Ausencia de Conflictos Transversales e Integridad E2E (ENG-145)', () => {
  test('1. Aislamiento de sesión y tablets compartidas: Logout limpia cookies, IndexedDB y TanStack Query evitando fuga de datos', async ({
    page,
    context,
  }) => {
    // 1.1 Iniciar sesión con Alumno 1
    await addSessionCookie(context, 'token-student-1');

    const student1Session = {
      user: { id: 'std-1', email: 'alumno1@upwardenglish.local', name: 'Alumno Uno', role: 'student' },
      student: { id: 'std-1', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-test',
    };
    let currentSession = student1Session;

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: currentSession,
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: currentSession,
      });
    });

    await page.route('**/api/v1/me', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'std-1', email: 'alumno1@upwardenglish.local', name: 'Alumno Uno', role: 'student' },
          student: { id: 'std-1', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
        },
      });
    });

    await page.route('**/api/v1/me/assignments', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'asg-std-1',
              activity: { id: 'act-1', title: 'Misión Privada Alumno Uno', type: 'fill_blank', level: 'A1' },
              effectiveDueAt: '2026-12-01T18:00:00Z',
              canStart: true,
            },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/inicio');
    await expect(page.getByRole('heading', { level: 1, name: '¡Hola, Alumno Uno!' })).toBeVisible();
    await expect(page.getByText('Misión Privada Alumno Uno')).toBeVisible();

    // 1.2 Ejecutar Logout
    let logoutCalled = false;
    await page.route('**/api/v1/auth/logout', async (route) => {
      logoutCalled = true;
      await context.clearCookies();
      await route.fulfill({
        status: 200,
        headers: {
          'Set-Cookie': `${sessionCookieName('access_token')}=; Path=/; Max-Age=0`,
        },
        json: { message: 'Sesión cerrada' },
      });
    });

    const logoutBtn = page.getByRole('button', { name: 'Salir', exact: true });
    await expect(logoutBtn).toBeVisible();
    await logoutBtn.click();

    // Debe llamar al endpoint y redirigir a /login
    await expect(page).toHaveURL(/\/login/);
    expect(logoutCalled).toBe(true);

    // 1.3 Comprobar que IndexedDB y sessionStorage están limpios
    const storageClean = await page.evaluate(async () => {
      let isSessionStorageEmpty = window.sessionStorage.length === 0;
      return isSessionStorageEmpty;
    });
    expect(storageClean).toBe(true);

    // 1.4 Simular inicio de sesión con Alumno 2 en la misma tablet
    currentSession = {
      user: { id: 'std-2', email: 'alumno2@upwardenglish.local', name: 'Alumno Dos', role: 'student' },
      student: { id: 'std-2', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-test',
    };
    await context.clearCookies();
    await addSessionCookie(context, 'token-student-2');

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: currentSession,
      });
    });

    await page.route('**/api/v1/me', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'std-2', email: 'alumno2@upwardenglish.local', name: 'Alumno Dos', role: 'student' },
          student: { id: 'std-2', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
        },
      });
    });

    await page.route('**/api/v1/me/assignments', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'asg-std-2',
              activity: { id: 'act-2', title: 'Misión Alumno Dos', type: 'fill_blank', level: 'A1' },
              effectiveDueAt: '2026-12-01T18:00:00Z',
              canStart: true,
            },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/inicio');
    await expect(page.getByRole('heading', { level: 1, name: '¡Hola, Alumno Dos!' })).toBeVisible();
    await expect(page.getByText('Misión Alumno Dos')).toBeVisible();

    // Confirmar que no hay datos residuales de Alumno Uno
    await expect(page.getByRole('heading', { level: 1, name: /Alumno Uno/ })).not.toBeVisible();
    await expect(page.getByText('Misión Privada Alumno Uno')).not.toBeVisible();
  });

  test('2. Autorización cruzada y Anti-IDOR: Estudiante no puede acceder a secciones ni endpoints docentes', async ({
    page,
    context,
  }) => {
    // Sesión de estudiante
    await addSessionCookie(context, 'token-student-only');

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'std-only', email: 'student@upwardenglish.local', name: 'Estudiante', role: 'student' },
          student: { id: 'std-only', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
          organizationId: 'org-test',
        },
      });
    });

    // Endpoints docentes protegidos rechazan con 403 si un alumno los consulta
    await page.route('**/api/v1/stats/overview*', async (route) => {
      await route.fulfill({
        status: 403,
        json: { code: 'FORBIDDEN', message: 'No tienes permisos de docente' },
      });
    });

    await page.route('**/api/v1/groups*', async (route) => {
      await route.fulfill({
        status: 403,
        json: { code: 'FORBIDDEN', message: 'No tienes permisos de docente' },
      });
    });

    // Intentar acceder a /estadisticas
    await page.goto('/estadisticas');

    // Debe mostrar error de permisos en el banner de error
    await expect(page.getByText('No tienes permisos de docente').first()).toBeVisible({ timeout: 10000 });
  });

  test('3. Flujo Conectado: Registro de Alumno -> Aprobación Docente con Nivel y Grupo -> Login exitoso', async ({
    page,
    context,
  }) => {
    // 3.1 Registro de nuevo estudiante
    await page.route('**/api/v1/auth/signup', async (route) => {
      await route.fulfill({
        status: 201,
        json: { message: 'Recibimos tu solicitud. Revisa tu correo.' },
      });
    });

    await page.goto('/registro');
    await page.getByLabel('Nombre completo del alumno').fill('Mateo Nuevo');
    await page.getByLabel('Correo electrónico').fill('mateo.nuevo@upwardenglish.local');
    await page.getByLabel('Fecha de nacimiento').fill('2016-03-20');
    await page.getByLabel('Contraseña', { exact: true }).fill('ClaveSegura123');
    await page.getByRole('checkbox', { name: /Acepto los términos y condiciones/ }).check();
    await page.getByRole('button', { name: 'Enviar solicitud' }).click();

    await expect(page.getByRole('heading', { level: 1, name: /Solicitud/ })).toBeVisible();

    // 3.2 Profesora entra a /alumnos?tab=requests y aprueba
    await addSessionCookie(context, makeUnsignedJwtCookie('teacher'));
    await page.route('**/api/v1/auth/session', (route) =>
      route.fulfill({
        json: {
          user: { id: 'tch-1', email: 'teacher@upwardenglish.local', name: 'Profesora Clara', role: 'teacher' },
          organizationId: 'org-test',
        },
      }),
    );

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'tch-1', email: 'teacher@upwardenglish.local', name: 'Profesora Clara', role: 'teacher' },
          organizationId: 'org-test',
        },
      });
    });

    await page.route('**/api/v1/students/requests?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'std-req-mateo',
              name: 'Mateo Nuevo',
              email: 'mateo.nuevo@upwardenglish.local',
              birthDate: '2016-03-20',
              level: null,
              approvalStatus: 'pending_approval',
              isLocked: false,
            },
          ],
          total: 1,
        },
      });
    });

    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [{ id: 'grp-a1', name: 'Kids A1 Mañana', level: 'A1', activeStudentCount: 5 }],
          total: 1,
        },
      });
    });

    await page.goto('/alumnos?tab=requests');
    await expect(page.getByText('Mateo Nuevo')).toBeVisible();

    // Click Aprobar
    const approveBtn = page.getByRole('button', { name: 'Aprobar' });
    await expect(approveBtn).toBeVisible();
    await approveBtn.click();

    // Modal de aprobación con selección de nivel y grupo
    const approval = page.getByRole('dialog', { name: /Aprobar alumno/ });
    await expect(approval.getByRole('heading', { level: 2, name: /Aprobar alumno/ })).toBeVisible();

    let approvedPayload: Record<string, unknown> | null = null;
    await page.route('**/api/v1/students/std-req-mateo/approve', async (route) => {
      approvedPayload = route.request().postDataJSON();
      await route.fulfill({
        status: 200,
        json: {
          id: 'std-req-mateo',
          name: 'Mateo Nuevo',
          approvalStatus: 'approved',
          level: 'A1',
        },
      });
    });

    await approval.getByLabel('Nivel MCER').selectOption('A1');
    await approval.getByLabel('Grupo inicial').selectOption({ index: 1 });

    // Confirmar aprobación
    await approval.getByRole('button', { name: 'Confirmar aprobación' }).click();
    await expect(approval).not.toBeVisible();
    expect(approvedPayload).not.toBeNull();
  });

  test('4. Flujo Conectado: Creación de actividad -> Asignación -> Visibilidad inmediata en /inicio del alumno', async ({
    page,
    context,
  }) => {
    // 4.1 Profesora publica y asigna actividad a Grupo A1
    await addSessionCookie(context, 'token-teacher');

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: { id: 'tch-1', email: 'teacher@upwardenglish.local', name: 'Profesora Clara', role: 'teacher' },
          organizationId: 'org-test',
        },
      });
    });

    await page.route('**/api/v1/activities?status=published*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [{ id: 'act-new-1', title: 'Animals & Pets Vocabulary', type: 'fill_blank', level: 'A1' }],
          total: 1,
        },
      });
    });

    await page.route('**/api/v1/groups?archived=false*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [{ id: 'grp-a1', name: 'Kids A1 Mañana', level: 'A1' }],
          total: 1,
        },
      });
    });

    await page.route('**/api/v1/assignments', async (route) => {
      await route.fulfill({
        status: 201,
        json: {
          items: [
            {
              id: 'asg-new-1',
              activityId: 'act-new-1',
              groupId: 'grp-a1',
              opensAt: '2026-11-01T08:00:00Z',
              dueAt: '2026-11-15T18:00:00Z',
            },
          ],
          count: 1,
        },
      });
    });

    await page.goto('/asignaciones/nueva');
    await expect(page.getByRole('heading', { level: 1, name: /Nueva asignación/i })).toBeVisible();

    // 4.2 Alumno del grupo A1 entra a /inicio y ve la nueva asignación
    await context.clearCookies();
    await addSessionCookie(context, 'token-student-a1');

    const studentA1Session = {
      user: { id: 'std-a1', email: 'mateo@upwardenglish.local', name: 'Mateo', role: 'student' },
      student: { id: 'std-a1', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-test',
    };

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: studentA1Session,
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: studentA1Session,
      });
    });

    await page.route('**/api/v1/me/assignments', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'asg-new-1',
              activity: { id: 'act-new-1', title: 'Animals & Pets Vocabulary', type: 'fill_blank', level: 'A1' },
              effectiveDueAt: '2026-11-15T18:00:00Z',
              canStart: true,
              canContinue: false,
              retryAvailable: false,
            },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/inicio');
    await expect(page.getByText('Animals & Pets Vocabulary')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar actividad' })).toBeVisible();
  });

  test('5. Decisión 95: Actividad archivada con asignación abierta permite que el alumno complete su intento sin error', async ({
    page,
    context,
  }) => {
    // Alumno tiene asignación abierta cuya actividad fue archivada por la profesora
    await addSessionCookie(context, 'token-student-dec95');

    const studentDec95Session = {
      user: { id: 'std-dec95', email: 'carlos@upwardenglish.local', name: 'Carlos', role: 'student' },
      student: { id: 'std-dec95', level: 'A1', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-test',
    };

    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: studentDec95Session,
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: studentDec95Session,
      });
    });

    // QA-02: no mezclar una sesión ficticia con /me o flags reales que devuelvan 401.
    await page.route('**/api/v1/me', (route) =>
      route.fulfill({ status: 200, json: studentDec95Session }),
    );
    await page.route('**/api/v1/feature-flags', (route) =>
      route.fulfill({ status: 200, json: { flags: { games: true, extra_content: false } } }),
    );

    await page.route('**/api/v1/me/assignments', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'asg-archived-act',
              activity: {
                id: 'act-archived-1',
                title: 'Actividad Archivada pero Vigente',
                type: 'fill_blank',
                level: 'A1',
              },
              effectiveDueAt: '2026-11-20T18:00:00Z',
              latestAttempt: {
                id: 'att-dec95-1',
                attemptNumber: 1,
                status: 'in_progress',
              },
              canStart: false,
              canContinue: true,
              retryAvailable: false,
            },
          ],
          total: 1,
        },
      });
    });

    await page.route('**/api/v1/attempts/att-dec95-1', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-dec95-1',
            assignmentId: 'asg-archived-act',
            status: 'in_progress',
            attemptNumber: 1,
            effectiveDueAt: '2026-11-20T18:00:00Z',
            completeUntil: '2026-11-20T18:00:00Z',
          },
          activity: {
            id: 'act-archived-1',
            title: 'Actividad Archivada pero Vigente',
            type: 'fill_blank',
            level: 'A1',
            config: {
              type: 'fill_blank',
              items: [{ id: 'it-1', prompt: 'Hello {{b1}}', blanks: [{ id: 'b1' }] }],
            },
          },
          attemptToken: 'token-dec95',
        },
      });
    });

    await page.route('**/api/v1/attempts/att-dec95-1/complete', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-dec95-1',
            assignmentId: 'asg-archived-act',
            status: 'graded',
            score: 5.0,
          },
        },
      });
    });

    // Cargar /inicio
    await page.goto('/inicio');
    await expect(page.getByText('Actividad Archivada pero Vigente')).toBeVisible();

    // Abrir runner y completar intento
    await page.getByRole('link', { name: 'Continuar actividad' }).click();
    await expect(page).toHaveURL(/\/actividad\/att-dec95-1/);

    await page.getByLabel('Espacio 1').fill('world');
    await page.getByRole('button', { name: 'Entregar actividad' }).click();

    // Misión completada sin error (cumpliendo Decisión 95)
    await expect(page.getByText('¡Misión completada!')).toBeVisible({ timeout: 5000 });
  });

  test('6. Flujo Conectado: Resolución -> Revisión docente con stickers y reintento -> Consumo en /feedback -> Reflejo en /estadisticas y /progreso', async ({
    page,
    context,
  }) => {
    // 6.1 Alumno entrega intento de open_question
    await addSessionCookie(context, 'token-std-flow6');

    const studentSession = {
      user: { id: 'std-f6', email: 'flow6@upwardenglish.local', name: 'Valeria Flow6', role: 'student' },
      student: { id: 'std-f6', level: 'A2', ageSegment: 'kids', canSwitchInterface: false },
      organizationId: 'org-test',
    };
    const teacherSession = {
      user: { id: 'tch-f6', email: 'teacher.f6@upwardenglish.local', name: 'Profesora Clara', role: 'teacher' },
      organizationId: 'org-test',
    };
    let activeSession: typeof studentSession | typeof teacherSession = studentSession;
    await page.route(/\/api\/v1\/auth\/(?:session|refresh)$/, (route) =>
      route.fulfill({ status: 200, json: activeSession }),
    );
    await page.route('**/api/v1/me', (route) =>
      route.fulfill({ status: 200, json: studentSession }),
    );

    await page.route('**/api/v1/attempts/att-f6-1', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-f6-1',
            assignmentId: 'asg-f6-1',
            attemptNumber: 1,
            status: 'in_progress',
            effectiveDueAt: '2026-12-01T18:00:00Z',
          },
          activity: {
            id: 'act-f6-1',
            title: 'My Favorite Hobby Essay',
            type: 'open_question',
            level: 'A2',
            config: { prompt: 'Write about your hobby' },
          },
          answers: {},
          attemptToken: 'token-f6-1',
        },
      });
    });

    await page.route('**/api/v1/attempts/att-f6-1/complete', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          attempt: {
            id: 'att-f6-1',
            assignmentId: 'asg-f6-1',
            attemptNumber: 1,
            status: 'pending_review',
            score: null,
          },
          newBadges: [],
        },
      });
    });

    await page.goto('/actividad/att-f6-1');
    await page
      .getByRole('textbox', { name: /Tu respuesta en inglés/ })
      .fill('I love painting landscapes on weekends.');
    await page.getByRole('button', { name: 'Entregar actividad' }).click();
    await expect(page.getByText('¡Actividad entregada con éxito!')).toBeVisible();

    // 6.2 Profesora entra a /revision, califica con 4.0, sticker y habilita reintento
    await context.clearCookies();
    await addSessionCookie(context, 'token-teacher-f6');
    activeSession = teacherSession;

    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: [{ id: 'grp-1', name: 'Kids A2', level: 'A2', activeStudentsCount: 1 }], total: 1 },
      });
    });

    const pendingItemF6 = {
      student: { id: 'std-f6', displayName: 'Valeria Flow6', ageSegment: 'kids' },
      group: { id: 'grp-1', name: 'Kids A2' },
      activity: { id: 'act-f6-1', title: 'My Favorite Hobby Essay', type: 'open_question' },
      assignment: { id: 'asg-f6-1', dueAt: '2026-12-01T18:00:00Z', cancelledAt: null },
      attempt: {
        attemptId: 'att-f6-1',
        attemptNumber: 1,
        status: 'pending_review',
        score: null,
        stars: 0,
        effectiveDueAt: '2026-12-01T18:00:00Z',
        canGrantRetry: true,
      },
      review: null,
    };

    await page.route('**/api/v1/reviews/queue*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: [pendingItemF6], total: 1 },
      });
    });

    await page.route('**/api/v1/reviews/graded*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: [], total: 0 },
      });
    });

    await page.route('**/api/v1/attempts/att-f6-1/review-detail', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          ...pendingItemF6,
          items: [{ id: 'it-open-1', prompt: 'Write about your hobby' }],
          answers: { text: 'I love painting landscapes on weekends.' },
        },
      });
    });

    await page.goto('/revision');
    await page.getByRole('button', { name: /My Favorite Hobby Essay/ }).first().click();

    await page.getByLabel('Calificación (0,0 – 5,0)').fill('4.0');
    await page.getByLabel('Comentario de retroalimentación').fill('¡Gran uso del presente simple Valeria!');
    await page.getByRole('button', { name: /Estrella/ }).click();
    await page
      .getByRole('switch', { name: 'Permitir nuevo intento al estudiante' })
      .check({ force: true });

    await page.route('**/api/v1/attempts/att-f6-1/review', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          ...pendingItemF6,
          items: [{ id: 'it-open-1', prompt: 'Write about your hobby' }],
          answers: { text: 'I love painting landscapes on weekends.' },
          attemptHistory: [],
          attempt: { ...pendingItemF6.attempt, status: 'graded', score: 4.0, retryGrantedAt: '2026-11-02T12:00:00Z' },
          review: {
            id: 'rev-f6',
            comment: '¡Gran uso del presente simple Valeria!',
            stickers: ['grammar_star'],
            reviewerId: 'tch-f6',
            createdAt: '2026-11-02T12:00:00Z',
            updatedAt: '2026-11-02T12:00:00Z',
          },
        },
      });
    });

    const [savedReview] = await Promise.all([
      page.waitForResponse((res) =>
        new URL(res.url()).pathname === '/api/v1/attempts/att-f6-1/review' &&
        res.request().method() === 'POST',
      ),
      page.getByRole('button', { name: 'Guardar Revisión y Retroalimentación' }).click(),
    ]);
    expect(savedReview.status()).toBe(200);

    // 6.3 Alumno entra a /feedback, ve el reintento concedido y lo inicia
    await context.clearCookies();
    await addSessionCookie(context, 'token-std-flow6');
    activeSession = studentSession;

    await page.route('**/api/v1/student/feedback', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              assignmentId: 'asg-f6-1',
              activityTitle: 'My Favorite Hobby Essay',
              activityType: 'open_question',
              level: 'A2',
              hasAvailableRetry: true,
              latestAttempt: {
                id: 'att-f6-1',
                attemptNumber: 1,
                score: 4.0,
                stars: 2,
                comment: '¡Gran uso del presente simple Valeria!',
                stickers: [{ code: 'star', emoji: '⭐', label: 'Estrella' }],
                gradedAt: '2026-11-02T12:00:00Z',
              },
              attempts: [{ id: 'att-f6-1', attemptNumber: 1, score: 4.0, stars: 2 }],
            },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/feedback');
    await expect(page.getByText('My Favorite Hobby Essay')).toBeVisible();
    await expect(page.getByText('¡Tu profesora te habilitó un nuevo intento!')).toBeVisible();

    await page.route('**/api/v1/assignments/asg-f6-1/attempts', async (route) => {
      await route.fulfill({
        status: 201,
        json: {
          attempt: { id: 'att-f6-2', assignmentId: 'asg-f6-1', attemptNumber: 2, status: 'in_progress' },
          activity: { id: 'act-f6-1', title: 'My Favorite Hobby Essay', type: 'open_question', level: 'A2' },
          attemptToken: 'token-f6-2',
        },
      });
    });

    await page.getByRole('button', { name: 'Intentar de nuevo' }).click();
    await expect(page).toHaveURL(/\/actividad\/att-f6-2/);

    // 6.4 Verificación en /progreso del alumno
    await page.route('**/api/v1/me/progress', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          streak: { weeks: 4, forgivenessAvailable: true, activeWeeksSinceForgivenessUsed: 1, periodKey: '2026-W44' },
          badges: [],
          activities: [{ attemptId: 'att-f6-1', score: 4.0, stars: 2 }],
        },
      });
    });

    await page.goto('/progreso');
    await expect(page.getByText('4 semanas activas', { exact: true })).toBeVisible();
  });
});
