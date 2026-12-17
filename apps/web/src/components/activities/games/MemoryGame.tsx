'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import {
  MemorySettingsSchema,
  MemorySolutionSchema,
  deterministicShuffle,
} from '@upward-english/shared';
import { soundManager } from '../../../lib/sound';
import { GameItemVisual } from './GameItemVisual';
import type { FoxMood, GameMechanicRuntimeProps } from './game-hud-types';
import kidsStyles from './kids-game.module.css';
import teensStyles from './teens-game.module.css';

export function MemoryGame({
  config,
  initialState,
  theme = 'kids',
  soundEnabled = true,
  onEvent,
  onComplete,
  onHudChange,
}: GameMechanicRuntimeProps) {
  const prefersReducedMotion = useReducedMotion();
  const parsedSettings = MemorySettingsSchema.safeParse(config.settings);
  const settings = parsedSettings.success ? parsedSettings.data : null;
  const parsedSol = MemorySolutionSchema.safeParse(config.answerKey?.solution);
  const solution = parsedSol.success ? parsedSol.data : undefined;

  const originalCards = settings?.cards || [];

  // Deterministic shuffle of cards (RF-5, §4 Rule 5)
  const shuffledCards = useMemo(() => {
    const seed =
      originalCards.map((c) => c.id).join('-') +
      (solution?.pairs?.map((p) => p.join('-')).join('-') || 'seed');
    return deterministicShuffle(originalCards, seed);
  }, [originalCards, solution]);

  const pairKey = (idA: string, idB: string) => (idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`);

  const expectedPairKeys = useMemo(() => {
    const set = new Set<string>();
    if (solution?.pairs) {
      for (const [a, b] of solution.pairs) {
        set.add(pairKey(a, b));
      }
    }
    return set;
  }, [solution]);

  // Selections list: [cardA, cardB][]
  const [selections, setSelections] = useState<Array<[string, string]>>(() => {
    return initialState?.selections ? [...initialState.selections] : [];
  });

  // Reconstruct resolved pairs from selections on mount
  const resolvedCardIds = useMemo(() => {
    const resolved = new Set<string>();
    for (const tuple of selections) {
      if (Array.isArray(tuple) && tuple.length === 2) {
        const [a, b] = tuple;
        if (a && b && a !== b && expectedPairKeys.has(pairKey(a, b))) {
          resolved.add(a);
          resolved.add(b);
        }
      }
    }
    return resolved;
  }, [selections, expectedPairKeys]);

  const totalPairsCount = solution?.pairs ? solution.pairs.length : originalCards.length / 2;
  const foundPairsCount = resolvedCardIds.size / 2;
  const previewTotalSeconds = Math.min(12, Math.max(5, totalPairsCount * 2));
  const hasInitialSelections = Boolean(
    initialState?.selections && initialState.selections.length > 0,
  );

  // Current turn: cards currently flipped in this round (0, 1, or 2)
  const [isMemorizing, setIsMemorizing] = useState(
    () => !hasInitialSelections && originalCards.length > 0,
  );
  const [previewSecondsLeft, setPreviewSecondsLeft] = useState(previewTotalSeconds);
  const [activeFlippedIds, setActiveFlippedIds] = useState<string[]>([]);
  const [isLocked, setIsLocked] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string>('');
  const [combo, setCombo] = useState(0);
  const [hudMood, setHudMood] = useState<FoxMood>('idle');
  const [hudMessage, setHudMessage] = useState<string | undefined>(undefined);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    onHudChange?.({
      current: foundPairsCount,
      total: Math.max(1, totalPairsCount),
      progressLabel: `${foundPairsCount} de ${totalPairsCount} parejas`,
      combo,
      showCombo: true,
      mood: isMemorizing ? 'thinking' : hudMood,
      microMessage: isMemorizing
        ? '¡Memoriza las posiciones!'
        : hudMessage ?? 'Encuentra todas las parejas',
    });
  }, [foundPairsCount, totalPairsCount, combo, isMemorizing, hudMood, hudMessage, onHudChange]);

  // Initial memorization preview countdown before cards flip face down
  useEffect(() => {
    if (!isMemorizing) return;
    setPreviewSecondsLeft(previewTotalSeconds);
    setLiveStatus(
      `Memoriza las parejas. Las tarjetas se voltearán en ${previewTotalSeconds} segundos.`,
    );

    const timer = setInterval(() => {
      setPreviewSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => clearInterval(timer);
  }, [isMemorizing, previewTotalSeconds]);

  useEffect(() => {
    if (isMemorizing && previewSecondsLeft <= 0) {
      setIsMemorizing(false);
      setLiveStatus('¡Tiempo de memorización terminado! Ahora encuentra las parejas.');
    }
  }, [isMemorizing, previewSecondsLeft]);

  const handleStartNow = () => {
    setIsMemorizing(false);
    setPreviewSecondsLeft(0);
    setHudMood('idle');
    setHudMessage('¡Empieza a emparejar!');
    setLiveStatus('¡Comienza! Encuentra las parejas.');
  };

  const handleCardClick = (cardId: string) => {
    if (isMemorizing || isLocked) return;
    if (resolvedCardIds.has(cardId)) return;
    if (activeFlippedIds.includes(cardId)) return;

    const clickedCard = shuffledCards.find((c) => c.id === cardId);

    if (activeFlippedIds.length === 0) {
      soundManager.play('flip', soundEnabled);
      setActiveFlippedIds([cardId]);
      setHudMood('thinking');
      setHudMessage('Busca su pareja…');
      setLiveStatus(`Primera carta volteada: ${clickedCard?.text ?? ''}`);
      return;
    }

    if (activeFlippedIds.length === 1) {
      const firstCardId = activeFlippedIds[0]!;
      const firstCard = shuffledCards.find((c) => c.id === firstCardId);
      const currentTurn: [string, string] = [firstCardId, cardId];
      setActiveFlippedIds([firstCardId, cardId]);
      setIsLocked(true);

      const nextSelections = [...selections, currentTurn];
      setSelections(nextSelections);
      onEvent?.({ itemId: 'selections', answer: nextSelections });

      const isMatch = expectedPairKeys.has(pairKey(firstCardId, cardId));

      if (isMatch) {
        const nextCombo = combo + 1;
        setCombo(nextCombo);
        soundManager.play(nextCombo >= 2 ? 'combo' : 'hit', soundEnabled, {
          comboStep: nextCombo,
        });
        setIsLocked(false);
        setActiveFlippedIds([]);
        setLiveStatus(`¡Coincidencia correcta! Pareja de ${clickedCard?.text ?? ''} encontrada.`);

        if (foundPairsCount + 1 >= totalPairsCount) {
          setHudMood('celebrating');
          setHudMessage('¡Todas las parejas encontradas!');
          soundManager.play('complete', soundEnabled);
          setLiveStatus('¡Felicitaciones! Has encontrado todas las parejas.');
        } else {
          setHudMood(nextCombo >= 2 ? 'celebrating' : 'happy');
          setHudMessage(nextCombo >= 2 ? `¡Racha ×${nextCombo}!` : '¡Pareja encontrada!');
        }
      } else {
        setCombo(0);
        soundManager.play('miss', soundEnabled);
        setHudMood('encouraging');
        setHudMessage('¡Casi! Intenta otra vez');
        setLiveStatus(
          `No coinciden: ${firstCard?.text ?? ''} y ${clickedCard?.text ?? ''}. Volteando cartas.`,
        );
        // Flip back after 900 ms (SPEC-06 RF-5, SPEC-14 RF-6)
        timeoutRef.current = setTimeout(() => {
          setActiveFlippedIds([]);
          setIsLocked(false);
        }, 900);
      }
    }
  };

  const handleComplete = () => {
    soundManager.play('complete', soundEnabled);
    onComplete?.({ selections });
  };

  const isKids = theme === 'kids';
  const isTeens = theme === 'teens';
  const styles = isTeens ? teensStyles : kidsStyles;

  return (
    <div
      data-testid="game-memory-board"
      className={`${styles.board} w-full max-w-4xl mx-auto p-4 sm:p-6 rounded-3xl ${
        isKids
          ? 'bg-amber-50/70 border-2 border-amber-200'
          : isTeens
            ? ''
            : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
      }`}
    >
      {/* Screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {config.instructions && (
        <div
          className={`${styles.legacyInstructions} mb-6 p-4 rounded-2xl bg-white/80 border border-amber-200/60 shadow-xs`}
        >
          <p className="text-sm sm:text-base font-semibold text-zinc-800 leading-relaxed">
            {config.instructions}
          </p>
        </div>
      )}

      {/* Initial Memorization Preview Banner */}
      {isMemorizing && (
        <div
          role="status"
          className={`${styles.memoryBanner} mb-6 p-4 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isTeens
              ? ''
              : isKids
                ? 'border-amber-400 bg-amber-100/80 text-amber-950'
                : 'border-indigo-500 bg-indigo-950/60 text-indigo-100'
          }`}
        >
          <div className="space-y-2 flex-1 min-w-0">
            <p className="text-sm sm:text-base font-extrabold">
              Memoriza las parejas — las tarjetas se voltearán en{' '}
              <span className="tabular-nums">{previewSecondsLeft} s</span>
            </p>
            <div className={styles.memoryBannerTrack}>
              <div
                className={styles.memoryBannerFill}
                style={{ width: `${(previewSecondsLeft / previewTotalSeconds) * 100}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartNow}
            className={`${styles.memoryStartBtn} min-h-12 min-w-12 px-5 py-2.5 rounded-xl font-black text-sm shadow-xs cursor-pointer shrink-0 ${
              isTeens
                ? ''
                : isKids
                  ? 'bg-amber-500 hover:bg-amber-400 text-amber-950'
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white'
            }`}
          >
            ¡Listo, empezar ahora!
          </button>
        </div>
      )}

      {/* Grid of cards */}
      <div
        data-testid="game-memory-grid"
        className={`${styles.memoryGrid} grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4 mb-8`}
      >
        {shuffledCards.map((card) => {
          const isResolved = resolvedCardIds.has(card.id);
          const isTurnFlipped = activeFlippedIds.includes(card.id);
          const isFaceUp = isMemorizing || isResolved || isTurnFlipped;
          const isInactive = isMemorizing || isFaceUp || isLocked;

          return (
            <m.button
              key={card.id}
              type="button"
              data-testid={`game-memory-card-${card.id}`}
              aria-disabled={isInactive}
              whileTap={isInactive || prefersReducedMotion ? undefined : { scale: 0.96 }}
              animate={
                prefersReducedMotion
                  ? undefined
                  : { scale: isResolved ? 1.02 : 1 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0.1 }
                  : { type: 'spring', stiffness: 360, damping: 24 }
              }
              onClick={() => {
                if (!isInactive) {
                  handleCardClick(card.id);
                }
              }}
              data-state={
                isMemorizing
                  ? 'preview'
                  : isResolved
                    ? 'correct'
                    : isFaceUp
                      ? isLocked
                        ? 'incorrect'
                        : 'open'
                      : 'covered'
              }
              className={`${styles.piece} ${styles.card} min-h-24 sm:min-h-28 rounded-2xl p-3 border-2 font-black text-sm sm:text-base flex items-center justify-center text-center shadow-xs transition-colors touch-manipulation select-none ${
                isTeens ? 'font-bold' : 'focus:outline-none focus:ring-2 focus:ring-amber-500'
              } ${isInactive ? 'cursor-default' : 'cursor-pointer'} ${
                isTeens
                  ? ''
                  : isFaceUp
                    ? isMemorizing
                      ? 'border-amber-400 bg-white text-amber-950 ring-2 ring-amber-200'
                      : isResolved
                        ? 'border-emerald-400 bg-emerald-100/90 text-emerald-950 ring-2 ring-emerald-300'
                        : 'border-amber-400 bg-amber-100 text-amber-950 ring-4 ring-amber-300'
                    : isKids
                      ? 'border-amber-400 bg-gradient-to-br from-amber-400 to-amber-500 text-amber-950'
                      : 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-750'
              }`}
              aria-label={isFaceUp ? card.text : 'Tarjeta oculta'}
            >
              <AnimatePresence mode="wait" initial={false}>
                {isFaceUp ? (
                  <m.div
                    key="face-up"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { rotateY: 90, opacity: 0.35 }
                    }
                    animate={{ rotateY: 0, opacity: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { rotateY: -90, opacity: 0.35 }
                    }
                    transition={{ duration: prefersReducedMotion ? 0.12 : 0.18, ease: 'easeOut' }}
                    className="flex flex-col items-center gap-1.5"
                  >
                    <GameItemVisual icon={card.icon} imageUrl={card.imageUrl} size="md" />
                    <span lang="en">{card.text}</span>
                    {!isMemorizing && isResolved && (
                      <span className="text-xs" aria-hidden="true">
                        ✓
                      </span>
                    )}
                    {!isMemorizing && isLocked && !isResolved && (
                      <span className="text-xs" aria-hidden="true">
                        ✕
                      </span>
                    )}
                  </m.div>
                ) : (
                  <m.div
                    key="face-down"
                    initial={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { rotateY: -90, opacity: 0.35 }
                    }
                    animate={{ rotateY: 0, opacity: 1 }}
                    exit={
                      prefersReducedMotion
                        ? { opacity: 0 }
                        : { rotateY: 90, opacity: 0.35 }
                    }
                    transition={{ duration: prefersReducedMotion ? 0.12 : 0.18, ease: 'easeOut' }}
                    className="flex items-center justify-center"
                  >
                    {isTeens ? (
                      <svg
                        width="28"
                        height="28"
                        viewBox="0 0 28 28"
                        fill="none"
                        aria-hidden="true"
                        className="text-[#5E3E2C]"
                      >
                        <circle
                          cx="14"
                          cy="14"
                          r="10.5"
                          stroke="currentColor"
                          strokeWidth="1.75"
                        />
                        <path
                          d="M14 7.5L16.7 14L14 20.5L11.3 14L14 7.5Z"
                          stroke="#C6470B"
                          strokeWidth="1.6"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : (
                      <span className="text-2xl" aria-hidden="true">
                        {isKids ? '🧭' : '❓'}
                      </span>
                    )}
                  </m.div>
                )}
              </AnimatePresence>
            </m.button>
          );
        })}
      </div>

      {/* Footer */}
      <div
        className={`${styles.footer} pt-4 ${isTeens ? '' : 'border-t border-amber-200/60'} flex items-center justify-between`}
      >
        <p className={`${styles.meta} text-xs font-semibold ${isTeens ? '' : 'text-zinc-500'}`}>
          Parejas encontradas: {foundPairsCount} de {totalPairsCount} · Turnos jugados:{' '}
          {selections.length}
        </p>

        <button
          type="button"
          onClick={handleComplete}
          disabled={isMemorizing}
          className={`${styles.finish} min-h-12 min-w-12 px-6 py-3 rounded-2xl font-black text-sm shadow-md transition-transform active:scale-95 touch-manipulation cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
            isKids
              ? 'bg-amber-500 hover:bg-amber-400 text-amber-950 font-black'
              : isTeens
                ? ''
                : 'bg-indigo-600 hover:bg-indigo-500 text-white font-bold'
          }`}
        >
          {isTeens ? 'Finalizar memoria' : 'Finalizar juego de memoria ✨'}
        </button>
      </div>
    </div>
  );
}

export default MemoryGame;
