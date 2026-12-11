import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  GameConfigSchema,
  GameMechanic,
  Level,
  calculateDragDropScore,
  calculateMatchScore,
  calculateMultiOrderWordsScore,
  calculateTimedChoiceScore,
  getOrderWordsSentences,
  reconstructMemoryPlays,
  scoreToGameStars,
  toPublicConfig,
  validateActivityPayload,
  type GamePublicConfig,
} from '@upward-english/shared';

vi.mock('../src/components/listen-button', () => ({
  ListenButton: ({ text }: { text: string }) => (
    <button type="button" aria-label={`Escuchar: ${text}`} data-listen-text={text}>
      Escuchar
    </button>
  ),
}));

import {
  buildActivityPayload,
  parseInitialDragDrop,
  parseInitialGameInstructions,
  parseInitialMatchPairs,
  parseInitialMemory,
  parseInitialOrderWordsSentences,
  parseInitialTimedChoice,
} from '../src/app/(teacher)/actividades/editor/activity-editor-helpers';
import {
  getStringProp,
  isGameAnswerKey,
  isGamePublicConfig,
  isRecord,
  type GameMechanicType,
} from '../src/app/(teacher)/actividades/editor/types';
import { GameRenderer } from '../src/components/activities/GameRenderer';
import { speak, speechSegments } from '../src/lib/speech';

const UUIDS = {
  matchL1: '11111111-1111-4111-8111-111111111101',
  matchL2: '11111111-1111-4111-8111-111111111102',
  matchR1: '11111111-1111-4111-8111-111111111103',
  matchR2: '11111111-1111-4111-8111-111111111104',

  owSentence1: '22222222-2222-4222-8222-222222222201',
  owTok1: '22222222-2222-4222-8222-222222222202',
  owTok2: '22222222-2222-4222-8222-222222222203',
  owTok3: '22222222-2222-4222-8222-222222222204',

  ddObj1: '33333333-3333-4333-8333-333333333301',
  ddObj2: '33333333-3333-4333-8333-333333333302',
  ddTarget1: '33333333-3333-4333-8333-333333333303',
  ddTarget2: '33333333-3333-4333-8333-333333333304',

  memCard1: '44444444-4444-4444-8444-444444444401',
  memCard2: '44444444-4444-4444-8444-444444444402',
  memCard3: '44444444-4444-4444-8444-444444444403',
  memCard4: '44444444-4444-4444-8444-444444444404',

  tcQ1: '55555555-5555-4555-8555-555555555501',
  tcOpt1: '55555555-5555-4555-8555-555555555502',
  tcOpt2: '55555555-5555-4555-8555-555555555503',
} as const;

interface GameFixture {
  mechanic: GameMechanicType;
  instructions: string;
  config: Record<string, unknown>;
  answerKey: Record<string, unknown>;
}

const GAME_FIXTURES: GameFixture[] = [
  {
    mechanic: 'match',
    instructions: 'Une cada palabra en inglés con su significado en español.',
    config: {
      mechanic: 'match',
      instructions: '  Une cada palabra en inglés con su significado en español.  ',
      settings: {
        left: [
          { id: UUIDS.matchL1, text: 'Apple' },
          { id: UUIDS.matchL2, text: 'Book' },
        ],
        right: [
          { id: UUIDS.matchR1, text: 'Manzana' },
          { id: UUIDS.matchR2, text: 'Libro' },
        ],
      },
    },
    answerKey: {
      solution: {
        pairs: {
          [UUIDS.matchL1]: UUIDS.matchR1,
          [UUIDS.matchL2]: UUIDS.matchR2,
        },
      },
    },
  },
  {
    mechanic: 'order_words',
    instructions: 'Ordena las palabras para formar una oración correcta.',
    config: {
      mechanic: 'order_words',
      instructions: '  Ordena las palabras para formar una oración correcta.  ',
      settings: {
        sentences: [
          {
            id: UUIDS.owSentence1,
            tokens: [
              { id: UUIDS.owTok1, text: 'She' },
              { id: UUIDS.owTok2, text: 'plays' },
              { id: UUIDS.owTok3, text: 'soccer' },
            ],
          },
        ],
      },
    },
    answerKey: {
      solution: {
        sentences: {
          [UUIDS.owSentence1]: [UUIDS.owTok1, UUIDS.owTok2, UUIDS.owTok3],
        },
      },
    },
  },
  {
    mechanic: 'drag_drop',
    instructions: 'Arrastra cada palabra a la categoría que corresponda.',
    config: {
      mechanic: 'drag_drop',
      instructions: '  Arrastra cada palabra a la categoría que corresponda.  ',
      settings: {
        targets: [
          { id: UUIDS.ddTarget1, text: 'Fruits' },
          { id: UUIDS.ddTarget2, text: 'Animals' },
        ],
        objects: [
          { id: UUIDS.ddObj1, text: 'Banana' },
          { id: UUIDS.ddObj2, text: 'Tiger' },
        ],
      },
    },
    answerKey: {
      solution: {
        placements: {
          [UUIDS.ddObj1]: UUIDS.ddTarget1,
          [UUIDS.ddObj2]: UUIDS.ddTarget2,
        },
      },
    },
  },
  {
    mechanic: 'memory',
    instructions: 'Encuentra todas las parejas de cartas iguales.',
    config: {
      mechanic: 'memory',
      instructions: '  Encuentra todas las parejas de cartas iguales.  ',
      settings: {
        cards: [
          { id: UUIDS.memCard1, text: 'Sun' },
          { id: UUIDS.memCard2, text: 'Sol' },
          { id: UUIDS.memCard3, text: 'Moon' },
          { id: UUIDS.memCard4, text: 'Luna' },
        ],
      },
    },
    answerKey: {
      solution: {
        pairs: [
          [UUIDS.memCard1, UUIDS.memCard2],
          [UUIDS.memCard3, UUIDS.memCard4],
        ],
      },
    },
  },
  {
    mechanic: 'timed_choice',
    instructions: 'Elige la respuesta correcta antes de que termine el reloj.',
    config: {
      mechanic: 'timed_choice',
      instructions: '  Elige la respuesta correcta antes de que termine el reloj.  ',
      settings: {
        timeLimitSeconds: 25,
        questions: [
          {
            id: UUIDS.tcQ1,
            prompt: 'What color is the sky?',
            options: [
              { id: UUIDS.tcOpt1, text: 'Blue' },
              { id: UUIDS.tcOpt2, text: 'Green' },
            ],
          },
        ],
      },
    },
    answerKey: {
      solution: {
        choices: {
          [UUIDS.tcQ1]: UUIDS.tcOpt1,
        },
      },
    },
  },
];

function buildInputFromExistingGame(
  mechanic: GameMechanicType,
  config: unknown,
  answerKey: unknown,
): Parameters<typeof buildActivityPayload>[0] {
  const gameInstructions = parseInitialGameInstructions(config);
  const matchPairs = mechanic === 'match' ? parseInitialMatchPairs(config, answerKey) : [];
  const orderWordsSentences =
    mechanic === 'order_words' ? parseInitialOrderWordsSentences(config) : [];
  const dd =
    mechanic === 'drag_drop'
      ? parseInitialDragDrop(config, answerKey)
      : { targets: [], objects: [] };
  const memoryPairs = mechanic === 'memory' ? parseInitialMemory(config, answerKey) : [];
  const tc =
    mechanic === 'timed_choice'
      ? parseInitialTimedChoice(config, answerKey)
      : { timeLimit: '20', questions: [] };

  return {
    title: `Juego S07-04 ${mechanic}`,
    type: ActivityType.game,
    level: Level.A1,
    expectedDuration: '120',
    minPlausible: '15',
    fbInstructions: '',
    fbItems: [],
    examItems: [],
    oqInstructions: '',
    oqQuestions: [],
    spPrompt: '',
    spExampleUrl: '',
    spMaxDuration: '120',
    gameMechanic: mechanic,
    gameInstructions,
    orderWordsSentences,
    matchPairs,
    dragTargets: dd.targets,
    dragObjects: dd.objects,
    memoryPairs,
    timedChoiceLimit: tc.timeLimit,
    timedQuestions: tc.questions,
  };
}

function toPublicGameConfig(config: unknown, answerKey: unknown): GamePublicConfig {
  const publicCfg = toPublicConfig(ActivityType.game, config, answerKey);
  if (!isGamePublicConfig(publicCfg) || !isGameAnswerKey(publicCfg.answerKey)) {
    throw new Error('La configuración pública generada para el juego no es válida');
  }
  return publicCfg;
}

function assertPerfectScorePreserved(config: unknown, answerKey: unknown): void {
  const parsed = GameConfigSchema.parse(config);
  if (!isGameAnswerKey(answerKey)) {
    throw new Error('answerKey inválido');
  }
  const solution = answerKey.solution;

  let fraction = 0;
  if (parsed.mechanic === GameMechanic.match && 'pairs' in solution && !Array.isArray(solution.pairs)) {
    fraction = calculateMatchScore(solution.pairs, solution.pairs);
  } else if (parsed.mechanic === GameMechanic.order_words && 'sentences' in solution) {
    const normalized = getOrderWordsSentences(parsed.settings, solution);
    const fullAnswers: Record<string, string[]> = {};
    for (const s of normalized) {
      fullAnswers[s.id] = s.expectedTokenIds;
    }
    fraction = calculateMultiOrderWordsScore(normalized, fullAnswers);
  } else if (parsed.mechanic === GameMechanic.drag_drop && 'placements' in solution) {
    fraction = calculateDragDropScore(solution.placements, solution.placements);
  } else if (parsed.mechanic === GameMechanic.memory && 'pairs' in solution && Array.isArray(solution.pairs)) {
    fraction = reconstructMemoryPlays(parsed.settings.cards, solution.pairs, solution.pairs).fraction;
  } else if (parsed.mechanic === GameMechanic.timed_choice && 'choices' in solution) {
    fraction = calculateTimedChoiceScore(solution.choices, solution.choices);
  }

  const score = Math.round(fraction * 5 * 10) / 10;
  expect(fraction).toBe(1);
  expect(score).toBe(5);
  expect(scoreToGameStars(score)).toBe(3);
}

describe('S07-04 · Consigna en microjuegos (las cinco mecánicas)', () => {
  const originalWindow = globalThis.window;
  const originalUtterance = globalThis.SpeechSynthesisUtterance;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
    if (originalUtterance === undefined) {
      delete (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
    } else {
      globalThis.SpeechSynthesisUtterance = originalUtterance;
    }
    vi.restoreAllMocks();
  });

  describe('Conservación tras abrir, guardar sin cambios, reabrir y duplicar (SPEC-03 §5)', () => {
    it.each(GAME_FIXTURES)(
      '$mechanic conserva config.instructions al editar, guardar sin cambios y reabrir sin alterar settings, solución ni estrellas',
      (fixture) => {
        const input = buildInputFromExistingGame(
          fixture.mechanic,
          fixture.config,
          fixture.answerKey,
        );
        const savedPayload = buildActivityPayload(input);

        const validated = validateActivityPayload(
          ActivityType.game,
          savedPayload.config,
          savedPayload.answerKey,
          true,
        );
        const parsed = GameConfigSchema.parse(validated.validConfig);

        expect(parsed.instructions).toBe(fixture.instructions);
        expect(getStringProp(parsed, 'instructions', '')).toBe(fixture.instructions);

        // Reabrir actividad guardada desde el editor
        const reopenedInput = buildInputFromExistingGame(
          fixture.mechanic,
          parsed,
          savedPayload.answerKey,
        );
        const resavedPayload = buildActivityPayload(reopenedInput);
        const reparsed = GameConfigSchema.parse(resavedPayload.config);
        expect(reparsed.instructions).toBe(fixture.instructions);

        assertPerfectScorePreserved(resavedPayload.config, resavedPayload.answerKey);
      },
    );

    it.each(GAME_FIXTURES)(
      '$mechanic conserva config.instructions tras duplicar y guardar la copia en el editor',
      (fixture) => {
        // Simulación de duplicateActivity (copia JSON desde game_detail)
        const duplicatedConfig: unknown = JSON.parse(JSON.stringify(fixture.config));
        const duplicatedAnswerKey: unknown = JSON.parse(JSON.stringify(fixture.answerKey));

        const copyInput = buildInputFromExistingGame(
          fixture.mechanic,
          duplicatedConfig,
          duplicatedAnswerKey,
        );
        const savedCopyPayload = buildActivityPayload(copyInput);
        const parsedCopy = GameConfigSchema.parse(savedCopyPayload.config);

        expect(parsedCopy.instructions).toBe(fixture.instructions);
        assertPerfectScorePreserved(savedCopyPayload.config, savedCopyPayload.answerKey);
      },
    );
  });

  describe('Visibilidad en GameRenderer (Kids y Teens) y lectura en Kids (SPEC-06, SPEC-09 RF-22)', () => {
    it.each(GAME_FIXTURES)(
      '$mechanic muestra la consigna en Kids (con botón Escuchar) y en Teens (sin botón Escuchar)',
      (fixture) => {
        const savedPayload = buildActivityPayload(
          buildInputFromExistingGame(fixture.mechanic, fixture.config, fixture.answerKey),
        );
        const publicConfig = toPublicGameConfig(savedPayload.config, savedPayload.answerKey);

        const kidsHtml = renderToString(
          <GameRenderer
            config={publicConfig}
            initialState={{}}
            theme="kids"
            soundEnabled={true}
            onEvent={() => {}}
            onComplete={() => {}}
          />,
        );
        expect(kidsHtml).toContain(fixture.instructions);
        expect(kidsHtml).toContain(`aria-label="Escuchar: ${fixture.instructions}"`);

        const teensHtml = renderToString(
          <GameRenderer
            config={publicConfig}
            initialState={{}}
            theme="teens"
            soundEnabled={false}
            onEvent={() => {}}
            onComplete={() => {}}
          />,
        );
        expect(teensHtml).toContain(fixture.instructions);
        expect(teensHtml).not.toContain(`aria-label="Escuchar: ${fixture.instructions}"`);
      },
    );

    it('lee consignas en español con voz es-CO y consignas en inglés con voz en-US en Kids', () => {
      const spoken: Array<{ text: string; lang: string }> = [];

      class MockUtterance {
        text: string;
        lang = '';
        rate = 1;
        onend: (() => void) | null = null;
        onerror: (() => void) | null = null;
        constructor(text: string) {
          this.text = text;
        }
      }

      globalThis.SpeechSynthesisUtterance =
        MockUtterance as unknown as typeof SpeechSynthesisUtterance;
      globalThis.window = {
        speechSynthesis: {
          getVoices: () => [
            { name: 'Spanish CO', lang: 'es-CO' },
            { name: 'English US', lang: 'en-US' },
          ],
          cancel: vi.fn(),
          speak: vi.fn((utterance: MockUtterance) => {
            spoken.push({ text: utterance.text, lang: utterance.lang });
            utterance.onend?.();
          }),
        },
      } as unknown as Window & typeof globalThis;

      const spanishInstruction = 'Une cada palabra en inglés con su significado.';
      const englishInstruction = 'Match each English word with its picture.';

      expect(speechSegments(spanishInstruction)).toEqual([
        { text: spanishInstruction, lang: 'es-CO' },
      ]);
      expect(speechSegments(englishInstruction)).toEqual([
        { text: englishInstruction, lang: 'en-US' },
      ]);

      speak(spanishInstruction);
      speak(englishInstruction);

      expect(spoken).toEqual([
        { text: spanishInstruction, lang: 'es-CO' },
        { text: englishInstruction, lang: 'en-US' },
      ]);
    });
  });

  describe('Compatibilidad con microjuegos sin consigna', () => {
    it.each(GAME_FIXTURES)(
      '$mechanic omite instructions al guardar cuando falta o solo tiene espacios, y GameRenderer no muestra banner ni Escuchar',
      (fixture) => {
        const configWithoutInstructions: Record<string, unknown> = {
          mechanic: fixture.config.mechanic,
          settings: fixture.config.settings,
        };
        const configWithBlankInstructions: Record<string, unknown> = {
          ...configWithoutInstructions,
          instructions: '   ',
        };

        for (const rawConfig of [configWithoutInstructions, configWithBlankInstructions]) {
          const payload = buildActivityPayload(
            buildInputFromExistingGame(fixture.mechanic, rawConfig, fixture.answerKey),
          );
          const parsed = GameConfigSchema.parse(payload.config);

          expect(parsed.instructions).toBeUndefined();
          expect(isRecord(payload.config)).toBe(true);
          if (isRecord(payload.config)) {
            expect('instructions' in payload.config).toBe(false);
          }

          const publicConfig = toPublicGameConfig(payload.config, payload.answerKey);
          for (const theme of ['kids', 'teens'] as const) {
            const html = renderToString(
              <GameRenderer
                config={publicConfig}
                initialState={{}}
                theme={theme}
                soundEnabled={theme === 'kids'}
                onEvent={() => {}}
                onComplete={() => {}}
              />,
            );
            expect(html).not.toContain(fixture.instructions);
            expect(html).not.toContain('aria-label="Escuchar:');
          }
        }
      },
    );
  });
});
