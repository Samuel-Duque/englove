'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  FeatureFlagsResponseSchema,
  StudentAnnouncementListResponseSchema,
  StudentAnnouncementReadResponseSchema,
  StudentProfileViewSchema,
  type FeatureFlagsResponse,
  type StudentAnnouncementListResponse,
  type StudentAnnouncementReadResponse,
  type StudentProfileView,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import {
  mapAnnouncementErrorMessage,
  openAnnouncementAttachment,
} from '../../../lib/announcement-attachments';
import { useStudentTheme } from '../../../lib/use-student-theme';
import { ErrorState } from '../../../components/error-state';
import {
  KidsAvisos,
  KidsAvisosLoading,
  KidsAvisosOffline,
  KidsAvisosUnavailable,
} from './kids-avisos';
import {
  TeensAvisos,
  TeensAvisosLoading,
  TeensAvisosOffline,
  TeensAvisosUnavailable,
} from './teens-avisos';

export function AvisosClient() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [acknowledgingId, setAcknowledgingId] = useState<string | null>(null);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const flagsQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () =>
      apiFetch<FeatureFlagsResponse>('/api/v1/feature-flags', {
        schema: FeatureFlagsResponseSchema,
      }),
  });

  const meQuery = useQuery({
    queryKey: ['student', 'profile'],
    queryFn: () =>
      apiFetch<StudentProfileView>('/api/v1/me', {
        schema: StudentProfileViewSchema,
      }),
  });

  const isAnnouncementsEnabled = Boolean(flagsQuery.data?.flags?.announcements);

  const announcementsQuery = useQuery({
    queryKey: ['student', 'announcements', 'list'],
    queryFn: () =>
      apiFetch<StudentAnnouncementListResponse>('/api/v1/me/announcements?limit=50', {
        schema: StudentAnnouncementListResponseSchema,
      }),
    enabled: isAnnouncementsEnabled,
  });

  const markReadMutation = useMutation({
    mutationFn: (announcementId: string) =>
      apiFetch<StudentAnnouncementReadResponse>(
        `/api/v1/me/announcements/${announcementId}/read`,
        {
          method: 'POST',
          schema: StudentAnnouncementReadResponseSchema,
        },
      ),
    onSuccess: () => {
      setActionError(null);
      setAcknowledgingId(null);
      void queryClient.invalidateQueries({ queryKey: ['student', 'announcements'] });
    },
    onError: (err) => {
      setAcknowledgingId(null);
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo confirmar la lectura del aviso.',
      );
    },
  });

  const handleAcknowledge = (id: string) => {
    setActionError(null);
    setAcknowledgingId(id);
    markReadMutation.mutate(id);
  };

  const handleOpenAttachment = async (
    announcementId: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment',
  ) => {
    setActionError(null);
    try {
      await openAnnouncementAttachment(
        `/api/v1/me/announcements/${announcementId}/attachments/${attachmentId}/url`,
        disposition,
      );
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo abrir el archivo adjunto.',
      );
    }
  };

  const ageSegment = useStudentTheme(meQuery.data?.student?.ageSegment);
  const isKids = ageSegment === 'kids';

  const isForbiddenError =
    announcementsQuery.error instanceof ApiError &&
    (announcementsQuery.error.code === 'ANNOUNCEMENTS_DISABLED' ||
      announcementsQuery.error.statusCode === 403);

  const isLoading =
    flagsQuery.isLoading || (isAnnouncementsEnabled && announcementsQuery.isLoading);

  if (isKids) {
    if (!isOnline && (flagsQuery.data === undefined || announcementsQuery.data === undefined)) {
      return <KidsAvisosOffline />;
    }
    if (isLoading) return <KidsAvisosLoading />;
    if (flagsQuery.isError && flagsQuery.data === undefined) {
      return (
        <ErrorState
          headingLevel="h1"
          message="No pudimos cargar tus avisos."
          onRetry={() => {
            if (!meQuery.data) void meQuery.refetch();
            void flagsQuery.refetch();
          }}
        />
      );
    }
    if (!isAnnouncementsEnabled || isForbiddenError) return <KidsAvisosUnavailable />;
    if (announcementsQuery.isError && announcementsQuery.data === undefined) {
      return (
        <ErrorState
          headingLevel="h1"
          message="No pudimos cargar tus avisos."
          onRetry={() => void announcementsQuery.refetch()}
        />
      );
    }
    return (
      <KidsAvisos
        items={announcementsQuery.data?.items ?? []}
        actionError={actionError}
        acknowledgingId={acknowledgingId}
        onAcknowledge={handleAcknowledge}
        onOpenAttachment={(aId, attId, disp) => void handleOpenAttachment(aId, attId, disp)}
      />
    );
  }

  if ((flagsQuery.data && !isAnnouncementsEnabled) || isForbiddenError) {
    return <TeensAvisosUnavailable />;
  }
  if (!isOnline && (flagsQuery.data === undefined || announcementsQuery.data === undefined)) {
    return <TeensAvisosOffline />;
  }
  if (isLoading) return <TeensAvisosLoading />;
  if (flagsQuery.isError && flagsQuery.data === undefined) {
    return (
      <ErrorState
        variant="teens"
        headingLevel="h1"
        message="No pudimos cargar los avisos."
        onRetry={() => {
          if (!meQuery.data) void meQuery.refetch();
          void flagsQuery.refetch();
        }}
      />
    );
  }
  if (announcementsQuery.isError && announcementsQuery.data === undefined) {
    return (
      <ErrorState
        variant="teens"
        headingLevel="h1"
        message="No pudimos cargar los avisos."
        onRetry={() => void announcementsQuery.refetch()}
      />
    );
  }

  return (
    <TeensAvisos
      items={announcementsQuery.data?.items ?? []}
      actionError={actionError}
      acknowledgingId={acknowledgingId}
      onAcknowledge={handleAcknowledge}
      onOpenAttachment={(aId, attId, disp) => void handleOpenAttachment(aId, attId, disp)}
    />
  );
}
