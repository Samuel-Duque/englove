'use client';

import React from 'react';
import Link from 'next/link';
import { Gamepad2 } from 'lucide-react';
import {
  GAME_MECHANIC_LABELS,
  GroupStatsResponse,
  GroupView,
  TrendComparisonMode,
} from '@upward-english/shared';
import {
  GroupScoreTrendChart,
  GroupSortColumn,
  TrendBadge,
  formatDuration,
  formatScore,
} from './stats-formatters';
import styles from '../estadisticas.module.css';

interface GroupsTabProps {
  groups: GroupView[];
  effectiveGroupId: string;
  onSelectGroupId: (groupId: string) => void;
  trendMode: TrendComparisonMode;
  onTrendModeChange: (mode: TrendComparisonMode) => void;
  groupSortBy: GroupSortColumn;
  groupSortOrder: 'asc' | 'desc';
  onToggleGroupSort: (col: GroupSortColumn) => void;
  ariaSortFor: (col: GroupSortColumn) => 'ascending' | 'descending' | 'none';
  groupData: GroupStatsResponse | null;
}

export function GroupsTab({
  groups,
  effectiveGroupId,
  onSelectGroupId,
  trendMode,
  onTrendModeChange,
  groupSortBy,
  groupSortOrder,
  onToggleGroupSort,
  ariaSortFor,
  groupData,
}: GroupsTabProps) {
  return (
    <>
      <section className={styles.filterCard} aria-label="Controles de grupo">
        <div className={styles.filterGroup}>
          <label htmlFor="stats-group-select" className={styles.filterLabel}>
            Seleccionar grupo:
          </label>
          <select
            id="stats-group-select"
            name="groupId"
            aria-label="Seleccionar grupo"
            value={effectiveGroupId}
            onChange={(e) => onSelectGroupId(e.target.value)}
            className={styles.controlSelect}
          >
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>

        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Tendencia comparada:</span>
          <div className={styles.segmented} role="group" aria-label="Modo de tendencia">
            <button
              type="button"
              aria-pressed={trendMode === '30d'}
              onClick={() => onTrendModeChange('30d')}
              className={styles.segmentButton}
            >
              Cada 30 días
            </button>
            <button
              type="button"
              aria-pressed={trendMode === '7d'}
              onClick={() => onTrendModeChange('7d')}
              className={styles.segmentButton}
            >
              Semanal (7 días)
            </button>
          </div>
        </div>

        {effectiveGroupId && (
          <Link
            href={`/grupos/${encodeURIComponent(effectiveGroupId)}?tab=calificaciones`}
            className={styles.gradebookLink}
            data-testid="stats-group-open-gradebook"
          >
            Abrir sábana de calificaciones
          </Link>
        )}
      </section>

      {groupData && (
        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Grupo</span>
            <p className={styles.kpiValue}>{groupData.group.name}</p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Total alumnos</span>
            <p className={styles.kpiValue}>{groupData.summary.studentCount}</p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Promedio grupo</span>
            <p className={`${styles.kpiValue} ${styles.kpiValueAccent}`}>
              {formatScore(groupData.summary.averageScore)}
            </p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Actividades completadas</span>
            <p className={styles.kpiValue}>
              {groupData.summary.completedAssignedCount} / {groupData.summary.assignedCount}
            </p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>% Cumplimiento</span>
            <p className={styles.kpiValue}>
              {groupData.summary.completionRatePercent !== null
                ? `${groupData.summary.completionRatePercent}%`
                : '—'}
            </p>
          </div>
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>Tiempo total</span>
            <p className={styles.kpiValue}>
              {formatDuration(groupData.summary.timeSpentSeconds)}
            </p>
          </div>
        </div>
      )}

      {groupData && (
        <GroupScoreTrendChart groupName={groupData.group.name} students={groupData.students} />
      )}

      {groupData && groupData.gamesPractice && (
        <section className={styles.calloutCard} aria-labelledby="games-practice-heading">
          <div className={styles.calloutHeader}>
            <div className={styles.calloutTitle}>
              <Gamepad2 size={18} aria-hidden="true" />
              <h3 id="games-practice-heading">Práctica en Juegos del Grupo</h3>
            </div>
            <span className={styles.calloutBadge}>
              Práctica autónoma (excluida de notas académicas)
            </span>
          </div>

          <div className={styles.miniKpiGrid}>
            <div className={styles.miniKpi}>
              <span className={styles.kpiLabel}>Partidas jugadas en el grupo</span>
              <p>{groupData.gamesPractice.totalSessions}</p>
            </div>
            <div className={styles.miniKpi}>
              <span className={styles.kpiLabel}>Juegos distintos explorados</span>
              <p>{groupData.gamesPractice.uniqueGamesPlayed}</p>
            </div>
            <div className={styles.miniKpi}>
              <span className={styles.kpiLabel}>Tiempo total de práctica</span>
              <p>{formatDuration(groupData.gamesPractice.totalPracticeTimeSeconds)}</p>
            </div>
          </div>

          {groupData.gamesPractice.byMechanic && groupData.gamesPractice.byMechanic.length > 0 && (
            <div className={styles.card}>
              <div className={styles.cardHeader}>
                <h4>Desglose por Mecánica de Juego</h4>
              </div>
              <div className={styles.tableWrap} role="region" aria-label="Desglose por Mecánica de Juego" tabIndex={0}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th scope="col">Mecánica</th>
                      <th scope="col">Partidas</th>
                      <th scope="col">Juegos distintos</th>
                      <th scope="col">Tiempo practicado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupData.gamesPractice.byMechanic.map((m) => (
                      <tr key={m.mechanic}>
                        <td>
                          <strong>{GAME_MECHANIC_LABELS[m.mechanic] ?? m.mechanic}</strong>
                        </td>
                        <td>{m.sessionsCount}</td>
                        <td>{m.uniqueGamesCount}</td>
                        <td className={styles.mutedCell}>{formatDuration(m.practiceTimeSeconds)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {groupData && (
        <section className={styles.card} aria-label="Detalle por estudiante del grupo">
          <div className={styles.tableWrap} role="region" aria-label="Detalle por estudiante del grupo" tabIndex={0}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" aria-sort={ariaSortFor('studentName')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('studentName')}
                      className={styles.sortButton}
                    >
                      <span>Alumno</span>
                      {groupSortBy === 'studentName' && (
                        <span aria-hidden="true">{groupSortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </button>
                  </th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Segmento</th>
                  <th scope="col" aria-sort={ariaSortFor('averageScore')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('averageScore')}
                      className={styles.sortButton}
                    >
                      <span>Promedio</span>
                      {groupSortBy === 'averageScore' && (
                        <span aria-hidden="true">{groupSortOrder === 'asc' ? '↑' : '↓'}</span>
                      )}
                    </button>
                  </th>
                  <th scope="col">{trendMode === '7d' ? 'Tendencia 7d' : 'Tendencia 30d'}</th>
                  <th scope="col" aria-sort={ariaSortFor('activeWeeksInPeriod')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('activeWeeksInPeriod')}
                      className={styles.sortButton}
                    >
                      Semanas activas
                    </button>
                  </th>
                  <th scope="col" aria-sort={ariaSortFor('currentStreakWeeks')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('currentStreakWeeks')}
                      className={styles.sortButton}
                    >
                      Racha vigente
                    </button>
                  </th>
                  <th scope="col" aria-sort={ariaSortFor('completionRatePercent')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('completionRatePercent')}
                      className={styles.sortButton}
                    >
                      Cumplimiento
                    </button>
                  </th>
                  <th scope="col" aria-sort={ariaSortFor('timeSpentSeconds')}>
                    <button
                      type="button"
                      onClick={() => onToggleGroupSort('timeSpentSeconds')}
                      className={styles.sortButton}
                    >
                      Tiempo
                    </button>
                  </th>
                  <th scope="col">Última actividad</th>
                </tr>
              </thead>
              <tbody>
                {groupData.students.map((st) => (
                  <tr key={st.studentId}>
                    <td>
                      <Link
                        href={`/estadisticas/estudiantes/${st.studentId}`}
                        className={styles.inlineLink}
                      >
                        {st.studentName}
                      </Link>
                      {!st.isCurrentMember && (
                        <span className={styles.exMemberBadge}>Ex-miembro</span>
                      )}
                    </td>
                    <td>{st.level}</td>
                    <td className="capitalize">{st.ageSegment}</td>
                    <td className={styles.scoreCell}>{formatScore(st.averageScore)}</td>
                    <td>
                      <TrendBadge direction={st.scoreTrend} delta={st.scoreTrendDelta ?? null} />
                    </td>
                    <td>{st.activeWeeksInPeriod}</td>
                    <td>
                      <strong>{st.currentStreakWeeks} sem</strong>
                      {st.forgivenessAvailable && (
                        <span className={styles.forgiveBadge}>Perdón disp.</span>
                      )}
                    </td>
                    <td>
                      {st.completionRatePercent !== null
                        ? `${st.completionRatePercent}% (${st.completedAssignedCount}/${st.assignedCount})`
                        : '—'}
                    </td>
                    <td className={styles.mutedCell}>{formatDuration(st.timeSpentSeconds)}</td>
                    <td className={styles.mutedCell}>
                      {st.lastActivityAt
                        ? new Date(st.lastActivityAt).toLocaleDateString('es-CO', {
                            timeZone: 'America/Bogota',
                          })
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
