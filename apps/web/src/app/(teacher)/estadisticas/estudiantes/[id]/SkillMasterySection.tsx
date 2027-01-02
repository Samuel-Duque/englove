'use client';

import React from 'react';
import {
  SKILL_TAG_DISPLAY_LABELS,
  SKILL_TAGS,
  type SkillMasteryItem,
} from '@upward-english/shared';
import styles from './estudiante-stats.module.css';

function formatScore(score: number | null): string {
  return score === null ? '—' : score.toFixed(1).replace('.', ',');
}

export interface SkillMasterySectionProps {
  skillMastery: SkillMasteryItem[];
  passingScore: number;
}

export function SkillMasterySection({
  skillMastery,
  passingScore,
}: SkillMasterySectionProps) {
  const bySkill = new Map(skillMastery.map((item) => [item.skill, item]));
  const rows: SkillMasteryItem[] = SKILL_TAGS.map(
    (skill) =>
      bySkill.get(skill) ?? {
        skill,
        gradedCount: 0,
        averageScore: null,
        passedCount: 0,
        needsImprovementCount: 0,
      },
  );

  return (
    <section
      className={`${styles.panel} ${styles.section}`}
      aria-labelledby="student-skill-mastery-heading"
      data-testid="stats-student-skill-mastery"
    >
      <div className={styles.sectionHeading}>
        <h3 id="student-skill-mastery-heading">Dominio por habilidades</h3>
        <p>Promedio sobre 5,0 excluyendo microjuegos de práctica libre</p>
      </div>

      <ul className={styles.skillList} role="list">
        {rows.map((item) => {
          const hasData = item.gradedCount > 0 && item.averageScore !== null;
          const isPassing = hasData && item.averageScore !== null && item.averageScore >= passingScore;
          const percent =
            hasData && item.averageScore !== null
              ? Math.max(0, Math.min(100, Math.round((item.averageScore / 5) * 100)))
              : 0;
          const statusLabel = !hasData
            ? 'Sin actividades aún'
            : isPassing
              ? 'Aprobado'
              : 'Por reforzar';
          const statusClass = !hasData
            ? styles.inactive
            : isPassing
              ? styles.active
              : styles.current;
          const fillClass = !hasData
            ? styles.skillFillEmpty
            : isPassing
              ? styles.skillFillPass
              : styles.skillFillWarn;

          return (
            <li
              key={item.skill}
              className={styles.skillRow}
              data-testid={`stats-student-skill-row-${item.skill}`}
            >
              <div className={styles.skillRowHeader}>
                <span className={styles.skillLabel}>
                  {SKILL_TAG_DISPLAY_LABELS[item.skill]}
                </span>
                <div className={styles.skillMeta}>
                  <span className={`${styles.badge} ${statusClass}`}>{statusLabel}</span>
                  <strong className={styles.skillScore}>
                    {hasData ? `${formatScore(item.averageScore)} / 5,0` : '—'}
                  </strong>
                  <span className={styles.muted}>
                    {item.gradedCount}{' '}
                    {item.gradedCount === 1 ? 'actividad' : 'actividades'}
                  </span>
                </div>
              </div>
              <div
                className={styles.skillTrack}
                role="progressbar"
                aria-label={`Dominio en ${SKILL_TAG_DISPLAY_LABELS[item.skill]}`}
                aria-valuemin={0}
                aria-valuemax={5}
                aria-valuenow={hasData && item.averageScore !== null ? item.averageScore : 0}
              >
                <div className={fillClass} style={{ width: `${percent}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
