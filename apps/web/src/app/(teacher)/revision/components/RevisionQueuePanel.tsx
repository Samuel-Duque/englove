'use client';

import React from 'react';
import { ClipboardCheck } from 'lucide-react';
import type { ReviewListItemView } from '@upward-english/shared';
import { ErrorState } from '../../../../components/error-state';
import { getActivityTypeLabel } from '../../../../lib/activity-labels';
import styles from '../revision.module.css';
import { formatBogotaDateTime, formatScore, isPendingOverdue } from './revision-helpers';

export interface RevisionQueuePanelProps {
  activeTab: 'pending' | 'graded';
  mobilePane: 'list' | 'inspector';
  currentList: ReviewListItemView[];
  selectedAttemptId: string | null;
  isFetchingLists: boolean;
  isInitialLoadingList: boolean;
  listError: Error | null;
  hasActiveFilters: boolean;
  onRefresh: () => void;
  onSelectAttempt: (attemptId: string) => void;
}

export function RevisionQueuePanel({
  activeTab,
  mobilePane,
  currentList,
  selectedAttemptId,
  isFetchingLists,
  isInitialLoadingList,
  listError,
  hasActiveFilters,
  onRefresh,
  onSelectAttempt,
}: RevisionQueuePanelProps) {
  return (
    <section
      aria-label="Cola de entregas"
      className={`${styles.queueColumn} ${mobilePane === 'inspector' ? styles.paneHiddenOnMobile : ''}`}
    >
      <div className={styles.queueHeader}>
        <span className={styles.tabular}>
          {activeTab === 'pending' ? 'Entregas por calificar' : 'Historial de calificados'} (
          {currentList.length})
        </span>
        {isFetchingLists && <span>Sincronizando…</span>}
      </div>

      {isInitialLoadingList ? (
        <div className={styles.skeletonStack} role="status">
          <span className="sr-only">Cargando entregas…</span>
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
        </div>
      ) : listError && currentList.length === 0 ? (
        <ErrorState
          variant="teacher"
          editorial
          message="No pudimos cargar las entregas de revisión."
          onRetry={onRefresh}
        />
      ) : currentList.length === 0 ? (
        <div className={styles.emptyCard}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <ClipboardCheck size={22} strokeWidth={1.75} />
          </span>
          <h2 className={styles.emptyTitle}>
            {activeTab === 'pending'
              ? 'No hay entregas pendientes'
              : 'No hay entregas calificadas'}
          </h2>
          <p className={styles.emptyDesc}>
            {hasActiveFilters
              ? 'No encontramos entregas que coincidan con los filtros seleccionados.'
              : activeTab === 'pending'
                ? 'Todas las entregas de Speaking y Pregunta abierta están al día.'
                : 'Cuando califiques entregas o tus alumnos completen actividades autocalificadas aparecerán aquí.'}
          </p>
        </div>
      ) : (
        <ul className={styles.queueList} data-testid="teacher-review-queue-list">
          {currentList.map((item) => {
            const isSelected = selectedAttemptId === item.attempt.attemptId;
            const overdue = isPendingOverdue(item);
            const submittedDate =
              formatBogotaDateTime(item.attempt.finishedAt ?? item.attempt.gradedAt) ??
              'Sin fecha';
            const formattedScore =
              item.attempt.score !== null ? formatScore(item.attempt.score) : null;
            const typeLabel = getActivityTypeLabel(item.activity.type);

            return (
              <li key={item.attempt.attemptId}>
                <button
                  type="button"
                  onClick={() => onSelectAttempt(item.attempt.attemptId)}
                  aria-current={isSelected ? 'true' : undefined}
                  data-testid={`teacher-review-queue-item-${item.attempt.attemptId}`}
                  className={styles.queueCard}
                >
                  <div className={styles.queueCardTop}>
                    <div>
                      <span className={styles.queueStudent}>{item.student.displayName}</span>
                      <div className={styles.queueGroup}>
                        {item.group.name} ·{' '}
                        {item.student.ageSegment === 'kids' ? 'Kids' : 'Teens'}
                      </div>
                    </div>
                    <span className={styles.typePill}>{typeLabel}</span>
                  </div>

                  <div className={styles.queueTitle} lang="en">
                    {item.activity.title}
                  </div>

                  <div className={styles.queueCardBottom}>
                    <span className={styles.tabular}>{submittedDate}</span>
                    {formattedScore !== null ? (
                      <span className={styles.statusBadge} data-tone="ok">
                        {formattedScore} / 5,0
                      </span>
                    ) : overdue ? (
                      <span className={styles.statusBadge} data-tone="danger">
                        Atrasada
                      </span>
                    ) : (
                      <span className={styles.statusBadge} data-tone="danger">
                        Por revisar
                      </span>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
