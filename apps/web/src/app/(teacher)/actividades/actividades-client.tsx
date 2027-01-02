'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CheckCircle2, FolderKanban, Info, Plus, X } from 'lucide-react';
import {
  ActivitySummary,
  ActivitySummarySchema,
  ActivityListResponse,
  ActivityListResponseSchema,
  ActivityType,
  ActivityStatus,
  Level,
  SKILL_TAGS,
  SKILL_TAG_DISPLAY_LABELS,
  UnitListResponse,
  UnitListResponseSchema,
  type ConvertibleGameMechanic,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { isConvertibleGameMechanic } from '../../../lib/game-conversion-ui';
import { ErrorState } from '../../../components/error-state';
import { FoxExplorerIllustration } from '../../../components/fox-explorer-illustration';
import {
  EditorialConfirmDialog,
  EditorialTable,
  TeacherStatusBadge,
} from '../../../components/teacher-editorial';
import { ACTIVITY_TYPE_LABELS as typeLabels } from '../../../lib/activity-labels';
import { UnitsManagerModal } from './units-manager-modal';
import { ConvertGameModal } from './convert-game-modal';
import styles from './actividades.module.css';

const statusBadgeKinds = {
  [ActivityStatus.draft]: 'activityDraft',
  [ActivityStatus.published]: 'activityPublished',
  [ActivityStatus.archived]: 'activityArchived',
} as const;

export function ActividadesClient() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived'>('active');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [unitFilter, setUnitFilter] = useState<string>('all');
  const [skillFilter, setSkillFilter] = useState<string>('all');
  const [isUnitsModalOpen, setIsUnitsModalOpen] = useState(false);
  const [deletingActivity, setDeletingActivity] = useState<ActivitySummary | null>(null);
  const [convertingActivity, setConvertingActivity] = useState<{
    id: string;
    title: string;
    mechanic: ConvertibleGameMechanic;
  } | null>(null);

  const unitsQuery = useQuery({
    queryKey: ['teacher', 'units', 'all', 'with-archived'],
    queryFn: ({ signal }) =>
      apiFetch<UnitListResponse>('/api/v1/units?includeArchived=true', {
        schema: UnitListResponseSchema,
        signal,
      }),
  });

  const allUnits = unitsQuery.data?.items ?? [];
  const filteredUnitOptions =
    levelFilter === 'all'
      ? allUnits
      : allUnits.filter((unit) => unit.level === levelFilter);

  const activitiesQuery = useQuery({
    queryKey: [
      'teacher',
      'activities',
      statusFilter,
      typeFilter,
      levelFilter,
      unitFilter,
      skillFilter,
    ],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (statusFilter === 'archived') {
        params.set('status', ActivityStatus.archived);
      }
      if (typeFilter !== 'all') {
        params.set('type', typeFilter);
      }
      if (levelFilter !== 'all') {
        params.set('level', levelFilter);
      }
      if (unitFilter !== 'all') {
        params.set('unitId', unitFilter);
      }
      if (skillFilter !== 'all') {
        params.set('skillTag', skillFilter);
      }
      params.set('limit', '100');
      return apiFetch<ActivityListResponse>(`/api/v1/activities?${params.toString()}`, {
        schema: ActivityListResponseSchema,
        signal,
      });
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<ActivitySummary>(`/api/v1/activities/${id}/duplicate`, {
        method: 'POST',
        schema: ActivitySummarySchema,
      }),
    onSuccess: (duplicated) => {
      setActionSuccess('Actividad duplicada exitosamente');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      router.push(`/actividades/${duplicated.id}`);
    },
    onError: (err: unknown) => {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo duplicar la actividad');
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/activities/${id}/archive`, { method: 'POST' }),
    onSuccess: () => {
      setActionSuccess('Actividad archivada exitosamente');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
    },
    onError: (err: unknown) => {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo archivar la actividad');
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/activities/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      setActionSuccess('Actividad restaurada al catálogo');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
    },
    onError: (err: unknown) => {
      setActionError(err instanceof ApiError ? err.message : 'No se pudo restaurar la actividad');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/activities/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setActionSuccess('Borrador eliminado exitosamente');
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        if (err.code === 'ACTIVITY_DELETE_NOT_ALLOWED') {
          setActionError('No es posible eliminar la actividad: solo se pueden eliminar borradores sin asignaciones.');
        } else {
          setActionError(err.message);
        }
      } else {
        setActionError('No se pudo eliminar la actividad');
      }
    },
    onSettled: () => {
      setDeletingActivity(null);
    },
  });

  const handleDuplicate = (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    duplicateMutation.mutate(id);
  };

  const handleArchive = (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    archiveMutation.mutate(id);
  };

  const handleRestore = (id: string) => {
    setActionError(null);
    setActionSuccess(null);
    restoreMutation.mutate(id);
  };

  const handleDelete = (activity: ActivitySummary) => {
    setDeletingActivity(activity);
  };

  const handleConfirmDelete = () => {
    if (!deletingActivity) return;
    setActionError(null);
    setActionSuccess(null);
    deleteMutation.mutate(deletingActivity.id);
  };

  const isLoading = activitiesQuery.isLoading;
  const isMutatingRow =
    duplicateMutation.isPending ||
    archiveMutation.isPending ||
    restoreMutation.isPending ||
    deleteMutation.isPending;
  const activities: ActivitySummary[] = activitiesQuery.data?.items || [];
  const total = activitiesQuery.data?.total || 0;
  const hasFilters =
    statusFilter !== 'active' ||
    typeFilter !== 'all' ||
    levelFilter !== 'all' ||
    unitFilter !== 'all' ||
    skillFilter !== 'all';

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 id="activities-catalog-heading" className={styles.title}>
            Catálogo de Actividades
          </h1>
          <p className={styles.subtitle}>
            Diseña y gestiona actividades pedagógicas y microjuegos (niveles MCER A1–B2).
          </p>
        </div>
        <div className={styles.headerActions}>
          <button
            type="button"
            data-testid="teacher-units-open"
            className={styles.unitsButton}
            onClick={() => setIsUnitsModalOpen(true)}
          >
            <FolderKanban size={18} strokeWidth={2} aria-hidden="true" />
            Unidades
          </button>
          <Link href="/actividades/nueva" className={styles.createButton}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />
            Crear actividad
          </Link>
        </div>
      </header>

      {actionError && (
        <div role="alert" className={styles.alertError}>
          <span className={styles.alertMessage}>
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{actionError}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Cerrar mensaje de error"
            className={styles.alertDismiss}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      {actionSuccess && (
        <div role="status" className={styles.alertSuccess}>
          <span className={styles.alertMessage}>
            <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>{actionSuccess}</span>
          </span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            aria-label="Cerrar aviso"
            className={styles.alertDismiss}
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      )}

      <section aria-label="Filtros del catálogo" className={styles.filtersBar}>
        <div className={styles.filtersControls}>
          <div className={styles.segmentedWrap}>
            <span id="catalog-status-label" className={styles.filterLabel}>
              Estado
            </span>
            <div role="group" aria-labelledby="catalog-status-label" className={styles.segmented}>
              <button
                type="button"
                aria-pressed={statusFilter === 'active'}
                onClick={() => setStatusFilter('active')}
                className={styles.segmentButton}
              >
                Catálogo activo
              </button>
              <button
                type="button"
                aria-pressed={statusFilter === 'archived'}
                onClick={() => setStatusFilter('archived')}
                className={styles.segmentButton}
              >
                Archivadas
              </button>
            </div>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="filter-type" className={styles.filterLabel}>
              Tipo de actividad
            </label>
            <select
              id="filter-type"
              name="filter-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={styles.select}
            >
              <option value="all">Todos los tipos</option>
              <option value={ActivityType.fill_blank}>{typeLabels[ActivityType.fill_blank]}</option>
              <option value={ActivityType.open_question}>{typeLabels[ActivityType.open_question]}</option>
              <option value={ActivityType.speaking}>{typeLabels[ActivityType.speaking]}</option>
              <option value={ActivityType.game}>{typeLabels[ActivityType.game]}</option>
              <option value={ActivityType.exam}>{typeLabels[ActivityType.exam]}</option>
              <option value={ActivityType.listening}>{typeLabels[ActivityType.listening]}</option>
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="filter-level" className={styles.filterLabel}>
              Nivel MCER
            </label>
            <select
              id="filter-level"
              name="filter-level"
              value={levelFilter}
              onChange={(e) => {
                const nextLevel = e.target.value;
                setLevelFilter(nextLevel);
                if (unitFilter !== 'all' && unitFilter !== 'none' && nextLevel !== 'all') {
                  const selectedUnit = allUnits.find((u) => u.id === unitFilter);
                  if (selectedUnit && selectedUnit.level !== nextLevel) {
                    setUnitFilter('all');
                  }
                }
              }}
              className={styles.select}
            >
              <option value="all">Todos los niveles</option>
              <option value={Level.A1}>A1</option>
              <option value={Level.A2}>A2</option>
              <option value={Level.B1}>B1</option>
              <option value={Level.B2}>B2</option>
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="filter-unit" className={styles.filterLabel}>
              Unidad
            </label>
            <select
              id="filter-unit"
              name="filter-unit"
              data-testid="teacher-activities-unit-filter"
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className={styles.select}
            >
              <option value="all">Todas las unidades</option>
              <option value="none">Sin unidad</option>
              {filteredUnitOptions.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {levelFilter === 'all' ? `${unit.level} · ` : ''}
                  {unit.title}
                  {unit.archivedAt ? ' (Archivada)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="filter-skill" className={styles.filterLabel}>
              Habilidad
            </label>
            <select
              id="filter-skill"
              name="filter-skill"
              data-testid="teacher-activities-skill-filter"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              className={styles.select}
            >
              <option value="all">Todas las habilidades</option>
              {SKILL_TAGS.map((skill) => (
                <option key={skill} value={skill}>
                  {SKILL_TAG_DISPLAY_LABELS[skill]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className={styles.totalCount}>
          {total} actividad{total !== 1 ? 'es' : ''}
        </p>
      </section>

      <aside className={styles.callout} aria-label="Nota sobre actividades archivadas">
        <Info size={18} strokeWidth={1.75} className={styles.calloutIcon} aria-hidden="true" />
        <p>
          Archivar una actividad la oculta del catálogo activo, pero no cancela sus asignaciones existentes ni elimina las entregas.
        </p>
      </aside>

      {isLoading ? (
        <div role="status" className={styles.skeletonCard}>
          <span className="sr-only">Cargando catálogo de actividades…</span>
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
          <div className={styles.skeletonRow} />
        </div>
      ) : activitiesQuery.isError && !activitiesQuery.data ? (
        <ErrorState
          variant="teacher"
          editorial
          message={
            activitiesQuery.error instanceof ApiError
              ? activitiesQuery.error.message
              : 'No pudimos cargar el catálogo de actividades.'
          }
          onRetry={() => void activitiesQuery.refetch()}
        />
      ) : activities.length === 0 ? (
        <div className={styles.emptyCard}>
          <FoxExplorerIllustration className={styles.emptyFox} />
          {!hasFilters ? (
            <>
              <h2 className={styles.emptyTitle}>Aún no tienes actividades</h2>
              <p className={styles.emptyDescription}>
                Crea tu primera actividad para empezar a armar tus clases, ejercicios y asignaciones.
              </p>
              <div className={styles.emptyActions}>
                <Link href="/actividades/nueva" className={styles.createButton}>
                  <Plus size={18} strokeWidth={2} aria-hidden="true" />
                  Crear actividad
                </Link>
              </div>
            </>
          ) : (
            <>
              <h2 className={styles.emptyTitle}>No hay actividades que coincidan con estos filtros.</h2>
              <p className={styles.emptyDescription}>
                Prueba cambiando los criterios de búsqueda, revisando las archivadas o creando una nueva actividad.
              </p>
              <div className={styles.emptyActions}>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('active');
                    setTypeFilter('all');
                    setLevelFilter('all');
                    setUnitFilter('all');
                    setSkillFilter('all');
                  }}
                  className={styles.secondaryButton}
                >
                  Limpiar filtros
                </button>
                <Link href="/actividades/nueva" className={styles.createButton}>
                  <Plus size={18} strokeWidth={2} aria-hidden="true" />
                  Crear actividad
                </Link>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className={styles.tableWrap}>
          <EditorialTable labelledBy="activities-catalog-heading">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Título</th>
                <th scope="col" role="columnheader">Tipo</th>
                <th scope="col" role="columnheader">Nivel</th>
                <th scope="col" role="columnheader">Estado</th>
                <th scope="col" role="columnheader">Versión</th>
                <th scope="col" role="columnheader">Acciones</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {activities.map((act) => (
                <tr key={act.id} role="row">
                  <th scope="row" role="rowheader">
                    <div className={styles.titleStack}>
                      <span lang="en" className={styles.activityTitle}>
                        {act.title}
                      </span>
                      {act.unit && (
                        <span className={styles.unitBadge}>
                          <span lang="en">{act.unit.title}</span>
                          {act.unit.archivedAt ? ' (Archivada)' : ''}
                        </span>
                      )}
                    </div>
                  </th>
                  <td role="cell" className={styles.activityType}>
                    <span className={styles.mobileLabel} aria-hidden="true">
                      Tipo
                    </span>
                    <span>{typeLabels[act.type]}</span>
                  </td>
                  <td role="cell">
                    <span className={styles.mobileLabel} aria-hidden="true">
                      Nivel
                    </span>
                    <span className={styles.levelPill}>{act.level}</span>
                  </td>
                  <td role="cell">
                    <span className={styles.mobileLabel} aria-hidden="true">
                      Estado
                    </span>
                    <TeacherStatusBadge kind={statusBadgeKinds[act.status]} />
                  </td>
                  <td role="cell" className={styles.tabularCell}>
                    <span className={styles.mobileLabel} aria-hidden="true">
                      Versión
                    </span>
                    <span>v{act.version}</span>
                  </td>
                  <td role="cell" className={styles.actionsCell}>
                    <div className={styles.rowActions}>
                      <Link
                        href={`/actividades/${act.id}`}
                        aria-label={`${act.status === ActivityStatus.archived ? 'Ver' : 'Editar'} actividad: ${act.title}`}
                        className={styles.actionEdit}
                      >
                        {act.status === ActivityStatus.archived ? 'Ver' : 'Editar'}
                      </Link>
                      {act.status === ActivityStatus.published && act.type !== ActivityType.game && (
                        <Link
                          href={`/asignaciones/nueva?activityId=${encodeURIComponent(act.id)}`}
                          aria-label={`Asignar actividad: ${act.title}`}
                          className={styles.actionAssign}
                        >
                          Asignar
                        </Link>
                      )}
                      <button
                        type="button"
                        disabled={isMutatingRow}
                        onClick={() => handleDuplicate(act.id)}
                        aria-label={`Duplicar actividad: ${act.title}`}
                        className={styles.actionNeutral}
                      >
                        Duplicar
                      </button>
                      {act.type === ActivityType.game &&
                        isConvertibleGameMechanic(act.mechanic) && (
                          <button
                            type="button"
                            data-testid="teacher-game-convert-trigger"
                            disabled={isMutatingRow}
                            onClick={() => {
                              const mechanic = act.mechanic;
                              if (!isConvertibleGameMechanic(mechanic)) return;
                              setConvertingActivity({
                                id: act.id,
                                title: act.title,
                                mechanic,
                              });
                            }}
                            aria-label={`Crear otro juego con este contenido: ${act.title}`}
                            className={styles.actionNeutral}
                          >
                            Crear otro juego con este contenido
                          </button>
                        )}
                      {act.status === ActivityStatus.archived ? (
                        <button
                          type="button"
                          disabled={isMutatingRow}
                          onClick={() => handleRestore(act.id)}
                          aria-label={`Restaurar actividad: ${act.title}`}
                          className={styles.actionRestore}
                        >
                          Restaurar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isMutatingRow}
                          onClick={() => handleArchive(act.id)}
                          aria-label={`Archivar actividad: ${act.title}`}
                          className={styles.actionArchive}
                        >
                          Archivar
                        </button>
                      )}
                      {act.status === ActivityStatus.draft && (
                        <button
                          type="button"
                          disabled={isMutatingRow}
                          onClick={() => handleDelete(act)}
                          aria-label={`Eliminar borrador: ${act.title}`}
                          className={styles.actionDelete}
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </EditorialTable>
        </div>
      )}

      <EditorialConfirmDialog
        isOpen={!!deletingActivity}
        title="Eliminar borrador"
        message={
          deletingActivity
            ? `¿Seguro que deseas eliminar el borrador "${deletingActivity.title}"? Esta acción no se puede deshacer.`
            : '¿Seguro que deseas eliminar este borrador? Esta acción no se puede deshacer.'
        }
        confirmText="Eliminar borrador"
        cancelText="Cancelar"
        isDestructive={true}
        isPending={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeletingActivity(null)}
      />

      <UnitsManagerModal
        isOpen={isUnitsModalOpen}
        initialLevel={
          levelFilter === Level.A1 ||
          levelFilter === Level.A2 ||
          levelFilter === Level.B1 ||
          levelFilter === Level.B2
            ? levelFilter
            : Level.A1
        }
        onClose={() => setIsUnitsModalOpen(false)}
      />

      <ConvertGameModal
        isOpen={convertingActivity !== null}
        sourceActivity={convertingActivity}
        onClose={() => setConvertingActivity(null)}
      />
    </div>
  );
}
