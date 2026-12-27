import { Injectable, CanActivate, ExecutionContext, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { RateLimiterService } from './rate-limiter.service';
import { extractClientIp } from '../utils/identity.utils';

function isUserWithId(val: unknown): val is { id: string } {
  return typeof val === 'object' && val !== null && 'id' in val && typeof val.id === 'string';
}

const anonymousBudgetChecked = new WeakSet<object>();

function isClassroomSessionPath(request: Request | undefined): boolean {
  if (!request || typeof request !== 'object') {
    return false;
  }
  const rawPath = (request.path || request.url || '').split('?')[0] ?? '';
  const normalizedPath = rawPath.replace(/\/+$/, '');
  const method = (request.method || '').toUpperCase();
  if (method === 'POST' && (normalizedPath === '/api/v1/auth/refresh' || normalizedPath === '/auth/refresh')) {
    return true;
  }
  if (method === 'GET' && (normalizedPath === '/api/v1/auth/session' || normalizedPath === '/auth/session')) {
    return true;
  }
  if (
    method === 'GET' &&
    (normalizedPath === '/api/v1/auth/google' ||
      normalizedPath === '/auth/google' ||
      normalizedPath === '/api/v1/auth/google/callback' ||
      normalizedPath === '/auth/google/callback')
  ) {
    return true;
  }
  return false;
}

function isWeeklySummaryUnsubscribePath(request: Request | undefined): boolean {
  if (!request || typeof request !== 'object') {
    return false;
  }
  const rawPath = (request.path || request.url || '').split('?')[0] ?? '';
  const normalizedPath = rawPath.replace(/\/+$/, '');
  const method = (request.method || '').toUpperCase();
  return (
    method === 'POST' &&
    (normalizedPath === '/api/v1/public/weekly-summaries/unsubscribe' ||
      normalizedPath === '/public/weekly-summaries/unsubscribe')
  );
}

export function consumeAnonymousIpBudgetOnce(
  rateLimiterService: RateLimiterService | undefined,
  request: Request | undefined,
  ip: string,
): void {
  if (!rateLimiterService) {
    return;
  }
  if (request && typeof request === 'object') {
    if (anonymousBudgetChecked.has(request)) {
      return;
    }
    anonymousBudgetChecked.add(request);
  }
  // SPEC-25 RF-5 (Decisión 168): cubeta pública dedicada de 20 req/min por IP para baja en 1 clic
  if (isWeeklySummaryUnsubscribePath(request)) {
    rateLimiterService.check(`api:ip:weekly-summary-unsubscribe:${ip}`, 20, 60 * 1000);
    return;
  }
  // B1-06: en aulas escolares tras un único NAT, /auth/refresh y /auth/session usan una cubeta dedicada (120/min)
  if (isClassroomSessionPath(request)) {
    rateLimiterService.check(`api:ip:session:${ip}`, 120, 60 * 1000);
    return;
  }
  rateLimiterService.check(`api:ip:${ip}`, 30, 60 * 1000);
}

function isHealthPath(request: Request): boolean {
  const rawPath = (request.path || request.url || '').split('?')[0] ?? '';
  const normalizedPath = rawPath.replace(/\/+$/, '');
  return normalizedPath === '/health' || normalizedPath === '/api/v1/health';
}

function hasAccessCredential(request: Request, cookiePrefix: string): boolean {
  const cookieName = `${cookiePrefix}access_token`;
  const fromCookie = request.cookies?.[cookieName];
  if (typeof fromCookie === 'string' && fromCookie.trim().length > 0) {
    return true;
  }
  const authHeader = request.headers?.authorization;
  return typeof authHeader === 'string' && authHeader.startsWith('Bearer ') && authHeader.length > 7;
}

@Injectable()
export class PreAuthRateLimiterGuard implements CanActivate {
  private readonly cookiePrefix: string;

  constructor(
    private readonly rateLimiterService: RateLimiterService,
    @Optional() private readonly configService?: ConfigService,
  ) {
    this.cookiePrefix = this.configService?.get<string>('COOKIE_PREFIX', 'upward_english_') ?? 'upward_english_';
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (isHealthPath(request)) {
      return true;
    }

    const ip = extractClientIp(request);

    // Límite grueso por IP antes de OriginGuard / JwtAuthGuard / RolesGuard (RT-06)
    this.rateLimiterService.check(`api:ip:coarse:${ip}`, 600, 60 * 1000);

    // Tráfico sin credencial de acceso o baja pública en 1 clic consume presupuesto por IP (SPEC-25 RF-5)
    if (
      isWeeklySummaryUnsubscribePath(request) ||
      !hasAccessCredential(request, this.cookiePrefix)
    ) {
      consumeAnonymousIpBudgetOnce(this.rateLimiterService, request, ip);
    }

    return true;
  }
}

@Injectable()
export class RateLimiterGuard implements CanActivate {
  constructor(private readonly rateLimiterService: RateLimiterService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (isHealthPath(request)) {
      return true;
    }

    const user = 'user' in request && isUserWithId(request.user) ? request.user : undefined;
    const ip = extractClientIp(request);

    if (user?.id) {
      // Authenticated limit: 120 / min by validated user (Architecture §8.3, SPEC-02 §4)
      this.rateLimiterService.check(`api:user:${user.id}`, 120, 60 * 1000);
    } else {
      // Anonymous limit: 30 / min by IP (deduplicated if already checked in PreAuthRateLimiterGuard)
      consumeAnonymousIpBudgetOnce(this.rateLimiterService, request, ip);
    }

    return true;
  }
}
