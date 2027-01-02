'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Megaphone, Pin } from 'lucide-react';
import type { StudentAnnouncementView } from '@upward-english/shared';
import styles from './student-home-announcements.module.css';

const bogotaShortDate = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: 'numeric',
  month: 'short',
});

function excerptBody(body: string, maxLen = 88): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length > maxLen ? `${flat.slice(0, maxLen - 1)}…` : flat;
}

export function StudentHomeAnnouncements({
  variant,
  items,
}: {
  variant: 'kids' | 'teens';
  items: StudentAnnouncementView[];
}) {
  const visible = items.slice(0, 3);
  if (visible.length === 0) return null;

  return (
    <section
      data-testid="student-home-announcements"
      className={`${styles.block} ${variant === 'kids' ? styles.kids : styles.teens}`}
      aria-labelledby="home-announcements-title"
    >
      <div className={styles.header}>
        <h2 id="home-announcements-title" className={styles.title}>
          <Megaphone size={20} aria-hidden="true" />
          {variant === 'kids' ? 'Avisos de tu profe' : 'Avisos recientes'}
        </h2>
        <Link href="/avisos" className={styles.viewAll}>
          Ver todos los avisos
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      <ul className={styles.list}>
        {visible.map((item) => {
          const displayTitle = item.title?.trim() || excerptBody(item.body, 72);
          return (
            <li key={item.id}>
              <Link href="/avisos" className={styles.itemLink}>
                <div className={styles.itemContent}>
                  <p className={styles.itemTitle}>{displayTitle}</p>
                  <p className={styles.itemMeta}>
                    <time dateTime={item.createdAt}>
                      {bogotaShortDate.format(new Date(item.createdAt))}
                    </time>
                    {item.title ? ` · ${excerptBody(item.body, 70)}` : ''}
                  </p>
                </div>
                <div className={styles.badges}>
                  {item.isPinned && (
                    <span className={styles.pinBadge}>
                      <Pin size={12} aria-hidden="true" /> Fijado
                    </span>
                  )}
                  {!item.isRead && <span className={styles.newBadge}>Nuevo</span>}
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
