'use client';

import React from 'react';
import { Lock } from 'lucide-react';
import {
  ActivityType,
  Level,
  SKILL_TAG_DISPLAY_LABELS,
  SKILL_TAGS,
  ACTIVITY_MAX_SKILL_TAGS,
  type SkillTag,
  type UnitRef,
  type UnitView,
} from '@upward-english/shared';
import {
  GameMechanicType,
  activityTypeOptions,
  gameMechanicOptions,
  isActivityType,
  isLevel,
} from './types';
import styles from '../activity-editor.module.css';

interface ActivityMetadataSectionProps {
  isEditing: boolean;
  type: ActivityType;
  onTypeChange: (nextType: ActivityType) => void;
  gameMechanic: GameMechanicType;
  onGameMechanicChange: (nextMechanic: GameMechanicType) => void;
  title: string;
  onTitleChange: (nextTitle: string) => void;
  level: Level;
  onLevelChange: (nextLevel: Level) => void;
  unitId: string | null;
  onUnitChange: (nextUnitId: string | null) => void;
  unitOptions: UnitView[];
  initialUnit?: UnitRef | null;
  unitClearedNotice?: string | null;
  expectedDuration: string;
  onExpectedDurationChange: (next: string) => void;
  minPlausible: string;
  onMinPlausibleChange: (next: string) => void;
  skillTags: SkillTag[];
  onSkillTagsChange: (next: SkillTag[]) => void;
}

export function ActivityMetadataSection({
  isEditing,
  type,
  onTypeChange,
  gameMechanic,
  onGameMechanicChange,
  title,
  onTitleChange,
  level,
  onLevelChange,
  unitId,
  onUnitChange,
  unitOptions,
  initialUnit = null,
  unitClearedNotice = null,
  expectedDuration,
  onExpectedDurationChange,
  minPlausible,
  onMinPlausibleChange,
  skillTags,
  onSkillTagsChange,
}: ActivityMetadataSectionProps) {
  const handleToggleSkill = (skill: SkillTag) => {
    if (skillTags.includes(skill)) {
      onSkillTagsChange(skillTags.filter((item) => item !== skill));
      return;
    }
    if (skillTags.length >= ACTIVITY_MAX_SKILL_TAGS) return;
    onSkillTagsChange([...skillTags, skill]);
  };
  const maxSkillsReached = skillTags.length >= ACTIVITY_MAX_SKILL_TAGS;
  return (
    <>
      {!isEditing && (
        <section className={styles.card} aria-labelledby="editor-type-step">
          <fieldset className={styles.typeFieldset}>
            <legend id="editor-type-step" className={styles.typeLegend}>
              1. Tipo de actividad
            </legend>
            <div className={styles.typeGrid}>
              {activityTypeOptions.map((option) => {
                const Icon = option.icon;
                const selected = type === option.value;
                return (
                  <label
                    key={option.value}
                    className={styles.typeCard}
                    data-testid={`teacher-activity-type-${option.value}`}
                    data-selected={selected ? 'true' : undefined}
                  >
                    <input
                      type="radio"
                      name="activity-type"
                      value={option.value}
                      checked={selected}
                      onChange={() => onTypeChange(option.value)}
                      className={styles.visuallyHidden}
                    />
                    <span className={styles.typeCardTop}>
                      <span className={styles.typeIcon}>
                        <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className={styles.typeBadge}>{option.gradingTag}</span>
                    </span>
                    <span className={styles.typeName}>{option.label}</span>
                    <span className={styles.typeDesc}>{option.description}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          {type === ActivityType.game && (
            <fieldset className={`${styles.typeFieldset} ${styles.mechanicBox}`}>
              <legend className={styles.sectionHeading}>
                Mecánica del microjuego
              </legend>
              <div className={styles.mechanicGrid}>
                {gameMechanicOptions.map((mech) => {
                  const selected = gameMechanic === mech.value;
                  return (
                    <label
                      key={mech.value}
                      className={styles.mechanicCard}
                      data-selected={selected ? 'true' : undefined}
                    >
                      <input
                        type="radio"
                        name="game-mechanic"
                        value={mech.value}
                        checked={selected}
                        onChange={() => onGameMechanicChange(mech.value)}
                        className={styles.visuallyHidden}
                      />
                      <span className={styles.typeName}>{mech.label}</span>
                      <span className={styles.typeDesc}>{mech.description}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
        </section>
      )}

      <section className={styles.card} aria-labelledby="editor-basic-info">
        <h2 id="editor-basic-info" className={styles.cardTitle}>
          {isEditing ? 'Información básica' : '2. Información básica'}
        </h2>

        <div className={styles.sectionBody}>
          {isEditing ? (
            <>
              <div className={styles.field}>
                <label htmlFor="activity-title" className={styles.label}>
                  Título de la actividad *
                </label>
                <input
                  id="activity-title"
                  type="text"
                  lang="en"
                  value={title}
                  onChange={(e) => onTitleChange(e.target.value)}
                  maxLength={100}
                  placeholder="Ej. Simple Present vs Continuous"
                  className={styles.input}
                />
                <p className={`${styles.helperText} ${styles.tabular}`}>
                  {title.length}/100 caracteres
                </p>
              </div>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label htmlFor="activity-level" className={styles.label}>
                    Nivel MCER *
                  </label>
                  <select
                    id="activity-level"
                    value={level}
                    onChange={(e) => {
                      if (isLevel(e.target.value)) onLevelChange(e.target.value);
                    }}
                    className={styles.select}
                  >
                    <option value={Level.A1}>A1 — Principiante inicial</option>
                    <option value={Level.A2}>A2 — Principiante elemental</option>
                    <option value={Level.B1}>B1 — Intermedio</option>
                    <option value={Level.B2}>B2 — Intermedio alto</option>
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="activity-type" className={styles.label}>
                    Tipo de actividad
                  </label>
                  <select
                    id="activity-type"
                    value={type}
                    disabled={isEditing}
                    onChange={(e) => {
                      if (isActivityType(e.target.value)) onTypeChange(e.target.value);
                    }}
                    className={styles.select}
                  >
                    <option value={ActivityType.fill_blank}>
                      Completar espacios (Fill in the blanks)
                    </option>
                    <option value={ActivityType.open_question}>
                      Pregunta abierta (Open question)
                    </option>
                    <option value={ActivityType.speaking}>
                      Expresión oral (Speaking)
                    </option>
                    <option value={ActivityType.game}>Microjuego (Game)</option>
                    <option value={ActivityType.exam}>Examen (Exam)</option>
                    <option value={ActivityType.listening}>
                      Comprensión auditiva (Listening)
                    </option>
                  </select>
                  <p className={styles.helperText}>
                    <Lock size={14} strokeWidth={1.75} aria-hidden="true" />
                    El tipo de actividad no puede cambiarse después de creada.
                  </p>
                </div>
              </div>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label htmlFor="activity-unit" className={styles.label}>
                    Unidad (opcional)
                  </label>
                  <select
                    id="activity-unit"
                    data-testid="teacher-activity-unit-select"
                    value={unitId ?? ''}
                    onChange={(e) => onUnitChange(e.target.value || null)}
                    className={styles.select}
                  >
                    <option value="">Sin unidad</option>
                    {unitOptions.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.title}
                      </option>
                    ))}
                    {initialUnit &&
                      initialUnit.archivedAt !== null &&
                      unitId === initialUnit.id &&
                      !unitOptions.some((u) => u.id === initialUnit.id) && (
                        <option value={initialUnit.id}>
                          {initialUnit.title} (Archivada)
                        </option>
                      )}
                  </select>
                  {unitClearedNotice && (
                    <p role="status" className={styles.helperText}>
                      {unitClearedNotice}
                    </p>
                  )}
                </div>
              </div>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label htmlFor="exp-duration" className={styles.labelCompact}>
                    Duración esperada (segundos, opcional)
                  </label>
                  <input
                    id="exp-duration"
                    type="number"
                    min="1"
                    value={expectedDuration}
                    onChange={(e) => onExpectedDurationChange(e.target.value)}
                    placeholder="Default según tipo"
                    className={`${styles.input} ${styles.tabular}`}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="min-duration" className={styles.labelCompact}>
                    Mínimo plausible (segundos)
                  </label>
                  <input
                    id="min-duration"
                    type="number"
                    min="1"
                    value={type === ActivityType.speaking ? '2' : minPlausible}
                    disabled={type === ActivityType.speaking}
                    onChange={(e) => onMinPlausibleChange(e.target.value)}
                    placeholder={type === ActivityType.speaking ? '2 (fijo)' : 'Default según tipo'}
                    className={`${styles.input} ${styles.tabular}`}
                  />
                  {type === ActivityType.speaking && (
                    <p className={styles.helperText}>
                      La duración mínima para Speaking es fija de 2 segundos.
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className={styles.metaPrimaryGrid}>
                <div className={styles.field}>
                  <label htmlFor="activity-title" className={styles.label}>
                    Título de la actividad *
                  </label>
                  <input
                    id="activity-title"
                    type="text"
                    lang="en"
                    required
                    aria-describedby="activity-title-count"
                    value={title}
                    onChange={(e) => onTitleChange(e.target.value)}
                    maxLength={100}
                    placeholder="Ej. Simple Present vs Continuous"
                    className={styles.input}
                  />
                  <p id="activity-title-count" className={`${styles.helperText} ${styles.tabular}`}>
                    {title.length}/100 caracteres
                  </p>
                </div>

                <div className={styles.field}>
                  <label htmlFor="activity-level" className={styles.label}>
                    Nivel MCER *
                  </label>
                  <select
                    id="activity-level"
                    value={level}
                    onChange={(e) => {
                      if (isLevel(e.target.value)) onLevelChange(e.target.value);
                    }}
                    className={styles.select}
                  >
                    <option value={Level.A1}>A1 — Principiante</option>
                    <option value={Level.A2}>A2 — Elemental</option>
                    <option value={Level.B1}>B1 — Intermedio</option>
                    <option value={Level.B2}>B2 — Intermedio alto</option>
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="exp-duration" className={styles.label}>
                    Duración esperada (s)
                  </label>
                  <input
                    id="exp-duration"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={expectedDuration}
                    onChange={(e) => onExpectedDurationChange(e.target.value)}
                    placeholder="Default según tipo"
                    className={`${styles.input} ${styles.tabular}`}
                  />
                </div>
              </div>

              <div className={styles.gridTwo}>
                <div className={styles.field}>
                  <label htmlFor="activity-unit" className={styles.label}>
                    Unidad (opcional)
                  </label>
                  <select
                    id="activity-unit"
                    data-testid="teacher-activity-unit-select"
                    value={unitId ?? ''}
                    onChange={(e) => onUnitChange(e.target.value || null)}
                    className={styles.select}
                  >
                    <option value="">Sin unidad</option>
                    {unitOptions.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.title}
                      </option>
                    ))}
                    {initialUnit &&
                      initialUnit.archivedAt !== null &&
                      unitId === initialUnit.id &&
                      !unitOptions.some((u) => u.id === initialUnit.id) && (
                        <option value={initialUnit.id}>
                          {initialUnit.title} (Archivada)
                        </option>
                      )}
                  </select>
                  {unitClearedNotice && (
                    <p role="status" className={styles.helperText}>
                      {unitClearedNotice}
                    </p>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor="min-duration" className={styles.labelCompact}>
                    Mínimo plausible (segundos, opcional)
                  </label>
                  <input
                    id="min-duration"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={type === ActivityType.speaking ? '2' : minPlausible}
                    disabled={type === ActivityType.speaking}
                    onChange={(e) => onMinPlausibleChange(e.target.value)}
                    placeholder={type === ActivityType.speaking ? '2 (fijo)' : 'Default según tipo'}
                    className={`${styles.input} ${styles.tabular}`}
                  />
                  {type === ActivityType.speaking && (
                    <p className={styles.helperText}>
                      La duración mínima para Speaking es fija de 2 segundos.
                    </p>
                  )}
                </div>
              </div>
            </>
          )}

          <fieldset
            className={styles.skillTagsFieldset}
            data-testid="teacher-activity-skill-tags"
          >
            <legend className={styles.skillTagsLegend}>
              Habilidades trabajadas (opcional, máx. {ACTIVITY_MAX_SKILL_TAGS})
              <span className={`${styles.skillTagsCounter} ${styles.tabular}`}>
                {skillTags.length}/{ACTIVITY_MAX_SKILL_TAGS}
              </span>
            </legend>
            <div className={styles.skillTagsGrid}>
              {SKILL_TAGS.map((skill) => {
                const selected = skillTags.includes(skill);
                const disabled = !selected && maxSkillsReached;
                return (
                  <button
                    key={skill}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    data-testid={`teacher-activity-skill-tag-${skill}`}
                    data-selected={selected ? 'true' : undefined}
                    onClick={() => handleToggleSkill(skill)}
                    className={styles.skillTagButton}
                  >
                    {SKILL_TAG_DISPLAY_LABELS[skill]}
                  </button>
                );
              })}
            </div>
            {maxSkillsReached && (
              <p className={styles.helperText} role="status">
                Máximo {ACTIVITY_MAX_SKILL_TAGS} habilidades por actividad.
              </p>
            )}
          </fieldset>
        </div>
      </section>
    </>
  );
}
