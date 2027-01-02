'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { BookmarkCheck, FileText, RotateCcw, Sparkles, Star, Trophy } from 'lucide-react';
import {
  ActivityType,
  AgeSegment,
  CompletionView,
  buildErrorReviewGameConfig,
  getGameMotivationMessage,
  scoreToGameStars,
} from '@upward-english/shared';
import { GameRenderer } from '../../../../../components/activities/GameRenderer';
import { playSound } from '../../../../../lib/sound';
import gameStyles from '../../../../../components/activities/games/kids-game.module.css';
import { CorrectionFeedback } from '../../../../../components/activities/CorrectionFeedback';
import { renderBadgeIcon } from '../../../../../lib/badges';
import styles from '../actividad.module.css';
import teensStyles from '../actividad-teens.module.css';

interface OfflineReceiptProps {
  isKids: boolean;
  isGame: boolean;
  returnHref: string;
}

export function OfflineReceiptView({ isKids, isGame, returnHref }: OfflineReceiptProps) {
  if (isKids) {
    return (
      <div className={styles.receipt}>
        <div className={styles.offlineReceipt}>
          <div className="inline-flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-100 text-4xl shadow-inner mb-4">
            <BookmarkCheck size={42} aria-hidden="true" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-amber-950 mb-3">
            Guardado en este dispositivo
          </h1>
          <p className="text-sm text-zinc-600 max-w-md mx-auto mb-8">
            Tu trabajo se enviará automáticamente cuando vuelva la conexión.
          </p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <Link href={returnHref} className={styles.primary}>
              {isGame ? 'Volver a juegos' : 'Ir a Mis Misiones'}
            </Link>
            <Link href="/progreso" className={styles.secondary}>
              Ver Mi Progreso
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={teensStyles.receipt}>
      <div className={teensStyles.offlineReceipt}>
        <div className={teensStyles.receiptIconOffline} aria-hidden="true">
          <BookmarkCheck size={34} />
        </div>
        <span className={teensStyles.localStatus} role="status">
          Guardado en este dispositivo
        </span>
        <h1>Guardado en este dispositivo. Se enviará cuando vuelva la conexión.</h1>
        <p className={teensStyles.receiptLead}>
          Tus respuestas quedaron guardadas de forma segura y se sincronizarán automáticamente con el
          servidor al recuperar la red.
        </p>
        <div className={teensStyles.receiptActions}>
          <Link href={returnHref} className={teensStyles.primary}>
            {isGame ? 'Volver a juegos' : 'Volver a inicio'}
          </Link>
          <Link href="/progreso" className={teensStyles.secondary}>
            Ver mi progreso
          </Link>
        </div>
      </div>
    </div>
  );
}

interface CompletionReceiptProps {
  completion: CompletionView;
  activityType: ActivityType;
  activityConfig?: unknown;
  answers?: Record<string, unknown>;
  isKids: boolean;
  isGame: boolean;
  soundEnabled?: boolean;
  returnHref: string;
  onPlayAgain: () => void;
  isPlayAgainPending: boolean;
}

export function CompletionReceiptView({
  completion,
  activityType,
  activityConfig,
  answers,
  isKids,
  isGame,
  soundEnabled = isKids,
  returnHref,
  onPlayAgain,
  isPlayAgainPending,
}: CompletionReceiptProps) {
  const score = completion.attempt.score;
  const starsCount = completion.attempt.stars ?? scoreToGameStars(score);
  const isManual =
    activityType === ActivityType.open_question || activityType === ActivityType.speaking;

  const [reviewPhase, setReviewPhase] = useState<'receipt' | 'playing' | 'complete'>('receipt');
  const [reviewRunKey, setReviewRunKey] = useState(0);

  const errorReview = useMemo(() => {
    if (!isGame || activityType !== ActivityType.game) return null;
    return buildErrorReviewGameConfig(activityConfig, completion.correction, answers);
  }, [isGame, activityType, activityConfig, completion.correction, answers]);

  const startErrorReview = () => {
    setReviewRunKey((prev) => prev + 1);
    setReviewPhase('playing');
  };

  if (errorReview && reviewPhase === 'playing') {
    return (
      <div className={isKids ? styles.receipt : teensStyles.receipt}>
        <div
          role="status"
          data-testid="student-game-review-banner"
          className={
            isKids
              ? 'mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#4a2511] bg-[#fff0b3] p-3.5 text-left text-[#2b150a]'
              : 'mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d8c2a8] bg-[#fff1c2] p-3.5 text-left text-[#2b150a]'
          }
        >
          <div className="space-y-0.5">
            <p className="text-sm font-extrabold">
              Ronda de repaso — no cambia tus estrellas
            </p>
            {errorReview.reinforcementAdded && (
              <p className="text-xs font-medium text-[#5e3e2c]">
                Incluimos 1 ítem de refuerzo para practicar mejor esta mecánica.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setReviewPhase('receipt')}
            className="min-h-12 rounded-xl border-2 border-[#4a2511] bg-white px-4 text-sm font-bold text-[#2b150a] hover:bg-[#fff9ec] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d4ed8]"
          >
            Volver al resumen
          </button>
        </div>

        <GameRenderer
          key={reviewRunKey}
          config={errorReview.config}
          theme={isKids ? 'kids' : 'teens'}
          soundEnabled={soundEnabled}
          previewMode={false}
          onComplete={() => {
            playSound('complete', soundEnabled);
            setReviewPhase('complete');
          }}
        />
      </div>
    );
  }

  if (errorReview && reviewPhase === 'complete') {
    return (
      <div className={isKids ? styles.receipt : teensStyles.receipt}>
        <div
          data-testid="student-game-review-complete"
          className={isKids ? styles.onlineReceipt : teensStyles.onlineReceipt}
        >
          <div
            aria-hidden="true"
            className={
              isKids
                ? 'inline-flex h-20 w-20 items-center justify-center rounded-3xl bg-emerald-100 text-emerald-800 shadow-inner mb-4'
                : teensStyles.receiptIcon
            }
          >
            <Sparkles size={32} />
          </div>
          <p className={isKids ? styles.serverStatus : teensStyles.serverStatus} role="status">
            Ronda de repaso completada — no cambia tus estrellas
          </p>
          <h1 className={isKids ? 'text-2xl sm:text-3xl font-black text-amber-950' : undefined}>
            {isKids
              ? '¡Excelente repaso! Cada intento te hace más fuerte.'
              : 'Repaso completado. Ya dominaste los ítems que habías fallado.'}
          </h1>
          <div className={isKids ? 'mt-8 flex flex-col sm:flex-row justify-center gap-3' : teensStyles.receiptActions}>
            <button
              type="button"
              onClick={startErrorReview}
              className={
                isKids
                  ? `${styles.primary} min-h-12`
                  : `${teensStyles.yellow} min-h-12`
              }
            >
              <RotateCcw size={18} aria-hidden="true" />
              <span>Volver a repasar</span>
            </button>
            <Link href={returnHref} className={isKids ? `${styles.primary} min-h-12` : `${teensStyles.primary} min-h-12`}>
              Volver a juegos
            </Link>
            <button
              type="button"
              onClick={() => setReviewPhase('receipt')}
              className={isKids ? `${styles.secondary} min-h-12` : `${teensStyles.secondary} min-h-12`}
            >
              Ver resumen
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (isKids) {
    return (
      <div className={styles.receipt}>
        <div className={styles.onlineReceipt}>
          <div
            aria-hidden="true"
            className="inline-flex h-20 w-20 items-center justify-center rounded-3xl bg-amber-100 text-4xl shadow-inner mb-4"
          >
            {isManual ? '📝' : starsCount >= 2 ? '🏆' : '⭐'}
          </div>

          <p className={styles.serverStatus} role="status">
            Sincronizado con el servidor
          </p>
          <h1 className="text-2xl sm:text-3xl font-black text-amber-950">
            {isManual
              ? '¡Actividad entregada con éxito!'
              : isGame
                ? '¡Partida completada!'
                : '¡Misión completada!'}
          </h1>

          {isGame ? (
            <div className="mt-4">
              <div
                className="flex justify-center gap-1.5 text-3xl my-2"
                role="img"
                aria-label={starsCount + ' de 3 estrellas'}
              >
                {[1, 2, 3].map((starIdx) => (
                  <span
                    key={starIdx}
                    className={starIdx <= starsCount ? gameStyles.star : gameStyles.emptyStar}
                    aria-hidden="true"
                  >
                    {starIdx > starsCount ? '☆' : '★'}
                  </span>
                ))}
              </div>
              <p className="text-base sm:text-lg font-bold text-amber-900 mt-2 max-w-md mx-auto">
                {completion.attempt.motivationMessage ||
                  getGameMotivationMessage(score ?? 0, AgeSegment.kids)}
              </p>
            </div>
          ) : score !== null && score !== undefined ? (
            <div className="mt-4">
              <div
                className="flex justify-center gap-1.5 text-3xl my-2"
                role="img"
                aria-label={starsCount + ' de 3 estrellas'}
              >
                {[1, 2, 3].map((starIdx) => (
                  <span
                    key={starIdx}
                    aria-hidden="true"
                    className={starIdx <= starsCount ? 'text-amber-400 drop-shadow-sm' : 'text-zinc-200'}
                  >
                    ★
                  </span>
                ))}
              </div>
              <p className="text-2xl font-extrabold text-amber-900 mt-1 tabular-nums">
                Nota: {score.toFixed(1).replace('.', ',')} / 5,0
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-600 max-w-md mx-auto">
              Tu respuesta ha quedado registrada. Tu profesora la revisará y calificará en los
              próximos días.
            </p>
          )}

          {completion.correction && Object.keys(completion.correction).length > 0 && (
            <div
              className={
                'mt-4 p-4 rounded-2xl bg-amber-50/70 border border-amber-200 text-left max-w-md mx-auto ' +
                styles.correction
              }
            >
              <h2 className="text-sm font-bold text-amber-800 mb-2">
                Retroalimentación de respuestas
              </h2>
              <div className="space-y-1.5 text-xs">
                <CorrectionFeedback
                  correction={completion.correction}
                  activityType={activityType}
                  activityConfig={activityConfig}
                  answers={answers}
                  explanations={completion.explanations}
                  transcript={completion.transcript}
                />
              </div>
            </div>
          )}

          {completion.newBadges && completion.newBadges.length > 0 && (
            <div className="mt-6 p-4 rounded-2xl bg-amber-50 border border-amber-300 text-left">
              <h2 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2">
                ¡Nueva insignia desbloqueada! 🎉
              </h2>
              {completion.newBadges.map((b) => (
                <div key={b.id} className="flex items-center gap-3">
                  <span className="text-3xl">{renderBadgeIcon(b.icon)}</span>
                  <div>
                    <h3 className="text-sm font-extrabold text-amber-950">{b.name}</h3>
                    <p className="text-xs text-amber-800">{b.description}</p>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3 flex-wrap">
            {errorReview && (
              <button
                type="button"
                data-testid="student-game-review-errors-btn"
                onClick={startErrorReview}
                className={`${styles.secondary} min-h-12`}
              >
                <RotateCcw size={18} aria-hidden="true" />
                <span>Repasar solo las que fallé ({errorReview.failedCount})</span>
              </button>
            )}
            {activityType === ActivityType.game && (
              <button
                type="button"
                onClick={onPlayAgain}
                disabled={isPlayAgainPending}
                className={styles.primary}
              >
                🎮 {isPlayAgainPending ? 'Iniciando…' : 'Jugar de nuevo'}
              </button>
            )}
            <Link href={returnHref} className={styles.primary}>
              {isGame ? 'Volver a juegos' : 'Ir a Mis Misiones'}
            </Link>
            <Link href="/progreso" className={styles.secondary}>
              Ver Mi Progreso
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={teensStyles.receipt}>
      <div className={teensStyles.onlineReceipt}>
        <div aria-hidden="true" className={teensStyles.receiptIcon}>
          {isManual ? (
            <FileText size={32} />
          ) : starsCount >= 2 ? (
            <Trophy size={32} />
          ) : (
            <Star size={32} />
          )}
        </div>

        <p className={teensStyles.serverStatus} role="status">
          Respuesta guardada en el servidor
        </p>
        <h1>
          {isManual
            ? '¡Actividad entregada con éxito!'
            : isGame
              ? '¡Partida completada!'
              : '¡Actividad completada!'}
        </h1>

        {isGame ? (
          <div className="space-y-2">
            <div
              className={teensStyles.starsRow}
              role="img"
              aria-label={starsCount + ' de 3 estrellas'}
            >
              {[1, 2, 3].map((starIdx) => (
                <span
                  key={starIdx}
                  className={starIdx <= starsCount ? teensStyles.starFilled : teensStyles.starEmpty}
                  aria-hidden="true"
                >
                  {starIdx <= starsCount ? '★' : '☆'}
                </span>
              ))}
            </div>
            <p className={teensStyles.motivation}>
              {completion.attempt.motivationMessage ||
                getGameMotivationMessage(score ?? 0, AgeSegment.teens)}
            </p>
          </div>
        ) : score !== null && score !== undefined ? (
          <div className="space-y-2">
            <div
              className={teensStyles.starsRow}
              role="img"
              aria-label={starsCount + ' de 3 estrellas'}
            >
              {[1, 2, 3].map((starIdx) => (
                <span
                  key={starIdx}
                  className={starIdx <= starsCount ? teensStyles.starFilled : teensStyles.starEmpty}
                  aria-hidden="true"
                >
                  {starIdx <= starsCount ? '★' : '☆'}
                </span>
              ))}
            </div>
            <p className={teensStyles.scoreValue}>
              Nota: {score.toFixed(1).replace('.', ',')} / 5,0
            </p>
          </div>
        ) : (
          <p className={teensStyles.receiptLead}>
            Tu respuesta ha quedado registrada. Tu profesora la revisará y calificará en los próximos
            días.
          </p>
        )}

        {completion.correction && Object.keys(completion.correction).length > 0 && (
          <div className={teensStyles.correction}>
            <h2>Retroalimentación de respuestas</h2>
            <div className={teensStyles.correctionList}>
              <CorrectionFeedback
                correction={completion.correction}
                activityType={activityType}
                activityConfig={activityConfig}
                answers={answers}
                explanations={completion.explanations}
                transcript={completion.transcript}
              />
            </div>
          </div>
        )}

        {completion.newBadges && completion.newBadges.length > 0 && (
          <div className={teensStyles.badgesPanel}>
            <h2 className={teensStyles.badgesHeading}>Nueva insignia desbloqueada</h2>
            {completion.newBadges.map((b) => (
              <div key={b.id} className={teensStyles.badgeRow}>
                <span className={teensStyles.badgeIcon} aria-hidden="true">
                  {renderBadgeIcon(b.icon)}
                </span>
                <div>
                  <h3 className={teensStyles.badgeName}>{b.name}</h3>
                  <p className={teensStyles.badgeDesc}>{b.description}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className={teensStyles.receiptActions}>
          {errorReview && (
            <button
              type="button"
              data-testid="student-game-review-errors-btn"
              onClick={startErrorReview}
              className={`${teensStyles.secondary} min-h-12`}
            >
              <RotateCcw size={18} aria-hidden="true" />
              <span>Repasar solo las que fallé ({errorReview.failedCount})</span>
            </button>
          )}
          {activityType === ActivityType.game && (
            <button
              type="button"
              onClick={onPlayAgain}
              disabled={isPlayAgainPending}
              className={teensStyles.yellow}
            >
              <RotateCcw size={18} aria-hidden="true" />
              <span>{isPlayAgainPending ? 'Iniciando…' : 'Jugar de nuevo'}</span>
            </button>
          )}
          <Link href={returnHref} className={teensStyles.primary}>
            {isGame ? 'Volver a juegos' : 'Volver a inicio'}
          </Link>
          <Link href="/progreso" className={teensStyles.secondary}>
            Ver mi progreso
          </Link>
        </div>
      </div>
    </div>
  );
}
