import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StatsController } from '../src/stats/stats.controller';
import { StatsService } from '../src/stats/stats.service';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { Reflector } from '@nestjs/core';
import { Role } from '@upward-english/shared';
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AuthenticatedUser } from '../src/common/decorators/current-user.decorator';

import { RateLimiterService } from '../src/common/rate-limiting/rate-limiter.service';
import type { Response } from 'express';

describe('SPEC-08: StatsController & RBAC Security (ENG-101, ENG-102)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const teacherUser: AuthenticatedUser = {
    id: 'u-1',
    sessionId: 'sess-1',
    organizationId: orgId,
    email: 'profesora@upwardenglish.app',
    role: Role.teacher,
  };
  const studentUser: AuthenticatedUser = {
    id: 'u-2',
    sessionId: 'sess-2',
    organizationId: orgId,
    email: 'estudiante@upwardenglish.app',
    role: Role.student,
    studentId: 'st-1',
  };

  let controller: StatsController;
  let mockStatsService: any;
  let rolesGuard: RolesGuard;
  let reflector: Reflector;

  beforeEach(() => {
    mockStatsService = {
      getOverview: vi.fn().mockResolvedValue({ period: {}, organizationSummary: {} }),
      getGroupStats: vi.fn().mockResolvedValue({ group: {}, students: [] }),
      getGroupGradebook: vi.fn().mockResolvedValue({ group: {}, assignments: [], students: [] }),
      exportGroupGradebookCsv: vi.fn().mockResolvedValue({
        filename: 'calificaciones-grupo-2026-12-25.csv',
        content: '\uFEFFAlumno\r\n',
        format: 'excel_es',
      }),
      getLeaderboard: vi.fn().mockResolvedValue({ entries: [] }),
      getGamesLeaderboard: vi.fn().mockResolvedValue({ period: {}, topGames: [], entries: [] }),
      getStudentStats: vi.fn().mockResolvedValue({ student: {}, performance: {}, consistency: {} }),
    };

    controller = new StatsController(mockStatsService as unknown as StatsService);
    reflector = new Reflector();
    rolesGuard = new RolesGuard(reflector);
  });

  const createMockContext = (user: any, handler: any): ExecutionContext => {
    return {
      getHandler: () => handler,
      getClass: () => StatsController,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    } as unknown as ExecutionContext;
  };

  describe('RF-8: Restricción de acceso docente (403 para student)', () => {
    it('estudiante recibe 403 Forbidden al intentar acceder al leaderboard privado', () => {
      const context = createMockContext(studentUser, controller.getLeaderboard);
      expect(() => rolesGuard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('estudiante recibe 403 Forbidden al intentar acceder a la vista general', () => {
      const context = createMockContext(studentUser, controller.getOverview);
      expect(() => rolesGuard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('RF-12 (ENG-162): estudiante recibe 403 Forbidden al intentar acceder a games-leaderboard', () => {
      const context = createMockContext(studentUser, controller.getGamesLeaderboard);
      expect(() => rolesGuard.canActivate(context)).toThrow(ForbiddenException);
    });

    it('SPEC-17 RF-6: estudiante recibe 403 Forbidden al intentar acceder a gradebook y gradebook/export', () => {
      const gradebookCtx = createMockContext(studentUser, controller.getGroupGradebook);
      expect(() => rolesGuard.canActivate(gradebookCtx)).toThrow(ForbiddenException);
      const exportCtx = createMockContext(studentUser, controller.exportGroupGradebook);
      expect(() => rolesGuard.canActivate(exportCtx)).toThrow(ForbiddenException);
    });

    it('profesora tiene acceso permitido a todos los endpoints de estadísticas', () => {
      const context = createMockContext(teacherUser, controller.getLeaderboard);
      expect(rolesGuard.canActivate(context)).toBe(true);
      const gamesContext = createMockContext(teacherUser, controller.getGamesLeaderboard);
      expect(rolesGuard.canActivate(gamesContext)).toBe(true);
    });
  });

  describe('Delegación de endpoints en StatsService', () => {
    it('getOverview invoca statsService.getOverview con organizationId', async () => {
      await controller.getOverview(teacherUser, { from: '2026-10-01' });
      expect(mockStatsService.getOverview).toHaveBeenCalledWith(orgId, { from: '2026-10-01' });
    });

    it('getGroupStats invoca statsService.getGroupStats con organizationId y groupId', async () => {
      const groupId = '22222222-2222-4222-8222-222222222222';
      await controller.getGroupStats(teacherUser, groupId, { trendMode: '7d' });
      expect(mockStatsService.getGroupStats).toHaveBeenCalledWith(orgId, groupId, {
        trendMode: '7d',
      });
    });

    it('getLeaderboard invoca statsService.getLeaderboard con organizationId y filtros', async () => {
      await controller.getLeaderboard(teacherUser, { level: 'A1' as any });
      expect(mockStatsService.getLeaderboard).toHaveBeenCalledWith(orgId, { level: 'A1' });
    });

    it('RF-12 (ENG-162): getGamesLeaderboard invoca statsService.getGamesLeaderboard con organizationId y filtros', async () => {
      await controller.getGamesLeaderboard(teacherUser, { level: 'A1' as any });
      expect(mockStatsService.getGamesLeaderboard).toHaveBeenCalledWith(orgId, { level: 'A1' });
    });

    it('getStudentStats invoca statsService.getStudentStats con organizationId y studentId', async () => {
      const studentId = '33333333-3333-4333-8333-333333333333';
      await controller.getStudentStats(teacherUser, studentId, {});
      expect(mockStatsService.getStudentStats).toHaveBeenCalledWith(orgId, studentId, {});
    });

    it('SPEC-17 RF-2/RF-5: delega getGroupGradebook y exportGroupGradebook con headers no-store y rate limit 20/min', async () => {
      const groupId = '22222222-2222-4222-8222-222222222222';
      await controller.getGroupGradebook(teacherUser, groupId, { includeFormerMembers: true });
      expect(mockStatsService.getGroupGradebook).toHaveBeenCalledWith(orgId, groupId, {
        includeFormerMembers: true,
      });

      const rateLimiter = new RateLimiterService();
      const limitedController = new StatsController(
        mockStatsService as unknown as StatsService,
        rateLimiter,
      );
      const setHeader = vi.fn();
      const res = { setHeader } as unknown as Response;
      try {
        const csv = await limitedController.exportGroupGradebook(
          teacherUser,
          groupId,
          { format: 'excel_es' },
          res,
        );
        expect(csv).toBe('\uFEFFAlumno\r\n');
        expect(setHeader).toHaveBeenCalledWith('Content-Type', 'text/csv; charset=utf-8');
        expect(setHeader).toHaveBeenCalledWith(
          'Content-Disposition',
          'attachment; filename="calificaciones-grupo-2026-12-25.csv"',
        );
        expect(setHeader).toHaveBeenCalledWith(
          'Cache-Control',
          'no-store, no-cache, must-revalidate',
        );

        for (let i = 1; i < 20; i++) {
          await limitedController.exportGroupGradebook(teacherUser, groupId, {}, res);
        }
        await expect(
          limitedController.exportGroupGradebook(teacherUser, groupId, {}, res),
        ).rejects.toMatchObject({ status: 429 });
      } finally {
        rateLimiter.onModuleDestroy();
      }
    });
  });
});
