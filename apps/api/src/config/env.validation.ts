import { z } from 'zod';

export enum AppEnv {
  local = 'local',
  staging = 'staging',
  production = 'production',
}

const baseEnvSchema = z.object({
  APP_ENV: z.nativeEnum(AppEnv).default(AppEnv.local),
  PORT: z
    .string()
    .default('3001')
    .transform((val) => parseInt(val, 10))
    .pipe(z.number().int().min(1).max(65535)),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  // guardrails-ignore G-A03: validacion de variable de migracion conocida para CI al arranque (SPEC-01 §5)
  MIGRATION_DATABASE_URL: z.string().optional(),
  R2_ACCOUNT_ID: z.string().min(1, 'R2_ACCOUNT_ID is required'),
  R2_ACCESS_KEY_ID: z.string().min(1, 'R2_ACCESS_KEY_ID is required'),
  R2_SECRET_ACCESS_KEY: z.string().min(1, 'R2_SECRET_ACCESS_KEY is required'),
  R2_BUCKET_NAME: z.string().min(1, 'R2_BUCKET_NAME is required'),
  R2_ENDPOINT: z.string().optional().default(''),
  COOKIE_DOMAIN: z.string().optional().default(''),
  COOKIE_PREFIX: z.string().default('upward_english_'),
  WEB_BASE_URL: z.string().url('WEB_BASE_URL must be a valid URL'),
  MAIL_FROM: z.string().min(1, 'MAIL_FROM is required'),
  SMTP_HOST: z.string().optional().default('localhost'),
  SMTP_PORT: z
    .union([z.string(), z.number()])
    .default(1025)
    .transform((val) => (typeof val === 'number' ? val : parseInt(val, 10)))
    .pipe(z.number().int().min(1).max(65535)),
  RESEND_API_KEY: z.string().optional().default(''),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters').default('upward-english-dev-jwt-secret-min-32-chars-long-local-secret!'),
  APP_MIN_VERSION: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/, 'APP_MIN_VERSION must be valid SemVer (MAJOR.MINOR.PATCH)')
    .optional(),
  APP_VERSION: z.string().optional(),
  SENTRY_DSN: z
    .string()
    .optional()
    .default('')
    .refine((val) => val.trim() === '' || /^https?:\/\/.+/.test(val.trim()), 'SENTRY_DSN must be a valid URL'),
  TRUST_PROXY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_CALLBACK_URL: z.string().optional().default(''),
  WEEKLY_SUMMARY_SECRET: z.string().optional().default(''),
  API_PUBLIC_URL: z.string().optional().default(''),
});

export type ValidatedEnv = z.infer<typeof baseEnvSchema>;

/**
 * Validates environment variables according to SPEC-01 RF-3 and §5.
 * Fails before listening if any mandatory variable is missing or invalid,
 * reporting ONLY the variable names, never their values or secrets.
 */
export function validateEnvironment(config: Record<string, unknown>): ValidatedEnv {
  const result = baseEnvSchema.safeParse(config);

  if (!result.success) {
    const invalidKeys = Array.from(new Set(result.error.issues.map((i) => i.path.join('.'))));
    const errorMessage = `Configuración de entorno inválida. Variables afectadas: ${invalidKeys.join(', ')}`;
    // Only variable names, never secret values (Rule G-C10 & G-C11)
    throw new Error(errorMessage);
  }

  const env = result.data;

  // Staging and production require RESEND_API_KEY, non-empty COOKIE_DOMAIN, and a non-dev JWT_SECRET (SEC-01, RF-02)
  if (env.APP_ENV === AppEnv.staging || env.APP_ENV === AppEnv.production) {
    const extraMissing: string[] = [];
    if (!env.COOKIE_DOMAIN || env.COOKIE_DOMAIN.trim() === '') {
      extraMissing.push('COOKIE_DOMAIN');
    }
    if (!env.RESEND_API_KEY || env.RESEND_API_KEY.trim() === '') {
      extraMissing.push('RESEND_API_KEY');
    }
    if (
      !env.JWT_SECRET ||
      env.JWT_SECRET.trim() === '' ||
      env.JWT_SECRET === 'upward-english-dev-jwt-secret-min-32-chars-long-local-secret!'
    ) {
      extraMissing.push('JWT_SECRET');
    }
    if (extraMissing.length > 0) {
      throw new Error(
        `Configuración de entorno inválida para ${env.APP_ENV}. Variables faltantes o inseguras: ${extraMissing.join(', ')}`,
      );
    }
  }

  const googleClientId = env.GOOGLE_CLIENT_ID.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET.trim();
  const googleCallbackUrl = env.GOOGLE_CALLBACK_URL.trim();
  const googleConfiguredCount = [googleClientId, googleClientSecret, googleCallbackUrl].filter(
    (v) => v.length > 0,
  ).length;

  if (googleConfiguredCount > 0 && googleConfiguredCount < 3) {
    const missingGoogleVars: string[] = [];
    if (!googleClientId) missingGoogleVars.push('GOOGLE_CLIENT_ID');
    if (!googleClientSecret) missingGoogleVars.push('GOOGLE_CLIENT_SECRET');
    if (!googleCallbackUrl) missingGoogleVars.push('GOOGLE_CALLBACK_URL');
    throw new Error(
      `Configuración de entorno inválida para Google OAuth. Variables afectadas: ${missingGoogleVars.join(', ')}`,
    );
  }

  if (googleCallbackUrl.length > 0) {
    let validCallback = false;
    try {
      const parsed = new URL(googleCallbackUrl);
      const allowedProtocol =
        env.APP_ENV === AppEnv.local
          ? parsed.protocol === 'http:' || parsed.protocol === 'https:'
          : parsed.protocol === 'https:';
      validCallback = allowedProtocol && parsed.hostname.trim().length > 0;
    } catch {
      // Invalid URL format handled below without exposing value
    }
    if (!validCallback) {
      throw new Error(
        'Configuración de entorno inválida para Google OAuth. Variables afectadas: GOOGLE_CALLBACK_URL',
      );
    }
  }

  const weeklySummarySecret = env.WEEKLY_SUMMARY_SECRET.trim();
  if (weeklySummarySecret.length > 0 && weeklySummarySecret.length < 32) {
    throw new Error(
      'Configuración de entorno inválida. Variables afectadas: WEEKLY_SUMMARY_SECRET',
    );
  }

  const apiPublicUrl = env.API_PUBLIC_URL.trim();
  if (apiPublicUrl.length > 0) {
    let validApiPublicUrl = false;
    try {
      const parsed = new URL(apiPublicUrl);
      const allowedProtocol =
        env.APP_ENV === AppEnv.local
          ? parsed.protocol === 'http:' || parsed.protocol === 'https:'
          : parsed.protocol === 'https:';
      validApiPublicUrl = allowedProtocol && parsed.hostname.trim().length > 0;
    } catch {
      // Invalid URL format handled below without exposing value
    }
    if (!validApiPublicUrl) {
      throw new Error(
        'Configuración de entorno inválida. Variables afectadas: API_PUBLIC_URL',
      );
    }
  }

  return {
    ...env,
    GOOGLE_CLIENT_ID: googleClientId,
    GOOGLE_CLIENT_SECRET: googleClientSecret,
    GOOGLE_CALLBACK_URL: googleCallbackUrl,
    WEEKLY_SUMMARY_SECRET: weeklySummarySecret,
    API_PUBLIC_URL: apiPublicUrl,
  };
}
