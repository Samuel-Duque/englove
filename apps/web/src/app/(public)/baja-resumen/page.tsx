import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { AuthLoading } from '../auth-page';
import { BajaResumenClient } from './baja-resumen-client';

export const metadata: Metadata = {
  title: 'Cancelar resúmenes semanales',
  description: 'Cancela la recepción de resúmenes semanales por correo de Upward English.',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function BajaResumenPage() {
  return (
    <Suspense fallback={<AuthLoading message="Cargando…" />}>
      <BajaResumenClient />
    </Suspense>
  );
}
