import React from 'react';
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityStatus,
  ActivityType,
  Level,
  type ActivitySummary,
  type GroupView,
} from '@upward-english/shared';

let currentSearchParams = new URLSearchParams();

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => currentSearchParams,
}));

import { NuevaAsignacionClient } from '../src/app/(teacher)/asignaciones/nueva/nueva-asignacion-client';

function makeActivity(index: number, overrides?: Partial<ActivitySummary>): ActivitySummary {
  return {
    id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    title: `Activity ${String(index).padStart(3, '0')}`,
    type: ActivityType.fill_blank,
    level: Level.A1,
    mechanic: null,
    status: ActivityStatus.published,
    version: 1,
    parentId: null,
    unit: null,
    skillTags: [],
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeGroup(index: number, overrides?: Partial<GroupView>): GroupView {
  return {
    id: `20000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    name: `Group ${String(index).padStart(3, '0')}`,
    archivedAt: null,
    activeStudentCount: 5,
    ...overrides,
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function createTestClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
      },
    },
  });
}

describe('S11-04: paginación completa de actividades publicadas y grupos activos en Nueva asignación', () => {
  afterEach(() => {
    currentSearchParams = new URLSearchParams();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('carga todas las páginas de actividades publicadas y grupos activos más allá de 100 y excluye microjuegos', async () => {
    const activitiesDataset: ActivitySummary[] = Array.from({ length: 105 }, (_, i) => {
      const idx = i + 1;
      if (idx === 104) {
        return makeActivity(idx, {
          title: 'Excluded Microgame 104',
          type: ActivityType.game,
        });
      }
      if (idx === 105) {
        return makeActivity(idx, {
          title: 'Target Fill Blank 105',
          type: ActivityType.fill_blank,
        });
      }
      return makeActivity(idx);
    });

    const groupsDataset: GroupView[] = Array.from({ length: 105 }, (_, i) => {
      const idx = i + 1;
      return makeGroup(idx, idx === 105 ? { name: 'Target Group 105' } : undefined);
    });

    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        requestedUrls.push(`${url.pathname}${url.search}`);
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');

        if (url.pathname === '/api/v1/activities') {
          return makeJsonResponse({
            items: activitiesDataset.slice(offset, offset + limit),
            total: activitiesDataset.length,
            offset,
            limit,
          });
        }
        if (url.pathname === '/api/v1/groups') {
          return makeJsonResponse({
            items: groupsDataset.slice(offset, offset + limit),
            total: groupsDataset.length,
            offset,
            limit,
          });
        }
        return makeJsonResponse({ message: 'Not found' }, 404);
      }),
    );

    const client = createTestClient();
    renderToString(
      <QueryClientProvider client={client}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );

    const queries = client.getQueryCache().findAll();
    expect(queries.length).toBeGreaterThanOrEqual(2);
    for (const query of queries) {
      if (!query.queryKey.includes('assignment-shortcut')) {
        await query.fetch();
      }
    }

    const html = renderToString(
      <QueryClientProvider client={client}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );

    expect(html).toContain('Target Fill Blank 105');
    expect(html).toContain('Target Group 105');
    expect(html).not.toContain('Excluded Microgame 104');
    expect(html).toMatch(/104(?:<!-- -->)? disponible/);
    expect(requestedUrls.some((u) => u.includes('/api/v1/activities') && u.includes('offset=100'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('/api/v1/groups') && u.includes('offset=100'))).toBe(true);
  });

  it('no colisiona con la clave de caché de página única [teacher, groups, active] ni rompe el atajo ?activityId=', async () => {
    const groupsDataset = Array.from({ length: 105 }, (_, i) =>
      makeGroup(i + 1, i + 1 === 105 ? { name: 'Target Group 105' } : undefined),
    );
    const activitiesDataset = Array.from({ length: 105 }, (_, i) =>
      makeActivity(i + 1, i + 1 === 105 ? { title: 'Shortcut Page 2 Activity' } : undefined),
    );

    currentSearchParams = new URLSearchParams(
      `activityId=${activitiesDataset[104]!.id}`,
    );

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const offset = Number(url.searchParams.get('offset') ?? '0');
        const limit = Number(url.searchParams.get('limit') ?? '20');

        if (url.pathname === '/api/v1/activities') {
          return makeJsonResponse({
            items: activitiesDataset.slice(offset, offset + limit),
            total: activitiesDataset.length,
            offset,
            limit,
          });
        }
        if (url.pathname === '/api/v1/groups') {
          return makeJsonResponse({
            items: groupsDataset.slice(offset, offset + limit),
            total: groupsDataset.length,
            offset,
            limit,
          });
        }
        return makeJsonResponse({ message: 'Unexpected call' }, 404);
      }),
    );

    const client = createTestClient();
    // Simula otra pantalla (/alumnos o /revision) que dejó solo 100 grupos bajo ['teacher', 'groups', 'active']
    client.setQueryData(['teacher', 'groups', 'active'], {
      items: groupsDataset.slice(0, 100),
      total: 105,
      offset: 0,
      limit: 100,
    });

    renderToString(
      <QueryClientProvider client={client}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );

    const activeQueries = client
      .getQueryCache()
      .findAll()
      .filter(
        (q) =>
          JSON.stringify(q.queryKey) !== JSON.stringify(['teacher', 'groups', 'active']) &&
          !q.queryKey.includes('assignment-shortcut'),
      );

    for (const query of activeQueries) {
      await query.fetch();
    }

    const html = renderToString(
      <QueryClientProvider client={client}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );

    expect(html).toContain('Target Group 105');
    expect(html).toContain('Shortcut Page 2 Activity');
    // El atajo preselecciona la actividad de la página 2 sin quedar marcado como no disponible
    expect(html).not.toContain('La actividad del enlace no está disponible para asignar.');
    expect(html).toMatch(
      /data-selected="true"[^>]*><input[^>]*checked=""[^>]*value="10000000-0000-4000-8000-000000000105"|data-selected="true"[^>]*><input[^>]*value="10000000-0000-4000-8000-000000000105"[^>]*checked=""/,
    );
    expect(html).toContain('<dt>Actividad</dt><dd><span lang="en">Shortcut Page 2 Activity</span>');
  });

  it('falla explícitamente si la página 2 devuelve error 500 y corta sin bucle si un mock repite la página 1', async () => {
    const page1Activities = Array.from({ length: 100 }, (_, i) => makeActivity(i + 1));
    const page1Groups = Array.from({ length: 100 }, (_, i) => makeGroup(i + 1));

    // Caso 1: fallo en página 2 de actividades
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(typeof input === 'string' ? input : input.toString());
        const offset = Number(url.searchParams.get('offset') ?? '0');
        if (url.pathname === '/api/v1/activities') {
          if (offset === 0) {
            return makeJsonResponse({ items: page1Activities, total: 105, offset: 0, limit: 100 });
          }
          return makeJsonResponse(
            { statusCode: 500, code: 'INTERNAL_ERROR', message: 'Fallo en página 2 de actividades' },
            500,
          );
        }
        return makeJsonResponse({ items: page1Groups, total: 100, offset: 0, limit: 100 });
      }),
    );

    const clientFail = createTestClient();
    renderToString(
      <QueryClientProvider client={clientFail}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );
    const activitiesQueryFail = clientFail
      .getQueryCache()
      .findAll()
      .find((q) => String(q.queryKey[1]) === 'activities')!;

    await expect(activitiesQueryFail.fetch()).rejects.toThrow('Fallo en página 2 de actividades');

    // Caso 2: mock estático que devuelve los mismos ítems ignorando offset (compatibilidad S05-04)
    let callCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        callCount += 1;
        const url = new URL(typeof input === 'string' ? input : input.toString());
        if (url.pathname === '/api/v1/activities') {
          return makeJsonResponse({ items: page1Activities, total: 101, offset: 0, limit: 100 });
        }
        return makeJsonResponse({ items: page1Groups, total: 101, offset: 0, limit: 100 });
      }),
    );

    const clientStatic = createTestClient();
    renderToString(
      <QueryClientProvider client={clientStatic}>
        <NuevaAsignacionClient />
      </QueryClientProvider>,
    );
    for (const query of clientStatic.getQueryCache().findAll()) {
      if (!query.queryKey.includes('assignment-shortcut')) {
        await query.fetch();
      }
    }
    expect(callCount).toBeLessThanOrEqual(4);
  });
});
