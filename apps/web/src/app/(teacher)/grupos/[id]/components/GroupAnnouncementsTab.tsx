'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Pin } from 'lucide-react';
import {
  AnnouncementTargetScope,
  TeacherAnnouncementListResponseSchema,
  type TeacherAnnouncementListResponse,
} from '@upward-english/shared';
import { ErrorState } from '../../../../../components/error-state';
import { EditorialBadge } from '../../../../../components/teacher-editorial';
import { apiFetch, ApiError } from '../../../../../lib/api';
import { mapAnnouncementErrorMessage } from '../../../../../lib/announcement-attachments';
import styles from '../grupo-detail.module.css';

const bogotaDateTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function GroupAnnouncementsTab({
  groupId,
  isArchived,
  isActive,
}: {
  groupId: string;
  isArchived: boolean;
  isActive: boolean;
}) {
  const announcementsQuery = useQuery({
    queryKey: ['teacher', 'announcements', 'group-tab', groupId],
    queryFn: ({ signal }) =>
      apiFetch<TeacherAnnouncementListResponse>(
        `/api/v1/announcements?groupId=${encodeURIComponent(groupId)}`,
        {
          schema: TeacherAnnouncementListResponseSchema,
          signal,
        },
      ),
    enabled: isActive,
  });

  const announcements = announcementsQuery.data?.items ?? [];
  const isDisabled =
    announcementsQuery.error instanceof ApiError &&
    announcementsQuery.error.code === 'ANNOUNCEMENTS_DISABLED';

  return (
    <section
      id="group-panel-avisos"
      role="tabpanel"
      aria-labelledby="group-tab-avisos"
      data-testid="teacher-group-panel-avisos"
      className={styles.card}
    >
      <div className={styles.panelHeader}>
        <h2 id="group-announcements-heading" className={styles.sectionHeading}>
          Avisos del grupo ({announcementsQuery.isSuccess ? announcements.length : '…'})
        </h2>
        <div className={styles.actions}>
          {!isArchived && (
            <Link
              href={`/anuncios?new=1&groupId=${encodeURIComponent(groupId)}`}
              className={`${styles.button} ${styles.primaryButton}`}
            >
              Publicar aviso a este grupo
            </Link>
          )}
          <Link href="/anuncios" className={styles.button}>
            Ir a Avisos
          </Link>
        </div>
      </div>

      {announcementsQuery.isLoading && (
        <div className={styles.loading} role="status">
          <span className="sr-only">Cargando avisos del grupo…</span>
          <div className={styles.skeletonTable} aria-hidden="true" />
        </div>
      )}

      {announcementsQuery.isError && (
        <div className={styles.panelBody}>
          {isDisabled ? (
            <p className={styles.empty}>
              {mapAnnouncementErrorMessage('ANNOUNCEMENTS_DISABLED')}
            </p>
          ) : (
            <ErrorState
              variant="teacher"
              editorial
              message={
                announcementsQuery.error instanceof ApiError
                  ? mapAnnouncementErrorMessage(
                      announcementsQuery.error.code,
                      announcementsQuery.error.message,
                    )
                  : 'No pudimos cargar los avisos de este grupo.'
              }
              onRetry={() => void announcementsQuery.refetch()}
            />
          )}
        </div>
      )}

      {announcementsQuery.isSuccess && announcements.length === 0 && (
        <p className={styles.empty}>No hay avisos publicados para este grupo.</p>
      )}

      {announcements.length > 0 && (
        <ul className={styles.announcementList} aria-labelledby="group-announcements-heading">
          {announcements.map((item) => {
            const excerpt =
              item.body.length > 180 ? `${item.body.slice(0, 177).trimEnd()}…` : item.body;
            const createdLabel = bogotaDateTime.format(new Date(item.createdAt));
            return (
              <li key={item.id} className={styles.announcementCard}>
                <div className={styles.announcementMeta}>
                  {item.isPinned && (
                    <EditorialBadge tone="warm">
                      <Pin size={12} aria-hidden="true" /> Fijado
                    </EditorialBadge>
                  )}
                  <EditorialBadge
                    tone={item.targetScope === AnnouncementTargetScope.all ? 'ok' : 'accent'}
                  >
                    {item.targetScope === AnnouncementTargetScope.all
                      ? 'Todos los grupos'
                      : 'Dirigido'}
                  </EditorialBadge>
                  <span className={styles.announcementDate}>{createdLabel}</span>
                </div>
                <h3 className={styles.announcementTitle}>
                  {item.title || 'Aviso de clase'}
                </h3>
                <p className={styles.announcementBody}>{excerpt}</p>
                <div className={styles.announcementFooter}>
                  <span className={styles.announcementReads}>
                    Leído por {item.readCount} de {item.totalRecipientsCount}
                  </span>
                  <Link href="/anuncios" className={styles.link}>
                    Gestionar aviso <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
