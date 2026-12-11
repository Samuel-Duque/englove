import { ActivityType, Level } from '@upward-english/shared';
import {
  FormBlank,
  FormOption,
  FormSentenceItem,
  GameMechanicType,
  OqQuestionItem,
  TimedQuestionItem,
  asRecord,
  getStringProp,
  isIdTextItem,
  isRecord,
  isStringPair,
  isTextItem,
  isTimedQuestion,
} from './types';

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

export function buildFillBlankPayloadItems(fbItems: FormSentenceItem[]): {
  items: Array<{
    id: string;
    prompt: string;
    blanks: Array<{
      id: string;
      options: Array<{ id: string; text: string }>;
    }>;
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
  }> = [];
  const answerKeyItems: Record<string, Record<string, string>> = {};

  for (const [idx, item] of fbItems.entries()) {
    const built = validateAndBuildSentenceBlanks(item, idx);
    itemsPayload.push({
      id: built.itemId,
      prompt: built.promptWithMarkers,
      blanks: built.blanksPayload,
    });
    answerKeyItems[built.itemId] = built.itemAnswers;
  }

  return { items: itemsPayload, answerKeyItems };
}

export function buildExamPayloadItems(examItems: FormSentenceItem[]): {
  items: Array<{
    id: string;
    weight: number;
    prompt: string;
    blanks: Array<{
      id: string;
      options: Array<{ id: string; text: string }>;
    }>;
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
  }> = [];
  const answerKeyItems: Record<string, Record<string, string>> = {};

  for (const [idx, item] of examItems.entries()) {
    const built = validateAndBuildSentenceBlanks(item, idx);
    const parsedWeight = parseFloat(item.weight || '0');
    itemsPayload.push({
      id: built.itemId,
      weight: parsedWeight,
      prompt: built.promptWithMarkers,
      blanks: built.blanksPayload,
    });
    answerKeyItems[built.itemId] = built.itemAnswers;
  }

  return { items: itemsPayload, answerKeyItems };
}

export function parseInitialMatchPairs(
  cfg: unknown,
  ak: unknown,
): Array<{ leftText: string; rightText: string }> {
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
      const rightMap = new Map(right.map((r) => [r.id, r.text]));
      const parsed = left.map((l) => {
        const rightId = pairs[l.id];
        const rightText = rightId ? rightMap.get(rightId) ?? '' : '';
        return { leftText: l.text, rightText };
      });
      if (parsed.length >= 2) return parsed;
    }
  }
  return [
    { leftText: 'Apple', rightText: 'Manzana' },
    { leftText: 'Cat', rightText: 'Gato' },
  ];
}

export function parseInitialOrderWordsSentences(
  cfg: unknown,
): Array<{ id: string; text: string }> {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'order_words') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['sentences']) && settings['sentences'].length > 0) {
      const parsed: Array<{ id: string; text: string }> = [];
      for (const rawSentence of settings['sentences']) {
        const s = asRecord(rawSentence);
        if (!s) continue;
        const sId = typeof s['id'] === 'string' && s['id'] ? s['id'] : generateUuid();
        const rawTokens = Array.isArray(s['tokens']) ? s['tokens'] : [];
        const words = rawTokens.filter(isTextItem).map((t) => t.text);
        if (words.length > 0) {
          parsed.push({ id: sId, text: words.join(' ') });
        }
      }
      if (parsed.length > 0) return parsed;
    }
    if (settings && Array.isArray(settings['tokens'])) {
      const words = settings['tokens'].filter(isTextItem).map((t) => t.text);
      if (words.length > 0) {
        return [{ id: generateUuid(), text: words.join(' ') }];
      }
    }
  }
  return [{ id: generateUuid(), text: 'I like learning English' }];
}

export function parseInitialDragDrop(
  cfg: unknown,
  ak: unknown,
): {
  targets: Array<{ name: string }>;
  objects: Array<{ text: string; targetIndex: number }>;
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
      const parsedTargets = targets.map((t) => ({ name: t.text }));
      const parsedObjects = objects.map((o) => {
        const targetId = placements[o.id];
        const targetIndex = targetId ? targetIndexMap.get(targetId) ?? 0 : 0;
        return { text: o.text, targetIndex };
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
): Array<{ card1Text: string; card2Text: string }> {
  const rec = asRecord(cfg);
  if (rec && rec['mechanic'] === 'memory') {
    const settings = asRecord(rec['settings']);
    if (settings && Array.isArray(settings['cards'])) {
      const cards = settings['cards'].filter(isIdTextItem);
      const cardMap = new Map(cards.map((c) => [c.id, c.text]));
      const akRec = asRecord(ak);
      const sol = akRec ? asRecord(akRec['solution']) : null;
      if (sol && Array.isArray(sol['pairs'])) {
        const pairs = sol['pairs'].filter(isStringPair);
        const parsed = pairs.map(([c1, c2]) => ({
          card1Text: (c1 && cardMap.get(c1)) || '',
          card2Text: (c2 && cardMap.get(c2)) || '',
        }));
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
      const parsed = questions.map((q) => {
        const opt1 = q.options[0]?.text || 'Opción 1';
        const opt2 = q.options[1]?.text || 'Opción 2';
        const correctOptId = choices[q.id];
        const correct: 'opt1' | 'opt2' = correctOptId === q.options[1]?.id ? 'opt2' : 'opt1';
        return { prompt: q.prompt, opt1, opt2, correct };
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
      return items.map((it) => ({
        id: typeof it.id === 'string' ? it.id : generateUuid(),
        prompt: typeof it.prompt === 'string' ? it.prompt : '',
        rubric: typeof it.rubric === 'string' ? it.rubric : '',
        maxLength: it.maxLength ? String(it.maxLength) : '2000',
      }));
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

export interface BuildPayloadInput {
  title: string;
  type: ActivityType;
  level: Level;
  expectedDuration: string;
  minPlausible: string;
  fbInstructions: string;
  fbItems: FormSentenceItem[];
  examItems: FormSentenceItem[];
  oqInstructions: string;
  oqQuestions: OqQuestionItem[];
  spPrompt: string;
  spExampleUrl: string;
  spMaxDuration: string;
  gameMechanic: GameMechanicType;
  gameInstructions?: string;
  orderWordsSentences: Array<{ id: string; text: string }>;
  matchPairs: Array<{ leftText: string; rightText: string }>;
  dragTargets: Array<{ name: string }>;
  dragObjects: Array<{ text: string; targetIndex: number }>;
  memoryPairs: Array<{ card1Text: string; card2Text: string }>;
  timedChoiceLimit: string;
  timedQuestions: TimedQuestionItem[];
}

function buildGamePayload(input: BuildPayloadInput): { config: unknown; answerKey: unknown } {
  const { gameMechanic } = input;
  const trimmedInstructions = input.gameInstructions?.trim();
  const instructionsConfig = trimmedInstructions
    ? { instructions: trimmedInstructions }
    : {};
  if (gameMechanic === 'order_words') {
    if (input.orderWordsSentences.length < 1) {
      throw new Error('Debes incluir al menos 1 oración para ordenar');
    }
    const sentencesPayload: Array<{ id: string; tokens: Array<{ id: string; text: string }> }> = [];
    const solutionSentences: Record<string, string[]> = {};
    for (const [idx, s] of input.orderWordsSentences.entries()) {
      const words = s.text.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) {
        throw new Error(`La oración ${idx + 1} debe tener al menos 2 palabras`);
      }
      const sentenceId = s.id || generateUuid();
      const tokens = words.map((w) => ({ id: generateUuid(), text: w }));
      sentencesPayload.push({ id: sentenceId, tokens });
      solutionSentences[sentenceId] = tokens.map((t) => t.id);
    }
    return {
      config: {
        mechanic: 'order_words',
        ...instructionsConfig,
        settings: { sentences: sentencesPayload },
      },
      answerKey: { solution: { sentences: solutionSentences } },
    };
  }

  if (gameMechanic === 'match') {
    if (input.matchPairs.length < 2) {
      throw new Error('El juego de emparejar requiere al menos 2 parejas');
    }
    for (const [i, pair] of input.matchPairs.entries()) {
      if (!pair.leftText.trim() || !pair.rightText.trim()) {
        throw new Error(`La pareja ${i + 1} no puede tener campos vacíos`);
      }
    }
    const left = input.matchPairs.map((p) => ({ id: generateUuid(), text: p.leftText.trim() }));
    const right = input.matchPairs.map((p) => ({ id: generateUuid(), text: p.rightText.trim() }));
    const pairs: Record<string, string> = {};
    left.forEach((l, i) => {
      const r = right[i];
      if (r) pairs[l.id] = r.id;
    });
    return {
      config: { mechanic: 'match', ...instructionsConfig, settings: { left, right } },
      answerKey: { solution: { pairs } },
    };
  }

  if (gameMechanic === 'drag_drop') {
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
    const targets = input.dragTargets.map((t) => ({ id: generateUuid(), text: t.name.trim() }));
    const objects = input.dragObjects.map((o) => ({ id: generateUuid(), text: o.text.trim() }));
    const placements: Record<string, string> = {};
    objects.forEach((obj, i) => {
      const dragObj = input.dragObjects[i];
      const rawIdx = dragObj ? dragObj.targetIndex : 0;
      const tIdx = Math.max(0, Math.min(targets.length - 1, rawIdx));
      const target = targets[tIdx];
      if (target) placements[obj.id] = target.id;
    });
    return {
      config: { mechanic: 'drag_drop', ...instructionsConfig, settings: { targets, objects } },
      answerKey: { solution: { placements } },
    };
  }

  if (gameMechanic === 'memory') {
    if (input.memoryPairs.length < 2) {
      throw new Error('El juego de memoria requiere al menos 2 parejas (4 tarjetas)');
    }
    for (const [i, pair] of input.memoryPairs.entries()) {
      if (!pair.card1Text.trim() || !pair.card2Text.trim()) {
        throw new Error(`La pareja ${i + 1} de memoria no puede tener tarjetas vacías`);
      }
    }
    const cards: Array<{ id: string; text: string }> = [];
    const pairs: Array<[string, string]> = [];
    input.memoryPairs.forEach((p) => {
      const c1Id = generateUuid();
      const c2Id = generateUuid();
      cards.push({ id: c1Id, text: p.card1Text.trim() });
      cards.push({ id: c2Id, text: p.card2Text.trim() });
      pairs.push([c1Id, c2Id]);
    });
    return {
      config: { mechanic: 'memory', ...instructionsConfig, settings: { cards } },
      answerKey: { solution: { pairs } },
    };
  }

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
    const qId = generateUuid();
    const opt1Id = generateUuid();
    const opt2Id = generateUuid();
    return {
      id: qId,
      prompt: q.prompt.trim(),
      options: [
        { id: opt1Id, text: q.opt1.trim() },
        { id: opt2Id, text: q.opt2.trim() },
      ],
      correctOptId: q.correct === 'opt1' ? opt1Id : opt2Id,
    };
  });
  const choices: Record<string, string> = {};
  questionsWithKeys.forEach((q) => {
    choices[q.id] = q.correctOptId;
  });
  return {
    config: {
      mechanic: 'timed_choice',
      ...instructionsConfig,
      settings: {
        timeLimitSeconds: timeLimit,
        questions: questionsWithKeys.map((q) => ({ id: q.id, prompt: q.prompt, options: q.options })),
      },
    },
    answerKey: { solution: { choices } },
  };
}

export function buildActivityPayload(
  input: BuildPayloadInput,
  options?: { allowFallbackTitle?: boolean },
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

  if (input.type === ActivityType.fill_blank) {
    const { items: itemsPayload, answerKeyItems } = buildFillBlankPayloadItems(input.fbItems);
    config = {
      instructions: input.fbInstructions.trim() || undefined,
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
      items: input.oqQuestions.map((q) => ({
        id: q.id || generateUuid(),
        prompt: q.prompt.trim(),
        rubric: q.rubric.trim() || undefined,
        maxLength: q.maxLength ? parseInt(q.maxLength, 10) : 2000,
      })),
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
    config = {
      prompt: trimmedPrompt,
      exampleUrl: trimmedUrl || undefined,
      minDurationSeconds: 2,
      maxDurationSeconds: maxDur,
    };
    answerKey = null;
  } else if (input.type === ActivityType.exam) {
    const { items: itemsPayload, answerKeyItems } = buildExamPayloadItems(input.examItems);
    const totalWeight = itemsPayload.reduce((acc, it) => acc + it.weight, 0);
    if (totalWeight <= 0) {
      throw new Error('La suma de pesos del examen debe ser mayor a 0 %');
    }
    config = {
      instructions: input.fbInstructions.trim() || undefined,
      items: itemsPayload,
    };
    answerKey = { items: answerKeyItems };
  } else if (input.type === ActivityType.game) {
    const gameResult = buildGamePayload(input);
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
