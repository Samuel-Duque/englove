'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Pause, Play, RefreshCw } from 'lucide-react';
import {
  ReviewAudioAssetView,
  ReviewAudioPlaybackUrlResponse,
  ReviewAudioPlaybackUrlResponseSchema,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../lib/api';
import { mapReviewAudioErrorMessage } from '../lib/review-audio-upload';
import styles from './feedback-audio-player.module.css';

const MAX_CONVERT_RETRIES = 3;
const CONVERT_RETRY_INTERVAL_MS = 5_000;

function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface FeedbackAudioPlayerProps {
  attemptId: string;
  teacherAudio: ReviewAudioAssetView;
  variant: 'kids' | 'teens';
  pauseSignal?: number;
  onPlaybackStart?: () => void;
}

export function FeedbackAudioPlayer({
  attemptId,
  teacherAudio,
  variant,
  pauseSignal = 0,
  onPlaybackStart,
}: FeedbackAudioPlayerProps) {
  const isKids = variant === 'kids';
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isUnmountedRef = useRef(false);
  const convertRetriesRef = useRef(0);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [urlExpiresAtMs, setUrlExpiresAtMs] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(teacherAudio.durationSeconds ?? 0);
  const [compatNotice, setCompatNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearRetryTimer = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      clearRetryTimer();
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
      }
    };
  }, [clearRetryTimer]);

  // Pause audio if parent triggers TTS playback (e.g. Kids "Escuchar comentario")
  useEffect(() => {
    if (pauseSignal <= 0) return;
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
  }, [pauseSignal]);

  const startPlaybackWithUrl = useCallback(
    async (url: string) => {
      onPlaybackStart?.();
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
              ? 'No pudimos reproducir la nota de voz. Toca Intentar de nuevo.'
              : 'No se pudo reproducir la nota de voz. Intenta nuevamente.',
          );
        }
      }
    },
    [isKids, onPlaybackStart],
  );

  const fetchPlaybackUrl = useCallback(
    async (options?: { isRetryPoll?: boolean }): Promise<void> => {
      clearRetryTimer();
      setErrorMessage(null);
      if (!options?.isRetryPoll) {
        setIsLoading(true);
        convertRetriesRef.current = 0;
        setCompatNotice(null);
      }

      try {
        const res = await apiFetch<ReviewAudioPlaybackUrlResponse>(
          `/api/v1/me/feedback/${attemptId}/audio-url`,
          { schema: ReviewAudioPlaybackUrlResponseSchema },
        );

        if (isUnmountedRef.current) return;

        const expiresMs = new Date(res.expiresAt).getTime();
        setUrlExpiresAtMs(Number.isFinite(expiresMs) ? expiresMs : Date.now() + res.expiresIn * 1000);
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
          setCompatNotice('Si no se escucha en este dispositivo, intenta de nuevo en unos minutos.');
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
        const msg =
          err instanceof ApiError
            ? mapReviewAudioErrorMessage(err.code)
            : 'No pudimos cargar la nota de voz. Revisa tu conexión e intenta de nuevo.';
        setErrorMessage(msg);
      }
    },
    [attemptId, clearRetryTimer, startPlaybackWithUrl],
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

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(event.target.value);
    const audio = audioRef.current;
    if (audio && Number.isFinite(nextTime)) {
      audio.currentTime = nextTime;
    }
    setCurrentTime(nextTime);
  };

  const cardClassName = `${styles.card} ${isKids ? styles.cardKids : styles.cardTeens}`;

  if (teacherAudio.status === 'deleted') {
    return (
      <div
        className={cardClassName}
        data-testid="student-feedback-audio-card"
      >
        <p
          className={styles.expiredCard}
          data-testid="student-feedback-audio-expired"
        >
          {isKids
            ? 'La nota de voz de tu profe ya venció y se borró automáticamente. Su mensaje escrito sigue aquí.'
            : 'Nota de voz expirada tras el periodo de retención. El comentario escrito se conserva.'}
        </p>
      </div>
    );
  }

  return (
    <div
      className={cardClassName}
      data-testid="student-feedback-audio-card"
    >
      <div className={styles.header}>
        <p className={styles.heading}>
          <Mic size={18} strokeWidth={1.85} aria-hidden="true" />
          <span>
            {isKids ? 'Escucha el mensaje de tu profe' : 'Nota de voz de la profesora'}
          </span>
        </p>
        {duration > 0 && (
          <span className={styles.durationMeta}>{formatTime(duration)}</span>
        )}
      </div>

      <audio
        ref={audioRef}
        preload="none"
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
              ? 'No pudimos reproducir la nota de voz. Toca Intentar de nuevo.'
              : 'Error al reproducir la nota de voz. Intenta de nuevo.',
          );
        }}
      />

      {isPreparing ? (
        <p
          className={styles.statusText}
          role="status"
          aria-live="polite"
          data-testid="student-feedback-audio-preparing"
        >
          <Loader2 size={16} className={styles.spinner} aria-hidden="true" />
          <span>Preparando la nota de voz de tu profe…</span>
        </p>
      ) : (
        <div className={styles.controlsRow}>
          <button
            type="button"
            className={`${styles.playButton} ${isKids ? styles.playButtonKids : styles.playButtonTeens}`}
            onClick={handleTogglePlay}
            disabled={isLoading}
            aria-pressed={isPlaying}
            data-testid="student-feedback-audio-play"
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className={styles.spinner} aria-hidden="true" />
                <span>Cargando nota de voz…</span>
              </>
            ) : isPlaying ? (
              <>
                <Pause size={18} aria-hidden="true" />
                <span>Pausar</span>
              </>
            ) : (
              <>
                <Play size={18} aria-hidden="true" />
                <span>Reproducir</span>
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
                aria-label="Posición de reproducción de la nota de voz"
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
            onClick={() => void fetchPlaybackUrl()}
            data-testid="student-feedback-audio-retry"
          >
            <RefreshCw size={16} aria-hidden="true" />
            <span>Intentar de nuevo</span>
          </button>
        </div>
      )}
    </div>
  );
}
