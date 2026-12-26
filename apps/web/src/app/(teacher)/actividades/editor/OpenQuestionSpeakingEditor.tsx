'use client';

import React from 'react';
import { Info, Plus, Trash2 } from 'lucide-react';
import type { ActivityMediaSupport, StructuredRubric } from '@upward-english/shared';
import { generateUuid } from './activity-editor-helpers';
import { ActivityMediaSupportPicker } from './ActivityMediaSupportPicker';
import { StructuredRubricBuilder } from './StructuredRubricBuilder';
import { OqQuestionItem } from './types';
import styles from '../activity-editor.module.css';

interface OpenQuestionEditorProps {
  instructions: string;
  onInstructionsChange: (value: string) => void;
  questions: OqQuestionItem[];
  onQuestionsChange: React.Dispatch<React.SetStateAction<OqQuestionItem[]>>;
  structuredRubric?: StructuredRubric | null;
  onStructuredRubricChange?: (next: StructuredRubric | null) => void;
  showRubricToStudent?: boolean;
  onShowRubricToStudentChange?: (checked: boolean) => void;
  activityId?: string;
  headerMedia?: ActivityMediaSupport;
  onHeaderMediaChange?: (next: ActivityMediaSupport | undefined) => void;
  totalImagesCount?: number;
  totalAudiosCount?: number;
}

export function OpenQuestionEditor({
  instructions,
  onInstructionsChange,
  questions,
  onQuestionsChange,
  structuredRubric = null,
  onStructuredRubricChange,
  showRubricToStudent = false,
  onShowRubricToStudentChange,
  activityId,
  headerMedia,
  onHeaderMediaChange,
  totalImagesCount = 0,
  totalAudiosCount = 0,
}: OpenQuestionEditorProps) {
  return (
    <div className={styles.sectionBody}>
      <div className={styles.field}>
        <label htmlFor="oq-instructions" className={styles.label}>
          Instrucciones generales de la actividad (opcional)
        </label>
        <input
          id="oq-instructions"
          type="text"
          placeholder="Ej. Responde a las siguientes preguntas en inglés con oraciones completas."
          value={instructions}
          onChange={(e) => onInstructionsChange(e.target.value)}
          maxLength={2000}
          className={styles.input}
        />
      </div>

      {onHeaderMediaChange && (
        <ActivityMediaSupportPicker
          idPrefix="oq-header"
          label="Apoyo multimedia de la actividad (opcional)"
          activityId={activityId}
          value={headerMedia}
          onChange={onHeaderMediaChange}
          totalImagesCount={totalImagesCount}
          totalAudiosCount={totalAudiosCount}
          showGlobalCounter={true}
        />
      )}

      {onShowRubricToStudentChange && (
        <div className={styles.field}>
          <label htmlFor="oq-show-rubric" className={styles.checkboxLabel}>
            <input
              id="oq-show-rubric"
              type="checkbox"
              checked={showRubricToStudent}
              onChange={(e) => onShowRubricToStudentChange(e.target.checked)}
            />
            <span>Mostrar criterios al estudiante</span>
          </label>
          <p className={styles.helperText}>
            Si se activa, el alumno verá la rúbrica de cada pregunta antes de responder.
          </p>
        </div>
      )}

      <div className={styles.sectionToolbar}>
        <span className={`${styles.sectionHeading} ${styles.tabular}`}>
          Preguntas abiertas ({questions.length})
        </span>
        <button
          type="button"
          onClick={() =>
            onQuestionsChange((prev) => [
              ...prev,
              {
                id: generateUuid(),
                prompt: '',
                rubric: '',
                maxLength: '2000',
              },
            ])
          }
          className={styles.inlineAccentButton}
        >
          <Plus size={15} strokeWidth={2} aria-hidden="true" />
          Agregar otra pregunta
        </button>
      </div>

      {questions.map((q, idx) => (
        <div key={q.id || idx} className={styles.itemCard}>
          <div className={styles.itemCardHeader}>
            <span className={styles.itemTitle}>Pregunta #{idx + 1}</span>
            {questions.length > 1 && (
              <button
                type="button"
                onClick={() => onQuestionsChange((prev) => prev.filter((_, i) => i !== idx))}
                className={styles.inlineDangerButton}
                aria-label={`Eliminar pregunta ${idx + 1}`}
              >
                <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                Eliminar pregunta
              </button>
            )}
          </div>

          <div className={styles.field}>
            <label htmlFor={`oq-prompt-${idx}`} className={styles.labelCompact}>
              Consigna / Pregunta *
            </label>
            <textarea
              id={`oq-prompt-${idx}`}
              lang="en"
              rows={3}
              value={q.prompt}
              onChange={(e) =>
                onQuestionsChange((prev) =>
                  prev.map((item, i) =>
                    i === idx ? { ...item, prompt: e.target.value } : item,
                  ),
                )
              }
              maxLength={5000}
              placeholder="Escribe la consigna en inglés..."
              className={styles.textarea}
            />
          </div>

          <div className={styles.gridTwo}>
            <div className={styles.field}>
              <label htmlFor={`oq-rubric-${idx}`} className={styles.labelCompact}>
                Rúbrica (opcional)
              </label>
              <input
                id={`oq-rubric-${idx}`}
                type="text"
                value={q.rubric}
                onChange={(e) =>
                  onQuestionsChange((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, rubric: e.target.value } : item,
                    ),
                  )
                }
                maxLength={2000}
                placeholder="Ej. Vocabulario y tiempos verbales"
                className={`${styles.input} ${styles.inputCompact}`}
              />
            </div>

            <div className={styles.field}>
              <label htmlFor={`oq-max-len-${idx}`} className={styles.labelCompact}>
                Límite de caracteres
              </label>
              <input
                id={`oq-max-len-${idx}`}
                type="number"
                min="1"
                max="10000"
                value={q.maxLength}
                onChange={(e) =>
                  onQuestionsChange((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, maxLength: e.target.value } : item,
                    ),
                  )
                }
                className={`${styles.input} ${styles.inputCompact} ${styles.tabular}`}
              />
            </div>
          </div>

          {onHeaderMediaChange && (
            <ActivityMediaSupportPicker
              idPrefix={`oq-item-${idx}`}
              label={`Apoyo multimedia para pregunta ${idx + 1} (opcional)`}
              activityId={activityId}
              value={q.media}
              onChange={(next) =>
                onQuestionsChange((prev) =>
                  prev.map((item, i) => (i === idx ? { ...item, media: next } : item)),
                )
              }
              totalImagesCount={totalImagesCount}
              totalAudiosCount={totalAudiosCount}
            />
          )}
        </div>
      ))}

      {onStructuredRubricChange && (
        <StructuredRubricBuilder
          idPrefix="oq-rubric"
          value={structuredRubric}
          onChange={onStructuredRubricChange}
          freeTextSlot={
            <p className={styles.helperText}>
              Actualmente usas la rúbrica en texto libre definida dentro de cada pregunta. Puedes activar una rúbrica clicable sin perder el texto anterior.
            </p>
          }
        />
      )}
    </div>
  );
}

interface SpeakingEditorProps {
  prompt: string;
  onPromptChange: (value: string) => void;
  exampleUrl: string;
  onExampleUrlChange: (value: string) => void;
  maxDuration: string;
  onMaxDurationChange: (value: string) => void;
  rubric?: string;
  onRubricChange?: (value: string) => void;
  structuredRubric?: StructuredRubric | null;
  onStructuredRubricChange?: (next: StructuredRubric | null) => void;
  showRubricToStudent?: boolean;
  onShowRubricToStudentChange?: (checked: boolean) => void;
  activityId?: string;
  headerMedia?: ActivityMediaSupport;
  onHeaderMediaChange?: (next: ActivityMediaSupport | undefined) => void;
  totalImagesCount?: number;
  totalAudiosCount?: number;
}

export function SpeakingEditor({
  prompt,
  onPromptChange,
  exampleUrl,
  onExampleUrlChange,
  maxDuration,
  onMaxDurationChange,
  rubric = '',
  onRubricChange,
  structuredRubric = null,
  onStructuredRubricChange,
  showRubricToStudent = false,
  onShowRubricToStudentChange,
  activityId,
  headerMedia,
  onHeaderMediaChange,
  totalImagesCount = 0,
  totalAudiosCount = 0,
}: SpeakingEditorProps) {
  return (
    <div className={styles.sectionBody}>
      <div className={styles.calloutBanner} role="note">
        <div className={styles.bannerLead}>
          <Info size={18} strokeWidth={1.75} aria-hidden="true" />
          <p className={styles.bannerText}>
            Límites de grabación Speaking: mínimo fijo de 2 s, duración sugerida 120 s y
            tope máximo de 300 s. Guía orientativa por edad: Kids 15–45 s · Teens 30–90 s.
          </p>
        </div>
      </div>

      <div className={styles.field}>
        <label htmlFor="sp-prompt" className={styles.label}>
          Consigna de grabación *
        </label>
        <textarea
          id="sp-prompt"
          lang="en"
          rows={3}
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          maxLength={5000}
          className={styles.textarea}
        />
      </div>

      {onHeaderMediaChange && (
        <ActivityMediaSupportPicker
          idPrefix="sp-header"
          label="Apoyo multimedia (imagen y/o audio modelo en la plataforma)"
          activityId={activityId}
          value={headerMedia}
          onChange={onHeaderMediaChange}
          totalImagesCount={totalImagesCount}
          totalAudiosCount={totalAudiosCount}
          showGlobalCounter={true}
        />
      )}

      <div className={styles.field}>
        <label htmlFor="sp-url" className={styles.label}>
          URL externa de audio de ejemplo (HTTPS, opcional / respaldo legacy)
        </label>
        <input
          id="sp-url"
          type="url"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={exampleUrl}
          onChange={(e) => onExampleUrlChange(e.target.value)}
          placeholder="https://assets.upwardenglish.edu/samples/intro.mp3"
          className={styles.input}
        />
        <p className={styles.helperText}>
          Si subes o grabas un audio arriba, tus estudiantes escucharán ese audio con prioridad sobre esta URL externa.
        </p>
      </div>

      <div className={styles.gridTwo}>
        <div className={styles.field}>
          <label htmlFor="sp-min-dur" className={styles.label}>
            Duración mínima requerida
          </label>
          <input
            id="sp-min-dur"
            type="number"
            value={2}
            disabled
            readOnly
            className={`${styles.input} ${styles.tabular}`}
          />
          <p className={styles.helperText}>
            Fijo en 2 segundos según las especificaciones pedagógicas (RF-5).
          </p>
        </div>

        <div className={styles.field}>
          <label htmlFor="sp-max-dur" className={styles.label}>
            Duración máxima de grabación (segundos, 2-300)
          </label>
          <input
            id="sp-max-dur"
            type="number"
            inputMode="numeric"
            min="2"
            max="300"
            value={maxDuration}
            onChange={(e) => onMaxDurationChange(e.target.value)}
            className={`${styles.input} ${styles.tabular}`}
          />
          <p className={styles.helperText}>
            Sugerencia: 15–45 s para Kids (A1–A2) y 30–90 s para Teens (B1–B2), ampliable según la tarea.
          </p>
        </div>
      </div>

      {onRubricChange && onStructuredRubricChange ? (
        <StructuredRubricBuilder
          idPrefix="sp-rubric"
          value={structuredRubric}
          onChange={onStructuredRubricChange}
          freeTextSlot={
            <div className={styles.field}>
              <label htmlFor="sp-rubric" className={styles.label}>
                Criterios de evaluación (rúbrica, opcional)
              </label>
              <textarea
                id="sp-rubric"
                rows={3}
                maxLength={2000}
                value={rubric}
                onChange={(e) => onRubricChange(e.target.value)}
                placeholder="Ej. Pronunciación clara, vocabulario de la unidad y uso del tiempo verbal."
                className={styles.textarea}
              />
              <p className={styles.helperText}>
                La profesora siempre verá esta rúbrica en /revision.
              </p>
            </div>
          }
        />
      ) : onRubricChange ? (
        <div className={styles.field}>
          <label htmlFor="sp-rubric" className={styles.label}>
            Criterios de evaluación (rúbrica, opcional)
          </label>
          <textarea
            id="sp-rubric"
            rows={3}
            maxLength={2000}
            value={rubric}
            onChange={(e) => onRubricChange(e.target.value)}
            placeholder="Ej. Pronunciación clara, vocabulario de la unidad y uso del tiempo verbal."
            className={styles.textarea}
          />
          <p className={styles.helperText}>
            La profesora siempre verá esta rúbrica en /revision.
          </p>
        </div>
      ) : null}

      {onShowRubricToStudentChange && (
        <div className={styles.field}>
          <label htmlFor="sp-show-rubric" className={styles.checkboxLabel}>
            <input
              id="sp-show-rubric"
              type="checkbox"
              checked={showRubricToStudent}
              onChange={(e) => onShowRubricToStudentChange(e.target.checked)}
            />
            <span>Mostrar criterios al estudiante</span>
          </label>
          <p className={styles.helperText}>
            Si se activa y redactaste criterios, el estudiante los verá antes de grabar.
          </p>
        </div>
      )}
    </div>
  );
}
