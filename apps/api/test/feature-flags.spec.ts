import { describe, it, expect, vi } from 'vitest';
import {
  FeatureFlagsService,
  ConfigurationError,
} from '../src/feature-flags/feature-flags.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('RF-14: aislamiento y ConfigurationError ante organización/fila/parámetro ausentes o inválidos', () => {
  const orgId = '11111111-1111-1111-1111-111111111111';

  it('throws ConfigurationError if organizationId is empty', async () => {
    const service = new FeatureFlagsService({} as PrismaService);
    await expect(service.getConfiguration('')).rejects.toThrow(ConfigurationError);
  });

  it('throws ConfigurationError if organization is not found in database', async () => {
    const mockPrisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    } as unknown as PrismaService;

    const service = new FeatureFlagsService(mockPrisma);
    await expect(service.getConfiguration(orgId)).rejects.toThrow(ConfigurationError);
    expect(mockPrisma.organization.findUnique).toHaveBeenCalledWith({
      where: { id: orgId },
    });
  });

  it('throws ConfigurationError if canonical flag rows are missing', async () => {
    const mockPrisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
      },
      featureFlag: {
        findMany: vi.fn().mockResolvedValue([{ key: 'games', enabled: false, config: {} }]), // missing extra_content
      },
    } as unknown as PrismaService;

    const service = new FeatureFlagsService(mockPrisma);
    await expect(service.getConfiguration(orgId)).rejects.toThrow(ConfigurationError);
    expect(mockPrisma.featureFlag.findMany).toHaveBeenCalledWith({
      where: { organization_id: orgId },
    });
  });

  it('throws ConfigurationError if parameters in games.config are invalid or out of bounds', async () => {
    const mockPrisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
      },
      featureFlag: {
        findMany: vi.fn().mockResolvedValue([
          {
            key: 'games',
            enabled: false,
            config: {
              passing_score: 5.5, // Invalid (> 5.0)
              retention_days: 30,
              pending_upload_ttl_days: 7,
              ungraded_reminder_days: 3,
            },
          },
          { key: 'extra_content', enabled: false, config: {} },
        ]),
      },
    } as unknown as PrismaService;

    const service = new FeatureFlagsService(mockPrisma);
    await expect(service.getConfiguration(orgId)).rejects.toThrow(
      /Parámetros organizacionales inválidos/,
    );
  });

  it('returns canonical flags and config parameters when valid', async () => {
    const mockPrisma = {
      organization: {
        findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
      },
      featureFlag: {
        findMany: vi.fn().mockResolvedValue([
          {
            key: 'games',
            enabled: false,
            config: {
              passing_score: 3.0,
              retention_days: 30,
              pending_upload_ttl_days: 7,
              ungraded_reminder_days: 3,
            },
          },
          { key: 'extra_content', enabled: false, config: {} },
        ]),
      },
    } as unknown as PrismaService;

    const service = new FeatureFlagsService(mockPrisma);
    const result = await service.getConfiguration(orgId);

    expect(result).toEqual({
      flags: {
        games: false,
        extra_content: false,
        announcements: true,
        guardian_summaries: false,
      },
      config: {
        passing_score: 3.0,
        retention_days: 30,
        pending_upload_ttl_days: 7,
        ungraded_reminder_days: 3,
        weekly_goal_actions: 2,
        guardian_summary_daily_cap: 50,
      },
    });
  });

  describe('updateExtraContentFlag (RF-3, Decisiones 41, 124)', () => {
    it('throws ConfigurationError if organizationId is missing or organization not found', async () => {
      const mockPrisma = {
        organization: {
          findUnique: vi.fn().mockResolvedValue(null),
        },
      } as unknown as PrismaService;

      const service = new FeatureFlagsService(mockPrisma);
      await expect(service.updateExtraContentFlag('', true)).rejects.toThrow(ConfigurationError);
      await expect(service.updateExtraContentFlag(orgId, true)).rejects.toThrow(ConfigurationError);
    });

    it('upserts extra_content flag and returns updated configuration preserving games config', async () => {
      const mockPrisma = {
        organization: {
          findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
        },
        featureFlag: {
          upsert: vi.fn().mockResolvedValue({ key: 'extra_content', enabled: true, config: {} }),
          findMany: vi.fn().mockResolvedValue([
            {
              key: 'games',
              enabled: false,
              config: {
                passing_score: 3.0,
                retention_days: 30,
                pending_upload_ttl_days: 7,
                ungraded_reminder_days: 3,
              },
            },
            { key: 'extra_content', enabled: true, config: {} },
          ]),
        },
      } as unknown as PrismaService;

      const service = new FeatureFlagsService(mockPrisma);
      const result = await service.updateExtraContentFlag(orgId, true);

      expect(mockPrisma.featureFlag.upsert).toHaveBeenCalledWith({
        where: {
          organization_id_key: {
            organization_id: orgId,
            key: 'extra_content',
          },
        },
        update: { enabled: true },
        create: {
          organization_id: orgId,
          key: 'extra_content',
          enabled: true,
          config: {},
        },
      });

      expect(result.flags.extra_content).toBe(true);
      expect(result.flags.games).toBe(false);
      expect(result.config.passing_score).toBe(3.0);
    });
  });

  describe('updateAnnouncementsFlag (SPEC-16 RF-11, decisión 159)', () => {
    it('upserts announcements flag and returns { key, enabled }', async () => {
      const mockPrisma = {
        organization: {
          findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
        },
        featureFlag: {
          upsert: vi.fn().mockResolvedValue({ key: 'announcements', enabled: false, config: {} }),
        },
      } as unknown as PrismaService;

      const service = new FeatureFlagsService(mockPrisma);
      const result = await service.updateAnnouncementsFlag(orgId, false);

      expect(result).toEqual({ key: 'announcements', enabled: false });
      expect(mockPrisma.featureFlag.upsert).toHaveBeenCalledWith({
        where: {
          organization_id_key: {
            organization_id: orgId,
            key: 'announcements',
          },
        },
        update: { enabled: false },
        create: {
          organization_id: orgId,
          key: 'announcements',
          enabled: false,
          config: {},
        },
      });
    });
  });

  describe('updateWeeklyGoalActions (SPEC-21 RF-3, decisión 164)', () => {
    it('SPEC-21 RF-3: actualiza solo weekly_goal_actions preservando parámetros canónicos', async () => {
      const baseGamesConfig = {
        passing_score: 3.0,
        retention_days: 30,
        pending_upload_ttl_days: 7,
        ungraded_reminder_days: 3,
      };
      const updatedGamesConfig = {
        ...baseGamesConfig,
        weekly_goal_actions: 5,
      };
      const mockPrisma = {
        organization: {
          findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
        },
        featureFlag: {
          findFirst: vi.fn().mockResolvedValue({
            key: 'games',
            enabled: true,
            config: baseGamesConfig,
          }),
          update: vi.fn().mockResolvedValue({
            key: 'games',
            enabled: true,
            config: updatedGamesConfig,
          }),
          findMany: vi.fn().mockResolvedValue([
            {
              key: 'games',
              enabled: true,
              config: updatedGamesConfig,
            },
            { key: 'extra_content', enabled: false, config: {} },
          ]),
        },
      } as unknown as PrismaService;

      const service = new FeatureFlagsService(mockPrisma);
      const result = await service.updateWeeklyGoalActions(orgId, 5);

      expect(mockPrisma.featureFlag.update).toHaveBeenCalledWith({
        where: {
          organization_id_key: {
            organization_id: orgId,
            key: 'games',
          },
        },
        data: {
          config: updatedGamesConfig,
        },
      });
      expect(result.flags.games).toBe(true);
      expect(result.config.weekly_goal_actions).toBe(5);
      expect(result.config.passing_score).toBe(3.0);
    });

    it('SPEC-21 RF-3: rechaza valores fuera de 1..7 o no enteros', async () => {
      const service = new FeatureFlagsService({} as PrismaService);
      await expect(service.updateWeeklyGoalActions(orgId, 0)).rejects.toThrow();
      await expect(service.updateWeeklyGoalActions(orgId, 8)).rejects.toThrow();
      await expect(service.updateWeeklyGoalActions(orgId, 2.5)).rejects.toThrow();
    });
  });

  describe('updateGuardianSummariesFlag (SPEC-25 RF-6, Decisión 168)', () => {
    it('actualiza solo guardian_summaries y preserva daily_cap si no se envía', async () => {
      const mockPrisma = {
        organization: {
          findUnique: vi.fn().mockResolvedValue({ id: orgId, name: 'Pilot Org' }),
        },
        featureFlag: {
          findFirst: vi.fn().mockResolvedValue({
            key: 'guardian_summaries',
            enabled: false,
            config: { daily_cap: 40 },
          }),
          upsert: vi.fn().mockResolvedValue({
            key: 'guardian_summaries',
            enabled: true,
            config: { daily_cap: 40 },
          }),
          findMany: vi.fn().mockResolvedValue([
            {
              key: 'games',
              enabled: true,
              config: {
                passing_score: 3.0,
                retention_days: 30,
                pending_upload_ttl_days: 7,
                ungraded_reminder_days: 3,
              },
            },
            { key: 'extra_content', enabled: false, config: {} },
            { key: 'guardian_summaries', enabled: true, config: { daily_cap: 40 } },
          ]),
        },
      } as unknown as PrismaService;

      const service = new FeatureFlagsService(mockPrisma);
      const result = await service.updateGuardianSummariesFlag(orgId, true);

      expect(mockPrisma.featureFlag.upsert).toHaveBeenCalledWith({
        where: {
          organization_id_key: {
            organization_id: orgId,
            key: 'guardian_summaries',
          },
        },
        update: { enabled: true, config: { daily_cap: 40 } },
        create: {
          organization_id: orgId,
          key: 'guardian_summaries',
          enabled: true,
          config: { daily_cap: 40 },
        },
      });
      expect(result.flags.guardian_summaries).toBe(true);
      expect(result.config.guardian_summary_daily_cap).toBe(40);
      expect(result.config.passing_score).toBe(3.0);
    });

    it('rechaza dailyCap fuera de 1..60 o no entero', async () => {
      const service = new FeatureFlagsService({} as PrismaService);
      await expect(service.updateGuardianSummariesFlag(orgId, true, 0)).rejects.toThrow();
      await expect(service.updateGuardianSummariesFlag(orgId, true, 61)).rejects.toThrow();
      await expect(service.updateGuardianSummariesFlag(orgId, true, 30.5)).rejects.toThrow();
    });
  });
});
