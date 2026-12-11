import {
  FileText,
  Gamepad2,
  GraduationCap,
  Mic,
  PenLine,
} from 'lucide-react';
import {
  ActivityEditor,
  ActivityStatus,
  ActivityType,
  GameAnswerKey,
  GamePublicConfig,
  Level,
} from '@upward-english/shared';

export const statusBadgeKinds = {
  [ActivityStatus.published]: 'activityPublished',
  [ActivityStatus.draft]: 'activityDraft',
  [ActivityStatus.archived]: 'activityArchived',
} as const;

export const activityTypeOptions: Array<{
  value: ActivityType;
  label: string;
  description: string;
  gradingTag: string;
  icon: typeof PenLine;
}> = [
  {
    value: ActivityType.fill_blank,
    label: 'Completar espacios',
    description: 'Oraciones en inglés con huecos y opciones múltiples.',
    gradingTag: 'Autocalificada',
    icon: PenLine,
  },
  {
    value: ActivityType.open_question,
    label: 'Pregunta abierta',
    description: 'Respuesta escrita libre con rúbrica guía para la docente.',
    gradingTag: 'Revisión manual',
    icon: FileText,
  },
  {
    value: ActivityType.speaking,
    label: 'Expresión oral (Speaking)',
    description: 'Grabación de voz entre 2 y 300 s con audio de ejemplo opcional.',
    gradingTag: 'Revisión manual',
    icon: Mic,
  },
  {
    value: ActivityType.game,
    label: 'Microjuego',
    description: 'Práctica lúdica disponible 24/7 sin asignación ni nota.',
    gradingTag: 'Estrellas',
    icon: Gamepad2,
  },
  {
    value: ActivityType.exam,
    label: 'Examen',
    description: 'Mínimo 2 oraciones ponderadas con normalización al 100 %.',
    gradingTag: 'Autocalificada',
    icon: GraduationCap,
  },
];

export type GameMechanicType = 'match' | 'order_words' | 'drag_drop' | 'memory' | 'timed_choice';

export const gameMechanicOptions: Array<{
  value: GameMechanicType;
  label: string;
  description: string;
}> = [
  {
    value: 'order_words',
    label: 'Ordenar palabras',
    description: 'Reconstruir una o varias oraciones en inglés palabra por palabra.',
  },
  {
    value: 'match',
    label: 'Emparejar',
    description: 'Unir conceptos, definiciones o traducciones en pares.',
  },
  {
    value: 'drag_drop',
    label: 'Arrastrar y soltar',
    description: 'Clasificar elementos dentro de categorías definidas.',
  },
  {
    value: 'memory',
    label: 'Memoria',
    description: 'Encontrar parejas de tarjetas ocultas por turnos.',
  },
  {
    value: 'timed_choice',
    label: 'Opción contra reloj',
    description: 'Responder preguntas rápidas dentro de un tiempo límite.',
  },
];

export interface ActivityEditorProps {
  initialActivity?: ActivityEditor;
  onActivityUpdated?: (activity: ActivityEditor) => void;
}

export interface ParsedTimedQuestion {
  id: string;
  prompt: string;
  options: Array<{ id: string; text: string }>;
}

export interface FormOption {
  id: string;
  text: string;
}

export interface FormBlank {
  id: string;
  options: FormOption[];
  correctOptionId: string;
}

export interface FormSentenceItem {
  id: string;
  prompt: string;
  blanks: FormBlank[];
  weight?: string;
}

export interface OqQuestionItem {
  id: string;
  prompt: string;
  rubric: string;
  maxLength: string;
}

export interface TimedQuestionItem {
  prompt: string;
  opt1: string;
  opt2: string;
  correct: 'opt1' | 'opt2';
}

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function asRecord(val: unknown): Record<string, unknown> | null {
  if (isRecord(val)) {
    return val;
  }
  return null;
}

export function getStringProp(obj: unknown, key: string, fallback = ''): string {
  if (isRecord(obj)) {
    const v = obj[key];
    if (typeof v === 'string') return v;
    if (typeof v === 'number') return String(v);
  }
  return fallback;
}

export function isIdTextItem(val: unknown): val is { id: string; text: string } {
  return isRecord(val) && typeof val.id === 'string' && typeof val.text === 'string';
}

export function isTextItem(val: unknown): val is { text: string } {
  return isRecord(val) && typeof val.text === 'string';
}

export function isStringPair(val: unknown): val is [string, string] {
  return Array.isArray(val) && val.length === 2 && typeof val[0] === 'string' && typeof val[1] === 'string';
}

export function isTimedQuestion(val: unknown): val is ParsedTimedQuestion {
  if (!isRecord(val)) return false;
  return (
    typeof val.id === 'string' &&
    typeof val.prompt === 'string' &&
    Array.isArray(val.options)
  );
}

export function isGameMechanicType(val: string): val is GameMechanicType {
  return (
    val === 'match' ||
    val === 'order_words' ||
    val === 'drag_drop' ||
    val === 'memory' ||
    val === 'timed_choice'
  );
}

export function isLevel(val: string): val is Level {
  return val === Level.A1 || val === Level.A2 || val === Level.B1 || val === Level.B2;
}

export function isActivityType(val: string): val is ActivityType {
  return (
    val === ActivityType.fill_blank ||
    val === ActivityType.open_question ||
    val === ActivityType.speaking ||
    val === ActivityType.game ||
    val === ActivityType.exam
  );
}

export function isGamePublicConfig(cfg: unknown): cfg is GamePublicConfig {
  return isRecord(cfg) && typeof cfg.mechanic === 'string' && 'settings' in cfg;
}

export function isGameAnswerKey(ak: unknown): ak is GameAnswerKey {
  return isRecord(ak) && 'solution' in ak;
}
