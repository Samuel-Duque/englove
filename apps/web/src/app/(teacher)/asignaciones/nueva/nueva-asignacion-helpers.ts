import {
  ActivityListResponse,
  ActivityListResponseSchema,
  ActivityStatus,
  ActivitySummary,
  GroupListResponse,
  GroupListResponseSchema,
  GroupView,
} from '@upward-english/shared';
import { apiFetch } from '../../../../lib/api';

export const ASSIGNMENT_FORM_PAGE_LIMIT = 100;
export const ASSIGNMENT_FORM_MAX_PAGES = 50;

export const PUBLISHED_ACTIVITIES_ALL_QUERY_KEY = [
  'teacher',
  'activities',
  'published',
  'all',
] as const;

export const ACTIVE_GROUPS_ALL_QUERY_KEY = [
  'teacher',
  'groups',
  'active',
  'all',
] as const;

interface PaginatedResult<T extends { id: string }> {
  items: T[];
  total: number;
  offset?: number;
  limit?: number;
}

async function fetchAllPaginatedItems<T extends { id: string }>(options: {
  buildPath: (offset: number, limit: number) => string;
  schema: { parse: (val: unknown) => PaginatedResult<T> };
  signal?: AbortSignal;
  pageLimit: number;
  maxPages: number;
  overflowMessage: string;
}): Promise<{ items: T[]; total: number; offset: number; limit: number }> {
  const { buildPath, schema, signal, pageLimit, maxPages, overflowMessage } = options;
  const collected: T[] = [];
  const seenIds = new Set<string>();
  let offset = 0;

  for (let page = 0; page < maxPages; page += 1) {
    const response = await apiFetch(buildPath(offset, pageLimit), { schema, signal });

    let addedCount = 0;
    for (const item of response.items) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        collected.push(item);
        addedCount += 1;
      }
    }

    if (
      response.items.length === 0 ||
      offset + response.items.length >= response.total ||
      (page > 0 && addedCount === 0)
    ) {
      return {
        items: collected,
        total: Math.max(response.total, collected.length),
        offset: 0,
        limit: pageLimit,
      };
    }

    offset += response.items.length;
  }

  throw new Error(overflowMessage);
}

/**
 * Carga todas las páginas de actividades publicadas para el selector de Nueva asignación (SPEC-04 RF-1).
 */
export async function fetchAllPublishedActivities(
  signal?: AbortSignal,
  pageLimit: number = ASSIGNMENT_FORM_PAGE_LIMIT,
  maxPages: number = ASSIGNMENT_FORM_MAX_PAGES,
): Promise<ActivityListResponse> {
  return fetchAllPaginatedItems<ActivitySummary>({
    buildPath: (offset, limit) => {
      const params = new URLSearchParams({
        status: ActivityStatus.published,
        offset: String(offset),
        limit: String(limit),
      });
      return `/api/v1/activities?${params.toString()}`;
    },
    schema: ActivityListResponseSchema,
    signal,
    pageLimit,
    maxPages,
    overflowMessage: 'No se pudieron cargar todas las páginas de actividades publicadas.',
  });
}

/**
 * Carga todas las páginas de grupos activos para el selector multigrupo de Nueva asignación (SPEC-04 RF-1).
 */
export async function fetchAllActiveGroups(
  signal?: AbortSignal,
  pageLimit: number = ASSIGNMENT_FORM_PAGE_LIMIT,
  maxPages: number = ASSIGNMENT_FORM_MAX_PAGES,
): Promise<GroupListResponse> {
  return fetchAllPaginatedItems<GroupView>({
    buildPath: (offset, limit) => {
      const params = new URLSearchParams({
        archived: 'false',
        offset: String(offset),
        limit: String(limit),
      });
      return `/api/v1/groups?${params.toString()}`;
    },
    schema: GroupListResponseSchema,
    signal,
    pageLimit,
    maxPages,
    overflowMessage: 'No se pudieron cargar todas las páginas de grupos activos.',
  });
}
