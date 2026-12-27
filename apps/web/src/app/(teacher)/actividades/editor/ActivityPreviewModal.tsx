'use client';

import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { ActivityMediaSupport, ActivityType, GamePublicConfig, Level } from '@upward-english/shared';
import { formatBlankPrompt } from '../../../../lib/blank-prompt';
import { ACTIVITY_TYPE_LABELS as activityTypeLabels } from '../../../../lib/activity-labels';
import { ActivityMediaBlock } from '../../../../components/activity-media-block';
import { ActivityAudioPlayer } from '../../../../components/activity-audio-player';
import { AccessibleModal } from '../../../../components/ui/modal';

const GameRenderer = lazy(() => import('../../../../components/activities/GameRenderer'));
import {
  FormSentenceItem,
  GameMechanicType,
  ListeningFormQuestion,
  OqQuestionItem,
  isGameAnswerKey,
  isGamePublicConfig,
} from './types';
import styles from '../activity-editor.module.css';

interface ActivityPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  previewTheme: 'kids' | 'teens';
  onPreviewThemeChange: (theme: 'kids' | 'teens') => void;
  type: ActivityType;
  level: Level;
  title: string;
  fbItems: FormSentenceItem[];
  examItems: FormSentenceItem[];
  oqInstructions: string;
  oqQuestions: OqQuestionItem[];
  spPrompt: string;
  spMaxDuration: string;
  headerMedia?: ActivityMediaSupport;
  listeningInstructions?: string;
  listeningMaxPlays?: number | null;
  listeningQuestions?: ListeningFormQuestion[];
  gameMechanic: GameMechanicType;
  buildPreviewPayload: () => { config: unknown; answerKey: unknown };
}

export function ActivityPreviewModal({
  isOpen,
  onClose,
  previewTheme,
  onPreviewThemeChange,
  type,
  level,
  title,
  fbItems,
  examItems,
  oqInstructions,
  oqQuestions,
  spPrompt,
  spMaxDuration,
  headerMedia,
  listeningInstructions,
  listeningMaxPlays = null,
  listeningQuestions = [],
  gameMechanic,
  buildPreviewPayload,
}: ActivityPreviewModalProps) {
  const [previewSoundEnabled, setPreviewSoundEnabled] = useState(previewTheme === 'kids');
  const [previewPlaysUsed, setPreviewPlaysUsed] = useState(0);
  const [previewListeningAnswers, setPreviewListeningAnswers] = useState<Record<string, string>>({});
  const userToggledSoundRef = useRef(false);
  const buildPreviewPayloadRef = useRef(buildPreviewPayload);
  buildPreviewPayloadRef.current = buildPreviewPayload;

  const previewGameConfig = useMemo<GamePublicConfig | null>(() => {
    if (!isOpen || type !== ActivityType.game) return null;
    try {
      const payload = buildPreviewPayloadRef.current();
      if (!payload || !isGamePublicConfig(payload.config) || !isGameAnswerKey(payload.answerKey)) {
        return null;
      }
      return {
        ...payload.config,
        answerKey: payload.answerKey,
      };
    } catch {
      return null;
    }
  }, [isOpen, type, gameMechanic]);

  useEffect(() => {
    if (!userToggledSoundRef.current) {
      setPreviewSoundEnabled(previewTheme === 'kids');
    }
  }, [previewTheme]);

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={onClose}
      title="Previsualización Docente"
      description="Vista previa: no se guardan respuestas (ENG-039). Modo interactivo de prueba sin alterar métricas."
      maxWidthClass="max-w-3xl"
      dialogClassName={styles.previewDialog}
    >
      <div className={styles.sectionBody}>
        <div className={styles.previewControlsRow}>
          {type === ActivityType.game && (
            <button
              type="button"
              aria-pressed={previewSoundEnabled}
              aria-label={
                previewSoundEnabled
                  ? 'Sonido activo: pulsar para silenciar efectos'
                  : 'Silencio: pulsar para activar efectos de sonido'
              }
              onClick={() => {
                userToggledSoundRef.current = true;
                setPreviewSoundEnabled((prev) => !prev);
              }}
              className={styles.previewSoundBtn}
            >
              {previewSoundEnabled ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
              <span>{previewSoundEnabled ? 'Sonido activo' : 'Silencio'}</span>
            </button>
          )}
          <div
            className={styles.themeToggleGroup}
            role="group"
            aria-label="Selector de tema para previsualización"
          >
            <button
              type="button"
              aria-pressed={previewTheme === 'kids'}
              data-active={previewTheme === 'kids' ? 'kids' : undefined}
              onClick={() => onPreviewThemeChange('kids')}
              className={styles.themeToggleBtn}
            >
              Kids
            </button>
            <button
              type="button"
              aria-pressed={previewTheme === 'teens'}
              data-active={previewTheme === 'teens' ? 'teens' : undefined}
              onClick={() => onPreviewThemeChange('teens')}
              className={styles.themeToggleBtn}
            >
              Teens
            </button>
          </div>
        </div>

        <div
          className={`${styles.previewStage} ${
            previewTheme === 'kids' ? styles.previewStageKids : styles.previewStageTeens
          }`}
          data-theme={previewTheme}
        >
          <div className={styles.previewMetaRow}>
            <span className={styles.previewLevelPill}>Nivel {level}</span>
            <span className={styles.previewTypeTag}>{activityTypeLabels[type]}</span>
          </div>
          <h3 lang={title ? 'en' : undefined} className={styles.previewTitle}>
            {title || 'Actividad sin título'}
          </h3>

          {type === ActivityType.fill_blank && (
            <div className={styles.previewContentBox}>
              {headerMedia && (
                <ActivityMediaBlock
                  media={headerMedia}
                  isKids={previewTheme === 'kids'}
                  previewMode={true}
                />
              )}
              <p className={`${styles.labelCompact} ${styles.tabular}`}>
                Oraciones con huecos ({fbItems.length})
              </p>
              {fbItems.map((it, idx) => (
                <div key={it.id || idx} className={styles.previewItemRow}>
                  {it.media && (
                    <ActivityMediaBlock
                      media={it.media}
                      isKids={previewTheme === 'kids'}
                      previewMode={true}
                    />
                  )}
                  <p lang="en" className={styles.bannerText}>
                    {idx + 1}. {formatBlankPrompt(it.prompt, it.blanks)}
                  </p>
                  {it.blanks.map((b, bIdx) => (
                    <div key={b.id || bIdx} className={styles.previewBlankGroup}>
                      <p className={styles.labelCompact}>Espacio {bIdx + 1}:</p>
                      <div className={styles.toolbarActions}>
                        {b.options.map((opt) => (
                          <span
                            key={opt.id}
                            lang="en"
                            className={`${styles.previewOptionChip} ${
                              opt.id === b.correctOptionId ? styles.previewOptionChipCorrect : ''
                            }`}
                          >
                            {opt.text} {opt.id === b.correctOptionId ? '✓' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {type === ActivityType.speaking && (
            <div className={styles.previewContentBox}>
              {headerMedia && (
                <ActivityMediaBlock
                  media={headerMedia}
                  isKids={previewTheme === 'kids'}
                  previewMode={true}
                />
              )}
              <p lang="en" className={styles.itemTitle}>
                {spPrompt || 'Pronuncia la frase en voz alta'}
              </p>
              <p className={`${styles.helperText} ${styles.tabular}`}>
                Grabadora de voz simulada (2 a {spMaxDuration || '120'} segundos)
              </p>
            </div>
          )}

          {type === ActivityType.open_question && (
            <div className={styles.previewContentBox}>
              {headerMedia && (
                <ActivityMediaBlock
                  media={headerMedia}
                  isKids={previewTheme === 'kids'}
                  previewMode={true}
                />
              )}
              {oqInstructions && (
                <div className={styles.calloutBanner}>
                  <p className={styles.bannerText}>
                    <strong>Instrucciones:</strong> {oqInstructions}
                  </p>
                </div>
              )}
              {oqQuestions.map((q, idx) => (
                <div key={q.id || idx} className={styles.itemCard}>
                  <p className={styles.itemTitle}>
                    {oqQuestions.length > 1 ? `Pregunta ${idx + 1}:` : 'Consigna:'}
                  </p>
                  {q.media && (
                    <ActivityMediaBlock
                      media={q.media}
                      isKids={previewTheme === 'kids'}
                      previewMode={true}
                    />
                  )}
                  <p lang="en" className={styles.bannerText}>
                    {q.prompt || 'Sin consigna'}
                  </p>
                  {q.rubric && (
                    <p className={styles.helperText}>Rúbrica: {q.rubric}</p>
                  )}
                  <textarea
                    disabled
                    aria-label={`Vista previa respuesta pregunta ${idx + 1}`}
                    placeholder="Aquí el alumno escribirá su respuesta..."
                    className={styles.textarea}
                    rows={2}
                  />
                </div>
              ))}
            </div>
          )}

          {type === ActivityType.exam && (
            <div className={styles.previewContentBox}>
              {headerMedia && (
                <ActivityMediaBlock
                  media={headerMedia}
                  isKids={previewTheme === 'kids'}
                  previewMode={true}
                />
              )}
              <p className={`${styles.labelCompact} ${styles.tabular}`}>
                Ítems ponderados del examen ({examItems.length})
              </p>
              {examItems.map((it, idx) => (
                <div key={it.id || idx} className={styles.previewItemRow}>
                  {it.media && (
                    <ActivityMediaBlock
                      media={it.media}
                      isKids={previewTheme === 'kids'}
                      previewMode={true}
                    />
                  )}
                  <p lang="en" className={styles.bannerText}>
                    {idx + 1}. {formatBlankPrompt(it.prompt, it.blanks)}{' '}
                    <span className={`${styles.versionText} ${styles.tabular}`}>
                      ({(it.weight || '0').replace('.', ',')}%)
                    </span>
                  </p>
                  {it.blanks.map((b, bIdx) => (
                    <div key={b.id || bIdx} className={styles.previewBlankGroup}>
                      <p className={styles.labelCompact}>Espacio {bIdx + 1}:</p>
                      <div className={styles.toolbarActions}>
                        {b.options.map((opt) => (
                          <span
                            key={opt.id}
                            lang="en"
                            className={`${styles.previewOptionChip} ${
                              opt.id === b.correctOptionId ? styles.previewOptionChipCorrect : ''
                            }`}
                          >
                            {opt.text} {opt.id === b.correctOptionId ? '✓' : ''}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {type === ActivityType.listening && (
            <div className={styles.previewContentBox}>
              {listeningInstructions && (
                <div className={styles.calloutBanner}>
                  <p className={styles.bannerText}>{listeningInstructions}</p>
                </div>
              )}
              {headerMedia?.imageUrl && (
                <ActivityMediaBlock
                  media={{ imageAssetId: headerMedia.imageAssetId, imageAlt: headerMedia.imageAlt, imageUrl: headerMedia.imageUrl }}
                  isKids={previewTheme === 'kids'}
                  previewMode={true}
                />
              )}
              {headerMedia?.audioAssetId && (
                <div className="space-y-2">
                  <ActivityAudioPlayer
                    assetId={headerMedia.audioAssetId}
                    initialUrl={headerMedia.audioUrl}
                    durationSeconds={headerMedia.audioDurationSeconds}
                    isConverted={headerMedia.audioIsConverted ?? true}
                    transcodeFailed={headerMedia.audioTranscodeFailed ?? false}
                    isKids={previewTheme === 'kids'}
                    previewMode={true}
                    maxPlays={listeningMaxPlays}
                    playsUsed={previewPlaysUsed}
                    onPlayStart={() => setPreviewPlaysUsed((prev) => prev + 1)}
                  />
                  {listeningMaxPlays !== null && (
                    <div className={styles.previewControlsRow}>
                      <span className={styles.helperText} role="status" aria-live="polite">
                        Reproducciones usadas: {previewPlaysUsed} de {listeningMaxPlays}
                      </span>
                      <button
                        type="button"
                        data-testid="teacher-listening-preview-reset-plays"
                        onClick={() => setPreviewPlaysUsed(0)}
                        className={styles.secondaryButton}
                      >
                        Reiniciar contador
                      </button>
                    </div>
                  )}
                </div>
              )}
              {!headerMedia?.audioAssetId && (
                <p className={styles.helperText}>
                  Agrega un audio principal en el editor para probar la reproducción.
                </p>
              )}
              <div className="space-y-3 mt-2">
                {listeningQuestions.map((q, qIdx) => (
                  <fieldset key={q.id || qIdx} className={styles.itemCard}>
                    <legend className={`${styles.itemTitle} rounded-lg bg-white px-2`} lang="en">
                      {qIdx + 1}. {q.prompt || 'Pregunta sin enunciado'}
                    </legend>
                    {q.media?.imageUrl && (
                      <ActivityMediaBlock
                        media={q.media}
                        isKids={previewTheme === 'kids'}
                        previewMode={true}
                      />
                    )}
                    <div className="space-y-1.5 mt-2">
                      {q.options.map((opt) => {
                        const checked = previewListeningAnswers[q.id] === opt.id;
                        return (
                          <label
                            key={opt.id}
                            className="flex items-center gap-2 min-h-12 px-3 rounded-xl border border-amber-200 bg-white cursor-pointer"
                          >
                            <input
                              type="radio"
                              name={`preview-listening-${q.id}`}
                              checked={checked}
                              onChange={() =>
                                setPreviewListeningAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: opt.id,
                                }))
                              }
                            />
                            <span lang="en">{opt.text || 'Opción sin texto'}</span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            </div>
          )}

          {type === ActivityType.game && (
            previewGameConfig ? (
              <div className={styles.previewContentBox}>
                <Suspense
                  fallback={
                    <p className={styles.helperText} role="status">
                      Cargando previsualización interactiva…
                    </p>
                  }
                >
                  <GameRenderer
                    config={previewGameConfig}
                    previewMode={true}
                    theme={previewTheme}
                    soundEnabled={previewSoundEnabled}
                  />
                </Suspense>
              </div>
            ) : (
              <div className={styles.previewContentBox}>
                <p className={styles.itemTitle}>Previsualización de {gameMechanic}</p>
                <p className={styles.helperText}>
                  Completa los campos requeridos de la mecánica para interactuar con la
                  previsualización.
                </p>
              </div>
            )
          )}
        </div>

        <div className={styles.previewCloseRow}>
          <button
            type="button"
            onClick={onClose}
            className={styles.previewCloseButton}
          >
            Cerrar previsualización
          </button>
        </div>
      </div>
    </AccessibleModal>
  );
}
