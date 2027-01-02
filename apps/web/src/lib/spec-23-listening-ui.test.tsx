import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ActivityType, Level } from '@upward-english/shared';
import { ACTIVITY_TYPE_LABELS, getActivityTypeLabel } from './activity-labels';
import { mapActivityAudioErrorMessage } from './activity-audio-upload';
import {
  buildListeningPayload,
  parseInitialListeningData,
} from '../app/(teacher)/actividades/editor/activity-editor-helpers';
import { ListeningEditor } from '../app/(teacher)/actividades/editor/ListeningEditor';
import { ListeningRunner } from '../app/(student)/actividad/[attemptId]/runner/ListeningRunner';
import { CorrectionFeedback } from '../components/activities/CorrectionFeedback';
import { ActivityAudioPlayer } from '../components/activity-audio-player';
import { AssignmentItemAnalysisSection } from '../app/(teacher)/asignaciones/[id]/AssignmentItemAnalysisSection';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'data-testid'?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const Q1 = '11111111-1111-4111-8111-111111111101';
const Q1_A = '22222222-2222-4222-8222-222222222201';
const Q1_B = '22222222-2222-4222-8222-222222222202';
const Q2 = '11111111-1111-4111-8111-111111111102';
const Q2_T = '33333333-3333-4333-8333-333333333301';
const Q2_F = '33333333-3333-4333-8333-333333333302';
const AUDIO_ID = '44444444-4444-4444-8444-444444444401';

describe('SPEC-23 RF-6, RF-7, RF-8: UI Listening', () => {
  it('RF-8: expone etiqueta de listening y mensajes de error específicos', () => {
    expect(ACTIVITY_TYPE_LABELS[ActivityType.listening]).toBe('Comprensión auditiva (Listening)');
    expect(getActivityTypeLabel(ActivityType.listening)).toBe('Comprensión auditiva (Listening)');
    expect(mapActivityAudioErrorMessage('LISTENING_AUDIO_REQUIRED')).toContain('audio principal');
    expect(mapActivityAudioErrorMessage('AUDIO_MAX_PLAYS_REACHED')).toContain('reproducciones');
  });

  it('RF-6: parseInitialListeningData y buildListeningPayload preservan UUIDs de preguntas y opciones', () => {
    const parsed = parseInitialListeningData(
      {
        instructions: 'Listen carefully.',
        maxPlays: 3,
        transcript: 'Tom goes to school.',
        showTranscriptAfterClose: true,
        questions: [
          {
            id: Q1,
            kind: 'multiple_choice',
            prompt: 'Where does Tom go?',
            options: [
              { id: Q1_A, text: 'To school' },
              { id: Q1_B, text: 'To the moon' },
            ],
            explanation: 'He says school.',
          },
          {
            id: Q2,
            kind: 'true_false',
            prompt: 'Tom goes to the moon.',
            options: [
              { id: Q2_T, text: 'True' },
              { id: Q2_F, text: 'False' },
            ],
          },
        ],
      },
      { questions: { [Q1]: Q1_A, [Q2]: Q2_F } },
    );

    const built = buildListeningPayload({
      instructions: parsed.instructions,
      maxPlays: parsed.maxPlays,
      transcript: parsed.transcript,
      showTranscriptAfterClose: parsed.showTranscriptAfterClose,
      questions: parsed.questions,
    });

    expect(built.answerKey.questions).toEqual({ [Q1]: Q1_A, [Q2]: Q2_F });
    expect(parsed.questions[0]?.id).toBe(Q1);
    expect(parsed.questions[0]?.options[0]?.id).toBe(Q1_A);
  });

  it('RF-6: ListeningEditor renderiza controles MC/VF, selector maxPlays, transcript y aviso si falta audio', () => {
    const html = renderToStaticMarkup(
      <ListeningEditor
        instructions=""
        onInstructionsChange={vi.fn()}
        onHeaderMediaChange={vi.fn()}
        maxPlays=""
        onMaxPlaysChange={vi.fn()}
        transcript=""
        onTranscriptChange={vi.fn()}
        showTranscriptAfterClose={false}
        onShowTranscriptAfterCloseChange={vi.fn()}
        questions={[
          {
            id: Q1,
            kind: 'multiple_choice',
            prompt: 'Question 1',
            options: [
              { id: Q1_A, text: 'One' },
              { id: Q1_B, text: 'Two' },
            ],
            correctOptionId: Q1_A,
            explanation: '',
          },
        ]}
        onQuestionsChange={vi.fn()}
        totalImagesCount={0}
        totalAudiosCount={0}
        showAudioMissingWarning={true}
      />,
    );

    expect(html).toContain('data-testid="teacher-listening-editor"');
    expect(html).toContain('Agrega un audio principal');
    expect(html).toContain('data-testid="teacher-listening-add-mc"');
    expect(html).toContain('data-testid="teacher-listening-add-tf"');
    expect(html).toContain('data-testid="teacher-listening-max-plays"');
    expect(html).toContain('data-testid="teacher-listening-transcript"');
    expect(html).toContain('data-testid="teacher-listening-show-transcript"');
  });

  it('RF-7: ActivityAudioPlayer deshabilita reproducción al agotar maxPlays', () => {
    const activeHtml = renderToStaticMarkup(
      <ActivityAudioPlayer
        assetId={AUDIO_ID}
        initialUrl="https://cdn.example.com/audio.mp3"
        isKids={true}
        maxPlays={2}
        playsUsed={1}
        onPlayStart={vi.fn()}
      />,
    );
    expect(activeHtml).not.toContain('aria-disabled="true"');

    const lockedHtml = renderToStaticMarkup(
      <ActivityAudioPlayer
        assetId={AUDIO_ID}
        initialUrl="https://cdn.example.com/audio.mp3"
        isKids={true}
        maxPlays={2}
        playsUsed={2}
        onPlayStart={vi.fn()}
      />,
    );
    expect(lockedHtml).toContain('aria-disabled="true"');
    expect(lockedHtml).toContain('disabled=""');
    expect(lockedHtml).toContain('Ya usaste todas tus reproducciones');
  });

  it('RF-7: ListeningRunner muestra progreso e insignia maxPlays y CorrectionFeedback revela transcript solo cuando llega', () => {
    const config = {
      instructions: 'Escucha y responde.',
      media: {
        audioAssetId: AUDIO_ID,
        audioUrl: 'https://cdn.example.com/a.mp3',
      },
      maxPlays: 2,
      showTranscriptAfterClose: false,
      questions: [
        {
          id: Q1,
          kind: 'multiple_choice' as const,
          prompt: 'What color is the cat?',
          options: [
            { id: Q1_A, text: 'Black' },
            { id: Q1_B, text: 'White' },
          ],
        },
      ],
    };

    const runnerHtml = renderToStaticMarkup(
      <ListeningRunner
        config={config}
        answers={{ [Q1]: Q1_A }}
        attemptId="55555555-5555-4555-8555-555555555501"
        isKids={true}
        isFinished={false}
        audioPlayCount={1}
        onPlayStart={vi.fn()}
        onMaxPlaysReached={vi.fn()}
        onAnswerChange={vi.fn()}
      />,
    );

    expect(runnerHtml).toContain('data-testid="student-listening-runner"');
    expect(runnerHtml).toContain('Te quedan 1 de 2 escuchas');
    expect(runnerHtml).toContain('Respondidas 1 de 1');

    const hiddenTranscriptHtml = renderToStaticMarkup(
      <CorrectionFeedback
        correction={{ [Q1]: { correct: true } }}
        activityType={ActivityType.listening}
        activityConfig={config}
        answers={{ [Q1]: Q1_A }}
      />,
    );
    expect(hiddenTranscriptHtml).not.toContain('student-listening-transcript-toggle');
    expect(hiddenTranscriptHtml).toContain('Black');

    const revealedTranscriptHtml = renderToStaticMarkup(
      <CorrectionFeedback
        correction={{ [Q1]: { correct: true } }}
        activityType={ActivityType.listening}
        activityConfig={config}
        answers={{ [Q1]: Q1_A }}
        explanations={{ [Q1]: 'He says black cat.' }}
        transcript="The cat is black."
      />,
    );
    expect(revealedTranscriptHtml).toContain('He says black cat.');
    expect(revealedTranscriptHtml).toContain('student-listening-transcript-toggle');
    expect(revealedTranscriptHtml).toContain('The cat is black.');
  });

  it('RF-8: AssignmentItemAnalysisSection habilita diagnóstico para ActivityType.listening', () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <AssignmentItemAnalysisSection
          assignmentId="66666666-6666-4666-8666-666666666601"
          activityType={ActivityType.listening}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain('data-testid="teacher-assignment-item-analysis"');
    expect(Level.A1).toBe('A1');
  });
});
