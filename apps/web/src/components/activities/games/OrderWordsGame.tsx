'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import {
  OrderWordsSettingsSchema,
  OrderWordsSolutionSchema,
  deterministicShuffle,
  getOrderWordsSentences,
} from '@upward-english/shared';
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { soundManager } from '../../../lib/sound';
import { GameItemVisual } from './GameItemVisual';
import type { GameMechanicRuntimeProps } from './game-hud-types';
import kidsStyles from './kids-game.module.css';
import teensStyles from './teens-game.module.css';

export function OrderWordsGame({
  config,
  initialState,
  theme = 'kids',
  soundEnabled = true,
  onEvent,
  onComplete,
  onHudChange,
}: GameMechanicRuntimeProps) {
  const parsedSettings = OrderWordsSettingsSchema.safeParse(config.settings);
  const settings = parsedSettings.success ? parsedSettings.data : null;
  const parsedSol = OrderWordsSolutionSchema.safeParse(config.answerKey?.solution);
  const solution = parsedSol.success ? parsedSol.data : undefined;

  const normalizedSentences = useMemo(
    () => getOrderWordsSentences(settings, solution),
    [settings, solution],
  );
  const isLegacy = normalizedSentences.length === 1 && Boolean(normalizedSentences[0]?.isLegacy);

  const [currentSentenceIdx, setCurrentSentenceIdx] = useState(0);
  const safeSentenceIdx =
    normalizedSentences.length === 0
      ? 0
      : Math.min(currentSentenceIdx, normalizedSentences.length - 1);
  const currentSentence = normalizedSentences[safeSentenceIdx];
  const currentSentenceId = currentSentence?.id ?? 'default';
  const originalTokens = currentSentence?.tokens ?? [];

  // Deterministic bank shuffle per sentence (RF-3, §4 Rule 5)
  const shuffledBySentence = useMemo(() => {
    const map = new Map<string, Array<{ id: string; text: string }>>();
    for (const s of normalizedSentences) {
      const seed =
        s.id +
        '-' +
        s.tokens.map((t) => t.id).join('-') +
        '-' +
        (s.expectedTokenIds.join('-') || 'seed');
      let shuffled = deterministicShuffle(s.tokens, seed);

      if (s.expectedTokenIds.length >= 2 && shuffled.length >= 2) {
        const shuffledIds = shuffled.map((t) => t.id);
        const isIdentical = shuffledIds.every((id, idx) => id === s.expectedTokenIds[idx]);
        if (isIdentical) {
          shuffled = [...shuffled].reverse();
        }
      }
      map.set(s.id, shuffled);
    }
    return map;
  }, [normalizedSentences]);

  const initialBankTokens = shuffledBySentence.get(currentSentenceId) ?? [];

  // Selected token IDs per sentence
  const [sentenceTokenIds, setSentenceTokenIds] = useState<Record<string, string[]>>(() => {
    const result: Record<string, string[]> = {};
    for (const s of normalizedSentences) {
      const validIds = new Set(s.tokens.map((t) => t.id));
      const rawSource =
        initialState?.sentenceTokenIds?.[s.id] ??
        (s.isLegacy && Array.isArray(initialState?.tokenIds) ? initialState.tokenIds : undefined);
      if (Array.isArray(rawSource)) {
        const seen = new Set<string>();
        const filtered: string[] = [];
        for (const id of rawSource) {
          if (typeof id === 'string' && validIds.has(id) && !seen.has(id)) {
            seen.add(id);
            filtered.push(id);
          }
        }
        result[s.id] = filtered;
      } else {
        result[s.id] = [];
      }
    }
    return result;
  });

  const tokenIds = sentenceTokenIds[currentSentenceId] ?? [];
  const [liveStatus, setLiveStatus] = useState<string>('');

  const totalTokensCount = useMemo(
    () => normalizedSentences.reduce((sum, s) => sum + s.tokens.length, 0),
    [normalizedSentences],
  );
  const placedTotalCount = useMemo(
    () =>
      normalizedSentences.reduce(
        (sum, s) => sum + (sentenceTokenIds[s.id]?.length ?? 0),
        0,
      ),
    [normalizedSentences, sentenceTokenIds],
  );

  useEffect(() => {
    const allPlaced = totalTokensCount > 0 && placedTotalCount >= totalTokensCount;
    onHudChange?.({
      current: placedTotalCount,
      total: Math.max(1, totalTokensCount),
      progressLabel:
        normalizedSentences.length > 1
          ? `${placedTotalCount} de ${totalTokensCount} palabras`
          : `${tokenIds.length} de ${originalTokens.length} palabras`,
      showCombo: false,
      mood: allPlaced ? 'happy' : placedTotalCount > 0 ? 'thinking' : 'idle',
      microMessage: allPlaced
        ? '¡Oración lista para comprobar!'
        : placedTotalCount > 0
          ? 'Sigue ordenando las palabras'
          : 'Ordena las palabras de la oración',
    });
  }, [
    placedTotalCount,
    totalTokensCount,
    normalizedSentences.length,
    tokenIds.length,
    originalTokens.length,
    onHudChange,
  ]);

  const tokenMap = useMemo(() => {
    const map = new Map<string, { id: string; text: string }>();
    for (const t of originalTokens) {
      map.set(t.id, t);
    }
    return map;
  }, [originalTokens]);

  // Tokens remaining in the bank for the active sentence
  const bankTokens = useMemo(() => {
    const placedSet = new Set(tokenIds);
    return initialBankTokens.filter((t) => !placedSet.has(t.id));
  }, [initialBankTokens, tokenIds]);

  const emitUpdatedSentence = (nextSentenceTokens: string[]) => {
    const nextMap = { ...sentenceTokenIds, [currentSentenceId]: nextSentenceTokens };
    setSentenceTokenIds(nextMap);
    if (isLegacy) {
      onEvent?.({ itemId: 'tokenIds', answer: nextSentenceTokens });
    } else {
      onEvent?.({ itemId: 'sentenceTokenIds', answer: nextMap });
    }
  };

  const handleAddToken = (tokenId: string) => {
    if (tokenIds.includes(tokenId)) return;
    soundManager.play('select', soundEnabled);
    const next = [...tokenIds, tokenId];
    emitUpdatedSentence(next);
    const tok = tokenMap.get(tokenId);
    setLiveStatus(`Palabra ${tok?.text ?? ''} añadida a la oración`);
  };

  const handleInsertBankToken = (tokenId: string, atIndex: number) => {
    if (tokenIds.includes(tokenId)) return;
    soundManager.play('select', soundEnabled);
    const next = [...tokenIds];
    next.splice(atIndex, 0, tokenId);
    emitUpdatedSentence(next);
    const tok = tokenMap.get(tokenId);
    setLiveStatus(`Palabra ${tok?.text ?? ''} insertada en la posición ${atIndex + 1}`);
  };

  const handleRemoveToken = (tokenId: string) => {
    soundManager.play('select', soundEnabled);
    const next = tokenIds.filter((id) => id !== tokenId);
    emitUpdatedSentence(next);
    const tok = tokenMap.get(tokenId);
    setLiveStatus(`Palabra ${tok?.text ?? ''} devuelta al banco`);
  };

  const handleMoveToken = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= tokenIds.length ||
      toIndex >= tokenIds.length
    ) {
      return;
    }
    soundManager.play('select', soundEnabled);
    const next = [...tokenIds];
    const [moved] = next.splice(fromIndex, 1);
    if (moved) {
      next.splice(toIndex, 0, moved);
      emitUpdatedSentence(next);
      const tok = tokenMap.get(moved);
      setLiveStatus(`Palabra ${tok?.text ?? ''} movida a la posición ${toIndex + 1}`);
    }
  };

  const handleComplete = () => {
    soundManager.play('complete', soundEnabled);
    if (isLegacy) {
      onComplete?.({ tokenIds });
    } else {
      onComplete?.({ sentenceTokenIds });
    }
  };

  // Sentence Line drop target
  const sentenceLineRef = useRef<HTMLDivElement>(null);
  const [isOverLine, setIsOverLine] = useState(false);

  useEffect(() => {
    const el = sentenceLineRef.current;
    if (!el) return;

    return dropTargetForElements({
      element: el,
      onDragEnter: () => setIsOverLine(true),
      onDragLeave: () => setIsOverLine(false),
      onDrop: ({ source, location, self }) => {
        setIsOverLine(false);
        if (location.current.dropTargets[0]?.element !== self.element) return;
        const data = source.data;
        if (data?.type === 'bank-token' && typeof data.tokenId === 'string') {
          handleAddToken(data.tokenId);
        }
      },
    });
  }, [currentSentenceId, sentenceTokenIds, isLegacy]);

  // Bank drop target (for dragging placed tokens back)
  const bankRef = useRef<HTMLDivElement>(null);
  const [isOverBank, setIsOverBank] = useState(false);

  useEffect(() => {
    const el = bankRef.current;
    if (!el) return;

    return dropTargetForElements({
      element: el,
      onDragEnter: () => setIsOverBank(true),
      onDragLeave: () => setIsOverBank(false),
      onDrop: ({ source }) => {
        setIsOverBank(false);
        const data = source.data;
        if (data?.type === 'placed-token' && typeof data.tokenId === 'string') {
          handleRemoveToken(data.tokenId);
        }
      },
    });
  }, [currentSentenceId, sentenceTokenIds, isLegacy]);

  const isKids = theme === 'kids';
  const isTeens = theme === 'teens';
  const styles = isTeens ? teensStyles : kidsStyles;
  const totalSentences = normalizedSentences.length;
  const completedSentencesCount = normalizedSentences.filter(
    (s) => (sentenceTokenIds[s.id]?.length ?? 0) === s.tokens.length,
  ).length;
  const hasSentenceVisual = Boolean(currentSentence?.icon || currentSentence?.imageUrl);

  return (
    <div
      data-testid="game-order-words-board"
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

      {/* Multi-sentence stepper */}
      {totalSentences > 1 && (
        <div className="mb-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`${styles.label} text-xs font-extrabold uppercase tracking-wider ${
                isKids ? 'text-amber-800' : isTeens ? '' : 'text-zinc-400'
              }`}
            >
              Oración {safeSentenceIdx + 1} de {totalSentences}
            </span>
            <span
              className={`${styles.meta} text-xs font-semibold ${isTeens ? '' : 'text-zinc-500'}`}
            >
              {completedSentencesCount} de {totalSentences} completas
            </span>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Seleccionar oración">
            {normalizedSentences.map((s, idx) => {
              const isCurrent = idx === safeSentenceIdx;
              const isDone = (sentenceTokenIds[s.id]?.length ?? 0) === s.tokens.length;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-current={isCurrent ? 'step' : undefined}
                  data-state={isCurrent ? 'selected' : isDone ? 'correct' : undefined}
                  onClick={() => {
                    setCurrentSentenceIdx(idx);
                    setLiveStatus(`Mostrando oración ${idx + 1} de ${totalSentences}`);
                  }}
                  className={`${styles.piece} min-h-12 min-w-12 px-4 py-2 rounded-xl font-bold text-xs sm:text-sm cursor-pointer transition-colors ${
                    isTeens
                      ? ''
                      : isCurrent
                        ? 'bg-amber-400 border-amber-600 text-amber-950'
                        : isDone
                          ? 'bg-emerald-100 border-emerald-400 text-emerald-900'
                          : 'bg-white border-amber-200 text-zinc-700 hover:bg-amber-50'
                  }`}
                >
                  Oración {idx + 1} {isDone ? '✓' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Visual cue for active sentence (SPEC-14 RF-9) */}
      {hasSentenceVisual && currentSentence && (
        <div
          className={`mb-5 flex items-center gap-3 rounded-2xl border p-3 ${
            isTeens
              ? 'border-[#D8C2A8] bg-[#FAF6EE]'
              : 'border-amber-300 bg-white/90'
          }`}
        >
          <GameItemVisual
            icon={currentSentence.icon}
            imageUrl={currentSentence.imageUrl}
            size="lg"
          />
          <div className="min-w-0">
            <p className={`${styles.label} text-xs font-extrabold`}>
              Pista visual de la oración
            </p>
            <p className={`${styles.meta} text-xs font-medium`}>
              Usa la imagen como guía para ordenar las palabras.
            </p>
          </div>
        </div>
      )}

      {/* Sentence Construction Line */}
      <div className="space-y-2 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            className={`${styles.label} text-xs font-extrabold uppercase tracking-wider ${
              isKids ? 'text-amber-800' : isTeens ? '' : 'text-zinc-400'
            }`}
          >
            Línea de construcción de oración:
          </h2>
          <span
            className={`${styles.meta} text-xs font-semibold ${isTeens ? '' : 'text-zinc-500'}`}
          >
            {tokenIds.length} de {originalTokens.length} palabras
          </span>
        </div>

        <div
          ref={sentenceLineRef}
          data-target={isOverLine}
          className={`${styles.zone} min-h-24 p-4 rounded-2xl border-2 border-dashed flex flex-wrap items-center gap-2.5 transition-colors ${
            isTeens
              ? tokenIds.length === 0
                ? 'justify-center'
                : ''
              : isOverLine
                ? 'border-indigo-500 ring-4 ring-indigo-200 bg-indigo-50/60 shadow-md'
                : tokenIds.length === 0
                  ? isKids
                    ? 'border-amber-300 bg-amber-50/40 justify-center'
                    : 'border-zinc-700 bg-zinc-800/40 justify-center'
                  : isKids
                    ? 'border-amber-400 bg-white shadow-inner'
                    : 'border-zinc-700 bg-zinc-800 shadow-inner'
          }`}
        >
          {tokenIds.length === 0 ? (
            <p
              className={`text-xs sm:text-sm font-semibold text-center select-none ${
                isKids
                  ? 'text-amber-950 font-medium'
                  : isTeens
                    ? 'text-[#5E3E2C] font-medium'
                    : 'text-zinc-400'
              }`}
            >
              Arrastra o toca palabras del banco hacia aquí para construir la frase.
            </p>
          ) : (
            <AnimatePresence initial={false}>
              {tokenIds.map((id, index) => {
                const token = tokenMap.get(id);
                if (!token) return null;

                return (
                  <DraggablePlacedToken
                    key={id}
                    id={id}
                    index={index}
                    text={token.text}
                    totalCount={tokenIds.length}
                    isKids={isKids}
                    isTeens={isTeens}
                    onMoveToken={handleMoveToken}
                    onInsertBankToken={handleInsertBankToken}
                    onRemoveToken={handleRemoveToken}
                  />
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </div>

      {/* Token Bank */}
      <div className="space-y-3 mb-8">
        <h2
          className={`${styles.label} text-xs font-extrabold uppercase tracking-wider ${
            isKids ? 'text-amber-800' : isTeens ? '' : 'text-zinc-400'
          }`}
        >
          Banco de palabras:
        </h2>

        <div
          ref={bankRef}
          data-target={isOverBank}
          className={`${styles.zone} flex flex-wrap gap-2.5 p-4 rounded-2xl border min-h-16 items-center transition-colors ${
            isTeens
              ? ''
              : isOverBank
                ? 'border-rose-400 ring-4 ring-rose-200 bg-rose-50/60'
                : 'bg-white/70 border-amber-200/80'
          }`}
        >
          {bankTokens.length === 0 ? (
            <p
              className={`${styles.meta} text-xs font-medium ${isTeens ? '' : 'text-zinc-400'} italic`}
            >
              Todas las palabras han sido colocadas en la oración.
            </p>
          ) : (
            bankTokens.map((token) => (
              <DraggableBankToken
                key={token.id}
                id={token.id}
                text={token.text}
                isKids={isKids}
                isTeens={isTeens}
                onAddToken={handleAddToken}
              />
            ))
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        className={`${styles.footer} pt-4 ${isTeens ? '' : 'border-t border-amber-200/60'} flex flex-wrap items-center justify-between gap-2`}
      >
        <button
          type="button"
          onClick={() => {
            emitUpdatedSentence([]);
            setLiveStatus('Orden reiniciado');
          }}
          disabled={tokenIds.length === 0}
          className={
            isTeens
              ? `${styles.secondaryBtn} text-xs disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`
              : 'min-h-12 min-w-12 px-3 text-xs font-bold text-zinc-500 hover:text-zinc-700 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer'
          }
        >
          Reiniciar orden
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {totalSentences > 1 && safeSentenceIdx > 0 && (
            <button
              type="button"
              onClick={() => setCurrentSentenceIdx(safeSentenceIdx - 1)}
              className={
                isTeens
                  ? `${styles.secondaryBtn} text-xs cursor-pointer`
                  : 'min-h-12 min-w-12 px-4 py-2 rounded-2xl border-2 border-amber-300 bg-white text-amber-950 font-bold text-xs cursor-pointer hover:bg-amber-50'
              }
            >
              ← Anterior
            </button>
          )}
          {totalSentences > 1 && safeSentenceIdx < totalSentences - 1 && (
            <button
              type="button"
              onClick={() => setCurrentSentenceIdx(safeSentenceIdx + 1)}
              className={
                isTeens
                  ? `${styles.secondaryBtn} text-xs cursor-pointer`
                  : 'min-h-12 min-w-12 px-4 py-2 rounded-2xl border-2 border-amber-300 bg-white text-amber-950 font-bold text-xs cursor-pointer hover:bg-amber-50'
              }
            >
              Siguiente oración →
            </button>
          )}
          <button
            type="button"
            onClick={handleComplete}
            className={`${styles.finish} min-h-12 min-w-12 px-6 py-3 rounded-2xl font-black text-sm shadow-md transition-transform active:scale-95 touch-manipulation cursor-pointer ${
              isKids
                ? 'bg-amber-500 hover:bg-amber-400 text-amber-950 font-black'
                : isTeens
                  ? ''
                  : 'bg-indigo-600 hover:bg-indigo-500 text-white font-bold'
            }`}
          >
            {isTeens ? 'Comprobar y finalizar' : 'Comprobar y finalizar ✨'}
          </button>
        </div>
      </div>
    </div>
  );
}

function DraggableBankToken({
  id,
  text,
  isKids,
  isTeens,
  onAddToken,
}: {
  id: string;
  text: string;
  isKids: boolean;
  isTeens: boolean;
  onAddToken: (id: string) => void;
}) {
  const styles = isTeens ? teensStyles : kidsStyles;
  const elRef = useRef<HTMLButtonElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    return draggable({
      element: el,
      getInitialData: () => ({ type: 'bank-token', tokenId: id }),
    });
  }, [id]);

  return (
    <m.button
      ref={elRef}
      type="button"
      data-testid={`game-order-bank-token-${id}`}
      onClick={() => onAddToken(id)}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : { type: 'spring', stiffness: 420, damping: 22 }
      }
      className={`${styles.piece} ${styles.word} min-h-12 min-w-12 px-4 py-2.5 rounded-2xl font-black text-sm border-2 shadow-xs transition-colors touch-manipulation cursor-grab ${
        isKids
          ? 'border-amber-300 bg-amber-200/90 text-amber-950 hover:bg-amber-300 hover:border-amber-400'
          : isTeens
            ? ''
            : 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
      }`}
    >
      <span aria-hidden="true">+ </span>
      <span lang="en">{text}</span>
    </m.button>
  );
}

function DraggablePlacedToken({
  id,
  index,
  text,
  totalCount,
  isKids,
  isTeens,
  onMoveToken,
  onInsertBankToken,
  onRemoveToken,
}: {
  id: string;
  index: number;
  text: string;
  totalCount: number;
  isKids: boolean;
  isTeens: boolean;
  onMoveToken: (fromIndex: number, toIndex: number) => void;
  onInsertBankToken: (tokenId: string, atIndex: number) => void;
  onRemoveToken: (tokenId: string) => void;
}) {
  const styles = isTeens ? teensStyles : kidsStyles;
  const elRef = useRef<HTMLDivElement>(null);
  const onMoveTokenRef = useRef(onMoveToken);
  onMoveTokenRef.current = onMoveToken;
  const onInsertBankTokenRef = useRef(onInsertBankToken);
  onInsertBankTokenRef.current = onInsertBankToken;
  const [isOver, setIsOver] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    const cleanupDraggable = draggable({
      element: el,
      getInitialData: () => ({ type: 'placed-token', index, tokenId: id }),
    });

    const cleanupDropTarget = dropTargetForElements({
      element: el,
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source }) => {
        setIsOver(false);
        const data = source.data;
        if (data?.type === 'placed-token' && typeof data.index === 'number') {
          onMoveTokenRef.current(data.index, index);
        } else if (data?.type === 'bank-token' && typeof data.tokenId === 'string') {
          onInsertBankTokenRef.current(data.tokenId, index);
        }
      },
    });

    return () => {
      cleanupDraggable();
      cleanupDropTarget();
    };
  }, [id, index]);

  return (
    <m.div
      ref={elRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, scale: isOver && !isTeens && !prefersReducedMotion ? 1.05 : 1 }}
      exit={{ opacity: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : { type: 'spring', stiffness: 400, damping: 24 }
      }
      data-state="selected"
      data-target={isOver}
      className={`${styles.piece} group inline-flex items-center gap-1 rounded-xl border ${isTeens ? 'px-3 py-1.5' : 'px-3 py-2'} shadow-xs transition-colors cursor-grab ${
        isOver && !isTeens ? 'ring-2 ring-indigo-500' : ''
      } ${
        isKids
          ? 'bg-amber-100 border-amber-300'
          : isTeens
            ? ''
            : 'bg-zinc-700 border-zinc-600'
      }`}
    >
      <span
        className={`text-xs font-mono font-bold mr-1 select-none tabular-nums ${
          isKids ? 'text-amber-700' : isTeens ? 'text-[#5E3E2C]' : 'text-zinc-300'
        }`}
      >
        #{index + 1}
      </span>
      <span
        lang="en"
        className={`text-sm sm:text-base font-extrabold ${
          isKids ? 'text-amber-950' : isTeens ? 'text-[#2B150A]' : 'text-zinc-100'
        }`}
      >
        {text}
      </span>

      {/* Reorder Left */}
      {index > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMoveToken(index, index - 1);
          }}
          className={
            isTeens
              ? `${styles.iconBtn} text-sm font-bold text-[#5E3E2C] hover:text-[#2B150A] cursor-pointer`
              : 'min-h-12 min-w-12 inline-flex items-center justify-center text-xs text-amber-700 hover:text-amber-950 p-1 font-bold rounded-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500'
          }
          title="Mover a la izquierda"
          aria-label={`Mover ${text} a la izquierda`}
        >
          ←
        </button>
      )}

      {/* Reorder Right */}
      {index < totalCount - 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onMoveToken(index, index + 1);
          }}
          className={
            isTeens
              ? `${styles.iconBtn} text-sm font-bold text-[#5E3E2C] hover:text-[#2B150A] cursor-pointer`
              : 'min-h-12 min-w-12 inline-flex items-center justify-center text-xs text-amber-700 hover:text-amber-950 p-1 font-bold rounded-md cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500'
          }
          title="Mover a la derecha"
          aria-label={`Mover ${text} a la derecha`}
        >
          →
        </button>
      )}

      {/* Remove */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRemoveToken(id);
        }}
        className={
          isTeens
            ? `${styles.iconBtn} text-xs font-bold text-[#831712] hover:bg-[#FDECE9] ml-0.5 cursor-pointer`
            : 'min-h-12 min-w-12 inline-flex items-center justify-center text-xs text-rose-600 hover:text-rose-800 font-black p-1 rounded-md ml-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-rose-500'
        }
        title="Devolver al banco"
        aria-label={`Devolver ${text} al banco`}
      >
        ✕
      </button>
    </m.div>
  );
}

export default OrderWordsGame;
