import { Level, UnitRef } from '@upward-english/shared';

export const UNIT_REF_SELECT = {
  id: true,
  title: true,
  level: true,
  position: true,
  archived_at: true,
} as const;

export interface RawUnitRef {
  id: string;
  title: string;
  level: Level | string;
  position: number;
  archived_at: Date | null;
}

function isLevel(val: unknown): val is Level {
  return (
    val === Level.A1 ||
    val === Level.A2 ||
    val === Level.B1 ||
    val === Level.B2
  );
}

export function toUnitRef(unit: RawUnitRef | null | undefined): UnitRef | null {
  if (!unit || !isLevel(unit.level)) {
    return null;
  }
  return {
    id: unit.id,
    title: unit.title,
    level: unit.level,
    position: unit.position,
    // guardrails-ignore G-C03: timestamp de solo lectura devuelto por el servidor
    archivedAt: unit.archived_at ? unit.archived_at.toISOString() : null,
  };
}
