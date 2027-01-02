'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  AssignmentAvailability,
  AssignmentListResponse,
  AssignmentListResponseSchema,
} from '@upward-english/shared';
import { apiFetch } from '../../../lib/api';
import { ErrorState } from '../../../components/error-state';
import {
  CalendarMode,
  availabilityLabel,
  buildCalendarCells,
  computeCalendarWindow,
  formatCalendarHeading,
  formatDayHeading,
  shiftCalendarAnchor,
  toBogotaDateKey,
} from './calendar-helpers';
import styles from './asignaciones.module.css';

const WEEKDAY_HEADERS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export interface AssignmentsCalendarViewProps {
  selectedGroup: string;
  selectedAvailability: string;
  selectedUnit: string;
}

export function AssignmentsCalendarView({
  selectedGroup,
  selectedAvailability,
  selectedUnit,
}: AssignmentsCalendarViewProps) {
  const todayKey = useMemo(() => toBogotaDateKey(new Date()), []);
  const [mode, setMode] = useState<CalendarMode>('month');
  const [anchorDateKey, setAnchorDateKey] = useState<string>(todayKey);

  const windowRange = useMemo(
    () => computeCalendarWindow(anchorDateKey, mode),
    [anchorDateKey, mode],
  );

  const calendarQuery = useQuery({
    queryKey: [
      'teacher',
      'assignments',
      'calendar',
      mode,
      windowRange.fromDateKey,
      windowRange.toDateKey,
      selectedGroup,
      selectedAvailability,
      selectedUnit,
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      params.set('from', windowRange.fromIso);
      params.set('to', windowRange.toIso);
      params.set('limit', '200');
      if (selectedGroup !== 'all') params.set('groupId', selectedGroup);
      if (selectedAvailability !== 'all') params.set('availability', selectedAvailability);
      if (selectedUnit !== 'all') params.set('unitId', selectedUnit);
      return apiFetch<AssignmentListResponse>(`/api/v1/assignments?${params.toString()}`, {
        schema: AssignmentListResponseSchema,
        signal,
      });
    },
  });

  const assignments = calendarQuery.data?.items ?? [];
  const cells = useMemo(
    () => buildCalendarCells(anchorDateKey, mode, assignments, todayKey),
    [anchorDateKey, mode, assignments, todayKey],
  );

  const heading = formatCalendarHeading(anchorDateKey, mode);

  return (
    <section className={styles.calendarSection} aria-label="Calendario de asignaciones">
      <div className={styles.calendarToolbar}>
        <div className={styles.calendarNavGroup}>
          <button
            type="button"
            className={styles.secondaryButton}
            data-testid="teacher-calendar-prev"
            aria-label={mode === 'month' ? 'Mes anterior' : 'Semana anterior'}
            onClick={() => setAnchorDateKey((prev) => shiftCalendarAnchor(prev, mode, -1))}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            Anterior
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            data-testid="teacher-calendar-today"
            onClick={() => setAnchorDateKey(todayKey)}
          >
            Hoy
          </button>
          <button
            type="button"
            className={styles.secondaryButton}
            data-testid="teacher-calendar-next"
            aria-label={mode === 'month' ? 'Mes siguiente' : 'Semana siguiente'}
            onClick={() => setAnchorDateKey((prev) => shiftCalendarAnchor(prev, mode, 1))}
          >
            Siguiente
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>

        <h2 className={styles.calendarHeading}>{heading}</h2>

        <div className={styles.calendarModeGroup} role="group" aria-label="Modo de calendario">
          <button
            type="button"
            className={styles.calendarModeBtn}
            data-testid="teacher-calendar-mode-month"
            aria-pressed={mode === 'month'}
            onClick={() => setMode('month')}
          >
            Mes
          </button>
          <button
            type="button"
            className={styles.calendarModeBtn}
            data-testid="teacher-calendar-mode-week"
            aria-pressed={mode === 'week'}
            onClick={() => setMode('week')}
          >
            Semana
          </button>
        </div>
      </div>

      <p className={styles.timezoneNote}>
        Mostrando aperturas y cierres en hora de Colombia (America/Bogota).
      </p>

      {calendarQuery.isLoading ? (
        <div role="status" className={styles.skeletonCard}>
          <span className="sr-only">Cargando calendario…</span>
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
        </div>
      ) : calendarQuery.isError ? (
        <ErrorState
          variant="teacher"
          editorial
          message="No pudimos cargar el calendario de asignaciones."
          onRetry={() => void calendarQuery.refetch()}
        />
      ) : (
        <>
          {assignments.length === 0 && (
            <div className={styles.calendarEmptyHint} role="status">
              <CalendarDays size={18} aria-hidden="true" />
              <span>No hay entregas programadas en este período con los filtros actuales.</span>
            </div>
          )}

          <div className={styles.calendarWeekdayRow} aria-hidden="true">
            {WEEKDAY_HEADERS.map((day) => (
              <div key={day} className={styles.calendarWeekdayCell}>
                {day}
              </div>
            ))}
          </div>

          <div
            className={`${styles.calendarGrid} ${mode === 'week' ? styles.calendarGridWeek : ''}`}
            data-testid="teacher-calendar-grid"
          >
            {cells.map((cell) => (
              <div
                key={cell.key}
                className={`${styles.calendarCell} ${
                  !cell.inCurrentPeriod ? styles.calendarCellMuted : ''
                } ${cell.isToday ? styles.calendarCellToday : ''}`}
              >
                <div className={styles.calendarCellHeader}>
                  <span className={styles.calendarDayNum}>
                    <span className="sr-only">{formatDayHeading(cell.dateKey)}</span>
                    <span aria-hidden="true">{cell.dayNumber}</span>
                  </span>
                  <span className={styles.calendarDayMobileLabel} aria-hidden="true">
                    {formatDayHeading(cell.dateKey)}
                  </span>
                </div>

                <div className={styles.calendarEventsList}>
                  {cell.events.map((ev) => {
                    const isDue = toBogotaDateKey(ev.dueAt) === cell.dateKey;
                    const statusLabel = availabilityLabel(ev.availability);
                    const statusClass =
                      ev.availability === AssignmentAvailability.open
                        ? styles.calendarPillOpen
                        : ev.availability === AssignmentAvailability.scheduled
                          ? styles.calendarPillScheduled
                          : ev.availability === AssignmentAvailability.cancelled
                            ? styles.calendarPillCancelled
                            : styles.calendarPillClosed;
                    return (
                      <Link
                        key={`${cell.dateKey}-${ev.id}`}
                        href={`/asignaciones/${encodeURIComponent(ev.id)}`}
                        data-testid="teacher-calendar-event"
                        className={`${styles.calendarPill} ${statusClass}`}
                      >
                        <span className={styles.calendarPillTag}>
                          {isDue ? 'Cierra' : 'Abre'} · {ev.group.name}
                        </span>
                        <span lang="en" className={styles.calendarPillTitle}>
                          {ev.activity.title}
                        </span>
                        <span className="sr-only"> ({statusLabel})</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
