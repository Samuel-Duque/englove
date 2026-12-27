'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Pause, Play, RefreshCw } from 'lucide-react';
import {
  PortfolioAudioPlaybackUrlResponse,
  PortfolioAudioPlaybackUrlResponseSchema,
  PortfolioItemView,
  StudentPortfolioResponse,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../lib/api';
import {
  notifyAudioPlayerStarting,
  registerActiveAudioPlayer,
} from '../lib/audio-coordination';
import { ListenButton } from './listen-button';
import styles from './student-voice-portfolio.module.css';

const MAX_CONVERT_RETRIES = 3;
const CONVERT_RETRY_INTERVAL_MS = 5_000;

const bogotaDateFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function mapStudentPortfolioAudioError(err: unknown, isKids: boolean): string {
  if (err instanceof ApiError && err.code === 'MEDIA_NOT_FOUND') {
    return 'Este audio ya no está disponible en tu portafolio.';
  }
  return isKids
    ? 'No pudimos cargar tu audio. Toca Intentar de nuevo.'
    : 'No se pudo cargar la grabación. Intenta nuevamente.';
}

function StudentPortfolioAudioCard({
  item,
  isKids,
}: {
  item: PortfolioItemView;
  isKids: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isUnmountedRef = useRef(false);
  const convertRetriesRef = useRef(0);
  const pauseSelfRef = useRef<() => void>(() => {});

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [urlExpiresAtMs, setUrlExpiresAtMs] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(item.durationSeconds ?? 0);
  const [compatNotice, setCompatNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    pauseSelfRef.current = stopPlayback;
    const unregister = registerActiveAudioPlayer(() => pauseSelfRef.current());
    return () => {
      isUnmountedRef.current = true;
      unregister();
      clearRetryTimer();
      stopPlayback();
    };
  }, [clearRetryTimer, stopPlayback]);

  const startPlaybackWithUrl = useCallback(
    async (url: string) => {
      notifyAudioPlayerStarting(() => pauseSelfRef.current());
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.src !== url) {
        audio.src = url;
        audio.load();
      }
      try {
        await audio.play();
        if (!isUnmountedRef.current) {
          setIsPlaying(true);
          setErrorMessage(null);
        }
      } catch {
        if (!isUnmountedRef.current) {
          setIsPlaying(false);
          setErrorMessage(
            isKids
              ? 'No pudimos reproducir tu grabación. Toca Intentar de nuevo.'
              : 'No se pudo reproducir el audio. Intenta de nuevo.',
          );
        }
      }
    },
    [isKids],
  );

  const fetchPlaybackUrl = useCallback(
    async (options?: { isRetryPoll?: boolean }) => {
      clearRetryTimer();
      setErrorMessage(null);
      if (!options?.isRetryPoll) {
        setIsLoading(true);
        convertRetriesRef.current = 0;
        setCompatNotice(null);
      }

      try {
        const res = await apiFetch<PortfolioAudioPlaybackUrlResponse>(
          `/api/v1/me/portfolio/${item.mediaId}/audio-url`,
          { schema: PortfolioAudioPlaybackUrlResponseSchema },
        );
        if (isUnmountedRef.current) return;

        const expMs = new Date(res.expiresAt).getTime();
        setUrlExpiresAtMs(Number.isFinite(expMs) ? expMs : Date.now() + res.expiresIn * 1000);
        if (typeof res.durationSeconds === 'number' && res.durationSeconds > 0) {
          setDuration(res.durationSeconds);
        }

        if (!res.isConverted && !res.transcodeFailed) {
          if (convertRetriesRef.current < MAX_CONVERT_RETRIES) {
            convertRetriesRef.current += 1;
            setIsLoading(false);
            setIsPreparing(true);
            retryTimerRef.current = setTimeout(() => {
              if (!isUnmountedRef.current) {
                void fetchPlaybackUrl({ isRetryPoll: true });
              }
            }, CONVERT_RETRY_INTERVAL_MS);
            return;
          }
          setIsPreparing(false);
          setCompatNotice(
            'Si no se escucha en este dispositivo, intenta de nuevo en unos minutos.',
          );
        } else if (res.transcodeFailed) {
          setIsPreparing(false);
          setCompatNotice(
            'Este audio podría no escucharse en todos los navegadores. Si falla, avísale a tu profe.',
          );
        } else {
          setIsPreparing(false);
          setCompatNotice(null);
        }

        setAudioUrl(res.url);
        setIsLoading(false);
        await startPlaybackWithUrl(res.url);
      } catch (err: unknown) {
        if (isUnmountedRef.current) return;
        setIsLoading(false);
        setIsPreparing(false);
        setErrorMessage(mapStudentPortfolioAudioError(err, isKids));
      }
    },
    [clearRetryTimer, isKids, item.mediaId, startPlaybackWithUrl],
  );

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (isPlaying && audio) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    const urlStillFresh = Boolean(audioUrl) && Date.now() < urlExpiresAtMs - 15_000;
    if (urlStillFresh && audioUrl) {
      void startPlaybackWithUrl(audioUrl);
      return;
    }

    void fetchPlaybackUrl();
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = Number(e.target.value);
    const audio = audioRef.current;
    if (audio && Number.isFinite(next)) {
      audio.currentTime = next;
    }
    setCurrentTime(next);
  };

  return (
    <li
      className={`${styles.card} ${isKids ? styles.cardKids : styles.cardTeens}`}
      data-testid="student-portfolio-item"
    >
      <div className={styles.cardTop}>
        <div>
          <p className={styles.meta}>
            <time dateTime={item.recordedAt}>
              {bogotaDateFormatter.format(new Date(item.recordedAt))}
            </time>
            <span className={styles.levelBadge}>{item.level}</span>
            {duration > 0 && <span>{formatTime(duration)}</span>}
          </p>
          <h3 className={styles.itemTitle} lang="en">
            {item.activityTitle}
          </h3>
        </div>
      </div>

      {item.note && (
        <div className={styles.noteBlock}>
          <p className={styles.noteText}>
            <strong>{isKids ? 'Nota de tu profe: ' : 'Nota docente: '}</strong>
            {item.note}
          </p>
          {isKids && (
            <ListenButton
              text={item.note}
              lang="es-CO"
              label={`Nota de tu profe en ${item.activityTitle}`}
            />
          )}
        </div>
      )}

      <audio
        ref={audioRef}
        preload="none"
        controlsList="nodownload"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
        }}
        onPause={() => setIsPlaying(false)}
        onError={() => {
          setIsPlaying(false);
          setErrorMessage(
            isKids
              ? 'No pudimos reproducir tu grabación. Toca Intentar de nuevo.'
              : 'No se pudo reproducir el audio. Intenta de nuevo.',
          );
        }}
      />

      {isPreparing ? (
        <p className={styles.statusText} role="status" aria-live="polite">
          <Loader2 size={16} className={styles.spinner} aria-hidden="true" />
          <span>Preparando audio…</span>
        </p>
      ) : (
        <div className={styles.controlsRow}>
          <button
            type="button"
            className={`${styles.playButton} ${isKids ? styles.playButtonKids : styles.playButtonTeens}`}
            data-testid="student-portfolio-play-button"
            disabled={isLoading}
            aria-pressed={isPlaying}
            onClick={handleTogglePlay}
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className={styles.spinner} aria-hidden="true" />
                <span>Cargando…</span>
              </>
            ) : isPlaying ? (
              <>
                <Pause size={18} aria-hidden="true" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play size={18} aria-hidden="true" />
                <span>Escuchar</span>
              </>
            )}
          </button>

          {audioUrl && (
            <div className={styles.progressWrap}>
              <input
                type="range"
                min={0}
                max={duration > 0 ? Math.ceil(duration) : 1}
                step={0.5}
                value={Math.min(currentTime, duration > 0 ? duration : 1)}
                onChange={handleSeek}
                aria-label={`Posición de reproducción de ${item.activityTitle}`}
                className={styles.progressInput}
              />
              <div className={styles.timeRow}>
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {compatNotice && (
        <p className={styles.statusText} role="status">
          {compatNotice}
        </p>
      )}

      {errorMessage && (
        <div className={styles.controlsRow} role="alert">
          <p className={styles.statusText}>{errorMessage}</p>
          <button
            type="button"
            className={styles.retryButton}
            data-testid="student-portfolio-retry-button"
            onClick={() => void fetchPlaybackUrl()}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>Intentar de nuevo</span>
          </button>
        </div>
      )}
    </li>
  );
}

export interface StudentVoicePortfolioProps {
  variant: 'kids' | 'teens';
  portfolio?: StudentPortfolioResponse;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export function StudentVoicePortfolio({
  variant,
  portfolio,
  isLoading,
  isError,
  onRetry,
}: StudentVoicePortfolioProps) {
  const isKids = variant === 'kids';
  const headingId = isKids ? 'kids-voice-portfolio-title' : 'teens-voice-portfolio-title';
  const items = portfolio?.items ?? [];

  return (
    <section
      className={`${styles.section} ${isKids ? styles.sectionKids : styles.sectionTeens}`}
      aria-labelledby={headingId}
      data-testid="student-portfolio-section"
    >
      <div className={styles.header}>
        <h2 id={headingId} className={styles.title}>
          <Mic size={22} aria-hidden="true" />
          <span>
            {isKids
              ? 'Mi portafolio de voz — ¡Escucha cómo mejoras!'
              : 'Portafolio de voz'}
          </span>
        </h2>
      </div>
      <p className={styles.subtitle}>
        {isKids
          ? 'Tus grabaciones favoritas de Speaking guardadas por tu profe, desde las primeras hasta las más recientes.'
          : 'Línea de tiempo con tus grabaciones destacadas de Speaking para seguir tu evolución.'}
      </p>

      {isLoading ? (
        <p className={styles.statusText} role="status">
          <Loader2 size={16} className={styles.spinner} aria-hidden="true" />
          <span>Cargando tu portafolio de voz…</span>
        </p>
      ) : isError ? (
        <div className={styles.controlsRow} role="alert">
          <p className={styles.statusText}>
            No pudimos cargar tu portafolio de voz. Revisa tu conexión e inténtalo de nuevo.
          </p>
          <button
            type="button"
            className={styles.retryButton}
            data-testid="student-portfolio-retry-button"
            onClick={onRetry}
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>Reintentar</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className={styles.emptyBox} data-testid="student-portfolio-empty">
          <p style={{ margin: 0 }}>
            {isKids
              ? 'Cuando tu profe guarde tus mejores audios de Speaking, podrás escucharlos aquí para ver cuánto has mejorado.'
              : 'Todavía no tienes grabaciones destacadas en tu portafolio de voz.'}
          </p>
        </div>
      ) : (
        <ol className={styles.timeline}>
          {items.map((item) => (
            <StudentPortfolioAudioCard
              key={item.mediaId}
              item={item}
              isKids={isKids}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
