import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { ApiError } from '../src/lib/api';
import { ErrorState, getErrorMessage } from '../src/components/error-state';
import { formatGamesQueryError } from '../src/app/(student)/juegos/juegos-client';

describe('RF-2: boundary y ErrorState muestran fallback seguro en tres variantes', () => {
  it('displays correct messages for network/server errors across variants', () => {
    expect(getErrorMessage(500, 'kids')).toBe('No pudimos conectar. Vamos a intentarlo otra vez');
    expect(getErrorMessage(503, 'kids')).toBe('No pudimos conectar. Vamos a intentarlo otra vez');
    expect(getErrorMessage(500, 'teens')).toBe('No pudimos conectar. Intenta de nuevo');
    expect(getErrorMessage(500, 'teacher')).toBe('No pudimos conectar. Intenta de nuevo');
  });

  it('displays correct messages for unauthorized/forbidden', () => {
    expect(getErrorMessage(401, 'kids')).toBe('No tienes acceso a esta sección');
    expect(getErrorMessage(403, 'teens')).toBe('No tienes acceso a esta sección');
    expect(getErrorMessage('FORBIDDEN', 'teacher')).toBe('No tienes acceso a esta sección');
  });

  it('displays correct messages for not found 404', () => {
    expect(getErrorMessage(404, 'kids')).toBe('No encontramos lo que buscas');
    expect(getErrorMessage(404, 'teens')).toBe('No encontramos este recurso');
    expect(getErrorMessage('NOT_FOUND', 'teacher')).toBe('No encontramos este recurso');
  });

  it('displays correct messages for ATTEMPT_ALREADY_EXISTS', () => {
    expect(getErrorMessage('ATTEMPT_ALREADY_EXISTS', 'kids')).toBe(
      'Ya hiciste esta actividad. Habla con tu maestra',
    );
    expect(getErrorMessage('ATTEMPT_ALREADY_EXISTS', 'teens')).toBe(
      'Ya tienes un intento. Consulta con tu maestra si puedes repetirlo',
    );
  });

  it('displays correct messages for upload failed', () => {
    expect(getErrorMessage('UPLOAD_FAILED', 'kids')).toBe(
      'Tu audio no se pudo enviar. Intenta otra vez',
    );
    expect(getErrorMessage('UPLOAD_FAILED', 'teens')).toBe(
      'No se pudo subir el audio. Intenta de nuevo',
    );
  });

  it('displays exact canonical text for ATTEMPT_CLOSED', () => {
    const closedExpected =
      'No fue posible tomar tu intento porque la actividad ya cerró. Comunícate con tu maestra para ver si hay opción de volver a habilitarla.';
    expect(getErrorMessage('ATTEMPT_CLOSED', 'kids')).toBe(closedExpected);
    expect(getErrorMessage('ATTEMPT_CLOSED', 'teens')).toBe(closedExpected);
  });

  it('falls back to generic error message for unknown codes without technical leak', () => {
    expect(getErrorMessage('SOME_RANDOM_CODE_123', 'kids')).toBe(
      'Algo no salió bien. Intenta otra vez',
    );
    expect(getErrorMessage('SOME_RANDOM_CODE_123', 'teens')).toBe(
      'Ocurrió un problema. Intenta de nuevo',
    );
  });

  it('S05-06: ErrorState rinde h2 por defecto y h1 cuando headingLevel="h1" en Kids y Teens', () => {
    for (const variant of ['kids', 'teens'] as const) {
      const defaultHtml = renderToStaticMarkup(
        React.createElement(ErrorState, { variant, message: 'Fallo temporal' }),
      );
      expect(defaultHtml).toContain('<h2');
      expect(defaultHtml).not.toContain('<h1');

      const h1Html = renderToStaticMarkup(
        React.createElement(ErrorState, {
          variant,
          headingLevel: 'h1',
          message: 'Fallo temporal',
        }),
      );
      expect(h1Html).toContain('<h1');
      expect(h1Html).not.toContain('<h2');
    }
  });

  it('S05-06: formatGamesQueryError traduce errores técnicos crudos y conserva mensajes localizados', () => {
    expect(formatGamesQueryError(null, true)).toBeNull();
    expect(
      formatGamesQueryError(new ApiError(503, 'ERROR', 'Error 503: Service Unavailable'), true),
    ).toBe('No pudimos cargar los microjuegos. Revisa tu conexión e inténtalo de nuevo.');
    expect(
      formatGamesQueryError(new TypeError('Failed to fetch'), false),
    ).toBe('No pudimos cargar el catálogo de microjuegos. Revisa tu conexión e inténtalo de nuevo.');
    expect(
      formatGamesQueryError(new ApiError(503, 'SERVER_ERROR', 'No se pudo cargar el catálogo.'), true),
    ).toBe('No se pudo cargar el catálogo.');
  });
});
