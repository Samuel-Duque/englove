'use client';

import React, { useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Smile, Trash2, Upload } from 'lucide-react';
import {
  ACTIVITY_IMAGE_MAX_PER_ACTIVITY,
  GAME_ICON_CATALOG,
  GAME_ICON_CATEGORY_LABELS,
  GameIconCategory,
  getGameIconEntry,
} from '@upward-english/shared';
import { GameIconSvg } from '../../../../components/activities/games/game-icon-svg';
import {
  mapActivityImageErrorMessage,
  uploadActivityImage,
} from '../../../../lib/activity-image-upload';
import { VisualMediaRef } from './types';
import styles from '../activity-editor.module.css';

export interface GameVisualPickerProps {
  label: string;
  value: VisualMediaRef;
  onChange: (next: VisualMediaRef) => void;
  activityId?: string;
  totalImagesCount?: number;
}

type VisualMode = 'none' | 'icon' | 'image';

const CATEGORIES: Array<{ value: 'all' | GameIconCategory; label: string }> = [
  { value: 'all', label: 'Todas' },
  { value: 'animales', label: GAME_ICON_CATEGORY_LABELS.animales },
  { value: 'comida', label: GAME_ICON_CATEGORY_LABELS.comida },
  { value: 'naturaleza', label: GAME_ICON_CATEGORY_LABELS.naturaleza },
  { value: 'escuela', label: GAME_ICON_CATEGORY_LABELS.escuela },
  { value: 'hogar', label: GAME_ICON_CATEGORY_LABELS.hogar },
  { value: 'transporte', label: GAME_ICON_CATEGORY_LABELS.transporte },
  { value: 'acciones', label: GAME_ICON_CATEGORY_LABELS.acciones },
  { value: 'emociones', label: GAME_ICON_CATEGORY_LABELS.emociones },
];

export function GameVisualPicker({
  label,
  value,
  onChange,
  activityId,
  totalImagesCount = 0,
}: GameVisualPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<VisualMode>(() => {
    if (value.imageAssetId) return 'image';
    if (value.icon) return 'icon';
    return 'none';
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | GameIconCategory>('all');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedIconEntry = value.icon ? getGameIconEntry(value.icon) : undefined;
  const hasImage = Boolean(value.imageAssetId);
  const limitReached = totalImagesCount >= ACTIVITY_IMAGE_MAX_PER_ACTIVITY && !hasImage;

  const filteredIcons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GAME_ICON_CATALOG.filter((entry) => {
      if (selectedCategory !== 'all' && entry.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        entry.label.toLowerCase().includes(q) ||
        entry.key.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  const handleModeClick = (mode: VisualMode) => {
    setUploadError(null);
    if (mode === 'none') {
      onChange({});
      setActiveTab('none');
      setIsOpen(false);
      return;
    }
    setActiveTab(mode);
    setIsOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (limitReached) {
      setUploadError(
        `Límite alcanzado (${ACTIVITY_IMAGE_MAX_PER_ACTIVITY} imágenes por microjuego).`,
      );
      return;
    }

    setIsUploading(true);
    try {
      const uploaded = await uploadActivityImage(file, { activityId });
      onChange({
        imageAssetId: uploaded.assetId,
        imageUrl: uploaded.imageUrl,
      });
      setActiveTab('image');
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : mapActivityImageErrorMessage('UNKNOWN');
      setUploadError(message);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className={styles.visualPickerWrapper}>
      <div className={styles.visualPickerSummaryRow}>
        <span className={styles.visualPickerLabel}>Apoyo visual (opcional):</span>

        {selectedIconEntry && (
          <span className={styles.visualActiveBadge}>
            <GameIconSvg iconKey={selectedIconEntry.key} size={16} />
            <span>{selectedIconEntry.label}</span>
          </span>
        )}

        {hasImage && (
          <span className={styles.visualActiveBadge}>
            {value.imageUrl ? (
              <span className={styles.visualThumbMini}>
                <img src={value.imageUrl} alt="" className={styles.visualThumbImg} />
              </span>
            ) : (
              <ImageIcon size={16} aria-hidden="true" />
            )}
            <span>Imagen adjunta</span>
          </span>
        )}

        <div className={styles.visualActionButtons}>
          <button
            type="button"
            data-testid="teacher-visual-picker-toggle"
            onClick={() => {
              if (!isOpen && activeTab === 'none') {
                setActiveTab('icon');
              }
              setIsOpen((prev) => !prev);
            }}
            aria-expanded={isOpen}
            aria-label={`${selectedIconEntry || hasImage ? 'Cambiar apoyo visual' : 'Añadir icono o imagen'} de ${label}`}
            className={styles.visualPickerToggleBtn}
          >
            {selectedIconEntry || hasImage ? 'Cambiar apoyo visual' : 'Añadir icono o imagen'}
          </button>

          {(selectedIconEntry || hasImage) && (
            <button
              type="button"
              onClick={() => handleModeClick('none')}
              aria-label={`Quitar apoyo visual de ${label}`}
              className={styles.visualClearBtn}
            >
              <Trash2 size={14} aria-hidden="true" />
              Quitar
            </button>
          )}
        </div>
      </div>

      {isOpen && (
        <div
          className={styles.visualPickerPanel}
          data-testid="teacher-visual-picker-panel"
        >
          <div
            className={styles.visualModeGroup}
            role="group"
            aria-label={`Modo de apoyo visual para ${label}`}
          >
            <button
              type="button"
              aria-pressed={activeTab === 'none' && !value.icon && !value.imageAssetId}
              onClick={() => handleModeClick('none')}
              className={styles.visualModeBtn}
            >
              Solo texto
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'icon'}
              onClick={() => handleModeClick('icon')}
              className={styles.visualModeBtn}
            >
              <Smile size={15} aria-hidden="true" />
              Icono
            </button>
            <button
              type="button"
              aria-pressed={activeTab === 'image'}
              onClick={() => handleModeClick('image')}
              className={styles.visualModeBtn}
            >
              <ImageIcon size={15} aria-hidden="true" />
              Imagen
            </button>
          </div>

          {activeTab === 'icon' && (
            <div className={styles.visualIconSection}>
              <div className={styles.visualIconFilters}>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar icono…"
                  aria-label={`Buscar icono para ${label}`}
                  className={`${styles.input} ${styles.inputCompact}`}
                />
                <select
                  value={selectedCategory}
                  onChange={(e) => {
                    const match = CATEGORIES.find((c) => c.value === e.target.value);
                    if (match) {
                      setSelectedCategory(match.value);
                    }
                  }}
                  aria-label={`Filtrar iconos por categoría para ${label}`}
                  className={`${styles.select} ${styles.inputCompact}`}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <div
                className={styles.visualIconGrid}
                role="group"
                aria-label={`Iconos disponibles para ${label}`}
                data-testid="teacher-visual-picker-icon-grid"
              >
                {filteredIcons.map((entry) => {
                  const isSelected = value.icon === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        onChange({ icon: entry.key });
                        setIsOpen(false);
                      }}
                      className={`${styles.visualIconTile} ${
                        isSelected ? styles.visualIconTileActive : ''
                      }`}
                    >
                      <GameIconSvg iconKey={entry.key} size={20} />
                      <span className={styles.visualIconTileLabel}>{entry.label}</span>
                    </button>
                  );
                })}
                {filteredIcons.length === 0 && (
                  <p className={styles.helperText}>No hay iconos que coincidan con la búsqueda.</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'image' && (
            <div className={styles.visualImageSection}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label={`Seleccionar archivo de imagen para ${label}`}
                onChange={handleFileChange}
                className={styles.srOnlyInput}
                disabled={isUploading || limitReached}
              />

              <div className={styles.visualImageRow}>
                {value.imageUrl && (
                  <div className={styles.visualThumbBox}>
                    <img src={value.imageUrl} alt="" className={styles.visualThumbImg} />
                  </div>
                )}

                <div className={styles.visualImageControls}>
                  <button
                    type="button"
                    data-testid="teacher-visual-picker-upload-button"
                    disabled={isUploading || limitReached}
                    onClick={() => fileInputRef.current?.click()}
                    className={styles.inlineAccentButton}
                  >
                    {isUploading ? (
                      <>
                        <Loader2
                          size={15}
                          className="animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                        Subiendo imagen…
                      </>
                    ) : (
                      <>
                        <Upload size={15} aria-hidden="true" />
                        {hasImage ? 'Reemplazar imagen' : 'Subir imagen'}
                      </>
                    )}
                  </button>
                  <p className={styles.helperText}>
                    PNG, JPEG o WebP hasta 2 MB. Se ajusta a 800 × 800 px sin metadatos EXIF.
                  </p>
                  {limitReached && (
                    <p className={styles.visualErrorText} role="alert">
                      Se alcanzó el máximo de {ACTIVITY_IMAGE_MAX_PER_ACTIVITY} imágenes por actividad.
                    </p>
                  )}
                </div>
              </div>

              {uploadError && (
                <p className={styles.visualErrorText} role="alert">
                  {uploadError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
