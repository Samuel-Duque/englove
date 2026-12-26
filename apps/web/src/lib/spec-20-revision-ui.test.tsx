import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ActivityType, STICKERS, type StudentFeedbackItemView } from '@upward-english/shared';
import {
  insertSnippetAtCursor,
  mapReviewSpec20ErrorMessage,
} from './review-spec20-errors';
import { RubricSelectorPanel } from '../app/(teacher)/revision/components/RubricSelectorPanel';
import { FeedbackKids } from '../app/(student)/feedback/feedback-kids';
import { FeedbackTeens } from '../app/(student)/feedback/feedback-teens';
import { AssignmentItemAnalysisSection } from '../app/(teacher)/asignaciones/[id]/AssignmentItemAnalysisSection';

const CRIT_ID = '11111111-1111-4111-8111-111111111111';
const LVL_HIGH = '11111111-1111-4111-8111-aaaaaaaaaaaa';
const LVL_LOW = '11111111-1111-4111-8111-bbbbbbbbbbbb';

const SAMPLE_RUBRIC = {
  criteria: [
    {
      id: CRIT_ID,
      title: 'Pronunciación',
      levels: [
        { id: LVL_HIGH, label: 'Excelente', description: 'Muy clara', points: 5.0 },
        { id: LVL_LOW, label: 'En proceso', description: 'Practica un poco más', points: 3.0 },
      ],
    },
  ],
};

function makeFeedbackItem(
  breakdown: StudentFeedbackItemView['latestAttempt']['rubricBreakdown'],
): StudentFeedbackItemView[] {
  return [
    {
      assignmentId: 'asg-1',
      activityTitle: 'My Weekend',
      activityType: ActivityType.speaking,
      hasAvailableRetry: false,
      effectiveDueAt: '2026-12-30T18:00:00.000Z',
      latestAttempt: {
        id: 'att-1',
        attemptNumber: 1,
        score: 4.5,
        stars: 3,
        gradedAt: '2026-12-25T18:00:00.000Z',
        comment: 'Muy buen esfuerzo.',
        stickers: [STICKERS.great_job],
        teacherAudio: null,
        rubricBreakdown: breakdown,
      },
      attempts: [],
    },
  ];
}

describe('SPEC-20 UI helpers y componentes', () => {
  it('insertSnippetAtCursor inserta en la posición del cursor sin borrar texto y respeta tope 2 000 chars', () => {
    const mid = insertSnippetAtCursor('Hola Ana.', 'Muy claro.', 5, 5, 2000);
    expect(mid.truncated).toBe(false);
    expect(mid.nextText).toContain('Hola ');
    expect(mid.nextText).toContain('Muy claro.');
    expect(mid.nextText).toContain('Ana.');

    const nearLimit = 'a'.repeat(1995);
    const clipped = insertSnippetAtCursor(nearLimit, 'Texto largo que excede', 1995, 1995, 2000);
    expect(clipped.truncated).toBe(true);
    expect(clipped.nextText.length).toBeLessThanOrEqual(2000);
  });

  it('mapReviewSpec20ErrorMessage traduce los 4 códigos canónicos de SPEC-20 §7.5', () => {
    expect(mapReviewSpec20ErrorMessage('FEEDBACK_SNIPPET_LIMIT_REACHED')).toContain('50 frases');
    expect(mapReviewSpec20ErrorMessage('FEEDBACK_SNIPPET_NOT_FOUND')).toContain('No encontramos');
    expect(mapReviewSpec20ErrorMessage('INVALID_RUBRIC_SELECTIONS')).toContain('rúbrica');
    expect(mapReviewSpec20ErrorMessage('ITEM_ANALYSIS_UNSUPPORTED_TYPE')).toContain(
      'completar espacios y exámenes',
    );
  });

  it('RubricSelectorPanel muestra nota sugerida en pending_review y aviso de inmutabilidad en graded', () => {
    const pendingHtml = renderToStaticMarkup(
      <RubricSelectorPanel
        rubric={SAMPLE_RUBRIC}
        selections={[{ criterionId: CRIT_ID, levelId: LVL_HIGH }]}
        isGraded={false}
        onSelectLevel={vi.fn()}
        onClearCriterion={vi.fn()}
      />,
    );
    expect(pendingHtml).toContain('teacher-review-rubric-suggested-score');
    expect(pendingHtml).toContain('5,0 / 5,0');

    const gradedHtml = renderToStaticMarkup(
      <RubricSelectorPanel
        rubric={SAMPLE_RUBRIC}
        selections={[{ criterionId: CRIT_ID, levelId: LVL_LOW }]}
        isGraded={true}
        onSelectLevel={vi.fn()}
        onClearCriterion={vi.fn()}
      />,
    );
    expect(gradedHtml).not.toContain('teacher-review-rubric-suggested-score');
    expect(gradedHtml).toContain('La nota ya fue publicada y no cambia');
  });

  it('FeedbackKids y FeedbackTeens muestran rubricBreakdown únicamente cuando está presente', () => {
    const breakdown = [
      {
        criterionId: CRIT_ID,
        criterionTitle: 'Pronunciación',
        levelId: LVL_HIGH,
        levelLabel: 'Excelente',
        levelDescription: 'Muy clara',
      },
    ];

    const kidsVisible = renderToStaticMarkup(
      <FeedbackKids
        items={makeFeedbackItem(breakdown)}
        expandedHistory={{}}
        onToggleHistory={vi.fn()}
        onStartRetry={vi.fn()}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={vi.fn()}
      />,
    );
    expect(kidsVisible).toContain('student-feedback-rubric-breakdown');
    expect(kidsVisible).toContain('Cómo te fue en cada parte');

    const kidsHidden = renderToStaticMarkup(
      <FeedbackKids
        items={makeFeedbackItem(null)}
        expandedHistory={{}}
        onToggleHistory={vi.fn()}
        onStartRetry={vi.fn()}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={vi.fn()}
      />,
    );
    expect(kidsHidden).not.toContain('student-feedback-rubric-breakdown');

    const teensVisible = renderToStaticMarkup(
      <FeedbackTeens
        items={makeFeedbackItem(breakdown)}
        expandedHistory={{}}
        onToggleHistory={vi.fn()}
        onStartRetry={vi.fn()}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={vi.fn()}
      />,
    );
    expect(teensVisible).toContain('student-feedback-rubric-breakdown');
    expect(teensVisible).toContain('Desglose de criterios');

    const teensHidden = renderToStaticMarkup(
      <FeedbackTeens
        items={makeFeedbackItem(null)}
        expandedHistory={{}}
        onToggleHistory={vi.fn()}
        onStartRetry={vi.fn()}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={vi.fn()}
      />,
    );
    expect(teensHidden).not.toContain('student-feedback-rubric-breakdown');
  });

  it('AssignmentItemAnalysisSection no renderiza nada en speaking/open_question y muestra el bloque en fill_blank', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const speakingHtml = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AssignmentItemAnalysisSection assignmentId="asg-1" activityType={ActivityType.speaking} />
      </QueryClientProvider>,
    );
    expect(speakingHtml).toBe('');

    qc.setQueryData(['teacher', 'assignment', 'asg-fb', 'item-analysis'], {
      assignmentId: 'asg-fb',
      activityId: 'act-fb',
      activityTitle: 'Verb to be',
      activityType: ActivityType.fill_blank,
      gradedStudentCount: 10,
      evaluatedAt: '2026-12-25T21:00:00.000Z',
      blanks: [
        {
          itemId: 'i1',
          itemIndex: 1,
          blankId: 'b1',
          blankIndex: 1,
          promptPreview: 'She [espacio 1*] happy.',
          correctCount: 4,
          incorrectCount: 5,
          unansweredCount: 1,
          accuracyPercent: 40,
          needsReinforcement: true,
          expectedOptionText: 'is',
          topDistractor: { optionId: 'o2', text: 'are', count: 4 },
        },
      ],
    });

    const fbHtml = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AssignmentItemAnalysisSection assignmentId="asg-fb" activityType={ActivityType.fill_blank} />
      </QueryClientProvider>,
    );
    expect(fbHtml).toContain('teacher-assignment-item-analysis');
    expect(fbHtml).toContain('teacher-assignment-item-analysis-alert');
    expect(fbHtml).toContain('Reforzar en clase');
    expect(fbHtml).toContain('/revision?assignmentId=asg-fb');
    expect(fbHtml).toContain('are');
  });
});
