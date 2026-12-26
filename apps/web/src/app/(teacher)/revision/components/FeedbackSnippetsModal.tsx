'use client';

import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  FEEDBACK_SNIPPET_CATEGORIES,
  FEEDBACK_SNIPPET_CATEGORY_LABELS,
  FEEDBACK_SNIPPET_MAX_LENGTH,
  FeedbackSnippetCategory,
  FeedbackSnippetView,
  FeedbackSnippetViewSchema,
  z,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../../components/ui/modal';
import { ApiError, apiFetch } from '../../../../lib/api';
import { mapReviewSpec20ErrorMessage } from '../../../../lib/review-spec20-errors';
import styles from '../revision.module.css';

function isFeedbackSnippetCategory(value: string): value is FeedbackSnippetCategory {
  return FEEDBACK_SNIPPET_CATEGORIES.some((cat) => cat === value);
}

const ReorderResponseSchema = z.object({
  items: z.array(FeedbackSnippetViewSchema),
});

export interface FeedbackSnippetsModalProps {
  isOpen: boolean;
  snippets: FeedbackSnippetView[];
  total: number;
  maxLimit: number;
  onClose: () => void;
}

export function FeedbackSnippetsModal({
  isOpen,
  snippets,
  total,
  maxLimit,
  onClose,
}: FeedbackSnippetsModalProps) {
  const queryClient = useQueryClient();
  const [newCategory, setNewCategory] = useState<FeedbackSnippetCategory>(
    FeedbackSnippetCategory.encouragement,
  );
  const [newText, setNewText] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCategory, setEditingCategory] = useState<FeedbackSnippetCategory>(
    FeedbackSnippetCategory.general,
  );
  const [editingText, setEditingText] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const invalidateSnippets = () =>
    queryClient.invalidateQueries({ queryKey: ['teacher', 'review-snippets'] });

  const createMutation = useMutation({
    mutationFn: (payload: { category: FeedbackSnippetCategory; text: string }) =>
      apiFetch('/api/v1/review-snippets', {
        method: 'POST',
        body: JSON.stringify(payload),
        schema: FeedbackSnippetViewSchema,
      }),
    onSuccess: () => {
      setNewText('');
      setErrorMsg(null);
      void invalidateSnippets();
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setErrorMsg(mapReviewSpec20ErrorMessage(err.code, err.message));
      } else {
        setErrorMsg('No se pudo crear la frase rápida.');
      }
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      category: FeedbackSnippetCategory;
      text: string;
    }) =>
      apiFetch(`/api/v1/review-snippets/${payload.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ category: payload.category, text: payload.text }),
        schema: FeedbackSnippetViewSchema,
      }),
    onSuccess: () => {
      setEditingId(null);
      setErrorMsg(null);
      void invalidateSnippets();
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setErrorMsg(mapReviewSpec20ErrorMessage(err.code, err.message));
      } else {
        setErrorMsg('No se pudo actualizar la frase rápida.');
      }
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiFetch('/api/v1/review-snippets/reorder', {
        method: 'PUT',
        body: JSON.stringify({ orderedIds }),
        schema: ReorderResponseSchema,
      }),
    onSuccess: () => {
      setErrorMsg(null);
      void invalidateSnippets();
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setErrorMsg(mapReviewSpec20ErrorMessage(err.code, err.message));
      } else {
        setErrorMsg('No se pudo reordenar las frases.');
      }
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/v1/review-snippets/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setErrorMsg(null);
      void invalidateSnippets();
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setErrorMsg(mapReviewSpec20ErrorMessage(err.code, err.message));
      } else {
        setErrorMsg('No se pudo eliminar la frase rápida.');
      }
    },
  });

  const isBusy =
    createMutation.isPending ||
    updateMutation.isPending ||
    reorderMutation.isPending ||
    deleteMutation.isPending;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newText.trim();
    if (!trimmed) {
      setErrorMsg('Escribe el texto de la frase rápida.');
      return;
    }
    setErrorMsg(null);
    createMutation.mutate({ category: newCategory, text: trimmed });
  };

  const handleStartEdit = (snippet: FeedbackSnippetView) => {
    setEditingId(snippet.id);
    setEditingCategory(snippet.category);
    setEditingText(snippet.text);
    setConfirmDeleteId(null);
    setErrorMsg(null);
  };

  const handleSaveEdit = () => {
    if (!editingId) return;
    const trimmed = editingText.trim();
    if (!trimmed) {
      setErrorMsg('El texto de la frase no puede quedar vacío.');
      return;
    }
    updateMutation.mutate({
      id: editingId,
      category: editingCategory,
      text: trimmed,
    });
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= snippets.length) return;
    const ids = snippets.map((s) => s.id);
    const currentId = ids[index];
    const targetId = ids[targetIdx];
    if (!currentId || !targetId) return;
    ids[index] = targetId;
    ids[targetIdx] = currentId;
    reorderMutation.mutate(ids);
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      dismissible={!isBusy}
      title="Banco de frases rápidas"
      description={`Organiza tus comentarios reutilizables (${total} / ${maxLimit}).`}
      dialogClassName={styles.snippetsModalDialog}
    >
      <div className={styles.snippetsModalBody}>
        {errorMsg && (
          <div role="alert" className={styles.bannerError}>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleCreate} className={styles.snippetsCreateForm} noValidate>
          <div className={styles.snippetsCreateRow}>
            <div className={styles.filterField}>
              <label htmlFor="new-snippet-category" className={styles.filterLabel}>
                Categoría
              </label>
              <select
                id="new-snippet-category"
                value={newCategory}
                onChange={(e) => {
                  const val = e.target.value;
                  if (isFeedbackSnippetCategory(val)) setNewCategory(val);
                }}
                className={styles.control}
                disabled={isBusy}
              >
                {FEEDBACK_SNIPPET_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {FEEDBACK_SNIPPET_CATEGORY_LABELS[category]}
                  </option>
                ))}
              </select>
            </div>
            <div className={styles.snippetsCounterBadge}>
              <span className={styles.tabular}>
                {total} / {maxLimit}
              </span>
            </div>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="new-snippet-text" className={styles.filterLabel}>
              Nueva frase rápida (máximo {FEEDBACK_SNIPPET_MAX_LENGTH} caracteres)
            </label>
            <textarea
              id="new-snippet-text"
              rows={2}
              maxLength={FEEDBACK_SNIPPET_MAX_LENGTH}
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              placeholder="Ej. Muy buena entonación al responder la pregunta."
              className={`${styles.control} ${styles.textarea}`}
              disabled={isBusy}
            />
          </div>

          <div className={styles.snippetsCreateActions}>
            <span className={styles.tabular}>
              {newText.length} / {FEEDBACK_SNIPPET_MAX_LENGTH}
            </span>
            <button
              type="submit"
              disabled={isBusy || total >= maxLimit}
              className={styles.submitButton}
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              <span>Agregar frase</span>
            </button>
          </div>
        </form>

        <div className={styles.snippetsManageList}>
          {snippets.length === 0 ? (
            <p className={styles.scoreHint}>
              Aún no tienes frases rápidas guardadas. Crea la primera para agilizar tus comentarios.
            </p>
          ) : (
            snippets.map((snippet, index) => {
              const isEditing = editingId === snippet.id;
              const isConfirmDelete = confirmDeleteId === snippet.id;

              return (
                <div key={snippet.id} className={styles.snippetManageRow}>
                  {isEditing ? (
                    <div className={styles.snippetEditForm}>
                      <select
                        aria-label="Editar categoría de la frase"
                        value={editingCategory}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (isFeedbackSnippetCategory(val)) setEditingCategory(val);
                        }}
                        className={styles.control}
                        disabled={isBusy}
                      >
                        {FEEDBACK_SNIPPET_CATEGORIES.map((category) => (
                          <option key={category} value={category}>
                            {FEEDBACK_SNIPPET_CATEGORY_LABELS[category]}
                          </option>
                        ))}
                      </select>
                      <textarea
                        aria-label="Editar texto de la frase"
                        rows={2}
                        maxLength={FEEDBACK_SNIPPET_MAX_LENGTH}
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        className={`${styles.control} ${styles.textarea}`}
                        disabled={isBusy}
                      />
                      <div className={styles.snippetRowButtons}>
                        <button
                          type="button"
                          className={styles.speedGraderBtn}
                          disabled={isBusy}
                          onClick={handleSaveEdit}
                        >
                          <Check size={15} aria-hidden="true" />
                          <span>Guardar</span>
                        </button>
                        <button
                          type="button"
                          className={styles.clearFiltersBtn}
                          disabled={isBusy}
                          onClick={() => setEditingId(null)}
                        >
                          <X size={15} aria-hidden="true" />
                          <span>Cancelar</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className={styles.snippetManageContent}>
                        <span className={styles.typePill}>
                          {FEEDBACK_SNIPPET_CATEGORY_LABELS[snippet.category]}
                        </span>
                        <p className={styles.snippetManageText}>{snippet.text}</p>
                      </div>

                      <div className={styles.snippetRowButtons}>
                        <button
                          type="button"
                          className={styles.snippetIconBtn}
                          aria-label={`Subir frase ${index + 1}`}
                          disabled={isBusy || index === 0}
                          onClick={() => handleMove(index, -1)}
                        >
                          <ArrowUp size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={styles.snippetIconBtn}
                          aria-label={`Bajar frase ${index + 1}`}
                          disabled={isBusy || index === snippets.length - 1}
                          onClick={() => handleMove(index, 1)}
                        >
                          <ArrowDown size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={styles.snippetIconBtn}
                          aria-label={`Editar frase ${index + 1}`}
                          disabled={isBusy}
                          onClick={() => handleStartEdit(snippet)}
                        >
                          <Pencil size={15} aria-hidden="true" />
                        </button>
                        {isConfirmDelete ? (
                          <button
                            type="button"
                            className={styles.snippetDeleteConfirmBtn}
                            disabled={isBusy}
                            onClick={() => deleteMutation.mutate(snippet.id)}
                          >
                            Confirmar
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.snippetIconBtn}
                            aria-label={`Eliminar frase ${index + 1}`}
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(snippet.id)}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className={styles.modalActions}>
          <button
            type="button"
            className={styles.clearFiltersBtn}
            disabled={isBusy}
            onClick={onClose}
          >
            Cerrar
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
