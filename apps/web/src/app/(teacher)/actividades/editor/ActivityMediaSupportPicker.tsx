'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Mic, Paperclip, Square, Trash2, Upload, Volume2 } from 'lucide-react';
import {
  ACTIVITY_AUDIO_MAX_SECONDS,
  ACTIVITY_NON_GAME_MAX_AUDIOS,
  ACTIVITY_NON_GAME_MAX_IMAGES,
  type ActivityMediaSupport,
} from '@upward-english/shared';
import { uploadActivityImage } from '../../../../lib/activity-image-upload';
import {
  getSupportedActivityAudioMimeType,
  mapActivityAudioErrorMessage,
  uploadAndConfirmActivityAudio,
} from '../../../../lib/activity-audio-upload';
import styles from './ActivityMediaSupportPicker.module.css';

export interface ActivityMediaSupportPickerProps {
  idPrefix: string;
  label?: string;
  activityId?: string;
  value?: ActivityMediaSupport;
  onChange: (next: ActivityMediaSupport | undefined) => void;
  totalImagesCount: number;
  totalAudiosCount: number;
  showGlobalCounter?: boolean;
  allowImage?: boolean;
  allowAudio?: boolean;
  maxAudios?: number;
  audioPanelTitle?: string;
  counterMode?: 'both' | 'images_only';
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ActivityMediaSupportPicker({
  idPrefix,
  label = 'Apoyo multimedia (opcional)',
  activityId,
  value,
  onChange,
  totalImagesCount,
  totalAudiosCount,
  showGlobalCounter = false,
  allowImage = true,
  allowAudio = true,
  maxAudios = ACTIVITY_NON_GAME_MAX_AUDIOS,
  audioPanelTitle,
  counterMode = 'both',
}: ActivityMediaSupportPickerProps) {
  const [imageBusy, setImageBusy] = useState(false);
  const [imageStatus, setImageStatus] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const [audioBusy, setAudioBusy] = useState(false);
  const [audioStatus, setAudioStatus] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
    };
  }, []);

  const hasImage = Boolean(value?.imageAssetId);
  const hasAudio = Boolean(value?.audioAssetId);
  const canAddMoreImages = hasImage || totalImagesCount < ACTIVITY_NON_GAME_MAX_IMAGES;
  const canAddMoreAudios = hasAudio || totalAudiosCount < maxAudios;

  const updateMedia = (patch: Partial<ActivityMediaSupport>) => {
    const merged: ActivityMediaSupport = {
      ...value,
      ...patch,
    };
    const hasAnyAsset = Boolean(merged.imageAssetId || merged.audioAssetId);
    onChange(hasAnyAsset ? merged : undefined);
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canAddMoreImages) {
      setImageError(`Alcanzaste el máximo de ${ACTIVITY_NON_GAME_MAX_IMAGES} imágenes.`);
      return;
    }

    setImageBusy(true);
    setImageError(null);
    setImageStatus('Subiendo imagen…');
    try {
      const confirmed = await uploadActivityImage(file, { activityId });
      updateMedia({
        imageAssetId: confirmed.assetId,
        imageUrl: confirmed.imageUrl,
      });
      setImageStatus('Imagen lista.');
    } catch (err: unknown) {
      setImageStatus(null);
      setImageError(err instanceof Error ? err.message : 'No pudimos subir la imagen.');
    } finally {
      setImageBusy(false);
    }
  };

  const handleRemoveImage = () => {
    setImageError(null);
    setImageStatus('Imagen quitada.');
    updateMedia({
      imageAssetId: undefined,
      imageUrl: undefined,
      imageAlt: undefined,
    });
  };

  const uploadAudioBlob = async (blob: Blob) => {
    setAudioBusy(true);
    setAudioError(null);
    setAudioStatus('Validando y subiendo audio…');
    try {
      const confirmed = await uploadAndConfirmActivityAudio(blob, { activityId });
      if (!mountedRef.current) return;
      updateMedia({
        audioAssetId: confirmed.assetId,
        audioUrl: confirmed.audioUrl,
        audioDurationSeconds: confirmed.durationSeconds,
        audioIsConverted: confirmed.isConverted,
        audioTranscodeFailed: confirmed.transcodeFailed,
      });
      setAudioStatus(
        confirmed.isConverted
          ? 'Audio listo para tus estudiantes.'
          : 'Audio subido. Se está preparando para todos los navegadores.',
      );
    } catch (err: unknown) {
      if (!mountedRef.current) return;
      setAudioStatus(null);
      setAudioError(
        err instanceof Error ? err.message : mapActivityAudioErrorMessage(),
      );
    } finally {
      if (mountedRef.current) setAudioBusy(false);
    }
  };

  const handleAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!canAddMoreAudios) {
      setAudioError(`Alcanzaste el máximo de ${maxAudios} ${maxAudios === 1 ? 'audio' : 'audios'}.`);
      return;
    }
    await uploadAudioBlob(file);
  };

  const stopRecording = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
    setIsRecording(false);
  };

  const handleStartRecording = async () => {
    if (!canAddMoreAudios) {
      setAudioError(`Alcanzaste el máximo de ${maxAudios} ${maxAudios === 1 ? 'audio' : 'audios'}.`);
      return;
    }
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      setAudioError('Tu navegador no permite grabar audio. Sube un archivo MP3 o M4A.');
      return;
    }

    setAudioError(null);
    setAudioStatus(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = getSupportedActivityAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      let elapsed = 0;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        for (const track of stream.getTracks()) track.stop();
        streamRef.current = null;
        const finalType = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        chunksRef.current = [];
        if (elapsed < 2) {
          setAudioError('El audio debe durar al menos 2 segundos.');
          return;
        }
        void uploadAudioBlob(blob);
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        elapsed += 1;
        setRecordingSeconds(elapsed);
        if (elapsed >= ACTIVITY_AUDIO_MAX_SECONDS) {
          stopRecording();
        }
      }, 1000);
    } catch {
      setAudioError('No pudimos acceder al micrófono. Revisa los permisos o sube un MP3/M4A.');
    }
  };

  const handleRemoveAudio = () => {
    setAudioError(null);
    setAudioStatus('Audio quitado.');
    updateMedia({
      audioAssetId: undefined,
      audioUrl: undefined,
      audioDurationSeconds: undefined,
      audioIsConverted: undefined,
      audioTranscodeFailed: undefined,
    });
  };

  return (
    <div className={styles.container} data-testid="teacher-activity-media-section">
      <div className={styles.summaryRow}>
        <span className={styles.title}>
          <Paperclip size={15} aria-hidden="true" />
          {label}
        </span>
        {showGlobalCounter && (
          <span className={styles.counter} data-testid="teacher-activity-media-counter">
            {counterMode === 'images_only'
              ? `Imágenes: ${totalImagesCount}/${ACTIVITY_NON_GAME_MAX_IMAGES}`
              : `Imágenes: ${totalImagesCount}/${ACTIVITY_NON_GAME_MAX_IMAGES} · Audios: ${totalAudiosCount}/${maxAudios}`}
          </span>
        )}
      </div>

      <div className={styles.grid}>
        {allowImage && (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <span className={styles.panelLabel}>
              <ImagePlus size={15} aria-hidden="true" />
              Imagen de apoyo (máx. 2 MB)
            </span>
            {hasImage && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger}`}
                data-testid="teacher-activity-image-remove"
                onClick={handleRemoveImage}
              >
                <Trash2 size={14} aria-hidden="true" />
                Quitar
              </button>
            )}
          </div>

          <div className={styles.actionsRow}>
            <label
              htmlFor={`${idPrefix}-image-file`}
              className={`${styles.btn} ${styles.fileLabel}`}
            >
              <Upload size={14} aria-hidden="true" />
              {imageBusy ? 'Subiendo…' : hasImage ? 'Cambiar imagen' : 'Subir imagen'}
            </label>
            <input
              id={`${idPrefix}-image-file`}
              data-testid="teacher-activity-image-input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={imageBusy || !canAddMoreImages}
              onChange={(e) => void handleImageFile(e)}
              className={styles.hiddenInput}
            />
          </div>

          {hasImage && value?.imageUrl && (
            <>
              <img
                src={value.imageUrl}
                alt={value.imageAlt ?? ''}
                className={styles.previewImage}
              />
              <label htmlFor={`${idPrefix}-image-alt`} className={styles.note}>
                Texto alternativo accesible (opcional, máx. 200 caracteres)
              </label>
              <input
                id={`${idPrefix}-image-alt`}
                data-testid="teacher-activity-image-alt"
                type="text"
                maxLength={200}
                value={value.imageAlt ?? ''}
                onChange={(e) => updateMedia({ imageAlt: e.target.value })}
                placeholder="Describe brevemente la imagen"
                className={styles.altInput}
              />
            </>
          )}

          {(imageStatus || imageError) && (
            <p
              className={`${styles.status} ${imageError ? styles.statusError : ''}`}
              role="status"
              aria-live="polite"
            >
              {imageError ?? imageStatus}
            </p>
          )}
        </div>
        )}

        {allowAudio && (
        <div className={styles.panel}>
          <div className={styles.panelHeader}>
            <span className={styles.panelLabel}>
              <Volume2 size={15} aria-hidden="true" />
              {audioPanelTitle ?? 'Audio docente (2–180 s, máx. 5 MB)'}
            </span>
            {hasAudio && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger}`}
                data-testid="teacher-activity-audio-remove"
                onClick={handleRemoveAudio}
              >
                <Trash2 size={14} aria-hidden="true" />
                Quitar
              </button>
            )}
          </div>

          <div className={styles.actionsRow}>
            {!isRecording ? (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnRecord}`}
                data-testid="teacher-activity-audio-record"
                disabled={audioBusy || !canAddMoreAudios}
                onClick={() => void handleStartRecording()}
              >
                <Mic size={14} aria-hidden="true" />
                Grabar con micrófono
              </button>
            ) : (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger}`}
                data-testid="teacher-activity-audio-stop"
                onClick={stopRecording}
              >
                <Square size={14} aria-hidden="true" />
                Detener grabación
              </button>
            )}

            <label
              htmlFor={`${idPrefix}-audio-file`}
              className={`${styles.btn} ${styles.fileLabel}`}
            >
              <Upload size={14} aria-hidden="true" />
              Subir archivo (.mp3 / .m4a)
            </label>
            <input
              id={`${idPrefix}-audio-file`}
              data-testid="teacher-activity-audio-file-input"
              type="file"
              accept=".mp3,.m4a,.mp4,.webm,.ogg,audio/mpeg,audio/mp4,audio/x-m4a,audio/webm,audio/ogg"
              disabled={audioBusy || isRecording || !canAddMoreAudios}
              onChange={(e) => void handleAudioFile(e)}
              className={styles.hiddenInput}
            />
          </div>

          {isRecording && (
            <p className={styles.timer} role="status" aria-live="polite">
              Grabando… {formatClock(recordingSeconds)} / {formatClock(ACTIVITY_AUDIO_MAX_SECONDS)}
            </p>
          )}

          {hasAudio && value?.audioUrl && (
            <audio
              controls
              preload="none"
              src={value.audioUrl}
              className={styles.audioEl}
              data-testid="teacher-activity-audio-player"
            />
          )}

          {(audioStatus || audioError) && (
            <p
              className={`${styles.status} ${audioError ? styles.statusError : ''}`}
              role="status"
              aria-live="polite"
            >
              {audioError ?? audioStatus}
            </p>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
