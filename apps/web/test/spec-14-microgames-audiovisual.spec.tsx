import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  ActivityImageUploadUrlRequestSchema,
  ActivityType,
  GAME_ICON_CATALOG,
  GameMechanic,
  GamePublicConfig,
  Level,
} from '@upward-english/shared';
import { buildContentSecurityPolicy } from '../src/lib/csp';
import { soundManager } from '../src/lib/sound';
import {
  mapActivityImageErrorMessage,
  uploadActivityImage,
  validateActivityImageFile,
} from '../src/lib/activity-image-upload';
import {
  buildActivityPayload,
  parseInitialDragDrop,
  parseInitialMatchPairs,
  parseInitialMemory,
  parseInitialOrderWordsSentences,
  parseInitialTimedChoice,
} from '../src/app/(teacher)/actividades/editor/activity-editor-helpers';
import { GameRenderer } from '../src/components/activities/GameRenderer';
import { GameHud } from '../src/components/activities/games/GameHud';
import { GameFoxMascot } from '../src/components/activities/games/GameFoxMascot';
import { GameItemVisual } from '../src/components/activities/games/GameItemVisual';
import { GameVisualPicker } from '../src/app/(teacher)/actividades/editor/GameVisualPicker';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const UUID_IMG_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const UUID_IMG_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('SPEC-14: Experiencia audiovisual y multimedia de microjuegos', () => {
  it('SPEC-14 RF-5: CSP img-src permite https://*.r2.cloudflarestorage.com y SW mantiene NetworkOnly para URLs prefirmadas', () => {
    for (const env of ['local', 'staging', 'production'] as const) {
      const csp = buildContentSecurityPolicy(env);
      const imgSrcDirective = csp
        .split(';')
        .map((d) => d.trim())
        .find((d) => d.startsWith('img-src '));
      expect(imgSrcDirective).toBeDefined();
      expect(imgSrcDirective).toContain('https://*.r2.cloudflarestorage.com');
    }

    const swSrc = fs.readFileSync(path.resolve(__dirname, '../src/sw.ts'), 'utf8');
    expect(swSrc).toContain('r2.cloudflarestorage.com');
    expect(swSrc).toContain('X-Amz-Signature');
    expect(swSrc).toContain('NetworkOnly');
  });

  it('SPEC-14 RF-6: GameRenderer usa LazyMotion strict + domAnimation + MotionConfig reducedMotion y evita domMax o prop layout', () => {
    const rendererSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/components/activities/GameRenderer.tsx'),
      'utf8',
    );
    expect(rendererSrc).toContain('LazyMotion');
    expect(rendererSrc).toContain('features={domAnimation}');
    expect(rendererSrc).toContain('strict');
    expect(rendererSrc).toContain('<MotionConfig reducedMotion="user">');

    const activitiesDir = path.resolve(__dirname, '../src/components/activities');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
      }
    };
    walk(activitiesDir);

    for (const filePath of files) {
      const src = fs.readFileSync(filePath, 'utf8');
      expect(src).not.toContain('domMax');
      expect(src).not.toMatch(/<(?:m|motion)\.[a-zA-Z0-9]+[^>]*\blayout(?:Id)?[=\s/>]/);
      expect(src).not.toContain("from '../../../lib/api'");
      expect(src).not.toContain('@tanstack/react-query');
    }
  });

  it('SPEC-14 RF-7: sound.ts sintetiza polifonía Web Audio, escala frecuencias en combo y degrada sin errores', () => {
    expect(() => soundManager.play('select', true)).not.toThrow();

    const createdOscillators: Array<{ freqValues: number[]; type: string }> = [];
    const createParam = () => ({
      setValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    });
    const fakeCtx = {
      currentTime: 0,
      state: 'running',
      destination: {},
      resume: vi.fn().mockResolvedValue(undefined),
      createGain: vi.fn(() => ({
        gain: createParam(),
        connect: vi.fn(),
      })),
      createDynamicsCompressor: vi.fn(() => ({
        threshold: createParam(),
        knee: createParam(),
        ratio: createParam(),
        attack: createParam(),
        release: createParam(),
        connect: vi.fn(),
      })),
      createOscillator: vi.fn(() => {
        const freqParam = {
          setValueAtTime: vi.fn((val: number) => {
            record.freqValues.push(val);
          }),
          exponentialRampToValueAtTime: vi.fn(),
        };
        const record = { freqValues: [] as number[], type: 'sine' };
        createdOscillators.push(record);
        return {
          type: 'sine',
          frequency: freqParam,
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          disconnect: vi.fn(),
        };
      }),
    };

    function MockAudioContext() {
      return fakeCtx;
    }
    vi.stubGlobal('window', { AudioContext: MockAudioContext });

    // Instancia nueva aislando singleton interno
    soundManager.play('combo', true, { comboStep: 1 });
    const countStep1 = createdOscillators.length;
    expect(countStep1).toBeGreaterThanOrEqual(2);
    const freqStep1 = createdOscillators[0]?.freqValues[0] ?? 0;

    soundManager.play('combo', true, { comboStep: 4 });
    const countStep4 = createdOscillators.length - countStep1;
    expect(countStep4).toBeGreaterThanOrEqual(2);
    const freqStep4 = createdOscillators[countStep1]?.freqValues[0] ?? 0;
    expect(freqStep4).toBeGreaterThan(freqStep1);

    const beforeDisabled = createdOscillators.length;
    soundManager.play('hit', false);
    expect(createdOscillators.length).toBe(beforeDisabled);

    const runnerSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/app/(student)/actividad/[attemptId]/actividad-runner.tsx'),
      'utf8',
    );
    expect(runnerSrc).toContain("effectiveTheme === 'kids'");
  });

  it('SPEC-14 RF-8: GameHud muestra barra de progreso, Racha ×N desde ×2, mascota SVG solo en Kids y HUD limpio en Teens', () => {
    const kidsHtml = renderToStaticMarkup(
      <GameHud
        hud={{
          current: 3,
          total: 5,
          progressLabel: '3/5',
          combo: 3,
          showCombo: true,
          mood: 'celebrating',
        }}
        theme="kids"
      />,
    );
    expect(kidsHtml).toContain('role="progressbar"');
    expect(kidsHtml).toContain('aria-valuenow="3"');
    expect(kidsHtml).toContain('aria-valuemax="5"');
    expect(kidsHtml).toContain('Racha ×3');
    expect(kidsHtml).toContain('tabular-nums');
    expect(kidsHtml).toContain('<svg');

    const teensHtml = renderToStaticMarkup(
      <GameHud
        hud={{
          current: 1,
          total: 4,
          progressLabel: '1/4',
          combo: 1,
          showCombo: true,
          mood: 'happy',
        }}
        theme="teens"
      />,
    );
    expect(teensHtml).toContain('role="progressbar"');
    expect(teensHtml).not.toContain('Racha ×1');
    expect(teensHtml).not.toContain('data-testid="game-fox-mascot"');

    const mascotHtml = renderToStaticMarkup(<GameFoxMascot mood="happy" />);
    expect(mascotHtml).toContain('aria-hidden="true"');
    expect(mascotHtml).toContain('data-mood="happy"');
  });

  it('SPEC-14 RF-9: GameItemVisual y los 5 microjuegos renderizan iconos SVG curados o imágenes con alt="" y object-contain', () => {
    const iconHtml = renderToStaticMarkup(<GameItemVisual icon="apple" size="md" />);
    expect(iconHtml).toContain('<svg');
    expect(iconHtml).toContain('aria-hidden="true"');

    const imgHtml = renderToStaticMarkup(
      <GameItemVisual
        imageUrl="https://cdn.example/apple.png"
        size="lg"
      />,
    );
    expect(imgHtml).toContain('<img');
    expect(imgHtml).toContain('alt=""');
    expect(imgHtml).toContain('object-contain');
    expect(imgHtml).toContain('loading="lazy"');

    const configs: GamePublicConfig[] = [
      {
        mechanic: GameMechanic.match,
        settings: {
          left: [
            { id: UUID_1, text: 'Apple', icon: 'apple' },
            { id: UUID_2, text: 'Dog', imageAssetId: UUID_IMG_1, imageUrl: 'https://cdn.example/dog.png' },
          ],
          right: [
            { id: UUID_3, text: 'Manzana' },
            { id: UUID_4, text: 'Perro' },
          ],
        },
        answerKey: { solution: { pairs: { [UUID_1]: UUID_3, [UUID_2]: UUID_4 } } },
      },
      {
        mechanic: GameMechanic.order_words,
        settings: {
          sentences: [
            {
              id: UUID_1,
              icon: 'sun',
              tokens: [
                { id: UUID_2, text: 'Sun' },
                { id: UUID_3, text: 'shines' },
              ],
            },
          ],
        },
        answerKey: { solution: { sentences: { [UUID_1]: [UUID_2, UUID_3] } } },
      },
      {
        mechanic: GameMechanic.drag_drop,
        settings: {
          targets: [
            { id: UUID_1, text: 'Fruits', icon: 'apple' },
            { id: UUID_2, text: 'Animals', icon: 'dog' },
          ],
          objects: [
            { id: UUID_3, text: 'Banana', icon: 'banana' },
            { id: UUID_4, text: 'Cat', icon: 'cat' },
          ],
        },
        answerKey: { solution: { placements: { [UUID_3]: UUID_1, [UUID_4]: UUID_2 } } },
      },
      {
        mechanic: GameMechanic.memory,
        settings: {
          cards: [
            { id: UUID_1, text: 'Dog', icon: 'dog' },
            { id: UUID_2, text: 'Perro' },
            { id: UUID_3, text: 'Cat', icon: 'cat' },
            { id: UUID_4, text: 'Gato' },
          ],
        },
        answerKey: { solution: { pairs: [[UUID_1, UUID_2], [UUID_3, UUID_4]] } },
      },
      {
        mechanic: GameMechanic.timed_choice,
        settings: {
          timeLimitSeconds: 20,
          questions: [
            {
              id: UUID_1,
              prompt: 'Pick the fruit',
              icon: 'apple',
              options: [
                { id: UUID_2, text: 'Apple', icon: 'apple' },
                { id: UUID_3, text: 'Car', icon: 'car' },
              ],
            },
          ],
        },
        answerKey: { solution: { choices: { [UUID_1]: UUID_2 } } },
      },
    ];

    for (const cfg of configs) {
      const html = renderToStaticMarkup(
        <GameRenderer config={cfg} previewMode={true} theme="kids" />,
      );
      expect(html).toContain('role="progressbar"');
      expect(html).toContain('<svg');
    }

    const previewSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/app/(teacher)/actividades/editor/ActivityPreviewModal.tsx'),
      'utf8',
    );
    expect(previewSrc).toContain('lazy(() => import(');
    expect(previewSrc).toContain('aria-pressed={previewSoundEnabled}');
    expect(previewSrc).not.toContain('/api/v1/attempts');
  });

  it('SPEC-14 RF-10: Validación de imagen en cliente, mensajes en español, flujo presigned PUT->confirm y preservación de UUIDs en editor', async () => {
    const svgRes = validateActivityImageFile({ type: 'image/svg+xml', size: 1024 });
    expect(svgRes.valid).toBe(false);
    expect(svgRes.code).toBe('INVALID_MEDIA_FORMAT');
    expect(svgRes.message).toMatch(/PNG, JPEG o WebP/i);

    const bigRes = validateActivityImageFile({ type: 'image/png', size: 3 * 1024 * 1024 });
    expect(bigRes.valid).toBe(false);
    expect(bigRes.code).toBe('IMAGE_FILE_TOO_LARGE');
    expect(bigRes.message).toContain('2 MB');

    expect(mapActivityImageErrorMessage('INVALID_MEDIA_REFERENCE')).toContain('no es válida');
    expect(mapActivityImageErrorMessage('MEDIA_NOT_AVAILABLE')).toContain('no está disponible');

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/v1/media/activity-images/upload-url')) {
        expect(init?.method).toBe('POST');
        const parsedReq = ActivityImageUploadUrlRequestSchema.parse(
          JSON.parse(String(init?.body ?? '{}')),
        );
        expect(parsedReq.mimeType).toBe('image/png');
        expect(parsedReq.sizeBytes).toBe(8);
        return new Response(
          JSON.stringify({
            assetId: UUID_IMG_1,
            uploadUrl: 'https://r2.example/put-img',
            requiredHeaders: { 'Content-Type': 'image/png' },
            expiresInSeconds: 300,
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url === 'https://r2.example/put-img') {
        expect(init?.method).toBe('PUT');
        return new Response(null, { status: 200 });
      }
      if (url.endsWith(`/api/v1/media/activity-images/${UUID_IMG_1}/confirm`)) {
        expect(init?.method).toBe('POST');
        return new Response(
          JSON.stringify({
            assetId: UUID_IMG_1,
            imageUrl: 'https://r2.example/get-img',
            expiresInSeconds: 900,
            width: 256,
            height: 256,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])], 'pic.png', {
      type: 'image/png',
    });
    const uploaded = await uploadActivityImage(pngFile, { activityId: UUID_1 });
    expect(uploaded.assetId).toBe(UUID_IMG_1);
    expect(uploaded.imageUrl).toBe('https://r2.example/get-img');
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Preservación de UUIDs y separación de imageUrl entre guardado vs preview en las 5 mecánicas
    const orderParsed = parseInitialOrderWordsSentences({
      mechanic: 'order_words',
      settings: {
        sentences: [
          {
            id: UUID_1,
            icon: 'dog',
            tokens: [
              { id: UUID_2, text: 'Dogs' },
              { id: UUID_3, text: 'run' },
            ],
          },
        ],
      },
    });
    const orderSaved = buildActivityPayload({
      title: 'Order test',
      type: ActivityType.game,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: '',
      spExampleUrl: '',
      spMaxDuration: '',
      gameMechanic: 'order_words',
      orderWordsSentences: orderParsed,
      matchPairs: [],
      dragTargets: [],
      dragObjects: [],
      memoryPairs: [],
      timedChoiceLimit: '20',
      timedQuestions: [],
    });
    expect(orderSaved.config).toEqual({
      mechanic: 'order_words',
      settings: {
        sentences: [
          {
            id: UUID_1,
            icon: 'dog',
            tokens: [
              { id: UUID_2, text: 'Dogs' },
              { id: UUID_3, text: 'run' },
            ],
          },
        ],
      },
    });

    const matchParsed = parseInitialMatchPairs(
      {
        mechanic: 'match',
        settings: {
          left: [
            { id: UUID_1, text: 'Apple', imageAssetId: UUID_IMG_1, imageUrl: 'https://tmp/1.png' },
            { id: UUID_2, text: 'Cat', icon: 'cat' },
          ],
          right: [
            { id: UUID_3, text: 'Manzana' },
            { id: UUID_4, text: 'Gato' },
          ],
        },
      },
      { solution: { pairs: { [UUID_1]: UUID_3, [UUID_2]: UUID_4 } } },
    );
    const matchSaved = buildActivityPayload({
      title: 'Match test',
      type: ActivityType.game,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: '',
      spExampleUrl: '',
      spMaxDuration: '',
      gameMechanic: 'match',
      orderWordsSentences: [],
      matchPairs: matchParsed,
      dragTargets: [],
      dragObjects: [],
      memoryPairs: [],
      timedChoiceLimit: '20',
      timedQuestions: [],
    });
    expect(matchSaved.config).toEqual({
      mechanic: 'match',
      settings: {
        left: [
          { id: UUID_1, text: 'Apple', imageAssetId: UUID_IMG_1 },
          { id: UUID_2, text: 'Cat', icon: 'cat' },
        ],
        right: [
          { id: UUID_3, text: 'Manzana' },
          { id: UUID_4, text: 'Gato' },
        ],
      },
    });
    expect(matchSaved.answerKey).toEqual({
      solution: { pairs: { [UUID_1]: UUID_3, [UUID_2]: UUID_4 } },
    });

    const matchPreview = buildActivityPayload(
      {
        title: 'Match preview',
        type: ActivityType.game,
        level: Level.A1,
        expectedDuration: '',
        minPlausible: '',
        fbInstructions: '',
        fbItems: [],
        examItems: [],
        oqInstructions: '',
        oqQuestions: [],
        spPrompt: '',
        spExampleUrl: '',
        spMaxDuration: '',
        gameMechanic: 'match',
        orderWordsSentences: [],
        matchPairs: matchParsed,
        dragTargets: [],
        dragObjects: [],
        memoryPairs: [],
        timedChoiceLimit: '20',
        timedQuestions: [],
      },
      { forPreview: true },
    );
    expect(JSON.stringify(matchPreview.config)).toContain('https://tmp/1.png');

    const dragParsed = parseInitialDragDrop(
      {
        mechanic: 'drag_drop',
        settings: {
          targets: [
            { id: UUID_1, text: 'Fruits', icon: 'apple' },
            { id: UUID_2, text: 'Animals', icon: 'dog' },
          ],
          objects: [
            { id: UUID_3, text: 'Apple', imageAssetId: UUID_IMG_1 },
            { id: UUID_4, text: 'Dog' },
          ],
        },
      },
      { solution: { placements: { [UUID_3]: UUID_1, [UUID_4]: UUID_2 } } },
    );
    const dragSaved = buildActivityPayload({
      title: 'Drag test',
      type: ActivityType.game,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: '',
      spExampleUrl: '',
      spMaxDuration: '',
      gameMechanic: 'drag_drop',
      orderWordsSentences: [],
      matchPairs: [],
      dragTargets: dragParsed.targets,
      dragObjects: dragParsed.objects,
      memoryPairs: [],
      timedChoiceLimit: '20',
      timedQuestions: [],
    });
    expect(dragSaved.answerKey).toEqual({
      solution: { placements: { [UUID_3]: UUID_1, [UUID_4]: UUID_2 } },
    });

    const memoryParsed = parseInitialMemory(
      {
        mechanic: 'memory',
        settings: {
          cards: [
            { id: UUID_1, text: 'Dog', icon: 'dog' },
            { id: UUID_2, text: 'Perro' },
            { id: UUID_3, text: 'Cat', imageAssetId: UUID_IMG_2 },
            { id: UUID_4, text: 'Gato' },
          ],
        },
      },
      { solution: { pairs: [[UUID_1, UUID_2], [UUID_3, UUID_4]] } },
    );
    const memorySaved = buildActivityPayload({
      title: 'Memory test',
      type: ActivityType.game,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: '',
      spExampleUrl: '',
      spMaxDuration: '',
      gameMechanic: 'memory',
      orderWordsSentences: [],
      matchPairs: [],
      dragTargets: [],
      dragObjects: [],
      memoryPairs: memoryParsed,
      timedChoiceLimit: '20',
      timedQuestions: [],
    });
    expect(memorySaved.answerKey).toEqual({
      solution: { pairs: [[UUID_1, UUID_2], [UUID_3, UUID_4]] },
    });

    const tcParsed = parseInitialTimedChoice(
      {
        mechanic: 'timed_choice',
        settings: {
          timeLimitSeconds: 25,
          questions: [
            {
              id: UUID_1,
              prompt: 'Pick one',
              icon: 'star',
              options: [
                { id: UUID_2, text: 'Sun', icon: 'sun' },
                { id: UUID_3, text: 'Moon', icon: 'moon' },
              ],
            },
          ],
        },
      },
      { solution: { choices: { [UUID_1]: UUID_2 } } },
    );
    const tcSaved = buildActivityPayload({
      title: 'Timed test',
      type: ActivityType.game,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: '',
      spExampleUrl: '',
      spMaxDuration: '',
      gameMechanic: 'timed_choice',
      orderWordsSentences: [],
      matchPairs: [],
      dragTargets: [],
      dragObjects: [],
      memoryPairs: [],
      timedChoiceLimit: tcParsed.timeLimit,
      timedQuestions: tcParsed.questions,
    });
    expect(tcSaved.answerKey).toEqual({
      solution: { choices: { [UUID_1]: UUID_2 } },
    });
  });

  it('SPEC-14 RF-11: GameVisualPicker renderiza estado de apoyo visual y el catálogo supera 48 iconos', () => {
    expect(GAME_ICON_CATALOG.length).toBeGreaterThanOrEqual(48);
    const pickerHtml = renderToStaticMarkup(
      <GameVisualPicker
        label="pareja 1"
        value={{ icon: 'apple' }}
        onChange={() => {}}
      />,
    );
    expect(pickerHtml).toContain('Apoyo visual (opcional)');
    expect(pickerHtml).toContain('Manzana');
    expect(pickerHtml).toContain('Cambiar apoyo visual');
  });
});
