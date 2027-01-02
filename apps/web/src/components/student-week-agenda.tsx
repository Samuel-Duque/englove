'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarClock } from 'lucide-react';
import type { AssignmentCard } from '@upward-english/shared';
import styles from './student-week-agenda.module.css';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const GRACE_MS = 24 * 60 * 60 * 1000;

const shortDueFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export interface StudentWeekAgendaProps {
  variant: 'kids' | 'teens';
  cards: ReadonlyArray<AssignmentCard>;
  startingCardId: string | null;
  onStart: (assignmentId: string) => void;
}

export function StudentWeekAgenda({
  variant,
  cards,
  startingCardId,
  onStart,
}: StudentWeekAgendaProps) {
  const isKids = variant === 'kids';

  const upcoming = useMemo(() => {
    const now = Date.now();
    const horizon = now + SEVEN_DAYS_MS;

    return cards
      .filter((card) => card.canStart || card.canContinue)
      .filter((card) => {
        const dueMs = new Date(card.effectiveDueAt || card.dueAt).getTime();
        if (!Number.isFinite(dueMs)) return false;
        return dueMs + GRACE_MS >= now && dueMs <= horizon;
      })
      .sort(
        (a, b) =>
          new Date(a.effectiveDueAt || a.dueAt).getTime() -
          new Date(b.effectiveDueAt || b.dueAt).getTime(),
      )
      .slice(0, 5);
  }, [cards]);

  if (upcoming.length === 0) {
    return null;
  }

  const heading = isKids ? 'Tu semana de misiones' : 'Agenda de esta semana';
  const headingId = isKids ? 'kids-week-agenda-title' : 'teens-week-agenda-title';

  return (
    <section
      className={`${styles.section} ${!isKids ? styles.sectionTeens : ''}`}
      aria-labelledby={headingId}
      data-testid="student-home-week-agenda"
    >
      <div className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          <CalendarClock size={19} aria-hidden="true" />
          {heading}
        </h2>
      </div>

      <div className={styles.list}>
        {upcoming.map((card) => {
          const due = new Date(card.effectiveDueAt || card.dueAt);
          const attempt = card.latestAttempt;
          return (
            <div
              key={card.id}
              className={`${styles.row} ${!isKids ? styles.rowTeens : ''}`}
              data-testid="student-home-week-agenda-item"
            >
              <div className={styles.info}>
                <span lang="en" className={styles.itemTitle}>
                  {card.activity.title}
                </span>
                <span className={styles.meta}>
                  Fecha límite: <time dateTime={due.toISOString()}>{shortDueFormatter.format(due)}</time>
                </span>
              </div>

              {card.canContinue && attempt ? (
                <Link
                  href={`/actividad/${attempt.id}`}
                  className={`${isKids ? 'kids-button' : 'teens-button'} ${styles.action}`}
                  data-tone="red"
                >
                  Continuar <ArrowRight size={16} aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={startingCardId !== null}
                  className={`${isKids ? 'kids-button' : 'teens-button'} ${styles.action}`}
                  data-tone="orange"
                  onClick={() => onStart(card.id)}
                >
                  {startingCardId === card.id ? 'Iniciando…' : 'Empezar'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
