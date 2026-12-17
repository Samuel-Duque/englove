export const AUTH_ERROR_MAP: Record<string, string> = {
  AUTH_INVALID_CREDENTIALS: 'El correo o la contraseña no son correctos',
  ACCOUNT_PENDING_APPROVAL: 'Tu cuenta está pendiente de aprobación por tu profesora',
  AUTH_ACCOUNT_LOCKED: 'Demasiados intentos. Intenta de nuevo en unos minutos',
  PASSWORD_POLICY: 'Usa entre 8 y 16 caracteres, sin espacios',
  EMAIL_TAKEN: 'Ese correo no está disponible',
  OTP_INVALID: 'El código no es válido o ya venció. Solicita uno nuevo',
  RATE_LIMITED: 'Has hecho varios intentos. Espera un momento y vuelve a intentar',
  AUTH_UNAUTHORIZED: 'Tu sesión terminó. Inicia sesión de nuevo',
  FORBIDDEN: 'No tienes acceso a esta sección',
  AUTH_FORBIDDEN: 'No tienes acceso a esta sección',
  STUDENT_NOT_PENDING: 'La solicitud ya no está pendiente. Actualiza la lista',
  PASSWORD_RESET_INVALID: 'El enlace no es válido o ya venció. Solicita uno nuevo',
  VALIDATION_ERROR: 'Los datos ingresados no son válidos',
  PAYLOAD_TOO_LARGE: 'El archivo o la solicitud excede el tamaño permitido',
  NOT_FOUND: 'No se encontró la información solicitada',
  INTERNAL_ERROR: 'Ocurrió un error inesperado. Intenta de nuevo más tarde',
  OAUTH_PROVIDER_DISABLED:
    'El inicio de sesión con Google no está disponible en este momento. Entra con tu correo y contraseña.',
  OAUTH_CANCELLED:
    'Cancelaste el inicio de sesión con Google. Puedes intentarlo de nuevo o entrar con tu correo y contraseña.',
  OAUTH_FAILED:
    'No pudimos completar el inicio de sesión con Google. Inténtalo de nuevo o entra con tu correo y contraseña.',
  OAUTH_EMAIL_UNVERIFIED:
    'Tu cuenta de Google no tiene el correo verificado. Entra con tu correo y contraseña.',
  OAUTH_ACCOUNT_NOT_FOUND:
    'No encontramos una cuenta habilitada con ese correo de Google. Si eres estudiante nuevo, regístrate primero con correo y contraseña.',
  OAUTH_ACCOUNT_CONFLICT:
    'Esta cuenta ya está vinculada a otro acceso de Google. Entra con tu correo y contraseña o habla con tu profesora.',
};

export const OAUTH_ERROR_ALLOWLIST: ReadonlySet<string> = new Set([
  'OAUTH_PROVIDER_DISABLED',
  'OAUTH_CANCELLED',
  'OAUTH_FAILED',
  'OAUTH_EMAIL_UNVERIFIED',
  'OAUTH_ACCOUNT_NOT_FOUND',
  'OAUTH_ACCOUNT_CONFLICT',
  'ACCOUNT_PENDING_APPROVAL',
  'AUTH_ACCOUNT_LOCKED',
  'RATE_LIMITED',
]);

export function getAuthErrorMessage(
  codeOrData?: string | { code?: string } | null,
  defaultMessage = 'Ocurrió un error. Intenta de nuevo',
): string {
  const code = typeof codeOrData === 'string' ? codeOrData : codeOrData?.code;
  if (!code) {
    return defaultMessage;
  }
  return AUTH_ERROR_MAP[code] || defaultMessage;
}

export function getOAuthErrorMessage(code: string | null | undefined): string | null {
  if (!code || code.trim() === '') {
    return null;
  }
  if (OAUTH_ERROR_ALLOWLIST.has(code)) {
    return AUTH_ERROR_MAP[code] ?? AUTH_ERROR_MAP.OAUTH_FAILED ?? null;
  }
  return AUTH_ERROR_MAP.OAUTH_FAILED ?? null;
}
