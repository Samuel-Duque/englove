export const R2_MEDIA_HOST = 'r2.cloudflarestorage.com';

export function resolveSpeakingExampleAudio(source?: string, pageOrigin?: string) {
  if (!source) return null;
  try {
    const url = new URL(source);
    if (url.protocol !== 'https:') return null;

    const isR2MediaOrigin = !url.port && url.hostname.endsWith(`.${R2_MEDIA_HOST}`);
    return { href: url.href, canEmbed: url.origin === pageOrigin || isR2MediaOrigin };
  } catch {
    return null;
  }
}
