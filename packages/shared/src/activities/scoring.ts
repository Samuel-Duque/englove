/**
 * Scoring formulas for all activity types and game mechanics (SPEC-03 §4, RF-6).
 * Each formula returns a fraction between 0.0 and 1.0.
 */

import { AgeSegment } from '../enums';

/**
 * Fill in the blanks:
 * Correct blanks / total blanks.
 */
// Exportado para soporte de pruebas unitarias
export function calculateFillBlankScore(
  blanksSolution: Record<string, string>,
  userAnswers: Record<string, string> = {},
): number {
  const blankIds = Object.keys(blanksSolution);
  if (blankIds.length === 0) return 0;

  let correct = 0;
  for (const bId of blankIds) {
    if (userAnswers[bId] && userAnswers[bId] === blanksSolution[bId]) {
      correct++;
    }
  }

  return correct / blankIds.length;
}

/**
 * Exam:
 * Sum of (fraction of each sentence * weight / 100), including omitted items.
 */
export function calculateExamScore(
  items: Array<{
    id: string;
    weight: number;
    blanksSolution: Record<string, string>;
  }>,
  userAnswers: Record<string, Record<string, string>> = {},
): number {
  if (items.length === 0) return 0;

  let totalScore = 0;
  for (const item of items) {
    const itemAns = userAnswers[item.id] || {};
    const itemFraction = calculateFillBlankScore(item.blanksSolution, itemAns);
    totalScore += (itemFraction * item.weight) / 100;
  }

  return Math.min(1, Math.max(0, totalScore));
}

/**
 * Match:
 * Correct pairs / total left elements.
 * Each leftId adds 1 if userPairs[leftId] === pairsSolution[leftId] without reusing an already assigned rightId (SPEC-06 §4 Rule 3).
 */
export function calculateMatchScore(
  pairsSolution: Record<string, string>,
  userPairs: Record<string, string> = {},
): number {
  const leftIds = Object.keys(pairsSolution || {});
  if (leftIds.length === 0) return 0;

  const usedRightIds = new Set<string>();
  let correct = 0;
  for (const lId of leftIds) {
    const expectedRight = pairsSolution[lId];
    const userRight = userPairs[lId];
    if (userRight && userRight === expectedRight && !usedRightIds.has(userRight)) {
      usedRightIds.add(userRight);
      correct++;
    }
  }

  return correct / leftIds.length;
}

/**
 * Order words:
 * Tokens whose text matches expected position / total tokens.
 * Position i adds 1 if userTokenId exists in tokens, was not repeated before, and matches expected text (SPEC-06 §4 Rule 3).
 */
export function calculateOrderWordsScore(
  tokens: Array<{ id: string; text: string }>,
  expectedTokenIds: string[],
  userTokenIds: string[] = [],
): number {
  if (!expectedTokenIds || expectedTokenIds.length === 0) return 0;

  const tokenMap = new Map<string, string>();
  for (const t of tokens || []) {
    tokenMap.set(t.id, t.text.trim());
  }

  const seenUserTokenIds = new Set<string>();
  let correct = 0;
  for (let i = 0; i < expectedTokenIds.length; i++) {
    const expId = expectedTokenIds[i];
    if (!expId) continue;
    const expectedText = tokenMap.get(expId);
    const userTokenId = userTokenIds[i];

    if (userTokenId && tokenMap.has(userTokenId) && !seenUserTokenIds.has(userTokenId)) {
      seenUserTokenIds.add(userTokenId);
      const userText = tokenMap.get(userTokenId);
      if (expectedText !== undefined && userText !== undefined && expectedText === userText) {
        correct++;
      }
    }
  }

  return correct / expectedTokenIds.length;
}

/**
 * Multi-sentence order_words:
 * Average of calculateOrderWordsScore across all sentences.
 */
export function calculateMultiOrderWordsScore(
  sentences: Array<{
    id: string;
    tokens: Array<{ id: string; text: string }>;
    expectedTokenIds: string[];
  }>,
  userSentenceTokenIds: Record<string, string[]> = {},
): number {
  if (!sentences || sentences.length === 0) return 0;

  let totalFraction = 0;
  for (const s of sentences) {
    const userTokens = userSentenceTokenIds[s.id] ?? [];
    totalFraction += calculateOrderWordsScore(s.tokens, s.expectedTokenIds, userTokens);
  }

  return totalFraction / sentences.length;
}

/**
 * Drag and drop:
 * Objects in correct destination / total objects.
 */
export function calculateDragDropScore(
  placementsSolution: Record<string, string>,
  userPlacements: Record<string, string> = {},
): number {
  const objectIds = Object.keys(placementsSolution || {});
  if (objectIds.length === 0) return 0;

  let correct = 0;
  for (const objId of objectIds) {
    if (userPlacements[objId] && userPlacements[objId] === placementsSolution[objId]) {
      correct++;
    }
  }

  return correct / objectIds.length;
}

/**
 * Memory cards:
 * Pairs found / (total pairs + failed selections).
 * (SPEC-03 §4, RF-6: "memory: dos parejas / un fallo = 2/3")
 */
// Exportado para soporte de pruebas unitarias
export function calculateMemoryScore(
  totalPairs: number,
  resolvedPairs: number,
  failedSelections: number = 0,
): number {
  const denominator = totalPairs + failedSelections;
  if (denominator <= 0) return 0;

  return Math.min(1, Math.max(0, resolvedPairs / denominator));
}

export interface MemoryReconstructionResult {
  foundPairs: number;
  totalPairs: number;
  failedSelections: number;
  resolvedPairs: Array<[string, string]>;
  fraction: number;
}

/**
 * Pure sequential replay of memory card turns (SPEC-06 §4 Rule 3, RF-7).
 * Capped at 200 tuples; ignores invalid tuples, cardA === cardB, alien IDs,
 * and plays on already resolved cards.
 */
export function reconstructMemoryPlays(
  cards: Array<{ id: string }>,
  solutionPairs: Array<[string, string]>,
  selections: Array<[string, string]> = [],
): MemoryReconstructionResult {
  const validCardIds = new Set(cards.map((c) => c.id));
  const pairKey = (idA: string, idB: string) => (idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`);

  const expectedPairSet = new Set(solutionPairs.map(([a, b]) => pairKey(a, b)));
  const resolvedPairSet = new Set<string>();
  const resolvedCardIds = new Set<string>();
  const resolvedPairs: Array<[string, string]> = [];
  let failedSelections = 0;

  const cappedSelections = selections.slice(0, 200);

  for (const tuple of cappedSelections) {
    if (!Array.isArray(tuple) || tuple.length !== 2) continue;
    const [cardA, cardB] = tuple;
    if (!cardA || !cardB || cardA === cardB) continue;
    if (!validCardIds.has(cardA) || !validCardIds.has(cardB)) continue;

    // Ignore plays on already resolved cards
    if (resolvedCardIds.has(cardA) || resolvedCardIds.has(cardB)) continue;

    const key = pairKey(cardA, cardB);
    if (expectedPairSet.has(key)) {
      resolvedPairSet.add(key);
      resolvedCardIds.add(cardA);
      resolvedCardIds.add(cardB);
      resolvedPairs.push([cardA, cardB]);
    } else {
      failedSelections++;
    }
  }

  const totalPairs = solutionPairs.length;
  const foundPairs = resolvedPairSet.size;
  let fraction = 0;
  if (foundPairs > 0 && totalPairs + failedSelections > 0) {
    fraction = Math.min(1, Math.max(0, foundPairs / (totalPairs + failedSelections)));
  }

  return {
    foundPairs,
    totalPairs,
    failedSelections,
    resolvedPairs,
    fraction,
  };
}

/**
 * Timed choice:
 * Correct questions / total questions.
 */
export function calculateTimedChoiceScore(
  choicesSolution: Record<string, string>,
  userChoices: Record<string, string | null | undefined> = {},
): number {
  const questionIds = Object.keys(choicesSolution || {});
  if (questionIds.length === 0) return 0;

  let correct = 0;
  for (const qId of questionIds) {
    if (userChoices[qId] && userChoices[qId] === choicesSolution[qId]) {
      correct++;
    }
  }

  return correct / questionIds.length;
}

/**
 * Converts score to star rating (Decisión 101, Q-02):
 * 0 stars: score === 0.0 or null/undefined
 * 1 star: 0.0 < score < 3.0
 * 2 stars: 3.0 <= score < 4.5
 * 3 stars: score >= 4.5
 */
export function scoreToStars(score: number | null | undefined): number {
  if (score === null || score === undefined || score <= 0) return 0;
  if (score < 3.0) return 1;
  if (score < 4.5) return 2;
  return 3;
}

/**
 * Microgames star calculation (SPEC-11 §4.2, P1-05):
 * percent === 0 => 0 stars
 * percent < 60 => 1 star
 * percent < 90 => 2 stars
 * percent >= 90 => 3 stars
 */
// Exportado para soporte de pruebas unitarias
export function gamePercentToStars(percent: number): number {
  if (percent >= 90) return 3;
  if (percent >= 60) return 2;
  if (percent > 0) return 1;
  return 0;
}

export function scoreToGameStars(score: number | null | undefined): number {
  if (score === null || score === undefined || score < 0.1) return 0;
  if (score < 3.0) return 1;
  if (score < 4.5) return 2;
  return 3;
}

/**
 * 10 normative motivation messages for microgames (SPEC-11 §4.2, P1-05).
 */
export function getGameMotivationMessage(score: number, ageSegment?: AgeSegment): string {
  const isTeens = ageSegment === AgeSegment.teens;

  if (score >= 5.0) {
    return isTeens
      ? '¡Partida impecable! Acertaste todos los retos.'
      : '¡Increíble! Acertaste todo en esta partida.';
  }

  if (score >= 4.5) {
    return isTeens
      ? '¡Excelente práctica! Lograste 3 estrellas; estás a un paso de una ronda sin fallos.'
      : '¡Súper bien! Conseguiste las 3 estrellas; juega otra vez si quieres acertar todas.';
  }

  if (score >= 3.0) {
    return isTeens
      ? '¡Buen ritmo! Sumaste 2 estrellas; intenta otra partida para alcanzar las 3.'
      : '¡Buen trabajo! Ganaste 2 estrellas; prueba otra ronda para llegar a 3.';
  }

  if (score >= 0.1) {
    return isTeens
      ? '¡Sumaste 1 estrella! Repasa las pistas e inténtalo de nuevo.'
      : '¡Ya tienes 1 estrella! Cada partida te ayuda a mejorar.';
  }

  return isTeens
    ? '¡No pasa nada! Vuelve a intentarlo para desbloquear tus estrellas.'
    : '¡Sigue intentando! Juega otra vez para ganar tu primera estrella.';
}
