export function mapReviewSpec20ErrorMessage(code?: string, fallback?: string): string {
  switch (code) {
    case 'FEEDBACK_SNIPPET_LIMIT_REACHED':
      return 'Alcanzaste el máximo de 50 frases rápidas. Edita o elimina una existente para crear otra.';
    case 'FEEDBACK_SNIPPET_NOT_FOUND':
      return 'No encontramos esa frase rápida. Actualiza la lista e intenta de nuevo.';
    case 'INVALID_RUBRIC_SELECTIONS':
      return 'Las selecciones de la rúbrica no coinciden con los criterios de esta actividad. Recarga la entrega e intenta de nuevo.';
    case 'ITEM_ANALYSIS_UNSUPPORTED_TYPE':
      return 'El diagnóstico por pregunta está disponible únicamente para actividades de completar espacios y exámenes.';
    default:
      return fallback || 'Ocurrió un error al procesar la solicitud.';
  }
}

/**
 * Inserta una frase rápida en la posición actual del cursor del textarea de comentario
 * sin sobrescribir el texto previo y respetando el límite máximo de caracteres.
 */
export function insertSnippetAtCursor(
  currentText: string,
  snippetText: string,
  selectionStart: number | null,
  selectionEnd: number | null,
  maxLength = 2000,
): { nextText: string; truncated: boolean; nextCursor: number } {
  const cleanSnippet = snippetText.trim();
  if (!cleanSnippet) {
    const pos = selectionEnd ?? currentText.length;
    return { nextText: currentText, truncated: false, nextCursor: pos };
  }

  const start =
    selectionStart !== null && selectionStart >= 0 && selectionStart <= currentText.length
      ? selectionStart
      : currentText.length;
  const end =
    selectionEnd !== null && selectionEnd >= start && selectionEnd <= currentText.length
      ? selectionEnd
      : start;

  const before = currentText.slice(0, start);
  const after = currentText.slice(end);
  const prefixSep = before.length > 0 && !/\s$/.test(before) ? ' ' : '';
  const suffixSep = after.length > 0 && !/^\s/.test(after) ? ' ' : '';
  const insertion = `${prefixSep}${cleanSnippet}${suffixSep}`;

  const combined = `${before}${insertion}${after}`;
  if (combined.length <= maxLength) {
    return {
      nextText: combined,
      truncated: false,
      nextCursor: before.length + insertion.length,
    };
  }

  const available = maxLength - before.length - after.length;
  if (available <= 0) {
    return { nextText: currentText, truncated: true, nextCursor: end };
  }

  const trimmedInsertion = insertion.slice(0, available);
  return {
    nextText: `${before}${trimmedInsertion}${after}`,
    truncated: true,
    nextCursor: before.length + trimmedInsertion.length,
  };
}
