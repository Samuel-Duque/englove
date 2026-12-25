/**
 * Mapa de códigos de error de unidades curriculares (SPEC-18 §7.3) a mensajes claros en español.
 */
export function mapUnitErrorMessage(code: string, fallback?: string): string {
  switch (code) {
    case 'UNIT_LIMIT_REACHED':
      return 'Alcanzaste el límite de unidades activas permitido. Archiva alguna unidad antigua para crear otra.';
    case 'UNIT_LEVEL_MISMATCH':
      return 'La unidad seleccionada pertenece a otro nivel MCER. Elige una unidad del mismo nivel o deja la actividad sin unidad.';
    case 'UNIT_ARCHIVED':
      return 'Esta unidad está archivada. Restáurala o elige una unidad activa.';
    case 'UNIT_HAS_ACTIVITIES':
      return 'Esta unidad tiene actividades vinculadas y no se puede eliminar. Puedes archivarla sin perder el historial.';
    case 'UNIT_NOT_FOUND':
      return 'No encontramos esta unidad.';
    case 'UNIT_NOT_ARCHIVED':
      return 'Esta unidad no está archivada.';
    default:
      return fallback || 'No pudimos completar la operación sobre la unidad.';
  }
}
