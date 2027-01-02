import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  GameMechanic,
  Level,
  Role,
  UNIT_MAX_ACTIVE_PER_LEVEL,
  UNIT_MAX_ACTIVE_PER_ORG,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { UnitsService } from '../src/units/units.service';
import { UnitsController } from '../src/units/units.controller';
import { ActivitiesService } from '../src/activities/activities.service';
import { ActivityQueryDto } from '../src/activities/dto/activities.dto';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { AssignmentQueryDto } from '../src/assignments/dto/assignments.dto';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GradebookService } from '../src/stats/gradebook.service';
import { StatsGradebookQueryDto } from '../src/stats/dto/stats-query.dto';
import { StudentAssignmentsQueryService } from '../src/attempts/student-assignments-query.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { TenantContext } from '../src/common/tenant/tenant.context';
import type { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';

const MS_DAY = 24 * 60 * 60 * 1000;

function validFillBlankPayload() {
  const itemId = randomUUID();
  const blankId = randomUUID();
  const opt1 = randomUUID();
  const opt2 = randomUUID();
  return {
    config: {
      instructions: 'Completa la oración.',
      items: [
        {
          id: itemId,
          prompt: `She {{${blankId}}} to school.`,
          blanks: [
            {
              id: blankId,
              options: [
                { id: opt1, text: 'goes' },
                { id: opt2, text: 'go' },
              ],
            },
          ],
        },
      ],
    },
    answerKey: {
      items: {
        [itemId]: {
          [blankId]: opt1,
        },
      },
    },
  };
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return sorted[idx] ?? 0;
}

describe.skipIf(!isPostgresAvailable)(
  'SPEC-18 (ENG-236): Unidades curriculares en PostgreSQL 18 real',
  () => {
    let prisma: PrismaService;
    let unitsService: UnitsService;
    let unitsController: UnitsController;
    let activitiesService: ActivitiesService;
    let assignmentsService: AssignmentsService;
    let gradebookService: GradebookService;
    let studentQueryService: StudentAssignmentsQueryService;
    let rolesGuard: RolesGuard;

    const orgIdsToClean: string[] = [];

    let orgAId: string;
    let orgBId: string;
    let teacherAId: string;
    let teacherBId: string;
    let groupAId: string;
    let studentAId: string;

    const now = new Date();
    const daysAgo = (d: number) => new Date(now.getTime() - d * MS_DAY);
    const daysAhead = (d: number) => new Date(now.getTime() + d * MS_DAY);

    async function createOrgWithDefaults(slugPrefix: string) {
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
              passing_score: 3.0,
              retention_days: 30,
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
        ],
      });

      const teacher = await prisma.user.create({
        data: {
          organization_id: org.id,
          name: `Teacher ${slugPrefix}`,
          email: `teacher-${slugPrefix}-${randomUUID().slice(0, 8)}@example.test`,
          password_hash: 'hash-not-used',
          role: Role.teacher,
        },
      });

      return { org, teacher };
    }

    async function createStudentInGroup(orgId: string, groupId: string, joinedAt: Date) {
      const user = await prisma.user.create({
        data: {
          organization_id: orgId,
          name: `Student ${randomUUID().slice(0, 6)}`,
          email: `student-${randomUUID().slice(0, 8)}@example.test`,
          password_hash: 'hash-not-used',
          role: Role.student,
        },
      });
      const student = await prisma.student.create({
        data: {
          organization_id: orgId,
          user_id: user.id,
          birth_date: new Date('2015-06-01'),
          age_segment: AgeSegment.kids,
          level: Level.A1,
          approval_status: ApprovalStatus.approved,
        },
      });
      await prisma.groupMembership.create({
        data: {
          organization_id: orgId,
          group_id: groupId,
          student_id: student.id,
          joined_at: joinedAt,
          left_at: null,
        },
      });
      return { user, student };
    }

    beforeAll(async () => {
      prisma = new PrismaService();
      await prisma.$connect();
      const flags = new FeatureFlagsService(prisma);
      const scoring = new ScoringService();
      const gamification = new GamificationService(prisma);

      unitsService = new UnitsService(prisma);
      unitsController = new UnitsController(unitsService);
      activitiesService = new ActivitiesService(prisma);
      assignmentsService = new AssignmentsService(prisma);
      gradebookService = new GradebookService(prisma, flags);
      studentQueryService = new StudentAssignmentsQueryService(
        prisma,
        scoring,
        gamification,
        flags,
      );
      rolesGuard = new RolesGuard(new Reflector());

      await TenantContext.runBypass(async () => {
        const a = await createOrgWithDefaults('spec18-a');
        orgAId = a.org.id;
        teacherAId = a.teacher.id;

        const b = await createOrgWithDefaults('spec18-b');
        orgBId = b.org.id;
        teacherBId = b.teacher.id;

        const groupA = await prisma.group.create({
          data: {
            organization_id: orgAId,
            name: 'Grupo A1 SPEC-18',
          },
        });
        groupAId = groupA.id;

        const st = await createStudentInGroup(orgAId, groupAId, daysAgo(40));
        studentAId = st.student.id;
      });
    });

    afterAll(async () => {
      await TenantContext.runBypass(async () => {
        for (const orgId of orgIdsToClean) {
          await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
          await prisma.review.deleteMany({ where: { organization_id: orgId } });
          await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
          await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
          await prisma.fillBlankDetail.deleteMany({ where: { organization_id: orgId } });
          await prisma.gameDetail.deleteMany({ where: { organization_id: orgId } });
          await prisma.activity.deleteMany({ where: { organization_id: orgId } });
          await prisma.unit.deleteMany({ where: { organization_id: orgId } });
          await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
          await prisma.group.deleteMany({ where: { organization_id: orgId } });
          await prisma.student.deleteMany({ where: { organization_id: orgId } });
          await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
          await prisma.scheduledJobRun.deleteMany({ where: { organization_id: orgId } });
          await prisma.user.deleteMany({ where: { organization_id: orgId } });
          await prisma.organization.deleteMany({ where: { id: orgId } });
        }
      });
      await prisma.$disconnect();
    });

    it('SPEC-18 RF-3: UnitsModule crea, lista por nivel en orden position ASC con activitiesCount, edita título/descripción y rechaza >30 por nivel o >100 por org con 409 UNIT_LIMIT_REACHED', async () => {
      await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
        const u1 = await unitsService.create(orgAId, teacherAId, {
          level: Level.A1,
          title: '  Unit 1: Greetings  ',
          description: '  Basic hellos  ',
        });
        const u2 = await unitsService.create(orgAId, teacherAId, {
          level: Level.A1,
          title: 'Unit 2: Family',
        });

        expect(u1.title).toBe('Unit 1: Greetings');
        expect(u1.description).toBe('Basic hellos');
        expect(u1.position).toBe(0);
        expect(u1.activitiesCount).toBe(0);
        expect(u2.position).toBe(1);

        const listed = await unitsService.list(orgAId, { level: Level.A1 });
        expect(listed.items.map((u) => u.id)).toEqual([u1.id, u2.id]);

        const updated = await unitsService.update(orgAId, u1.id, {
          title: 'Unit 1: Greetings & Names',
          description: null,
        });
        expect(updated.title).toBe('Unit 1: Greetings & Names');
        expect(updated.description).toBeNull();
        expect(updated.level).toBe(Level.A1);

        // Probar tope de 30 por nivel en A2
        for (let i = 0; i < UNIT_MAX_ACTIVE_PER_LEVEL; i++) {
          await unitsService.create(orgAId, teacherAId, {
            level: Level.A2,
            title: `A2 Unit ${i + 1}`,
          });
        }
        await expect(
          unitsService.create(orgAId, teacherAId, {
            level: Level.A2,
            title: 'A2 Unit 31',
          }),
        ).rejects.toMatchObject({
          response: { code: 'UNIT_LIMIT_REACHED' },
        });
        await expect(
          unitsService.create(orgAId, teacherAId, {
            level: Level.A2,
            title: 'A2 Unit 31b',
          }),
        ).rejects.toBeInstanceOf(ConflictException);

        // Limpiar A2 y probar tope global 100 por organización en un tenant dedicado
        await prisma.unit.deleteMany({ where: { organization_id: orgAId, level: Level.A2 } });
      });

      let orgLimitId = '';
      let teacherLimitId = '';
      await TenantContext.runBypass(async () => {
        const res = await createOrgWithDefaults('spec18-limit');
        orgLimitId = res.org.id;
        teacherLimitId = res.teacher.id;
      });
      await TenantContext.run(
        { organizationId: orgLimitId, userId: teacherLimitId, role: Role.teacher },
        async () => {
          const rows = [];
          const levels = [Level.A1, Level.A2, Level.B1, Level.B2];
          for (let i = 0; i < UNIT_MAX_ACTIVE_PER_ORG; i++) {
            rows.push({
              organization_id: orgLimitId,
              level: levels[Math.floor(i / 25)]!,
              title: `Org Unit ${i + 1}`,
              position: i % 25,
              created_by: teacherLimitId,
            });
          }
          await prisma.unit.createMany({ data: rows });

          await expect(
            unitsService.create(orgLimitId, teacherLimitId, {
              level: Level.A1,
              title: 'Unit 101',
            }),
          ).rejects.toMatchObject({
            response: { code: 'UNIT_LIMIT_REACHED' },
          });
        },
      );
    });

    it('SPEC-18 RF-4: PUT /units/reorder reordena atómicamente bajo concurrencia por nivel, archive conserva actividades vinculadas, restore valida topes y DELETE rechaza con 409 UNIT_HAS_ACTIVITIES', async () => {
      await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
        const b1a = await unitsService.create(orgAId, teacherAId, {
          level: Level.B1,
          title: 'B1 Unit A',
        });
        const b1b = await unitsService.create(orgAId, teacherAId, {
          level: Level.B1,
          title: 'B1 Unit B',
        });
        const b1c = await unitsService.create(orgAId, teacherAId, {
          level: Level.B1,
          title: 'B1 Unit C',
        });

        // Duplicados -> 400
        await expect(
          unitsService.reorder(orgAId, { level: Level.B1, unitIds: [b1a.id, b1a.id, b1c.id] }),
        ).rejects.toBeInstanceOf(BadRequestException);

        // Incompleta -> 400
        await expect(
          unitsService.reorder(orgAId, { level: Level.B1, unitIds: [b1a.id, b1b.id] }),
        ).rejects.toBeInstanceOf(BadRequestException);

        // Concurrencia de reordenamiento por nivel
        const [r1, r2] = await Promise.all([
          unitsService.reorder(orgAId, { level: Level.B1, unitIds: [b1c.id, b1b.id, b1a.id] }),
          unitsService.reorder(orgAId, { level: Level.B1, unitIds: [b1b.id, b1c.id, b1a.id] }),
        ]);
        expect(r1.items.map((u) => u.position)).toEqual([0, 1, 2]);
        expect(r2.items.map((u) => u.position)).toEqual([0, 1, 2]);

        const finalListed = await unitsService.list(orgAId, { level: Level.B1 });
        expect(finalListed.items.map((u) => u.position)).toEqual([0, 1, 2]);

        // Vincular actividad y comprobar archive/delete/restore
        const fb = validFillBlankPayload();
        const act = await activitiesService.createActivity(orgAId, teacherAId, {
          title: 'B1 Linked Act',
          type: ActivityType.fill_blank,
          level: Level.B1,
          unitId: b1a.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });

        await expect(unitsService.delete(orgAId, b1a.id)).rejects.toMatchObject({
          response: { code: 'UNIT_HAS_ACTIVITIES' },
        });

        const archived = await unitsService.archive(orgAId, b1a.id);
        expect(archived.archivedAt).not.toBeNull();
        // Idempotente
        const archivedAgain = await unitsService.archive(orgAId, b1a.id);
        expect(archivedAgain.archivedAt).toBe(archived.archivedAt);

        // La actividad conserva su unit_id
        const actReloaded = await activitiesService.getActivity(orgAId, act.id);
        expect(actReloaded.unit?.id).toBe(b1a.id);

        // Archivar actividad no habilita borrar la unidad
        await activitiesService.archiveActivity(orgAId, act.id);
        await expect(unitsService.delete(orgAId, b1a.id)).rejects.toMatchObject({
          response: { code: 'UNIT_HAS_ACTIVITIES' },
        });

        // Restaurar una activa -> 409 UNIT_NOT_ARCHIVED
        await expect(unitsService.restore(orgAId, b1b.id)).rejects.toMatchObject({
          response: { code: 'UNIT_NOT_ARCHIVED' },
        });

        // Restaurar archivada la pone al final del nivel
        const restored = await unitsService.restore(orgAId, b1a.id);
        expect(restored.archivedAt).toBeNull();
        expect(restored.position).toBe(2);

        // Eliminar unidad vacía -> ok
        const empty = await unitsService.create(orgAId, teacherAId, {
          level: Level.B1,
          title: 'B1 Empty',
        });
        await unitsService.delete(orgAId, empty.id);
        const afterDelete = await unitsService.list(orgAId, { level: Level.B1, includeArchived: true });
        expect(afterDelete.items.some((u) => u.id === empty.id)).toBe(false);
      });
    });

    it('SPEC-18 RF-5: ActivitiesService rechaza 422 UNIT_LEVEL_MISMATCH y 422 UNIT_ARCHIVED, hereda unit_id activo al duplicar y filtra por unitId/none en activities, assignments y gradebook', async () => {
      await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
        const unitA1 = await unitsService.create(orgAId, teacherAId, {
          level: Level.A1,
          title: 'A1 Filter Unit',
        });
        const unitB2 = await unitsService.create(orgAId, teacherAId, {
          level: Level.B2,
          title: 'B2 Other Level',
        });
        const unitArch = await unitsService.create(orgAId, teacherAId, {
          level: Level.A1,
          title: 'A1 Archived Unit',
        });

        const fb = validFillBlankPayload();

        // Nivel distinto -> 422 UNIT_LEVEL_MISMATCH
        await expect(
          activitiesService.createActivity(orgAId, teacherAId, {
            title: 'Mismatch Act',
            type: ActivityType.fill_blank,
            level: Level.A1,
            unitId: unitB2.id,
            config: fb.config,
            answerKey: fb.answerKey,
          }),
        ).rejects.toMatchObject({
          response: { code: 'UNIT_LEVEL_MISMATCH' },
        });

        // Crear con unidad válida antes de archivarla
        const actInArch = await activitiesService.createActivity(orgAId, teacherAId, {
          title: 'Act In Archived Unit',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: unitArch.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        await unitsService.archive(orgAId, unitArch.id);

        // Asignar unidad archivada a nueva actividad -> 422 UNIT_ARCHIVED
        await expect(
          activitiesService.createActivity(orgAId, teacherAId, {
            title: 'New In Archived',
            type: ActivityType.fill_blank,
            level: Level.A1,
            unitId: unitArch.id,
            config: fb.config,
            answerKey: fb.answerKey,
          }),
        ).rejects.toMatchObject({
          response: { code: 'UNIT_ARCHIVED' },
        });

        // Editar título conservando unidad archivada previa -> permitido
        const editedKeep = await activitiesService.updateActivity(orgAId, actInArch.id, {
          title: 'Act In Archived Unit Updated',
        });
        expect(editedKeep.unit?.id).toBe(unitArch.id);

        // Cambiar level sin limpiar unitId -> 422 UNIT_LEVEL_MISMATCH
        await expect(
          activitiesService.updateActivity(orgAId, actInArch.id, {
            level: Level.A2,
          }),
        ).rejects.toBeInstanceOf(UnprocessableEntityException);

        // Duplicar con unidad archivada -> copia sin unidad
        const dupFromArch = await activitiesService.duplicateActivity(orgAId, teacherAId, actInArch.id);
        expect(dupFromArch.unit).toBeNull();

        // Restaurar actividad archivada vinculada a unidad archivada -> ok
        await activitiesService.publishActivity(orgAId, actInArch.id);
        await activitiesService.archiveActivity(orgAId, actInArch.id);
        const restoredAct = await activitiesService.restoreActivity(orgAId, actInArch.id);
        expect(restoredAct.status).toBe(ActivityStatus.published);
        expect(restoredAct.unit?.id).toBe(unitArch.id);

        // Actividad con unidad activa -> duplicado hereda unit_id
        const actActive = await activitiesService.createActivity(orgAId, teacherAId, {
          title: 'Act Active Unit',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: unitA1.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        const dupActive = await activitiesService.duplicateActivity(orgAId, teacherAId, actActive.id);
        expect(dupActive.unit?.id).toBe(unitA1.id);

        await activitiesService.publishActivity(orgAId, actActive.id);
        await activitiesService.publishActivity(orgAId, dupFromArch.id);

        // Validar DTO unitId inválido -> error de validación
        const badQuery = plainToInstance(ActivityQueryDto, { unitId: 'invalid-value' });
        const badErrors = await validate(badQuery);
        expect(badErrors.length).toBeGreaterThan(0);

        const badAsgQuery = plainToInstance(AssignmentQueryDto, { unitId: 'invalid-value' });
        expect((await validate(badAsgQuery)).length).toBeGreaterThan(0);

        const badGbQuery = plainToInstance(StatsGradebookQueryDto, { unitId: 'invalid-value' });
        expect((await validate(badGbQuery)).length).toBeGreaterThan(0);

        // Filtro /activities?unitId= y unitId=none
        const byUnit = await activitiesService.listActivities(orgAId, { unitId: unitA1.id });
        expect(byUnit.items.every((a) => a.unit?.id === unitA1.id)).toBe(true);
        const byNone = await activitiesService.listActivities(orgAId, { unitId: 'none' });
        expect(byNone.items.some((a) => a.id === dupFromArch.id)).toBe(true);
        expect(byNone.items.every((a) => a.unit === null)).toBe(true);

        // Asignar ambas y filtrar /assignments y /gradebook (+ export)
        const opensAt = daysAgo(5).toISOString();
        const dueAt = daysAhead(5).toISOString();
        await assignmentsService.createAssignments(orgAId, {
          activityId: actActive.id,
          groupIds: [groupAId],
          opensAt,
          dueAt,
        });
        await assignmentsService.createAssignments(orgAId, {
          activityId: dupFromArch.id,
          groupIds: [groupAId],
          opensAt,
          dueAt,
        });

        const asgByUnit = await assignmentsService.listAssignments(orgAId, {
          groupId: groupAId,
          unitId: unitA1.id,
        });
        expect(asgByUnit.items.length).toBe(1);
        expect(asgByUnit.items[0]?.activity.unit?.id).toBe(unitA1.id);

        const asgNone = await assignmentsService.listAssignments(orgAId, {
          groupId: groupAId,
          unitId: 'none',
        });
        expect(asgNone.items.length).toBe(1);
        expect(asgNone.items[0]?.activity.unit).toBeNull();

        const gbUnit = await gradebookService.getGroupGradebook(orgAId, groupAId, {
          all: true,
          unitId: unitA1.id,
        });
        expect(gbUnit.assignments.length).toBe(1);
        expect(gbUnit.assignments[0]?.unit?.id).toBe(unitA1.id);

        const csvNone = await gradebookService.exportGroupGradebookCsv(orgAId, groupAId, {
          all: true,
          unitId: 'none',
          format: 'excel_es',
        });
        expect(csvNone.content).toContain(dupFromArch.title);
        expect(csvNone.content).not.toContain(actActive.title);
      });
    });

    it('SPEC-18 RF-6: GET /me/assignments calcula unitProgress[] exacto con solape de GroupMembership incluyendo entregas completadas y GET /me/games expone unit sin restringir juegos 24/7', async () => {
      let orgPId = '';
      let teacherPId = '';
      let groupPId = '';
      let studentPId = '';

      await TenantContext.runBypass(async () => {
        const res = await createOrgWithDefaults('spec18-prog');
        orgPId = res.org.id;
        teacherPId = res.teacher.id;
        const grp = await prisma.group.create({
          data: { organization_id: orgPId, name: 'Grupo Prog' },
        });
        groupPId = grp.id;
        // Alumno se unió hace 10 días (no solapa con tarea cerrada hace 15 días)
        const st = await createStudentInGroup(orgPId, groupPId, daysAgo(10));
        studentPId = st.student.id;
      });

      await TenantContext.run({ organizationId: orgPId, userId: teacherPId, role: Role.teacher }, async () => {
        const fb = validFillBlankPayload();
        // Caso 1: ninguna tarea con unidad -> unitProgress debe ser []
        const actNoUnit = await activitiesService.createActivity(orgPId, teacherPId, {
          title: 'Sin Unidad Inicial',
          type: ActivityType.fill_blank,
          level: Level.A1,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        await activitiesService.publishActivity(orgPId, actNoUnit.id);
        await assignmentsService.createAssignments(orgPId, {
          activityId: actNoUnit.id,
          groupIds: [groupPId],
          opensAt: daysAgo(5).toISOString(),
          dueAt: daysAhead(5).toISOString(),
        });

        const emptyProg = await studentQueryService.listStudentAssignments(orgPId, studentPId, {
          scope: 'available',
        });
        expect(emptyProg.unitProgress).toEqual([]);

        // Crear unidades y verificar orden activas -> archivada -> null
        const u1 = await unitsService.create(orgPId, teacherPId, {
          level: Level.A1,
          title: 'Unit 1 Active',
        });
        const uArch = await unitsService.create(orgPId, teacherPId, {
          level: Level.A1,
          title: 'Unit Archived With Task',
        });

        const act1 = await activitiesService.createActivity(orgPId, teacherPId, {
          title: 'U1 Graded',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: u1.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        const act2 = await activitiesService.createActivity(orgPId, teacherPId, {
          title: 'U1 Pending',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: u1.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        const actOldNoOverlap = await activitiesService.createActivity(orgPId, teacherPId, {
          title: 'U1 Closed Before Join',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: u1.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });
        const actArch = await activitiesService.createActivity(orgPId, teacherPId, {
          title: 'Arch Task',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unitId: uArch.id,
          config: fb.config,
          answerKey: fb.answerKey,
        });

        for (const a of [act1, act2, actOldNoOverlap, actArch]) {
          await activitiesService.publishActivity(orgPId, a.id);
        }

        const asg1 = await assignmentsService.createAssignments(orgPId, {
          activityId: act1.id,
          groupIds: [groupPId],
          opensAt: daysAgo(5).toISOString(),
          dueAt: daysAhead(5).toISOString(),
        });
        await assignmentsService.createAssignments(orgPId, {
          activityId: act2.id,
          groupIds: [groupPId],
          opensAt: daysAgo(4).toISOString(),
          dueAt: daysAhead(4).toISOString(),
        });
        await assignmentsService.createAssignments(orgPId, {
          activityId: actOldNoOverlap.id,
          groupIds: [groupPId],
          opensAt: daysAgo(25).toISOString(),
          dueAt: daysAgo(15).toISOString(),
        });
        await assignmentsService.createAssignments(orgPId, {
          activityId: actArch.id,
          groupIds: [groupPId],
          opensAt: daysAgo(3).toISOString(),
          dueAt: daysAhead(3).toISOString(),
        });

        await unitsService.archive(orgPId, uArch.id);

        // Registrar intento graded en act1
        await prisma.attempt.create({
          data: {
            organization_id: orgPId,
            assignment_id: asg1.items[0]!.id,
            student_id: studentPId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 4.5,
            graded_at: now,
            finished_at: now,
          },
        });

        const prog = await studentQueryService.listStudentAssignments(orgPId, studentPId, {
          scope: 'available',
        });
        expect(prog.unitProgress.map((p) => p.unit?.id ?? 'none')).toEqual([
          u1.id,
          uArch.id,
          'none',
        ]);
        const u1Entry = prog.unitProgress[0]!;
        expect(u1Entry.totalCount).toBe(2); // excluye actOldNoOverlap
        expect(u1Entry.completedCount).toBe(1);
        expect(u1Entry.pendingCount).toBe(1);

        // Microjuegos: activo expone unit, archivada expone null, ambos visibles 24/7
        const gameActActive = await prisma.activity.create({
          data: {
            organization_id: orgPId,
            unit_id: u1.id,
            type: ActivityType.game,
            level: Level.A1,
            title: 'Game Active Unit',
            status: ActivityStatus.published,
            created_by: teacherPId,
            game_detail: {
              create: {
                organization_id: orgPId,
                mechanic: GameMechanic.memory,
                config: {},
                answer_key: {},
              },
            },
          },
        });
        const gameActArchived = await prisma.activity.create({
          data: {
            organization_id: orgPId,
            unit_id: uArch.id,
            type: ActivityType.game,
            level: Level.B2,
            title: 'Game Archived Unit',
            status: ActivityStatus.published,
            created_by: teacherPId,
            game_detail: {
              create: {
                organization_id: orgPId,
                mechanic: GameMechanic.match,
                config: {},
                answer_key: {},
              },
            },
          },
        });

        const gamesRes = await studentQueryService.listStudentGames(orgPId, studentPId);
        const foundActive = gamesRes.items.find((g) => g.id === gameActActive.id);
        const foundArch = gamesRes.items.find((g) => g.id === gameActArchived.id);
        expect(foundActive?.unit?.id).toBe(u1.id);
        expect(foundArch).toBeDefined();
        expect(foundArch?.unit).toBeNull();
      });
    });

    it('SPEC-18 RF-7: student recibe 403 en /units y teacher de otro tenant recibe 404 UNIT_NOT_FOUND en gestión, reorder y vinculación de actividad', async () => {
      // Student 403 en RolesGuard sobre UnitsController
      const studentUser: AuthenticatedUser = {
        id: randomUUID(),
        email: 'student@test.local',
        role: Role.student,
        organizationId: orgAId,
        studentId: studentAId,
        sessionId: randomUUID(),
      };
      const req = { user: studentUser };
      const ctx = new ExecutionContextHost(
        [req],
        UnitsController,
        unitsController.listUnits,
      );
      expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);

      // Crear unidad en orgA
      let unitInAId = '';
      await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
        const u = await unitsService.create(orgAId, teacherAId, {
          level: Level.A1,
          title: 'Secret Org A Unit',
        });
        unitInAId = u.id;
      });

      // Teacher B recibe 404 UNIT_NOT_FOUND en todo intento cross-tenant
      await TenantContext.run({ organizationId: orgBId, userId: teacherBId, role: Role.teacher }, async () => {
        await expect(
          unitsService.update(orgBId, unitInAId, { title: 'Hijack' }),
        ).rejects.toThrow(NotFoundException);
        await expect(unitsService.archive(orgBId, unitInAId)).rejects.toThrow(NotFoundException);
        await expect(unitsService.restore(orgBId, unitInAId)).rejects.toThrow(NotFoundException);
        await expect(unitsService.delete(orgBId, unitInAId)).rejects.toThrow(NotFoundException);
        await expect(
          unitsService.reorder(orgBId, { level: Level.A1, unitIds: [unitInAId] }),
        ).rejects.toThrow(NotFoundException);

        const fb = validFillBlankPayload();
        await expect(
          activitiesService.createActivity(orgBId, teacherBId, {
            title: 'Cross Tenant Link',
            type: ActivityType.fill_blank,
            level: Level.A1,
            unitId: unitInAId,
            config: fb.config,
            answerKey: fb.answerKey,
          }),
        ).rejects.toThrow(NotFoundException);
      });
    });

    it('SPEC-18 RF-10 (rendimiento): /me/assignments y /units responden con p95 < 500 ms bajo volumen', async () => {
      await TenantContext.run({ organizationId: orgAId, userId: teacherAId, role: Role.teacher }, async () => {
        const unitSamples: number[] = [];
        const assignmentSamples: number[] = [];

        for (let i = 0; i < 8; i++) {
          const t0 = performance.now();
          await unitsService.list(orgAId, { includeArchived: true });
          unitSamples.push(performance.now() - t0);

          const t1 = performance.now();
          await studentQueryService.listStudentAssignments(orgAId, studentAId, {
            scope: 'available',
          });
          assignmentSamples.push(performance.now() - t1);
        }

        expect(p95(unitSamples)).toBeLessThan(500);
        expect(p95(assignmentSamples)).toBeLessThan(500);
      });
    });
  },
);
