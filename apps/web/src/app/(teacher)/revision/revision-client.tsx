'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, RefreshCw, X } from 'lucide-react';
import {
  ActivityType,
  AttemptReviewDetailView,
  AttemptReviewDetailViewSchema,
  GroupListResponse,
  GroupListResponseSchema,
  GroupView,
  MediaPlaybackUrlResponse,
  MediaPlaybackUrlResponseSchema,
  ReviewAudioPlaybackUrlResponse,
  ReviewAudioPlaybackUrlResponseSchema,
  ReviewListItemView,
  ReviewListResponse,
  ReviewListResponseSchema,
  StickerCode,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { mapReviewAudioErrorMessage } from '../../../lib/review-audio-upload';
import { POLLING_INTERVAL_MS } from '../../../lib/query-client';
import styles from './revision.module.css';
import {
  BOGOTA_TIME_FORMATTER,
  DetailQueryResult,
  formatScore,
  parseBogotaDateTimeLocalToIso,
  parseScoreValue,
} from './components/revision-helpers';
import { RevisionQueuePanel } from './components/RevisionQueuePanel';
import { RevisionInspectorPanel } from './components/RevisionInspectorPanel';

export function RevisionClient() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const deepLinkAttemptId = searchParams.get('attemptId')?.trim() || null;

  const pendingTabId = useId();
  const gradedTabId = useId();
  const listPanelId = useId();
  const scoreHintId = useId();
  const scoreErrorId = useId();
  const commentErrorId = useId();

  const pendingTabRef = useRef<HTMLButtonElement>(null);
  const gradedTabRef = useRef<HTMLButtonElement>(null);
  const scoreInputRef = useRef<HTMLInputElement>(null);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const hydratedAttemptRef = useRef<string | null>(null);
  const deepLinkHandledRef = useRef<string | null>(null);
  const activeDeepLinkRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<'pending' | 'graded'>('pending');
  const [mobilePane, setMobilePane] = useState<'list' | 'inspector'>('list');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedType, setSelectedType] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');

  const [scoreInput, setScoreInput] = useState<string>('');
  const [commentInput, setCommentInput] = useState<string>('');
  const [selectedStickers, setSelectedStickers] = useState<StickerCode[]>([]);
  const [allowRetry, setAllowRetry] = useState<boolean>(false);
  const [retryExtendUntil, setRetryExtendUntil] = useState<string>('');
  const [pendingTeacherAudioId, setPendingTeacherAudioId] = useState<string | null | undefined>(
    undefined,
  );
  const [isTeacherAudioBusy, setIsTeacherAudioBusy] = useState<boolean>(false);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scoreFieldError, setScoreFieldError] = useState<string | null>(null);
  const [commentFieldError, setCommentFieldError] = useState<string | null>(null);
  const [stickerLimitNotice, setStickerLimitNotice] = useState<string>('');

  const groupsQuery = useQuery({
    queryKey: ['teacher', 'groups', 'active'],
    queryFn: ({ signal }) =>
      apiFetch<GroupListResponse>('/api/v1/groups?archived=false&limit=100', {
        schema: GroupListResponseSchema,
        signal,
      }),
  });
  const groups: GroupView[] = groupsQuery.data?.items ?? [];

  const listParams = new URLSearchParams();
  if (selectedGroupId) listParams.set('groupId', selectedGroupId);
  if (selectedType) listParams.set('type', selectedType);
  if (fromDate) listParams.set('from', fromDate);
  if (toDate) listParams.set('to', toDate);
  const listQueryString = listParams.toString();

  const pendingQuery = useQuery({
    queryKey: ['reviews', 'queue', listQueryString],
    queryFn: ({ signal }) =>
      apiFetch<ReviewListResponse>(`/api/v1/reviews/queue?${listQueryString}`, {
        schema: ReviewListResponseSchema,
        signal,
      }),
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const gradedQuery = useQuery({
    queryKey: ['reviews', 'graded', listQueryString],
    queryFn: ({ signal }) =>
      apiFetch<ReviewListResponse>(`/api/v1/reviews/graded?${listQueryString}`, {
        schema: ReviewListResponseSchema,
        signal,
      }),
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const pendingItems: ReviewListItemView[] = pendingQuery.data?.items ?? [];
  const gradedItems: ReviewListItemView[] = gradedQuery.data?.items ?? [];
  const pendingTotal = pendingQuery.data?.total ?? 0;
  const gradedTotal = gradedQuery.data?.total ?? 0;

  const isFetchingLists = pendingQuery.isFetching || gradedQuery.isFetching;
  const isInitialLoadingList =
    activeTab === 'pending' ? pendingQuery.isPending : gradedQuery.isPending;
  const listError = activeTab === 'pending' ? pendingQuery.error : gradedQuery.error;
  const listErrorMessage = listError
    ? listError instanceof ApiError
      ? listError.message
      : 'Error al cargar las entregas para revisión.'
    : null;
  const shownErrorMessage = errorMessage ?? listErrorMessage;

  const currentList = activeTab === 'pending' ? pendingItems : gradedItems;

  const lastUpdatedAt = Math.max(
    pendingQuery.dataUpdatedAt ?? 0,
    gradedQuery.dataUpdatedAt ?? 0,
  );
  const pollingHasError = Boolean(pendingQuery.isError || gradedQuery.isError);

  useEffect(() => {
    if (!deepLinkAttemptId) {
      deepLinkHandledRef.current = null;
      activeDeepLinkRef.current = null;
      return;
    }
    if (deepLinkHandledRef.current === deepLinkAttemptId) return;
    deepLinkHandledRef.current = deepLinkAttemptId;
    activeDeepLinkRef.current = deepLinkAttemptId;
    hydratedAttemptRef.current = null;
    setSelectedAttemptId(deepLinkAttemptId);
    setMobilePane('inspector');
  }, [deepLinkAttemptId]);

  useEffect(() => {
    if (!activeDeepLinkRef.current) return;
    const targetId = activeDeepLinkRef.current;
    if (pendingItems.some((item) => item.attempt.attemptId === targetId)) {
      setActiveTab('pending');
      activeDeepLinkRef.current = null;
    } else if (gradedItems.some((item) => item.attempt.attemptId === targetId)) {
      setActiveTab('graded');
      activeDeepLinkRef.current = null;
    }
  }, [pendingItems, gradedItems]);

  useEffect(() => {
    if (activeDeepLinkRef.current && selectedAttemptId === activeDeepLinkRef.current) {
      return;
    }
    if (currentList.length === 0) {
      if (selectedAttemptId !== null) {
        setSelectedAttemptId(null);
      }
      return;
    }
    const stillVisible = currentList.some(
      (item) => item.attempt.attemptId === selectedAttemptId,
    );
    if (!stillVisible) {
      const firstId = currentList[0]?.attempt.attemptId ?? null;
      setSelectedAttemptId(firstId);
    }
  }, [currentList, selectedAttemptId]);

  const detailQuery = useQuery<DetailQueryResult | null>({
    queryKey: ['teacher', 'review-detail', selectedAttemptId],
    queryFn: async ({ signal }) => {
      if (!selectedAttemptId) return null;
      const data = await apiFetch<AttemptReviewDetailView>(
        `/api/v1/attempts/${selectedAttemptId}/review-detail`,
        { schema: AttemptReviewDetailViewSchema, signal },
      );

      let audioUrl: string | null = null;
      let audioWarning = false;
      let audioFormat: 'converted' | 'raw' | null = null;
      let audioDurationSeconds: number | null = data.mediaAsset?.durationSeconds ?? null;

      if (
        data.activity.type === ActivityType.speaking &&
        data.mediaAsset &&
        data.mediaAsset.status !== 'deleted'
      ) {
        try {
          const mediaRes = await apiFetch<MediaPlaybackUrlResponse>(
            `/api/v1/media/${data.mediaAsset.id}/url`,
            { schema: MediaPlaybackUrlResponseSchema, signal },
          );
          audioUrl = mediaRes.url;
          audioFormat = mediaRes.format;
          audioWarning = Boolean(mediaRes.compatibilityWarning || mediaRes.format !== 'converted');
          if (mediaRes.durationSeconds !== undefined && mediaRes.durationSeconds !== null) {
            audioDurationSeconds = mediaRes.durationSeconds;
          }
        } catch {
          // Mantiene tolerancia si el audio aún no está disponible o el mock de pruebas omite campos opcionales
        }
      }

      let teacherAudioUrl: string | null = null;
      let teacherAudioWarning = false;

      if (data.review?.teacherAudio?.status === 'ready') {
        try {
          const teacherAudioRes = await apiFetch<ReviewAudioPlaybackUrlResponse>(
            `/api/v1/reviews/attempts/${selectedAttemptId}/audio-url`,
            { schema: ReviewAudioPlaybackUrlResponseSchema, signal },
          );
          teacherAudioUrl = teacherAudioRes.url;
          teacherAudioWarning = Boolean(
            teacherAudioRes.compatibilityWarning || teacherAudioRes.format !== 'converted',
          );
        } catch {
          // Tolerancia si la nota de voz aún no está disponible
        }
      }

      return {
        detail: data,
        audioUrl,
        audioWarning,
        audioFormat,
        audioDurationSeconds,
        teacherAudioUrl,
        teacherAudioWarning,
      };
    },
    enabled: Boolean(selectedAttemptId),
  });

  const detail = detailQuery.data?.detail ?? null;
  const audioUrl = detailQuery.data?.audioUrl ?? null;
  const audioWarning = detailQuery.data?.audioWarning ?? false;
  const audioFormat = detailQuery.data?.audioFormat ?? null;
  const audioDurationSeconds =
    detailQuery.data?.audioDurationSeconds ?? detail?.mediaAsset?.durationSeconds ?? null;
  const teacherAudioUrl = detailQuery.data?.teacherAudioUrl ?? null;
  const teacherAudioWarning = detailQuery.data?.teacherAudioWarning ?? false;
  const isLoadingDetail = detailQuery.isLoading;

  useEffect(() => {
    if (!selectedAttemptId) {
      hydratedAttemptRef.current = null;
      return;
    }
    const data = detailQuery.data?.detail;
    if (!data || data.attempt.attemptId !== selectedAttemptId) return;
    if (hydratedAttemptRef.current === selectedAttemptId) return;

    hydratedAttemptRef.current = selectedAttemptId;
    if (activeDeepLinkRef.current === selectedAttemptId) {
      setActiveTab(data.attempt.status === 'graded' ? 'graded' : 'pending');
      activeDeepLinkRef.current = null;
    }
    setScoreInput(
      data.attempt.score !== null ? formatScore(data.attempt.score) : '',
    );
    setCommentInput(data.review?.comment ?? '');
    setSelectedStickers(data.review?.stickers ?? []);
    setAllowRetry(false);
    setRetryExtendUntil('');
    setPendingTeacherAudioId(undefined);
    setIsTeacherAudioBusy(false);
    setSuccessMessage(null);
    setErrorMessage(null);
    setScoreFieldError(null);
    setCommentFieldError(null);
    setStickerLimitNotice('');
  }, [selectedAttemptId, detailQuery.data]);

  const handleManualRefresh = () => {
    void pendingQuery.refetch();
    void gradedQuery.refetch();
    if (selectedAttemptId) {
      void detailQuery.refetch();
    }
  };

  const handleTabChange = (nextTab: 'pending' | 'graded') => {
    activeDeepLinkRef.current = null;
    setActiveTab(nextTab);
    setMobilePane('list');
    setErrorMessage(null);
    setSuccessMessage(null);
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = activeTab === 'pending' ? 'graded' : 'pending';
      handleTabChange(next);
      if (next === 'pending') {
        pendingTabRef.current?.focus();
      } else {
        gradedTabRef.current?.focus();
      }
    } else if (event.key === 'Home') {
      event.preventDefault();
      handleTabChange('pending');
      pendingTabRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      handleTabChange('graded');
      gradedTabRef.current?.focus();
    }
  };

  const handleSelectAttempt = (attemptId: string) => {
    hydratedAttemptRef.current = null;
    setSelectedAttemptId(attemptId);
    setMobilePane('inspector');
  };

  const handleClearFilters = () => {
    setSelectedGroupId('');
    setSelectedType('');
    setFromDate('');
    setToDate('');
  };

  const hasActiveFilters = Boolean(selectedGroupId || selectedType || fromDate || toDate);

  const handleDownloadAudio = async () => {
    if (!detail?.mediaAsset?.id || detail.mediaAsset.status === 'deleted') return;
    try {
      const downloadRes = await apiFetch<MediaPlaybackUrlResponse>(
        `/api/v1/media/${detail.mediaAsset.id}/download-url`,
        { schema: MediaPlaybackUrlResponseSchema },
      );
      window.open(downloadRes.url, '_blank', 'noopener,noreferrer');
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof ApiError
          ? err.message
          : 'Error al obtener enlace de descarga de audio.',
      );
    }
  };

  const toggleSticker = (code: StickerCode) => {
    if (selectedStickers.includes(code)) {
      setSelectedStickers(selectedStickers.filter((c) => c !== code));
      setStickerLimitNotice('');
      return;
    }
    if (selectedStickers.length >= 3) {
      setStickerLimitNotice('Puedes seleccionar hasta 3 stickers por revisión.');
      return;
    }
    const next = [...selectedStickers, code];
    setSelectedStickers(next);
    if (next.length === 3) {
      setStickerLimitNotice('Has alcanzado el máximo de 3 stickers seleccionados.');
    } else {
      setStickerLimitNotice('');
    }
  };

  const reviewMutation = useMutation({
    mutationFn: (body: {
      // guardrails-ignore G-C02: payload tipado de calificación manual exclusiva del docente (SPEC-07)
      score?: number;
      comment?: string;
      stickers?: StickerCode[];
      allowRetry?: boolean;
      retryExtendUntil?: string | null;
      teacherAudioAssetId?: string | null;
    }) =>
      apiFetch<AttemptReviewDetailView>(
        `/api/v1/attempts/${selectedAttemptId}/review`,
        {
          method: 'POST',
          body: JSON.stringify(body),
          schema: AttemptReviewDetailViewSchema,
        },
      ),
    onSuccess: (updated) => {
      const nextCache: DetailQueryResult = {
        detail: updated,
        audioUrl,
        audioWarning,
        audioFormat,
        audioDurationSeconds,
        teacherAudioUrl: pendingTeacherAudioId !== undefined ? null : teacherAudioUrl,
        teacherAudioWarning:
          pendingTeacherAudioId !== undefined ? false : teacherAudioWarning,
      };
      queryClient.setQueryData<DetailQueryResult | null>(
        ['teacher', 'review-detail', selectedAttemptId],
        () => nextCache,
      );
      setScoreInput(
        updated.attempt.score !== null ? formatScore(updated.attempt.score) : '',
      );
      setAllowRetry(false);
      setRetryExtendUntil('');
      setPendingTeacherAudioId(undefined);
      setIsTeacherAudioBusy(false);
      setScoreFieldError(null);
      setCommentFieldError(null);
      setErrorMessage(null);
      setSuccessMessage('¡Calificación y retroalimentación guardadas exitosamente!');
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'review-detail', selectedAttemptId] });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'students'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'reminders'] });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.code === 'SCORE_OUT_OF_RANGE') {
        const msg = 'La calificación debe estar entre 0,0 y 5,0.';
        setScoreFieldError(msg);
        setErrorMessage(msg);
        scoreInputRef.current?.focus();
      } else if (err instanceof ApiError && err.code === 'COMMENT_REQUIRED') {
        const msg = 'El comentario es obligatorio para actividades de Speaking o Pregunta abierta.';
        setCommentFieldError(msg);
        setErrorMessage(msg);
        commentInputRef.current?.focus();
      } else if (err instanceof ApiError && err.code === 'INVALID_REVIEW_AUDIO_REFERENCE') {
        setErrorMessage(mapReviewAudioErrorMessage(err.code));
      } else {
        setErrorMessage(
          err instanceof ApiError ? err.message : 'Error al guardar la revisión.',
        );
      }
    },
  });

  const isSubmitting = reviewMutation.isPending;

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;

    setErrorMessage(null);
    setSuccessMessage(null);
    setScoreFieldError(null);
    setCommentFieldError(null);

    const isPendingStatus = detail.attempt.status === 'pending_review';
    const isManualActivity =
      detail.activity.type === ActivityType.speaking ||
      detail.activity.type === ActivityType.open_question;
    const trimmedComment = commentInput.trim();

    let validatedScore: number | undefined;
    if (isPendingStatus) {
      const parsed = parseScoreValue(scoreInput);
      if (parsed === null) {
        const msg = 'Ingresa una calificación válida entre 0,0 y 5,0.';
        setScoreFieldError(msg);
        setErrorMessage(msg);
        scoreInputRef.current?.focus();
        return;
      }
      validatedScore = parsed;
    }

    if (isManualActivity && trimmedComment.length === 0) {
      const msg =
        'El comentario de retroalimentación es obligatorio para Speaking y Pregunta abierta.';
      setCommentFieldError(msg);
      setErrorMessage(msg);
      commentInputRef.current?.focus();
      return;
    }

    const hasTeacherAudioAfterSave =
      typeof pendingTeacherAudioId === 'string' ||
      (pendingTeacherAudioId === undefined && detail.review?.teacherAudio?.status === 'ready');

    if (
      !isPendingStatus &&
      !isManualActivity &&
      trimmedComment.length === 0 &&
      selectedStickers.length === 0 &&
      !hasTeacherAudioAfterSave
    ) {
      const msg =
        'Debes ingresar un comentario, elegir al menos un sticker o grabar una nota de voz para guardar la retroalimentación.';
      setCommentFieldError(msg);
      setErrorMessage(msg);
      commentInputRef.current?.focus();
      return;
    }

    const body: {
      // guardrails-ignore G-C02: calificación manual enviada por docente en POST /attempts/:id/review
      score?: number;
      comment?: string;
      stickers?: StickerCode[];
      allowRetry?: boolean;
      retryExtendUntil?: string | null;
      teacherAudioAssetId?: string | null;
    } = {
      comment: trimmedComment,
      stickers: selectedStickers,
      allowRetry,
      retryExtendUntil: allowRetry
        ? parseBogotaDateTimeLocalToIso(retryExtendUntil)
        : null,
    };

    if (pendingTeacherAudioId !== undefined) {
      body.teacherAudioAssetId = pendingTeacherAudioId;
    }

    if (validatedScore !== undefined) {
      body.score = validatedScore;
    }

    reviewMutation.mutate(body);
  };

  const parsedScorePreview = parseScoreValue(scoreInput);
  const isManualActivity =
    detail?.activity.type === ActivityType.speaking ||
    detail?.activity.type === ActivityType.open_question;
  const maxDurationSec =
    detail?.items.find((it) => typeof it.maxDurationSeconds === 'number')
      ?.maxDurationSeconds ?? null;
  const isRetryExpiredWithoutDate = Boolean(
    detail &&
      allowRetry &&
      !detail.attempt.retryGrantedAt &&
      new Date(detail.assignment.dueAt).getTime() < Date.now() &&
      !retryExtendUntil,
  );

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h1 className={styles.title}>Revisión y Retroalimentación</h1>
          <p className={styles.subtitle}>
            Evalúa entregas de Speaking y Pregunta abierta, consulta actividades autocalificadas y habilita nuevos intentos.
          </p>
        </div>

        <div className={styles.headerTools}>
          <p
            role="status"
            className={styles.pollingPill}
            data-error={pollingHasError ? 'true' : undefined}
          >
            <span className={styles.pollingDot} aria-hidden="true" />
            {pollingHasError ? (
              <span>No se pudo actualizar la cola</span>
            ) : lastUpdatedAt ? (
              <span>
                Actualizado{' '}
                <time dateTime={new Date(lastUpdatedAt).toISOString()}>
                  {BOGOTA_TIME_FORMATTER.format(lastUpdatedAt)}
                </time>{' '}
                · cada 30 s
              </span>
            ) : (
              <span>Actualización cada 30 s</span>
            )}
          </p>

          <button
            type="button"
            className={styles.refreshButton}
            disabled={isFetchingLists}
            onClick={handleManualRefresh}
          >
            <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>{isFetchingLists ? 'Actualizando…' : 'Refrescar'}</span>
          </button>
        </div>
      </header>

      <section className={styles.controlsRow} aria-label="Filtros y estado de la cola">
        <div role="tablist" aria-label="Estado de revisiones" className={styles.tablist}>
          <button
            ref={pendingTabRef}
            id={pendingTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'pending'}
            tabIndex={activeTab === 'pending' ? 0 : -1}
            onClick={() => handleTabChange('pending')}
            onKeyDown={handleTabKeyDown}
            className={styles.tab}
          >
            <span>Pendientes</span>
            <span
              className={styles.tabCount}
              data-urgent={pendingTotal > 0 ? 'true' : undefined}
            >
              {pendingTotal}
            </span>
          </button>

          <button
            ref={gradedTabRef}
            id={gradedTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === 'graded'}
            tabIndex={activeTab === 'graded' ? 0 : -1}
            onClick={() => handleTabChange('graded')}
            onKeyDown={handleTabKeyDown}
            className={styles.tab}
          >
            <span>Calificados</span>
            <span className={styles.tabCount}>{gradedTotal}</span>
          </button>
        </div>

        <div className={styles.filterBar}>
          <div className={styles.filterField}>
            <label htmlFor="group-filter" className={styles.filterLabel}>
              Grupo
            </label>
            <select
              id="group-filter"
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className={styles.control}
            >
              <option value="">Todos los grupos</option>
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="type-filter" className={styles.filterLabel}>
              Tipo de actividad
            </label>
            <select
              id="type-filter"
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className={styles.control}
            >
              <option value="">Todos los tipos evaluables</option>
              <option value="speaking">Expresión oral (Speaking)</option>
              <option value="open_question">Pregunta abierta</option>
              <option value="fill_blank">Completar espacios</option>
              <option value="exam">Examen</option>
            </select>
          </div>

          <div className={styles.filterField}>
            <label htmlFor="from-date" className={styles.filterLabel}>
              Desde
            </label>
            <input
              id="from-date"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className={`${styles.control} ${styles.tabular}`}
            />
          </div>

          <div className={styles.filterField}>
            <label htmlFor="to-date" className={styles.filterLabel}>
              Hasta
            </label>
            <input
              id="to-date"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className={`${styles.control} ${styles.tabular}`}
            />
          </div>

          {hasActiveFilters && (
            <div className={styles.filterFooter}>
              <button
                type="button"
                className={styles.clearFiltersBtn}
                onClick={handleClearFilters}
              >
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      </section>

      {successMessage && (
        <div role="status" className={styles.bannerSuccess}>
          <span className={styles.bannerContent}>
            <Check size={18} strokeWidth={2} aria-hidden="true" />
            <span>{successMessage}</span>
          </span>
          <button
            type="button"
            aria-label="Cerrar aviso de confirmación"
            onClick={() => setSuccessMessage(null)}
            className={styles.bannerDismiss}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}

      {shownErrorMessage && (
        <div role="alert" className={styles.bannerError}>
          <span className={styles.bannerContent}>
            <CircleAlert size={18} strokeWidth={2} aria-hidden="true" />
            <span>{shownErrorMessage}</span>
          </span>
          {errorMessage && (
            <button
              type="button"
              aria-label="Cerrar mensaje de error"
              onClick={() => setErrorMessage(null)}
              className={styles.bannerDismiss}
            >
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className={styles.paneSwitcher} role="group" aria-label="Vista en pantalla compacta">
        <button
          type="button"
          className={styles.paneSwitchBtn}
          aria-pressed={mobilePane === 'list'}
          onClick={() => setMobilePane('list')}
        >
          <span>Lista de entregas</span>
          <span className={styles.tabular}>({currentList.length})</span>
        </button>
        <button
          type="button"
          className={styles.paneSwitchBtn}
          aria-pressed={mobilePane === 'inspector'}
          onClick={() => setMobilePane('inspector')}
        >
          <span>Inspector</span>
        </button>
      </div>

      <div
        id={listPanelId}
        role="tabpanel"
        aria-labelledby={activeTab === 'pending' ? pendingTabId : gradedTabId}
        className={styles.splitLayout}
      >
        <RevisionQueuePanel
          activeTab={activeTab}
          mobilePane={mobilePane}
          currentList={currentList}
          selectedAttemptId={selectedAttemptId}
          isFetchingLists={isFetchingLists}
          isInitialLoadingList={isInitialLoadingList}
          listError={listError}
          hasActiveFilters={hasActiveFilters}
          onRefresh={handleManualRefresh}
          onSelectAttempt={handleSelectAttempt}
        />

        <RevisionInspectorPanel
          mobilePane={mobilePane}
          isLoadingDetail={isLoadingDetail}
          isDetailError={detailQuery.isError}
          detail={detail}
          audioUrl={audioUrl}
          audioWarning={audioWarning}
          audioFormat={audioFormat}
          audioDurationSeconds={audioDurationSeconds}
          teacherAudioUrl={teacherAudioUrl}
          teacherAudioWarning={teacherAudioWarning}
          pendingTeacherAudioId={pendingTeacherAudioId}
          isTeacherAudioBusy={isTeacherAudioBusy}
          maxDurationSec={maxDurationSec}
          scoreInput={scoreInput}
          commentInput={commentInput}
          selectedStickers={selectedStickers}
          allowRetry={allowRetry}
          retryExtendUntil={retryExtendUntil}
          scoreFieldError={scoreFieldError}
          commentFieldError={commentFieldError}
          stickerLimitNotice={stickerLimitNotice}
          parsedScorePreview={parsedScorePreview}
          isManualActivity={isManualActivity}
          isRetryExpiredWithoutDate={isRetryExpiredWithoutDate}
          isSubmitting={isSubmitting}
          scoreHintId={scoreHintId}
          scoreErrorId={scoreErrorId}
          commentErrorId={commentErrorId}
          scoreInputRef={scoreInputRef}
          commentInputRef={commentInputRef}
          onRetryDetail={() => void detailQuery.refetch()}
          onSubmitReview={handleSubmitReview}
          onDownloadAudio={() => void handleDownloadAudio()}
          onScoreInputChange={(val) => {
            setScoreInput(val);
            if (scoreFieldError) setScoreFieldError(null);
          }}
          onCommentInputChange={(val) => {
            setCommentInput(val);
            if (commentFieldError) setCommentFieldError(null);
          }}
          onPendingTeacherAudioChange={setPendingTeacherAudioId}
          onTeacherAudioBusyChange={setIsTeacherAudioBusy}
          onToggleSticker={toggleSticker}
          onAllowRetryChange={setAllowRetry}
          onRetryExtendUntilChange={setRetryExtendUntil}
        />
      </div>
    </div>
  );
}
