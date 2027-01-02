import { ActivityType } from '@upward-english/shared';

export const ACTIVITY_TYPE_LABELS: Record<ActivityType, string> = {
  [ActivityType.fill_blank]: 'Completar espacios',
  [ActivityType.open_question]: 'Pregunta abierta',
  [ActivityType.speaking]: 'Expresión oral (Speaking)',
  [ActivityType.game]: 'Microjuego',
  [ActivityType.exam]: 'Examen',
  [ActivityType.listening]: 'Comprensión auditiva (Listening)',
};

export function getActivityTypeLabel(type: string): string {
  switch (type) {
    case ActivityType.fill_blank:
      return ACTIVITY_TYPE_LABELS[ActivityType.fill_blank];
    case ActivityType.open_question:
      return ACTIVITY_TYPE_LABELS[ActivityType.open_question];
    case ActivityType.speaking:
      return ACTIVITY_TYPE_LABELS[ActivityType.speaking];
    case ActivityType.game:
      return ACTIVITY_TYPE_LABELS[ActivityType.game];
    case ActivityType.exam:
      return ACTIVITY_TYPE_LABELS[ActivityType.exam];
    case ActivityType.listening:
      return ACTIVITY_TYPE_LABELS[ActivityType.listening];
    default:
      return 'Actividad';
  }
}
