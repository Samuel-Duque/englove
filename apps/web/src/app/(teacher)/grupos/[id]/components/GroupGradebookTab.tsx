'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  PauseCircle,
  Pencil,
} from 'lucide-react';
import {
  GRADEBOOK_DEFAULT_COLUMN_LIMIT,
  GroupGradebookResponseSchema,
  UnitListResponseSchema,
  formatCsvDecimal,
  type GradebookCell,
  type GradebookExportFormat,
  type GroupGradebookResponse,
  type UnitListResponse,
} from '@upward-english/shared';
import { ErrorState } from '../../../../../components/error-state';
import { EditorialTable } from '../../../../../components/teacher-editorial';
import { apiFetch, ApiError } from '../../../../../lib/api';
import { getActivityTypeLabel } from '../../../../../lib/activity-labels';
import {
  buildGradebookQueryString,
  downloadGradebookCsv,
  mapGradebookErrorMessage,
} from '../../../../../lib/gradebook-export';
import styles from './gradebook.module.css';

type PeriodPreset = '30d' | '90d' | 'all' | 'custom';

const bogotaShortDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: 'short',
});

function formatDueDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return bogotaShortDate.format(d);
}

function formatScoreEs(score: number | null): string {
  if (score === null) return '—';
  return formatCsvDecimal(score, 'excel_es');
}

function formatPercentEs(value: number | null): string {
  if (value === null) return '—';
  return `${formatCsvDecimal(value, 'excel_es')}%`;
}

function computePresetRange(preset: PeriodPreset, customFrom: string, customTo: string): {
  from?: string;
  to?: string;
  all: boolean;
  invalidCustom: boolean;
} {
  if (preset === 'all') {
    return { all: true, invalidCustom: false };
  }
  if (preset === 'custom') {
    if (!customFrom || !customTo) {
      return { all: false, invalidCustom: true };
    }
    const fromIso = `${customFrom}T00:00:00-05:00`;
    const toIso = `${customTo}T23:59:59-05:00`;
    const invalid = new Date(fromIso).getTime() > new Date(toIso).getTime();
    return {
      from: fromIso,
      to: toIso,
      all: false,
      invalidCustom: invalid,
    };
  }
  const days = preset === '30d' ? 30 : 90;
  const now = new Date();
  const from = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  // Redondeo al minuto para mantener estable la queryKey de TanStack Query
  now.setSeconds(0, 0);
  from.setSeconds(0, 0);
  return {
    from: from.toISOString(),
    to: now.toISOString(),
    all: false,
    invalidCustom: false,
  };
}

function renderGradebookCellContent(cell: GradebookCell, studentName: string, taskTitle: string) {
  const isOfflineSync = cell.flags.includes('offline_sync');
  const isRetry = cell.attemptNumber !== null && cell.attemptNumber > 1;
  const retryTag = isRetry ? (
    <span className={styles.cellTag}>{`Int. ${cell.attemptNumber}`}</span>
  ) : null;
  const lateTag = isOfflineSync ? (
    <span className={styles.cellTag}>Tardía</span>
  ) : null;

  switch (cell.status) {
    case 'graded': {
      const scoreText = formatScoreEs(cell.score);
      const passed = cell.passed !== false;
      const ariaState = passed ? 'Aprobada' : 'Requiere refuerzo';
      const inner = (
        <>
          <span className={styles.cellMain}>
            {passed ? (
              <CheckCircle2 size={14} aria-hidden="true" />
            ) : (
              <AlertTriangle size={14} aria-hidden="true" />
            )}
            <span>{scoreText}</span>
          </span>
          {(retryTag || lateTag) && (
            <span className={styles.cellSubRow}>
              {retryTag}
              {lateTag}
            </span>
          )}
          <span className="sr-only">
            {` — ${ariaState} para ${studentName} en ${taskTitle}`}
            {isOfflineSync ? ', entrega tardía sincronizada sin conexión' : ''}
            {isRetry ? `, intento ${cell.attemptNumber}` : ''}
          </span>
        </>
      );
      const toneClass = passed ? styles.tonePassed : styles.toneReinforce;
      if (cell.attemptId) {
        return (
          <Link
            href={`/revision?attemptId=${encodeURIComponent(cell.attemptId)}`}
            className={`${styles.cellLink} ${toneClass}`}
          >
            {inner}
          </Link>
        );
      }
      return <span className={`${styles.cellStatic} ${toneClass}`}>{inner}</span>;
    }

    case 'pending_review': {
      const inner = (
        <>
          <span className={styles.cellMain}>
            <Clock size={14} aria-hidden="true" />
            <span>Pendiente</span>
          </span>
          {(retryTag || lateTag) && (
            <span className={styles.cellSubRow}>
              {retryTag}
              {lateTag}
            </span>
          )}
          <span className="sr-only">
            {` de revisión para ${studentName} en ${taskTitle}`}
            {cell.previousGradedScore !== null
              ? `. Nota previa calificada: ${formatScoreEs(cell.previousGradedScore)}`
              : ''}
          </span>
        </>
      );
      if (cell.attemptId) {
        return (
          <Link
            href={`/revision?attemptId=${encodeURIComponent(cell.attemptId)}`}
            className={`${styles.cellLink} ${styles.tonePending}`}
          >
            {inner}
          </Link>
        );
      }
      return <span className={`${styles.cellStatic} ${styles.tonePending}`}>{inner}</span>;
    }

    case 'in_progress':
      return (
        <span className={`${styles.cellStatic} ${styles.toneProgress}`}>
          <span className={styles.cellMain}>
            <Pencil size={14} aria-hidden="true" />
            <span>En curso</span>
          </span>
          {retryTag && <span className={styles.cellSubRow}>{retryTag}</span>}
          <span className="sr-only">
            {` — ${studentName} en ${taskTitle}`}
            {cell.previousGradedScore !== null
              ? `. Nota previa: ${formatScoreEs(cell.previousGradedScore)}`
              : ''}
          </span>
        </span>
      );

    case 'not_started_open':
      return (
        <span className={`${styles.cellStatic} ${styles.toneOpen}`}>
          <span aria-hidden="true">—</span>
          <span className="sr-only">Sin iniciar (abierta)</span>
        </span>
      );

    case 'missing_overdue':
      return (
        <span className={`${styles.cellStatic} ${styles.toneOverdue}`}>
          <span className={styles.cellMain}>
            <AlertCircle size={14} aria-hidden="true" />
            <span>Sin entrega</span>
          </span>
        </span>
      );

    case 'abandoned':
      return (
        <span className={`${styles.cellStatic} ${styles.toneAbandoned}`}>
          <span className={styles.cellMain}>
            <PauseCircle size={14} aria-hidden="true" />
            <span>Abandonada</span>
          </span>
          {cell.previousGradedScore !== null && (
            <span className="sr-only">
              {`. Nota previa calificada: ${formatScoreEs(cell.previousGradedScore)}`}
            </span>
          )}
        </span>
      );

    case 'not_applicable':
      return (
        <span className={`${styles.cellStatic} ${styles.toneNa}`}>
          <span aria-hidden="true">N/A</span>
          <span className="sr-only">No pertenecía al grupo en esas fechas</span>
        </span>
      );

    case 'cancelled':
      return (
        <span className={`${styles.cellStatic} ${styles.toneCancelled}`}>
          <span>
            Cancelada
            {cell.score !== null ? ` (${formatScoreEs(cell.score)})` : ''}
          </span>
          <span className="sr-only"> — excluida de promedios</span>
        </span>
      );
  }
}

export function GroupGradebookTab({
  groupId,
  groupName,
  isActive,
}: {
  groupId: string;
  groupName: string;
  isActive: boolean;
}) {
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('90d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [includeFormerMembers, setIncludeFormerMembers] = useState(false);
  const [includeCancelled, setIncludeCancelled] = useState(false);
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [columnOffset, setColumnOffset] = useState(0);
  const [exportFormat, setExportFormat] = useState<GradebookExportFormat>('excel_es');
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const unitsQuery = useQuery({
    queryKey: ['teacher', 'units', 'all', 'with-archived'],
    queryFn: ({ signal }) =>
      apiFetch<UnitListResponse>('/api/v1/units?includeArchived=true', {
        schema: UnitListResponseSchema,
        signal,
      }),
    enabled: isActive,
  });
  const units = unitsQuery.data?.items ?? [];

  const range = useMemo(
    () => computePresetRange(periodPreset, customFrom, customTo),
    [periodPreset, customFrom, customTo],
  );

  const queryString = useMemo(
    () =>
      buildGradebookQueryString({
        from: range.from,
        to: range.to,
        all: range.all,
        includeCancelled,
        includeFormerMembers,
        sortColumns: 'due_desc',
        columnOffset,
        columnLimit: GRADEBOOK_DEFAULT_COLUMN_LIMIT,
        unitId: unitFilter,
      }),
    [range, includeCancelled, includeFormerMembers, columnOffset, unitFilter],
  );

  const gradebookQuery = useQuery({
    queryKey: ['teacher', 'group', groupId, 'gradebook', queryString],
    queryFn: ({ signal }) =>
      apiFetch<GroupGradebookResponse>(
        `/api/v1/stats/groups/${encodeURIComponent(groupId)}/gradebook?${queryString}`,
        {
          schema: GroupGradebookResponseSchema,
          signal,
        },
      ),
    enabled: isActive && !range.invalidCustom,
  });

  const data = gradebookQuery.data;
  const assignments = data?.assignments ?? [];
  const students = data?.students ?? [];
  const totalAssignments = data?.pagination.totalAssignments ?? 0;
  const effectiveOffset = data?.pagination.columnOffset ?? columnOffset;
  const effectiveLimit = data?.pagination.columnLimit ?? GRADEBOOK_DEFAULT_COLUMN_LIMIT;
  const showingStart = totalAssignments > 0 ? effectiveOffset + 1 : 0;
  const showingEnd = Math.min(totalAssignments, effectiveOffset + assignments.length);

  async function handleExportCsv() {
    if (isExporting || range.invalidCustom) return;
    setIsExporting(true);
    setExportError(null);
    setExportNotice(null);
    try {
      const filename = await downloadGradebookCsv(groupId, groupName, {
        from: range.from,
        to: range.to,
        all: range.all,
        includeCancelled,
        includeFormerMembers,
        sortColumns: 'due_desc',
        unitId: unitFilter,
        format: exportFormat,
      });
      setExportNotice(`Archivo descargado: ${filename}`);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        setExportError(mapGradebookErrorMessage(err.code, err.message));
      } else {
        setExportError('No se pudo descargar el archivo CSV. Intenta de nuevo.');
      }
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <section
      id="group-panel-calificaciones"
      role="tabpanel"
      aria-labelledby="group-tab-calificaciones"
      data-testid="teacher-group-panel-calificaciones"
      className={styles.panel}
    >
      <div className={styles.toolbar} data-testid="teacher-gradebook-toolbar">
        <h2 id="gradebook-heading" className="sr-only">
          Sábana de calificaciones del grupo {groupName}
        </h2>

        <div className={styles.toolbarRow}>
          <div className={styles.controlGroup}>
            <label htmlFor="gradebook-period" className={styles.label}>
              Periodo
            </label>
            <select
              id="gradebook-period"
              data-testid="teacher-gradebook-period"
              className={styles.select}
              value={periodPreset}
              onChange={(e) => {
                const next = e.target.value;
                if (next === '30d' || next === '90d' || next === 'all' || next === 'custom') {
                  setPeriodPreset(next);
                  setColumnOffset(0);
                  setExportError(null);
                }
              }}
            >
              <option value="30d">Últimos 30 días</option>
              <option value="90d">Últimos 90 días</option>
              <option value="all">Todo el historial</option>
              <option value="custom">Rango personalizado</option>
            </select>
          </div>

          <div className={styles.controlGroup}>
            <label htmlFor="gradebook-unit-filter" className={styles.label}>
              Unidad
            </label>
            <select
              id="gradebook-unit-filter"
              data-testid="teacher-gradebook-unit-filter"
              className={styles.select}
              value={unitFilter}
              onChange={(e) => {
                setUnitFilter(e.target.value);
                setColumnOffset(0);
                setExportError(null);
              }}
            >
              <option value="all">Todas las unidades</option>
              <option value="none">Sin unidad</option>
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.level} · {unit.title}
                  {unit.archivedAt ? ' (Archivada)' : ''}
                </option>
              ))}
            </select>
          </div>

          {periodPreset === 'custom' && (
            <div className={styles.customDates}>
              <div className={styles.controlGroup}>
                <label htmlFor="gradebook-from" className={styles.label}>
                  Desde
                </label>
                <input
                  id="gradebook-from"
                  type="date"
                  className={styles.dateInput}
                  value={customFrom}
                  onChange={(e) => {
                    setCustomFrom(e.target.value);
                    setColumnOffset(0);
                  }}
                />
              </div>
              <div className={styles.controlGroup}>
                <label htmlFor="gradebook-to" className={styles.label}>
                  Hasta
                </label>
                <input
                  id="gradebook-to"
                  type="date"
                  className={styles.dateInput}
                  value={customTo}
                  onChange={(e) => {
                    setCustomTo(e.target.value);
                    setColumnOffset(0);
                  }}
                />
              </div>
            </div>
          )}

          <div className={styles.toggleGroup}>
            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                data-testid="teacher-gradebook-include-former"
                checked={includeFormerMembers}
                onChange={(e) => {
                  setIncludeFormerMembers(e.target.checked);
                  setColumnOffset(0);
                }}
              />
              <span>Incluir trasladados</span>
            </label>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                data-testid="teacher-gradebook-include-cancelled"
                checked={includeCancelled}
                onChange={(e) => {
                  setIncludeCancelled(e.target.checked);
                  setColumnOffset(0);
                }}
              />
              <span>Mostrar canceladas</span>
            </label>
          </div>
        </div>

        <div className={styles.exportBox}>
          <div className={styles.controlGroup}>
            <label htmlFor="gradebook-export-format" className={styles.label}>
              Formato CSV
            </label>
            <select
              id="gradebook-export-format"
              data-testid="teacher-gradebook-export-format"
              className={styles.select}
              value={exportFormat}
              onChange={(e) => {
                const next = e.target.value;
                if (next === 'excel_es' || next === 'csv_standard') {
                  setExportFormat(next);
                }
              }}
            >
              <option value="excel_es">Excel (Colombia ;)</option>
              <option value="csv_standard">CSV estándar (,)</option>
            </select>
          </div>

          <button
            type="button"
            className={styles.exportButton}
            data-testid="teacher-gradebook-export-button"
            disabled={isExporting || range.invalidCustom}
            onClick={() => void handleExportCsv()}
          >
            <Download size={16} aria-hidden="true" />
            <span>{isExporting ? 'Exportando…' : 'Exportar CSV'}</span>
          </button>

          <p className={styles.privacyNote}>
            El archivo incluye nombres y notas del grupo. Descárgalo solo en un dispositivo
            personal.
          </p>
        </div>
      </div>

      {periodPreset === 'custom' && range.invalidCustom && (
        <div role="alert" className={styles.alertBox}>
          Revisa las fechas seleccionadas antes de continuar.
        </div>
      )}

      {exportError && (
        <div role="alert" className={styles.alertBox}>
          {exportError}
        </div>
      )}

      {exportNotice && (
        <div role="status" className={styles.summaryStrip}>
          <span className={styles.summaryChip}>{exportNotice}</span>
        </div>
      )}

      {gradebookQuery.isLoading && !range.invalidCustom && (
        <div role="status">
          <span className="sr-only">Cargando sábana de calificaciones…</span>
          <div className={styles.skeleton} aria-hidden="true" />
        </div>
      )}

      {gradebookQuery.isError && !range.invalidCustom && (
        <div className={styles.stateBox}>
          <ErrorState
            variant="teacher"
            editorial
            message={
              gradebookQuery.error instanceof ApiError
                ? mapGradebookErrorMessage(
                    gradebookQuery.error.code,
                    gradebookQuery.error.message,
                  )
                : 'No pudimos cargar la sábana de calificaciones.'
            }
            onRetry={() => void gradebookQuery.refetch()}
          />
        </div>
      )}

      {data && !range.invalidCustom && (
        <>
          <div className={styles.summaryStrip}>
            <div className={styles.summaryChips}>
              <span className={styles.summaryChip}>
                Promedio grupo: {formatScoreEs(data.summary.groupAverageScore)}
              </span>
              <span className={styles.summaryChip}>
                Entrega: {formatPercentEs(data.summary.groupCompletionRatePercent)}
              </span>
              <span className={styles.summaryChip}>
                Aprobación: ≥ {formatScoreEs(data.passingScore)}
              </span>
              <span className={styles.summaryChip}>
                Alumnos: {data.summary.includedStudentCount}
              </span>
            </div>

            {totalAssignments > 0 && (
              <div className={styles.paginationBar}>
                <span>
                  Mostrando tareas {showingStart}–{showingEnd} de {totalAssignments}
                </span>
                <button
                  type="button"
                  className={styles.colButton}
                  data-testid="teacher-gradebook-col-prev"
                  disabled={effectiveOffset === 0}
                  onClick={() =>
                    setColumnOffset(Math.max(0, effectiveOffset - effectiveLimit))
                  }
                >
                  ← Anteriores
                </button>
                <button
                  type="button"
                  className={styles.colButton}
                  data-testid="teacher-gradebook-col-next"
                  disabled={effectiveOffset + effectiveLimit >= totalAssignments}
                  onClick={() => setColumnOffset(effectiveOffset + effectiveLimit)}
                >
                  Siguientes →
                </button>
              </div>
            )}
          </div>

          {assignments.length === 0 ? (
            <p className={styles.emptyText}>
              No hay tareas evaluables asignadas en este periodo. Ajusta el filtro de fechas o
              asigna una nueva actividad.
            </p>
          ) : students.length === 0 ? (
            <p className={styles.emptyText}>
              No hay alumnos incluidos para mostrar en la sábana.
            </p>
          ) : (
            <>
              <EditorialTable
                labelledBy="gradebook-heading"
                className={styles.tableWrap}
                tableClassName={styles.matrixTable}
                testId="teacher-gradebook-table"
              >
                <thead>
                  <tr>
                    <th scope="col" className={styles.stickyCol}>
                      Alumno
                    </th>
                    {assignments.map((asg) => (
                      <th key={asg.assignmentId} scope="col">
                        <div className={styles.colHeader}>
                          <Link
                            href={`/asignaciones/${asg.assignmentId}`}
                            className={styles.colTitleLink}
                          >
                            {asg.activityTitle}
                          </Link>
                          <span className={styles.colMeta}>
                            {getActivityTypeLabel(asg.activityType)} · {asg.level}
                          </span>
                          {asg.unit && (
                            <span className={styles.colMeta} lang="en">
                              {asg.unit.title}
                            </span>
                          )}
                          <span className={styles.colMeta}>
                            Cierre: {formatDueDate(asg.dueAt)}
                          </span>
                          {asg.cancelledAt && (
                            <span className={styles.colMeta}>Cancelada</span>
                          )}
                        </div>
                      </th>
                    ))}
                    <th scope="col">Promedio</th>
                    <th scope="col">% Entrega</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className={styles.summaryRow}>
                    <th scope="row" className={styles.stickyCol}>
                      Promedio del grupo
                    </th>
                    {assignments.map((asg) => (
                      <td key={`summary-${asg.assignmentId}`}>
                        {asg.cancelledAt ? (
                          <span>Excluida</span>
                        ) : (
                          <div>
                            <div>{formatScoreEs(asg.averageScore)}</div>
                            <div className={styles.colMeta}>
                              {formatPercentEs(asg.completionRatePercent)}
                            </div>
                          </div>
                        )}
                      </td>
                    ))}
                    <td className={styles.metricCell}>
                      {formatScoreEs(data.summary.groupAverageScore)}
                    </td>
                    <td className={styles.metricCell}>
                      {formatPercentEs(data.summary.groupCompletionRatePercent)}
                    </td>
                  </tr>

                  {students.map((student) => (
                    <tr key={student.studentId}>
                      <th scope="row" className={styles.stickyCol}>
                        <div className={styles.studentCellContent}>
                          <Link
                            href={`/alumnos/${student.studentId}`}
                            className={styles.studentLink}
                          >
                            {student.studentName}
                          </Link>
                          {!student.isCurrentMember && (
                            <span className={styles.formerTag}>Trasladado</span>
                          )}
                        </div>
                      </th>
                      {assignments.map((asg) => {
                        const cell = student.cells[asg.assignmentId];
                        return (
                          <td
                            key={`${student.studentId}-${asg.assignmentId}`}
                            data-testid={`teacher-gradebook-cell-${student.studentId}-${asg.assignmentId}`}
                          >
                            {cell
                              ? renderGradebookCellContent(
                                  cell,
                                  student.studentName,
                                  asg.activityTitle,
                                )
                              : '—'}
                          </td>
                        );
                      })}
                      <td className={styles.metricCell}>
                        {formatScoreEs(student.averageScore)}
                      </td>
                      <td className={styles.metricCell}>
                        {formatPercentEs(student.completionRatePercent)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </EditorialTable>

              <div className={styles.legend} aria-label="Leyenda de estados">
                <span className={styles.legendItem}>
                  <CheckCircle2 size={13} aria-hidden="true" /> Aprobada (≥{' '}
                  {formatScoreEs(data.passingScore)})
                </span>
                <span className={styles.legendItem}>
                  <AlertTriangle size={13} aria-hidden="true" /> Refuerzo (&lt;{' '}
                  {formatScoreEs(data.passingScore)})
                </span>
                <span className={styles.legendItem}>
                  <Clock size={13} aria-hidden="true" /> Pendiente de revisión
                </span>
                <span className={styles.legendItem}>
                  <Pencil size={13} aria-hidden="true" /> En curso
                </span>
                <span className={styles.legendItem}>
                  <AlertCircle size={13} aria-hidden="true" /> Sin entrega (vencida)
                </span>
                <span className={styles.legendItem}>
                  <PauseCircle size={13} aria-hidden="true" /> Abandonada
                </span>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
