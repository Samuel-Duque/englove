'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Mic,
  RefreshCw,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import {
  REVIEW_AUDIO_MAX_SECONDS,
  REVIEW_AUDIO_MIN_SECONDS,
  ReviewAudioAssetView,
} from '@upward-english/shared';
import { ApiError } from '../../../../lib/api';
import {
  getSupportedReviewAudioMimeType,
  mapReviewAudioErrorMessage,
  uploadAndConfirmReviewAudio,
} from '../../../../lib/review-audio-upload';
import styles from '../revision.module.css';
import { formatDurationSeconds } from './revision-helpers';

export interface TeacherReviewAudioRecorderProps {
  attemptId: string;
  existingAudio: ReviewAudioAssetView | null;
  existingAudioUrl: string | null;
  existingAudioWarning: boolean;
  retentionDays?: number;
  pendingAudioAssetId: string | null | undefined;
  onPendingAudioChange: (next: string | null | undefined) => void;
  onBusyChange: (isBusy: boolean) => void;
}

type RecorderPhase = 'idle' | 'recording' | 'uploading' | 'ready' | 'error';

export function TeacherReviewAudioRecorder({
  attemptId,
  existingAudio,
  existingAudioUrl,
  existingAudioWarning,
  retentionDays = 30,
  pendingAudioAssetId,
  onPendingAudioChange,
  onBusyChange,
}: TeacherReviewAudioRecorderProps) {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [localDurationSeconds, setLocalDurationSeconds] = useState<number | null>(null);
  const [lastFailedBlob, setLastFailedBlob] = useState<Blob | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);
  const isUnmountedRef = useRef(false);
  const localPreviewUrlRef = useRef<string | null>(null);
  const attemptIdRef = useRef(attemptId);

  useEffect(() => {
    attemptIdRef.current = attemptId;
  }, [attemptId]);

  const stopTimer = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, []);

  const stopStreamTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const revokePreviewUrl = useCallback(() => {
    if (localPreviewUrlRef.current) {
      URL.revokeObjectURL(localPreviewUrlRef.current);
      localPreviewUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      stopTimer();
      stopStreamTracks();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore cleanup error
        }
      }
      revokePreviewUrl();
    };
  }, [stopStreamTracks, stopTimer, revokePreviewUrl]);

  // Reset recorder state when switching between attempts
  useEffect(() => {
    stopTimer();
    stopStreamTracks();
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    revokePreviewUrl();
    setLocalPreviewUrl(null);
    setLocalDurationSeconds(null);
    setLastFailedBlob(null);
    setErrorMessage(null);
    setElapsedSeconds(0);
    setStatusMessage('');
    setPhase('idle');
    onBusyChange(false);
  }, [attemptId, onBusyChange, revokePreviewUrl, stopStreamTracks, stopTimer]);

  const uploadBlob = useCallback(
    async (blob: Blob) => {
      const targetAttemptId = attemptIdRef.current;
      setPhase('uploading');
      setErrorMessage(null);
      setStatusMessage('Subiendo nota de voz…');
      onBusyChange(true);

      try {
        const result = await uploadAndConfirmReviewAudio(targetAttemptId, blob);
        if (isUnmountedRef.current || attemptIdRef.current !== targetAttemptId) return;
        revokePreviewUrl();
        const objectUrl = URL.createObjectURL(blob);
        localPreviewUrlRef.current = objectUrl;
        setLocalPreviewUrl(objectUrl);
        setLocalDurationSeconds(result.durationSeconds);
        setLastFailedBlob(null);
        setPhase('ready');
        setStatusMessage('Nota de voz lista para guardar con tu revisión.');
        onPendingAudioChange(result.assetId);
      } catch (err: unknown) {
        if (isUnmountedRef.current || attemptIdRef.current !== targetAttemptId) return;
        const msg =
          err instanceof ApiError
            ? mapReviewAudioErrorMessage(err.code)
            : mapReviewAudioErrorMessage();
        setLastFailedBlob(blob);
        setErrorMessage(msg);
        setStatusMessage(msg);
        setPhase('error');
      } finally {
        if (!isUnmountedRef.current && attemptIdRef.current === targetAttemptId) {
          onBusyChange(false);
        }
      }
    },
    [onBusyChange, onPendingAudioChange, revokePreviewUrl],
  );

  const handleStopRecording = useCallback(() => {
    stopTimer();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, [stopTimer]);

  const handleStartRecording = async () => {
    setErrorMessage(null);
    setLastFailedBlob(null);

    if (
      typeof window === 'undefined' ||
      typeof MediaRecorder === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      const unsupportedMsg =
        'Este navegador no permite grabar audio desde el micrófono. Puedes seguir escribiendo y guardar tu revisión normalmente.';
      setErrorMessage(unsupportedMsg);
      setStatusMessage(unsupportedMsg);
      setPhase('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (isUnmountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      chunksRef.current = [];
      const preferredMime = getSupportedReviewAudioMimeType();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      startedAtRef.current = Date.now();
      setElapsedSeconds(0);
      setPhase('recording');
      setStatusMessage('Grabando nota de voz…');
      onBusyChange(true);

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        stopTimer();
        stopStreamTracks();
        const elapsedSec = (Date.now() - startedAtRef.current) / 1000;
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        mediaRecorderRef.current = null;

        if (isUnmountedRef.current) return;

        if (elapsedSec < REVIEW_AUDIO_MIN_SECONDS) {
          const shortMsg = `La grabación es muy corta. Graba al menos ${REVIEW_AUDIO_MIN_SECONDS} segundos.`;
          setErrorMessage(shortMsg);
          setStatusMessage(shortMsg);
          setPhase('idle');
          onBusyChange(false);
          return;
        }

        void uploadBlob(blob);
      };

      recorder.start();

      timerIntervalRef.current = setInterval(() => {
        const secs = Math.min(
          REVIEW_AUDIO_MAX_SECONDS,
          Math.floor((Date.now() - startedAtRef.current) / 1000),
        );
        setElapsedSeconds(secs);
        if (secs >= REVIEW_AUDIO_MAX_SECONDS) {
          handleStopRecording();
        }
      }, 250);
    } catch {
      stopStreamTracks();
      const deniedMsg =
        'No pudimos acceder al micrófono. Verifica los permisos del navegador; igualmente puedes escribir y guardar tu revisión.';
      setErrorMessage(deniedMsg);
      setStatusMessage(deniedMsg);
      setPhase('error');
      onBusyChange(false);
    }
  };

  const handleRemove = () => {
    revokePreviewUrl();
    setLocalPreviewUrl(null);
    setLocalDurationSeconds(null);
    setLastFailedBlob(null);
    setErrorMessage(null);
    setPhase('idle');
    const hasExistingReadyAudio = existingAudio?.status === 'ready';
    setStatusMessage(
      hasExistingReadyAudio
        ? 'La nota de voz se quitará al guardar la revisión.'
        : 'Nota de voz descartada.',
    );
    onPendingAudioChange(hasExistingReadyAudio ? null : undefined);
  };

  const handleRetryUpload = () => {
    if (lastFailedBlob) {
      void uploadBlob(lastFailedBlob);
    }
  };

  const isRemoved = pendingAudioAssetId === null;
  const hasNewAudio = typeof pendingAudioAssetId === 'string' && Boolean(localPreviewUrl);
  const hasExistingReady =
    !isRemoved && !hasNewAudio && existingAudio?.status === 'ready';
  const hasExistingExpired =
    !isRemoved && !hasNewAudio && existingAudio?.status === 'deleted';

  const displayedPreviewUrl = hasNewAudio
    ? localPreviewUrl
    : hasExistingReady
      ? existingAudioUrl
      : null;
  const displayedDuration = hasNewAudio
    ? localDurationSeconds
    : existingAudio?.durationSeconds ?? null;

  return (
    <div
      className={styles.voiceNoteCard}
      data-testid="teacher-review-audio-section"
    >
      <div className={styles.voiceNoteHeader}>
        <div className={styles.voiceNoteText}>
          <span className={styles.voiceNoteTitle}>
            <Mic size={17} strokeWidth={1.75} aria-hidden="true" />
            <span>Nota de voz para el estudiante (opcional)</span>
          </span>
          <p className={styles.voiceNoteHelp}>
            Graba hasta 1 minuto y 30 segundos para modelar pronunciación o felicitar al estudiante.
          </p>
        </div>

        {phase === 'recording' && (
          <span
            className={styles.voiceNoteTimer}
            data-testid="teacher-review-audio-timer"
          >
            {formatDurationSeconds(elapsedSeconds)} / 01:30
          </span>
        )}
      </div>

      {hasExistingExpired && phase === 'idle' && (
        <p
          className={styles.audioDeletedNote}
          data-testid="teacher-review-audio-expired"
        >
          La nota de voz cumplió el periodo de retención y fue eliminada automáticamente de la nube. La calificación y el comentario se conservan.
        </p>
      )}

      {(hasNewAudio || hasExistingReady) && phase !== 'recording' && phase !== 'uploading' && (
        <div className={styles.voiceNotePreviewBlock}>
          {displayedPreviewUrl ? (
            <audio
              controls
              src={displayedPreviewUrl}
              className={styles.audioElement}
              data-testid="teacher-review-audio-player"
            >
              Tu navegador no soporta la reproducción de audio.
            </audio>
          ) : (
            <p className={styles.audioDeletedNote}>
              Nota de voz registrada. No se pudo cargar la vista previa en este momento.
            </p>
          )}

          <p className={styles.audioMeta}>
            Duración: {formatDurationSeconds(displayedDuration)} · Disponible para el estudiante durante {retentionDays} días tras calificar.
          </p>

          {hasExistingReady && existingAudioWarning && (
            <div className={styles.warningCallout} role="status">
              <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>
                El audio aún está procesándose o se conserva en formato original.
              </span>
            </div>
          )}
        </div>
      )}

      <div className={styles.voiceNoteActions}>
        {phase === 'recording' ? (
          <button
            type="button"
            className={styles.voiceNoteStopBtn}
            onClick={handleStopRecording}
            data-testid="teacher-review-audio-stop"
          >
            <Square size={16} strokeWidth={2} aria-hidden="true" />
            <span>Detener grabación</span>
          </button>
        ) : phase === 'uploading' ? (
          <span className={styles.voiceNoteUploadingPill}>
            <RefreshCw size={15} strokeWidth={2} aria-hidden="true" />
            <span>Subiendo nota de voz…</span>
          </span>
        ) : (
          <>
            {hasNewAudio || hasExistingReady ? (
              <>
                <button
                  type="button"
                  className={styles.voiceNoteSecondaryBtn}
                  onClick={() => void handleStartRecording()}
                  data-testid="teacher-review-audio-rerecord"
                >
                  <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>Grabar de nuevo</span>
                </button>
                <button
                  type="button"
                  className={styles.voiceNoteDangerBtn}
                  onClick={handleRemove}
                  data-testid="teacher-review-audio-remove"
                >
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                  <span>Quitar nota de voz</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                className={styles.voiceNoteRecordBtn}
                onClick={() => void handleStartRecording()}
                data-testid="teacher-review-audio-record"
              >
                <Mic size={16} strokeWidth={2} aria-hidden="true" />
                <span>Grabar nota de voz</span>
              </button>
            )}

            {phase === 'error' && lastFailedBlob && (
              <button
                type="button"
                className={styles.voiceNoteSecondaryBtn}
                onClick={handleRetryUpload}
              >
                <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Reintentar subida</span>
              </button>
            )}
          </>
        )}
      </div>

      {errorMessage && (
        <p className={styles.voiceNoteError} role="alert">
          {errorMessage}
        </p>
      )}

      <p
        role="status"
        aria-live="polite"
        className={styles.voiceNoteLive}
        data-testid="teacher-review-audio-status"
      >
        {statusMessage}
      </p>
    </div>
  );
}
