'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Dices,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StudentListResponse, StudentListResponseSchema } from '@upward-english/shared';
import { apiFetch } from '../../../../../lib/api';
import { playSound } from '../../../../../lib/sound';
import {
  buildBalancedTeams,
  containsHtmlTags,
  formatTimerClock,
  type ToolkitTeamSize,
} from './toolkit-helpers';
import styles from './toolkit.module.css';

const TOOLKIT_MEMBERS_LIMIT = 100;
const TIMER_PRESETS_MIN = [1, 2, 5, 10] as const;

export interface GroupToolkitTabProps {
  groupId: string;
  groupName: string;
  isActive: boolean;
}

export function GroupToolkitTab({ groupId, groupName, isActive }: GroupToolkitTabProps) {
  const membersQuery = useQuery({
    queryKey: ['teacher', 'group', groupId, 'toolkit-members'],
    queryFn: ({ signal }) =>
      apiFetch<StudentListResponse>(
        `/api/v1/groups/${encodeURIComponent(groupId)}/members?limit=${TOOLKIT_MEMBERS_LIMIT}`,
        { schema: StudentListResponseSchema, signal },
      ),
    enabled: isActive,
  });

  const members = useMemo(() => membersQuery.data?.items ?? [], [membersQuery.data?.items]);

  // Estado 100 % en memoria React (cero persistencia en navegador ni API, SPEC-21 RF-7)
  const [absentIds, setAbsentIds] = useState<Set<string>>(() => new Set());
  const [noRepeat, setNoRepeat] = useState(true);
  const [pickedIds, setPickedIds] = useState<Set<string>>(() => new Set());
  const [lastPicked, setLastPicked] = useState<{ id: string; name: string } | null>(null);
  const [pickerNotice, setPickerNotice] = useState<string | null>(null);
  const [highlightPulse, setHighlightPulse] = useState(false);

  const [teamSize, setTeamSize] = useState<ToolkitTeamSize>(2);
  const [teams, setTeams] = useState<Array<Array<{ id: string; name: string }>>>([]);

  const [durationMinutes, setDurationMinutes] = useState(5);
  const [customMinutesInput, setCustomMinutesInput] = useState('5');
  const [secondsLeft, setSecondsLeft] = useState(5 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinished, setTimerFinished] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [promptText, setPromptText] = useState('');
  const [promptError, setPromptError] = useState<string | null>(null);
  const [showTimerInProjection, setShowTimerInProjection] = useState(true);
  const [isProjecting, setIsProjecting] = useState(false);

  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const projectButtonRef = useRef<HTMLButtonElement | null>(null);
  const exitProjectionRef = useRef<HTMLButtonElement | null>(null);
  const pulseTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    return () => {
      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!timerRunning) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [timerRunning]);

  useEffect(() => {
    if (timerRunning && secondsLeft === 0) {
      setTimerRunning(false);
      setTimerFinished(true);
      playSound('timeout', soundEnabledRef.current);
    }
  }, [timerRunning, secondsLeft]);

  useEffect(() => {
    if (!isProjecting) return;
    exitProjectionRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsProjecting(false);
        projectButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isProjecting]);

  const presentMembers = useMemo(
    () => members.filter((member) => !absentIds.has(member.id)),
    [members, absentIds],
  );

  const presentPickedCount = useMemo(
    () => presentMembers.filter((m) => pickedIds.has(m.id)).length,
    [presentMembers, pickedIds],
  );

  const toggleMemberAttendance = (studentId: string) => {
    setAbsentIds((prev) => {
      const next = new Set(prev);
      if (next.has(studentId)) {
        next.delete(studentId);
      } else {
        next.add(studentId);
      }
      return next;
    });
    setPickerNotice(null);
  };

  const markAllPresent = () => {
    setAbsentIds(new Set());
    setPickerNotice(null);
  };

  const markAllAbsent = () => {
    setAbsentIds(new Set(members.map((m) => m.id)));
    setPickerNotice(null);
  };

  const handleRandomPick = () => {
    if (presentMembers.length === 0) {
      setPickerNotice('Marca al menos un alumno presente para realizar el sorteo.');
      return;
    }

    const availablePool = noRepeat
      ? presentMembers.filter((m) => !pickedIds.has(m.id))
      : presentMembers;

    if (availablePool.length === 0) {
      setPickerNotice(
        'Ya pasaron todos los alumnos presentes en esta ronda. Reinicia la ronda para volver a sortear.',
      );
      return;
    }

    const chosenIdx = Math.floor(Math.random() * availablePool.length);
    const chosen = availablePool[chosenIdx];
    if (!chosen) return;

    setPickerNotice(null);
    setLastPicked({ id: chosen.id, name: chosen.name });
    if (noRepeat) {
      setPickedIds((prev) => {
        const next = new Set(prev);
        next.add(chosen.id);
        return next;
      });
    }
    playSound('select', soundEnabled);

    if (!prefersReducedMotion) {
      setHighlightPulse(false);
      if (pulseTimeoutRef.current) clearTimeout(pulseTimeoutRef.current);
      requestAnimationFrame(() => {
        setHighlightPulse(true);
        pulseTimeoutRef.current = setTimeout(() => setHighlightPulse(false), 300);
      });
    }
  };

  const handleResetRound = () => {
    setPickedIds(new Set());
    setLastPicked(null);
    setPickerNotice(null);
  };

  const handleGenerateTeams = () => {
    const generated = buildBalancedTeams(
      presentMembers.map((m) => ({ id: m.id, name: m.name })),
      teamSize,
    );
    setTeams(generated);
    if (generated.length > 0) {
      playSound('hit', soundEnabled);
    }
  };

  const applyTimerMinutes = (minutes: number) => {
    const clamped = Math.min(60, Math.max(1, Math.round(minutes)));
    setDurationMinutes(clamped);
    setCustomMinutesInput(String(clamped));
    setSecondsLeft(clamped * 60);
    setTimerRunning(false);
    setTimerFinished(false);
  };

  const handleToggleTimer = () => {
    if (timerRunning) {
      setTimerRunning(false);
      return;
    }
    if (secondsLeft <= 0) {
      setSecondsLeft(durationMinutes * 60);
    }
    setTimerFinished(false);
    setTimerRunning(true);
  };

  const handleResetTimer = () => {
    setTimerRunning(false);
    setTimerFinished(false);
    setSecondsLeft(durationMinutes * 60);
  };

  const handleOpenProjection = () => {
    const trimmed = promptText.trim();
    if (!trimmed) {
      setPromptError('Escribe una consigna antes de proyectar.');
      return;
    }
    if (containsHtmlTags(trimmed)) {
      setPromptError('La consigna debe ser texto plano sin etiquetas HTML.');
      return;
    }
    setPromptError(null);
    setIsProjecting(true);
  };

  const handleCloseProjection = () => {
    setIsProjecting(false);
    projectButtonRef.current?.focus();
  };

  const totalDurationSeconds = Math.max(1, durationMinutes * 60);
  const elapsedPercent = Math.min(
    100,
    Math.max(0, Math.round(((totalDurationSeconds - secondsLeft) / totalDurationSeconds) * 100)),
  );

  return (
    <section
      id="group-panel-herramientas"
      role="tabpanel"
      aria-labelledby="group-tab-herramientas"
      className={styles.toolkit}
    >
      <div className={styles.introBanner}>
        <p>
          Herramientas rápidas en vivo para <strong>{groupName}</strong>. Todo vive únicamente en
          esta sesión del navegador y no se guarda asistencia ni historial.
        </p>
      </div>

      {/* 1. Presentes hoy */}
      <article className={styles.card} data-testid="teacher-toolkit-attendance">
        <div className={styles.cardHeader}>
          <div>
            <h2 className={styles.cardTitle}>
              <Users size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Presentes hoy</span>
            </h2>
            <p className={styles.metaText}>
              Presentes hoy: {presentMembers.length} de {members.length}
            </p>
          </div>
          {members.length > 0 && (
            <div className={styles.buttonRow}>
              <button type="button" className={styles.secondaryBtn} onClick={markAllPresent}>
                Marcar todos
              </button>
              <button type="button" className={styles.secondaryBtn} onClick={markAllAbsent}>
                Desmarcar todos
              </button>
            </div>
          )}
        </div>

        {membersQuery.isLoading && (
          <p role="status" className={styles.metaText}>
            Cargando alumnos del grupo…
          </p>
        )}

        {membersQuery.isError && (
          <p role="alert" className={styles.errorText}>
            No pudimos cargar la lista de alumnos. El temporizador y la consigna siguen
            disponibles.
          </p>
        )}

        {membersQuery.isSuccess && members.length === 0 && (
          <p className={styles.emptyText}>
            Este grupo aún no tiene alumnos activos. Puedes usar igualmente el temporizador y la
            consigna proyectable.
          </p>
        )}

        {members.length > 0 && (
          <ul className={styles.attendanceGrid} role="list">
            {members.map((member) => {
              const isPresent = !absentIds.has(member.id);
              return (
                <li key={member.id}>
                  <label className={styles.attendanceLabel}>
                    <input
                      type="checkbox"
                      checked={isPresent}
                      onChange={() => toggleMemberAttendance(member.id)}
                      className={styles.attendanceCheckbox}
                    />
                    <span className={styles.attendanceName}>{member.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </article>

      <div className={styles.toolsGrid}>
        {/* 2. Selector aleatorio */}
        <article className={styles.card}>
          <h2 className={styles.cardTitle}>
            <Dices size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>Selector aleatorio</span>
          </h2>

          <label className={styles.toggleRow}>
            <input
              type="checkbox"
              checked={noRepeat}
              onChange={(e) => {
                setNoRepeat(e.target.checked);
                setPickerNotice(null);
              }}
              className={styles.attendanceCheckbox}
            />
            <span>Sin repetir hasta pasar todos</span>
          </label>

          <p className={styles.metaText}>
            Ya pasaron {presentPickedCount} de {presentMembers.length}
          </p>

          <div
            role="status"
            aria-live="polite"
            data-testid="teacher-toolkit-random-result"
            className={`${styles.pickerResult} ${
              highlightPulse && !prefersReducedMotion ? styles.pickerResultPulse : ''
            }`}
          >
            {lastPicked ? lastPicked.name : 'Listo para sortear'}
          </div>

          {pickerNotice && (
            <p role="status" className={styles.noticeText}>
              {pickerNotice}
            </p>
          )}

          <div className={styles.buttonRow}>
            <button
              type="button"
              data-testid="teacher-toolkit-random-pick"
              className={styles.primaryBtn}
              disabled={presentMembers.length === 0}
              onClick={handleRandomPick}
            >
              <Dices size={18} strokeWidth={2} aria-hidden="true" />
              Elegir al azar
            </button>
            <button
              type="button"
              data-testid="teacher-toolkit-random-reset"
              className={styles.secondaryBtn}
              onClick={handleResetRound}
            >
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
              Reiniciar ronda
            </button>
          </div>
        </article>

        {/* 3. Parejas y equipos */}
        <article className={styles.card}>
          <h2 className={styles.cardTitle}>
            <Users size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>Parejas y equipos</span>
          </h2>

          <div className={styles.fieldRow}>
            <label htmlFor="toolkit-team-size" className={styles.fieldLabel}>
              Tamaño por equipo
            </label>
            <select
              id="toolkit-team-size"
              data-testid="teacher-toolkit-team-size"
              value={teamSize}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (parsed === 2 || parsed === 3 || parsed === 4) {
                  setTeamSize(parsed);
                }
              }}
              className={styles.select}
            >
              <option value={2}>Parejas (2)</option>
              <option value={3}>Equipos de 3</option>
              <option value={4}>Equipos de 4</option>
            </select>
          </div>

          <div className={styles.buttonRow}>
            <button
              type="button"
              data-testid="teacher-toolkit-teams-generate"
              className={styles.primaryBtn}
              disabled={presentMembers.length < 2}
              onClick={handleGenerateTeams}
            >
              {teams.length > 0 ? 'Mezclar de nuevo' : 'Armar equipos'}
            </button>
          </div>

          {presentMembers.length < 2 ? (
            <p className={styles.emptyText}>
              Se necesitan al menos 2 alumnos presentes para armar equipos.
            </p>
          ) : teams.length > 0 ? (
            <div className={styles.teamsGrid}>
              {teams.map((team, idx) => (
                <section
                  key={`team-${idx}-${team.map((m) => m.id).join('-')}`}
                  aria-label={`Equipo ${idx + 1}`}
                  className={styles.teamCard}
                >
                  <h3>Equipo {idx + 1}</h3>
                  <ul role="list">
                    {team.map((member) => (
                      <li key={member.id}>{member.name}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : null}
        </article>

        {/* 4. Temporizador visual */}
        <article className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>
              <Timer size={20} strokeWidth={1.75} aria-hidden="true" />
              <span>Temporizador</span>
            </h2>
            <button
              type="button"
              className={styles.secondaryBtn}
              aria-pressed={soundEnabled}
              onClick={() => setSoundEnabled((prev) => !prev)}
              title={soundEnabled ? 'Silenciar aviso sonoro' : 'Activar aviso sonoro'}
            >
              {soundEnabled ? (
                <>
                  <Volume2 size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Sonido sí</span>
                </>
              ) : (
                <>
                  <VolumeX size={16} strokeWidth={2} aria-hidden="true" />
                  <span>Silenciado</span>
                </>
              )}
            </button>
          </div>

          <div className={styles.buttonRow}>
            {TIMER_PRESETS_MIN.map((preset) => (
              <button
                key={preset}
                type="button"
                className={
                  durationMinutes === preset && !timerRunning
                    ? styles.presetActive
                    : styles.secondaryBtn
                }
                onClick={() => applyTimerMinutes(preset)}
              >
                {preset} min
              </button>
            ))}
          </div>

          <div className={styles.fieldRow}>
            <label htmlFor="toolkit-custom-minutes" className={styles.fieldLabel}>
              Minutos (1–60)
            </label>
            <input
              id="toolkit-custom-minutes"
              type="number"
              min={1}
              max={60}
              value={customMinutesInput}
              onChange={(e) => {
                setCustomMinutesInput(e.target.value);
                const val = Number(e.target.value);
                if (Number.isInteger(val) && val >= 1 && val <= 60) {
                  applyTimerMinutes(val);
                }
              }}
              className={styles.numberInput}
            />
          </div>

          <div
            data-testid="teacher-toolkit-timer-display"
            className={styles.timerDisplay}
            aria-label={`Tiempo restante ${formatTimerClock(secondsLeft)}`}
          >
            {formatTimerClock(secondsLeft)}
          </div>

          <div
            role="progressbar"
            aria-label="Progreso del temporizador"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={elapsedPercent}
            className={styles.timerTrack}
          >
            <div className={styles.timerFill} style={{ width: `${elapsedPercent}%` }} />
          </div>

          <div role="alert" aria-live="assertive" className={styles.timerLive}>
            {timerFinished ? '¡Tiempo terminado!' : ''}
          </div>

          <div className={styles.buttonRow}>
            <button
              type="button"
              data-testid="teacher-toolkit-timer-toggle"
              className={styles.primaryBtn}
              onClick={handleToggleTimer}
            >
              {timerRunning ? (
                <>
                  <Pause size={18} strokeWidth={2} aria-hidden="true" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play size={18} strokeWidth={2} aria-hidden="true" />
                  <span>Iniciar</span>
                </>
              )}
            </button>
            <button type="button" className={styles.secondaryBtn} onClick={handleResetTimer}>
              <RotateCcw size={16} strokeWidth={2} aria-hidden="true" />
              Reiniciar
            </button>
          </div>
        </article>

        {/* 5. Consigna proyectable */}
        <article className={styles.card}>
          <h2 className={styles.cardTitle}>
            <Maximize2 size={20} strokeWidth={1.75} aria-hidden="true" />
            <span>Consigna proyectable</span>
          </h2>

          <div className={styles.fieldStack}>
            <label htmlFor="toolkit-prompt-input" className={styles.fieldLabel}>
              Consigna en texto plano (máximo 500 caracteres)
            </label>
            <textarea
              id="toolkit-prompt-input"
              data-testid="teacher-toolkit-prompt-input"
              value={promptText}
              onChange={(e) => {
                setPromptText(e.target.value);
                setPromptError(null);
              }}
              maxLength={500}
              rows={4}
              placeholder="Ej. Describe your favorite weekend activity in 3 sentences."
              className={styles.textarea}
            />
            <span className={styles.metaText}>{promptText.length} / 500 caracteres</span>
          </div>

          <label className={styles.toggleRow}>
            <input
              type="checkbox"
              checked={showTimerInProjection}
              onChange={(e) => setShowTimerInProjection(e.target.checked)}
              className={styles.attendanceCheckbox}
            />
            <span>Mostrar temporizador activo en proyección</span>
          </label>

          {promptError && (
            <p role="alert" className={styles.errorText}>
              {promptError}
            </p>
          )}

          <div className={styles.buttonRow}>
            <button
              ref={projectButtonRef}
              type="button"
              data-testid="teacher-toolkit-prompt-project"
              className={styles.primaryBtn}
              onClick={handleOpenProjection}
            >
              <Maximize2 size={18} strokeWidth={2} aria-hidden="true" />
              Proyectar en pantalla grande
            </button>
          </div>
        </article>
      </div>

      {isProjecting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Consigna proyectada en pantalla grande"
          data-testid="teacher-toolkit-projection-overlay"
          className={styles.projectionOverlay}
        >
          <div className={styles.projectionHeader}>
            <span className={styles.projectionGroup}>{groupName}</span>
            <button
              ref={exitProjectionRef}
              type="button"
              onClick={handleCloseProjection}
              className={styles.projectionExitBtn}
            >
              <X size={20} strokeWidth={2.5} aria-hidden="true" />
              Salir de proyección
            </button>
          </div>

          <div className={styles.projectionBody}>
            <p className={styles.projectionText}>{promptText.trim()}</p>
            {showTimerInProjection && (
              <div className={styles.projectionTimer}>{formatTimerClock(secondsLeft)}</div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
