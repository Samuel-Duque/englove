import type { AttemptReviewDetailView, ReviewListItemView } from '@upward-english/shared';

export const BOGOTA_TIME_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'America/Bogota',
});

export const BOGOTA_DATE_TIME_FORMATTER = new Intl.DateTimeFormat('es-CO', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'America/Bogota',
});

const OVERDUE_THRESHOLD_MS = 3 * 24 * 60 * 60 * 1000;

export function formatScore(score: number): string {
  return score.toFixed(1).replace('.', ',');
}

export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds) || seconds < 0) {
    return '00:00';
  }
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBogotaDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return BOGOTA_DATE_TIME_FORMATTER.format(date);
}

export function parseBogotaDateTimeLocalToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const withSeconds = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
  const parsed = new Date(`${withSeconds}-05:00`);
  if (Number.isNaN(parsed.getTime())) {
    const fallback = new Date(trimmed);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
  return parsed.toISOString();
}

export function isPendingOverdue(item: ReviewListItemView): boolean {
  if (item.attempt.status !== 'pending_review') return false;
  const deadline = item.attempt.effectiveDueAt || item.assignment.dueAt;
  if (!deadline) return false;
  const deadlineMs = new Date(deadline).getTime();
  if (Number.isNaN(deadlineMs)) return false;
  return Date.now() - deadlineMs > OVERDUE_THRESHOLD_MS;
}

export function parseScoreValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(trimmed)) return null;
  const normalized = trimmed.replace(',', '.');
  const parsed = Number.parseFloat(normalized);
  if (Number.isNaN(parsed) || parsed < 0 || parsed > 5) return null;
  return Math.round(parsed * 10) / 10;
}

export interface DetailQueryResult {
  detail: AttemptReviewDetailView;
  audioUrl: string | null;
  audioWarning: boolean;
  audioFormat: 'converted' | 'raw' | null;
  audioDurationSeconds: number | null;
  teacherAudioUrl?: string | null;
  teacherAudioWarning?: boolean;
}
