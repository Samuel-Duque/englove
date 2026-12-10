import { FormBlank, FormOption, FormSentenceItem } from './types';
import { generateUuid, removeBlankFromFriendlyPrompt } from './activity-editor-helpers';

export interface SavedCursorRange {
  start: number;
  end: number;
}

export function insertMarkerAtCursor(
  currentPrompt: string,
  marker: string,
  saved?: SavedCursorRange,
): { prompt: string; nextCursor?: SavedCursorRange } {
  if (!saved) {
    return { prompt: `${currentPrompt.trimEnd()} ${marker}`.trim() };
  }
  const start = Math.max(0, Math.min(saved.start, currentPrompt.length));
  const end = Math.max(start, Math.min(saved.end, currentPrompt.length));
  const before = currentPrompt.slice(0, start);
  const after = currentPrompt.slice(end);
  const needSpaceBefore = before.length > 0 && !/\s$/.test(before);
  const needSpaceAfter = after.length > 0 && !/^[\s.,!?;:)]/.test(after);
  const inserted = `${before}${needSpaceBefore ? ' ' : ''}${marker}${needSpaceAfter ? ' ' : ''}${after}`;
  const nextPos = before.length + (needSpaceBefore ? 1 : 0) + marker.length;
  return { prompt: inserted, nextCursor: { start: nextPos, end: nextPos } };
}

export function hasFriendlyBlankMarker(
  prompt: string,
  blankIdx: number,
  blankId: string,
): boolean {
  const num = blankIdx + 1;
  const friendlyRe = new RegExp(String.raw`\[(?:espacio|hueco)\s*${num}\]`, 'i');
  return friendlyRe.test(prompt) || prompt.includes(`{{${blankId}}}`);
}

export function createDefaultBlank(): FormBlank {
  const blankId = generateUuid();
  const opt1Id = generateUuid();
  const opt2Id = generateUuid();
  return {
    id: blankId,
    options: [
      { id: opt1Id, text: '' },
      { id: opt2Id, text: '' },
    ],
    correctOptionId: opt1Id,
  };
}

export function createDefaultSentence(weight?: string): FormSentenceItem {
  const b = createDefaultBlank();
  return {
    id: generateUuid(),
    prompt: 'The cat [espacio 1] sleeping.',
    blanks: [b],
    ...(weight !== undefined ? { weight } : {}),
  };
}

export function addBlankToSentenceItem(
  item: FormSentenceItem,
  newBlank: FormBlank,
  savedCursor?: SavedCursorRange,
): { item: FormSentenceItem; nextCursor?: SavedCursorRange } {
  const marker = `[espacio ${item.blanks.length + 1}]`;
  const { prompt, nextCursor } = insertMarkerAtCursor(item.prompt, marker, savedCursor);
  return {
    item: {
      ...item,
      blanks: [...item.blanks, newBlank],
      prompt,
    },
    nextCursor,
  };
}

export function insertMarkerInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
  savedCursor: SavedCursorRange | undefined,
  onCursorAdvance: (nextCursor: SavedCursorRange) => void,
): FormSentenceItem[] {
  const marker = `[espacio ${blankIdx + 1}]`;
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    const { prompt, nextCursor } = insertMarkerAtCursor(it.prompt, marker, savedCursor);
    if (nextCursor) onCursorAdvance(nextCursor);
    return { ...it, prompt };
  });
}

export function removeBlankInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
): FormSentenceItem[] {
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    const targetBlank = it.blanks[blankIdx];
    return {
      ...it,
      blanks: it.blanks.filter((_, bI) => bI !== blankIdx),
      prompt: removeBlankFromFriendlyPrompt(it.prompt, blankIdx, targetBlank?.id),
    };
  });
}

export function addOptionInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
  newOpt: FormOption,
): FormSentenceItem[] {
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    return {
      ...it,
      blanks: it.blanks.map((b, bI) =>
        bI === blankIdx && b.options.length < 6 ? { ...b, options: [...b.options, newOpt] } : b,
      ),
    };
  });
}

export function removeOptionInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
  optIdx: number,
): FormSentenceItem[] {
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    return {
      ...it,
      blanks: it.blanks.map((b, bI) => {
        if (bI !== blankIdx || b.options.length <= 2) return b;
        const targetOpt = b.options[optIdx];
        const updatedOptions = b.options.filter((_, oI) => oI !== optIdx);
        const correctId =
          targetOpt && b.correctOptionId === targetOpt.id
            ? (updatedOptions[0]?.id ?? '')
            : b.correctOptionId;
        return { ...b, options: updatedOptions, correctOptionId: correctId };
      }),
    };
  });
}

export function updateOptionTextInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
  optIdx: number,
  text: string,
): FormSentenceItem[] {
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    return {
      ...it,
      blanks: it.blanks.map((b, bI) =>
        bI === blankIdx
          ? { ...b, options: b.options.map((o, oI) => (oI === optIdx ? { ...o, text } : o)) }
          : b,
      ),
    };
  });
}

export function updateCorrectOptionInSentenceList(
  prev: FormSentenceItem[],
  itemIdx: number,
  blankIdx: number,
  optId: string,
): FormSentenceItem[] {
  return prev.map((it, idx) => {
    if (idx !== itemIdx) return it;
    return {
      ...it,
      blanks: it.blanks.map((b, bI) => (bI === blankIdx ? { ...b, correctOptionId: optId } : b)),
    };
  });
}
