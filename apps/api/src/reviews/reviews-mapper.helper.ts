import { BadRequestException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ActivityType,
  AgeSegment,
  AttemptStatus,
  ExamAnswerKeySchema,
  ExamConfigSchema,
  FillBlankAnswerKeySchema,
  FillBlankConfigSchema,
  ListeningAnswerKeySchema,
  ListeningConfigSchema,
  MediaAssetStatus,
  ReviewAudioAssetView,
  ReviewItemDetailView,
  ReviewListItemView,
  RubricSelection,
  RubricSelectionsSchema,
  STICKER_CODES,
  STICKERS,
  StickerCode,
  StructuredRubric,
  StructuredRubricSchema,
  StudentFeedbackAttemptView,
  buildStudentRubricBreakdown,
  getOpenQuestionItems,
  scoreToStars,
} from '@upward-english/shared';

export interface ReviewAudioAssetLike {
  id: string;
  status: MediaAssetStatus;
  duration_seconds: number | null;
  converted_key: string | null;
  transcode_failed_at: Date | null;
  retention_until: Date | null;
}

export function mapReviewAudioAssetView(
  audio: ReviewAudioAssetLike | null | undefined,
): ReviewAudioAssetView | null {
  if (!audio) return null;
  if (audio.status !== MediaAssetStatus.ready && audio.status !== MediaAssetStatus.deleted) {
    return null;
  }
  return {
    id: audio.id,
    status: audio.status,
    durationSeconds: audio.duration_seconds ?? null,
    isConverted: Boolean(audio.converted_key),
    transcodeFailed: Boolean(audio.transcode_failed_at),
    retentionUntil: audio.retention_until?.toISOString() ?? null,
  };
}

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function isStickerCode(val: unknown): val is StickerCode {
  return typeof val === 'string' && val in STICKERS;
}

export function parseStickers(stickers: unknown): StickerCode[] {
  if (!Array.isArray(stickers)) return [];
  return stickers.filter(isStickerCode);
}

export function validateStickersList(stickers?: StickerCode[]): StickerCode[] {
  if (!stickers || stickers.length === 0) {
    return [];
  }

  if (stickers.length > 3) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVALID_STICKERS',
      message: 'No puedes seleccionar más de 3 stickers',
    });
  }

  const uniqueSet = new Set(stickers);
  if (uniqueSet.size !== stickers.length) {
    throw new BadRequestException({
      statusCode: 400,
      code: 'INVALID_STICKERS',
      message: 'No se permiten stickers duplicados',
    });
  }

  for (const code of stickers) {
    if (!STICKER_CODES.includes(code)) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'INVALID_STICKERS',
        message: `Código de sticker inválido: ${code}`,
      });
    }
  }

  return stickers;
}

export interface ReviewListItemInput {
  id: string;
  attempt_number: number;
  status: AttemptStatus;
  score: Prisma.Decimal | null;
  finished_at: Date | null;
  graded_at: Date | null;
  retry_granted_at: Date | null;
  retry_extend_until: Date | null;
  student: {
    id: string;
    age_segment: AgeSegment;
    user: { name: string };
  };
  assignment: {
    id: string;
    due_at: Date;
    cancelled_at: Date | null;
    group: { id: string; name: string };
    activity: { id: string; title: string; type: ActivityType };
  };
  review: {
    id: string;
    comment: string | null;
    stickers: string[];
    rubric_selections?: unknown;
    reviewer_id: string;
    created_at: Date;
    updated_at: Date;
    audio_asset?: ReviewAudioAssetLike | null;
  } | null;
  media_assets: Array<{
    id: string;
    status: MediaAssetStatus;
    duration_seconds: number | null;
    converted_key: string | null;
    retention_until: Date | null;
    is_portfolio_highlight?: boolean;
    portfolio_pinned_at?: Date | null;
    portfolio_note?: string | null;
  }>;
  previous_attempt?: {
    retry_extend_until?: Date | null;
  } | null;
  next_attempt?: unknown;
}

export function mapToReviewListItem(
  att: ReviewListItemInput,
  studentPortfolioCount = 0,
): ReviewListItemView {
  const rawScore = att.score !== null ? Number(att.score) : null;
  const effectiveDueAt = (att.previous_attempt?.retry_extend_until ?? att.assignment.due_at).toISOString();

  const canGrantRetry =
    att.status === AttemptStatus.graded &&
    att.assignment.cancelled_at === null &&
    att.retry_granted_at === null &&
    !att.next_attempt;

  const media =
    att.media_assets.find((m) => m.status === MediaAssetStatus.ready) || att.media_assets[0] || null;

  return {
    student: {
      id: att.student.id,
      displayName: att.student.user.name,
      ageSegment: att.student.age_segment,
    },
    group: {
      id: att.assignment.group.id,
      name: att.assignment.group.name,
    },
    activity: {
      id: att.assignment.activity.id,
      title: att.assignment.activity.title,
      type: att.assignment.activity.type,
    },
    assignment: {
      id: att.assignment.id,
      dueAt: att.assignment.due_at.toISOString(),
      cancelledAt: att.assignment.cancelled_at?.toISOString() ?? null,
    },
    attempt: {
      attemptId: att.id,
      attemptNumber: att.attempt_number,
      status: att.status,
      score: rawScore,
      stars: scoreToStars(rawScore),
      finishedAt: att.finished_at?.toISOString() ?? null,
      gradedAt: att.graded_at?.toISOString() ?? null,
      retryGrantedAt: att.retry_granted_at?.toISOString() ?? null,
      retryExtendUntil: att.retry_extend_until?.toISOString() ?? null,
      effectiveDueAt,
      canGrantRetry,
    },
    review: att.review
      ? {
          id: att.review.id,
          comment: att.review.comment,
          stickers: parseStickers(att.review.stickers),
          rubricSelections: parseRubricSelections(att.review.rubric_selections),
          reviewerId: att.review.reviewer_id,
          teacherAudio: mapReviewAudioAssetView(att.review.audio_asset),
          createdAt: att.review.created_at?.toISOString?.() ?? new Date().toISOString(),
          updatedAt: att.review.updated_at?.toISOString?.() ?? new Date().toISOString(),
        }
      : null,
    mediaAsset: media
      ? {
          id: media.id,
          status: media.status,
          durationSeconds: media.duration_seconds ?? null,
          isConverted: Boolean(media.converted_key),
          retentionUntil: media.retention_until?.toISOString() ?? null,
          isPortfolioHighlight: Boolean(media.is_portfolio_highlight),
          portfolioPinnedAt: media.portfolio_pinned_at?.toISOString() ?? null,
          portfolioNote: media.portfolio_note ?? null,
        }
      : null,
    studentPortfolioCount,
  };
}

export function parseRubricSelections(raw: unknown): RubricSelection[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const parsed = RubricSelectionsSchema.safeParse(raw);
  return parsed.success && parsed.data.length > 0 ? parsed.data : null;
}

export function extractActivityStructuredRubric(act: {
  type: ActivityType;
  open_question_detail?: { config: unknown } | null;
  speaking_detail?: { structured_rubric?: unknown; show_rubric_to_student?: boolean } | null;
}): { rubric: StructuredRubric | null; showToStudent: boolean } {
  if (act.type === ActivityType.open_question && act.open_question_detail) {
    const cfg = isRecord(act.open_question_detail.config) ? act.open_question_detail.config : {};
    const parsed = StructuredRubricSchema.safeParse(cfg.structuredRubric);
    return {
      rubric: parsed.success ? parsed.data : null,
      showToStudent: cfg.showRubricToStudent === true,
    };
  }
  if (act.type === ActivityType.speaking && act.speaking_detail) {
    const parsed = StructuredRubricSchema.safeParse(act.speaking_detail.structured_rubric);
    return {
      rubric: parsed.success ? parsed.data : null,
      showToStudent: Boolean(act.speaking_detail.show_rubric_to_student),
    };
  }
  return { rubric: null, showToStudent: false };
}

export function validateRubricSelectionsAgainstActivity(
  rubric: StructuredRubric | null,
  rawSelections: ReadonlyArray<{ criterionId: string; levelId: string }> | null | undefined,
): RubricSelection[] | null | undefined {
  if (rawSelections === undefined) return undefined;
  if (rawSelections === null || rawSelections.length === 0) return null;

  if (!rubric) {
    throw new UnprocessableEntityException({
      statusCode: 422,
      code: 'INVALID_RUBRIC_SELECTIONS',
      message: 'Esta actividad no tiene una rúbrica estructurada configurada',
    });
  }

  const parsed = RubricSelectionsSchema.safeParse(rawSelections);
  if (!parsed.success) {
    throw new UnprocessableEntityException({
      statusCode: 422,
      code: 'INVALID_RUBRIC_SELECTIONS',
      message: 'Las selecciones de la rúbrica son inválidas o contienen criterios duplicados',
    });
  }

  const criteriaMap = new Map(rubric.criteria.map((c) => [c.id, c]));
  for (const sel of parsed.data) {
    const criterion = criteriaMap.get(sel.criterionId);
    if (!criterion || !criterion.levels.some((lvl) => lvl.id === sel.levelId)) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_RUBRIC_SELECTIONS',
        message: 'Las selecciones de la rúbrica no coinciden con los criterios de esta actividad',
      });
    }
  }

  return parsed.data;
}

export function mapToStudentFeedbackAttempt(
  att: {
    id: string;
    attempt_number: number;
    score: Prisma.Decimal | null;
    graded_at: Date | null;
    review: {
      comment: string | null;
      stickers: string[];
      rubric_selections?: unknown;
      audio_asset?: ReviewAudioAssetLike | null;
    } | null;
  },
  rubricInfo?: { rubric: StructuredRubric | null; showToStudent: boolean },
): StudentFeedbackAttemptView {
  const rawScore = att.score !== null ? Number(att.score) : 0;
  const stickerDefs = parseStickers(att.review?.stickers)
    .map((code) => STICKERS[code])
    .filter((s): s is NonNullable<typeof s> => Boolean(s));

  const rubricBreakdown =
    rubricInfo?.showToStudent && rubricInfo.rubric
      ? buildStudentRubricBreakdown(
          rubricInfo.rubric,
          parseRubricSelections(att.review?.rubric_selections),
        )
      : null;

  return {
    id: att.id,
    attemptNumber: att.attempt_number,
    score: rawScore,
    stars: scoreToStars(rawScore),
    gradedAt: att.graded_at?.toISOString() ?? new Date().toISOString(),
    comment: att.review?.comment ?? null,
    stickers: stickerDefs,
    teacherAudio: mapReviewAudioAssetView(att.review?.audio_asset),
    rubricBreakdown,
  };
}

export function extractReviewDetailItems(act: {
  id: string;
  type: ActivityType;
  fill_blank_detail: { config: unknown; answer_key: unknown } | null;
  open_question_detail: { config: unknown } | null;
  speaking_detail: {
    prompt: string;
    max_duration_seconds: number;
    rubric?: string | null;
    show_rubric_to_student?: boolean;
  } | null;
  exam_detail: { config: unknown; answer_key: unknown } | null;
  listening_detail?: { config: unknown; answer_key: unknown } | null;
}): ReviewItemDetailView[] {
  const items: ReviewItemDetailView[] = [];

  if (act.type === ActivityType.fill_blank && act.fill_blank_detail) {
    const fbConfig = FillBlankConfigSchema.safeParse(act.fill_blank_detail.config);
    const fbKey = FillBlankAnswerKeySchema.safeParse(act.fill_blank_detail.answer_key);
    const itemsList = fbConfig.success ? fbConfig.data.items : [];
    const keyItems = fbKey.success ? fbKey.data.items : {};
    for (const it of itemsList) {
      items.push({
        id: it.id,
        prompt: it.prompt,
        correctAnswer: keyItems[it.id] ?? null,
        rubricText: null,
      });
    }
  } else if (act.type === ActivityType.open_question && act.open_question_detail) {
    const cfg = isRecord(act.open_question_detail.config) ? act.open_question_detail.config : {};
    const rawItems = 'items' in cfg && Array.isArray(cfg.items) ? cfg.items : [];
      const showRubricToStudent = Boolean(cfg.showRubricToStudent);
      if (rawItems.length > 0) {
        for (const it of rawItems) {
          if (isRecord(it) && typeof it.id === 'string') {
            const prompt = typeof it.prompt === 'string' ? it.prompt : undefined;
            const rubric =
              typeof it.rubric === 'string'
                ? it.rubric
                : typeof it.rubricText === 'string'
                  ? it.rubricText
                  : null;
            items.push({
              id: it.id,
              prompt,
              rubricText: rubric,
              showRubricToStudent,
              correctAnswer: null,
            });
          }
        }
      } else {
        const prompt = typeof cfg.prompt === 'string' ? cfg.prompt : undefined;
        const rubricText =
          typeof cfg.rubric === 'string'
            ? cfg.rubric
            : typeof cfg.rubricText === 'string'
              ? cfg.rubricText
              : typeof cfg.rubric_text === 'string'
                ? cfg.rubric_text
                : null;
        const sampleAnswer = typeof cfg.sample_answer === 'string' ? cfg.sample_answer : null;
        items.push({
          id: act.id,
          prompt,
          rubricText,
          showRubricToStudent,
          correctAnswer: sampleAnswer,
        });
      }
    } else if (act.type === ActivityType.speaking && act.speaking_detail) {
      const rubricText = act.speaking_detail.rubric?.trim() || null;
      items.push({
        id: act.id,
        prompt: act.speaking_detail.prompt,
        rubricText,
        showRubricToStudent: Boolean(act.speaking_detail.show_rubric_to_student),
        maxDurationSeconds: act.speaking_detail.max_duration_seconds,
      });
  } else if (act.type === ActivityType.exam && act.exam_detail) {
    const exConfig = ExamConfigSchema.safeParse(act.exam_detail.config);
    const exKey = ExamAnswerKeySchema.safeParse(act.exam_detail.answer_key);
    const itemsList = exConfig.success ? exConfig.data.items : [];
    const keyItems = exKey.success ? exKey.data.items : {};
    for (const it of itemsList) {
      items.push({
        id: it.id,
        prompt: it.prompt,
        weight: it.weight,
        correctAnswer: keyItems[it.id] ?? null,
        rubricText: null,
      });
    }
  } else if (act.type === ActivityType.listening && act.listening_detail) {
    const lsConfig = ListeningConfigSchema.safeParse(act.listening_detail.config);
    const lsKey = ListeningAnswerKeySchema.safeParse(act.listening_detail.answer_key);
    const questions = lsConfig.success ? lsConfig.data.questions : [];
    const keyQuestions = lsKey.success ? lsKey.data.questions : {};
    for (const q of questions) {
      const correctOptionId = keyQuestions[q.id];
      const correctOptionText = correctOptionId
        ? q.options.find((opt) => opt.id === correctOptionId)?.text ?? null
        : null;
      items.push({
        id: q.id,
        prompt: q.prompt,
        correctAnswer: correctOptionText,
        explanation: q.explanation ?? null,
        rubricText: null,
      });
    }
  }

  return items;
}

export function flattenReviewAttemptAnswers(
  payload: unknown,
  act: {
    id: string;
    type: ActivityType;
    open_question_detail: { config: unknown } | null;
    listening_detail?: { config: unknown } | null;
  },
): Record<string, unknown> {
  const payloadObj = isRecord(payload) ? payload : {};
  const rawAnswers = isRecord(payloadObj.answers) ? payloadObj.answers : {};
  let flattenedAnswers: Record<string, unknown> = { ...rawAnswers };
  if ('items' in rawAnswers && isRecord(rawAnswers.items)) {
    flattenedAnswers = { ...flattenedAnswers, ...rawAnswers.items };
  }
  const answers = { ...flattenedAnswers };

  if (act.type === ActivityType.open_question) {
    const oqItems = getOpenQuestionItems(act.open_question_detail?.config, act.id);
    if (oqItems.length <= 1) {
      const singleItemId = oqItems.length === 1 && oqItems[0] ? oqItems[0].id : act.id;

      if (answers['text'] !== undefined && answers[singleItemId] === undefined) {
        answers[singleItemId] = answers['text'];
      } else if (answers[singleItemId] !== undefined && answers['text'] === undefined) {
        answers['text'] = answers[singleItemId];
      }

      if (singleItemId !== act.id) {
        if (answers['text'] !== undefined && answers[act.id] === undefined) {
          answers[act.id] = answers['text'];
        } else if (answers[act.id] !== undefined && answers['text'] === undefined) {
          answers['text'] = answers[act.id];
        }
      }
    }
  } else if (act.type === ActivityType.listening && act.listening_detail) {
    const lsConfig = ListeningConfigSchema.safeParse(act.listening_detail.config);
    if (lsConfig.success) {
      for (const q of lsConfig.data.questions) {
        const chosenId = answers[q.id];
        if (typeof chosenId === 'string') {
          const match = q.options.find((opt) => opt.id === chosenId);
          if (match) {
            answers[q.id] = match.text;
          }
        }
      }
    }
  }

  return answers;
}
