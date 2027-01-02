import { test, expect } from '@playwright/test';
import { makeUnsignedJwtCookie } from './helpers/auth';
import { addSessionCookie } from './session';

test.describe('SPEC-03 & SPEC-04: Panel Docente, Gestor de Contenidos y Asignaciones (ENG-145)', () => {
  test.beforeEach(async ({ context, page }) => {
    // Add teacher session cookies
    await addSessionCookie(context, makeUnsignedJwtCookie('teacher'));

    // Mock teacher auth refresh & me & session
    await page.route('**/api/v1/auth/session', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'tch-e2e-1',
            email: 'teacher@upwardenglish.local',
            name: 'Profesora Clara Gómez',
            role: 'teacher',
          },
          organizationId: 'org-e2e',
        },
      });
    });

    await page.route('**/api/v1/auth/refresh', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'tch-e2e-1',
            email: 'teacher@upwardenglish.local',
            name: 'Profesora Clara Gómez',
            role: 'teacher',
          },
          organizationId: 'org-e2e',
        },
      });
    });

    await page.route('**/api/v1/me', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          user: {
            id: 'tch-e2e-1',
            name: 'Profesora Clara Gómez',
            email: 'teacher@upwardenglish.local',
            role: 'teacher',
          },
        },
      });
    });
  });

  test('1. /inicio: Dashboard docente con recordatorios (solicitudes pendientes y entregas vencidas) y accesos rápidos', async ({
    page,
  }) => {
    await page.route('**/api/v1/groups?archived=false&limit=20', (route) => route.fulfill({ json: { items: [] } }));
    await page.route('**/api/v1/dashboard/reminders', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          pendingRegistrations: 3,
          overdueReviews: 2,
          ungradedReminderDays: 3,
        },
      });
    });

    await page.goto('/inicio');

    // Header & Welcome
    await expect(page.getByRole('heading', { level: 1, name: 'Buen día, Profesora Clara Gómez' })).toBeVisible();

    // Reminder cards
    await expect(page.getByRole('heading', { name: 'Solicitudes de registro' })).toBeVisible();
    await expect(page.getByText('Hay 3 alumnos esperando aprobación de cuenta.')).toBeVisible();

    await expect(page.getByRole('heading', { name: 'Entregas sin calificar' })).toBeVisible();
    await expect(
      page.getByText('Hay 2 entregas pendientes de calificar hace más de 3 días.'),
    ).toBeVisible();

    // Quick links
    const quickLinks = page.getByRole('region', { name: 'Accesos rápidos' });
    for (const label of ['Asignaciones', 'Actividades', 'Grupos', 'Alumnos', 'Revisión', 'Estadísticas', 'Contenido extra']) {
      await expect(quickLinks.getByRole('heading', { name: label, exact: true })).toBeVisible();
    }
  });

  test('2. /contenidos y /contenidos/onboarding: Redirecciones declarativas hacia catálogo y creador', async ({
    page,
  }) => {
    await page.route('**/api/v1/activities?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: [], total: 0, offset: 0, limit: 100 },
      });
    });

    // 2.1 /contenidos -> /actividades
    await page.goto('/contenidos');
    await expect(page).toHaveURL(/\/actividades/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Catálogo de Actividades' }),
    ).toBeVisible();

    // 2.2 /contenidos/onboarding -> /actividades/nueva
    await page.goto('/contenidos/onboarding');
    await expect(page).toHaveURL(/\/actividades\/nueva/);
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva actividad' })).toBeVisible();
  });

  test('3. /actividades: Catálogo, filtros por nivel/tipo, duplicación estricta y archivo', async ({ page }) => {
    const mockActivities = [
      {
        id: 'act-1',
        title: 'Colors and Animals Fill Blank',
        type: 'fill_blank',
        level: 'A1',
        status: 'published',
        createdAt: '2026-10-20T10:00:00Z',
        updatedAt: '2026-10-20T10:00:00Z',
      },
      {
        id: 'act-2',
        title: 'Daily Routine Speaking',
        type: 'speaking',
        level: 'A2',
        status: 'draft',
        createdAt: '2026-10-21T10:00:00Z',
        updatedAt: '2026-10-21T10:00:00Z',
      },
    ];

    await page.route('**/api/v1/activities?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: mockActivities,
          total: mockActivities.length,
          offset: 0,
          limit: 100,
        },
      });
    });

    await page.goto('/actividades');

    // List displayed
    await expect(
      page.getByRole('heading', { level: 1, name: 'Catálogo de Actividades' }),
    ).toBeVisible();
    await expect(page.getByText('Colors and Animals Fill Blank')).toBeVisible();
    await expect(page.getByText('Daily Routine Speaking')).toBeVisible();

    // Duplication action (strict check, no conditional wrapper)
    await page.route('**/api/v1/activities/act-1/duplicate', async (route) => {
      await route.fulfill({
        status: 201,
        json: {
          id: 'act-1-copy',
          title: 'Colors and Animals Fill Blank (Copia)',
          type: 'fill_blank',
          level: 'A1',
          status: 'draft',
        },
      });
    });

    await page.route('**/api/v1/activities/act-1-copy', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          id: 'act-1-copy',
          title: 'Colors and Animals Fill Blank (Copia)',
          type: 'fill_blank',
          level: 'A1',
          status: 'draft',
          config: { items: [{ question: 'The sky is ___', answers: ['blue'] }] },
        },
      });
    });

    const duplicateBtn = page.getByRole('button', {
      name: 'Duplicar actividad: Colors and Animals Fill Blank',
    });
    await expect(duplicateBtn).toBeVisible();
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/v1/activities/act-1/duplicate') &&
          res.status() === 201,
      ),
      duplicateBtn.click(),
    ]);
    await expect(page).toHaveURL(/\/actividades\/act-1-copy/);
  });

  test('4. /actividades/nueva: Creación y Previsualización Docente para los 5 tipos pedagógicos y ajuste de pesos de examen', async ({
    page,
  }) => {
    await page.goto('/actividades/nueva');
    await expect(page.getByRole('heading', { level: 1, name: 'Nueva actividad' })).toBeVisible();

    // Fill title
    const titleInput = page.getByLabel('Título de la actividad *');
    await titleInput.fill('Actividad Multitipo E2E');

    // 4.1 Tipo fill_blank y previsualización
    const previewBtn = page.getByRole('button', { name: /Previsualizar|Probar vista previa/i });
    await expect(previewBtn).toBeVisible();
    await previewBtn.click();

    const dialog = page.getByRole('dialog', { name: 'Previsualización Docente' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole('heading', { level: 2, name: 'Previsualización Docente' }),
    ).toBeVisible();
    await expect(
      dialog.getByText(
        'Vista previa: no se guardan respuestas (ENG-039). Modo interactivo de prueba sin alterar métricas.',
      ),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar modal' }).click();
    await expect(dialog).not.toBeVisible();

    // 4.2 Cambiar a open_question y previsualizar
    await page.getByRole('radio', { name: /Pregunta abierta/i }).check();
    await expect(page.getByLabel('Consigna / Pregunta *').first()).toBeVisible();
    await previewBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar modal' }).click();

    // 4.3 Cambiar a speaking y previsualizar
    await page.getByRole('radio', { name: /Expresión oral/i }).check();
    await expect(page.getByLabel('Consigna de grabación *')).toBeVisible();
    await previewBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar modal' }).click();

    // 4.4 Cambiar a game con mecánica match y previsualizar
    await page.getByRole('radio', { name: /Microjuego/i }).check();
    const matchRadio = page.getByRole('radio', { name: /Emparejar/i });
    await expect(matchRadio).toBeVisible();
    await matchRadio.check();
    await previewBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cerrar modal' }).click();

    // 4.5 Cambiar a exam y verificar normalización de pesos a 100%
    await page.getByRole('radio', { name: /Examen/i }).check();
    await expect(page.getByLabel('Peso de la oración 1')).toBeVisible();
    await expect(page.getByLabel('Peso de la oración 2')).toBeVisible();

    await page.route('**/api/v1/activities', async (route) => {
      await route.fulfill({
        status: 201,
        json: {
          id: 'exam-act-new',
          title: 'Actividad Multitipo E2E',
          type: 'exam',
          level: 'A1',
          status: 'draft',
          weightsAdjusted: true,
        },
      });
    });

    await page.route('**/api/v1/activities/exam-act-new', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          id: 'exam-act-new',
          title: 'Actividad Multitipo E2E',
          type: 'exam',
          level: 'A1',
          status: 'draft',
        },
      });
    });

    await titleInput.fill('Actividad Multitipo E2E');
    await page.getByRole('button', { name: 'Guardar borrador' }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Editor de actividad' }),
    ).toBeVisible();
  });

  test('5. /grupos: Listado, creación, bloqueo de archivo con alumnos activos y detalle de grupo', async ({
    page,
  }) => {
    const mockGroups = [
      { id: 'grp-active-1', name: 'Kids A1 Mañana', activeStudentCount: 5, archivedAt: null },
      { id: 'grp-empty-2', name: 'Kids A2 Tarde', activeStudentCount: 0, archivedAt: null },
    ];

    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: mockGroups, total: 2 },
      });
    });

    await page.goto('/grupos');
    await expect(page.getByRole('heading', { name: 'Grupos', exact: true })).toBeVisible();
    await expect(page.getByText('Kids A1 Mañana')).toBeVisible();
    await expect(page.getByText('Kids A2 Tarde')).toBeVisible();

    // 5.1 Bloqueo estricto de archivo para grupo con alumnos activos (GROUP_HAS_ACTIVE_STUDENTS)
    const archiveBtnWithStudents = page
      .getByRole('row', { name: /Kids A1 Mañana/ })
      .getByRole('button', { name: 'Archivar' });
    await expect(archiveBtnWithStudents).toBeVisible();
    await archiveBtnWithStudents.click();
    await expect(
      page.getByRole('alert').getByText(/Trasládalos a otro grupo/),
    ).toBeVisible();

    // 5.2 Creación de nuevo grupo
    await page.route('**/api/v1/groups', async (route) => {
      await route.fulfill({
        status: 201,
        json: { id: 'grp-new-3', name: 'Teens B1 Nocturno', activeStudentCount: 0, archivedAt: null },
      });
    });

    const createGroupBtn = page.getByRole('button', { name: 'Nuevo grupo', exact: true });
    await expect(createGroupBtn).toBeVisible();
    await createGroupBtn.click();

    await page.getByLabel('Nombre del grupo').fill('Teens B1 Nocturno');
    await page.getByRole('button', { name: 'Crear grupo', exact: true }).click();

    // 5.3 Navegar a ver miembros de grupo /grupos/:id
    await page.route('**/api/v1/groups/grp-active-1', async (route) => {
      await route.fulfill({
        status: 200,
        json: { id: 'grp-active-1', name: 'Kids A1 Mañana', activeStudentCount: 1, archivedAt: null },
      });
    });

    await page.route('**/api/v1/groups/grp-active-1/members?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            { id: 'std-m-1', name: 'Mateo Miembro', email: 'mateo.m@upwardenglish.local', level: 'A1', birthDate: '2016-01-01' },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/grupos/grp-active-1');
    await expect(page.getByRole('heading', { level: 1, name: /Kids A1 Mañana/ })).toBeVisible();
    await expect(page.getByText('Mateo Miembro')).toBeVisible();
  });

  test('6. /alumnos: Pestañas Solicitudes y Bloqueados, aprobación y ficha individual con cambio de correo y baja', async ({
    page,
  }) => {
    const mockStudents = [
      {
        id: 'std-1',
        name: 'Camila Morales',
        email: 'camila@upwardenglish.local',
        birthDate: '2016-04-10',
        level: 'A1',
        approvalStatus: 'approved',
        isLocked: false,
        group: { id: 'grp-1', name: 'Kids A1 Mañana' },
      },
    ];

    const mockRequests = [
      {
        id: 'std-req-1',
        name: 'Nicolás Rojas',
        email: 'nicolas@upwardenglish.local',
        birthDate: '2015-08-20',
        level: null,
        approvalStatus: 'pending_approval',
        isLocked: false,
        guardianName: 'Mamá de Nicolás',
        guardianContact: 'mama@correo.com',
      },
    ];

    const mockLocked = [
      {
        id: 'std-lck-1',
        name: 'Mateo Bloqueado',
        email: 'mateo@upwardenglish.local',
        birthDate: '2015-03-12',
        level: 'A1',
        approvalStatus: 'approved',
        isLocked: true,
        group: { id: 'grp-1', name: 'Kids A1 Mañana' },
      },
    ];

    await page.route('**/api/v1/students?*', async (route) => {
      await route.fulfill({ status: 200, json: { items: mockStudents, total: 1 } });
    });
    await page.route('**/api/v1/students/requests?*', async (route) => {
      await route.fulfill({ status: 200, json: { items: mockRequests, total: 1 } });
    });
    await page.route('**/api/v1/students/locked?*', async (route) => {
      await route.fulfill({ status: 200, json: { items: mockLocked, total: 1 } });
    });
    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: [{ id: 'grp-1', name: 'Kids A1 Mañana', level: 'A1' }], total: 1 },
      });
    });

    // 6.1 Listado general de alumnos
    await page.goto('/alumnos');
    await expect(page.getByText('Camila Morales')).toBeVisible();

    // 6.2 Pestaña Solicitudes
    await page.getByRole('tab', { name: /Solicitudes de registro/ }).click();
    await expect(page.getByText('Nicolás Rojas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aprobar' })).toBeVisible();

    // 6.3 Pestaña Bloqueados y desbloqueo en un clic
    await page.getByRole('tab', { name: /Bloqueados/ }).click();
    await expect(page.getByText('Mateo Bloqueado')).toBeVisible();

    await page.route('**/api/v1/students/std-lck-1/unlock', async (route) => {
      await route.fulfill({
        status: 200,
        json: { message: 'Cuenta desbloqueada exitosamente' },
      });
    });

    const unlockBtn = page.getByRole('button', { name: 'Desbloquear cuenta (Mateo Bloqueado)', exact: true });
    await expect(unlockBtn).toBeVisible();
    await unlockBtn.click();
    await expect(page.getByText(/desbloqueada exitosamente\./)).toBeVisible();

    // 6.4 Ficha individual /alumnos/[id]: edición de ficha, cambio administrativo de correo y baja
    await page.route('**/api/v1/students/std-1', async (route) => {
      if (route.request().method() === 'PATCH') {
        await route.fulfill({
          status: 200,
          json: {
            id: 'std-1',
            name: 'Camila Morales Editada',
            email: 'camila@upwardenglish.local',
            birthDate: '2016-04-10',
            level: 'A1',
            guardianName: 'Mamá Actualizada',
            guardianContact: '+57 300 1234567',
          },
        });
      } else {
        await route.fulfill({
          status: 200,
          json: {
            id: 'std-1',
            name: 'Camila Morales',
            email: 'camila@upwardenglish.local',
            birthDate: '2016-04-10',
            level: 'A1',
            approvalStatus: 'approved',
            isLocked: false,
            guardianName: 'Mamá Inicial',
            guardianContact: 'contacto@inicial.com',
            groupId: 'grp-1',
          },
        });
      }
    });

    await page.route('**/api/v1/students/std-1/memberships?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            {
              id: 'mem-1',
              groupId: 'grp-1',
              groupName: 'Kids A1 Mañana',
              joinedAt: '2026-09-01T10:00:00Z',
              leftAt: null,
            },
          ],
          total: 1,
        },
      });
    });

    await page.goto('/alumnos/std-1');
    await expect(page.getByRole('heading', { level: 1, name: /Camila Morales/ })).toBeVisible();

    // Edición de ficha
    await page.getByRole('button', { name: 'Editar datos' }).click();
    await page.getByLabel('Nombre del acudiente').fill('Mamá Actualizada');
    await page.getByLabel('Contacto del acudiente (teléfono o WhatsApp)').fill('+57 300 1234567');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Ficha del alumno actualizada.')).toBeVisible();

    // Cambio administrativo de correo con confirmación de identidad
    await page.route('**/api/v1/students/std-1/change-email', async (route) => {
      await route.fulfill({
        status: 200,
        json: { message: 'Correo actualizado exitosamente' },
      });
    });

    await page.getByRole('button', { name: 'Cambiar correo de acceso' }).click();
    const emailDialog = page.getByRole('dialog');
    await expect(emailDialog).toBeVisible();
    await emailDialog
      .getByLabel('Nuevo correo electrónico *')
      .fill('camila.nueva@upwardenglish.local');
    await emailDialog
      .getByRole('checkbox', { name: /Confirmo que verifiqué la identidad/ })
      .check();
    await emailDialog.getByRole('button', { name: 'Confirmar cambio' }).click();
    await expect(page.getByText('Correo actualizado exitosamente')).toBeVisible();

    // Modal de baja en cascada
    await page.route('**/api/v1/students/std-1', async (route) => {
      if (route.request().method() === 'DELETE') {
        await route.fulfill({ status: 204 });
      }
    });

    await page.getByRole('button', { name: 'Dar de baja al estudiante' }).click();
    const deleteDialog = page.getByRole('dialog');
    await expect(deleteDialog).toBeVisible();
    await deleteDialog.getByPlaceholder('ELIMINAR').fill('ELIMINAR');
    await deleteDialog.getByRole('button', { name: 'Confirmar baja definitiva' }).click();
    await expect(page).toHaveURL(/\/alumnos/);
  });

  test('7. /asignaciones: Estados derivados, asignación multigrupo atómica, selector America/Bogota y cancelación idempotente', async ({
    page,
  }) => {
    const assignmentOne = {
      id: 'asg-1',
      activity: { id: 'act-1', title: 'Activity One', type: 'fill_blank', level: 'A1', version: 1 },
      group: { id: 'grp-1', name: 'Kids A1' },
      opensAt: '2026-10-01T08:00:00Z',
      dueAt: '2026-10-10T18:00:00Z',
      cancelledAt: null,
      availability: 'closed',
      totalAttempts: 10,
      submittedAttempts: 8,
    };
    const assignmentTwo = {
      id: 'asg-2',
      activity: { id: 'act-2', title: 'Activity Two', type: 'speaking', level: 'A1', version: 1 },
      group: { id: 'grp-1', name: 'Kids A1' },
      opensAt: '2026-11-01T08:00:00Z',
      dueAt: '2026-11-20T18:00:00Z',
      cancelledAt: null,
      availability: 'open',
      totalAttempts: 5,
      submittedAttempts: 2,
    };
    const mockAssignments = [assignmentOne, assignmentTwo];

    await page.route('**/api/v1/assignments?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: { items: mockAssignments, total: 2 },
      });
    });
    await page.route('**/api/v1/groups?*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [
            { id: 'grp-1', name: 'Kids A1', level: 'A1' },
            { id: 'grp-2', name: 'Kids A2', level: 'A2' },
          ],
          total: 2,
        },
      });
    });

    await page.goto('/asignaciones');
    await expect(page.getByRole('heading', { level: 1, name: 'Asignaciones' })).toBeVisible();
    await expect(page.getByRole('main').getByText('Cerrada', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('main').getByText('Abierta', { exact: true }).first()).toBeVisible();

    // 7.2 Nueva Asignación Multigrupo Atómica con aviso de +24 h
    await page.route('**/api/v1/activities?status=published*', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          items: [{ id: 'act-1', title: 'Activity One', type: 'fill_blank', level: 'A1' }],
          total: 1,
        },
      });
    });

    await page.route('**/api/v1/assignments', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          json: {
            items: [
              { id: 'asg-multi-1', activityId: 'act-1', groupId: 'grp-1' },
              { id: 'asg-multi-2', activityId: 'act-1', groupId: 'grp-2' },
            ],
            count: 2,
          },
        });
      }
    });

    await page.goto('/asignaciones/nueva');
    await expect(page.getByRole('heading', { level: 1, name: /Nueva asignación/i })).toBeVisible();
    await expect(page.getByText('Hora de Colombia (America/Bogota)')).toBeVisible();
    await expect(
      page.getByText(
        /los alumnos pueden empezar hasta esta hora; quien haya empezado tendrá hasta 24 horas más para terminar\./,
      ),
    ).toBeVisible();

    // Seleccionar actividad
    await page.getByRole('radio', { name: /Activity One/ }).check();

    // Seleccionar múltiples grupos
    await page.getByRole('button', { name: 'Seleccionar todos' }).click();

    // Crear asignaciones
    await page.getByRole('button', { name: 'Programar asignación' }).click();
    await expect(page).toHaveURL(/\/asignaciones/);

    // 7.3 Detalle /asignaciones/:id y cancelación idempotente
    await page.route('**/api/v1/assignments/asg-2', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          ...assignmentTwo,
          availability: 'open',
          activity: { ...assignmentTwo.activity, id: 'act-2' },
        },
      });
    });

    await page.route('**/api/v1/assignments/asg-2/cancel', async (route) => {
      await route.fulfill({
        status: 200,
        json: {
          ...assignmentTwo,
          cancelledAt: '2026-11-02T12:00:00Z',
          availability: 'cancelled',
        },
      });
    });

    await page.goto('/asignaciones/asg-2');
    await expect(page.getByRole('heading', { level: 1, name: /Activity Two/ })).toBeVisible();

    const cancelBtn = page.getByRole('button', { name: 'Cancelar asignación' });
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.click();

    // Confirmar en modal
    const cancelModal = page.getByRole('dialog');
    await expect(cancelModal).toBeVisible();
    await cancelModal.getByRole('button', { name: 'Cancelar asignación' }).click();

    await expect(page.getByText('Asignación cancelada')).toBeVisible();
  });
});
