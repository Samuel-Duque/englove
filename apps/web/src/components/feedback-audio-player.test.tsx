import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import { MediaAssetStatus } from '@upward-english/shared';
import { FeedbackAudioPlayer } from './feedback-audio-player';
import { clearSharedDeviceSession } from '../lib/auth-hygiene';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SPEC-19 RF-9: FeedbackAudioPlayer e higiene en tablet compartida', () => {
  it('renderiza variantes Kids y Teens con botón accesible y data-testid', () => {
    const readyAudio = {
      id: 'aud-ready-1',
      status: MediaAssetStatus.ready,
      durationSeconds: 28,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: '2027-01-24T12:00:00.000Z',
    };

    const kidsHtml = renderToStaticMarkup(
      <FeedbackAudioPlayer attemptId="att-1" teacherAudio={readyAudio} variant="kids" />,
    );
    expect(kidsHtml).toContain('data-testid="student-feedback-audio-card"');
    expect(kidsHtml).toContain('data-testid="student-feedback-audio-play"');
    expect(kidsHtml).toContain('Escucha el mensaje de tu profe');
    expect(kidsHtml).toContain('00:28');

    const teensHtml = renderToStaticMarkup(
      <FeedbackAudioPlayer attemptId="att-1" teacherAudio={readyAudio} variant="teens" />,
    );
    expect(teensHtml).toContain('Nota de voz de la profesora');
    expect(teensHtml).toContain('data-testid="student-feedback-audio-play"');
  });

  it('renderiza estado expirado diferenciado para Kids y Teens sin botón de reproducción', () => {
    const expiredAudio = {
      id: 'aud-exp-1',
      status: MediaAssetStatus.deleted,
      durationSeconds: 18,
      isConverted: true,
      transcodeFailed: false,
      retentionUntil: null,
    };

    const kidsHtml = renderToStaticMarkup(
      <FeedbackAudioPlayer attemptId="att-1" teacherAudio={expiredAudio} variant="kids" />,
    );
    expect(kidsHtml).toContain('data-testid="student-feedback-audio-expired"');
    expect(kidsHtml).toContain('ya venció');
    expect(kidsHtml).not.toContain('student-feedback-audio-play');

    const teensHtml = renderToStaticMarkup(
      <FeedbackAudioPlayer attemptId="att-1" teacherAudio={expiredAudio} variant="teens" />,
    );
    expect(teensHtml).toContain('Nota de voz expirada');
    expect(teensHtml).not.toContain('student-feedback-audio-play');
  });

  it('clearSharedDeviceSession detiene elementos audio activos y cancela speechSynthesis', async () => {
    const pause = vi.fn();
    const removeAttribute = vi.fn();
    const load = vi.fn();
    const cancelSpeech = vi.fn();

    vi.stubGlobal('document', {
      cookie: '',
      querySelectorAll: vi.fn().mockReturnValue([{ pause, removeAttribute, load }]),
    });
    vi.stubGlobal('window', {
      speechSynthesis: { cancel: cancelSpeech },
      location: { hostname: 'localhost', protocol: 'http:' },
    });

    const qc = new QueryClient();
    await clearSharedDeviceSession(qc, { broadcast: false });

    expect(pause).toHaveBeenCalledOnce();
    expect(removeAttribute).toHaveBeenCalledWith('src');
    expect(load).toHaveBeenCalledOnce();
    expect(cancelSpeech).toHaveBeenCalledOnce();
  });
});
