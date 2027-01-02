import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  ActivityType,
  STICKERS,
  type StudentFeedbackItemView,
} from '@upward-english/shared';
import { FeedbackTeens } from '../src/app/(student)/feedback/feedback-teens';

const SAMPLE_ITEMS: StudentFeedbackItemView[] = [
  {
    assignmentId: '80000000-0000-4000-8000-000000000001',
    activityTitle: 'Describe Your Weekend',
    activityType: ActivityType.open_question,
    hasAvailableRetry: false,
    effectiveDueAt: '2026-12-01T23:00:00.000Z',
    latestAttempt: {
      id: '81000000-0000-4000-8000-000000000001',
      attemptNumber: 1,
      score: 4.5,
      stars: 3,
      gradedAt: '2026-11-20T15:00:00.000Z',
      comment: 'Buen uso de verbos en pasado.',
      stickers: [
        STICKERS.great_job,
        STICKERS.super_effort,
        STICKERS.grammar_star,
      ],
      teacherAudio: null,
      rubricBreakdown: null,
    },
    attempts: [],
  },
];

describe('S07-05: idioma de stickers y contenido en FeedbackTeens', () => {
  it('el texto español del sticker no lleva lang="en" mientras el título en inglés conserva lang="en"', () => {
    const html = renderToString(
      <FeedbackTeens
        items={SAMPLE_ITEMS}
        expandedHistory={{}}
        onToggleHistory={vi.fn()}
        onStartRetry={vi.fn()}
        startingAssignmentId={null}
        retryError={null}
        onDismissRetryError={vi.fn()}
      />,
    );

    // El título de la actividad en inglés conserva lang="en"
    expect(html).toContain('<h2 id="feedback-title-80000000-0000-4000-8000-000000000001" lang="en">Describe Your Weekend</h2>');

    // Los stickers en español se renderizan sin lang="en"
    for (const sticker of [STICKERS.great_job, STICKERS.super_effort, STICKERS.grammar_star]) {
      expect(html).toContain(`<span>${sticker.label}</span>`);
      expect(html).not.toContain(`lang="en">${sticker.label}`);
    }
  });
});
