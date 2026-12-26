import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ActivityStatus,
  ActivityType,
  AssignmentAvailability,
  Level,
  type AssignmentCard,
} from '@upward-english/shared';
import { ActivityAudioPlayer } from '../components/activity-audio-player';
import { StudentWeekAgenda } from '../components/student-week-agenda';
import {
  buildCalendarCells,
  computeCalendarWindow,
  computeCloneBatchPreview,
} from '../app/(teacher)/asignaciones/calendar-helpers';
import {
  buildActivityPayload,
  countNonGameActivityMedia,
} from '../app/(teacher)/actividades/editor/activity-editor-helpers';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
    'aria-label'?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('SPEC-22 RF-6, RF-7, RF-8, RF-9: UI helpers y componentes', () => {
  it('RF-6: countNonGameActivityMedia y buildActivityPayload respetan topes y eliminan URLs al guardar', () => {
    const imgId = '00000000-0000-4000-8000-000000000001';
    const audId = '00000000-0000-4000-8000-000000000002';
    const counts = countNonGameActivityMedia(
      { imageAssetId: imgId, audioAssetId: audId },
      [
        { media: { imageAssetId: imgId } },
        { media: { audioAssetId: '00000000-0000-4000-8000-000000000003' } },
      ],
    );
    expect(counts).toEqual({ images: 1, audios: 2 });

    const payload = buildActivityPayload({
      title: 'Speaking Model',
      type: ActivityType.speaking,
      level: Level.A1,
      expectedDuration: '',
      minPlausible: '',
      fbInstructions: '',
      headerMedia: {
        imageAssetId: imgId,
        imageAlt: 'Teacher smiling',
        imageUrl: 'https://signed.example/img.png',
        audioAssetId: audId,
        audioUrl: 'https://signed.example/aud.mp3',
        audioDurationSeconds: 12,
        audioIsConverted: true,
      },
      fbItems: [],
      examItems: [],
      oqInstructions: '',
      oqQuestions: [],
      spPrompt: 'Say hello!',
      spExampleUrl: 'https://legacy.example/hello.mp3',
      spMaxDuration: '60',
      gameMechanic: 'match',
      orderWordsSentences: [],
      matchPairs: [],
      dragTargets: [],
      dragObjects: [],
      memoryPairs: [],
      timedChoiceLimit: '30',
      timedQuestions: [],
    });

    expect(payload.config).toMatchObject({
      media: {
        imageAssetId: imgId,
        imageAlt: 'Teacher smiling',
        audioAssetId: audId,
      },
      exampleUrl: 'https://legacy.example/hello.mp3',
    });
    const cfgMedia =
      typeof payload.config === 'object' && payload.config !== null && 'media' in payload.config
        ? payload.config.media
        : null;
    expect(typeof cfgMedia === 'object' && cfgMedia !== null && 'imageUrl' in cfgMedia).toBe(false);
    expect(typeof cfgMedia === 'object' && cfgMedia !== null && 'audioUrl' in cfgMedia).toBe(false);
  });

  it('RF-7: ActivityAudioPlayer renderiza controles 0.8x/1.0x y estado de preparación accesible', () => {
    const kidsHtml = renderToStaticMarkup(
      <ActivityAudioPlayer
        assetId="00000000-0000-4000-8000-000000000001"
        initialUrl="https://example.com/audio.mp3"
        durationSeconds={45}
        isConverted={true}
        isKids={true}
      />,
    );
    expect(kidsHtml).toContain('Escucha el audio de tu profe');
    expect(kidsHtml).toContain('00:45');
    expect(kidsHtml).toContain('Más lento (0.8×)');
    expect(kidsHtml).toContain('Normal (1.0×)');
    expect(kidsHtml).toContain('student-activity-audio-speed-slow');
    expect(kidsHtml).toContain('student-activity-audio-speed-normal');

    const preparingHtml = renderToStaticMarkup(
      <ActivityAudioPlayer
        assetId="00000000-0000-4000-8000-000000000001"
        isConverted={false}
        transcodeFailed={false}
        isKids={false}
      />,
    );
    expect(preparingHtml).toContain('Audio de la actividad');
    expect(preparingHtml).toContain('Preparando el audio de la actividad…');
  });

  it('RF-8: calendar-helpers construye ventana mensual/semanal y vista previa clone-batch en America/Bogota', () => {
    const monthWin = computeCalendarWindow('2026-12-26', 'month');
    expect(monthWin.dateKeys.length % 7).toBe(0);
    expect(monthWin.fromIso.endsWith('-05:00')).toBe(true);

    const weekWin = computeCalendarWindow('2026-12-26', 'week');
    expect(weekWin.dateKeys.length).toBe(7);

    const cells = buildCalendarCells(
      '2026-12-26',
      'week',
      [
        {
          id: 'a-1',
          activity: {
            id: 'act-1',
            title: 'Listening Task',
            type: ActivityType.fill_blank,
            level: Level.A1,
            version: 1,
            status: ActivityStatus.published,
            unit: null,
          },
          group: { id: 'g-1', name: 'Grupo 1', archivedAt: null },
          opensAt: '2026-12-26T13:00:00.000Z',
          dueAt: '2026-12-27T23:00:00.000Z',
          cancelledAt: null,
          historicalStudentCount: null,
          availability: AssignmentAvailability.open,
          createdAt: '2026-12-26T13:00:00.000Z',
          updatedAt: '2026-12-26T13:00:00.000Z',
        },
      ],
      '2026-12-26',
    );
    expect(cells.some((c) => c.events.length === 1)).toBe(true);

    const preview = computeCloneBatchPreview(
      cells.find((c) => c.dateKey === '2026-12-26')!.events,
      '2026-12-28T13:00:00.000Z',
      new Set(['act-1']),
      new Date('2026-12-26T12:00:00.000Z').getTime(),
    );
    expect(preview[0]?.hasConflict).toBe(true);
    expect(preview[0]?.isExpired).toBe(false);

    const shortAssignment = {
      ...cells.find((c) => c.dateKey === '2026-12-26')!.events[0]!,
      opensAt: '2026-12-26T13:00:00.000Z',
      dueAt: '2026-12-26T13:30:00.000Z',
    };
    const shortPreview = computeCloneBatchPreview(
      [shortAssignment],
      '2026-12-28T13:00:00.000Z',
      new Set(),
      new Date('2026-12-26T12:00:00.000Z').getTime(),
    );
    expect(shortPreview[0]?.newDueAtIso).toBe('2026-12-28T13:30:00.000Z');
  });

  it('RF-9: StudentWeekAgenda renderiza entregas próximas en Kids y Teens y se oculta si no hay tareas', () => {
    const onStart = vi.fn();
    const soon = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
    const cards: AssignmentCard[] = [
      {
        id: 'assign-1',
        activity: {
          id: 'act-1',
          title: 'Daily Listening',
          type: ActivityType.fill_blank,
          level: Level.A1,
          unit: null,
        },
        opensAt: new Date(Date.now() - 3600_000).toISOString(),
        dueAt: soon,
        cancelledAt: null,
        effectiveDueAt: soon,
        canStart: true,
        canContinue: false,
        retryAvailable: false,
        latestAttempt: null,
      },
    ];

    const kidsHtml = renderToStaticMarkup(
      <StudentWeekAgenda variant="kids" cards={cards} startingCardId={null} onStart={onStart} />,
    );
    expect(kidsHtml).toContain('Tu semana de misiones');
    expect(kidsHtml).toContain('Daily Listening');
    expect(kidsHtml).toContain('student-home-week-agenda-item');

    const teensEmptyHtml = renderToStaticMarkup(
      <StudentWeekAgenda variant="teens" cards={[]} startingCardId={null} onStart={onStart} />,
    );
    expect(teensEmptyHtml).toBe('');
  });
});
