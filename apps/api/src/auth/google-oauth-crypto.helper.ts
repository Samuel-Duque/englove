import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
  verify,
  type JsonWebKey as NodeJsonWebKey,
} from 'node:crypto';

export interface OAuthStateCookiePayload {
  state: string;
  codeVerifier: string;
  nonce: string;
  next: string;
  exp: number;
}

export interface VerifiedGoogleIdToken {
  sub: string;
  email: unknown;
  email_verified: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function sanitizeOAuthNext(next: string | undefined): string {
  if (
    !next ||
    !next.startsWith('/') ||
    next.startsWith('//') ||
    next.includes('\\') ||
    next.length > 512
  ) {
    return '/inicio';
  }

  for (let i = 0; i < next.length; i += 1) {
    const code = next.charCodeAt(i);
    if (code <= 31 || code === 127) {
      return '/inicio';
    }
  }

  const isPublicAuthRoute =
    next.startsWith('/login') ||
    next.startsWith('/registro') ||
    next.startsWith('/recuperar') ||
    next.startsWith('/restablecer');

  return isPublicAuthRoute ? '/inicio' : next;
}

export function generatePkceAndState(): {
  state: string;
  nonce: string;
  codeVerifier: string;
  codeChallenge: string;
} {
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier, 'utf8').digest('base64url');
  return { state, nonce, codeVerifier, codeChallenge };
}

function deriveOAuthStateKey(jwtSecret: string): Buffer {
  const derived = hkdfSync(
    'sha256',
    Buffer.from(jwtSecret, 'utf8'),
    Buffer.from('upward-english-oauth-state-salt', 'utf8'),
    Buffer.from('aes-256-gcm-v1', 'utf8'),
    32,
  );
  return Buffer.from(derived);
}

export function encryptOAuthStateCookie(
  payload: OAuthStateCookiePayload,
  jwtSecret: string,
): string {
  const key = deriveOAuthStateKey(jwtSecret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const serialized = JSON.stringify(payload);
  const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptOAuthStateCookie(
  rawCookie: string | undefined,
  jwtSecret: string,
): OAuthStateCookiePayload | null {
  if (!rawCookie || typeof rawCookie !== 'string') {
    return null;
  }
  const parts = rawCookie.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [ivB64, tagB64, cipherB64] = parts;
  if (!ivB64 || !tagB64 || !cipherB64) {
    return null;
  }

  try {
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const ciphertext = Buffer.from(cipherB64, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      return null;
    }

    const key = deriveOAuthStateKey(jwtSecret);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      'utf8',
    );
    const parsed: unknown = JSON.parse(plaintext);
    if (!isRecord(parsed)) {
      return null;
    }

    const state = parsed.state;
    const codeVerifier = parsed.codeVerifier;
    const nonce = parsed.nonce;
    const next = parsed.next;
    const exp = parsed.exp;

    if (
      typeof state !== 'string' ||
      state.length === 0 ||
      typeof codeVerifier !== 'string' ||
      codeVerifier.length === 0 ||
      typeof nonce !== 'string' ||
      nonce.length === 0 ||
      typeof next !== 'string' ||
      typeof exp !== 'number' ||
      !Number.isFinite(exp)
    ) {
      return null;
    }

    return {
      state,
      codeVerifier,
      nonce,
      next: sanitizeOAuthNext(next),
      exp,
    };
  } catch {
    return null;
  }
}

export function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

export function parseCacheControlMaxAgeSeconds(headerValue: string | null): number {
  if (!headerValue) {
    return 3600;
  }
  const match = /\bmax-age=(\d+)\b/i.exec(headerValue);
  if (!match?.[1]) {
    return 3600;
  }
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed)) {
    return 3600;
  }
  return Math.min(86400, Math.max(300, parsed));
}

export function extractRsaJwkEntry(
  rawKey: unknown,
): { kid: string; jwk: NodeJsonWebKey } | null {
  if (!isRecord(rawKey)) {
    return null;
  }
  const kty = rawKey.kty;
  const kid = rawKey.kid;
  const n = rawKey.n;
  const e = rawKey.e;
  const alg = rawKey.alg;
  const use = rawKey.use;

  if (
    kty !== 'RSA' ||
    typeof kid !== 'string' ||
    kid.trim().length === 0 ||
    typeof n !== 'string' ||
    n.length === 0 ||
    typeof e !== 'string' ||
    e.length === 0
  ) {
    return null;
  }

  if (typeof alg === 'string' && alg !== 'RS256') {
    return null;
  }
  if (typeof use === 'string' && use !== 'sig') {
    return null;
  }

  return {
    kid,
    jwk: {
      kty: 'RSA',
      n,
      e,
      ...(typeof alg === 'string' ? { alg } : {}),
      ...(typeof use === 'string' ? { use } : {}),
      kid,
    },
  };
}

export async function verifyGoogleIdTokenSignatureAndClaims(params: {
  idToken: string;
  expectedAudience: string;
  expectedNonce: string;
  getJwkByKid: (kid: string) => Promise<NodeJsonWebKey | null>;
  nowMs?: number;
}): Promise<VerifiedGoogleIdToken | null> {
  const parts = params.idToken.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  if (!headerB64 || !payloadB64 || !signatureB64) {
    return null;
  }

  let headerRaw: unknown;
  let payloadRaw: unknown;
  try {
    headerRaw = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    payloadRaw = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (!isRecord(headerRaw) || !isRecord(payloadRaw)) {
    return null;
  }

  if (headerRaw.alg !== 'RS256' || typeof headerRaw.kid !== 'string' || headerRaw.kid.trim() === '') {
    return null;
  }

  const jwk = await params.getJwkByKid(headerRaw.kid);
  if (!jwk) {
    return null;
  }

  try {
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const signature = Buffer.from(signatureB64, 'base64url');
    if (signature.length === 0) {
      return null;
    }
    const signatureValid = verify('RSA-SHA256', signingInput, publicKey, signature);
    if (!signatureValid) {
      return null;
    }
  } catch {
    return null;
  }

  const iss = payloadRaw.iss;
  if (iss !== 'https://accounts.google.com' && iss !== 'accounts.google.com') {
    return null;
  }

  if (payloadRaw.aud !== params.expectedAudience) {
    return null;
  }

  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const exp = payloadRaw.exp;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp + 60 <= nowSec) {
    return null;
  }

  const nbf = payloadRaw.nbf;
  if (nbf !== undefined && (typeof nbf !== 'number' || !Number.isFinite(nbf) || nbf - 60 > nowSec)) {
    return null;
  }

  const nonce = payloadRaw.nonce;
  if (typeof nonce !== 'string' || !constantTimeEqual(nonce, params.expectedNonce)) {
    return null;
  }

  const sub = payloadRaw.sub;
  if (typeof sub !== 'string' || sub.trim().length === 0) {
    return null;
  }

  return {
    sub: sub.trim(),
    email: payloadRaw.email,
    email_verified: payloadRaw.email_verified,
  };
}
