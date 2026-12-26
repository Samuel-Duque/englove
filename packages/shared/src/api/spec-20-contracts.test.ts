import { describe, it, expect } from 'vitest';
import {
  ActivityType,
  AssignmentItemAnalysisResponseSchema,
  AttemptReviewDetailViewSchema,
  CreateFeedbackSnippetSchema,
  DEFAULT_FEEDBACK_SNIPPETS,
  FEEDBACK_SNIPPET_CATEGORIES,
  FEEDBACK_SNIPPET_MAX_LENGTH,
  FEEDBACK_SNIPPET_MAX_PER_ORG,
  FeedbackSnippetCategory,
  OpenQuestionConfigSchema,
  RubricSelectionsSchema,
  SpeakingConfigSchema,
  StructuredRubricSchema,
  StudentFeedbackListResponseSchema,
  UpdateFeedbackSnippetSchema,
  buildStudentRubricBreakdown,
  calculateSuggestedRubricScore,
  toPublicConfig,
} from '../index';

const CRIT_1 = '11111111-1111-4111-8111-111111111111';
const CRIT_2 = '22222222-2222-4222-8222-222222222222';
const LVL_1A = '11111111-1111-4111-8111-aaaaaaaaaaaa';
const LVL_1B = '11111111-1111-4111-8111-bbbbbbbbbbbb';
const LVL_2A = '22222222-2222-4222-8222-aaaaaaaaaaaa';
const LVL_2B = '22222222-2222-4222-8222-bbbbbbbbbbbb';

const sampleRubric = {
  criteria: [
    {
      id: CRIT_1,
      title: 'Pronunciación',
      levels: [
        { id: LVL_1A, label: 'Logrado', description: 'Se entiende con claridad', points: 5.0 },
        { id: LVL_1B, label: 'En proceso', description: 'Requiere práctica', points: 3.2 },
      ],
    },
    {
      id: CRIT_2,
      title: 'Vocabulario',
      levels: [
        { id: LVL_2A, label: 'Amplio', description: 'Usa palabras nuevas', points: 4.5 },
        { id: LVL_2B, label: 'Básico', description: 'Vocabulario limitado', points: 2.5 },
      ],
    },
  ],
};

describe('SPEC-20 RF-1: contratos Zod de FeedbackSnippet, StructuredRubric y AssignmentItemAnalysis', () => {
  it('expone constantes canónicas de frases rápidas y seed pedagógico de 8 frases', () => {
    expect(FEEDBACK_SNIPPET_CATEGORIES).toEqual([
      'encouragement',
      'pronunciation',
      'grammar',
      'vocabulary',
      'general',
    ]);
    expect(FEEDBACK_SNIPPET_MAX_PER_ORG).toBe(50);
    expect(FEEDBACK_SNIPPET_MAX_LENGTH).toBe(300);
    expect(DEFAULT_FEEDBACK_SNIPPETS).toHaveLength(8);

    const covered = new Set(DEFAULT_FEEDBACK_SNIPPETS.map((s) => s.category));
    for (const category of FEEDBACK_SNIPPET_CATEGORIES) {
      expect(covered.has(category)).toBe(true);
    }

    for (const snippet of DEFAULT_FEEDBACK_SNIPPETS) {
      const parsed = CreateFeedbackSnippetSchema.safeParse(snippet);
      expect(parsed.success).toBe(true);
    }
  });

  it('valida textos de frases rápidas sin HTML y rechaza límites excedidos o updates vacíos', () => {
    expect(
      CreateFeedbackSnippetSchema.safeParse({
        category: FeedbackSnippetCategory.encouragement,
        text: '<b>Excelente</b> trabajo',
      }).success,
    ).toBe(false);

    expect(
      CreateFeedbackSnippetSchema.safeParse({
        category: FeedbackSnippetCategory.general,
        text: 'a'.repeat(301),
      }).success,
    ).toBe(false);

    expect(
      CreateFeedbackSnippetSchema.safeParse({
        category: FeedbackSnippetCategory.general,
        text: '   ',
      }).success,
    ).toBe(false);

    expect(UpdateFeedbackSnippetSchema.safeParse({}).success).toBe(false);
    expect(
      UpdateFeedbackSnippetSchema.safeParse({ category: FeedbackSnippetCategory.grammar }).success,
    ).toBe(true);
  });

  it('valida StructuredRubricSchema (límites, HTML, decimales, IDs únicos) y RubricSelectionsSchema', () => {
    expect(StructuredRubricSchema.safeParse(sampleRubric).success).toBe(true);

    // Rechaza HTML
    expect(
      StructuredRubricSchema.safeParse({
        criteria: [{ ...sampleRubric.criteria[0], title: '<script>x</script>' }],
      }).success,
    ).toBe(false);

    // Rechaza más de 1 decimal o puntaje > 5.0
    expect(
      StructuredRubricSchema.safeParse({
        criteria: [
          {
            id: CRIT_1,
            title: 'Criterio',
            levels: [
              { id: LVL_1A, label: 'Alto', points: 4.25 },
              { id: LVL_1B, label: 'Bajo', points: 2.0 },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    expect(
      StructuredRubricSchema.safeParse({
        criteria: [
          {
            id: CRIT_1,
            title: 'Criterio',
            levels: [
              { id: LVL_1A, label: 'Alto', points: 5.1 },
              { id: LVL_1B, label: 'Bajo', points: 2.0 },
            ],
          },
        ],
      }).success,
    ).toBe(false);

    // Rechaza menos de 2 niveles
    expect(
      StructuredRubricSchema.safeParse({
        criteria: [{ id: CRIT_1, title: 'Criterio', levels: [{ id: LVL_1A, label: 'Único', points: 5 }] }],
      }).success,
    ).toBe(false);

    // Rechaza criterionId duplicado en selecciones
    expect(
      RubricSelectionsSchema.safeParse([
        { criterionId: CRIT_1, levelId: LVL_1A },
        { criterionId: CRIT_1, levelId: LVL_1B },
      ]).success,
    ).toBe(false);
  });

  it('calculateSuggestedRubricScore promedia niveles seleccionados y redondea a 1 decimal', () => {
    const parsedRubric = StructuredRubricSchema.parse(sampleRubric);
    expect(calculateSuggestedRubricScore(parsedRubric, [])).toBeNull();
    expect(calculateSuggestedRubricScore(null, [{ criterionId: CRIT_1, levelId: LVL_1A }])).toBeNull();
    expect(
      calculateSuggestedRubricScore(parsedRubric, [
        { criterionId: CRIT_1, levelId: LVL_1A }, // 5.0
        { criterionId: CRIT_2, levelId: LVL_2A }, // 4.5 -> media 4.75 -> 4.8
      ]),
    ).toBe(4.8);
    expect(
      calculateSuggestedRubricScore(parsedRubric, [
        { criterionId: CRIT_1, levelId: LVL_1B }, // 3.2
      ]),
    ).toBe(3.2);

    const breakdown = buildStudentRubricBreakdown(parsedRubric, [
      { criterionId: CRIT_2, levelId: LVL_2A },
      { criterionId: CRIT_1, levelId: LVL_1A },
    ]);
    expect(breakdown).toEqual([
      {
        criterionId: CRIT_1,
        criterionTitle: 'Pronunciación',
        levelId: LVL_1A,
        levelLabel: 'Logrado',
        levelDescription: 'Se entiende con claridad',
      },
      {
        criterionId: CRIT_2,
        criterionTitle: 'Vocabulario',
        levelId: LVL_2A,
        levelLabel: 'Amplio',
        levelDescription: 'Usa palabras nuevas',
      },
    ]);
  });

  it('preserva retrocompatibilidad de OpenQuestionConfigSchema/SpeakingConfigSchema y oculta structuredRubric en toPublicConfig', () => {
    expect(
      OpenQuestionConfigSchema.safeParse({ prompt: 'Describe your day.' }).success,
    ).toBe(true);
    expect(
      SpeakingConfigSchema.safeParse({ prompt: 'Introduce yourself.' }).success,
    ).toBe(true);

    const hiddenOq = toPublicConfig(ActivityType.open_question, {
      prompt: 'Describe your day.',
      rubric: 'Texto libre',
      structuredRubric: sampleRubric,
      showRubricToStudent: false,
    });
    expect(hiddenOq.rubric).toBeUndefined();
    expect(hiddenOq.structuredRubric).toBeUndefined();

    const visibleOq = toPublicConfig(ActivityType.open_question, {
      prompt: 'Describe your day.',
      rubric: 'Texto libre',
      structuredRubric: sampleRubric,
      showRubricToStudent: true,
    });
    expect(visibleOq.structuredRubric).toBeDefined();

    const hiddenSpk = toPublicConfig(ActivityType.speaking, {
      prompt: 'Introduce yourself.',
      rubric: 'Texto libre',
      structuredRubric: sampleRubric,
      showRubricToStudent: false,
    });
    expect(hiddenSpk.rubric).toBeUndefined();
    expect(hiddenSpk.structuredRubric).toBeUndefined();
  });

  it('valida AssignmentItemAnalysisResponseSchema y retrocompatibilidad de respuestas de revisión y feedback', () => {
    const analysis = AssignmentItemAnalysisResponseSchema.parse({
      assignmentId: 'asg-1',
      activityId: 'act-1',
      activityTitle: 'Verb to be',
      activityType: ActivityType.fill_blank,
      gradedStudentCount: 10,
      evaluatedAt: '2026-12-25T21:00:00.000Z',
      blanks: [
        {
          itemId: 'item-1',
          itemIndex: 1,
          blankId: 'blank-1',
          blankIndex: 1,
          promptPreview: 'She [espacio 1] happy.',
          correctCount: 4,
          incorrectCount: 5,
          unansweredCount: 1,
          accuracyPercent: 40,
          needsReinforcement: true,
          expectedOptionText: 'is',
          topDistractor: { optionId: 'opt-2', text: 'are', count: 4 },
        },
      ],
    });
    expect(analysis.blanks[0]?.needsReinforcement).toBe(true);

    const detailParsed = AttemptReviewDetailViewSchema.parse({
      student: { id: 'std-1', displayName: 'Ana', ageSegment: 'kids' },
      group: { id: 'grp-1', name: 'Grupo A1' },
      activity: { id: 'act-1', title: 'Talk about pets', type: ActivityType.speaking },
      assignment: { id: 'asg-1', dueAt: '2026-12-30T18:00:00.000Z', cancelledAt: null },
      attempt: { attemptId: 'att-1', attemptNumber: 1, status: 'pending_review' },
    });
    expect(detailParsed.structuredRubric).toBeNull();

    const feedbackParsed = StudentFeedbackListResponseSchema.parse({
      items: [
        {
          assignmentId: 'asg-1',
          activityTitle: 'Talk about pets',
          activityType: ActivityType.speaking,
          latestAttempt: { id: 'att-1', attemptNumber: 1, score: 4.5, stars: 3 },
          hasAvailableRetry: false,
          attempts: [],
        },
      ],
    });
    expect(feedbackParsed.items[0]?.latestAttempt.rubricBreakdown).toBeNull();
  });
});
