'use client';

import React from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import { Flame } from 'lucide-react';
import { GameFoxMascot } from './GameFoxMascot';
import type { GameHudState } from './game-hud-types';

interface GameHudProps {
  hud: GameHudState;
  theme: 'kids' | 'teens';
}

const DEFAULT_KIDS_MESSAGE: Record<GameHudState['mood'], string> = {
  idle: '¡Vamos a jugar!',
  thinking: '¡Tú puedes lograrlo!',
  happy: '¡Genial!',
  celebrating: '¡Increíble racha!',
  encouraging: '¡Casi! Intenta otra vez',
};

export function GameHud({ hud, theme }: GameHudProps) {
  const prefersReducedMotion = useReducedMotion();
  const isKids = theme === 'kids';
  const safeTotal = Math.max(1, hud.total);
  const clampedCurrent = Math.min(safeTotal, Math.max(0, hud.current));
  const ratio = clampedCurrent / safeTotal;
  const comboCount = hud.combo ?? 0;
  const showComboBadge = Boolean(hud.showCombo) && comboCount >= 2;

  const kidsMessage = hud.microMessage || DEFAULT_KIDS_MESSAGE[hud.mood];

  if (isKids) {
    return (
      <div
        data-testid="game-hud"
        data-hud-theme="kids"
        className="mb-4 rounded-2xl border-2 border-[#4A2511] bg-[#FFF9EC] px-3.5 py-2.5 shadow-[3px_3px_0_#4A2511]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <GameFoxMascot mood={hud.mood} className="shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wide text-[#61361F]">
                Progreso
              </p>
              <p
                data-testid="game-hud-message"
                className="text-sm sm:text-base font-black text-[#2B150A] leading-tight"
              >
                {kidsMessage}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 ml-auto">
            <AnimatePresence>
              {showComboBadge && (
                <m.div
                  key={`combo-${comboCount}`}
                  data-testid="game-hud-combo"
                  initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.78, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.1 }
                      : { type: 'spring', stiffness: 420, damping: 20 }
                  }
                  className="inline-flex items-center gap-1 rounded-xl border-2 border-[#4A2511] bg-[#FFCA3A] px-2.5 py-1 text-xs font-black text-[#2B150A] tabular-nums shadow-[2px_2px_0_#4A2511]"
                >
                  <Flame size={14} strokeWidth={2.4} aria-hidden="true" className="text-[#B9251D]" />
                  <span>Racha ×{comboCount}</span>
                </m.div>
              )}
            </AnimatePresence>

            <span className="rounded-xl border border-[#C78E54] bg-white px-2.5 py-1 text-xs font-extrabold text-[#2B150A] tabular-nums">
              {`${clampedCurrent} / ${safeTotal}`}
            </span>
          </div>
        </div>

        <div
          role="progressbar"
          aria-label="Progreso"
          aria-valuenow={clampedCurrent}
          aria-valuemin={0}
          aria-valuemax={safeTotal}
          aria-valuetext={hud.progressLabel}
          className="mt-2.5 h-3 w-full overflow-hidden rounded-full border-2 border-[#4A2511] bg-[#FFF2D6]"
        >
          <m.div
            className="h-full w-full bg-[#C6470B]"
            style={{ transformOrigin: 'left' }}
            initial={false}
            animate={{ scaleX: ratio }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.25, ease: 'easeOut' }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="game-hud"
      data-hud-theme="teens"
      className="mb-4 rounded-2xl border-[1.5px] border-[#4A2511] bg-[#2B150A] px-4 py-3 text-[#FFF9EC] shadow-[0_2px_0_#4A2511]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-[#F3EADA]">
            Progreso
          </span>
          <span className="rounded-lg border border-[#9A7B5C] bg-[#3E2011] px-2.5 py-0.5 text-xs font-bold text-[#FFF9EC] tabular-nums">
            {`${clampedCurrent} / ${safeTotal}`}
          </span>
        </div>

        <AnimatePresence>
          {showComboBadge && (
            <m.div
              key={`combo-teens-${comboCount}`}
              data-testid="game-hud-combo"
              initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.84, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0.1 }
                  : { type: 'spring', stiffness: 420, damping: 22 }
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#FFCA3A] bg-[#3E2011] px-2.5 py-1 text-xs font-extrabold text-[#FFCA3A] tabular-nums"
            >
              <Flame size={14} strokeWidth={2.3} aria-hidden="true" />
              <span>Racha ×{comboCount}</span>
            </m.div>
          )}
        </AnimatePresence>
      </div>

      <div
        role="progressbar"
        aria-label="Progreso"
        aria-valuenow={clampedCurrent}
        aria-valuemin={0}
        aria-valuemax={safeTotal}
        aria-valuetext={hud.progressLabel}
        className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full border border-[#9A7B5C] bg-[#3E2011]"
      >
        <m.div
          className="h-full w-full bg-[#FFCA3A]"
          style={{ transformOrigin: 'left' }}
          initial={false}
          animate={{ scaleX: ratio }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.22, ease: 'easeOut' }}
        />
      </div>
    </div>
  );
}
