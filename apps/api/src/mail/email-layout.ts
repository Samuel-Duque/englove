export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

const DEFAULT_WEB_BASE_URL = 'https://upwardenglish.app';

function isValidHttpUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function normalizeWebBaseUrl(raw?: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (trimmed.length > 0 && isValidHttpUrl(trimmed)) {
      return trimmed;
    }
  }
  const envBase = process.env.WEB_BASE_URL?.trim().replace(/\/+$/, '');
  if (envBase && isValidHttpUrl(envBase)) {
    return envBase;
  }
  return DEFAULT_WEB_BASE_URL;
}

export function normalizeActionUrl(raw: unknown, webBaseUrl: string, fallbackPath: string): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.length > 0) {
      if (isValidHttpUrl(trimmed)) {
        return trimmed;
      }
      if (trimmed.startsWith('/')) {
        return `${webBaseUrl}${trimmed}`;
      }
    }
  }
  return `${webBaseUrl}${fallbackPath}`;
}

export function extractDisplayName(raw?: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().replace(/\s+/g, ' ');
  if (normalized.length === 0) {
    return null;
  }
  const firstToken = normalized.split(' ')[0]?.trim() ?? '';
  return firstToken.length > 0 ? firstToken : null;
}

export function extractOptionalLabel(raw?: unknown): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().replace(/\s+/g, ' ');
  return normalized.length > 0 ? normalized : null;
}

export interface EmailLayoutOptions {
  title: string;
  preheader: string;
  badgeText: string;
  badgeBgColor: string;
  badgeTextColor: string;
  badgeBorderColor: string;
  imageUrl: string;
  imageAlt: string;
  heading: string;
  bodyHtml: string;
  footerNote: string;
}

export function renderEmailLayout(options: EmailLayoutOptions): string {
  const safeTitle = escapeHtml(options.title);
  const safePreheader = escapeHtml(options.preheader);
  const safeBadgeText = escapeHtml(options.badgeText);
  const safeImageUrl = escapeHtml(options.imageUrl);
  const safeImageAlt = escapeHtml(options.imageAlt);
  const safeHeading = escapeHtml(options.heading);
  const safeFooterNote = escapeHtml(options.footerNote);

  return `<!DOCTYPE html>
<html lang="es-CO" dir="ltr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0; padding:0; background-color:#FFF9EC;">
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all; font-size:1px; line-height:1px; color:#FFF9EC;">
    ${safePreheader}
  </div>
  <div lang="es-CO" dir="ltr" style="background-color:#FFF9EC; padding:24px 12px; font-family:'Nunito','Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif; color:#2B150A;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px; margin:0 auto; background-color:#FFFFFF; border:2px solid #E5CBA8; border-radius:20px; overflow:hidden;">
      <tr>
        <td style="background-color:#2B150A; padding:16px 24px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td style="font-size:17px; font-weight:800; color:#FFF9EC; letter-spacing:-0.2px;">
                <span style="display:inline-block; background-color:#FFCA3A; color:#2B150A; font-weight:900; font-size:13px; padding:3px 8px; border-radius:8px; margin-right:8px; vertical-align:middle;">&#9650;</span>
                Upward English
              </td>
              <td align="right" style="font-size:12px; font-weight:700; color:#FFCA3A;">
                Campamento de Ingl&eacute;s
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:0; background-color:#FFF9EC; border-bottom:2px solid #E5CBA8;">
          <img
            src="${safeImageUrl}"
            width="600"
            height="300"
            alt="${safeImageAlt}"
            border="0"
            style="display:block; width:100%; max-width:600px; height:auto; border:0;"
          />
        </td>
      </tr>
      <tr>
        <td style="padding:28px 28px 24px 28px;">
          <span style="display:inline-block; background-color:${options.badgeBgColor}; color:${options.badgeTextColor}; border:1px solid ${options.badgeBorderColor}; font-size:12px; font-weight:800; padding:4px 12px; border-radius:999px; letter-spacing:0.2px;">
            ${safeBadgeText}
          </span>
          <h1 style="margin:14px 0 10px 0; font-size:24px; line-height:1.25; font-weight:800; color:#2B150A;">
            ${safeHeading}
          </h1>
          ${options.bodyHtml}
        </td>
      </tr>
      <tr>
        <td style="background-color:#FCF5E6; border-top:1px solid #E5CBA8; padding:16px 28px; text-align:center;">
          <p style="margin:0 0 4px 0; font-size:12px; font-weight:700; color:#4A2511;">
            Upward English &mdash; Plataforma de aprendizaje de ingl&eacute;s
          </p>
          <p style="margin:0; font-size:11px; color:#61361F;">
            ${safeFooterNote}
          </p>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`;
}
