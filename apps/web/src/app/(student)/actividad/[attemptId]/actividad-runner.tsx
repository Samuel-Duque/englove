'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { ArrowLeft, BookOpen, Volume2, VolumeX, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ActivityType,
  AttemptStatus,
  RuntimeView,
  RuntimeViewSchema,
  CompletionView,
  MediaConfirmResponseSchema,
  FillBlankConfig,
  FillBlankConfigSchema,
  ExamConfigSchema,
  ListeningConfigSchema,
  LISTENING_AUDIO_PLAY_ITEM_ID,
  SpeakingConfigSchema,
  OpenQuestionConfigSchema,
  GameAnswers,
  getOpenQuestionItems,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../../lib/api';
import { GameRenderer } from '../../../../components/activities/GameRenderer';
import gameStyles from '../../../../components/activities/games/kids-game.module.css';
import { ListenButton } from '../../../../components/listen-button';
import { ErrorState } from '../../../../components/error-state';
import { fireCelebrationConfetti } from '../../../../lib/confetti';
import { uploadAudioBlob } from '../../../../lib/audio-upload';
import { setActiveAttemptState } from '../../../../lib/pwa-manager';
import {
  enqueueEvent,
  enqueueUpload,
  getOfflineIdentity,
  getPendingAttemptAnswers,
  isCurrentOfflineIdentity,
  triggerFlush,
  type OfflineIdentity,
} from '../../../../lib/offline-queue';
import { fetchSharedProfile, fetchSharedSession, requestSharedRefresh, getSharedSession } from '../../../../lib/auth-session';
import { useStudentTheme } from '../../../../lib/use-student-theme';
import { ActivityLoading } from './activity-loading';
import {
  clearLocalRecordingFromIdb,
  getNumberProp,
  getSupportedMimeType,
  isFillBlankConfigLike,
  isGameAnswers,
  isGamePublicConfig,
  isRecord,
  loadLocalRecordingFromIdb,
} from './runner/runner-helpers';
import { CompletionReceiptView, OfflineReceiptView } from './runner/AttemptReceiptView';
import { ExamRunnerSection, FillBlankRunnerSection } from './runner/FillBlankExamRunner';
import { OpenQuestionRunnerSection, SpeakingRunnerSection } from './runner/OpenQuestionSpeakingRunner';
import { ListeningRunner } from './runner/ListeningRunner';
import { parseActivityMediaSupport } from '../../../../components/activity-media-block';
import styles from './actividad.module.css';
import teensStyles from './actividad-teens.module.css';

interface ActividadRunnerProps {
  attemptId: string;
}

export function ActividadRunner({ attemptId }: ActividadRunnerProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [audioPlayCount, setAudioPlayCount] = useState(0);
  const [completion, setCompletion] = useState<CompletionView | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const userToggledSoundRef = useRef(false);
  const [isOfflineSaved, setIsOfflineSaved] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'local' | 'error'>('idle');

  useEffect(() => {
    const update = () => setIsOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const [mediaId, setMediaId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [audioPreview, setAudioPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!recordedAudioBlob) {
      setAudioPreview(null);
      return;
    }
    const url = URL.createObjectURL(recordedAudioBlob);
    setAudioPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [recordedAudioBlob]);

  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [runnerAlert, setRunnerAlert] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingDurationRef = useRef<number>(0);
  const stopRecordingRef = useRef<() => void>(() => {});
  const pendingEventsRef = useRef(new Map<string, Promise<void>>());
  const failedItemIdsRef = useRef(new Set<string>());
  const initializedAttemptRef = useRef<string | null>(null);

  const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

  const saveLocalRecording = async (
    id: string,
    blob: Blob,
    identity: OfflineIdentity,
    durationSec: number = 0,
    uploadedMediaId: string | null = null,
  ): Promise<boolean> => {
    if (!isCurrentOfflineIdentity(identity)) return false;
    try {
      await enqueueUpload({
        attemptId: id,
        userId: identity.userId,
        blob,
        mimeType: blob.type || 'audio/webm',
        durationMs: Math.max(0, Math.round(durationSec * 1000)),
        mediaId: uploadedMediaId,
        attemptToken: runtime?.attemptToken ?? undefined,
        isDraft: true,
      });
      return isCurrentOfflineIdentity(identity);
    } catch {
      return false;
    }
  };

  const { data: shellProfile } = useQuery({
    queryKey: ['student', 'profile', 'shell'],
    queryFn: () => fetchSharedProfile(),
    retry: false,
  });

  const {
    data: attemptData,
    isLoading,
    isFetching,
    error: queryError,
    refetch: refetchAttempt,
  } = useQuery({
    queryKey: ['attempt', attemptId],
    queryFn: async () => {
      const profile = await fetchSharedProfile().catch(() => null);
      const queueReady = getOfflineIdentity() !== null;
      const session = profile?.user?.id && queueReady
        ? null
        : await fetchSharedSession(!queueReady).catch(() => null);
      const userId = session?.user.id ?? profile?.user.id ?? '';
      const activeIdentity = getOfflineIdentity();
      if (!activeIdentity || activeIdentity.userId !== userId) {
        throw new Error('OFFLINE_IDENTITY_REQUIRED');
      }
      const identity = activeIdentity;
      const [data, pendingAnswers, savedRec] = await Promise.all([
        apiFetch<RuntimeView>(`/api/v1/attempts/${attemptId}`, {
          schema: RuntimeViewSchema,
        }),
        getPendingAttemptAnswers(identity.userId, attemptId),
        loadLocalRecordingFromIdb(attemptId, identity),
      ]);
      if (!isCurrentOfflineIdentity(identity)) {
        throw new Error('OFFLINE_IDENTITY_REQUIRED');
      }
      const restoredData =
        data.attempt.status === AttemptStatus.in_progress && Object.keys(pendingAnswers).length > 0
          ? { ...data, answers: { ...data.answers, ...pendingAnswers } }
          : data;
      return {
        data: restoredData,
        profile,
        identity,
        savedRec,
        hasPendingAnswers: Object.keys(pendingAnswers).length > 0,
      };
    },
    staleTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const runtime = attemptData?.data ?? null;
  const maxRecordingSeconds = getNumberProp(runtime?.activity.config, 'maxDurationSeconds') ?? 120;
  const minRecordingSeconds = getNumberProp(runtime?.activity.config, 'minDurationSeconds') ?? 2;
  const identity = attemptData?.identity ?? null;

  useEffect(() => {
    if (
      !attemptData ||
      (attemptData.data.activity.type === ActivityType.game && isFetching) ||
      initializedAttemptRef.current === attemptId
    ) {
      return;
    }

    initializedAttemptRef.current = attemptId;
    const { data, profile, savedRec, hasPendingAnswers } = attemptData;
    const ageSegment = profile?.student?.ageSegment ?? getSharedSession()?.student?.ageSegment ?? 'kids';
    if (!userToggledSoundRef.current) {
      setSoundEnabled(ageSegment === 'kids');
    }
    setAnswers((prev) => (Object.keys(prev).length === 0 ? data.answers || {} : prev));
    if (typeof data.audioPlayCount === 'number' && data.audioPlayCount >= 0) {
      setAudioPlayCount(data.audioPlayCount);
    }
    if (data.mediaId) setMediaId(data.mediaId);
    if (hasPendingAnswers) setSaveStatus('local');
    if (data.attempt.status === AttemptStatus.in_progress) {
      setActiveAttemptState(true);
    }
    if (
      data.attempt.status === AttemptStatus.graded ||
      data.attempt.status === AttemptStatus.pending_review
    ) {
      setActiveAttemptState(false);
      setCompletion((prev) =>
        prev ?? {
          attempt: data.attempt,
          correction: data.correction ?? null,
          explanations: data.explanations,
          transcript: data.transcript,
          newBadges: [],
        },
      );
    }

    if (savedRec && !data.mediaId) {
      setRecordedAudioBlob(savedRec.blob);
      setMediaId(savedRec.mediaId);
      const restoredSec =
        savedRec.durationMs > 0 ? Math.round(savedRec.durationMs / 1000) : 5;
      if (!savedRec.mediaId) setSaveStatus('local');
      recordingDurationRef.current = Math.max(2, restoredSec);
      setRecordingSeconds(Math.max(2, restoredSec));
    }
  }, [attemptData, attemptId, isFetching]);

  const sendEvent = useCallback(
    (itemId: string, answer: unknown): Promise<void> => {
      if (!runtime?.attemptToken) return Promise.resolve();
      const attemptToken = runtime.attemptToken;
      const clientEventId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `evt-${Date.now()}-${Math.random()}`;

      setSaveStatus('saving');
      const pending = pendingEventsRef.current;
      const previousWrite = pending.get(itemId) ?? Promise.resolve();
      const write: Promise<void> = previousWrite
        .then(() => {
          if (!isCurrentOfflineIdentity(identity)) {
            throw new Error('OFFLINE_IDENTITY_REQUIRED');
          }
          return enqueueEvent({
            userId: identity.userId,
            attemptId,
            clientEventId,
            eventType: 'answered',
            payload: { itemId, answer },
            attemptToken,
          });
        })
        .then(() => {
          failedItemIdsRef.current.delete(itemId);
        })
        .catch(() => {
          failedItemIdsRef.current.add(itemId);
        })
        .finally(() => {
          if (pending.get(itemId) === write) pending.delete(itemId);
          if (pending.size === 0) {
            setSaveStatus(failedItemIdsRef.current.size > 0 ? 'error' : 'local');
          }
        });
      pending.set(itemId, write);
      return write;
    },
    [attemptId, runtime?.attemptToken, identity],
  );

  const handleAnswerChange = (itemId: string, value: unknown) => {
    setAnswers((prev) => ({ ...prev, [itemId]: value }));
    sendEvent(itemId, value);
  };

  const handleListeningPlayStart = useCallback(async () => {
    const nextPlayNumber = audioPlayCount + 1;
    setAudioPlayCount(nextPlayNumber);
    const token = runtime?.attemptToken;
    if (!token) return;
    const clientEventId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `evt-play-${Date.now()}-${Math.random()}`;
    try {
      const res = await apiFetch<{ acceptedEventIds: string[]; audioPlayCount?: number }>(
        `/api/v1/attempts/${attemptId}/events`,
        {
          method: 'POST',
          headers: { 'x-attempt-token': token },
          body: JSON.stringify({
            events: [
              {
                clientEventId,
                itemId: LISTENING_AUDIO_PLAY_ITEM_ID,
                answer: { playNumber: nextPlayNumber },
              },
            ],
          }),
        },
      );
      if (typeof res.audioPlayCount === 'number' && res.audioPlayCount >= 0) {
        setAudioPlayCount(res.audioPlayCount);
      }
    } catch {
      // Fallo de red transitorio: mantenemos el conteo optimista en pantalla sin bloquear respuestas
    }
  }, [attemptId, audioPlayCount, runtime?.attemptToken]);

  const retryFailedAnswers = () => {
    for (const itemId of failedItemIdsRef.current) {
      if (!pendingEventsRef.current.has(itemId)) void sendEvent(itemId, answers[itemId]);
    }
  };

  const stopRecording = useCallback(() => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try {
        mediaRecorderRef.current.stop();
      } catch (err) {
        console.warn('[actividad-runner] Error al detener mediaRecorder:', err);
      }
    }
    setIsRecording(false);
  }, []);

  useEffect(() => {
    stopRecordingRef.current = stopRecording;
  }, [stopRecording]);

  useEffect(() => {
    return () => {
      setActiveAttemptState(false);
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const confirmMediaUpload = async (mediaIdToConfirm: string, token: string): Promise<boolean> => {
    try {
      await apiFetch(`/api/v1/media/${mediaIdToConfirm}/confirm`, {
        method: 'POST',
        headers: { 'x-attempt-token': token },
        schema: MediaConfirmResponseSchema,
      });
      return true;
    } catch (err) {
      if (err instanceof ApiError) {
        setUploadError(err.message);
      } else {
        setUploadError('No pudimos validar la grabación en el servidor.');
      }
      return false;
    }
  };

  const uploadAudioRecording = async (blobOverride?: Blob): Promise<string | null> => {
    if (!isCurrentOfflineIdentity(identity)) return null;
    const blobToUpload = blobOverride ?? recordedAudioBlob;
    if (!blobToUpload) return mediaId;
    if (recordingDurationRef.current < minRecordingSeconds) {
      setUploadError(`Graba al menos ${minRecordingSeconds} segundos`);
      return null;
    }

    const token = runtime?.attemptToken;
    if (!token) {
      setUploadError('Token de intento no disponible para subir audio.');
      return null;
    }

    setIsUploadingAudio(true);
    setUploadError(null);
    setUploadProgress('Subiendo y confirmando grabación…');
    try {
      const uploadedMediaId = await uploadAudioBlob({
        apiUrl,
        origin: window.location.origin,
        attemptId,
        blob: blobToUpload,
        attemptToken: token,
      });
      if (!isCurrentOfflineIdentity(identity)) return null;

      const confirmed = await confirmMediaUpload(uploadedMediaId, token);
      if (!isCurrentOfflineIdentity(identity)) return null;
      if (!confirmed) {
        setMediaId(null);
        setUploadProgress(null);
        return null;
      }

      await saveLocalRecording(
        attemptId,
        blobToUpload,
        identity,
        recordingDurationRef.current,
        uploadedMediaId,
      );
      if (!isCurrentOfflineIdentity(identity)) return null;
      setMediaId(uploadedMediaId);
      setUploadProgress(null);
      setUploadError(null);
      return uploadedMediaId;
    } catch {
      setUploadProgress(null);
      setUploadError('No pudimos enviar tu grabación. Intenta enviarla otra vez.');
      return null;
    } finally {
      setIsUploadingAudio(false);
    }
  };

  const startRecording = async () => {
    if (!isCurrentOfflineIdentity(identity)) return;
    try {
      setUploadError(null);
      setMediaId(null);
      setRecordedAudioBlob(null);
      setSaveStatus('idle');
      audioChunksRef.current = [];
      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setUploadError('El acceso al micrófono requiere una conexión segura HTTPS o localhost.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!isCurrentOfflineIdentity(identity)) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const preferredMime = getSupportedMimeType();
      const mediaRecorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        if (!isCurrentOfflineIdentity(identity)) return;
        const mimeType = mediaRecorder.mimeType || preferredMime || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        setRecordedAudioBlob(audioBlob);
        setSaveStatus('saving');
        void saveLocalRecording(attemptId, audioBlob, identity, recordingDurationRef.current)
          .then((saved) => {
            if (isCurrentOfflineIdentity(identity)) setSaveStatus(saved ? 'local' : 'error');
          });

        const currentlyOnline = typeof navigator === 'undefined' || navigator.onLine;
        if (recordingDurationRef.current < minRecordingSeconds) {
          setUploadError('Graba al menos ' + minRecordingSeconds + ' segundos.');
        } else if (currentlyOnline && runtime?.attemptToken) {
          void uploadAudioRecording(audioBlob);
        }
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingDurationRef.current = 0;

      let elapsed = 0;
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
      timerIntervalRef.current = setInterval(() => {
        elapsed += 1;
        recordingDurationRef.current = elapsed;
        setRecordingSeconds(elapsed);
        if (elapsed >= maxRecordingSeconds) {
          stopRecordingRef.current();
        }
      }, 1000);
    } catch {
      setUploadError('Por favor habilita el permiso de micrófono en tu navegador para grabar.');
    }
  };

  const completeAttemptMutation = useMutation({
    networkMode: 'always',
    mutationFn: async ({
      completeBody,
      attemptToken,
      identity,
    }: {
      completeBody: Record<string, unknown>;
      attemptToken: string;
      identity: OfflineIdentity;
    }) => {
      if (!isCurrentOfflineIdentity(identity)) throw new Error('OFFLINE_IDENTITY_REQUIRED');
      let res = await fetch(`${apiUrl}/api/v1/attempts/${attemptId}/complete`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-attempt-token': attemptToken,
          Origin: window.location.origin,
        },
        credentials: 'include',
        body: JSON.stringify(completeBody),
      });

      if (!res.ok && res.status === 401 && isCurrentOfflineIdentity(identity)) {
        const refreshed = await requestSharedRefresh().catch(() => false);
        if (refreshed && isCurrentOfflineIdentity(identity)) {
          res = await fetch(`${apiUrl}/api/v1/attempts/${attemptId}/complete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-attempt-token': attemptToken,
              Origin: window.location.origin,
            },
            credentials: 'include',
            body: JSON.stringify(completeBody),
          });
        }
      }

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        const msg =
          isRecord(errData) && typeof errData.message === 'string'
            ? errData.message
            : 'Error al entregar la actividad';
        throw new Error(msg);
      }

      const compData: CompletionView = await res.json();
      return compData;
    },
    onSuccess: async (compData, { identity }) => {
      if (!isCurrentOfflineIdentity(identity)) return;
      setCompletion(compData);
      setActiveAttemptState(false);

      if (compData.attempt.score !== null && compData.attempt.score !== undefined && compData.attempt.score >= 3.0) {
        fireCelebrationConfetti({ theme: effectiveTheme });
      }

      await clearLocalRecordingFromIdb(attemptId, identity);
      if (!isCurrentOfflineIdentity(identity)) return;
      queryClient.setQueryData<typeof attemptData>(['attempt', attemptId], (prev) =>
        prev
          ? {
              ...prev,
              data: {
                ...prev.data,
                attempt: compData.attempt,
                correction: compData.correction,
                explanations: compData.explanations,
                transcript: compData.transcript,
                answers,
              },
              savedRec: null,
            }
          : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ['student'] });
    },
  });

  const playAgainMutation = useMutation({
    mutationFn: async (activityId: string) =>
      apiFetch<RuntimeView>(`/api/v1/activities/${activityId}/attempts`, {
        method: 'POST',
        schema: RuntimeViewSchema,
      }),
    onSuccess: (res) => {
      if (res?.attempt?.id) {
        window.location.href = `/actividad/${res.attempt.id}`;
      } else {
        router.refresh();
      }
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar un nuevo intento del juego';
      setRunnerAlert(msg);
    },
  });

  const handleCompleteAttempt = async (overrideAnswers?: Record<string, unknown> | GameAnswers) => {
    if (!runtime || !isCurrentOfflineIdentity(identity)) return;
    if (isSubmitting || completeAttemptMutation.isPending) return;

    if (isRecording) {
      stopRecording();
      return;
    }
    const attemptToken = runtime.attemptToken;
    const effectiveAnswers: Record<string, unknown> = overrideAnswers
      ? { ...answers, ...overrideAnswers }
      : answers;

    if (overrideAnswers) {
      setAnswers((prev) => ({ ...prev, ...overrideAnswers }));
      for (const [itemId, value] of Object.entries(overrideAnswers)) {
        void sendEvent(itemId, value);
      }
    }

    setIsSubmitting(true);
    let finalMediaId: string | null = mediaId;
    try {
      if (pendingEventsRef.current.size > 0) {
        await Promise.allSettled(pendingEventsRef.current.values());
      }

      if (!isCurrentOfflineIdentity(identity)) return;
      try {
        await triggerFlush(identity.userId);
      } catch (flushErr) {
        console.warn('[OfflineQueue] Flush previo a entrega no fatal:', flushErr);
      }

      if (!isCurrentOfflineIdentity(identity)) return;
      if (!navigator.onLine) throw new TypeError('Network request failed');

      if (runtime.activity.type === ActivityType.speaking) {
        if (!recordedAudioBlob && !mediaId) {
          setUploadError('Debes grabar un audio antes de entregar la actividad.');
          setIsSubmitting(false);
          return;
        }
        if (recordedAudioBlob && !mediaId) {
          finalMediaId = await uploadAudioRecording();
          if (!finalMediaId) {
            const isOfflineNow =
              (typeof navigator !== 'undefined' && !navigator.onLine) ||
              Boolean(uploadError);
            if (isOfflineNow) throw new TypeError('Network request failed');
            setIsSubmitting(false);
            return;
          }
        }
      }

      const completeBody: Record<string, unknown> = {
        ...(finalMediaId ? { mediaId: finalMediaId } : {}),
      };
      if (effectiveAnswers && Object.keys(effectiveAnswers).length > 0) {
        completeBody.answers = effectiveAnswers;
      }

      await completeAttemptMutation.mutateAsync({ completeBody, attemptToken: attemptToken || '', identity });
    } catch (err: unknown) {
      if (!isCurrentOfflineIdentity(identity)) return;
      const errMsg = err instanceof Error ? err.message : '';
      const isNetworkError =
        (typeof navigator !== 'undefined' && !navigator.onLine) ||
        err instanceof TypeError ||
        Boolean(errMsg && /network|fetch|offline|failed to fetch/i.test(errMsg));

      if (isNetworkError) {
        const compEventId =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `evt-comp-${Date.now()}`;
        try {
          if (recordedAudioBlob) {
            const effectiveDurationMs = Math.max(
              2000,
              (recordingDurationRef.current || recordingSeconds || 2) * 1000,
            );
            await enqueueUpload({
              userId: identity.userId,
              attemptId,
              blob: recordedAudioBlob,
              mimeType: recordedAudioBlob.type || 'audio/webm',
              durationMs: effectiveDurationMs,
              mediaId: finalMediaId || mediaId || null,
              attemptToken: attemptToken || undefined,
            });
          }

          if (!isCurrentOfflineIdentity(identity)) return;
          await enqueueEvent({
            userId: identity.userId,
            attemptId,
            clientEventId: compEventId,
            eventType: 'completed',
            payload: {
              ...(finalMediaId ? { mediaId: finalMediaId } : mediaId ? { mediaId } : {}),
              answers: effectiveAnswers,
            },
            attemptToken: attemptToken || '',
          });

          if (!isCurrentOfflineIdentity(identity)) return;
          setIsOfflineSaved(true);
          setActiveAttemptState(false);
        } catch {
          setRunnerAlert('No pudimos guardar la entrega. Mantén esta página abierta e inténtalo de nuevo.');
        }
      } else {
        setRunnerAlert(errMsg || 'No se pudo completar la entrega');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePlayAgain = () => {
    if (!activity?.id) return;
    playAgainMutation.mutate(activity.id);
  };

  const effectiveTheme = useStudentTheme(
    attemptData?.profile?.student?.ageSegment ?? shellProfile?.student?.ageSegment,
  );
  useEffect(() => {
    if (!userToggledSoundRef.current) {
      setSoundEnabled(effectiveTheme === 'kids');
    }
  }, [effectiveTheme]);
  const isLoadingWithKidsShell = effectiveTheme === 'kids';

  if (isLoading || (runtime?.activity.type === ActivityType.game && isFetching)) {
    return <ActivityLoading />;
  }

  if (!runtime) {
    const identityUnavailable = queryError?.message === 'OFFLINE_IDENTITY_REQUIRED';
    if (isLoadingWithKidsShell) {
      return (
        <div className={styles.notebook}>
          <div className={styles.unavailable}>
            <ErrorState
              variant="kids"
              headingLevel="h1"
              code={queryError instanceof ApiError ? queryError.code || queryError.statusCode : undefined}
              message={identityUnavailable ? 'No pudimos confirmar tu sesión. Intenta de nuevo.' : queryError instanceof ApiError ? undefined : 'No pudimos abrir tu actividad.'}
            onRetry={identityUnavailable ? () => void refetchAttempt() : undefined}
            />
            <Link href="/inicio" className={styles.primary}>Volver al inicio</Link>
          </div>
        </div>
      );
    }
    return (
      <div className={teensStyles.study}>
        <div className={teensStyles.unavailable}>
          <ErrorState
            variant="teens"
            headingLevel="h1"
            code={queryError instanceof ApiError ? queryError.code || queryError.statusCode : undefined}
            message={identityUnavailable ? 'No pudimos confirmar tu sesión. Intenta de nuevo.' : queryError instanceof ApiError ? undefined : 'No pudimos abrir la actividad.'}
          onRetry={identityUnavailable ? () => void refetchAttempt() : undefined}
          />
          <Link href="/inicio" className={teensStyles.primary}>Volver a inicio</Link>
        </div>
      </div>
    );
  }

  const { activity, attempt } = runtime;
  const isKids = effectiveTheme === 'kids';
  const isGame = activity.type === ActivityType.game;
  const returnHref = isGame ? '/juegos' : '/inicio';
  const isServerSynced = isOnline && Boolean(
    mediaId || (saveStatus === 'idle' && Object.keys(runtime.answers).length > 0 && !attemptData?.hasPendingAnswers),
  );
  const saveMessage = isServerSynced
    ? isKids
      ? 'Sincronizado con el servidor'
      : 'Respuesta guardada en el servidor'
    : saveStatus === 'local'
      ? 'Guardado en este dispositivo'
      : saveStatus === 'saving'
        ? 'Guardando…'
        : saveStatus === 'error'
          ? 'El guardado local falló'
          : isOnline
            ? null
            : 'Sin conexión';
  const isFinished =
    completion !== null ||
    isOfflineSaved ||
    attempt.status === AttemptStatus.graded ||
    attempt.status === AttemptStatus.pending_review;

  if (isOfflineSaved) {
    return <OfflineReceiptView isKids={isKids} isGame={isGame} returnHref={returnHref} />;
  }

  if (completion) {
    return (
      <CompletionReceiptView
        completion={completion}
        activityType={activity.type}
        activityConfig={activity.config}
        answers={Object.keys(answers).length > 0 ? answers : runtime.answers}
        isKids={isKids}
        isGame={isGame}
        soundEnabled={soundEnabled}
        returnHref={returnHref}
        onPlayAgain={handlePlayAgain}
        isPlayAgainPending={playAgainMutation.isPending}
      />
    );
  }

  const parsedFb = FillBlankConfigSchema.safeParse(activity.config);
  const fbConfig: FillBlankConfig | null = parsedFb.success
    ? parsedFb.data
    : isFillBlankConfigLike(activity.config)
      ? activity.config
      : null;
  const parsedExam = ExamConfigSchema.safeParse(activity.config);
  const examConfig = parsedExam.success ? parsedExam.data : null;
  const parsedListening = ListeningConfigSchema.safeParse(activity.config);
  const listeningConfig = parsedListening.success ? parsedListening.data : null;
  const parsedSpeaking = SpeakingConfigSchema.safeParse(activity.config);
  const speakingConfig = parsedSpeaking.success ? parsedSpeaking.data : null;
  const openQItems = getOpenQuestionItems(activity.config, activity.id);
  const parsedOpenQ = OpenQuestionConfigSchema.safeParse(activity.config);
  const openQInstructions = parsedOpenQ.success ? parsedOpenQ.data.instructions : undefined;
  const hasValidActivityConfig = (() => {
    switch (activity.type) {
      case ActivityType.fill_blank:
        return Boolean(fbConfig?.items && fbConfig.items.length > 0);
      case ActivityType.exam:
        return Boolean(examConfig?.items && examConfig.items.length > 0);
      case ActivityType.listening:
        return Boolean(listeningConfig?.questions && listeningConfig.questions.length > 0);
      case ActivityType.open_question:
        return parsedOpenQ.success || openQItems.length > 0;
      case ActivityType.speaking:
        return speakingConfig !== null;
      case ActivityType.game:
        return isGamePublicConfig(activity.config);
      default:
        return false;
    }
  })();

  return (
    <div className={isKids ? styles.notebook : teensStyles.study}>
      {runnerAlert && (
        <div role="alert" className={isKids ? styles.alert : teensStyles.alert}>
          <span>{isKids ? `⚠️ ${runnerAlert}` : runnerAlert}</span>
          <button
            type="button"
            onClick={() => setRunnerAlert(null)}
            className={
              isKids
                ? 'font-bold text-rose-600 hover:text-rose-800 ml-4 min-h-12 min-w-12 shrink-0 focus:outline-none focus:ring-2 focus:ring-rose-500 rounded-lg p-1'
                : teensStyles.alertClose
            }
            aria-label="Cerrar aviso"
          >
            {isKids ? '✕' : <X size={18} aria-hidden="true" />}
          </button>
        </div>
      )}

      <header data-game={isGame || undefined} className={isKids ? styles.header : teensStyles.header}>
        {isKids ? (
          <div className={styles.notebookBar}>
            <Link href={returnHref} className={styles.back}>
              <ArrowLeft size={20} aria-hidden="true" /> {isGame ? 'Volver a juegos' : 'Volver a Mis Misiones'}
            </Link>
            <span className={styles.notebookLabel}>
              <BookOpen size={18} aria-hidden="true" /> Cuaderno de campo
            </span>
          </div>
        ) : (
          <div className={teensStyles.topBar}>
            <Link href={returnHref} className={teensStyles.back}>
              <ArrowLeft size={18} aria-hidden="true" />
              <span>{isGame ? 'Volver a juegos' : 'Volver a inicio'}</span>
            </Link>
            {saveMessage && (
              <span
                role="status"
                className={
                  isServerSynced
                    ? teensStyles.serverStatus
                    : saveStatus === 'error'
                      ? teensStyles.errorStatus
                      : saveStatus === 'saving'
                        ? teensStyles.savingStatus
                        : teensStyles.localStatus
                }
              >
                {saveMessage}
              </span>
            )}
          </div>
        )}
        <div className={isKids ? 'min-w-0' : teensStyles.headerMain}>
          <div className={isKids ? 'flex flex-wrap items-center gap-2 mb-1' : teensStyles.metaRow}>
            <span className={isKids ? 'px-2 py-0.5 rounded-full text-xs font-black bg-amber-100 text-amber-800' : teensStyles.metaPill}>
              Nivel {activity.level}
            </span>
            <span className={isKids ? 'text-xs font-semibold text-zinc-500' : teensStyles.metaPill}>
              Intento #{attempt.attemptNumber}
            </span>
            {attempt.status === 'in_progress' && attempt.completeUntil && (
              <span className={isKids ? 'text-xs font-bold text-amber-900 bg-amber-100/90 border border-amber-300 px-2.5 py-0.5 rounded-full flex items-center gap-1' : teensStyles.deadlinePill}>
                {isKids && <span aria-hidden="true">⏳</span>}
                <span>
                  Termina antes de:{' '}
                  {new Date(attempt.completeUntil).toLocaleDateString('es-CO', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true,
                    timeZone: 'America/Bogota',
                  })}
                </span>
              </span>
            )}
          </div>
          <h1 lang="en" className={isKids ? 'text-xl sm:text-2xl font-black text-amber-950' : undefined}>
            {activity.title}
          </h1>
        </div>

        {(activity.type === ActivityType.game || isKids) && (
          <div className={isKids ? 'flex flex-wrap items-center gap-2' : teensStyles.headerActions}>
            {activity.type === ActivityType.game && (
              <button
                type="button"
                onClick={() => {
                  userToggledSoundRef.current = true;
                  setSoundEnabled((prev) => !prev);
                }}
                className={
                  isKids
                    ? `${gameStyles.externalControl} inline-flex items-center justify-center min-h-[48px] min-w-[48px] gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2`
                    : teensStyles.soundToggle
                }
                aria-pressed={soundEnabled}
                title={soundEnabled ? 'Silenciar efectos de sonido' : 'Activar efectos de sonido'}
              >
                {isKids ? (
                  <>
                    <span aria-hidden="true">{soundEnabled ? '🔊' : '🔇'}</span>
                    <span>{soundEnabled ? 'Sonido sí' : 'Sonido no'}</span>
                  </>
                ) : (
                  <>
                    {soundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
                    <span>{soundEnabled ? 'Sonido: Activado' : 'Sonido: Silenciado'}</span>
                  </>
                )}
              </button>
            )}

            {isKids && <ListenButton text={activity.title} />}
          </div>
        )}
        {isKids && (
          <div className={styles.statusLine} role="status">
            {saveMessage && (
              <span className={isServerSynced ? styles.serverStatus : styles.localStatus}>
                {saveMessage}
              </span>
            )}
          </div>
        )}
      </header>

      <div
        className={
          isKids ? (isGame ? 'min-w-0' : styles.body) : isGame ? 'min-w-0' : teensStyles.body
        }
      >
        {saveStatus === 'error' && activity.type !== ActivityType.speaking && (
          <button
            type="button"
            className={isKids ? styles.secondary : teensStyles.secondary}
            disabled={isSubmitting}
            onClick={retryFailedAnswers}
          >
            Reintentar guardado
          </button>
        )}

        {!hasValidActivityConfig && (
          <ErrorState
            variant={isKids ? 'kids' : 'teens'}
            message="No pudimos cargar el contenido de esta actividad. Avísale a tu profesora o inténtalo de nuevo."
            onRetry={() => void refetchAttempt()}
          />
        )}

        {hasValidActivityConfig && activity.type === ActivityType.fill_blank && fbConfig?.items && (
          <FillBlankRunnerSection
            instructions={
              typeof fbConfig.instructions === 'string' ? fbConfig.instructions : undefined
            }
            headerMedia={parseActivityMediaSupport(fbConfig.media)}
            attemptId={attemptId}
            items={fbConfig.items}
            answers={answers}
            isKids={isKids}
            isFinished={isFinished}
            onAnswerChange={handleAnswerChange}
          />
        )}

        {activity.type === ActivityType.exam && examConfig?.items && (
          <ExamRunnerSection
            instructions={examConfig.instructions}
            headerMedia={parseActivityMediaSupport(examConfig.media)}
            attemptId={attemptId}
            items={examConfig.items}
            answers={answers}
            isKids={isKids}
            isFinished={isFinished}
            onAnswerChange={handleAnswerChange}
          />
        )}

        {activity.type === ActivityType.listening && listeningConfig && (
          <ListeningRunner
            config={listeningConfig}
            answers={answers}
            attemptId={attemptId}
            isKids={isKids}
            isFinished={isFinished}
            audioPlayCount={audioPlayCount}
            onPlayStart={handleListeningPlayStart}
            onMaxPlaysReached={() => {
              if (typeof listeningConfig.maxPlays === 'number') {
                setAudioPlayCount(listeningConfig.maxPlays);
              }
            }}
            onAnswerChange={handleAnswerChange}
          />
        )}

        {activity.type === ActivityType.open_question && (
          <OpenQuestionRunnerSection
            instructions={openQInstructions}
            headerMedia={
              typeof activity.config === 'object' && activity.config !== null && 'media' in activity.config
                ? parseActivityMediaSupport(activity.config.media)
                : null
            }
            attemptId={attemptId}
            items={openQItems}
            answers={answers}
            isKids={isKids}
            isFinished={isFinished}
            onAnswerChange={handleAnswerChange}
          />
        )}

        {activity.type === ActivityType.speaking && speakingConfig && (
          <SpeakingRunnerSection
            prompt={speakingConfig.prompt}
            rubric={speakingConfig.rubric}
            exampleUrl={speakingConfig.exampleUrl}
            headerMedia={parseActivityMediaSupport(speakingConfig.media)}
            attemptId={attemptId}
            isKids={isKids}
            isFinished={isFinished}
            isRecording={isRecording}
            recordingSeconds={recordingSeconds}
            minRecordingSeconds={minRecordingSeconds}
            maxRecordingSeconds={maxRecordingSeconds}
            recordedAudioBlob={recordedAudioBlob}
            audioPreview={audioPreview}
            isUploadingAudio={isUploadingAudio}
            isSubmitting={isSubmitting}
            isOnline={isOnline}
            uploadError={uploadError}
            uploadProgress={uploadProgress}
            onStartRecording={startRecording}
            onStopRecording={stopRecording}
            onRetryUpload={() => void uploadAudioRecording()}
          />
        )}

        {activity.type === ActivityType.game && isGamePublicConfig(activity.config) && (
          <GameRenderer
            config={activity.config}
            initialState={isGameAnswers(runtime.answers) ? runtime.answers : {}}
            onEvent={(event) => {
              if ('itemId' in event && 'answer' in event) {
                handleAnswerChange(event.itemId, event.answer);
              }
            }}
            soundEnabled={soundEnabled}
            theme={effectiveTheme}
            onComplete={(finalAnswers) => {
              handleCompleteAttempt(finalAnswers);
            }}
          />
        )}

        {!isFinished && hasValidActivityConfig && activity.type !== ActivityType.game && (
          <div className={isKids ? styles.footer : teensStyles.footer}>
            <button
              type="button"
              disabled={
                isSubmitting ||
                isUploadingAudio ||
                (activity.type === ActivityType.speaking &&
                  (isRecording ||
                    (!mediaId && (!recordedAudioBlob || recordingSeconds < minRecordingSeconds))))
              }
              onClick={() => handleCompleteAttempt()}
              className={isKids ? styles.primary : teensStyles.primary}
            >
              {isSubmitting ? 'Entregando actividad…' : 'Entregar actividad'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
