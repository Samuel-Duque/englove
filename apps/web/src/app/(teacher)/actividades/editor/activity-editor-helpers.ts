import {
  ACTIVITY_IMAGE_MAX_PER_ACTIVITY,
  ActivityMediaSupport,
  ActivityMediaSupportSchema,
  ActivityType,
  Level,
  StructuredRubric,
  StructuredRubricSchema,
  extractGameImageAssetIds,
  isGameIconKey,
} from '@upward-english/shared';

export function parseMediaSupport(raw: unknown): ActivityMediaSupport | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const parsed = ActivityMediaSupportSchema.safeParse(raw);
  if (!parsed.success) return undefined;
  const data = parsed.data;
  if (!data.imageAssetId && !data.audioAssetId) return undefined;
  return data;
}

export function parseInitialHeaderMedia(cfg: unknown): ActivityMediaSupport | undefined {
  const rec = asRecord(cfg);
  if (!rec) return undefined;
  return parseMediaSupport(rec['media']);
}

function serializeMediaSupport(
  media: ActivityMediaSupport | undefined,
  forPreview: boolean,
): ActivityMediaSupport | undefined {
  if (!media || (!media.imageAssetId && !media.audioAssetId)) return undefined;
  const out: ActivityMediaSupport = {};
  if (media.imageAssetId) {
    out.imageAssetId = media.imageAssetId;
    if (media.imageAlt?.trim()) {
      out.imageAlt = media.imageAlt.trim();
    }
    if (forPreview && media.imageUrl) {
      out.imageUrl = media.imageUrl;
    }
  }
  if (media.audioAssetId) {
    out.audioAssetId = media.audioAssetId;
    if (forPreview) {
      if (media.audioUrl) out.audioUrl = media.audioUrl;
      if (media.audioDurationSeconds !== undefined) {
        out.audioDurationSeconds = media.audioDurationSeconds;
      }
      if (media.audioIsConverted !== undefined) {
        out.audioIsConverted = media.audioIsConverted;
      }
      if (media.audioTranscodeFailed !== undefined) {
        out.audioTranscodeFailed = media.audioTranscodeFailed;
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function countNonGameActivityMedia(
  headerMedia: ActivityMediaSupport | undefined,
  items: ReadonlyArray<{ media?: ActivityMediaSupport }>,
): { images: number; audios: number } {
  const imageIds = new Set<string>();
  const audioIds = new Set<string>();
  const collect = (m: ActivityMediaSupport | undefined) => {
    if (!m) return;
    if (m.imageAssetId) imageIds.add(m.imageAssetId);
    if (m.audioAssetId) audioIds.add(m.audioAssetId);
  };
  collect(headerMedia);
  for (const item of items) {
    collect(item.media);
  }
  return { images: imageIds.size, audios: audioIds.size };
}
import {
  DragObjectItem,
  DragTargetItem,
  FormBlank,
  FormOption,
  FormSentenceItem,
  GameMechanicType,
  ListeningFormQuestion,
  MatchPairItem,
  MemoryPairItem,
  OqQuestionItem,
  OrderWordsSentenceItem,
  TimedQuestionItem,
  VisualMediaRef,
  asRecord,
  getStringProp,
  isIdTextItem,
  isRecord,
  isStringPair,
  isTextItem,
  isTimedQuestion,
} from './types';

function extractVisualFields(raw: unknown): VisualMediaRef {
  const rec = asRecord(raw);
  if (!rec) return {};
  const imageAssetId =
    typeof rec['imageAssetId'] === 'string' && rec['imageAssetId'].trim()
      ? rec['imageAssetId'].trim()
      : undefined;
  const imageUrl =
    typeof rec['imageUrl'] === 'string' && rec['imageUrl'].trim()
      ? rec['imageUrl'].trim()
      : undefined;
  if (imageAssetId) {
    return {
      imageAssetId,
      ...(imageUrl ? { imageUrl } : {}),
    };
  }
  const icon =
    typeof rec['icon'] === 'string' && isGameIconKey(rec['icon']) ? rec['icon'] : undefined;
  return icon ? { icon } : {};
}

function buildVisualPayloadFields(
  ref: VisualMediaRef,
  includePreviewUrl?: boolean,
): Record<string, string> {
  if (ref.imageAssetId) {
    return {
      imageAssetId: ref.imageAssetId,
      ...(includePreviewUrl && ref.imageUrl ? { imageUrl: ref.imageUrl } : {}),
    };
  }
  if (ref.icon) {
    return { icon: ref.icon };
  }
  return {};
}

function resolveOrderWordsTokens(
  words: string[],
  existingTokens?: Array<{ id: string; text: string }>,
): Array<{ id: string; text: string }> {
  if (!existingTokens || existingTokens.length === 0) {
    return words.map((w) => ({ id: generateUuid(), text: w }));
  }
  if (
    existingTokens.length === words.length &&
    existingTokens.every((t, i) => t.text === words[i])
  ) {
    return existingTokens.map((t) => ({ id: t.id, text: t.text }));
  }
  const pool = new Map<string, string[]>();
  for (const token of existingTokens) {
    const queue = pool.get(token.text) ?? [];
    queue.push(token.id);
    pool.set(token.text, queue);
  }
  return words.map((word) => {
    const queue = pool.get(word);
    const reusedId = queue?.shift();
    return { id: reusedId ?? generateUuid(), text: word };
  });
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function toFriendlyBlankPrompt(
  rawPrompt: string,
  blanks: ReadonlyArray<{ id: string }>,
): string {
  if (!rawPrompt) return '';
  const blankIndexMap = new Map<string, number>();
  blanks.forEach((b, idx) => {
    blankIndexMap.set(b.id, idx + 1);
  });

  return rawPrompt.replace(
    /\{\{\s*([^}]+?)\s*\}\}|___\[([^\]]+?)\]___/g,
    (match, curlyId?: string, bracketId?: string) => {
      const id = (curlyId ?? bracketId ?? '').trim();
      const num = blankIndexMap.get(id);
      if (num !== undefined) {
        return `[espacio ${num}]`;
      }
      return match;
    },
  );
}

export function removeBlankFromFriendlyPrompt(
  prompt: string,
  removedIndex: number,
  removedBlankId?: string,
): string {
  let updated = prompt;
  if (removedBlankId) {
    updated = updated.replace(`{{${removedBlankId}}}`, '');
  }
  const removedNum = removedIndex + 1;
  updated = updated.replace(new RegExp(String.raw`\[(?:espacio|hueco)\s*${removedNum}\]`, 'gi'), '');
  updated = updated.replace(/\[(?:espacio|hueco)\s*(\d+)\]/gi, (match, numStr: string) => {
    const num = parseInt(numStr, 10);
    if (Number.isFinite(num) && num > removedNum) {
      return `[espacio ${num - 1}]`;
    }
    return match;
  });
  return updated.replace(/\s+/g, ' ').trim();
}

export function buildSentencePromptWithMarkers(rawPrompt: string, blanks: FormBlank[]): string {
  let prompt = rawPrompt.trim();
  const blankIdSet = new Set(blanks.map((b) => b.id));
  const markerRegex = /\{\{\s*([^}]+?)\s*\}\}|\[(?:espacio|hueco)\s*(\d+)\]|_{3,}/gi;

  interface TokenMatch {
    start: number;
    end: number;
    raw: string;
    curlyId?: string;
    friendlyNum?: number;
  }

  const tokens: TokenMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = markerRegex.exec(prompt)) !== null) {
    const curlyId = match[1]?.trim();
    const friendlyNum = match[2] ? parseInt(match[2], 10) : undefined;
    tokens.push({
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      curlyId,
      friendlyNum,
    });
  }

  const reservedTokenByPos = new Map<number, string>();
  const reservedBlankIds = new Set<string>();

  tokens.forEach((tok, idx) => {
    if (tok.curlyId && blankIdSet.has(tok.curlyId) && !reservedBlankIds.has(tok.curlyId)) {
      reservedBlankIds.add(tok.curlyId);
      reservedTokenByPos.set(idx, tok.curlyId);
      return;
    }
    if (tok.friendlyNum !== undefined && tok.friendlyNum >= 1 && tok.friendlyNum <= blanks.length) {
      const targetBlank = blanks[tok.friendlyNum - 1];
      if (targetBlank && !reservedBlankIds.has(targetBlank.id)) {
        reservedBlankIds.add(targetBlank.id);
        reservedTokenByPos.set(idx, targetBlank.id);
      }
    }
  });

  const usedBlankIds = new Set<string>(reservedBlankIds);
  let nextUnassignedIdx = 0;
  const getNextUnassignedBlankId = (): string | null => {
    while (nextUnassignedIdx < blanks.length) {
      const b = blanks[nextUnassignedIdx++];
      if (b && !usedBlankIds.has(b.id)) {
        usedBlankIds.add(b.id);
        return b.id;
      }
    }
    return null;
  };

  if (tokens.length > 0) {
    let rebuilt = '';
    let cursor = 0;
    tokens.forEach((tok, idx) => {
      rebuilt += prompt.slice(cursor, tok.start);
      const reservedId = reservedTokenByPos.get(idx);
      if (reservedId) {
        rebuilt += `{{${reservedId}}}`;
      } else {
        const fallbackId = getNextUnassignedBlankId();
        if (fallbackId) {
          rebuilt += `{{${fallbackId}}}`;
        }
      }
      cursor = tok.end;
    });
    rebuilt += prompt.slice(cursor);
    prompt = rebuilt;
  }

  for (const b of blanks) {
    if (!usedBlankIds.has(b.id) && !prompt.includes(`{{${b.id}}}`)) {
      prompt = `${prompt} {{${b.id}}}`.trim();
      usedBlankIds.add(b.id);
    }
  }

  return prompt.replace(/\s+/g, ' ').trim();
}

const DEFAULT_FB_ITEM_ID = '10000000-0000-4000-8000-000000000001';
const DEFAULT_FB_BLANK_ID = '10000000-0000-4000-8000-000000000002';
const DEFAULT_FB_OPT1_ID = '10000000-0000-4000-8000-000000000003';
const DEFAULT_FB_OPT2_ID = '10000000-0000-4000-8000-000000000004';

const DEFAULT_EXAM_ITEM1_ID = '20000000-0000-4000-8000-000000000001';
const DEFAULT_EXAM_BLANK1_ID = '20000000-0000-4000-8000-000000000002';
const DEFAULT_EXAM_OPT1A_ID = '20000000-0000-4000-8000-000000000003';
const DEFAULT_EXAM_OPT1B_ID = '20000000-0000-4000-8000-000000000004';

const DEFAULT_EXAM_ITEM2_ID = '20000000-0000-4000-8000-000000000005';
const DEFAULT_EXAM_BLANK2_ID = '20000000-0000-4000-8000-000000000006';
const DEFAULT_EXAM_OPT2A_ID = '20000000-0000-4000-8000-000000000007';
const DEFAULT_EXAM_OPT2B_ID = '20000000-0000-4000-8000-000000000008';

function parseBlankSentenceItems(
  cfg: unknown,
  ak: unknown,
  kind: 'fb' | 'exam',
): FormSentenceItem[] {
  const rec = asRecord(cfg);
  if (!rec || !Array.isArray(rec['items']) || rec['items'].length === 0) {
    return [];
  }

  const akRec = asRecord(ak);
  const akItems = asRecord(akRec ? akRec['items'] : null) || {};
  const fallbackOptionTexts: [string, string] = kind === 'fb' ? ['Opción A', 'Opción B'] : ['goes', 'go'];
  const emptyBlankTexts: [string, string] = kind === 'fb' ? ['cat', 'dog'] : ['goes', 'go'];

  const items: FormSentenceItem[] = [];
  for (const [idx, rawItem] of rec['items'].entries()) {
    const item = asRecord(rawItem);
    if (!item) continue;
    const itemId = typeof item['id'] === 'string' && item['id'] ? item['id'] : `item-${kind}-${idx + 1}`;
    const prompt = typeof item['prompt'] === 'string' ? item['prompt'] : '';
    const weight =
      kind === 'exam' ? (typeof item['weight'] === 'number' ? String(item['weight']) : '50') : undefined;
    const explanation =
      typeof item['explanation'] === 'string' ? item['explanation'] : '';
    const media = parseMediaSupport(item['media']);

    const blanks: FormBlank[] = [];
    const itemSol = akItems[itemId] ? asRecord(akItems[itemId]) : null;

    if (Array.isArray(item['blanks']) && item['blanks'].length > 0) {
      for (const [bIdx, rawBlank] of item['blanks'].entries()) {
        const blank = asRecord(rawBlank);
        if (!blank) continue;
        const blankId =
          typeof blank['id'] === 'string' && blank['id']
            ? blank['id']
            : `blank-${kind}-${idx + 1}-${bIdx + 1}`;
        const options: FormOption[] = [];

        if (Array.isArray(blank['options']) && blank['options'].length > 0) {
          for (const [oIdx, rawOpt] of blank['options'].entries()) {
            const opt = asRecord(rawOpt);
            if (!opt) continue;
            const optId =
              typeof opt['id'] === 'string' && opt['id']
                ? opt['id']
                : `opt-${kind}-${idx + 1}-${bIdx + 1}-${oIdx + 1}`;
            const optText = typeof opt['text'] === 'string' ? opt['text'] : '';
            options.push({ id: optId, text: optText });
          }
        }

        while (options.length < 2) {
          const fallbackOptId = `opt-${kind}-${idx + 1}-${bIdx + 1}-${options.length + 1}`;
          options.push({
            id: fallbackOptId,
            text: options.length === 0 ? fallbackOptionTexts[0] : fallbackOptionTexts[1],
          });
        }

        const correctOptId =
          (itemSol && typeof itemSol[blankId] === 'string' && itemSol[blankId]) ||
          options[0]?.id ||
          '';

        blanks.push({
          id: blankId,
          options,
          correctOptionId: correctOptId,
        });
      }
    }

    if (blanks.length === 0) {
      const bId = `blank-${kind}-${idx + 1}-1`;
      const o1 = { id: `opt-${kind}-${idx + 1}-1-1`, text: emptyBlankTexts[0] };
      const o2 = { id: `opt-${kind}-${idx + 1}-1-2`, text: emptyBlankTexts[1] };
      blanks.push({
        id: bId,
        options: [o1, o2],
        correctOptionId: o1.id,
      });
    }

    items.push({
      id: itemId,
      prompt: toFriendlyBlankPrompt(prompt, blanks),
      blanks,
      ...(weight !== undefined ? { weight } : {}),
      ...(explanation ? { explanation } : {}),
      ...(media ? { media } : {}),
    });
  }

  return items;
}

export function parseInitialFillBlankItems(cfg: unknown, ak: unknown): FormSentenceItem[] {
  const parsed = parseBlankSentenceItems(cfg, ak, 'fb');
  if (parsed.length > 0) return parsed;

  return [
    {
      id: DEFAULT_FB_ITEM_ID,
      prompt: 'The [espacio 1] is sleeping.',
      blanks: [
        {
          id: DEFAULT_FB_BLANK_ID,
          options: [
            { id: DEFAULT_FB_OPT1_ID, text: 'cat' },
            { id: DEFAULT_FB_OPT2_ID, text: 'dog' },
          ],
          correctOptionId: DEFAULT_FB_OPT1_ID,
        },
      ],
    },
  ];
}

export function parseInitialExamItems(cfg: unknown, ak: unknown): FormSentenceItem[] {
  const parsed = parseBlankSentenceItems(cfg, ak, 'exam');
  if (parsed.length > 0) return parsed;

  return [
    {
      id: DEFAULT_EXAM_ITEM1_ID,
      prompt: 'The [espacio 1] is sleeping.',
      blanks: [
        {
          id: DEFAULT_EXAM_BLANK1_ID,
          options: [
            { id: DEFAULT_EXAM_OPT1A_ID, text: 'cat' },
            { id: DEFAULT_EXAM_OPT1B_ID, text: 'dog' },
          ],
          correctOptionId: DEFAULT_EXAM_OPT1A_ID,
        },
      ],
      weight: '50',
    },
    {
      id: DEFAULT_EXAM_ITEM2_ID,
      prompt: 'She [espacio 1] to school.',
      blanks: [
        {
          id: DEFAULT_EXAM_BLANK2_ID,
          options: [
            { id: DEFAULT_EXAM_OPT2A_ID, text: 'goes' },
            { id: DEFAULT_EXAM_OPT2B_ID, text: 'go' },
          ],
          correctOptionId: DEFAULT_EXAM_OPT2A_ID,
        },
      ],
      weight: '50',
    },
  ];
}

export function balanceExamWeights(items: FormSentenceItem[]): FormSentenceItem[] {
  if (items.length === 0) return items;
  const count = items.length;
  const base = Math.floor((100 / count) * 10) / 10;
  let running = 0;
  return items.map((item, idx) => {
    if (idx === count - 1) {
      const lastWeight = Number((100 - running).toFixed(1));
      return { ...item, weight: String(lastWeight) };
    }
    running = Number((running + base).toFixed(1));
    return { ...item, weight: String(base) };
  });
}

function validateAndBuildSentenceBlanks(
  item: FormSentenceItem,
  idx: number,
): {
  itemId: string;
  promptWithMarkers: string;
  blanksPayload: Array<{ id: string; options: Array<{ id: string; text: string }> }>;
  itemAnswers: Record<string, string>;
} {
  const trimmedPrompt = item.prompt.trim();
  if (!trimmedPrompt) {
    throw new Error(`La oración ${idx + 1} no puede tener texto vacío`);
  }
  if (!item.blanks || item.blanks.length === 0) {
    throw new Error(`La oración ${idx + 1} debe tener al menos un espacio para completar`);
  }

  const itemId = item.id || generateUuid();
  const blanksPayload: Array<{ id: string; options: Array<{ id: string; text: string }> }> = [];
  const itemAnswers: Record<string, string> = {};

  for (const [bIdx, blank] of item.blanks.entries()) {
    const blankId = blank.id || generateUuid();
    if (!blank.options || blank.options.length < 2) {
      throw new Error(
        `El espacio ${bIdx + 1} de la oración ${idx + 1} debe tener al menos 2 opciones`,
      );
    }
    if (blank.options.length > 6) {
      throw new Error(
        `El espacio ${bIdx + 1} de la oración ${idx + 1} no puede tener más de 6 opciones`,
      );
    }

    const seenTexts = new Set<string>();
    const optionsPayload: Array<{ id: string; text: string }> = [];

    for (const [oIdx, opt] of blank.options.entries()) {
      const optText = opt.text.trim();
      if (!optText) {
        throw new Error(
          `La opción ${oIdx + 1} del espacio ${bIdx + 1} de la oración ${idx + 1} no puede estar vacía`,
        );
      }
      const lower = optText.toLowerCase();
      if (seenTexts.has(lower)) {
        throw new Error(
          `Las opciones del espacio ${bIdx + 1} de la oración ${idx + 1} deben ser diferentes entre sí`,
        );
      }
      seenTexts.add(lower);
      optionsPayload.push({
        id: opt.id || generateUuid(),
        text: optText,
      });
    }

    const matchedOpt =
      optionsPayload.find((o) => o.id === blank.correctOptionId) || optionsPayload[0];
    if (!matchedOpt) {
      throw new Error(
        `Debes seleccionar la opción correcta para el espacio ${bIdx + 1} de la oración ${idx + 1}`,
      );
    }

    blanksPayload.push({
      id: blankId,
      options: optionsPayload,
    });
    itemAnswers[blankId] = matchedOpt.id;
  }

  const promptWithMarkers = buildSentencePromptWithMarkers(
    trimmedPrompt,
    blanksPayload.map((b) => ({
      id: b.id,
      options: b.options,
      correctOptionId: itemAnswers[b.id] ?? b.options[0]?.id ?? '',
    })),
  );

  return { itemId, promptWithMarkers, blanksPayload, itemAnswers };
}

export function buildFillBlankPayloadItems(
  fbItems: FormSentenceItem[],
  forPreview = false,
): {
  items: Array<{
    id: string;
    prompt: string;
    blanks: Array<{
      id: string;
      options: Array<{ id: string; text: string }>;
    }>;
    explanation?: string;
    media?: ActivityMediaSupport;
  }>;
  answerKeyItems: Record<string, Record<string, string>>;
} {
  if (fbItems.length < 1) {
    throw new Error('La actividad debe tener al menos 1 oración');
  }

  const itemsPayload: Array<{
    id: string;
    prompt: string;
    blanks: Array<{ id: string; options: Array<{ id: string; text: string }> }>;
    explanation?: string;
    media?: ActivityMediaSupport;
  }> = [];
  const answerKeyItems: Record<string, Record<string, string>> = {};

  for (const [idx, item] of fbItems.entries()) {
    const built = validateAndBuildSentenceBlanks(item, idx);
    const trimmedExplanation = item.explanation?.trim() || '';
    const serializedMedia = serializeMediaSupport(item.media, forPreview);
    itemsPayload.push({
      id: built.itemId,
      prompt: built.promptWithMarkers,
      blanks: built.blanksPayload,
      ...(trimmedExplanation ? { explanation: trimmedExplanation } : {}),
      ...(serializedMedia ? { media: serializedMedia } : {}),
    });
    answerKeyItems[built.itemId] = built.itemAnswers;
  }

  return { items: itemsPayload, answerKeyItems };
}

export function buildExamPayloadItems(
  examItems: FormSentenceItem[],
  forPreview = false,
): {
  items: Array<{
    id: string;
    weight: number;
    prompt: string;
    blanks: Array<{
      id: string;
      options: Array<{ id: string; text: string }>;
    }>;
    explanation?: string;
    media?: ActivityMediaSupport;
  }>;
  answerKeyItems: Record<string, Record<string, string>>;
} {
  if (examItems.length < 1) {
    throw new Error('El examen debe tener al menos 1 oración');
  }

  const itemsPayload: Array<{
    id: string;
    weight: number;
    prompt: string;
    blanks: Array<{ id: string; options: Array<{ id: string; text: string }> }>;
    explanation?: string;
    media?: ActivityMediaSupport;
  }> = [];
  const answerKeyItems: Record<string, Record<string, string>> = {};

  for (const [idx, item] of examItems.entries()) {
    const built = validateAndBuildSentenceBlanks(item, idx);
    const parsedWeight = parseFloat(item.weight || '0');
    const trimmedExplanation = item.explanation?.trim() || '';
    const serializedMedia = serializeMediaSupport(item.media, forPreview);
    itemsPayload.push({
      id: built.itemId,
      weight: parsedWeight,
      prompt: built.promptWithMarkers,
      blanks: built.blanksPayload,
      ...(trimmedExplanation ? { explanation: trimmedExplanation } : {}),
      ...(serializedMedia ? { media: serializedMedia } : {}),
    });
    answerKeyItems[built.itemId] = built.itemAnswers;
  }

  return { items: itemsPayload, answerKeyItems };
}

export function parseInitialMatchPairs(
  cfg: unknown,
  ak: unknown,
): MatchPairItem[] {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'match') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['left']) && Array.isArray(settings['right'])) {
      const left = settings['left'].filter(isIdTextItem);
      const right = settings['right'].filter(isIdTextItem);
      const akRec = asRecord(ak);
      const sol = akRec ? asRecord(akRec['solution']) : null;
      const rawPairs = sol ? asRecord(sol['pairs']) : null;
      const pairs: Record<string, string> = {};
      if (rawPairs) {
        for (const [k, v] of Object.entries(rawPairs)) {
          if (typeof v === 'string') pairs[k] = v;
        }
      }
      const rightMap = new Map(right.map((r) => [r.id, r]));
      const parsed: MatchPairItem[] = left.map((l) => {
        const leftVisual = extractVisualFields(l);
        const rightId = pairs[l.id];
        const rightItem = rightId ? rightMap.get(rightId) : undefined;
        const rightVisual = rightItem ? extractVisualFields(rightItem) : {};
        return {
          leftId: l.id,
          leftText: l.text,
          leftIcon: leftVisual.icon,
          leftImageAssetId: leftVisual.imageAssetId,
          leftImageUrl: leftVisual.imageUrl,
          ...(rightItem ? { rightId: rightItem.id } : {}),
          rightText: rightItem?.text ?? '',
          rightIcon: rightVisual.icon,
          rightImageAssetId: rightVisual.imageAssetId,
          rightImageUrl: rightVisual.imageUrl,
        };
      });
      if (parsed.length >= 2) return parsed;
    }
  }
  return [
    { leftText: 'Apple', rightText: 'Manzana' },
    { leftText: 'Cat', rightText: 'Gato' },
  ];
}

export function parseInitialOrderWordsSentences(cfg: unknown): OrderWordsSentenceItem[] {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'order_words') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['sentences']) && settings['sentences'].length > 0) {
      const parsed: OrderWordsSentenceItem[] = [];
      for (const rawSentence of settings['sentences']) {
        const s = asRecord(rawSentence);
        if (!s) continue;
        const sId = typeof s['id'] === 'string' && s['id'] ? s['id'] : generateUuid();
        const rawTokens = Array.isArray(s['tokens']) ? s['tokens'] : [];
        const validTokens = rawTokens
          .filter(isTextItem)
          .map((t, idx) => {
            const tRec = asRecord(t);
            const tId =
              tRec && typeof tRec['id'] === 'string' && tRec['id'] ? tRec['id'] : `${sId}-${idx}`;
            return { id: tId, text: t.text };
          });
        if (validTokens.length > 0) {
          const visual = extractVisualFields(s);
          parsed.push({
            id: sId,
            text: validTokens.map((t) => t.text).join(' '),
            tokens: validTokens,
            ...visual,
          });
        }
      }
      if (parsed.length > 0) return parsed;
    }
    if (settings && Array.isArray(settings['tokens'])) {
      const validTokens = settings['tokens']
        .filter(isTextItem)
        .map((t, idx) => {
          const tRec = asRecord(t);
          const tId =
            tRec && typeof tRec['id'] === 'string' && tRec['id'] ? tRec['id'] : `legacy-${idx}`;
          return { id: tId, text: t.text };
        });
      if (validTokens.length > 0) {
        return [
          {
            id: generateUuid(),
            text: validTokens.map((t) => t.text).join(' '),
            tokens: validTokens,
            ...extractVisualFields(settings),
          },
        ];
      }
    }
  }
  return [{ id: generateUuid(), text: 'I like learning English' }];
}

export function parseInitialDragDrop(
  cfg: unknown,
  ak: unknown,
): {
  targets: DragTargetItem[];
  objects: DragObjectItem[];
} {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'drag_drop') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['targets']) && Array.isArray(settings['objects'])) {
      const targets = settings['targets'].filter(isIdTextItem);
      const objects = settings['objects'].filter(isIdTextItem);
      const akRec = asRecord(ak);
      const sol = akRec ? asRecord(akRec['solution']) : null;
      const rawPlacements = sol ? asRecord(sol['placements']) : null;
      const placements: Record<string, string> = {};
      if (rawPlacements) {
        for (const [k, v] of Object.entries(rawPlacements)) {
          if (typeof v === 'string') placements[k] = v;
        }
      }
      const targetIndexMap = new Map(targets.map((t, i) => [t.id, i]));
      const parsedTargets: DragTargetItem[] = targets.map((t) => ({
        id: t.id,
        name: t.text,
        ...extractVisualFields(t),
      }));
      const parsedObjects: DragObjectItem[] = objects.map((o) => {
        const targetId = placements[o.id];
        const targetIndex = targetId ? targetIndexMap.get(targetId) ?? 0 : 0;
        return {
          id: o.id,
          text: o.text,
          targetIndex,
          ...extractVisualFields(o),
        };
      });
      if (parsedTargets.length >= 2 && parsedObjects.length >= 2) {
        return { targets: parsedTargets, objects: parsedObjects };
      }
    }
  }
  return {
    targets: [{ name: 'Frutas' }, { name: 'Animales' }],
    objects: [
      { text: 'Apple', targetIndex: 0 },
      { text: 'Dog', targetIndex: 1 },
    ],
  };
}

export function parseInitialMemory(
  cfg: unknown,
  ak: unknown,
): MemoryPairItem[] {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'memory') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['cards'])) {
      const cards = settings['cards'].filter(isIdTextItem);
      const cardMap = new Map(cards.map((c) => [c.id, c]));
      const akRec = asRecord(ak);
      const sol = akRec ? asRecord(akRec['solution']) : null;
      if (sol && Array.isArray(sol['pairs'])) {
        const pairs = sol['pairs'].filter(isStringPair);
        const parsed: MemoryPairItem[] = pairs.map(([c1, c2]) => {
          const item1 = c1 ? cardMap.get(c1) : undefined;
          const item2 = c2 ? cardMap.get(c2) : undefined;
          const v1 = item1 ? extractVisualFields(item1) : {};
          const v2 = item2 ? extractVisualFields(item2) : {};
          return {
            ...(item1 ? { card1Id: item1.id } : {}),
            card1Text: item1?.text || '',
            card1Icon: v1.icon,
            card1ImageAssetId: v1.imageAssetId,
            card1ImageUrl: v1.imageUrl,
            ...(item2 ? { card2Id: item2.id } : {}),
            card2Text: item2?.text || '',
            card2Icon: v2.icon,
            card2ImageAssetId: v2.imageAssetId,
            card2ImageUrl: v2.imageUrl,
          };
        });
        if (parsed.length >= 2) return parsed;
      }
    }
  }
  return [
    { card1Text: 'Dog', card2Text: 'Perro' },
    { card1Text: 'Cat', card2Text: 'Gato' },
  ];
}

export function parseInitialTimedChoice(
  cfg: unknown,
  ak: unknown,
): {
  timeLimit: string;
  questions: TimedQuestionItem[];
} {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'timed_choice') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['questions'])) {
      const questions = settings['questions'].filter(isTimedQuestion);
      const akRec = asRecord(ak);
      const sol = akRec ? asRecord(akRec['solution']) : null;
      const rawChoices = sol ? asRecord(sol['choices']) : null;
      const choices: Record<string, string> = {};
      if (rawChoices) {
        for (const [k, v] of Object.entries(rawChoices)) {
          if (typeof v === 'string') choices[k] = v;
        }
      }
      const parsed: TimedQuestionItem[] = questions.map((q) => {
        const opt1Item = q.options[0];
        const opt2Item = q.options[1];
        const opt1 = opt1Item?.text || 'Opción 1';
        const opt2 = opt2Item?.text || 'Opción 2';
        const qVisual = extractVisualFields(q);
        const o1Visual = opt1Item ? extractVisualFields(opt1Item) : {};
        const o2Visual = opt2Item ? extractVisualFields(opt2Item) : {};
        const correctOptId = choices[q.id];
        const correct: 'opt1' | 'opt2' = correctOptId === opt2Item?.id ? 'opt2' : 'opt1';
        return {
          id: q.id,
          prompt: q.prompt,
          promptIcon: qVisual.icon,
          promptImageAssetId: qVisual.imageAssetId,
          promptImageUrl: qVisual.imageUrl,
          opt1Id: opt1Item?.id,
          opt1,
          opt1Icon: o1Visual.icon,
          opt1ImageAssetId: o1Visual.imageAssetId,
          opt1ImageUrl: o1Visual.imageUrl,
          opt2Id: opt2Item?.id,
          opt2,
          opt2Icon: o2Visual.icon,
          opt2ImageAssetId: o2Visual.imageAssetId,
          opt2ImageUrl: o2Visual.imageUrl,
          correct,
        };
      });
      const limit =
        typeof settings['timeLimitSeconds'] === 'number'
          ? String(settings['timeLimitSeconds'])
          : '20';
      if (parsed.length >= 1) return { timeLimit: limit, questions: parsed };
    }
  }
  return {
    timeLimit: '20',
    questions: [
      {
        prompt: 'What color is the sun?',
        opt1: 'Yellow',
        opt2: 'Blue',
        correct: 'opt1',
      },
    ],
  };
}

export function parseInitialOqQuestions(initialCfg: unknown): OqQuestionItem[] {
  if (isRecord(initialCfg) && Array.isArray(initialCfg.items)) {
    const items = initialCfg.items.filter(isRecord);
    if (items.length > 0) {
      return items.map((it) => {
        const media = parseMediaSupport(it.media);
        return {
          id: typeof it.id === 'string' ? it.id : generateUuid(),
          prompt: typeof it.prompt === 'string' ? it.prompt : '',
          rubric: typeof it.rubric === 'string' ? it.rubric : '',
          maxLength: it.maxLength ? String(it.maxLength) : '2000',
          ...(media ? { media } : {}),
        };
      });
    }
  }
  return [
    {
      id: generateUuid(),
      prompt: getStringProp(initialCfg, 'prompt', 'Describe your best friend and what you like doing together.'),
      rubric: getStringProp(initialCfg, 'rubric', 'Grammar, vocabulary, and coherence.'),
      maxLength: getStringProp(initialCfg, 'maxLength', '2000'),
    },
  ];
}

export function parseInitialGameInstructions(cfg: unknown): string {
  return getStringProp(cfg, 'instructions', '').trim();
}

export function parseInitialShowRubricToStudent(cfg: unknown): boolean {
  return isRecord(cfg) && cfg['showRubricToStudent'] === true;
}

export function parseInitialStructuredRubric(cfg: unknown): StructuredRubric | null {
  if (!isRecord(cfg) || !cfg['structuredRubric']) return null;
  const parsed = StructuredRubricSchema.safeParse(cfg['structuredRubric']);
  return parsed.success ? parsed.data : null;
}

export interface BuildPayloadInput {
  title: string;
  type: ActivityType;
  level: Level;
  expectedDuration: string;
  minPlausible: string;
  fbInstructions: string;
  headerMedia?: ActivityMediaSupport;
  fbItems: FormSentenceItem[];
  examItems: FormSentenceItem[];
  oqInstructions: string;
  oqQuestions: OqQuestionItem[];
  oqStructuredRubric?: StructuredRubric | null;
  oqShowRubricToStudent?: boolean;
  spPrompt: string;
  spExampleUrl: string;
  spMaxDuration: string;
  spRubric?: string;
  spStructuredRubric?: StructuredRubric | null;
  spShowRubricToStudent?: boolean;
  listeningInstructions?: string;
  listeningMaxPlays?: string;
  listeningTranscript?: string;
  listeningShowTranscriptAfterClose?: boolean;
  listeningQuestions?: ListeningFormQuestion[];
  gameMechanic: GameMechanicType;
  gameInstructions?: string;
  orderWordsSentences: OrderWordsSentenceItem[];
  matchPairs: MatchPairItem[];
  dragTargets: DragTargetItem[];
  dragObjects: DragObjectItem[];
  memoryPairs: MemoryPairItem[];
  timedChoiceLimit: string;
  timedQuestions: TimedQuestionItem[];
}

function buildGamePayload(
  input: BuildPayloadInput,
  forPreview: boolean = false,
): { config: unknown; answerKey: unknown } {
  const { gameMechanic } = input;
  const trimmedInstructions = input.gameInstructions?.trim();
  const instructionsConfig = trimmedInstructions
    ? { instructions: trimmedInstructions }
    : {};

  let result: { config: unknown; answerKey: unknown };

  if (gameMechanic === 'order_words') {
    if (input.orderWordsSentences.length < 1) {
      throw new Error('Debes incluir al menos 1 oración para ordenar');
    }
    const sentencesPayload: Array<{
      id: string;
      tokens: Array<{ id: string; text: string }>;
      icon?: string;
      imageAssetId?: string;
      imageUrl?: string;
    }> = [];
    const solutionSentences: Record<string, string[]> = {};
    for (const [idx, s] of input.orderWordsSentences.entries()) {
      const words = s.text.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) {
        throw new Error(`La oración ${idx + 1} debe tener al menos 2 palabras`);
      }
      const sentenceId = s.id || generateUuid();
      const tokens = resolveOrderWordsTokens(words, s.tokens);
      sentencesPayload.push({
        id: sentenceId,
        tokens,
        ...buildVisualPayloadFields(s, forPreview),
      });
      solutionSentences[sentenceId] = tokens.map((t) => t.id);
    }
    result = {
      config: {
        mechanic: 'order_words',
        ...instructionsConfig,
        settings: { sentences: sentencesPayload },
      },
      answerKey: { solution: { sentences: solutionSentences } },
    };
  } else if (gameMechanic === 'match') {
    if (input.matchPairs.length < 2) {
      throw new Error('El juego de emparejar requiere al menos 2 parejas');
    }
    for (const [i, pair] of input.matchPairs.entries()) {
      if (!pair.leftText.trim() || !pair.rightText.trim()) {
        throw new Error(`La pareja ${i + 1} no puede tener campos vacíos`);
      }
    }
    const left = input.matchPairs.map((p) => ({
      id: p.leftId || generateUuid(),
      text: p.leftText.trim(),
      ...buildVisualPayloadFields(
        { icon: p.leftIcon, imageAssetId: p.leftImageAssetId, imageUrl: p.leftImageUrl },
        forPreview,
      ),
    }));
    const right = input.matchPairs.map((p) => ({
      id: p.rightId || generateUuid(),
      text: p.rightText.trim(),
      ...buildVisualPayloadFields(
        { icon: p.rightIcon, imageAssetId: p.rightImageAssetId, imageUrl: p.rightImageUrl },
        forPreview,
      ),
    }));
    const pairs: Record<string, string> = {};
    left.forEach((l, i) => {
      const r = right[i];
      if (r) pairs[l.id] = r.id;
    });
    result = {
      config: { mechanic: 'match', ...instructionsConfig, settings: { left, right } },
      answerKey: { solution: { pairs } },
    };
  } else if (gameMechanic === 'drag_drop') {
    if (input.dragTargets.length < 2) {
      throw new Error('Arrastrar y soltar requiere al menos 2 categorías / destinos');
    }
    if (input.dragObjects.length < 2) {
      throw new Error('Arrastrar y soltar requiere al menos 2 elementos a clasificar');
    }
    for (const [i, target] of input.dragTargets.entries()) {
      if (!target.name.trim()) {
        throw new Error(`El destino ${i + 1} no puede tener nombre vacío`);
      }
    }
    for (const [i, obj] of input.dragObjects.entries()) {
      if (!obj.text.trim()) {
        throw new Error(`El objeto ${i + 1} no puede tener texto vacío`);
      }
    }
    const targets = input.dragTargets.map((t) => ({
      id: t.id || generateUuid(),
      text: t.name.trim(),
      ...buildVisualPayloadFields(t, forPreview),
    }));
    const objects = input.dragObjects.map((o) => ({
      id: o.id || generateUuid(),
      text: o.text.trim(),
      ...buildVisualPayloadFields(o, forPreview),
    }));
    const placements: Record<string, string> = {};
    objects.forEach((obj, i) => {
      const dragObj = input.dragObjects[i];
      const rawIdx = dragObj ? dragObj.targetIndex : 0;
      const tIdx = Math.max(0, Math.min(targets.length - 1, rawIdx));
      const target = targets[tIdx];
      if (target) placements[obj.id] = target.id;
    });
    result = {
      config: { mechanic: 'drag_drop', ...instructionsConfig, settings: { targets, objects } },
      answerKey: { solution: { placements } },
    };
  } else if (gameMechanic === 'memory') {
    if (input.memoryPairs.length < 2) {
      throw new Error('El juego de memoria requiere al menos 2 parejas (4 tarjetas)');
    }
    for (const [i, pair] of input.memoryPairs.entries()) {
      if (!pair.card1Text.trim() || !pair.card2Text.trim()) {
        throw new Error(`La pareja ${i + 1} de memoria no puede tener tarjetas vacías`);
      }
    }
    const cards: Array<{
      id: string;
      text: string;
      icon?: string;
      imageAssetId?: string;
      imageUrl?: string;
    }> = [];
    const pairs: Array<[string, string]> = [];
    input.memoryPairs.forEach((p) => {
      const c1Id = p.card1Id || generateUuid();
      const c2Id = p.card2Id || generateUuid();
      cards.push({
        id: c1Id,
        text: p.card1Text.trim(),
        ...buildVisualPayloadFields(
          { icon: p.card1Icon, imageAssetId: p.card1ImageAssetId, imageUrl: p.card1ImageUrl },
          forPreview,
        ),
      });
      cards.push({
        id: c2Id,
        text: p.card2Text.trim(),
        ...buildVisualPayloadFields(
          { icon: p.card2Icon, imageAssetId: p.card2ImageAssetId, imageUrl: p.card2ImageUrl },
          forPreview,
        ),
      });
      pairs.push([c1Id, c2Id]);
    });
    result = {
      config: { mechanic: 'memory', ...instructionsConfig, settings: { cards } },
      answerKey: { solution: { pairs } },
    };
  } else {
    const timeLimit = parseInt(input.timedChoiceLimit, 10);
    if (isNaN(timeLimit) || timeLimit < 5 || timeLimit > 120) {
      throw new Error('El límite de tiempo para timed choice debe estar entre 5 y 120 segundos');
    }
    if (input.timedQuestions.length < 1) {
      throw new Error('El microjuego contra reloj debe tener al menos 1 pregunta');
    }
    for (const [i, q] of input.timedQuestions.entries()) {
      if (!q.prompt.trim()) {
        throw new Error(`La pregunta ${i + 1} no puede tener consigna vacía`);
      }
      if (!q.opt1.trim() || !q.opt2.trim()) {
        throw new Error(`Las opciones de la pregunta ${i + 1} no pueden estar vacías`);
      }
      if (q.opt1.trim().toLowerCase() === q.opt2.trim().toLowerCase()) {
        throw new Error(`Las opciones de la pregunta ${i + 1} deben ser diferentes entre sí`);
      }
    }
    const questionsWithKeys = input.timedQuestions.map((q) => {
      const qId = q.id || generateUuid();
      const opt1Id = q.opt1Id || generateUuid();
      const opt2Id = q.opt2Id || generateUuid();
      const promptVisual = buildVisualPayloadFields(
        {
          icon: q.promptIcon,
          imageAssetId: q.promptImageAssetId,
          imageUrl: q.promptImageUrl,
        },
        forPreview,
      );
      return {
        id: qId,
        prompt: q.prompt.trim(),
        promptVisual,
        options: [
          {
            id: opt1Id,
            text: q.opt1.trim(),
            ...buildVisualPayloadFields(
              { icon: q.opt1Icon, imageAssetId: q.opt1ImageAssetId, imageUrl: q.opt1ImageUrl },
              forPreview,
            ),
          },
          {
            id: opt2Id,
            text: q.opt2.trim(),
            ...buildVisualPayloadFields(
              { icon: q.opt2Icon, imageAssetId: q.opt2ImageAssetId, imageUrl: q.opt2ImageUrl },
              forPreview,
            ),
          },
        ],
        correctOptId: q.correct === 'opt1' ? opt1Id : opt2Id,
      };
    });
    const choices: Record<string, string> = {};
    questionsWithKeys.forEach((q) => {
      choices[q.id] = q.correctOptId;
    });
    result = {
      config: {
        mechanic: 'timed_choice',
        ...instructionsConfig,
        settings: {
          timeLimitSeconds: timeLimit,
          questions: questionsWithKeys.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            ...q.promptVisual,
            options: q.options,
          })),
        },
      },
      answerKey: { solution: { choices } },
    };
  }

  const uniqueAssetIds = extractGameImageAssetIds(result.config);
  if (uniqueAssetIds.length > ACTIVITY_IMAGE_MAX_PER_ACTIVITY) {
    throw new Error(
      `Un microjuego puede incluir como máximo ${ACTIVITY_IMAGE_MAX_PER_ACTIVITY} imágenes.`,
    );
  }

  return result;
}

export function buildActivityPayload(
  input: BuildPayloadInput,
  options?: { allowFallbackTitle?: boolean; forPreview?: boolean },
) {
  const trimmedTitle =
    input.title.trim() || (options?.allowFallbackTitle ? 'Vista previa de microjuego' : '');
  if (!trimmedTitle) {
    throw new Error('El título de la actividad es obligatorio');
  }

  const expDur = input.expectedDuration.trim() ? parseInt(input.expectedDuration, 10) : null;
  if (expDur !== null && (Number.isNaN(expDur) || expDur < 1)) {
    throw new Error('La duración esperada debe ser un número entero positivo');
  }
  const minPlaus =
    input.type !== ActivityType.speaking && input.minPlausible.trim()
      ? parseInt(input.minPlausible, 10)
      : null;
  if (minPlaus !== null && (Number.isNaN(minPlaus) || minPlaus < 1)) {
    throw new Error('El mínimo plausible debe ser un número entero positivo');
  }
  if (expDur !== null && minPlaus !== null && minPlaus > expDur) {
    throw new Error('El mínimo plausible no puede ser mayor que la duración esperada');
  }

  let config: unknown;
  let answerKey: unknown = null;

  const forPreview = Boolean(options?.forPreview);
  const serializedHeaderMedia = serializeMediaSupport(input.headerMedia, forPreview);

  if (input.type === ActivityType.fill_blank) {
    const { items: itemsPayload, answerKeyItems } = buildFillBlankPayloadItems(
      input.fbItems,
      forPreview,
    );
    config = {
      instructions: input.fbInstructions.trim() || undefined,
      ...(serializedHeaderMedia ? { media: serializedHeaderMedia } : {}),
      items: itemsPayload,
    };
    answerKey = { items: answerKeyItems };
  } else if (input.type === ActivityType.open_question) {
    if (input.oqQuestions.length === 0) {
      throw new Error('Debes agregar al menos una pregunta abierta');
    }
    for (let i = 0; i < input.oqQuestions.length; i++) {
      const q = input.oqQuestions[i];
      if (!q || !q.prompt.trim()) {
        throw new Error(`La pregunta ${i + 1} no puede estar vacía`);
      }
    }
    const firstQ = input.oqQuestions[0];
    if (!firstQ) {
      throw new Error('Debes agregar al menos una pregunta abierta');
    }
    config = {
      instructions: input.oqInstructions.trim() || undefined,
      ...(serializedHeaderMedia ? { media: serializedHeaderMedia } : {}),
      showRubricToStudent: Boolean(input.oqShowRubricToStudent),
      ...(input.oqStructuredRubric ? { structuredRubric: input.oqStructuredRubric } : { structuredRubric: null }),
      items: input.oqQuestions.map((q) => {
        const itemMedia = serializeMediaSupport(q.media, forPreview);
        return {
          id: q.id || generateUuid(),
          prompt: q.prompt.trim(),
          rubric: q.rubric.trim() || undefined,
          maxLength: q.maxLength ? parseInt(q.maxLength, 10) : 2000,
          ...(itemMedia ? { media: itemMedia } : {}),
        };
      }),
      prompt: firstQ.prompt.trim(),
      rubric: firstQ.rubric.trim() || undefined,
      maxLength: firstQ.maxLength ? parseInt(firstQ.maxLength, 10) : 2000,
    };
    answerKey = null;
  } else if (input.type === ActivityType.speaking) {
    const trimmedPrompt = input.spPrompt.trim();
    if (!trimmedPrompt) {
      throw new Error('La consigna de grabación es obligatoria');
    }
    const trimmedUrl = input.spExampleUrl.trim();
    if (trimmedUrl && !trimmedUrl.startsWith('https://')) {
      throw new Error('La URL de audio de ejemplo debe comenzar con https://');
    }
    const maxDur = input.spMaxDuration.trim() ? parseInt(input.spMaxDuration, 10) : 120;
    if (Number.isNaN(maxDur) || maxDur < 2 || maxDur > 300) {
      throw new Error('La duración máxima de grabación debe estar entre 2 y 300 segundos');
    }
    const trimmedRubric = input.spRubric?.trim() || '';
    config = {
      prompt: trimmedPrompt,
      exampleUrl: trimmedUrl || undefined,
      ...(serializedHeaderMedia ? { media: serializedHeaderMedia } : {}),
      rubric: trimmedRubric || undefined,
      structuredRubric: input.spStructuredRubric ?? null,
      showRubricToStudent: Boolean(input.spShowRubricToStudent),
      minDurationSeconds: 2,
      maxDurationSeconds: maxDur,
    };
    answerKey = null;
  } else if (input.type === ActivityType.exam) {
    const { items: itemsPayload, answerKeyItems } = buildExamPayloadItems(
      input.examItems,
      forPreview,
    );
    const totalWeight = itemsPayload.reduce((acc, it) => acc + it.weight, 0);
    if (totalWeight <= 0) {
      throw new Error('La suma de pesos del examen debe ser mayor a 0 %');
    }
    config = {
      instructions: input.fbInstructions.trim() || undefined,
      ...(serializedHeaderMedia ? { media: serializedHeaderMedia } : {}),
      items: itemsPayload,
    };
    answerKey = { items: answerKeyItems };
  } else if (input.type === ActivityType.listening) {
    const built = buildListeningPayload({
      instructions: input.listeningInstructions ?? '',
      headerMedia: serializedHeaderMedia,
      maxPlays: input.listeningMaxPlays ?? '',
      transcript: input.listeningTranscript ?? '',
      showTranscriptAfterClose: Boolean(input.listeningShowTranscriptAfterClose),
      questions: input.listeningQuestions ?? [],
      forPreview,
    });
    config = built.config;
    answerKey = built.answerKey;
  } else if (input.type === ActivityType.game) {
    const gameResult = buildGamePayload(input, Boolean(options?.forPreview));
    config = gameResult.config;
    answerKey = gameResult.answerKey;
  }

  return {
    title: trimmedTitle,
    type: input.type,
    level: input.level,
    config,
    answerKey,
    expectedDurationSeconds: expDur,
    minPlausibleSeconds: minPlaus,
  };
}

const DEFAULT_LISTENING_Q1_ID = '30000000-0000-4000-8000-000000000001';
const DEFAULT_LISTENING_OPT1_ID = '30000000-0000-4000-8000-000000000002';
const DEFAULT_LISTENING_OPT2_ID = '30000000-0000-4000-8000-000000000003';

export function parseInitialListeningData(
  cfg: unknown,
  ak: unknown,
): {
  instructions: string;
  maxPlays: string;
  transcript: string;
  showTranscriptAfterClose: boolean;
  questions: ListeningFormQuestion[];
} {
  const rec = asRecord(cfg);
  const akRec = asRecord(ak);
  const akQuestions = asRecord(akRec ? akRec['questions'] : null) ?? {};
  const instructions = rec && typeof rec['instructions'] === 'string' ? rec['instructions'] : '';
  const maxPlaysVal = rec ? rec['maxPlays'] : null;
  const maxPlays =
    typeof maxPlaysVal === 'number' && Number.isInteger(maxPlaysVal) && maxPlaysVal >= 1 && maxPlaysVal <= 10
      ? String(maxPlaysVal)
      : '';
  const transcript = rec && typeof rec['transcript'] === 'string' ? rec['transcript'] : '';
  const showTranscriptAfterClose = Boolean(rec && rec['showTranscriptAfterClose'] === true);

  const questions: ListeningFormQuestion[] = [];
  if (rec && Array.isArray(rec['questions'])) {
    for (const rawQ of rec['questions']) {
      const qRec = asRecord(rawQ);
      if (!qRec) continue;
      const qId = typeof qRec['id'] === 'string' && qRec['id'] ? qRec['id'] : generateUuid();
      const kind: 'multiple_choice' | 'true_false' =
        qRec['kind'] === 'true_false' ? 'true_false' : 'multiple_choice';
      const prompt = typeof qRec['prompt'] === 'string' ? qRec['prompt'] : '';
      const explanation = typeof qRec['explanation'] === 'string' ? qRec['explanation'] : '';
      const media = parseMediaSupport(qRec['media']);
      const options: FormOption[] = [];
      if (Array.isArray(qRec['options'])) {
        for (const rawOpt of qRec['options']) {
          const optRec = asRecord(rawOpt);
          if (!optRec) continue;
          const optId =
            typeof optRec['id'] === 'string' && optRec['id'] ? optRec['id'] : generateUuid();
          const text = typeof optRec['text'] === 'string' ? optRec['text'] : '';
          options.push({ id: optId, text });
        }
      }
      if (kind === 'true_false' && options.length !== 2) {
        const trueId = options[0]?.id ?? generateUuid();
        const falseId = options[1]?.id ?? generateUuid();
        options.splice(0, options.length, { id: trueId, text: 'True' }, { id: falseId, text: 'False' });
      }
      while (options.length < 2) {
        options.push({ id: generateUuid(), text: '' });
      }
      const keyOpt = akQuestions[qId];
      const correctOptionId =
        typeof keyOpt === 'string' && options.some((o) => o.id === keyOpt)
          ? keyOpt
          : (options[0]?.id ?? '');

      questions.push({
        id: qId,
        kind,
        prompt,
        options,
        correctOptionId,
        explanation,
        ...(media ? { media } : {}),
      });
    }
  }

  if (questions.length === 0) {
    questions.push({
      id: DEFAULT_LISTENING_Q1_ID,
      kind: 'multiple_choice',
      prompt: '',
      options: [
        { id: DEFAULT_LISTENING_OPT1_ID, text: '' },
        { id: DEFAULT_LISTENING_OPT2_ID, text: '' },
      ],
      correctOptionId: DEFAULT_LISTENING_OPT1_ID,
      explanation: '',
    });
  }

  return {
    instructions,
    maxPlays,
    transcript,
    showTranscriptAfterClose,
    questions,
  };
}

export function buildListeningPayload(input: {
  instructions: string;
  headerMedia?: ActivityMediaSupport;
  maxPlays: string;
  transcript: string;
  showTranscriptAfterClose: boolean;
  questions: ListeningFormQuestion[];
  forPreview?: boolean;
}): { config: unknown; answerKey: { questions: Record<string, string> } } {
  const forPreview = Boolean(input.forPreview);
  if (input.questions.length < 1 || input.questions.length > 30) {
    throw new Error('Una actividad de Listening debe tener entre 1 y 30 preguntas');
  }

  const parsedMaxPlays = input.maxPlays.trim() ? parseInt(input.maxPlays, 10) : null;
  if (
    parsedMaxPlays !== null &&
    (Number.isNaN(parsedMaxPlays) || parsedMaxPlays < 1 || parsedMaxPlays > 10)
  ) {
    throw new Error('El límite de reproducciones debe estar entre 1 y 10');
  }

  const questionsPayload: Array<{
    id: string;
    kind: 'multiple_choice' | 'true_false';
    prompt: string;
    options: Array<{ id: string; text: string }>;
    explanation?: string;
    media?: { imageAssetId?: string; imageAlt?: string; imageUrl?: string };
  }> = [];
  const answerKeyQuestions: Record<string, string> = {};

  for (let i = 0; i < input.questions.length; i += 1) {
    const q = input.questions[i];
    if (!q) continue;
    const prompt = q.prompt.trim();
    if (!prompt) {
      throw new Error(`La pregunta ${i + 1} no puede tener un enunciado vacío`);
    }
    const minOpts = 2;
    const maxOpts = q.kind === 'true_false' ? 2 : 6;
    if (q.options.length < minOpts || q.options.length > maxOpts) {
      throw new Error(
        q.kind === 'true_false'
          ? `La pregunta ${i + 1} de Verdadero / Falso debe tener exactamente 2 opciones`
          : `La pregunta ${i + 1} debe tener entre 2 y 6 opciones`,
      );
    }

    const seenTexts = new Set<string>();
    const optionsPayload: Array<{ id: string; text: string }> = [];
    for (let oIdx = 0; oIdx < q.options.length; oIdx += 1) {
      const opt = q.options[oIdx];
      if (!opt) continue;
      const text = opt.text.trim();
      if (!text) {
        throw new Error(`La opción ${oIdx + 1} de la pregunta ${i + 1} no puede estar vacía`);
      }
      const norm = text.toLowerCase();
      if (seenTexts.has(norm)) {
        throw new Error(`Las opciones de la pregunta ${i + 1} deben ser diferentes entre sí`);
      }
      seenTexts.add(norm);
      optionsPayload.push({ id: opt.id || generateUuid(), text });
    }

    const matchedCorrect =
      optionsPayload.find((o) => o.id === q.correctOptionId) ?? optionsPayload[0];
    if (!matchedCorrect) {
      throw new Error(`Selecciona la respuesta correcta para la pregunta ${i + 1}`);
    }

    const qId = q.id || generateUuid();
    const explanation = q.explanation.trim();
    const qMediaSerialized = serializeMediaSupport(q.media, forPreview);
    const qImageOnly =
      qMediaSerialized?.imageAssetId
        ? {
            imageAssetId: qMediaSerialized.imageAssetId,
            ...(qMediaSerialized.imageAlt ? { imageAlt: qMediaSerialized.imageAlt } : {}),
            ...(forPreview && qMediaSerialized.imageUrl ? { imageUrl: qMediaSerialized.imageUrl } : {}),
          }
        : undefined;

    questionsPayload.push({
      id: qId,
      kind: q.kind,
      prompt,
      options: optionsPayload,
      ...(explanation ? { explanation } : {}),
      ...(qImageOnly ? { media: qImageOnly } : {}),
    });
    answerKeyQuestions[qId] = matchedCorrect.id;
  }

  const trimmedInstructions = input.instructions.trim();
  const trimmedTranscript = input.transcript.trim();

  return {
    config: {
      ...(trimmedInstructions ? { instructions: trimmedInstructions } : {}),
      ...(input.headerMedia ? { media: input.headerMedia } : {}),
      maxPlays: parsedMaxPlays,
      ...(trimmedTranscript ? { transcript: trimmedTranscript } : {}),
      showTranscriptAfterClose: Boolean(input.showTranscriptAfterClose),
      questions: questionsPayload,
    },
    answerKey: { questions: answerKeyQuestions },
  };
}
