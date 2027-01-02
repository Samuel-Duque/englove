import { GameMechanic } from '../enums';
import {
  DragDropSettingsSchema,
  DragDropSolutionSchema,
  GameAnswerKey,
  GameAnswerKeySchema,
  GameConfig,
  GameConfigSchema,
  GamePublicConfig,
  MatchSettingsSchema,
  MatchSolutionSchema,
  MemorySolutionSchema,
  OrderWordsSettingsSchema,
  OrderWordsSolutionSchema,
  TimedChoiceSettingsSchema,
  TimedChoiceSolutionSchema,
  deterministicShuffle,
  extractGameImageAssetIds,
} from './game';
import type { GameIconKey } from './game-icons';

export const CONVERTIBLE_GAME_MECHANICS = [
  GameMechanic.match,
  GameMechanic.memory,
  GameMechanic.timed_choice,
  GameMechanic.drag_drop,
] as const;

export type ConvertibleGameMechanic = (typeof CONVERTIBLE_GAME_MECHANICS)[number];

export const GAME_CONVERSION_DIRECTIONS = ['forward', 'reverse'] as const;
export type GameConversionDirection = (typeof GAME_CONVERSION_DIRECTIONS)[number];

export const GAME_CONVERSION_MAX_ITEM_TEXT = 200;
const TIMED_CHOICE_MAX_PROMPT_TEXT = 5000;
const TIMED_CHOICE_DEFAULT_LIMIT_SECONDS = 20;
const TIMED_CHOICE_MAX_QUESTIONS = 100;
const MATCH_MAX_PAIRS = 100;
const MEMORY_MAX_PAIRS = 50;
const DRAG_DROP_MAX_OBJECTS = 100;
const DRAG_DROP_TACTILE_TARGETS_WARNING_THRESHOLD = 6;
const HTML_TAG_PATTERN = /<[^>]*>/;

export class GameConversionError extends Error {
  readonly code = 'GAME_CONVERSION_INCOMPATIBLE' as const;
  readonly reason: string;

  constructor(message: string, reason: string = 'incompatible') {
    super(message);
    this.name = 'GameConversionError';
    this.reason = reason;
  }
}

export interface ConvertGameMechanicOptions {
  targetMechanic: GameMechanic;
  direction?: GameConversionDirection;
  distractorsPerQuestion?: 2 | 3;
  seed?: string;
}

export interface ConvertGameMechanicResult {
  config: GameConfig;
  answerKey: GameAnswerKey;
  warnings: string[];
  sourceImageAssetIds: string[];
}

export interface ErrorReviewGameResult {
  config: GamePublicConfig;
  failedCount: number;
  reinforcementAdded: boolean;
}

interface CanonicalVisual {
  icon?: GameIconKey;
  imageAssetId?: string;
}

interface CanonicalItem extends CanonicalVisual {
  text: string;
}

interface CanonicalPair {
  a: CanonicalItem;
  b: CanonicalItem;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function isConvertibleMechanic(mechanic: GameMechanic): mechanic is ConvertibleGameMechanic {
  return (
    mechanic === GameMechanic.match ||
    mechanic === GameMechanic.memory ||
    mechanic === GameMechanic.timed_choice ||
    mechanic === GameMechanic.drag_drop
  );
}

declare const crypto:
  | {
      randomUUID?: () => string;
      getRandomValues?: (arr: Uint8Array) => Uint8Array;
    }
  | undefined;

function createUuidV4(): string {
  if (typeof crypto === 'object' && crypto !== null && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto === 'object' && crypto !== null && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function pickVisual(item: { icon?: GameIconKey; imageAssetId?: string }): CanonicalVisual {
  if (item.imageAssetId) {
    return { imageAssetId: item.imageAssetId };
  }
  if (item.icon) {
    return { icon: item.icon };
  }
  return {};
}

function normalizeTextKey(text: string): string {
  return text.trim().toLowerCase();
}

function truncateText(
  raw: string,
  maxLength: number,
  onTruncate: () => void,
  fieldLabel: string,
): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    throw new GameConversionError(
      `Un ${fieldLabel} quedó vacío y no se puede convertir el microjuego.`,
      'empty_text',
    );
  }
  if (trimmed.length <= maxLength) {
    return trimmed;
  }
  const sliced = `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
  if (sliced.replace(/…/g, '').trim().length === 0) {
    throw new GameConversionError(
      `Un ${fieldLabel} quedó vacío tras recortar el texto.`,
      'empty_after_truncate',
    );
  }
  onTruncate();
  return sliced;
}

function addUniqueWarning(warnings: string[], message: string): void {
  if (!warnings.includes(message)) {
    warnings.push(message);
  }
}

function projectSourceToPairs(
  sourceConfig: GameConfig,
  sourceAnswerKey: GameAnswerKey,
  targetMechanic: ConvertibleGameMechanic,
  warnings: string[],
): CanonicalPair[] {
  const solution = sourceAnswerKey.solution;

  switch (sourceConfig.mechanic) {
    case GameMechanic.match: {
      const parsedSol = MatchSolutionSchema.safeParse(solution);
      if (!parsedSol.success) {
        throw new GameConversionError(
          'La clave de respuestas del juego Emparejar no es válida.',
          'invalid_solution',
        );
      }
      const rightMap = new Map(sourceConfig.settings.right.map((item) => [item.id, item]));
      const pairs: CanonicalPair[] = [];
      for (const leftItem of sourceConfig.settings.left) {
        const rightId = parsedSol.data.pairs[leftItem.id];
        const rightItem = rightId ? rightMap.get(rightId) : undefined;
        if (!rightItem) continue;
        pairs.push({
          a: { text: leftItem.text, ...pickVisual(leftItem) },
          b: { text: rightItem.text, ...pickVisual(rightItem) },
        });
      }
      return pairs;
    }

    case GameMechanic.memory: {
      const parsedSol = MemorySolutionSchema.safeParse(solution);
      if (!parsedSol.success) {
        throw new GameConversionError(
          'La clave de respuestas del juego Memoria no es válida.',
          'invalid_solution',
        );
      }
      const cardMap = new Map(sourceConfig.settings.cards.map((card) => [card.id, card]));
      const pairs: CanonicalPair[] = [];
      for (const [idA, idB] of parsedSol.data.pairs) {
        const cardA = cardMap.get(idA);
        const cardB = cardMap.get(idB);
        if (!cardA || !cardB) continue;
        pairs.push({
          a: { text: cardA.text, ...pickVisual(cardA) },
          b: { text: cardB.text, ...pickVisual(cardB) },
        });
      }
      return pairs;
    }

    case GameMechanic.timed_choice: {
      const parsedSol = TimedChoiceSolutionSchema.safeParse(solution);
      if (!parsedSol.success) {
        throw new GameConversionError(
          'La clave de respuestas del juego Contra reloj no es válida.',
          'invalid_solution',
        );
      }
      let discardedDistractors = false;
      const pairs: CanonicalPair[] = [];
      for (const question of sourceConfig.settings.questions) {
        const correctId = parsedSol.data.choices[question.id];
        const correctOpt = correctId
          ? question.options.find((opt) => opt.id === correctId)
          : undefined;
        if (!correctOpt) continue;
        if (question.options.length > 1) {
          discardedDistractors = true;
        }
        pairs.push({
          a: { text: question.prompt, ...pickVisual(question) },
          b: { text: correctOpt.text, ...pickVisual(correctOpt) },
        });
      }
      if (discardedDistractors) {
        addUniqueWarning(
          warnings,
          'Se descartaron los distractores de Contra reloj y se conservó únicamente la respuesta correcta de cada pregunta.',
        );
      }
      return pairs;
    }

    case GameMechanic.drag_drop: {
      const parsedSol = DragDropSolutionSchema.safeParse(solution);
      if (!parsedSol.success) {
        throw new GameConversionError(
          'La clave de respuestas del juego Arrastrar y soltar no es válida.',
          'invalid_solution',
        );
      }
      const targetMap = new Map(sourceConfig.settings.targets.map((t) => [t.id, t]));
      const targetUsage = new Map<string, number>();
      const pairs: CanonicalPair[] = [];

      for (const obj of sourceConfig.settings.objects) {
        const targetId = parsedSol.data.placements[obj.id];
        const target = targetId ? targetMap.get(targetId) : undefined;
        if (!target) continue;
        targetUsage.set(target.id, (targetUsage.get(target.id) ?? 0) + 1);
        pairs.push({
          a: { text: obj.text, ...pickVisual(obj) },
          b: { text: target.text, ...pickVisual(target) },
        });
      }

      const hasRepeatedTargets = Array.from(targetUsage.values()).some((count) => count > 1);
      if (
        hasRepeatedTargets &&
        (targetMechanic === GameMechanic.match || targetMechanic === GameMechanic.memory)
      ) {
        addUniqueWarning(
          warnings,
          'Algunas categorías destino tenían varios elementos en Arrastrar y soltar; se duplicaron como pares individuales en el nuevo juego.',
        );
      }
      return pairs;
    }

    case GameMechanic.order_words:
      throw new GameConversionError(
        'No es posible convertir un microjuego de Ordenar palabras hacia otra mecánica.',
        'order_words_excluded',
      );
  }
}

export function convertGameMechanic(
  sourceConfig: unknown,
  sourceAnswerKey: unknown,
  options: ConvertGameMechanicOptions,
): ConvertGameMechanicResult {
  const parsedConfig = GameConfigSchema.safeParse(sourceConfig);
  if (!parsedConfig.success) {
    throw new GameConversionError(
      'La configuración del microjuego origen no es válida para convertir.',
      'invalid_source_config',
    );
  }

  const parsedKey = GameAnswerKeySchema.safeParse(sourceAnswerKey);
  if (!parsedKey.success) {
    throw new GameConversionError(
      'La clave de respuestas del microjuego origen no es válida para convertir.',
      'invalid_source_key',
    );
  }

  const sourceMechanic = parsedConfig.data.mechanic;
  const targetMechanic = options.targetMechanic;

  if (!isConvertibleMechanic(sourceMechanic)) {
    throw new GameConversionError(
      'La mecánica Ordenar palabras no admite conversión hacia otras mecánicas.',
      'order_words_excluded',
    );
  }

  if (!isConvertibleMechanic(targetMechanic)) {
    throw new GameConversionError(
      'No es posible convertir hacia la mecánica Ordenar palabras.',
      'order_words_excluded',
    );
  }

  if (sourceMechanic === targetMechanic) {
    throw new GameConversionError(
      'La mecánica destino debe ser distinta a la mecánica actual del microjuego.',
      'same_mechanic',
    );
  }

  const direction: GameConversionDirection =
    options.direction === 'reverse' ? 'reverse' : 'forward';
  const distractorsPerQuestion: 2 | 3 = options.distractorsPerQuestion === 3 ? 3 : 2;
  const seedBase = options.seed ?? `${sourceMechanic}->${targetMechanic}:${direction}`;
  const warnings: string[] = [];

  const projectedPairs = projectSourceToPairs(
    parsedConfig.data,
    parsedKey.data,
    targetMechanic,
    warnings,
  );

  if (projectedPairs.length < 2) {
    throw new GameConversionError(
      'El microjuego origen debe tener al menos 2 pares válidos para poder convertirse.',
      'insufficient_pairs',
    );
  }

  const rawInstructions = parsedConfig.data.instructions?.trim();
  const baseInstructions = rawInstructions ? rawInstructions : undefined;

  let truncatedAny = false;
  const markTruncated = () => {
    truncatedAny = true;
  };

  let rawResultConfig: unknown;
  let rawResultAnswerKey: unknown;

  if (targetMechanic === GameMechanic.match) {
    let workingPairs = projectedPairs;
    if (workingPairs.length > MATCH_MAX_PAIRS) {
      workingPairs = workingPairs.slice(0, MATCH_MAX_PAIRS);
      addUniqueWarning(
        warnings,
        `El juego origen superaba ${MATCH_MAX_PAIRS} pares; se conservaron los primeros ${MATCH_MAX_PAIRS}.`,
      );
    }

    const left: Array<{ id: string; text: string; icon?: GameIconKey; imageAssetId?: string }> = [];
    const right: Array<{ id: string; text: string; icon?: GameIconKey; imageAssetId?: string }> = [];
    const pairsSolution: Record<string, string> = {};

    for (const pair of workingPairs) {
      const leftId = createUuidV4();
      const rightId = createUuidV4();
      left.push({
        id: leftId,
        text: truncateText(pair.a.text, GAME_CONVERSION_MAX_ITEM_TEXT, markTruncated, 'texto'),
        ...pickVisual(pair.a),
      });
      right.push({
        id: rightId,
        text: truncateText(pair.b.text, GAME_CONVERSION_MAX_ITEM_TEXT, markTruncated, 'texto'),
        ...pickVisual(pair.b),
      });
      pairsSolution[leftId] = rightId;
    }

    rawResultConfig = {
      mechanic: GameMechanic.match,
      ...(baseInstructions ? { instructions: baseInstructions } : {}),
      settings: { left, right },
    };
    rawResultAnswerKey = {
      solution: { pairs: pairsSolution },
    };
  } else if (targetMechanic === GameMechanic.memory) {
    let workingPairs = projectedPairs;
    if (workingPairs.length > MEMORY_MAX_PAIRS) {
      workingPairs = workingPairs.slice(0, MEMORY_MAX_PAIRS);
      addUniqueWarning(
        warnings,
        `Memoria admite máximo ${MEMORY_MAX_PAIRS} parejas (100 cartas). Se conservaron las primeras ${MEMORY_MAX_PAIRS} parejas.`,
      );
    }

    const cards: Array<{ id: string; text: string; icon?: GameIconKey; imageAssetId?: string }> = [];
    const pairsSolution: Array<[string, string]> = [];

    for (const pair of workingPairs) {
      const idA = createUuidV4();
      const idB = createUuidV4();
      cards.push({
        id: idA,
        text: truncateText(pair.a.text, GAME_CONVERSION_MAX_ITEM_TEXT, markTruncated, 'texto'),
        ...pickVisual(pair.a),
      });
      cards.push({
        id: idB,
        text: truncateText(pair.b.text, GAME_CONVERSION_MAX_ITEM_TEXT, markTruncated, 'texto'),
        ...pickVisual(pair.b),
      });
      pairsSolution.push([idA, idB]);
    }

    rawResultConfig = {
      mechanic: GameMechanic.memory,
      ...(baseInstructions ? { instructions: baseInstructions } : {}),
      settings: { cards },
    };
    rawResultAnswerKey = {
      solution: { pairs: pairsSolution },
    };
  } else if (targetMechanic === GameMechanic.timed_choice) {
    let workingPairs = projectedPairs;
    if (workingPairs.length > TIMED_CHOICE_MAX_QUESTIONS) {
      workingPairs = workingPairs.slice(0, TIMED_CHOICE_MAX_QUESTIONS);
      addUniqueWarning(
        warnings,
        `Contra reloj admite máximo ${TIMED_CHOICE_MAX_QUESTIONS} preguntas; se conservaron las primeras ${TIMED_CHOICE_MAX_QUESTIONS}.`,
      );
    }

    const oriented = workingPairs.map((pair) => {
      const promptSide = direction === 'reverse' ? pair.b : pair.a;
      const answerSide = direction === 'reverse' ? pair.a : pair.b;
      const promptText = truncateText(
        promptSide.text,
        TIMED_CHOICE_MAX_PROMPT_TEXT,
        markTruncated,
        'enunciado',
      );
      if (HTML_TAG_PATTERN.test(promptText)) {
        throw new GameConversionError(
          'Los enunciados no pueden contener etiquetas HTML para convertir a Contra reloj.',
          'html_in_prompt',
        );
      }
      const answerText = truncateText(
        answerSide.text,
        GAME_CONVERSION_MAX_ITEM_TEXT,
        markTruncated,
        'texto de opción',
      );
      return {
        prompt: promptText,
        promptVisual: pickVisual(promptSide),
        answerText,
        answerVisual: pickVisual(answerSide),
        answerKey: normalizeTextKey(answerText),
      };
    });

    const uniqueAnswerPool = new Map<string, CanonicalItem>();
    for (const item of oriented) {
      if (!uniqueAnswerPool.has(item.answerKey)) {
        uniqueAnswerPool.set(item.answerKey, {
          text: item.answerText,
          ...item.answerVisual,
        });
      }
    }

    if (uniqueAnswerPool.size < 2) {
      throw new GameConversionError(
        'Se necesitan al menos 2 respuestas distintas para generar preguntas en Contra reloj.',
        'insufficient_unique_answers',
      );
    }

    const allPoolEntries = Array.from(uniqueAnswerPool.entries());
    let reducedDistractorsWarned = false;

    const questions: Array<{
      id: string;
      prompt: string;
      icon?: GameIconKey;
      imageAssetId?: string;
      options: Array<{ id: string; text: string; icon?: GameIconKey; imageAssetId?: string }>;
    }> = [];
    const choicesSolution: Record<string, string> = {};

    oriented.forEach((item, idx) => {
      const questionId = createUuidV4();
      const correctOptionId = createUuidV4();
      const distractorCandidates = allPoolEntries
        .filter(([key]) => key !== item.answerKey)
        .map(([, val]) => val);

      const shuffledDistractors = deterministicShuffle(
        distractorCandidates,
        `${seedBase}:distractors:${idx}:${item.prompt}`,
      );
      const pickedDistractors = shuffledDistractors.slice(0, distractorsPerQuestion);

      if (pickedDistractors.length < distractorsPerQuestion && !reducedDistractorsWarned) {
        reducedDistractorsWarned = true;
        addUniqueWarning(
          warnings,
          `No había suficientes textos distintos para ${distractorsPerQuestion} distractores por pregunta; se usaron los disponibles (${pickedDistractors.length}).`,
        );
      }

      const unshuffledOptions = [
        {
          id: correctOptionId,
          text: item.answerText,
          ...item.answerVisual,
        },
        ...pickedDistractors.map((dist) => ({
          id: createUuidV4(),
          text: dist.text,
          ...pickVisual(dist),
        })),
      ];

      const shuffledOptions = deterministicShuffle(
        unshuffledOptions,
        `${seedBase}:options:${idx}:${item.prompt}`,
      );

      questions.push({
        id: questionId,
        prompt: item.prompt,
        ...item.promptVisual,
        options: shuffledOptions,
      });
      choicesSolution[questionId] = correctOptionId;
    });

    addUniqueWarning(
      warnings,
      'Revisa los distractores generados automáticamente antes de publicar el juego.',
    );

    rawResultConfig = {
      mechanic: GameMechanic.timed_choice,
      ...(baseInstructions ? { instructions: baseInstructions } : {}),
      settings: {
        timeLimitSeconds: TIMED_CHOICE_DEFAULT_LIMIT_SECONDS,
        questions,
      },
    };
    rawResultAnswerKey = {
      solution: { choices: choicesSolution },
    };
  } else {
    // targetMechanic === GameMechanic.drag_drop
    let workingPairs = projectedPairs;
    if (workingPairs.length > DRAG_DROP_MAX_OBJECTS) {
      workingPairs = workingPairs.slice(0, DRAG_DROP_MAX_OBJECTS);
      addUniqueWarning(
        warnings,
        `Arrastrar y soltar admite máximo ${DRAG_DROP_MAX_OBJECTS} elementos; se conservaron los primeros ${DRAG_DROP_MAX_OBJECTS}.`,
      );
    }

    const objects: Array<{ id: string; text: string; icon?: GameIconKey; imageAssetId?: string }> = [];
    const targetByKey = new Map<
      string,
      { id: string; text: string; icon?: GameIconKey; imageAssetId?: string }
    >();
    const placements: Record<string, string> = {};

    for (const pair of workingPairs) {
      const objSide = direction === 'reverse' ? pair.b : pair.a;
      const targetSide = direction === 'reverse' ? pair.a : pair.b;
      const objId = createUuidV4();
      const objText = truncateText(
        objSide.text,
        GAME_CONVERSION_MAX_ITEM_TEXT,
        markTruncated,
        'elemento',
      );
      const targetText = truncateText(
        targetSide.text,
        GAME_CONVERSION_MAX_ITEM_TEXT,
        markTruncated,
        'categoría destino',
      );
      const targetKey = normalizeTextKey(targetText);

      let targetEntry = targetByKey.get(targetKey);
      if (!targetEntry) {
        targetEntry = {
          id: createUuidV4(),
          text: targetText,
          ...pickVisual(targetSide),
        };
        targetByKey.set(targetKey, targetEntry);
      }

      objects.push({
        id: objId,
        text: objText,
        ...pickVisual(objSide),
      });
      placements[objId] = targetEntry.id;
    }

    const targets = Array.from(targetByKey.values());
    if (objects.length < 2 || targets.length < 2) {
      throw new GameConversionError(
        'Arrastrar y soltar requiere al menos 2 elementos y 2 categorías destino distintas.',
        'insufficient_targets',
      );
    }

    if (targets.length > DRAG_DROP_TACTILE_TARGETS_WARNING_THRESHOLD) {
      addUniqueWarning(
        warnings,
        `El juego resultante tiene ${targets.length} categorías destino. En móvil o tablet puede ser menos cómodo; considera agrupar categorías (recomendado máximo ${DRAG_DROP_TACTILE_TARGETS_WARNING_THRESHOLD}).`,
      );
    }

    rawResultConfig = {
      mechanic: GameMechanic.drag_drop,
      ...(baseInstructions ? { instructions: baseInstructions } : {}),
      settings: { objects, targets },
    };
    rawResultAnswerKey = {
      solution: { placements },
    };
  }

  if (truncatedAny) {
    addUniqueWarning(
      warnings,
      `Algunos textos superaban ${GAME_CONVERSION_MAX_ITEM_TEXT} caracteres y fueron recortados con "…". Revisa la redacción en el borrador.`,
    );
  }

  const finalConfig = GameConfigSchema.safeParse(rawResultConfig);
  const finalKey = GameAnswerKeySchema.safeParse(rawResultAnswerKey);
  if (!finalConfig.success || !finalKey.success) {
    throw new GameConversionError(
      'El microjuego convertido no cumplió el contrato de validación.',
      'validation_failed',
    );
  }

  return {
    config: finalConfig.data,
    answerKey: finalKey.data,
    warnings,
    sourceImageAssetIds: extractGameImageAssetIds(finalConfig.data),
  };
}

function isCorrectionItemCorrect(
  correction: Record<string, unknown>,
  itemId: string,
): boolean | null {
  const entry = correction[itemId];
  if (!isRecord(entry) || typeof entry.correct !== 'boolean') {
    return null;
  }
  return entry.correct;
}

/**
 * Construye una mini-ronda 100 % local para repasar únicamente los ítems fallados
 * de un microjuego recién terminado (SPEC-21 RF-1 / RF-5).
 * No realiza peticiones HTTP ni altera estrellas ni ranking docente.
 */
export function buildErrorReviewGameConfig(
  config: unknown,
  correction: Record<string, unknown> | null | undefined,
  _answers?: Record<string, unknown> | null,
): ErrorReviewGameResult | null {
  if (!correction || !isRecord(config)) {
    return null;
  }

  const mechanic = config.mechanic;
  const settings = config.settings;
  const rawAnswerKey = config.answerKey;
  const parsedKey = GameAnswerKeySchema.safeParse(rawAnswerKey);
  if (!parsedKey.success) {
    return null;
  }

  const instructions =
    typeof config.instructions === 'string' && config.instructions.trim().length > 0
      ? config.instructions
      : undefined;

  if (mechanic === GameMechanic.memory) {
    return null;
  }

  if (mechanic === GameMechanic.match) {
    const parsedSettings = MatchSettingsSchema.safeParse(settings);
    const parsedSol = MatchSolutionSchema.safeParse(parsedKey.data.solution);
    if (!parsedSettings.success || !parsedSol.success) {
      return null;
    }

    const failedLeft = parsedSettings.data.left.filter(
      (item) => isCorrectionItemCorrect(correction, item.id) === false,
    );
    if (failedLeft.length === 0) {
      return null;
    }

    const rightMap = new Map(parsedSettings.data.right.map((item) => [item.id, item]));
    const selectedLeft = [...failedLeft];
    let reinforcementAdded = false;

    if (selectedLeft.length === 1) {
      const reinforcement = parsedSettings.data.left.find(
        (item) =>
          isCorrectionItemCorrect(correction, item.id) === true &&
          rightMap.has(parsedSol.data.pairs[item.id] ?? ''),
      );
      if (reinforcement) {
        selectedLeft.push(reinforcement);
        reinforcementAdded = true;
      }
    }

    const nextLeft: typeof selectedLeft = [];
    const nextRight: typeof parsedSettings.data.right = [];
    const nextPairs: Record<string, string> = {};
    const usedRight = new Set<string>();

    for (const leftItem of selectedLeft) {
      const rightId = parsedSol.data.pairs[leftItem.id];
      const rightItem = rightId ? rightMap.get(rightId) : undefined;
      if (!rightItem || usedRight.has(rightItem.id)) continue;
      usedRight.add(rightItem.id);
      nextLeft.push(leftItem);
      nextRight.push(rightItem);
      nextPairs[leftItem.id] = rightItem.id;
    }

    if (nextLeft.length < 2) {
      return null;
    }

    return {
      config: {
        mechanic: GameMechanic.match,
        ...(instructions ? { instructions } : {}),
        settings: { left: nextLeft, right: nextRight },
        answerKey: { solution: { pairs: nextPairs } },
      },
      failedCount: failedLeft.length,
      reinforcementAdded,
    };
  }

  if (mechanic === GameMechanic.drag_drop) {
    const parsedSettings = DragDropSettingsSchema.safeParse(settings);
    const parsedSol = DragDropSolutionSchema.safeParse(parsedKey.data.solution);
    if (!parsedSettings.success || !parsedSol.success) {
      return null;
    }

    const failedObjects = parsedSettings.data.objects.filter(
      (obj) => isCorrectionItemCorrect(correction, obj.id) === false,
    );
    if (failedObjects.length === 0) {
      return null;
    }

    const targetIds = new Set(parsedSettings.data.targets.map((t) => t.id));
    if (targetIds.size < 2) {
      return null;
    }

    const selectedObjects = [...failedObjects];
    let reinforcementAdded = false;

    if (selectedObjects.length === 1) {
      const reinforcement = parsedSettings.data.objects.find(
        (obj) =>
          isCorrectionItemCorrect(correction, obj.id) === true &&
          targetIds.has(parsedSol.data.placements[obj.id] ?? ''),
      );
      if (reinforcement) {
        selectedObjects.push(reinforcement);
        reinforcementAdded = true;
      }
    }

    if (selectedObjects.length < 2) {
      return null;
    }

    const nextPlacements: Record<string, string> = {};
    for (const obj of selectedObjects) {
      const targetId = parsedSol.data.placements[obj.id];
      if (targetId && targetIds.has(targetId)) {
        nextPlacements[obj.id] = targetId;
      }
    }

    return {
      config: {
        mechanic: GameMechanic.drag_drop,
        ...(instructions ? { instructions } : {}),
        settings: {
          objects: selectedObjects,
          targets: parsedSettings.data.targets,
        },
        answerKey: { solution: { placements: nextPlacements } },
      },
      failedCount: failedObjects.length,
      reinforcementAdded,
    };
  }

  if (mechanic === GameMechanic.order_words) {
    const parsedSettings = OrderWordsSettingsSchema.safeParse(settings);
    const parsedSol = OrderWordsSolutionSchema.safeParse(parsedKey.data.solution);
    if (!parsedSettings.success || !parsedSol.success) {
      return null;
    }

    if (Array.isArray(parsedSettings.data.sentences) && parsedSettings.data.sentences.length > 0) {
      const failedSentences = parsedSettings.data.sentences.filter(
        (sentence) => isCorrectionItemCorrect(correction, sentence.id) === false,
      );
      if (failedSentences.length === 0) {
        return null;
      }

      const nextSolutionSentences: Record<string, string[]> = {};
      for (const sentence of failedSentences) {
        const expected = parsedSol.data.sentences?.[sentence.id];
        if (expected && expected.length >= 2) {
          nextSolutionSentences[sentence.id] = expected;
        }
      }
      if (Object.keys(nextSolutionSentences).length === 0) {
        return null;
      }

      return {
        config: {
          mechanic: GameMechanic.order_words,
          ...(instructions ? { instructions } : {}),
          settings: { sentences: failedSentences },
          answerKey: { solution: { sentences: nextSolutionSentences } },
        },
        failedCount: failedSentences.length,
        reinforcementAdded: false,
      };
    }

    // Legacy single-sentence order_words: correction keys are pos_0, pos_1, ...
    const hasFailedPosition = Object.entries(correction).some(
      ([key, value]) =>
        key.startsWith('pos_') && isRecord(value) && value.correct === false,
    );
    if (!hasFailedPosition || !parsedSettings.data.tokens || !parsedSol.data.tokenIds) {
      return null;
    }

    return {
      config: {
        mechanic: GameMechanic.order_words,
        ...(instructions ? { instructions } : {}),
        settings: { tokens: parsedSettings.data.tokens },
        answerKey: { solution: { tokenIds: parsedSol.data.tokenIds } },
      },
      failedCount: 1,
      reinforcementAdded: false,
    };
  }

  if (mechanic === GameMechanic.timed_choice) {
    const parsedSettings = TimedChoiceSettingsSchema.safeParse(settings);
    const parsedSol = TimedChoiceSolutionSchema.safeParse(parsedKey.data.solution);
    if (!parsedSettings.success || !parsedSol.success) {
      return null;
    }

    const failedQuestions = parsedSettings.data.questions.filter(
      (q) => isCorrectionItemCorrect(correction, q.id) === false,
    );
    if (failedQuestions.length === 0) {
      return null;
    }

    const nextChoices: Record<string, string> = {};
    for (const q of failedQuestions) {
      const expected = parsedSol.data.choices[q.id];
      if (expected) {
        nextChoices[q.id] = expected;
      }
    }
    if (Object.keys(nextChoices).length === 0) {
      return null;
    }

    return {
      config: {
        mechanic: GameMechanic.timed_choice,
        ...(instructions ? { instructions } : {}),
        settings: {
          timeLimitSeconds: parsedSettings.data.timeLimitSeconds,
          questions: failedQuestions,
        },
        answerKey: { solution: { choices: nextChoices } },
      },
      failedCount: failedQuestions.length,
      reinforcementAdded: false,
    };
  }

  return null;
}
