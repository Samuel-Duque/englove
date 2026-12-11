'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import {
  StatsOverviewResponse,
  StatsOverviewResponseSchema,
  GroupStatsResponse,
  GroupStatsResponseSchema,
  LeaderboardResponse,
  LeaderboardResponseSchema,
  GamesLeaderboardResponse,
  GamesLeaderboardResponseSchema,
  GroupListResponse,
  GroupListResponseSchema,
  GroupView,
  TrendComparisonMode,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { POLLING_INTERVAL_MS } from '../../../lib/query-client';
import {
  GroupSortColumn,
  PERIOD_PRESETS,
  PeriodPreset,
  TAB_META,
  TAB_ORDER,
  TabType,
  isTabType,
} from './components/stats-formatters';
import { OverviewTab } from './components/OverviewTab';
import { GroupsTab } from './components/GroupsTab';
import { LeaderboardsTab } from './components/LeaderboardsTab';
import styles from './estadisticas.module.css';

export function EstadisticasClient() {
  const searchParams = useSearchParams();

  const rawTab = searchParams.get('tab');
  const tabParam: TabType = isTabType(rawTab) ? rawTab : 'overview';
  const [prevUrlTab, setPrevUrlTab] = useState<TabType>(tabParam);
  const [activeTab, setActiveTab] = useState<TabType>(tabParam);
  const [isMounted, setIsMounted] = useState(false);

  if (tabParam !== prevUrlTab) {
    setPrevUrlTab(tabParam);
    setActiveTab(tabParam);
  }

  const tabRefs = useRef<Record<TabType, HTMLButtonElement | null>>({
    overview: null,
    groups: null,
    leaderboard: null,
    'games-leaderboard': null,
  });

  useEffect(() => {
    setIsMounted(true);
  }, []);

  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [trendMode, setTrendMode] = useState<TrendComparisonMode>('30d');
  const [groupSortBy, setGroupSortBy] = useState<GroupSortColumn>('studentName');
  const [groupSortOrder, setGroupSortOrder] = useState<'asc' | 'desc'>('asc');
  const [leaderboardLevel, setLeaderboardLevel] = useState<string>('');
  const [leaderboardGroupId, setLeaderboardGroupId] = useState<string>('');

  const getDateRange = useCallback((): { from?: string; to?: string } => {
    if (periodPreset === 'custom') {
      return {
        from: customFrom ? new Date(customFrom).toISOString() : undefined,
        to: customTo ? new Date(customTo).toISOString() : undefined,
      };
    }
    const to = new Date();
    let days = 30;
    if (periodPreset === '7d') days = 7;
    if (periodPreset === '90d') days = 90;
    const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
    return { from: from.toISOString(), to: to.toISOString() };
  }, [periodPreset, customFrom, customTo]);

  const groupsQuery = useQuery({
    queryKey: ['teacher', 'groups', 'active'],
    queryFn: () =>
      apiFetch<GroupListResponse>('/api/v1/groups?archived=false&limit=100', {
        schema: GroupListResponseSchema,
      }),
  });
  const groups: GroupView[] = groupsQuery.data?.items ?? [];
  const effectiveGroupId = selectedGroupId || groups[0]?.id || '';

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab);
    const params = new URLSearchParams(window.location.search);
    params.set('tab', tab);
    window.history.replaceState(null, '', `/estadisticas?${params.toString()}`);
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    currentTab: TabType,
  ) => {
    const idx = TAB_ORDER.indexOf(currentTab);
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = TAB_ORDER.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const nextTab = TAB_ORDER[nextIdx];
    if (nextTab) {
      tabRefs.current[nextTab]?.focus();
      handleTabChange(nextTab);
    }
  };

  const toggleGroupSort = (column: GroupSortColumn) => {
    if (groupSortBy === column) {
      setGroupSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setGroupSortBy(column);
      setGroupSortOrder('asc');
    }
  };

  const ariaSortFor = (column: GroupSortColumn): 'ascending' | 'descending' | 'none' => {
    if (groupSortBy !== column) return 'none';
    return groupSortOrder === 'asc' ? 'ascending' : 'descending';
  };

  const buildParams = (): URLSearchParams => {
    const { from, to } = getDateRange();
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params;
  };
  const periodKey = [periodPreset, customFrom, customTo];

  const overviewQuery = useQuery({
    queryKey: ['stats', 'overview', ...periodKey],
    queryFn: () =>
      apiFetch<StatsOverviewResponse>(
        `/api/v1/stats/overview?${buildParams().toString()}`,
        { schema: StatsOverviewResponseSchema },
      ),
    enabled: activeTab === 'overview',
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const groupQuery = useQuery({
    queryKey: ['stats', 'group', effectiveGroupId, trendMode, groupSortBy, groupSortOrder, ...periodKey],
    queryFn: () => {
      const params = buildParams();
      params.set('trendMode', trendMode);
      params.set('sortBy', groupSortBy);
      params.set('sortOrder', groupSortOrder);
      return apiFetch<GroupStatsResponse>(
        `/api/v1/stats/groups/${effectiveGroupId}?${params.toString()}`,
        { schema: GroupStatsResponseSchema },
      );
    },
    enabled: activeTab === 'groups' && effectiveGroupId !== '',
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const leaderboardQuery = useQuery({
    queryKey: ['stats', 'leaderboard', leaderboardLevel, leaderboardGroupId, ...periodKey],
    queryFn: () => {
      const params = buildParams();
      if (leaderboardLevel) params.set('level', leaderboardLevel);
      if (leaderboardGroupId) params.set('groupId', leaderboardGroupId);
      return apiFetch<LeaderboardResponse>(
        `/api/v1/stats/leaderboard?${params.toString()}`,
        { schema: LeaderboardResponseSchema },
      );
    },
    enabled: activeTab === 'leaderboard',
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const gamesLeaderboardQuery = useQuery({
    queryKey: ['stats', 'games-leaderboard', leaderboardLevel, leaderboardGroupId, ...periodKey],
    queryFn: () => {
      const params = buildParams();
      if (leaderboardLevel) params.set('level', leaderboardLevel);
      if (leaderboardGroupId) params.set('groupId', leaderboardGroupId);
      return apiFetch<GamesLeaderboardResponse>(
        `/api/v1/stats/games-leaderboard?${params.toString()}`,
        { schema: GamesLeaderboardResponseSchema },
      );
    },
    enabled: activeTab === 'games-leaderboard',
    refetchInterval: POLLING_INTERVAL_MS,
  });

  const activeQuery =
    activeTab === 'overview'
      ? overviewQuery
      : activeTab === 'groups'
        ? groupQuery
        : activeTab === 'leaderboard'
          ? leaderboardQuery
          : gamesLeaderboardQuery;

  const isLoading = activeQuery.isPending && activeQuery.fetchStatus !== 'idle';
  const errorMessage = activeQuery.error
    ? activeQuery.error instanceof ApiError
      ? activeQuery.error.message
      : 'Error al cargar la información estadística'
    : null;
  const lastRefreshedAt = new Date(activeQuery.dataUpdatedAt || Date.now());
  const fetchData = () => {
    void activeQuery.refetch();
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Estadísticas y Desempeño</h1>
          <p className={styles.subtitle}>
            Métricas de rendimiento escolar y constancia de estudio en tiempo real
          </p>
        </div>

        <div className={styles.pollingBar}>
          <span className={styles.pollingPill}>
            <span className={styles.pollingDot} aria-hidden="true" />
            Actualizado{' '}
            {isMounted
              ? lastRefreshedAt.toLocaleTimeString('es-CO', {
                  timeZone: 'America/Bogota',
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })
              : '—'}{' '}
            · cada 30 s
          </span>
          <button
            type="button"
            onClick={fetchData}
            disabled={isLoading}
            className={styles.refreshButton}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>Refrescar</span>
          </button>
        </div>
      </header>

      <section className={styles.filterCard} aria-label="Filtro de periodo">
        <div className={styles.filterGroup}>
          <span className={styles.filterLabel}>Periodo:</span>
          <div className={styles.segmented} role="group" aria-label="Rango de fechas">
            {PERIOD_PRESETS.map((preset) => {
              const labels: Record<PeriodPreset, string> = {
                '7d': 'Últimos 7 días',
                '30d': 'Últimos 30 días',
                '90d': 'Últimos 90 días',
                custom: 'Personalizado',
              };
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={periodPreset === preset}
                  onClick={() => setPeriodPreset(preset)}
                  className={styles.segmentButton}
                >
                  {labels[preset]}
                </button>
              );
            })}
          </div>
        </div>

        {periodPreset === 'custom' && (
          <div className={styles.filterGroup}>
            <label htmlFor="stats-overview-from" className={styles.filterLabel}>
              Desde:
            </label>
            <input
              id="stats-overview-from"
              name="stats-overview-from"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className={styles.controlInput}
            />
            <label htmlFor="stats-overview-to" className={styles.filterLabel}>
              Hasta:
            </label>
            <input
              id="stats-overview-to"
              name="stats-overview-to"
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className={styles.controlInput}
            />
          </div>
        )}
      </section>

      <div className={styles.tabBar}>
        <div className={styles.tablist} role="tablist" aria-label="Pestañas de estadísticas">
          {TAB_META.map(({ id, label }) => (
            <button
              key={id}
              id={`stats-tab-${id}`}
              ref={(el) => {
                tabRefs.current[id] = el;
              }}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              aria-controls={activeTab === id ? `stats-panel-${id}` : undefined}
              tabIndex={activeTab === id ? 0 : -1}
              onClick={() => handleTabChange(id)}
              onKeyDown={(e) => handleTabKeyDown(e, id)}
              className={styles.tab}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        id={`stats-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`stats-tab-${activeTab}`}
        className={styles.sectionStack}
      >
        {errorMessage && (
          <div role="alert" className={styles.errorBanner}>
            <span>{errorMessage}</span>
            <button type="button" onClick={fetchData} className={styles.retryButton}>
              Reintentar ahora
            </button>
          </div>
        )}

        {isLoading && (
          <div className={styles.skeletonStack} role="status">
            <span className="sr-only">Cargando estadísticas…</span>
            <div className={styles.skeletonKpiGrid} aria-hidden="true">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className={styles.skeletonBox} />
              ))}
            </div>
            <div className={styles.skeletonTable} aria-hidden="true" />
          </div>
        )}

        {!isLoading && activeTab === 'overview' && overviewQuery.data && (
          <OverviewTab
            overviewData={overviewQuery.data}
            onSelectGroup={(groupId) => {
              setSelectedGroupId(groupId);
              handleTabChange('groups');
            }}
          />
        )}

        {!isLoading && activeTab === 'groups' && (
          <GroupsTab
            groups={groups}
            effectiveGroupId={effectiveGroupId}
            onSelectGroupId={setSelectedGroupId}
            trendMode={trendMode}
            onTrendModeChange={setTrendMode}
            groupSortBy={groupSortBy}
            groupSortOrder={groupSortOrder}
            onToggleGroupSort={toggleGroupSort}
            ariaSortFor={ariaSortFor}
            groupData={groupQuery.data ?? null}
          />
        )}

        {!isLoading && (activeTab === 'leaderboard' || activeTab === 'games-leaderboard') && (
          <LeaderboardsTab
            mode={activeTab}
            groups={groups}
            leaderboardLevel={leaderboardLevel}
            onLevelChange={setLeaderboardLevel}
            leaderboardGroupId={leaderboardGroupId}
            onGroupIdChange={setLeaderboardGroupId}
            leaderboardData={leaderboardQuery.data ?? null}
            gamesLeaderboardData={gamesLeaderboardQuery.data ?? null}
          />
        )}
      </div>
    </div>
  );
}
