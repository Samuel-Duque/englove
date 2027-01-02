import { AssignmentAvailability, AssignmentView } from '@upward-english/shared';

const BOGOTA_TIME_ZONE = 'America/Bogota';

const bogotaPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BOGOTA_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const bogotaMonthTitleFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: BOGOTA_TIME_ZONE,
  month: 'long',
  year: 'numeric',
});

const bogotaDayShortFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: BOGOTA_TIME_ZONE,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

const bogotaDateTimeShortFormatter = new Intl.DateTimeFormat('es-CO', {
  timeZone: BOGOTA_TIME_ZONE,
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export type CalendarMode = 'month' | 'week';

export interface BogotaDateParts {
  year: number;
  month: number;
  day: number;
}

export interface CalendarCell {
  key: string;
  dateKey: string;
  dayNumber: number;
  inCurrentPeriod: boolean;
  isToday: boolean;
  events: AssignmentView[];
}

export function toBogotaDateKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return bogotaPartsFormatter.format(d);
}

export function parseDateKey(dateKey: string): BogotaDateParts {
  const [y = 2026, m = 1, d = 1] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return { year: y, month: m, day: d };
}

function makeDateKey(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return bogotaPartsFormatter.format(d);
}

function addDaysToDateKey(dateKey: string, days: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const d = new Date(Date.UTC(year, month - 1, day + days, 12, 0, 0));
  return bogotaPartsFormatter.format(d);
}

/**
 * America/Bogota siempre es UTC-5 (sin horario de verano).
 */
export function bogotaStartOfDayIso(dateKey: string): string {
  return `${dateKey}T00:00:00-05:00`;
}

export function bogotaEndOfDayIso(dateKey: string): string {
  return `${dateKey}T23:59:59-05:00`;
}

export function getBogotaDayOfWeekMondayFirst(dateKey: string): number {
  const { year, month, day } = parseDateKey(dateKey);
  const jsDay = new Date(Date.UTC(year, month - 1, day, 12, 0, 0)).getUTCDay();
  return (jsDay + 6) % 7;
}

export function computeCalendarWindow(
  anchorDateKey: string,
  mode: CalendarMode,
): { fromDateKey: string; toDateKey: string; fromIso: string; toIso: string; dateKeys: string[] } {
  if (mode === 'week') {
    const mondayOffset = getBogotaDayOfWeekMondayFirst(anchorDateKey);
    const fromDateKey = addDaysToDateKey(anchorDateKey, -mondayOffset);
    const dateKeys: string[] = [];
    for (let i = 0; i < 7; i++) {
      dateKeys.push(addDaysToDateKey(fromDateKey, i));
    }
    const toDateKey = dateKeys[6] ?? fromDateKey;
    return {
      fromDateKey,
      toDateKey,
      fromIso: bogotaStartOfDayIso(fromDateKey),
      toIso: bogotaEndOfDayIso(toDateKey),
      dateKeys,
    };
  }

  const { year, month } = parseDateKey(anchorDateKey);
  const firstOfMonthKey = makeDateKey(year, month, 1);
  const lastOfMonthKey = makeDateKey(year, month + 1, 0);
  const leadingEmpty = getBogotaDayOfWeekMondayFirst(firstOfMonthKey);
  const trailingDays = 6 - getBogotaDayOfWeekMondayFirst(lastOfMonthKey);

  const fromDateKey = addDaysToDateKey(firstOfMonthKey, -leadingEmpty);
  const toDateKey = addDaysToDateKey(lastOfMonthKey, trailingDays);

  const dateKeys: string[] = [];
  let cursor = fromDateKey;
  while (cursor <= toDateKey && dateKeys.length < 42) {
    dateKeys.push(cursor);
    cursor = addDaysToDateKey(cursor, 1);
  }

  return {
    fromDateKey,
    toDateKey,
    fromIso: bogotaStartOfDayIso(fromDateKey),
    toIso: bogotaEndOfDayIso(toDateKey),
    dateKeys,
  };
}

export function shiftCalendarAnchor(
  anchorDateKey: string,
  mode: CalendarMode,
  direction: -1 | 1,
): string {
  if (mode === 'week') {
    return addDaysToDateKey(anchorDateKey, direction * 7);
  }
  const { year, month } = parseDateKey(anchorDateKey);
  return makeDateKey(year, month + direction, 1);
}

export function formatCalendarHeading(anchorDateKey: string, mode: CalendarMode): string {
  if (mode === 'month') {
    const { year, month } = parseDateKey(anchorDateKey);
    const label = bogotaMonthTitleFormatter.format(new Date(Date.UTC(year, month - 1, 15, 12)));
    return label.charAt(0).toUpperCase() + label.slice(1);
  }
  const { fromDateKey, toDateKey } = computeCalendarWindow(anchorDateKey, 'week');
  const start = parseDateKey(fromDateKey);
  const end = parseDateKey(toDateKey);
  const startLabel = bogotaDayShortFormatter.format(
    new Date(Date.UTC(start.year, start.month - 1, start.day, 12)),
  );
  const endLabel = bogotaDayShortFormatter.format(
    new Date(Date.UTC(end.year, end.month - 1, end.day, 12)),
  );
  return `${startLabel} – ${endLabel}`;
}

export function formatDayHeading(dateKey: string): string {
  const { year, month, day } = parseDateKey(dateKey);
  const raw = bogotaDayShortFormatter.format(new Date(Date.UTC(year, month - 1, day, 12)));
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

export function buildCalendarCells(
  anchorDateKey: string,
  mode: CalendarMode,
  assignments: ReadonlyArray<AssignmentView>,
  todayDateKey: string = toBogotaDateKey(new Date()),
): CalendarCell[] {
  const { dateKeys } = computeCalendarWindow(anchorDateKey, mode);
  const anchorParts = parseDateKey(anchorDateKey);

  return dateKeys.map((dateKey) => {
    const parts = parseDateKey(dateKey);
    const dayEvents = assignments.filter((a) => {
      if (!a.opensAt || !a.dueAt) return false;
      const dueKey = toBogotaDateKey(a.dueAt);
      const openKey = toBogotaDateKey(a.opensAt);
      return dateKey === dueKey || dateKey === openKey;
    });

    return {
      key: dateKey,
      dateKey,
      dayNumber: parts.day,
      inCurrentPeriod:
        mode === 'week' || (parts.year === anchorParts.year && parts.month === anchorParts.month),
      isToday: dateKey === todayDateKey,
      events: dayEvents,
    };
  });
}

export function getBogotaDateInputValue(date: Date): string {
  const dateKey = toBogotaDateKey(date);
  return `${dateKey}T08:00`;
}

export function bogotaLocalInputToIso(value: string): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[1]}T${match[2]}:00-05:00`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export interface CloneBatchPreviewRow {
  sourceId: string;
  activityId: string;
  activityTitle: string;
  newOpensAtIso: string;
  newDueAtIso: string;
  newOpensAtLabel: string;
  newDueAtLabel: string;
  isExpired: boolean;
  hasConflict: boolean;
  isDuplicateInBatch: boolean;
}

export function computeCloneBatchPreview(
  selectedSources: ReadonlyArray<AssignmentView>,
  anchorIso: string | null,
  targetGroupActiveActivityIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
): CloneBatchPreviewRow[] {
  if (!anchorIso || selectedSources.length === 0) return [];
  const anchorMs = new Date(anchorIso).getTime();
  if (!Number.isFinite(anchorMs)) return [];

  const minOpensMs = Math.min(...selectedSources.map((s) => new Date(s.opensAt).getTime()));
  const seenActivities = new Set<string>();

  return selectedSources.map((src) => {
    const srcOpensMs = new Date(src.opensAt).getTime();
    const srcDueMs = new Date(src.dueAt).getTime();
    const durationMs = Math.max(0, srcDueMs - srcOpensMs);
    const offsetMs = srcOpensMs - minOpensMs;
    const newOpens = new Date(anchorMs + offsetMs);
    const newDue = new Date(newOpens.getTime() + durationMs);
    const isDuplicateInBatch = seenActivities.has(src.activity.id);
    seenActivities.add(src.activity.id);

    return {
      sourceId: src.id,
      activityId: src.activity.id,
      activityTitle: src.activity.title,
      newOpensAtIso: newOpens.toISOString(),
      newDueAtIso: newDue.toISOString(),
      newOpensAtLabel: bogotaDateTimeShortFormatter.format(newOpens),
      newDueAtLabel: bogotaDateTimeShortFormatter.format(newDue),
      isExpired: newDue.getTime() <= nowMs,
      hasConflict: targetGroupActiveActivityIds.has(src.activity.id),
      isDuplicateInBatch,
    };
  });
}

export function availabilityLabel(availability: AssignmentAvailability): string {
  switch (availability) {
    case AssignmentAvailability.open:
      return 'Abierta';
    case AssignmentAvailability.scheduled:
      return 'Programada';
    case AssignmentAvailability.closed:
      return 'Cerrada';
    case AssignmentAvailability.cancelled:
      return 'Cancelada';
  }
}
