'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, RefreshCw, X } from 'lucide-react';
import {
  ActivityType,
  AssignmentListResponse,
  AssignmentListResponseSchema,
  AttemptReviewDetailView,
  AttemptReviewDetailViewSchema,
  FEEDBACK_SNIPPET_MAX_PER_ORG,
  FeedbackSnippetListResponse,
  FeedbackSnippetListResponseSchema,
  FeedbackSnippetView,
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
  RubricSelection,
  StickerCode,
  calculateSuggestedRubricScore,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../components/ui/modal';
import { apiFetch, ApiError } from '../../../lib/api';
import { mapReviewAudioErrorMessage } from '../../../lib/review-audio-upload';
import {
  insertSnippetAtCursor,
  mapReviewSpec20ErrorMessage,
} from '../../../lib/review-spec20-errors';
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
import { FeedbackSnippetsModal } from './components/FeedbackSnippetsModal';

const PAGE_SIZE = 20;

interface HydratedSnapshot {
  attemptId: string;
  scoreInput: string;
  commentInput: string;
  selectedStickers: StickerCode[];
  rubricSelections: RubricSelection[];
  allowRetry: boolean;
  retryExtendUntil: string;
}

function serializeStickers(stickers: ReadonlyArray<StickerCode>): string {
  return [...stickers].sort().join('|');
}

function serializeRubricSelections(selections: ReadonlyArray<RubricSelection>): string {
  return [...selections]
    .map((s) => `${s.criterionId}:${s.levelId}`)
    .sort()
    .join('|');
}

export function RevisionClient() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkAttemptId = searchParams.get('attemptId')?.trim() || null;
  const deepLinkAssignmentId = searchParams.get('assignmentId')?.trim() || '';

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
  const lastCommentSelectionRef = useRef<{ start: number; end: number } | null>(null);
  const hydratedAttemptRef = useRef<string | null>(null);
  const hydratedSnapshotRef = useRef<HydratedSnapshot | null>(null);
  const deepLinkHandledRef = useRef<string | null>(null);
  const activeDeepLinkRef = useRef<string | null>(null);
  const autoTabAssignmentRef = useRef<string | null>(null);
  const pendingSelectionEdgeRef = useRef<'first' | 'last' | null>(null);
  const saveAndNextTargetRef = useRef<string | null | undefined>(undefined);
  const pendingNavigationActionRef = useRef<(() => void) | null>(null);

  const [activeTab, setActiveTab] = useState<'pending' | 'graded'>('pending');
  const [mobilePane, setMobilePane] = useState<'list' | 'inspector'>('list');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [selectedAssignmentId, setSelectedAssignmentId] = useState<string>(deepLinkAssignmentId);
  const [selectedType, setSelectedType] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [pendingOffset, setPendingOffset] = useState<number>(0);
  const [gradedOffset, setGradedOffset] = useState<number>(0);

  const [scoreInput, setScoreInput] = useState<string>('');
  const [commentInput, setCommentInput] = useState<string>('');
  const [selectedStickers, setSelectedStickers] = useState<StickerCode[]>([]);
  const [rubricSelections, setRubricSelections] = useState<RubricSelection[]>([]);
  const [allowRetry, setAllowRetry] = useState<boolean>(false);
  const [retryExtendUntil, setRetryExtendUntil] = useState<string>('');
  const [pendingTeacherAudioId, setPendingTeacherAudioId] = useState<string | null | undefined>(
    undefined,
  );
  const [isTeacherAudioBusy, setIsTeacherAudioBusy] = useState<boolean>(false);

  const [isSnippetsModalOpen, setIsSnippetsModalOpen] = useState<boolean>(false);
  const [isDirtyModalOpen, setIsDirtyModalOpen] = useState<boolean>(false);

  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scoreFieldError, setScoreFieldError] = useState<string | null>(null);
  const [commentFieldError, setCommentFieldError] = useState<string | null>(null);
  const [stickerLimitNotice, setStickerLimitNotice] = useState<string>('');
  const [snippetNotice, setSnippetNotice] = useState<string>('');

  const syncAssignmentParamInUrl = useCallback(
    (nextAssignmentId: string) => {
      const nextParams = new URLSearchParams(searchParams.toString());
      if (nextAssignmentId) {
        nextParams.set('assignmentId', nextAssignmentId);
      } else {
        nextParams.delete('assignmentId');
      }
      const query = nextParams.toString();
      router.replace(query ? `/revision?${query}` : '/revision', { scroll: false });
    },
    [router, searchParams],
  );

  useEffect(() => {
    setSelectedAssignmentId(deepLinkAssignmentId);
    setPendingOffset(0);
    setGradedOffset(0);
    if (!deepLinkAssignmentId) {
      autoTabAssignmentRef.current = null;
    }
  }, [deepLinkAssignmentId]);

  const groupsQuery = useQuery({
    queryKey: ['teacher', 'groups', 'active'],
    queryFn: ({ signal }) =>
      apiFetch<GroupListResponse>('/api/v1/groups?archived=false&limit=100', {
        schema: GroupListResponseSchema,
        signal,
      }),
  });
  const groups: GroupView[] = groupsQuery.data?.items ?? [];

  const assignmentsQuery = useQuery({
    queryKey: ['teacher', 'assignments', 'for-revision-filter'],
    queryFn: ({ signal }) =>
      apiFetch<AssignmentListResponse>('/api/v1/assignments?limit=100', {
        schema: AssignmentListResponseSchema,
        signal,
      }),
  });
  const assignmentOptions = assignmentsQuery.data?.items ?? [];

  const snippetsQuery = useQuery({
    queryKey: ['teacher', 'review-snippets'],
    queryFn: ({ signal }) =>
      apiFetch<FeedbackSnippetListResponse>('/api/v1/review-snippets', {
        schema: FeedbackSnippetListResponseSchema,
        signal,
      }),
  });
  const snippets = snippetsQuery.data?.items ?? [];
  const snippetsTotal = snippetsQuery.data?.total ?? 0;
  const snippetsMaxLimit = snippetsQuery.data?.maxLimit ?? FEEDBACK_SNIPPET_MAX_PER_ORG;

  const baseListParams = useMemo(() => {
    const params = new URLSearchParams();
    if (selectedGroupId) params.set('groupId', selectedGroupId);
    if (selectedAssignmentId) params.set('assignmentId', selectedAssignmentId);
    if (selectedType) params.set('type', selectedType);
    if (fromDate) params.set('from', fromDate);
    if (toDate) params.set('to', toDate);
    return params.toString();
  }, [selectedGroupId, selectedAssignmentId, selectedType, fromDate, toDate]);

  const pendingQueryString = useMemo(() => {
    const params = new URLSearchParams(baseListParams);
    params.set('offset', String(pendingOffset));
    params.set('limit', String(PAGE_SIZE));
    return params.toString();
  }, [baseListParams, pendingOffset]);

  const gradedQueryString = useMemo(() => {
    const params = new URLSearchParams(baseListParams);
    params.set('offset', String(gradedOffset));
    params.set('limit', String(PAGE_SIZE));
    return params.toString();
  }, [baseListParams, gradedOffset]);

  const pendingQuery = useQuery({
    queryKey: ['reviews', 'queue', pendingQueryString],
    queryFn: ({ signal }) =>
      apiFetch<ReviewListResponse>(`/api/v1/reviews/queue?${pendingQueryString}`, {
        schema: ReviewListResponseSchema,
        signal,
      }),
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const gradedQuery = useQuery({
    queryKey: ['reviews', 'graded', gradedQueryString],
    queryFn: ({ signal }) =>
      apiFetch<ReviewListResponse>(`/api/v1/reviews/graded?${gradedQueryString}`, {
        schema: ReviewListResponseSchema,
        signal,
      }),
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const pendingItems: ReviewListItemView[] = useMemo(
    () => pendingQuery.data?.items ?? [],
    [pendingQuery.data?.items],
  );
  const gradedItems: ReviewListItemView[] = useMemo(
    () => gradedQuery.data?.items ?? [],
    [gradedQuery.data?.items],
  );
  const pendingTotal = pendingQuery.data?.total ?? 0;
  const gradedTotal = gradedQuery.data?.total ?? 0;

  useEffect(() => {
    if (!deepLinkAssignmentId || deepLinkAttemptId) return;
    if (selectedAssignmentId !== deepLinkAssignmentId) return;
    if (autoTabAssignmentRef.current === deepLinkAssignmentId) return;
    if (!pendingQuery.isSuccess || !gradedQuery.isSuccess) return;
    autoTabAssignmentRef.current = deepLinkAssignmentId;
    if (pendingTotal === 0 && gradedTotal > 0) {
      setActiveTab('graded');
    }
  }, [
    deepLinkAssignmentId,
    deepLinkAttemptId,
    selectedAssignmentId,
    pendingQuery.isSuccess,
    gradedQuery.isSuccess,
    pendingTotal,
    gradedTotal,
  ]);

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
  const currentOffset = activeTab === 'pending' ? pendingOffset : gradedOffset;
  const currentTotal = activeTab === 'pending' ? pendingTotal : gradedTotal;

  const isDirty = useMemo(() => {
    const snap = hydratedSnapshotRef.current;
    if (!snap || snap.attemptId !== selectedAttemptId) return false;
    return (
      scoreInput !== snap.scoreInput ||
      commentInput !== snap.commentInput ||
      serializeStickers(selectedStickers) !== serializeStickers(snap.selectedStickers) ||
      serializeRubricSelections(rubricSelections) !==
        serializeRubricSelections(snap.rubricSelections) ||
      allowRetry !== snap.allowRetry ||
      retryExtendUntil !== snap.retryExtendUntil ||
      pendingTeacherAudioId !== undefined
    );
  }, [
    selectedAttemptId,
    scoreInput,
    commentInput,
    selectedStickers,
    rubricSelections,
    allowRetry,
    retryExtendUntil,
    pendingTeacherAudioId,
  ]);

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
    hydratedSnapshotRef.current = null;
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
    // Nunca interrumpir un borrador en curso cuando el polling refresca la cola (RF-6)
    if (isDirty) {
      return;
    }

    if (pendingSelectionEdgeRef.current && currentList.length > 0) {
      const edge = pendingSelectionEdgeRef.current;
      pendingSelectionEdgeRef.current = null;
      const target = edge === 'last' ? currentList[currentList.length - 1] : currentList[0];
      if (target) {
        hydratedAttemptRef.current = null;
        setSelectedAttemptId(target.attempt.attemptId);
      }
      return;
    }

    if (currentList.length === 0) {
      if (currentOffset > 0 && currentTotal > 0) {
        const prevOffset = Math.max(0, currentOffset - PAGE_SIZE);
        if (activeTab === 'pending') setPendingOffset(prevOffset);
        else setGradedOffset(prevOffset);
        return;
      }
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
      hydratedAttemptRef.current = null;
      setSelectedAttemptId(firstId);
    }
  }, [currentList, selectedAttemptId, isDirty, activeTab, currentOffset, currentTotal]);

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
          // Tolerancia si el audio aún no está disponible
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
      hydratedSnapshotRef.current = null;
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

    const nextScore = data.attempt.score !== null ? formatScore(data.attempt.score) : '';
    const nextComment = data.review?.comment ?? '';
    const nextStickers = data.review?.stickers ?? [];
    const nextRubricSelections = data.review?.rubricSelections ?? [];

    hydratedSnapshotRef.current = {
      attemptId: selectedAttemptId,
      scoreInput: nextScore,
      commentInput: nextComment,
      selectedStickers: nextStickers,
      rubricSelections: nextRubricSelections,
      allowRetry: false,
      retryExtendUntil: '',
    };

    setScoreInput(nextScore);
    setCommentInput(nextComment);
    setSelectedStickers(nextStickers);
    setRubricSelections(nextRubricSelections);
    setAllowRetry(false);
    setRetryExtendUntil('');
    setPendingTeacherAudioId(undefined);
    setIsTeacherAudioBusy(false);
    setSuccessMessage(null);
    setErrorMessage(null);
    setScoreFieldError(null);
    setCommentFieldError(null);
    setStickerLimitNotice('');
    setSnippetNotice('');
    lastCommentSelectionRef.current = null;
  }, [selectedAttemptId, detailQuery.data]);

  const runWithDirtyGuard = useCallback(
    (action: () => void) => {
      if (isDirty) {
        pendingNavigationActionRef.current = action;
        setIsDirtyModalOpen(true);
        return;
      }
      action();
    },
    [isDirty],
  );

  const handleConfirmDiscard = () => {
    const action = pendingNavigationActionRef.current;
    pendingNavigationActionRef.current = null;
    setIsDirtyModalOpen(false);
    hydratedAttemptRef.current = null;
    hydratedSnapshotRef.current = null;
    setPendingTeacherAudioId(undefined);
    if (action) action();
  };

  const handleCancelDiscard = () => {
    pendingNavigationActionRef.current = null;
    setIsDirtyModalOpen(false);
  };

  const localIndex = currentList.findIndex(
    (item) => item.attempt.attemptId === selectedAttemptId,
  );
  const speedGraderIndex = localIndex >= 0 ? currentOffset + localIndex + 1 : 0;
  const speedGraderTotal = currentTotal > 0 ? currentTotal : currentList.length;
  const hasPrev = localIndex > 0 || currentOffset > 0;
  const hasNext =
    (localIndex >= 0 && localIndex < currentList.length - 1) ||
    currentOffset + currentList.length < currentTotal;

  const navigatePrev = useCallback(() => {
    if (!hasPrev) return;
    runWithDirtyGuard(() => {
      if (localIndex > 0) {
        const target = currentList[localIndex - 1];
        if (target) {
          hydratedAttemptRef.current = null;
          setSelectedAttemptId(target.attempt.attemptId);
          setMobilePane('inspector');
        }
      } else if (currentOffset > 0) {
        pendingSelectionEdgeRef.current = 'last';
        const prevOffset = Math.max(0, currentOffset - PAGE_SIZE);
        if (activeTab === 'pending') setPendingOffset(prevOffset);
        else setGradedOffset(prevOffset);
      }
    });
  }, [hasPrev, runWithDirtyGuard, localIndex, currentList, currentOffset, activeTab]);

  const navigateNext = useCallback(() => {
    if (!hasNext) return;
    runWithDirtyGuard(() => {
      if (localIndex >= 0 && localIndex < currentList.length - 1) {
        const target = currentList[localIndex + 1];
        if (target) {
          hydratedAttemptRef.current = null;
          setSelectedAttemptId(target.attempt.attemptId);
          setMobilePane('inspector');
        }
      } else if (currentOffset + currentList.length < currentTotal) {
        pendingSelectionEdgeRef.current = 'first';
        const nextOffset = currentOffset + PAGE_SIZE;
        if (activeTab === 'pending') setPendingOffset(nextOffset);
        else setGradedOffset(nextOffset);
      }
    });
  }, [hasNext, runWithDirtyGuard, localIndex, currentList, currentOffset, currentTotal, activeTab]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (isSnippetsModalOpen || isDirtyModalOpen) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        navigatePrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        navigateNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigatePrev, navigateNext, isSnippetsModalOpen, isDirtyModalOpen]);

  const handleManualRefresh = () => {
    void pendingQuery.refetch();
    void gradedQuery.refetch();
    void snippetsQuery.refetch();
    if (selectedAttemptId && !isDirty) {
      void detailQuery.refetch();
    }
  };

  const handleTabChange = (nextTab: 'pending' | 'graded') => {
    if (nextTab === activeTab) return;
    runWithDirtyGuard(() => {
      activeDeepLinkRef.current = null;
      setActiveTab(nextTab);
      setMobilePane('list');
      setErrorMessage(null);
      setSuccessMessage(null);
    });
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = activeTab === 'pending' ? 'graded' : 'pending';
      handleTabChange(next);
      if (next === 'pending') pendingTabRef.current?.focus();
      else gradedTabRef.current?.focus();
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
    if (attemptId === selectedAttemptId) {
      setMobilePane('inspector');
      return;
    }
    runWithDirtyGuard(() => {
      hydratedAttemptRef.current = null;
      setSelectedAttemptId(attemptId);
      setMobilePane('inspector');
    });
  };

  const handleFilterChange = (apply: () => void) => {
    runWithDirtyGuard(() => {
      apply();
      setPendingOffset(0);
      setGradedOffset(0);
    });
  };

  const handleClearFilters = () => {
    handleFilterChange(() => {
      setSelectedGroupId('');
      setSelectedAssignmentId('');
      setSelectedType('');
      setFromDate('');
      setToDate('');
      syncAssignmentParamInUrl('');
    });
  };

  const hasActiveFilters = Boolean(
    selectedGroupId || selectedAssignmentId || selectedType || fromDate || toDate,
  );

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

  const handleInsertSnippet = (snippet: FeedbackSnippetView) => {
    const textarea = commentInputRef.current;
    const savedSelection = lastCommentSelectionRef.current;
    const { nextText, truncated, nextCursor } = insertSnippetAtCursor(
      commentInput,
      snippet.text,
      savedSelection ? savedSelection.start : null,
      savedSelection ? savedSelection.end : null,
      2000,
    );
    lastCommentSelectionRef.current = { start: nextCursor, end: nextCursor };
    setCommentInput(nextText);
    if (commentFieldError) setCommentFieldError(null);
    setSnippetNotice(
      truncated
        ? 'Se alcanzó el límite de 2 000 caracteres al insertar la frase.'
        : 'Frase rápida insertada en el comentario.',
    );
    if (textarea) {
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(nextCursor, nextCursor);
      });
    }
  };

  const handleSelectRubricLevel = (criterionId: string, levelId: string) => {
    const nextSelections = [
      ...rubricSelections.filter((sel) => sel.criterionId !== criterionId),
      { criterionId, levelId },
    ];
    setRubricSelections(nextSelections);
    if (detail?.attempt.status === 'pending_review' && detail.structuredRubric) {
      const suggested = calculateSuggestedRubricScore(detail.structuredRubric, nextSelections);
      if (suggested !== null) {
        setScoreInput(formatScore(suggested));
        if (scoreFieldError) setScoreFieldError(null);
      }
    }
  };

  const handleClearRubricCriterion = (criterionId: string) => {
    const nextSelections = rubricSelections.filter((sel) => sel.criterionId !== criterionId);
    setRubricSelections(nextSelections);
    if (detail?.attempt.status === 'pending_review' && detail.structuredRubric) {
      const suggested = calculateSuggestedRubricScore(detail.structuredRubric, nextSelections);
      if (suggested !== null) {
        setScoreInput(formatScore(suggested));
      }
    }
  };

  const reviewMutation = useMutation({
    mutationFn: (body: {
      // guardrails-ignore G-C02: payload tipado de calificación manual exclusiva del docente (SPEC-07)
      score?: number;
      comment?: string;
      stickers?: StickerCode[];
      rubricSelections?: RubricSelection[] | null;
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
      const nextScore = updated.attempt.score !== null ? formatScore(updated.attempt.score) : '';
      const nextComment = updated.review?.comment ?? '';
      const nextStickers = updated.review?.stickers ?? [];
      const nextRubricSelections = updated.review?.rubricSelections ?? [];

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
        ['teacher', 'review-detail', updated.attempt.attemptId],
        () => nextCache,
      );

      hydratedSnapshotRef.current = {
        attemptId: updated.attempt.attemptId,
        scoreInput: nextScore,
        commentInput: nextComment,
        selectedStickers: nextStickers,
        rubricSelections: nextRubricSelections,
        allowRetry: false,
        retryExtendUntil: '',
      };

      setScoreInput(nextScore);
      setCommentInput(nextComment);
      setSelectedStickers(nextStickers);
      setRubricSelections(nextRubricSelections);
      setAllowRetry(false);
      setRetryExtendUntil('');
      setPendingTeacherAudioId(undefined);
      setIsTeacherAudioBusy(false);
      setScoreFieldError(null);
      setCommentFieldError(null);
      setErrorMessage(null);

      const saveAndNextTarget = saveAndNextTargetRef.current;
      saveAndNextTargetRef.current = undefined;

      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      void queryClient.invalidateQueries({
        queryKey: ['teacher', 'review-detail', updated.attempt.attemptId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stats'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'students'] });
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'reminders'] });

      if (saveAndNextTarget !== undefined) {
        if (saveAndNextTarget) {
          hydratedAttemptRef.current = null;
          setSelectedAttemptId(saveAndNextTarget);
          setSuccessMessage('¡Calificación guardada! Pasaste a la siguiente entrega.');
        } else {
          setSuccessMessage('¡Listo! Calificaste todas las entregas pendientes de este filtro.');
        }
      } else {
        setSuccessMessage('¡Calificación y retroalimentación guardadas exitosamente!');
      }
    },
    onError: (err: unknown) => {
      saveAndNextTargetRef.current = undefined;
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
      } else if (err instanceof ApiError && err.code === 'INVALID_RUBRIC_SELECTIONS') {
        setErrorMessage(mapReviewSpec20ErrorMessage(err.code, err.message));
      } else {
        setErrorMessage(
          err instanceof ApiError ? err.message : 'Error al guardar la revisión.',
        );
      }
    },
  });

  const isSubmitting = reviewMutation.isPending;

  const submitReviewInternal = (advanceToNext: boolean) => {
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

    if (advanceToNext) {
      const nextItem =
        pendingItems.find((item) => item.attempt.attemptId !== detail.attempt.attemptId) ?? null;
      const nextAfterCurrent =
        localIndex >= 0 && localIndex < pendingItems.length - 1
          ? pendingItems[localIndex + 1]?.attempt.attemptId ?? null
          : nextItem?.attempt.attemptId ?? null;
      saveAndNextTargetRef.current = nextAfterCurrent;
    } else {
      saveAndNextTargetRef.current = undefined;
    }

    const body: {
      // guardrails-ignore G-C02: calificación manual enviada por docente en POST /attempts/:id/review
      score?: number;
      comment?: string;
      stickers?: StickerCode[];
      rubricSelections?: RubricSelection[] | null;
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

    if (detail.structuredRubric) {
      body.rubricSelections = rubricSelections.length > 0 ? rubricSelections : null;
    }

    if (pendingTeacherAudioId !== undefined) {
      body.teacherAudioAssetId = pendingTeacherAudioId;
    }

    if (validatedScore !== undefined) {
      body.score = validatedScore;
    }

    reviewMutation.mutate(body);
  };

  const handleSubmitReview = (e: React.FormEvent) => {
    e.preventDefault();
    submitReviewInternal(false);
  };

  const handleSaveAndNext = () => {
    submitReviewInternal(true);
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
              onChange={(e) => handleFilterChange(() => setSelectedGroupId(e.target.value))}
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
            <label htmlFor="assignment-filter" className={styles.filterLabel}>
              Asignación
            </label>
            <select
              id="assignment-filter"
              data-testid="teacher-review-assignment-filter"
              value={selectedAssignmentId}
              onChange={(e) => {
                const nextVal = e.target.value;
                handleFilterChange(() => {
                  setSelectedAssignmentId(nextVal);
                  syncAssignmentParamInUrl(nextVal);
                });
              }}
              className={styles.control}
            >
              <option value="">Todas las asignaciones</option>
              {assignmentOptions.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.activity.title} · {a.group.name}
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
              onChange={(e) => handleFilterChange(() => setSelectedType(e.target.value))}
              className={styles.control}
            >
              <option value="">Todos los tipos evaluables</option>
              <option value="speaking">Expresión oral (Speaking)</option>
              <option value="open_question">Pregunta abierta</option>
              <option value="fill_blank">Completar espacios</option>
              <option value="exam">Examen</option>
              <option value="listening">Comprensión auditiva (Listening)</option>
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
              onChange={(e) => handleFilterChange(() => setFromDate(e.target.value))}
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
              onChange={(e) => handleFilterChange(() => setToDate(e.target.value))}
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
          rubricSelections={rubricSelections}
          allowRetry={allowRetry}
          retryExtendUntil={retryExtendUntil}
          scoreFieldError={scoreFieldError}
          commentFieldError={commentFieldError}
          stickerLimitNotice={stickerLimitNotice}
          snippetNotice={snippetNotice}
          snippets={snippets}
          snippetsTotal={snippetsTotal}
          snippetsMaxLimit={snippetsMaxLimit}
          isLoadingSnippets={snippetsQuery.isPending}
          parsedScorePreview={parsedScorePreview}
          isManualActivity={isManualActivity}
          isRetryExpiredWithoutDate={isRetryExpiredWithoutDate}
          isSubmitting={isSubmitting}
          activeTab={activeTab}
          speedGraderIndex={speedGraderIndex}
          speedGraderTotal={speedGraderTotal}
          hasPrev={hasPrev}
          hasNext={hasNext}
          scoreHintId={scoreHintId}
          scoreErrorId={scoreErrorId}
          commentErrorId={commentErrorId}
          scoreInputRef={scoreInputRef}
          commentInputRef={commentInputRef}
          onRetryDetail={() => void detailQuery.refetch()}
          onSubmitReview={handleSubmitReview}
          onSaveAndNext={handleSaveAndNext}
          onPrevAttempt={navigatePrev}
          onNextAttempt={navigateNext}
          onDownloadAudio={() => void handleDownloadAudio()}
          onScoreInputChange={(val) => {
            setScoreInput(val);
            if (scoreFieldError) setScoreFieldError(null);
          }}
          onCommentInputChange={(val) => {
            setCommentInput(val);
            if (commentFieldError) setCommentFieldError(null);
          }}
          onCommentSelectionChange={(start, end) => {
            lastCommentSelectionRef.current = { start, end };
          }}
          onInsertSnippet={handleInsertSnippet}
          onOpenManageSnippets={() => setIsSnippetsModalOpen(true)}
          onSelectRubricLevel={handleSelectRubricLevel}
          onClearRubricCriterion={handleClearRubricCriterion}
          onPendingTeacherAudioChange={setPendingTeacherAudioId}
          onTeacherAudioBusyChange={setIsTeacherAudioBusy}
          onToggleSticker={toggleSticker}
          onAllowRetryChange={setAllowRetry}
          onRetryExtendUntilChange={setRetryExtendUntil}
        />
      </div>

      <FeedbackSnippetsModal
        isOpen={isSnippetsModalOpen}
        snippets={snippets}
        total={snippetsTotal}
        maxLimit={snippetsMaxLimit}
        onClose={() => setIsSnippetsModalOpen(false)}
      />

      <AccessibleModal
        isOpen={isDirtyModalOpen}
        onClose={handleCancelDiscard}
        title="Cambios sin guardar"
        description="Tienes cambios sin guardar en esta entrega. ¿Quieres descartarlos y continuar?"
        dialogClassName={styles.dirtyModalDialog}
      >
        <div className={styles.modalActions} data-testid="teacher-review-dirty-modal">
          <button
            data-initial-focus
            type="button"
            className={styles.clearFiltersBtn}
            onClick={handleCancelDiscard}
          >
            Seguir editando
          </button>
          <button
            type="button"
            className={styles.submitButton}
            onClick={handleConfirmDiscard}
          >
            Descartar y salir
          </button>
        </div>
      </AccessibleModal>
    </div>
  );
}
