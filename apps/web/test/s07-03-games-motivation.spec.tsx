import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  AgeSegment,
  GameMechanic,
  Level,
  getGameMotivationMessage,
  type StudentGameCard,
} from '@upward-english/shared';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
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

import { TeensGamesZone } from '../src/app/(student)/juegos/teens-games-zone';
import { KidsGamesCamp } from '../src/app/(student)/juegos/kids-games-camp';

function makeGameCard(index: number, bestScore: number | null, bestStars: number): StudentGameCard {
  return {
    id: `70000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    title: `Game ${index}`,
    mechanic: GameMechanic.match,
    level: Level.A2,
    expectedDurationSeconds: 180,
    minPlausibleSeconds: 15,
    bestScore,
    bestMaxScore: 5.0,
    bestStars,
    lastStars: bestStars,
    attemptsCount: bestScore === null ? 0 : 1,
    lastPlayedAt: bestScore === null ? null : '2026-11-20T12:00:00.000Z',
    status: bestScore === null ? 'not_started' : 'completed',
    inProgressAttemptId: null,
    unit: null,
  };
}

const SCORE_BANDS = [
  { score: 5.0, stars: 3 },
  { score: 4.5, stars: 3 },
  { score: 3.5, stars: 2 },
  { score: 1.5, stars: 1 },
  { score: 0.0, stars: 0 },
] as const;

const GAMES: StudentGameCard[] = [
  makeGameCard(1, null, 0),
  ...SCORE_BANDS.map((band, idx) => makeGameCard(idx + 2, band.score, band.stars)),
];

describe('S07-03: mensajes de motivación diferenciados para Teens y Kids en /juegos', () => {
  it('TeensGamesZone usa el tono Teens en las 5 bandas y no muestra textos de Kids', () => {
    const html = renderToString(
      <TeensGamesZone
        games={GAMES}
        filteredGames={GAMES}
        filter="all"
        onFilterChange={vi.fn()}
        gamesEnabled={true}
        catalogAvailable={true}
        queryError={null}
        queryErrorMessage={null}
        onRetryQuery={vi.fn()}
        isRetryingQuery={false}
        isWaitingForNetwork={false}
        actionError={null}
        onDismissActionError={vi.fn()}
        startingGameId={null}
        onStart={vi.fn()}
      />,
    );

    expect(html).toContain('Practica a tu ritmo para sumar estrellas.');

    for (const band of SCORE_BANDS) {
      const teensMsg = getGameMotivationMessage(band.score, AgeSegment.teens);
      const kidsMsg = getGameMotivationMessage(band.score, AgeSegment.kids);
      expect(html).toContain(teensMsg);
      expect(html).not.toContain(kidsMsg);
    }
  });

  it('KidsGamesCamp conserva exactamente los textos de Kids en las 5 bandas', () => {
    const html = renderToString(
      <KidsGamesCamp
        games={GAMES}
        filteredGames={GAMES}
        filter="all"
        onFilterChange={vi.fn()}
        gamesEnabled={true}
        catalogAvailable={true}
        queryError={null}
        queryErrorMessage={null}
        onRetryQuery={vi.fn()}
        isRetryingQuery={false}
        isWaitingForNetwork={false}
        actionError={null}
        onDismissActionError={vi.fn()}
        startingGameId={null}
        onStart={vi.fn()}
      />,
    );

    expect(html).toContain('¡Juega para ganar tus primeras estrellas!');

    for (const band of SCORE_BANDS) {
      const kidsMsg = getGameMotivationMessage(band.score, AgeSegment.kids);
      const teensMsg = getGameMotivationMessage(band.score, AgeSegment.teens);
      expect(html).toContain(kidsMsg);
      expect(html).not.toContain(teensMsg);
    }
  });
});
