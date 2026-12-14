'use client';

import React from 'react';
import Link from 'next/link';
import { Lock, Star } from 'lucide-react';
import {
  GamesLeaderboardResponse,
  GroupView,
  LeaderboardResponse,
} from '@upward-english/shared';
import { formatDuration, formatScore } from './stats-formatters';
import styles from '../estadisticas.module.css';

interface LeaderboardsTabProps {
  mode: 'leaderboard' | 'games-leaderboard';
  groups: GroupView[];
  leaderboardLevel: string;
  onLevelChange: (level: string) => void;
  leaderboardGroupId: string;
  onGroupIdChange: (groupId: string) => void;
  leaderboardData: LeaderboardResponse | null;
  gamesLeaderboardData: GamesLeaderboardResponse | null;
}

export function LeaderboardsTab({
  mode,
  groups,
  leaderboardLevel,
  onLevelChange,
  leaderboardGroupId,
  onGroupIdChange,
  leaderboardData,
  gamesLeaderboardData,
}: LeaderboardsTabProps) {
  const isGames = mode === 'games-leaderboard';

  return (
    <>
      <aside className={styles.privacyBanner} data-testid="stats-leaderboard-privacy-banner">
        <Lock size={18} className={styles.privacyIcon} aria-hidden="true" />
        <div>
          <p className={styles.privacyTitle}>
            {isGames
              ? 'Aviso de confidencialidad docente — Ranking de Juegos'
              : 'Aviso de confidencialidad docente'}
          </p>
          <p className={styles.privacyText}>
            {isGames
              ? 'Este ranking registra la práctica autónoma de microjuegos y es exclusivo del equipo docente. Los microjuegos están excluidos del promedio de notas escolar.'
              : 'Este leaderboard es exclusivo para el equipo docente. Los estudiantes no tienen acceso a rankings, puestos ni comparativas entre compañeros en el portal del alumno.'}
          </p>
        </div>
      </aside>

      <section
        className={styles.filterCard}
        aria-label={isGames ? 'Filtros de ranking de juegos' : 'Filtros de leaderboard de notas'}
      >
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Filtrar por Nivel:</span>
          <div
            className={styles.segmented}
            role="group"
            aria-label="Nivel MCER"
            data-testid="stats-leaderboard-level-filters"
          >
            {['', 'A1', 'A2', 'B1', 'B2'].map((lvl) => (
              <button
                key={lvl}
                type="button"
                aria-pressed={leaderboardLevel === lvl}
                onClick={() => onLevelChange(lvl)}
                className={styles.segmentButton}
              >
                {lvl === '' ? 'Todos' : lvl}
              </button>
            ))}
          </div>
        </div>

        <div className={styles.filterGroup}>
          <label
            htmlFor={isGames ? 'games-leaderboard-group-select' : 'leaderboard-group-select'}
            className={styles.filterLabel}
          >
            Grupo:
          </label>
          <select
            id={isGames ? 'games-leaderboard-group-select' : 'leaderboard-group-select'}
            name={isGames ? 'gamesLeaderboardGroupId' : 'leaderboardGroupId'}
            aria-label={isGames ? 'Filtrar por grupo en ranking de juegos' : 'Filtrar por grupo'}
            value={leaderboardGroupId}
            onChange={(e) => onGroupIdChange(e.target.value)}
            className={styles.controlSelect}
          >
            <option value="">Todos los grupos</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {!isGames && leaderboardData && (
        <section className={styles.card}>
          <div className={styles.tableWrap} role="region" aria-label="Leaderboard de notas" tabIndex={0}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" className={styles.centerCell}>Puesto</th>
                  <th scope="col">Alumno</th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Segmento</th>
                  <th scope="col">Grupo</th>
                  <th scope="col">Nota promedio</th>
                  <th scope="col">Actividades completadas</th>
                  <th scope="col">Racha actual</th>
                  <th scope="col">Insignias</th>
                </tr>
              </thead>
              <tbody>
                {leaderboardData.entries.map((entry) => (
                  <tr
                    key={entry.studentId}
                    className={entry.rank <= 3 ? styles.topRankRow : undefined}
                  >
                    <td className={styles.centerCell}>
                      <strong>#{entry.rank}</strong>
                    </td>
                    <td>
                      <Link
                        href={`/estadisticas/estudiantes/${entry.studentId}`}
                        className={styles.inlineLink}
                      >
                        {entry.studentName}
                      </Link>
                    </td>
                    <td>{entry.level}</td>
                    <td className="capitalize">{entry.ageSegment}</td>
                    <td className={styles.mutedCell}>{entry.groupName || 'Sin grupo'}</td>
                    <td className={styles.scoreCell}>{formatScore(entry.averageScore)}</td>
                    <td>{entry.completedActivitiesCount}</td>
                    <td>
                      <strong>{entry.currentStreakWeeks} sem</strong>
                    </td>
                    <td className={styles.pointsBadge}>
                      <span className="inline-flex items-center gap-1">
                        <Star size={14} aria-hidden="true" />
                        {entry.badgesCount}
                      </span>
                    </td>
                  </tr>
                ))}
                {leaderboardData.entries.length === 0 && (
                  <tr>
                    <td colSpan={9} className={styles.emptyCell}>
                      No hay alumnos registrados que cumplan los criterios seleccionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isGames && gamesLeaderboardData && (
        <section className={styles.card}>
          <div className={styles.tableWrap} role="region" aria-label="Ranking de juegos" tabIndex={0}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" className={styles.centerCell}>Puesto</th>
                  <th scope="col">Alumno</th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Grupo</th>
                  <th scope="col" className={styles.rightCell}>Puntos de juego</th>
                  <th scope="col" className={styles.centerCell}>Estrellas</th>
                  <th scope="col" className={styles.centerCell}>Partidas</th>
                  <th scope="col" className={styles.centerCell}>Juegos distintos</th>
                  <th scope="col">Tiempo de práctica</th>
                  <th scope="col">Última partida</th>
                </tr>
              </thead>
              <tbody>
                {gamesLeaderboardData.items.map((item) => (
                  <tr
                    key={item.studentId}
                    className={item.rank <= 3 ? styles.topRankRow : undefined}
                  >
                    <td className={styles.centerCell}>
                      <strong>#{item.rank}</strong>
                    </td>
                    <td>
                      <Link
                        href={`/estadisticas/estudiantes/${item.studentId}`}
                        className={styles.inlineLink}
                      >
                        {item.studentName}
                      </Link>
                    </td>
                    <td>{item.level}</td>
                    <td className={styles.mutedCell}>{item.groupName || 'Sin grupo'}</td>
                    <td className={`${styles.rightCell} ${styles.pointsBadge}`}>
                      {item.gamePoints} pts
                    </td>
                    <td className={`${styles.centerCell} ${styles.pointsBadge}`}>
                      <span className="inline-flex items-center gap-1">
                        <Star size={14} aria-hidden="true" />
                        {item.totalStars}
                      </span>
                    </td>
                    <td className={styles.centerCell}>{item.gamesPlayedCount}</td>
                    <td className={styles.centerCell}>{item.uniqueGamesPlayed}</td>
                    <td className={styles.mutedCell}>{formatDuration(item.practiceTimeSeconds)}</td>
                    <td className={styles.mutedCell}>
                      {item.lastPlayedAt
                        ? new Date(item.lastPlayedAt).toLocaleDateString('es-CO', {
                            timeZone: 'America/Bogota',
                          })
                        : '—'}
                    </td>
                  </tr>
                ))}
                {gamesLeaderboardData.items.length === 0 && (
                  <tr>
                    <td colSpan={10} className={styles.emptyCell}>
                      Sin partidas de microjuegos registradas en el periodo seleccionado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
