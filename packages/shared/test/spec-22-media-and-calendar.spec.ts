import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_AUDIO_MAX_BYTES,
  ACTIVITY_AUDIO_MAX_SECONDS,
  ACTIVITY_AUDIO_MIN_SECONDS,
  ACTIVITY_NON_GAME_MAX_AUDIOS,
  ACTIVITY_NON_GAME_MAX_IMAGES,
  ASSIGNMENT_CLONE_BATCH_MAX,
  ActivityAudioUploadUrlRequestSchema,
  ActivityMediaSupportSchema,
  ActivityType,
  CloneAssignmentsBatchRequestSchema,
  ExamConfigSchema,
  ExamPublishConfigSchema,
  FillBlankConfigSchema,
  OpenQuestionConfigSchema,
  SpeakingConfigSchema,
  extractActivityMediaAssetIds,
  getOpenQuestionItems,
  hydrateActivityMediaUrls,
  remapActivityMediaAssetIds,
  stripActivityMediaUrls,
  toPublicConfig,
} from '../src';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('SPEC-22 RF-1: contratos Zod multimedia y clone-batch en packages/shared', () => {
  it('expone constantes exactas de la Decisión 165', () => {
    expect(ACTIVITY_AUDIO_MIN_SECONDS).toBe(2);
    expect(ACTIVITY_AUDIO_MAX_SECONDS).toBe(180);
    expect(ACTIVITY_AUDIO_MAX_BYTES).toBe(5 * 1024 * 1024);
    expect(ACTIVITY_NON_GAME_MAX_IMAGES).toBe(10);
    expect(ACTIVITY_NON_GAME_MAX_AUDIOS).toBe(5);
    expect(ASSIGNMENT_CLONE_BATCH_MAX).toBe(25);
  });

  it('rechaza HTML en imageAlt y valida retrocompatibilidad en los 4 tipos asignables', () => {
    expect(ActivityMediaSupportSchema.safeParse({ imageAssetId: uuid(1), imageAlt: '<b>x</b>' }).success).toBe(false);

    const blankId = uuid(10);
    const opt1 = uuid(11);
    const opt2 = uuid(12);
    const fb = FillBlankConfigSchema.safeParse({
      media: { imageAssetId: uuid(1), imageAlt: 'A cat on a sofa', audioAssetId: uuid(2) },
      items: [
        {
          id: uuid(20),
          prompt: `The {{${blankId}}} sleeps.`,
          blanks: [
            {
              id: blankId,
              options: [
                { id: opt1, text: 'cat' },
                { id: opt2, text: 'dog' },
              ],
            },
          ],
          media: { audioAssetId: uuid(3) },
        },
      ],
    });
    expect(fb.success).toBe(true);

    const oq = OpenQuestionConfigSchema.safeParse({
      media: { audioAssetId: uuid(4) },
      items: [
        {
          id: uuid(21),
          prompt: 'Describe what you heard.',
          media: { imageAssetId: uuid(5) },
        },
      ],
    });
    expect(oq.success).toBe(true);

    const spk = SpeakingConfigSchema.safeParse({
      prompt: 'Repeat the greeting.',
      media: { audioAssetId: uuid(6) },
    });
    expect(spk.success).toBe(true);

    const exam = ExamConfigSchema.safeParse({
      media: { imageAssetId: uuid(7) },
      items: [
        {
          id: uuid(22),
          weight: 50,
          prompt: `She {{${blankId}}} home.`,
          blanks: [
            {
              id: blankId,
              options: [
                { id: opt1, text: 'walks' },
                { id: opt2, text: 'walk' },
              ],
            },
          ],
          media: { audioAssetId: uuid(8) },
        },
        {
          id: uuid(23),
          weight: 50,
          prompt: `He {{${blankId}}} books.`,
          blanks: [
            {
              id: blankId,
              options: [
                { id: opt1, text: 'reads' },
                { id: opt2, text: 'read' },
              ],
            },
          ],
        },
      ],
    });
    expect(exam.success).toBe(true);
    expect(ExamPublishConfigSchema.safeParse(exam.data).success).toBe(true);
  });

  it('valida topes <= 10 imágenes y <= 5 audios distintos por actividad', () => {
    const makeFbItem = (idx: number, imageAssetId?: string, audioAssetId?: string) => {
      const bId = uuid(100 + idx);
      return {
        id: uuid(200 + idx),
        prompt: `Test {{${bId}}} sentence.`,
        blanks: [
          {
            id: bId,
            options: [
              { id: uuid(300 + idx), text: 'one' },
              { id: uuid(400 + idx), text: 'two' },
            ],
          },
        ],
        ...(imageAssetId || audioAssetId
          ? { media: { ...(imageAssetId ? { imageAssetId } : {}), ...(audioAssetId ? { audioAssetId } : {}) } }
          : {}),
      };
    };

    const tooManyImages = FillBlankConfigSchema.safeParse({
      media: { imageAssetId: uuid(1) },
      items: Array.from({ length: 10 }, (_, i) => makeFbItem(i, uuid(500 + i))),
    });
    expect(tooManyImages.success).toBe(false);

    const tooManyAudios = FillBlankConfigSchema.safeParse({
      media: { audioAssetId: uuid(1) },
      items: Array.from({ length: 5 }, (_, i) => makeFbItem(i, undefined, uuid(600 + i))),
    });
    expect(tooManyAudios.success).toBe(false);

    const repeatedWithinLimit = FillBlankConfigSchema.safeParse({
      media: { audioAssetId: uuid(1) },
      items: Array.from({ length: 6 }, (_, i) => makeFbItem(i, undefined, uuid(1))),
    });
    expect(repeatedWithinLimit.success).toBe(true);
  });

  it('helpers puros extraen, limpian, hidratan y remapean sin filtrar answerKey', () => {
    const original = {
      instructions: 'Listen',
      media: {
        imageAssetId: uuid(1),
        imageAlt: 'Dog',
        imageUrl: 'https://old.example/img.png',
        audioAssetId: uuid(2),
        audioUrl: 'https://old.example/aud.mp3',
        audioDurationSeconds: 12,
        audioIsConverted: true,
        audioTranscodeFailed: false,
      },
      items: [
        {
          id: uuid(3),
          media: {
            audioAssetId: uuid(4),
            audioUrl: 'https://old.example/item.mp3',
          },
        },
      ],
    };

    expect(extractActivityMediaAssetIds(original)).toEqual({
      imageAssetIds: [uuid(1)],
      audioAssetIds: [uuid(2), uuid(4)],
    });

    const stripped = stripActivityMediaUrls(original);
    expect(stripped.media).toEqual({
      imageAssetId: uuid(1),
      imageAlt: 'Dog',
      audioAssetId: uuid(2),
    });
    expect(stripped.items[0]?.media).toEqual({ audioAssetId: uuid(4) });

    const hydrated = hydrateActivityMediaUrls(
      stripped,
      new Map([[uuid(1), 'https://new.example/img.png']]),
      new Map([
        [
          uuid(2),
          {
            url: 'https://new.example/aud.mp3',
            durationSeconds: 15,
            isConverted: true,
            transcodeFailed: false,
          },
        ],
      ]),
    );
    expect(hydrated.media.imageUrl).toBe('https://new.example/img.png');
    expect(hydrated.media.audioUrl).toBe('https://new.example/aud.mp3');
    expect(hydrated.media.audioDurationSeconds).toBe(15);

    const remapped = remapActivityMediaAssetIds(
      hydrated,
      new Map([[uuid(1), uuid(91)]]),
      new Map([
        [uuid(2), uuid(92)],
        [uuid(4), uuid(94)],
      ]),
    );
    expect(remapped.media).toEqual({
      imageAssetId: uuid(91),
      imageAlt: 'Dog',
      audioAssetId: uuid(92),
    });
    expect(remapped.items[0]?.media).toEqual({ audioAssetId: uuid(94) });

    const pub = toPublicConfig(ActivityType.fill_blank, {
      ...hydrated,
      answerKey: { secret: true },
    });
    expect(pub.answerKey).toBeUndefined();
    expect(pub.media).toEqual(hydrated.media);
  });

  it('valida contratos HTTP de audio docente y clone-batch (1..25 únicos)', () => {
    expect(
      ActivityAudioUploadUrlRequestSchema.safeParse({
        mimeType: 'audio/webm;codecs=opus',
        sizeBytes: 1024,
      }).success,
    ).toBe(true);
    expect(
      ActivityAudioUploadUrlRequestSchema.safeParse({
        mimeType: 'audio/mpeg',
        sizeBytes: ACTIVITY_AUDIO_MAX_BYTES + 1,
      }).success,
    ).toBe(false);
    expect(
      ActivityAudioUploadUrlRequestSchema.safeParse({
        mimeType: 'video/mp4',
        sizeBytes: 1024,
      }).success,
    ).toBe(false);

    expect(
      CloneAssignmentsBatchRequestSchema.safeParse({
        sourceAssignmentIds: [uuid(1), uuid(2)],
        targetGroupId: uuid(9),
        anchorOpensAt: '2026-12-30T08:00:00-05:00',
      }).success,
    ).toBe(true);
    expect(
      CloneAssignmentsBatchRequestSchema.safeParse({
        sourceAssignmentIds: [uuid(1), uuid(1)],
        targetGroupId: uuid(9),
        anchorOpensAt: '2026-12-30T08:00:00-05:00',
      }).success,
    ).toBe(false);
    expect(
      CloneAssignmentsBatchRequestSchema.safeParse({
        sourceAssignmentIds: Array.from({ length: 26 }, (_, i) => uuid(i + 1)),
        targetGroupId: uuid(99),
        anchorOpensAt: '2026-12-30T08:00:00-05:00',
      }).success,
    ).toBe(false);
  });

  it('no duplica config.media en items[0].media para open_question legacy de un solo prompt', () => {
    const items = getOpenQuestionItems(
      {
        prompt: 'Write what you heard.',
        media: { audioAssetId: uuid(55) },
      },
      uuid(1),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.media).toBeUndefined();
  });
});
