import { describe, it, expect, vi } from 'vitest';
import { HealthController } from '../src/health/health.controller';
import { HttpException, HttpStatus } from '@nestjs/common';
import { PrismaService } from '../src/prisma/prisma.service';
import { isSwaggerDocsEnabled } from '../src/common/utils/identity.utils';

describe('RF-4: health verifica Postgres y docs genera OpenAPI', () => {
  it('returns { status: "ok" } when database connectivity probe succeeds', async () => {
    const mockPrisma = {
      $queryRaw: vi.fn().mockResolvedValue([{ 1: 1 }]),
    } as unknown as PrismaService;

    const controller = new HealthController(mockPrisma);
    const result = await controller.check();
    expect(result).toEqual({ status: 'ok' });
  });

  it('throws 503 with HEALTH_UNAVAILABLE code when database connectivity fails', async () => {
    const mockPrisma = {
      $queryRaw: vi.fn().mockRejectedValue(new Error('Connection refused')),
    } as unknown as PrismaService;

    const controller = new HealthController(mockPrisma);

    await expect(controller.check()).rejects.toThrow(HttpException);

    try {
      await controller.check();
    } catch (err) {
      const httpErr = err as HttpException;
      expect(httpErr.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(httpErr.getResponse()).toEqual({
        statusCode: 503,
        code: 'HEALTH_UNAVAILABLE',
        message: 'Servicio no disponible temporalmente',
      });
    }
  });

  it('B1-10: limpia el temporizador de 5s en finally tanto en éxito como en error sin dejar timers colgantes', async () => {
    vi.useFakeTimers();
    try {
      const clearTimeoutSpy = vi.spyOn(globalThis, 'clearTimeout');
      const okPrisma = {
        $queryRaw: vi.fn().mockResolvedValue([{ 1: 1 }]),
      } as unknown as PrismaService;

      const okController = new HealthController(okPrisma);
      await expect(okController.check()).resolves.toEqual({ status: 'ok' });
      expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);

      const failPrisma = {
        $queryRaw: vi.fn().mockRejectedValue(new Error('DB down')),
      } as unknown as PrismaService;
      const failController = new HealthController(failPrisma);
      await expect(failController.check()).rejects.toThrow(HttpException);
      expect(clearTimeoutSpy).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(0);

      clearTimeoutSpy.mockRestore();
    } finally {
      vi.useRealTimers();
    }
  });

  it('deshabilita Swagger /docs en staging (producción consolidada) y production, manteniéndolo en local', () => {
    expect(isSwaggerDocsEnabled('local')).toBe(true);
    expect(isSwaggerDocsEnabled('test')).toBe(true);
    expect(isSwaggerDocsEnabled('staging')).toBe(false);
    expect(isSwaggerDocsEnabled('production')).toBe(false);
    expect(isSwaggerDocsEnabled(' Staging ')).toBe(false);
  });
});
