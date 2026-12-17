import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { validateEnvironment, AppEnv } from '../src/config/env.validation';

describe('RF-3: arranque rechaza variables inválidas sin revelar secretos', () => {
  const baseValidLocalConfig = {
    APP_ENV: 'local',
    PORT: '3001',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/upward_english_dev?schema=public',
    R2_ACCOUNT_ID: 'fake_r2_account_id',
    R2_ACCESS_KEY_ID: 'fake_r2_access_key',
    R2_SECRET_ACCESS_KEY: 'fake_r2_secret_key',
    R2_BUCKET_NAME: 'upward-english-dev',
    WEB_BASE_URL: 'http://localhost:3000',
    MAIL_FROM: 'Upward English <notificaciones@upwardenglish.app>',
  };

  it('validates a correct local configuration without requiring RESEND_API_KEY', () => {
    const env = validateEnvironment(baseValidLocalConfig);
    expect(env.APP_ENV).toBe(AppEnv.local);
    expect(env.PORT).toBe(3001);
    expect(env.COOKIE_PREFIX).toBe('upward_english_');
  });

  it('requires RESEND_API_KEY, COOKIE_DOMAIN, and secure JWT_SECRET in staging or production (SEC-01, RF-02)', () => {
    const stagingConfigWithoutCookieDomain = {
      ...baseValidLocalConfig,
      APP_ENV: 'staging',
      RESEND_API_KEY: 're_test_key_placeholder',
      JWT_SECRET: 'a-secure-production-jwt-secret-min-32-chars!',
    };

    expect(() => validateEnvironment(stagingConfigWithoutCookieDomain)).toThrowError(
      /Configuración de entorno inválida para staging\. Variables faltantes o inseguras:.*COOKIE_DOMAIN/,
    );

    const stagingConfig = {
      ...baseValidLocalConfig,
      APP_ENV: 'staging',
      COOKIE_DOMAIN: '.upwardenglish.app',
    };

    expect(() => validateEnvironment(stagingConfig)).toThrowError(
      /Configuración de entorno inválida para staging\. Variables faltantes o inseguras:.*(RESEND_API_KEY|JWT_SECRET)/,
    );

    const validStagingConfig = {
      ...stagingConfig,
      RESEND_API_KEY: 're_test_key_placeholder',
      JWT_SECRET: 'a-secure-production-jwt-secret-min-32-chars!',
    };
    const env = validateEnvironment(validStagingConfig);
    expect(env.APP_ENV).toBe(AppEnv.staging);
    expect(env.COOKIE_DOMAIN).toBe('.upwardenglish.app');
    expect(env.JWT_SECRET).toBe('a-secure-production-jwt-secret-min-32-chars!');
  });

  it('rejects missing mandatory variables and reports ONLY variable names, never values', () => {
    const invalidConfig = {
      APP_ENV: 'local',
      // Missing DATABASE_URL, R2_*
      R2_ACCESS_KEY_ID: 'sensitive_secret_val',
      WEB_BASE_URL: 'not-a-valid-url',
    };

    let caughtError: Error | null = null;
    try {
      validateEnvironment(invalidConfig);
    } catch (err) {
      caughtError = err as Error;
    }

    expect(caughtError).not.toBeNull();
    const msg = caughtError?.message ?? '';
    expect(msg).toContain('DATABASE_URL');
    expect(msg).toContain('WEB_BASE_URL');
    // Security check: sensitive_secret_val must NEVER be included in the error message
    expect(msg).not.toContain('sensitive_secret_val');
  });

  it('validates port range between 1 and 65535', () => {
    expect(() =>
      validateEnvironment({
        ...baseValidLocalConfig,
        PORT: '999999',
      }),
    ).toThrowError(/PORT/);

    expect(() =>
      validateEnvironment({
        ...baseValidLocalConfig,
        PORT: '-1',
      }),
    ).toThrowError(/PORT/);
  });

  it('RT-10: docker-compose.yml publishes admin/dev ports strictly on 127.0.0.1 loopback', () => {
    const composePath = path.resolve(process.cwd(), '../../docker-compose.yml');
    const compose = fs.readFileSync(composePath, 'utf8');
    const portMappings = [...compose.matchAll(/^\s*-\s*"([^"]+)"/gm)].map((m) => m[1] ?? '');

    expect(portMappings).toEqual([
      '127.0.0.1:5433:5432',
      '127.0.0.1:9000:9000',
      '127.0.0.1:9001:9001',
      '127.0.0.1:1025:1025',
      '127.0.0.1:8025:8025',
    ]);
  });

  it('SUPPLY-01: docker-compose.yml fija imágenes de servicios con digest @sha256 inmutable (sin :latest)', () => {
    const composePath = path.resolve(process.cwd(), '../../docker-compose.yml');
    const compose = fs.readFileSync(composePath, 'utf8');
    expect(compose).toContain('pgsty/minio@sha256:');
    expect(compose).toContain('pgsty/mc@sha256:');
    expect(compose).toContain('axllent/mailpit@sha256:');
    expect(compose).not.toMatch(/image:\s+\S+:latest\b/);
  });

  it('SEED-01: seedMinimal exige PILOT_TEACHER_PASSWORD explícita fuera del entorno local', async () => {
    const { seedMinimal } = await import('../prisma/seeds/seed');
    const prevEnv = process.env.APP_ENV;
    const prevPass = process.env.PILOT_TEACHER_PASSWORD;
    try {
      process.env.APP_ENV = 'staging';
      delete process.env.PILOT_TEACHER_PASSWORD;
      await expect(seedMinimal()).rejects.toThrow(/PILOT_TEACHER_PASSWORD/);

      process.env.PILOT_TEACHER_PASSWORD = 'short';
      await expect(seedMinimal()).rejects.toThrow(/PILOT_TEACHER_PASSWORD/);
    } finally {
      if (prevEnv === undefined) delete process.env.APP_ENV;
      else process.env.APP_ENV = prevEnv;
      if (prevPass === undefined) delete process.env.PILOT_TEACHER_PASSWORD;
      else process.env.PILOT_TEACHER_PASSWORD = prevPass;
    }
  });

  it('SPEC-13 RF-8: validateEnvironment admite Google OAuth ausente o completo y rechaza configuración parcial o URL inválida sin exponer secretos', () => {
    const disabled = validateEnvironment(baseValidLocalConfig);
    expect(disabled.GOOGLE_CLIENT_ID).toBe('');
    expect(disabled.GOOGLE_CLIENT_SECRET).toBe('');
    expect(disabled.GOOGLE_CALLBACK_URL).toBe('');

    const enabled = validateEnvironment({
      ...baseValidLocalConfig,
      GOOGLE_CLIENT_ID: 'client-id-123',
      GOOGLE_CLIENT_SECRET: 'client-secret-xyz',
      GOOGLE_CALLBACK_URL: 'http://localhost:3001/api/v1/auth/google/callback',
    });
    expect(enabled.GOOGLE_CLIENT_ID).toBe('client-id-123');
    expect(enabled.GOOGLE_CALLBACK_URL).toBe('http://localhost:3001/api/v1/auth/google/callback');

    expect(() =>
      validateEnvironment({
        ...baseValidLocalConfig,
        GOOGLE_CLIENT_ID: 'secret-client-id-value',
      }),
    ).toThrowError(/GOOGLE_CLIENT_SECRET.*GOOGLE_CALLBACK_URL/);

    let partialErr: Error | null = null;
    try {
      validateEnvironment({
        ...baseValidLocalConfig,
        GOOGLE_CLIENT_SECRET: 'super-secret-do-not-leak',
      });
    } catch (err) {
      partialErr = err as Error;
    }
    expect(partialErr).not.toBeNull();
    expect(partialErr?.message).toContain('GOOGLE_CLIENT_ID');
    expect(partialErr?.message).toContain('GOOGLE_CALLBACK_URL');
    expect(partialErr?.message).not.toContain('super-secret-do-not-leak');

    let badUrlErr: Error | null = null;
    try {
      validateEnvironment({
        ...baseValidLocalConfig,
        GOOGLE_CLIENT_ID: 'id',
        GOOGLE_CLIENT_SECRET: 'sec',
        GOOGLE_CALLBACK_URL: 'ftp://invalid-scheme-secret-url/cb',
      });
    } catch (err) {
      badUrlErr = err as Error;
    }
    expect(badUrlErr).not.toBeNull();
    expect(badUrlErr?.message).toContain('GOOGLE_CALLBACK_URL');
    expect(badUrlErr?.message).not.toContain('invalid-scheme-secret-url');

    // En staging/production exige https: para GOOGLE_CALLBACK_URL
    expect(() =>
      validateEnvironment({
        ...baseValidLocalConfig,
        APP_ENV: 'staging',
        RESEND_API_KEY: 're_test_key_placeholder',
        COOKIE_DOMAIN: '.upwardenglish.app',
        JWT_SECRET: 'a-secure-production-jwt-secret-min-32-chars!',
        GOOGLE_CLIENT_ID: 'id',
        GOOGLE_CLIENT_SECRET: 'sec',
        GOOGLE_CALLBACK_URL: 'http://api-staging.upwardenglish.app/api/v1/auth/google/callback',
      }),
    ).toThrowError(/GOOGLE_CALLBACK_URL/);
  });

  it('SPEC-13 RF-8: .env.example es válido para validateEnvironment al copiarse tal cual a .env', () => {
    const envExamplePath = path.resolve(process.cwd(), '../../.env.example');
    const raw = fs.readFileSync(envExamplePath, 'utf8');
    const parsed: Record<string, string> = {};
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      parsed[key] = val;
    }

    const validated = validateEnvironment(parsed);
    expect(validated.APP_ENV).toBe(AppEnv.local);
    expect(validated.GOOGLE_CLIENT_ID).toBe('');
    expect(validated.GOOGLE_CLIENT_SECRET).toBe('');
    expect(validated.GOOGLE_CALLBACK_URL).toBe('');
  });
});
