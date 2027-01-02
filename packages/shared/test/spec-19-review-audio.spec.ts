import { describe, it, expect } from 'vitest';
import {
  ActivityType,
  AgeSegment,
  AttemptReviewDetailViewSchema,
  AttemptStatus,
  MediaAssetStatus,
  REVIEW_AUDIO_MAX_BYTES,
  REVIEW_AUDIO_MAX_SECONDS,
  REVIEW_AUDIO_MIN_SECONDS,
  ReviewAudioAssetViewSchema,
  ReviewAudioConfirmResponseSchema,
  ReviewAudioPlaybackUrlResponseSchema,
  ReviewAudioUploadUrlResponseSchema,
  ReviewListResponseSchema,
  StudentFeedbackListResponseSchema,
} from '../src';

describe('SPEC-19 RF-1: constantes y esquemas Zod de nota de voz docente', () => {
  it('SPEC-19 RF-1: esquemas Zod y constantes de nota de voz docente validan 2..90 s, <= 5 MiB y retrocompatibilidad de teacherAudio en vistas compartidas', () => {
    expect(REVIEW_AUDIO_MIN_SECONDS).toBe(2);
    expect(REVIEW_AUDIO_MAX_SECONDS).toBe(90);
    expect(REVIEW_AUDIO_MAX_BYTES).toBe(5 * 1024 * 1024);

    const audioView = ReviewAudioAssetViewSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      status: MediaAssetStatus.ready,
      durationSeconds: 34,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: '2027-01-24T12:00:00.000Z',
    });
    expect(audioView.durationSeconds).toBe(34);
    expect(audioView.isConverted).toBe(true);

    const uploadRes = ReviewAudioUploadUrlResponseSchema.parse({
      assetId: '11111111-1111-4111-8111-111111111111',
      uploadUrl: 'https://r2.example.com/upload',
      expiresAt: '2026-12-25T18:10:00.000Z',
    });
    expect(uploadRes.assetId).toBe('11111111-1111-4111-8111-111111111111');

    const confirmRes = ReviewAudioConfirmResponseSchema.parse({
      assetId: '11111111-1111-4111-8111-111111111111',
      status: MediaAssetStatus.ready,
      durationSeconds: 12,
    });
    expect(confirmRes.status).toBe(MediaAssetStatus.ready);

    const playbackRes = ReviewAudioPlaybackUrlResponseSchema.parse({
      url: 'https://r2.example.com/play',
      expiresAt: '2026-12-25T18:05:00.000Z',
      expiresIn: 300,
      isConverted: true,
      transcodeFailed: false,
      durationSeconds: 12,
      format: 'converted',
      compatibilityWarning: false,
    });
    expect(playbackRes.expiresIn).toBe(300);
    expect(playbackRes.format).toBe('converted');

    // Retrocompatibilidad: respuestas previas sin teacherAudio se normalizan a null
    const listRes = ReviewListResponseSchema.parse({
      items: [
        {
          student: { id: 's1', displayName: 'Ana', ageSegment: AgeSegment.kids },
          group: { id: 'g1', name: 'Grupo A1' },
          activity: { id: 'a1', title: 'Intro', type: ActivityType.speaking },
          assignment: { id: 'as1', dueAt: '2026-12-30T00:00:00.000Z' },
          attempt: { attemptId: 'at1', attemptNumber: 1, status: AttemptStatus.graded },
          review: { comment: 'Muy bien', stickers: ['great_job'] },
        },
      ],
    });
    expect(listRes.items[0]?.review?.teacherAudio).toBeNull();

    const detailRes = AttemptReviewDetailViewSchema.parse({
      student: { id: 's1', displayName: 'Ana', ageSegment: AgeSegment.kids },
      group: { id: 'g1', name: 'Grupo A1' },
      activity: { id: 'a1', title: 'Intro', type: ActivityType.speaking },
      assignment: { id: 'as1', dueAt: '2026-12-30T00:00:00.000Z' },
      attempt: { attemptId: 'at1', attemptNumber: 1, status: AttemptStatus.graded },
      review: { comment: 'Muy bien', stickers: [], teacherAudio: audioView },
      attemptHistory: [
        {
          attemptId: 'at1',
          attemptNumber: 1,
          status: AttemptStatus.graded,
          review: { comment: 'Muy bien', stickers: [] },
        },
      ],
    });
    expect(detailRes.review?.teacherAudio?.id).toBe(audioView.id);
    expect(detailRes.attemptHistory[0]?.review?.teacherAudio).toBeNull();

    const studentFeedback = StudentFeedbackListResponseSchema.parse({
      items: [
        {
          assignmentId: 'as1',
          activityTitle: 'Intro',
          activityType: ActivityType.speaking,
          latestAttempt: {
            id: 'at1',
            attemptNumber: 1,
            score: 4.5,
            stars: 3,
            gradedAt: '2026-12-25T12:00:00.000Z',
            comment: 'Great job!',
            stickers: [],
          },
          hasAvailableRetry: false,
          attempts: [
            {
              id: 'at1',
              attemptNumber: 1,
              score: 4.5,
              stars: 3,
              gradedAt: '2026-12-25T12:00:00.000Z',
              comment: 'Great job!',
              stickers: [],
              teacherAudio: audioView,
            },
          ],
        },
      ],
    });
    expect(studentFeedback.items[0]?.latestAttempt.teacherAudio).toBeNull();
    expect(studentFeedback.items[0]?.attempts[0]?.teacherAudio?.durationSeconds).toBe(34);
  });
});
