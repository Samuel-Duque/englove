'use client';

import React, { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, Shuffle } from 'lucide-react';
import {
  CONVERTIBLE_GAME_MECHANICS,
  GAME_MECHANIC_LABELS,
  GameMechanic,
  ConvertGameMechanicResponseSchema,
  type ConvertGameMechanicResponse,
  type ConvertibleGameMechanic,
  type GameConversionDirection,
} from '@upward-english/shared';
import { AccessibleModal } from '../../../components/ui/modal';
import { apiFetch } from '../../../lib/api';
import {
  mapGameConversionErrorMessage,
  setConversionWarnings,
} from '../../../lib/game-conversion-ui';

const MECHANIC_SUMMARY: Record<ConvertibleGameMechanic, string> = {
  [GameMechanic.match]: 'Convierte cada par en dos columnas para emparejar (máximo 100 pares).',
  [GameMechanic.memory]:
    'Convierte cada par en cartas boca abajo (máximo 50 parejas / 100 cartas).',
  [GameMechanic.timed_choice]:
    'Crea preguntas con tiempo límite (20 s) y distractores automáticos para revisar.',
  [GameMechanic.drag_drop]:
    'Agrupa respuestas repetidas como categorías destino (mínimo 2 elementos y 2 categorías).',
};

export interface ConvertGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceActivity: {
    id: string;
    title: string;
    mechanic: ConvertibleGameMechanic;
  } | null;
}

export function ConvertGameModal({ isOpen, onClose, sourceActivity }: ConvertGameModalProps) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const targetOptions = useMemo(() => {
    if (!sourceActivity) return [];
    return CONVERTIBLE_GAME_MECHANICS.filter((m) => m !== sourceActivity.mechanic);
  }, [sourceActivity]);

  const [targetMechanic, setTargetMechanic] = useState<ConvertibleGameMechanic>(
    GameMechanic.timed_choice,
  );
  const [title, setTitle] = useState('');
  const [direction, setDirection] = useState<GameConversionDirection>('forward');
  const [distractorsPerQuestion, setDistractorsPerQuestion] = useState<2 | 3>(2);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !sourceActivity) return;
    const defaultTarget =
      CONVERTIBLE_GAME_MECHANICS.find((m) => m !== sourceActivity.mechanic) ??
      GameMechanic.match;
    setTargetMechanic(defaultTarget);
    setTitle(`${sourceActivity.title} (${GAME_MECHANIC_LABELS[defaultTarget]})`.slice(0, 100));
    setDirection('forward');
    setDistractorsPerQuestion(2);
    setErrorMessage(null);
  }, [isOpen, sourceActivity]);

  const handleTargetChange = (nextTarget: ConvertibleGameMechanic) => {
    setTargetMechanic(nextTarget);
    setErrorMessage(null);
    if (sourceActivity) {
      setTitle(`${sourceActivity.title} (${GAME_MECHANIC_LABELS[nextTarget]})`.slice(0, 100));
    }
  };

  const convertMutation = useMutation({
    mutationFn: async () => {
      if (!sourceActivity) {
        throw new Error('Actividad origen no disponible');
      }
      const trimmedTitle = title.trim();
      const body: {
        targetMechanic: ConvertibleGameMechanic;
        title?: string;
        direction?: GameConversionDirection;
        distractorsPerQuestion?: 2 | 3;
      } = {
        targetMechanic,
      };
      if (trimmedTitle.length > 0) {
        body.title = trimmedTitle.slice(0, 100);
      }
      if (
        targetMechanic === GameMechanic.timed_choice ||
        targetMechanic === GameMechanic.drag_drop
      ) {
        body.direction = direction;
      }
      if (targetMechanic === GameMechanic.timed_choice) {
        body.distractorsPerQuestion = distractorsPerQuestion;
      }

      return apiFetch<ConvertGameMechanicResponse>(
        `/api/v1/activities/${encodeURIComponent(sourceActivity.id)}/convert-mechanic`,
        {
          method: 'POST',
          body: JSON.stringify(body),
          schema: ConvertGameMechanicResponseSchema,
        },
      );
    },
    onSuccess: (response) => {
      setConversionWarnings(response.activity.id, response.warnings);
      queryClient.setQueryData(['teacher', 'activity', response.activity.id], response.activity);
      void queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      onClose();
      router.push(`/actividades/${encodeURIComponent(response.activity.id)}`);
    },
    onError: (err: unknown) => {
      setErrorMessage(mapGameConversionErrorMessage(err));
    },
  });

  if (!sourceActivity) return null;

  const needsDirection =
    targetMechanic === GameMechanic.timed_choice || targetMechanic === GameMechanic.drag_drop;
  const isTimedChoice = targetMechanic === GameMechanic.timed_choice;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (convertMutation.isPending) return;
    setErrorMessage(null);
    convertMutation.mutate();
  };

  return (
    <AccessibleModal
      isOpen={isOpen}
      onClose={() => {
        if (!convertMutation.isPending) onClose();
      }}
      dismissible={!convertMutation.isPending}
      title="Crear otro juego con este contenido"
      description={`Se creará un borrador independiente a partir de "${sourceActivity.title}" (${GAME_MECHANIC_LABELS[sourceActivity.mechanic]}), sin modificar el juego original.`}
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={handleSubmit}
        data-testid="teacher-game-convert-modal"
        className="space-y-4"
      >
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border-2 border-[#b9251d] bg-[#ffe2dd] px-3.5 py-2.5 text-sm font-semibold text-[#831712]"
          >
            <CircleAlert size={18} strokeWidth={2} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="convert-target-mechanic"
            className="block text-sm font-bold text-[#2b150a]"
          >
            Mecánica de juego destino
          </label>
          <select
            id="convert-target-mechanic"
            data-initial-focus=""
            data-testid="teacher-game-convert-mechanic"
            value={targetMechanic}
            onChange={(e) => {
              const found = targetOptions.find((m) => m === e.target.value);
              if (found) handleTargetChange(found);
            }}
            disabled={convertMutation.isPending}
            className="min-h-12 w-full rounded-xl border-2 border-[#4a2511] bg-white px-3 text-sm font-semibold text-[#2b150a] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
          >
            {targetOptions.map((mech) => (
              <option key={mech} value={mech}>
                {GAME_MECHANIC_LABELS[mech]}
              </option>
            ))}
          </select>
          <p className="text-xs font-medium text-[#5e3e2c]">{MECHANIC_SUMMARY[targetMechanic]}</p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="convert-game-title" className="block text-sm font-bold text-[#2b150a]">
            Título del nuevo borrador
          </label>
          <input
            id="convert-game-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            required
            disabled={convertMutation.isPending}
            className="min-h-12 w-full rounded-xl border-2 border-[#4a2511] bg-white px-3 text-sm font-medium text-[#2b150a] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
          />
          <p className="text-xs text-[#61361f] tabular-nums">{title.length} / 100 caracteres</p>
        </div>

        {needsDirection && (
          <div className="space-y-1.5">
            <label
              htmlFor="convert-game-direction"
              className="block text-sm font-bold text-[#2b150a]"
            >
              Dirección del contenido
            </label>
            <select
              id="convert-game-direction"
              data-testid="teacher-game-convert-direction"
              value={direction}
              onChange={(e) =>
                setDirection(e.target.value === 'reverse' ? 'reverse' : 'forward')
              }
              disabled={convertMutation.isPending}
              className="min-h-12 w-full rounded-xl border-2 border-[#4a2511] bg-white px-3 text-sm font-semibold text-[#2b150a] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            >
              <option value="forward">
                {isTimedChoice
                  ? 'Normal (primer lado como pregunta, segundo como respuesta)'
                  : 'Normal (primer lado como elemento, segundo como categoría)'}
              </option>
              <option value="reverse">
                {isTimedChoice
                  ? 'Invertida (segundo lado como pregunta, primero como respuesta)'
                  : 'Invertida (segundo lado como elemento, primero como categoría)'}
              </option>
            </select>
          </div>
        )}

        {isTimedChoice && (
          <div className="space-y-1.5">
            <label
              htmlFor="convert-game-distractors"
              className="block text-sm font-bold text-[#2b150a]"
            >
              Distractores por pregunta
            </label>
            <select
              id="convert-game-distractors"
              value={distractorsPerQuestion}
              onChange={(e) => setDistractorsPerQuestion(e.target.value === '3' ? 3 : 2)}
              disabled={convertMutation.isPending}
              className="min-h-12 w-full rounded-xl border-2 border-[#4a2511] bg-white px-3 text-sm font-semibold text-[#2b150a] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            >
              <option value={2}>2 distractores (3 opciones por pregunta)</option>
              <option value={3}>3 distractores (4 opciones por pregunta)</option>
            </select>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={convertMutation.isPending}
            className="min-h-12 rounded-xl border-2 border-[#4a2511] bg-[#fff2d6] px-4 text-sm font-bold text-[#2b150a] hover:bg-[#ffe6cc] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="teacher-game-convert-submit"
            disabled={convertMutation.isPending || !title.trim()}
            className="inline-flex min-h-12 items-center gap-2 rounded-xl border-2 border-[#4a2511] bg-[#c6470b] px-4 text-sm font-bold text-white shadow-[0_3px_0_#4a2511] hover:bg-[#a53906] disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
          >
            <Shuffle size={16} strokeWidth={2} aria-hidden="true" />
            <span>{convertMutation.isPending ? 'Convirtiendo…' : 'Crear borrador'}</span>
          </button>
        </div>
      </form>
    </AccessibleModal>
  );
}
