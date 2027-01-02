import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP,
  FeatureFlagsResponseSchema,
  MAX_GUARDIAN_SUMMARY_DAILY_CAP,
  MIN_GUARDIAN_SUMMARY_DAILY_CAP,
  StudentViewSchema,
  UpdateGuardianSummariesFlagRequestSchema,
  WeeklySummaryDeliveryStatus,
  WeeklySummaryUnsubscribeRequestSchema,
  WeeklySummaryUnsubscribeResponseSchema,
} from '../index';

describe('SPEC-25 RF-1: contratos Zod de resúmenes semanales a acudientes', () => {
  it('define WeeklySummaryDeliveryStatus con sent, skipped y failed', () => {
    expect(WeeklySummaryDeliveryStatus).toEqual({
      sent: 'sent',
      skipped: 'skipped',
      failed: 'failed',
    });
  });

  it('valida límites de dailyCap entre 1 y 60 con defecto 50', () => {
    expect(DEFAULT_GUARDIAN_SUMMARY_DAILY_CAP).toBe(50);
    expect(MIN_GUARDIAN_SUMMARY_DAILY_CAP).toBe(1);
    expect(MAX_GUARDIAN_SUMMARY_DAILY_CAP).toBe(60);

    expect(
      UpdateGuardianSummariesFlagRequestSchema.safeParse({ enabled: true, dailyCap: 50 }).success,
    ).toBe(true);
    expect(UpdateGuardianSummariesFlagRequestSchema.safeParse({ enabled: false }).success).toBe(
      true,
    );
    expect(
      UpdateGuardianSummariesFlagRequestSchema.safeParse({ enabled: true, dailyCap: 0 }).success,
    ).toBe(false);
    expect(
      UpdateGuardianSummariesFlagRequestSchema.safeParse({ enabled: true, dailyCap: 61 }).success,
    ).toBe(false);
    expect(
      UpdateGuardianSummariesFlagRequestSchema.safeParse({ enabled: true, dailyCap: 25.5 }).success,
    ).toBe(false);
  });

  it('valida esquema de solicitud y respuesta de baja pública', () => {
    const validToken = 'a'.repeat(40);
    expect(WeeklySummaryUnsubscribeRequestSchema.safeParse({ token: validToken }).success).toBe(
      true,
    );
    expect(WeeklySummaryUnsubscribeRequestSchema.safeParse({ token: 'short' }).success).toBe(false);

    expect(
      WeeklySummaryUnsubscribeResponseSchema.safeParse({
        unsubscribed: true,
        message: 'Baja procesada',
      }).success,
    ).toBe(true);
    expect(
      WeeklySummaryUnsubscribeResponseSchema.safeParse({
        unsubscribed: false,
        message: 'Baja procesada',
      }).success,
    ).toBe(false);
  });

  it('extiende StudentViewSchema y FeatureFlagsResponseSchema con valores retrocompatibles', () => {
    const student = StudentViewSchema.parse({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Sofía Gómez',
      guardianEmail: 'acudiente@ejemplo.com',
      guardianSummaryEnabled: true,
      guardianSummaryUnsubscribedAt: null,
    });
    expect(student.guardianEmail).toBe('acudiente@ejemplo.com');
    expect(student.guardianSummaryEnabled).toBe(true);
    expect(student.guardianSummaryUnsubscribedAt).toBeNull();

    const flags = FeatureFlagsResponseSchema.parse({
      flags: { games: true, extra_content: false },
      config: { passing_score: 3.0 },
    });
    expect(flags.flags?.guardian_summaries).toBe(false);
    expect(flags.config?.guardian_summary_daily_cap).toBe(50);
  });
});
