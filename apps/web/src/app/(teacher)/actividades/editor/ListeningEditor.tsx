'use client';

import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Headphones,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  LISTENING_MAX_IMAGES,
  LISTENING_MAX_PLAYS_MAX,
  LISTENING_MAX_PLAYS_MIN,
  LISTENING_MAX_QUESTIONS,
  LISTENING_TRANSCRIPT_MAX_LENGTH,
  type ActivityMediaSupport,
} from '@upward-english/shared';
import { ActivityMediaSupportPicker } from './ActivityMediaSupportPicker';
import { generateUuid } from './activity-editor-helpers';
import type { ListeningFormQuestion } from './types';
import styles from '../activity-editor.module.css';

export interface ListeningEditorProps {
  activityId?: string;
  instructions: string;
  onInstructionsChange: (next: string) => void;
  headerMedia?: ActivityMediaSupport;
  onHeaderMediaChange: (next: ActivityMediaSupport | undefined) => void;
  maxPlays: string;
  onMaxPlaysChange: (next: string) => void;
  transcript: string;
  onTranscriptChange: (next: string) => void;
  showTranscriptAfterClose: boolean;
  onShowTranscriptAfterCloseChange: (next: boolean) => void;
  questions: ListeningFormQuestion[];
  onQuestionsChange: (next: ListeningFormQuestion[]) => void;
  totalImagesCount: number;
  totalAudiosCount: number;
  showAudioMissingWarning?: boolean;
}

function createMcQuestion(): ListeningFormQuestion {
  const opt1Id = generateUuid();
  const opt2Id = generateUuid();
  return {
    id: generateUuid(),
    kind: 'multiple_choice',
    prompt: '',
    options: [
      { id: opt1Id, text: '' },
      { id: opt2Id, text: '' },
    ],
    correctOptionId: opt1Id,
    explanation: '',
  };
}

function createTrueFalseQuestion(): ListeningFormQuestion {
  const trueId = generateUuid();
  const falseId = generateUuid();
  return {
    id: generateUuid(),
    kind: 'true_false',
    prompt: '',
    options: [
      { id: trueId, text: 'True' },
      { id: falseId, text: 'False' },
    ],
    correctOptionId: trueId,
    explanation: '',
  };
}

export function ListeningEditor({
  activityId,
  instructions,
  onInstructionsChange,
  headerMedia,
  onHeaderMediaChange,
  maxPlays,
  onMaxPlaysChange,
  transcript,
  onTranscriptChange,
  showTranscriptAfterClose,
  onShowTranscriptAfterCloseChange,
  questions,
  onQuestionsChange,
  totalImagesCount,
  totalAudiosCount,
  showAudioMissingWarning = false,
}: ListeningEditorProps) {
  const hasMainAudio = Boolean(headerMedia?.audioAssetId);

  const handleUpdateQuestion = (
    idx: number,
    patch: Partial<ListeningFormQuestion>,
  ) => {
    onQuestionsChange(
      questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    );
  };

  const handleMoveQuestion = (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const current = copy[idx];
    const other = copy[target];
    if (!current || !other) return;
    copy[idx] = other;
    copy[target] = current;
    onQuestionsChange(copy);
  };

  const handleRemoveQuestion = (idx: number) => {
    if (questions.length <= 1) return;
    onQuestionsChange(questions.filter((_, i) => i !== idx));
  };

  const handleOptionTextChange = (
    qIdx: number,
    optIdx: number,
    text: string,
  ) => {
    const question = questions[qIdx];
    if (!question) return;
    const nextOptions = question.options.map((opt, i) =>
      i === optIdx ? { ...opt, text } : opt,
    );
    handleUpdateQuestion(qIdx, { options: nextOptions });
  };

  const handleAddOption = (qIdx: number) => {
    const question = questions[qIdx];
    if (!question || question.kind !== 'multiple_choice' || question.options.length >= 6) {
      return;
    }
    handleUpdateQuestion(qIdx, {
      options: [...question.options, { id: generateUuid(), text: '' }],
    });
  };

  const handleRemoveOption = (qIdx: number, optIdx: number) => {
    const question = questions[qIdx];
    if (!question || question.kind !== 'multiple_choice' || question.options.length <= 2) {
      return;
    }
    const removed = question.options[optIdx];
    const nextOptions = question.options.filter((_, i) => i !== optIdx);
    const nextCorrect =
      removed && question.correctOptionId === removed.id
        ? (nextOptions[0]?.id ?? '')
        : question.correctOptionId;
    handleUpdateQuestion(qIdx, {
      options: nextOptions,
      correctOptionId: nextCorrect,
    });
  };

  const playLimitOptions = Array.from(
    { length: LISTENING_MAX_PLAYS_MAX - LISTENING_MAX_PLAYS_MIN + 1 },
    (_, i) => i + LISTENING_MAX_PLAYS_MIN,
  );

  return (
    <div className={styles.sectionBody} data-testid="teacher-listening-editor">
      <div className={styles.calloutBanner} role="note">
        <div className={styles.bannerLead}>
          <Headphones size={18} strokeWidth={1.75} aria-hidden="true" />
          <p className={styles.bannerText}>
            Sube o graba 1 audio principal y añade preguntas de opción múltiple o
            Verdadero / Falso. El puntaje (0,0–5,0) se calcula automáticamente en el
            servidor.
          </p>
        </div>
      </div>

      {showAudioMissingWarning && !hasMainAudio && (
        <div className={styles.errorBanner} role="alert" aria-live="polite">
          <div className={styles.bannerLead}>
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>
              Agrega un audio principal (grabado o en MP3/M4A) antes de publicar esta
              actividad de Listening.
            </p>
          </div>
        </div>
      )}

      <ActivityMediaSupportPicker
        idPrefix="listening-header"
        label="Audio principal de la actividad (obligatorio para publicar) e imagen de cabecera (opcional)"
        activityId={activityId}
        value={headerMedia}
        onChange={onHeaderMediaChange}
        totalImagesCount={totalImagesCount}
        totalAudiosCount={totalAudiosCount}
        maxAudios={1}
        audioPanelTitle="Audio principal de la actividad (2–180 s, máx. 5 MB)"
        showGlobalCounter={true}
      />

      <div className={styles.gridTwo}>
        <div className={styles.field}>
          <label htmlFor="listening-instructions" className={styles.label}>
            Instrucciones para el estudiante (opcional)
          </label>
          <textarea
            id="listening-instructions"
            rows={2}
            maxLength={2000}
            value={instructions}
            onChange={(e) => onInstructionsChange(e.target.value)}
            placeholder="Ej. Escucha el audio con atención y responde cada pregunta."
            className={styles.textarea}
          />
        </div>

        <div className={styles.field}>
          <label htmlFor="listening-max-plays" className={styles.label}>
            Límite de reproducciones
          </label>
          <select
            id="listening-max-plays"
            data-testid="teacher-listening-max-plays"
            value={maxPlays}
            onChange={(e) => onMaxPlaysChange(e.target.value)}
            className={styles.select}
          >
            <option value="">Ilimitadas (por defecto)</option>
            {playLimitOptions.map((n) => (
              <option key={n} value={String(n)}>
                {n} {n === 1 ? 'reproducción' : 'reproducciones'}
              </option>
            ))}
          </select>
          <p className={styles.helperText}>
            Si eliges un límite, pausar y reanudar la misma escucha no consume otra
            unidad.
          </p>
        </div>
      </div>

      <details className={styles.itemCard}>
        <summary className={styles.itemTitle}>
          Transcripción (opcional)
        </summary>
        <div className={`${styles.sectionBody} mt-3`}>
          <div className={styles.field}>
            <label htmlFor="listening-transcript" className={styles.labelCompact}>
              Texto de apoyo del audio (máx. {LISTENING_TRANSCRIPT_MAX_LENGTH} caracteres, sin HTML)
            </label>
            <textarea
              id="listening-transcript"
              data-testid="teacher-listening-transcript"
              rows={4}
              maxLength={LISTENING_TRANSCRIPT_MAX_LENGTH}
              lang="en"
              value={transcript}
              onChange={(e) => onTranscriptChange(e.target.value)}
              placeholder="Ej. Hello! Today I am going to tell you about my weekend..."
              className={styles.textarea}
            />
            <p className={`${styles.helperText} ${styles.tabular}`}>
              {transcript.length}/{LISTENING_TRANSCRIPT_MAX_LENGTH} caracteres
            </p>
          </div>

          <label className="flex items-start gap-2.5 cursor-pointer min-h-12 py-1">
            <input
              type="checkbox"
              data-testid="teacher-listening-show-transcript"
              checked={showTranscriptAfterClose}
              onChange={(e) => onShowTranscriptAfterCloseChange(e.target.checked)}
              className="mt-1 h-5 w-5 accent-[var(--teacher-primary,#a44c22)]"
            />
            <span className={styles.labelCompact}>
              Mostrar transcripción al alumno tras el cierre definitivo (oculta durante
              el intento y mientras haya reintento pendiente).
            </span>
          </label>
        </div>
      </details>

      <div className="space-y-3">
        <div className={styles.previewControlsRow}>
          <div>
            <h3 className={styles.sectionHeading}>
              Preguntas ({questions.length}/{LISTENING_MAX_QUESTIONS})
            </h3>
            <p className={`${styles.helperText} ${styles.tabular}`}>
              Imágenes: {totalImagesCount}/{LISTENING_MAX_IMAGES}
            </p>
          </div>
          <div className={styles.toolbarActions}>
            <button
              type="button"
              data-testid="teacher-listening-add-mc"
              disabled={questions.length >= LISTENING_MAX_QUESTIONS}
              onClick={() => onQuestionsChange([...questions, createMcQuestion()])}
              className={styles.secondaryButton}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              Agregar opción múltiple
            </button>
            <button
              type="button"
              data-testid="teacher-listening-add-tf"
              disabled={questions.length >= LISTENING_MAX_QUESTIONS}
              onClick={() =>
                onQuestionsChange([...questions, createTrueFalseQuestion()])
              }
              className={styles.secondaryButton}
            >
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" />
              Agregar Verdadero / Falso
            </button>
          </div>
        </div>

        {questions.map((question, qIdx) => (
          <div
            key={question.id}
            data-testid="teacher-listening-question-card"
            className={styles.itemCard}
          >
            <div className={styles.previewControlsRow}>
              <span className={styles.itemTitle}>
                Pregunta {qIdx + 1} ·{' '}
                {question.kind === 'true_false'
                  ? 'Verdadero / Falso'
                  : 'Opción múltiple'}
              </span>
              <div className={styles.toolbarActions}>
                <button
                  type="button"
                  aria-label={`Subir pregunta ${qIdx + 1}`}
                  disabled={qIdx === 0}
                  onClick={() => handleMoveQuestion(qIdx, -1)}
                  className={styles.secondaryButton}
                >
                  <ArrowUp size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Bajar pregunta ${qIdx + 1}`}
                  disabled={qIdx === questions.length - 1}
                  onClick={() => handleMoveQuestion(qIdx, 1)}
                  className={styles.secondaryButton}
                >
                  <ArrowDown size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label={`Eliminar pregunta ${qIdx + 1}`}
                  disabled={questions.length <= 1}
                  onClick={() => handleRemoveQuestion(qIdx)}
                  className={styles.secondaryButton}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className={styles.field}>
              <label
                htmlFor={`listening-q-${question.id}-prompt`}
                className={styles.labelCompact}
              >
                Enunciado de la pregunta *
              </label>
              <input
                id={`listening-q-${question.id}-prompt`}
                data-testid="teacher-listening-question-prompt"
                type="text"
                lang="en"
                maxLength={1000}
                value={question.prompt}
                onChange={(e) =>
                  handleUpdateQuestion(qIdx, { prompt: e.target.value })
                }
                placeholder={
                  question.kind === 'true_false'
                    ? 'Ej. Tom goes to the park on Sundays.'
                    : 'Ej. What does Tom eat for breakfast?'
                }
                className={styles.input}
              />
            </div>

            <fieldset className={styles.typeFieldset}>
              <legend className={styles.labelCompact}>
                Opciones (marca la respuesta correcta)
              </legend>
              <div className="space-y-2 mt-1">
                {question.options.map((opt, optIdx) => {
                  const isCorrect = question.correctOptionId === opt.id;
                  return (
                    <div
                      key={opt.id}
                      className="flex items-center gap-2 flex-wrap sm:flex-nowrap"
                    >
                      <label className="flex items-center gap-1.5 min-h-12 shrink-0 cursor-pointer">
                        <input
                          type="radio"
                          data-testid="teacher-listening-option-correct"
                          name={`listening-correct-${question.id}`}
                          checked={isCorrect}
                          onChange={() =>
                            handleUpdateQuestion(qIdx, { correctOptionId: opt.id })
                          }
                          aria-label={`Marcar opción ${optIdx + 1} como correcta en pregunta ${qIdx + 1}`}
                          className="h-5 w-5 accent-[var(--teacher-primary,#a44c22)]"
                        />
                        <span className="text-xs font-semibold">Correcta</span>
                      </label>
                      <input
                        type="text"
                        data-testid="teacher-listening-option-input"
                        lang="en"
                        maxLength={300}
                        readOnly={question.kind === 'true_false'}
                        value={opt.text}
                        onChange={(e) =>
                          handleOptionTextChange(qIdx, optIdx, e.target.value)
                        }
                        aria-label={`Opción ${optIdx + 1} de la pregunta ${qIdx + 1}`}
                        placeholder={`Opción ${optIdx + 1}`}
                        className={styles.input}
                      />
                      {question.kind === 'multiple_choice' && (
                        <button
                          type="button"
                          disabled={question.options.length <= 2}
                          aria-label={`Quitar opción ${optIdx + 1} de la pregunta ${qIdx + 1}`}
                          onClick={() => handleRemoveOption(qIdx, optIdx)}
                          className={styles.secondaryButton}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {question.kind === 'multiple_choice' &&
                question.options.length < 6 && (
                  <button
                    type="button"
                    onClick={() => handleAddOption(qIdx)}
                    className={`${styles.secondaryButton} mt-2`}
                  >
                    <Plus size={14} aria-hidden="true" />
                    Agregar opción
                  </button>
                )}
            </fieldset>

            <ActivityMediaSupportPicker
              idPrefix={`listening-q-${question.id}`}
              label="Imagen opcional para esta pregunta"
              activityId={activityId}
              value={question.media}
              onChange={(nextMedia) =>
                handleUpdateQuestion(qIdx, { media: nextMedia })
              }
              totalImagesCount={totalImagesCount}
              totalAudiosCount={totalAudiosCount}
              allowAudio={false}
              allowImage={true}
              showGlobalCounter={false}
            />

            <div className={styles.field}>
              <label
                htmlFor={`listening-q-${question.id}-explanation`}
                className={styles.labelCompact}
              >
                Explicación opcional («¿Por qué?» — se muestra tras el cierre definitivo)
              </label>
              <textarea
                id={`listening-q-${question.id}-explanation`}
                rows={2}
                maxLength={1000}
                value={question.explanation}
                onChange={(e) =>
                  handleUpdateQuestion(qIdx, { explanation: e.target.value })
                }
                placeholder="Ej. En el audio menciona que juega los sábados por la mañana."
                className={styles.textarea}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
