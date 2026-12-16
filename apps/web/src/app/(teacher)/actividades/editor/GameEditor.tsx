'use client';

import React, { useMemo } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { Level } from '@upward-english/shared';
import { generateUuid } from './activity-editor-helpers';
import { GameVisualPicker } from './GameVisualPicker';
import {
  DragObjectItem,
  DragTargetItem,
  GameMechanicType,
  MatchPairItem,
  MemoryPairItem,
  OrderWordsSentenceItem,
  TimedQuestionItem,
  VisualMediaRef,
  isGameMechanicType,
} from './types';
import styles from '../activity-editor.module.css';

export interface GameEditorProps {
  activityId?: string;
  isEditing: boolean;
  level?: Level;
  instructions?: string;
  onInstructionsChange?: (value: string) => void;
  gameMechanic: GameMechanicType;
  onGameMechanicChange: (mechanic: GameMechanicType) => void;
  orderWordsSentences: OrderWordsSentenceItem[];
  onOrderWordsChange: (next: OrderWordsSentenceItem[]) => void;
  matchPairs: MatchPairItem[];
  onMatchPairsChange: (next: MatchPairItem[]) => void;
  dragTargets: DragTargetItem[];
  onDragTargetsChange: (next: DragTargetItem[]) => void;
  dragObjects: DragObjectItem[];
  onDragObjectsChange: (next: DragObjectItem[]) => void;
  memoryPairs: MemoryPairItem[];
  onMemoryPairsChange: (next: MemoryPairItem[]) => void;
  timedChoiceLimit: string;
  onTimedChoiceLimitChange: (limit: string) => void;
  timedQuestions: TimedQuestionItem[];
  onTimedQuestionsChange: (next: TimedQuestionItem[]) => void;
}

export function GameEditor({
  activityId,
  isEditing,
  level,
  instructions = '',
  onInstructionsChange,
  gameMechanic,
  onGameMechanicChange,
  orderWordsSentences,
  onOrderWordsChange,
  matchPairs,
  onMatchPairsChange,
  dragTargets,
  onDragTargetsChange,
  dragObjects,
  onDragObjectsChange,
  memoryPairs,
  onMemoryPairsChange,
  timedChoiceLimit,
  onTimedChoiceLimitChange,
  timedQuestions,
  onTimedQuestionsChange,
}: GameEditorProps) {
  const isEnglishGuidelineLevel = level === Level.B1 || level === Level.B2;

  const totalImagesCount = useMemo(() => {
    const ids = new Set<string>();
    const addIfPresent = (id?: string) => {
      if (id) ids.add(id);
    };
    if (gameMechanic === 'order_words') {
      orderWordsSentences.forEach((s) => addIfPresent(s.imageAssetId));
    } else if (gameMechanic === 'match') {
      matchPairs.forEach((p) => {
        addIfPresent(p.leftImageAssetId);
        addIfPresent(p.rightImageAssetId);
      });
    } else if (gameMechanic === 'drag_drop') {
      dragTargets.forEach((t) => addIfPresent(t.imageAssetId));
      dragObjects.forEach((o) => addIfPresent(o.imageAssetId));
    } else if (gameMechanic === 'memory') {
      memoryPairs.forEach((p) => {
        addIfPresent(p.card1ImageAssetId);
        addIfPresent(p.card2ImageAssetId);
      });
    } else if (gameMechanic === 'timed_choice') {
      timedQuestions.forEach((q) => {
        addIfPresent(q.promptImageAssetId);
        addIfPresent(q.opt1ImageAssetId);
        addIfPresent(q.opt2ImageAssetId);
      });
    }
    return ids.size;
  }, [
    gameMechanic,
    orderWordsSentences,
    matchPairs,
    dragTargets,
    dragObjects,
    memoryPairs,
    timedQuestions,
  ]);

  const toVisualFields = (v: VisualMediaRef) => ({
    icon: v.icon,
    imageAssetId: v.imageAssetId,
    imageUrl: v.imageUrl,
  });

  return (
    <div className={styles.sectionBody}>
      {onInstructionsChange && (
        <div className={styles.field}>
          <label htmlFor="game-instructions" className={styles.label}>
            Consigna para el estudiante (opcional)
          </label>
          <input
            id="game-instructions"
            type="text"
            lang={isEnglishGuidelineLevel ? 'en' : 'es'}
            maxLength={2000}
            value={instructions}
            onChange={(e) => onInstructionsChange(e.target.value)}
            placeholder={
              isEnglishGuidelineLevel
                ? 'Ej. Match each word with its definition before time runs out.'
                : 'Ej. Une cada palabra en inglés con su traducción al español.'
            }
            className={styles.input}
          />
          <p className={styles.helperText}>
            {isEnglishGuidelineLevel
              ? 'Guía pedagógica (B1–B2): redacta la consigna en inglés claro.'
              : 'Guía pedagógica (A1–A2): redacta la consigna en español claro.'}
          </p>
        </div>
      )}

      {isEditing && (
        <div className={styles.field}>
          <label htmlFor="game-mechanic" className={styles.label}>
            Mecánica del microjuego (no modificable tras creación)
          </label>
          <select
            id="game-mechanic"
            value={gameMechanic}
            disabled={isEditing}
            onChange={(e) => {
              if (isGameMechanicType(e.target.value)) onGameMechanicChange(e.target.value);
            }}
            className={styles.select}
          >
            <option value="order_words">Ordenar palabras (Order words)</option>
            <option value="match">Emparejar (Match)</option>
            <option value="drag_drop">Arrastrar y soltar (Drag &amp; drop)</option>
            <option value="memory">Memoria (Memory)</option>
            <option value="timed_choice">Opción contra reloj (Timed choice)</option>
          </select>
          <p className={styles.helperText}>
            <Lock size={14} strokeWidth={1.75} aria-hidden="true" />
            La mecánica de un microjuego no se puede cambiar después de su creación.
          </p>
        </div>
      )}

      {gameMechanic === 'order_words' && (
        <div className={styles.mechanicPanel}>
          <div className={styles.sectionToolbar}>
            <div>
              <h3 className={`${styles.sectionHeading} ${styles.tabular}`}>
                Oraciones a ordenar ({orderWordsSentences.length})
              </h3>
              <p className={styles.helperText}>
                Cada oración debe tener al menos 2 palabras separadas por espacios.
              </p>
            </div>
            {orderWordsSentences.length < 50 && (
              <button
                type="button"
                onClick={() =>
                  onOrderWordsChange([
                    ...orderWordsSentences,
                    { id: generateUuid(), text: '' },
                  ])
                }
                className={styles.inlineAccentButton}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Añadir oración
              </button>
            )}
          </div>

          {orderWordsSentences.map((sentence, idx) => {
            const wordCount = sentence.text.trim().split(/\s+/).filter(Boolean).length;
            return (
              <div key={sentence.id || idx} className={styles.itemCard}>
                <div className={styles.itemCardHeader}>
                  <h4 className={styles.itemTitle}>Oración {idx + 1}</h4>
                  {orderWordsSentences.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        onOrderWordsChange(
                          orderWordsSentences.filter((_, i) => i !== idx),
                        )
                      }
                      className={styles.inlineDangerButton}
                      aria-label={`Eliminar oración ${idx + 1}`}
                    >
                      <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                      Eliminar oración
                    </button>
                  )}
                </div>
                <div className={styles.field}>
                  <label htmlFor={`order-words-${idx}`} className={styles.labelCompact}>
                    Palabras de la oración {idx + 1} *
                  </label>
                  <input
                    id={`order-words-${idx}`}
                    lang="en"
                    type="text"
                    value={sentence.text}
                    onChange={(e) =>
                      onOrderWordsChange(
                        orderWordsSentences.map((item, i) =>
                          i === idx ? { ...item, text: e.target.value } : item,
                        ),
                      )
                    }
                    placeholder="Ej. The dog plays in the garden"
                    className={styles.input}
                  />
                  <p className={`${styles.helperText} ${styles.tabular}`}>
                    {wordCount} {wordCount === 1 ? 'palabra' : 'palabras'} (el alumno las
                    recibirá desordenadas para organizarlas en el orden exacto).
                  </p>
                  <GameVisualPicker
                    label={`oración ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: sentence.icon,
                      imageAssetId: sentence.imageAssetId,
                      imageUrl: sentence.imageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onOrderWordsChange(
                        orderWordsSentences.map((item, i) =>
                          i === idx ? { ...item, ...toVisualFields(nextVisual) } : item,
                        ),
                      )
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {gameMechanic === 'match' && (
        <div className={styles.mechanicPanel}>
          <div className={styles.sectionToolbar}>
            <div>
              <h3 className={styles.sectionHeading}>Parejas a emparejar</h3>
              <p className={styles.helperText}>Mínimo 2 parejas.</p>
            </div>
            <button
              type="button"
              onClick={() => onMatchPairsChange([...matchPairs, { leftText: '', rightText: '' }])}
              className={styles.inlineAccentButton}
            >
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              Añadir pareja
            </button>
          </div>
          <div className={styles.pairList}>
            {matchPairs.map((pair, idx) => (
              <div key={pair.leftId || idx} className={styles.pairRow}>
                <div className={styles.pairItemCell}>
                  <input
                    id={`match-pair-left-${idx}`}
                    lang="en"
                    aria-label={`Elemento izquierdo pareja ${idx + 1}`}
                    type="text"
                    placeholder="Elemento izquierdo (ej. Apple)"
                    value={pair.leftText}
                    onChange={(e) =>
                      onMatchPairsChange(
                        matchPairs.map((p, i) =>
                          i === idx ? { ...p, leftText: e.target.value } : p,
                        ),
                      )
                    }
                    className={`${styles.input} ${styles.inputCompact}`}
                  />
                  <GameVisualPicker
                    label={`elemento izquierdo pareja ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: pair.leftIcon,
                      imageAssetId: pair.leftImageAssetId,
                      imageUrl: pair.leftImageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onMatchPairsChange(
                        matchPairs.map((p, i) =>
                          i === idx
                            ? {
                                ...p,
                                leftIcon: nextVisual.icon,
                                leftImageAssetId: nextVisual.imageAssetId,
                                leftImageUrl: nextVisual.imageUrl,
                              }
                            : p,
                        ),
                      )
                    }
                  />
                </div>
                <span className={styles.pairConnector} aria-hidden="true">
                  ↔
                </span>
                <div className={styles.pairItemCell}>
                  <input
                    id={`match-pair-right-${idx}`}
                    aria-label={`Elemento derecho pareja ${idx + 1}`}
                    type="text"
                    placeholder="Elemento derecho (ej. Manzana)"
                    value={pair.rightText}
                    onChange={(e) =>
                      onMatchPairsChange(
                        matchPairs.map((p, i) =>
                          i === idx ? { ...p, rightText: e.target.value } : p,
                        ),
                      )
                    }
                    className={`${styles.input} ${styles.inputCompact}`}
                  />
                  <GameVisualPicker
                    label={`elemento derecho pareja ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: pair.rightIcon,
                      imageAssetId: pair.rightImageAssetId,
                      imageUrl: pair.rightImageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onMatchPairsChange(
                        matchPairs.map((p, i) =>
                          i === idx
                            ? {
                                ...p,
                                rightIcon: nextVisual.icon,
                                rightImageAssetId: nextVisual.imageAssetId,
                                rightImageUrl: nextVisual.imageUrl,
                              }
                            : p,
                        ),
                      )
                    }
                  />
                </div>
                <button
                  type="button"
                  disabled={matchPairs.length <= 2}
                  onClick={() => onMatchPairsChange(matchPairs.filter((_, i) => i !== idx))}
                  className={styles.iconDangerButton}
                  title="Eliminar pareja"
                  aria-label={`Eliminar pareja ${idx + 1}`}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {gameMechanic === 'drag_drop' && (
        <div className={styles.mechanicPanel}>
          <div className={styles.sectionBody}>
            <div className={styles.sectionToolbar}>
              <div>
                <h3 className={styles.sectionHeading}>Categorías / Destinos</h3>
                <p className={styles.helperText}>Mínimo 2 destinos.</p>
              </div>
              <button
                type="button"
                onClick={() => onDragTargetsChange([...dragTargets, { name: '' }])}
                className={styles.inlineAccentButton}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Añadir categoría
              </button>
            </div>
            <div className={styles.pairList}>
              {dragTargets.map((target, idx) => (
                <div key={target.id || idx} className={styles.dragTargetRow}>
                  <div className={styles.pairItemCell}>
                    <div className={styles.field}>
                      <label htmlFor={`drag-target-${idx}`} className={styles.labelCompact}>
                        Categoría {idx + 1}
                      </label>
                      <input
                        id={`drag-target-${idx}`}
                        aria-label={`Nombre de la categoría ${idx + 1}`}
                        type="text"
                        placeholder="Nombre del destino (ej. Fruits)"
                        value={target.name}
                        onChange={(e) =>
                          onDragTargetsChange(
                            dragTargets.map((t, i) =>
                              i === idx ? { ...t, name: e.target.value } : t,
                            ),
                          )
                        }
                        className={`${styles.input} ${styles.inputCompact}`}
                      />
                    </div>
                    <GameVisualPicker
                      label={`categoría ${idx + 1}`}
                      activityId={activityId}
                      totalImagesCount={totalImagesCount}
                      value={{
                        icon: target.icon,
                        imageAssetId: target.imageAssetId,
                        imageUrl: target.imageUrl,
                      }}
                      onChange={(nextVisual) =>
                        onDragTargetsChange(
                          dragTargets.map((t, i) =>
                            i === idx ? { ...t, ...toVisualFields(nextVisual) } : t,
                          ),
                        )
                      }
                    />
                  </div>
                  <button
                    type="button"
                    disabled={dragTargets.length <= 2}
                    onClick={() => {
                      onDragTargetsChange(dragTargets.filter((_, i) => i !== idx));
                      onDragObjectsChange(
                        dragObjects.map((o) => ({
                          ...o,
                          targetIndex:
                            o.targetIndex >= idx
                              ? Math.max(0, o.targetIndex - 1)
                              : o.targetIndex,
                        })),
                      );
                    }}
                    className={styles.iconDangerButton}
                    title="Eliminar categoría"
                    aria-label={`Eliminar categoría ${idx + 1}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.subsectionDivider}>
            <div className={styles.sectionToolbar}>
              <div>
                <h3 className={styles.sectionHeading}>Elementos a clasificar</h3>
                <p className={styles.helperText}>Mínimo 2 elementos.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onDragObjectsChange([...dragObjects, { text: '', targetIndex: 0 }])
                }
                className={styles.inlineAccentButton}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Añadir elemento
              </button>
            </div>
            <div className={styles.pairList}>
              {dragObjects.map((obj, idx) => (
                <div key={obj.id || idx} className={styles.dragObjectRow}>
                  <div className={styles.pairItemCell}>
                    <input
                      id={`drag-object-${idx}`}
                      lang="en"
                      aria-label={`Texto del elemento a clasificar ${idx + 1}`}
                      type="text"
                      placeholder="Texto del elemento (ej. Orange)"
                      value={obj.text}
                      onChange={(e) =>
                        onDragObjectsChange(
                          dragObjects.map((o, i) =>
                            i === idx ? { ...o, text: e.target.value } : o,
                          ),
                        )
                      }
                      className={`${styles.input} ${styles.inputCompact}`}
                    />
                    <GameVisualPicker
                      label={`elemento a clasificar ${idx + 1}`}
                      activityId={activityId}
                      totalImagesCount={totalImagesCount}
                      value={{
                        icon: obj.icon,
                        imageAssetId: obj.imageAssetId,
                        imageUrl: obj.imageUrl,
                      }}
                      onChange={(nextVisual) =>
                        onDragObjectsChange(
                          dragObjects.map((o, i) =>
                            i === idx ? { ...o, ...toVisualFields(nextVisual) } : o,
                          ),
                        )
                      }
                    />
                  </div>
                  <span className={styles.pairConnector} aria-hidden="true">
                    →
                  </span>
                  <select
                    id={`drag-target-select-${idx}`}
                    aria-label={`Categoría asignada para el elemento ${idx + 1}`}
                    value={obj.targetIndex}
                    onChange={(e) =>
                      onDragObjectsChange(
                        dragObjects.map((o, i) =>
                          i === idx
                            ? { ...o, targetIndex: parseInt(e.target.value, 10) || 0 }
                            : o,
                        ),
                      )
                    }
                    className={`${styles.select} ${styles.inputCompact}`}
                  >
                    {dragTargets.map((t, tIdx) => (
                      <option key={tIdx} value={tIdx}>
                        {t.name || `Cat. ${tIdx + 1}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={dragObjects.length <= 2}
                    onClick={() => onDragObjectsChange(dragObjects.filter((_, i) => i !== idx))}
                    className={styles.iconDangerButton}
                    title="Eliminar elemento"
                    aria-label={`Eliminar elemento a clasificar ${idx + 1}`}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {gameMechanic === 'memory' && (
        <div className={styles.mechanicPanel}>
          <div className={styles.sectionToolbar}>
            <div>
              <h3 className={styles.sectionHeading}>Parejas de memoria</h3>
              <p className={styles.helperText}>
                Mínimo 2 parejas (4 tarjetas en total). Guía orientativa: A1–A2 (Kids) 4–6 parejas · B1–B2 (Teens) 6–10 parejas.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onMemoryPairsChange([...memoryPairs, { card1Text: '', card2Text: '' }])
              }
              className={styles.inlineAccentButton}
            >
              <Plus size={15} strokeWidth={2} aria-hidden="true" />
              Añadir pareja
            </button>
          </div>
          <div className={styles.pairList}>
            {memoryPairs.map((pair, idx) => (
              <div key={pair.card1Id || idx} className={styles.pairRow}>
                <div className={styles.pairItemCell}>
                  <input
                    id={`memory-card-1-${idx}`}
                    lang="en"
                    aria-label={`Tarjeta 1 pareja ${idx + 1}`}
                    type="text"
                    placeholder="Tarjeta 1 (ej. Dog)"
                    value={pair.card1Text}
                    onChange={(e) =>
                      onMemoryPairsChange(
                        memoryPairs.map((p, i) =>
                          i === idx ? { ...p, card1Text: e.target.value } : p,
                        ),
                      )
                    }
                    className={`${styles.input} ${styles.inputCompact}`}
                  />
                  <GameVisualPicker
                    label={`tarjeta 1 pareja ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: pair.card1Icon,
                      imageAssetId: pair.card1ImageAssetId,
                      imageUrl: pair.card1ImageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onMemoryPairsChange(
                        memoryPairs.map((p, i) =>
                          i === idx
                            ? {
                                ...p,
                                card1Icon: nextVisual.icon,
                                card1ImageAssetId: nextVisual.imageAssetId,
                                card1ImageUrl: nextVisual.imageUrl,
                              }
                            : p,
                        ),
                      )
                    }
                  />
                </div>
                <span className={styles.pairConnector} aria-hidden="true">
                  ↔
                </span>
                <div className={styles.pairItemCell}>
                  <input
                    id={`memory-card-2-${idx}`}
                    aria-label={`Tarjeta 2 pareja ${idx + 1}`}
                    type="text"
                    placeholder="Tarjeta 2 (ej. Perro)"
                    value={pair.card2Text}
                    onChange={(e) =>
                      onMemoryPairsChange(
                        memoryPairs.map((p, i) =>
                          i === idx ? { ...p, card2Text: e.target.value } : p,
                        ),
                      )
                    }
                    className={`${styles.input} ${styles.inputCompact}`}
                  />
                  <GameVisualPicker
                    label={`tarjeta 2 pareja ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: pair.card2Icon,
                      imageAssetId: pair.card2ImageAssetId,
                      imageUrl: pair.card2ImageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onMemoryPairsChange(
                        memoryPairs.map((p, i) =>
                          i === idx
                            ? {
                                ...p,
                                card2Icon: nextVisual.icon,
                                card2ImageAssetId: nextVisual.imageAssetId,
                                card2ImageUrl: nextVisual.imageUrl,
                              }
                            : p,
                        ),
                      )
                    }
                  />
                </div>
                <button
                  type="button"
                  disabled={memoryPairs.length <= 2}
                  onClick={() => onMemoryPairsChange(memoryPairs.filter((_, i) => i !== idx))}
                  className={styles.iconDangerButton}
                  title="Eliminar pareja"
                  aria-label={`Eliminar pareja de memoria ${idx + 1}`}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {gameMechanic === 'timed_choice' && (
        <div className={styles.mechanicPanel}>
          <div className={styles.field}>
            <label htmlFor="timed-limit" className={styles.labelCompact}>
              Tiempo límite por pregunta (segundos, 5-120) *
            </label>
            <input
              id="timed-limit"
              type="number"
              min="5"
              max="120"
              value={timedChoiceLimit}
              onChange={(e) => onTimedChoiceLimitChange(e.target.value)}
              className={`${styles.input} ${styles.inputCompact} ${styles.inputNumberShort} ${styles.tabular}`}
            />
            <p className={styles.helperText}>
              Guía orientativa: A1–A2 25–30 s por pregunta · B1–B2 15–25 s por pregunta.
            </p>
          </div>

          <div className={styles.sectionBody}>
            <div className={styles.sectionToolbar}>
              <div>
                <h3 className={styles.sectionHeading}>Preguntas contra reloj</h3>
                <p className={styles.helperText}>Mínimo 1 pregunta.</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onTimedQuestionsChange([
                    ...timedQuestions,
                    { prompt: '', opt1: '', opt2: '', correct: 'opt1' },
                  ])
                }
                className={styles.inlineAccentButton}
              >
                <Plus size={15} strokeWidth={2} aria-hidden="true" />
                Añadir pregunta
              </button>
            </div>

            {timedQuestions.map((q, idx) => (
              <div key={q.id || idx} className={styles.blankCard}>
                <div className={styles.blankHeader}>
                  <span className={styles.itemTitle}>Pregunta {idx + 1}</span>
                  <button
                    type="button"
                    disabled={timedQuestions.length <= 1}
                    onClick={() =>
                      onTimedQuestionsChange(timedQuestions.filter((_, i) => i !== idx))
                    }
                    className={styles.inlineDangerButton}
                    aria-label={`Eliminar pregunta contra reloj ${idx + 1}`}
                  >
                    <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />
                    Eliminar
                  </button>
                </div>

                <div className={styles.pairItemCell}>
                  <input
                    id={`tc-prompt-${idx}`}
                    lang="en"
                    aria-label={`Consigna pregunta contra reloj ${idx + 1}`}
                    type="text"
                    placeholder="Consigna (ej. What color is the sun?)"
                    value={q.prompt}
                    onChange={(e) =>
                      onTimedQuestionsChange(
                        timedQuestions.map((item, i) =>
                          i === idx ? { ...item, prompt: e.target.value } : item,
                        ),
                      )
                    }
                    className={`${styles.input} ${styles.inputCompact}`}
                  />
                  <GameVisualPicker
                    label={`consigna pregunta ${idx + 1}`}
                    activityId={activityId}
                    totalImagesCount={totalImagesCount}
                    value={{
                      icon: q.promptIcon,
                      imageAssetId: q.promptImageAssetId,
                      imageUrl: q.promptImageUrl,
                    }}
                    onChange={(nextVisual) =>
                      onTimedQuestionsChange(
                        timedQuestions.map((item, i) =>
                          i === idx
                            ? {
                                ...item,
                                promptIcon: nextVisual.icon,
                                promptImageAssetId: nextVisual.imageAssetId,
                                promptImageUrl: nextVisual.imageUrl,
                              }
                            : item,
                        ),
                      )
                    }
                  />
                </div>

                <div className={styles.optionsGrid}>
                  <div className={styles.pairItemCell}>
                    <div className={styles.optionRow}>
                      <input
                        id={`tc-opt1-${idx}`}
                        lang="en"
                        aria-label={`Opción 1 pregunta ${idx + 1}`}
                        type="text"
                        placeholder="Opción 1"
                        value={q.opt1}
                        onChange={(e) =>
                          onTimedQuestionsChange(
                            timedQuestions.map((item, i) =>
                              i === idx ? { ...item, opt1: e.target.value } : item,
                            ),
                          )
                        }
                        className={`${styles.input} ${styles.inputCompact} ${styles.optionInput}`}
                      />
                      <label className={styles.correctRadioLabel}>
                        <input
                          type="radio"
                          name={`tc-correct-${idx}`}
                          aria-label={`Marcar opción 1 como correcta para pregunta ${idx + 1}`}
                          checked={q.correct === 'opt1'}
                          onChange={() =>
                            onTimedQuestionsChange(
                              timedQuestions.map((item, i) =>
                                i === idx ? { ...item, correct: 'opt1' } : item,
                              ),
                            )
                          }
                        />
                        Correcta
                      </label>
                    </div>
                    <GameVisualPicker
                      label={`opción 1 pregunta ${idx + 1}`}
                      activityId={activityId}
                      totalImagesCount={totalImagesCount}
                      value={{
                        icon: q.opt1Icon,
                        imageAssetId: q.opt1ImageAssetId,
                        imageUrl: q.opt1ImageUrl,
                      }}
                      onChange={(nextVisual) =>
                        onTimedQuestionsChange(
                          timedQuestions.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  opt1Icon: nextVisual.icon,
                                  opt1ImageAssetId: nextVisual.imageAssetId,
                                  opt1ImageUrl: nextVisual.imageUrl,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </div>

                  <div className={styles.pairItemCell}>
                    <div className={styles.optionRow}>
                      <input
                        id={`tc-opt2-${idx}`}
                        lang="en"
                        aria-label={`Opción 2 pregunta ${idx + 1}`}
                        type="text"
                        placeholder="Opción 2"
                        value={q.opt2}
                        onChange={(e) =>
                          onTimedQuestionsChange(
                            timedQuestions.map((item, i) =>
                              i === idx ? { ...item, opt2: e.target.value } : item,
                            ),
                          )
                        }
                        className={`${styles.input} ${styles.inputCompact} ${styles.optionInput}`}
                      />
                      <label className={styles.correctRadioLabel}>
                        <input
                          type="radio"
                          name={`tc-correct-${idx}`}
                          aria-label={`Marcar opción 2 como correcta para pregunta ${idx + 1}`}
                          checked={q.correct === 'opt2'}
                          onChange={() =>
                            onTimedQuestionsChange(
                              timedQuestions.map((item, i) =>
                                i === idx ? { ...item, correct: 'opt2' } : item,
                              ),
                            )
                          }
                        />
                        Correcta
                      </label>
                    </div>
                    <GameVisualPicker
                      label={`opción 2 pregunta ${idx + 1}`}
                      activityId={activityId}
                      totalImagesCount={totalImagesCount}
                      value={{
                        icon: q.opt2Icon,
                        imageAssetId: q.opt2ImageAssetId,
                        imageUrl: q.opt2ImageUrl,
                      }}
                      onChange={(nextVisual) =>
                        onTimedQuestionsChange(
                          timedQuestions.map((item, i) =>
                            i === idx
                              ? {
                                  ...item,
                                  opt2Icon: nextVisual.icon,
                                  opt2ImageAssetId: nextVisual.imageAssetId,
                                  opt2ImageUrl: nextVisual.imageUrl,
                                }
                              : item,
                          ),
                        )
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
