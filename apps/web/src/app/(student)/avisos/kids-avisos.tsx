'use client';

import React, { useState } from 'react';
import {
  AnnouncementAttachmentKind,
  isValidAnnouncementLinkUrl,
  type AnnouncementAttachmentView,
  type StudentAnnouncementView,
} from '@upward-english/shared';
import { Check, Download, ExternalLink, FileText, Pin } from 'lucide-react';
import { ListenButton } from '../../../components/listen-button';
import { FoxExplorerIllustration } from '../../../components/fox-explorer-illustration';
import { AccessibleModal } from '../../../components/ui/modal';
import { formatFileSize } from '../../../lib/announcement-attachments';
import styles from './avisos.module.css';

const bogotaDateTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

export function KidsAvisosLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Cargando avisos">
      <div className={styles.skeleton} aria-hidden="true" />
      <div className={styles.skeleton} aria-hidden="true" />
    </div>
  );
}

export function KidsAvisosUnavailable() {
  return (
    <section className={styles.empty}>
      <FoxExplorerIllustration className={styles.emptyFox} />
      <h1 className={styles.titleKids}>Avisos de tu profe</h1>
      <p className={styles.subtitle}>
        La sección de avisos no está disponible en este momento.
      </p>
    </section>
  );
}

export function KidsAvisosOffline() {
  return (
    <section className={styles.empty}>
      <FoxExplorerIllustration className={styles.emptyFox} />
      <h1 className={styles.titleKids}>Sin conexión</h1>
      <p className={styles.subtitle}>
        Conéctate a internet para ver los avisos de tu profe y abrir los archivos.
      </p>
    </section>
  );
}

export function KidsAvisos({
  items,
  actionError,
  acknowledgingId,
  onAcknowledge,
  onOpenAttachment,
}: {
  items: StudentAnnouncementView[];
  actionError: string | null;
  acknowledgingId: string | null;
  onAcknowledge: (id: string) => void;
  onOpenAttachment: (
    announcementId: string,
    attachmentId: string,
    disposition: 'inline' | 'attachment',
  ) => void;
}) {
  const [lightboxImage, setLightboxImage] = useState<AnnouncementAttachmentView | null>(null);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.titleKids}>Avisos de tu profe</h1>
        <p className={styles.subtitle}>
          Lee o escucha los mensajes importantes de tus clases.
        </p>
      </header>

      {actionError && (
        <p className={styles.errorBanner} role="alert">
          {actionError}
        </p>
      )}

      {items.length === 0 ? (
        <section className={styles.empty}>
          <FoxExplorerIllustration className={styles.emptyFox} />
          <h2>No tienes avisos nuevos</h2>
          <p className={styles.subtitle}>
            Cuando tu profe publique un mensaje, aparecerá aquí.
          </p>
        </section>
      ) : (
        <ul className={styles.list} data-testid="student-announcements-list">
          {items.map((item) => {
            const images = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.image,
            );
            const pdfs = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.pdf,
            );
            const speechText = item.title ? `${item.title}. ${item.body}` : item.body;

            return (
              <li
                key={item.id}
                data-testid={`student-announcement-card-${item.id}`}
                className={`${styles.cardKids} ${!item.isRead ? styles.cardUnread : ''}`}
              >
                <div className={styles.cardTop}>
                  <div className="grid gap-1 min-w-0 flex-1">
                    <div className={styles.badges}>
                      {item.isPinned && (
                        <span className={styles.badgePinned}>
                          <Pin size={13} aria-hidden="true" /> Fijado
                        </span>
                      )}
                      {!item.isRead ? (
                        <span className={styles.badgeNew}>Nuevo</span>
                      ) : (
                        <span className={styles.badgeRead}>
                          <Check size={13} aria-hidden="true" /> Leído
                        </span>
                      )}
                      {item.editedAt && (
                        <span className={styles.badgeEdited}>Editado</span>
                      )}
                    </div>
                    {item.title && <h2 className={styles.cardTitle}>{item.title}</h2>}
                    <p className={styles.meta}>
                      {item.authorName} ·{' '}
                      <time dateTime={item.createdAt}>
                        {bogotaDateTime.format(new Date(item.createdAt))}
                      </time>
                    </p>
                  </div>

                  <ListenButton
                    text={speechText}
                    lang="es-CO"
                    label={item.title || 'aviso de tu profe'}
                  />
                </div>

                <p className={styles.body}>{item.body}</p>

                {item.links.length > 0 && (
                  <ul className={styles.linksList} aria-label="Enlaces del aviso">
                    {item.links.map((link, idx) =>
                      isValidAnnouncementLinkUrl(link.url) ? (
                        <li key={`${item.id}-link-${idx}`}>
                          <a
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.linkBtn}
                          >
                            <ExternalLink size={16} aria-hidden="true" />
                            <span>{link.label || link.url}</span>
                          </a>
                        </li>
                      ) : null,
                    )}
                  </ul>
                )}

                {(images.length > 0 || pdfs.length > 0) && (
                  <div className={styles.attachmentsGrid}>
                    {images.map((img) =>
                      img.previewUrl ? (
                        <button
                          key={img.id}
                          type="button"
                          className={styles.imageButton}
                          aria-label={`Ver imagen ${img.originalFilename}`}
                          onClick={() => setLightboxImage(img)}
                        >
                          <img
                            src={img.previewUrl}
                            alt={img.originalFilename}
                            className={styles.imageThumb}
                            loading="lazy"
                          />
                        </button>
                      ) : null,
                    )}
                    {pdfs.map((pdf) => (
                      <div key={pdf.id} className={styles.pdfCard}>
                        <div className={styles.pdfInfo}>
                          <FileText size={20} aria-hidden="true" className="shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <p className={styles.pdfName}>{pdf.originalFilename}</p>
                            <p className={styles.meta}>{formatFileSize(pdf.sizeBytes)}</p>
                          </div>
                        </div>
                        <div className={styles.pdfActions}>
                          <button
                            type="button"
                            className={styles.pdfBtn}
                            data-testid={`student-announcement-pdf-open-${pdf.id}`}
                            onClick={() => onOpenAttachment(item.id, pdf.id, 'inline')}
                          >
                            <ExternalLink size={16} aria-hidden="true" />
                            Abrir PDF
                          </button>
                          <button
                            type="button"
                            className={styles.pdfBtn}
                            data-testid={`student-announcement-pdf-download-${pdf.id}`}
                            onClick={() => onOpenAttachment(item.id, pdf.id, 'attachment')}
                          >
                            <Download size={16} aria-hidden="true" />
                            Descargar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!item.isRead && (
                  <div className={styles.cardFooter}>
                    <button
                      type="button"
                      className="kids-button"
                      data-tone="orange"
                      data-testid={`student-announcement-ack-${item.id}`}
                      disabled={acknowledgingId === item.id}
                      onClick={() => onAcknowledge(item.id)}
                    >
                      <Check size={18} aria-hidden="true" />
                      {acknowledgingId === item.id ? 'Guardando…' : '¡Entendido!'}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <AccessibleModal
        isOpen={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
        title={lightboxImage?.originalFilename ?? 'Imagen del aviso'}
        maxWidthClass="max-w-3xl"
      >
        {lightboxImage?.previewUrl && (
          <img
            src={lightboxImage.previewUrl}
            alt={lightboxImage.originalFilename}
            className={styles.lightboxImg}
          />
        )}
      </AccessibleModal>
    </div>
  );
}
