import React from 'react';

export interface UpwardCompassEmblemProps {
  size?: number;
  className?: string;
}

/**
 * Logotipo oficial de Upward English: solo la estrella, en PNG transparente
 * (`/brand/upward-star.png`, derivado de los iconos PWA oficiales).
 * El nombre «Upward English» se renderiza aparte con la clase global `brand-wordmark`
 * (ver `globals.css`) para compartir la misma paleta cálida del logo.
 * Se mantiene el nombre exportado para no romper las importaciones existentes.
 */
export function UpwardCompassEmblem({ size = 40, className }: UpwardCompassEmblemProps) {
  return (
    <img
      src="/brand/upward-star.png"
      alt=""
      width={size}
      height={size}
      decoding="async"
      loading="lazy"
      draggable={false}
      aria-hidden="true"
      className={className}
      style={{ display: 'block', width: size, height: size, objectFit: 'contain' }}
    />
  );
}
