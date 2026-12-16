'use client';

import React, { useState, useCallback } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import {
  ActivityRuntimeProps,
  GamePublicConfig,
  GameAnswers,
  GameMechanic,
  calculateMatchScore,
  calculateOrderWordsScore,
  calculateMultiOrderWordsScore,
  calculateDragDropScore,
  calculateTimedChoiceScore,
  getOrderWordsSentences,
  reconstructMemoryPlays,
  scoreToGameStars,
  getGameMotivationMessage,
  AgeSegment,
  MatchSolutionSchema,
  OrderWordsSettingsSchema,
  OrderWordsSolutionSchema,
  DragDropSolutionSchema,
  MemorySettingsSchema,
  MemorySolutionSchema,
  TimedChoiceSolutionSchema,
} from '@upward-english/shared';

import { MatchGame } from './games/MatchGame';
import { OrderWordsGame } from './games/OrderWordsGame';
import { DragDropGame } from './games/DragDropGame';
import { MemoryGame } from './games/MemoryGame';
import { TimedChoiceGame } from './games/TimedChoiceGame';
import { GameHud } from './games/GameHud';
import type { GameHudState, GameMechanicRuntimeProps } from './games/game-hud-types';
import { speechSegments } from '../../lib/speech';
import { ListenButton } from '../listen-button';
import kidsStyles from './games/kids-game.module.css';
import teensStyles from './games/teens-game.module.css';

export interface SimulatedResult {
  score: number;
  stars: number;
  message: string;
}

const INITIAL_HUD_STATE: GameHudState = {
  current: 0,
  total: 1,
  progressLabel: '0 / 1',
  showCombo: false,
  mood: 'idle',
};

export function GameRenderer(props: ActivityRuntimeProps<GamePublicConfig, GameAnswers>) {
  const { config, previewMode = false, onComplete } = props;
  const [simulatedResult, setSimulatedResult] = useState<SimulatedResult | null>(null);
  const [hudState, setHudState] = useState<GameHudState>(INITIAL_HUD_STATE);

  const handleHudChange = useCallback((nextHud: GameHudState) => {
    setHudState(nextHud);
  }, []);

  // In previewMode, simulate scoring in-memory without making network calls
  const handlePreviewComplete = (finalAnswers: GameAnswers) => {
    let fraction = 0;
    const mechanic = config.mechanic;
    const solution = config.answerKey?.solution;

    if (mechanic === GameMechanic.match && solution) {
      const parsedSol = MatchSolutionSchema.safeParse(solution);
      if (parsedSol.success) {
        fraction = calculateMatchScore(parsedSol.data.pairs, finalAnswers.pairs || {});
      }
    } else if (mechanic === GameMechanic.order_words && solution) {
      const parsedSettings = OrderWordsSettingsSchema.safeParse(config.settings);
      const parsedSol = OrderWordsSolutionSchema.safeParse(solution);
      if (parsedSettings.success && parsedSol.success) {
        const normalized = getOrderWordsSentences(parsedSettings.data, parsedSol.data);
        const first = normalized[0];
        if (normalized.length === 1 && first?.isLegacy) {
          fraction = calculateOrderWordsScore(
            first.tokens,
            first.expectedTokenIds,
            finalAnswers.tokenIds || [],
          );
        } else {
          fraction = calculateMultiOrderWordsScore(
            normalized,
            finalAnswers.sentenceTokenIds || {},
          );
        }
      }
    } else if (mechanic === GameMechanic.drag_drop && solution) {
      const parsedSol = DragDropSolutionSchema.safeParse(solution);
      if (parsedSol.success) {
        fraction = calculateDragDropScore(
          parsedSol.data.placements,
          finalAnswers.placements || {},
        );
      }
    } else if (mechanic === GameMechanic.memory && solution) {
      const parsedSettings = MemorySettingsSchema.safeParse(config.settings);
      const parsedSol = MemorySolutionSchema.safeParse(solution);
      if (parsedSettings.success && parsedSol.success) {
        const recon = reconstructMemoryPlays(
          parsedSettings.data.cards,
          parsedSol.data.pairs,
          finalAnswers.selections || [],
        );
        fraction = recon.fraction;
      }
    } else if (mechanic === GameMechanic.timed_choice && solution) {
      const parsedSol = TimedChoiceSolutionSchema.safeParse(solution);
      if (parsedSol.success) {
        fraction = calculateTimedChoiceScore(
          parsedSol.data.choices,
          finalAnswers.choices || {},
        );
      }
    }

    const score = Math.round(fraction * 5 * 10) / 10;
    const stars = scoreToGameStars(score);
    const ageSegment = props.theme === 'teens' ? AgeSegment.teens : AgeSegment.kids;
    const message = getGameMotivationMessage(score, ageSegment);

    setSimulatedResult({
      score,
      stars,
      message,
    });

    onComplete?.(finalAnswers);
  };

  const effectiveTheme: 'kids' | 'teens' = props.theme === 'teens' ? 'teens' : 'kids';
  const isKids = effectiveTheme === 'kids';
  const isTeens = effectiveTheme === 'teens';
  const styles = isTeens ? teensStyles : kidsStyles;

  const runtimeProps: GameMechanicRuntimeProps = {
    ...props,
    theme: effectiveTheme,
    onComplete: previewMode ? handlePreviewComplete : onComplete,
    onHudChange: handleHudChange,
  };

  const renderGame = () => {
    switch (config.mechanic) {
      case GameMechanic.match:
        return <MatchGame {...runtimeProps} />;
      case GameMechanic.order_words:
        return <OrderWordsGame {...runtimeProps} />;
      case GameMechanic.drag_drop:
        return <DragDropGame {...runtimeProps} />;
      case GameMechanic.memory:
        return <MemoryGame {...runtimeProps} />;
      case GameMechanic.timed_choice:
        return <TimedChoiceGame {...runtimeProps} />;
      default:
        return (
          <div className="p-8 text-center text-zinc-500 font-semibold">
            Mecánica de juego no reconocida: {String(config?.mechanic)}
          </div>
        );
    }
  };

  const promptToSpeak = config.instructions?.trim() ?? '';

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div
          className={isKids ? `${kidsStyles.theme} w-full` : `${teensStyles.theme} w-full`}
          data-theme={effectiveTheme}
        >
          {promptToSpeak && (
            <div
              className={`${styles.instructions} mb-4 flex items-center justify-between gap-3 ${
                isTeens ? '' : 'p-3.5 bg-amber-50/80 rounded-2xl border border-amber-200/80'
              }`}
            >
              <p
                className={
                  isTeens
                    ? 'text-base font-semibold text-[#2B150A]'
                    : 'text-sm font-bold text-amber-950'
                }
              >
                {speechSegments(promptToSpeak).map(({ text, lang }, index) => (
                  <React.Fragment key={`${lang}-${index}`}>
                    {index > 0 && ' '}
                    <span lang={lang}>{text}</span>
                  </React.Fragment>
                ))}
              </p>
              {isKids ? <ListenButton text={promptToSpeak} /> : null}
            </div>
          )}

          {previewMode && (
            <div className="mb-4 space-y-2">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-950 text-xs font-bold text-center shadow-xs">
                Modo de prueba — este intento no se guarda
              </div>
              {simulatedResult && (
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 flex items-center justify-between shadow-xs">
                  <div>
                    <p className="text-xs font-black uppercase tracking-wider text-emerald-800">
                      Resultado de prueba:
                    </p>
                    <p className="text-base font-extrabold">{simulatedResult.message}</p>
                  </div>
                  <div className="text-right">
                    <div className="text-amber-500 text-xl font-bold">
                      {'★'.repeat(simulatedResult.stars) + '☆'.repeat(3 - simulatedResult.stars)}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <GameHud hud={hudState} theme={effectiveTheme} />

          {renderGame()}
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}

export default GameRenderer;
