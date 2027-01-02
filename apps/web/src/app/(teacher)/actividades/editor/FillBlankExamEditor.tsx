'use client';

import React from 'react';
import { Plus, Scale, Trash2 } from 'lucide-react';
import type { ActivityMediaSupport } from '@upward-english/shared';
import { formatBlankPrompt } from '../../../../lib/blank-prompt';
import { ActivityMediaSupportPicker } from './ActivityMediaSupportPicker';
import { FormSentenceItem } from './types';
import styles from '../activity-editor.module.css';

interface NormalizedExamSummary {
  items: Array<{ id: string; weight: number }>;
}

export interface FillBlankExamEditorProps {
  isExam: boolean;
  instructions: string;
  onInstructionsChange: (value: string) => void;
  items: FormSentenceItem[];
  onAddSentence: () => void;
  onRemoveSentence: (idx: number) => void;
  onWeightChange?: (idx: number, value: string) => void;
  onBalanceWeights?: () => void;
  examWeightFormatted?: string;
  examNormalizedItems?: NormalizedExamSummary | null;
  recordPromptCursor: (key: string, el: HTMLTextAreaElement) => void;
  hasFriendlyBlankMarker: (prompt: string, blankIdx: number, blankId: string) => boolean;
  onPromptChange: (itemIdx: number, prompt: string) => void;
  onAddBlank: (itemIdx: number) => void;
  onInsertBlankMarker: (itemIdx: number, blankIdx: number) => void;
  onRemoveBlank: (itemIdx: number, blankIdx: number) => void;
  onAddOption: (itemIdx: number, blankIdx: number) => void;
  onRemoveOption: (itemIdx: number, blankIdx: number, optIdx: number) => void;
  onOptionTextChange: (itemIdx: number, blankIdx: number, optIdx: number, text: string) => void;
  onCorrectOptionChange: (itemIdx: number, blankIdx: number, optId: string) => void;
  onExplanationChange?: (itemIdx: number, explanation: string) => void;
  activityId?: string;
  headerMedia?: ActivityMediaSupport;
  onHeaderMediaChange?: (next: ActivityMediaSupport | undefined) => void;
  onItemMediaChange?: (itemIdx: number, next: ActivityMediaSupport | undefined) => void;
  totalImagesCount?: number;
  totalAudiosCount?: number;
}

export function FillBlankExamEditor({
  isExam,
  instructions,
  onInstructionsChange,
  items,
  onAddSentence,
  onRemoveSentence,
  onWeightChange,
  onBalanceWeights,
  examWeightFormatted,
  examNormalizedItems,
  recordPromptCursor,
  hasFriendlyBlankMarker,
  onPromptChange,
  onAddBlank,
  onInsertBlankMarker,
  onRemoveBlank,
  onAddOption,
  onRemoveOption,
  onOptionTextChange,
  onCorrectOptionChange,
  onExplanationChange,
  activityId,
  headerMedia,
  onHeaderMediaChange,
  onItemMediaChange,
  totalImagesCount = 0,
  totalAudiosCount = 0,
}: FillBlankExamEditorProps) {
  const prefix = isExam ? 'exam' : 'fb';

  return (
    <div className={styles.sectionBody}>
      <div className={styles.field}>
        <label htmlFor={isExam ? 'exam-instructions' : 'fb-instructions'} className={styles.label}>
          {isExam ? 'Instrucciones del examen (opcional)' : 'Instrucciones (opcional)'}
        </label>
        <input
          id={isExam ? 'exam-instructions' : 'fb-instructions'}
          type="text"
          value={instructions}
          onChange={(e) => onInstructionsChange(e.target.value)}
          maxLength={2000}
          placeholder={
            isExam
              ? 'Ej. Lee con atención cada oración y completa con la forma verbal correcta.'
              : 'Ej. Selecciona la opción correcta para completar la oración.'
          }
          className={styles.input}
        />
      </div>

      {onHeaderMediaChange && (
        <ActivityMediaSupportPicker
          idPrefix={`${prefix}-header`}
          label="Apoyo multimedia de la actividad (opcional)"
          activityId={activityId}
          value={headerMedia}
          onChange={onHeaderMediaChange}
          totalImagesCount={totalImagesCount}
          totalAudiosCount={totalAudiosCount}
          showGlobalCounter={true}
        />
      )}

      {isExam ? (
        <div className={styles.examWeightBar}>
          <div className={styles.examWeightMeta}>
            <h3 className={`${styles.sectionHeading} ${styles.tabular}`}>
              Oraciones del examen ({items.length})
            </h3>
            <p className={`${styles.helperText} ${styles.tabular}`}>
              Suma de pesos: <strong>{examWeightFormatted} %</strong> (Debe sumar 100,0 %
              para publicar)
            </p>
            {items.length < 2 && (
              <p className={styles.examWeightWarning} role="status">
                Se requieren al menos 2 oraciones para publicar el examen.
              </p>
            )}
            {examNormalizedItems && (
              <div className={styles.examNormList} aria-label="Normalización proporcional al 100 %">
                <span className={`${styles.labelCompact} ${styles.tabular}`}>
                  Normalización proporcional (100 %):
                </span>
                {examNormalizedItems.items.map((norm, nIdx) => (
                  <span key={norm.id} className={`${styles.examNormRow} ${styles.tabular}`}>
                    Oración {nIdx + 1}: {norm.weight.toFixed(1).replace('.', ',')} %
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className={styles.toolbarActions}>
            {onBalanceWeights && (
              <button
                type="button"
                onClick={onBalanceWeights}
                className={styles.secondaryButton}
              >
                <Scale size={15} strokeWidth={1.75} aria-hidden="true" />
                Balancear pesos
              </button>
            )}
            <button
              type="button"
              onClick={onAddSentence}
              className={styles.inlineAccentButton}
            >
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              Añadir oración
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.sectionToolbar}>
          <h3 className={`${styles.sectionHeading} ${styles.tabular}`}>
            Oraciones con huecos ({items.length})
          </h3>
          <button
            type="button"
            onClick={onAddSentence}
            className={styles.inlineAccentButton}
          >
            <Plus size={15} strokeWidth={2} aria-hidden="true" />
            Añadir oración
          </button>
        </div>
      )}

      {items.map((item, idx) => (
        <div key={item.id || idx} className={styles.itemCard}>
          <div className={styles.itemCardHeader}>
            {isExam ? (
              <h4 className={`${styles.itemTitle} ${styles.tabular}`}>
                Oración {idx + 1} (Peso: {(item.weight || '0').replace('.', ',')} %)
              </h4>
            ) : (
              <h4 className={styles.itemTitle}>Oración {idx + 1}</h4>
            )}
            {items.length > 1 && (
              <button
                type="button"
                onClick={() => onRemoveSentence(idx)}
                className={styles.inlineDangerButton}
                aria-label={`Eliminar oración ${idx + 1}`}
              >
                <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                Eliminar oración
              </button>
            )}
          </div>

          {isExam && onWeightChange && (
            <div className={styles.field}>
              <label htmlFor={`exam-w${idx + 1}`} className={styles.labelCompact}>
                Peso de la oración (0-100%):
              </label>
              <input
                id={`exam-w${idx + 1}`}
                aria-label={`Peso de la oración ${idx + 1}`}
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={item.weight ?? '0'}
                onChange={(e) => onWeightChange(idx, e.target.value)}
                className={`${styles.input} ${styles.inputCompact} ${styles.inputNumberShort} ${styles.tabular}`}
              />
            </div>
          )}

          <div className={styles.field}>
            <label htmlFor={`${prefix}-prompt-${idx}`} className={styles.labelCompact}>
              Texto de la oración (usa «Añadir hueco» o escribe <code>[espacio 1]</code> donde va el espacio):
            </label>
            <textarea
              id={`${prefix}-prompt-${idx}`}
              lang="en"
              aria-label={`Texto con hueco oración ${idx + 1}`}
              rows={2}
              value={item.prompt}
              onChange={(e) => {
                recordPromptCursor(`${prefix}-${idx}`, e.currentTarget);
                onPromptChange(idx, e.target.value);
              }}
              onClick={(e) => recordPromptCursor(`${prefix}-${idx}`, e.currentTarget)}
              onKeyUp={(e) => recordPromptCursor(`${prefix}-${idx}`, e.currentTarget)}
              onSelect={(e) => recordPromptCursor(`${prefix}-${idx}`, e.currentTarget)}
              className={styles.textarea}
            />
            <p className={styles.helperText}>
              Vista para el alumno:{' '}
              <strong lang="en">{formatBlankPrompt(item.prompt, item.blanks)}</strong>
            </p>
          </div>

          <div className={styles.sectionBody}>
            <div className={styles.sectionToolbar}>
              <span className={`${styles.labelCompact} ${styles.tabular}`}>
                Huecos de esta oración ({item.blanks.length})
              </span>
              <button
                type="button"
                onClick={() => onAddBlank(idx)}
                className={styles.inlineAccentButton}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Añadir hueco
              </button>
            </div>

            {item.blanks.map((blank, bIdx) => (
              <div key={blank.id || bIdx} className={styles.blankCard}>
                <div className={styles.blankHeader}>
                  <div className={styles.blankTitleGroup}>
                    <span className={styles.itemTitle}>Espacio {bIdx + 1}</span>
                    <span className={styles.blankIdCode}>[espacio {bIdx + 1}]</span>
                    {!hasFriendlyBlankMarker(item.prompt, bIdx, blank.id) && (
                      <button
                        type="button"
                        onClick={() => onInsertBlankMarker(idx, bIdx)}
                        className={styles.inlineAccentButton}
                      >
                        Insertar en oración
                      </button>
                    )}
                  </div>
                  {item.blanks.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveBlank(idx, bIdx)}
                      className={styles.inlineDangerButton}
                      aria-label={`Eliminar espacio ${bIdx + 1} de oración ${idx + 1}`}
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      Eliminar espacio
                    </button>
                  )}
                </div>

                <div className={styles.sectionBody}>
                  <div className={styles.sectionToolbar}>
                    <span className={`${styles.labelCompact} ${styles.tabular}`}>
                      Opciones ({blank.options.length}/6):
                    </span>
                    {blank.options.length < 6 && (
                      <button
                        type="button"
                        onClick={() => onAddOption(idx, bIdx)}
                        className={styles.inlineAccentButton}
                      >
                        <Plus size={14} strokeWidth={2} aria-hidden="true" />
                        Opción
                      </button>
                    )}
                  </div>

                  <div className={styles.optionsGrid}>
                    {blank.options.map((opt, oIdx) => (
                      <div key={opt.id || oIdx} className={styles.optionRow}>
                        <input
                          type="text"
                          lang="en"
                          aria-label={`Opción ${oIdx + 1} espacio ${bIdx + 1} oración ${idx + 1}`}
                          placeholder={`Opción ${oIdx + 1}`}
                          value={opt.text}
                          onChange={(e) => onOptionTextChange(idx, bIdx, oIdx, e.target.value)}
                          className={`${styles.input} ${styles.inputCompact} ${styles.optionInput}`}
                        />
                        <label className={styles.correctRadioLabel}>
                          <input
                            type="radio"
                            name={`correct-${prefix}-${item.id || idx}-${blank.id || bIdx}`}
                            aria-label={`Marcar opción ${oIdx + 1} como correcta para espacio ${bIdx + 1} oración ${idx + 1}`}
                            checked={blank.correctOptionId === opt.id}
                            onChange={() => onCorrectOptionChange(idx, bIdx, opt.id)}
                          />
                          Correcta
                        </label>
                        {blank.options.length > 2 && (
                          <button
                            type="button"
                            onClick={() => onRemoveOption(idx, bIdx, oIdx)}
                            className={styles.iconDangerButton}
                            aria-label={`Eliminar opción ${oIdx + 1} de espacio ${bIdx + 1} oración ${idx + 1}`}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {onItemMediaChange && (
            <ActivityMediaSupportPicker
              idPrefix={`${prefix}-item-${idx}`}
              label={`Apoyo multimedia para oración ${idx + 1} (opcional)`}
              activityId={activityId}
              value={item.media}
              onChange={(next) => onItemMediaChange(idx, next)}
              totalImagesCount={totalImagesCount}
              totalAudiosCount={totalAudiosCount}
            />
          )}

          {onExplanationChange && (
            <div className={styles.field}>
              <label htmlFor={`${prefix}-explanation-${idx}`} className={styles.labelCompact}>
                Explicación posterior al cierre (opcional)
              </label>
              <textarea
                id={`${prefix}-explanation-${idx}`}
                rows={2}
                maxLength={1000}
                value={item.explanation ?? ''}
                onChange={(e) => onExplanationChange(idx, e.target.value)}
                placeholder="Ej. Usamos «does not» en presente simple con «she/he/it»."
                className={styles.textarea}
              />
              <p className={styles.helperText}>
                Se mostrará al estudiante únicamente cuando cierre la asignación definitivamente sin reintentos pendientes.
              </p>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
