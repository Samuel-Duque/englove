import {
  slugifyGradebookFilename,
  type GradebookExportFormat,
  type GradebookSortColumns,
} from '@upward-english/shared';
import { ApiError, getApiBaseUrl, requestSharedRefresh } from './api';
import { isLogoutPending } from './auth-session';

export interface GradebookExportParams {
  from?: string;
  to?: string;
  all?: boolean;
  includeCancelled?: boolean;
  includeFormerMembers?: boolean;
  sortColumns?: GradebookSortColumns;
  unitId?: string;
  format: GradebookExportFormat;
}

export function mapGradebookErrorMessage(code: string, fallback?: string): string {
  switch (code) {
    case 'GRADEBOOK_EXPORT_LIMIT_EXCEEDED':
      return 'Hay demasiadas tareas o alumnos en este rango para exportar en un solo archivo. Acota las fechas e intenta de nuevo.';
    case 'GROUP_NOT_FOUND':
      return 'No encontramos este grupo.';
    case 'VALIDATION_ERROR':
      return 'Revisa las fechas seleccionadas antes de continuar.';
    case 'RATE_LIMITED':
    case 'RATE_LIMIT_EXCEEDED':
      return 'Has realizado varias descargas seguidas. Espera un momento e intenta de nuevo.';
    default:
      return fallback || 'No pudimos completar la solicitud de la sábana de calificaciones.';
  }
}

export function buildGradebookQueryString(params: {
  from?: string;
  to?: string;
  all?: boolean;
  includeCancelled?: boolean;
  includeFormerMembers?: boolean;
  sortColumns?: GradebookSortColumns;
  columnOffset?: number;
  columnLimit?: number;
  unitId?: string;
  format?: GradebookExportFormat;
}): string {
  const qs = new URLSearchParams();
  if (params.all) {
    qs.set('all', 'true');
  } else {
    if (params.from) qs.set('from', params.from);
    if (params.to) qs.set('to', params.to);
  }
  if (params.includeCancelled) qs.set('includeCancelled', 'true');
  if (params.includeFormerMembers) qs.set('includeFormerMembers', 'true');
  if (params.sortColumns) qs.set('sortColumns', params.sortColumns);
  if (params.columnOffset !== undefined) qs.set('columnOffset', String(params.columnOffset));
  if (params.columnLimit !== undefined) qs.set('columnLimit', String(params.columnLimit));
  if (params.unitId && params.unitId !== 'all') qs.set('unitId', params.unitId);
  if (params.format) qs.set('format', params.format);
  return qs.toString();
}

function extractFilenameFromDisposition(
  headerValue: string | null,
  groupName: string,
): string {
  if (headerValue) {
    const quotedMatch = /filename="([^"]+)"/i.exec(headerValue);
    if (quotedMatch?.[1]) {
      return quotedMatch[1];
    }
    const plainMatch = /filename=([^;\s]+)/i.exec(headerValue);
    if (plainMatch?.[1]) {
      return plainMatch[1];
    }
  }
  return `calificaciones-${slugifyGradebookFilename(groupName)}.csv`;
}

/**
 * Descarga la sábana de calificaciones generada en el servidor con sesión docente y
 * encabezados anti-caché (SPEC-17 RF-5 / RF-8).
 */
export async function downloadGradebookCsv(
  groupId: string,
  groupName: string,
  params: GradebookExportParams,
  isRetry = false,
): Promise<string> {
  if (isLogoutPending()) {
    throw new ApiError(
      401,
      'LOGOUT_PENDING',
      'No se pudo confirmar el cierre de sesión. Reintenta cuando haya conexión.',
    );
  }

  const queryString = buildGradebookQueryString(params);
  const path = `/api/v1/stats/groups/${encodeURIComponent(groupId)}/gradebook/export${queryString ? `?${queryString}` : ''}`;
  const url = `${getApiBaseUrl()}${path}`;

  const response = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'text/csv, application/json',
    },
  });

  if (response.status === 401 && !isRetry && typeof window !== 'undefined' && !isLogoutPending()) {
    const refreshed = await requestSharedRefresh();
    if (refreshed) {
      return downloadGradebookCsv(groupId, groupName, params, true);
    }
  }

  if (!response.ok) {
    let errorCode = 'ERROR';
    let errorMessage = `Error ${response.status}: ${response.statusText}`;
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        const data: unknown = await response.json();
        if (typeof data === 'object' && data !== null) {
          const code = Reflect.get(data, 'code');
          if (typeof code === 'string') errorCode = code;
          const message = Reflect.get(data, 'message');
          if (Array.isArray(message)) {
            errorMessage = message.filter((m): m is string => typeof m === 'string').join(', ');
          } else if (typeof message === 'string') {
            errorMessage = message;
          }
        }
      } catch {
        // Ignora cuerpo JSON malformado y conserva el código por defecto
      }
    }
    throw new ApiError(
      response.status,
      errorCode,
      mapGradebookErrorMessage(errorCode, errorMessage),
    );
  }

  const blob = await response.blob();
  const filename = extractFilenameFromDisposition(
    response.headers.get('content-disposition'),
    groupName,
  );

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return filename;
}
