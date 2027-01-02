import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  Level,
  STICKER_CODES,
  type AttemptReviewDetailView,
  type StudentGameCard,
  type StudentProgressView,
} from '@upward-english/shared';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('../src/components/listen-button', () => ({
  ListenButton: ({ text }: { text: string }) => (
    <button type="button" aria-label={`Escuchar: ${text}`}>
      Escuchar
    </button>
  ),
}));

import { FillBlankExamEditor } from '../src/app/(teacher)/actividades/editor/FillBlankExamEditor';
import { GameEditor } from '../src/app/(teacher)/actividades/editor/GameEditor';
import {
  OpenQuestionEditor,
  SpeakingEditor,
} from '../src/app/(teacher)/actividades/editor/OpenQuestionSpeakingEditor';
import { RevisionInspectorPanel } from '../src/app/(teacher)/revision/components/RevisionInspectorPanel';
import {
  OpenQuestionRunnerSection,
  SpeakingRunnerSection,
} from '../src/app/(student)/actividad/[attemptId]/runner/OpenQuestionSpeakingRunner';
import { FeedbackKids } from '../src/app/(student)/feedback/feedback-kids';
import { KidsGamesCamp } from '../src/app/(student)/juegos/kids-games-camp';
import { TeensGamesZone } from '../src/app/(student)/juegos/teens-games-zone';
import { ProgresoKids } from '../src/app/(student)/progreso/progreso-kids';
import { ProgresoTeens } from '../src/app/(student)/progreso/progreso-teens';
import { KidsInicio } from '../src/app/inicio/kids-inicio';

function renderWithQueryClient(node: React.ReactElement): string {
  const client = new QueryClient();
  return renderToStaticMarkup(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
}

describe('SPEC-12 · Interfaces docente y estudiante (RF-3 a RF-9)', () => {
  it('SPEC-12 RF-3: runners de OpenQuestion y Speaking muestran Criterios de evaluación cuando llega rubric y la ocultan si falta', () => {
    const oqVisible = renderToStaticMarkup(
      <OpenQuestionRunnerSection
        items={[{ id: 'q1', prompt: 'Describe your day.', rubric: 'Use 3 time markers.' }]}
        answers={{}}
        isKids={true}
        isFinished={false}
        onAnswerChange={() => {}}
      />,
    );
    expect(oqVisible).toContain('Criterios de evaluación');
    expect(oqVisible).toContain('Use 3 time markers.');

    const spVisible = renderToStaticMarkup(
      <SpeakingRunnerSection
        prompt="Introduce yourself."
        rubric="Speak clearly for 20 seconds."
        isKids={false}
        isFinished={false}
        isRecording={false}
        recordingSeconds={0}
        minRecordingSeconds={2}
        maxRecordingSeconds={60}
        recordedAudioBlob={null}
        audioPreview={null}
        isUploadingAudio={false}
        isSubmitting={false}
        isOnline={true}
        uploadError={null}
        uploadProgress={null}
        onStartRecording={() => {}}
        onStopRecording={() => {}}
        onRetryUpload={() => {}}
      />,
    );
    expect(spVisible).toContain('Criterios de evaluación');
    expect(spVisible).toContain('Speak clearly for 20 seconds.');

    const spHidden = renderToStaticMarkup(
      <SpeakingRunnerSection
        prompt="Introduce yourself."
        isKids={true}
        isFinished={false}
        isRecording={false}
        recordingSeconds={0}
        minRecordingSeconds={2}
        maxRecordingSeconds={60}
        recordedAudioBlob={null}
        audioPreview={null}
        isUploadingAudio={false}
        isSubmitting={false}
        isOnline={true}
        uploadError={null}
        uploadProgress={null}
        onStartRecording={() => {}}
        onStopRecording={() => {}}
        onRetryUpload={() => {}}
      />,
    );
    expect(spHidden).not.toContain('Criterios de evaluación');
  });

  it('SPEC-12 RF-5: /progreso (Kids y Teens) muestra Por desbloquear (sin anniversary_5) y guía de estrellas y racha', () => {
    const progress: StudentProgressView = {
      streak: {
        weeks: 3,
        forgivenessAvailable: true,
        activeWeeksSinceForgivenessUsed: 0,
        periodKey: null,
      },
      badges: [
        {
          id: 'b-1',
          key: 'first_activity',
          name: 'Primer paso',
          description: 'Completa tu primera actividad.',
          icon: 'star',
          awardedAt: '2026-12-10T10:00:00.000Z',
        },
      ],
      lockedBadges: [
        {
          key: 'streak_4',
          name: 'Constancia mensual',
          description: 'Mantén 4 semanas seguidas activas.',
          icon: 'flame',
        },
      ],
      activities: [],
    };

    const kidsHtml = renderToStaticMarkup(<ProgresoKids progress={progress} />);
    expect(kidsHtml).toContain('Por desbloquear (1)');
    expect(kidsHtml).toContain('Constancia mensual');
    expect(kidsHtml).toContain('Cómo funcionan tus estrellas y tu racha');
    expect(kidsHtml).toContain('Semana activa (lunes a domingo)');
    expect(kidsHtml).not.toContain('anniversary_5');

    const teensHtml = renderToStaticMarkup(<ProgresoTeens progress={progress} />);
    expect(teensHtml).toContain('Por desbloquear (1)');
    expect(teensHtml).toContain('Constancia mensual');
    expect(teensHtml).toContain('Cómo funcionan tus estrellas y tu racha');
    expect(teensHtml).not.toContain('anniversary_5');
  });

  it('SPEC-12 RF-6: /juegos (Kids y Teens) incluye filtro por nivel A1–B2 con Tu nivel y estado vacío contextual', () => {
    const games: StudentGameCard[] = [
      {
        id: 'g-1',
        title: 'Animal Match',
        mechanic: 'match',
        level: Level.A1,
        attemptsCount: 1,
        status: 'completed',
        bestStars: 3,
        bestScore: 5,
        unit: null,
      },
    ];

    const kidsFilterHtml = renderToStaticMarkup(
      <KidsGamesCamp
        games={games}
        filteredGames={[]}
        filter="all"
        onFilterChange={() => {}}
        levelFilter={Level.B1}
        onLevelFilterChange={() => {}}
        studentLevel={Level.A1}
        gamesEnabled={true}
        catalogAvailable={true}
        queryError={null}
        queryErrorMessage={null}
        onRetryQuery={() => {}}
        isRetryingQuery={false}
        isWaitingForNetwork={false}
        actionError={null}
        onDismissActionError={() => {}}
        startingGameId={null}
        onStart={() => {}}
      />,
    );
    expect(kidsFilterHtml).toContain('A1 · Tu nivel');
    expect(kidsFilterHtml).toContain('No hay juegos publicados en el nivel B1 todavía.');
    expect(kidsFilterHtml).toContain('Ver todos los juegos');

    const teensFilterHtml = renderToStaticMarkup(
      <TeensGamesZone
        games={games}
        filteredGames={games}
        filter="all"
        onFilterChange={() => {}}
        levelFilter="all"
        onLevelFilterChange={() => {}}
        studentLevel={Level.A2}
        gamesEnabled={true}
        catalogAvailable={true}
        queryError={null}
        queryErrorMessage={null}
        onRetryQuery={() => {}}
        isRetryingQuery={false}
        isWaitingForNetwork={false}
        actionError={null}
        onDismissActionError={() => {}}
        startingGameId={null}
        onStart={() => {}}
      />,
    );
    expect(teensFilterHtml).toContain('A2 · Tu nivel');
    expect(teensFilterHtml).toContain('Animal Match');
  });

  it('SPEC-12 RF-7 & RF-8: editores y /revision muestran consignas en juegos, rúbrica visible, explicación posterior y ayudas DEC-PED-04/05', () => {
    const gameA1Html = renderToStaticMarkup(
      <GameEditor
        isEditing={false}
        level={Level.A1}
        instructions="Une cada pareja."
        onInstructionsChange={() => {}}
        gameMechanic="memory"
        onGameMechanicChange={() => {}}
        orderWordsSentences={[]}
        onOrderWordsChange={() => {}}
        matchPairs={[]}
        onMatchPairsChange={() => {}}
        dragTargets={[]}
        onDragTargetsChange={() => {}}
        dragObjects={[]}
        onDragObjectsChange={() => {}}
        memoryPairs={[
          { card1Text: 'Dog', card2Text: 'Perro' },
          { card1Text: 'Cat', card2Text: 'Gato' },
        ]}
        onMemoryPairsChange={() => {}}
        timedChoiceLimit="20"
        onTimedChoiceLimitChange={() => {}}
        timedQuestions={[]}
        onTimedQuestionsChange={() => {}}
      />,
    );
    expect(gameA1Html).toContain('Consigna para el estudiante (opcional)');
    expect(gameA1Html).toContain('A1–A2');
    expect(gameA1Html).toContain('4–6 parejas');

    const gameB1Html = renderToStaticMarkup(
      <GameEditor
        isEditing={false}
        level={Level.B1}
        instructions="Choose the best answer."
        onInstructionsChange={() => {}}
        gameMechanic="timed_choice"
        onGameMechanicChange={() => {}}
        orderWordsSentences={[]}
        onOrderWordsChange={() => {}}
        matchPairs={[]}
        onMatchPairsChange={() => {}}
        dragTargets={[]}
        onDragTargetsChange={() => {}}
        dragObjects={[]}
        onDragObjectsChange={() => {}}
        memoryPairs={[]}
        onMemoryPairsChange={() => {}}
        timedChoiceLimit="20"
        onTimedChoiceLimitChange={() => {}}
        timedQuestions={[{ prompt: 'Q1', opt1: 'Yes', opt2: 'No', correct: 'opt1' }]}
        onTimedQuestionsChange={() => {}}
      />,
    );
    expect(gameB1Html).toContain('B1–B2');
    expect(gameB1Html).toContain('15–25 s');

    const spEditorHtml = renderToStaticMarkup(
      <SpeakingEditor
        prompt="Talk about school."
        onPromptChange={() => {}}
        exampleUrl=""
        onExampleUrlChange={() => {}}
        maxDuration="60"
        onMaxDurationChange={() => {}}
        rubric="Speak in complete sentences."
        onRubricChange={() => {}}
        showRubricToStudent={true}
        onShowRubricToStudentChange={() => {}}
      />,
    );
    expect(spEditorHtml).toContain('Criterios de evaluación (rúbrica, opcional)');
    expect(spEditorHtml).toContain('Mostrar criterios al estudiante');
    expect(spEditorHtml).toContain('Kids 15–45 s');

    const oqEditorHtml = renderToStaticMarkup(
      <OpenQuestionEditor
        instructions=""
        onInstructionsChange={() => {}}
        questions={[{ id: 'q1', prompt: 'Why?', rubric: 'Clear reason.', maxLength: '500' }]}
        onQuestionsChange={() => {}}
        showRubricToStudent={false}
        onShowRubricToStudentChange={() => {}}
      />,
    );
    expect(oqEditorHtml).toContain('Mostrar criterios al estudiante');

    const fbEditorHtml = renderToStaticMarkup(
      <FillBlankExamEditor
        isExam={false}
        instructions=""
        onInstructionsChange={() => {}}
        items={[
          {
            id: 'i1',
            prompt: 'She [espacio 1] home.',
            explanation: 'Con «she» se usa «is».',
            blanks: [
              {
                id: 'b1',
                options: [
                  { id: 'o1', text: 'is' },
                  { id: 'o2', text: 'are' },
                ],
                correctOptionId: 'o1',
              },
            ],
          },
        ]}
        onAddSentence={() => {}}
        onRemoveSentence={() => {}}
        recordPromptCursor={() => {}}
        hasFriendlyBlankMarker={() => true}
        onPromptChange={() => {}}
        onAddBlank={() => {}}
        onInsertBlankMarker={() => {}}
        onRemoveBlank={() => {}}
        onAddOption={() => {}}
        onRemoveOption={() => {}}
        onOptionTextChange={() => {}}
        onCorrectOptionChange={() => {}}
        onExplanationChange={() => {}}
      />,
    );
    expect(fbEditorHtml).toContain('Explicación posterior al cierre (opcional)');

    const detail: AttemptReviewDetailView = {
      attempt: {
        attemptId: 'att-rev-1',
        attemptNumber: 1,
        status: 'pending_review',
        score: null,
        stars: 0,
        finishedAt: '2026-12-16T10:02:00.000Z',
        gradedAt: null,
        retryGrantedAt: null,
        retryExtendUntil: null,
        effectiveDueAt: '2026-12-20T00:00:00.000Z',
        canGrantRetry: true,
      },
      activity: { id: 'act-1', title: 'Town Talk', type: ActivityType.speaking },
      assignment: { id: 'asg-1', dueAt: '2026-12-20T00:00:00.000Z', cancelledAt: null },
      student: { id: 'stu-1', displayName: 'Ana', ageSegment: 'kids' },
      group: { id: 'grp-1', name: 'Grupo Kids' },
      studentPortfolioCount: 0,
      items: [
        {
          id: 'act-1',
          prompt: 'Talk about your town.',
          rubricText: 'Pronunciation and vocabulary.',
          showRubricToStudent: true,
        },
      ],
      answers: {},
      structuredRubric: null,
      mediaAsset: null,
      review: null,
      attemptHistory: [],
    };
    const revHtml = renderToStaticMarkup(
      <RevisionInspectorPanel
        mobilePane="inspector"
        isLoadingDetail={false}
        isDetailError={false}
        detail={detail}
        audioUrl={null}
        audioWarning={false}
        audioFormat={null}
        audioDurationSeconds={null}
        teacherAudioUrl={null}
        teacherAudioWarning={false}
        pendingTeacherAudioId={undefined}
        isTeacherAudioBusy={false}
        maxDurationSec={60}
        scoreInput=""
        commentInput=""
        selectedStickers={[STICKER_CODES[0]]}
        rubricSelections={[]}
        allowRetry={false}
        retryExtendUntil=""
        scoreFieldError={null}
        commentFieldError={null}
        stickerLimitNotice=""
        snippetNotice=""
        snippets={[]}
        snippetsTotal={0}
        snippetsMaxLimit={50}
        isLoadingSnippets={false}
        parsedScorePreview={null}
        isManualActivity={true}
        isRetryExpiredWithoutDate={false}
        isSubmitting={false}
        activeTab="pending"
        speedGraderIndex={1}
        speedGraderTotal={1}
        hasPrev={false}
        hasNext={false}
        scoreHintId="hint"
        scoreErrorId="s-err"
        commentErrorId="c-err"
        scoreInputRef={{ current: null }}
        commentInputRef={{ current: null }}
        onRetryDetail={() => {}}
        onSubmitReview={() => {}}
        onSaveAndNext={() => {}}
        onPrevAttempt={() => {}}
        onNextAttempt={() => {}}
        onDownloadAudio={() => {}}
        onScoreInputChange={() => {}}
        onCommentInputChange={() => {}}
        onInsertSnippet={() => {}}
        onOpenManageSnippets={() => {}}
        onSelectRubricLevel={() => {}}
        onClearRubricCriterion={() => {}}
        onPendingTeacherAudioChange={() => {}}
        onTeacherAudioBusyChange={() => {}}
        onToggleSticker={() => {}}
        onAllowRetryChange={() => {}}
        onRetryExtendUntilChange={() => {}}
      />,
    );
    expect(revHtml).toContain('Pronunciation and vocabulary.');
    expect(revHtml).toContain('Visible para el estudiante');
    expect(revHtml).toContain('Sugerencia pedagógica (3 partes)');
  });

  it('SPEC-12 RF-9: portal Kids unifica etiquetas bajo Mis Misiones y Misión NN sin usar Parada ni mi ruta', () => {
    const inicioHtml = renderWithQueryClient(
      <KidsInicio
        userId="stu-1"
        name="Lucas"
        level={Level.A1}
        cards={[
          {
            id: 'asg-1',
            activity: {
              id: 'act-1',
              title: 'Daily routine',
              type: ActivityType.fill_blank,
              level: Level.A1,
              unit: null,
            },
            opensAt: '2026-12-15T00:00:00.000Z',
            dueAt: '2026-12-20T00:00:00.000Z',
            cancelledAt: null,
            effectiveDueAt: '2026-12-20T00:00:00.000Z',
            latestAttempt: null,
            canStart: true,
            canContinue: false,
            retryAvailable: false,
          },
        ]}
        activeFilter="all"
        setFilter={() => {}}
        startingCardId={null}
        onStart={() => {}}
        isLoading={false}
        hasError={false}
        onRetry={() => {}}
        gamesEnabled={false}
      />,
    );
    expect(inicioHtml).toContain('Mis Misiones');
    expect(inicioHtml).toContain('Misión 01');
    expect(inicioHtml).not.toContain('Parada 01');
    expect(inicioHtml).not.toContain('Tu ruta de expedición');

    const feedbackEmptyHtml = renderToStaticMarkup(
      <FeedbackKids
        items={[]}
        expandedHistory={{}}
        onToggleHistory={() => {}}
        onStartRetry={() => {}}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={() => {}}
      />,
    );
    expect(feedbackEmptyHtml).toContain('Ir a Mis Misiones');
    expect(feedbackEmptyHtml).not.toContain('Ir a mi ruta');
  });
});
