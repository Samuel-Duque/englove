type PauseCallback = () => void;

const activePlayers = new Set<PauseCallback>();
let activeTtsStop: PauseCallback | null = null;

/**
 * Coordina la pausa mutua entre `ActivityAudioPlayer` y el TTS de consignas (`ListenButton`, SPEC-22 RF-7).
 */
export function registerActiveAudioPlayer(pauseFn: PauseCallback): () => void {
  activePlayers.add(pauseFn);
  return () => {
    activePlayers.delete(pauseFn);
  };
}

export function notifyAudioPlayerStarting(currentPauseFn: PauseCallback): void {
  for (const pause of activePlayers) {
    if (pause !== currentPauseFn) {
      pause();
    }
  }
  if (activeTtsStop) {
    activeTtsStop();
    activeTtsStop = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignorar si speechSynthesis no está disponible
    }
  }
}

export function registerActiveTts(stopFn: PauseCallback): () => void {
  activeTtsStop = stopFn;
  return () => {
    if (activeTtsStop === stopFn) {
      activeTtsStop = null;
    }
  };
}

export function notifyTtsStarting(): void {
  for (const pause of activePlayers) {
    pause();
  }
}
