'use client';

import React from 'react';
import {
  AlertTriangle,
  Check,
  CircleAlert,
  ClipboardCheck,
  Download,
  Lock,
  Mic,
  Star,
} from 'lucide-react';
import {
  ActivityType,
  AttemptReviewDetailView,
  FeedbackSnippetView,
  RubricSelection,
  STICKERS,
  STICKER_CODES,
  StickerCode,
} from '@upward-english/shared';
import { ErrorState } from '../../../../components/error-state';
import { getActivityTypeLabel } from '../../../../lib/activity-labels';
import { formatBlankPrompt } from '../../../../lib/blank-prompt';
import styles from '../revision.module.css';
import {
  formatBogotaDateTime,
  formatDurationSeconds,
  formatScore,
} from './revision-helpers';
import { TeacherReviewAudioRecorder } from './TeacherReviewAudioRecorder';
import { SpeedGraderBar } from './SpeedGraderBar';
import { FeedbackSnippetsBar } from './FeedbackSnippetsBar';
import { RubricSelectorPanel } from './RubricSelectorPanel';
import { PortfolioHighlightBox } from './PortfolioHighlightBox';

export interface RevisionInspectorPanelProps {
  mobilePane: 'list' | 'inspector';
  isLoadingDetail: boolean;
  isDetailError: boolean;
  detail: AttemptReviewDetailView | null;
  audioUrl: string | null;
  audioWarning: boolean;
  audioFormat: 'converted' | 'raw' | null;
  audioDurationSeconds: number | null;
  teacherAudioUrl: string | null;
  teacherAudioWarning: boolean;
  pendingTeacherAudioId: string | null | undefined;
  isTeacherAudioBusy: boolean;
  maxDurationSec: number | null;
  scoreInput: string;
  commentInput: string;
  selectedStickers: StickerCode[];
  rubricSelections: RubricSelection[];
  allowRetry: boolean;
  retryExtendUntil: string;
  scoreFieldError: string | null;
  commentFieldError: string | null;
  stickerLimitNotice: string;
  snippetNotice: string;
  snippets: FeedbackSnippetView[];
  snippetsTotal: number;
  snippetsMaxLimit: number;
  isLoadingSnippets: boolean;
  parsedScorePreview: number | null;
  isManualActivity: boolean;
  isRetryExpiredWithoutDate: boolean;
  isSubmitting: boolean;
  activeTab: 'pending' | 'graded';
  speedGraderIndex: number;
  speedGraderTotal: number;
  hasPrev: boolean;
  hasNext: boolean;
  scoreHintId: string;
  scoreErrorId: string;
  commentErrorId: string;
  scoreInputRef: React.RefObject<HTMLInputElement | null>;
  commentInputRef: React.RefObject<HTMLTextAreaElement | null>;
  onRetryDetail: () => void;
  onSubmitReview: (e: React.FormEvent) => void;
  onSaveAndNext: () => void;
  onPrevAttempt: () => void;
  onNextAttempt: () => void;
  onDownloadAudio: () => void;
  onScoreInputChange: (value: string) => void;
  onCommentInputChange: (value: string) => void;
  onCommentSelectionChange?: (start: number, end: number) => void;
  onInsertSnippet: (snippet: FeedbackSnippetView) => void;
  onOpenManageSnippets: () => void;
  onSelectRubricLevel: (criterionId: string, levelId: string) => void;
  onClearRubricCriterion: (criterionId: string) => void;
  onPendingTeacherAudioChange: (next: string | null | undefined) => void;
  onTeacherAudioBusyChange: (isBusy: boolean) => void;
  onToggleSticker: (code: StickerCode) => void;
  onAllowRetryChange: (checked: boolean) => void;
  onRetryExtendUntilChange: (value: string) => void;
}

export function RevisionInspectorPanel({
  mobilePane,
  isLoadingDetail,
  isDetailError,
  detail,
  audioUrl,
  audioWarning,
  audioFormat,
  audioDurationSeconds,
  teacherAudioUrl,
  teacherAudioWarning,
  pendingTeacherAudioId,
  isTeacherAudioBusy,
  maxDurationSec,
  scoreInput,
  commentInput,
  selectedStickers,
  rubricSelections,
  allowRetry,
  retryExtendUntil,
  scoreFieldError,
  commentFieldError,
  stickerLimitNotice,
  snippetNotice,
  snippets,
  snippetsTotal,
  snippetsMaxLimit,
  isLoadingSnippets,
  parsedScorePreview,
  isManualActivity,
  isRetryExpiredWithoutDate,
  isSubmitting,
  activeTab,
  speedGraderIndex,
  speedGraderTotal,
  hasPrev,
  hasNext,
  scoreHintId,
  scoreErrorId,
  commentErrorId,
  scoreInputRef,
  commentInputRef,
  onRetryDetail,
  onSubmitReview,
  onSaveAndNext,
  onPrevAttempt,
  onNextAttempt,
  onDownloadAudio,
  onScoreInputChange,
  onCommentInputChange,
  onCommentSelectionChange,
  onInsertSnippet,
  onOpenManageSnippets,
  onSelectRubricLevel,
  onClearRubricCriterion,
  onPendingTeacherAudioChange,
  onTeacherAudioBusyChange,
  onToggleSticker,
  onAllowRetryChange,
  onRetryExtendUntilChange,
}: RevisionInspectorPanelProps) {
  return (
    <section
      aria-label="Inspector de evaluación"
      className={`${styles.inspectorColumn} ${mobilePane === 'list' ? styles.paneHiddenOnMobile : ''}`}
    >
      {isLoadingDetail ? (
        <div className={styles.inspectorCard} role="status">
          <span className="sr-only">Cargando detalle del intento…</span>
          <div className={styles.skeletonStack}>
            <div className={styles.skeleton} />
            <div className={`${styles.skeleton} ${styles.skeletonTall}`} />
          </div>
        </div>
      ) : isDetailError && !detail ? (
        <ErrorState
          variant="teacher"
          editorial
          message="No pudimos cargar el detalle de esta entrega."
          onRetry={onRetryDetail}
        />
      ) : !detail ? (
        <div className={styles.emptyCard}>
          <span className={styles.emptyIcon} aria-hidden="true">
            <ClipboardCheck size={22} strokeWidth={1.75} />
          </span>
          <h2 className={styles.emptyTitle}>Selecciona una entrega</h2>
          <p className={styles.emptyDesc}>
            Elige un intento de la lista para escuchar o leer la respuesta del estudiante y registrar tu calificación.
          </p>
        </div>
      ) : (
        <div className={styles.inspectorCard}>
          <SpeedGraderBar
            currentIndex={speedGraderIndex}
            total={speedGraderTotal}
            hasPrev={hasPrev}
            hasNext={hasNext}
            isBusy={isSubmitting || isTeacherAudioBusy}
            onPrev={onPrevAttempt}
            onNext={onNextAttempt}
          />
          <form onSubmit={onSubmitReview} className={styles.form} noValidate>
            <div className={styles.inspectorHead}>
              <div className={styles.inspectorHeadLeft}>
                <div className={styles.attemptEyebrow}>
                  <span className={styles.tabular}>
                    Intento #{detail.attempt.attemptNumber}
                  </span>
                  <span className={styles.typePill}>
                    {getActivityTypeLabel(detail.activity.type)}
                  </span>
                </div>
                <h2 className={styles.inspectorTitle} lang="en">
                  {detail.activity.title}
                </h2>
                <p className={styles.inspectorMeta}>
                  Estudiante: <strong>{detail.student.displayName}</strong> ·{' '}
                  {detail.group.name} ·{' '}
                  {detail.student.ageSegment === 'kids' ? 'Kids' : 'Teens'}
                </p>
              </div>

              {detail.attempt.status === 'graded' && detail.attempt.score !== null && (
                <div className={styles.scoreSummaryBox}>
                  <span className={styles.scoreSummaryValue}>
                    {formatScore(detail.attempt.score)}
                  </span>
                  <span className={styles.scoreSummaryScale}>de 5,0</span>
                  <div
                    className={styles.starsRow}
                    role="img"
                    aria-label={`Calificación: ${detail.attempt.stars} estrellas`}
                  >
                    {[1, 2, 3].map((star) => (
                      <Star
                        key={star}
                        size={16}
                        strokeWidth={1.75}
                        fill={star <= detail.attempt.stars ? 'currentColor' : 'none'}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {detail.activity.type === ActivityType.speaking && (
              <div className={styles.audioCard}>
                <div className={styles.audioHead}>
                  <div className={styles.audioTitleGroup}>
                    <span className={styles.audioTitle}>
                      <Mic size={17} strokeWidth={1.75} aria-hidden="true" />
                      <span>Grabación de Speaking</span>
                    </span>
                    <span className={styles.audioMeta}>
                      Duración: {formatDurationSeconds(audioDurationSeconds)}
                      {maxDurationSec ? ` / ${formatDurationSeconds(maxDurationSec)}` : ''} ·{' '}
                      {audioFormat === 'raw' ? 'Audio original' : 'MP4/AAC'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={onDownloadAudio}
                    disabled={
                      !detail.mediaAsset || detail.mediaAsset.status === 'deleted'
                    }
                    className={styles.downloadButton}
                  >
                    <Download size={16} strokeWidth={1.75} aria-hidden="true" />
                    <span>Descargar audio</span>
                  </button>
                </div>

                {detail.mediaAsset?.status === 'deleted' ? (
                  <div className={styles.audioDeletedNote}>
                    El audio cumplió los 30 días de retención tras la calificación y fue eliminado automáticamente de la nube. La calificación y el comentario se conservan.
                  </div>
                ) : audioUrl ? (
                  <>
                    <audio controls className={styles.audioElement} src={audioUrl}>
                      Tu navegador no soporta el reproductor de audio. Usa el botón Descargar audio.
                    </audio>
                    {audioWarning && (
                      <div className={styles.warningCallout} role="status">
                        <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          El audio original no pudo convertirse a MP4 estándar. Si tu navegador no lo reproduce directamente, usa el botón Descargar audio.
                        </span>
                      </div>
                    )}
                  </>
                ) : (
                  <p className={styles.audioDeletedNote}>
                    Audio no disponible para reproducción en línea. Puedes usar Descargar audio si el archivo sigue vigente.
                  </p>
                )}

                <p className={styles.retentionNote}>
                  Retención en la nube: disponible hasta 30 días después de calificar
                  {detail.mediaAsset?.retentionUntil
                    ? ` (expira el ${formatBogotaDateTime(detail.mediaAsset.retentionUntil) ?? detail.mediaAsset.retentionUntil})`
                    : ''}
                  . La nota y el comentario se conservan tras la eliminación del archivo.
                </p>

                {detail.mediaAsset?.status === 'ready' && (
                  <PortfolioHighlightBox
                    mediaId={detail.mediaAsset.id}
                    studentId={detail.student.id}
                    isHighlighted={Boolean(detail.mediaAsset.isPortfolioHighlight)}
                    initialNote={detail.mediaAsset.portfolioNote ?? null}
                    retentionUntil={detail.mediaAsset.retentionUntil ?? null}
                    studentPortfolioCount={detail.studentPortfolioCount ?? 0}
                  />
                )}
              </div>
            )}

            <div className={styles.itemsSection}>
              <h3 className={styles.sectionHeading}>
                Respuestas del estudiante y guía docente
              </h3>

              {detail.items.length === 0 ? (
                <p className={styles.scoreHint}>
                  Sin ítems adicionales para mostrar en este intento.
                </p>
              ) : (
                detail.items.map((it, idx) => {
                  const isSpeakingItem = detail.activity.type === ActivityType.speaking;
                  const isMultiItem = detail.items.length > 1;
                  const rawAnswer = isMultiItem
                    ? detail.answers[it.id]
                    : (detail.answers[it.id] ??
                      detail.answers['text'] ??
                      detail.answers[detail.activity.id]);

                  let displayAnswer: string | null = null;
                  if (rawAnswer !== undefined && rawAnswer !== null) {
                    if (typeof rawAnswer === 'object' && 'text' in rawAnswer) {
                      const textVal = Reflect.get(rawAnswer, 'text');
                      displayAnswer =
                        textVal !== null && textVal !== undefined ? String(textVal) : '';
                    } else if (typeof rawAnswer === 'object') {
                      displayAnswer = JSON.stringify(rawAnswer, null, 2);
                    } else {
                      displayAnswer = String(rawAnswer);
                    }
                  }

                  const promptText = it.prompt
                    ? formatBlankPrompt(it.prompt)
                    : it.question ?? null;

                  return (
                    <div key={it.id || idx} className={styles.itemCard}>
                      {promptText && (
                        <p className={styles.itemPrompt} lang="en">
                          {promptText}
                        </p>
                      )}

                      <div>
                        <span className={styles.answerBlockLabel}>
                          {isSpeakingItem ? 'Entrega de Speaking:' : 'Respuesta del alumno:'}
                        </span>
                        <div
                          className={styles.answerBox}
                          lang={
                            !isSpeakingItem &&
                            displayAnswer !== null &&
                            displayAnswer.trim().length > 0
                              ? 'en'
                              : undefined
                          }
                        >
                          {isSpeakingItem
                            ? 'Grabación de voz entregada (reproduce o descarga el audio en el reproductor superior).'
                            : displayAnswer !== null && displayAnswer.trim().length > 0
                              ? displayAnswer
                              : '(Sin respuesta registrada)'}
                        </div>
                      </div>

                      {it.rubricText && (
                        <div className={styles.rubricBox}>
                          <strong>Rúbrica / Criterio:</strong> {it.rubricText}
                          {it.showRubricToStudent && (
                            <span className={styles.visibleStudentBadge}>
                              Visible para el estudiante
                            </span>
                          )}
                        </div>
                      )}

                      {it.correctAnswer != null && (
                        <div className={styles.modelAnswerBox}>
                          <strong>Respuesta modelo / correcta:</strong>{' '}
                          <span lang="en">
                            {typeof it.correctAnswer === 'object'
                              ? JSON.stringify(it.correctAnswer)
                              : String(it.correctAnswer)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {detail.attemptHistory.length > 1 && (
              <details className={styles.historyDetails}>
                <summary className={styles.tabular}>
                  Historial de intentos ({detail.attemptHistory.length})
                </summary>
                <ul className={styles.historyList}>
                  {detail.attemptHistory.map((h) => (
                    <li key={h.attemptId} className={styles.tabular}>
                      Intento #{h.attemptNumber}:{' '}
                      {h.score !== null ? `${formatScore(h.score)} / 5,0` : 'Por revisar'}
                      {h.gradedAt
                        ? ` · calificado el ${formatBogotaDateTime(h.gradedAt) ?? h.gradedAt}`
                        : ''}
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {detail.structuredRubric && (
              <RubricSelectorPanel
                rubric={detail.structuredRubric}
                selections={rubricSelections}
                isGraded={detail.attempt.status === 'graded'}
                onSelectLevel={onSelectRubricLevel}
                onClearCriterion={onClearRubricCriterion}
              />
            )}

            <div className={styles.fieldGroup}>
              {detail.attempt.status === 'pending_review' ? (
                <label htmlFor="score-input" className={styles.fieldLabel}>
                  Calificación (0,0 – 5,0)
                </label>
              ) : (
                <span className={styles.fieldLabel}>Calificación (0,0 – 5,0)</span>
              )}

              {detail.attempt.status === 'pending_review' ? (
                <>
                  <div className={styles.scoreRow}>
                    <input
                      ref={scoreInputRef}
                      id="score-input"
                      type="text"
                      inputMode="decimal"
                      value={scoreInput}
                      onChange={(e) => onScoreInputChange(e.target.value)}
                      placeholder="Ej. 4,5"
                      required
                      aria-invalid={scoreFieldError ? 'true' : 'false'}
                      aria-describedby={
                        scoreFieldError ? `${scoreHintId} ${scoreErrorId}` : scoreHintId
                      }
                      className={styles.scoreInput}
                    />
                    <span className={styles.scoreHint}>sobre 5,0</span>
                    {parsedScorePreview !== null && (
                      <span
                        className={styles.statusBadge}
                        data-tone={parsedScorePreview >= 3 ? 'ok' : 'warm'}
                      >
                        {parsedScorePreview >= 3
                          ? 'Aprobado (≥ 3,0)'
                          : 'Por debajo del umbral (< 3,0)'}
                      </span>
                    )}
                  </div>
                  <p id={scoreHintId} className={styles.scoreHint}>
                    Acepta un decimal (ej. 4,5). Umbral de aprobación: 3,0.
                  </p>
                  {scoreFieldError && (
                    <p id={scoreErrorId} className={styles.fieldError}>
                      <CircleAlert size={15} aria-hidden="true" />
                      <span>{scoreFieldError}</span>
                    </p>
                  )}
                </>
              ) : (
                <div
                  className={styles.immutableScoreBox}
                  data-testid="teacher-review-immutable-score"
                >
                  <span className={styles.immutableScoreBadge}>
                    <Lock size={15} strokeWidth={1.75} aria-hidden="true" />
                    <span>Calificación inmutable:</span>
                    <span>
                      {detail.attempt.score !== null
                        ? formatScore(detail.attempt.score)
                        : '—'}{' '}
                      / 5,0
                    </span>
                  </span>
                  <p className={styles.immutableScoreNote}>
                    Calificación bloqueada tras la primera revisión. Puedes actualizar el comentario y los stickers en cualquier momento.
                  </p>
                </div>
              )}
            </div>

            <div className={styles.fieldGroup}>
              <div className={styles.fieldLabelRow}>
                <label htmlFor="comment-input" className={styles.fieldLabel}>
                  <span>Comentario de retroalimentación</span>
                  <span
                    className={styles.requirementBadge}
                    data-required={isManualActivity ? 'true' : undefined}
                  >
                    {isManualActivity ? 'Obligatorio' : 'Opcional'}
                  </span>
                </label>
              </div>

              <FeedbackSnippetsBar
                snippets={snippets}
                total={snippetsTotal}
                maxLimit={snippetsMaxLimit}
                isLoading={isLoadingSnippets}
                noticeMessage={snippetNotice}
                onInsertSnippet={onInsertSnippet}
                onOpenManageModal={onOpenManageSnippets}
              />

              <textarea
                ref={commentInputRef}
                id="comment-input"
                rows={4}
                maxLength={2000}
                value={commentInput}
                onChange={(e) => {
                  onCommentInputChange(e.target.value);
                  onCommentSelectionChange?.(e.target.selectionStart, e.target.selectionEnd);
                }}
                onSelect={(e) =>
                  onCommentSelectionChange?.(
                    e.currentTarget.selectionStart,
                    e.currentTarget.selectionEnd,
                  )
                }
                onBlur={(e) =>
                  onCommentSelectionChange?.(
                    e.currentTarget.selectionStart,
                    e.currentTarget.selectionEnd,
                  )
                }
                aria-invalid={commentFieldError ? 'true' : 'false'}
                aria-describedby={commentFieldError ? commentErrorId : undefined}
                placeholder="Escribe palabras de aliento o correcciones específicas para el estudiante..."
                className={`${styles.control} ${styles.textarea}`}
              />

              <p className={styles.scoreHint}>
                Sugerencia pedagógica (3 partes): destaca un logro concreto, señala una corrección puntual y propone el siguiente paso. Usa con moderación 1–2 stickers coherentes.
              </p>

              <div className={styles.counterRow}>
                {commentFieldError ? (
                  <p id={commentErrorId} className={styles.fieldError}>
                    <CircleAlert size={15} aria-hidden="true" />
                    <span>{commentFieldError}</span>
                  </p>
                ) : (
                  <span />
                )}
                <span className={styles.tabular}>
                  {commentInput.length} / 2000 caracteres
                </span>
              </div>
            </div>

            {detail.activity.type !== ActivityType.game && (
              <TeacherReviewAudioRecorder
                attemptId={detail.attempt.attemptId}
                existingAudio={detail.review?.teacherAudio ?? null}
                existingAudioUrl={teacherAudioUrl}
                existingAudioWarning={teacherAudioWarning}
                pendingAudioAssetId={pendingTeacherAudioId}
                onPendingAudioChange={onPendingTeacherAudioChange}
                onBusyChange={onTeacherAudioBusyChange}
              />
            )}

            <fieldset className={styles.stickerFieldset}>
              <legend className={styles.stickerLegend}>
                Stickers de celebración y ánimo (hasta 3)
              </legend>
              <div className={styles.stickerLegendRow}>
                <span className={styles.stickerCounter}>
                  Seleccionados: {selectedStickers.length} / 3
                </span>
              </div>

              <div className={styles.stickerGrid}>
                {STICKER_CODES.map((code) => {
                  const st = STICKERS[code];
                  const isSelected = selectedStickers.includes(code);
                  const isDimmed = !isSelected && selectedStickers.length >= 3;

                  return (
                    <button
                      key={code}
                      type="button"
                      aria-pressed={isSelected}
                      data-dimmed={isDimmed ? 'true' : undefined}
                      onClick={() => onToggleSticker(code)}
                      className={styles.stickerBtn}
                    >
                      <span className={styles.stickerEmoji} aria-hidden="true">
                        {st.emoji}
                      </span>
                      <span className={styles.stickerLabel}>{st.label}</span>
                      {isSelected && (
                        <Check
                          size={16}
                          strokeWidth={2.25}
                          className={styles.stickerCheck}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <p role="status" aria-live="polite" className={styles.stickerLive}>
                {stickerLimitNotice}
              </p>
            </fieldset>

            {detail.activity.type !== ActivityType.game && (
              <div className={styles.retryCard}>
                <div className={styles.retryHeader}>
                  <div className={styles.retryText}>
                    <span className={styles.retryTitle}>Habilitar nuevo intento</span>
                    <span className={styles.retrySubtitle}>
                      Autoriza un intento adicional (#{detail.attempt.attemptNumber + 1}) para este estudiante en esta asignación.
                    </span>
                  </div>

                  {detail.attempt.retryGrantedAt ? (
                    <span className={styles.retryGrantedPill}>
                      <Check size={15} strokeWidth={2.25} aria-hidden="true" />
                      <span>
                        Nuevo intento habilitado
                        {detail.attempt.effectiveDueAt
                          ? ` · límite efectivo: ${formatBogotaDateTime(detail.attempt.effectiveDueAt) ?? detail.attempt.effectiveDueAt}`
                          : ''}
                      </span>
                    </span>
                  ) : (
                    <label htmlFor="allow-retry-toggle" className={styles.switchWrap}>
                      <input
                        id="allow-retry-toggle"
                        name="allowRetry"
                        role="switch"
                        aria-label="Permitir nuevo intento al estudiante"
                        type="checkbox"
                        checked={allowRetry}
                        onChange={(e) => onAllowRetryChange(e.target.checked)}
                        className={styles.switchInput}
                      />
                      <span className={styles.switchTrack} aria-hidden="true" />
                    </label>
                  )}
                </div>

                {allowRetry && !detail.attempt.retryGrantedAt && (
                  <div className={styles.retryExtendBlock}>
                    <label htmlFor="extend-date" className={styles.filterLabel}>
                      Extender fecha límite hasta (hora Colombia, opcional)
                    </label>
                    <input
                      id="extend-date"
                      type="datetime-local"
                      value={retryExtendUntil}
                      onChange={(e) => onRetryExtendUntilChange(e.target.value)}
                      className={`${styles.control} ${styles.dateInput} ${styles.tabular}`}
                    />

                    {isRetryExpiredWithoutDate && (
                      <div className={styles.warningCallout} role="status">
                        <AlertTriangle size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>
                          La asignación ya cerró. Si no defines una nueva fecha límite, el estudiante no podrá iniciar este nuevo intento.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className={styles.submitFooter}>
              <p className={styles.privacyNote}>
                Al guardar la primera calificación, enviaremos un correo al alumno avisando que su revisión está lista (sin incluir la nota ni el texto del comentario).
              </p>
              <div className={styles.submitActionsRow}>
                {activeTab === 'pending' && detail.attempt.status === 'pending_review' && (
                  <button
                    type="button"
                    data-testid="teacher-review-save-and-next"
                    disabled={isSubmitting || isTeacherAudioBusy}
                    onClick={onSaveAndNext}
                    className={styles.saveAndNextButton}
                  >
                    {isSubmitting ? 'Guardando…' : 'Guardar y pasar a la siguiente'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSubmitting || isTeacherAudioBusy}
                  className={styles.submitButton}
                >
                  {isSubmitting ? 'Guardando…' : 'Guardar revisión y retroalimentación'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
