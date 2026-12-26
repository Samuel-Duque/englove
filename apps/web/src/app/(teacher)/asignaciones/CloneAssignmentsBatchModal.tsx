'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Copy } from 'lucide-react';
import {
  ASSIGNMENT_CLONE_BATCH_MAX,
  AssignmentAvailability,
  AssignmentListResponse,
  AssignmentListResponseSchema,
  CloneAssignmentsBatchResponseSchema,
} from '@upward-english/shared';
import { ApiError, apiFetch } from '../../../lib/api';
import { AccessibleModal } from '../../../components/ui/modal';
import {
  bogotaLocalInputToIso,
  computeCloneBatchPreview,
  getBogotaDateInputValue,
} from './calendar-helpers';
import styles from './asignaciones.module.css';

export interface CloneAssignmentsBatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: ReadonlyArray<{ id: string; name: string; archivedAt?: string | null }>;
  onSuccess: (count: number) => void;
}

function translateCloneError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'ASSIGNMENT_CLONE_DATES_EXPIRED':
        return 'Con la fecha elegida, una o más tareas quedarían ya vencidas. Elige una fecha de inicio más reciente.';
      case 'ASSIGNMENT_ALREADY_ACTIVE':
        return 'Una o más actividades seleccionadas ya tienen una asignación activa en el grupo destino.';
      case 'GROUP_ARCHIVED':
        return 'El grupo destino está archivado. Elige un grupo activo.';
      case 'ACTIVITY_NOT_ASSIGNABLE':
        return 'Solo puedes clonar asignaciones cuyas actividades sigan publicadas.';
      case 'GAME_ASSIGNMENT_NOT_ALLOWED':
        return 'Los microjuegos están abiertos a todos los alumnos y no se clonan a grupos.';
      default:
        return err.message || 'No pudimos clonar las asignaciones.';
    }
  }
  return 'No pudimos clonar las asignaciones.';
}

export function CloneAssignmentsBatchModal({
  isOpen,
  onClose,
  groups,
  onSuccess,
}: CloneAssignmentsBatchModalProps) {
  const queryClient = useQueryClient();
  const activeGroups = useMemo(() => groups.filter((g) => !g.archivedAt), [groups]);

  const [sourceGroupId, setSourceGroupId] = useState<string>('');
  const [targetGroupId, setTargetGroupId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [anchorInput, setAnchorInput] = useState<string>(() => {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return getBogotaDateInputValue(tomorrow);
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sourceAssignmentsQuery = useQuery({
    queryKey: ['teacher', 'assignments', 'clone-source', sourceGroupId],
    queryFn: ({ signal }) =>
      apiFetch<AssignmentListResponse>(
        `/api/v1/assignments?groupId=${encodeURIComponent(sourceGroupId)}&limit=100`,
        { schema: AssignmentListResponseSchema, signal },
      ),
    enabled: isOpen && Boolean(sourceGroupId),
  });

  const targetActiveQuery = useQuery({
    queryKey: ['teacher', 'assignments', 'clone-target-active', targetGroupId],
    queryFn: ({ signal }) =>
      apiFetch<AssignmentListResponse>(
        `/api/v1/assignments?groupId=${encodeURIComponent(targetGroupId)}&limit=100`,
        { schema: AssignmentListResponseSchema, signal },
      ),
    enabled: isOpen && Boolean(targetGroupId),
  });

  const selectableSources = useMemo(() => {
    const rows = sourceAssignmentsQuery.data?.items ?? [];
    return rows.filter((r) => r.availability !== AssignmentAvailability.cancelled);
  }, [sourceAssignmentsQuery.data]);

  const selectedSources = useMemo(() => {
    const idSet = new Set(selectedIds);
    return selectableSources.filter((r) => idSet.has(r.id));
  }, [selectableSources, selectedIds]);

  const targetActiveActivityIds = useMemo(() => {
    const rows = targetActiveQuery.data?.items ?? [];
    const now = Date.now();
    const set = new Set<string>();
    for (const r of rows) {
      if (
        r.availability !== AssignmentAvailability.cancelled &&
        new Date(r.dueAt).getTime() >= now
      ) {
        set.add(r.activity.id);
      }
    }
    return set;
  }, [targetActiveQuery.data]);

  const anchorIso = useMemo(() => bogotaLocalInputToIso(anchorInput), [anchorInput]);

  const previewRows = useMemo(
    () => computeCloneBatchPreview(selectedSources, anchorIso, targetActiveActivityIds),
    [selectedSources, anchorIso, targetActiveActivityIds],
  );

  const hasPreviewBlocker = previewRows.some(
    (r) => r.isExpired || r.hasConflict || r.isDuplicateInBatch,
  );

  const cloneMutation = useMutation({
    mutationFn: async () => {
      if (!anchorIso) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'Indica una fecha y hora de inicio válida.');
      }
      return apiFetch('/api/v1/assignments/clone-batch', {
        method: 'POST',
        body: JSON.stringify({
          sourceAssignmentIds: selectedIds,
          targetGroupId,
          anchorOpensAt: anchorIso,
        }),
        schema: CloneAssignmentsBatchResponseSchema,
      });
    },
    onSuccess: (data) => {
      setErrorMessage(null);
      setSelectedIds([]);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'assignments'] });
      onSuccess(data.count);
      onClose();
    },
    onError: (err: unknown) => {
      setErrorMessage(translateCloneError(err));
    },
  });

  const handleToggleId = (id: string) => {
    setErrorMessage(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= ASSIGNMENT_CLONE_BATCH_MAX) return prev;
      return [...prev, id];
    });
  };

  const canSubmit =
    selectedIds.length >= 1 &&
    Boolean(targetGroupId) &&
    Boolean(anchorIso) &&
    !hasPreviewBlocker &&
    !cloneMutation.isPending;

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Clonar asignaciones a otro grupo"
      description="Copia hasta 25 tareas no canceladas manteniendo sus duraciones relativas en hora de Colombia."
      maxWidthClass="max-w-3xl"
    >
      <div className={styles.cloneModalBody} data-testid="teacher-clone-batch-modal">
        <div className={styles.cloneFormGrid}>
          <div className={styles.filterField}>
            <label htmlFor="clone-source-group" className={styles.filterLabel}>
              Grupo origen
            </label>
            <select
              id="clone-source-group"
              className={styles.select}
              value={sourceGroupId}
              onChange={(e) => {
                setSourceGroupId(e.target.value);
                setSelectedIds([]);
                setErrorMessage(null);
              }}
            >
              <option value="">Selecciona un grupo origen…</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.archivedAt ? ' (Archivado)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="clone-target-group" className={styles.filterLabel}>
              Grupo destino (activo)
            </label>
            <select
              id="clone-target-group"
              data-testid="teacher-clone-batch-target-group"
              className={styles.select}
              value={targetGroupId}
              onChange={(e) => {
                setTargetGroupId(e.target.value);
                setErrorMessage(null);
              }}
            >
              <option value="">Selecciona un grupo destino…</option>
              {activeGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className={styles.filterField}>
          <label htmlFor="clone-anchor-date" className={styles.filterLabel}>
            Inicio de la primera tarea en el grupo destino (hora Colombia)
          </label>
          <input
            id="clone-anchor-date"
            data-testid="teacher-clone-batch-anchor"
            type="datetime-local"
            className={styles.select}
            value={anchorInput}
            onChange={(e) => {
              setAnchorInput(e.target.value);
              setErrorMessage(null);
            }}
          />
        </div>

        {sourceGroupId && (
          <div className={styles.cloneSelectionBox}>
            <div className={styles.cloneSelectionHeader}>
              <span className={styles.filterLabel}>
                Tareas disponibles ({selectableSources.length}) · Seleccionadas: {selectedIds.length}/{ASSIGNMENT_CLONE_BATCH_MAX}
              </span>
            </div>

            {sourceAssignmentsQuery.isLoading ? (
              <p role="status" className={styles.timezoneNote}>
                Cargando asignaciones del grupo origen…
              </p>
            ) : selectableSources.length === 0 ? (
              <p role="status" className={styles.timezoneNote}>
                Este grupo no tiene asignaciones no canceladas para clonar.
              </p>
            ) : (
              <div className={styles.cloneCheckList}>
                {selectableSources.map((src) => {
                  const checked = selectedIds.includes(src.id);
                  const disabled = !checked && selectedIds.length >= ASSIGNMENT_CLONE_BATCH_MAX;
                  return (
                    <label key={src.id} className={styles.cloneCheckRow}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => handleToggleId(src.id)}
                      />
                      <span lang="en" className={styles.cloneCheckTitle}>
                        {src.activity.title}
                      </span>
                      <span className={styles.cloneCheckMeta}>Nivel {src.activity.level}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {previewRows.length > 0 && (
          <div className={styles.clonePreviewBox} data-testid="teacher-clone-batch-preview">
            <h3 className={styles.clonePreviewTitle}>Vista previa de fechas</h3>
            <div className={styles.clonePreviewList}>
              {previewRows.map((row) => (
                <div
                  key={row.sourceId}
                  className={`${styles.clonePreviewRow} ${
                    row.isExpired || row.hasConflict || row.isDuplicateInBatch
                      ? styles.clonePreviewRowAlert
                      : ''
                  }`}
                >
                  <div>
                    <strong lang="en">{row.activityTitle}</strong>
                    <p className={styles.timezoneNote}>
                      Abre: {row.newOpensAtLabel} · Cierra: {row.newDueAtLabel}
                    </p>
                  </div>
                  {row.isExpired ? (
                    <span className={styles.cloneAlertBadge}>
                      <AlertTriangle size={14} aria-hidden="true" /> Quedaría vencida
                    </span>
                  ) : row.hasConflict ? (
                    <span className={styles.cloneAlertBadge}>
                      <AlertTriangle size={14} aria-hidden="true" /> Ya activa en destino
                    </span>
                  ) : row.isDuplicateInBatch ? (
                    <span className={styles.cloneAlertBadge}>
                      <AlertTriangle size={14} aria-hidden="true" /> Actividad repetida
                    </span>
                  ) : (
                    <span className={styles.cloneOkBadge}>
                      <CheckCircle2 size={14} aria-hidden="true" /> Lista
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {errorMessage && (
          <p className={styles.cloneErrorBox} role="alert" aria-live="polite">
            {errorMessage}
          </p>
        )}

        <div className={styles.cloneActionsRow}>
          <button type="button" className={styles.secondaryButton} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={styles.primaryCta}
            data-testid="teacher-clone-batch-submit"
            disabled={!canSubmit}
            onClick={() => cloneMutation.mutate()}
          >
            <Copy size={16} aria-hidden="true" />
            {cloneMutation.isPending
              ? 'Clonando…'
              : `Clonar ${selectedIds.length} asignaci${selectedIds.length === 1 ? 'ón' : 'ones'}`}
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
