'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import {
  WeeklySummaryUnsubscribeResponseSchema,
  type WeeklySummaryUnsubscribeResponse,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { AuthAlert, AuthHeading, AuthPage } from '../auth-page';
import styles from './baja-resumen.module.css';

const INVALID_TOKEN_MESSAGE =
  'Este enlace de baja no es válido o ya venció. Si aún recibes correos, pídele a la profesora que desactive el resumen desde la plataforma.';

export function BajaResumenClient() {
  const searchParams = useSearchParams();
  const rawToken = searchParams.get('token')?.trim() ?? '';
  const hasToken = rawToken.length > 0;
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<'invalid' | 'network' | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const unsubscribeMutation = useMutation({
    mutationFn: (token: string) =>
      apiFetch<WeeklySummaryUnsubscribeResponse>('/api/v1/public/weekly-summaries/unsubscribe', {
        method: 'POST',
        body: JSON.stringify({ token }),
        schema: WeeklySummaryUnsubscribeResponseSchema,
      }),
    onSuccess: (res) => {
      setErrorKind(null);
      setErrorText(null);
      setStatusMessage(
        res.message ||
          'Listo. Si este correo estaba suscrito, ya no recibirás resúmenes semanales de Upward English.',
      );
    },
    onError: (err: unknown) => {
      setStatusMessage(null);
      if (err instanceof ApiError && err.code === 'UNSUBSCRIBE_TOKEN_INVALID') {
        setErrorKind('invalid');
        setErrorText(INVALID_TOKEN_MESSAGE);
      } else {
        setErrorKind('network');
        setErrorText(
          'No pudimos procesar tu solicitud en este momento. Verifica tu conexión e intenta de nuevo.',
        );
      }
    },
  });

  const handleConfirm = () => {
    if (!hasToken || unsubscribeMutation.isPending) return;
    setErrorKind(null);
    setErrorText(null);
    unsubscribeMutation.mutate(rawToken);
  };

  if (statusMessage) {
    return (
      <AuthPage variant="success">
        <div className={styles.container} data-testid="public-unsubscribe-card">
          <AuthHeading
            title="Listo, ya no recibirás resúmenes semanales"
            description="Tu solicitud fue procesada correctamente."
          />
          <div
            role="status"
            aria-live="polite"
            className={styles.successBox}
            data-testid="public-unsubscribe-success"
          >
            <CircleCheck size={22} aria-hidden="true" />
            <p>{statusMessage}</p>
          </div>
          <Link href="/" className={styles.secondaryLink}>
            Volver a Upward English
          </Link>
        </div>
      </AuthPage>
    );
  }

  return (
    <AuthPage variant="login">
      <div className={styles.container} data-testid="public-unsubscribe-card">
        <AuthHeading
          title="Cancelar resúmenes semanales"
          description="Si confirmas, dejarás de recibir el resumen semanal por correo de Upward English. La cuenta y las actividades del estudiante seguirán funcionando normalmente."
        />

        {!hasToken ? (
          <div data-testid="public-unsubscribe-error">
            <AuthAlert message={INVALID_TOKEN_MESSAGE} />
          </div>
        ) : (
          <>
            {errorText && (
              <div data-testid="public-unsubscribe-error">
                <AuthAlert message={errorText} />
              </div>
            )}

            <div className={styles.actions}>
              {errorKind === 'network' ? (
                <button
                  type="button"
                  data-testid="public-unsubscribe-retry"
                  className={styles.primaryButton}
                  disabled={unsubscribeMutation.isPending}
                  onClick={handleConfirm}
                >
                  {unsubscribeMutation.isPending ? 'Procesando solicitud…' : 'Intentar de nuevo'}
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="public-unsubscribe-confirm"
                  className={styles.primaryButton}
                  disabled={unsubscribeMutation.isPending || errorKind === 'invalid'}
                  onClick={handleConfirm}
                >
                  {unsubscribeMutation.isPending ? 'Procesando solicitud…' : 'Confirmar baja'}
                </button>
              )}
            </div>
          </>
        )}

        <Link href="/" className={styles.secondaryLink}>
          Volver a Upward English
        </Link>
      </div>
    </AuthPage>
  );
}
