import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { AnunciosClient, AnunciosSkeleton } from './anuncios-client';

export const metadata: Metadata = {
  title: 'Avisos',
  description: 'Publica avisos, enlaces, imágenes y documentos PDF para tus clases.',
};

export default function AnunciosPage() {
  return (
    <Suspense fallback={<AnunciosSkeleton />}>
      <AnunciosClient />
    </Suspense>
  );
}
