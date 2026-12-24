import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

export interface OrganizationFlags {
  games: boolean;
  extra_content: boolean;
  announcements: boolean;
}

export interface OrganizationParameters {
  passing_score: number;
  retention_days: number;
  pending_upload_ttl_days: number;
  ungraded_reminder_days: number;
}

export interface OrganizationConfiguration {
  flags: OrganizationFlags;
  config: OrganizationParameters;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

@Injectable()
export class FeatureFlagsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Retrieves tenant configuration and flags for a trusted organization.
   * Fails with ConfigurationError if organization, row or parameters are missing or invalid (RF-14).
   */
  async getConfiguration(organizationId: string): Promise<OrganizationConfiguration> {
    if (!organizationId) {
      throw new ConfigurationError('organizationId is required');
    }

    // Verify organization exists (Rule G-A06)
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new ConfigurationError(`Organization not found: ${organizationId}`);
    }

    // Query feature flags strictly for this organization (Rule G-A06)
    const flags = await this.prisma.featureFlag.findMany({
      where: { organization_id: organizationId },
    });

    const gamesRow = flags.find((f) => f.key === 'games');
    const extraContentRow = flags.find((f) => f.key === 'extra_content');
    const announcementsRow = flags.find((f) => f.key === 'announcements');

    if (!gamesRow || !extraContentRow) {
      throw new ConfigurationError(
        `Configuración incompleta para organización ${organizationId}: claves canónicas faltantes`,
      );
    }

    if (!isRecord(gamesRow.config)) {
      throw new ConfigurationError(`games.config no es un objeto válido`);
    }
    const gamesConfig = gamesRow.config;

    const passingScore = gamesConfig.passing_score;
    const retentionDays = gamesConfig.retention_days;
    const pendingUploadTtlDays = gamesConfig.pending_upload_ttl_days;
    const ungradedReminderDays = gamesConfig.ungraded_reminder_days;

    if (
      typeof passingScore !== 'number' ||
      passingScore < 0 ||
      passingScore > 5 ||
      typeof retentionDays !== 'number' ||
      retentionDays <= 0 ||
      typeof pendingUploadTtlDays !== 'number' ||
      pendingUploadTtlDays <= 0 ||
      typeof ungradedReminderDays !== 'number' ||
      ungradedReminderDays <= 0
    ) {
      throw new ConfigurationError(`Parámetros organizacionales inválidos en games.config`);
    }

    return {
      flags: {
        games: Boolean(gamesRow.enabled),
        extra_content: Boolean(extraContentRow.enabled),
        announcements: announcementsRow ? Boolean(announcementsRow.enabled) : true,
      },
      config: {
        passing_score: passingScore,
        retention_days: retentionDays,
        pending_upload_ttl_days: pendingUploadTtlDays,
        ungraded_reminder_days: ungradedReminderDays,
      },
    };
  }

  async isFeatureEnabled(
    organizationId: string,
    feature: keyof OrganizationFlags,
  ): Promise<boolean> {
    const config = await this.getConfiguration(organizationId);
    return Boolean(config.flags[feature]);
  }

  /**
   * Conmuta el feature flag extra_content para una organización (Decisiones 41, 124).
   * Preserva games.enabled y games.config intactos.
   */
  async updateExtraContentFlag(
    organizationId: string,
    enabled: boolean,
  ): Promise<OrganizationConfiguration> {
    if (!organizationId) {
      throw new ConfigurationError('organizationId is required');
    }

    // Verify organization exists (Rule G-A06)
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new ConfigurationError(`Organization not found: ${organizationId}`);
    }

    await this.prisma.featureFlag.upsert({
      where: {
        organization_id_key: {
          organization_id: organizationId,
          key: 'extra_content',
        },
      },
      update: {
        enabled,
      },
      create: {
        organization_id: organizationId,
        key: 'extra_content',
        enabled,
        config: {},
      },
    });

    return this.getConfiguration(organizationId);
  }

  /**
   * Conmuta el feature flag announcements para una organización (SPEC-16 RF-11, decisión 159).
   */
  async updateAnnouncementsFlag(
    organizationId: string,
    enabled: boolean,
  ): Promise<{ key: 'announcements'; enabled: boolean }> {
    if (!organizationId) {
      throw new ConfigurationError('organizationId is required');
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
    });

    if (!org) {
      throw new ConfigurationError(`Organization not found: ${organizationId}`);
    }

    await this.prisma.featureFlag.upsert({
      where: {
        organization_id_key: {
          organization_id: organizationId,
          key: 'announcements',
        },
      },
      update: {
        enabled,
      },
      create: {
        organization_id: organizationId,
        key: 'announcements',
        enabled,
        config: {},
      },
    });

    return { key: 'announcements', enabled };
  }
}
