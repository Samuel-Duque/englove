'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  Copy,
  Eye,
  Info,
  RotateCcw,
  Shuffle,
  X,
} from 'lucide-react';
import {
  ActivityMediaSupport,
  ActivityType,
  ActivityStatus,
  Level,
  ActivityEditor,
  ActivityEditorSchema,
  SkillTag,
  StructuredRubric,
  UnitListResponseSchema,
  normalizeExamWeights,
  type UnitListResponse,
} from '@upward-english/shared';
import { apiFetch, ApiError } from '../../../lib/api';
import { mapActivityImageErrorMessage } from '../../../lib/activity-image-upload';
import { mapActivityAudioErrorMessage } from '../../../lib/activity-audio-upload';
import { mapUnitErrorMessage } from '../../../lib/unit-errors';
import {
  clearConversionWarnings,
  getConversionWarnings,
  isConvertibleGameMechanic,
} from '../../../lib/game-conversion-ui';
import { ConvertGameModal } from './convert-game-modal';
import { TeacherStatusBadge } from '../../../components/teacher-editorial';
import { ACTIVITY_TYPE_LABELS as activityTypeLabels } from '../../../lib/activity-labels';
import {
  ActivityEditorProps,
  FormBlank,
  FormOption,
  FormSentenceItem,
  GameMechanicType,
  ListeningFormQuestion,
  OqQuestionItem,
  OrderWordsSentenceItem,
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
  countNonGameActivityMedia,
  generateUuid,
  parseInitialDragDrop,
  parseInitialExamItems,
  parseInitialFillBlankItems,
  parseInitialGameInstructions,
  parseInitialHeaderMedia,
  parseInitialListeningData,
  parseInitialMatchPairs,
  parseInitialMemory,
  parseInitialOqQuestions,
  parseInitialOrderWordsSentences,
  parseInitialShowRubricToStudent,
  parseInitialStructuredRubric,
  parseInitialTimedChoice,
  removeBlankFromFriendlyPrompt,
  toFriendlyBlankPrompt,
} from './editor/activity-editor-helpers';
import { FillBlankExamEditor } from './editor/FillBlankExamEditor';
import { OpenQuestionEditor, SpeakingEditor } from './editor/OpenQuestionSpeakingEditor';
import { ListeningEditor } from './editor/ListeningEditor';
import { GameEditor } from './editor/GameEditor';
import { ActivityPreviewModal } from './editor/ActivityPreviewModal';
import {
  SavedCursorRange,
  addBlankToSentenceItem,
  addOptionInSentenceList,
  createDefaultBlank,
  createDefaultSentence,
  hasFriendlyBlankMarker,
  insertMarkerInSentenceList,
  removeBlankInSentenceList,
  removeOptionInSentenceList,
  updateCorrectOptionInSentenceList,
  updateOptionTextInSentenceList,
} from './editor/sentence-ops';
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
  unitId: string | null;
  skillTags: SkillTag[];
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
  const [unitId, setUnitId] = useState<string | null>(initialActivity?.unit?.id ?? null);
  const [skillTags, setSkillTags] = useState<SkillTag[]>(initialActivity?.skillTags ?? []);
  const [unitClearedNotice, setUnitClearedNotice] = useState<string | null>(null);
  const [type, setType] = useState<ActivityType>(
    initialActivity?.type ?? ActivityType.fill_blank,
  );

  const unitsQuery = useQuery({
    queryKey: ['teacher', 'units', 'active', level],
    queryFn: ({ signal }) =>
      apiFetch<UnitListResponse>(`/api/v1/units?level=${encodeURIComponent(level)}`, {
        schema: UnitListResponseSchema,
        signal,
      }),
  });
  const unitOptions = unitsQuery.data?.items ?? [];

  const handleLevelChange = (nextLevel: Level) => {
    setLevel(nextLevel);
    if (nextLevel !== level && unitId !== null) {
      setUnitId(null);
      setUnitClearedNotice('Se quitó la unidad porque pertenece al nivel anterior.');
    }
  };
  const [currentStatus, setCurrentStatus] = useState<ActivityStatus>(
    initialActivity?.status ?? ActivityStatus.draft,
  );
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTheme, setPreviewTheme] = useState<'kids' | 'teens'>('kids');
  const [isConvertModalOpen, setIsConvertModalOpen] = useState(false);
  const [conversionWarnings, setConversionWarnings] = useState<string[]>(() =>
    initialActivity?.id ? getConversionWarnings(initialActivity.id) : [],
  );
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
  const [headerMedia, setHeaderMedia] = useState<ActivityMediaSupport | undefined>(() =>
    initialActivity?.type !== ActivityType.game
      ? parseInitialHeaderMedia(initialCfg)
      : undefined,
  );
  const [fbItems, setFbItems] = useState<FormSentenceItem[]>(() =>
    parseInitialFillBlankItems(initialCfg, initialAk),
  );
  const [examItems, setExamItems] = useState<FormSentenceItem[]>(() =>
    parseInitialExamItems(initialCfg, initialAk),
  );

  const promptCursorRef = useRef<Map<string, SavedCursorRange>>(new Map());

  const recordPromptCursor = (key: string, el: HTMLTextAreaElement) => {
    promptCursorRef.current.set(key, {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    });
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
        const { item, nextCursor } = addBlankToSentenceItem(
          it,
          newBlank,
          promptCursorRef.current.get(cursorKey),
        );
        if (nextCursor) promptCursorRef.current.set(cursorKey, nextCursor);
        return item;
      }),
    );
  };

  const handleInsertBlankMarker = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    const cursorKey = `${isExam ? 'exam' : 'fb'}-${itemIdx}`;
    updateSentenceList(isExam, (prev) =>
      insertMarkerInSentenceList(
        prev,
        itemIdx,
        blankIdx,
        promptCursorRef.current.get(cursorKey),
        (nextCursor) => promptCursorRef.current.set(cursorKey, nextCursor),
      ),
    );
  };

  const handleRemoveBlank = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    updateSentenceList(isExam, (prev) => removeBlankInSentenceList(prev, itemIdx, blankIdx));
  };

  const handleAddOption = (itemIdx: number, blankIdx: number, isExam: boolean) => {
    const newOpt: FormOption = { id: generateUuid(), text: '' };
    updateSentenceList(isExam, (prev) => addOptionInSentenceList(prev, itemIdx, blankIdx, newOpt));
  };

  const handleRemoveOption = (itemIdx: number, blankIdx: number, optIdx: number, isExam: boolean) => {
    updateSentenceList(isExam, (prev) => removeOptionInSentenceList(prev, itemIdx, blankIdx, optIdx));
  };

  const handleOptionTextChange = (
    itemIdx: number,
    blankIdx: number,
    optIdx: number,
    text: string,
    isExam: boolean,
  ) => {
    updateSentenceList(isExam, (prev) =>
      updateOptionTextInSentenceList(prev, itemIdx, blankIdx, optIdx, text),
    );
  };

  const handleCorrectOptionChange = (
    itemIdx: number,
    blankIdx: number,
    optId: string,
    isExam: boolean,
  ) => {
    updateSentenceList(isExam, (prev) =>
      updateCorrectOptionInSentenceList(prev, itemIdx, blankIdx, optId),
    );
  };

  const handlePromptChange = (itemIdx: number, prompt: string, isExam: boolean) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => (idx === itemIdx ? { ...it, prompt } : it)),
    );
  };

  const handleExplanationChange = (itemIdx: number, explanation: string, isExam: boolean) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => (idx === itemIdx ? { ...it, explanation } : it)),
    );
  };

  const handleSentenceMediaChange = (
    itemIdx: number,
    media: ActivityMediaSupport | undefined,
    isExam: boolean,
  ) => {
    updateSentenceList(isExam, (prev) =>
      prev.map((it, idx) => (idx === itemIdx ? { ...it, media } : it)),
    );
  };

  // Open Question
  const [oqInstructions, setOqInstructions] = useState(
    getStringProp(initialCfg, 'instructions', ''),
  );
  const [oqQuestions, setOqQuestions] = useState<OqQuestionItem[]>(() =>
    parseInitialOqQuestions(initialCfg),
  );
  // Listening (SPEC-23)
  const initialListening = parseInitialListeningData(initialCfg, initialAk);
  const [listeningInstructions, setListeningInstructions] = useState(
    initialActivity?.type === ActivityType.listening ? initialListening.instructions : '',
  );
  const [listeningMaxPlays, setListeningMaxPlays] = useState(
    initialActivity?.type === ActivityType.listening ? initialListening.maxPlays : '',
  );
  const [listeningTranscript, setListeningTranscript] = useState(
    initialActivity?.type === ActivityType.listening ? initialListening.transcript : '',
  );
  const [listeningShowTranscript, setListeningShowTranscript] = useState(
    initialActivity?.type === ActivityType.listening
      ? initialListening.showTranscriptAfterClose
      : false,
  );
  const [listeningQuestions, setListeningQuestions] = useState<ListeningFormQuestion[]>(
    () => initialListening.questions,
  );
  const [showListeningAudioWarning, setShowListeningAudioWarning] = useState(false);

  const activeMediaCounts =
    type === ActivityType.fill_blank
      ? countNonGameActivityMedia(headerMedia, fbItems)
      : type === ActivityType.exam
        ? countNonGameActivityMedia(headerMedia, examItems)
        : type === ActivityType.open_question
          ? countNonGameActivityMedia(headerMedia, oqQuestions)
          : type === ActivityType.listening
            ? countNonGameActivityMedia(headerMedia, listeningQuestions)
            : countNonGameActivityMedia(headerMedia, []);
  const [oqShowRubricToStudent, setOqShowRubricToStudent] = useState(() =>
    initialActivity?.type === ActivityType.open_question
      ? parseInitialShowRubricToStudent(initialCfg)
      : false,
  );
  const [oqStructuredRubric, setOqStructuredRubric] = useState<StructuredRubric | null>(() =>
    initialActivity?.type === ActivityType.open_question
      ? parseInitialStructuredRubric(initialCfg)
      : null,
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
  const [spRubric, setSpRubric] = useState(getStringProp(initialCfg, 'rubric', ''));
  const [spStructuredRubric, setSpStructuredRubric] = useState<StructuredRubric | null>(() =>
    initialActivity?.type === ActivityType.speaking
      ? parseInitialStructuredRubric(initialCfg)
      : null,
  );
  const [spShowRubricToStudent, setSpShowRubricToStudent] = useState(() =>
    initialActivity?.type === ActivityType.speaking
      ? parseInitialShowRubricToStudent(initialCfg)
      : false,
  );

  // Game mechanics states
  const [gameInstructions, setGameInstructions] = useState<string>(() =>
    initialActivity?.type === ActivityType.game
      ? parseInitialGameInstructions(initialCfg)
      : '',
  );
  const [orderWordsSentences, setOrderWordsSentences] = useState<OrderWordsSentenceItem[]>(() =>
    parseInitialOrderWordsSentences(initialCfg),
  );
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

  const buildPayload = (options?: { allowFallbackTitle?: boolean; forPreview?: boolean }) => ({
    ...buildActivityPayload(
      {
        title,
        type,
        level,
        expectedDuration,
        minPlausible,
        fbInstructions,
        headerMedia,
        fbItems,
        examItems,
        oqInstructions,
        oqQuestions,
        oqStructuredRubric,
        oqShowRubricToStudent,
        spPrompt,
        spExampleUrl,
        spMaxDuration,
        spRubric,
        spStructuredRubric,
        spShowRubricToStudent,
        listeningInstructions,
        listeningMaxPlays,
        listeningTranscript,
        listeningShowTranscriptAfterClose: listeningShowTranscript,
        listeningQuestions,
        gameMechanic,
        gameInstructions,
        orderWordsSentences,
        matchPairs,
        dragTargets,
        dragObjects,
        memoryPairs,
        timedChoiceLimit,
        timedQuestions,
      },
      options,
    ),
    unitId,
    skillTags,
  });

  const patchPayloadBody = (payload: MutationPayload) =>
    JSON.stringify({
      title: payload.title,
      level: payload.level,
      unitId: payload.unitId,
      skillTags: payload.skillTags,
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
      setUnitId(data.unit?.id ?? null);
      setUnitClearedNotice(null);
      onActivityUpdated?.(data);
      queryClient.invalidateQueries({ queryKey: ['teacher', 'activities'] });
      queryClient.invalidateQueries({ queryKey: ['teacher', 'units'] });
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
        setError(
          err.code === 'ACTIVITY_MEDIA_LIMIT_EXCEEDED' ||
            err.code === 'LISTENING_AUDIO_REQUIRED'
            ? mapActivityAudioErrorMessage(err.code, err.message)
            : err.code === 'INVALID_MEDIA_REFERENCE' ||
                err.code === 'IMAGE_FILE_TOO_LARGE' ||
                err.code === 'INVALID_MEDIA_FORMAT' ||
                err.code === 'MEDIA_NOT_AVAILABLE'
              ? mapActivityImageErrorMessage(err.code, err.message)
              : err.code.startsWith('UNIT_')
                ? mapUnitErrorMessage(err.code, err.message)
                : err.message,
        );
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
        if (err.code === 'LISTENING_AUDIO_REQUIRED') {
          setShowListeningAudioWarning(true);
        }
        setError(
          err.code === 'EXAM_MIN_ITEMS'
            ? 'Un examen debe tener al menos 2 oraciones para ser publicado.'
            : err.code === 'LISTENING_AUDIO_REQUIRED' ||
                err.code === 'ACTIVITY_MEDIA_LIMIT_EXCEEDED'
              ? mapActivityAudioErrorMessage(err.code, err.message)
              : err.code === 'INVALID_MEDIA_REFERENCE' ||
                  err.code === 'IMAGE_FILE_TOO_LARGE' ||
                  err.code === 'INVALID_MEDIA_FORMAT' ||
                  err.code === 'MEDIA_NOT_AVAILABLE'
                ? mapActivityImageErrorMessage(err.code, err.message)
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
      if (type === ActivityType.listening && !headerMedia?.audioAssetId) {
        setShowListeningAudioWarning(true);
        setError(mapActivityAudioErrorMessage('LISTENING_AUDIO_REQUIRED'));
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
      if (type === ActivityType.listening && !headerMedia?.audioAssetId) {
        setShowListeningAudioWarning(true);
        setError(mapActivityAudioErrorMessage('LISTENING_AUDIO_REQUIRED'));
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

  const publishedActivityId = initialActivity?.id || draftId;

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
        {isEditing && (
          <nav aria-label="Migas de pan de la actividad" className={styles.breadcrumbNav}>
            <Link href="/actividades" className={styles.breadcrumbLink}>
              Actividades
            </Link>
            <span aria-hidden="true">/</span>
            <span lang="en" className={styles.breadcrumbCurrent}>
              {title || 'Sin título'}
            </span>
          </nav>
        )}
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
              {type === ActivityType.game
                ? 'Esta actividad está publicada. Los microjuegos publicados quedan disponibles 24/7 para todos los alumnos y no se asignan a grupos. Los cambios guardados aplican únicamente a nuevos inicios sin alterar entregas cerradas ni calificadas; si ya existen intentos de alumnos, deberás duplicarla para crear una nueva versión editable.'
                : 'Esta actividad está publicada. Los cambios guardados aplican únicamente a nuevos inicios sin alterar entregas cerradas ni calificadas, conservando los identificadores de cada ítem y hueco. Si ya existen intentos de alumnos, deberás duplicarla para crear una nueva versión editable.'}
            </p>
          </div>
          {type !== ActivityType.game && publishedActivityId && (
            <div className={styles.bannerActions}>
              <Link
                href={`/asignaciones/nueva?activityId=${encodeURIComponent(publishedActivityId)}`}
                className={styles.primaryButton}
              >
                Asignar a un grupo
              </Link>
            </div>
          )}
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

      {conversionWarnings.length > 0 && (
        <div
          role="status"
          data-testid="teacher-game-convert-warnings"
          className={styles.calloutBanner}
        >
          <div className={styles.bannerLead}>
            <Info size={18} strokeWidth={1.75} aria-hidden="true" />
            <div className={styles.bannerText}>
              <p className="font-bold">Revisa estos ajustes antes de publicar el borrador:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                {conversionWarnings.map((warning, idx) => (
                  <li key={`${idx}-${warning.slice(0, 24)}`}>{warning}</li>
                ))}
              </ul>
            </div>
          </div>
          <div className={styles.bannerActions}>
            <button
              type="button"
              onClick={() => {
                if (initialActivity?.id) clearConversionWarnings(initialActivity.id);
                setConversionWarnings([]);
              }}
              aria-label="Cerrar avisos de conversión"
              className={styles.secondaryButton}
            >
              <X size={16} strokeWidth={2} aria-hidden="true" />
              Entendido
            </button>
          </div>
        </div>
      )}

      {isEditing &&
        initialActivity?.id &&
        type === ActivityType.game &&
        isConvertibleGameMechanic(gameMechanic) && (
          <div className="mb-4 flex justify-end">
            <button
              type="button"
              data-testid="teacher-game-convert-trigger"
              onClick={() => setIsConvertModalOpen(true)}
              className={styles.secondaryButton}
            >
              <Shuffle size={16} strokeWidth={1.75} aria-hidden="true" />
              Crear otro juego con este contenido
            </button>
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
          onLevelChange={handleLevelChange}
          unitId={unitId}
          onUnitChange={(nextUnitId) => {
            setUnitId(nextUnitId);
            setUnitClearedNotice(null);
          }}
          unitOptions={unitOptions}
          initialUnit={initialActivity?.unit ?? null}
          unitClearedNotice={unitClearedNotice}
          expectedDuration={expectedDuration}
          onExpectedDurationChange={setExpectedDuration}
          minPlausible={minPlausible}
          onMinPlausibleChange={setMinPlausible}
          skillTags={skillTags}
          onSkillTagsChange={setSkillTags}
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
              onExplanationChange={(itemIdx, explanation) =>
                handleExplanationChange(itemIdx, explanation, false)
              }
              activityId={draftId ?? initialActivity?.id ?? undefined}
              headerMedia={headerMedia}
              onHeaderMediaChange={setHeaderMedia}
              onItemMediaChange={(itemIdx, next) =>
                handleSentenceMediaChange(itemIdx, next, false)
              }
              totalImagesCount={activeMediaCounts.images}
              totalAudiosCount={activeMediaCounts.audios}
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
              onExplanationChange={(itemIdx, explanation) =>
                handleExplanationChange(itemIdx, explanation, true)
              }
              activityId={draftId ?? initialActivity?.id ?? undefined}
              headerMedia={headerMedia}
              onHeaderMediaChange={setHeaderMedia}
              onItemMediaChange={(itemIdx, next) =>
                handleSentenceMediaChange(itemIdx, next, true)
              }
              totalImagesCount={activeMediaCounts.images}
              totalAudiosCount={activeMediaCounts.audios}
            />
          )}

          {type === ActivityType.open_question && (
            <OpenQuestionEditor
              instructions={oqInstructions}
              onInstructionsChange={setOqInstructions}
              questions={oqQuestions}
              onQuestionsChange={setOqQuestions}
              structuredRubric={oqStructuredRubric}
              onStructuredRubricChange={setOqStructuredRubric}
              showRubricToStudent={oqShowRubricToStudent}
              onShowRubricToStudentChange={setOqShowRubricToStudent}
              activityId={draftId ?? initialActivity?.id ?? undefined}
              headerMedia={headerMedia}
              onHeaderMediaChange={setHeaderMedia}
              totalImagesCount={activeMediaCounts.images}
              totalAudiosCount={activeMediaCounts.audios}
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
              rubric={spRubric}
              onRubricChange={setSpRubric}
              structuredRubric={spStructuredRubric}
              onStructuredRubricChange={setSpStructuredRubric}
              showRubricToStudent={spShowRubricToStudent}
              onShowRubricToStudentChange={setSpShowRubricToStudent}
              activityId={draftId ?? initialActivity?.id ?? undefined}
              headerMedia={headerMedia}
              onHeaderMediaChange={setHeaderMedia}
              totalImagesCount={activeMediaCounts.images}
              totalAudiosCount={activeMediaCounts.audios}
            />
          )}

          {type === ActivityType.listening && (
            <ListeningEditor
              activityId={draftId ?? initialActivity?.id ?? undefined}
              instructions={listeningInstructions}
              onInstructionsChange={setListeningInstructions}
              headerMedia={headerMedia}
              onHeaderMediaChange={(next) => {
                setHeaderMedia(next);
                if (next?.audioAssetId) setShowListeningAudioWarning(false);
              }}
              maxPlays={listeningMaxPlays}
              onMaxPlaysChange={setListeningMaxPlays}
              transcript={listeningTranscript}
              onTranscriptChange={setListeningTranscript}
              showTranscriptAfterClose={listeningShowTranscript}
              onShowTranscriptAfterCloseChange={setListeningShowTranscript}
              questions={listeningQuestions}
              onQuestionsChange={setListeningQuestions}
              totalImagesCount={activeMediaCounts.images}
              totalAudiosCount={activeMediaCounts.audios}
              showAudioMissingWarning={showListeningAudioWarning}
            />
          )}

          {type === ActivityType.game && (
            <GameEditor
              activityId={draftId ?? initialActivity?.id ?? undefined}
              isEditing={isEditing}
              level={level}
              instructions={gameInstructions}
              onInstructionsChange={setGameInstructions}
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
        headerMedia={headerMedia}
        listeningInstructions={listeningInstructions}
        listeningMaxPlays={listeningMaxPlays ? parseInt(listeningMaxPlays, 10) : null}
        listeningQuestions={listeningQuestions}
        gameMechanic={gameMechanic}
        buildPreviewPayload={() => buildPayload({ allowFallbackTitle: true, forPreview: true })}
      />

      {isEditing &&
        initialActivity?.id &&
        type === ActivityType.game &&
        isConvertibleGameMechanic(gameMechanic) && (
          <ConvertGameModal
            isOpen={isConvertModalOpen}
            onClose={() => setIsConvertModalOpen(false)}
            sourceActivity={{
              id: initialActivity.id,
              title: title || initialActivity.title,
              mechanic: gameMechanic,
            }}
          />
        )}
    </div>
  );
}
