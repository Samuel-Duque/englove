'use client';

import React from 'react';
import { m, useReducedMotion } from 'motion/react';
import type { FoxMood } from './game-hud-types';

interface GameFoxMascotProps {
  mood: FoxMood;
  className?: string;
}

export function GameFoxMascot({ mood, className }: GameFoxMascotProps) {
  const prefersReducedMotion = useReducedMotion();

  const bodyAnimate = prefersReducedMotion
    ? undefined
    : mood === 'celebrating'
      ? { y: [0, -6, 0], scale: [1, 1.06, 1] }
      : mood === 'happy'
        ? { y: [0, -3, 0], scale: 1.03 }
        : mood === 'thinking'
          ? { rotate: -4 }
          : mood === 'encouraging'
            ? { rotate: [0, 3, -3, 0] }
            : { y: [0, -2, 0] };

  const bodyTransition = prefersReducedMotion
    ? { duration: 0 }
    : mood === 'celebrating'
      ? { duration: 0.5, repeat: 2, ease: 'easeOut' as const }
      : mood === 'idle'
        ? { duration: 2.8, repeat: Infinity, ease: 'easeInOut' as const }
        : { type: 'spring' as const, stiffness: 320, damping: 20 };

  return (
    <m.div
      data-testid="game-fox-mascot"
      data-mood={mood}
      aria-hidden="true"
      className={className}
      animate={bodyAnimate}
      transition={bodyTransition}
    >
      <svg
        viewBox="0 0 96 96"
        width="56"
        height="56"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="48"
          cy="48"
          r="43"
          fill="#FFF9EC"
          stroke="#C78E54"
          strokeWidth="2"
          strokeDasharray="4 4"
        />

        {/* Sparkles in celebrating mood */}
        {mood === 'celebrating' && (
          <g fill="#FFCA3A" stroke="#4A2511" strokeWidth="1.2">
            <path d="M18 22l2 4 4 2-4 2-2 4-2-4-4-2 4-2 2-4Z" />
            <path d="M77 18l1.6 3.2 3.2 1.6-3.2 1.6-1.6 3.2-1.6-3.2-3.2-1.6 3.2-1.6 1.6-3.2Z" />
          </g>
        )}

        {/* Scarf / neck */}
        <path
          d="M32 76c4-9 10-12 16-12 9 0 14 5 18 14H30"
          fill="#C6470B"
          stroke="#4A2511"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />

        {/* Head & ears */}
        <path
          d="M27 64c-6-3-11-6-15-9l7-6-2-31c0-2.5 2.5-4 4.5-2.2l19 15c5-1.2 10-1.2 15 0l19-15c2-1.8 4.5-.3 4.5 2.2l-2 31 7 6c-5 4.5-10 7.5-16 10-11 5.5-24 5.5-36-1Z"
          fill="#D65413"
          stroke="#4A2511"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        <path d="m22 23 13 10-11 8-2-18Zm52 0-13 10 11 8 2-18Z" fill="#FFD494" />
        <path
          d="M16 55c11-7 22-6 32 3 10-9 21-10 32-3-10 6.5-18 12-32 12S26 61.5 16 55Z"
          fill="#FFF2D6"
        />

        {/* Eyes per mood */}
        {mood === 'happy' || mood === 'celebrating' ? (
          <path
            d="M31 47c2.2-3 5.5-3 7.5 0m19 0c2.2-3 5.5-3 7.5 0"
            stroke="#4A2511"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        ) : mood === 'thinking' ? (
          <g fill="#2B150A">
            <circle cx="35" cy="45" r="2.8" />
            <circle cx="61" cy="45" r="2.8" />
            <path d="M31 40l7-2m19 2l7 1" stroke="#4A2511" strokeWidth="2" strokeLinecap="round" />
          </g>
        ) : mood === 'encouraging' ? (
          <g>
            <circle cx="35" cy="46" r="2.6" fill="#2B150A" />
            <circle cx="61" cy="46" r="2.6" fill="#2B150A" />
            <path d="M30 41c2-1.5 5-1.5 7 0m22 0c2-1.5 5-1.5 7 0" stroke="#4A2511" strokeWidth="1.8" strokeLinecap="round" />
          </g>
        ) : (
          <g fill="#2B150A">
            <circle cx="35" cy="46" r="2.8" />
            <circle cx="61" cy="46" r="2.8" />
            <circle cx="36" cy="45" r="0.9" fill="#FFFFFF" />
            <circle cx="62" cy="45" r="0.9" fill="#FFFFFF" />
          </g>
        )}

        {/* Cheek blush */}
        {(mood === 'happy' || mood === 'celebrating') && (
          <g fill="#F43F5E" opacity="0.28">
            <circle cx="27" cy="52" r="3.5" />
            <circle cx="69" cy="52" r="3.5" />
          </g>
        )}

        {/* Nose */}
        <path d="M44 57c1.4-2 6.6-2 8 0 .7 2-2.6 4.4-4 4.4s-4.7-2.4-4-4.4Z" fill="#2B150A" />

        {/* Mouth expression */}
        {mood === 'celebrating' || mood === 'happy' ? (
          <path
            d="M43 63c2.5 3 7.5 3 10 0"
            stroke="#4A2511"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        ) : mood === 'encouraging' ? (
          <path
            d="M44 64c2.5 1.5 5.5 1.5 8 0"
            stroke="#4A2511"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        ) : null}

        {/* Bandana */}
        <path
          d="M34 68c10 3 18 3 28 0l-6 8-8 8-8-8-6-8Z"
          fill="#FFCA3A"
          stroke="#4A2511"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <circle cx="48" cy="74" r="2.6" fill="#B9251D" />
      </svg>
    </m.div>
  );
}
