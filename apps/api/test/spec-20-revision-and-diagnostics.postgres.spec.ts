import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  FEEDBACK_SNIPPET_MAX_PER_ORG,
  FeedbackSnippetCategory,
  Level,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { ReviewSnippetsService } from '../src/reviews/review-snippets.service';
import { ReviewSnippetsController } from '../src/reviews/review-snippets.controller';
import { ReviewsService } from '../src/reviews/reviews.service';
import { StudentFeedbackService } from '../src/reviews/student-feedback.service';
import { AssignmentsController } from '../src/assignments/assignments.controller';
import { AssignmentItemAnalysisService } from '../src/assignments/assignment-item-analysis.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MailService } from '../src/mail/mail.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { ROLES_KEY } from '../src/common/decorators/roles.decorator';

const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

describeIfPostgres('SPEC-20 (PostgreSQL 18 real): frases rápidas, rúbrica clicable y diagnóstico por ítem', () => {
  const prisma = new PrismaService();
  const snippetsService = new ReviewSnippetsService(prisma);
  const itemAnalysisService = new AssignmentItemAnalysisService(prisma);
  const studentFeedbackService = new StudentFeedbackService(prisma);
  const featureFlagsService = new FeatureFlagsService(prisma);
  const gamificationService = new GamificationService(prisma);
  const fakeMailService = {
    sendMail: async () => ({ id: 'mail-noop' }),
  } as unknown as MailService;
  const fakeConfigService = new ConfigService({
    WEB_BASE_URL: 'http://localhost:3000',
  });
  const reviewsService = new ReviewsService(
    prisma,
    featureFlagsService,
    gamificationService,
    fakeMailService,
    fakeConfigService,
    studentFeedbackService,
  );

  const orgAId = randomUUID();
  const orgBId = randomUUID();
  const teacherAUserId = randomUUID();
  const teacherBUserId = randomUUID();
  const groupAId = randomUUID();
  const groupBId = randomUUID();

  const critPronId = randomUUID();
  const critVocabId = randomUUID();
  const lvlPronHighId = randomUUID();
  const lvlPronMidId = randomUUID();
  const lvlVocabHighId = randomUUID();
  const lvlVocabLowId = randomUUID();

  const sampleRubric = {
    criteria: [
      {
        id: critPronId,
        title: 'Pronunciación',
        levels: [
          { id: lvlPronHighId, label: 'Excelente', description: 'Muy clara', points: 5.0 },
          { id: lvlPronMidId, label: 'En proceso', description: 'Pausas leves', points: 3.0 },
        ],
      },
      {
        id: critVocabId,
        title: 'Vocabulario',
        levels: [
          { id: lvlVocabHighId, label: 'Amplio', description: 'Usa la unidad', points: 4.5 },
          { id: lvlVocabLowId, label: 'Básico', description: 'Repetitivo', points: 2.5 },
        ],
      },
    ],
  };

  let createdStudentUserIds: string[] = [];
  let createdStudentIds: string[] = [];
  let passwordHash = '';

  async function createStudent(orgId: string, groupId: string, label: string) {
    const userId = randomUUID();
    const studentId = randomUUID();
    const email = `spec20-${label}-${userId.slice(0, 8)}@test.local`;
    createdStudentUserIds.push(userId);
    createdStudentIds.push(studentId);
    await prisma.user.create({
      data: {
        id: userId,
        organization_id: orgId,
        name: `Alumno ${label}`,
        email,
        password_hash: passwordHash,
        role: Role.student,
      },
    });
    await prisma.student.create({
      data: {
        id: studentId,
        organization_id: orgId,
        user_id: userId,
        birth_date: new Date('2015-05-10'),
        age_segment: AgeSegment.kids,
        level: Level.A1,
        approval_status: ApprovalStatus.approved,
      },
    });
    await prisma.groupMembership.create({
      data: {
        organization_id: orgId,
        group_id: groupId,
        student_id: studentId,
      },
    });
    return { userId, studentId, name: `Alumno ${label}`, email };
  }

  beforeAll(async () => {
    passwordHash = await argon2.hash('TestPass123!', { type: argon2.argon2id });
    await TenantContext.runBypass(async () => {
      await prisma.organization.createMany({
        data: [
          { id: orgAId, name: 'Spec20 Org A', slug: `spec20-a-${orgAId.slice(0, 8)}` },
          { id: orgBId, name: 'Spec20 Org B', slug: `spec20-b-${orgBId.slice(0, 8)}` },
        ],
      });
      await prisma.user.createMany({
        data: [
          {
            id: teacherAUserId,
            organization_id: orgAId,
            name: 'Profesora A',
            email: `teacher-a-${teacherAUserId.slice(0, 8)}@test.local`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
          {
            id: teacherBUserId,
            organization_id: orgBId,
            name: 'Profesora B',
            email: `teacher-b-${teacherBUserId.slice(0, 8)}@test.local`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
        ],
      });
      await prisma.group.createMany({
        data: [
          { id: groupAId, organization_id: orgAId, name: 'Grupo A1-A' },
          { id: groupBId, organization_id: orgBId, name: 'Grupo A1-B' },
        ],
      });
    });
  });

  afterAll(async () => {
    await TenantContext.runBypass(async () => {
      const orgIds = [orgAId, orgBId];
      await prisma.feedbackSnippet.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.reviewAudioAsset.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.review.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.progressEvent.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.mediaAsset.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.attempt.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.assignment.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.fillBlankDetail.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.examDetail.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.openQuestionDetail.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.speakingDetail.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.activity.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.groupMembership.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.student.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.group.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.featureFlag.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.scheduledJobRun.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.user.deleteMany({ where: { organization_id: { in: orgIds } } });
      await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    });
    await prisma.$disconnect();
  });

  it('SPEC-20 RF-3: /review-snippets ejecuta CRUD, tope atómico de 50, reorder transaccional, aislamiento multi-tenant y RBAC teacher', async () => {
    const classRoles = Reflect.getMetadata(ROLES_KEY, ReviewSnippetsController) as Role[];
    expect(classRoles).toEqual([Role.teacher]);

    await TenantContext.run({ organizationId: orgAId }, async () => {
      // Rechaza HTML
      await expect(
        snippetsService.create(orgAId, teacherAUserId, {
          category: FeedbackSnippetCategory.encouragement,
          text: '<script>alert(1)</script>Hola',
        }),
      ).rejects.toThrow(BadRequestException);

      const first = await snippetsService.create(orgAId, teacherAUserId, {
        category: FeedbackSnippetCategory.encouragement,
        text: 'Frase inicial uno',
      });
      const second = await snippetsService.create(orgAId, teacherAUserId, {
        category: FeedbackSnippetCategory.pronunciation,
        text: 'Frase inicial dos',
      });

      const listBefore = await snippetsService.list(orgAId);
      expect(listBefore.total).toBe(2);
      expect(listBefore.items.map((i) => i.id)).toEqual([first.id, second.id]);

      // Permutación inválida
      await expect(
        snippetsService.reorder(orgAId, { orderedIds: [first.id] }),
      ).rejects.toThrow(BadRequestException);

      // Reorder válido
      const reordered = await snippetsService.reorder(orgAId, {
        orderedIds: [second.id, first.id],
      });
      expect(reordered.items.map((i) => i.id)).toEqual([second.id, first.id]);

      // Edición
      const updated = await snippetsService.update(orgAId, first.id, {
        category: FeedbackSnippetCategory.grammar,
        text: 'Frase uno editada',
      });
      expect(updated.category).toBe(FeedbackSnippetCategory.grammar);
      expect(updated.text).toBe('Frase uno editada');

      // Aislamiento multi-tenant desde org B
      await TenantContext.run({ organizationId: orgBId }, async () => {
        await expect(
          snippetsService.update(orgBId, first.id, { text: 'Hack' }),
        ).rejects.toThrow(NotFoundException);
        await expect(snippetsService.remove(orgBId, first.id)).rejects.toThrow(NotFoundException);
      });

      // Tope atómico de 50 frases
      const remaining = FEEDBACK_SNIPPET_MAX_PER_ORG - 2;
      await prisma.feedbackSnippet.createMany({
        data: Array.from({ length: remaining }, (_, idx) => ({
          organization_id: orgAId,
          category: FeedbackSnippetCategory.general,
          text: `Frase relleno ${idx + 1}`,
          position: idx + 2,
          created_by: teacherAUserId,
        })),
      });

      try {
        await snippetsService.create(orgAId, teacherAUserId, {
          category: FeedbackSnippetCategory.general,
          text: 'Frase 51 debe fallar',
        });
        expect.unreachable('Debió lanzar 409 FEEDBACK_SNIPPET_LIMIT_REACHED');
      } catch (err) {
        expect(err).toBeInstanceOf(ConflictException);
        expect(JSON.stringify((err as ConflictException).getResponse())).toContain(
          'FEEDBACK_SNIPPET_LIMIT_REACHED',
        );
      }

      // Eliminación
      await snippetsService.remove(orgAId, second.id);
      const afterDelete = await snippetsService.list(orgAId);
      expect(afterDelete.total).toBe(FEEDBACK_SNIPPET_MAX_PER_ORG - 1);
    });
  });

  it('SPEC-20 RF-4: filtro assignmentId, validación/persistencia de rubricSelections, inmutabilidad de score y rubricBreakdown condicional', async () => {
    const student = await TenantContext.run({ organizationId: orgAId }, () =>
      createStudent(orgAId, groupAId, 'rubric'),
    );
    const spkVisibleId = randomUUID();
    const spkHiddenId = randomUUID();
    const asgVisibleId = randomUUID();
    const asgHiddenId = randomUUID();
    const attVisibleId = randomUUID();
    const attHiddenId = randomUUID();
    const now = new Date();
    const dueAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    await TenantContext.run({ organizationId: orgAId }, async () => {
      await prisma.activity.createMany({
        data: [
          {
            id: spkVisibleId,
            organization_id: orgAId,
            title: 'Speaking Rubric Visible',
            type: ActivityType.speaking,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherAUserId,
          },
          {
            id: spkHiddenId,
            organization_id: orgAId,
            title: 'Speaking Rubric Hidden',
            type: ActivityType.speaking,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherAUserId,
          },
        ],
      });
      await prisma.speakingDetail.createMany({
        data: [
          {
            organization_id: orgAId,
            activity_id: spkVisibleId,
            prompt: 'Talk about your hobby.',
            structured_rubric: sampleRubric,
            show_rubric_to_student: true,
          },
          {
            organization_id: orgAId,
            activity_id: spkHiddenId,
            prompt: 'Talk about your pet.',
            structured_rubric: sampleRubric,
            show_rubric_to_student: false,
          },
        ],
      });
      await prisma.assignment.createMany({
        data: [
          {
            id: asgVisibleId,
            organization_id: orgAId,
            activity_id: spkVisibleId,
            group_id: groupAId,
            opens_at: now,
            due_at: dueAt,
          },
          {
            id: asgHiddenId,
            organization_id: orgAId,
            activity_id: spkHiddenId,
            group_id: groupAId,
            opens_at: now,
            due_at: dueAt,
          },
        ],
      });
      await prisma.attempt.createMany({
        data: [
          {
            id: attVisibleId,
            organization_id: orgAId,
            assignment_id: asgVisibleId,
            student_id: student.studentId,
            attempt_number: 1,
            status: AttemptStatus.pending_review,
            finished_at: now,
          },
          {
            id: attHiddenId,
            organization_id: orgAId,
            assignment_id: asgHiddenId,
            student_id: student.studentId,
            attempt_number: 1,
            status: AttemptStatus.pending_review,
            finished_at: now,
          },
        ],
      });

      // Filtro assignmentId
      const queueVisible = await reviewsService.getQueue(orgAId, {
        assignmentId: asgVisibleId,
        offset: 0,
        limit: 20,
      });
      expect(queueVisible.total).toBe(1);
      expect(queueVisible.items[0]?.attempt.attemptId).toBe(attVisibleId);

      // assignmentId de otro tenant no revela datos
      await TenantContext.run({ organizationId: orgBId }, async () => {
        const crossTenantQueue = await reviewsService.getQueue(orgBId, {
          assignmentId: asgVisibleId,
          offset: 0,
          limit: 20,
        });
        expect(crossTenantQueue.total).toBe(0);
        expect(crossTenantQueue.items).toEqual([]);
      });

      // Rechazo de rubricSelections inválidas (nivel inexistente)
      try {
        await reviewsService.submitReview(orgAId, teacherAUserId, attVisibleId, {
          score: 4.5,
          comment: 'Buen trabajo',
          rubricSelections: [{ criterionId: critPronId, levelId: randomUUID() }],
        });
        expect.unreachable('Debió lanzar 422 INVALID_RUBRIC_SELECTIONS');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(JSON.stringify((err as UnprocessableEntityException).getResponse())).toContain(
          'INVALID_RUBRIC_SELECTIONS',
        );
      }

      // Primera calificación con rubricSelections válidas
      const savedVisible = await reviewsService.submitReview(orgAId, teacherAUserId, attVisibleId, {
        score: 4.8,
        comment: 'Excelente pronunciación.',
        rubricSelections: [
          { criterionId: critPronId, levelId: lvlPronHighId },
          { criterionId: critVocabId, levelId: lvlVocabHighId },
        ],
      });
      expect(savedVisible.attempt.score).toBe(4.8);
      expect(savedVisible.structuredRubric?.criteria).toHaveLength(2);
      expect(savedVisible.review?.rubricSelections).toHaveLength(2);

      // Edición tras graded: intentar cambiar score -> 422 SCORE_NOT_EDITABLE
      try {
        await reviewsService.submitReview(orgAId, teacherAUserId, attVisibleId, {
          score: 2.0,
          comment: 'No debe cambiar la nota.',
          rubricSelections: [{ criterionId: critPronId, levelId: lvlPronMidId }],
        });
        expect.unreachable('Debió lanzar 422 SCORE_NOT_EDITABLE');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(JSON.stringify((err as UnprocessableEntityException).getResponse())).toContain(
          'SCORE_NOT_EDITABLE',
        );
      }

      // Edición descriptiva sin score: mantiene score 4.8 intacto y actualiza selección
      const updatedVisible = await reviewsService.submitReview(
        orgAId,
        teacherAUserId,
        attVisibleId,
        {
          comment: 'Ajuste de criterio descriptivo.',
          rubricSelections: [
            { criterionId: critPronId, levelId: lvlPronMidId },
            { criterionId: critVocabId, levelId: lvlVocabHighId },
          ],
        },
      );
      expect(updatedVisible.attempt.score).toBe(4.8);
      expect(updatedVisible.review?.rubricSelections?.[0]?.levelId).toBe(lvlPronMidId);

      // Calificar actividad con show_rubric_to_student = false
      await reviewsService.submitReview(orgAId, teacherAUserId, attHiddenId, {
        score: 4.0,
        comment: 'Bien hecho.',
        rubricSelections: [{ criterionId: critPronId, levelId: lvlPronHighId }],
      });

      // Comprobar StudentFeedbackService: visible vs oculto
      const fbVisible = await studentFeedbackService.getStudentAssignmentFeedback(
        orgAId,
        student.studentId,
        asgVisibleId,
      );
      expect(fbVisible.latestAttempt.rubricBreakdown).toHaveLength(2);
      expect(fbVisible.latestAttempt.rubricBreakdown?.[0]?.levelLabel).toBe('En proceso');

      const fbHidden = await studentFeedbackService.getStudentAssignmentFeedback(
        orgAId,
        student.studentId,
        asgHiddenId,
      );
      expect(fbHidden.latestAttempt.rubricBreakdown).toBeNull();
    });
  });

  it('SPEC-20 RF-5: item-analysis lee ambos formatos de answers, usa último intento graded, separa omisiones, ordena ASC, aísla tenants, omite PII y responde < 500 ms', async () => {
    const classRoles = Reflect.getMetadata(ROLES_KEY, AssignmentsController) as Role[];
    expect(classRoles).toEqual([Role.teacher]);

    const item1Id = randomUUID();
    const blank1Id = randomUUID();
    const opt1Correct = randomUUID();
    const opt1DistA = randomUUID();
    const opt1DistB = randomUUID();

    const item2Id = randomUUID();
    const blank2Id = randomUUID();
    const opt2Correct = randomUUID();
    const opt2DistA = randomUUID();

    const fbActivityId = randomUUID();
    const fbAssignmentId = randomUUID();
    const spkActivityId = randomUUID();
    const spkAssignmentId = randomUUID();
    const now = new Date();
    const dueAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const students = await TenantContext.run({ organizationId: orgAId }, async () => {
      const list = [];
      for (let i = 0; i < 40; i += 1) {
        list.push(await createStudent(orgAId, groupAId, `ia-${i}`));
      }
      return list;
    });

    await TenantContext.run({ organizationId: orgAId }, async () => {
      await prisma.activity.createMany({
        data: [
          {
            id: fbActivityId,
            organization_id: orgAId,
            title: 'Diagnostic Fill Blank',
            type: ActivityType.fill_blank,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherAUserId,
          },
          {
            id: spkActivityId,
            organization_id: orgAId,
            title: 'Unsupported Speaking',
            type: ActivityType.speaking,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherAUserId,
          },
        ],
      });
      await prisma.fillBlankDetail.create({
        data: {
          organization_id: orgAId,
          activity_id: fbActivityId,
          config: {
            items: [
              {
                id: item1Id,
                prompt: `She {{${blank1Id}}} happy.`,
                blanks: [
                  {
                    id: blank1Id,
                    options: [
                      { id: opt1Correct, text: 'is' },
                      { id: opt1DistA, text: 'are' },
                      { id: opt1DistB, text: 'am' },
                    ],
                  },
                ],
              },
              {
                id: item2Id,
                prompt: `They {{${blank2Id}}} at home.`,
                blanks: [
                  {
                    id: blank2Id,
                    options: [
                      { id: opt2Correct, text: 'are' },
                      { id: opt2DistA, text: 'is' },
                    ],
                  },
                ],
              },
            ],
          },
          answer_key: {
            items: {
              [item1Id]: { [blank1Id]: opt1Correct },
              [item2Id]: { [blank2Id]: opt2Correct },
            },
          },
        },
      });
      await prisma.speakingDetail.create({
        data: {
          organization_id: orgAId,
          activity_id: spkActivityId,
          prompt: 'Speak please.',
        },
      });
      await prisma.assignment.createMany({
        data: [
          {
            id: fbAssignmentId,
            organization_id: orgAId,
            activity_id: fbActivityId,
            group_id: groupAId,
            opens_at: now,
            due_at: dueAt,
          },
          {
            id: spkAssignmentId,
            organization_id: orgAId,
            activity_id: spkActivityId,
            group_id: groupAId,
            opens_at: now,
            due_at: dueAt,
          },
        ],
      });

      // 40 alumnos:
      // - Alumnos 0..9 (10): formato anidado, blank1 correcto, blank2 correcto
      // - Alumnos 10..29 (20): formato plano legacy en fill_blank, blank1 distractor A ("are"), blank2 correcto
      // - Alumnos 30..34 (5): omiten blank1 (unanswered), blank2 correcto
      // - Alumnos 35..39 (5): intento #1 incorrecto y intento #2 graded correcto (debe contar #2), más intento #3 in_progress ignorado
      const attemptsData = [];
      for (let i = 0; i < 40; i += 1) {
        const st = students[i]!;
        if (i < 10) {
          attemptsData.push({
            organization_id: orgAId,
            assignment_id: fbAssignmentId,
            student_id: st.studentId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 5.0,
            graded_at: now,
            payload: {
              answers: {
                [item1Id]: { [blank1Id]: opt1Correct },
                [item2Id]: { [blank2Id]: opt2Correct },
              },
            },
          });
        } else if (i < 30) {
          attemptsData.push({
            organization_id: orgAId,
            assignment_id: fbAssignmentId,
            student_id: st.studentId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 2.5,
            graded_at: now,
            payload: {
              answers: {
                [blank1Id]: opt1DistA, // legacy plano
                [blank2Id]: opt2Correct, // legacy plano
              },
            },
          });
        } else if (i < 35) {
          attemptsData.push({
            organization_id: orgAId,
            assignment_id: fbAssignmentId,
            student_id: st.studentId,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 2.5,
            graded_at: now,
            payload: {
              answers: {
                [item2Id]: { [blank2Id]: opt2Correct },
              },
            },
          });
        } else {
          attemptsData.push(
            {
              organization_id: orgAId,
              assignment_id: fbAssignmentId,
              student_id: st.studentId,
              attempt_number: 1,
              status: AttemptStatus.graded,
              score: 0.0,
              graded_at: now,
              payload: {
                answers: {
                  [item1Id]: { [blank1Id]: opt1DistB },
                  [item2Id]: { [blank2Id]: opt2DistA },
                },
              },
            },
            {
              organization_id: orgAId,
              assignment_id: fbAssignmentId,
              student_id: st.studentId,
              attempt_number: 2,
              status: AttemptStatus.graded,
              score: 5.0,
              graded_at: now,
              payload: {
                answers: {
                  [item1Id]: { [blank1Id]: opt1Correct },
                  [item2Id]: { [blank2Id]: opt2Correct },
                },
              },
            },
            {
              organization_id: orgAId,
              assignment_id: fbAssignmentId,
              student_id: st.studentId,
              attempt_number: 3,
              status: AttemptStatus.in_progress,
              score: null,
              graded_at: null,
              payload: { answers: {} },
            },
          );
        }
      }
      await prisma.attempt.createMany({ data: attemptsData });

      const startMs = performance.now();
      const result = await itemAnalysisService.getItemAnalysis(orgAId, fbAssignmentId);
      const elapsedMs = performance.now() - startMs;

      expect(elapsedMs).toBeLessThan(500);
      expect(result.gradedStudentCount).toBe(40);
      expect(result.blanks).toHaveLength(2);

      // Ordenado por accuracyPercent ASC: blank1 (15/40 = 38%) antes de blank2 (40/40 = 100%)
      const b1 = result.blanks[0]!;
      const b2 = result.blanks[1]!;
      expect(b1.blankId).toBe(blank1Id);
      expect(b1.correctCount).toBe(15);
      expect(b1.incorrectCount).toBe(20);
      expect(b1.unansweredCount).toBe(5);
      expect(b1.accuracyPercent).toBe(38);
      expect(b1.needsReinforcement).toBe(true);
      expect(b1.expectedOptionText).toBe('is');
      expect(b1.topDistractor).toEqual({ optionId: opt1DistA, text: 'are', count: 20 });

      expect(b2.blankId).toBe(blank2Id);
      expect(b2.correctCount).toBe(40);
      expect(b2.incorrectCount).toBe(0);
      expect(b2.unansweredCount).toBe(0);
      expect(b2.accuracyPercent).toBe(100);
      expect(b2.needsReinforcement).toBe(false);
      expect(b2.topDistractor).toBeNull();

      // Cero PII individual
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(students[0]!.name);
      expect(serialized).not.toContain(students[0]!.email);
      expect(serialized).not.toContain(students[0]!.studentId);

      // Tipo no soportado -> 422 ITEM_ANALYSIS_UNSUPPORTED_TYPE
      try {
        await itemAnalysisService.getItemAnalysis(orgAId, spkAssignmentId);
        expect.unreachable('Debió lanzar 422 ITEM_ANALYSIS_UNSUPPORTED_TYPE');
      } catch (err) {
        expect(err).toBeInstanceOf(UnprocessableEntityException);
        expect(JSON.stringify((err as UnprocessableEntityException).getResponse())).toContain(
          'ITEM_ANALYSIS_UNSUPPORTED_TYPE',
        );
      }

      // Aislamiento multi-tenant -> 404 ASSIGNMENT_NOT_FOUND
      await TenantContext.run({ organizationId: orgBId }, async () => {
        try {
          await itemAnalysisService.getItemAnalysis(orgBId, fbAssignmentId);
          expect.unreachable('Debió lanzar 404 ASSIGNMENT_NOT_FOUND');
        } catch (err) {
          expect(err).toBeInstanceOf(NotFoundException);
          expect(JSON.stringify((err as NotFoundException).getResponse())).toContain(
            'ASSIGNMENT_NOT_FOUND',
          );
        }
      });
    });
  });
});
