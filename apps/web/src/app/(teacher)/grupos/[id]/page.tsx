import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { GroupDetailLoading, GrupoDetailClient } from './grupo-detail-client';
import { parseGroupDetailTab } from './group-detail-tab';

export const metadata: Metadata = {
  title: 'Detalle del Grupo',
  description: 'Aula del grupo: alumnos, tareas, sábana de calificaciones y avisos.',
};

export default async function GroupDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const unwrappedParams = await params;
  const unwrappedSearch = searchParams ? await searchParams : undefined;
  const initialTab = parseGroupDetailTab(unwrappedSearch?.tab);

  return (
    <Suspense fallback={<GroupDetailLoading />}>
      <GrupoDetailClient
        key={unwrappedParams.id}
        id={unwrappedParams.id}
        initialTab={initialTab}
      />
    </Suspense>
  );
}
