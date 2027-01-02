'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  StudentPortfolioResponse,
  StudentPortfolioResponseSchema,
  StudentProgressView,
  StudentProgressViewSchema,
} from '@upward-english/shared';
import { apiFetch } from '../../../lib/api';
import { fetchSharedProfile } from '../../../lib/auth-session';
import { useStudentTheme } from '../../../lib/use-student-theme';
import { ProgresoKids, ProgresoKidsError, ProgresoKidsLoading } from './progreso-kids';
import { ProgresoTeens, ProgresoTeensError, ProgresoTeensLoading } from './progreso-teens';

export function ProgresoClient() {
  const profileQuery = useQuery({
    queryKey: ['student', 'profile', 'shell'],
    queryFn: () => fetchSharedProfile(),
  });
  const ageSegment = useStudentTheme(profileQuery.data?.student?.ageSegment);
  const isKids = ageSegment === 'kids';

  const { data: progress, isLoading, isFetching, error: queryError, refetch } = useQuery({
    queryKey: ['student', 'progress'],
    queryFn: () =>
      apiFetch<StudentProgressView>('/api/v1/me/progress', {
        schema: StudentProgressViewSchema,
      }),
  });

  const portfolioQuery = useQuery({
    queryKey: ['student', 'portfolio'],
    queryFn: () =>
      apiFetch<StudentPortfolioResponse>('/api/v1/me/portfolio', {
        schema: StudentPortfolioResponseSchema,
      }),
  });

  const handleRetry = () => {
    if (!profileQuery.data) {
      void profileQuery.refetch();
    }
    void refetch();
  };

  if (isKids) {
    if (isLoading || (isFetching && !progress)) return <ProgresoKidsLoading />;
    if (queryError || !progress) {
      return <ProgresoKidsError onRetry={handleRetry} />;
    }
    return (
      <ProgresoKids
        progress={progress}
        portfolio={portfolioQuery.data}
        isPortfolioLoading={portfolioQuery.isPending}
        isPortfolioError={portfolioQuery.isError}
        onRetryPortfolio={() => void portfolioQuery.refetch()}
      />
    );
  }

  if (isLoading || (isFetching && !progress)) return <ProgresoTeensLoading />;
  if (queryError || !progress) {
    return <ProgresoTeensError onRetry={handleRetry} />;
  }

  return (
    <ProgresoTeens
      progress={progress}
      portfolio={portfolioQuery.data}
      isPortfolioLoading={portfolioQuery.isPending}
      isPortfolioError={portfolioQuery.isError}
      onRetryPortfolio={() => void portfolioQuery.refetch()}
    />
  );
}
