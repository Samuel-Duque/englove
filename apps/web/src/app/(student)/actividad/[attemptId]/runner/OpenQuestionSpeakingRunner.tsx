'use client';

import React, { useState } from 'react';
import { Check, Mic, Square, Volume2 } from 'lucide-react';
import type { ActivityMediaSupport } from '@upward-english/shared';
import { ListenButton } from '../../../../../components/listen-button';
import { ActivityMediaBlock } from '../../../../../components/activity-media-block';
import { resolveSpeakingExampleAudio } from '../../../../../lib/speaking-example-audio';
import { formatClock } from './runner-helpers';
import styles from '../actividad.module.css';
import teensStyles from '../actividad-teens.module.css';

interface OpenQuestionItem {
  id: string;
  prompt?: string;
  rubric?: string;
  maxLength?: number;
  media?: ActivityMediaSupport;
}

interface OpenQuestionRunnerProps {
  instructions?: string;
  headerMedia?: ActivityMediaSupport | null;
  attemptId?: string | null;
  items: OpenQuestionItem[];
  answers: Record<string, unknown>;
  isKids: boolean;
  isFinished: boolean;
  onAnswerChange: (itemId: string, value: string) => void;
}

export function OpenQuestionRunnerSection({
  instructions,
  headerMedia,
  attemptId,
  items,
  answers,
  isKids,
  isFinished,
  onAnswerChange,
}: OpenQuestionRunnerProps) {
  return (
    <div className="space-y-6">
      {instructions && (
        <div
          className={
            isKids
              ? 'p-4 rounded-2xl bg-amber-100/70 border border-amber-300 text-amber-950'
              : teensStyles.instructionsBox
          }
        >
          <span
            className={
              isKids
                ? 'text-xs font-bold uppercase tracking-wider text-amber-800 block mb-1'
                : teensStyles.instructionsLabel
            }
          >
            Instrucciones generales
          </span>
          <p className={isKids ? 'text-sm font-medium' : teensStyles.instructionsText}>
            {instructions}
          </p>
        </div>
      )}

      {headerMedia && (
        <ActivityMediaBlock media={headerMedia} isKids={isKids} attemptId={attemptId} />
      )}

      {items.map((item, idx) => {
        const isSingleItem = items.length === 1;
        const rawItemAns = answers[item.id];
        const rawTextAns = answers['text'];
        const itemAnswer =
          (typeof rawItemAns === 'string' ? rawItemAns : undefined) ??
          (isSingleItem && typeof rawTextAns === 'string' ? rawTextAns : '') ??
          '';
        const maxLen = item.maxLength || 2000;

        return (
          <div
            key={item.id}
            data-question=""
            className={
              isKids
                ? 'space-y-3 p-5 rounded-2xl bg-white border border-amber-200 shadow-xs'
                : teensStyles.questionCard
            }
          >
            <div
              data-prompt=""
              className={
                isKids
                  ? 'p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3'
                  : 'flex flex-col gap-2'
              }
            >
              <div>
                <h2
                  className={
                    isKids
                      ? 'text-xs font-bold uppercase tracking-wider text-amber-800 mb-1'
                      : teensStyles.questionMeta
                  }
                >
                  {!isSingleItem ? `Pregunta ${idx + 1}` : 'Pregunta abierta'}
                </h2>
                <p
                  lang={item.prompt ? 'en' : undefined}
                  className={
                    isKids ? 'text-base font-semibold leading-relaxed' : teensStyles.promptText
                  }
                >
                  {item.prompt || 'Escribe tu respuesta a continuación en inglés:'}
                </p>
              </div>
              {isKids && (
                <ListenButton text={item.prompt || 'Escribe tu respuesta a continuación en inglés:'} />
              )}
            </div>

            {item.media && (
              <ActivityMediaBlock media={item.media} isKids={isKids} attemptId={attemptId} />
            )}

            {item.rubric?.trim() && (
              <div
                data-rubric=""
                className={
                  isKids
                    ? 'p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950 text-sm space-y-1'
                    : teensStyles.instructionsBox
                }
              >
                <span
                  className={
                    isKids
                      ? 'text-xs font-bold uppercase tracking-wider text-amber-800 block'
                      : teensStyles.instructionsLabel
                  }
                >
                  Criterios de evaluación
                </span>
                <p className={isKids ? 'text-sm leading-relaxed' : teensStyles.instructionsText}>
                  {item.rubric}
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <textarea
                id={`open-question-answer-${item.id}`}
                aria-label={`Tu respuesta en inglés para pregunta ${idx + 1}`}
                disabled={isFinished}
                rows={isKids ? 5 : !isSingleItem ? 4 : 6}
                maxLength={maxLen}
                value={itemAnswer}
                onChange={(e) => {
                  const val = e.target.value;
                  onAnswerChange(item.id, val);
                  if (isSingleItem) {
                    onAnswerChange('text', val);
                  }
                }}
                placeholder="Escribe aquí tu respuesta detallada…"
                className={
                  isKids
                    ? 'w-full rounded-2xl border border-amber-300 p-4 text-sm text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500 leading-relaxed'
                    : teensStyles.textarea
                }
              />
              <div
                className={
                  isKids
                    ? 'flex justify-end text-[11px] font-semibold text-zinc-400'
                    : teensStyles.counter
                }
              >
                <span>
                  {itemAnswer.length} / {maxLen} caracteres
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface SpeakingRunnerProps {
  prompt: string;
  rubric?: string;
  exampleUrl?: string;
  headerMedia?: ActivityMediaSupport | null;
  attemptId?: string | null;
  isKids: boolean;
  isFinished: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  minRecordingSeconds: number;
  maxRecordingSeconds: number;
  recordedAudioBlob: Blob | null;
  audioPreview: string | null;
  isUploadingAudio: boolean;
  isSubmitting: boolean;
  isOnline: boolean;
  uploadError: string | null;
  uploadProgress: string | null;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onRetryUpload: () => void;
}

export function SpeakingRunnerSection({
  prompt,
  rubric,
  exampleUrl,
  headerMedia,
  attemptId,
  isKids,
  isFinished,
  isRecording,
  recordingSeconds,
  minRecordingSeconds,
  maxRecordingSeconds,
  recordedAudioBlob,
  audioPreview,
  isUploadingAudio,
  isSubmitting,
  isOnline,
  uploadError,
  uploadProgress,
  onStartRecording,
  onStopRecording,
  onRetryUpload,
}: SpeakingRunnerProps) {
  const hasManagedAudio = Boolean(headerMedia?.audioAssetId);
  const exampleAudio = hasManagedAudio
    ? null
    : resolveSpeakingExampleAudio(
        exampleUrl,
        typeof window === 'undefined' ? undefined : window.location.origin,
      );
  const [failedExampleHref, setFailedExampleHref] = useState<string | null>(null);
  const exampleAudioError = exampleAudio?.href === failedExampleHref;

  return (
    <div className="space-y-6">
      <div
        data-question=""
        data-speaking-prompt=""
        data-testid="speaking-prompt"
        className={
          isKids
            ? 'p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 space-y-2'
            : teensStyles.questionCard
        }
      >
        <div>
          <h2
            className={
              isKids
                ? 'text-xs font-bold uppercase tracking-wider text-amber-800'
                : teensStyles.questionMeta
            }
          >
            {isKids ? 'Lee en voz alta' : 'Speaking · Lee en voz alta'}
          </h2>
          <p
            lang="en"
            className={isKids ? 'text-lg font-bold' : teensStyles.promptText}
          >
            {prompt}
          </p>
        </div>
        {isKids && <ListenButton text={prompt} />}
      </div>

      {rubric?.trim() && (
        <div
          data-rubric=""
          className={
            isKids
              ? 'p-4 rounded-2xl bg-amber-100/60 border border-amber-300 text-amber-950 text-sm space-y-1'
              : teensStyles.instructionsBox
          }
        >
          <span
            className={
              isKids
                ? 'text-xs font-bold uppercase tracking-wider text-amber-800 block'
                : teensStyles.instructionsLabel
            }
          >
            Criterios de evaluación
          </span>
          <p className={isKids ? 'text-sm leading-relaxed' : teensStyles.instructionsText}>
            {rubric}
          </p>
        </div>
      )}

      {headerMedia && (
        <ActivityMediaBlock media={headerMedia} isKids={isKids} attemptId={attemptId} />
      )}

      {exampleAudio && (
        <div
          data-speaking-example=""
          data-testid="speaking-example"
          className={isKids ? styles.exampleBox : teensStyles.exampleBox}
        >
          <div className={isKids ? styles.exampleHeader : teensStyles.exampleHeader}>
            <Volume2 size={18} aria-hidden="true" />
            <span>{isKids ? 'Escuchar ejemplo de tu profesora' : 'Audio de ejemplo'}</span>
          </div>
          {exampleAudio.canEmbed && !exampleAudioError ? (
            <audio
              key={exampleAudio.href}
              controls
              preload="metadata"
              src={exampleAudio.href}
              aria-label="Escuchar ejemplo de tu profesora"
              className={isKids ? styles.exampleAudio : teensStyles.exampleAudio}
              onError={() => setFailedExampleHref(exampleAudio.href)}
            />
          ) : (
            <div className={isKids ? styles.exampleError : teensStyles.exampleError}>
              {exampleAudioError && (
                <p role="status">No pudimos reproducir el audio aquí. Aún puedes grabar tu respuesta.</p>
              )}
              <a
                href={exampleAudio.href}
                target="_blank"
                rel="noopener noreferrer"
                className={isKids ? styles.exampleLink : teensStyles.exampleLink}
              >
                Abrir audio de ejemplo
              </a>
            </div>
          )}
        </div>
      )}

      {!isFinished && (
        <div className={isKids ? styles.recorder : teensStyles.recorder}>
          <div
            className={
              isKids ? 'flex justify-center items-center gap-3' : teensStyles.recorderMeta
            }
          >
            <span
              className={
                isKids
                  ? `inline-block h-4 w-4 rounded-full ${isRecording ? 'bg-rose-500 animate-pulse' : 'bg-zinc-300'}`
                  : `${teensStyles.recordDot} ${isRecording ? teensStyles.recordDotActive : ''}`
              }
              aria-hidden="true"
            />
            {!isKids && (
              <div
                className={teensStyles.waveBars}
                data-recording={isRecording ? 'true' : 'false'}
                aria-hidden="true"
              >
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
                <span />
              </div>
            )}
            <span className={isKids ? styles.clock : teensStyles.clock}>
              {formatClock(recordingSeconds)} / {formatClock(maxRecordingSeconds)}
            </span>
          </div>
          <p className={isKids ? 'text-sm' : teensStyles.recorderHint}>
            Graba al menos {minRecordingSeconds} segundos.
          </p>

          <div className="flex justify-center gap-3 w-full">
            {!isRecording ? (
              <button
                type="button"
                onClick={onStartRecording}
                disabled={isUploadingAudio || isSubmitting}
                data-record=""
                className={
                  isKids
                    ? 'rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold px-6 py-3 text-sm shadow-md flex items-center justify-center min-h-[48px] min-w-[48px] gap-2 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2 cursor-pointer disabled:opacity-50'
                    : teensStyles.recordBtn
                }
              >
                <Mic size={20} aria-hidden="true" />
                <span>{recordedAudioBlob ? 'Volver a grabar' : 'Grabar audio'}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopRecording}
                data-record="stop"
                className={
                  isKids
                    ? 'rounded-2xl bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold px-6 py-3 text-sm shadow-md flex items-center justify-center min-h-[48px] min-w-[48px] gap-2 focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2 cursor-pointer'
                    : teensStyles.stopBtn
                }
              >
                <Square size={18} aria-hidden="true" />
                <span>Detener grabación</span>
              </button>
            )}
          </div>

          {recordedAudioBlob && !isRecording && (
            <div
              className={
                isKids ? 'pt-2 flex flex-col items-center gap-1' : teensStyles.previewBox
              }
            >
              {recordingSeconds >= minRecordingSeconds && (
                <div
                  className={
                    isKids
                      ? 'inline-flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-300 px-3 py-1.5 text-xs font-bold text-emerald-900'
                      : teensStyles.readyPill
                  }
                >
                  <Check size={16} aria-hidden="true" />
                  <span>Grabación lista para enviar ({recordingSeconds} s)</span>
                </div>
              )}
              {audioPreview && (
                <audio
                  className={isKids ? styles.preview : teensStyles.preview}
                  controls
                  src={audioPreview}
                  aria-label="Escuchar tu grabación"
                />
              )}
            </div>
          )}

          {uploadError && (
            <div
              className={
                isKids
                  ? 'p-3 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-2 text-center max-w-sm mx-auto'
                  : teensStyles.uploadAlert
              }
            >
              <p className="font-bold" role="alert">
                {uploadError}
              </p>
              <button
                type="button"
                onClick={onRetryUpload}
                disabled={
                  isUploadingAudio ||
                  !isOnline ||
                  !recordedAudioBlob ||
                  recordingSeconds < minRecordingSeconds
                }
                data-retry=""
                className={
                  isKids
                    ? 'rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold px-4 py-2 min-h-[48px] min-w-[48px] shadow-xs transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 focus-visible:outline-offset-2 cursor-pointer'
                    : teensStyles.primary
                }
              >
                {isUploadingAudio ? 'Reintentando…' : 'Reintentar envío'}
              </button>
            </div>
          )}

          {uploadProgress && (
            <p
              role="status"
              className={
                isKids ? 'text-sm font-semibold text-amber-900' : teensStyles.uploadStatus
              }
            >
              {uploadProgress}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
