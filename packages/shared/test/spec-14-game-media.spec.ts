import { describe, it, expect } from 'vitest';
import {
  GAME_ICON_CATALOG,
  GAME_ICON_KEYS,
  GameIconKeySchema,
  GameConfigSchema,
  GameMechanic,
  extractGameImageAssetIds,
  stripGameImageUrls,
  hydrateGameImageUrls,
  remapGameImageAssetIds,
  ActivityImageUploadUrlRequestSchema,
} from '../src';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const UUID_5 = '55555555-5555-4555-8555-555555555555';
const UUID_6 = '66666666-6666-4666-8666-666666666666';

describe('SPEC-14 RF-1: Catálogo de iconos y esquemas Zod multimedia de microjuegos', () => {
  it('SPEC-14 RF-1: exporta GAME_ICON_CATALOG con al menos 48 iconos válidos en kebab-case y etiquetas en español', () => {
    expect(GAME_ICON_CATALOG.length).toBeGreaterThanOrEqual(48);
    expect(new Set(GAME_ICON_KEYS).size).toBe(GAME_ICON_CATALOG.length);

    for (const entry of GAME_ICON_CATALOG) {
      expect(entry.key).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(entry.label.trim().length).toBeGreaterThan(0);
      expect(GameIconKeySchema.safeParse(entry.key).success).toBe(true);
    }

    expect(GameIconKeySchema.safeParse('invalid-icon-xyz').success).toBe(false);
  });

  it('SPEC-14 RF-1: esquemas Zod de las 5 mecánicas aceptan icon o imageAssetId opcionales, rechazan ambos a la vez y conservan JSON legados', () => {
    // Match legacy (sin campos visuales)
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.match,
        settings: {
          left: [
            { id: UUID_1, text: 'Dog' },
            { id: UUID_2, text: 'Cat' },
          ],
          right: [
            { id: UUID_3, text: 'Perro' },
            { id: UUID_4, text: 'Gato' },
          ],
        },
      }).success,
    ).toBe(true);

    // Match con icon e imageAssetId en ítems distintos
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.match,
        settings: {
          left: [
            { id: UUID_1, text: 'Dog', icon: 'dog' },
            { id: UUID_2, text: 'Apple', imageAssetId: UUID_5 },
          ],
          right: [
            { id: UUID_3, text: 'Perro' },
            { id: UUID_4, text: 'Manzana', imageAssetId: UUID_6, imageUrl: 'https://r2.example.com/a.png' },
          ],
        },
      }).success,
    ).toBe(true);

    // Rechaza icon + imageAssetId en el mismo ítem
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.match,
        settings: {
          left: [
            { id: UUID_1, text: 'Dog', icon: 'dog', imageAssetId: UUID_5 },
            { id: UUID_2, text: 'Cat' },
          ],
          right: [
            { id: UUID_3, text: 'Perro' },
            { id: UUID_4, text: 'Gato' },
          ],
        },
      }).success,
    ).toBe(false);

    // Order words (sentences con icon / imageAssetId y legado con tokens)
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.order_words,
        settings: {
          tokens: [
            { id: UUID_1, text: 'I' },
            { id: UUID_2, text: 'run' },
          ],
        },
      }).success,
    ).toBe(true);
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.order_words,
        settings: {
          sentences: [
            {
              id: UUID_1,
              icon: 'run',
              tokens: [
                { id: UUID_2, text: 'She' },
                { id: UUID_3, text: 'runs' },
              ],
            },
          ],
        },
      }).success,
    ).toBe(true);
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.order_words,
        settings: {
          sentences: [
            {
              id: UUID_1,
              icon: 'run',
              imageAssetId: UUID_4,
              tokens: [
                { id: UUID_2, text: 'She' },
                { id: UUID_3, text: 'runs' },
              ],
            },
          ],
        },
      }).success,
    ).toBe(false);

    // Drag and drop
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.drag_drop,
        settings: {
          targets: [
            { id: UUID_1, text: 'Animals', icon: 'dog' },
            { id: UUID_2, text: 'Food', imageAssetId: UUID_5 },
          ],
          objects: [
            { id: UUID_3, text: 'Bear', icon: 'bear' },
            { id: UUID_4, text: 'Apple', imageAssetId: UUID_6 },
          ],
        },
      }).success,
    ).toBe(true);

    // Memory
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.memory,
        settings: {
          cards: [
            { id: UUID_1, text: 'Sun', icon: 'sun' },
            { id: UUID_2, text: 'Sol' },
            { id: UUID_3, text: 'Moon', imageAssetId: UUID_5 },
            { id: UUID_4, text: 'Luna' },
          ],
        },
      }).success,
    ).toBe(true);

    // Timed choice (question y options)
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.timed_choice,
        settings: {
          timeLimitSeconds: 20,
          questions: [
            {
              id: UUID_1,
              prompt: 'Which one is an animal?',
              imageAssetId: UUID_5,
              options: [
                { id: UUID_2, text: 'Lion', icon: 'lion' },
                { id: UUID_3, text: 'Pizza', icon: 'pizza' },
              ],
            },
          ],
        },
      }).success,
    ).toBe(true);
    expect(
      GameConfigSchema.safeParse({
        mechanic: GameMechanic.timed_choice,
        settings: {
          timeLimitSeconds: 20,
          questions: [
            {
              id: UUID_1,
              prompt: 'Invalid',
              icon: 'sun',
              imageAssetId: UUID_5,
              options: [
                { id: UUID_2, text: 'A' },
                { id: UUID_3, text: 'B' },
              ],
            },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it('SPEC-14 RF-1: helpers extract/strip/hydrate/remap operan de forma pura e inmutable', () => {
    const config = {
      mechanic: GameMechanic.timed_choice,
      settings: {
        timeLimitSeconds: 20,
        questions: [
          {
            id: UUID_1,
            prompt: 'Question',
            imageAssetId: UUID_5,
            imageUrl: 'https://r2.example.com/old.png',
            options: [
              { id: UUID_2, text: 'Opt 1', imageAssetId: UUID_6 },
              { id: UUID_3, text: 'Opt 2', icon: 'apple' },
            ],
          },
        ],
      },
    };

    expect(extractGameImageAssetIds(config)).toEqual([UUID_5, UUID_6]);

    const stripped = stripGameImageUrls(config);
    expect(JSON.stringify(stripped)).not.toContain('imageUrl');

    const hydrated = hydrateGameImageUrls(
      stripped,
      new Map([
        [UUID_5, 'https://r2.example.com/signed-5.png'],
        [UUID_6, 'https://r2.example.com/signed-6.png'],
      ]),
    );
    expect(JSON.stringify(hydrated)).toContain('https://r2.example.com/signed-5.png');
    expect(JSON.stringify(hydrated)).toContain('https://r2.example.com/signed-6.png');

    const remapped = remapGameImageAssetIds(
      hydrated,
      new Map([
        [UUID_5, UUID_1],
        [UUID_6, UUID_2],
      ]),
    );
    expect(extractGameImageAssetIds(remapped)).toEqual([UUID_1, UUID_2]);
    expect(JSON.stringify(remapped)).not.toContain('imageUrl');
  });

  it('SPEC-14 RF-1: valida ActivityImageUploadUrlRequestSchema rechazando SVG y tamaños > 2 MiB', () => {
    expect(
      ActivityImageUploadUrlRequestSchema.safeParse({
        mimeType: 'image/png',
        sizeBytes: 1024,
      }).success,
    ).toBe(true);

    expect(
      ActivityImageUploadUrlRequestSchema.safeParse({
        mimeType: 'image/svg+xml',
        sizeBytes: 1024,
      }).success,
    ).toBe(false);

    expect(
      ActivityImageUploadUrlRequestSchema.safeParse({
        mimeType: 'image/webp',
        sizeBytes: 2 * 1024 * 1024 + 1,
      }).success,
    ).toBe(false);
  });
});
