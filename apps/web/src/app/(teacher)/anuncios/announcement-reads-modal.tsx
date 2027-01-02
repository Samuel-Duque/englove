'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AnnouncementReadsDetailResponseSchema,
  type AnnouncementReadsDetailResponse,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../components/ui/modal';
import { ErrorState } from '../../../components/error-state';
import { apiFetch } from '../../../lib/api';
import styles from './anuncios.module.css';

const bogotaDateTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

interface AnnouncementReadsModalProps {
  announcementId: string | null;
  announcementTitle: string | null;
  onClose: () => void;
}

export function AnnouncementReadsModal({
  announcementId,
  announcementTitle,
  onClose,
}: AnnouncementReadsModalProps) {
  const readsQuery = useQuery({
    queryKey: ['teacher', 'announcements', 'reads', announcementId],
    queryFn: () =>
      apiFetch<AnnouncementReadsDetailResponse>(
        `/api/v1/announcements/${announcementId}/reads`,
        { schema: AnnouncementReadsDetailResponseSchema },
      ),
    enabled: Boolean(announcementId),
  });

  const data = readsQuery.data;

  return (
    <AccessibleModal
      isOpen={Boolean(announcementId)}
      onClose={onClose}
      title={announcementTitle ? `Lecturas: ${announcementTitle}` : 'Lecturas del aviso'}
      description={
        data
          ? `Leído por ${data.readCount} de ${data.totalRecipientsCount} alumnos`
          : 'Detalle de lectura de los destinatarios actuales'
      }
      maxWidthClass="max-w-lg"
    >
      {readsQuery.isLoading ? (
        <p role="status" className={styles.metaText}>
          Cargando lecturas…
        </p>
      ) : readsQuery.isError ? (
        <ErrorState
          variant="teacher"
          editorial
          message="No se pudo cargar el detalle de lecturas."
          onRetry={() => void readsQuery.refetch()}
        />
      ) : data ? (
        <div className="grid gap-4">
          <section className={styles.readsSection} aria-labelledby="reads-done-heading">
            <h3 id="reads-done-heading" className={styles.readsHeading}>
              Ya lo leyeron ({data.readBy.length})
            </h3>
            {data.readBy.length === 0 ? (
              <p className={styles.metaText}>Aún ningún estudiante ha confirmado lectura.</p>
            ) : (
              <ul className={styles.readsList}>
                {data.readBy.map((entry) => (
                  <li key={entry.studentId} className={styles.readsItem}>
                    <span>
                      <strong>{entry.studentName}</strong>
                      {entry.groupName ? ` · ${entry.groupName}` : ''}
                    </span>
                    <time className={styles.metaText} dateTime={entry.readAt}>
                      {bogotaDateTime.format(new Date(entry.readAt))}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={styles.readsSection} aria-labelledby="reads-pending-heading">
            <h3 id="reads-pending-heading" className={styles.readsHeading}>
              Pendientes por leer ({data.unreadBy.length})
            </h3>
            {data.unreadBy.length === 0 ? (
              <p className={styles.metaText}>Todos los destinatarios ya lo leyeron.</p>
            ) : (
              <ul className={styles.readsList}>
                {data.unreadBy.map((entry) => (
                  <li key={entry.studentId} className={styles.readsItem}>
                    <span>
                      <strong>{entry.studentName}</strong>
                      {entry.groupName ? ` · ${entry.groupName}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </AccessibleModal>
  );
}
