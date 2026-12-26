'use client';

import React from 'react';
import {
  ActivityMediaSupport,
  ExamConfig,
  FillBlankConfig,
} from '@upward-english/shared';
import { ListenButton } from '../../../../../components/listen-button';
import { ActivityMediaBlock } from '../../../../../components/activity-media-block';
import { formatBlankPrompt, formatBlankPromptForSpeech } from '../../../../../lib/blank-prompt';
import { getStringRecord } from './runner-helpers';
import teensStyles from '../actividad-teens.module.css';

interface FillBlankRunnerProps {
  instructions?: string;
  headerMedia?: ActivityMediaSupport | null;
  attemptId?: string | null;
  items: FillBlankConfig['items'];
  answers: Record<string, unknown>;
  isKids: boolean;
  isFinished: boolean;
  onAnswerChange: (itemId: string, value: Record<string, string>) => void;
}

export function FillBlankRunnerSection({
  instructions,
  headerMedia,
  attemptId,
  items,
  answers,
  isKids,
  isFinished,
  onAnswerChange,
}: FillBlankRunnerProps) {
  const lead =
    instructions?.trim() || 'Completa los espacios en blanco con la palabra correcta:';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p
          className={
            isKids ? 'text-xs font-bold uppercase tracking-wider text-amber-800' : teensStyles.sectionLead
          }
        >
          {lead}
        </p>
        {isKids && <ListenButton text={lead} />}
      </div>
      {headerMedia && (
        <ActivityMediaBlock media={headerMedia} isKids={isKids} attemptId={attemptId} />
      )}
      {items.map((item, itemIdx) => (
        <div
          key={item.id}
          data-question=""
          className={
            isKids
              ? 'p-5 rounded-2xl bg-amber-50/50 border border-amber-200/60 space-y-3'
              : teensStyles.questionCard
          }
        >
          <div className={isKids ? 'flex items-center justify-between' : teensStyles.questionMeta}>
            <span className={isKids ? 'text-xs font-extrabold text-amber-800' : undefined}>
              Pregunta {itemIdx + 1}
            </span>
            {isKids && <ListenButton text={formatBlankPromptForSpeech(item.prompt)} />}
          </div>
          {item.media && (
            <ActivityMediaBlock media={item.media} isKids={isKids} attemptId={attemptId} />
          )}
          <p
            lang="en"
            className={
              isKids
                ? 'text-base sm:text-lg font-medium text-amber-950 leading-relaxed'
                : teensStyles.promptText
            }
          >
            {formatBlankPrompt(item.prompt, item.blanks)}
          </p>

          <div
            className={isKids ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2' : teensStyles.blanksGrid}
          >
            {item.blanks.map((blank, blankIdx) => {
              const itemAnswers = getStringRecord(answers[item.id]);
              const rawBlankVal = itemAnswers[blank.id] || answers[blank.id];
              const currentVal = typeof rawBlankVal === 'string' ? rawBlankVal : '';
              const blankInputId = `blank-${item.id}-${blank.id || blankIdx}`;
              const blankLabel = `Espacio ${blankIdx + 1}`;
              return (
                <div
                  key={blank.id || `blank-${blankIdx}`}
                  className={isKids ? 'space-y-1' : teensStyles.fieldGroup}
                >
                  <label
                    htmlFor={blankInputId}
                    className={
                      isKids ? 'text-xs font-bold text-zinc-600 block' : teensStyles.fieldLabel
                    }
                  >
                    Espacio {blankIdx + 1}:
                  </label>
                  {blank.options && blank.options.length > 0 ? (
                    <select
                      id={blankInputId}
                      aria-label={blankLabel}
                      disabled={isFinished}
                      value={currentVal}
                      onChange={(e) => {
                        onAnswerChange(item.id, { ...itemAnswers, [blank.id]: e.target.value });
                      }}
                      className={
                        isKids
                          ? 'w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[48px]'
                          : teensStyles.select
                      }
                    >
                      <option value="">-- Elige una opción --</option>
                      {blank.options.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.text}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={blankInputId}
                      aria-label={blankLabel}
                      type="text"
                      disabled={isFinished}
                      value={currentVal}
                      onChange={(e) => {
                        onAnswerChange(item.id, { ...itemAnswers, [blank.id]: e.target.value });
                      }}
                      placeholder="Escribe tu respuesta…"
                      className={
                        isKids
                          ? 'w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[48px]'
                          : teensStyles.input
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

interface ExamRunnerProps {
  instructions?: string;
  headerMedia?: ActivityMediaSupport | null;
  attemptId?: string | null;
  items: ExamConfig['items'];
  answers: Record<string, unknown>;
  isKids: boolean;
  isFinished: boolean;
  onAnswerChange: (itemId: string, value: Record<string, string>) => void;
}

export function ExamRunnerSection({
  instructions,
  headerMedia,
  attemptId,
  items,
  answers,
  isKids,
  isFinished,
  onAnswerChange,
}: ExamRunnerProps) {
  const lead = instructions?.trim() || 'Examen — Responde cada una de las oraciones:';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <p
          className={
            isKids ? 'text-xs font-bold uppercase tracking-wider text-amber-800' : teensStyles.sectionLead
          }
        >
          {lead}
        </p>
        {isKids && <ListenButton text={lead} />}
      </div>
      {headerMedia && (
        <ActivityMediaBlock media={headerMedia} isKids={isKids} attemptId={attemptId} />
      )}
      {items.map((item, itemIdx) => {
        const itemAnswers = getStringRecord(answers[item.id]);
        return (
          <div
            key={item.id}
            data-question=""
            className={
              isKids
                ? 'p-5 rounded-2xl bg-amber-50/50 border border-amber-200/60 space-y-3'
                : teensStyles.questionCard
            }
          >
            <div className={isKids ? 'flex items-center justify-between' : teensStyles.questionMeta}>
              <span className={isKids ? 'text-xs font-extrabold text-amber-800' : undefined}>
                {isKids ? `Pregunta ${itemIdx + 1}` : `Ítem #${itemIdx + 1} (Peso: ${item.weight})`}
              </span>
              {isKids && <ListenButton text={formatBlankPromptForSpeech(item.prompt)} />}
            </div>
            {item.media && (
              <ActivityMediaBlock media={item.media} isKids={isKids} attemptId={attemptId} />
            )}
            <p
              lang="en"
              className={
                isKids
                  ? 'text-base sm:text-lg font-medium text-amber-950 leading-relaxed'
                  : teensStyles.promptText
              }
            >
              {formatBlankPrompt(item.prompt, item.blanks)}
            </p>
            <div
              className={isKids ? 'grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2' : teensStyles.blanksGrid}
            >
              {item.blanks.map((b, bIdx) => {
                const examInputId = `exam-blank-${item.id}-${b.id || bIdx}`;
                const examLabel = `Espacio ${bIdx + 1} del ítem ${itemIdx + 1}`;
                return (
                  <div
                    key={b.id || `blank-${bIdx}`}
                    className={isKids ? 'space-y-1' : teensStyles.fieldGroup}
                  >
                    <label
                      htmlFor={examInputId}
                      className={
                        isKids ? 'text-xs font-bold text-zinc-600 block' : teensStyles.fieldLabel
                      }
                    >
                      Espacio {bIdx + 1}:
                    </label>
                    {b.options && b.options.length > 0 ? (
                      <select
                        id={examInputId}
                        aria-label={examLabel}
                        disabled={isFinished}
                        value={itemAnswers[b.id] || ''}
                        onChange={(e) => {
                          onAnswerChange(item.id, { ...itemAnswers, [b.id]: e.target.value });
                        }}
                        className={
                          isKids
                            ? 'w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[48px]'
                            : teensStyles.select
                        }
                      >
                        <option value="">-- Elige una opción --</option>
                        {b.options.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.text}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={examInputId}
                        aria-label={examLabel}
                        type="text"
                        disabled={isFinished}
                        value={itemAnswers[b.id] || ''}
                        onChange={(e) => {
                          onAnswerChange(item.id, { ...itemAnswers, [b.id]: e.target.value });
                        }}
                        placeholder="Tu respuesta…"
                        className={
                          isKids
                            ? 'w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-900 focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[48px]'
                            : teensStyles.input
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
