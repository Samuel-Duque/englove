import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AttemptsService } from '../src/attempts/attempts.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ScoringService } from '../src/scoring/scoring.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MediaService } from '../src/media/media.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import {
  ActivityType,
  ActivityStatus,
  AttemptStatus,
  Level,
  SpeakingConfigSchema,
} from '@upward-english/shared';
import {
  ConflictException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

type MockFn = ReturnType<typeof vi.fn>;

describe('SPEC-05: AttemptsService & Ciclo de Vida de Intentos (RF-1 a RF-11)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';
  const groupId = '66666666-6666-4666-8666-666666666666';
  const assignmentId = '33333333-3333-4333-8333-333333333333';
  const attemptId = '44444444-4444-4444-8444-444444444444';
  const activityId = '55555555-5555-4555-8555-555555555555';
  const validToken = 'valid.jwt.token';

  let service: AttemptsService;
  let mockPrisma: {
    student: { findFirst: MockFn };
    assignment: { findFirst: MockFn };
    attempt: {
      findFirst: MockFn;
      findMany: MockFn;
      create: MockFn;
      update: MockFn;
    };
    progressEvent: { create: MockFn; findMany: MockFn };
    fillBlankDetail: { findFirst: MockFn };
    examDetail: { findFirst: MockFn };
    $queryRaw: MockFn;
    $transaction: MockFn;
  };
  let mockConfigService: { get: MockFn };
  let mockJwtService: { sign: MockFn; verify: MockFn };
  let mockScoringService: {
    calculateFillBlank: MockFn;
    calculateExam: MockFn;
    scoreToStars: MockFn;
  };
  let mockGamificationService: {
    recordAttemptCompleted: MockFn;
    recordAudioSubmitted: MockFn;
    calculateStreak: MockFn;
    evaluateBadges: MockFn;
  };
  let mockMediaService: { confirmUpload: MockFn };
  let mockFeatureFlagsService: { isEnabled: MockFn };

  // TEN-01: toda mutación ejecutada conserva el filtro explícito del servicio.
  afterEach(() => {
    for (const mutation of [
      mockPrisma.attempt.update,
    ]) {
      for (const [args] of mutation.mock.calls) {
        expect(args).toEqual(expect.objectContaining({
          where: expect.objectContaining({ organization_id: orgId }),
        }));
      }
    }
  });

  beforeEach(() => {
    mockPrisma = {
      student: {
        findFirst: vi.fn().mockResolvedValue({
          id: studentId,
          organization_id: orgId,
          memberships: [
            {
              group_id: groupId,
              left_at: null,
            },
          ],
        }),
      },
      assignment: {
        findFirst: vi.fn().mockResolvedValue({
          id: assignmentId,
          organization_id: orgId,
          group_id: groupId,
          opens_at: new Date(Date.now() - 3600000), // 1h ago
          due_at: new Date(Date.now() + 86400000), // in 24h
          cancelled_at: null,
          activity: {
            id: activityId,
            title: 'Fill blank practice',
            type: ActivityType.fill_blank,
            level: Level.A1,
            status: ActivityStatus.published,
            fill_blank_detail: {
              config: { items: [] },
            },
          },
        }),
      },
      attempt: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue({
          id: attemptId,
          organization_id: orgId,
          student_id: studentId,
          assignment_id: assignmentId,
          attempt_number: 1,
          status: AttemptStatus.in_progress,
          started_at: new Date(Date.now() - 60000),
          finished_at: null,
          graded_at: null,
          score: null,
          flags: [],
          payload: { answers: {} },
          assignment: {
            id: assignmentId,
            due_at: new Date(Date.now() + 86400000),
            activity: {
              id: activityId,
              title: 'Fill blank practice',
              type: ActivityType.fill_blank,
              level: Level.A1,
              fill_blank_detail: {
                config: { items: [] },
              },
            },
          },
          previous_attempt: null,
        }),
        create: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => ({
          id: attemptId,
          ...data,
          started_at: new Date(),
          finished_at: null,
          graded_at: null,
          score: null,
          flags: [],
          assignment: {
            due_at: new Date(Date.now() + 86400000),
            activity: {
              id: activityId,
              title: 'Fill blank practice',
              type: ActivityType.fill_blank,
              level: Level.A1,
              fill_blank_detail: {
                config: { items: [] },
              },
            },
          },
        })),
        update: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) => ({
          id: attemptId,
          organization_id: orgId,
          student_id: studentId,
          assignment_id: assignmentId,
          attempt_number: 1,
          status: data.status ?? AttemptStatus.in_progress,
          started_at: new Date(Date.now() - 60000),
          finished_at: data.finished_at ?? null,
          graded_at: data.graded_at ?? null,
          score: data.score ?? null,
          flags: data.flags ?? [],
          payload: data.payload ?? { answers: {} },
          assignment: {
            due_at: new Date(Date.now() + 86400000),
            activity: {
              id: activityId,
              title: 'Fill blank practice',
              type: ActivityType.fill_blank,
              level: Level.A1,
            },
          },
        })),
      },
      progressEvent: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: 'pe-1' }),
      },
      fillBlankDetail: {
        findFirst: vi.fn().mockResolvedValue({
          answer_key: { items: {} },
        }),
      },
      examDetail: {
        findFirst: vi.fn().mockResolvedValue({
          answer_key: { items: {} },
        }),
      },
      $queryRaw: vi.fn().mockResolvedValue([
        { status: AttemptStatus.in_progress, payload: { answers: {} } },
      ]),
      $transaction: vi.fn(),
    };
    mockPrisma.$transaction.mockImplementation((fn: (tx: typeof mockPrisma) => unknown) =>
      fn(mockPrisma),
    );

    mockConfigService = {
      get: vi.fn((_key: string, def?: string) => def ?? 'test-secret'),
    };

    mockJwtService = {
      sign: vi.fn().mockReturnValue(validToken),
      verify: vi.fn().mockReturnValue({
        attemptId,
        studentId,
        organizationId: orgId,
        typ: 'attempt',
      }),
    };

    mockScoringService = {
      calculateFillBlank: vi.fn().mockReturnValue({
        score: 4.5,
        fraction: 0.9,
        correction: {},
        flags: [],
      }),
      calculateExam: vi.fn().mockReturnValue({
        score: 5.0,
        fraction: 1.0,
        correction: {},
        flags: [],
      }),
      scoreToStars: vi.fn().mockReturnValue(3),
    };

    mockGamificationService = {
      recordAttemptCompleted: vi.fn().mockResolvedValue([]),
      recordAudioSubmitted: vi.fn().mockResolvedValue([]),
      calculateStreak: vi.fn().mockResolvedValue({
        weeks: 1,
        forgivenessAvailable: true,
        activeWeeksSinceForgivenessUsed: 0,
        periodKey: '2026-W42',
      }),
      evaluateBadges: vi.fn().mockResolvedValue([]),
    };

    mockMediaService = {
      confirmUpload: vi.fn().mockResolvedValue({ id: 'media-1' }),
    };

    mockFeatureFlagsService = {
      isEnabled: vi.fn().mockResolvedValue(true),
    };

    service = new AttemptsService(
      mockPrisma as unknown as PrismaService,
      mockConfigService as unknown as ConfigService,
      mockJwtService as unknown as JwtService,
      mockScoringService as unknown as ScoringService,
      mockGamificationService as unknown as GamificationService,
      mockMediaService as unknown as MediaService,
      mockFeatureFlagsService as unknown as FeatureFlagsService,
    );
  });

  describe('startAttempt (RF-1 a RF-4)', () => {
    it('inicia intento correctamente y devuelve token firmado', async () => {
      const runtime = await service.startAttempt(orgId, studentId, assignmentId);

      expect(runtime.attemptToken).toBe(validToken);
      expect(runtime.attempt.id).toBe(attemptId);
      expect(runtime.attempt.status).toBe(AttemptStatus.in_progress);
      expect(mockPrisma.attempt.create).toHaveBeenCalled();
    });

    it('rechaza con 404 si la asignación no existe', async () => {
      mockPrisma.assignment.findFirst.mockResolvedValueOnce(null);

      await expect(
        service.startAttempt(orgId, studentId, assignmentId),
      ).rejects.toThrow(NotFoundException);
    });

    it('rechaza con 409 si la asignación aún no abre (opens_at en futuro)', async () => {
      mockPrisma.assignment.findFirst.mockResolvedValueOnce({
        id: assignmentId,
        organization_id: orgId,
        group_id: groupId,
        opens_at: new Date(Date.now() + 3600000), // in 1h
        due_at: new Date(Date.now() + 86400000),
        cancelled_at: null,
        activity: {
          id: activityId,
          status: ActivityStatus.published,
        },
      });

      await expect(
        service.startAttempt(orgId, studentId, assignmentId),
      ).rejects.toThrow(ConflictException);
    });

    it('rechaza con 409 si la ventana de tolerancia (+24h) ha vencido', async () => {
      mockPrisma.assignment.findFirst.mockResolvedValueOnce({
        id: assignmentId,
        organization_id: orgId,
        group_id: groupId,
        opens_at: new Date(Date.now() - 100000000),
        due_at: new Date(Date.now() - 30 * 3600 * 1000), // due 30h ago (exceeds +24h tolerance)
        cancelled_at: null,
        activity: {
          id: activityId,
          status: ActivityStatus.published,
        },
      });

      await expect(
        service.startAttempt(orgId, studentId, assignmentId),
      ).rejects.toThrow(ConflictException);
    });

    it('rechaza con 409 si el alumno ya completó intento 1 y no tiene reintento habilitado', async () => {
      mockPrisma.attempt.findMany.mockResolvedValueOnce([
        {
          id: 'prev-attempt',
          attempt_number: 1,
          status: AttemptStatus.graded,
          retry_granted_at: null,
        },
      ]);

      await expect(
        service.startAttempt(orgId, studentId, assignmentId),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getAttempt (RF-5, RF-6, Decisión 75)', () => {
    it('obtiene estado de ejecución sin incluir jamás el answer_key', async () => {
      const runtime = await service.getAttempt(orgId, studentId, attemptId);

      expect(runtime.attempt.id).toBe(attemptId);
      expect('answer_key' in runtime.activity).toBe(false);
      expect('answerKey' in runtime.activity).toBe(false);
    });

    it('rechaza con 404 si el intento no existe o pertenece a otro estudiante', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.getAttempt(orgId, 'other-student', attemptId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('submitEvents y deduplicación (RF-7, RF-8)', () => {
    it('deduplica eventos por clientEventId y no procesa repetidos', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        student_id: studentId,
        organization_id: orgId,
        status: AttemptStatus.in_progress,
        payload: {
          answers: { 'item-1': 'cat' },
          processedEventIds: ['ev-1'],
        },
        assignment: {
          due_at: new Date(Date.now() + 86400000),
        },
      });
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          status: AttemptStatus.in_progress,
          payload: { answers: { 'item-1': 'cat' }, processedEventIds: ['ev-1'] },
        },
      ]);

      const response = await service.submitEvents(orgId, studentId, attemptId, validToken, {
        events: [
          { itemId: 'item-1', answer: 'wrong', clientEventId: 'ev-1' }, // repetido, no debe sobreescribir
          { itemId: 'item-2', answer: 'dog', clientEventId: 'ev-2' }, // nuevo
        ],
      });

      expect(response.acceptedEventIds).toContain('ev-1');
      expect(response.acceptedEventIds).toContain('ev-2');
      expect(mockPrisma.attempt.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: attemptId, organization_id: orgId },
          data: {
            payload: {
              answers: { 'item-1': 'cat', 'item-2': 'dog' },
              processedEventIds: ['ev-1', 'ev-2'],
            },
          },
        }),
      );
    });
  });

  describe('completeAttempt y autocalificación vs revisión (RF-9, RF-10, Decisión 100)', () => {
    it('autocalifica inmediatamente actividades fill_blank marcándolas como graded', async () => {
      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.graded);
      expect(mockScoringService.calculateFillBlank).toHaveBeenCalled();
      expect(mockGamificationService.recordAttemptCompleted).toHaveBeenCalledWith(
        orgId,
        studentId,
        attemptId,
        4.5,
      );
    });

    it('fusiona defensivamente answers pasadas en completeAttempt y actualiza el payload del intento (ISSUE-05)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 30000),
        payload: {
          answers: { item1: 'existingAnswer' },
          processedEventIds: ['ev-1'],
        },
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.fill_blank,
            title: 'Fill blank practice',
            level: Level.A1,
            fill_blank_detail: { config: { items: [] } },
          },
        },
      });

      await service.completeAttempt(orgId, studentId, attemptId, validToken, {
        answers: { item2: 'submittedInComplete' },
      });

      expect(mockPrisma.attempt.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: attemptId, organization_id: orgId },
          data: expect.objectContaining({
            payload: {
              answers: {
                item1: 'existingAnswer',
                item2: 'submittedInComplete',
              },
              processedEventIds: ['ev-1'],
            },
          }),
        }),
      );
    });

    it('marca pending_review con score null para open_question (no autocalificado)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.open_question,
            title: 'Open question',
            level: Level.A1,
            open_question_detail: { config: {} },
          },
        },
      });

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.pending_review);
      expect(mockGamificationService.recordAttemptCompleted).toHaveBeenCalledWith(
        orgId,
        studentId,
        attemptId,
        null, // Decisión 100: value = null para open_question
      );
    });

    it('autocalifica inmediatamente actividades de examen ponderado marcándolas como graded (RF-9, Decisión 102)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 120000),
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.exam,
            title: 'Examen Final A1',
            level: Level.A1,
            exam_detail: { config: { items: [] } },
          },
        },
      });

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.graded);
      expect(mockScoringService.calculateExam).toHaveBeenCalled();
      expect(mockGamificationService.recordAttemptCompleted).toHaveBeenCalledWith(
        orgId,
        studentId,
        attemptId,
        5.0,
      );
    });

    it('speaking requiere mediaId y pasa a pending_review registrando audio_submitted (RF-13, Decisión 100)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValue({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.speaking,
            title: 'Speaking practice',
            level: Level.A1,
            speaking_detail: { max_duration_seconds: 120 },
          },
        },
      });

      // Sin mediaId -> 400 MEDIA_REQUIRED
      await expect(
        service.completeAttempt(orgId, studentId, attemptId, validToken, {}),
      ).rejects.toThrow(BadRequestException);

      // Con mediaId -> confirmUpload y audio_submitted
      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {
        mediaId: 'media-speaking-1',
      });

      expect(mockMediaService.confirmUpload).toHaveBeenCalledWith(
        orgId,
        studentId,
        attemptId,
        'media-speaking-1',
        120,
      );
      expect(completion.attempt.status).toBe(AttemptStatus.pending_review);
      expect(mockGamificationService.recordAudioSubmitted).toHaveBeenCalledWith(
        orgId,
        studentId,
        attemptId,
      );
    });

    it('la finalización es idempotente y devuelve el recibo existente sin duplicar eventos (RF-8)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.graded,
        started_at: new Date(Date.now() - 120000),
        finished_at: new Date(Date.now() - 60000),
        graded_at: new Date(Date.now() - 60000),
        score: 4.5,
        flags: [],
        payload: { answers: {} },
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.fill_blank,
            title: 'Fill blank',
            level: Level.A1,
          },
        },
      });

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.graded);
      expect(mockGamificationService.recordAttemptCompleted).not.toHaveBeenCalled();
      expect(mockPrisma.attempt.update).not.toHaveBeenCalled();
    });

    it('devuelve correction en reintentos idempotentes consultando answer_key (P2-04, T3.2)', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.graded,
        started_at: new Date(Date.now() - 120000),
        finished_at: new Date(Date.now() - 60000),
        graded_at: new Date(Date.now() - 60000),
        score: 4.5,
        flags: [],
        payload: { answers: { b1: 'correct' } },
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.fill_blank,
            title: 'Fill blank',
            level: Level.A1,
            fill_blank_detail: {
              config: { items: [] },
            },
          },
        },
      });

      mockPrisma.fillBlankDetail.findFirst.mockResolvedValueOnce({
        answer_key: { items: { i1: { b1: 'correct' } } },
      });

      mockScoringService.calculateFillBlank.mockReturnValueOnce({
        score: 4.5,
        fraction: 0.9,
        correction: { b1: { isCorrect: true } },
        flags: [],
      });

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.graded);
      expect(mockPrisma.fillBlankDetail.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          select: expect.objectContaining({ answer_key: true }),
        }),
      );
      expect(completion.correction).toEqual({ b1: { isCorrect: true } });
    });

    it('detecta finalización concurrente bajo bloqueo FOR UPDATE y no duplica insignias (P1-06, T3.1)', async () => {
      // Simula que al hacer SELECT ... FOR UPDATE el intento ya pasó a graded por otra petición concurrente
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: attemptId,
          status: AttemptStatus.graded,
          payload: { answers: {} },
          started_at: new Date(Date.now() - 60000),
          finished_at: new Date(Date.now() - 10000),
          graded_at: new Date(Date.now() - 10000),
          score: 5.0,
          flags: [],
          attempt_number: 1,
          assignment_id: assignmentId,
          activity_id: activityId,
          previous_attempt_id: null,
        },
      ]);

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.status).toBe(AttemptStatus.graded);
      expect(mockGamificationService.recordAttemptCompleted).not.toHaveBeenCalled();
      expect(mockPrisma.attempt.update).not.toHaveBeenCalled();
    });

    it('rechaza respuestas que superen el límite de tamaño en completeAttempt (P1-04, T3.3)', async () => {
      const hugeAnswers: Record<string, string> = {};
      for (let i = 0; i < 101; i++) {
        hugeAnswers[`key_${i}`] = 'val';
      }

      await expect(
        service.completeAttempt(orgId, studentId, attemptId, validToken, {
          answers: hugeAnswers,
        }),
      ).rejects.toThrow();
    });

    it('P1-04: rechaza de forma recursiva claves peligrosas (__proto__, constructor, prototype) en dto.answers', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.fill_blank,
            title: 'Fill blank',
            level: Level.A1,
            fill_blank_detail: {
              config: { items: [] },
              answer_key: { items: {} },
            },
          },
        },
      });

      const nestedDangerousAnswers = JSON.parse(
        '{"question1": {"valid": "ok", "__proto__": {"polluted": true}}}',
      );

      await expect(
        service.completeAttempt(orgId, studentId, attemptId, validToken, {
          answers: nestedDangerousAnswers,
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 422,
          code: 'INVALID_ACTIVITY_PAYLOAD',
        },
      });
    });

    it('P1-04: rechaza de forma recursiva claves peligrosas en ev.answer en submitEvents', async () => {
      const nestedDangerousAnswer = JSON.parse(
        '{"subItem": {"constructor": "bad"}}',
      );

      await expect(
        service.submitEvents(orgId, studentId, attemptId, validToken, {
          events: [
            {
              clientEventId: '00000000-0000-4000-8000-000000000001',
              itemId: 'q1',
              answer: nestedDangerousAnswer,
            },
          ],
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 422,
          code: 'INVALID_ACTIVITY_PAYLOAD',
        },
      });
    });

    it('P1-07: acepta itemId "text" en submitEvents cuando open_question es mono-pregunta', async () => {
      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        assignment: {
          due_at: new Date(Date.now() + 86400000),
          activity: {
            id: activityId,
            type: ActivityType.open_question,
            title: 'Open question',
            level: Level.A1,
            open_question_detail: {
              config: {
                instructions: 'Write your answer',
                prompt: 'What did you do today?',
              },
            },
          },
        },
      });

      const res = await service.submitEvents(orgId, studentId, attemptId, validToken, {
        events: [
          {
            clientEventId: '00000000-0000-4000-8000-000000000002',
            itemId: 'text',
            answer: 'I learned English today.',
          },
        ],
      });

      expect(res.acceptedEventIds).toContain('00000000-0000-4000-8000-000000000002');
    });

    it('P2-04: serializa fechas en formato ISO sin error si started_at es string', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: attemptId,
          status: AttemptStatus.graded,
          payload: { answers: {} },
          started_at: '2026-11-09T20:00:00.000Z',
          finished_at: '2026-11-09T20:05:00.000Z',
          graded_at: '2026-11-09T20:05:00.000Z',
          score: 5.0,
          flags: [],
          attempt_number: 1,
          assignment_id: assignmentId,
          activity_id: activityId,
          previous_attempt_id: null,
        },
      ]);

      const completion = await service.completeAttempt(orgId, studentId, attemptId, validToken, {});

      expect(completion.attempt.startedAt).toBe('2026-11-09T20:00:00.000Z');
      expect(completion.attempt.finishedAt).toBe('2026-11-09T20:05:00.000Z');
    });

    it('T5.1 Edge Case: degrada predeciblemente y preserva valores null y anidados sin fallar al serializar payload', async () => {
      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          id: attemptId,
          status: AttemptStatus.in_progress,
          payload: 'corrupted-non-object-payload',
          started_at: new Date(),
          finished_at: null,
          graded_at: null,
          score: null,
          flags: [],
          attempt_number: 1,
          assignment_id: assignmentId,
          activity_id: activityId,
          previous_attempt_id: null,
        },
      ]);

      mockPrisma.assignment.findFirst.mockResolvedValueOnce({
        id: assignmentId,
        due_at: new Date(Date.now() + 3600 * 1000),
        activity: {
          id: activityId,
          type: ActivityType.open_question,
          title: 'Essay',
          open_question_detail: {
            config: {
              prompt: 'Write essay',
            },
          },
        },
      });

      mockPrisma.attempt.update.mockResolvedValueOnce({
        id: attemptId,
        status: AttemptStatus.pending_review,
        payload: { answers: { q1: null, q2: 'hello' }, processedEventIds: [] },
        started_at: new Date(),
        finished_at: new Date(),
        graded_at: null,
        score: null,
        flags: [],
        attempt_number: 1,
        assignment_id: assignmentId,
        activity_id: activityId,
        previous_attempt_id: null,
      });

      const res = await service.completeAttempt(orgId, studentId, attemptId, validToken, {
        answers: {
          q1: null,
          q2: 'hello',
          metadata: { subKey: null, validNum: 42 },
        },
      });

      expect(res.attempt.status).toBe(AttemptStatus.pending_review);
      expect(mockPrisma.attempt.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            payload: expect.objectContaining({
              answers: expect.objectContaining({
                q1: null,
                q2: 'hello',
              }),
            }),
          }),
        }),
      );
    });

    it('B1-07: rechaza con 422 VALIDATION_ERROR cuando el payload acumulado supera 128 KB o 200 claves', async () => {
      const existingLargeAnswers: Record<string, string> = {};
      for (let i = 0; i < 20; i++) {
        existingLargeAnswers[`item_${i}`] = 'x'.repeat(6500);
      }

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          status: AttemptStatus.in_progress,
          payload: { answers: existingLargeAnswers, processedEventIds: [] },
        },
      ]);

      await expect(
        service.submitEvents(orgId, studentId, attemptId, validToken, {
          events: [
            {
              clientEventId: '00000000-0000-4000-8000-000000000701',
              itemId: 'item_21',
              answer: 'y'.repeat(2000),
            },
          ],
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 422,
          code: 'VALIDATION_ERROR',
        },
      });

      const twoHundredAnswers: Record<string, string> = {};
      for (let i = 0; i < 200; i++) {
        twoHundredAnswers[`k_${i}`] = 'ok';
      }

      mockPrisma.$queryRaw.mockResolvedValueOnce([
        {
          status: AttemptStatus.in_progress,
          payload: { answers: twoHundredAnswers, processedEventIds: [] },
        },
      ]);

      await expect(
        service.submitEvents(orgId, studentId, attemptId, validToken, {
          events: [
            {
              clientEventId: '00000000-0000-4000-8000-000000000702',
              itemId: 'k_201',
              answer: 'overflow',
            },
          ],
        }),
      ).rejects.toMatchObject({
        response: {
          statusCode: 422,
          code: 'VALIDATION_ERROR',
        },
      });
    });
  });

  describe('S01-01: proyección de speaking en apertura y reanudación (SPEC-03 RF-5, SPEC-05 RF-11..13)', () => {
    it('omite exampleUrl cuando speaking_detail.example_url es null en startAttempt y getAttempt', async () => {
      const speakingActivity = {
        id: activityId,
        title: 'My Daily Routine',
        type: ActivityType.speaking,
        level: Level.A1,
        status: ActivityStatus.published,
        speaking_detail: {
          prompt: 'Describe your day.',
          example_url: null,
          min_duration_seconds: 2,
          max_duration_seconds: 180,
        },
      };

      mockPrisma.assignment.findFirst.mockResolvedValueOnce({
        id: assignmentId,
        organization_id: orgId,
        group_id: groupId,
        opens_at: new Date(Date.now() - 3600000),
        due_at: new Date(Date.now() + 86400000),
        cancelled_at: null,
        activity: speakingActivity,
      });

      const started = await service.startAttempt(orgId, studentId, assignmentId);
      expect(started.activity.config).toEqual({
        prompt: 'Describe your day.',
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
      });
      expect(Object.prototype.hasOwnProperty.call(started.activity.config, 'exampleUrl')).toBe(false);
      expect(SpeakingConfigSchema.safeParse(started.activity.config).success).toBe(true);

      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        attempt_number: 1,
        previous_attempt_id: null,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        finished_at: null,
        graded_at: null,
        score: null,
        flags: [],
        payload: { answers: {}, processedEventIds: [] },
        assignment: {
          id: assignmentId,
          due_at: new Date(Date.now() + 86400000),
          activity: speakingActivity,
        },
        previous_attempt: null,
      });

      const resumed = await service.getAttempt(orgId, studentId, attemptId);
      expect(resumed.activity.config).toEqual({
        prompt: 'Describe your day.',
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
      });
      expect(Object.prototype.hasOwnProperty.call(resumed.activity.config, 'exampleUrl')).toBe(false);
      expect(SpeakingConfigSchema.safeParse(resumed.activity.config).success).toBe(true);
    });

    it('conserva exampleUrl HTTPS válido en startAttempt y getAttempt', async () => {
      const exampleUrl = 'https://assets.upwardenglish.edu/samples/day.mp3';
      const speakingActivity = {
        id: activityId,
        title: 'My Daily Routine',
        type: ActivityType.speaking,
        level: Level.A1,
        status: ActivityStatus.published,
        speaking_detail: {
          prompt: 'Describe your day.',
          example_url: exampleUrl,
          min_duration_seconds: 2,
          max_duration_seconds: 180,
        },
      };

      mockPrisma.assignment.findFirst.mockResolvedValueOnce({
        id: assignmentId,
        organization_id: orgId,
        group_id: groupId,
        opens_at: new Date(Date.now() - 3600000),
        due_at: new Date(Date.now() + 86400000),
        cancelled_at: null,
        activity: speakingActivity,
      });

      const started = await service.startAttempt(orgId, studentId, assignmentId);
      expect(started.activity.config).toEqual({
        prompt: 'Describe your day.',
        exampleUrl,
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
      });
      expect(SpeakingConfigSchema.safeParse(started.activity.config).success).toBe(true);

      mockPrisma.attempt.findFirst.mockResolvedValueOnce({
        id: attemptId,
        organization_id: orgId,
        student_id: studentId,
        assignment_id: assignmentId,
        attempt_number: 1,
        previous_attempt_id: null,
        status: AttemptStatus.in_progress,
        started_at: new Date(Date.now() - 60000),
        finished_at: null,
        graded_at: null,
        score: null,
        flags: [],
        payload: { answers: {}, processedEventIds: [] },
        assignment: {
          id: assignmentId,
          due_at: new Date(Date.now() + 86400000),
          activity: speakingActivity,
        },
        previous_attempt: null,
      });

      const resumed = await service.getAttempt(orgId, studentId, attemptId);
      expect(resumed.activity.config).toEqual({
        prompt: 'Describe your day.',
        exampleUrl,
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
      });
      expect(SpeakingConfigSchema.safeParse(resumed.activity.config).success).toBe(true);
    });
  });
});
