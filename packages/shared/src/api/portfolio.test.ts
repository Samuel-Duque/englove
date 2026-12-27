import { describe, it, expect } from 'vitest';
import {
  ActivitySkillTagsSchema,
  PORTFOLIO_MAX_ITEMS,
  PORTFOLIO_NOTE_MAX_LENGTH,
  PortfolioAudioPlaybackUrlResponseSchema,
  PortfolioItemViewSchema,
  PortfolioToggleResponseSchema,
  SKILL_TAGS,
  SkillMasteryItemSchema,
  SkillTag,
  StudentPortfolioResponseSchema,
  UpdatePortfolioMediaRequestSchema,
  ActivitySummarySchema,
  StudentStatsResponseSchema,
  ReviewListResponseSchema,
} from '../index';

describe('SPEC-24 RF-1: contratos compartidos de SkillTag y portafolio de voz', () => {
  it('define exactamente 6 valores en SkillTag en orden canónico', () => {
    expect(Object.values(SkillTag)).toEqual([
      'listening',
      'speaking',
      'reading',
      'writing',
      'vocabulary',
      'grammar',
    ]);
    expect(SKILL_TAGS).toEqual([
      'listening',
      'speaking',
      'reading',
      'writing',
      'vocabulary',
      'grammar',
    ]);
    expect(PORTFOLIO_MAX_ITEMS).toBe(5);
    expect(PORTFOLIO_NOTE_MAX_LENGTH).toBe(300);
  });

  it('ActivitySkillTagsSchema acepta 0..3 etiquetas únicas y rechaza >3 o duplicados', () => {
    expect(ActivitySkillTagsSchema.safeParse([]).success).toBe(true);
    expect(
      ActivitySkillTagsSchema.safeParse(['speaking', 'vocabulary', 'grammar']).success,
    ).toBe(true);
    expect(
      ActivitySkillTagsSchema.safeParse([
        'listening',
        'speaking',
        'reading',
        'writing',
      ]).success,
    ).toBe(false);
    expect(ActivitySkillTagsSchema.safeParse(['speaking', 'speaking']).success).toBe(false);
    expect(ActivitySkillTagsSchema.safeParse(['pronunciation']).success).toBe(false);
  });

  it('UpdatePortfolioMediaRequestSchema valida nota <= 300 caracteres sin HTML', () => {
    expect(
      UpdatePortfolioMediaRequestSchema.safeParse({
        highlighted: true,
        note: 'Gran mejora en pronunciación.',
      }).success,
    ).toBe(true);
    expect(
      UpdatePortfolioMediaRequestSchema.safeParse({ highlighted: false, note: null }).success,
    ).toBe(true);
    expect(
      UpdatePortfolioMediaRequestSchema.safeParse({
        highlighted: true,
        note: 'a'.repeat(301),
      }).success,
    ).toBe(false);
    expect(
      UpdatePortfolioMediaRequestSchema.safeParse({
        highlighted: true,
        note: '<script>alert(1)</script>',
      }).success,
    ).toBe(false);
  });

  it('parsea respuestas de skillMastery, portafolio, actividades y revisiones', () => {
    const mastery = SkillMasteryItemSchema.parse({
      skill: 'speaking',
      gradedCount: 2,
      averageScore: 4.5,
      passedCount: 2,
      needsImprovementCount: 0,
    });
    expect(mastery.averageScore).toBe(4.5);

    const toggle = PortfolioToggleResponseSchema.parse({
      mediaId: '11111111-1111-4111-8111-111111111111',
      studentId: '22222222-2222-4222-8222-222222222222',
      isPortfolioHighlight: true,
      portfolioPinnedAt: '2026-12-27T17:00:00.000Z',
      portfolioNote: 'Buena entonación',
      studentPortfolioCount: 1,
      maxItems: 5,
      retentionUntil: '2027-01-26T17:00:00.000Z',
      gracePeriodApplied: false,
    });
    expect(toggle.maxItems).toBe(5);

    const item = PortfolioItemViewSchema.parse({
      mediaId: '11111111-1111-4111-8111-111111111111',
      attemptId: '33333333-3333-4333-8333-333333333333',
      activityId: '44444444-4444-4444-8444-444444444444',
      activityTitle: 'My Daily Routine',
      level: 'A1',
      // guardrails-ignore G-C02: fixture de prueba de respuesta de solo lectura del servidor
      score: 4.5,
      recordedAt: '2026-12-20T15:00:00.000Z',
      pinnedAt: '2026-12-27T17:00:00.000Z',
      note: 'Muy fluido',
      durationSeconds: 18,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: '2027-01-26T17:00:00.000Z',
      status: 'ready',
    });
    expect(
      StudentPortfolioResponseSchema.parse({
        studentId: '22222222-2222-4222-8222-222222222222',
        count: 1,
        maxItems: 5,
        items: [item],
      }).count,
    ).toBe(1);

    expect(
      PortfolioAudioPlaybackUrlResponseSchema.parse({
        url: 'https://example.r2.cloudflarestorage.com/audio.mp4',
        expiresIn: 300,
        expiresAt: '2026-12-27T17:05:00.000Z',
        mimeType: 'audio/mp4',
        durationSeconds: 18,
        isConverted: true,
        transcodeFailed: false,
      }).expiresIn,
    ).toBe(300);

    const summary = ActivitySummarySchema.parse({
      id: 'act-1',
      title: 'Test',
      type: 'speaking',
      level: 'A1',
    });
    expect(summary.skillTags).toEqual([]);

    const stats = StudentStatsResponseSchema.parse({
      student: { id: 'stu-1', name: 'Sofía' },
      performance: {},
      consistency: {},
    });
    expect(stats.skillMastery).toEqual([]);

    const reviews = ReviewListResponseSchema.parse({
      items: [
        {
          student: { id: 's1', displayName: 'Sofía', ageSegment: 'kids' },
          group: { id: 'g1', name: 'Kids A1' },
          activity: { id: 'a1', title: 'Speak', type: 'speaking' },
          assignment: { id: 'as1', dueAt: '2026-12-30T00:00:00.000Z' },
          attempt: { attemptId: 'at1', attemptNumber: 1, status: 'pending_review' },
          mediaAsset: { id: 'm1', status: 'ready' },
        },
      ],
    });
    expect(reviews.items[0]?.studentPortfolioCount).toBe(0);
    expect(reviews.items[0]?.mediaAsset?.isPortfolioHighlight).toBe(false);
  });
});
