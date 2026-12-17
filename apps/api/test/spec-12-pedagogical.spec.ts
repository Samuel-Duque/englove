import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ActivityStatus, ActivityType, AttemptStatus, Level } from '@upward-english/shared';
import { ActivitiesService } from '../src/activities/activities.service';
import { AttemptLifecycleService } from '../src/attempts/attempt-lifecycle.service';
import { StudentAssignmentsQueryService } from '../src/attempts/student-assignments-query.service';
import { resolveClosedExplanations } from '../src/attempts/attempts-helpers';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { StudentFeedbackService } from '../src/reviews/student-feedback.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { MailService } from '../src/mail/mail.service';

describe('SPEC-12 · Mejoras pedagógicas, retroalimentación y progreso (API)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const teacherId = '22222222-2222-4222-8222-222222222222';
  const studentId = '33333333-3333-4333-8333-333333333333';
  const itemId = '44444444-4444-4444-8444-444444444444';
  const blankId = '55555555-5555-4555-8555-555555555555';
  const opt1 = '66666666-6666-4666-8666-666666666661';
  const opt2 = '66666666-6666-4666-8666-666666666662';

  let jwtService: JwtService;
  let configService: ConfigService;

  beforeEach(() => {
    jwtService = new JwtService({ secret: 'test-secret-at-least-32-chars-long-local!' });
    configService = {
      get: vi.fn((key: string) =>
        key === 'JWT_SECRET' ? 'test-secret-at-least-32-chars-long-local!' : null,
      ),
      getOrThrow: vi.fn(() => 'test-secret-at-least-32-chars-long-local!'),
    } as unknown as ConfigService;
  });

  it('SPEC-12 RF-3: Speaking persiste rubric y showRubricToStudent, oculta rubric al alumno si false, la expone si true y siempre la muestra en /revision', async () => {
    let persistedSpeaking: {
      prompt: string;
      example_url: string | null;
      min_duration_seconds: number;
      max_duration_seconds: number;
      rubric: string | null;
      show_rubric_to_student: boolean;
    } = {
      prompt: 'Talk about your town.',
      example_url: null,
      min_duration_seconds: 2,
      max_duration_seconds: 60,
      rubric: 'Clear pronunciation and past tense verbs.',
      show_rubric_to_student: false,
    };

    const createdRow = {
      id: 'act-sp-1',
      organization_id: orgId,
      title: 'Town Talk',
      type: ActivityType.speaking,
      level: Level.A2,
      status: ActivityStatus.draft,
      version: 1,
      parent_id: null,
      expected_duration_seconds: 60,
      min_plausible_seconds: null,
      created_by: teacherId,
      created_at: new Date('2026-12-16T10:00:00Z'),
      updated_at: new Date('2026-12-16T10:00:00Z'),
    };
    const prismaMock = {
      activity: {
        create: vi.fn().mockImplementation(async () => ({
          ...createdRow,
          speaking_detail: persistedSpeaking,
        })),
        findFirst: vi.fn().mockImplementation(async () => ({
          ...createdRow,
          speaking_detail: persistedSpeaking,
        })),
      },
      speakingDetail: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          persistedSpeaking = {
            prompt: data.prompt,
            example_url: data.example_url,
            min_duration_seconds: data.min_duration_seconds,
            max_duration_seconds: data.max_duration_seconds,
            rubric: data.rubric ?? null,
            show_rubric_to_student: data.show_rubric_to_student ?? false,
          };
          return persistedSpeaking;
        }),
      },
      $transaction: vi.fn(async (cb: (tx: typeof prismaMock) => unknown) => cb(prismaMock)),
    } as unknown as PrismaService;

    const activitiesService = new ActivitiesService(prismaMock);
    const created = await activitiesService.createActivity(orgId, teacherId, {
      title: 'Town Talk',
      type: ActivityType.speaking,
      level: Level.A2,
      config: {
        prompt: 'Talk about your town.',
        rubric: 'Clear pronunciation and past tense verbs.',
        showRubricToStudent: false,
        minDurationSeconds: 2,
        maxDurationSeconds: 60,
      },
    });

    expect(created.config).toEqual({
      prompt: 'Talk about your town.',
      exampleUrl: undefined,
      minDurationSeconds: 2,
      maxDurationSeconds: 60,
      rubric: 'Clear pronunciation and past tense verbs.',
      showRubricToStudent: false,
    });

    // Vista del alumno cuando show_rubric_to_student = false
    const attemptHiddenPrisma = {
      attempt: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'att-sp-hidden',
          organization_id: orgId,
          assignment_id: 'asg-1',
          activity_id: 'act-sp-1',
          student_id: studentId,
          attempt_number: 1,
          previous_attempt_id: null,
          status: AttemptStatus.in_progress,
          started_at: new Date('2026-12-16T10:00:00Z'),
          finished_at: null,
          graded_at: null,
          score: null,
          payload: { answers: {}, mediaId: null },
          flags: [],
          retry_extend_until: null,
          assignment: {
            due_at: new Date(Date.now() + 3600_000),
            cancelled_at: null,
            activity: {
              id: 'act-sp-1',
              title: 'Town Talk',
              type: ActivityType.speaking,
              level: Level.A2,
              speaking_detail: {
                ...persistedSpeaking,
                show_rubric_to_student: false,
              },
            },
          },
          activity: null,
        }),
      },
    } as unknown as PrismaService;

    const lifecycleHidden = new AttemptLifecycleService(
      attemptHiddenPrisma,
      configService,
      jwtService,
      { isFeatureEnabled: vi.fn().mockResolvedValue(true) } as unknown as FeatureFlagsService,
    );
    const runtimeHidden = await lifecycleHidden.getAttempt(orgId, studentId, 'att-sp-hidden');
    expect(runtimeHidden.activity.config).toEqual({
      prompt: 'Talk about your town.',
      minDurationSeconds: 2,
      maxDurationSeconds: 60,
    });

    // Vista del alumno cuando show_rubric_to_student = true
    const attemptVisiblePrisma = {
      attempt: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'att-sp-visible',
          organization_id: orgId,
          assignment_id: 'asg-1',
          activity_id: 'act-sp-1',
          student_id: studentId,
          attempt_number: 1,
          previous_attempt_id: null,
          status: AttemptStatus.in_progress,
          started_at: new Date('2026-12-16T10:00:00Z'),
          finished_at: null,
          graded_at: null,
          score: null,
          payload: { answers: {}, mediaId: null },
          flags: [],
          retry_extend_until: null,
          assignment: {
            due_at: new Date(Date.now() + 3600_000),
            cancelled_at: null,
            activity: {
              id: 'act-sp-1',
              title: 'Town Talk',
              type: ActivityType.speaking,
              level: Level.A2,
              speaking_detail: {
                ...persistedSpeaking,
                show_rubric_to_student: true,
              },
            },
          },
          activity: null,
        }),
      },
    } as unknown as PrismaService;

    const lifecycleVisible = new AttemptLifecycleService(
      attemptVisiblePrisma,
      configService,
      jwtService,
      { isFeatureEnabled: vi.fn().mockResolvedValue(true) } as unknown as FeatureFlagsService,
    );
    const runtimeVisible = await lifecycleVisible.getAttempt(orgId, studentId, 'att-sp-visible');
    expect(runtimeVisible.activity.config).toEqual({
      prompt: 'Talk about your town.',
      rubric: 'Clear pronunciation and past tense verbs.',
      minDurationSeconds: 2,
      maxDurationSeconds: 60,
    });

    // En /revision docente siempre aparece la rúbrica aunque show_rubric_to_student sea false
    const reviewPrisma = {
      attempt: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'att-sp-hidden',
          organization_id: orgId,
          assignment_id: 'asg-1',
          activity_id: 'act-sp-1',
          student_id: studentId,
          attempt_number: 1,
          status: AttemptStatus.pending_review,
          started_at: new Date('2026-12-16T10:00:00Z'),
          finished_at: new Date('2026-12-16T10:05:00Z'),
          graded_at: null,
          score: null,
          payload: { answers: {} },
          assignment: {
            id: 'asg-1',
            due_at: new Date('2026-12-20T00:00:00Z'),
            group: { id: 'grp-1', name: 'Grupo A' },
            activity: {
              id: 'act-sp-1',
              title: 'Town Talk',
              type: ActivityType.speaking,
              level: Level.A2,
              speaking_detail: {
                ...persistedSpeaking,
                show_rubric_to_student: false,
              },
            },
          },
          student: {
            id: studentId,
            age_segment: 'kids',
            level: Level.A2,
            user: { name: 'Ana' },
          },
          review: null,
          media_assets: [],
        }),
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const reviewsService = new ReviewsService(
      reviewPrisma,
      { isFeatureEnabled: vi.fn().mockResolvedValue(true) } as unknown as FeatureFlagsService,
      {} as unknown as GamificationService,
      {} as unknown as MailService,
      configService,
    );
    const detail = await reviewsService.getReviewDetail(orgId, 'att-sp-hidden');
    expect(detail.items[0]).toMatchObject({
      rubricText: 'Clear pronunciation and past tense verbs.',
      showRubricToStudent: false,
    });
  });

  it('SPEC-12 RF-4: explanation se omite durante ventana abierta, tolerancia 24h o reintento pendiente y se revela tras cierre definitivo', async () => {
    const fbActivity = {
      id: 'act-fb-1',
      title: 'Present Simple',
      type: ActivityType.fill_blank,
      level: Level.A1,
      fill_blank_detail: {
        config: {
          items: [
            {
              id: itemId,
              prompt: `She {{${blankId}}} daily.`,
              explanation: 'Tercera persona singular agrega -es en «go».',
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
      },
    };

    const now = new Date('2026-12-16T18:00:00Z');
    const dueFuture = new Date('2026-12-17T18:00:00Z');
    const dueInsideTolerance = new Date('2026-12-16T10:00:00Z'); // +24h = 2026-12-17T10:00Z (> now)
    const dueClosed = new Date('2026-12-14T10:00:00Z'); // +24h = 2026-12-15T10:00Z (< now)

    expect(
      resolveClosedExplanations({
        activity: fbActivity,
        attemptStatus: AttemptStatus.graded,
        assignment: { due_at: dueFuture, cancelled_at: null },
        completeUntil: new Date(dueFuture.getTime() + 86400_000),
        hasUnconsumedRetryOrInProgress: false,
        now,
      }),
    ).toBeUndefined();

    expect(
      resolveClosedExplanations({
        activity: fbActivity,
        attemptStatus: AttemptStatus.graded,
        assignment: { due_at: dueInsideTolerance, cancelled_at: null },
        completeUntil: new Date(dueInsideTolerance.getTime() + 86400_000),
        hasUnconsumedRetryOrInProgress: false,
        now,
      }),
    ).toBeUndefined();

    expect(
      resolveClosedExplanations({
        activity: fbActivity,
        attemptStatus: AttemptStatus.graded,
        assignment: { due_at: dueClosed, cancelled_at: null },
        completeUntil: new Date(dueClosed.getTime() + 86400_000),
        hasUnconsumedRetryOrInProgress: true,
        now,
      }),
    ).toBeUndefined();

    expect(
      resolveClosedExplanations({
        activity: fbActivity,
        attemptStatus: AttemptStatus.graded,
        assignment: { due_at: dueClosed, cancelled_at: null },
        completeUntil: new Date(dueClosed.getTime() + 86400_000),
        hasUnconsumedRetryOrInProgress: false,
        now,
      }),
    ).toEqual({ [itemId]: 'Tercera persona singular agrega -es en «go».' });

    // También en StudentFeedbackService: cerrado sin reintento -> incluye explanations
    const closedAttemptRow = {
      id: 'att-fb-closed',
      assignment_id: 'asg-closed',
      attempt_number: 1,
      previous_attempt_id: null,
      status: AttemptStatus.graded,
      started_at: new Date('2026-12-14T08:50:00Z'),
      finished_at: new Date('2026-12-14T09:00:00Z'),
      graded_at: new Date('2026-12-15T12:00:00Z'),
      score: 2.5,
      flags: [],
      retry_granted_at: null,
      retry_extend_until: null,
      next_attempt: null,
      previous_attempt: null,
      review: null,
      assignment: {
        id: 'asg-closed',
        due_at: dueClosed,
        cancelled_at: null,
        activity: fbActivity,
      },
    };
    const feedbackPrisma = {
      attempt: {
        findMany: vi
          .fn()
          .mockImplementation(async (args?: { where?: { status?: AttemptStatus } }) => {
            if (args?.where?.status === AttemptStatus.graded) {
              return [
                closedAttemptRow,
                {
                  ...closedAttemptRow,
                  id: 'att-fb-closed-2',
                  assignment_id: 'asg-closed-2',
                  assignment: {
                    ...closedAttemptRow.assignment,
                    id: 'asg-closed-2',
                  },
                },
              ];
            }
            return [
              {
                id: 'att-fb-closed',
                assignment_id: 'asg-closed',
                status: AttemptStatus.graded,
                retry_granted_at: null,
                previous_attempt_id: null,
              },
              {
                id: 'att-fb-closed-2',
                assignment_id: 'asg-closed-2',
                status: AttemptStatus.graded,
                retry_granted_at: null,
                previous_attempt_id: null,
              },
            ];
          }),
        findFirst: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const feedbackService = new StudentFeedbackService(feedbackPrisma);
    const feedback = await feedbackService.getStudentFeedback(orgId, studentId);
    expect(feedback.items[0]?.explanations).toEqual({
      [itemId]: 'Tercera persona singular agrega -es en «go».',
    });
    expect(feedback.items[1]?.explanations).toEqual({
      [itemId]: 'Tercera persona singular agrega -es en «go».',
    });
    // Batch sin N+1: máximo 2 llamadas a findMany (lista de intentos + lote de asignaciones candidatas)
    expect(feedbackPrisma.attempt.findMany).toHaveBeenCalledTimes(2);
  });

  it('SPEC-12 RF-5 & RF-10: /me/progress devuelve lockedBadges del tenant excluyendo otorgadas y anniversary_5', async () => {
    const ruleFindMany = vi.fn().mockResolvedValue([
      { key: 'first_activity', name: 'Primer paso', description: 'Completa 1 actividad', icon: 'star' },
      { key: 'streak_4', name: 'Constancia 4', description: '4 semanas seguidas', icon: 'flame' },
      { key: 'anniversary_5', name: '5 años', description: 'Secreta', icon: 'cake' },
    ]);
    const progressPrisma = {
      studentStreak: {
        findUnique: vi.fn().mockResolvedValue({
          current_weeks: 2,
          forgiveness_available: true,
          active_weeks_since_forgiveness: 0,
          current_period_key: '2026-W50',
        }),
      },
      badgeAward: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 'aw-1',
            awarded_at: new Date('2026-12-10T10:00:00Z'),
            badge_rule: {
              key: 'first_activity',
              name: 'Primer paso',
              description: 'Completa 1 actividad',
              icon: 'star',
            },
          },
        ]),
      },
      badgeRule: {
        findMany: ruleFindMany,
      },
      attempt: {
        findMany: vi.fn().mockResolvedValue([]),
      },
    } as unknown as PrismaService;

    const queryService = new StudentAssignmentsQueryService(
      progressPrisma,
      new ScoringService(),
      {
        calculateStreak: vi.fn().mockResolvedValue({
          weeks: 2,
          forgivenessAvailable: true,
          activeWeeksSinceForgivenessUsed: 0,
          periodKey: null,
        }),
      } as unknown as GamificationService,
      { isFeatureEnabled: vi.fn().mockResolvedValue(true) } as unknown as FeatureFlagsService,
    );

    const progress = await queryService.getStudentProgress(orgId, studentId);
    expect(ruleFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organization_id: orgId, active: true },
      }),
    );
    expect(progress.badges.map((b) => b.key)).toEqual(['first_activity']);
    expect(progress.lockedBadges).toEqual([
      {
        key: 'streak_4',
        name: 'Constancia 4',
        description: '4 semanas seguidas',
        icon: 'flame',
      },
    ]);
    expect(progress.lockedBadges.some((b) => b.key === 'anniversary_5')).toBe(false);
  });
});
