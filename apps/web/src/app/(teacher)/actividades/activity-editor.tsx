'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Copy,
  Eye,
  Info,
  RotateCcw,
} from 'lucide-react';
import {
  ActivityType,
  ActivityStatus,
  Level,
  ActivityEditor,
  ActivityEditorSchema,
  normalizeExamWeights,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { TeacherStatusBadge } from '../../../components/teacher-editorial';
import { ACTIVITY_TYPE_LABELS as activityTypeLabels } from '../../../lib/activity-labels';
import {
  ActivityEditorProps,
  FormBlank,
  FormOption,
  FormSentenceItem,
  GameMechanicType,
  OqQuestionItem,
  getStringProp,
  isGameMechanicType,
  statusBadgeKinds,
} from './editor/types';
import { ActivityMetadataSection } from './editor/ActivityMetadataSection';
import {
  balanceExamWeights,
  buildActivityPayload,
  buildExamPayloadItems,
  buildFillBlankPayloadItems,
  buildSentencePromptWithMarkers,
  generateUuid,
  parseInitialDragDrop,
  parseInitialExamItems,
  parseInitialFillBlankItems,
  parseInitialMatchPairs,
  parseInitialMemory,
  parseInitialOqQuestions,
  parseInitialOrderWordsSentences,
  parseInitialTimedChoice,
  removeBlankFromFriendlyPrompt,
  toFriendlyBlankPrompt,
} from './editor/activity-editor-helpers';
import { FillBlankExamEditor } from './editor/FillBlankExamEditor';
import { OpenQuestionEditor, SpeakingEditor } from './editor/OpenQuestionSpeakingEditor';
import { GameEditor } from './editor/GameEditor';
import { ActivityPreviewModal } from './editor/ActivityPreviewModal';
import styles from './activity-editor.module.css';

export type { FormOption, FormBlank, FormSentenceItem };
export {
  generateUuid,
  toFriendlyBlankPrompt,
  removeBlankFromFriendlyPrompt,
  buildSentencePromptWithMarkers,
  parseInitialFillBlankItems,
  parseInitialExamItems,
  balanceExamWeights,
  buildFillBlankPayloadItems,
  buildExamPayloadItems,
};

interface MutationPayload {
  title: string;
  type: ActivityType;
  level: Level;
  config: unknown;
  answerKey: unknown;
  expectedDurationSeconds: number | null;
  minPlausibleSeconds: number | null;
}

export function ActivityEditorComponent({
  initialActivity,
  onActivityUpdated,
}: ActivityEditorProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const isEditing = Boolean(initialActivity?.id);
  const initialCfg = initialActivity?.config;
  const initialAk = initialActivity?.answerKey;
  const rawMechanic = getStringProp(initialCfg, 'mechanic', 'match');
  const initialMechanic: GameMechanicType = isGameMechanicType(rawMechanic) ? rawMechanic : 'match';

  // Core metadata
  const [title, setTitle] = useState(initialActivity?.title ?? '');
  const [level, setLevel] = useState<Level>(initialActivity?.level ?? Level.A1);
  const [type, setType] = useState<ActivityType>(
    initialActivity?.type ?? ActivityType.fill_blank,
  );
  const [currentStatus, setCurrentStatus] = useState<ActivityStatus>(
    initialActivity?.status ?? ActivityStatus.draft,
  );
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<'kids' | 'teens'>('kids');
  const [gameMechanic, setGameMechanic] = useState<GameMechanicType>(
    initialActivity?.type === ActivityType.game ? initialMechanic : 'order_words',
  );

  // Durations
  const [expectedDuration, setExpectedDuration] = useState<string>(
    initialActivity?.expectedDurationSeconds?.toString() ?? '',
  );
  const [minPlausible, setMinPlausible] = useState<string>(
    initialActivity?.minPlausibleSeconds?.toString() ?? '',
  );

  // Fill Blank / Exam
  const [fbInstructions, setFbInstructions] = useState(
    getStringProp(initialCfg, 'instructions', ''),
  );
  const [fbItems, setFbItems] = useState<FormSentenceItem[]>(() =>
    parseInitialFillBlankItems(initialCfg, initialAk),
  );
  const [examItems, setExamItems] = useState<FormSentenceItem[]>(() =>
    parseInitialExamItems(initialCfg, initialAk),
  );

  const promptCursorRef = useRef<Map<string, { start: number; end: number }>>(new Map());

  const recordPromptCursor = (key: string, el: HTMLTextAreaElement) => {
    promptCursorRef.current.set(key, {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    });
  };

  const insertMarkerIntoPrompt = (key: string, currentPrompt: string, marker: string): string => {
    const saved = promptCursorRef.current.get(key);
    if (!saved) {
      return `${currentPrompt.trimEnd()} ${marker}`.trim();
    }
    const start = Math.max(0, Math.min(saved.start, currentPrompt.length));
    const end = Math.max(start, Math.min(saved.end, currentPrompt.length));
    const before = currentPrompt.slice(0, start);
    const after = currentPrompt.slice(end);
    const needSpaceBefore = before.length > 0 && !/\s$/.test(before);
    const needSpaceAfter = after.length > 0 && !/^[\s.,!?;:)]/.test(after);
    const inserted = `${before}${needSpaceBefore ? ' ' : ''}${marker}${needSpaceAfter ? ' ' : ''}${after}`;
    const nextPos = before.length + (needSpaceBefore ? 1 : 0) + marker.length;
    promptCursorRef.current.set(key, { start: nextPos, end: nextPos });
    return inserted;
  };

  const hasFriendlyBlankMarker = (prompt: string, blankIdx: number, blankId: string): boolean => {
    const num = blankIdx + 1;
    const friendlyRe = new RegExp(String.raw`\[(?:espacio|hueco)\s*${num}\]`, 'i');
    return friendlyRe.test(prompt) || prompt.includes(`{{${blankId}}}`);
  };

  const createDefaultBlank = (): FormBlank => {
    const blankId = generateUuid();
    const opt1Id = generateUuid();
    const opt2Id = generateUuid();
    return {
      id: blankId,
      options: [
        { id: opt1Id, text: '' },
        { id: opt2Id, text: '' },
      ],
      correctOptionId: opt1Id,
    };
  };

  const createDefaultSentence = (weight?: string): FormSentenceItem => {
    const b = createDefaultBlank();
    return {
      id: generateUuid(),
      prompt: 'The cat [espacio 1] sleeping.',
      blanks: [b],
      ...(weight !== undefined ? { weight } : {}),
    };
  };

  const updateSentenceList = (
    isExam: boolean,
    updater: (prev: FormSentenceItem[]) => FormSentenceItem[],
  ) => {
    if (isExam) setExamItems(updater);
    else setFbItems(updater);
  };

  const handleAddBlank = (itemIdx: number, isExam: boolean) => {
    const newBlank = createDefaultBlank();
    const cursorKey = `${isExam ? 'exam' : 'fb'}-${itemIdx}`;
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        const marker = `[espacio ${it.blanks.length + 1}]`;
        return {
          ...it,
          blanks: [...it.blanks, newBlank],
          prompt: insertMarkerIntoPrompt(cursorKey, it.prompt, marker),
        };
      }),
    );
  };

  const handleInsertBlankMarker = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    const cursorKey = `${isExam ? 'exam' : 'fb'}-${itemIdx}`;
    const marker = `[espacio ${blankIdx + 1}]`;
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) =>
        idx === itemIdx ? { ...it, prompt: insertMarkerIntoPrompt(cursorKey, it.prompt, marker) } : it,
      ),
    );
  };

  const handleRemoveBlank = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        const targetBlank = it.blanks[blankIdx];
        return {
          ...it,
          blanks: it.blanks.filter((_, bI) => bI !== blankIdx),
          prompt: removeBlankFromFriendlyPrompt(it.prompt, blankIdx, targetBlank?.id),
        };
      }),
    );
  };

  const handleAddOption = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    const newOpt: FormOption = { id: generateUuid(), text: '' };
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        return {
          ...it,
          blanks: it.blanks.map((b, bI) =>
            bI === blankIdx && b.options.length < 6 ? { ...b, options: [...b.options, newOpt] } : b,
          ),
        };
      }),
    );
  };

  const handleRemoveOption = (itemIdx: number, blankIdx: number, optIdx: number, isExam: boolean) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        return {
          ...it,
          blanks: it.blanks.map((b, bI) => {
            if (bI !== blankIdx || b.options.length <= 2) return b;
            const targetOpt = b.options[optIdx];
            const updatedOptions = b.options.filter((_, oI) => oI !== optIdx);
            const correctId =
              targetOpt && b.correctOptionId === targetOpt.id
                ? (updatedOptions[0]?.id ?? '')
                : b.correctOptionId;
            return { ...b, options: updatedOptions, correctOptionId: correctId };
          }),
        };
      }),
    );
  };

  const handleOptionTextChange = (
    itemIdx: number,
    blankIdx: number,
    optIdx: number,
    text: string,
    isExam: boolean,
  ) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        return {
          ...it,
          blanks: it.blanks.map((b, bI) =>
            bI === blankIdx
              ? { ...b, options: b.options.map((o, oI) => (oI === optIdx ? { ...o, text } : o)) }
              : b,
          ),
        };
      }),
    );
  };

  const handleCorrectOptionChange = (
    itemIdx: number,
    blankIdx: number,
    optId: string,
    isExam: boolean,
  ) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => {
        if (idx !== itemIdx) return it;
        return {
          ...it,
          blanks: it.blanks.map((b, bI) => (bI === blankIdx ? { ...b, correctOptionId: optId } : b)),
        };
      }),
    );
  };

  const handlePromptChange = (itemIdx: number, prompt: string, isExam: boolean) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => (idx === itemIdx ? { ...it, prompt } : it)),
    );
  };

  // Open Question
  const [oqInstructions, setOqInstructions] = useState(
    getStringProp(initialCfg, 'instructions', ''),
  );
  const [oqQuestions, setOqQuestions] = useState<OqQuestionItem[]>(() =>
    parseInitialOqQuestions(initialCfg),
  );

  // Speaking
  const [spPrompt, setSpPrompt] = useState(
    getStringProp(
      initialCfg,
      'prompt',
      'Introduce yourself in 30 seconds: say your name, age, and favorite hobby.',
    ),
  );
  const [spExampleUrl, setSpExampleUrl] = useState(getStringProp(initialCfg, 'exampleUrl', ''));
  const [spMaxDuration, setSpMaxDuration] = useState(
    getStringProp(initialCfg, 'maxDurationSeconds', '120'),
  );

  // Game mechanics states
  const [orderWordsSentences, setOrderWordsSentences] = useState<
    Array<{ id: string; text: string }>
  >(() => parseInitialOrderWordsSentences(initialCfg));
  const [matchPairs, setMatchPairs] = useState(() => parseInitialMatchPairs(initialCfg, initialAk));
  const initialDd = parseInitialDragDrop(initialCfg, initialAk);
  const [dragTargets, setDragTargets] = useState(initialDd.targets);
  const [dragObjects, setDragObjects] = useState(initialDd.objects);
  const [memoryPairs, setMemoryPairs] = useState(() => parseInitialMemory(initialCfg, initialAk));
  const initialTc = parseInitialTimedChoice(initialCfg, initialAk);
  const [timedChoiceLimit, setTimedChoiceLimit] = useState(initialTc.timeLimit);
  const [timedQuestions, setTimedQuestions] = useState(initialTc.questions);

  // UI state
  const [draftId, setDraftId] = useState<string | null>(initialActivity?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [weightsAdjustedNotice, setWeightsAdjustedNotice] = useState(false);
  const [hasAttemptsConflict, setHasAttemptsConflict] = useState(false);
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (error) {
      alertRef.current?.focus();
    }
  }, [error]);

  const buildPayload = (options?: { allowFallbackTitle?: boolean }) =>
    buildActivityPayload(
      {
        title,
        type,
        level,
        expectedDuration,
        minPlausible,
        fbInstructions,
        fbItems,
        examItems,
        oqInstructions,
        oqQuestions,
        spPrompt,
        spExampleUrl,
        spMaxDuration,
        gameMechanic,
        orderWordsSentences,
        matchPairs,
        dragTargets,
        dragObjects,
        memoryPairs,
        timedChoiceLimit,
        timedQuestions,
      },
      options,
    );

  const patchPayloadBody = (payload: MutationPayload) =>
    JSON.stringify({
      title: payload.title,
      level: payload.level,
      config: payload.config,
      answerKey: payload.answerKey,
      expectedDurationSeconds: payload.expectedDurationSeconds,
      minPlausibleSeconds: payload.minPlausibleSeconds,
    });

  const saveMutation = useMutation({
    mutationFn: async (payload: MutationPayload) => {
      const targetId = initialActivity?.id ?? draftId;
      if (targetId) {
        return apiFetch<ActivityEditor>(`/api/v1/activities/${targetId}`, {
          method: 'PATCH',
          body: patchPayloadBody(payload),
          schema: ActivityEditorSchema,
        });
      }
      return apiFetch<ActivityEditor>('/api/v1/activities', {
        method: 'POST',
        body: JSON.stringify(payload),
        schema: ActivityEditorSchema,
      });
    },
    onSuccess: (data) => {
      setDraftId(data.id);
      setCurrentStatus(data.status);
      onActivityUpdated?.(data);
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      queryClient.setQueryData(['teacher', 'activity', data.id], data);
      if (initialActivity?.id) {
        setSuccess('Actividad guardada correctamente');
      } else {
        setSuccess('Borrador guardado correctamente');
        router.push(`/actividades/${data.id}`);
      }
      if (data.weightsAdjusted) setWeightsAdjustedNotice(true);
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setHasAttemptsConflict(err.code === 'ACTIVITY_HAS_ATTEMPTS');
        setError(err.message);
      } else if (err instanceof Error) {
        setHasAttemptsConflict(false);
        setError(err.message);
      } else {
        setHasAttemptsConflict(false);
        setError('Error al guardar la actividad');
      }
    },
  });

  const publishMutation = useMutation({
    mutationFn: async (payload?: MutationPayload) => {
      if (isEditing && initialActivity?.id) {
        return apiFetch<ActivityEditor>(`/api/v1/activities/${initialActivity.id}/publish`, {
          method: 'POST',
          schema: ActivityEditorSchema,
        });
      }
      let targetId = draftId;
      let savedWeightsAdjusted = false;
      if (targetId && payload) {
        const updated = await apiFetch<ActivityEditor>(`/api/v1/activities/${targetId}`, {
          method: 'PATCH',
          body: patchPayloadBody(payload),
          schema: ActivityEditorSchema,
        });
        savedWeightsAdjusted = updated.weightsAdjusted;
      } else if (payload) {
        const created = await apiFetch<ActivityEditor>('/api/v1/activities', {
          method: 'POST',
          body: JSON.stringify(payload),
          schema: ActivityEditorSchema,
        });
        targetId = created.id;
        savedWeightsAdjusted = created.weightsAdjusted;
        setDraftId(created.id);
        queryClient.setQueryData(['teacher', 'activity', created.id], created);
      }
      if (!targetId) {
        throw new Error('No fue posible determinar el identificador de la actividad');
      }
      const published = await apiFetch<ActivityEditor>(`/api/v1/activities/${targetId}/publish`, {
        method: 'POST',
        schema: ActivityEditorSchema,
      });
      return {
        ...published,
        weightsAdjusted: published.weightsAdjusted || savedWeightsAdjusted,
      };
    },
    onSuccess: (published) => {
      setDraftId(published.id);
      setCurrentStatus(ActivityStatus.published);
      setHasAttemptsConflict(false);
      onActivityUpdated?.(published);
      queryClient.setQueryData(['teacher', 'activity', published.id], published);
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      if (published.weightsAdjusted) setWeightsAdjustedNotice(true);
      setSuccess('¡Actividad publicada exitosamente! Ya está disponible en el catálogo.');
      if (!initialActivity?.id) {
        router.push(`/actividades/${published.id}`);
      } else {
        router.refresh();
      }
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        setError(
          err.code === 'EXAM_MIN_ITEMS'
            ? 'Un examen debe tener al menos 2 oraciones para ser publicado.'
            : err.message,
        );
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Error al publicar la actividad');
      }
    },
  });

  const restoreMutation = useMutation({
    mutationFn: async (id: string) =>
      apiFetch<ActivityEditor>(`/api/v1/activities/${id}/restore`, {
        method: 'POST',
        schema: ActivityEditorSchema,
      }),
    onSuccess: (restored) => {
      setCurrentStatus(restored.status);
      setHasAttemptsConflict(false);
      onActivityUpdated?.(restored);
      if (initialActivity?.id) {
        queryClient.setQueryData(['teacher', 'activity', initialActivity.id], restored);
      }
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      setSuccess('Actividad restaurada al catálogo. Ya puedes editarla.');
      router.refresh();
    },
    onError: (err: unknown) => {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'No se pudo restaurar la actividad',
      );
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async (id: string) =>
      apiFetch<ActivityEditor>(`/api/v1/activities/${id}/duplicate`, {
        method: 'POST',
        schema: ActivityEditorSchema,
      }),
    onSuccess: (duplicated) => {
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      router.push(`/actividades/${duplicated.id}`);
    },
    onError: (err: unknown) => {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'No se pudo duplicar la actividad',
      );
    },
  });

  const isArchived = isEditing && currentStatus === ActivityStatus.archived;
  const isSaving =
    saveMutation.isPending ||
    publishMutation.isPending ||
    restoreMutation.isPending ||
    duplicateMutation.isPending;

  const handleSave = () => {
    setError(null);
    setSuccess(null);
    setWeightsAdjustedNotice(false);
    setHasAttemptsConflict(false);
    try {
      saveMutation.mutate(buildPayload());
    } catch (err: unknown) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Error al guardar la actividad',
      );
    }
  };

  const handlePublish = () => {
    setError(null);
    setSuccess(null);
    setWeightsAdjustedNotice(false);
    setHasAttemptsConflict(false);
    if (isEditing && initialActivity?.id) {
      if (type === ActivityType.exam && examItems.length < 2) {
        setError('Un examen debe tener al menos 2 oraciones para ser publicado.');
        return;
      }
      publishMutation.mutate(undefined);
      return;
    }
    try {
      const payload = buildPayload();
      if (type === ActivityType.exam && examItems.length < 2) {
        setError('Un examen debe tener al menos 2 oraciones para ser publicado.');
        return;
      }
      publishMutation.mutate(payload);
    } catch (err: unknown) {
      setError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Error al publicar la actividad',
      );
    }
  };

  const handleRestore = () => {
    if (!initialActivity?.id) return;
    setError(null);
    setSuccess(null);
    setHasAttemptsConflict(false);
    restoreMutation.mutate(initialActivity.id);
  };

  const handleDuplicate = () => {
    if (!initialActivity?.id) return;
    setError(null);
    setSuccess(null);
    duplicateMutation.mutate(initialActivity.id);
  };

  const examTotalWeight = examItems.reduce(
    (acc, it) => acc + (parseFloat(it.weight || '0') || 0),
    0,
  );
  const examWeightFormatted = examTotalWeight.toFixed(1).replace('.', ',');
  const examNormalizedItems = (() => {
    if (type !== ActivityType.exam || examItems.length === 0 || examTotalWeight <= 0) {
      return null;
    }
    const itemsWithNumericWeight = examItems.map((it, idx) => {
      const parsed = parseFloat(it.weight || '0');
      return {
        id: it.id || `exam-item-${idx}`,
        weight: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
      };
    });
    const sum = itemsWithNumericWeight.reduce((acc, it) => acc + it.weight, 0);
    return sum <= 0 ? null : normalizeExamWeights(itemsWithNumericWeight);
  })();

  return (
    <div
      className={
        type === ActivityType.exam ? `${styles.container} ${styles.containerExam}` : styles.container
      }
    >
      <div className={styles.topBar}>
        <Link href="/actividades" className={styles.backLink}>
          <ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />
          Volver a actividades
        </Link>
        <nav aria-label="Migas de pan de la actividad" className={styles.breadcrumbNav}>
          <Link href="/actividades" className={styles.breadcrumbLink}>
            Actividades
          </Link>
          <span aria-hidden="true">/</span>
          <span
            lang={isEditing && title ? 'en' : undefined}
            className={styles.breadcrumbCurrent}
          >
            {isEditing ? title || 'Sin título' : 'Nueva actividad'}
          </span>
        </nav>
      </div>

      <header className={styles.headerBlock}>
        <h1 id="activity-editor-heading" className={styles.title}>
          {isEditing ? 'Editor de actividad' : 'Nueva actividad'}
        </h1>
        {!isEditing && (
          <p className={styles.subtitle}>
            Diseña y publica actividades MCER (A1–B2) en menos de 10 minutos sin editar código.
          </p>
        )}
        {isEditing && title && (
          <p lang="en" className={styles.activitySubtitle}>
            {title}
          </p>
        )}
        <div className={styles.metaBadgeRow}>
          <TeacherStatusBadge kind={statusBadgeKinds[currentStatus]} />
          <span className={styles.typePill}>{activityTypeLabels[type]}</span>
          {isEditing && (
            <span className={styles.versionText}>
              Versión {initialActivity?.version ?? 1}
            </span>
          )}
        </div>
      </header>

      {isEditing && currentStatus === ActivityStatus.published && (
        <div className={styles.calloutBanner} role="note">
          <div className={styles.bannerLead}>
            <Info size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>
              Esta actividad está publicada. Los cambios guardados aplican únicamente a nuevos
              inicios sin alterar entregas cerradas ni calificadas, conservando los identificadores
              de cada ítem y hueco. Si ya existen intentos de alumnos, deberás duplicarla para
              crear una nueva versión editable.
            </p>
          </div>
        </div>
      )}

      {isArchived && (
        <div className={styles.archivedBanner} role="note">
          <div className={styles.bannerLead}>
            <Archive size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>
              Esta actividad está archivada y no admite edición directa. Restáurala al catálogo
              desde el pie de acciones o regresa al listado de actividades.
            </p>
          </div>
          <div className={styles.bannerActions}>
            <Link href="/actividades" className={styles.secondaryButton}>
              Ir al catálogo
            </Link>
          </div>
        </div>
      )}

      {error && (
        <div ref={alertRef} tabIndex={-1} role="alert" className={styles.errorBanner}>
          <div className={styles.bannerLead}>
            <CircleAlert size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>{error}</p>
          </div>
          {hasAttemptsConflict && isEditing && initialActivity?.id && (
            <div className={styles.bannerActions}>
              <button
                type="button"
                onClick={handleDuplicate}
                disabled={isSaving}
                className={styles.secondaryButton}
              >
                <Copy size={16} strokeWidth={1.75} aria-hidden="true" />
                {duplicateMutation.isPending ? 'Duplicando…' : 'Duplicar actividad'}
              </button>
            </div>
          )}
        </div>
      )}

      {success && (
        <div role="status" className={styles.successBanner}>
          <div className={styles.bannerLead}>
            <CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>{success}</p>
          </div>
        </div>
      )}

      {weightsAdjustedNotice && (
        <div role="status" className={styles.calloutBanner}>
          <div className={styles.bannerLead}>
            <Info size={18} strokeWidth={1.75} aria-hidden="true" />
            <p className={styles.bannerText}>
              Los pesos de las oraciones del examen fueron ajustados automáticamente en décimas
              para sumar exactamente 100,0 %.
            </p>
          </div>
        </div>
      )}

      <fieldset disabled={isArchived} className={styles.editorFieldset}>
        <ActivityMetadataSection
          isEditing={isEditing}
          type={type}
          onTypeChange={(nextType) => {
            setType(nextType);
            setError(null);
          }}
          gameMechanic={gameMechanic}
          onGameMechanicChange={setGameMechanic}
          title={title}
          onTitleChange={setTitle}
          level={level}
          onLevelChange={setLevel}
          expectedDuration={expectedDuration}
          onExpectedDurationChange={setExpectedDuration}
          minPlausible={minPlausible}
          onMinPlausibleChange={setMinPlausible}
        />

        <section className={styles.card} aria-labelledby="editor-activity-content">
          <h2 id="editor-activity-content" className={styles.cardTitle}>
            Contenido de la actividad
          </h2>

          {type === ActivityType.fill_blank && (
            <FillBlankExamEditor
              isExam={false}
              instructions={fbInstructions}
              onInstructionsChange={setFbInstructions}
              items={fbItems}
              onAddSentence={() => setFbItems([...fbItems, createDefaultSentence()])}
              onRemoveSentence={(idx) => setFbItems(fbItems.filter((_, i) => i !== idx))}
              recordPromptCursor={recordPromptCursor}
              hasFriendlyBlankMarker={hasFriendlyBlankMarker}
              onPromptChange={(itemIdx, prompt) => handlePromptChange(itemIdx, prompt, false)}
              onAddBlank={(itemIdx) => handleAddBlank(itemIdx, false)}
              onInsertBlankMarker={(itemIdx, blankIdx) => handleInsertBlankMarker(itemIdx, blankIdx, false)}
              onRemoveBlank={(itemIdx, blankIdx) => handleRemoveBlank(itemIdx, blankIdx, false)}
              onAddOption={(itemIdx, blankIdx) => handleAddOption(itemIdx, blankIdx, false)}
              onRemoveOption={(itemIdx, blankIdx, optIdx) =>
                handleRemoveOption(itemIdx, blankIdx, optIdx, false)
              }
              onOptionTextChange={(itemIdx, blankIdx, optIdx, text) =>
                handleOptionTextChange(itemIdx, blankIdx, optIdx, text, false)
              }
              onCorrectOptionChange={(itemIdx, blankIdx, optId) =>
                handleCorrectOptionChange(itemIdx, blankIdx, optId, false)
              }
            />
          )}

          {type === ActivityType.exam && (
            <FillBlankExamEditor
              isExam={true}
              instructions={fbInstructions}
              onInstructionsChange={setFbInstructions}
              items={examItems}
              onAddSentence={() => {
                const newItems = [...examItems, createDefaultSentence('0')];
                setExamItems(balanceExamWeights(newItems));
              }}
              onRemoveSentence={(idx) => {
                const filtered = examItems.filter((_, i) => i !== idx);
                setExamItems(balanceExamWeights(filtered));
              }}
              onWeightChange={(idx, value) =>
                setExamItems(examItems.map((it, i) => (i === idx ? { ...it, weight: value } : it)))
              }
              onBalanceWeights={() => setExamItems(balanceExamWeights(examItems))}
              examWeightFormatted={examWeightFormatted}
              examNormalizedItems={examNormalizedItems}
              recordPromptCursor={recordPromptCursor}
              hasFriendlyBlankMarker={hasFriendlyBlankMarker}
              onPromptChange={(itemIdx, prompt) => handlePromptChange(itemIdx, prompt, true)}
              onAddBlank={(itemIdx) => handleAddBlank(itemIdx, true)}
              onInsertBlankMarker={(itemIdx, blankIdx) => handleInsertBlankMarker(itemIdx, blankIdx, true)}
              onRemoveBlank={(itemIdx, blankIdx) => handleRemoveBlank(itemIdx, blankIdx, true)}
              onAddOption={(itemIdx, blankIdx) => handleAddOption(itemIdx, blankIdx, true)}
              onRemoveOption={(itemIdx, blankIdx, optIdx) =>
                handleRemoveOption(itemIdx, blankIdx, optIdx, true)
              }
              onOptionTextChange={(itemIdx, blankIdx, optIdx, text) =>
                handleOptionTextChange(itemIdx, blankIdx, optIdx, text, true)
              }
              onCorrectOptionChange={(itemIdx, blankIdx, optId) =>
                handleCorrectOptionChange(itemIdx, blankIdx, optId, true)
              }
            />
          )}

          {type === ActivityType.open_question && (
            <OpenQuestionEditor
              instructions={oqInstructions}
              onInstructionsChange={setOqInstructions}
              questions={oqQuestions}
              onQuestionsChange={setOqQuestions}
            />
          )}

          {type === ActivityType.speaking && (
            <SpeakingEditor
              prompt={spPrompt}
              onPromptChange={setSpPrompt}
              exampleUrl={spExampleUrl}
              onExampleUrlChange={setSpExampleUrl}
              maxDuration={spMaxDuration}
              onMaxDurationChange={setSpMaxDuration}
            />
          )}

          {type === ActivityType.game && (
            <GameEditor
              isEditing={isEditing}
              gameMechanic={gameMechanic}
              onGameMechanicChange={setGameMechanic}
              orderWordsSentences={orderWordsSentences}
              onOrderWordsChange={setOrderWordsSentences}
              matchPairs={matchPairs}
              onMatchPairsChange={setMatchPairs}
              dragTargets={dragTargets}
              onDragTargetsChange={setDragTargets}
              dragObjects={dragObjects}
              onDragObjectsChange={setDragObjects}
              memoryPairs={memoryPairs}
              onMemoryPairsChange={setMemoryPairs}
              timedChoiceLimit={timedChoiceLimit}
              onTimedChoiceLimitChange={setTimedChoiceLimit}
              timedQuestions={timedQuestions}
              onTimedQuestionsChange={setTimedQuestions}
            />
          )}
        </section>
      </fieldset>

      <div className={styles.stickyFooter}>
        <div className={styles.footerGroup}>
          <button
            type="button"
            onClick={() => setIsPreviewOpen(true)}
            className={styles.secondaryButton}
          >
            <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>
              {!isEditing && type === ActivityType.game ? 'Probar vista previa' : 'Previsualizar'}
            </span>
          </button>
        </div>

        <div className={styles.footerGroup}>
          {isArchived ? (
            <>
              <Link href="/actividades" className={styles.secondaryButton}>
                Volver al catálogo
              </Link>
              <button
                type="button"
                onClick={handleRestore}
                disabled={isSaving}
                className={styles.primaryButton}
              >
                <RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />
                {restoreMutation.isPending ? 'Restaurando…' : 'Restaurar al catálogo'}
              </button>
            </>
          ) : isEditing ? (
            <>
              {currentStatus === ActivityStatus.draft && (
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={isSaving}
                  className={styles.publishButton}
                >
                  {publishMutation.isPending ? 'Publicando…' : 'Publicar actividad'}
                </button>
              )}

              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className={styles.primaryButton}
              >
                {saveMutation.isPending ? 'Guardando cambios…' : 'Guardar cambios'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className={styles.secondaryButton}
              >
                {saveMutation.isPending ? 'Guardando borrador…' : 'Guardar borrador'}
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={isSaving}
                className={styles.primaryButton}
              >
                {publishMutation.isPending ? 'Publicando…' : 'Publicar actividad'}
              </button>
            </>
          )}
        </div>
      </div>

      <ActivityPreviewModal
        isOpen={isPreviewOpen}
        onClose={() => setIsPreviewOpen(false)}
        previewTheme={previewTheme}
        onPreviewThemeChange={setPreviewTheme}
        type={type}
        level={level}
        title={title}
        fbItems={fbItems}
        examItems={examItems}
        oqInstructions={oqInstructions}
        oqQuestions={oqQuestions}
        spPrompt={spPrompt}
        spMaxDuration={spMaxDuration}
        gameMechanic={gameMechanic}
        buildPreviewPayload={() => buildPayload({ allowFallbackTitle: true })}
      />
    </div>
  );
}
