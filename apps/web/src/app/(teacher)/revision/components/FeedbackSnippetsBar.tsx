'use client';

import React, { useState } from 'react';
import { MessageSquarePlus, Settings2 } from 'lucide-react';
import {
  FEEDBACK_SNIPPET_CATEGORIES,
  FEEDBACK_SNIPPET_CATEGORY_LABELS,
  FeedbackSnippetCategory,
  FeedbackSnippetView,
} from '@upward-english/shared';
import styles from '../revision.module.css';

export interface FeedbackSnippetsBarProps {
  snippets: FeedbackSnippetView[];
  total: number;
  maxLimit: number;
  isLoading: boolean;
  noticeMessage: string;
  onInsertSnippet: (snippet: FeedbackSnippetView) => void;
  onOpenManageModal: () => void;
}

export function FeedbackSnippetsBar({
  snippets,
  total,
  maxLimit,
  isLoading,
  noticeMessage,
  onInsertSnippet,
  onOpenManageModal,
}: FeedbackSnippetsBarProps) {
  const [activeCategory, setActiveCategory] = useState<FeedbackSnippetCategory | 'all'>('all');

  const visibleSnippets =
    activeCategory === 'all'
      ? snippets
      : snippets.filter((snippet) => snippet.category === activeCategory);

  return (
    <div className={styles.snippetsBar} data-testid="teacher-review-snippets-bar">
      <div className={styles.snippetsHeader}>
        <span className={styles.snippetsTitle}>
          <MessageSquarePlus size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Frases rápidas</span>
          <span className={styles.tabular}>({total} / {maxLimit})</span>
        </span>
        <button
          type="button"
          className={styles.snippetsManageBtn}
          data-testid="teacher-review-snippets-manage"
          onClick={onOpenManageModal}
        >
          <Settings2 size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>Gestionar frases</span>
        </button>
      </div>

      <div className={styles.snippetsCategories} role="group" aria-label="Filtrar frases por categoría">
        <button
          type="button"
          className={styles.snippetCategoryBtn}
          aria-pressed={activeCategory === 'all'}
          onClick={() => setActiveCategory('all')}
        >
          Todas
        </button>
        {FEEDBACK_SNIPPET_CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            className={styles.snippetCategoryBtn}
            aria-pressed={activeCategory === category}
            onClick={() => setActiveCategory(category)}
          >
            {FEEDBACK_SNIPPET_CATEGORY_LABELS[category]}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className={styles.scoreHint}>Cargando frases rápidas…</p>
      ) : visibleSnippets.length === 0 ? (
        <p className={styles.scoreHint}>
          {snippets.length === 0
            ? 'Aún no tienes frases rápidas guardadas. Crea la primera desde «Gestionar frases».'
            : 'No hay frases rápidas en esta categoría.'}
        </p>
      ) : (
        <div className={styles.snippetsList}>
          {visibleSnippets.map((snippet) => (
            <button
              key={snippet.id}
              type="button"
              className={styles.snippetChip}
              data-testid="teacher-review-snippet-chip"
              title={snippet.text}
              onClick={() => onInsertSnippet(snippet)}
            >
              <span className={styles.snippetChipCategory}>
                {FEEDBACK_SNIPPET_CATEGORY_LABELS[snippet.category]}:
              </span>{' '}
              <span className={styles.snippetChipText}>{snippet.text}</span>
            </button>
          ))}
        </div>
      )}

      <p role="status" aria-live="polite" className={styles.stickerLive}>
        {noticeMessage}
      </p>
    </div>
  );
}
