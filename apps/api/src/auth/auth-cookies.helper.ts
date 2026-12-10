import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import * as argon2 from 'argon2';
import { AgeSegment, Role } from '@upward-english/shared';

class AsyncSemaphore {
  private current = 0;
  private readonly queue: Array<() => void> = [];

  constructor(private readonly max: number) {}

  async acquire(): Promise<() => void> {
    if (this.current < this.max) {
      this.current++;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        this.release();
      };
    }
    return new Promise<() => void>((resolve) => {
      this.queue.push(() => {
        let released = false;
        resolve(() => {
          if (released) return;
          released = true;
          this.release();
        });
      });
    });
  }

  private release(): void {
    if (this.queue.length > 0) {
      const next = this.queue.shift();
      if (next) next();
    } else {
      this.current--;
    }
  }

  async run<T>(fn: () => Promise<T>): Promise<T> {
    const release = await this.acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

const argonSemaphore = new AsyncSemaphore(3);

export function hashPasswordWithArgonSemaphore(password: string): Promise<string> {
  return argonSemaphore.run(() => argon2.hash(password));
}

export function verifyPasswordWithArgonSemaphore(hash: string, plain: string): Promise<boolean> {
  return argonSemaphore.run(() => argon2.verify(hash, plain));
}

export function generateSignedRefreshSecret(jwtSecret: string, sid: string): string {
  const nonce = randomBytes(24).toString('hex');
  const mac = createHmac('sha256', jwtSecret).update(`${sid}:${nonce}`).digest('hex');
  return `${nonce}-${mac}`;
}

export function verifySignedRefreshSecretHmac(
  jwtSecret: string,
  sid: string,
  secret: string,
): boolean {
  const separatorIdx = secret.indexOf('-');
  if (separatorIdx <= 0 || separatorIdx === secret.length - 1) {
    return false;
  }
  const nonce = secret.slice(0, separatorIdx);
  const mac = secret.slice(separatorIdx + 1);
  if (!/^[0-9a-f]{48}$/i.test(nonce) || !/^[0-9a-f]{64}$/i.test(mac)) {
    return false;
  }
  const expectedMac = createHmac('sha256', jwtSecret).update(`${sid}:${nonce}`).digest();
  const actualMac = Buffer.from(mac, 'hex');
  if (actualMac.length !== expectedMac.length) {
    return false;
  }
  return timingSafeEqual(actualMac, expectedMac);
}

export function recordRotatedSessionHashEntry(
  rotatedSessionHashesBySid: Map<string, Set<string>>,
  sid: string,
  tokenHash: string,
): void {
  let hashes = rotatedSessionHashesBySid.get(sid);
  if (!hashes) {
    if (rotatedSessionHashesBySid.size >= 10000) {
      const oldestKey = rotatedSessionHashesBySid.keys().next().value;
      if (oldestKey !== undefined) {
        rotatedSessionHashesBySid.delete(oldestKey);
      }
    }
    hashes = new Set<string>();
    rotatedSessionHashesBySid.set(sid, hashes);
  }
  hashes.add(tokenHash);
  if (hashes.size > 64) {
    const oldestHash = hashes.values().next().value;
    if (oldestHash !== undefined) {
      hashes.delete(oldestHash);
    }
  }
}

export interface CookieConfigContext {
  cookiePrefix: string;
  cookieDomain: string;
  jwtSecret: string;
  isCookieSecure: boolean;
}

export function setAuthSessionCookies(
  ctx: CookieConfigContext,
  jwtService: JwtService,
  res: Response,
  user: { id: string; email: string; role: Role; organization_id: string },
  student: { id: string; age_segment: AgeSegment } | null,
  session: { id: string; expires_at: Date },
  secret: string,
): void {
  const domainOption =
    ctx.cookieDomain && ctx.cookieDomain.trim() !== '' ? { domain: ctx.cookieDomain } : {};

  const accessToken = jwtService.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      org: user.organization_id,
      sid: session.id,
      student_id: student?.id,
      age_segment: student?.age_segment,
      typ: 'access',
    },
    { secret: ctx.jwtSecret, expiresIn: '15m' },
  );

  res.cookie(`${ctx.cookiePrefix}access_token`, accessToken, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 15 * 60 * 1000,
    ...domainOption,
  });

  const remainingRefreshMs = Math.max(0, session.expires_at.getTime() - Date.now());
  res.cookie(`${ctx.cookiePrefix}refresh_token`, `${session.id}.${secret}`, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: remainingRefreshMs,
    ...domainOption,
  });

  // guardrails-ignore G-B11: session_hint es indicador no sensible para cliente JavaScript (QA-02, P0-02)
  res.cookie(`${ctx.cookiePrefix}session_hint`, '1', {
    httpOnly: false,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: remainingRefreshMs,
    ...domainOption,
  });
}

export function reissueAuthAccessTokenCookie(
  ctx: CookieConfigContext,
  jwtService: JwtService,
  res: Response,
  user: { id: string; email: string; role: Role; organization_id: string },
  student: { id: string; age_segment: AgeSegment },
  sessionId: string,
): void {
  const domainOption =
    ctx.cookieDomain && ctx.cookieDomain.trim() !== '' ? { domain: ctx.cookieDomain } : {};

  const accessToken = jwtService.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      org: user.organization_id,
      sid: sessionId,
      student_id: student.id,
      age_segment: student.age_segment,
      typ: 'access',
    },
    { secret: ctx.jwtSecret, expiresIn: '15m' },
  );

  res.cookie(`${ctx.cookiePrefix}access_token`, accessToken, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/',
    maxAge: 15 * 60 * 1000,
    ...domainOption,
  });
}

export function clearAuthSessionCookies(ctx: CookieConfigContext, res: Response): void {
  const domainOption =
    ctx.cookieDomain && ctx.cookieDomain.trim() !== '' ? { domain: ctx.cookieDomain } : {};

  res.clearCookie(`${ctx.cookiePrefix}access_token`, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/',
    ...domainOption,
  });

  res.clearCookie(`${ctx.cookiePrefix}refresh_token`, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth/refresh',
    ...domainOption,
  });

  res.clearCookie(`${ctx.cookiePrefix}refresh_token`, {
    httpOnly: true,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/api/v1/auth',
    ...domainOption,
  });

  res.clearCookie(`${ctx.cookiePrefix}session_hint`, {
    httpOnly: false,
    secure: ctx.isCookieSecure,
    sameSite: 'lax',
    path: '/',
    ...domainOption,
  });
}
