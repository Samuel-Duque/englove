import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { ActivityType, AgeSegment, AttemptStatus, GameMechanic } from '@upward-english/shared';
import {
  clearConversionWarnings,
  getConversionWarnings,
  isConvertibleGameMechanic,
  mapGameConversionErrorMessage,
  setConversionWarnings,
} from './game-conversion-ui';
import { ApiError } from './api';
import { CompletionReceiptView } from '../app/(student)/actividad/[attemptId]/runner/AttemptReceiptView';
import { ProgresoKids } from '../app/(student)/progreso/progreso-kids';
import { ProgresoTeens } from '../app/(student)/progreso/progreso-teens';
import {
  buildBalancedTeams,
  containsHtmlTags,
  formatTimerClock,
} from '../app/(teacher)/grupos/[id]/components/toolkit-helpers';
import { GroupToolkitTab } from '../app/(teacher)/grupos/[id]/components/GroupToolkitTab';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'aria-label'?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('SPEC-21 UI helpers y componentes', () => {
  it('SPEC-21 RF-4: helpers de conversión en memoria y mapeo de errores', () => {
    expect(isConvertibleGameMechanic(GameMechanic.match)).toBe(true);
    expect(isConvertibleGameMechanic(GameMechanic.memory)).toBe(true);
    expect(isConvertibleGameMechanic(GameMechanic.timed_choice)).toBe(true);
    expect(isConvertibleGameMechanic(GameMechanic.drag_drop)).toBe(true);
    expect(isConvertibleGameMechanic(GameMechanic.order_words)).toBe(false);
    expect(isConvertibleGameMechanic(null)).toBe(false);

    setConversionWarnings('act-1', ['Revisa los distractores.']);
    expect(getConversionWarnings('act-1')).toEqual(['Revisa los distractores.']);
    clearConversionWarnings('act-1');
    expect(getConversionWarnings('act-1')).toEqual([]);

    expect(
      mapGameConversionErrorMessage(
        new ApiError(422, 'GAME_CONVERSION_INCOMPATIBLE', 'raw message'),
      ),
    ).toContain('no se puede convertir');
    expect(
      mapGameConversionErrorMessage(
        new ApiError(422, 'INVALID_MEDIA_REFERENCE', 'raw message'),
      ),
    ).toContain('copiar una de las imágenes');
  });

  it('SPEC-21 RF-5: botón Repasar solo las que fallé aparece en match con errores y se oculta en memory y 0 errores', () => {
    const l1 = U(1);
    const l2 = U(2);
    const r1 = U(11);
    const r2 = U(12);
    const matchConfig = {
      mechanic: GameMechanic.match,
      settings: {
        left: [{ id: l1, text: 'Dog' }, { id: l2, text: 'Cat' }],
        right: [{ id: r1, text: 'Perro' }, { id: r2, text: 'Gato' }],
      },
      answerKey: { solution: { pairs: { [l1]: r1, [l2]: r2 } } },
    };

    const withErrorHtml = renderToStaticMarkup(
      <CompletionReceiptView
        completion={{
          attempt: {
            id: 'att-1',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 2.5,
            stars: 1,
          },
          correction: {
            [l1]: { correct: false, expected: r1, submitted: r2 },
            [l2]: { correct: true, expected: r2, submitted: r2 },
          },
          newBadges: [],
        }}
        activityType={ActivityType.game}
        activityConfig={matchConfig}
        answers={{ pairs: { [l1]: r2, [l2]: r2 } }}
        isKids={true}
        isGame={true}
        returnHref="/juegos"
        onPlayAgain={() => {}}
        isPlayAgainPending={false}
      />,
    );
    expect(withErrorHtml).toContain('data-testid="student-game-review-errors-btn"');
    expect(withErrorHtml).toContain('Repasar solo las que fallé (1)');

    const noErrorHtml = renderToStaticMarkup(
      <CompletionReceiptView
        completion={{
          attempt: {
            id: 'att-2',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 5.0,
            stars: 3,
          },
          correction: {
            [l1]: { correct: true, expected: r1, submitted: r1 },
            [l2]: { correct: true, expected: r2, submitted: r2 },
          },
          newBadges: [],
        }}
        activityType={ActivityType.game}
        activityConfig={matchConfig}
        answers={{ pairs: { [l1]: r1, [l2]: r2 } }}
        isKids={false}
        isGame={true}
        returnHref="/juegos"
        onPlayAgain={() => {}}
        isPlayAgainPending={false}
      />,
    );
    expect(noErrorHtml).not.toContain('student-game-review-errors-btn');

    const memoryHtml = renderToStaticMarkup(
      <CompletionReceiptView
        completion={{
          attempt: {
            id: 'att-3',
            attemptNumber: 1,
            status: AttemptStatus.graded,
            score: 2.5,
            stars: 1,
          },
          correction: { summary: { foundPairs: 1, totalPairs: 2, failedSelections: 2 } },
          newBadges: [],
        }}
        activityType={ActivityType.game}
        activityConfig={{
          mechanic: GameMechanic.memory,
          settings: {
            cards: [
              { id: U(21), text: 'A' },
              { id: U(22), text: 'B' },
              { id: U(23), text: 'C' },
              { id: U(24), text: 'D' },
            ],
          },
          answerKey: { solution: { pairs: [[U(21), U(22)], [U(23), U(24)]] } },
        }}
        isKids={true}
        isGame={true}
        returnHref="/juegos"
        onPlayAgain={() => {}}
        isPlayAgainPending={false}
      />,
    );
    expect(memoryHtml).not.toContain('student-game-review-errors-btn');
  });

  it('SPEC-21 RF-6: tarjeta de meta semanal en /progreso (Kids y Teens) usa progressbar no punitivo', () => {
    const progress = {
      activities: [],
      badges: [],
      lockedBadges: [],
      streak: {
        weeks: 2,
        forgivenessAvailable: true,
        activeWeeksSinceForgivenessUsed: 0,
        periodKey: '2026-W52',
      },
      weeklyGoal: {
        target: 3,
        completedThisWeek: 1,
        achieved: false,
        weekKey: '2026-W52',
      },
    };

    const kidsHtml = renderToStaticMarkup(<ProgresoKids progress={progress} />);
    expect(kidsHtml).toContain('data-testid="student-progress-weekly-goal"');
    expect(kidsHtml).toContain('role="progressbar"');
    expect(kidsHtml).toContain('Tu meta de esta semana: 1 de 3 misiones o juegos');
    expect(kidsHtml).toContain('solo necesita 1 actividad');

    const teensHtml = renderToStaticMarkup(<ProgresoTeens progress={progress} />);
    expect(teensHtml).toContain('data-testid="student-progress-weekly-goal"');
    expect(teensHtml).toContain('Meta semanal: 1 de 3 actividades o juegos');
    expect(teensHtml).toContain('solo exige 1 actividad');
  });

  it('SPEC-21 RF-8 y RF-9: buildBalancedTeams evita grupos de 1 y helpers de temporizador/consigna', () => {
    expect(buildBalancedTeams(['A'], 2)).toEqual([]);
    const teamOfTwo = buildBalancedTeams(['A', 'B'], 3);
    expect(teamOfTwo).toHaveLength(1);
    expect([...(teamOfTwo[0] ?? [])].sort()).toEqual(['A', 'B']);

    const teams5of2 = buildBalancedTeams(['A', 'B', 'C', 'D', 'E'], 2, () => 0);
    expect(teams5of2.every((t) => t.length >= 2)).toBe(true);
    expect(teams5of2.flat().length).toBe(5);

    const teams4of3 = buildBalancedTeams(['A', 'B', 'C', 'D'], 3, () => 0);
    expect(teams4of3.length).toBe(1);
    expect(teams4of3[0]?.length).toBe(4);

    expect(formatTimerClock(305)).toBe('05:05');
    expect(formatTimerClock(0)).toBe('00:00');
    expect(containsHtmlTags('Hello <script>alert(1)</script>')).toBe(true);
    expect(containsHtmlTags('Write 3 sentences in English.')).toBe(false);
  });

  it('SPEC-21 RF-7: GroupToolkitTab renderiza controles clave en memoria sin errores SSR', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={queryClient}>
        <GroupToolkitTab
          groupId="grp-1"
          groupName="Grupo A1"
          isActive={false}
        />
      </QueryClientProvider>,
    );
    expect(html).toContain('data-testid="teacher-toolkit-attendance"');
    expect(html).toContain('data-testid="teacher-toolkit-random-pick"');
    expect(html).toContain('data-testid="teacher-toolkit-teams-generate"');
    expect(html).toContain('data-testid="teacher-toolkit-timer-display"');
    expect(html).toContain('data-testid="teacher-toolkit-prompt-project"');
    // Confirm AgeSegment enum usage sanity
    expect(AgeSegment.kids).toBe('kids');
  });
});
