import { describe, expect, it } from 'vitest';
import { GameMechanic } from '../enums';
import {
  CONVERTIBLE_GAME_MECHANICS,
  GameConversionError,
  buildErrorReviewGameConfig,
  convertGameMechanic,
} from './game-conversion';
import {
  GameAnswerKeySchema,
  GameConfigSchema,
  MatchSettingsSchema,
  MatchSolutionSchema,
  MemorySettingsSchema,
  TimedChoiceSettingsSchema,
  TimedChoiceSolutionSchema,
  DragDropSettingsSchema,
  DragDropSolutionSchema,
  OrderWordsSettingsSchema,
  OrderWordsSolutionSchema,
  extractGameImageAssetIds,
} from './game';
import {
  ConvertGameMechanicRequestSchema,
  UpdateWeeklyGoalRequestSchema,
  FeatureFlagsResponseSchema,
  StudentProgressViewSchema,
} from '../api';

const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function makeMatchSource() {
  const l1 = U(1);
  const l2 = U(2);
  const l3 = U(3);
  const r1 = U(11);
  const r2 = U(12);
  const r3 = U(13);
  const img1 = U(901);

  return {
    config: {
      mechanic: GameMechanic.match,
      instructions: 'Une cada animal con su traducción.',
      settings: {
        left: [
          { id: l1, text: 'Dog', imageAssetId: img1 },
          { id: l2, text: 'Cat', icon: 'cat' },
          { id: l3, text: 'Bird' },
        ],
        right: [
          { id: r1, text: 'Perro' },
          { id: r2, text: 'Gato' },
          { id: r3, text: 'Pájaro' },
        ],
      },
    },
    answerKey: {
      solution: {
        pairs: { [l1]: r1, [l2]: r2, [l3]: r3 },
      },
    },
  };
}

function makeMemorySource() {
  const c1 = U(21);
  const c2 = U(22);
  const c3 = U(23);
  const c4 = U(24);
  const c5 = U(25);
  const c6 = U(26);
  return {
    config: {
      mechanic: GameMechanic.memory,
      instructions: 'Encuentra las parejas.',
      settings: {
        cards: [
          { id: c1, text: 'Sun', icon: 'sun' },
          { id: c2, text: 'Sol' },
          { id: c3, text: 'Moon', icon: 'moon' },
          { id: c4, text: 'Luna' },
          { id: c5, text: 'Star', icon: 'star' },
          { id: c6, text: 'Estrella' },
        ],
      },
    },
    answerKey: {
      solution: {
        pairs: [
          [c1, c2],
          [c3, c4],
          [c5, c6],
        ],
      },
    },
  };
}

function makeTimedChoiceSource() {
  const q1 = U(31);
  const q2 = U(32);
  const q3 = U(33);
  const o = (n: number) => U(300 + n);
  return {
    config: {
      mechanic: GameMechanic.timed_choice,
      instructions: 'Responde rápido.',
      settings: {
        timeLimitSeconds: 15,
        questions: [
          {
            id: q1,
            prompt: 'Red',
            options: [
              { id: o(1), text: 'Rojo' },
              { id: o(2), text: 'Azul' },
              { id: o(3), text: 'Verde' },
            ],
          },
          {
            id: q2,
            prompt: 'Blue',
            options: [
              { id: o(4), text: 'Azul' },
              { id: o(5), text: 'Rojo' },
              { id: o(6), text: 'Amarillo' },
            ],
          },
          {
            id: q3,
            prompt: 'Green',
            options: [
              { id: o(7), text: 'Verde' },
              { id: o(8), text: 'Negro' },
              { id: o(9), text: 'Blanco' },
            ],
          },
        ],
      },
    },
    answerKey: {
      solution: {
        choices: {
          [q1]: o(1),
          [q2]: o(4),
          [q3]: o(7),
        },
      },
    },
  };
}

function makeDragDropSource() {
  const o1 = U(41);
  const o2 = U(42);
  const o3 = U(43);
  const t1 = U(51);
  const t2 = U(52);
  return {
    config: {
      mechanic: GameMechanic.drag_drop,
      instructions: 'Clasifica cada alimento.',
      settings: {
        objects: [
          { id: o1, text: 'Apple', icon: 'apple' },
          { id: o2, text: 'Banana' },
          { id: o3, text: 'Carrot' },
        ],
        targets: [
          { id: t1, text: 'Fruit' },
          { id: t2, text: 'Vegetable' },
        ],
      },
    },
    answerKey: {
      solution: {
        placements: {
          [o1]: t1,
          [o2]: t1,
          [o3]: t2,
        },
      },
    },
  };
}

describe('SPEC-21 RF-1: convertGameMechanic y buildErrorReviewGameConfig', () => {
  it('SPEC-21 RF-1: cubre las 12 conversiones dirigidas entre match, memory, timed_choice y drag_drop', () => {
    const sources = [
      makeMatchSource(),
      makeMemorySource(),
      makeTimedChoiceSource(),
      makeDragDropSource(),
    ];

    for (const source of sources) {
      for (const targetMechanic of CONVERTIBLE_GAME_MECHANICS) {
        if (source.config.mechanic === targetMechanic) continue;

        const result = convertGameMechanic(source.config, source.answerKey, {
          targetMechanic,
          direction: 'forward',
          distractorsPerQuestion: 2,
          seed: 'test-seed',
        });

        expect(result.config.mechanic).toBe(targetMechanic);
        expect(GameConfigSchema.safeParse(result.config).success).toBe(true);
        expect(GameAnswerKeySchema.safeParse(result.answerKey).success).toBe(true);

        // Preserve imageAssetId on match source
        if (source.config.mechanic === GameMechanic.match) {
          expect(extractGameImageAssetIds(result.config)).toEqual([U(901)]);
        }
      }
    }
  });

  it('SPEC-21 RF-1: soporta direction forward/reverse y distractores 2/3 en timed_choice con determinismo', () => {
    const source = makeMatchSource();
    const resForward = convertGameMechanic(source.config, source.answerKey, {
      targetMechanic: GameMechanic.timed_choice,
      direction: 'forward',
      distractorsPerQuestion: 2,
      seed: 'det-seed',
    });
    const resForwardAgain = convertGameMechanic(source.config, source.answerKey, {
      targetMechanic: GameMechanic.timed_choice,
      direction: 'forward',
      distractorsPerQuestion: 2,
      seed: 'det-seed',
    });
    const resReverse = convertGameMechanic(source.config, source.answerKey, {
      targetMechanic: GameMechanic.timed_choice,
      direction: 'reverse',
      distractorsPerQuestion: 3,
      seed: 'det-seed',
    });

    const parsedF = TimedChoiceSettingsSchema.parse(resForward.config.settings);
    const parsedF2 = TimedChoiceSettingsSchema.parse(resForwardAgain.config.settings);
    const parsedR = TimedChoiceSettingsSchema.parse(resReverse.config.settings);

    expect(parsedF.timeLimitSeconds).toBe(20);
    expect(parsedF.questions[0]?.prompt).toBe('Dog');
    expect(parsedF.questions[0]?.options.length).toBe(3); // 1 correcta + 2 distractores
    expect(parsedF.questions[0]?.options.map((o) => o.text)).toEqual(
      parsedF2.questions[0]?.options.map((o) => o.text),
    );
    expect(resForward.warnings.some((w) => w.includes('distractores'))).toBe(true);

    // Reverse swaps prompt and answer, and with only 3 unique texts asks for 3 distractors -> warning
    expect(parsedR.questions[0]?.prompt).toBe('Perro');
    expect(parsedR.questions[0]?.options.length).toBe(3);
    expect(resReverse.warnings.some((w) => w.includes('suficientes textos distintos'))).toBe(true);
  });

  it('SPEC-21 RF-1: recorta textos 5000 -> 200 chars con warning y limita memory a 50 parejas', () => {
    const longPrompt = 'A'.repeat(4500);
    const q1 = U(701);
    const q2 = U(702);
    const o1 = U(711);
    const o2 = U(712);
    const o3 = U(713);
    const o4 = U(714);
    const resTrunc = convertGameMechanic(
      {
        mechanic: GameMechanic.timed_choice,
        settings: {
          timeLimitSeconds: 20,
          questions: [
            { id: q1, prompt: longPrompt, options: [{ id: o1, text: 'One' }, { id: o2, text: 'Two' }] },
            { id: q2, prompt: 'Short', options: [{ id: o3, text: 'Two' }, { id: o4, text: 'One' }] },
          ],
        },
      },
      { solution: { choices: { [q1]: o1, [q2]: o3 } } },
      { targetMechanic: GameMechanic.match },
    );
    const parsedMatch = MatchSettingsSchema.parse(resTrunc.config.settings);
    expect(parsedMatch.left[0]?.text.length).toBeLessThanOrEqual(200);
    expect(parsedMatch.left[0]?.text.endsWith('…')).toBe(true);
    expect(resTrunc.warnings.some((w) => w.includes('200 caracteres'))).toBe(true);
    expect(resTrunc.warnings.some((w) => w.includes('descartaron los distractores'))).toBe(true);

    // 55 pairs -> memory caps at 50 pairs (100 cards)
    const left = Array.from({ length: 55 }, (_, i) => ({ id: U(1000 + i), text: `Word ${i}` }));
    const right = Array.from({ length: 55 }, (_, i) => ({ id: U(2000 + i), text: `Palabra ${i}` }));
    const pairs: Record<string, string> = {};
    left.forEach((l, i) => {
      pairs[l.id] = right[i]!.id;
    });
    const resCap = convertGameMechanic(
      { mechanic: GameMechanic.match, settings: { left, right } },
      { solution: { pairs } },
      { targetMechanic: GameMechanic.memory },
    );
    const parsedMem = MemorySettingsSchema.parse(resCap.config.settings);
    expect(parsedMem.cards.length).toBe(100);
    expect(resCap.warnings.some((w) => w.includes('50 parejas'))).toBe(true);
  });

  it('SPEC-21 RF-1: agrupa destinos repetidos y advierte > 6 destinos en drag_drop', () => {
    const left = Array.from({ length: 7 }, (_, i) => ({ id: U(3000 + i), text: `Item ${i}` }));
    const right = Array.from({ length: 7 }, (_, i) => ({ id: U(4000 + i), text: `Cat ${i}` }));
    const pairs: Record<string, string> = {};
    left.forEach((l, i) => {
      pairs[l.id] = right[i]!.id;
    });

    const resMany = convertGameMechanic(
      { mechanic: GameMechanic.match, settings: { left, right } },
      { solution: { pairs } },
      { targetMechanic: GameMechanic.drag_drop },
    );
    const parsedDd = DragDropSettingsSchema.parse(resMany.config.settings);
    expect(parsedDd.targets.length).toBe(7);
    expect(resMany.warnings.some((w) => w.includes('7 categorías destino'))).toBe(true);

    // Drag & drop with repeated targets -> match emits warning
    const ddSource = makeDragDropSource();
    const resDdToMatch = convertGameMechanic(ddSource.config, ddSource.answerKey, {
      targetMechanic: GameMechanic.match,
    });
    expect(resDdToMatch.warnings.some((w) => w.includes('duplicaron como pares individuales'))).toBe(
      true,
    );
  });

  it('SPEC-21 RF-1: rechaza order_words, misma mecánica y textos insuficientes con GameConversionError', () => {
    const match = makeMatchSource();
    expect(() =>
      convertGameMechanic(match.config, match.answerKey, { targetMechanic: GameMechanic.match }),
    ).toThrow(GameConversionError);

    expect(() =>
      convertGameMechanic(match.config, match.answerKey, {
        targetMechanic: GameMechanic.order_words,
      }),
    ).toThrow(GameConversionError);

    const owId = U(801);
    expect(() =>
      convertGameMechanic(
        {
          mechanic: GameMechanic.order_words,
          settings: {
            sentences: [
              { id: owId, tokens: [{ id: U(802), text: 'Hello' }, { id: U(803), text: 'world' }] },
            ],
          },
        },
        { solution: { sentences: { [owId]: [U(802), U(803)] } } },
        { targetMechanic: GameMechanic.match },
      ),
    ).toThrow(GameConversionError);

    // All answers identical -> cannot convert to timed_choice or drag_drop
    const l1 = U(811);
    const l2 = U(812);
    const r1 = U(813);
    const r2 = U(814);
    expect(() =>
      convertGameMechanic(
        {
          mechanic: GameMechanic.match,
          settings: {
            left: [{ id: l1, text: 'A' }, { id: l2, text: 'B' }],
            right: [{ id: r1, text: 'Same' }, { id: r2, text: ' same ' }],
          },
        },
        { solution: { pairs: { [l1]: r1, [l2]: r2 } } },
        { targetMechanic: GameMechanic.timed_choice },
      ),
    ).toThrow(GameConversionError);
  });

  it('SPEC-21 RF-1: buildErrorReviewGameConfig añade refuerzo con 1 error en match/drag_drop y excluye memory o 0 errores', () => {
    const match = makeMatchSource();
    const [l1, l2, l3] = match.config.settings.left.map((x) => x.id);
    const matchReview = buildErrorReviewGameConfig(
      { ...match.config, answerKey: match.answerKey },
      {
        [l1!]: { correct: false },
        [l2!]: { correct: true },
        [l3!]: { correct: true },
      },
    );
    expect(matchReview).not.toBeNull();
    expect(matchReview?.failedCount).toBe(1);
    expect(matchReview?.reinforcementAdded).toBe(true);
    const parsedMatchCfg = MatchSettingsSchema.parse(matchReview?.config.settings);
    const parsedMatchSol = MatchSolutionSchema.parse(matchReview?.config.answerKey.solution);
    expect(parsedMatchCfg.left.length).toBe(2);
    expect(Object.keys(parsedMatchSol.pairs).length).toBe(2);

    // Zero errors -> null
    expect(
      buildErrorReviewGameConfig(
        { ...match.config, answerKey: match.answerKey },
        {
          [l1!]: { correct: true },
          [l2!]: { correct: true },
          [l3!]: { correct: true },
        },
      ),
    ).toBeNull();

    // Drag drop with 1 error -> adds 1 reinforcement and keeps all targets
    const dd = makeDragDropSource();
    const [o1, o2, o3] = dd.config.settings.objects.map((x) => x.id);
    const ddReview = buildErrorReviewGameConfig(
      { ...dd.config, answerKey: dd.answerKey },
      {
        [o1!]: { correct: true },
        [o2!]: { correct: false },
        [o3!]: { correct: true },
      },
    );
    expect(ddReview).not.toBeNull();
    expect(ddReview?.failedCount).toBe(1);
    expect(ddReview?.reinforcementAdded).toBe(true);
    const parsedDdCfg = DragDropSettingsSchema.parse(ddReview?.config.settings);
    const parsedDdSol = DragDropSolutionSchema.parse(ddReview?.config.answerKey.solution);
    expect(parsedDdCfg.objects.length).toBe(2);
    expect(parsedDdCfg.targets.length).toBe(2);
    expect(Object.keys(parsedDdSol.placements).length).toBe(2);

    // Memory -> always null
    const mem = makeMemorySource();
    expect(
      buildErrorReviewGameConfig(
        { ...mem.config, answerKey: mem.answerKey },
        { summary: { foundPairs: 1, totalPairs: 3, failedSelections: 2 } },
      ),
    ).toBeNull();

    // Timed choice -> only failed questions
    const tc = makeTimedChoiceSource();
    const [q1, q2, q3] = tc.config.settings.questions.map((x) => x.id);
    const tcReview = buildErrorReviewGameConfig(
      { ...tc.config, answerKey: tc.answerKey },
      {
        [q1!]: { correct: false },
        [q2!]: { correct: true },
        [q3!]: { correct: false },
      },
    );
    expect(tcReview?.failedCount).toBe(2);
    expect(tcReview?.reinforcementAdded).toBe(false);
    expect(TimedChoiceSettingsSchema.parse(tcReview?.config.settings).questions.length).toBe(2);
    expect(
      Object.keys(TimedChoiceSolutionSchema.parse(tcReview?.config.answerKey.solution).choices)
        .length,
    ).toBe(2);

    // Order words multi-sentence
    const s1 = U(951);
    const s2 = U(952);
    const t1 = U(953);
    const t2 = U(954);
    const t3 = U(955);
    const t4 = U(956);
    const owReview = buildErrorReviewGameConfig(
      {
        mechanic: GameMechanic.order_words,
        settings: {
          sentences: [
            { id: s1, tokens: [{ id: t1, text: 'I' }, { id: t2, text: 'run' }] },
            { id: s2, tokens: [{ id: t3, text: 'She' }, { id: t4, text: 'reads' }] },
          ],
        },
        answerKey: { solution: { sentences: { [s1]: [t1, t2], [s2]: [t3, t4] } } },
      },
      { [s1]: { correct: true }, [s2]: { correct: false } },
    );
    expect(owReview?.failedCount).toBe(1);
    expect(OrderWordsSettingsSchema.parse(owReview?.config.settings).sentences?.length).toBe(1);
    expect(
      OrderWordsSolutionSchema.parse(owReview?.config.answerKey.solution).sentences?.[s2],
    ).toEqual([t3, t4]);

    // Order words legacy single sentence
    const owLegacyReview = buildErrorReviewGameConfig(
      {
        mechanic: GameMechanic.order_words,
        settings: { tokens: [{ id: t1, text: 'I' }, { id: t2, text: 'run' }] },
        answerKey: { solution: { tokenIds: [t1, t2] } },
      },
      { pos_0: { correct: false }, pos_1: { correct: true } },
    );
    expect(owLegacyReview?.failedCount).toBe(1);
    expect(owLegacyReview?.reinforcementAdded).toBe(false);
  });

  it('SPEC-21 RF-1: valida contratos Zod de API retrocompatibles', () => {
    expect(
      ConvertGameMechanicRequestSchema.safeParse({
        targetMechanic: GameMechanic.timed_choice,
        direction: 'reverse',
        distractorsPerQuestion: 3,
      }).success,
    ).toBe(true);
    expect(
      ConvertGameMechanicRequestSchema.safeParse({
        targetMechanic: GameMechanic.order_words,
      }).success,
    ).toBe(false);

    expect(UpdateWeeklyGoalRequestSchema.safeParse({ weeklyGoalActions: 1 }).success).toBe(true);
    expect(UpdateWeeklyGoalRequestSchema.safeParse({ weeklyGoalActions: 7 }).success).toBe(true);
    expect(UpdateWeeklyGoalRequestSchema.safeParse({ weeklyGoalActions: 0 }).success).toBe(false);
    expect(UpdateWeeklyGoalRequestSchema.safeParse({ weeklyGoalActions: 8 }).success).toBe(false);

    const flags = FeatureFlagsResponseSchema.parse({
      flags: { games: true },
      config: { passing_score: 3.0 },
    });
    expect(flags.config?.weekly_goal_actions).toBe(2);

    const prog = StudentProgressViewSchema.parse({
      weeklyGoal: { target: 3, completedThisWeek: 2, achieved: false, weekKey: '2026-W52' },
    });
    expect(prog.weeklyGoal?.target).toBe(3);
  });
});
