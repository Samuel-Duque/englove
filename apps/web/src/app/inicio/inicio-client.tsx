'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
  AssignmentCardListResponseSchema,
  RuntimeViewSchema,
  StudentAnnouncementListResponseSchema,
  StudentGamesListResponseSchema,
  z,
  type SessionView,
  type AssignmentCard,
  type AssignmentCardListResponse,
  type RuntimeView,
  type StudentAnnouncementListResponse,
  type StudentAnnouncementView,
  type StudentProfileView,
  type StudentGameCard,
  type StudentGamesListResponse,
  type UnitProgressSummary,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../lib/api';
import { fetchSharedSession, fetchSharedProfile, requestSharedRefresh, clearSharedSession } from '../../lib/auth-session';
import { fetchSharedFeatureFlags } from '../../lib/feature-flags-client';
import { TeacherHome } from './teacher-home';
import { StudentShell } from '../../components/student-shell';
import { KidsInicio, type AssignmentFilter } from './kids-inicio';
import { TeensInicio } from './teens-inicio';
import { InicioLoading } from './inicio-loading';
import { AccessibleModal } from '../../components/ui/modal';

export function InicioClient() {
  const router = useRouter();
  const [attemptError, setAttemptError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<AssignmentFilter>('all');
  const [startingCardId, setStartingCardId] = useState<string | null>(null);
  const [startingGameId, setStartingGameId] = useState<string | null>(null);

  const sessionQuery = useQuery({
    queryKey: ['auth', 'session'],
    queryFn: async (): Promise<SessionView | null> => {
      let sessionData = await fetchSharedSession();
      if (!sessionData) {
        const refreshed = await requestSharedRefresh().catch(() => false);
        if (refreshed) {
          sessionData = await fetchSharedSession();
        }
      }
      if (!sessionData) {
        clearSharedSession();
        router.replace('/login');
        return null;
      }
      return sessionData;
    },
  });

  const session = sessionQuery.data ?? null;
  const activeUserId = session?.user.id ?? null;
  const hasSessionLevel =
    session?.user.role === 'student' && session.student?.level !== undefined;

  const cardsQuery = useQuery({
    queryKey: ['student', 'assignments', activeUserId],
    queryFn: () =>
      apiFetch<AssignmentCardListResponse>('/api/v1/me/assignments', {
        schema: AssignmentCardListResponseSchema,
      }),
    enabled: session?.user.role === 'student',
  });

  const profileQuery = useQuery({
    queryKey: ['student', 'profile', activeUserId],
    queryFn: () => fetchSharedProfile(),
    enabled: session?.user.role === 'student' && !hasSessionLevel,
  });

  const flagsQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () => fetchSharedFeatureFlags(),
    retry: false,
    enabled: session?.user.role === 'student',
  });

  const gamesEnabled = flagsQuery.data?.flags?.games === true;
  const announcementsEnabled = flagsQuery.data?.flags?.announcements === true;

  const homeAnnouncementsQuery = useQuery({
    queryKey: ['student', 'announcements', 'home', activeUserId],
    queryFn: () =>
      apiFetch<StudentAnnouncementListResponse>('/api/v1/me/announcements?limit=3', {
        schema: StudentAnnouncementListResponseSchema,
      }),
    enabled: session?.user.role === 'student' && announcementsEnabled,
    retry: false,
  });

  const gamesQuery = useQuery({
    queryKey: ['student', 'games', activeUserId],
    queryFn: () =>
      apiFetch<StudentGamesListResponse>('/api/v1/me/games', {
        schema: StudentGamesListResponseSchema,
      }),
    enabled: session?.user.role === 'student' && gamesEnabled,
  });

  const startAttemptMutation = useMutation({
    mutationFn: (assignmentId: string) =>
      apiFetch<RuntimeView>(`/api/v1/assignments/${assignmentId}/attempts`, {
        method: 'POST',
        schema: RuntimeViewSchema,
      }),
    onSuccess: (data) => {
      router.push(`/actividad/${data.attempt.id}`);
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setAttemptError(err.message || 'No se pudo iniciar el intento de la actividad.');
      } else {
        setAttemptError('Error de conexión al iniciar el intento. Verifica tu red y reintenta.');
      }
      setStartingCardId(null);
    },
  });

  const startGameMutation = useMutation({
    mutationFn: (gameId: string) =>
      apiFetch<{ attempt: { id: string } }>(`/api/v1/activities/${gameId}/attempts`, {
        method: 'POST',
        schema: z.object({ attempt: z.object({ id: z.string() }) }),
      }),
    onSuccess: (res) => {
      router.push(`/actividad/${res.attempt.id}`);
    },
    onError: (err: unknown, gameId: string) => {
      const game = (gamesQuery.data?.items ?? []).find((g) => g.id === gameId);
      if (err instanceof ApiError) {
        if (err.code === 'ATTEMPT_ALREADY_EXISTS' && game?.inProgressAttemptId) {
          router.push(`/actividad/${game.inProgressAttemptId}`);
          return;
        }
        setAttemptError(err.message || 'No se pudo iniciar el microjuego.');
      } else {
        setAttemptError('Error de conexión al iniciar el microjuego. Verifica tu red y reintenta.');
      }
      setStartingGameId(null);
    },
  });

  const handleStartAttempt = (assignmentId: string) => {
    setStartingCardId(assignmentId);
    setAttemptError(null);
    startAttemptMutation.mutate(assignmentId);
  };

  const handleStartGame = (game: StudentGameCard) => {
    if (game.status === 'in_progress' && game.inProgressAttemptId) {
      router.push(`/actividad/${game.inProgressAttemptId}`);
      return;
    }
    setStartingGameId(game.id);
    setAttemptError(null);
    startGameMutation.mutate(game.id);
  };

  const isNetworkError = sessionQuery.isError && sessionQuery.error instanceof Error &&
    (sessionQuery.error.message === 'NETWORK_ERROR' || sessionQuery.error.message.startsWith('SERVER_ERROR_'));

  const networkError = isNetworkError
    ? 'Hubo un problema de conexión con el servidor. Por favor, reintenta en unos instantes.'
    : null;

  const isLoading = sessionQuery.isLoading;

  const assignmentCards: AssignmentCard[] = cardsQuery.data?.items ?? [];
  const unitProgress: UnitProgressSummary[] = cardsQuery.data?.unitProgress ?? [];
  const studentGames: StudentGameCard[] = gamesQuery.data?.items ?? [];
  const homeAnnouncements: StudentAnnouncementView[] = announcementsEnabled
    ? (homeAnnouncementsQuery.data?.items ?? [])
    : [];
  const derivedProfile: StudentProfileView | null =
    session?.user.role === 'student' && session.student
      ? {
          user: session.user,
          student: {
            id: session.student.id,
            ageSegment: session.student.ageSegment,
            canSwitchInterface: session.student.canSwitchInterface,
            level: session.student.level ?? null,
          },
        }
      : null;
  const profile: StudentProfileView | null = profileQuery.data ?? derivedProfile;

  if (networkError) {
    return (
      <main id="main-content" tabIndex={-1} className="flex min-h-screen items-center justify-center p-6 text-center bg-zinc-50 outline-none">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-zinc-200 shadow-sm space-y-4">
          <span className="text-4xl" aria-hidden="true">⚠️</span>
          <h1 className="text-xl font-bold text-zinc-900">Error de conexión</h1>
          <p className="text-sm text-zinc-600">{networkError}</p>
          <button
            type="button"
            onClick={() => {
              void sessionQuery.refetch();
            }}
            className="w-full min-h-[48px] px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            Reintentar conexión
          </button>
        </div>
      </main>
    );
  }

  if (isLoading) {
    return <InicioLoading />;
  }

  if (session?.user.role === 'teacher') {
    return <TeacherHome user={session.user} />;
  }

  const studentTheme = profile?.student?.ageSegment ?? session?.student?.ageSegment ?? 'kids';
  if (session?.user.role === 'student' && studentTheme === 'kids') {
    return (
      <StudentShell profile={profile} ageSegment={studentTheme} studentName={session.user.name}>
        <AccessibleModal
          isOpen={!!attemptError}
          onClose={() => setAttemptError(null)}
          title="Aviso de actividad"
        >
          <div className="space-y-4">
            <p>{attemptError}</p>
            <div className="flex justify-end">
              <button type="button" className="kids-button" data-tone="orange" onClick={() => setAttemptError(null)}>
                Entendido
              </button>
            </div>
          </div>
        </AccessibleModal>
        <KidsInicio
          userId={session.user.id}
          name={session.user.name}
          level={profile?.student?.level ?? session.student?.level}
          cards={assignmentCards}
          unitProgress={unitProgress}
          activeFilter={activeFilter}
          setFilter={setActiveFilter}
          startingCardId={startAttemptMutation.isPending ? startingCardId : null}
          onStart={handleStartAttempt}
          isLoading={cardsQuery.isLoading}
          hasError={cardsQuery.isError && !cardsQuery.data}
          onRetry={() => void cardsQuery.refetch()}
          gamesEnabled={gamesEnabled}
          games={studentGames}
          gamesLoading={gamesEnabled && gamesQuery.isLoading}
          gamesError={gamesEnabled && gamesQuery.isError && !gamesQuery.data}
          onRetryGames={() => void gamesQuery.refetch()}
          startingGameId={startGameMutation.isPending ? startingGameId : null}
          onStartGame={handleStartGame}
          announcements={homeAnnouncements}
        />
      </StudentShell>
    );
  }

  // Student Experience (Teens)
  return (
    <StudentShell
      profile={profile}
      ageSegment="teens"
      studentName={session?.user.name}
    >
      <AccessibleModal
        isOpen={!!attemptError}
        onClose={() => setAttemptError(null)}
        title="Aviso de actividad"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed">{attemptError}</p>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAttemptError(null)}
              className="teens-button"
              data-tone="orange"
            >
              Entendido
            </button>
          </div>
        </div>
      </AccessibleModal>

      {session?.user && (
        <TeensInicio
          userId={session.user.id}
          name={session.user.name}
          level={profile?.student?.level ?? session.student?.level}
          cards={assignmentCards}
          unitProgress={unitProgress}
          activeFilter={activeFilter}
          setFilter={setActiveFilter}
          startingCardId={startAttemptMutation.isPending ? startingCardId : null}
          onStart={handleStartAttempt}
          isLoading={cardsQuery.isLoading}
          hasError={cardsQuery.isError && !cardsQuery.data}
          onRetry={() => void cardsQuery.refetch()}
          gamesEnabled={gamesEnabled}
          games={studentGames}
          gamesLoading={gamesEnabled && gamesQuery.isLoading}
          gamesError={gamesEnabled && gamesQuery.isError && !gamesQuery.data}
          onRetryGames={() => void gamesQuery.refetch()}
          startingGameId={startGameMutation.isPending ? startingGameId : null}
          onStartGame={handleStartGame}
          announcements={homeAnnouncements}
        />
      )}
    </StudentShell>
  );
}
