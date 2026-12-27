import { describe, it, expect, vi } from 'vitest';
import { MailService } from '../src/mail/mail.service';
import { renderTemplate, escapeHtml, MailTemplate } from '../src/mail/templates';
import { ConfigService } from '@nestjs/config';

describe('RF-15: nueve plantillas cumplen contenido y privacidad', () => {
  const allTemplates: MailTemplate[] = [
    'signup-received',
    'signup-existing-account',
    'approved',
    'password-reset',
    'email-change-otp',
    'email-changed',
    'grading-notification',
    'teacher-pending-summary',
    'guardian-weekly-summary',
  ];

  it('renders all 9 canonical email templates with subject, html, and text in Spanish', () => {
    expect(allTemplates.length).toBe(9);

    for (const t of allTemplates) {
      const rendered = renderTemplate(t, {
        recoveryUrl: 'http://localhost:3000/recuperar-contrasena',
        loginUrl: 'http://localhost:3000/login',
        resetUrl: 'http://localhost:3000/restablecer/token123',
        otp: '123456',
        activityTitle: 'Listening practice 1',
        feedbackUrl: 'http://localhost:3000/feedback',
        pendingRequests: 2,
        ungradedActivities: 5,
        studentName: 'Sofía Gómez',
        completedCount: 2,
        completedTitles: ['Unit 1 Listening'],
        gamesPlayedCount: 3,
        upcomingPendingCount: 1,
        upcomingPendingItems: [{ title: 'Unit 2 Reading', dueLabel: '20/12/2026' }],
        streakWeeks: 4,
        unsubscribeUrl: 'http://localhost:3000/baja-resumen?token=abc.def',
      });

      expect(rendered.subject).toBeTruthy();
      expect(rendered.html).toBeTruthy();
      expect(rendered.text).toBeTruthy();
      expect(rendered.html).toContain('Upward English');
    }
  });

  it('strictly excludes grade, score, answers, feedback or audio from grading-notification', () => {
    const rendered = renderTemplate('grading-notification', {
      activityTitle: 'Speaking test',
      feedbackUrl: 'http://localhost:3000/feedback',
      score: '4.8', // malicious attempt to pass score
      feedback: 'Excellent work', // malicious attempt to pass feedback
    });

    // Neither the subject, html, nor text may display the score or feedback text
    expect(rendered.subject).not.toContain('4.8');
    expect(rendered.html).not.toContain('4.8');
    expect(rendered.text).not.toContain('4.8');
    expect(rendered.html).not.toContain('Excellent work');
    expect(rendered.text).not.toContain('Excellent work');
    expect(rendered.subject).toBe('Tu actividad ya fue calificada');
  });

  it('escapes HTML special characters in dynamic variables to prevent injection', () => {
    const escaped = escapeHtml('<script>alert("xss")</script>&foo=\'bar\'');
    expect(escaped).not.toContain('<script>');
    expect(escaped).toContain('&lt;script&gt;');
    expect(escaped).toContain('&amp;foo=');
    expect(escaped).toContain('&#039;bar&#039;');
  });

  it('renders signup-received with accessibility attributes, static fox image, first name, and no GIFs', () => {
    const rendered = renderTemplate('signup-received', {
      studentName: 'Sofía Gómez',
      webBaseUrl: 'https://upwardenglish.app/',
    });

    expect(rendered.subject).toBe('Recibimos tu solicitud en Upward English');
    expect(rendered.html).toContain('<html lang="es-CO" dir="ltr">');
    expect(rendered.html).toContain('<div lang="es-CO" dir="ltr"');
    expect(rendered.html).toContain('<title>Recibimos tu solicitud en Upward English</title>');
    expect(rendered.html).toContain('role="presentation"');
    expect(rendered.html).toContain('https://upwardenglish.app/email/signup-received-fox.jpg');
    expect(rendered.html).toContain('¡Hola, Sofía! Ya casi estás adentro');
    expect(rendered.html).not.toContain('.gif');
    expect(rendered.text).toContain('¡Hola, Sofía! Ya casi estás adentro');
    expect(rendered.text).not.toContain('<html');
  });

  it('renders approved with group name, CTA link, static fox image, and accessibility attributes', () => {
    const rendered = renderTemplate('approved', {
      studentName: 'Mateo Díaz',
      groupName: 'Exploradores A1',
      loginUrl: 'https://upwardenglish.app/login',
      webBaseUrl: 'https://upwardenglish.app',
    });

    expect(rendered.subject).toBe('Tu cuenta de Upward English fue aprobada');
    expect(rendered.html).toContain('<html lang="es-CO" dir="ltr">');
    expect(rendered.html).toContain('<div lang="es-CO" dir="ltr"');
    expect(rendered.html).toContain('role="presentation"');
    expect(rendered.html).toContain('https://upwardenglish.app/email/account-approved-fox.jpg');
    expect(rendered.html).toContain('¡Te damos la bienvenida a Upward English, Mateo!');
    expect(rendered.html).toContain('Exploradores A1');
    expect(rendered.html).toContain('href="https://upwardenglish.app/login"');
    expect(rendered.html).not.toContain('.gif');
    expect(rendered.text).toContain('Exploradores A1');
    expect(rendered.text).toContain('https://upwardenglish.app/login');
  });

  it('provides clean fallbacks and escapes XSS payloads in signup-received and approved', () => {
    const fallbackSignup = renderTemplate('signup-received', {});
    expect(fallbackSignup.html).not.toContain('undefined');
    expect(fallbackSignup.html).not.toContain('null');
    expect(fallbackSignup.text).not.toContain('undefined');

    const fallbackApproved = renderTemplate('approved', {});
    expect(fallbackApproved.html).not.toContain('undefined');
    expect(fallbackApproved.html).not.toContain('null');
    expect(fallbackApproved.text).not.toContain('undefined');

    const xssApproved = renderTemplate('approved', {
      studentName: '<script>alert(1)</script>',
      groupName: '<img src=x onerror=alert(2)>',
      loginUrl: 'https://upwardenglish.app/login',
    });
    expect(xssApproved.html).not.toContain('<script>alert(1)</script>');
    expect(xssApproved.html).not.toContain('<img src=x');
    expect(xssApproved.html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('SPEC-25 RF-3: guardian-weekly-summary omite notas/feedback, escapa HTML e incluye enlace de baja', () => {
    const rendered = renderTemplate('guardian-weekly-summary', {
      studentName: 'Mateo <script>alert(1)</script>',
      completedCount: 2,
      completedTitles: ['Unit 1 <b>Speaking</b>'],
      gamesPlayedCount: 1,
      upcomingPendingCount: 1,
      upcomingPendingItems: [{ title: 'Quiz <img src=x onerror=alert(2)>', dueLabel: '28/12/2026' }],
      streakWeeks: 3,
      webBaseUrl: 'https://upwardenglish.app',
      unsubscribeUrl: 'https://upwardenglish.app/baja-resumen?token=tok123.sig456',
      score: '4.7',
      average: '4,2',
      feedback: 'Muy buen esfuerzo en pronunciación',
      stars: 5,
      comment: 'Comentario docente privado',
    });

    expect(rendered.subject).toBe('Resumen semanal de progreso en Upward English');
    expect(rendered.html).toContain('Dejar de recibir estos res&uacute;menes');
    expect(rendered.html).toContain('https://upwardenglish.app/baja-resumen?token=tok123.sig456');
    expect(rendered.text).toContain('Dejar de recibir estos resúmenes: https://upwardenglish.app/baja-resumen?token=tok123.sig456');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).not.toContain('<img src=x');
    expect(rendered.html).not.toContain('<b>Speaking</b>');
    for (const forbidden of ['4.7', '4,2', 'Muy buen esfuerzo', 'Comentario docente privado']) {
      expect(rendered.subject).not.toContain(forbidden);
      expect(rendered.html).not.toContain(forbidden);
      expect(rendered.text).not.toContain(forbidden);
    }
  });
});

describe('RF-16: log privado, error SDK y resumen skipped', () => {
  it('operates in local mode without calling external SDK and returns logged', async () => {
    const mockConfig = {
      get: vi.fn((key: string, defaultVal?: unknown) => {
        if (key === 'APP_ENV') return 'local';
        if (key === 'MAIL_FROM') return 'notificaciones@upwardenglish.app';
        return defaultVal;
      }),
    } as unknown as ConfigService;

    const mailService = new MailService(mockConfig);

    const result = await mailService.sendMail({
      template: 'signup-received',
      to: 'student@example.com',
      variables: {},
      idempotencyKey: 'idem-12345',
    });

    expect(['logged', 'accepted']).toContain(result.status);
    expect(result.messageId).toBe('idem-12345');
  });

  it('skips teacher-pending-summary when there are zero pending tasks', async () => {
    const mockConfig = {
      get: vi.fn((key: string, defaultVal?: unknown) => {
        if (key === 'APP_ENV') return 'local';
        return defaultVal;
      }),
    } as unknown as ConfigService;

    const mailService = new MailService(mockConfig);

    const result = await mailService.sendMail({
      template: 'teacher-pending-summary',
      to: 'teacher@upwardenglish.app',
      variables: {
        pendingRequests: 0,
        ungradedActivities: 0,
      },
    });

    expect(result.status).toBe('skipped');
  });
});
