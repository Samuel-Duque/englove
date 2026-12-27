import { describe, expect, it } from 'vitest';
import {
  ActivityType,
  ActivityValidationError,
  AssignmentItemAnalysisResponseSchema,
  GradebookActivityTypeSchema,
  LISTENING_AUDIO_PLAY_ITEM_ID,
  LISTENING_MAX_IMAGES,
  ListeningConfigSchema,
  RuntimeViewSchema,
  StudentFeedbackListResponseSchema,
  extractActivityMediaAssetIds,
  hydrateActivityMediaUrls,
  remapActivityMediaAssetIds,
  resolveActivityDurations,
  stripActivityMediaUrls,
  toPublicConfig,
  validateActivityPayload,
} from '../src';

const AUDIO_1 = '11111111-1111-4111-8111-111111111111';
const AUDIO_2 = '11111111-1111-4111-8111-111111111112';
const IMG_1 = '22222222-2222-4222-8222-222222222221';
const IMG_2 = '22222222-2222-4222-8222-222222222222';
const IMG_1_CLONED = '33333333-3333-4333-8333-333333333331';
const AUDIO_1_CLONED = '33333333-3333-4333-8333-333333333332';

const Q1_ID = '44444444-4444-4444-8444-444444444401';
const Q1_OPT1 = '55555555-5555-4555-8555-555555555501';
const Q1_OPT2 = '55555555-5555-4555-8555-555555555502';
const Q1_OPT3 = '55555555-5555-4555-8555-555555555503';

const Q2_ID = '44444444-4444-4444-8444-444444444402';
const Q2_TRUE = '66666666-6666-4666-8666-666666666601';
const Q2_FALSE = '66666666-6666-4666-8666-666666666602';

function makeValidListening(overrides?: Partial<{
  withAudio: boolean;
  maxPlays: number | null;
  transcript: string;
  showTranscriptAfterClose: boolean;
}>) {
  const withAudio = overrides?.withAudio ?? true;
  return {
    config: {
      instructions: 'Listen carefully and choose the correct answer.',
      media: withAudio
        ? {
            audioAssetId: AUDIO_1,
            audioUrl: 'https://r2.example.com/audio1.mp3',
            imageAssetId: IMG_1,
            imageAlt: 'A family at the park',
            imageUrl: 'https://r2.example.com/img1.png',
          }
        : {
            imageAssetId: IMG_1,
            imageAlt: 'A family at the park',
          },
      maxPlays: overrides?.maxPlays ?? 2,
      transcript: overrides?.transcript ?? 'Tom plays soccer on Saturdays.',
      showTranscriptAfterClose: overrides?.showTranscriptAfterClose ?? true,
      questions: [
        {
          id: Q1_ID,
          kind: 'multiple_choice' as const,
          prompt: 'When does Tom play soccer?',
          options: [
            { id: Q1_OPT1, text: 'On Saturdays' },
            { id: Q1_OPT2, text: 'On Mondays' },
            { id: Q1_OPT3, text: 'On Fridays' },
          ],
          explanation: 'He says he plays soccer every Saturday.',
          media: {
            imageAssetId: IMG_2,
            imageAlt: 'Soccer ball',
            imageUrl: 'https://r2.example.com/img2.png',
          },
        },
        {
          id: Q2_ID,
          kind: 'true_false' as const,
          prompt: 'Tom plays soccer on Mondays.',
          options: [
            { id: Q2_TRUE, text: 'True' },
            { id: Q2_FALSE, text: 'False' },
          ],
          explanation: 'He plays on Saturdays, not Mondays.',
        },
      ],
    },
    answerKey: {
      questions: {
        [Q1_ID]: Q1_OPT1,
        [Q2_ID]: Q2_FALSE,
      },
    },
  };
}

describe('SPEC-23 RF-1: Contratos Zod, proyección pública y multimedia de ActivityType.listening', () => {
  it('valida draft sin audio y exige LISTENING_AUDIO_REQUIRED al publicar', () => {
    const { config, answerKey } = makeValidListening({ withAudio: false });
    const draft = validateActivityPayload(ActivityType.listening, config, answerKey, false);
    expect(draft.validAnswerKey).toEqual(answerKey);

    expect(() =>
      validateActivityPayload(ActivityType.listening, config, answerKey, true),
    ).toThrow(ActivityValidationError);

    try {
      validateActivityPayload(ActivityType.listening, config, answerKey, true);
    } catch (err) {
      expect(err).toBeInstanceOf(ActivityValidationError);
      expect(err instanceof ActivityValidationError ? err.code : '').toBe(
        'LISTENING_AUDIO_REQUIRED',
      );
    }
  });

  it('valida publicación con audio principal, MC (2..6), VF (2), maxPlays y rechaza duplicados/HTML', () => {
    const { config, answerKey } = makeValidListening({ withAudio: true });
    const published = validateActivityPayload(ActivityType.listening, config, answerKey, true);
    expect(published.validConfig).toBeDefined();

    // VF con 3 opciones falla
    const badTf = {
      ...config,
      questions: [
        {
          id: Q2_ID,
          kind: 'true_false',
          prompt: 'Statement',
          options: [
            { id: Q1_OPT1, text: 'True' },
            { id: Q1_OPT2, text: 'False' },
            { id: Q1_OPT3, text: 'Maybe' },
          ],
        },
      ],
    };
    expect(ListeningConfigSchema.safeParse(badTf).success).toBe(false);

    // Opciones duplicadas tras trim().toLowerCase()
    const dupOpts = {
      ...config,
      questions: [
        {
          id: Q1_ID,
          kind: 'multiple_choice',
          prompt: 'Pick one',
          options: [
            { id: Q1_OPT1, text: ' Apple ' },
            { id: Q1_OPT2, text: 'apple' },
          ],
        },
      ],
    };
    expect(ListeningConfigSchema.safeParse(dupOpts).success).toBe(false);

    // HTML en transcript rechazado
    expect(
      ListeningConfigSchema.safeParse({ ...config, transcript: '<b>Hello</b>' }).success,
    ).toBe(false);

    // maxPlays fuera de 1..10 rechazado
    expect(ListeningConfigSchema.safeParse({ ...config, maxPlays: 0 }).success).toBe(false);
    expect(ListeningConfigSchema.safeParse({ ...config, maxPlays: 11 }).success).toBe(false);
    expect(ListeningConfigSchema.safeParse({ ...config, maxPlays: null }).success).toBe(true);
  });

  it('exige biyección exacta entre questions y answerKey y respeta tope de imágenes', () => {
    const { config, answerKey } = makeValidListening();
    expect(() =>
      validateActivityPayload(
        ActivityType.listening,
        config,
        { questions: { [Q1_ID]: Q1_OPT1 } },
        true,
      ),
    ).toThrow(ActivityValidationError);

    expect(() =>
      validateActivityPayload(
        ActivityType.listening,
        config,
        { questions: { [Q1_ID]: Q1_OPT1, [Q2_ID]: Q1_OPT2 } },
        true,
      ),
    ).toThrow(ActivityValidationError);

    // Más de 10 imágenes distintas falla
    const manyQuestions = Array.from({ length: LISTENING_MAX_IMAGES + 1 }, (_, i) => ({
      id: `77777777-7777-4777-8777-7777777777${String(i).padStart(2, '0')}`,
      kind: 'true_false' as const,
      prompt: `Question ${i + 1}`,
      options: [
        { id: `88888888-8888-4888-8888-8888888881${String(i).padStart(2, '0')}`, text: 'True' },
        { id: `88888888-8888-4888-8888-8888888882${String(i).padStart(2, '0')}`, text: 'False' },
      ],
      media: {
        imageAssetId: `99999999-9999-4999-8999-9999999999${String(i).padStart(2, '0')}`,
      },
    }));
    expect(
      ListeningConfigSchema.safeParse({
        media: { audioAssetId: AUDIO_1 },
        questions: manyQuestions,
      }).success,
    ).toBe(false);

    // Audio prohibido dentro de questions[].media
    const qWithAudio = {
      ...config,
      questions: [
        {
          ...config.questions[0],
          media: { audioAssetId: AUDIO_2 },
        },
      ],
    };
    expect(ListeningConfigSchema.safeParse(qWithAudio).success).toBe(false);
  });

  it('toPublicConfig elimina answerKey, transcript, showTranscriptAfterClose y explanations', () => {
    const { config, answerKey } = makeValidListening();
    const pub = toPublicConfig(ActivityType.listening, { ...config, answerKey });

    expect(pub).not.toHaveProperty('answerKey');
    expect(pub).not.toHaveProperty('answer_key');
    expect(pub).not.toHaveProperty('transcript');
    expect(pub).not.toHaveProperty('showTranscriptAfterClose');
    expect(pub.maxPlays).toBe(2);
    const questions = Array.isArray(pub.questions) ? pub.questions : [];
    expect(questions.length).toBe(2);
    for (const q of questions) {
      expect(q).not.toHaveProperty('explanation');
    }
  });

  it('extract/strip/hydrate/remap procesan questions[].media y resuelve duraciones válidas', () => {
    const { config } = makeValidListening();
    const extracted = extractActivityMediaAssetIds(config);
    expect(extracted.audioAssetIds).toEqual([AUDIO_1]);
    expect(extracted.imageAssetIds).toEqual([IMG_1, IMG_2]);

    const stripped = stripActivityMediaUrls(config);
    expect(stripped.media?.imageUrl).toBeUndefined();
    expect(stripped.media?.audioUrl).toBeUndefined();
    expect(stripped.questions[0]?.media?.imageUrl).toBeUndefined();

    const hydrated = hydrateActivityMediaUrls(
      stripped,
      new Map([[IMG_1, 'https://signed/1.png'], [IMG_2, 'https://signed/2.png']]),
      new Map([[AUDIO_1, { url: 'https://signed/a.mp3', durationSeconds: 45, isConverted: true, transcodeFailed: false }]]),
    );
    expect(hydrated.media?.audioUrl).toBe('https://signed/a.mp3');
    expect(hydrated.questions[0]?.media?.imageUrl).toBe('https://signed/2.png');

    const remapped = remapActivityMediaAssetIds(
      hydrated,
      new Map([[IMG_1, IMG_1_CLONED], [IMG_2, IMG_2]]),
      new Map([[AUDIO_1, AUDIO_1_CLONED]]),
    );
    expect(remapped.media?.audioAssetId).toBe(AUDIO_1_CLONED);
    expect(remapped.media?.imageAssetId).toBe(IMG_1_CLONED);
    expect(remapped.media?.audioUrl).toBeUndefined();
    expect(remapped.questions[0]?.media?.imageAssetId).toBe(IMG_2);
    expect(remapped.questions[0]?.media?.imageUrl).toBeUndefined();

    const durations = resolveActivityDurations(ActivityType.listening, config);
    expect(durations.minPlausibleSeconds).toBeLessThanOrEqual(durations.expectedDurationSeconds);
    expect(durations.expectedDurationSeconds).toBeGreaterThanOrEqual(60);
    expect(LISTENING_AUDIO_PLAY_ITEM_ID).toBe('__audio_play');
  });

  it('extiende contratos API de gradebook, item-analysis, runtime y feedback', () => {
    expect(GradebookActivityTypeSchema.parse('listening')).toBe(ActivityType.listening);
    expect(
      AssignmentItemAnalysisResponseSchema.parse({
        assignmentId: AUDIO_1,
        activityId: AUDIO_2,
        activityTitle: 'Listening 1',
        activityType: ActivityType.listening,
        gradedStudentCount: 0,
        evaluatedAt: new Date().toISOString(),
        blanks: [],
      }).activityType,
    ).toBe(ActivityType.listening);
    expect(
      RuntimeViewSchema.parse({
        attempt: { id: AUDIO_1 },
        activity: { id: AUDIO_2, title: 'L1', type: ActivityType.listening, level: 'A1' },
        audioPlayCount: 1,
        transcript: 'Hello world',
      }).audioPlayCount,
    ).toBe(1);
    expect(
      StudentFeedbackListResponseSchema.parse({
        items: [
          {
            assignmentId: AUDIO_1,
            activityTitle: 'L1',
            activityType: ActivityType.listening,
            latestAttempt: { id: AUDIO_2, attemptNumber: 1, score: 4.5, stars: 3 },
            hasAvailableRetry: false,
            transcript: 'Hello world',
            attempts: [],
          },
        ],
      }).items[0]?.transcript,
    ).toBe('Hello world');
  });
});
