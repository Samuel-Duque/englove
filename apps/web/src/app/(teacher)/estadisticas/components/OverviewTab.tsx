'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import { StatsOverviewResponse } from '@upward-english/shared';
import { formatDuration, formatScore } from './stats-formatters';
import styles from '../estadisticas.module.css';

interface OverviewTabProps {
  overviewData: StatsOverviewResponse;
  onSelectGroup: (groupId: string) => void;
}

export function OverviewTab({ overviewData, onSelectGroup }: OverviewTabProps) {
  return (
    <>
      <div className={styles.kpiGrid}>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Alumnos aprobados</span>
          <p className={styles.kpiValue}>
            {overviewData.organizationSummary.totalApprovedStudents}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Activos en periodo</span>
          <p className={styles.kpiValue}>
            {overviewData.organizationSummary.activeStudentsInPeriod}
          </p>
        </div>
        <div className={styles.kpiCard} data-testid="stats-kpi-average-score">
          <span className={styles.kpiLabel}>Nota promedio general</span>
          <p className={`${styles.kpiValue} ${styles.kpiValueAccent}`}>
            {formatScore(overviewData.organizationSummary.averageScore)}
          </p>
        </div>
        <div className={styles.kpiCard} data-testid="stats-kpi-completion-rate">
          <span className={styles.kpiLabel}>% Cumplimiento</span>
          <p className={styles.kpiValue}>
            {overviewData.organizationSummary.completionRatePercent !== null
              ? `${overviewData.organizationSummary.completionRatePercent}%`
              : '—'}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Tiempo total de estudio</span>
          <p className={styles.kpiValue}>
            {formatDuration(overviewData.organizationSummary.totalTimeSpentSeconds)}
          </p>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>Alumnos en riesgo</span>
          <p className={`${styles.kpiValue} ${styles.kpiValueDanger}`}>
            {overviewData.organizationSummary.inactiveAlertsCount}
          </p>
        </div>
      </div>

      {overviewData.inactiveAlerts.length > 0 && (
        <section
          className={styles.alertBox}
          aria-labelledby="inactive-alerts-heading"
          data-testid="stats-inactive-alerts"
        >
          <div className={styles.alertTitle}>
            <AlertTriangle size={18} aria-hidden="true" />
            <h2 id="inactive-alerts-heading">
              Alumnos en riesgo de deserción o abandono (≥ 14 días inactivos)
            </h2>
          </div>
          <div className={styles.alertGrid}>
            {overviewData.inactiveAlerts.map((st) => (
              <article
                key={st.studentId}
                className={styles.alertCard}
                data-testid="stats-inactive-alert-card"
              >
                <div>
                  <Link
                    href={`/estadisticas/estudiantes/${st.studentId}`}
                    className={styles.inlineLink}
                  >
                    {st.studentName}
                  </Link>
                  <div className={styles.alertMeta}>
                    <span>{st.groupName || 'Sin grupo'}</span>
                    <span>·</span>
                    <span>Nivel {st.level}</span>
                  </div>
                </div>
                <div className={styles.alertFooter}>
                  <span>Días sin actividad:</span>
                  <span className={styles.alertDays}>
                    {st.daysSinceLastActivity !== null
                      ? `${st.daysSinceLastActivity} días`
                      : 'Nunca'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Desglose por Nivel MCER (A1, A2, B1, B2)</h2>
        </div>
        <div className={styles.tableWrap} role="region" aria-label="Desglose por Nivel MCER" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Nivel</th>
                <th scope="col">Total alumnos</th>
                <th scope="col">Activos</th>
                <th scope="col">Nota promedio</th>
                <th scope="col">Asignadas</th>
                <th scope="col">Completadas</th>
                <th scope="col">% Cumplimiento</th>
                <th scope="col">Tiempo dedicado</th>
              </tr>
            </thead>
            <tbody>
              {overviewData.byLevel.map((lvl) => (
                <tr key={lvl.level}>
                  <td>
                    <strong>Nivel {lvl.level}</strong>
                  </td>
                  <td>{lvl.studentCount}</td>
                  <td>{lvl.activeStudentCount}</td>
                  <td className={styles.scoreCell}>{formatScore(lvl.averageScore)}</td>
                  <td>{lvl.assignedCount}</td>
                  <td>{lvl.completedAssignedCount}</td>
                  <td>
                    {lvl.completionRatePercent !== null ? `${lvl.completionRatePercent}%` : '—'}
                  </td>
                  <td className={styles.mutedCell}>{formatDuration(lvl.timeSpentSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.card}>
        <div className={styles.cardHeader}>
          <h2>Comparativa entre Grupos Activos</h2>
        </div>
        <div className={styles.tableWrap} role="region" aria-label="Comparativa entre Grupos Activos" tabIndex={0}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">Grupo</th>
                <th scope="col">Alumnos</th>
                <th scope="col">Activos</th>
                <th scope="col">Nota promedio</th>
                <th scope="col">Asignadas</th>
                <th scope="col">Completadas</th>
                <th scope="col">% Cumplimiento</th>
                <th scope="col">Tiempo dedicado</th>
              </tr>
            </thead>
            <tbody>
              {overviewData.byGroup.map((grp) => (
                <tr key={grp.groupId}>
                  <td>
                    <button
                      type="button"
                      onClick={() => onSelectGroup(grp.groupId)}
                      className={styles.inlineLinkButton}
                    >
                      {grp.groupName}
                    </button>
                  </td>
                  <td>{grp.studentCount}</td>
                  <td>{grp.activeStudentCount}</td>
                  <td className={styles.scoreCell}>{formatScore(grp.averageScore)}</td>
                  <td>{grp.assignedCount}</td>
                  <td>{grp.completedAssignedCount}</td>
                  <td>
                    {grp.completionRatePercent !== null ? `${grp.completionRatePercent}%` : '—'}
                  </td>
                  <td className={styles.mutedCell}>{formatDuration(grp.timeSpentSeconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
