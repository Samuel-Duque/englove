'use client';

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { ArrowDownToLine } from 'lucide-react';
import { AnimatePresence, m, useReducedMotion } from 'motion/react';
import {
  DragDropObject,
  DragDropSettingsSchema,
  deterministicShuffle,
} from '@upward-english/shared';
import { draggable, dropTargetForElements } from '@atlaskit/pragmatic-drag-and-drop/element/adapter';
import { soundManager } from '../../../lib/sound';
import { GameItemVisual } from './GameItemVisual';
import type { GameMechanicRuntimeProps } from './game-hud-types';
import kidsStyles from './kids-game.module.css';
import teensStyles from './teens-game.module.css';

export function DragDropGame({
  config,
  initialState,
  theme = 'kids',
  soundEnabled = true,
  onEvent,
  onComplete,
  onHudChange,
}: GameMechanicRuntimeProps) {
  const parsedSettings = DragDropSettingsSchema.safeParse(config.settings);
  const settings = parsedSettings.success ? parsedSettings.data : null;

  const originalObjects = settings?.objects || [];
  const targets = settings?.targets || [];

  // Deterministic shuffle of objects (RF-4, §4 Rule 5)
  const initialObjects = useMemo(() => {
    const seed =
      originalObjects.map((o) => o.id).join('-') + targets.map((t) => t.id).join('-');
    return deterministicShuffle(originalObjects, seed);
  }, [originalObjects, targets]);

  const [placements, setPlacements] = useState<Record<string, string>>(() => {
    return initialState?.placements ? { ...initialState.placements } : {};
  });

  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('');

  const placedCount = Object.keys(placements).length;

  useEffect(() => {
    const allPlaced = originalObjects.length > 0 && placedCount >= originalObjects.length;
    onHudChange?.({
      current: placedCount,
      total: Math.max(1, originalObjects.length),
      progressLabel: `${placedCount} de ${originalObjects.length} clasificados`,
      showCombo: false,
      mood: allPlaced ? 'happy' : selectedObjectId ? 'thinking' : 'idle',
      microMessage: allPlaced
        ? '¡Todo clasificado! Pulsa finalizar'
        : selectedObjectId
          ? 'Toca una categoría para colocarlo'
          : 'Clasifica cada elemento en su grupo',
    });
  }, [placedCount, originalObjects.length, selectedObjectId, onHudChange]);

  const objectMap = useMemo(() => {
    const map = new Map<string, DragDropObject>();
    for (const obj of originalObjects) {
      map.set(obj.id, obj);
    }
    return map;
  }, [originalObjects]);

  // Objects placed in each target
  const objectsInTarget = useMemo(() => {
    const map = new Map<string, DragDropObject[]>();
    for (const t of targets) {
      map.set(t.id, []);
    }
    for (const [objId, targetId] of Object.entries(placements)) {
      const obj = objectMap.get(objId);
      if (obj && map.has(targetId)) {
        map.get(targetId)!.push(obj);
      }
    }
    return map;
  }, [placements, targets, objectMap]);

  // Unplaced objects still in the tray
  const trayObjects = useMemo(() => {
    return initialObjects.filter((obj) => !placements[obj.id]);
  }, [initialObjects, placements]);

  const handlePlace = (objectId: string, targetId: string) => {
    const next = { ...placements, [objectId]: targetId };
    setPlacements(next);
    setSelectedObjectId(null);
    onEvent?.({ itemId: 'placements', answer: next });

    const obj = objectMap.get(objectId);
    const target = targets.find((t) => t.id === targetId);
    setLiveStatus(`Ítem ${obj?.text ?? ''} colocado en categoría ${target?.text ?? 'categoría'}`);

    // Neutral placement sound without revealing correctness
    soundManager.play('select', soundEnabled);
  };

  const handleReturnToTray = (objectId: string) => {
    const next = { ...placements };
    delete next[objectId];
    setPlacements(next);
    if (selectedObjectId === objectId) setSelectedObjectId(null);
    const obj = objectMap.get(objectId);
    setLiveStatus(`Ítem ${obj?.text ?? ''} devuelto a la bandeja`);
    onEvent?.({ itemId: 'placements', answer: next });
  };

  const handleComplete = () => {
    soundManager.play('complete', soundEnabled);
    onComplete?.({ placements });
  };

  const isKids = theme === 'kids';
  const isTeens = theme === 'teens';
  const styles = isTeens ? teensStyles : kidsStyles;

  return (
    <div
      data-testid="game-drag-drop-board"
      className={`${styles.board} w-full max-w-4xl mx-auto p-4 sm:p-6 rounded-3xl ${
        isKids
          ? 'bg-amber-50/70 border-2 border-amber-200'
          : isTeens
            ? ''
            : 'bg-zinc-900 border border-zinc-800 text-zinc-100'
      }`}
    >
      {/* Screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatus}
      </div>

      {config.instructions && (
        <div
          className={`${styles.legacyInstructions} mb-6 p-4 rounded-2xl bg-white/80 border border-amber-200/60 shadow-xs`}
        >
          <p className="text-sm sm:text-base font-semibold text-zinc-800 leading-relaxed">
            {config.instructions}
          </p>
        </div>
      )}

      {/* Target Categories Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mb-8">
        {targets.map((target) => {
          const placedInThis = objectsInTarget.get(target.id) || [];
          const isTargetActive = Boolean(selectedObjectId);

          return (
            <TargetCategoryContainer
              key={target.id}
              id={target.id}
              name={
                target.text ||
                (typeof Reflect.get(target, 'label') === 'string'
                  ? String(Reflect.get(target, 'label'))
                  : undefined) ||
                (typeof Reflect.get(target, 'name') === 'string'
                  ? String(Reflect.get(target, 'name'))
                  : undefined) ||
                'Categoría'
              }
              icon={target.icon}
              imageUrl={target.imageUrl}
              placedObjects={placedInThis}
              isKids={isKids}
              isTeens={isTeens}
              isTargetActive={isTargetActive}
              onDropObject={(objId) => handlePlace(objId, target.id)}
              onClickCategory={() => {
                if (selectedObjectId) {
                  handlePlace(selectedObjectId, target.id);
                }
              }}
              onRemoveObject={(objId) => handleReturnToTray(objId)}
              onSelectObject={(objId) => setSelectedObjectId(objId)}
              selectedObjectId={selectedObjectId}
            />
          );
        })}
      </div>

      {/* Objects Tray */}
      <div className="space-y-3 mb-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            className={`${styles.label} text-xs font-extrabold uppercase tracking-wider ${
              isKids ? 'text-amber-800' : isTeens ? '' : 'text-zinc-400'
            }`}
          >
            Bandeja de objetos ({trayObjects.length} disponibles)
          </h2>
          {selectedObjectId && (
            <span
              className={`${styles.meta} text-xs font-bold ${
                isTeens ? 'text-[#872E06]' : 'text-amber-700'
              }`}
            >
              Seleccionado: {objectMap.get(selectedObjectId)?.text} — Elige una categoría arriba
            </span>
          )}
        </div>

        <div
          className={`${styles.zone} min-h-20 p-4 rounded-2xl border-2 border-dashed flex flex-wrap gap-2.5 items-center transition-colors ${
            isTeens
              ? ''
              : selectedObjectId
                ? 'border-amber-400 bg-amber-100/50'
                : 'border-amber-200/90 bg-white/70'
          }`}
        >
          {trayObjects.length === 0 ? (
            <p
              className={`${styles.meta} text-xs font-medium ${isTeens ? '' : 'text-zinc-400'} italic`}
            >
              Todos los objetos están colocados en las categorías.
            </p>
          ) : (
            trayObjects.map((obj) => (
              <DraggableObjectToken
                key={obj.id}
                id={obj.id}
                text={obj.text}
                icon={obj.icon}
                imageUrl={obj.imageUrl}
                isSelected={selectedObjectId === obj.id}
                isKids={isKids}
                isTeens={isTeens}
                onSelect={() => {
                  if (selectedObjectId === obj.id) {
                    setSelectedObjectId(null);
                  } else {
                    setSelectedObjectId(obj.id);
                  }
                }}
              />
            ))
          )}
        </div>
      </div>

      {/* Footer */}
      <div
        className={`${styles.footer} pt-4 ${isTeens ? '' : 'border-t border-amber-200/60'} flex items-center justify-between`}
      >
        <p className={`${styles.meta} text-xs font-medium ${isTeens ? '' : 'text-zinc-500'}`}>
          {placedCount} de {originalObjects.length} clasificados
        </p>

        <button
          type="button"
          onClick={handleComplete}
          className={`${styles.finish} min-h-12 min-w-12 px-6 py-3 rounded-2xl font-black text-sm shadow-md transition-transform active:scale-95 touch-manipulation cursor-pointer ${
            isKids
              ? 'bg-amber-500 hover:bg-amber-400 text-amber-950 font-black'
              : isTeens
                ? ''
                : 'bg-indigo-600 hover:bg-indigo-500 text-white font-bold'
          }`}
        >
          {isTeens ? 'Finalizar clasificación' : 'Finalizar clasificación ✨'}
        </button>
      </div>
    </div>
  );
}

function DraggableObjectToken({
  id,
  text,
  icon,
  imageUrl,
  isSelected,
  isKids,
  isTeens,
  onSelect,
}: {
  id: string;
  text: string;
  icon?: string;
  imageUrl?: string;
  isSelected: boolean;
  isKids: boolean;
  isTeens: boolean;
  onSelect: () => void;
}) {
  const styles = isTeens ? teensStyles : kidsStyles;
  const elRef = useRef<HTMLButtonElement>(null);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    return draggable({
      element: el,
      getInitialData: () => ({ objectId: id }),
    });
  }, [id]);

  return (
    <m.button
      ref={elRef}
      type="button"
      data-testid={`game-drag-object-${id}`}
      aria-pressed={isSelected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && isSelected) onSelect();
      }}
      data-state={isSelected ? 'selected' : undefined}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
      animate={prefersReducedMotion ? undefined : { scale: isSelected ? 1.04 : 1 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : { type: 'spring', stiffness: 400, damping: 24 }
      }
      className={`${styles.piece} min-h-12 min-w-12 px-4 py-2.5 rounded-2xl font-black text-sm border-2 shadow-xs transition-colors touch-manipulation cursor-pointer flex items-center gap-2 ${
        isTeens
          ? 'font-bold'
          : isSelected
            ? 'border-amber-500 ring-4 ring-amber-300 bg-amber-300 text-amber-950'
            : isKids
              ? 'border-amber-300 bg-white text-amber-950 hover:bg-amber-100 hover:border-amber-400'
              : 'border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
      }`}
    >
      <GameItemVisual icon={icon} imageUrl={imageUrl} size="sm" />
      <span aria-hidden="true">
        {icon || imageUrl ? '' : isTeens ? (isSelected ? '✓' : '·') : isSelected ? '✓' : '📦'}
      </span>
      <span lang="en">{text}</span>
    </m.button>
  );
}

function TargetCategoryContainer({
  id,
  name,
  icon,
  imageUrl,
  placedObjects,
  isKids,
  isTeens,
  isTargetActive,
  onDropObject,
  onClickCategory,
  onRemoveObject,
  onSelectObject,
  selectedObjectId,
}: {
  id: string;
  name: string;
  icon?: string;
  imageUrl?: string;
  placedObjects: DragDropObject[];
  isKids: boolean;
  isTeens: boolean;
  isTargetActive: boolean;
  onDropObject: (objectId: string) => void;
  onClickCategory: () => void;
  onRemoveObject: (objectId: string) => void;
  onSelectObject: (objectId: string) => void;
  selectedObjectId: string | null;
}) {
  const styles = isTeens ? teensStyles : kidsStyles;
  const elRef = useRef<HTMLDivElement>(null);
  const onDropObjectRef = useRef(onDropObject);
  onDropObjectRef.current = onDropObject;
  const [isOver, setIsOver] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const el = elRef.current;
    if (!el) return;

    return dropTargetForElements({
      element: el,
      onDragEnter: () => setIsOver(true),
      onDragLeave: () => setIsOver(false),
      onDrop: ({ source }) => {
        setIsOver(false);
        const objId =
          typeof source.data?.objectId === 'string' ? source.data.objectId : undefined;
        if (objId) onDropObjectRef.current(objId);
      },
    });
  }, [id]);

  return (
    <m.div
      ref={elRef}
      data-testid={`game-drag-target-${id}`}
      data-target={isOver || isTargetActive}
      animate={prefersReducedMotion ? undefined : { scale: isOver ? 1.02 : 1 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : { type: 'spring', stiffness: 360, damping: 24 }
      }
      className={`${styles.zone} min-h-36 p-4 rounded-3xl border-2 flex flex-col justify-between transition-colors select-none ${
        isTeens
          ? ''
          : isOver
            ? 'border-indigo-500 ring-4 ring-indigo-300 bg-indigo-50 shadow-lg'
            : isTargetActive
              ? 'border-dashed border-amber-400 bg-amber-100/50'
              : isKids
                ? 'border-amber-300/80 bg-white shadow-xs'
                : 'border-zinc-700 bg-zinc-800'
      }`}
    >
      <div>
        <button
          type="button"
          onClick={onClickCategory}
          className={`${styles.zoneControl} w-full flex items-center justify-between pb-2 border-b text-left rounded-lg p-1 cursor-pointer transition-colors ${
            isTeens
              ? 'border-[#D8C2A8] hover:bg-[#F3EADA]'
              : isKids
                ? 'border-zinc-100 hover:bg-zinc-50 focus:outline-none focus:ring-2 focus:ring-amber-500'
                : 'border-zinc-700 hover:bg-zinc-750 focus:outline-none focus:ring-2 focus:ring-amber-500'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <GameItemVisual icon={icon} imageUrl={imageUrl} size="sm" />
            <span
              lang="en"
              className={`text-sm font-black ${
                isTeens ? 'text-[#2B150A]' : isKids ? 'text-zinc-900' : 'text-zinc-100'
              }`}
            >
              {name}
            </span>
          </span>{' '}
          <span className={`${styles.meta} text-xs font-bold ${isTeens ? '' : 'text-zinc-400'}`}>
            {isTeens
              ? isTargetActive
                ? 'Colocar aquí'
                : `${placedObjects.length} ítems`
              : isTargetActive
                ? 'Tocar para colocar'
                : `${placedObjects.length} ítems`}
          </span>
        </button>

        <div className="flex flex-wrap gap-1.5 pt-3">
          <AnimatePresence initial={false}>
            {placedObjects.map((obj) => (
              <m.div
                key={obj.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.1 }
                    : { type: 'spring', stiffness: 400, damping: 24 }
                }
                data-state={selectedObjectId === obj.id ? 'selected' : 'linked'}
                className={`${styles.piece} inline-flex items-center gap-1 rounded-xl ${isTeens ? 'px-2 py-1' : 'px-2.5 py-1'} text-xs font-extrabold shadow-2xs border ${
                  isTeens
                    ? ''
                    : selectedObjectId === obj.id
                      ? 'border-amber-500 ring-2 ring-amber-400 bg-amber-200'
                      : 'border-emerald-300 bg-emerald-50 text-emerald-950'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectObject(obj.id)}
                  aria-pressed={selectedObjectId === obj.id}
                  className="min-h-12 min-w-12 inline-flex items-center gap-1.5 rounded-lg px-2 font-bold cursor-pointer"
                >
                  <GameItemVisual icon={obj.icon} imageUrl={obj.imageUrl} size="sm" />
                  <span lang="en">{obj.text}</span>
                  {selectedObjectId === obj.id && <span aria-hidden="true"> ✓</span>}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveObject(obj.id);
                  }}
                  className={
                    isTeens
                      ? `${styles.iconBtn} text-xs font-bold text-[#831712] hover:bg-[#FDECE9] ml-0.5 cursor-pointer`
                      : 'min-h-12 min-w-12 inline-flex items-center justify-center text-xs font-black text-rose-600 hover:text-rose-800 ml-1 rounded-md focus:outline-none focus:ring-2 focus:ring-rose-500'
                  }
                  title="Devolver a la bandeja"
                  aria-label={`Devolver ${obj.text} a la bandeja`}
                >
                  ✕
                </button>
              </m.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <div className="pt-2 text-right">
        <span className={`${styles.meta} text-2xs font-bold ${isTeens ? '' : 'text-zinc-400'}`}>
          {isTeens
            ? isTargetActive
              ? 'Toca para colocar aquí'
              : 'Arrastra o selecciona'
            : isTargetActive ? (
              'Tocar para colocar aquí'
            ) : (
              <span className="inline-flex items-center justify-end gap-1">
                <ArrowDownToLine size={13} aria-hidden="true" />
                <span>Arrastra o toca aquí</span>
              </span>
            )}
        </span>
      </div>
    </m.div>
  );
}

export default DragDropGame;
