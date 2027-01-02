import { Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ObservabilityService } from '../common/observability/observability.service';
import { TenantContext } from '../common/tenant/tenant.context';

export type AudioTranscodeKind = 'media_asset' | 'review_audio_asset' | 'activity_audio_asset';

export interface AudioTranscodeJob {
  kind: AudioTranscodeKind;
  assetId: string;
}

export interface AudioTranscodeRetryState {
  transcode_attempts: number;
  transcode_failed_at: Date | null;
}

export interface AudioTranscodeHandler {
  transcode: (assetId: string) => Promise<void>;
  readRetryState: (assetId: string) => Promise<AudioTranscodeRetryState | null>;
}

export interface SerialAudioQueueMetrics {
  queuedCount: number;
  isProcessing: boolean;
  activeProbes: number;
  maxConcurrentProbes: number;
  totalTranscodeFailures: number;
  consecutiveTranscodeFailures: number;
  activeFfmpegJobs: number;
  peakConcurrentJobs: number;
}

/**
 * Coordinador único serial de transcodificación ffmpeg (concurrencia = 1)
 * y semáforo compartido de ffprobe (máx. 2) para Render Free 512 MB.
 * Compartido entre MediaAsset (speaking) y ReviewAudioAsset (nota de voz docente, SPEC-19 RF-3, decisión 162).
 */
@Injectable()
export class SerialAudioTranscodeQueue implements OnModuleDestroy {
  private readonly logger = new Logger(SerialAudioTranscodeQueue.name);
  private readonly handlers = new Map<AudioTranscodeKind, AudioTranscodeHandler>();
  private readonly queue: AudioTranscodeJob[] = [];
  private isProcessing = false;
  private isShuttingDown = false;
  private activeProbes = 0;
  private readonly maxConcurrentProbes = 2;
  private readonly probeWaitQueue: Array<() => void> = [];
  private readonly retryTimers = new Set<ReturnType<typeof setTimeout>>();
  private totalTranscodeFailures = 0;
  private consecutiveTranscodeFailures = 0;
  private activeFfmpegJobs = 0;
  private peakConcurrentJobs = 0;

  constructor(@Optional() private readonly observability?: ObservabilityService) {
    this.observability?.registerMediaMetricsProvider(() => this.getMetrics());
  }

  onModuleDestroy(): void {
    this.isShuttingDown = true;
    for (const timer of this.retryTimers) {
      clearTimeout(timer);
    }
    this.retryTimers.clear();
  }

  registerHandler(kind: AudioTranscodeKind, handler: AudioTranscodeHandler): void {
    this.handlers.set(kind, handler);
  }

  enqueue(kind: AudioTranscodeKind, assetId: string): void {
    const exists = this.queue.some((job) => job.kind === kind && job.assetId === assetId);
    if (!exists) {
      this.queue.push({ kind, assetId });
    }
    void this.processQueue();
  }

  getMetrics(): SerialAudioQueueMetrics {
    return {
      queuedCount: this.queue.length,
      isProcessing: this.isProcessing,
      activeProbes: this.activeProbes,
      maxConcurrentProbes: this.maxConcurrentProbes,
      totalTranscodeFailures: this.totalTranscodeFailures,
      consecutiveTranscodeFailures: this.consecutiveTranscodeFailures,
      activeFfmpegJobs: this.activeFfmpegJobs,
      peakConcurrentJobs: this.peakConcurrentJobs,
    };
  }

  getQueuedJobsSnapshot(): ReadonlyArray<AudioTranscodeJob> {
    return [...this.queue];
  }

  async runWithProbeSlot<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquireProbeSlot();
    try {
      return await fn();
    } finally {
      this.releaseProbeSlot();
    }
  }

  private async acquireProbeSlot(): Promise<void> {
    if (this.activeProbes < this.maxConcurrentProbes) {
      this.activeProbes += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.probeWaitQueue.push(() => {
        this.activeProbes += 1;
        resolve();
      });
    });
  }

  private releaseProbeSlot(): void {
    this.activeProbes = Math.max(0, this.activeProbes - 1);
    const next = this.probeWaitQueue.shift();
    if (next) next();
  }

  async processQueue(): Promise<void> {
    if (this.isProcessing || this.isShuttingDown) return;
    this.isProcessing = true;

    try {
      while (this.queue.length > 0 && !this.isShuttingDown) {
        const job = this.queue.shift();
        if (!job) continue;

        const handler = this.handlers.get(job.kind);
        if (!handler) {
          this.logger.warn(`No hay manejador registrado para tipo de audio ${job.kind}`);
          continue;
        }

        this.activeFfmpegJobs += 1;
        if (this.activeFfmpegJobs > this.peakConcurrentJobs) {
          this.peakConcurrentJobs = this.activeFfmpegJobs;
        }

        try {
          // guardrails-ignore G-A06: procesamiento serial de transcodificación en background worker sin contexto HTTP
          await TenantContext.runBypass(() => handler.transcode(job.assetId));
          this.consecutiveTranscodeFailures = 0;
          this.observability?.resetAlertCounter('media', 'transcode_consecutive_failures');
        } catch {
          this.totalTranscodeFailures += 1;
          this.consecutiveTranscodeFailures += 1;
          this.logger.error(`Error transcodificando ${job.kind} assetId=${job.assetId}`);
          this.observability?.captureOperationalAlert(
            'media',
            'transcode_consecutive_failures',
            {
              assetKind: job.kind,
              assetId: job.assetId,
              totalTranscodeFailures: this.totalTranscodeFailures,
            },
            3,
          );
          try {
            // guardrails-ignore G-A06: reintento del worker serial con ID interno, fuera del contexto HTTP
            const current = await TenantContext.runBypass(() => handler.readRetryState(job.assetId));
            if (
              current &&
              current.transcode_attempts < 3 &&
              !current.transcode_failed_at &&
              !this.isShuttingDown
            ) {
              const backoffMs = current.transcode_attempts <= 1 ? 2_000 : 5_000;
              await this.waitForRetryBackoff(backoffMs);
              if (!this.isShuttingDown) {
                this.queue.push(job);
              }
            }
          } catch {
            this.logger.error(
              `No se pudo comprobar el reintento de transcodificación de ${job.kind} assetId=${job.assetId}`,
            );
          }
        } finally {
          this.activeFfmpegJobs = Math.max(0, this.activeFfmpegJobs - 1);
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }

  private waitForRetryBackoff(delayMs: number): Promise<void> {
    if (delayMs <= 0 || this.isShuttingDown) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.retryTimers.delete(timer);
        resolve();
      }, delayMs);
      this.retryTimers.add(timer);
    });
  }
}
