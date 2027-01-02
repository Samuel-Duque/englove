'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import {
  RubricSelection,
  StructuredRubric,
  calculateSuggestedRubricScore,
} from '@upward-english/shared';
import styles from '../revision.module.css';
import { formatScore } from './revision-helpers';

export interface RubricSelectorPanelProps {
  rubric: StructuredRubric;
  selections: RubricSelection[];
  isGraded: boolean;
  onSelectLevel: (criterionId: string, levelId: string) => void;
  onClearCriterion: (criterionId: string) => void;
}

export function RubricSelectorPanel({
  rubric,
  selections,
  isGraded,
  onSelectLevel,
  onClearCriterion,
}: RubricSelectorPanelProps) {
  const selectedByCriterion = new Map(
    selections.map((selection) => [selection.criterionId, selection.levelId]),
  );
  const suggestedScore = calculateSuggestedRubricScore(rubric, selections);
  const selectedCount = selectedByCriterion.size;
  const totalCriteria = rubric.criteria.length;
  const missingCount = Math.max(0, totalCriteria - selectedCount);

  return (
    <div className={styles.rubricSelectorCard} data-testid="teacher-review-rubric-panel">
      <div className={styles.rubricSelectorHeader}>
        <div>
          <h3 className={styles.rubricSelectorTitle}>Rúbrica de evaluación</h3>
          <p className={styles.rubricSelectorMeta}>
            Criterios marcados: <span className={styles.tabular}>{selectedCount} / {totalCriteria}</span>
          </p>
        </div>

        {!isGraded && suggestedScore !== null && (
          <div
            className={styles.rubricSuggestedPill}
            data-testid="teacher-review-rubric-suggested-score"
          >
            Puntaje sugerido por rúbrica: <strong>{formatScore(suggestedScore)} / 5,0</strong>
          </div>
        )}
      </div>

      {isGraded ? (
        <div className={styles.rubricImmutableNotice} role="note">
          <Lock size={15} strokeWidth={1.75} aria-hidden="true" />
          <span>
            La nota ya fue publicada y no cambia; puedes ajustar los niveles descriptivos de la rúbrica.
          </span>
        </div>
      ) : missingCount > 0 && selectedCount > 0 ? (
        <p className={styles.scoreHint}>
          El promedio sugerido usa los {selectedCount} criterios marcados (faltan {missingCount} por seleccionar).
        </p>
      ) : null}

      <div className={styles.rubricCriteriaList}>
        {rubric.criteria.map((criterion) => {
          const selectedLevelId = selectedByCriterion.get(criterion.id) ?? null;

          return (
            <fieldset key={criterion.id} className={styles.rubricCriterionFieldset}>
              <legend className={styles.rubricCriterionLegend}>
                <span>{criterion.title}</span>
                {selectedLevelId && (
                  <button
                    type="button"
                    className={styles.rubricClearBtn}
                    onClick={() => onClearCriterion(criterion.id)}
                  >
                    Quitar selección
                  </button>
                )}
              </legend>

              <div
                role="radiogroup"
                aria-label={criterion.title}
                className={styles.rubricLevelsGrid}
              >
                {criterion.levels.map((level) => {
                  const isSelected = selectedLevelId === level.id;
                  return (
                    <button
                      key={level.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      className={styles.rubricLevelBtn}
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={() => onSelectLevel(criterion.id, level.id)}
                    >
                      <div className={styles.rubricLevelTop}>
                        <span className={styles.rubricLevelLabel}>{level.label}</span>
                        <span className={`${styles.rubricLevelPoints} ${styles.tabular}`}>
                          {formatScore(level.points)}
                        </span>
                      </div>
                      {level.description && (
                        <span className={styles.rubricLevelDesc}>{level.description}</span>
                      )}
                    </button>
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
