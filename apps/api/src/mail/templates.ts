import {
  escapeHtml,
  extractDisplayName,
  extractOptionalLabel,
  normalizeActionUrl,
  normalizeWebBaseUrl,
  renderEmailLayout,
} from './email-layout';

export type MailTemplate =
  | 'signup-received'
  | 'signup-existing-account'
  | 'approved'
  | 'password-reset'
  | 'email-change-otp'
  | 'email-changed'
  | 'grading-notification'
  | 'teacher-pending-summary';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export { escapeHtml };

export function renderTemplate(template: MailTemplate, variables: Record<string, unknown>): RenderedMail {
  switch (template) {
    case 'signup-received': {
      const subject = 'Recibimos tu solicitud en Upward English';
      const firstName = extractDisplayName(variables.studentName);
      const webBaseUrl = normalizeWebBaseUrl(variables.webBaseUrl);
      const imageUrl = `${webBaseUrl}/email/signup-received-fox.jpg`;
      const heading = firstName
        ? `¡Hola, ${firstName}! Ya casi estás adentro`
        : '¡Hola! Ya casi estás adentro';

      const text = [
        heading,
        '',
        'Qué alegría tenerte en Upward English. Guardamos los datos de tu cuenta y ya le avisamos a tu profesora para que revise tu solicitud muy pronto.',
        '',
        '¿Qué sigue ahora?',
        '1. Solicitud enviada (completado).',
        '2. Tu profesora revisa tu solicitud y te asigna tu grupo.',
        '3. En cuanto te apruebe, recibirás otro correo para empezar a aprender inglés jugando.',
        '',
        'No necesitas hacer nada más por ahora. ¡Nos vemos muy pronto en el campamento!',
      ].join('\n');

      const bodyHtml = `
        <p style="margin:0 0 16px 0; font-size:15px; line-height:1.6; color:#61361F;">
          Qu&eacute; alegr&iacute;a tenerte aqu&iacute;. Guardamos los datos de tu cuenta y ya le avisamos a tu profesora para que revise tu solicitud muy pronto.
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF2D6; border:1px solid #E5CBA8; border-radius:14px; margin:18px 0;">
          <tr>
            <td style="padding:16px 18px;">
              <p style="margin:0 0 8px 0; font-size:13px; font-weight:800; color:#2B150A; text-transform:uppercase; letter-spacing:0.4px;">
                &iquest;Qu&eacute; sigue ahora?
              </p>
              <p style="margin:0 0 6px 0; font-size:14px; line-height:1.5; color:#4A2511;">
                <strong>1.</strong> Solicitud enviada (completado).
              </p>
              <p style="margin:0 0 6px 0; font-size:14px; line-height:1.5; color:#4A2511;">
                <strong>2.</strong> Tu profesora revisa tu solicitud y te asigna tu grupo.
              </p>
              <p style="margin:0; font-size:14px; line-height:1.5; color:#4A2511;">
                <strong>3.</strong> &iexcl;Empiezas a aprender ingl&eacute;s jugando! Te avisaremos por este correo en cuanto puedas entrar.
              </p>
            </td>
          </tr>
        </table>
        <p style="margin:0; font-size:13px; line-height:1.55; color:#61361F;">
          No necesitas hacer nada m&aacute;s por ahora. &iexcl;Nos vemos muy pronto en el campamento!
        </p>`;

      const html = renderEmailLayout({
        title: subject,
        preheader: 'Tu profesora revisará tu solicitud muy pronto para darte acceso.',
        badgeText: 'SOLICITUD RECIBIDA',
        badgeBgColor: '#FEF3C7',
        badgeTextColor: '#78350F',
        badgeBorderColor: '#F59E0B',
        imageUrl,
        imageAlt:
          'El zorro explorador de Upward English te saluda con una carta sellada con una estrella dorada en el campamento',
        heading,
        bodyHtml,
        footerNote: 'Si no realizaste este registro, puedes ignorar este mensaje con tranquilidad.',
      });

      return { subject, html, text };
    }

    case 'signup-existing-account': {
      const rawRecoveryUrl = String(variables.recoveryUrl || '/recuperar-contrasena');
      const recoveryUrl = escapeHtml(rawRecoveryUrl);
      const subject = 'Ya tienes una cuenta en Upward English';
      const text = `Ya tienes una cuenta en Upward English.\n\nPuedes ingresar o solicitar el restablecimiento de tu contraseña en: ${rawRecoveryUrl}\nSi no intentaste registrarte, puedes ignorar este mensaje.`;
      const html = `<!DOCTYPE html><html><body>
        <h2>Ya tienes una cuenta en Upward English</h2>
        <p>Intentaste registrarte con este correo, pero ya existe una cuenta asociada en la plataforma.</p>
        <p>Si olvidaste tu contraseña, puedes restablecerla en el siguiente enlace:</p>
        <p><a href="${recoveryUrl}">Restablecer contraseña</a></p>
        <p>Si no realizaste esta solicitud, puedes ignorar este mensaje con seguridad.</p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    case 'approved': {
      const subject = 'Tu cuenta de Upward English fue aprobada';
      const firstName = extractDisplayName(variables.studentName);
      const groupName = extractOptionalLabel(variables.groupName);
      const webBaseUrl = normalizeWebBaseUrl(variables.webBaseUrl);
      const rawLoginUrl = normalizeActionUrl(variables.loginUrl, webBaseUrl, '/login');
      const loginUrl = escapeHtml(rawLoginUrl);
      const imageUrl = `${webBaseUrl}/email/account-approved-fox.jpg`;
      const heading = firstName
        ? `¡Te damos la bienvenida a Upward English, ${firstName}!`
        : '¡Te damos la bienvenida a Upward English!';

      const groupMessageText = groupName
        ? `¡Felicitaciones! Ahora vas a participar con varios compañeros en el grupo ${groupName}.`
        : '¡Felicitaciones! Ahora vas a participar con tus compañeros en Upward English.';

      const groupMessageHtml = groupName
        ? `&iexcl;Felicitaciones! Ahora vas a participar con varios compa&ntilde;eros en el grupo <strong>${escapeHtml(groupName)}</strong>.`
        : '&iexcl;Felicitaciones! Ahora vas a participar con tus compa&ntilde;eros en <strong>Upward English</strong>.';

      const text = [
        heading,
        '',
        '¡Buenas noticias! Tu profesora aprobó tu cuenta y ya puedes ingresar a la plataforma.',
        groupMessageText,
        '',
        `Entrar a Upward English: ${rawLoginUrl}`,
        '',
        'Recuerda ingresar con el correo y la contraseña que elegiste al registrarte (o con Google si coincide con tu correo autorizado).',
      ].join('\n');

      const bodyHtml = `
        <p style="margin:0 0 16px 0; font-size:15px; line-height:1.6; color:#61361F;">
          &iexcl;Buenas noticias! Tu profesora ya aprob&oacute; tu solicitud y activ&oacute; tu cuenta en <strong>Upward English</strong>.
        </p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#FFF2D6; border:1px solid #E5CBA8; border-radius:14px; margin:16px 0 20px 0;">
          <tr>
            <td style="padding:16px 18px;">
              <p style="margin:0; font-size:15px; line-height:1.55; color:#2B150A;">
                ${groupMessageHtml}
              </p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;">
          <tr>
            <td align="center">
              <a
                href="${loginUrl}"
                target="_blank"
                rel="noopener noreferrer"
                style="display:inline-block; background-color:#C6470B; color:#FFFFFF; font-size:16px; font-weight:800; text-decoration:none; padding:14px 28px; min-height:44px; line-height:20px; border-radius:14px; border:2px solid #4A2511;"
              >
                Entrar a Upward English
              </a>
            </td>
          </tr>
        </table>
        <p style="margin:0 0 10px 0; font-size:14px; line-height:1.55; color:#4A2511;">
          <strong>Recuerda:</strong> entra usando el correo y la contrase&ntilde;a que elegiste al registrarte (o con Google si coincide con tu correo autorizado).
        </p>
        <p style="margin:0; font-size:12px; line-height:1.5; color:#61361F; word-break:break-all;">
          Si el bot&oacute;n no abre autom&aacute;ticamente, usa este enlace:<br />
          <a href="${loginUrl}" style="color:#C6470B; text-decoration:underline;">${loginUrl}</a>
        </p>`;

      const html = renderEmailLayout({
        title: subject,
        preheader: 'Tu profesora ya aprobó tu cuenta. ¡Entra y conoce a tu grupo!',
        badgeText: 'CUENTA APROBADA',
        badgeBgColor: '#E6F5EA',
        badgeTextColor: '#166534',
        badgeBorderColor: '#86EFAC',
        imageUrl,
        imageAlt:
          'El zorro explorador de Upward English celebra con banderines, estrellas y confeti que tu cuenta fue aprobada',
        heading,
        bodyHtml,
        footerNote: '¡Mucho éxito en tu aventura aprendiendo inglés!',
      });

      return { subject, html, text };
    }

    case 'password-reset': {
      const rawResetUrl = String(variables.resetUrl || '');
      const resetUrl = escapeHtml(rawResetUrl);
      const subject = 'Restablece tu contraseña de Upward English';
      const text = `Restablece tu contraseña de Upward English.\n\nUsa el siguiente enlace para crear una nueva contraseña: ${rawResetUrl}\nEste enlace es de un solo uso y expirará en 30 minutos.`;
      const html = `<!DOCTYPE html><html><body>
        <h2>Restablecimiento de contraseña</h2>
        <p>Recibimos una solicitud para restablecer tu contraseña de Upward English.</p>
        <p><a href="${resetUrl}">Crear nueva contraseña</a></p>
        <p>Este enlace es de un solo uso y tiene una validez de 30 minutos.</p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    case 'email-change-otp': {
      const otp = String(variables.otp || '');
      const subject = 'Confirma tu nuevo correo en Upward English';
      const text = `Confirma tu nuevo correo en Upward English.\n\nTu código de verificación es: ${otp}\nEste código vence en 10 minutos. No compartas este código con nadie.`;
      const html = `<!DOCTYPE html><html><body>
        <h2>Confirmación de cambio de correo</h2>
        <p>Usa el siguiente código de 6 dígitos para confirmar tu nuevo correo electrónico en Upward English:</p>
        <h3 style="letter-spacing: 4px; font-size: 24px;">${escapeHtml(otp)}</h3>
        <p>Este código es de un solo uso y vence en 10 minutos. No lo compartas con nadie.</p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    case 'email-changed': {
      const subject = 'Tu correo de acceso a Upward English cambió';
      const text =
        'Aviso de seguridad: Tu correo de acceso a Upward English ha sido actualizado.\n\nEste es un mensaje informativo de seguridad. Si no reconoces esta modificación, contacta de inmediato con el soporte del colegio.';
      const html = `<!DOCTYPE html><html><body>
        <h2>Aviso de seguridad</h2>
        <p>Te informamos que tu correo de acceso a Upward English ha sido actualizado exitosamente.</p>
        <p>Si no realizaste este cambio, comunícate de inmediato con tu profesora o con el equipo de soporte.</p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    case 'grading-notification': {
      // NOTE: Strictly does NOT contain grade, score, answers, feedback or audio (RF-15, SPEC-01 §5)
      const activityTitle = escapeHtml(String(variables.activityTitle || 'Actividad'));
      const rawFeedbackUrl = String(variables.feedbackUrl || '/feedback');
      const feedbackUrl = escapeHtml(rawFeedbackUrl);
      const subject = 'Tu actividad ya fue calificada';
      const text = `Tu actividad "${variables.activityTitle || 'Actividad'}" ya fue calificada.\n\nEntra a Upward English para consultar el resultado: ${rawFeedbackUrl}`;
      const html = `<!DOCTYPE html><html><body>
        <h2>Tu actividad ya fue calificada</h2>
        <p>Tu profesora ha revisado y calificado tu entrega para la actividad <strong>${activityTitle}</strong>.</p>
        <p><a href="${feedbackUrl}">Entra a Upward English para consultar el resultado</a></p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    case 'teacher-pending-summary': {
      const pendingRequests = Number(variables.pendingRequests || 0);
      const ungradedActivities = Number(variables.ungradedActivities || 0);
      const subject = 'Tienes pendientes en Upward English';
      const text = `Tienes pendientes en Upward English:\n- Solicitudes de registro por revisar: ${pendingRequests}\n- Actividades sin calificar hace más de 3 días: ${ungradedActivities}\n\nIngresa al panel para gestionarlos.`;
        const webBaseUrl =
          (typeof variables.webBaseUrl === 'string' && variables.webBaseUrl.length > 0
            ? variables.webBaseUrl
            : undefined) ||
          process.env.WEB_BASE_URL ||
          'http://localhost:3000';
        const html = `<!DOCTYPE html><html><body>
        <h2>Tienes pendientes en Upward English</h2>
        <p>Resumen de tareas pendientes en la plataforma:</p>
        <ul>
          <li>Solicitudes de registro pendientes: <strong>${pendingRequests}</strong></li>
          <li>Actividades pendientes de revisión (>3 días): <strong>${ungradedActivities}</strong></li>
        </ul>
        <p><a href="${webBaseUrl}/inicio">Ir al panel de control</a></p>
        <p style="color: #666; font-size: 12px;">Upward English — Plataforma de aprendizaje de inglés.</p>
      </body></html>`;
      return { subject, html, text };
    }

    default:
      throw new Error(`Plantilla desconocida: ${template}`);
  }
}
