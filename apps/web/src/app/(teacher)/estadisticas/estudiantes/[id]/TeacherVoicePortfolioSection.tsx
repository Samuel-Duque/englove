'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pause, Play, RefreshCw, Save, Trash2 } from 'lucide-react';
import {
  MediaPlaybackUrlResponse,
  MediaPlaybackUrlResponseSchema,
  PORTFOLIO_MAX_ITEMS,
  PORTFOLIO_NOTE_MAX_LENGTH,
  PORTFOLIO_UNPIN_GRACE_DAYS,
  PortfolioItemView,
  PortfolioToggleResponse,
  PortfolioToggleResponseSchema,
  StudentPortfolioResponse,
  StudentPortfolioResponseSchema,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../../../components/ui/modal';
import { apiFetch, ApiError } from '../../../../../lib/api';
import {
  notifyAudioPlayerStarting,
  registerActiveAudioPlayer,
} from '../../../../../lib/audio-coordination';
import styles from './estudiante-stats.module.css';

const bogotaDateFormat = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatScore(score: number | null): string {
  return score === null ? '—' : score.toFixed(1).replace('.', ',');
}

function needsGraceWarning(retentionUntil: string | null): boolean {
  if (!retentionUntil) return false;
  const ms = new Date(retentionUntil).getTime();
  if (Number.isNaN(ms)) return false;
  return ms < Date.now() + PORTFOLIO_UNPIN_GRACE_DAYS * 24 * 60 * 60 * 1000;
}

function PortfolioItemCard({
  item,
  onMutated,
}: {
  item: PortfolioItemView;
  onMutated: (message: string) => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pauseSelfRef = useRef<() => void>(() => {});
  const [noteDraft, setNoteDraft] = useState(item.note ?? '');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState(0);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [itemError, setItemError] = useState<string | null>(null);
  const [isConfirmRemoveOpen, setIsConfirmRemoveOpen] = useState(false);

  useEffect(() => {
    setNoteDraft(item.note ?? '');
  }, [item.note]);

  const stopAudio = useCallback(() => {
    const el = audioRef.current;
    if (el && !el.paused) {
      el.pause();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    pauseSelfRef.current = stopAudio;
    const unregister = registerActiveAudioPlayer(() => pauseSelfRef.current());
    return () => {
      unregister();
      stopAudio();
    };
  }, [stopAudio]);

  const noteMutation = useMutation({
    mutationFn: (nextNote: string | null) =>
      apiFetch<PortfolioToggleResponse>(`/api/v1/reviews/media/${item.mediaId}/portfolio`, {
        method: 'PATCH',
        body: JSON.stringify({ highlighted: true, note: nextNote }),
        schema: PortfolioToggleResponseSchema,
      }),
    onSuccess: () => {
      setItemError(null);
      onMutated('Nota del portafolio actualizada.');
    },
    onError: (err: unknown) => {
      setItemError(err instanceof ApiError ? err.message : 'No pudimos guardar la nota.');
    },
  });

  const removeMutation = useMutation({
    mutationFn: () =>
      apiFetch<PortfolioToggleResponse>(`/api/v1/reviews/media/${item.mediaId}/portfolio`, {
        method: 'PATCH',
        body: JSON.stringify({ highlighted: false }),
        schema: PortfolioToggleResponseSchema,
      }),
    onSuccess: (res) => {
      setIsConfirmRemoveOpen(false);
      setItemError(null);
      onMutated(
        res.gracePeriodApplied
          ? 'Audio quitado. Se conservará 7 días más antes de eliminarse.'
          : 'Audio quitado del portafolio de voz.',
      );
    },
    onError: (err: unknown) => {
      setIsConfirmRemoveOpen(false);
      setItemError(err instanceof ApiError ? err.message : 'No pudimos quitar el audio.');
    },
  });

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (isPlaying && el) {
      el.pause();
      setIsPlaying(false);
      return;
    }
    setAudioError(null);

    let urlToPlay = audioUrl;
    if (!urlToPlay || Date.now() >= expiresAtMs - 15_000) {
      setIsLoadingAudio(true);
      try {
        const res = await apiFetch<MediaPlaybackUrlResponse>(
          `/api/v1/media/${item.mediaId}/url`,
          { schema: MediaPlaybackUrlResponseSchema },
        );
        urlToPlay = res.url;
        setAudioUrl(res.url);
        const expMs = new Date(res.expiresAt).getTime();
        setExpiresAtMs(
          Number.isFinite(expMs) ? expMs : Date.now() + (res.expiresIn ?? 300) * 1000,
        );
      } catch (err: unknown) {
        setIsLoadingAudio(false);
        setAudioError(
          err instanceof ApiError ? err.message : 'No pudimos cargar el audio.',
        );
        return;
      }
      setIsLoadingAudio(false);
    }

    if (!el || !urlToPlay) return;
    notifyAudioPlayerStarting(() => pauseSelfRef.current());
    if (el.src !== urlToPlay) {
      el.src = urlToPlay;
      el.load();
    }
    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      setIsPlaying(false);
      setAudioError('No pudimos reproducir el audio. Intenta de nuevo.');
    }
  };

  const noteChanged = noteDraft.trim() !== (item.note ?? '').trim();

  return (
    <li className={styles.portfolioCard} data-testid="stats-student-portfolio-item">
      <div className={styles.portfolioCardTop}>
        <div>
          <p className={styles.portfolioMeta}>
            <time dateTime={item.recordedAt}>
              {bogotaDateFormat.format(new Date(item.recordedAt))}
            </time>
            <span className={styles.badge}>Nivel {item.level}</span>
            <span className={styles.badge}>Nota {formatScore(item.score)} / 5,0</span>
          </p>
          <h4 className={styles.portfolioTitle} lang="en">
            {item.activityTitle}
          </h4>
        </div>

        <button
          type="button"
          className={styles.portfolioPlayBtn}
          data-testid="stats-student-portfolio-play"
          disabled={isLoadingAudio}
          aria-pressed={isPlaying}
          onClick={() => void handleTogglePlay()}
        >
          {isLoadingAudio ? (
            <Loader2 size={18} aria-hidden="true" />
          ) : isPlaying ? (
            <Pause size={18} aria-hidden="true" />
          ) : (
            <Play size={18} aria-hidden="true" />
          )}
          <span>{isLoadingAudio ? 'Cargando…' : isPlaying ? 'Pausar' : 'Escuchar'}</span>
        </button>
      </div>

      <audio
        ref={audioRef}
        preload="none"
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false);
          setAudioError('No pudimos reproducir el audio. Intenta de nuevo.');
        }}
      />

      {audioError && (
        <p className={styles.portfolioError} role="alert">
          {audioError}
        </p>
      )}

      <div className={styles.portfolioNoteRow}>
        <label htmlFor={`stats-portfolio-note-${item.mediaId}`} className={styles.muted}>
          Nota docente (máx. {PORTFOLIO_NOTE_MAX_LENGTH} caracteres)
        </label>
        <textarea
          id={`stats-portfolio-note-${item.mediaId}`}
          data-testid="stats-student-portfolio-note-input"
          rows={2}
          maxLength={PORTFOLIO_NOTE_MAX_LENGTH}
          value={noteDraft}
          disabled={noteMutation.isPending || removeMutation.isPending}
          onChange={(e) => setNoteDraft(e.target.value)}
          placeholder="Agrega una observación sobre la evolución de su pronunciación…"
          className={styles.portfolioTextarea}
        />
      </div>

      <div className={styles.portfolioCardActions}>
        <button
          type="button"
          className={styles.control}
          disabled={!noteChanged || noteMutation.isPending || removeMutation.isPending}
          onClick={() => noteMutation.mutate(noteDraft.trim() ? noteDraft.trim() : null)}
        >
          <Save size={16} aria-hidden="true" />
          <span>{noteMutation.isPending ? 'Guardando…' : 'Guardar nota'}</span>
        </button>
        <button
          type="button"
          className={styles.portfolioDangerBtn}
          data-testid="stats-student-portfolio-remove"
          disabled={removeMutation.isPending || noteMutation.isPending}
          onClick={() => {
            if (needsGraceWarning(item.retentionUntil)) {
              setIsConfirmRemoveOpen(true);
            } else {
              removeMutation.mutate();
            }
          }}
        >
          <Trash2 size={16} aria-hidden="true" />
          <span>Quitar del portafolio</span>
        </button>
      </div>

      {itemError && (
        <p className={styles.portfolioError} role="alert">
          {itemError}
        </p>
      )}

      <AccessibleModal
        isOpen={isConfirmRemoveOpen}
        onClose={() => setIsConfirmRemoveOpen(false)}
        title="Quitar audio del portafolio de voz"
        description="Este audio superó su periodo habitual de retención."
      >
        <p className={styles.muted}>
          Este audio superó su periodo habitual de retención. Si lo quitas del portafolio, se
          conservará 7 días más antes de eliminarse definitivamente.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.control}
            onClick={() => setIsConfirmRemoveOpen(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={styles.portfolioDangerBtn}
            disabled={removeMutation.isPending}
            onClick={() => removeMutation.mutate()}
          >
            {removeMutation.isPending ? 'Quitando…' : 'Sí, quitar del portafolio'}
          </button>
        </div>
      </AccessibleModal>
    </li>
  );
}

export function TeacherVoicePortfolioSection({ studentId }: { studentId: string }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const portfolioQuery = useQuery({
    queryKey: ['teacher', 'student-portfolio', studentId],
    queryFn: ({ signal }) =>
      apiFetch<StudentPortfolioResponse>(`/api/v1/students/${studentId}/portfolio`, {
        schema: StudentPortfolioResponseSchema,
        signal,
      }),
  });

  const handleMutated = (message: string) => {
    setNotice(message);
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'student-portfolio', studentId] });
    void queryClient.invalidateQueries({ queryKey: ['reviews'] });
  };

  const portfolio = portfolioQuery.data;
  const count = portfolio?.count ?? 0;
  const maxItems = portfolio?.maxItems ?? PORTFOLIO_MAX_ITEMS;

  return (
    <section
      id="portafolio-voz"
      className={`${styles.section} ${styles.panel}`}
      aria-labelledby="student-portfolio-heading"
      data-testid="stats-student-portfolio"
    >
      <div className={styles.sectionHeading}>
        <h2 id="student-portfolio-heading">
          Portafolio longitudinal de voz ({count}/{maxItems})
        </h2>
        <p>Evolución cronológica Antes → Hoy · Máximo {maxItems} audios protegidos</p>
      </div>

      {notice && (
        <p className={styles.portfolioSuccess} role="status">
          {notice}
        </p>
      )}

      {portfolioQuery.isPending ? (
        <p className={styles.muted} role="status">
          Cargando portafolio de voz…
        </p>
      ) : portfolioQuery.isError ? (
        <div className={styles.error}>
          <p role="alert">
            {portfolioQuery.error instanceof ApiError
              ? portfolioQuery.error.message
              : 'No pudimos cargar el portafolio de voz.'}
          </p>
          <button
            type="button"
            className={styles.control}
            onClick={() => void portfolioQuery.refetch()}
          >
            <RefreshCw size={16} aria-hidden="true" /> Reintentar
          </button>
        </div>
      ) : !portfolio || portfolio.items.length === 0 ? (
        <p className={styles.muted}>
          Aún no has guardado audios en el portafolio de voz de este estudiante. Puedes destacar
          hasta 5 grabaciones de Speaking desde Revisión.
        </p>
      ) : (
        <ol className={styles.portfolioTimeline}>
          {portfolio.items.map((item) => (
            <PortfolioItemCard
              key={item.mediaId}
              item={item}
              onMutated={handleMutated}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
