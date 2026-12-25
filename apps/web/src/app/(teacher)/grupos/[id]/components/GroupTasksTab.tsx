'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  AssignmentAvailability,
  AssignmentListResponseSchema,
  type AssignmentListResponse,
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
  const assignmentsQuery = useQuery({
    queryKey: ['teacher', 'assignments', 'group-tab', groupId],
    queryFn: ({ signal }) =>
      apiFetch<AssignmentListResponse>(
        `/api/v1/assignments?groupId=${encodeURIComponent(groupId)}&limit=100`,
        {
          schema: AssignmentListResponseSchema,
          signal,
        },
      ),
    enabled: isActive,
  });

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
                    <Link
                      href={`/asignaciones/${assignment.id}`}
                      className={styles.link}
                    >
                      {assignment.activity.title || 'Sin título'}
                    </Link>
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
