import {
  ConflictException,
  PayloadTooLargeException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ScoringService } from '../scoring/scoring.service';
import {
  ActivityType,
  AgeSegment,
  AttemptStatus,
  AttemptView,
  CompletionView,
  ExamAnswerKey,
  ExamAnswerKeySchema,
  ExamConfig,
  ExamConfigSchema,
  FillBlankAnswerKey,
  FillBlankAnswerKeySchema,
  FillBlankConfig,
  FillBlankConfigSchema,
  GameAnswerKey,
  GameAnswerKeySchema,
  GameConfig,
  GameConfigSchema,
  GameMechanic,
  Level,
  LISTENING_AUDIO_PLAY_ITEM_ID,
  ListeningAnswerKey,
  ListeningAnswerKeySchema,
  ListeningConfig,
  ListeningConfigSchema,
  RuntimeView,
  getGameMotivationMessage,
  getOpenQuestionItems,
  scoreToGameStars,
  toPublicConfig,
} from '@upward-english/shared';

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

export function getErrorCode(err: unknown): string | undefined {
  if (isRecord(err) && typeof err.code === 'string') {
    return err.code;
  }
  return undefined;
}

export function toPrismaJson(val: unknown): Prisma.InputJsonValue {
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => (item === null ? null : toPrismaJson(item)));
  }
  if (isRecord(val)) {
    const obj: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        obj[k] = v === null ? null : toPrismaJson(v);
      }
    }
    return obj;
  }
  return {};
}

export const defaultGameConfig: GameConfig = {
  mechanic: GameMechanic.match,
  settings: { left: [], right: [] },
};

export const defaultGameAnswerKey: GameAnswerKey = {
  solution: { pairs: {} },
};

export function isGameMechanic(val: unknown): val is GameMechanic {
  return (
    val === GameMechanic.match ||
    val === GameMechanic.order_words ||
    val === GameMechanic.drag_drop ||
    val === GameMechanic.memory ||
    val === GameMechanic.timed_choice
  );
}

export function parseAttemptPayload(payload: unknown): {
  answers: Record<string, unknown>;
  processedEventIds: string[];
  audioPlayCount: number;
} {
  if (!isRecord(payload)) {
    return { answers: {}, processedEventIds: [], audioPlayCount: 0 };
  }
  const answers = isRecord(payload.answers) ? { ...payload.answers } : {};
  const processedEventIds = Array.isArray(payload.processedEventIds)
    ? payload.processedEventIds.filter((id): id is string => typeof id === 'string')
    : [];
  const rawPlayCount = payload.audioPlayCount;
  const audioPlayCount =
    typeof rawPlayCount === 'number' && Number.isInteger(rawPlayCount) && rawPlayCount >= 0
      ? rawPlayCount
      : 0;
  return { answers, processedEventIds, audioPlayCount };
}

export interface AttemptTokenPayload {
  attemptId: string;
  studentId: string;
  organizationId: string;
  typ: 'attempt';
  exp?: number;
}

export interface ActivityEntityLike {
  id: string;
  title: string;
  type: ActivityType;
  level: Level;
  min_plausible_seconds?: number | null;
  fill_blank_detail?: { config: unknown } | null;
  open_question_detail?: { config: unknown } | null;
  speaking_detail?: {
    prompt: string;
    example_url?: string | null;
    media?: unknown;
    min_duration_seconds: number;
    max_duration_seconds: number;
    rubric?: string | null;
    structured_rubric?: unknown;
    show_rubric_to_student?: boolean;
  } | null;
  game_detail?: {
    mechanic: string;
    config?: unknown;
    answer_key?: unknown;
  } | null;
  exam_detail?: { config: unknown } | null;
  listening_detail?: { config: unknown } | null;
}

export interface AttemptEntityLike {
  id: string;
  assignment_id: string | null;
  activity_id?: string | null;
  attempt_number: number;
  previous_attempt_id: string | null;
  status: AttemptStatus;
  started_at: Date;
  finished_at: Date | null;
  graded_at: Date | null;
  score: Prisma.Decimal | number | null;
  flags: string[];
  retry_granted_at?: Date | null;
  payload?: unknown;
  assignment?: {
    id?: string;
    due_at: Date;
    cancelled_at?: Date | null;
    activity: ActivityEntityLike;
  } | null;
  activity?: ActivityEntityLike | null;
  student?: {
    age_segment?: AgeSegment;
  } | null;
  previous_attempt?: {
    retry_extend_until?: Date | null;
  } | null;
}

export function assertNoDangerousKeys(obj: unknown, message: string, depth = 0): void {
  if (!isRecord(obj) || depth > 5) return;
  for (const [k, val] of Object.entries(obj)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_ACTIVITY_PAYLOAD',
        message,
      });
    }
    assertNoDangerousKeys(val, message, depth + 1);
  }
}

export function validateEventBatchPayload(events: Array<{ itemId: string; answer?: unknown }>): void {
  for (const ev of events) {
    if (['__proto__', 'constructor', 'prototype'].includes(ev.itemId)) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'INVALID_ACTIVITY_PAYLOAD',
        message: 'Clave de evento no permitida',
      });
    }
    if (ev.answer !== undefined && ev.answer !== null) {
      assertNoDangerousKeys(ev.answer, 'Clave no permitida en el evento');
      const answerStr = typeof ev.answer === 'string' ? ev.answer : JSON.stringify(ev.answer);
      if (answerStr && answerStr.length > 10000) {
        throw new PayloadTooLargeException({
          statusCode: 413,
          code: 'PAYLOAD_TOO_LARGE',
          message: 'La respuesta del evento supera el tamaño máximo permitido (10 KB)',
        });
      }
    }
  }
}

export function extractValidItemIds(act: ActivityEntityLike): Set<string> {
  const validItemIds = new Set<string>();
  if (act.type === ActivityType.game) {
    ['pairs', 'tokenIds', 'sentenceTokenIds', 'placements', 'selections', 'choices'].forEach((k) =>
      validItemIds.add(k),
    );
  } else if (act.type === ActivityType.open_question) {
    validItemIds.add(act.id);
    const openItems = getOpenQuestionItems(act.open_question_detail?.config, act.id);
    openItems.forEach((item) => validItemIds.add(item.id));
    if (openItems.length <= 1) {
      validItemIds.add('text');
    }
  } else if (act.type === ActivityType.fill_blank && act.fill_blank_detail?.config) {
    const parsed = FillBlankConfigSchema.safeParse(act.fill_blank_detail.config);
    const rawItems = parsed.success
      ? parsed.data.items
      : (isRecord(act.fill_blank_detail.config) && Array.isArray(act.fill_blank_detail.config.items)
        ? act.fill_blank_detail.config.items
        : []);
    for (const it of rawItems) {
      if (isRecord(it)) {
        if (typeof it.id === 'string') validItemIds.add(it.id);
        if (Array.isArray(it.blanks)) {
          for (const b of it.blanks) {
            if (isRecord(b) && typeof b.id === 'string') validItemIds.add(b.id);
          }
        }
      }
    }
  } else if (act.type === ActivityType.exam && act.exam_detail?.config) {
    const parsed = ExamConfigSchema.safeParse(act.exam_detail.config);
    const rawItems = parsed.success
      ? parsed.data.items
      : (isRecord(act.exam_detail.config) && Array.isArray(act.exam_detail.config.items)
        ? act.exam_detail.config.items
        : []);
    for (const it of rawItems) {
      if (isRecord(it)) {
        if (typeof it.id === 'string') validItemIds.add(it.id);
        if (Array.isArray(it.blanks)) {
          for (const b of it.blanks) {
            if (isRecord(b) && typeof b.id === 'string') validItemIds.add(b.id);
          }
        }
      }
    }
  } else if (act.type === ActivityType.speaking) {
    validItemIds.add(act.id);
    validItemIds.add('audio');
  } else if (act.type === ActivityType.listening) {
    validItemIds.add(LISTENING_AUDIO_PLAY_ITEM_ID);
    const rawConfig = act.listening_detail?.config;
    const parsed = ListeningConfigSchema.safeParse(rawConfig);
    const rawQuestions = parsed.success
      ? parsed.data.questions
      : isRecord(rawConfig) && Array.isArray(rawConfig.questions)
        ? rawConfig.questions
        : [];
    for (const q of rawQuestions) {
      if (isRecord(q) && typeof q.id === 'string') {
        validItemIds.add(q.id);
      }
    }
  }
  return validItemIds;
}

export function computeAttemptDeadlines(attempt: AttemptEntityLike): {
  effectiveDueAt: Date;
  completeUntil: Date;
} {
  const startedAtBase = attempt.started_at ?? new Date();
  const effectiveDueAt =
    attempt.previous_attempt?.retry_extend_until ??
    attempt.assignment?.due_at ??
    new Date(
      (startedAtBase instanceof Date ? startedAtBase : new Date(startedAtBase)).getTime() +
        24 * 60 * 60 * 1000,
    );
  const completeUntil = attempt.assignment
    ? new Date(effectiveDueAt.getTime() + 24 * 60 * 60 * 1000)
    : effectiveDueAt;
  return { effectiveDueAt, completeUntil };
}

export function generateAttemptToken(
  jwtService: JwtService,
  jwtSecret: string,
  attemptId: string,
  studentId: string,
  organizationId: string,
  completeUntil: Date,
): string {
  const now = Date.now();
  const remainingSeconds = Math.max(1, Math.round((completeUntil.getTime() - now) / 1000));

  return jwtService.sign(
    {
      attemptId,
      studentId,
      organizationId,
      typ: 'attempt',
    },
    {
      secret: jwtSecret,
      expiresIn: `${remainingSeconds}s`,
    },
  );
}

export function verifyAttemptTokenSignature(
  jwtService: JwtService,
  jwtSecret: string,
  token: string,
  attemptId: string,
  studentId: string,
  organizationId: string,
): void {
  if (!token) {
    throw new UnauthorizedException({
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
      message: 'Token de intento ausente',
    });
  }

  let payload: AttemptTokenPayload;
  try {
    payload = jwtService.verify<AttemptTokenPayload>(token, {
      secret: jwtSecret,
      ignoreExpiration: true,
    });
  } catch {
    throw new UnauthorizedException({
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
      message: 'Token de intento alterado o inválido',
    });
  }

  if (
    payload.attemptId !== attemptId ||
    payload.studentId !== studentId ||
    payload.organizationId !== organizationId ||
    payload.typ !== 'attempt'
  ) {
    throw new UnauthorizedException({
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
      message: 'Token de intento discordante o tipo inválido',
    });
  }
}

export async function checkLateSubmissionAndMarkOfflineSync(
  prisma: PrismaService,
  attempt: { id: string; status: AttemptStatus; flags: string[] },
  completeUntil: Date,
  organizationId: string,
): Promise<void> {
  if (new Date() > completeUntil) {
    if (
      attempt.status === AttemptStatus.in_progress ||
      attempt.status === AttemptStatus.abandoned
    ) {
      const currentFlags = attempt.flags || [];
      const newFlags = currentFlags.includes('offline_sync')
        ? currentFlags
        : [...currentFlags, 'offline_sync'];

      await prisma.attempt.update({
        where: { id: attempt.id, organization_id: organizationId },
        data: {
          status: AttemptStatus.abandoned,
          flags: newFlags,
        },
      });
    }

    throw new ConflictException({
      statusCode: 409,
      code: 'ATTEMPT_CLOSED',
      message: 'La actividad ya está cerrada',
    });
  }
}

export function mapAttemptView(
  attempt: AttemptEntityLike,
  effectiveDueAt: Date,
  completeUntil: Date,
): AttemptView {
  const toIso = (d: Date | string | null | undefined): string | null => {
    if (!d) return null;
    return (d instanceof Date ? d : new Date(d)).toISOString();
  };

  const isGame = Boolean(
    attempt.activity_id ||
      attempt.activity?.type === ActivityType.game ||
      attempt.assignment?.activity?.type === ActivityType.game,
  );
  const numericScore = attempt.score !== null ? Number(attempt.score) : null;
  const stars = isGame && numericScore !== null ? scoreToGameStars(numericScore) : undefined;
  const studentAgeSegment = attempt.student?.age_segment;
  const motivationMessage =
    isGame && numericScore !== null
      ? getGameMotivationMessage(numericScore, studentAgeSegment)
      : undefined;

  return {
    id: attempt.id,
    assignmentId: attempt.assignment_id ?? null,
    activityId: attempt.activity_id ?? null,
    attemptNumber: attempt.attempt_number,
    previousAttemptId: attempt.previous_attempt_id ?? null,
    status: attempt.status,
    startedAt: (attempt.started_at instanceof Date ? attempt.started_at : new Date(attempt.started_at)).toISOString(),
    finishedAt: toIso(attempt.finished_at),
    gradedAt: toIso(attempt.graded_at),
    score: isGame ? null : numericScore,
    stars,
    motivationMessage,
    flags: attempt.flags || [],
    effectiveDueAt: (effectiveDueAt instanceof Date ? effectiveDueAt : new Date(effectiveDueAt)).toISOString(),
    completeUntil: (completeUntil instanceof Date ? completeUntil : new Date(completeUntil)).toISOString(),
  };
}

export function extractItemExplanations(
  activity: Pick<
    ActivityEntityLike,
    'type' | 'fill_blank_detail' | 'exam_detail' | 'listening_detail'
  >,
): Record<string, string> | undefined {
  let rawItems: unknown[] = [];
  if (activity.type === ActivityType.fill_blank && activity.fill_blank_detail?.config) {
    const parsed = FillBlankConfigSchema.safeParse(activity.fill_blank_detail.config);
    if (parsed.success) {
      rawItems = parsed.data.items;
    } else if (
      isRecord(activity.fill_blank_detail.config) &&
      Array.isArray(activity.fill_blank_detail.config.items)
    ) {
      rawItems = activity.fill_blank_detail.config.items;
    }
  } else if (activity.type === ActivityType.exam && activity.exam_detail?.config) {
    const parsed = ExamConfigSchema.safeParse(activity.exam_detail.config);
    if (parsed.success) {
      rawItems = parsed.data.items;
    } else if (
      isRecord(activity.exam_detail.config) &&
      Array.isArray(activity.exam_detail.config.items)
    ) {
      rawItems = activity.exam_detail.config.items;
    }
  } else if (activity.type === ActivityType.listening && activity.listening_detail?.config) {
    const parsed = ListeningConfigSchema.safeParse(activity.listening_detail.config);
    if (parsed.success) {
      rawItems = parsed.data.questions;
    } else if (
      isRecord(activity.listening_detail.config) &&
      Array.isArray(activity.listening_detail.config.questions)
    ) {
      rawItems = activity.listening_detail.config.questions;
    }
  }

  const explanations: Record<string, string> = {};
  for (const it of rawItems) {
    if (
      isRecord(it) &&
      typeof it.id === 'string' &&
      typeof it.explanation === 'string' &&
      it.explanation.trim().length > 0
    ) {
      explanations[it.id] = it.explanation.trim();
    }
  }

  return Object.keys(explanations).length > 0 ? explanations : undefined;
}

export function extractListeningTranscript(
  activity: Pick<ActivityEntityLike, 'type' | 'listening_detail'>,
): string | undefined {
  if (activity.type !== ActivityType.listening || !activity.listening_detail?.config) {
    return undefined;
  }
  const raw = activity.listening_detail.config;
  if (!isRecord(raw) || raw.showTranscriptAfterClose !== true) {
    return undefined;
  }
  if (typeof raw.transcript !== 'string') {
    return undefined;
  }
  const trimmed = raw.transcript.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveClosedExplanations(params: {
  activity: ActivityEntityLike;
  attemptStatus: AttemptStatus;
  assignment: { due_at: Date; cancelled_at?: Date | null } | null | undefined;
  completeUntil: Date;
  hasUnconsumedRetryOrInProgress: boolean;
  now?: Date;
}): Record<string, string> | undefined {
  const {
    activity,
    attemptStatus,
    assignment,
    completeUntil,
    hasUnconsumedRetryOrInProgress,
    now = new Date(),
  } = params;

  if (attemptStatus !== AttemptStatus.graded) return undefined;
  if (
    activity.type !== ActivityType.fill_blank &&
    activity.type !== ActivityType.exam &&
    activity.type !== ActivityType.listening
  ) {
    return undefined;
  }
  if (!assignment || hasUnconsumedRetryOrInProgress) return undefined;

  const closedDeadline =
    assignment.cancelled_at !== null && assignment.cancelled_at !== undefined
      ? Math.max(completeUntil.getTime(), assignment.due_at.getTime() + 24 * 60 * 60 * 1000)
      : completeUntil.getTime();

  if (now.getTime() <= closedDeadline) return undefined;

  return extractItemExplanations(activity);
}

export function resolveClosedTranscript(params: {
  activity: ActivityEntityLike;
  attemptStatus: AttemptStatus;
  assignment: { due_at: Date; cancelled_at?: Date | null } | null | undefined;
  completeUntil: Date;
  hasUnconsumedRetryOrInProgress: boolean;
  now?: Date;
}): string | undefined {
  const {
    activity,
    attemptStatus,
    assignment,
    completeUntil,
    hasUnconsumedRetryOrInProgress,
    now = new Date(),
  } = params;

  if (attemptStatus !== AttemptStatus.graded) return undefined;
  if (activity.type !== ActivityType.listening) return undefined;
  if (!assignment || hasUnconsumedRetryOrInProgress) return undefined;

  const closedDeadline =
    assignment.cancelled_at !== null && assignment.cancelled_at !== undefined
      ? Math.max(completeUntil.getTime(), assignment.due_at.getTime() + 24 * 60 * 60 * 1000)
      : completeUntil.getTime();

  if (now.getTime() <= closedDeadline) return undefined;

  return extractListeningTranscript(activity);
}

export function evaluateUnconsumedRetryOrInProgress(
  attempts: Array<{
    id: string;
    status: AttemptStatus;
    retry_granted_at: Date | null;
    previous_attempt_id?: string | null;
  }>,
  currentAttempt?: { id: string; retry_granted_at?: Date | null },
): boolean {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    return Boolean(currentAttempt?.retry_granted_at);
  }

  const consumedPreviousIds = new Set(
    attempts
      .map((a) => a.previous_attempt_id)
      .filter((id): id is string => typeof id === 'string'),
  );

  const hasInProgress = attempts.some((a) => a.status === AttemptStatus.in_progress);
  const hasUnconsumedRetry = attempts.some(
    (a) => a.retry_granted_at !== null && !consumedPreviousIds.has(a.id),
  );

  return hasInProgress || hasUnconsumedRetry;
}

export async function hasUnconsumedRetryOrInProgressForAssignment(
  prismaClient: PrismaService | Prisma.TransactionClient,
  organizationId: string,
  studentId: string,
  assignmentId: string,
  currentAttempt?: { id: string; retry_granted_at?: Date | null },
): Promise<boolean> {
  if (typeof prismaClient.attempt?.findMany !== 'function') {
    return Boolean(currentAttempt?.retry_granted_at);
  }

  const attempts = await prismaClient.attempt.findMany({
    where: {
      organization_id: organizationId,
      student_id: studentId,
      assignment_id: assignmentId,
    },
    select: {
      id: true,
      status: true,
      retry_granted_at: true,
      previous_attempt_id: true,
    },
  });

  return evaluateUnconsumedRetryOrInProgress(attempts, currentAttempt);
}

export function buildRuntimeView(
  attempt: AttemptEntityLike,
  assignment: { activity: ActivityEntityLike },
  effectiveDueAt: Date,
  completeUntil: Date,
  token: string | null,
  gameAnswerKey?: unknown,
  explanations?: Record<string, string>,
  transcript?: string,
): RuntimeView {
  const activity = assignment.activity;
  let rawConfig: unknown = {};
  let answerKey: unknown = undefined;

  if (activity.type === ActivityType.fill_blank) {
    rawConfig = activity.fill_blank_detail?.config || {};
  } else if (activity.type === ActivityType.open_question) {
    rawConfig = activity.open_question_detail?.config || {};
  } else if (activity.type === ActivityType.speaking) {
    const exampleUrl = activity.speaking_detail?.example_url?.trim() || undefined;
    const rubric = activity.speaking_detail?.rubric?.trim() || undefined;
    const speakingMedia = isRecord(activity.speaking_detail?.media)
      ? activity.speaking_detail.media
      : undefined;
    rawConfig = {
      prompt: activity.speaking_detail?.prompt || '',
      ...(exampleUrl ? { exampleUrl } : {}),
      ...(speakingMedia ? { media: speakingMedia } : {}),
      minDurationSeconds: activity.speaking_detail?.min_duration_seconds || 2,
      maxDurationSeconds: activity.speaking_detail?.max_duration_seconds || 120,
      ...(rubric ? { rubric } : {}),
      ...(activity.speaking_detail?.structured_rubric
        ? { structuredRubric: activity.speaking_detail.structured_rubric }
        : {}),
      showRubricToStudent: Boolean(activity.speaking_detail?.show_rubric_to_student),
    };
  } else if (activity.type === ActivityType.exam) {
    rawConfig = activity.exam_detail?.config || {};
  } else if (activity.type === ActivityType.listening) {
    rawConfig = activity.listening_detail?.config || {};
  } else if (activity.type === ActivityType.game) {
    rawConfig = activity.game_detail?.config || {};
    answerKey = gameAnswerKey ?? activity.game_detail?.answer_key;
  }

  const config = toPublicConfig(activity.type, rawConfig, answerKey);
  const currentPayload = parseAttemptPayload(attempt.payload);

  return {
    attempt: mapAttemptView(attempt, effectiveDueAt, completeUntil),
    activity: {
      id: activity.id,
      title: activity.title,
      type: activity.type,
      level: activity.level,
      config,
    },
    answers: currentPayload.answers,
    mediaId: null,
    correction: null,
    ...(explanations ? { explanations } : {}),
    ...(transcript ? { transcript } : {}),
    ...(activity.type === ActivityType.listening
      ? { audioPlayCount: currentPayload.audioPlayCount }
      : {}),
    attemptToken: token,
  };
}

export async function buildExistingCompletionView(
  prismaClient: PrismaService | Prisma.TransactionClient,
  scoringService: ScoringService,
  organizationId: string,
  attempt: AttemptEntityLike,
  activity?: ActivityEntityLike,
): Promise<CompletionView> {
  const { effectiveDueAt, completeUntil } = computeAttemptDeadlines(attempt);

  let correction: Record<string, unknown> | null = null;
  if (activity && attempt.status === AttemptStatus.graded) {
    const currentPayload = parseAttemptPayload(attempt.payload);
    const answers = currentPayload.answers;
    const started = attempt.started_at ? new Date(attempt.started_at) : null;
    const finished = attempt.finished_at ? new Date(attempt.finished_at) : null;
    const durationSeconds =
      finished && started
        ? Math.max(0, Math.round((finished.getTime() - started.getTime()) / 1000))
        : 0;

    if (activity.type === ActivityType.fill_blank) {
      const detailWithKey = await prismaClient.fillBlankDetail.findFirst({
        where: { organization_id: organizationId, activity_id: activity.id },
        // guardrails-ignore G-C04: lectura de answer_key en el servidor para reconstruccion de correction
        select: { config: true, answer_key: true },
      });
      if (detailWithKey?.answer_key) {
        const parsedCfg = FillBlankConfigSchema.safeParse(detailWithKey.config ?? activity.fill_blank_detail?.config);
        const config: FillBlankConfig = parsedCfg.success ? parsedCfg.data : { items: [] };
        const parsedKey = FillBlankAnswerKeySchema.safeParse(detailWithKey.answer_key);
        const ak: FillBlankAnswerKey = parsedKey.success ? parsedKey.data : { items: {} };
        const res = scoringService.calculateFillBlank(
          config,
          ak,
          answers,
          durationSeconds,
          activity.min_plausible_seconds ?? undefined,
        );
        correction = res.correction;
      }
    } else if (activity.type === ActivityType.exam) {
      const detailWithKey = await prismaClient.examDetail.findFirst({
        where: { organization_id: organizationId, activity_id: activity.id },
        // guardrails-ignore G-C04: lectura de answer_key en el servidor para reconstruccion de correction
        select: { config: true, answer_key: true },
      });
      if (detailWithKey?.answer_key) {
        const parsedCfg = ExamConfigSchema.safeParse(detailWithKey.config ?? activity.exam_detail?.config);
        const config: ExamConfig = parsedCfg.success ? parsedCfg.data : { items: [] };
        const parsedKey = ExamAnswerKeySchema.safeParse(detailWithKey.answer_key);
        const ak: ExamAnswerKey = parsedKey.success ? parsedKey.data : { items: {} };
        const examAnswers: Record<string, Record<string, string>> = {};
        for (const [k, v] of Object.entries(answers)) {
          if (isRecord(v)) {
            const inner: Record<string, string> = {};
            for (const [ik, iv] of Object.entries(v)) {
              if (typeof iv === 'string') inner[ik] = iv;
            }
            examAnswers[k] = inner;
          }
        }
        const res = scoringService.calculateExam(
          config,
          ak,
          examAnswers,
          durationSeconds,
          activity.min_plausible_seconds ?? undefined,
        );
        correction = res.correction;
      }
    } else if (activity.type === ActivityType.listening) {
      const detailWithKey = await prismaClient.listeningDetail.findFirst({
        where: { organization_id: organizationId, activity_id: activity.id },
        // guardrails-ignore G-C04: lectura de answer_key en el servidor para reconstruccion de correction
        select: { config: true, answer_key: true },
      });
      if (detailWithKey?.answer_key) {
        const parsedCfg = ListeningConfigSchema.safeParse(
          detailWithKey.config ?? activity.listening_detail?.config,
        );
        const config: ListeningConfig = parsedCfg.success
          ? parsedCfg.data
          : { questions: [], showTranscriptAfterClose: false };
        const parsedKey = ListeningAnswerKeySchema.safeParse(detailWithKey.answer_key);
        const ak: ListeningAnswerKey = parsedKey.success ? parsedKey.data : { questions: {} };
        const res = scoringService.calculateListening(
          config,
          ak,
          answers,
          durationSeconds,
          activity.min_plausible_seconds ?? undefined,
        );
        correction = res.correction;
      }
    } else if (activity.type === ActivityType.game) {
      const detailWithKey = await prismaClient.gameDetail.findFirst({
        where: { organization_id: organizationId, activity_id: activity.id },
        // guardrails-ignore G-C04: lectura de answer_key en el servidor para reconstruccion de correction
        select: { mechanic: true, config: true, answer_key: true },
      });
      if (detailWithKey?.answer_key) {
        const parsedGameCfg = GameConfigSchema.safeParse(detailWithKey.config);
        const cfg: GameConfig = parsedGameCfg.success ? parsedGameCfg.data : defaultGameConfig;
        const parsedKey = GameAnswerKeySchema.safeParse(detailWithKey.answer_key);
        const ak: GameAnswerKey = parsedKey.success ? parsedKey.data : defaultGameAnswerKey;
        const res = scoringService.calculateGame(
          cfg,
          ak,
          answers,
          durationSeconds,
          activity.min_plausible_seconds ?? 15,
        );
        correction = res.correction;
      }
    }
  }

  let explanations: Record<string, string> | undefined;
  let transcript: string | undefined;
  if (
    activity &&
    attempt.status === AttemptStatus.graded &&
    attempt.assignment_id &&
    attempt.assignment &&
    (activity.type === ActivityType.fill_blank ||
      activity.type === ActivityType.exam ||
      activity.type === ActivityType.listening)
  ) {
    const studentId =
      'student_id' in attempt && typeof attempt.student_id === 'string'
        ? attempt.student_id
        : undefined;
    const hasPending = studentId
      ? await hasUnconsumedRetryOrInProgressForAssignment(
          prismaClient,
          organizationId,
          studentId,
          attempt.assignment_id,
          { id: attempt.id, retry_granted_at: attempt.retry_granted_at },
        )
      : Boolean(attempt.retry_granted_at);

    explanations = resolveClosedExplanations({
      activity,
      attemptStatus: attempt.status,
      assignment: attempt.assignment,
      completeUntil,
      hasUnconsumedRetryOrInProgress: hasPending,
    });
    transcript = resolveClosedTranscript({
      activity,
      attemptStatus: attempt.status,
      assignment: attempt.assignment,
      completeUntil,
      hasUnconsumedRetryOrInProgress: hasPending,
    });
  }

  return {
    attempt: mapAttemptView(attempt, effectiveDueAt, completeUntil),
    correction,
    ...(explanations ? { explanations } : {}),
    ...(transcript ? { transcript } : {}),
    newBadges: [],
  };
}
