'use client';

import React from 'react';
import { Check } from 'lucide-react';
import type { ListeningConfig } from '@upward-english/shared';
import { ActivityAudioPlayer } from '../../../../../components/activity-audio-player';
import { ActivityMediaBlock } from '../../../../../components/activity-media-block';
import styles from '../actividad.module.css';
import teensStyles from '../actividad-teens.module.css';

export interface ListeningRunnerProps {
  config: ListeningConfig;
  answers: Record<string, unknown>;
  attemptId: string;
  isKids: boolean;
  isFinished: boolean;
  audioPlayCount: number;
  onPlayStart: () => void | Promise<void>;
  onMaxPlaysReached: () => void;
  onAnswerChange: (questionId: string, optionId: string) => void;
}

export function ListeningRunner({
  config,
  answers,
  attemptId,
  isKids,
  isFinished,
  audioPlayCount,
  onPlayStart,
  onMaxPlaysReached,
  onAnswerChange,
}: ListeningRunnerProps) {
  const maxPlays =
    typeof config.maxPlays === 'number' && Number.isInteger(config.maxPlays) && config.maxPlays >= 1
      ? config.maxPlays
      : null;
  const remaining = maxPlays !== null ? Math.max(0, maxPlays - audioPlayCount) : null;
  const answeredCount = config.questions.filter((q) => {
    const val = answers[q.id];
    return typeof val === 'string' && q.options.some((opt) => opt.id === val);
  }).length;

  const badgeText =
    maxPlays === null
      ? isKids
        ? 'Puedes escucharlo las veces que necesites'
        : 'Reproducciones ilimitadas'
      : remaining === 0
        ? 'Ya usaste todas tus reproducciones. Ahora revisa tus respuestas y entrega.'
        : isKids
          ? `Te quedan ${remaining} de ${maxPlays} escuchas`
          : `Reproducciones restantes: ${remaining} / ${maxPlays}`;

  return (
    <div className="space-y-6" data-testid="student-listening-runner">
      {config.instructions && (
        <p className={isKids ? styles.instructions : teensStyles.instructions}>
          {config.instructions}
        </p>
      )}

      <div className="space-y-3">
        {config.media?.imageUrl && (
          <ActivityMediaBlock
            media={{
              imageAssetId: config.media.imageAssetId,
              imageAlt: config.media.imageAlt,
              imageUrl: config.media.imageUrl,
            }}
            isKids={isKids}
            attemptId={attemptId}
          />
        )}

        {config.media?.audioAssetId && (
          <ActivityAudioPlayer
            assetId={config.media.audioAssetId}
            initialUrl={config.media.audioUrl}
            durationSeconds={config.media.audioDurationSeconds}
            isConverted={config.media.audioIsConverted ?? true}
            transcodeFailed={config.media.audioTranscodeFailed ?? false}
            isKids={isKids}
            attemptId={attemptId}
            maxPlays={maxPlays}
            playsUsed={audioPlayCount}
            onPlayStart={onPlayStart}
            onMaxPlaysReached={onMaxPlaysReached}
            label={isKids ? 'Escucha el audio de tu profe' : 'Audio de la actividad'}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p
            data-testid="student-listening-plays-badge"
            role="status"
            aria-live="polite"
            className={
              isKids
                ? 'inline-flex items-center rounded-full border-2 border-[#4a2511] bg-[#fff0b3] px-3.5 py-1.5 text-sm font-extrabold text-[#2b150a]'
                : 'inline-flex items-center rounded-full border border-[#d8c2a8] bg-[#fff9ec] px-3 py-1 text-sm font-semibold text-[#2b150a]'
            }
          >
            {badgeText}
          </p>

          <p
            data-testid="student-listening-progress"
            className={
              isKids
                ? 'text-sm font-extrabold text-[#4a2511] tabular-nums'
                : 'text-sm font-semibold text-[#5e3e2c] tabular-nums'
            }
          >
            Respondidas {answeredCount} de {config.questions.length}
          </p>
        </div>
      </div>

      <div className="space-y-4">
        {config.questions.map((question, qIdx) => {
          const selectedOptionId =
            typeof answers[question.id] === 'string' ? answers[question.id] : '';

          return (
            <fieldset
              key={question.id}
              data-testid="student-listening-question"
              className={
                isKids
                  ? 'rounded-2xl border-2 border-[#4a2511] bg-[#fffdf7] p-4 shadow-[0_3px_0_#4a2511] space-y-3'
                  : 'rounded-2xl border border-[#d8c2a8] bg-white p-4 space-y-3'
              }
            >
              <legend
                className={
                  isKids
                    ? 'rounded-lg bg-[#fffdf7] px-2 text-base font-black text-[#2b150a]'
                    : 'rounded-lg bg-white px-2 text-base font-bold text-[#2b150a]'
                }
                lang="en"
              >
                {qIdx + 1}. {question.prompt}
              </legend>

              {question.media?.imageUrl && (
                <ActivityMediaBlock
                  media={question.media}
                  isKids={isKids}
                  attemptId={attemptId}
                />
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {question.options.map((opt) => {
                  const isSelected = selectedOptionId === opt.id;
                  return (
                    <label
                      key={opt.id}
                      data-testid="student-listening-option"
                      data-selected={isSelected ? 'true' : undefined}
                      className={
                        isSelected
                          ? isKids
                            ? 'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-[#4a2511] bg-[#ffe066] px-4 py-2.5 font-extrabold text-[#2b150a] shadow-[0_2px_0_#4a2511] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1d4ed8]'
                            : 'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-[#a44c22] bg-[#fff0e6] px-4 py-2.5 font-bold text-[#2b150a] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1d4ed8]'
                          : isKids
                            ? 'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-[#d8c2a8] bg-white px-4 py-2.5 font-bold text-[#2b150a] hover:bg-[#fff7e6] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1d4ed8]'
                            : 'flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#d8c2a8] bg-white px-4 py-2.5 font-medium text-[#2b150a] hover:bg-[#fff9ec] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#1d4ed8]'
                      }
                    >
                      <span className="flex items-center gap-2.5">
                        <input
                          type="radio"
                          name={`listening-q-${question.id}`}
                          value={opt.id}
                          checked={isSelected}
                          disabled={isFinished}
                          onChange={() => onAnswerChange(question.id, opt.id)}
                          className="h-5 w-5 shrink-0 accent-[#a44c22]"
                        />
                        <span lang="en">{opt.text}</span>
                      </span>
                      {isSelected && <Check size={18} strokeWidth={2.5} aria-hidden="true" />}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
