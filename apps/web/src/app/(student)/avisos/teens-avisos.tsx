'use client';

import React, { useState } from 'react';
import {
  AnnouncementAttachmentKind,
  isValidAnnouncementLinkUrl,
  type AnnouncementAttachmentView,
  type StudentAnnouncementView,
} from '@upward-english/shared';
import { Check, ChevronDown, ChevronUp, Download, ExternalLink, FileText, Pin } from 'lucide-react';
import { FoxTeensIllustration } from '../../../components/fox-teens-illustration';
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

export function TeensAvisosLoading() {
  return (
    <div className={styles.page} role="status" aria-label="Cargando avisos">
      <div className={styles.skeleton} aria-hidden="true" />
      <div className={styles.skeleton} aria-hidden="true" />
    </div>
  );
}

export function TeensAvisosUnavailable() {
  return (
    <section className={styles.empty}>
      <FoxTeensIllustration size={96} />
      <h1 className={styles.titleTeens}>Avisos</h1>
      <p className={styles.subtitle}>
        La sección de avisos no está disponible en este momento.
      </p>
    </section>
  );
}

export function TeensAvisosOffline() {
  return (
    <section className={styles.empty}>
      <FoxTeensIllustration size={96} />
      <h1 className={styles.titleTeens}>Sin conexión</h1>
      <p className={styles.subtitle}>
        Conéctate a internet para consultar los avisos y sus archivos adjuntos.
      </p>
    </section>
  );
}

export function TeensAvisos({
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
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [lightboxImage, setLightboxImage] = useState<AnnouncementAttachmentView | null>(null);

  const toggleItem = (item: StudentAnnouncementView) => {
    const isExpanded = expandedIds.includes(item.id);
    if (isExpanded) {
      setExpandedIds((prev) => prev.filter((id) => id !== item.id));
    } else {
      setExpandedIds((prev) => [...prev, item.id]);
      if (!item.isRead) {
        onAcknowledge(item.id);
      }
    }
  };

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.titleTeens}>Avisos</h1>
        <p className={styles.subtitle}>
          Anuncios, enlaces y material de apoyo de tus clases.
        </p>
      </header>

      {actionError && (
        <p className={styles.errorBanner} role="alert">
          {actionError}
        </p>
      )}

      {items.length === 0 ? (
        <section className={styles.empty}>
          <FoxTeensIllustration size={96} />
          <h2>No tienes avisos publicados</h2>
          <p className={styles.subtitle}>
            Cuando tu profesora comparta un aviso para tu grupo o para ti, aparecerá aquí.
          </p>
        </section>
      ) : (
        <ul className={styles.list} data-testid="student-announcements-list">
          {items.map((item) => {
            const isExpanded = expandedIds.includes(item.id);
            const headingText =
              item.title?.trim() ||
              item.body.replace(/\s+/g, ' ').trim().slice(0, 72);
            const images = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.image,
            );
            const pdfs = item.attachments.filter(
              (a) => a.kind === AnnouncementAttachmentKind.pdf,
            );

            return (
              <li
                key={item.id}
                data-testid={`student-announcement-card-${item.id}`}
                className={`${styles.cardTeens} ${!item.isRead ? styles.cardUnread : ''}`}
              >
                <button
                  type="button"
                  className={styles.teensToggle}
                  aria-expanded={isExpanded}
                  onClick={() => toggleItem(item)}
                >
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
                    <h2 className={styles.cardTitle}>{headingText}</h2>
                    <p className={styles.meta}>
                      {item.authorName} ·{' '}
                      <time dateTime={item.createdAt}>
                        {bogotaDateTime.format(new Date(item.createdAt))}
                      </time>
                    </p>
                  </div>
                  {isExpanded ? (
                    <ChevronUp size={20} aria-hidden="true" className="shrink-0" />
                  ) : (
                    <ChevronDown size={20} aria-hidden="true" className="shrink-0" />
                  )}
                </button>

                {isExpanded && (
                  <div className="grid gap-3 pt-2 border-t border-black/10">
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
                          className="teens-button"
                          data-tone="orange"
                          data-testid={`student-announcement-ack-${item.id}`}
                          disabled={acknowledgingId === item.id}
                          onClick={() => onAcknowledge(item.id)}
                        >
                          <Check size={18} aria-hidden="true" />
                          {acknowledgingId === item.id
                            ? 'Guardando…'
                            : 'Marcar como leído'}
                        </button>
                      </div>
                    )}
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
