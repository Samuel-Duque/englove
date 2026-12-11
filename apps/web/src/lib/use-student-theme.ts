'use client';

import { useSyncExternalStore } from 'react';
import { getSharedSession, subscribeSessionEpoch } from './auth-session';
import { USER_SEGMENT_EVENT, USER_SEGMENT_KEY } from './user-segment';

export type StudentTheme = 'kids' | 'teens';

function isStudentTheme(value: unknown): value is StudentTheme {
  return value === 'kids' || value === 'teens';
}

function subscribeStudentTheme(onStoreChange: () => void): () => void {
  const unsubEpoch = subscribeSessionEpoch(onStoreChange);
  if (typeof window === 'undefined') {
    return unsubEpoch;
  }
  const handleSegmentEvent = () => onStoreChange();
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === USER_SEGMENT_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(USER_SEGMENT_EVENT, handleSegmentEvent);
  window.addEventListener('storage', handleStorage);
  return () => {
    unsubEpoch();
    window.removeEventListener(USER_SEGMENT_EVENT, handleSegmentEvent);
    window.removeEventListener('storage', handleStorage);
  };
}

function getStudentThemeSnapshot(): StudentTheme {
  const sessionSegment = getSharedSession()?.student?.ageSegment;
  if (isStudentTheme(sessionSegment)) {
    return sessionSegment;
  }
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(USER_SEGMENT_KEY);
      if (isStudentTheme(stored)) {
        return stored;
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  }
  return 'kids';
}

function getServerStudentThemeSnapshot(): StudentTheme {
  return 'kids';
}

/**
 * Resuelve el tema visual efectivo del portal del alumno:
 * prevalece el `ageSegment` resuelto por `/api/v1/me`, con respaldo visual
 * sincronizado desde la sesión en memoria o `upward_english_segment`.
 */
export function useStudentTheme(
  profileAgeSegment?: StudentTheme | null,
): StudentTheme {
  const fallbackTheme = useSyncExternalStore(
    subscribeStudentTheme,
    getStudentThemeSnapshot,
    getServerStudentThemeSnapshot,
  );
  return isStudentTheme(profileAgeSegment) ? profileAgeSegment : fallbackTheme;
}
