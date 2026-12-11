import React from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  ExamConfigSchema,
  FillBlankConfigSchema,
  Level,
  normalizeExamWeights,
  toPublicConfig,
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
  parseInitialExamItems,
  parseInitialFillBlankItems,
} from '../src/app/(teacher)/actividades/editor/activity-editor-helpers';
import { getStringProp, type FormSentenceItem } from '../src/app/(teacher)/actividades/editor/types';
import {
  ExamRunnerSection,
  FillBlankRunnerSection,
} from '../src/app/(student)/actividad/[attemptId]/runner/FillBlankExamRunner';
import { speak, speechSegments } from '../src/lib/speech';

const ITEM_1_ID = '11111111-1111-4111-8111-111111111111';
const BLANK_1_ID = '22222222-2222-4222-8222-222222222222';
const OPT_1A_ID = '33333333-3333-4333-8333-333333333333';
const OPT_1B_ID = '44444444-4444-4444-8444-444444444444';

const ITEM_2_ID = '55555555-5555-4555-8555-555555555555';
const BLANK_2_ID = '66666666-6666-4666-8666-666666666666';
const OPT_2A_ID = '77777777-7777-4777-8777-777777777777';
const OPT_2B_ID = '88888888-8888-4888-8888-888888888888';

function makeSentenceItem(
  itemId: string,
  blankId: string,
  optAId: string,
  optBId: string,
  prompt: string,
  weight?: string,
): FormSentenceItem {
  return {
    id: itemId,
    prompt,
    weight,
    blanks: [
      {
        id: blankId,
        options: [
          { id: optAId, text: 'plays' },
          { id: optBId, text: 'play' },
        ],
        correctOptionId: optAId,
      },
    ],
  };
}

function makeBasePayloadInput(
  type: ActivityType,
  fbInstructions: string,
): Parameters<typeof buildActivityPayload>[0] {
  const fbItem = makeSentenceItem(
    ITEM_1_ID,
    BLANK_1_ID,
    OPT_1A_ID,
    OPT_1B_ID,
    `She {{${BLANK_1_ID}}} soccer every day.`,
  );
  const examItem1 = makeSentenceItem(
    ITEM_1_ID,
    BLANK_1_ID,
    OPT_1A_ID,
    OPT_1B_ID,
    `She {{${BLANK_1_ID}}} soccer every day.`,
    '60',
  );
  const examItem2 = makeSentenceItem(
    ITEM_2_ID,
    BLANK_2_ID,
    OPT_2A_ID,
    OPT_2B_ID,
    `He {{${BLANK_2_ID}}} chess on Fridays.`,
    '40',
  );

  return {
    title: 'Consigna de prueba S07-02',
    type,
    level: Level.A1,
    expectedDuration: '120',
    minPlausible: '10',
    fbInstructions,
    fbItems: [fbItem],
    examItems: [examItem1, examItem2],
    oqInstructions: '',
    oqQuestions: [],
    spPrompt: '',
    spExampleUrl: '',
    spMaxDuration: '120',
    gameMechanic: 'order_words',
    orderWordsSentences: [],
    matchPairs: [],
    dragTargets: [],
    dragObjects: [],
    memoryPairs: [],
    timedChoiceLimit: '20',
    timedQuestions: [],
  };
}

describe('S07-02 · Consignas en Completar espacios y Examen', () => {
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

  describe('Guardado y reapertura en el editor (SPEC-03)', () => {
    it('conserva instructions en fill_blank, valida con FillBlankConfigSchema y las recupera al reabrir', () => {
      const payload = buildActivityPayload(
        makeBasePayloadInput(
          ActivityType.fill_blank,
          '  Completa cada oración usando el presente simple.  ',
        ),
      );

      const parsed = FillBlankConfigSchema.safeParse(payload.config);
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;

      expect(parsed.data.instructions).toBe('Completa cada oración usando el presente simple.');
      expect(getStringProp(parsed.data, 'instructions', '')).toBe(
        'Completa cada oración usando el presente simple.',
      );

      const reopenedItems = parseInitialFillBlankItems(parsed.data, payload.answerKey);
      expect(reopenedItems).toHaveLength(1);
    });

    it('conserva instructions en exam sin alterar pesos ni answerKey, valida con ExamConfigSchema y las recupera al reabrir', () => {
      const payload = buildActivityPayload(
        makeBasePayloadInput(
          ActivityType.exam,
          '  Responde el examen seleccionando el verbo correcto en tercera persona.  ',
        ),
      );

      const parsed = ExamConfigSchema.safeParse(payload.config);
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;

      expect(parsed.data.instructions).toBe(
        'Responde el examen seleccionando el verbo correcto en tercera persona.',
      );
      expect(parsed.data.items.map((item) => item.weight)).toEqual([60, 40]);
      expect(normalizeExamWeights(parsed.data.items).items.map((item) => item.weight)).toEqual([
        60, 40,
      ]);
      expect(payload.answerKey).toEqual({
        items: {
          [ITEM_1_ID]: { [BLANK_1_ID]: OPT_1A_ID },
          [ITEM_2_ID]: { [BLANK_2_ID]: OPT_2A_ID },
        },
      });

      const publicConfig = toPublicConfig(ActivityType.exam, parsed.data, payload.answerKey);
      expect(getStringProp(publicConfig, 'instructions', '')).toBe(
        'Responde el examen seleccionando el verbo correcto en tercera persona.',
      );
      expect(getStringProp(parsed.data, 'instructions', '')).toBe(
        'Responde el examen seleccionando el verbo correcto en tercera persona.',
      );

      const reopenedItems = parseInitialExamItems(parsed.data, payload.answerKey);
      expect(reopenedItems.map((item) => item.weight)).toEqual(['60', '40']);
    });

    it('omite instructions cuando el campo está vacío o solo tiene espacios', () => {
      const fbEmpty = buildActivityPayload(makeBasePayloadInput(ActivityType.fill_blank, '   '));
      const examEmpty = buildActivityPayload(makeBasePayloadInput(ActivityType.exam, '   '));

      const parsedFb = FillBlankConfigSchema.parse(fbEmpty.config);
      const parsedExam = ExamConfigSchema.parse(examEmpty.config);

      expect(parsedFb.instructions).toBeUndefined();
      expect(parsedExam.instructions).toBeUndefined();
      expect(getStringProp(parsedFb, 'instructions', '')).toBe('');
      expect(getStringProp(parsedExam, 'instructions', '')).toBe('');
    });
  });

  describe('Visibilidad al iniciar, reanudar y respaldo sin consigna en Kids y Teens', () => {
    const fbItems = [
      {
        id: ITEM_1_ID,
        prompt: `She {{${BLANK_1_ID}}} soccer every day.`,
        blanks: [
          {
            id: BLANK_1_ID,
            options: [
              { id: OPT_1A_ID, text: 'plays' },
              { id: OPT_1B_ID, text: 'play' },
            ],
          },
        ],
      },
    ];

    const examItems = [
      { ...fbItems[0]!, weight: 60 },
      {
        id: ITEM_2_ID,
        prompt: `He {{${BLANK_2_ID}}} chess on Fridays.`,
        blanks: [
          {
            id: BLANK_2_ID,
            options: [
              { id: OPT_2A_ID, text: 'plays' },
              { id: OPT_2B_ID, text: 'play' },
            ],
          },
        ],
        weight: 40,
      },
    ];

    it('muestra la consigna personalizada de fill_blank en Kids y Teens, y conserva el botón Escuchar en Kids', () => {
      const custom = 'Completa usando el verbo correcto según el sujeto.';

      const kidsHtml = renderToString(
        <FillBlankRunnerSection
          instructions={custom}
          items={fbItems}
          answers={{}}
          isKids={true}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(kidsHtml).toContain(custom);
      expect(kidsHtml).not.toContain('Completa los espacios en blanco con la palabra correcta:');
      expect(kidsHtml).toContain(`aria-label="Escuchar: ${custom}"`);

      const teensHtml = renderToString(
        <FillBlankRunnerSection
          instructions={custom}
          items={fbItems}
          answers={{}}
          isKids={false}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(teensHtml).toContain(custom);
      expect(teensHtml).not.toContain('Completa los espacios en blanco con la palabra correcta:');
      expect(teensHtml).not.toContain(`aria-label="Escuchar: ${custom}"`);
    });

    it('muestra la consigna personalizada de exam en Kids y Teens, y conserva el botón Escuchar en Kids', () => {
      const custom = 'Lee cada oración y elige la forma verbal correcta.';

      const kidsHtml = renderToString(
        <ExamRunnerSection
          instructions={custom}
          items={examItems}
          answers={{}}
          isKids={true}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(kidsHtml).toContain(custom);
      expect(kidsHtml).not.toContain('Examen — Responde cada una de las oraciones:');
      expect(kidsHtml).toContain(`aria-label="Escuchar: ${custom}"`);

      const teensHtml = renderToString(
        <ExamRunnerSection
          instructions={custom}
          items={examItems}
          answers={{}}
          isKids={false}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(teensHtml).toContain(custom);
      expect(teensHtml).not.toContain('Examen — Responde cada una de las oraciones:');
      expect(teensHtml).not.toContain(`aria-label="Escuchar: ${custom}"`);
    });

    it('mantiene el texto predeterminado en actividades existentes sin consigna o con espacios en blanco', () => {
      const fbDefaultKids = renderToString(
        <FillBlankRunnerSection
          items={fbItems}
          answers={{}}
          isKids={true}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(fbDefaultKids).toContain('Completa los espacios en blanco con la palabra correcta:');
      expect(fbDefaultKids).toContain(
        'aria-label="Escuchar: Completa los espacios en blanco con la palabra correcta:"',
      );

      const examDefaultTeens = renderToString(
        <ExamRunnerSection
          instructions="   "
          items={examItems}
          answers={{}}
          isKids={false}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      expect(examDefaultTeens).toContain('Examen — Responde cada una de las oraciones:');
    });

    it('sigue mostrando la consigna al reanudar un intento con respuestas previas', () => {
      const custom = 'Revisa tus respuestas antes de entregar.';
      const previousAnswers = {
        [ITEM_1_ID]: { [BLANK_1_ID]: OPT_1A_ID },
      };

      const firstRender = renderToString(
        <ExamRunnerSection
          instructions={custom}
          items={examItems}
          answers={{}}
          isKids={true}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );
      const resumedRender = renderToString(
        <ExamRunnerSection
          instructions={custom}
          items={examItems}
          answers={previousAnswers}
          isKids={true}
          isFinished={false}
          onAnswerChange={() => {}}
        />,
      );

      expect(firstRender).toContain(custom);
      expect(resumedRender).toContain(custom);
      expect(resumedRender).toContain('selected=""');
    });
  });

  describe('Lectura de consigna en Kids con el idioma correspondiente (SPEC-09 RF-22)', () => {
    it('lee la consigna en español con voz es-CO y el estímulo en inglés con voz en-US', () => {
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
          getVoices: () => [{ name: 'Spanish CO', lang: 'es-CO' }],
          cancel: vi.fn(),
          speak: vi.fn((utterance: MockUtterance) => {
            spoken.push({ text: utterance.text, lang: utterance.lang });
            utterance.onend?.();
          }),
        },
      } as unknown as Window & typeof globalThis;

      const spanishInstruction = 'Completa la oración con la opción correcta.';
      expect(speechSegments(spanishInstruction)).toEqual([
        { text: spanishInstruction, lang: 'es-CO' },
      ]);

      speak(spanishInstruction);
      expect(spoken).toEqual([{ text: spanishInstruction, lang: 'es-CO' }]);

      speak('She plays soccer every day.');
      expect(spoken[1]).toEqual({ text: 'She plays soccer every day.', lang: 'en-US' });
    });
  });
});
