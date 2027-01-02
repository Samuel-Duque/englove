import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Prisma } from '@prisma/client';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  Level,
  Role,
} from '@upward-english/shared';
import type { Response } from 'express';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GradebookService, hasMembershipOverlap } from '../src/stats/gradebook.service';
import { StatsService } from '../src/stats/stats.service';
import { StatsController } from '../src/stats/stats.controller';
import { GamificationService } from '../src/gamification/gamification.service';
import { RateLimiterService } from '../src/common/rate-limiting/rate-limiter.service';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantContext } from '../src/common/tenant/tenant.context';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';

const MS_DAY = 24 * 60 * 60 * 1000;

describe.skipIf(!isPostgresAvailable)(
  'SPEC-17 (ENG-225): Aula de grupo y sábana de calificaciones en PostgreSQL 18 real',
  () => {
    let prisma: PrismaService;
    let featureFlagsService: FeatureFlagsService;
    let gradebookService: GradebookService;
    let statsController: StatsController;
    let rateLimiter: RateLimiterService;
    let rolesGuard: RolesGuard;

    const orgIdsToClean: string[] = [];

    let orgAId: string;
    let orgBId: string;
    let teacherAId: string;
    let teacherBId: string;
    let groupAId: string;
    let groupBId: string;
    let groupOtherOrgId: string;
    let passingScoreOrgA: number;

    let studentActiveId: string;
    let studentLateJoinId: string;
    let studentFormerId: string;
    let studentFormulaNameId: string;

    let asgGradedOpenId: string;
    let asgRetryPendingId: string;
    let asgInProgressValidId: string;
    let asgInProgressExpiredId: string;
    let asgAbandonedId: string;
    let asgNotStartedOpenId: string;
    let asgMissingOverdueId: string;
    let asgCancelledId: string;
    let asgGameId: string;

    let attemptGradedId: string;
    let attemptPendingRetryId: string;
    const now = new Date();
    const daysAgo = (d: number) => new Date(now.getTime() - d * MS_DAY);
    const daysAhead = (d: number) => new Date(now.getTime() + d * MS_DAY);

    async function createOrgWithFlags(slugPrefix: string, passingScore: number) {
      const org = await prisma.organization.create({
        data: {
          name: `Org ${slugPrefix}`,
          slug: `${slugPrefix}-${randomUUID().slice(0, 8)}`,
        },
      });
      orgIdsToClean.push(org.id);

      await prisma.featureFlag.createMany({
        data: [
          {
            organization_id: org.id,
            key: 'games',
            enabled: true,
            config: {
              passing_score: passingScore,
              retention_days: 90,
              pending_upload_ttl_days: 7,
              ungraded_reminder_days: 3,
            },
          },
          {
            organization_id: org.id,
            key: 'extra_content',
            enabled: true,
            config: {},
          },
          {
            organization_id: org.id,
            key: 'announcements',
            enabled: true,
            config: {},
          },
        ],
      });

      return org;
    }

    async function cleanupOrganization(orgId: string) {
      await TenantContext.runBypass(async () => {
        await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
        await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
        await prisma.activity.deleteMany({ where: { organization_id: orgId } });
        await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
        await prisma.group.deleteMany({ where: { organization_id: orgId } });
        await prisma.student.deleteMany({ where: { organization_id: orgId } });
        await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
        await prisma.user.deleteMany({ where: { organization_id: orgId } });
        await prisma.organization.deleteMany({ where: { id: orgId } });
      });
    }

    beforeAll(async () => {
      prisma = new PrismaService();
      await prisma.$connect();
      featureFlagsService = new FeatureFlagsService(prisma);
      gradebookService = new GradebookService(prisma, featureFlagsService);
      rateLimiter = new RateLimiterService();
      const gamification = new GamificationService(prisma);
      const statsService = new StatsService(
        prisma,
        gamification,
        featureFlagsService,
        undefined,
        undefined,
        undefined,
        undefined,
        gradebookService,
      );
      statsController = new StatsController(statsService, rateLimiter);
      rolesGuard = new RolesGuard(new Reflector());

      passingScoreOrgA = 3.5;
      const orgA = await createOrgWithFlags('spec17-a', passingScoreOrgA);
      const orgB = await createOrgWithFlags('spec17-b', 3.0);
      orgAId = orgA.id;
      orgBId = orgB.id;

      await TenantContext.runBypass(async () => {
        const teacherA = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Prof. Laura A',
            email: `teacher-a-${randomUUID()}@test.local`,
            password_hash: 'hash',
            role: Role.teacher,
          },
        });
        teacherAId = teacherA.id;

        const teacherB = await prisma.user.create({
          data: {
            organization_id: orgBId,
            name: 'Prof. Carlos B',
            email: `teacher-b-${randomUUID()}@test.local`,
            password_hash: 'hash',
            role: Role.teacher,
          },
        });
        teacherBId = teacherB.id;

        const groupA = await prisma.group.create({
          data: { organization_id: orgAId, name: 'Kids A1 — Exploradores!' },
        });
        groupAId = groupA.id;

        const groupB = await prisma.group.create({
          data: { organization_id: orgAId, name: 'Grupo Paginación 25' },
        });
        groupBId = groupB.id;

        const groupOtherOrg = await prisma.group.create({
          data: { organization_id: orgBId, name: 'Grupo Ajeno Org B' },
        });
        groupOtherOrgId = groupOtherOrg.id;

        const makeStudent = async (
          name: string,
          joinedAt: Date,
          leftAt: Date | null = null,
          targetGroupId = groupAId,
          approvalStatus: ApprovalStatus = ApprovalStatus.approved,
        ) => {
          const user = await prisma.user.create({
            data: {
              organization_id: orgAId,
              name,
              email: `st-${randomUUID()}@test.local`,
              password_hash: 'hash',
              role: Role.student,
            },
          });
          const student = await prisma.student.create({
            data: {
              organization_id: orgAId,
              user_id: user.id,
              birth_date: new Date('2015-05-01T00:00:00Z'),
              age_segment: AgeSegment.kids,
              level: Level.A1,
              approval_status: approvalStatus,
            },
          });
          await prisma.groupMembership.create({
            data: {
              organization_id: orgAId,
              group_id: targetGroupId,
              student_id: student.id,
              joined_at: joinedAt,
              left_at: leftAt,
            },
          });
          return student.id;
        };

        studentActiveId = await makeStudent('Ana Activa', daysAgo(120), null);
        // Ingresa después de que venció la primera tarea (hace 2 días), solo solapa con tareas recientes/futuras
        studentLateJoinId = await makeStudent('Beto Reciente', daysAgo(1), null);
        // Salió hace 20 días -> solapa con tareas antiguas pero no con las recientes
        studentFormerId = await makeStudent('Carla Trasladada', daysAgo(100), daysAgo(20));
        studentFormulaNameId = await makeStudent('=SUM(A1:A2)', daysAgo(120), null);
        // Pending approval -> nunca aparece
        await makeStudent('Pendiente No Aprobado', daysAgo(100), null, groupAId, ApprovalStatus.pending_approval);

        const makeAssignment = async (
          title: string,
          type: ActivityType,
          opensAt: Date,
          dueAt: Date,
          cancelledAt: Date | null = null,
          targetGroupId = groupAId,
        ) => {
          const activity = await prisma.activity.create({
            data: {
              organization_id: orgAId,
              title,
              type,
              level: Level.A1,
              status: ActivityStatus.published,
              created_by: teacherAId,
              expected_duration_seconds: 120,
              min_plausible_seconds: 10,
            },
          });
          const assignment = await prisma.assignment.create({
            data: {
              organization_id: orgAId,
              activity_id: activity.id,
              group_id: targetGroupId,
              opens_at: opensAt,
              due_at: dueAt,
              cancelled_at: cancelledAt,
            },
          });
          return assignment.id;
        };

        // Ventana y estados variados para groupA
        asgGradedOpenId = await makeAssignment(
          '+cmd|calc Activity',
          ActivityType.fill_blank,
          daysAgo(40),
          daysAgo(30),
        );
        asgRetryPendingId = await makeAssignment(
          'Speaking Reintento',
          ActivityType.speaking,
          daysAgo(35),
          daysAgo(25),
        );
        asgInProgressValidId = await makeAssignment(
          'Examen En Curso',
          ActivityType.exam,
          daysAgo(5),
          daysAhead(2),
        );
        asgInProgressExpiredId = await makeAssignment(
          'Open Expirada 24h',
          ActivityType.open_question,
          daysAgo(15),
          daysAgo(10),
        );
        asgAbandonedId = await makeAssignment(
          'Abandonada Explícita',
          ActivityType.fill_blank,
          daysAgo(50),
          daysAgo(45),
        );
        asgNotStartedOpenId = await makeAssignment(
          'Abierta Sin Iniciar',
          ActivityType.fill_blank,
          daysAgo(2),
          daysAhead(5),
        );
        asgMissingOverdueId = await makeAssignment(
          'Vencida Sin Entrega',
          ActivityType.exam,
          daysAgo(60),
          daysAgo(55),
        );
        asgCancelledId = await makeAssignment(
          'Tarea Cancelada',
          ActivityType.fill_blank,
          daysAgo(42),
          daysAgo(38),
          daysAgo(39),
        );
        // Microjuego nunca debe salir en la sábana
        asgGameId = await makeAssignment(
          'Microjuego Oculto',
          ActivityType.game,
          daysAgo(10),
          daysAhead(5),
        );

        // Asignación antigua fuera de ventana 90d
        await makeAssignment(
          'Tarea Muy Vieja 130d',
          ActivityType.fill_blank,
          daysAgo(150),
          daysAgo(130),
        );

        // Intentos para Ana Activa
        const attGraded = await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgGradedOpenId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: new Prisma.Decimal('4.5'),
            flags: ['offline_sync'],
            started_at: daysAgo(35),
            finished_at: daysAgo(35),
            graded_at: daysAgo(34),
          },
        });
        attemptGradedId = attGraded.id;

        // Reintento: Intento 1 graded (3.0 -> < passingScore 3.5), Intento 2 pending_review
        const attRetry1 = await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgRetryPendingId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: new Prisma.Decimal('3.0'),
            started_at: daysAgo(30),
            finished_at: daysAgo(30),
            graded_at: daysAgo(29),
          },
        });
        const attRetry2 = await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgRetryPendingId,
            student_id: studentActiveId,
            attempt_number: 2,
            status: AttemptStatus.pending_review,
            previous_attempt_id: attRetry1.id,
            started_at: daysAgo(28),
            finished_at: daysAgo(27),
          },
        });
        attemptPendingRetryId = attRetry2.id;

        // in_progress dentro de plazo (due_at en el futuro)
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgInProgressValidId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.in_progress,
            started_at: daysAgo(1),
          },
        });

        // in_progress vencida > 24h después de due_at -> clasifica como abandoned
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgInProgressExpiredId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.in_progress,
            started_at: daysAgo(12),
          },
        });

        // abandoned explícito
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgAbandonedId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.abandoned,
            started_at: daysAgo(48),
          },
        });

        // Cancelada con intento calificado -> se muestra como cancelled con score, pero NO suma al promedio
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgCancelledId,
            student_id: studentActiveId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: new Prisma.Decimal('1.0'),
            started_at: daysAgo(41),
            finished_at: daysAgo(41),
            graded_at: daysAgo(40),
          },
        });

        // Intento para estudiante =SUM(A1:A2) con nota 3.2 (< 3.5 -> passed: false)
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgGradedOpenId,
            student_id: studentFormulaNameId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: new Prisma.Decimal('3.2'),
            started_at: daysAgo(35),
            finished_at: daysAgo(35),
            graded_at: daysAgo(34),
          },
        });

        // Intento para Carla Trasladada en tarea donde sí tuvo solape (asgGradedOpenId: 40d..30d, left_at: 20d)
        await prisma.attempt.create({
          data: {
            organization_id: orgAId,
            assignment_id: asgGradedOpenId,
            student_id: studentFormerId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: new Prisma.Decimal('5.0'),
            started_at: daysAgo(35),
            finished_at: daysAgo(35),
            graded_at: daysAgo(34),
          },
        });

        // Grupo B con 25 asignaciones para validar paginación horizontal de 20
        await makeStudent('Alumno Paginación', daysAgo(60), null, groupBId);
        for (let i = 0; i < 25; i++) {
          await makeAssignment(
            `Tarea Pag ${String(i + 1).padStart(2, '0')}`,
            ActivityType.fill_blank,
            daysAgo(50 - i),
            daysAgo(49 - i),
            null,
            groupBId,
          );
        }
      });
    }, 30_000);

    afterAll(async () => {
      rateLimiter.onModuleDestroy();
      for (const orgId of orgIdsToClean) {
        await cleanupOrganization(orgId);
      }
      await prisma.$disconnect();
    }, 30_000);

    it('SPEC-17 RF-2: aplica ventana 90d, excluye game, pagina 20 columnas y marca not_applicable sin solape', async () => {
      expect(
        hasMembershipOverlap(
          [{ joined_at: daysAgo(10), left_at: daysAgo(5) }],
          daysAgo(5),
          daysAgo(1),
        ),
      ).toBe(false);

      const page1 = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupAId, {}),
      );

      expect(page1.window.all).toBe(false);
      expect(page1.passingScore).toBe(passingScoreOrgA);
      // 7 asignaciones activas no-game dentro de 90 días (excluye cancelada, game y la de 130d)
      expect(page1.assignments.some((a) => a.assignmentId === asgGameId)).toBe(false);
      expect(page1.assignments.some((a) => a.assignmentId === asgCancelledId)).toBe(false);
      expect(page1.pagination.totalAssignments).toBe(7);

      // Beto Reciente entró hace 1 día: no tuvo solape con tarea cerrada hace 30 días
      const beto = page1.students.find((s) => s.studentId === studentLateJoinId);
      expect(beto?.cells[asgGradedOpenId]?.status).toBe('not_applicable');
      expect(beto?.cells[asgMissingOverdueId]?.status).toBe('not_applicable');
      expect(beto?.cells[asgInProgressValidId]?.status).toBe('not_started_open');
      expect(beto?.obligatedCount).toBe(2);

      // Paginación horizontal de 20 columnas en groupB (25 asignaciones)
      const gBPage1 = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupBId, {}),
      );
      expect(gBPage1.assignments).toHaveLength(20);
      expect(gBPage1.pagination).toEqual({
        columnOffset: 0,
        columnLimit: 20,
        totalAssignments: 25,
      });

      const gBPage2 = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupBId, { columnOffset: 20 }),
      );
      expect(gBPage2.assignments).toHaveLength(5);
    });

    it('SPEC-17 RF-3: clasifica los 8 estados de celda, reintentos, offline_sync, trasladados y canceladas', async () => {
      const defaultRes = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupAId, {}),
      );
      expect(defaultRes.students.some((s) => s.studentId === studentFormerId)).toBe(false);

      const ana = defaultRes.students.find((s) => s.studentId === studentActiveId)!;
      expect(ana.cells[asgGradedOpenId]).toMatchObject({
        status: 'graded',
        attemptId: attemptGradedId,
        score: 4.5,
        passed: true,
        flags: ['offline_sync'],
      });
      expect(ana.cells[asgRetryPendingId]).toMatchObject({
        status: 'pending_review',
        attemptId: attemptPendingRetryId,
        attemptNumber: 2,
        previousGradedScore: 3.0,
      });
      expect(ana.cells[asgInProgressValidId]?.status).toBe('in_progress');
      expect(ana.cells[asgInProgressExpiredId]?.status).toBe('abandoned');
      expect(ana.cells[asgAbandonedId]?.status).toBe('abandoned');
      expect(ana.cells[asgNotStartedOpenId]?.status).toBe('not_started_open');
      expect(ana.cells[asgMissingOverdueId]?.status).toBe('missing_overdue');

      const formulaStudent = defaultRes.students.find((s) => s.studentId === studentFormulaNameId)!;
      expect(formulaStudent.cells[asgGradedOpenId]).toMatchObject({
        status: 'graded',
        score: 3.2,
        passed: false, // 3.2 < 3.5 passingScore organizacional
      });

      const fullRes = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupAId, {
          includeFormerMembers: true,
          includeCancelled: true,
          all: true,
        }),
      );
      expect(fullRes.students.some((s) => s.studentId === studentFormerId && !s.isCurrentMember)).toBe(true);
      const anaFull = fullRes.students.find((s) => s.studentId === studentActiveId)!;
      expect(anaFull.cells[asgCancelledId]).toMatchObject({
        status: 'cancelled',
        score: 1.0,
      });
    });

    it('SPEC-17 RF-4: calcula promedios y tasas excluyendo not_applicable, canceladas y microjuegos', async () => {
      const fullRes = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.getGroupGradebook(orgAId, groupAId, {
          includeFormerMembers: true,
          includeCancelled: true,
        }),
      );

      // Ana tiene 2 intentos graded válidos en tareas no canceladas (4.5 y 3.0) -> promedio (4.5+3.0)/2 = 3.8 (excluye cancelada 1.0)
      const ana = fullRes.students.find((s) => s.studentId === studentActiveId)!;
      expect(ana.averageScore).toBe(3.8);
      expect(ana.obligatedCount).toBe(7);
      // Entregas (graded o pending_review): 2 de 7 = 28.6%
      expect(ana.completionRatePercent).toBe(28.6);

      const cancelledCol = fullRes.assignments.find((a) => a.assignmentId === asgCancelledId)!;
      expect(cancelledCol.obligatedStudentCount).toBe(0);
      expect(cancelledCol.averageScore).toBeNull();
      expect(cancelledCol.completionRatePercent).toBeNull();

      // Columna asgGradedOpenId: obligados Ana (4.5), Formula (3.2), Carla (5.0); Beto es not_applicable
      const col1 = fullRes.assignments.find((a) => a.assignmentId === asgGradedOpenId)!;
      expect(col1.obligatedStudentCount).toBe(3);
      expect(col1.submittedCount).toBe(3);
      expect(col1.completionRatePercent).toBe(100);
      expect(col1.averageScore).toBe(4.2); // (4.5 + 3.2 + 5.0) / 3 = 4.23 -> 4.2
    });

    it('SPEC-17 RF-5: exporta CSV con BOM UTF-8, excel_es y csv_standard, anti CSV Injection y 422 por límite', async () => {
      const excelExport = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.exportGroupGradebookCsv(orgAId, groupAId, { format: 'excel_es' }),
      );
      expect(excelExport.content.startsWith('\uFEFF')).toBe(true);
      expect(excelExport.filename).toMatch(/^calificaciones-kids-a1-exploradores-\d{4}-\d{2}-\d{2}\.csv$/);
      expect(excelExport.content).toContain("'+cmd|calc Activity");
      expect(excelExport.content).toContain("'=SUM(A1:A2)");
      expect(excelExport.content).toContain(';4,5;');
      expect(excelExport.content).toContain('Promedio del grupo');

      const stdExport = await TenantContext.run({ organizationId: orgAId }, () =>
        gradebookService.exportGroupGradebookCsv(orgAId, groupAId, { format: 'csv_standard' }),
      );
      expect(stdExport.content.startsWith('\uFEFF')).toBe(true);
      expect(stdExport.content).toContain(',4.5,');

      // Prueba de límite > 200 asignaciones -> 422 GRADEBOOK_EXPORT_LIMIT_EXCEEDED
      const hugeOrg = await createOrgWithFlags('spec17-limit', 3.0);
      let hugeGroupId = '';
      await TenantContext.runBypass(async () => {
        const teacher = await prisma.user.create({
          data: {
            organization_id: hugeOrg.id,
            name: 'Prof. Límite',
            email: `teacher-lim-${randomUUID()}@test.local`,
            password_hash: 'hash',
            role: Role.teacher,
          },
        });
        const grp = await prisma.group.create({
          data: { organization_id: hugeOrg.id, name: 'Grupo Límite' },
        });
        hugeGroupId = grp.id;
        const act = await prisma.activity.create({
          data: {
            organization_id: hugeOrg.id,
            title: 'Act Límite',
            type: ActivityType.fill_blank,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacher.id,
          },
        });
        await prisma.assignment.createMany({
          data: Array.from({ length: 201 }, (_, i) => ({
            organization_id: hugeOrg.id,
            activity_id: act.id,
            group_id: grp.id,
            opens_at: daysAgo(60),
            due_at: new Date(daysAgo(50).getTime() + i * 60_000),
          })),
        });
      });

      await expect(
        TenantContext.run({ organizationId: hugeOrg.id }, () =>
          gradebookService.exportGroupGradebookCsv(hugeOrg.id, hugeGroupId, { format: 'excel_es' }),
        ),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('SPEC-17 RF-6: RBAC 403 student, anti-IDOR 404 otro tenant, 400 fechas invertidas y 429 rate limit export', async () => {
      const studentUser: AuthenticatedUser = {
        id: 'st-user',
        sessionId: 'sess-st',
        organizationId: orgAId,
        email: 'st@test.local',
        role: Role.student,
        studentId: studentActiveId,
      };
      const ctx = new ExecutionContextHost(
        [{ user: studentUser }],
        StatsController,
        statsController.getGroupGradebook,
      );
      expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);

      // Grupo de Org B solicitado por Org A -> 404 GROUP_NOT_FOUND
      await expect(
        TenantContext.run({ organizationId: orgAId }, () =>
          gradebookService.getGroupGradebook(orgAId, groupOtherOrgId, {}),
        ),
      ).rejects.toThrow(NotFoundException);

      // Fechas invertidas -> 400 VALIDATION_ERROR
      await expect(
        TenantContext.run({ organizationId: orgAId }, () =>
          gradebookService.getGroupGradebook(orgAId, groupAId, {
            from: '2026-12-20T00:00:00.000Z',
            to: '2026-12-01T00:00:00.000Z',
          }),
        ),
      ).rejects.toThrow(BadRequestException);

      // columnLimit fuera de 1..50 -> 400 VALIDATION_ERROR
      await expect(
        TenantContext.run({ organizationId: orgAId }, () =>
          gradebookService.getGroupGradebook(orgAId, groupAId, { columnLimit: 51 }),
        ),
      ).rejects.toThrow(BadRequestException);

      // Headers y 429 tras 20 exportaciones en el minuto
      const teacherUser: AuthenticatedUser = {
        id: `rate-user-${randomUUID()}`,
        sessionId: 'sess-t',
        organizationId: orgBId,
        email: 't@test.local',
        role: Role.teacher,
      };
      const headers = new Map<string, string>();
      const fakeRes = {
        setHeader: (k: string, v: string) => {
          headers.set(k, v);
        },
      } as unknown as Response;

      await TenantContext.run({ organizationId: orgBId }, () =>
        statsController.exportGroupGradebook(teacherUser, groupOtherOrgId, {}, fakeRes),
      );
      expect(headers.get('Cache-Control')).toBe('no-store, no-cache, must-revalidate');
      expect(headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
      expect(headers.get('Content-Disposition')).toMatch(/^attachment; filename="calificaciones-/);
      expect(teacherBId).toBeTruthy();

      for (let i = 1; i < 20; i++) {
        await TenantContext.run({ organizationId: orgBId }, () =>
          statsController.exportGroupGradebook(teacherUser, groupOtherOrgId, {}, fakeRes),
        );
      }
      await expect(
        TenantContext.run({ organizationId: orgBId }, () =>
          statsController.exportGroupGradebook(teacherUser, groupOtherOrgId, {}, fakeRes),
        ),
      ).rejects.toMatchObject({ status: 429 });
    });

    it('SPEC-17 RF-10: gradebook con 100 alumnos x 50 asignaciones en PostgreSQL 18 responde p95 < 500 ms', async () => {
      const perfOrg = await createOrgWithFlags('spec17-perf', 3.0);
      let perfGroupId = '';

      await TenantContext.runBypass(async () => {
        const teacher = await prisma.user.create({
          data: {
            organization_id: perfOrg.id,
            name: 'Prof. Rendimiento',
            email: `teacher-perf-${randomUUID()}@test.local`,
            password_hash: 'hash',
            role: Role.teacher,
          },
        });
        const grp = await prisma.group.create({
          data: { organization_id: perfOrg.id, name: 'Grupo Volumen 100x50' },
        });
        perfGroupId = grp.id;

        const studentIds: string[] = [];
        const userRows = Array.from({ length: 100 }, (_, i) => ({
          id: randomUUID(),
          organization_id: perfOrg.id,
          name: `Estudiante Perf ${String(i + 1).padStart(3, '0')}`,
          email: `perf-${i}-${randomUUID()}@test.local`,
          password_hash: 'hash',
          role: Role.student,
        }));
        await prisma.user.createMany({ data: userRows });

        const studentRows = userRows.map((u) => {
          const id = randomUUID();
          studentIds.push(id);
          return {
            id,
            organization_id: perfOrg.id,
            user_id: u.id,
            birth_date: new Date('2015-01-01T00:00:00Z'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          };
        });
        await prisma.student.createMany({ data: studentRows });
        await prisma.groupMembership.createMany({
          data: studentIds.map((sid) => ({
            organization_id: perfOrg.id,
            group_id: grp.id,
            student_id: sid,
            joined_at: daysAgo(120),
          })),
        });

        const actRows = Array.from({ length: 50 }, (_, i) => ({
          id: randomUUID(),
          organization_id: perfOrg.id,
          title: `Actividad Volumen ${i + 1}`,
          type: i % 2 === 0 ? ActivityType.fill_blank : ActivityType.exam,
          level: Level.A1,
          status: ActivityStatus.published,
          created_by: teacher.id,
        }));
        await prisma.activity.createMany({ data: actRows });

        const asgRows = actRows.map((act, i) => ({
          id: randomUUID(),
          organization_id: perfOrg.id,
          activity_id: act.id,
          group_id: grp.id,
          opens_at: daysAgo(80 - (i % 40)),
          due_at: daysAgo(40 - (i % 40)),
        }));
        await prisma.assignment.createMany({ data: asgRows });

        const attemptRows: Prisma.AttemptCreateManyInput[] = [];
        for (let s = 0; s < studentIds.length; s++) {
          for (let a = 0; a < asgRows.length; a++) {
            if ((s + a) % 2 === 0) {
              attemptRows.push({
                organization_id: perfOrg.id,
                assignment_id: asgRows[a]!.id,
                student_id: studentIds[s]!,
                attempt_number: 1,
                status: AttemptStatus.graded,
                score: new Prisma.Decimal(((s + a) % 5 === 0 ? 2.5 : 4.2).toFixed(1)),
                started_at: daysAgo(30),
                finished_at: daysAgo(29),
                graded_at: daysAgo(29),
              });
            }
          }
        }
        await prisma.attempt.createMany({ data: attemptRows });
      });

      // Warm-up + 10 mediciones
      await TenantContext.run({ organizationId: perfOrg.id }, () =>
        gradebookService.getGroupGradebook(perfOrg.id, perfGroupId, {}),
      );

      const durationsMs: number[] = [];
      for (let run = 0; run < 10; run++) {
        const t0 = performance.now();
        const res = await TenantContext.run({ organizationId: perfOrg.id }, () =>
          gradebookService.getGroupGradebook(perfOrg.id, perfGroupId, {}),
        );
        durationsMs.push(performance.now() - t0);
        expect(res.students).toHaveLength(100);
        expect(res.assignments).toHaveLength(20);
        expect(res.pagination.totalAssignments).toBe(50);
      }

      durationsMs.sort((a, b) => a - b);
      const p95 = durationsMs[Math.min(durationsMs.length - 1, Math.ceil(durationsMs.length * 0.95) - 1)]!;
      expect(p95).toBeLessThan(500);
    }, 60_000);
  },
);
