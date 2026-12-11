import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  ActivityType,
  FillBlankAnswerKeySchema,
  FillBlankConfigSchema,
  validateActivityPayload,
} from '@upward-english/shared';
import { ScoringService } from '../src/scoring/scoring.service';

const ORG_ID = '00000000-0000-4000-8000-000000000099';
const TEACHER_ID = '00000000-0000-4000-8000-000000000098';
const FILL_BLANK_ACTIVITY_ID = '20000000-0000-4000-8000-000000000001';
const FILL_BLANK_ITEM_ID = '11111111-1111-4111-8111-111111111101';
const FILL_BLANK_BLANK_ID = '22222222-2222-4222-8222-222222222101';
const PLAYS_OPTION_ID = '33333333-3333-4333-8333-333333333101';
const PLAY_OPTION_ID = '33333333-3333-4333-8333-333333333102';

interface StoredFillBlankDetail {
  organization_id: string;
  activity_id: string;
  config: unknown;
  answer_key: unknown;
}

interface UpsertArgs {
  where: Record<string, unknown>;
  update: Record<string, unknown>;
  create: Record<string, unknown>;
}

const state = vi.hoisted(() => ({
  activities: new Map<string, Record<string, unknown>>(),
  fillBlankDetails: new Map<string, StoredFillBlankDetail>(),
}));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

vi.mock('../prisma/seeds/seed', () => ({
  seedMinimal: vi.fn(async () => ({
    org: { id: ORG_ID },
    teacher: { id: TEACHER_ID },
  })),
}));

vi.mock('../prisma/seeds/client', () => {
  let userCounter = 0;

  const prismaDouble = {
    featureFlag: {
      upsert: vi.fn(async ({ where, create }: UpsertArgs) => ({ ...where, ...create })),
    },
    group: {
      upsert: vi.fn(async ({ where, create }: UpsertArgs) => ({ id: where.id, ...create })),
    },
    user: {
      upsert: vi.fn(async ({ where, create }: UpsertArgs) => {
        userCounter += 1;
        return {
          id: `user-${userCounter}`,
          ...where,
          ...create,
        };
      }),
    },
    student: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    groupMembership: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    activity: {
      upsert: vi.fn(async ({ where, update, create }: UpsertArgs) => {
        const id = String(where.id ?? create.id ?? '');
        const existing = state.activities.get(id);

        if (!existing) {
          const created = { id, ...create };
          state.activities.set(id, created);
          const nested = create.fill_blank_detail;
          if (isRecord(nested) && isRecord(nested.create)) {
            state.fillBlankDetails.set(id, {
              organization_id: String(nested.create.organization_id ?? ORG_ID),
              activity_id: id,
              config: nested.create.config,
              answer_key: nested.create.answer_key,
            });
          }
          return created;
        }

        const nestedUpdate = update.fill_blank_detail;
        if (isRecord(nestedUpdate) && isRecord(nestedUpdate.upsert)) {
          const detailUpsert = nestedUpdate.upsert;
          const existingDetail = state.fillBlankDetails.get(id);
          if (existingDetail && isRecord(detailUpsert.update)) {
            state.fillBlankDetails.set(id, {
              ...existingDetail,
              config: detailUpsert.update.config ?? existingDetail.config,
              answer_key: detailUpsert.update.answer_key ?? existingDetail.answer_key,
            });
          } else if (!existingDetail && isRecord(detailUpsert.create)) {
            state.fillBlankDetails.set(id, {
              organization_id: String(detailUpsert.create.organization_id ?? ORG_ID),
              activity_id: id,
              config: detailUpsert.create.config,
              answer_key: detailUpsert.create.answer_key,
            });
          }
        }

        return existing;
      }),
    },
    gameDetail: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    assignment: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    attempt: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    progressEvent: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    mediaAsset: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
    externalResource: {
      upsert: vi.fn(async ({ create }: UpsertArgs) => ({ ...create })),
    },
  };

  return {
    getPrisma: () => prismaDouble,
  };
});

import { seedDev } from '../prisma/seeds/seed-dev';

function gradeLikeAttemptCompletion(
  detail: StoredFillBlankDetail,
  userAnswers: Record<string, unknown>,
) {
  const parsedCfg = FillBlankConfigSchema.safeParse(detail.config);
  const config = parsedCfg.success ? parsedCfg.data : { items: [] };
  const parsedKey = FillBlankAnswerKeySchema.safeParse(detail.answer_key);
  const answerKey = parsedKey.success ? parsedKey.data : { items: {} };
  const scoring = new ScoringService();
  return {
    parsedCfg,
    parsedKey,
    result: scoring.calculateFillBlank(config, answerKey, userAnswers),
  };
}

describe('S07-01: seedDev fill_blank answer_key anidado y reparación en upsert', () => {
  const originalAppEnv = process.env.APP_ENV;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalR2Endpoint = process.env.R2_ENDPOINT;

  beforeEach(() => {
    state.activities.clear();
    state.fillBlankDetails.clear();
    process.env.APP_ENV = 'test';
    process.env.NODE_ENV = 'test';
    delete process.env.R2_ENDPOINT;
  });

  afterEach(() => {
    process.env.APP_ENV = originalAppEnv;
    process.env.NODE_ENV = originalNodeEnv;
    if (originalR2Endpoint === undefined) delete process.env.R2_ENDPOINT;
    else process.env.R2_ENDPOINT = originalR2Endpoint;
  });

  it('siembra Complete with Present Simple con answer_key anidado válido y califica "plays" con 5,0', async () => {
    await seedDev();

    const detail = state.fillBlankDetails.get(FILL_BLANK_ACTIVITY_ID);
    expect(detail).toBeDefined();

    expect(() =>
      validateActivityPayload(
        ActivityType.fill_blank,
        detail!.config,
        detail!.answer_key,
      ),
    ).not.toThrow();

    const playsGrade = gradeLikeAttemptCompletion(detail!, {
      [FILL_BLANK_ITEM_ID]: { [FILL_BLANK_BLANK_ID]: PLAYS_OPTION_ID },
    });
    expect(playsGrade.parsedCfg.success).toBe(true);
    expect(playsGrade.parsedKey.success).toBe(true);
    expect(playsGrade.result.score).toBe(5.0);

    const playGrade = gradeLikeAttemptCompletion(detail!, {
      [FILL_BLANK_ITEM_ID]: { [FILL_BLANK_BLANK_ID]: PLAY_OPTION_ID },
    });
    expect(playGrade.result.score).toBe(0.0);
  });

  it('re-ejecutar seedDev repara un registro fill_blank existente con answer_key plano defectuoso', async () => {
    state.activities.set(FILL_BLANK_ACTIVITY_ID, {
      id: FILL_BLANK_ACTIVITY_ID,
      organization_id: ORG_ID,
      title: 'Complete with Present Simple',
    });
    state.fillBlankDetails.set(FILL_BLANK_ACTIVITY_ID, {
      organization_id: ORG_ID,
      activity_id: FILL_BLANK_ACTIVITY_ID,
      config: {
        instructions: 'Fill the blanks with the correct verb form',
        items: [
          {
            id: FILL_BLANK_ITEM_ID,
            prompt: `She {{${FILL_BLANK_BLANK_ID}}} tennis every day.`,
            blanks: [
              {
                id: FILL_BLANK_BLANK_ID,
                options: [
                  { id: PLAYS_OPTION_ID, text: 'plays' },
                  { id: PLAY_OPTION_ID, text: 'play' },
                ],
              },
            ],
          },
        ],
      },
      answer_key: {
        items: {
          [FILL_BLANK_BLANK_ID]: PLAYS_OPTION_ID,
        },
      },
    });

    await seedDev();

    const repaired = state.fillBlankDetails.get(FILL_BLANK_ACTIVITY_ID);
    expect(repaired).toBeDefined();
    expect(FillBlankAnswerKeySchema.safeParse(repaired!.answer_key).success).toBe(true);

    const playsGrade = gradeLikeAttemptCompletion(repaired!, {
      [FILL_BLANK_ITEM_ID]: { [FILL_BLANK_BLANK_ID]: PLAYS_OPTION_ID },
    });
    expect(playsGrade.result.score).toBe(5.0);
  });
});
