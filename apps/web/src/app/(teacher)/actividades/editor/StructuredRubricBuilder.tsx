'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  STRUCTURED_RUBRIC_MAX_CRITERIA,
  STRUCTURED_RUBRIC_MAX_LEVELS,
  STRUCTURED_RUBRIC_MIN_CRITERIA,
  STRUCTURED_RUBRIC_MIN_LEVELS,
  StructuredRubric,
  StructuredRubricCriterion,
  calculateSuggestedRubricScore,
} from '@upward-english/shared';
import { generateUuid } from './activity-editor-helpers';
import styles from '../activity-editor.module.css';

function buildExampleRubric(): StructuredRubric {
  return {
    criteria: [
      {
        id: generateUuid(),
        title: 'Claridad y pronunciación',
        levels: [
          {
            id: generateUuid(),
            label: 'Excelente',
            description: 'Se entiende con claridad en todo momento.',
            points: 5.0,
          },
          {
            id: generateUuid(),
            label: 'Bien',
            description: 'Se entiende con pausas o detalles menores.',
            points: 4.0,
          },
          {
            id: generateUuid(),
            label: 'En proceso',
            description: 'Requiere repetir algunas palabras clave.',
            points: 3.0,
          },
          {
            id: generateUuid(),
            label: 'Inicial',
            description: 'Necesita practicar pronunciación básica.',
            points: 1.5,
          },
        ],
      },
      {
        id: generateUuid(),
        title: 'Vocabulario de la unidad',
        levels: [
          {
            id: generateUuid(),
            label: 'Excelente',
            description: 'Usa con naturalidad las palabras trabajadas.',
            points: 5.0,
          },
          {
            id: generateUuid(),
            label: 'Bien',
            description: 'Incluye varias palabras de la unidad.',
            points: 4.0,
          },
          {
            id: generateUuid(),
            label: 'En proceso',
            description: 'Usa vocabulario muy básico o repetitivo.',
            points: 3.0,
          },
          {
            id: generateUuid(),
            label: 'Inicial',
            description: 'Incluye muy pocas palabras en inglés.',
            points: 1.5,
          },
        ],
      },
      {
        id: generateUuid(),
        title: 'Estructura gramatical',
        levels: [
          {
            id: generateUuid(),
            label: 'Excelente',
            description: 'Construye oraciones completas y correctas.',
            points: 5.0,
          },
          {
            id: generateUuid(),
            label: 'Bien',
            description: 'Presenta errores leves sin afectar el sentido.',
            points: 4.0,
          },
          {
            id: generateUuid(),
            label: 'En proceso',
            description: 'Requiere apoyo para ordenar sujeto y verbo.',
            points: 3.0,
          },
          {
            id: generateUuid(),
            label: 'Inicial',
            description: 'Usa palabras sueltas sin estructura clara.',
            points: 1.5,
          },
        ],
      },
    ],
  };
}

function createEmptyCriterion(): StructuredRubricCriterion {
  return {
    id: generateUuid(),
    title: '',
    levels: [
      { id: generateUuid(), label: 'Logrado', description: '', points: 5.0 },
      { id: generateUuid(), label: 'En proceso', description: '', points: 3.0 },
    ],
  };
}

export interface StructuredRubricBuilderProps {
  idPrefix: string;
  value: StructuredRubric | null;
  onChange: (next: StructuredRubric | null) => void;
  freeTextSlot: React.ReactNode;
}

export function StructuredRubricBuilder({
  idPrefix,
  value,
  onChange,
  freeTextSlot,
}: StructuredRubricBuilderProps) {
  const [mode, setMode] = useState<'free' | 'structured'>(
    value && value.criteria.length > 0 ? 'structured' : 'free',
  );
  const [previewSelections, setPreviewSelections] = useState<Record<string, string>>({});

  const previewSuggested = useMemo(() => {
    if (!value) return null;
    const list = Object.entries(previewSelections).map(([criterionId, levelId]) => ({
      criterionId,
      levelId,
    }));
    return calculateSuggestedRubricScore(value, list);
  }, [value, previewSelections]);

  const handleModeChange = (nextMode: 'free' | 'structured') => {
    setMode(nextMode);
    if (nextMode === 'structured' && !value) {
      onChange({ criteria: [createEmptyCriterion()] });
    }
  };

  const handleAddCriterion = () => {
    const current = value?.criteria ?? [];
    if (current.length >= STRUCTURED_RUBRIC_MAX_CRITERIA) return;
    onChange({ criteria: [...current, createEmptyCriterion()] });
  };

  const handleRemoveCriterion = (criterionId: string) => {
    const current = value?.criteria ?? [];
    if (current.length <= STRUCTURED_RUBRIC_MIN_CRITERIA) {
      onChange(null);
      setMode('free');
      return;
    }
    onChange({ criteria: current.filter((c) => c.id !== criterionId) });
  };

  const handleCriterionTitleChange = (criterionId: string, title: string) => {
    if (!value) return;
    onChange({
      criteria: value.criteria.map((c) => (c.id === criterionId ? { ...c, title } : c)),
    });
  };

  const handleAddLevel = (criterionId: string) => {
    if (!value) return;
    onChange({
      criteria: value.criteria.map((c) => {
        if (c.id !== criterionId || c.levels.length >= STRUCTURED_RUBRIC_MAX_LEVELS) return c;
        return {
          ...c,
          levels: [
            ...c.levels,
            { id: generateUuid(), label: '', description: '', points: 2.0 },
          ],
        };
      }),
    });
  };

  const handleRemoveLevel = (criterionId: string, levelId: string) => {
    if (!value) return;
    onChange({
      criteria: value.criteria.map((c) => {
        if (c.id !== criterionId || c.levels.length <= STRUCTURED_RUBRIC_MIN_LEVELS) return c;
        return { ...c, levels: c.levels.filter((l) => l.id !== levelId) };
      }),
    });
  };

  const handleUpdateLevel = (
    criterionId: string,
    levelId: string,
    patch: { label?: string; description?: string; points?: number },
  ) => {
    if (!value) return;
    onChange({
      criteria: value.criteria.map((c) => {
        if (c.id !== criterionId) return c;
        return {
          ...c,
          levels: c.levels.map((l) => (l.id === levelId ? { ...l, ...patch } : l)),
        };
      }),
    });
  };

  const criteria = value?.criteria ?? [];

  return (
    <div className={styles.field}>
      <div
        className={styles.sectionToolbar}
        role="group"
        aria-label="Modo de rúbrica"
        data-testid="teacher-rubric-mode-toggle"
      >
        <button
          type="button"
          className={mode === 'free' ? styles.rubricToggleActive : styles.rubricToggleInactive}
          aria-pressed={mode === 'free'}
          onClick={() => handleModeChange('free')}
        >
          Rúbrica en texto libre
        </button>
        <button
          type="button"
          className={mode === 'structured' ? styles.rubricToggleActive : styles.rubricToggleInactive}
          aria-pressed={mode === 'structured'}
          onClick={() => handleModeChange('structured')}
        >
          Rúbrica clicable por criterios
        </button>
      </div>

      {mode === 'free' ? (
        freeTextSlot
      ) : (
        <div className={styles.sectionBody}>
          <div className={styles.sectionToolbar}>
            <span className={`${styles.sectionHeading} ${styles.tabular}`}>
              Criterios ({criteria.length} / {STRUCTURED_RUBRIC_MAX_CRITERIA})
            </span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => {
                  onChange(buildExampleRubric());
                  setPreviewSelections({});
                }}
              >
                <Sparkles size={15} strokeWidth={1.75} aria-hidden="true" />
                <span>Cargar plantilla ejemplo</span>
              </button>
              <button
                type="button"
                className={styles.inlineAccentButton}
                data-testid="teacher-rubric-add-criterion"
                disabled={criteria.length >= STRUCTURED_RUBRIC_MAX_CRITERIA}
                onClick={handleAddCriterion}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                <span>Agregar criterio</span>
              </button>
            </div>
          </div>

          <p className={styles.helperText}>
            La rúbrica clicable convive con el texto libre y sugiere una nota editable (0,0–5,0) al calificar en /revision.
          </p>

          {criteria.map((criterion, cIdx) => (
            <div
              key={criterion.id}
              className={styles.itemCard}
              data-testid="teacher-rubric-criterion-card"
            >
              <div className={styles.itemCardHeader}>
                <span className={styles.itemTitle}>Criterio #{cIdx + 1}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveCriterion(criterion.id)}
                  className={styles.inlineDangerButton}
                  aria-label={`Eliminar criterio ${cIdx + 1}`}
                >
                  <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                  <span>Eliminar</span>
                </button>
              </div>

              <div className={styles.field}>
                <label htmlFor={`${idPrefix}-crit-${cIdx}`} className={styles.labelCompact}>
                  Título del criterio *
                </label>
                <input
                  id={`${idPrefix}-crit-${cIdx}`}
                  type="text"
                  maxLength={100}
                  value={criterion.title}
                  onChange={(e) => handleCriterionTitleChange(criterion.id, e.target.value)}
                  placeholder="Ej. Pronunciación y fluidez"
                  className={`${styles.input} ${styles.inputCompact}`}
                />
              </div>

              <div className={styles.sectionBody}>
                {criterion.levels.map((level, lIdx) => {
                  const isPreviewSelected = previewSelections[criterion.id] === level.id;
                  return (
                    <div key={level.id} className={styles.gridTwo}>
                      <div className={styles.field}>
                        <label
                          htmlFor={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-label`}
                          className={styles.labelCompact}
                        >
                          Nivel #{lIdx + 1} *
                        </label>
                        <input
                          id={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-label`}
                          type="text"
                          maxLength={60}
                          value={level.label}
                          onChange={(e) =>
                            handleUpdateLevel(criterion.id, level.id, { label: e.target.value })
                          }
                          placeholder="Ej. Excelente"
                          className={`${styles.input} ${styles.inputCompact}`}
                        />
                      </div>

                      <div className={styles.field}>
                        <label
                          htmlFor={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-pts`}
                          className={styles.labelCompact}
                        >
                          Puntaje (0,0–5,0) *
                        </label>
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                          <input
                            id={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-pts`}
                            type="number"
                            min={0}
                            max={5}
                            step={0.1}
                            value={level.points}
                            onChange={(e) => {
                              const parsed = Number.parseFloat(e.target.value);
                              if (!Number.isNaN(parsed)) {
                                handleUpdateLevel(criterion.id, level.id, {
                                  points: Math.min(5, Math.max(0, Math.round(parsed * 10) / 10)),
                                });
                              }
                            }}
                            className={`${styles.input} ${styles.inputCompact} ${styles.tabular}`}
                          />
                          <button
                            type="button"
                            className={
                              isPreviewSelected
                                ? styles.rubricToggleActive
                                : styles.rubricToggleInactive
                            }
                            aria-pressed={isPreviewSelected}
                            onClick={() =>
                              setPreviewSelections((prev) => ({
                                ...prev,
                                [criterion.id]: level.id,
                              }))
                            }
                          >
                            Probar
                          </button>
                          {criterion.levels.length > STRUCTURED_RUBRIC_MIN_LEVELS && (
                            <button
                              type="button"
                              className={styles.inlineDangerButton}
                              aria-label={`Eliminar nivel ${lIdx + 1} del criterio ${cIdx + 1}`}
                              onClick={() => handleRemoveLevel(criterion.id, level.id)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className={styles.field} style={{ gridColumn: '1 / -1' }}>
                        <label
                          htmlFor={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-desc`}
                          className={styles.labelCompact}
                        >
                          Descripción breve (opcional)
                        </label>
                        <input
                          id={`${idPrefix}-crit-${cIdx}-lvl-${lIdx}-desc`}
                          type="text"
                          maxLength={300}
                          value={level.description ?? ''}
                          onChange={(e) =>
                            handleUpdateLevel(criterion.id, level.id, {
                              description: e.target.value,
                            })
                          }
                          placeholder="Ej. Se expresa con claridad usando vocabulario de la unidad."
                          className={`${styles.input} ${styles.inputCompact}`}
                        />
                      </div>
                    </div>
                  );
                })}

                <button
                  type="button"
                  className={styles.secondaryButton}
                  data-testid="teacher-rubric-add-level"
                  disabled={criterion.levels.length >= STRUCTURED_RUBRIC_MAX_LEVELS}
                  onClick={() => handleAddLevel(criterion.id)}
                >
                  <Plus size={14} strokeWidth={2} aria-hidden="true" />
                  <span>Agregar nivel ({criterion.levels.length} / {STRUCTURED_RUBRIC_MAX_LEVELS})</span>
                </button>
              </div>
            </div>
          ))}

          <p className={styles.helperText} role="status">
            {previewSuggested !== null
              ? `Vista previa de puntaje sugerido: ${previewSuggested.toFixed(1).replace('.', ',')} / 5,0`
              : 'Pulsa «Probar» en un nivel de cada criterio para previsualizar el promedio sugerido.'}
          </p>

          {value && (
            <button
              type="button"
              className={styles.inlineDangerButton}
              onClick={() => {
                onChange(null);
                setPreviewSelections({});
                setMode('free');
              }}
            >
              Quitar rúbrica clicable
            </button>
          )}
        </div>
      )}
    </div>
  );
}
