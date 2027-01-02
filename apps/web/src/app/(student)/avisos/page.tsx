import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { AvisosClient } from './avisos-client';
import { KidsAvisosLoading } from './kids-avisos';

export const metadata: Metadata = {
  title: 'Avisos',
  description: 'Avisos, enlaces y material de apoyo de tus clases.',
};

export default function AvisosPage() {
  return (
    <Suspense fallback={<KidsAvisosLoading />}>
      <AvisosClient />
    </Suspense>
  );
}
