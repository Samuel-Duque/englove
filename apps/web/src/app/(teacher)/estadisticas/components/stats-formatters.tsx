'use client';

import React from 'react';
import { ArrowDown, ArrowRight, ArrowUp } from 'lucide-react';
import { GroupStatsResponse, ScoreTrendDirection } from '@upward-english/shared';
import styles from '../estadisticas.module.css';

export type TabType = 'overview' | 'groups' | 'leaderboard' | 'games-leaderboard';
export type PeriodPreset = '7d' | '30d' | '90d' | 'custom';
export type GroupSortColumn =
  | 'studentName'
  | 'averageScore'
  | 'activeWeeksInPeriod'
  | 'currentStreakWeeks'
  | 'completionRatePercent'
  | 'timeSpentSeconds';

export const PERIOD_PRESETS: readonly PeriodPreset[] = ['7d', '30d', '90d', 'custom'];
export const TAB_ORDER: readonly TabType[] = [
  'overview',
  'groups',
  'leaderboard',
  'games-leaderboard',
];
export const TAB_META: ReadonlyArray<{ id: TabType; label: string }> = [
  { id: 'overview', label: 'Vista General' },
  { id: 'groups', label: 'Por Grupo' },
  { id: 'leaderboard', label: 'Leaderboard de Notas' },
  { id: 'games-leaderboard', label: 'Ranking de Juegos' },
];

export function isTabType(val: string | null): val is TabType {
  return (
    val === 'overview' ||
    val === 'groups' ||
    val === 'leaderboard' ||
    val === 'games-leaderboard'
  );
}

export function formatScore(score: number | null | undefined): string {
  if (score === null || score === undefined) return '—';
  return score.toFixed(1).replace('.', ',');
}

export function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0 min';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes} min`;
}

export function TrendBadge({
  direction,
  delta,
}: {
  direction: ScoreTrendDirection;
  delta: number | null;
}) {
  if (direction === 'none' || delta === null) {
    return <span className={styles.trendNone}>Sin referencia</span>;
  }
  if (direction === 'up') {
    return (
      <span className={`${styles.trendBadge} ${styles.trendUp}`}>
        <ArrowUp size={13} aria-hidden="true" />
        <span>+{delta.toFixed(1).replace('.', ',')}</span>
      </span>
    );
  }
  if (direction === 'down') {
    return (
      <span className={`${styles.trendBadge} ${styles.trendDown}`}>
        <ArrowDown size={13} aria-hidden="true" />
        <span>{delta.toFixed(1).replace('.', ',')}</span>
      </span>
    );
  }
  return (
    <span className={`${styles.trendBadge} ${styles.trendStable}`}>
      <ArrowRight size={13} aria-hidden="true" />
      <span>
        {delta >= 0
          ? `+${delta.toFixed(1).replace('.', ',')}`
          : delta.toFixed(1).replace('.', ',')}
      </span>
    </span>
  );
}

export function GroupScoreTrendChart({
  groupName,
  students,
}: {
  groupName: string;
  students: GroupStatsResponse['students'];
}) {
  const scoredStudents = students.filter(
    (s): s is typeof s & { averageScore: number } => s.averageScore !== null,
  );
  const svgWidth = 640;
  const svgHeight = 200;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotWidth = svgWidth - padLeft - padRight;
  const plotHeight = svgHeight - padTop - padBottom;

  const yForScore = (score: number) => {
    const clamped = Math.max(0, Math.min(5, score));
    return padTop + plotHeight - (clamped / 5) * plotHeight;
  };

  const thresholdY = yForScore(3.0);
  const points = scoredStudents.map((student, idx) => {
    const x =
      scoredStudents.length === 1
        ? padLeft + plotWidth / 2
        : padLeft + (idx / (scoredStudents.length - 1)) * plotWidth;
    const y = yForScore(student.averageScore);
    return {
      x,
      y,
      name: student.studentName,
      score: student.averageScore,
    };
  });

  const polylinePoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

  return (
    <section className={styles.chartCard} aria-labelledby="group-trend-chart-title">
      <div className={styles.chartHeader}>
        <div>
          <h3 id="group-trend-chart-title">Desempeño académico del grupo (0,0–5,0)</h3>
          <p className={styles.chartNote}>
            Excluye microjuegos del promedio académico · Línea punteada en 3,0 (umbral de aprobación)
          </p>
        </div>
      </div>

      {points.length === 0 ? (
        <p className={styles.chartNote}>
          Aún no hay calificaciones académicas suficientes en {groupName} para graficar.
        </p>
      ) : (
        <svg
          className={styles.chartSvg}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          role="img"
          aria-label={`Tendencia académica del grupo ${groupName} en escala 0,0 a 5,0 para ${points.length} estudiantes`}
        >
          {[0, 3, 5].map((tick) => {
            const y = yForScore(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={svgWidth - padRight}
                  y2={y}
                  stroke={tick === 3 ? '#9A7B5C' : '#E4D5C3'}
                  strokeWidth={tick === 3 ? 1.5 : 1}
                  strokeDasharray={tick === 3 ? '4 4' : undefined}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#5E3E2C"
                >
                  {tick.toFixed(1).replace('.', ',')}
                </text>
              </g>
            );
          })}
          <text
            x={svgWidth - padRight}
            y={thresholdY - 6}
            textAnchor="end"
            fontSize="10"
            fill="#5E3E2C"
          >
            Umbral 3,0
          </text>
          {points.length > 1 && (
            <polyline
              fill="none"
              stroke="#C6470B"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={polylinePoints}
            />
          )}
          {points.map((point) => (
            <g key={point.name}>
              <circle
                cx={point.x}
                cy={point.y}
                r="5"
                fill="#C6470B"
                stroke="#FFFFFF"
                strokeWidth="2"
              >
                <title>{`${point.name}: ${formatScore(point.score)}`}</title>
              </circle>
              <text
                x={point.x}
                y={svgHeight - 10}
                textAnchor="middle"
                fontSize="10"
                fill="#5E3E2C"
              >
                {point.name.split(' ')[0]}
              </text>
            </g>
          ))}
        </svg>
      )}
    </section>
  );
}
