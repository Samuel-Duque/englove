import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MediaAssetStatus } from '@upward-english/shared';
import { TeacherReviewAudioRecorder } from './TeacherReviewAudioRecorder';
import { mapReviewAudioErrorMessage } from '../../../../lib/review-audio-upload';

describe('SPEC-19 RF-8: TeacherReviewAudioRecorder', () => {
  it('renderiza el estado inicial listo para grabar con data-testid y textos esperados', () => {
    const html = renderToStaticMarkup(
      <TeacherReviewAudioRecorder
        attemptId="att-1"
        existingAudio={null}
        existingAudioUrl={null}
        existingAudioWarning={false}
        pendingAudioAssetId={undefined}
        onPendingAudioChange={vi.fn()}
        onBusyChange={vi.fn()}
      />,
    );

    expect(html).toContain('data-testid="teacher-review-audio-section"');
    expect(html).toContain('data-testid="teacher-review-audio-record"');
    expect(html).toContain('data-testid="teacher-review-audio-status"');
    expect(html).toContain('Nota de voz para el estudiante (opcional)');
    expect(html).toContain('Grabar nota de voz');
    expect(html).toContain('aria-live="polite"');
  });

  it('renderiza vista previa existente con botones regrabar y quitar y estado expirado', () => {
    const readyHtml = renderToStaticMarkup(
      <TeacherReviewAudioRecorder
        attemptId="att-1"
        existingAudio={{
          id: 'aud-1',
          status: MediaAssetStatus.ready,
          durationSeconds: 34,
          isConverted: true,
          transcodeFailed: false,
          retentionUntil: '2027-01-24T12:00:00.000Z',
        }}
        existingAudioUrl="https://r2.example.com/audio.mp4"
        existingAudioWarning={false}
        pendingAudioAssetId={undefined}
        onPendingAudioChange={vi.fn()}
        onBusyChange={vi.fn()}
      />,
    );

    expect(readyHtml).toContain('data-testid="teacher-review-audio-player"');
    expect(readyHtml).toContain('data-testid="teacher-review-audio-rerecord"');
    expect(readyHtml).toContain('data-testid="teacher-review-audio-remove"');
    expect(readyHtml).toContain('00:34');

    const expiredHtml = renderToStaticMarkup(
      <TeacherReviewAudioRecorder
        attemptId="att-1"
        existingAudio={{
          id: 'aud-2',
          status: MediaAssetStatus.deleted,
          durationSeconds: 20,
          isConverted: true,
          transcodeFailed: false,
          retentionUntil: null,
        }}
        existingAudioUrl={null}
        existingAudioWarning={false}
        pendingAudioAssetId={undefined}
        onPendingAudioChange={vi.fn()}
        onBusyChange={vi.fn()}
      />,
    );

    expect(expiredHtml).toContain('data-testid="teacher-review-audio-expired"');
    expect(expiredHtml).toContain('cumplió el periodo de retención');
  });

  it('mapea los 6 códigos de error de nota de voz docente a mensajes claros en español', () => {
    expect(mapReviewAudioErrorMessage('AUDIO_FILE_TOO_LARGE')).toContain('5 MB');
    expect(mapReviewAudioErrorMessage('AUDIO_IMPLAUSIBLE_DURATION')).toContain('2 segundos');
    expect(mapReviewAudioErrorMessage('AUDIO_EXCEEDS_MAX_DURATION')).toContain('1 minuto y 30 segundos');
    expect(mapReviewAudioErrorMessage('INVALID_MEDIA_FORMAT')).toContain('formato');
    expect(mapReviewAudioErrorMessage('INVALID_REVIEW_AUDIO_REFERENCE')).toContain('ya no es válida');
    expect(mapReviewAudioErrorMessage('MEDIA_NOT_FOUND')).toContain('ya no está disponible');
  });
});
