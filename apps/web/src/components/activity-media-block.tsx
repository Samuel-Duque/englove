'use client';

import React, { useState } from 'react';
import { ActivityMediaSupportSchema, type ActivityMediaSupport } from '@upward-english/shared';
import { ActivityAudioPlayer } from './activity-audio-player';
import styles from './activity-audio-player.module.css';

export function parseActivityMediaSupport(raw: unknown): ActivityMediaSupport | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const parsed = ActivityMediaSupportSchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  if (!data.imageAssetId && !data.imageUrl && !data.audioAssetId && !data.audioUrl) {
    return null;
  }
  return data;
}

export interface ActivityMediaBlockProps {
  media?: ActivityMediaSupport | null;
  isKids: boolean;
  attemptId?: string | null;
  previewMode?: boolean;
  audioLabel?: string;
}

export function ActivityMediaBlock({
  media,
  isKids,
  attemptId,
  previewMode = false,
  audioLabel,
}: ActivityMediaBlockProps) {
  const [imageFailed, setImageFailed] = useState(false);
  if (!media) return null;

  const hasImage = Boolean(media.imageUrl);
  const hasAudio = Boolean(media.audioAssetId || media.audioUrl);
  if (!hasImage && !hasAudio) return null;

  return (
    <div className={styles.mediaBlock}>
      {hasImage && !imageFailed && media.imageUrl && (
        <div className={styles.imageFrame}>
          <img
            src={media.imageUrl}
            alt={media.imageAlt ?? ''}
            loading="lazy"
            className={styles.image}
            data-testid="student-activity-media-image"
            onError={() => setImageFailed(true)}
          />
        </div>
      )}

      {hasImage && imageFailed && (
        <p className={styles.imageFallback} role="status">
          {media.imageAlt || 'No pudimos mostrar la imagen de apoyo en este momento.'}
        </p>
      )}

      {hasAudio && media.audioAssetId && (
        <ActivityAudioPlayer
          assetId={media.audioAssetId}
          initialUrl={media.audioUrl}
          durationSeconds={media.audioDurationSeconds}
          isConverted={media.audioIsConverted ?? true}
          transcodeFailed={media.audioTranscodeFailed ?? false}
          isKids={isKids}
          attemptId={attemptId}
          previewMode={previewMode}
          label={audioLabel}
        />
      )}
    </div>
  );
}
