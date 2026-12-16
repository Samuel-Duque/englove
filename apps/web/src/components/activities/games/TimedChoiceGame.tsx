'use client';

import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import {
  TimedChoiceSettingsSchema,
  TimedChoiceSolutionSchema,
} from '@upward-english/shared';
import { soundManager } from '../../../lib/sound';
import { GameItemVisual } from './GameItemVisual';
import type { FoxMood, GameMechanicRuntimeProps } from './game-hud-types';
import kidsStyles from './kids-game.module.css';
import teensStyles from './teens-game.module.css';

export function TimedChoiceGame({
  config,
  theme = 'kids',
  soundEnabled = true,
  previewMode = false,
  onEvent,
  onComplete,
  onHudChange,
}: GameMechanicRuntimeProps) {
  const prefersReducedMotion = useReducedMotion();
  const parsedSettings = TimedChoiceSettingsSchema.safeParse(config.settings);
  const settings = parsedSettings.success ? parsedSettings.data : null;
  const parsedSol = TimedChoiceSolutionSchema.safeParse(config.answerKey?.solution);
  const solution = parsedSol.success ? parsedSol.data : undefined;

  const questions = settings?.questions || [];
  const timeLimitSeconds = settings?.timeLimitSeconds || 20;

  // Decision 106: Always start at question index 0 with choices = {} and full timer
  const [currentIndex, setCurrentIndex] = useState(0);
  const [choices, setChoices] = useState<Record<string, string | null>>({});
  const [secondsLeft, setSecondsLeft] = useState(timeLimitSeconds);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [isTimedOut, setIsTimedOut] = useState(false);
  const [isWaitingFeedback, setIsWaitingFeedback] = useState(false);
  const [liveStatus, setLiveStatus] = useState<string>('');
  const [combo, setCombo] = useState(0);
  const [hudMood, setHudMood] = useState<FoxMood>('idle');
  const [hudMessage, setHudMessage] = useState<string | undefined>(undefined);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const feedbackTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  const currentQuestion = questions[currentIndex];
  const expectedOptionId =
    currentQuestion && solution?.choices ? solution.choices[currentQuestion.id] : null;

  useEffect(() => {
    if (questions.length === 0) return;
    const answeredCount = Object.keys(choices).length;
    onHudChange?.({
      current: answeredCount,
      total: Math.max(1, questions.length),
      progressLabel: `Pregunta ${Math.min(currentIndex + 1, questions.length)} de ${questions.length}`,
      combo,
      showCombo: true,
      mood: hudMood,
      microMessage: hudMessage ?? '¡Responde antes de que acabe el tiempo!',
    });
  }, [choices, currentIndex, questions.length, combo, hudMood, hudMessage, onHudChange]);

  // Cleanup timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (feedbackTimeoutRef.current) clearTimeout(feedbackTimeoutRef.current);
    };
  }, []);

  // Decision 106: Always reset choices in attempt payload on initial mount (except preview)
  useEffect(() => {
    if (!previewMode) {
      onEvent?.({ itemId: 'choices', answer: {} });
    }
  }, []);

  // Countdown timer for each question
  useEffect(() => {
    if (isWaitingFeedback || !currentQuestion) return;

    setSecondsLeft(timeLimitSeconds);
    setSelectedOptionId(null);
    setIsTimedOut(false);
    setLiveStatus(
      `Pregunta ${currentIndex + 1} de ${questions.length}: ${currentQuestion.prompt}`,
    );

    timerRef.current = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [currentIndex, isWaitingFeedback]);

  // Trigger timeout cleanly outside the state updater
  useEffect(() => {
    if (!isWaitingFeedback && currentQuestion && secondsLeft === 0) {
      if (timerRef.current) clearInterval(timerRef.current);
      handleTimeExpired();
    }
  }, [secondsLeft, isWaitingFeedback, currentQuestion]);

  // Subtle tick sound during final 5 seconds (SPEC-14 RF-9c)
  useEffect(() => {
    if (
      !isWaitingFeedback &&
      currentQuestion &&
      secondsLeft >= 1 &&
      secondsLeft <= 5 &&
      secondsLeft < timeLimitSeconds
    ) {
      soundManager.play('tick', soundEnabledRef.current);
    }
  }, [secondsLeft, isWaitingFeedback, currentQuestion, timeLimitSeconds]);

  // Handle countdown expiration
  const handleTimeExpired = () => {
    if (!currentQuestion || isWaitingFeedback) return;

    setIsTimedOut(true);
    setIsWaitingFeedback(true);
    setCombo(0);
    setHudMood('encouraging');
    setHudMessage('¡Se acabó el tiempo!');
    soundManager.play('timeout', soundEnabledRef.current);
    setLiveStatus('Se agotó el tiempo para esta pregunta.');

    const nextChoices = { ...choices, [currentQuestion.id]: null };
    setChoices(nextChoices);
    onEvent?.({ itemId: 'choices', answer: nextChoices });

    // Show feedback for 800 ms then advance
    feedbackTimeoutRef.current = setTimeout(() => {
      advanceOrComplete(nextChoices);
    }, 800);
  };

  const handleSelectOption = (optionId: string) => {
    if (isWaitingFeedback || !currentQuestion) return;

    if (timerRef.current) clearInterval(timerRef.current);

    setSelectedOptionId(optionId);
    setIsWaitingFeedback(true);

    const isCorrect = expectedOptionId ? expectedOptionId === optionId : false;
    const opt = currentQuestion.options.find((o) => o.id === optionId);
    setLiveStatus(
      !expectedOptionId
        ? `Seleccionaste: ${opt?.text ?? ''}`
        : isCorrect
          ? `¡Correcto! Seleccionaste: ${opt?.text ?? ''}`
          : `Incorrecto. Seleccionaste: ${opt?.text ?? ''}`,
    );

    if (!expectedOptionId) {
      soundManager.play('select', soundEnabled);
    } else if (isCorrect) {
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      soundManager.play(nextCombo >= 2 ? 'combo' : 'hit', soundEnabled, {
        comboStep: nextCombo,
      });
      setHudMood(nextCombo >= 2 ? 'celebrating' : 'happy');
      setHudMessage(nextCombo >= 2 ? `¡Racha ×${nextCombo}! ¡Genial!` : '¡Correcto!');
    } else {
      setCombo(0);
      soundManager.play('miss', soundEnabled);
      setHudMood('encouraging');
      setHudMessage('¡Casi! Sigue intentando');
    }

    const nextChoices = { ...choices, [currentQuestion.id]: optionId };
    setChoices(nextChoices);
    onEvent?.({ itemId: 'choices', answer: nextChoices });

    // Feedback duration: 800 ms (SPEC-06 RF-6, SPEC-14 RF-6)
    feedbackTimeoutRef.current = setTimeout(() => {
      advanceOrComplete(nextChoices);
    }, 800);
  };

  const advanceOrComplete = (finalChoices: Record<string, string | null>) => {
    setIsWaitingFeedback(false);
    setSelectedOptionId(null);
    setIsTimedOut(false);

    if (currentIndex + 1 < questions.length) {
      setCurrentIndex((prev) => prev + 1);
      setHudMood('idle');
      setHudMessage(undefined);
    } else {
      setHudMood('celebrating');
      setHudMessage('¡Reto completado!');
      soundManager.play('complete', soundEnabledRef.current);
      onComplete?.({ choices: finalChoices });
    }
  };

  const isKids = theme === 'kids';
  const isTeens = theme === 'teens';
  const styles = isTeens ? teensStyles : kidsStyles;

  if (!currentQuestion) {
    return (
      <div
        className={`p-8 text-center font-semibold ${isTeens ? 'text-[#5E3E2C]' : 'text-zinc-500'}`}
      >
        No hay preguntas disponibles en este microjuego.
      </div>
    );
  }

  const progressPercent = ((currentIndex + 1) / questions.length) * 100;
  const isUrgent = secondsLeft <= timeLimitSeconds / 4 || secondsLeft <= 5;
  const isFinalCountdown = secondsLeft >= 1 && secondsLeft <= 5 && !isWaitingFeedback;

  return (
    <div
      data-testid="game-timed-choice-board"
      className={`${styles.board} w-full max-w-2xl mx-auto p-4 sm:p-6 rounded-3xl ${
        isKids
          ? 'bg-amber-50/70 border-2 border-amber-200'
          : isTeens
            ? ''
            : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
      }`}
    >
      {/* Screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {/* Progress & Countdown Header */}
      <div data-urgent={isUrgent} className="flex items-center justify-between gap-3 mb-6">
        <div>
          <span
            className={`${styles.label} text-xs font-black uppercase tracking-wider ${
              isTeens ? '' : 'text-amber-800'
            }`}
          >
            Pregunta {currentIndex + 1} de {questions.length}
          </span>
          <div
            className={`${styles.track} w-32 sm:w-44 h-2 bg-amber-200/60 rounded-full mt-1 overflow-hidden`}
          >
            <div
              className={`${styles.progress} h-full bg-amber-500 rounded-full transition-all`}
              style={{
                width: `${(isKids || isTeens) && !previewMode ? (secondsLeft / timeLimitSeconds) * 100 : progressPercent}%`,
              }}
            />
          </div>
        </div>

        {/* Timer Badge */}
        <div className="flex items-center gap-2">
          <m.div
            animate={
              isFinalCountdown && !prefersReducedMotion
                ? { scale: [1, 1.07, 1] }
                : { scale: 1 }
            }
            transition={
              isFinalCountdown && !prefersReducedMotion
                ? { duration: 0.6, repeat: Infinity, ease: 'easeInOut' }
                : { duration: 0.1 }
            }
            className={`${styles.clock} flex items-center gap-1.5 px-3 py-1.5 rounded-2xl border-2 font-mono font-black text-sm transition-colors tabular-nums ${
              isTeens
                ? ''
                : secondsLeft <= 5
                  ? 'border-rose-400 bg-rose-100 text-rose-700'
                  : isKids
                    ? 'border-amber-300 bg-white text-amber-950'
                    : 'border-zinc-700 bg-zinc-800 text-zinc-100'
            }`}
          >
            <span aria-hidden="true">{isTeens ? 'Tiempo' : '⏱️'}</span>
            <span>{secondsLeft}s</span>
          </m.div>
        </div>
      </div>

      {/* Question Prompt & Options wrapped in AnimatePresence */}
      <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={currentQuestion.id}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: prefersReducedMotion ? 0.1 : 0.18 }}
        >
          {/* Question Prompt */}
          <div
            className={`mb-6 p-6 rounded-3xl border shadow-xs text-center ${
              isTeens
                ? styles.promptBox
                : isKids
                  ? 'bg-white border-amber-200/80'
                  : 'bg-zinc-800/90 border-zinc-700'
            }`}
          >
            {(currentQuestion.icon || currentQuestion.imageUrl) && (
              <div className="mb-3 flex justify-center">
                <GameItemVisual
                  icon={currentQuestion.icon}
                  imageUrl={currentQuestion.imageUrl}
                  size="lg"
                />
              </div>
            )}
            <h2
              lang="en"
              className={`${styles.prompt} text-lg sm:text-xl font-black leading-snug ${
                isTeens ? '' : isKids ? 'text-zinc-900' : 'text-zinc-100'
              }`}
            >
              {currentQuestion.prompt}
            </h2>
          </div>

          {/* Options List */}
          <div className="space-y-3 mb-6">
            {currentQuestion.options.map((opt) => {
              const isSelected = selectedOptionId === opt.id;
              const isExpected = expectedOptionId === opt.id;

              let btnStyle = isTeens
                ? ''
                : isKids
                  ? 'border-amber-200 bg-white text-zinc-900 hover:border-amber-400 hover:bg-amber-50'
                  : 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:border-zinc-500';

              if (isWaitingFeedback && !isTeens) {
                if (isSelected) {
                  btnStyle = !expectedOptionId
                    ? btnStyle
                    : isExpected
                      ? 'border-emerald-500 bg-emerald-100 text-emerald-950 ring-4 ring-emerald-300 font-black'
                      : 'border-rose-500 bg-rose-100 text-rose-950 ring-4 ring-rose-300 font-black';
                } else if (isExpected && (isSelected || isTimedOut)) {
                  btnStyle =
                    'border-emerald-400 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-300 font-black';
                }
              }

              return (
                <m.button
                  key={opt.id}
                  type="button"
                  data-testid={`game-timed-option-${opt.id}`}
                  aria-disabled={isWaitingFeedback}
                  whileTap={isWaitingFeedback || prefersReducedMotion ? undefined : { scale: 0.98 }}
                  animate={
                    prefersReducedMotion
                      ? undefined
                      : isWaitingFeedback && isSelected
                        ? { scale: 1.02 }
                        : { scale: 1 }
                  }
                  transition={
                    prefersReducedMotion
                      ? { duration: 0.1 }
                      : { type: 'spring', stiffness: 400, damping: 24 }
                  }
                  onClick={() => {
                    if (!isWaitingFeedback) {
                      handleSelectOption(opt.id);
                    }
                  }}
                  data-state={
                    isWaitingFeedback && isSelected
                      ? expectedOptionId
                        ? isExpected
                          ? 'correct'
                          : 'incorrect'
                        : 'selected'
                      : isWaitingFeedback && isExpected && isTimedOut
                        ? 'correct'
                        : undefined
                  }
                  className={`${styles.piece} ${isTeens ? styles.option : ''} w-full min-h-14 p-4 rounded-2xl border-2 font-bold text-base flex items-center justify-between text-left transition-colors touch-manipulation select-none shadow-xs ${
                    isTeens ? '' : 'focus:outline-none focus:ring-2 focus:ring-amber-500'
                  } ${isWaitingFeedback ? 'cursor-default' : 'cursor-pointer'} ${btnStyle}`}
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <GameItemVisual icon={opt.icon} imageUrl={opt.imageUrl} size="sm" />
                    <span lang="en">{opt.text}</span>
                  </span>
                  <span className="text-xs font-black shrink-0" aria-hidden="true">
                    {isTeens
                      ? isWaitingFeedback && isSelected
                        ? !expectedOptionId
                          ? 'Seleccionada'
                          : isExpected
                            ? 'Correcto'
                            : 'Incorrecto'
                        : isWaitingFeedback && isExpected && isTimedOut
                          ? 'Correcta'
                          : 'Elegir'
                      : isWaitingFeedback && isSelected
                        ? !expectedOptionId
                          ? '✓ Seleccionada'
                          : isExpected
                            ? '✅ Correcto'
                            : '❌ Incorrecto'
                        : isWaitingFeedback && isExpected && isTimedOut
                          ? '👈 Correcta'
                          : '👉'}
                  </span>
                </m.button>
              );
            })}
          </div>
        </m.div>
      </AnimatePresence>

      {isTimedOut && (
        <p
          className={`text-center text-xs font-bold ${
            isTeens ? 'text-[#831712]' : 'text-rose-600'
          }`}
        >
          ¡Se acabó el tiempo para esta pregunta!
        </p>
      )}
    </div>
  );
}

export default TimedChoiceGame;
