import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
const UNSUBSCRIBE_TOKEN_CLOCK_SKEW_SECONDS = 300;
const SIGNING_KEY_INFO = 'upward-english:weekly-summary-unsubscribe:v1';

const UnsubscribePayloadSchema = z.object({
  v: z.literal(1),
  o: z.string().uuid(),
  s: z.string().uuid(),
  e: z.string().regex(/^[0-9a-f]{32}$/),
  iat: z.number().int().positive(),
});

export type VerifiedUnsubscribePayload = z.infer<typeof UnsubscribePayloadSchema>;

export function deriveUnsubscribeSigningKey(secret: string): Buffer {
  return createHmac('sha256', secret).update(SIGNING_KEY_INFO).digest();
}

export function hashEmailPrefix(address: string): string {
  return createHash('sha256')
    .update(address.trim().toLowerCase())
    .digest('hex')
    .slice(0, 32);
}

export function signUnsubscribeToken(
  params: {
    organizationId: string;
    studentId: string;
    guardianEmail: string;
    now?: Date;
  },
  signingKey: Buffer,
): string {
  const nowSec = Math.floor((params.now ?? new Date()).getTime() / 1000);
  const payload: VerifiedUnsubscribePayload = {
    v: 1,
    o: params.organizationId,
    s: params.studentId,
    e: hashEmailPrefix(params.guardianEmail),
    iat: nowSec,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = createHmac('sha256', signingKey)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifyUnsubscribeToken(
  rawToken: string | undefined | null,
  signingKey: Buffer,
  now: Date = new Date(),
): VerifiedUnsubscribePayload | null {
  if (!rawToken || typeof rawToken !== 'string') {
    return null;
  }
  const trimmed = rawToken.trim();
  if (trimmed.length < 20 || trimmed.length > 512) {
    return null;
  }
  const parts = trimmed.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) {
    return null;
  }

  let providedSig: Buffer;
  try {
    providedSig = Buffer.from(encodedSig, 'base64url');
  } catch {
    return null;
  }
  const expectedSig = createHmac('sha256', signingKey).update(encodedPayload).digest();
  if (providedSig.length !== expectedSig.length) {
    return null;
  }
  if (!timingSafeEqual(providedSig, expectedSig)) {
    return null;
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const parsed = UnsubscribePayloadSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return null;
  }

  const nowSec = Math.floor(now.getTime() / 1000);
  if (parsed.data.iat > nowSec + UNSUBSCRIBE_TOKEN_CLOCK_SKEW_SECONDS) {
    return null;
  }
  if (nowSec - parsed.data.iat > UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS) {
    return null;
  }

  return parsed.data;
}
