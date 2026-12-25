'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, ChevronUp, Star } from 'lucide-react';
import type { AssignmentCard, UnitProgressSummary } from '@upward-english/shared';
import { ACTIVITY_TYPE_LABELS } from '../lib/activity-labels';
import styles from './student-unit-progress.module.css';

export interface StudentUnitProgressProps {
  variant: 'kids' | 'teens';
  unitProgress: UnitProgressSummary[];
  cards: AssignmentCard[];
  startingCardId: string | null;
  onStart: (assignmentId: string) => void;
}

function getUnitKey(entry: UnitProgressSummary): string {
  return entry.unit?.id ?? 'none';
}

export function StudentUnitProgress({
  variant,
  unitProgress,
  cards,
  startingCardId,
  onStart,
}: StudentUnitProgressProps) {
  const defaultOpenKey = (() => {
    const firstWithPending = unitProgress.find((entry) => entry.pendingCount > 0);
    return firstWithPending ? getUnitKey(firstWithPending) : null;
  })();

  const [userOpenKey, setUserOpenKey] = useState<string | null | undefined>(undefined);
  const openKey = userOpenKey !== undefined ? userOpenKey : defaultOpenKey;

  if (unitProgress.length === 0) {
    return null;
  }

  const isKids = variant === 'kids';
  const sectionTitle = isKids ? 'Tus unidades' : 'Unidades del curso';
  const buttonClass = isKids ? 'kids-button' : 'teens-button';

  return (
    <section
      className={styles.section}
      data-testid="student-unit-progress-section"
      aria-labelledby="student-units-heading"
    >
      <h2 id="student-units-heading" className={styles.heading}>
        {sectionTitle}
      </h2>

      <div className={styles.list}>
        {unitProgress.map((entry) => {
          const key = getUnitKey(entry);
          const isOpen = openKey === key;
          const panelId = `student-unit-panel-${key}`;
          const isCompleted =
            entry.totalCount > 0 && entry.completedCount >= entry.totalCount;
          const percent =
            entry.totalCount > 0
              ? Math.min(100, Math.round((entry.completedCount / entry.totalCount) * 100))
              : 0;
          const unitLabel = entry.unit ? entry.unit.title : 'Sin unidad';
          const unitCards = cards.filter((card) => {
            if (entry.unit === null) return card.activity.unit === null;
            return card.activity.unit?.id === entry.unit.id;
          });

          return (
            <article
              key={key}
              className={`${styles.item} ${isKids ? styles.kidsItem : styles.teensItem}`}
            >
              <button
                type="button"
                className={styles.trigger}
                aria-expanded={isOpen}
                aria-controls={panelId}
                data-testid={`student-unit-accordion-${key}`}
                onClick={() => setUserOpenKey(isOpen ? null : key)}
              >
                <div className={styles.triggerMain}>
                  <div className={styles.titleRow}>
                    <span className={styles.unitTitle}>
                      {entry.unit ? (
                        <span lang="en">{unitLabel}</span>
                      ) : (
                        unitLabel
                      )}
                    </span>
                    {isCompleted ? (
                      <span className={styles.doneBadge}>
                        {isKids ? (
                          <Star size={14} aria-hidden="true" />
                        ) : (
                          <CheckCircle2 size={14} aria-hidden="true" />
                        )}
                        Completada
                      </span>
                    ) : entry.pendingCount > 0 ? (
                      <span className={styles.pendingBadge}>
                        {entry.pendingCount}{' '}
                        {entry.pendingCount === 1 ? 'pendiente' : 'pendientes'}
                      </span>
                    ) : null}
                  </div>

                  <div className={styles.progressRow}>
                    <div
                      className={styles.progressTrack}
                      role="progressbar"
                      aria-valuenow={entry.completedCount}
                      aria-valuemin={0}
                      aria-valuemax={entry.totalCount}
                      aria-label={`Avance en ${unitLabel}: ${entry.completedCount} de ${entry.totalCount} completadas`}
                    >
                      <div
                        className={`${styles.progressFill} ${isCompleted ? styles.progressFillDone : ''}`}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className={styles.progressText}>
                      {entry.completedCount} de {entry.totalCount} completadas
                    </span>
                  </div>
                </div>

                <span className={styles.chevronWrap} aria-hidden="true">
                  {isOpen ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                </span>
              </button>

              <div
                id={panelId}
                data-testid={`student-unit-panel-${key}`}
                hidden={!isOpen}
                className={styles.panel}
              >
                {unitCards.length > 0 ? (
                  <ul className={styles.taskList}>
                    {unitCards.map((card) => {
                      const attempt = card.latestAttempt;
                      return (
                        <li key={card.id} className={styles.taskRow}>
                          <div className={styles.taskInfo}>
                            <span className={styles.taskTitle} lang="en">
                              {card.activity.title}
                            </span>
                            <span className={styles.taskMeta}>
                              {ACTIVITY_TYPE_LABELS[card.activity.type]} · Nivel {card.activity.level}
                            </span>
                          </div>
                          {card.canContinue && attempt ? (
                            <Link
                              href={`/actividad/${attempt.id}`}
                              className={buttonClass}
                              data-tone="red"
                            >
                              Continuar
                            </Link>
                          ) : card.canStart ? (
                            <button
                              type="button"
                              className={buttonClass}
                              data-tone={card.retryAvailable ? 'yellow' : 'orange'}
                              disabled={startingCardId !== null}
                              onClick={() => onStart(card.id)}
                            >
                              {startingCardId === card.id
                                ? 'Iniciando…'
                                : card.retryAvailable
                                  ? 'Reintentar'
                                  : 'Empezar'}
                            </button>
                          ) : attempt ? (
                            <Link href={`/actividad/${attempt.id}`} className={buttonClass}>
                              Ver entrega
                            </Link>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className={styles.emptyPanel}>
                    {isCompleted
                      ? isKids
                        ? '¡Completaste todas las misiones de esta unidad!'
                        : 'Completaste todas las actividades de esta unidad.'
                      : 'No hay actividades pendientes en esta unidad por ahora.'}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
