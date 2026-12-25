'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleAlert,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  Level,
  UNIT_DESCRIPTION_MAX_LENGTH,
  UNIT_TITLE_MAX_LENGTH,
  UnitListResponseSchema,
  UnitViewSchema,
  type UnitListResponse,
  type UnitView,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { mapUnitErrorMessage } from '../../../lib/unit-errors';
import { ErrorState } from '../../../components/error-state';
import { AccessibleModal } from '../../../components/ui/modal';
import { EditorialConfirmDialog } from '../../../components/teacher-editorial';
import styles from './units-manager-modal.module.css';

function isLevel(value: string): value is Level {
  return (
    value === Level.A1 ||
    value === Level.A2 ||
    value === Level.B1 ||
    value === Level.B2
  );
}

interface UnitsManagerModalProps {
  isOpen: boolean;
  initialLevel?: Level;
  onClose: () => void;
}

export function UnitsManagerModal({
  isOpen,
  initialLevel = Level.A1,
  onClose,
}: UnitsManagerModalProps) {
  const queryClient = useQueryClient();
  const [selectedLevel, setSelectedLevel] = useState<Level>(initialLevel);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  const [showArchived, setShowArchived] = useState(false);
  const [editingUnit, setEditingUnit] = useState<UnitView | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [deletingUnit, setDeletingUnit] = useState<UnitView | null>(null);

  if (isOpen && !prevIsOpen) {
    setPrevIsOpen(true);
    setSelectedLevel(initialLevel);
    setEditingUnit(null);
    setTitle('');
    setDescription('');
    setFeedbackError(null);
    setFeedbackSuccess(null);
  } else if (!isOpen && prevIsOpen) {
    setPrevIsOpen(false);
  }

  const unitsQuery = useQuery({
    queryKey: ['teacher', 'units', 'manager', selectedLevel, showArchived],
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ level: selectedLevel });
      if (showArchived) {
        params.set('includeArchived', 'true');
      }
      return apiFetch<UnitListResponse>(`/api/v1/units?${params.toString()}`, {
        schema: UnitListResponseSchema,
        signal,
      });
    },
    enabled: isOpen,
  });

  const invalidateUnits = () => {
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'units'] });
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
  };

  const resetForm = () => {
    setEditingUnit(null);
    setTitle('');
    setDescription('');
  };

  const createMutation = useMutation({
    mutationFn: (payload: { level: Level; title: string; description: string | null }) =>
      apiFetch<UnitView>('/api/v1/units', {
        method: 'POST',
        body: JSON.stringify(payload),
        schema: UnitViewSchema,
      }),
    onSuccess: (created) => {
      resetForm();
      setFeedbackError(null);
      setFeedbackSuccess(`Unidad "${created.title}" creada.`);
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo crear la unidad.',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: { id: string; title: string; description: string | null }) =>
      apiFetch<UnitView>(`/api/v1/units/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: payload.title,
          description: payload.description,
        }),
        schema: UnitViewSchema,
      }),
    onSuccess: (updated) => {
      resetForm();
      setFeedbackError(null);
      setFeedbackSuccess(`Unidad "${updated.title}" actualizada.`);
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo actualizar la unidad.',
      );
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (unitIds: string[]) =>
      apiFetch<UnitListResponse>('/api/v1/units/reorder', {
        method: 'PUT',
        body: JSON.stringify({ level: selectedLevel, unitIds }),
        schema: UnitListResponseSchema,
      }),
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess('Orden de unidades actualizado.');
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo reordenar las unidades.',
      );
    },
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<UnitView>(`/api/v1/units/${id}/archive`, {
        method: 'POST',
        schema: UnitViewSchema,
      }),
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess('Unidad archivada. Sus actividades e historial se conservan.');
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo archivar la unidad.',
      );
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<UnitView>(`/api/v1/units/${id}/restore`, {
        method: 'POST',
        schema: UnitViewSchema,
      }),
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess('Unidad restaurada al final del nivel.');
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo restaurar la unidad.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/units/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setFeedbackError(null);
      setFeedbackSuccess('Unidad eliminada.');
      invalidateUnits();
    },
    onError: (err: unknown) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof ApiError
          ? mapUnitErrorMessage(err.code, err.message)
          : 'No se pudo eliminar la unidad.',
      );
    },
    onSettled: () => {
      setDeletingUnit(null);
    },
  });

  const items = unitsQuery.data?.items ?? [];
  const activeItems = items.filter((unit) => unit.archivedAt === null);
  const isBusy =
    createMutation.isPending ||
    updateMutation.isPending ||
    reorderMutation.isPending ||
    archiveMutation.isPending ||
    restoreMutation.isPending ||
    deleteMutation.isPending;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();
    if (!trimmedTitle) {
      setFeedbackSuccess(null);
      setFeedbackError('Escribe un título para la unidad.');
      return;
    }
    setFeedbackError(null);
    setFeedbackSuccess(null);

    if (editingUnit) {
      updateMutation.mutate({
        id: editingUnit.id,
        title: trimmedTitle,
        description: trimmedDescription.length > 0 ? trimmedDescription : null,
      });
      return;
    }

    createMutation.mutate({
      level: selectedLevel,
      title: trimmedTitle,
      description: trimmedDescription.length > 0 ? trimmedDescription : null,
    });
  };

  const handleMove = (unitId: string, direction: -1 | 1) => {
    const activeIds = activeItems.map((u) => u.id);
    const currentIndex = activeIds.indexOf(unitId);
    const nextIndex = currentIndex + direction;
    if (currentIndex === -1 || nextIndex < 0 || nextIndex >= activeIds.length) {
      return;
    }
    const reordered = [...activeIds];
    const [moved] = reordered.splice(currentIndex, 1);
    if (!moved) return;
    reordered.splice(nextIndex, 0, moved);
    setFeedbackError(null);
    setFeedbackSuccess(null);
    reorderMutation.mutate(reordered);
  };

  return (
    <>
      <AccessibleModal
        isOpen={isOpen}
        onClose={onClose}
        title="Unidades curriculares"
        description="Organiza tus actividades por unidad y nivel MCER (máx. 30 activas por nivel y 100 por organización)."
        maxWidthClass="max-w-2xl"
        dialogClassName={styles.dialog}
      >
        <div className={styles.wrapper} data-testid="teacher-units-modal">
          <div className={styles.controlsRow}>
            <div className={styles.field}>
              <label htmlFor="units-level-select" className={styles.label}>
                Nivel MCER
              </label>
              <select
                id="units-level-select"
                data-testid="teacher-units-level-select"
                className={styles.select}
                value={selectedLevel}
                onChange={(e) => {
                  if (isLevel(e.target.value)) {
                    setSelectedLevel(e.target.value);
                    resetForm();
                    setFeedbackError(null);
                    setFeedbackSuccess(null);
                  }
                }}
              >
                <option value={Level.A1}>A1</option>
                <option value={Level.A2}>A2</option>
                <option value={Level.B1}>B1</option>
                <option value={Level.B2}>B2</option>
              </select>
            </div>

            <label className={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              <span>Mostrar archivadas</span>
            </label>
          </div>

          {feedbackError && (
            <div role="alert" className={styles.alertError}>
              <CircleAlert size={18} aria-hidden="true" />
              <span>{feedbackError}</span>
            </div>
          )}

          {feedbackSuccess && (
            <div role="status" className={styles.alertSuccess}>
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>{feedbackSuccess}</span>
            </div>
          )}

          <form
            className={styles.formCard}
            data-testid="teacher-units-create-form"
            onSubmit={handleSubmit}
          >
            <h3 className={styles.formHeading}>
              {editingUnit
                ? `Editar unidad (${editingUnit.level})`
                : `Nueva unidad en nivel ${selectedLevel}`}
            </h3>

            <div className={styles.field}>
              <label htmlFor="unit-title-input" className={styles.label}>
                Título de la unidad *
              </label>
              <input
                id="unit-title-input"
                data-testid="teacher-units-title-input"
                type="text"
                lang="en"
                required
                maxLength={UNIT_TITLE_MAX_LENGTH}
                className={styles.input}
                placeholder="Ej. Unit 1: Greetings & Family"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <p className={styles.helperText}>
                {title.length}/{UNIT_TITLE_MAX_LENGTH} caracteres
              </p>
            </div>

            <div className={styles.field}>
              <label htmlFor="unit-description-input" className={styles.label}>
                Descripción pedagógica (opcional)
              </label>
              <textarea
                id="unit-description-input"
                data-testid="teacher-units-description-input"
                maxLength={UNIT_DESCRIPTION_MAX_LENGTH}
                className={styles.textarea}
                placeholder="Ej. Vocabulario básico para saludar y presentar a la familia."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
              <p className={styles.helperText}>
                {description.length}/{UNIT_DESCRIPTION_MAX_LENGTH} caracteres
              </p>
            </div>

            <div className={styles.formActions}>
              <button
                type="submit"
                data-testid="teacher-units-submit"
                disabled={isBusy}
                className={styles.primaryButton}
              >
                {editingUnit
                  ? updateMutation.isPending
                    ? 'Guardando…'
                    : 'Guardar cambios'
                  : createMutation.isPending
                    ? 'Creando…'
                    : 'Crear unidad'}
              </button>
              {editingUnit && (
                <button
                  type="button"
                  disabled={isBusy}
                  className={styles.secondaryButton}
                  onClick={resetForm}
                >
                  Cancelar edición
                </button>
              )}
            </div>
          </form>

          {unitsQuery.isLoading ? (
            <div role="status" className={styles.loadingState}>
              Cargando unidades del nivel {selectedLevel}…
            </div>
          ) : unitsQuery.isError ? (
            <ErrorState
              variant="teacher"
              editorial
              message={
                unitsQuery.error instanceof ApiError
                  ? mapUnitErrorMessage(unitsQuery.error.code, unitsQuery.error.message)
                  : 'No pudimos cargar las unidades de este nivel.'
              }
              onRetry={() => void unitsQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <p className={styles.emptyState}>
              Aún no has creado unidades para el nivel {selectedLevel}. Crea la primera para
              organizar tus actividades.
            </p>
          ) : (
            <ul className={styles.list} aria-label={`Unidades del nivel ${selectedLevel}`}>
              {items.map((unit) => {
                const isArchived = unit.archivedAt !== null;
                const activeIndex = activeItems.findIndex((u) => u.id === unit.id);
                const canMoveUp = !isArchived && activeIndex > 0;
                const canMoveDown =
                  !isArchived && activeIndex >= 0 && activeIndex < activeItems.length - 1;
                const canDelete = unit.activitiesCount === 0;

                return (
                  <li
                    key={unit.id}
                    data-testid={`teacher-unit-row-${unit.id}`}
                    className={`${styles.row} ${isArchived ? styles.rowArchived : ''}`}
                  >
                    <div className={styles.rowHeader}>
                      <div className={styles.rowTitleGroup}>
                        <h4 className={styles.rowTitle} lang="en">
                          {unit.title}
                        </h4>
                        {unit.description && (
                          <p className={styles.rowDescription}>{unit.description}</p>
                        )}
                      </div>
                      <div className={styles.rowMeta}>
                        <span className={styles.metaPill}>
                          {unit.activitiesCount}{' '}
                          {unit.activitiesCount === 1 ? 'actividad' : 'actividades'}
                        </span>
                        {isArchived && (
                          <span className={`${styles.metaPill} ${styles.archivedPill}`}>
                            Archivada
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={styles.rowActions}>
                      {!isArchived && (
                        <>
                          <button
                            type="button"
                            data-testid={`teacher-unit-move-up-${unit.id}`}
                            className={styles.iconButton}
                            disabled={isBusy || !canMoveUp}
                            aria-label={`Subir unidad: ${unit.title}`}
                            onClick={() => handleMove(unit.id, -1)}
                          >
                            <ArrowUp size={16} aria-hidden="true" />
                            <span>Subir</span>
                          </button>
                          <button
                            type="button"
                            data-testid={`teacher-unit-move-down-${unit.id}`}
                            className={styles.iconButton}
                            disabled={isBusy || !canMoveDown}
                            aria-label={`Bajar unidad: ${unit.title}`}
                            onClick={() => handleMove(unit.id, 1)}
                          >
                            <ArrowDown size={16} aria-hidden="true" />
                            <span>Bajar</span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className={styles.secondaryButton}
                        disabled={isBusy}
                        aria-label={`Editar unidad: ${unit.title}`}
                        onClick={() => {
                          setEditingUnit(unit);
                          setTitle(unit.title);
                          setDescription(unit.description ?? '');
                          setFeedbackError(null);
                          setFeedbackSuccess(null);
                        }}
                      >
                        <Pencil size={16} aria-hidden="true" />
                        <span>Editar</span>
                      </button>

                      {isArchived ? (
                        <button
                          type="button"
                          data-testid={`teacher-unit-restore-${unit.id}`}
                          className={styles.secondaryButton}
                          disabled={isBusy}
                          aria-label={`Restaurar unidad: ${unit.title}`}
                          onClick={() => restoreMutation.mutate(unit.id)}
                        >
                          <RotateCcw size={16} aria-hidden="true" />
                          <span>Restaurar</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`teacher-unit-archive-${unit.id}`}
                          className={styles.secondaryButton}
                          disabled={isBusy}
                          aria-label={`Archivar unidad: ${unit.title}`}
                          onClick={() => archiveMutation.mutate(unit.id)}
                        >
                          <Archive size={16} aria-hidden="true" />
                          <span>Archivar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        data-testid={`teacher-unit-delete-${unit.id}`}
                        className={styles.dangerButton}
                        disabled={isBusy || !canDelete}
                        aria-label={`Eliminar unidad: ${unit.title}`}
                        title={
                          canDelete
                            ? 'Eliminar unidad vacía'
                            : 'Esta unidad tiene actividades vinculadas. Archívala en lugar de eliminarla.'
                        }
                        onClick={() => setDeletingUnit(unit)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                        <span>Eliminar</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </AccessibleModal>

      <EditorialConfirmDialog
        isOpen={Boolean(deletingUnit)}
        title="Eliminar unidad"
        message={
          deletingUnit
            ? `¿Seguro que deseas eliminar la unidad "${deletingUnit.title}"? Esta acción no se puede deshacer.`
            : '¿Seguro que deseas eliminar esta unidad?'
        }
        confirmText="Eliminar unidad"
        cancelText="Cancelar"
        isDestructive={true}
        isPending={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingUnit) {
            deleteMutation.mutate(deletingUnit.id);
          }
        }}
        onCancel={() => setDeletingUnit(null)}
      />
    </>
  );
}
