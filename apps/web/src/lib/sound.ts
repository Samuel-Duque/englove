/**
 * Motor de audio polifónico para microjuegos usando exclusivamente Web Audio API nativo
 * (SPEC-06 RF-9, SPEC-14 RF-7, Decisiones 107 y 155(b)).
 * Sin archivos externos ni dependencias de terceros. Degrada silenciosamente sin errores
 * si `soundEnabled` es false o el navegador bloquea/carece de AudioContext.
 */

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export type SoundEvent =
  | 'select'
  | 'flip'
  | 'hit'
  | 'combo'
  | 'miss'
  | 'tick'
  | 'timeout'
  | 'complete';

export interface SoundPlayOptions {
  comboStep?: number;
}

interface ToneSpec {
  freq: number;
  endFreq?: number;
  delay?: number;
  duration: number;
  type: OscillatorType;
  peakGain: number;
}

const COMBO_SEMITONE_STEPS = [0, 2, 4, 5, 7, 9, 11, 12] as const;

class SoundManager {
  private audioContext: AudioContext | null = null;
  private masterOutput: AudioNode | null = null;

  private getAudioContext(): { ctx: AudioContext; output: AudioNode } | null {
    if (typeof window === 'undefined') return null;

    if (this.audioContext?.state === 'closed') {
      this.audioContext = null;
      this.masterOutput = null;
    }

    if (!this.audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        try {
          this.audioContext = new AudioCtx();
          this.masterOutput = null;
        } catch {
          this.audioContext = null;
        }
      }
    }

    const ctx = this.audioContext;
    if (!ctx) return null;

    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    if (!this.masterOutput) {
      try {
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(0.32, ctx.currentTime);

        if (typeof ctx.createDynamicsCompressor === 'function') {
          const compressor = ctx.createDynamicsCompressor();
          compressor.threshold.setValueAtTime(-16, ctx.currentTime);
          compressor.knee.setValueAtTime(18, ctx.currentTime);
          compressor.ratio.setValueAtTime(6, ctx.currentTime);
          compressor.attack.setValueAtTime(0.003, ctx.currentTime);
          compressor.release.setValueAtTime(0.15, ctx.currentTime);
          gainNode.connect(compressor);
          compressor.connect(ctx.destination);
        } else {
          gainNode.connect(ctx.destination);
        }
        this.masterOutput = gainNode;
      } catch {
        this.masterOutput = ctx.destination;
      }
    }

    return { ctx, output: this.masterOutput ?? ctx.destination };
  }

  private scheduleTone(
    ctx: AudioContext,
    output: AudioNode,
    baseTime: number,
    spec: ToneSpec,
  ): void {
    const startAt = baseTime + (spec.delay ?? 0);
    const stopAt = startAt + Math.max(0.03, spec.duration);
    const attackEnd = startAt + Math.min(0.015, spec.duration * 0.2);
    const decayEnd = startAt + Math.min(0.06, spec.duration * 0.5);

    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = spec.type;
    osc.frequency.setValueAtTime(spec.freq, startAt);
    if (spec.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, spec.endFreq), stopAt);
    }

    const clampedPeak = Math.min(0.28, Math.max(0.02, spec.peakGain));
    const sustainGain = Math.max(0.001, clampedPeak * 0.55);

    env.gain.setValueAtTime(0.0001, startAt);
    env.gain.linearRampToValueAtTime(clampedPeak, attackEnd);
    env.gain.exponentialRampToValueAtTime(sustainGain, decayEnd);
    env.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc.connect(env);
    env.connect(output);

    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignorar errores de limpieza de nodos ya desconectados
      }
    };

    osc.start(startAt);
    osc.stop(stopAt + 0.01);
  }

  play(
    event: SoundEvent,
    soundEnabled: boolean = true,
    options?: SoundPlayOptions,
  ): void {
    if (!soundEnabled || typeof window === 'undefined') return;

    try {
      const audio = this.getAudioContext();
      if (!audio) return;
      const { ctx, output } = audio;
      const now = ctx.currentTime;

      switch (event) {
        case 'select': {
          this.scheduleTone(ctx, output, now, {
            freq: 440,
            endFreq: 523.25,
            duration: 0.08,
            type: 'sine',
            peakGain: 0.14,
          });
          break;
        }
        case 'flip': {
          this.scheduleTone(ctx, output, now, {
            freq: 392,
            endFreq: 587.33,
            duration: 0.09,
            type: 'triangle',
            peakGain: 0.14,
          });
          this.scheduleTone(ctx, output, now, {
            freq: 783.99,
            delay: 0.03,
            duration: 0.06,
            type: 'sine',
            peakGain: 0.07,
          });
          break;
        }
        case 'hit': {
          this.scheduleTone(ctx, output, now, {
            freq: 523.25,
            duration: 0.16,
            type: 'triangle',
            peakGain: 0.18,
          });
          this.scheduleTone(ctx, output, now, {
            freq: 659.25,
            delay: 0.045,
            duration: 0.2,
            type: 'sine',
            peakGain: 0.18,
          });
          this.scheduleTone(ctx, output, now, {
            freq: 783.99,
            delay: 0.09,
            duration: 0.22,
            type: 'sine',
            peakGain: 0.12,
          });
          break;
        }
        case 'combo': {
          const stepIndex = Math.min(8, Math.max(1, Math.round(options?.comboStep ?? 1))) - 1;
          const semitones = COMBO_SEMITONE_STEPS[stepIndex] ?? 0;
          const multiplier = Math.pow(2, semitones / 12);
          const root = 523.25 * multiplier;
          this.scheduleTone(ctx, output, now, {
            freq: root,
            duration: 0.15,
            type: 'triangle',
            peakGain: 0.16,
          });
          this.scheduleTone(ctx, output, now, {
            freq: root * 1.25,
            delay: 0.04,
            duration: 0.18,
            type: 'sine',
            peakGain: 0.16,
          });
          this.scheduleTone(ctx, output, now, {
            freq: root * 1.5,
            delay: 0.08,
            duration: 0.24,
            type: 'sine',
            peakGain: 0.15,
          });
          break;
        }
        case 'miss': {
          this.scheduleTone(ctx, output, now, {
            freq: 196,
            endFreq: 146.83,
            duration: 0.18,
            type: 'triangle',
            peakGain: 0.16,
          });
          this.scheduleTone(ctx, output, now, {
            freq: 130.81,
            delay: 0.06,
            duration: 0.16,
            type: 'sine',
            peakGain: 0.12,
          });
          break;
        }
        case 'tick': {
          this.scheduleTone(ctx, output, now, {
            freq: 880,
            endFreq: 660,
            duration: 0.045,
            type: 'sine',
            peakGain: 0.1,
          });
          break;
        }
        case 'timeout': {
          this.scheduleTone(ctx, output, now, {
            freq: 329.63,
            duration: 0.14,
            type: 'triangle',
            peakGain: 0.16,
          });
          this.scheduleTone(ctx, output, now, {
            freq: 220,
            delay: 0.12,
            duration: 0.22,
            type: 'triangle',
            peakGain: 0.16,
          });
          break;
        }
        case 'complete': {
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((freq, idx) => {
            this.scheduleTone(ctx, output, now, {
              freq,
              delay: idx * 0.075,
              duration: 0.34,
              type: idx === notes.length - 1 ? 'sine' : 'triangle',
              peakGain: 0.15,
            });
          });
          this.scheduleTone(ctx, output, now, {
            freq: 523.25,
            delay: 0.225,
            duration: 0.34,
            type: 'sine',
            peakGain: 0.1,
          });
          break;
        }
      }
    } catch {
      // Degrada silenciosamente sin lanzar excepciones
    }
  }
}

export const soundManager = new SoundManager();

export function playSound(
  event: SoundEvent,
  soundEnabled: boolean = true,
  options?: SoundPlayOptions,
): void {
  soundManager.play(event, soundEnabled, options);
}
