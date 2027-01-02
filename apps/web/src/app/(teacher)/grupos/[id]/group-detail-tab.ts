export type GroupDetailTab = 'alumnos' | 'tareas' | 'calificaciones' | 'avisos' | 'herramientas';

export function parseGroupDetailTab(raw?: string | null): GroupDetailTab {
  switch (raw?.trim().toLowerCase()) {
    case 'tareas':
      return 'tareas';
    case 'calificaciones':
      return 'calificaciones';
    case 'avisos':
      return 'avisos';
    case 'herramientas':
      return 'herramientas';
    default:
      return 'alumnos';
  }
}
