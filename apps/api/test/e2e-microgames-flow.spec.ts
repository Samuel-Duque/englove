import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  ActivityStatus,
  ActivityType,
  AttemptStatus,
  GameMechanic,
  Level,
  Role,
  AgeSegment,
  GameConfig,
  GameAnswerKey,
} from '@upward-english/shared';
import { AttemptsService } from '../src/attempts/attempts.service';
import { ActivitiesService } from '../src/activities/activities.service';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MediaService } from '../src/media/media.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, HttpException } from '@nestjs/common';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { isPostgresAvailable } from './postgres-test-helper';

describe.skipIf(!isPostgresAvailable)('SPEC-06: Flujo integral de microjuegos en PostgreSQL real con Docker (ENG-080 a ENG-087)', () => {
  let prisma: PrismaService;
  let activitiesService: ActivitiesService;
  let assignmentsService: AssignmentsService;
  let attemptsService: AttemptsService;

  const orgId = 'e2e66666-1111-4111-8111-111111111111';
  const teacherId = 'e2e66666-2222-4222-8222-222222222222';
  const studentUserId = 'e2e66666-3333-4333-8333-333333333333';
  const studentId = 'e2e66666-4444-4444-8444-444444444444';
  const groupId = 'e2e66666-5555-4555-8555-555555555555';
  const leftAppleId = '11111111-1111-4111-8111-111111111101';
  const leftDogId = '11111111-1111-4111-8111-111111111102';
  const rightManzanaId = '22222222-2222-4222-8222-222222222201';
  const rightPerroId = '22222222-2222-4222-8222-222222222202';

  let activityId = '';
  let attempt1Id = '';
  let attempt1Token = '';
  let attempt2Id = '';

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();

      const configService = new ConfigService({
        JWT_SECRET: 'e2e-microgames-flow-test-jwt-secret-min-32-chars-long!',
      });
      const jwtService = new JwtService({
        secret: 'e2e-microgames-flow-test-jwt-secret-min-32-chars-long!',
      });
      const scoringService = new ScoringService();
      const gamificationService = new GamificationService(prisma);
      const mediaService = new MediaService(prisma, configService);
      const featureFlagsService = new FeatureFlagsService(prisma);

      activitiesService = new ActivitiesService(prisma);
      assignmentsService = new AssignmentsService(prisma);
      attemptsService = new AttemptsService(
        prisma,
        configService,
        jwtService,
        scoringService,
        gamificationService,
        mediaService,
        featureFlagsService,
      );

      // Clean prior fixtures in reverse dependency order
      await prisma.badgeAward.deleteMany({ where: { organization_id: orgId } });
      await prisma.badgeRule.deleteMany({ where: { organization_id: orgId } });
      await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
      await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
      await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
      await prisma.gameDetail.deleteMany({ where: { organization_id: orgId } });
      await prisma.activity.deleteMany({ where: { organization_id: orgId } });
      await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
      await prisma.group.deleteMany({ where: { organization_id: orgId } });
      await prisma.student.deleteMany({ where: { organization_id: orgId } });
      await prisma.user.deleteMany({ where: { organization_id: orgId } });
      await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
      await prisma.scheduledJobRun.deleteMany({ where: { organization_id: orgId } });
      await prisma.organization.deleteMany({ where: { id: orgId } });

      // Seed organization
      await prisma.organization.create({
        data: {
          id: orgId,
          name: 'Academia E2E Microjuegos SPEC-06',
          slug: 'e2e-microjuegos-spec06',
        },
      });

      // Feature flags canonical: games = false, extra_content = true
      await prisma.featureFlag.create({
        data: {
          organization_id: orgId,
          key: 'games',
          enabled: false,
          config: {
            passing_score: 3.5,
            retention_days: 90,
            pending_upload_ttl_days: 7,
            ungraded_reminder_days: 3,
          },
        },
      });

      await prisma.featureFlag.create({
        data: {
          organization_id: orgId,
          key: 'extra_content',
          enabled: true,
          config: {},
        },
      });

      // Seed teacher user
      await prisma.user.create({
        data: {
          id: teacherId,
          organization_id: orgId,
          email: 'teacher-microgames@upwardenglish.test',
          name: 'Teacher Microjuegos',
          password_hash: 'mock-hash-pass',
          role: Role.teacher,
        },
      });

      // Seed student user and student record
      await prisma.user.create({
        data: {
          id: studentUserId,
          organization_id: orgId,
          email: 'student-microgames@upwardenglish.test',
          name: 'Student Microjuegos',
          password_hash: 'mock-hash-pass',
          role: Role.student,
        },
      });

      await prisma.student.create({
        data: {
          id: studentId,
          organization_id: orgId,
          user_id: studentUserId,
          birth_date: new Date('2016-05-15'),
          age_segment: AgeSegment.kids,
          approval_status: 'approved',
          can_switch_interface: false,
          guardian_name: 'Parent E2E',
          guardian_contact: '+573000000000',
        },
      });

      // Seed group and active membership
      await prisma.group.create({
        data: {
          id: groupId,
          organization_id: orgId,
          name: 'Kids Group 101',
        },
      });

      await prisma.groupMembership.create({
        data: {
          organization_id: orgId,
          group_id: groupId,
          student_id: studentId,
          joined_at: new Date(),
        },
      });

      // Seed badge rule for first activity completed
      await prisma.badgeRule.create({
        data: {
          organization_id: orgId,
          key: 'first_activity',
          name: 'Primera misión',
          description: 'Completaste tu primer microjuego con éxito',
          icon: 'rocket',
          rule: { type: 'event_count', event: 'attempt_completed', threshold: 1 },
          active: true,
        },
      });
  });

  afterAll(async () => {
    if (prisma) {
      try {
        await prisma.badgeAward.deleteMany({ where: { organization_id: orgId } });
        await prisma.badgeRule.deleteMany({ where: { organization_id: orgId } });
        await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
        await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
        await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
        await prisma.gameDetail.deleteMany({ where: { organization_id: orgId } });
        await prisma.activity.deleteMany({ where: { organization_id: orgId } });
        await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
        await prisma.group.deleteMany({ where: { organization_id: orgId } });
        await prisma.student.deleteMany({ where: { organization_id: orgId } });
        await prisma.user.deleteMany({ where: { organization_id: orgId } });
        await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
        await prisma.organization.deleteMany({ where: { id: orgId } });
      } catch {}
      await prisma.$disconnect();
    }
  });

  it('Paso 1: Docente crea y publica actividad de tipo game (mechanic = match) en PostgreSQL', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: teacherId, role: Role.teacher },
      async () => {
        const gameConfig: GameConfig = {
          mechanic: GameMechanic.match,
          instructions: 'Une cada palabra con su traducción',
          settings: {
            left: [
              { id: leftAppleId, text: 'Apple' },
              { id: leftDogId, text: 'Dog' },
            ],
            right: [
              { id: rightManzanaId, text: 'Manzana' },
              { id: rightPerroId, text: 'Perro' },
            ],
          },
        };

        const gameAnswerKey: GameAnswerKey = {
          solution: {
            pairs: {
              [leftAppleId]: rightManzanaId,
              [leftDogId]: rightPerroId,
            },
          },
        };

        const created = await activitiesService.createActivity(orgId, teacherId, {
          title: 'Match Animals & Fruits',
          type: ActivityType.game,
          level: Level.A1,
          expectedDurationSeconds: 120,
          minPlausibleSeconds: 15,
          config: gameConfig,
          answerKey: gameAnswerKey,
        });

        activityId = created.id;
        expect(created.type).toBe(ActivityType.game);
        expect(created.status).toBe(ActivityStatus.draft);

        // Verify GameDetail persistence in PostgreSQL
        const detailInDb = await prisma!.gameDetail.findFirst({
          where: { organization_id: orgId, activity_id: activityId },
        });
        expect(detailInDb).toBeDefined();
        expect(detailInDb?.mechanic).toBe(GameMechanic.match);

        // Publish activity
        const published = await activitiesService.publishActivity(orgId, activityId);
        expect(published.status).toBe(ActivityStatus.published);
      },
    );
  });

  it('Paso 2: Docente intenta asignar microjuego y es rechazado con 422 (Decisión 130, ENG-150)', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: teacherId, role: Role.teacher },
      async () => {
        const now = new Date();
        const opensAt = new Date(now.getTime() - 60000); // opened 1 min ago
        const dueAt = new Date(now.getTime() + 7 * 24 * 3600000); // due in 7 days

        await expect(
          assignmentsService.createAssignments(orgId, {
            activityId,
            groupIds: [groupId],
            opensAt: opensAt.toISOString(),
            dueAt: dueAt.toISOString(),
          }),
        ).rejects.toThrow(HttpException);
      },
    );
  });

  it('Paso 3: Feature Flag gating (RF-11) — startGameAttempt falla con 409 si flags.games es false', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        await expect(
          attemptsService.startGameAttempt(orgId, studentId, activityId),
        ).rejects.toThrow(ConflictException);
      },
    );
  });

  it('Paso 4: Habilitar feature flag games y listar microjuegos autónomos para alumno (Decisión 130)', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        await prisma!.featureFlag.update({
          where: {
            organization_id_key: {
              organization_id: orgId,
              key: 'games',
            },
          },
          data: { enabled: true },
        });

        const gamesList = await attemptsService.listStudentGames(orgId, studentId);
        expect(gamesList.items.length).toBeGreaterThanOrEqual(1);
        const game = gamesList.items.find((g) => g.id === activityId);
        expect(game).toBeDefined();
        expect(game?.mechanic).toBe(GameMechanic.match);
        expect(game?.attemptsCount).toBe(0);
        expect(game?.status).toBe('not_started');
      },
    );
  });

  it('Paso 5: Alumno inicia Intento #1 (RF-1, RF-7, Decisión 130) — crea Attempt en PostgreSQL con attempt_number = 1 y entrega GamePublicConfig', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        const runtime = await attemptsService.startGameAttempt(orgId, studentId, activityId);

        attempt1Id = runtime.attempt.id;
        attempt1Token = runtime.attemptToken!;

        expect(runtime.attempt.attemptNumber).toBe(1);
        expect(runtime.attempt.status).toBe(AttemptStatus.in_progress);
        expect(runtime.activity.type).toBe(ActivityType.game);

        const publicCfg = runtime.activity.config as { mechanic?: string; answerKey?: unknown };
        expect(publicCfg.mechanic).toBe(GameMechanic.match);
        expect(publicCfg.answerKey).toBeDefined();

        // Verify row in real PostgreSQL
        const attemptInDb = await prisma!.attempt.findFirst({
          where: { id: attempt1Id, organization_id: orgId },
        });
        expect(attemptInDb).toBeDefined();
        expect(attemptInDb?.attempt_number).toBe(1);
        expect(attemptInDb?.assignment_id).toBeNull();
        expect(attemptInDb?.activity_id).toBe(activityId);
        expect(attemptInDb?.previous_attempt_id).toBeNull();
        expect(attemptInDb?.status).toBe(AttemptStatus.in_progress);
      },
    );
  });

  it('Paso 6: Transmisión de eventos de emparejamiento con idempotencia y reemplazo exacto (RF-8)', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        // Event 1: student matches apple -> manzana, dog -> perro
        const evRes1 = await attemptsService.submitEvents(orgId, studentId, attempt1Id, attempt1Token, {
          events: [
            {
              clientEventId: 'evt-match-001',
              itemId: 'pairs',
              answer: {
                [leftAppleId]: rightManzanaId,
                [leftDogId]: rightPerroId,
              },
            },
          ],
        });
        expect(evRes1.acceptedEventIds).toContain('evt-match-001');

        // Event 2: duplicate clientEventId is ignored idempotently
        const evRes2 = await attemptsService.submitEvents(orgId, studentId, attempt1Id, attempt1Token, {
          events: [
            {
              clientEventId: 'evt-match-001',
              itemId: 'pairs',
              answer: { [leftAppleId]: 'wrong' },
            },
          ],
        });
        expect(evRes2.acceptedEventIds).toContain('evt-match-001');

        // Verify in PostgreSQL that answers reflects evt-match-001
        const attemptAfterEv = await prisma!.attempt.findFirst({
          where: { id: attempt1Id, organization_id: orgId },
        });
        const payload = attemptAfterEv?.payload as { answers?: { pairs?: Record<string, string> } };
        expect(payload.answers?.pairs?.[leftAppleId]).toBe(rightManzanaId);
        expect(payload.answers?.pairs?.[leftDogId]).toBe(rightPerroId);
      },
    );
  });

  it('Paso 7: Completar Intento #1 (RF-7) — calificación determinista 5.0 en servidor, insignias y finished_at en PostgreSQL', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        // Ensure started_at was at least 20s ago so min_plausible_seconds (15s) is satisfied
        await prisma!.attempt.update({
          where: { id: attempt1Id },
          data: {
            started_at: new Date(Date.now() - 25000),
          },
        });

        const completion = await attemptsService.completeAttempt(orgId, studentId, attempt1Id, attempt1Token, {});

        expect(completion.attempt.status).toBe(AttemptStatus.graded);
        expect(completion.attempt.score).toBeNull();
        expect(completion.attempt.stars).toBe(3);
        expect(completion.attempt.motivationMessage).toBeDefined();
        expect(completion.attempt.flags).toEqual([]);
        expect(completion.newBadges.some((b) => b.key === 'first_activity')).toBe(true);

        // Verify in real PostgreSQL database
        const gradedInDb = await prisma!.attempt.findFirst({
          where: { id: attempt1Id, organization_id: orgId },
        });
        expect(gradedInDb?.status).toBe(AttemptStatus.graded);
        expect(Number(gradedInDb?.score)).toBe(5.0);
        expect(gradedInDb?.finished_at).toBeDefined();
        expect(gradedInDb?.graded_at).toBeDefined();
      },
    );
  });

  it('Paso 8: Decisión 104 y 130 — Jugar de nuevo como microjuego autónomo crea un Attempt individual (attempt_number = 2) sin sobrescribir el 1', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        const runtime2 = await attemptsService.startGameAttempt(orgId, studentId, activityId);

        attempt2Id = runtime2.attempt.id;
        expect(runtime2.attempt.attemptNumber).toBe(2);
        expect(attempt2Id).not.toBe(attempt1Id);

        // Verify DB state: Attempt 1 is still graded 5.0, and Attempt 2 is a separate row
        const att1InDb = await prisma!.attempt.findFirst({
          where: { id: attempt1Id, organization_id: orgId },
        });
        expect(att1InDb?.status).toBe(AttemptStatus.graded);
        expect(Number(att1InDb?.score)).toBe(5.0);

        const att2InDb = await prisma!.attempt.findFirst({
          where: { id: attempt2Id, organization_id: orgId },
        });
        expect(att2InDb?.attempt_number).toBe(2);
        expect(att2InDb?.previous_attempt_id).toBe(attempt1Id);
        expect(att2InDb?.status).toBe(AttemptStatus.in_progress);

        // T4.1 / SPEC-11 §5.1: Iniciar otro intento mientras attempt 2 está in_progress elimina el intento in_progress previo sin lanzar 409
        const runtime3 = await attemptsService.startGameAttempt(orgId, studentId, activityId);
        expect(runtime3.attempt.id).toBeDefined();
        expect(runtime3.attempt.id).not.toBe(attempt2Id);
        attempt2Id = runtime3.attempt.id;
      },
    );
  });

  // guardrails-ignore G-C06: prueba de flag de negocio implausible_duration segun SPEC-05 RF-10 y SPEC-06 RF-8
  it('Paso 9: RF-8 — Intento completado en < min_plausible_seconds recibe flag implausible_duration conservando puntaje en PostgreSQL', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        // started_at set to 4 seconds ago (< 15s min_plausible_seconds)
        await prisma!.attempt.update({
          where: { id: attempt2Id },
          data: {
            started_at: new Date(Date.now() - 4000),
          },
        });

        const token2 = (await attemptsService.getAttempt(orgId, studentId, attempt2Id)).attemptToken!;

        await attemptsService.submitEvents(orgId, studentId, attempt2Id, token2, {
          events: [
            {
              clientEventId: 'evt-match-002',
              itemId: 'pairs',
              answer: {
                [leftAppleId]: rightManzanaId,
                [leftDogId]: rightPerroId,
              },
            },
          ],
        });

        const completion2 = await attemptsService.completeAttempt(orgId, studentId, attempt2Id, token2, {});

        expect(completion2.attempt.score).toBeNull();
        expect(completion2.attempt.stars).toBe(3);
        // guardrails-ignore G-C06: prueba de flag de negocio implausible_duration segun SPEC-05 RF-10 y SPEC-06 RF-8
        expect(completion2.attempt.flags).toContain('implausible_duration');

        // Verify flag in PostgreSQL
        const att2InDb = await prisma!.attempt.findFirst({
          where: { id: attempt2Id, organization_id: orgId },
        });
        expect(att2InDb?.status).toBe(AttemptStatus.graded);
        expect(Number(att2InDb?.score)).toBe(5.0);
        // guardrails-ignore G-C06: prueba de flag de negocio implausible_duration segun SPEC-05 RF-10 y SPEC-06 RF-8
        expect(att2InDb?.flags).toContain('implausible_duration');
      },
    );
  });

  it('Paso 10: RF-11 — Consultar listStudentGames tras completar partidas devuelve estrellas y estado histórico correcto (Decisión 130)', async () => {
    return TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        const gamesList = await attemptsService.listStudentGames(orgId, studentId);
        const game = gamesList.items.find((g) => g.id === activityId);
        expect(game).toBeDefined();
        expect(game?.attemptsCount).toBe(2);
        expect(game?.bestStars).toBe(3);
        expect(game?.bestScore).toBeNull();
        expect(game?.bestMaxScore).toBeNull();
        expect(game?.status).toBe('completed');
      },
    );
  });

  it('Paso 11: Regresión — order_words multi-oración acepta evento sentenceTokenIds y califica 5.0 / 3 estrellas en PostgreSQL', async () => {
    const s1Id = '11111111-1111-4111-8111-111111111201';
    const s2Id = '11111111-1111-4111-8111-111111111202';
    const t1 = '22222222-2222-4222-8222-222222222211';
    const t2 = '22222222-2222-4222-8222-222222222212';
    const t3 = '22222222-2222-4222-8222-222222222213';
    const t4 = '22222222-2222-4222-8222-222222222214';

    let multiActivityId = '';
    await TenantContext.run(
      { organizationId: orgId, userId: teacherId, role: Role.teacher },
      async () => {
        const created = await activitiesService.createActivity(orgId, teacherId, {
          title: 'Order Words Multi Sentence E2E',
          type: ActivityType.game,
          level: Level.A1,
          expectedDurationSeconds: 120,
          minPlausibleSeconds: 15,
          config: {
            mechanic: GameMechanic.order_words,
            instructions: 'Ordena cada oración correctamente',
            settings: {
              sentences: [
                {
                  id: s1Id,
                  tokens: [
                    { id: t1, text: 'Dogs' },
                    { id: t2, text: 'run' },
                  ],
                },
                {
                  id: s2Id,
                  tokens: [
                    { id: t3, text: 'Cats' },
                    { id: t4, text: 'sleep' },
                  ],
                },
              ],
            },
          },
          answerKey: {
            solution: {
              sentences: {
                [s1Id]: [t1, t2],
                [s2Id]: [t3, t4],
              },
            },
          },
        });
        multiActivityId = created.id;
        await activitiesService.publishActivity(orgId, multiActivityId);
      },
    );

    await TenantContext.run(
      { organizationId: orgId, userId: studentUserId, role: Role.student, studentId },
      async () => {
        const runtime = await attemptsService.startGameAttempt(orgId, studentId, multiActivityId);
        const multiAttemptId = runtime.attempt.id;
        const multiToken = runtime.attemptToken!;

        const evRes = await attemptsService.submitEvents(orgId, studentId, multiAttemptId, multiToken, {
          events: [
            {
              clientEventId: '33333333-3333-4333-8333-333333333301',
              itemId: 'sentenceTokenIds',
              answer: {
                [s1Id]: [t1, t2],
                [s2Id]: [t3, t4],
              },
            },
          ],
        });
        expect(evRes.acceptedEventIds).toContain('33333333-3333-4333-8333-333333333301');

        const afterEvent = await prisma!.attempt.findFirst({
          where: { id: multiAttemptId, organization_id: orgId },
        });
        const evPayload = afterEvent?.payload as {
          answers?: { sentenceTokenIds?: Record<string, string[]> };
        };
        expect(evPayload.answers?.sentenceTokenIds?.[s1Id]).toEqual([t1, t2]);
        expect(evPayload.answers?.sentenceTokenIds?.[s2Id]).toEqual([t3, t4]);

        await prisma!.attempt.update({
          where: { id: multiAttemptId },
          data: { started_at: new Date(Date.now() - 25000) },
        });

        const completion = await attemptsService.completeAttempt(
          orgId,
          studentId,
          multiAttemptId,
          multiToken,
          {},
        );
        expect(completion.attempt.stars).toBe(3);
        expect(completion.attempt.flags).toEqual([]);

        const gradedInDb = await prisma!.attempt.findFirst({
          where: { id: multiAttemptId, organization_id: orgId },
        });
        expect(Number(gradedInDb?.score)).toBe(5.0);
      },
    );
  });
});
