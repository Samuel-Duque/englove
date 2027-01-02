import React from 'react';
import Link from 'next/link';
import { Flame, Lock, ShieldCheck, ShieldHalf, Star, Target } from 'lucide-react';
import type { StudentPortfolioResponse, StudentProgressView } from '@upward-english/shared';
import { ErrorState } from '../../../components/error-state';
import { FoxExplorerIllustration } from '../../../components/fox-explorer-illustration';
import { StudentVoicePortfolio } from '../../../components/student-voice-portfolio';
import { renderBadgeIcon } from '../../../lib/badges';
import styles from './progreso-kids.module.css';

const badgeDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const activityScore = new Intl.NumberFormat('es-CO', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function ProgresoKidsLoading() {
  return (
    <div className={`${styles.diary} ${styles.loading}`} role="status">
      <p>Abriendo tu diario de logros…</p>
      <div className={styles.skeletons} aria-hidden="true">
        <div className={styles.streakSkeleton} />
        <div className={styles.album}>
          <div className={styles.badgeSkeleton} />
          <div className={styles.badgeSkeleton} />
          <div className={styles.badgeSkeleton} />
        </div>
        <div className={styles.rowSkeleton} />
        <div className={styles.rowSkeleton} />
        <div className={styles.rowSkeleton} />
      </div>
    </div>
  );
}

export function ProgresoKidsError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className={styles.diary}>
      <ErrorState
        variant="kids"
        headingLevel="h1"
        message="No pudimos cargar tu progreso. Revisa tu conexión e inténtalo de nuevo."
        onRetry={onRetry}
      />
    </div>
  );
}

export function ProgresoKids({
  progress,
  portfolio,
  isPortfolioLoading = false,
  isPortfolioError = false,
  onRetryPortfolio = () => {},
}: {
  progress: StudentProgressView;
  portfolio?: StudentPortfolioResponse;
  isPortfolioLoading?: boolean;
  isPortfolioError?: boolean;
  onRetryPortfolio?: () => void;
}) {
  const { streak, weeklyGoal, badges, lockedBadges = [], activities } = progress;
  const ShieldIcon = streak.forgivenessAvailable ? ShieldCheck : ShieldHalf;
  const goalPercent = weeklyGoal
    ? Math.min(100, Math.round((weeklyGoal.completedThisWeek / Math.max(1, weeklyGoal.target)) * 100))
    : 0;

  return (
    <div className={styles.diary}>
      <h1 className={styles.title}>Diario de Logros</h1>

      <section className={styles.streak} aria-labelledby="kids-streak-title">
        <div className={styles.streakSummary}>
          <span className={styles.streakIcon} aria-hidden="true"><Flame size={32} /></span>
          <div>
            <h2 id="kids-streak-title">Racha semanal</h2>
            <p className={styles.weeks}>
              {streak.weeks} {streak.weeks === 1 ? 'semana activa' : 'semanas activas'}
            </p>
          </div>
          <div className={streak.forgivenessAvailable ? styles.shieldActive : styles.shieldRecovering}>
            <ShieldIcon size={20} aria-hidden="true" />
            <span>
              {streak.forgivenessAvailable
                ? 'Escudo activo'
                : `Recuperando escudo: ${streak.activeWeeksSinceForgivenessUsed} / 2 semanas`}
            </span>
          </div>
        </div>
        <p className={styles.streakHelp}>
          {streak.forgivenessAvailable
            ? 'El escudo de perdón protege tu racha si una semana necesitas hacer una pausa.'
            : 'Para recuperar tu escudo, completa al menos una actividad por semana durante dos semanas seguidas.'}
        </p>
      </section>

      {weeklyGoal && (
        <section
          className={styles.weeklyGoalCard}
          aria-labelledby="kids-weekly-goal-title"
          data-testid="student-progress-weekly-goal"
        >
          <div className={styles.weeklyGoalHeader}>
            <span className={styles.weeklyGoalIcon} aria-hidden="true">
              <Target size={24} />
            </span>
            <div>
              <h2 id="kids-weekly-goal-title" className={styles.weeklyGoalTitle}>
                Tu meta de esta semana: {weeklyGoal.completedThisWeek} de {weeklyGoal.target} misiones o juegos
              </h2>
              <p className={styles.weeklyGoalSub}>
                {weeklyGoal.achieved
                  ? '¡Meta lograda esta semana! Sigue practicando a tu ritmo.'
                  : 'Vas a tu ritmo. Recuerda que tu racha semanal solo necesita 1 actividad.'}
              </p>
            </div>
          </div>
          <div
            role="progressbar"
            aria-label="Progreso de tu meta semanal"
            aria-valuemin={0}
            aria-valuemax={weeklyGoal.target}
            aria-valuenow={Math.min(weeklyGoal.completedThisWeek, weeklyGoal.target)}
            data-testid="student-progress-weekly-goal-bar"
            className={styles.weeklyGoalTrack}
          >
            <div
              className={weeklyGoal.achieved ? styles.weeklyGoalFillDone : styles.weeklyGoalFill}
              style={{ width: `${goalPercent}%` }}
            />
          </div>
        </section>
      )}

      <section className={styles.section} aria-labelledby="kids-album-title">
        <h2 id="kids-album-title">Álbum de Sellos ({badges.length})</h2>
        {badges.length === 0 ? (
          <div className={styles.empty}>
            <FoxExplorerIllustration className={styles.fox} />
            <p>¡Tu álbum está listo! Completa tu primera misión para ganar tu primer sello.</p>
          </div>
        ) : (
          <ul className={styles.album} role="list">
            {badges.map((badge) => (
              <li key={badge.id} className={styles.badge}>
                <span className={styles.medal} aria-hidden="true">{renderBadgeIcon(badge.icon)}</span>
                <div className={styles.badgeText}>
                  <h3>{badge.name}</h3>
                  <p>{badge.description}</p>
                  <p className={styles.date}>
                    Ganada el <time dateTime={badge.awardedAt}>{badgeDate.format(new Date(badge.awardedAt))}</time>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.section} aria-labelledby="kids-locked-title">
        <h2 id="kids-locked-title">Por desbloquear ({lockedBadges.length})</h2>
        {lockedBadges.length === 0 ? (
          <p className={styles.guideLead}>
            ¡Ya coleccionaste todos los sellos disponibles por ahora!
          </p>
        ) : (
          <ul className={styles.album} role="list">
            {lockedBadges.map((rule) => (
              <li key={rule.key} className={`${styles.badge} ${styles.lockedBadge}`}>
                <span className={`${styles.medal} ${styles.lockedMedal}`} aria-hidden="true">
                  {renderBadgeIcon(rule.icon)}
                </span>
                <div className={styles.badgeText}>
                  <p className={styles.lockedTag}>
                    <Lock size={14} aria-hidden="true" />
                    <span>Por desbloquear</span>
                  </p>
                  <h3>{rule.name}</h3>
                  <p>{rule.description}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.guideCard} aria-labelledby="kids-guide-title">
        <h2 id="kids-guide-title">Cómo funcionan tus estrellas y tu racha</h2>
        <div className={styles.guideGrid}>
          <div className={styles.guideItem}>
            <h3>Semana activa (lunes a domingo)</h3>
            <p>
              Sumas una semana a tu racha cuando entregas una misión o juegas cualquier microjuego durante la semana (hora Colombia).
            </p>
          </div>
          <div className={styles.guideItem}>
            <h3>Escudo de perdón</h3>
            <p>
              Si una semana descansas, tu escudo protege tu racha para que no vuelva a cero. Se recarga después de 2 semanas activas seguidas.
            </p>
          </div>
          <div className={styles.guideItem}>
            <h3>Estrellas de práctica y notas</h3>
            <p>
              Tus misiones calificadas usan nota de 0,0 a 5,0. Los microjuegos dan estrellas de práctica según tu puntaje (0★: 0 %, 1★: 1–59 %, 2★: 60–89 %, 3★: ≥ 90 %) y nunca bajan tu nota.
            </p>
          </div>
        </div>
      </section>

      <StudentVoicePortfolio
        variant="kids"
        portfolio={portfolio}
        isLoading={isPortfolioLoading}
        isError={isPortfolioError}
        onRetry={onRetryPortfolio}
      />

      <section className={styles.section} aria-labelledby="kids-history-title">
        <h2 id="kids-history-title">Historial de actividades entregadas</h2>
        {activities.length === 0 ? (
          <div className={styles.empty}>
            <p>Aún no has entregado actividades. ¡Empieza una misión desde Inicio!</p>
            <Link href="/inicio" className={`${styles.action} ${styles.routeAction}`}>Ir a Mis Misiones</Link>
          </div>
        ) : (
          <ul className={styles.history} role="list">
            {activities.map((activity) => {
              const title = activity.activityTitle ||
                `Actividad #${activity.attemptNumber ?? activity.attemptId.slice(0, 8)}`;
              const { score } = activity;

              return (
                <li key={activity.attemptId} className={styles.historyRow}>
                  <div className={styles.activity}>
                    <h3 lang={activity.activityTitle ? 'en' : undefined}>{title}</h3>
                    <p>{activity.attemptNumber ? `Intento #${activity.attemptNumber}` : 'Actividad entregada'}</p>
                  </div>

                  {score === null ? (
                    <span className={styles.pending}>En revisión</span>
                  ) : (
                    <div className={styles.result}>
                      <span className={styles.stars} role="img" aria-label={`${activity.stars} de 3 estrellas`}>
                        {[0, 1, 2].map((index) => (
                          <Star key={index} size={18} fill={index < activity.stars ? 'var(--progress-yellow)' : 'none'} aria-hidden="true" />
                        ))}
                      </span>
                      <span className={styles.score}>{activityScore.format(score)} / 5,0</span>
                    </div>
                  )}

                  <Link href={`/actividad/${activity.attemptId}`} className={styles.action} aria-label={`Ver detalles de ${title}`}>
                    Ver detalles
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
