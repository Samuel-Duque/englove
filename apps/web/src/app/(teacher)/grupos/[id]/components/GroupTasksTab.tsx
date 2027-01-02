'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AssignmentAvailability,
  AssignmentListResponseSchema,
  UnitListResponseSchema,
  type AssignmentListResponse,
  type UnitListResponse,
} from '@upward-english/shared';
import { ErrorState } from '../../../../../components/error-state';
import { EditorialTable, TeacherStatusBadge } from '../../../../../components/teacher-editorial';
import { apiFetch, ApiError } from '../../../../../lib/api';
import { getActivityTypeLabel } from '../../../../../lib/activity-labels';
import styles from '../grupo-detail.module.css';

const bogotaDateFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatShortBogota(iso: string): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return bogotaDateFormatter.format(parsed);
}

function getBadgeKind(availability: AssignmentAvailability) {
  switch (availability) {
    case AssignmentAvailability.open:
      return 'assignmentOpen' as const;
    case AssignmentAvailability.scheduled:
      return 'assignmentScheduled' as const;
    case AssignmentAvailability.cancelled:
      return 'assignmentCancelled' as const;
    default:
      return 'assignmentClosed' as const;
  }
}

export function GroupTasksTab({
  groupId,
  isArchived,
  isActive,
}: {
  groupId: string;
  isArchived: boolean;
  isActive: boolean;
}) {
  const [unitFilter, setUnitFilter] = useState<string>('all');

  const unitsQuery = useQuery({
    queryKey: ['teacher', 'units', 'all', 'with-archived'],
    queryFn: ({ signal }) =>
      apiFetch<UnitListResponse>('/api/v1/units?includeArchived=true', {
        schema: UnitListResponseSchema,
        signal,
      }),
    enabled: isActive,
  });

  const assignmentsQuery = useQuery({
    queryKey: ['teacher', 'assignments', 'group-tab', groupId, unitFilter],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        groupId,
        limit: '100',
      });
      if (unitFilter !== 'all') {
        params.set('unitId', unitFilter);
      }
      return apiFetch<AssignmentListResponse>(`/api/v1/assignments?${params.toString()}`, {
        schema: AssignmentListResponseSchema,
        signal,
      });
    },
    enabled: isActive,
  });

  const units = unitsQuery.data?.items ?? [];
  const assignments = assignmentsQuery.data?.items ?? [];
  const total = assignmentsQuery.data?.total ?? assignments.length;

  return (
    <section
      id="group-panel-tareas"
      role="tabpanel"
      aria-labelledby="group-tab-tareas"
      data-testid="teacher-group-panel-tareas"
      className={styles.card}
    >
      <div className={styles.panelHeader}>
        <h2 id="group-tasks-heading" className={styles.sectionHeading}>
          Tareas del grupo ({assignmentsQuery.isSuccess ? total : '…'})
        </h2>
        <div className={styles.actions}>
          <label htmlFor="group-tasks-unit-filter" className="sr-only">
            Filtrar tareas por unidad
          </label>
          <select
            id="group-tasks-unit-filter"
            data-testid="teacher-assignments-unit-filter"
            className={styles.button}
            value={unitFilter}
            onChange={(e) => setUnitFilter(e.target.value)}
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
          {!isArchived && (
            <Link
              href={`/asignaciones/nueva?groupId=${encodeURIComponent(groupId)}`}
              className={`${styles.button} ${styles.primaryButton}`}
              data-testid="teacher-group-assign-activity"
            >
              Asignar actividad
            </Link>
          )}
          <Link
            href={`/asignaciones?groupId=${encodeURIComponent(groupId)}`}
            className={styles.button}
          >
            Ver todas
          </Link>
        </div>
      </div>

      {assignmentsQuery.isLoading && (
        <div className={styles.loading} role="status">
          <span className="sr-only">Cargando tareas del grupo…</span>
          <div className={styles.skeletonTable} aria-hidden="true" />
        </div>
      )}

      {assignmentsQuery.isError && (
        <div className={styles.panelBody}>
          <ErrorState
            variant="teacher"
            editorial
            message={
              assignmentsQuery.error instanceof ApiError
                ? assignmentsQuery.error.message
                : 'No pudimos cargar las tareas de este grupo.'
            }
            onRetry={() => void assignmentsQuery.refetch()}
          />
        </div>
      )}

      {assignmentsQuery.isSuccess && assignments.length === 0 && (
        <p className={styles.empty}>
          Este grupo aún no tiene asignaciones en el periodo seleccionado.
        </p>
      )}

      {assignments.length > 0 && (
        <EditorialTable
          labelledBy="group-tasks-heading"
          className={styles.panelTableWrap}
        >
          <thead>
            <tr>
              <th scope="col">Actividad</th>
              <th scope="col">Tipo</th>
              <th scope="col">Nivel</th>
              <th scope="col">Estado</th>
              <th scope="col">Apertura</th>
              <th scope="col">Cierre</th>
              <th scope="col">Entregas</th>
              <th scope="col">Acción</th>
            </tr>
          </thead>
          <tbody>
            {assignments.map((assignment) => {
              const obligated = assignment.obligatedStudentCount ?? assignment.historicalStudentCount ?? null;
              const submitted = assignment.submittedAttempts ?? null;
              const progressLabel =
                obligated !== null && submitted !== null
                  ? `${submitted} / ${obligated}`
                  : obligated !== null
                    ? `${obligated} oblig.`
                    : '—';
              return (
                <tr key={assignment.id}>
                  <th scope="row">
                    <div>
                      <Link
                        href={`/asignaciones/${assignment.id}`}
                        className={styles.link}
                      >
                        {assignment.activity.title || 'Sin título'}
                      </Link>
                      {assignment.activity.unit && (
                        <div>
                          <span className={styles.badge}>
                            <span lang="en">{assignment.activity.unit.title}</span>
                          </span>
                        </div>
                      )}
                    </div>
                  </th>
                  <td>{getActivityTypeLabel(assignment.activity.type)}</td>
                  <td>{assignment.activity.level}</td>
                  <td>
                    <TeacherStatusBadge kind={getBadgeKind(assignment.availability)} />
                  </td>
                  <td>{formatShortBogota(assignment.opensAt)}</td>
                  <td>{formatShortBogota(assignment.dueAt)}</td>
                  <td>{progressLabel}</td>
                  <td>
                    <Link
                      href={`/asignaciones/${assignment.id}`}
                      className={styles.link}
                      aria-label={`Ver detalle de asignación ${assignment.activity.title}`}
                    >
                      Ver detalle <span aria-hidden="true">→</span>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </EditorialTable>
      )}
    </section>
  );
}
