'use client';

import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from '../revision.module.css';

export interface SpeedGraderBarProps {
  currentIndex: number; // 1-based global index across all pages
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  isBusy: boolean;
  onPrev: () => void;
  onNext: () => void;
}

export function SpeedGraderBar({
  currentIndex,
  total,
  hasPrev,
  hasNext,
  isBusy,
  onPrev,
  onNext,
}: SpeedGraderBarProps) {
  if (total <= 0) return null;

  return (
    <div className={styles.speedGraderBar} role="navigation" aria-label="Navegación rápida entre entregas">
      <div className={styles.speedGraderMeta}>
        <span
          className={styles.speedGraderCounter}
          data-testid="teacher-review-speedgrader-counter"
          aria-live="polite"
        >
          Entrega {currentIndex > 0 ? currentIndex : '—'} de {total}
        </span>
        <span className={styles.speedGraderShortcutHint}>Atajos: Alt + ← / →</span>
      </div>

      <div className={styles.speedGraderActions}>
        <button
          type="button"
          className={styles.speedGraderBtn}
          data-testid="teacher-review-prev"
          disabled={!hasPrev || isBusy}
          onClick={onPrev}
        >
          <ChevronLeft size={16} strokeWidth={2} aria-hidden="true" />
          <span>Anterior</span>
        </button>
        <button
          type="button"
          className={styles.speedGraderBtn}
          data-testid="teacher-review-next"
          disabled={!hasNext || isBusy}
          onClick={onNext}
        >
          <span>Siguiente</span>
          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
