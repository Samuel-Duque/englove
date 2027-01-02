import {
  CONVERTIBLE_GAME_MECHANICS,
  type ConvertibleGameMechanic,
  type GameMechanic,
} from '@upward-english/shared';
import { ApiError } from './api';

const conversionWarningsByActivityId = new Map<string, string[]>();

export function setConversionWarnings(activityId: string, warnings: string[]): void {
  if (!activityId) return;
  if (warnings.length === 0) {
    conversionWarningsByActivityId.delete(activityId);
    return;
  }
  conversionWarningsByActivityId.set(activityId, [...warnings]);
}

export function getConversionWarnings(activityId: string): string[] {
  if (!activityId) return [];
  return conversionWarningsByActivityId.get(activityId) ?? [];
}

export function clearConversionWarnings(activityId: string): void {
  if (!activityId) return;
  conversionWarningsByActivityId.delete(activityId);
}

export function isConvertibleGameMechanic(
  mechanic: GameMechanic | string | null | undefined,
): mechanic is ConvertibleGameMechanic {
  return CONVERTIBLE_GAME_MECHANICS.some((m) => m === mechanic);
}

export function mapGameConversionErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'GAME_CONVERSION_INCOMPATIBLE') {
      return 'Este microjuego no se puede convertir a la mecánica elegida con el contenido actual. Revisa que tenga suficientes pares o textos distintos.';
    }
    if (err.code === 'INVALID_MEDIA_REFERENCE') {
      return 'No pudimos copiar una de las imágenes del microjuego origen. Recarga la actividad e intenta de nuevo.';
    }
    if (err.message) {
      return err.message;
    }
  }
  return 'No se pudo convertir el microjuego. Intenta de nuevo.';
}
