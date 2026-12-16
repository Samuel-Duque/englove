'use client';

import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { isGameIconKey } from '@upward-english/shared';
import { GameIconSvg } from './game-icon-svg';

interface GameItemVisualProps {
  icon?: string;
  imageUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const BOX_SIZE_CLASSES = {
  sm: 'h-10 w-10 rounded-xl',
  md: 'h-12 w-12 rounded-xl',
  lg: 'h-20 w-20 rounded-2xl',
} as const;

const ICON_PIXEL_SIZES = {
  sm: 20,
  md: 26,
  lg: 38,
} as const;

export function GameItemVisual({
  icon,
  imageUrl,
  size = 'md',
  className = '',
}: GameItemVisualProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  if (imageUrl) {
    const hasFailed = failedUrl === imageUrl;
    const isLoaded = loadedUrl === imageUrl;

    return (
      <span
        aria-hidden="true"
        data-testid="game-item-image-frame"
        className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden border border-[#C78E54]/60 bg-[#FFF9EC] ${BOX_SIZE_CLASSES[size]} ${className}`}
      >
        {hasFailed ? (
          <ImageOff
            size={ICON_PIXEL_SIZES[size] - 4}
            className="text-[#9A7B5C]"
            data-testid="game-item-image-fallback"
            aria-hidden="true"
          />
        ) : (
          <>
            {!isLoaded && (
              <span className="absolute inset-0 bg-[#FFF2D6]" aria-hidden="true" />
            )}
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onLoad={() => setLoadedUrl(imageUrl)}
              onError={() => setFailedUrl(imageUrl)}
              className={`h-full w-full object-contain p-0.5 transition-opacity duration-150 ${
                isLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}
      </span>
    );
  }

  if (icon && isGameIconKey(icon)) {
    return (
      <span
        aria-hidden="true"
        data-testid={`game-item-icon-${icon}`}
        className={`inline-flex shrink-0 items-center justify-center border border-[#C78E54]/50 bg-[#FFF9EC] ${BOX_SIZE_CLASSES[size]} ${className}`}
      >
        <GameIconSvg iconKey={icon} size={ICON_PIXEL_SIZES[size]} />
      </span>
    );
  }

  return null;
}
