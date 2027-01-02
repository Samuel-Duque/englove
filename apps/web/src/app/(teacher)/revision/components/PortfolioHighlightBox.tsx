'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark, BookmarkCheck, Trash2 } from 'lucide-react';
import {
  PORTFOLIO_MAX_ITEMS,
  PORTFOLIO_NOTE_MAX_LENGTH,
  PORTFOLIO_UNPIN_GRACE_DAYS,
  PortfolioToggleResponse,
  PortfolioToggleResponseSchema,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../../components/ui/modal';
import { apiFetch, ApiError } from '../../../../lib/api';
import styles from '../revision.module.css';

export function mapPortfolioErrorMessage(code: string | undefined, fallback?: string): string {
  switch (code) {
    case 'PORTFOLIO_LIMIT_REACHED':
      return 'Este estudiante ya alcanzó el máximo de 5 audios en su portafolio de voz. Quita uno desde su ficha para guardar este.';
    case 'PORTFOLIO_MEDIA_NOT_ELIGIBLE':
      return 'Solo se pueden guardar en el portafolio audios de Speaking listos y entregados.';
    case 'MEDIA_NOT_FOUND':
      return 'Este audio ya no está disponible.';
    default:
      return fallback || 'No pudimos actualizar el portafolio de voz. Intenta de nuevo.';
  }
}

export function needsUnpinGraceWarning(retentionUntil: string | null | undefined): boolean {
  if (!retentionUntil) return false;
  const retentionMs = new Date(retentionUntil).getTime();
  if (Number.isNaN(retentionMs)) return false;
  return retentionMs < Date.now() + PORTFOLIO_UNPIN_GRACE_DAYS * 24 * 60 * 60 * 1000;
}

export interface PortfolioHighlightBoxProps {
  mediaId: string;
  studentId: string;
  isHighlighted: boolean;
  initialNote: string | null;
  retentionUntil: string | null;
  studentPortfolioCount: number;
}

export function PortfolioHighlightBox({
  mediaId,
  studentId,
  isHighlighted,
  initialNote,
  retentionUntil,
  studentPortfolioCount,
}: PortfolioHighlightBoxProps) {
  const queryClient = useQueryClient();
  const [highlighted, setHighlighted] = useState(isHighlighted);
  const [count, setCount] = useState(studentPortfolioCount);
  const [note, setNote] = useState(initialNote ?? '');
  const [savedNote, setSavedNote] = useState(initialNote ?? '');
  const [currentRetentionUntil, setCurrentRetentionUntil] = useState<string | null>(retentionUntil);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isRemoveModalOpen, setIsRemoveModalOpen] = useState(false);

  useEffect(() => {
    setHighlighted(isHighlighted);
    setCount(studentPortfolioCount);
    setNote(initialNote ?? '');
    setSavedNote(initialNote ?? '');
    setCurrentRetentionUntil(retentionUntil);
    setFeedback(null);
    setErrorText(null);
    setIsRemoveModalOpen(false);
  }, [mediaId, isHighlighted, initialNote, retentionUntil, studentPortfolioCount]);

  const toggleMutation = useMutation({
    mutationFn: (payload: { highlighted: boolean; note?: string | null }) =>
      apiFetch<PortfolioToggleResponse>(`/api/v1/reviews/media/${mediaId}/portfolio`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
        schema: PortfolioToggleResponseSchema,
      }),
    onSuccess: (res) => {
      setHighlighted(res.isPortfolioHighlight);
      setCount(res.studentPortfolioCount);
      setNote(res.portfolioNote ?? '');
      setSavedNote(res.portfolioNote ?? '');
      setCurrentRetentionUntil(res.retentionUntil);
      setErrorText(null);
      setIsRemoveModalOpen(false);

      if (res.isPortfolioHighlight) {
        setFeedback('Audio guardado en el portafolio de voz.');
      } else if (res.gracePeriodApplied) {
        setFeedback(
          'Audio retirado del portafolio. Se conservará 7 días más antes de eliminarse.',
        );
      } else {
        setFeedback('Audio retirado del portafolio de voz.');
      }

      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['stats', 'student', studentId] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'student-portfolio', studentId] });
    },
    onError: (err: unknown) => {
      setFeedback(null);
      setIsRemoveModalOpen(false);
      setErrorText(
        err instanceof ApiError
          ? mapPortfolioErrorMessage(err.code, err.message)
          : 'No pudimos actualizar el portafolio de voz.',
      );
    },
  });

  const isLimitReached = !highlighted && count >= PORTFOLIO_MAX_ITEMS;
  const noteChanged = note.trim() !== savedNote.trim();

  const handleSaveHighlight = () => {
    setFeedback(null);
    setErrorText(null);
    toggleMutation.mutate({
      highlighted: true,
      note: note.trim() ? note.trim() : null,
    });
  };

  const handleRequestRemove = () => {
    setFeedback(null);
    setErrorText(null);
    if (needsUnpinGraceWarning(currentRetentionUntil)) {
      setIsRemoveModalOpen(true);
      return;
    }
    toggleMutation.mutate({ highlighted: false });
  };

  return (
    <div className={styles.portfolioBox} aria-label="Portafolio longitudinal de voz">
      <div className={styles.portfolioBoxHead}>
        <span className={styles.portfolioBoxTitle}>
          {highlighted ? (
            <BookmarkCheck size={16} strokeWidth={2} aria-hidden="true" />
          ) : (
            <Bookmark size={16} strokeWidth={2} aria-hidden="true" />
          )}
          <span>
            {highlighted
              ? `En portafolio de voz (${count}/${PORTFOLIO_MAX_ITEMS})`
              : 'Portafolio de voz'}
          </span>
        </span>
        <span
          className={styles.portfolioCountPill}
          data-testid="teacher-review-portfolio-count"
        >
          {count}/{PORTFOLIO_MAX_ITEMS}
        </span>
      </div>

      <label htmlFor={`portfolio-note-${mediaId}`} className={styles.portfolioNoteLabel}>
        Nota para el portafolio (opcional, máx. {PORTFOLIO_NOTE_MAX_LENGTH} caracteres)
      </label>
      <textarea
        id={`portfolio-note-${mediaId}`}
        data-testid="teacher-review-portfolio-note"
        rows={2}
        maxLength={PORTFOLIO_NOTE_MAX_LENGTH}
        disabled={toggleMutation.isPending || isLimitReached}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ej. Excelente claridad al describir tu rutina diaria."
        className={styles.portfolioNoteInput}
      />

      {isLimitReached && (
        <p className={styles.portfolioLimitHint} role="status">
          Este estudiante ya tiene 5 audios en su portafolio. Libera un espacio desde su{' '}
          <Link href={`/estadisticas/estudiantes/${studentId}#portafolio-voz`}>
            ficha estadística
          </Link>
          .
        </p>
      )}

      <div className={styles.portfolioActions}>
        {highlighted ? (
          <>
            <button
              type="button"
              data-testid="teacher-review-portfolio-toggle"
              disabled={toggleMutation.isPending || !noteChanged}
              onClick={handleSaveHighlight}
              className={styles.portfolioSecondaryBtn}
            >
              {toggleMutation.isPending ? 'Guardando…' : 'Guardar nota'}
            </button>
            <button
              type="button"
              disabled={toggleMutation.isPending}
              onClick={handleRequestRemove}
              className={styles.portfolioRemoveBtn}
            >
              <Trash2 size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Quitar del portafolio</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            data-testid="teacher-review-portfolio-toggle"
            disabled={toggleMutation.isPending || isLimitReached}
            onClick={handleSaveHighlight}
            className={styles.portfolioPrimaryBtn}
          >
            <Bookmark size={15} strokeWidth={2} aria-hidden="true" />
            <span>
              {toggleMutation.isPending ? 'Guardando…' : 'Guardar en portafolio de voz'}
            </span>
          </button>
        )}
      </div>

      {feedback && (
        <p className={styles.portfolioFeedbackOk} role="status">
          {feedback}
        </p>
      )}
      {errorText && (
        <p className={styles.portfolioFeedbackErr} role="alert">
          {errorText}
        </p>
      )}

      <AccessibleModal
        isOpen={isRemoveModalOpen}
        onClose={() => setIsRemoveModalOpen(false)}
        title="Quitar audio del portafolio de voz"
        description="Este audio superó su periodo habitual de retención."
      >
        <p className={styles.portfolioModalCopy}>
          Este audio superó su periodo habitual de retención. Si lo quitas del portafolio, se
          conservará 7 días más antes de eliminarse definitivamente.
        </p>
        <div className={styles.portfolioModalActions}>
          <button
            type="button"
            onClick={() => setIsRemoveModalOpen(false)}
            className={styles.portfolioSecondaryBtn}
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="teacher-review-portfolio-remove-confirm"
            disabled={toggleMutation.isPending}
            onClick={() => toggleMutation.mutate({ highlighted: false })}
            className={styles.portfolioRemoveBtn}
          >
            {toggleMutation.isPending ? 'Quitando…' : 'Sí, quitar del portafolio'}
          </button>
        </div>
      </AccessibleModal>
    </div>
  );
}
