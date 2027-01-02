'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RefreshCw, Volume2 } from 'lucide-react';
import { ActivityAudioPlaybackUrlResponseSchema } from '@upward-english/shared';
import { ApiError, apiFetch } from '../lib/api';
import {
  notifyAudioPlayerStarting,
  registerActiveAudioPlayer,
} from '../lib/audio-coordination';
import styles from './activity-audio-player.module.css';

export interface ActivityAudioPlayerProps {
  assetId: string;
  initialUrl?: string | null;
  durationSeconds?: number | null;
  isConverted?: boolean;
  transcodeFailed?: boolean;
  isKids: boolean;
  attemptId?: string | null;
  previewMode?: boolean;
  label?: string;
  maxPlays?: number | null;
  playsUsed?: number;
  onPlayStart?: () => void | Promise<void>;
  onMaxPlaysReached?: () => void;
}

const MAX_PREPARING_RETRIES = 3;
const PREPARING_RETRY_DELAY_MS = 5000;

function formatDuration(seconds?: number | null): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) {
    return '';
  }
  const whole = Math.round(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function applyPreservesPitch(audio: HTMLAudioElement): void {
  if ('preservesPitch' in audio) {
    Reflect.set(audio, 'preservesPitch', true);
  }
  if ('webkitPreservesPitch' in audio) {
    Reflect.set(audio, 'webkitPreservesPitch', true);
  }
  if ('mozPreservesPitch' in audio) {
    Reflect.set(audio, 'mozPreservesPitch', true);
  }
}

export function ActivityAudioPlayer({
  assetId,
  initialUrl,
  durationSeconds,
  isConverted = true,
  transcodeFailed = false,
  isKids,
  attemptId,
  previewMode = false,
  label,
  maxPlays = null,
  playsUsed = 0,
  onPlayStart,
  onMaxPlaysReached,
}: ActivityAudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const activePlayRunRef = useRef(false);
  const mountedRef = useRef(true);
  const [url, setUrl] = useState<string | null>(initialUrl ?? null);
  const [duration, setDuration] = useState<number | null>(durationSeconds ?? null);
  const [converted, setConverted] = useState<boolean>(isConverted);
  const [failed, setFailed] = useState<boolean>(transcodeFailed);
  const [playbackRate, setPlaybackRate] = useState<0.8 | 1>(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [limitLocked, setLimitLocked] = useState(false);

  const isMaxPlaysExhausted =
    limitLocked || (maxPlays !== null && playsUsed >= maxPlays && !activePlayRunRef.current);

  useEffect(() => {
    setUrl(initialUrl ?? null);
  }, [initialUrl]);

  useEffect(() => {
    setDuration(durationSeconds ?? null);
  }, [durationSeconds]);

  useEffect(() => {
    setConverted(isConverted);
  }, [isConverted]);

  useEffect(() => {
    setFailed(transcodeFailed);
  }, [transcodeFailed]);

  useEffect(() => {
    if (maxPlays === null || playsUsed < maxPlays) {
      setLimitLocked(false);
    }
  }, [maxPlays, playsUsed]);

  const pauseSelf = useCallback(() => {
    const el = audioRef.current;
    if (el && typeof el.pause === 'function') {
      el.pause();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return registerActiveAudioPlayer(pauseSelf);
  }, [pauseSelf]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = playbackRate;
    applyPreservesPitch(el);
  }, [playbackRate, url]);

  const refreshSignedUrl = useCallback(async (): Promise<string | null> => {
    if (!assetId) return null;
    const endpoint = previewMode
      ? `/api/v1/media/activity-audio/${assetId}/url`
      : attemptId
        ? `/api/v1/me/attempts/${attemptId}/activity-audio/${assetId}/url`
        : null;
    if (!endpoint) return null;

    setIsRefreshing(true);
    setErrorMessage(null);
    try {
      const data = await apiFetch(endpoint, {
        schema: ActivityAudioPlaybackUrlResponseSchema,
      });
      if (!mountedRef.current) return null;
      setUrl(data.url);
      setConverted(data.isConverted);
      setFailed(data.transcodeFailed);
      if (data.durationSeconds !== null) {
        setDuration(data.durationSeconds);
      }
      return data.url;
    } catch (err: unknown) {
      if (!mountedRef.current) return null;
      if (err instanceof ApiError && err.code === 'AUDIO_MAX_PLAYS_REACHED') {
        setLimitLocked(true);
        setErrorMessage(
          'Ya usaste todas las reproducciones permitidas para este audio. Puedes terminar de responder y entregar tu actividad.',
        );
        onMaxPlaysReached?.();
        return null;
      }
      setErrorMessage('No pudimos cargar el audio en este momento. Intenta de nuevo.');
      return null;
    } finally {
      if (mountedRef.current) {
        setIsRefreshing(false);
      }
    }
  }, [assetId, attemptId, previewMode, onMaxPlaysReached]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (converted || failed || retryCount >= MAX_PREPARING_RETRIES) return;
    const endpointAvailable = Boolean(previewMode || attemptId);
    if (!endpointAvailable) return;

    const timer = window.setTimeout(() => {
      setRetryCount((c) => c + 1);
      void refreshSignedUrl();
    }, PREPARING_RETRY_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [converted, failed, retryCount, previewMode, attemptId, refreshSignedUrl]);

  const handleTogglePlay = async () => {
    const el = audioRef.current;
    if (!el) return;

    if (isPlaying) {
      pauseSelf();
      return;
    }

    if (isMaxPlaysExhausted) {
      setErrorMessage(
        'Ya usaste todas las reproducciones permitidas para este audio. Puedes terminar de responder y entregar tu actividad.',
      );
      return;
    }

    setErrorMessage(null);
    let activeUrl = url;
    if (!activeUrl) {
      activeUrl = await refreshSignedUrl();
      if (!activeUrl) return;
    }

    if (el.getAttribute('src') !== activeUrl) {
      el.src = activeUrl;
    }

    notifyAudioPlayerStarting(pauseSelf);
    el.playbackRate = playbackRate;
    applyPreservesPitch(el);

    try {
      await el.play();
      setIsPlaying(true);
      if (!activePlayRunRef.current) {
        activePlayRunRef.current = true;
        void onPlayStart?.();
      }
    } catch {
      setIsPlaying(false);
      setErrorMessage('No pudimos reproducir el audio. Pulsa «Intentar de nuevo».');
    }
  };

  const handleSpeedChange = (nextRate: 0.8 | 1) => {
    setPlaybackRate(nextRate);
    const el = audioRef.current;
    if (el) {
      el.playbackRate = nextRate;
      applyPreservesPitch(el);
    }
  };

  const heading = label ?? (isKids ? 'Escucha el audio de tu profe' : 'Audio de la actividad');
  const formattedDuration = formatDuration(duration);
  const showPreparing = !converted && !failed;

  return (
    <div
      className={`${styles.card} ${isKids ? styles.cardKids : styles.cardTeens}`}
      data-testid="student-activity-audio-player"
      role="region"
      aria-label={heading}
    >
      <div className={styles.header}>
        <span className={styles.titleGroup}>
          <Volume2 size={18} aria-hidden="true" />
          <span>{heading}</span>
        </span>
        {formattedDuration && <span className={styles.duration}>{formattedDuration}</span>}
      </div>

      {showPreparing && (
        <p className={styles.statusMessage} role="status" aria-live="polite">
          Preparando el audio de la actividad…
        </p>
      )}

      {failed && (
        <p className={styles.warningNote} role="status">
          Este audio podría no reproducirse en todos los navegadores. Si no suena, avisa a tu profe.
        </p>
      )}

      <div className={styles.controls}>
        <button
          type="button"
          className={styles.playButton}
          data-testid="student-activity-audio-play"
          disabled={isRefreshing || isMaxPlaysExhausted || (!url && !attemptId && !previewMode)}
          aria-disabled={isMaxPlaysExhausted ? 'true' : undefined}
          onClick={() => void handleTogglePlay()}
          aria-pressed={isPlaying}
        >
          {isPlaying ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
          <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
        </button>

        <div className={styles.speedGroup} role="group" aria-label="Velocidad de reproducción">
          <button
            type="button"
            className={styles.speedButton}
            data-testid="student-activity-audio-speed-slow"
            aria-pressed={playbackRate === 0.8}
            onClick={() => handleSpeedChange(0.8)}
          >
            {isKids ? 'Más lento (0.8×)' : '0.8×'}
          </button>
          <button
            type="button"
            className={styles.speedButton}
            data-testid="student-activity-audio-speed-normal"
            aria-pressed={playbackRate === 1}
            onClick={() => handleSpeedChange(1)}
          >
            {isKids ? 'Normal (1.0×)' : '1.0×'}
          </button>
        </div>
      </div>

      <audio
        ref={audioRef}
        src={url ?? undefined}
        preload="none"
        className={styles.audioElement}
        controls={maxPlays === null}
        onPlay={() => {
          if (isMaxPlaysExhausted) {
            pauseSelf();
            return;
          }
          notifyAudioPlayerStarting(pauseSelf);
          const el = audioRef.current;
          if (el) {
            el.playbackRate = playbackRate;
            applyPreservesPitch(el);
          }
          setIsPlaying(true);
          if (!activePlayRunRef.current) {
            activePlayRunRef.current = true;
            void onPlayStart?.();
          }
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          activePlayRunRef.current = false;
          setIsPlaying(false);
        }}
        onError={() => {
          setIsPlaying(false);
          if (url) {
            setErrorMessage('El audio tardó en cargar o venció el enlace. Intenta de nuevo.');
          }
        }}
      />

      {isMaxPlaysExhausted && (
        <p className={styles.warningNote} role="status" aria-live="polite">
          Ya usaste todas tus reproducciones. Ahora revisa tus respuestas y entrega.
        </p>
      )}

      {errorMessage && !isMaxPlaysExhausted && (
        <div className={styles.statusMessage} role="alert" aria-live="polite">
          <span>{errorMessage}</span>
          {(attemptId || previewMode) && (
            <button
              type="button"
              className={styles.retryButton}
              data-testid="student-activity-audio-retry"
              disabled={isRefreshing}
              onClick={() => void refreshSignedUrl()}
            >
              <RefreshCw size={16} aria-hidden="true" />
              <span>{isRefreshing ? 'Cargando…' : 'Intentar de nuevo'}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
