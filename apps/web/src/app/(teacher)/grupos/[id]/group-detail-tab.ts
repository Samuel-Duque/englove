export type GroupDetailTab = 'alumnos' | 'tareas' | 'calificaciones' | 'avisos';

export function parseGroupDetailTab(raw?: string | null): GroupDetailTab {
  switch (raw?.trim().toLowerCase()) {
    case 'tareas':
      return 'tareas';
    case 'calificaciones':
      return 'calificaciones';
    case 'avisos':
      return 'avisos';
    default:
      return 'alumnos';
  }
}
