import type {
  ActivityRuntimeProps,
  GameAnswers,
  GamePublicConfig,
} from '@upward-english/shared';

export type FoxMood = 'idle' | 'thinking' | 'happy' | 'celebrating' | 'encouraging';

export interface GameHudState {
  current: number;
  total: number;
  progressLabel: string;
  combo?: number;
  showCombo?: boolean;
  mood: FoxMood;
  microMessage?: string;
}

export interface GameMechanicRuntimeProps
  extends ActivityRuntimeProps<GamePublicConfig, GameAnswers> {
  onHudChange?: (state: GameHudState) => void;
}
