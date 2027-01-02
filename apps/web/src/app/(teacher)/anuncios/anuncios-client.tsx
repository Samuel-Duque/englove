'use client';

import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AnnouncementAttachmentKind,
  AnnouncementTargetScope,
  FeatureFlagsResponseSchema,
  GroupListResponseSchema,
  StudentListResponseSchema,
  TeacherAnnouncementListResponseSchema,
  TeacherAnnouncementViewSchema,
  UpdateAnnouncementsFlagResponseSchema,
  isValidAnnouncementLinkUrl,
  type FeatureFlagsResponse,
  type GroupListResponse,
  type StudentListResponse,
  type TeacherAnnouncementListResponse,
  type TeacherAnnouncementView,
} from '@upward-english/shared';
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError } from '../../../lib/api';
import { clearSharedFeatureFlags } from '../../../lib/feature-flags-client';
import {
  formatFileSize,
  mapAnnouncementErrorMessage,
  openAnnouncementAttachment,
} from '../../../lib/announcement-attachments';
import { ConfirmDialog } from '../../../components/ui/modal';
import { ErrorState } from '../../../components/error-state';
import { FoxExplorerIllustration } from '../../../components/fox-explorer-illustration';
import {
  AnnouncementFormModal,
  type AnnouncementFormSubmitPayload,
} from './announcement-form-modal';
import { AnnouncementReadsModal } from './announcement-reads-modal';
import styles from './anuncios.module.css';

const bogotaDateTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function AnunciosSkeleton() {
  return (
    <div className={styles.page} role="status" aria-label="Cargando avisos">
      <div className={styles.skeleton} aria-hidden="true" />
      <div className={styles.skeleton} aria-hidden="true" />
    </div>
  );
}

export function AnunciosClient() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();

  const [groupFilter, setGroupFilter] = useState<string>('');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAnnouncement, setEditingAnnouncement] =
    useState<TeacherAnnouncementView | null>(null);
  const [preselectedGroupId, setPreselectedGroupId] = useState<string | null>(null);
  const [readsTarget, setReadsTarget] = useState<TeacherAnnouncementView | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<TeacherAnnouncementView | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const flagsQuery = useQuery({
    queryKey: ['feature-flags'],
    queryFn: () =>
      apiFetch<FeatureFlagsResponse>('/api/v1/feature-flags', {
        schema: FeatureFlagsResponseSchema,
      }),
  });

  const groupsQuery = useQuery({
    queryKey: ['teacher', 'groups', 'active', 'announcements'],
    queryFn: () =>
      apiFetch<GroupListResponse>('/api/v1/groups?archived=false&limit=100', {
        schema: GroupListResponseSchema,
      }),
  });

  const studentsQuery = useQuery({
    queryKey: ['teacher', 'students', 'approved', 'announcements'],
    queryFn: () =>
      apiFetch<StudentListResponse>('/api/v1/students?limit=100', {
        schema: StudentListResponseSchema,
      }),
  });

  const queryString = new URLSearchParams({
    limit: '50',
    ...(groupFilter ? { groupId: groupFilter } : {}),
    ...(pinnedOnly ? { pinnedOnly: 'true' } : {}),
  }).toString();

  const announcementsQuery = useQuery({
    queryKey: ['teacher', 'announcements', groupFilter, pinnedOnly],
    queryFn: () =>
      apiFetch<TeacherAnnouncementListResponse>(
        `/api/v1/announcements?${queryString}`,
        { schema: TeacherAnnouncementListResponseSchema },
      ),
  });

  useEffect(() => {
    const isNew = searchParams.get('new') === '1';
    const paramGroupId = searchParams.get('groupId');
    if (isNew) {
      setEditingAnnouncement(null);
      setPreselectedGroupId(paramGroupId || null);
      setFormError(null);
      setIsFormOpen(true);
    }
  }, [searchParams]);

  const toggleVisibilityMutation = useMutation({
    mutationFn: (enabled: boolean) =>
      apiFetch('/api/v1/feature-flags/announcements', {
        method: 'PATCH',
        body: JSON.stringify({ enabled }),
        schema: UpdateAnnouncementsFlagResponseSchema,
      }),
    onSuccess: () => {
      setActionError(null);
      clearSharedFeatureFlags();
      void queryClient.invalidateQueries({ queryKey: ['feature-flags'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo actualizar la visibilidad de la sección.',
      );
    },
  });

  const createMutation = useMutation({
    mutationFn: (payload: AnnouncementFormSubmitPayload) =>
      apiFetch<TeacherAnnouncementView>('/api/v1/announcements', {
        method: 'POST',
        body: JSON.stringify(payload),
        schema: TeacherAnnouncementViewSchema,
      }),
    onSuccess: () => {
      setFormError(null);
      setActionError(null);
      setIsFormOpen(false);
      setPreselectedGroupId(null);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'announcements'] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo publicar el aviso.',
      );
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: AnnouncementFormSubmitPayload;
    }) =>
      apiFetch<TeacherAnnouncementView>(`/api/v1/announcements/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
        schema: TeacherAnnouncementViewSchema,
      }),
    onSuccess: () => {
      setFormError(null);
      setActionError(null);
      setIsFormOpen(false);
      setEditingAnnouncement(null);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'announcements'] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo guardar el aviso.',
      );
    },
  });

  const pinMutation = useMutation({
    mutationFn: ({ id, isPinned }: { id: string; isPinned: boolean }) =>
      apiFetch<TeacherAnnouncementView>(`/api/v1/announcements/${id}/pin`, {
        method: 'PATCH',
        body: JSON.stringify({ isPinned }),
        schema: TeacherAnnouncementViewSchema,
      }),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'announcements'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo actualizar el fijado del aviso.',
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/v1/announcements/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setActionError(null);
      setDeletingTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'announcements'] });
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo eliminar el aviso.',
      );
    },
  });

  const handleOpenPdf = async (
    announcementId: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment',
  ) => {
    try {
      await openAnnouncementAttachment(
        `/api/v1/announcements/${announcementId}/attachments/${attachmentId}/url`,
        disposition,
      );
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? mapAnnouncementErrorMessage(err.code, err.message)
          : 'No se pudo abrir el archivo adjunto.',
      );
    }
  };

  const announcementsEnabled = flagsQuery.data?.flags?.announcements !== false;
  const listData = announcementsQuery.data;
  const items = listData?.items ?? [];
  const pinnedCount = listData?.pinnedCount ?? 0;
  const maxPinned = listData?.maxPinned ?? 3;
  const maxAnnouncements = listData?.maxAnnouncements ?? 500;
  const total = listData?.total ?? 0;

  const hasActiveFilter = Boolean(groupFilter) || pinnedOnly;

  if (announcementsQuery.isLoading) {
    return <AnunciosSkeleton />;
  }

  return (
    <div className={styles.page}>
      {flagsQuery.data && !announcementsEnabled && (
        <div className={styles.banner}>
          <div role="status">
            <p className={styles.bannerTitle}>Sección oculta para los estudiantes.</p>
            <p className={styles.bannerText}>
              Puedes seguir preparando avisos y activar la sección cuando estés lista.
            </p>
          </div>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={toggleVisibilityMutation.isPending}
            onClick={() => toggleVisibilityMutation.mutate(true)}
          >
            Mostrar a estudiantes
          </button>
        </div>
      )}

      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Avisos</h1>
          <p className={styles.subtitle}>
            Publica recordatorios, enlaces, imágenes y documentos PDF para tus clases.
          </p>
        </div>
        <div className={styles.controls}>
          {flagsQuery.data && (
            <button
              type="button"
              className={styles.visibilityBtn}
              data-testid="teacher-announcement-visibility-toggle"
              aria-pressed={announcementsEnabled}
              disabled={toggleVisibilityMutation.isPending}
              onClick={() => toggleVisibilityMutation.mutate(!announcementsEnabled)}
            >
              {announcementsEnabled ? 'Visible para estudiantes' : 'Oculto para estudiantes'}
            </button>
          )}
          <span className={styles.capacity} role="status">
            {hasActiveFilter
              ? `${total} resultado${total === 1 ? '' : 's'} · ${pinnedCount} / ${maxPinned} fijados`
              : `${total} / ${maxAnnouncements} · ${pinnedCount} / ${maxPinned} fijados`}
          </span>
          <button
            type="button"
            className={styles.primaryBtn}
            data-testid="teacher-announcement-create-button"
            onClick={() => {
              setEditingAnnouncement(null);
              setPreselectedGroupId(null);
              setFormError(null);
              setActionError(null);
              setIsFormOpen(true);
            }}
          >
            <Plus size={18} aria-hidden="true" />
            Nuevo aviso
          </button>
        </div>
      </header>

      {actionError && (
        <p className={styles.errorBox} role="alert">
          {actionError}
        </p>
      )}

      <div className={styles.filters} role="group" aria-label="Filtrar avisos">
        <label className="sr-only" htmlFor="announcement-group-filter">
          Filtrar por grupo o alcance
        </label>
        <select
          id="announcement-group-filter"
          className={styles.filterSelect}
          value={groupFilter}
          onChange={(event) => setGroupFilter(event.target.value)}
        >
          <option value="">Todos los avisos</option>
          <option value="all">Solo dirigidos a todos</option>
          {(groupsQuery.data?.items ?? []).map((group) => (
            <option key={group.id} value={group.id}>
              Grupo: {group.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          className={styles.filterBtn}
          aria-pressed={pinnedOnly}
          onClick={() => setPinnedOnly((prev) => !prev)}
        >
          <Pin size={16} aria-hidden="true" />
          Solo fijados
        </button>
      </div>

      {announcementsQuery.isError ? (
        <ErrorState
          variant="teacher"
          editorial
          message="No se pudieron cargar los avisos."
          onRetry={() => void announcementsQuery.refetch()}
        />
      ) : items.length === 0 ? (
        <section className={styles.empty}>
          <FoxExplorerIllustration className={styles.emptyFox} />
          <h2>Aún no has publicado avisos para tus estudiantes</h2>
          <p className={styles.subtitle}>
            Crea tu primer aviso para compartir indicaciones o material de apoyo.
          </p>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => {
              setEditingAnnouncement(null);
              setPreselectedGroupId(null);
              setFormError(null);
              setIsFormOpen(true);
            }}
          >
            <Plus size={18} aria-hidden="true" />
            Publicar primer aviso
          </button>
        </section>
      ) : (
        <ul
          className={styles.list}
          data-testid="teacher-announcements-list"
          aria-label="Listado de avisos de clase"
        >
          {items.map((item) => {
            const scopeLabel =
              item.targetScope === AnnouncementTargetScope.all
                ? 'Todos los alumnos'
                : [
                    ...item.targetGroups.map((g) => g.name),
                    ...item.targetStudents.map((s) => s.name),
                  ].join(', ') || 'Destinatarios seleccionados';

            const images = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.image,
            );
            const pdfs = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.pdf,
            );

            return (
              <li
                key={item.id}
                data-testid={`teacher-announcement-card-${item.id}`}
                className={`${styles.card} ${item.isPinned ? styles.cardPinned : ''}`}
              >
                <div className={styles.cardHeader}>
                  <div className="grid gap-1.5 min-w-0">
                    <div className={styles.cardBadges}>
                      {item.isPinned && (
                        <span className={styles.badgePinned}>
                          <Pin size={13} aria-hidden="true" /> Fijado
                        </span>
                      )}
                      <span className={styles.badgeScope}>{scopeLabel}</span>
                      {item.editedAt && (
                        <span className={styles.badgeEdited}>
                          Editado el {bogotaDateTime.format(new Date(item.editedAt))}
                        </span>
                      )}
                    </div>
                    {item.title && <h2 className={styles.cardTitle}>{item.title}</h2>}
                    <p className={styles.metaText}>
                      Publicado el{' '}
                      <time dateTime={item.createdAt}>
                        {bogotaDateTime.format(new Date(item.createdAt))}
                      </time>
                    </p>
                  </div>
                </div>

                <p className={styles.bodyText}>{item.body}</p>

                {item.links.length > 0 && (
                  <ul className={styles.linksList} aria-label="Enlaces del aviso">
                    {item.links.map((link, idx) =>
                      isValidAnnouncementLinkUrl(link.url) ? (
                        <li key={`${item.id}-link-${idx}`}>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.inlineLink}
                          >
                            <ExternalLink size={15} aria-hidden="true" />
                            <span>{link.label || link.url}</span>
                          </a>
                        </li>
                      ) : null,
                    )}
                  </ul>
                )}

                {(images.length > 0 || pdfs.length > 0) && (
                  <div className={styles.attachmentsGrid}>
                    {images.map((img) => (
                      <div key={img.id} className={styles.imagePreviewCard}>
                        {img.previewUrl && (
                          <img
                            src={img.previewUrl}
                            alt={img.originalFilename}
                            className={styles.imageThumb}
                            loading="lazy"
                          />
                        )}
                      </div>
                    ))}
                    {pdfs.map((pdf) => (
                      <div key={pdf.id} className={styles.pdfCard}>
                        <div className="min-w-0">
                          <p className={styles.pdfName}>
                            <FileText size={14} aria-hidden="true" className="inline mr-1" />
                            {pdf.originalFilename}
                          </p>
                          <p className={styles.metaText}>{formatFileSize(pdf.sizeBytes)}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            className={styles.attachmentLink}
                            onClick={() => void handleOpenPdf(item.id, pdf.id, 'inline')}
                          >
                            Abrir
                          </button>
                          <button
                            type="button"
                            className={styles.attachmentLink}
                            aria-label={`Descargar ${pdf.originalFilename}`}
                            onClick={() => void handleOpenPdf(item.id, pdf.id, 'attachment')}
                          >
                            <Download size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className={styles.cardFooter}>
                  <button
                    type="button"
                    className={styles.readsBtn}
                    data-testid={`teacher-announcement-reads-${item.id}`}
                    onClick={() => setReadsTarget(item)}
                  >
                    <Eye size={16} aria-hidden="true" />
                    Leído por {item.readCount} de {item.totalRecipientsCount} alumnos
                  </button>

                  <div className={styles.cardActions}>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      data-testid={`teacher-announcement-pin-${item.id}`}
                      aria-pressed={item.isPinned}
                      disabled={pinMutation.isPending}
                      onClick={() =>
                        pinMutation.mutate({ id: item.id, isPinned: !item.isPinned })
                      }
                    >
                      {item.isPinned ? (
                        <>
                          <PinOff size={16} aria-hidden="true" /> Quitar fijado
                        </>
                      ) : (
                        <>
                          <Pin size={16} aria-hidden="true" /> Fijar
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      onClick={() => {
                        setEditingAnnouncement(item);
                        setPreselectedGroupId(null);
                        setFormError(null);
                        setActionError(null);
                        setIsFormOpen(true);
                      }}
                    >
                      <Pencil size={16} aria-hidden="true" /> Editar
                    </button>

                    <button
                      type="button"
                      className={styles.dangerBtn}
                      data-testid={`teacher-announcement-delete-${item.id}`}
                      onClick={() => setDeletingTarget(item)}
                    >
                      <Trash2 size={16} aria-hidden="true" /> Eliminar
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AnnouncementFormModal
        isOpen={isFormOpen}
        editingAnnouncement={editingAnnouncement}
        preselectedGroupId={preselectedGroupId}
        groups={groupsQuery.data?.items ?? []}
        students={studentsQuery.data?.items ?? []}
        pinnedCount={pinnedCount}
        maxPinned={maxPinned}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        serverError={formError}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAnnouncement(null);
          setPreselectedGroupId(null);
          setFormError(null);
        }}
        onSubmitPayload={(payload) => {
          if (editingAnnouncement) {
            updateMutation.mutate({ id: editingAnnouncement.id, payload });
          } else {
            createMutation.mutate(payload);
          }
        }}
      />

      <AnnouncementReadsModal
        announcementId={readsTarget?.id ?? null}
        announcementTitle={readsTarget?.title ?? null}
        onClose={() => setReadsTarget(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deletingTarget)}
        title="¿Eliminar este aviso?"
        message="Esta acción eliminará el aviso y sus archivos adjuntos de forma permanente. Los estudiantes dejarán de verlo de inmediato."
        confirmText={deleteMutation.isPending ? 'Eliminando…' : 'Eliminar aviso'}
        isDestructive
        onConfirm={() => {
          if (deletingTarget && !deleteMutation.isPending) {
            deleteMutation.mutate(deletingTarget.id);
          }
        }}
        onCancel={() => setDeletingTarget(null)}
      />
    </div>
  );
}
