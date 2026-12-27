import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActivityType,
  AssignmentItemAnalysisResponse,
  AttemptStatus,
  ExamAnswerKeySchema,
  ExamConfigSchema,
  FillBlankAnswerKeySchema,
  FillBlankConfigSchema,
  ItemAnalysisBlank,
  ListeningAnswerKeySchema,
  ListeningConfigSchema,
} from '@upward-english/shared';
import { PrismaService } from '../prisma/prisma.service';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

interface NormalizedBlankOption {
  id: string;
  text: string;
}

interface NormalizedAnalysisBlank {
  id: string;
  options: NormalizedBlankOption[];
}

interface NormalizedAnalysisItem {
  id: string;
  prompt: string;
  blanks: NormalizedAnalysisBlank[];
}

function buildPromptPreview(
  rawPrompt: string,
  blanks: ReadonlyArray<{ id: string }>,
  currentBlankId: string,
): string {
  const indexById = new Map(blanks.map((b, idx) => [b.id, idx + 1]));
  const rendered = rawPrompt
    .replace(/\{\{([^}]+)\}\}/g, (_match, rawId: string) => {
      const id = rawId.trim();
      const num = indexById.get(id);
      if (id === currentBlankId) {
        return `[espacio ${num ?? '?'}*]`;
      }
      return num ? `[espacio ${num}]` : '[espacio]';
    })
    .replace(/\s+/g, ' ')
    .trim();

  if (rendered.length <= 160) return rendered;
  return `${rendered.slice(0, 157).trimEnd()}…`;
}

function extractAnswersObject(payload: unknown): Record<string, unknown> {
  if (!isRecord(payload)) return {};
  const rawAnswers = payload.answers;
  return isRecord(rawAnswers) ? rawAnswers : {};
}

@Injectable()
export class AssignmentItemAnalysisService {
  constructor(private readonly prisma: PrismaService) {}

  async getItemAnalysis(
    organizationId: string,
    assignmentId: string,
  ): Promise<AssignmentItemAnalysisResponse> {
    const assignment = await this.prisma.assignment.findFirst({
      where: {
        id: assignmentId,
        organization_id: organizationId,
      },
      include: {
        activity: {
          select: {
            id: true,
            title: true,
            type: true,
            fill_blank_detail: {
              // guardrails-ignore G-C04: lectura controlada de answer_key en servidor para diagnóstico docente por ítem (SPEC-20 RF-5)
              select: { config: true, answer_key: true },
            },
            exam_detail: {
              // guardrails-ignore G-C04: lectura controlada de answer_key en servidor para diagnóstico docente por ítem (SPEC-20 RF-5)
              select: { config: true, answer_key: true },
            },
            listening_detail: {
              // guardrails-ignore G-C04: lectura controlada de answer_key en servidor para diagnóstico docente por ítem (SPEC-23 RF-5)
              select: { config: true, answer_key: true },
            },
          },
        },
      },
    });

    if (!assignment) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'ASSIGNMENT_NOT_FOUND',
        message: 'Asignación no encontrada',
      });
    }

    const { activity } = assignment;
    if (
      activity.type !== ActivityType.fill_blank &&
      activity.type !== ActivityType.exam &&
      activity.type !== ActivityType.listening
    ) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        code: 'ITEM_ANALYSIS_UNSUPPORTED_TYPE',
        message:
          'El diagnóstico por pregunta está disponible únicamente para actividades de completar espacios, exámenes y comprensión auditiva (Listening)',
      });
    }

    let items: NormalizedAnalysisItem[] = [];
    let keyItems: Record<string, Record<string, string>> = {};

    if (activity.type === ActivityType.fill_blank && activity.fill_blank_detail) {
      const parsedConfig = FillBlankConfigSchema.safeParse(activity.fill_blank_detail.config);
      const parsedKey = FillBlankAnswerKeySchema.safeParse(activity.fill_blank_detail.answer_key);
      items = parsedConfig.success ? parsedConfig.data.items : [];
      keyItems = parsedKey.success ? parsedKey.data.items : {};
    } else if (activity.type === ActivityType.exam && activity.exam_detail) {
      const parsedConfig = ExamConfigSchema.safeParse(activity.exam_detail.config);
      const parsedKey = ExamAnswerKeySchema.safeParse(activity.exam_detail.answer_key);
      items = parsedConfig.success ? parsedConfig.data.items : [];
      keyItems = parsedKey.success ? parsedKey.data.items : {};
    } else if (activity.type === ActivityType.listening && activity.listening_detail) {
      const parsedConfig = ListeningConfigSchema.safeParse(activity.listening_detail.config);
      const parsedKey = ListeningAnswerKeySchema.safeParse(activity.listening_detail.answer_key);
      const questions = parsedConfig.success ? parsedConfig.data.questions : [];
      const keyQuestions = parsedKey.success ? parsedKey.data.questions : {};
      items = questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        blanks: [{ id: q.id, options: q.options }],
      }));
      keyItems = {};
      for (const [qId, optId] of Object.entries(keyQuestions)) {
        keyItems[qId] = { [qId]: optId };
      }
    }

    const rawAttempts = await this.prisma.attempt.findMany({
      where: {
        organization_id: organizationId,
        assignment_id: assignmentId,
        status: AttemptStatus.graded,
      },
      distinct: ['student_id'],
      orderBy: [{ student_id: 'asc' }, { attempt_number: 'desc' }],
      select: {
        student_id: true,
        attempt_number: true,
        payload: true,
      },
    });

    // Deduplicación defensiva por student_id conservando el mayor attempt_number
    const latestByStudent = new Map<string, { attemptNumber: number; answers: Record<string, unknown> }>();
    for (const row of rawAttempts) {
      const prev = latestByStudent.get(row.student_id);
      if (!prev || row.attempt_number > prev.attemptNumber) {
        latestByStudent.set(row.student_id, {
          attemptNumber: row.attempt_number,
          answers: extractAnswersObject(row.payload),
        });
      }
    }

    const studentAnswersList = [...latestByStudent.values()].map((entry) => entry.answers);
    const gradedStudentCount = studentAnswersList.length;

    const blanks: ItemAnalysisBlank[] = [];

    for (let itemIdx = 0; itemIdx < items.length; itemIdx += 1) {
      const item = items[itemIdx];
      if (!item) continue;
      const itemKey = keyItems[item.id] ?? {};

      for (let blankIdx = 0; blankIdx < item.blanks.length; blankIdx += 1) {
        const blank = item.blanks[blankIdx];
        if (!blank) continue;

        const expectedOptionId = itemKey[blank.id];
        const optionTextById = new Map(blank.options.map((opt) => [opt.id, opt.text]));
        const expectedOptionText =
          (expectedOptionId ? optionTextById.get(expectedOptionId) : undefined) ?? '';

        let correctCount = 0;
        let incorrectCount = 0;
        let unansweredCount = 0;
        const incorrectCounts = new Map<string, number>();

        for (const answers of studentAnswersList) {
          const rawItemAns = answers[item.id];
          const nestedAns =
            isRecord(rawItemAns) && typeof rawItemAns[blank.id] === 'string'
              ? String(rawItemAns[blank.id])
              : undefined;
          const legacyAns =
            (activity.type === ActivityType.fill_blank || activity.type === ActivityType.listening) &&
            typeof answers[blank.id] === 'string'
              ? String(answers[blank.id])
              : undefined;

          const submittedRaw = nestedAns ?? legacyAns;
          const submitted = submittedRaw ? submittedRaw.trim() : '';

          if (!submitted || !optionTextById.has(submitted)) {
            unansweredCount += 1;
            continue;
          }

          if (expectedOptionId && submitted === expectedOptionId) {
            correctCount += 1;
          } else {
            incorrectCount += 1;
            incorrectCounts.set(submitted, (incorrectCounts.get(submitted) ?? 0) + 1);
          }
        }

        let topDistractor: { optionId: string; text: string; count: number } | null = null;
        for (const opt of blank.options) {
          if (opt.id === expectedOptionId) continue;
          const count = incorrectCounts.get(opt.id) ?? 0;
          if (count > 0 && (!topDistractor || count > topDistractor.count)) {
            topDistractor = {
              optionId: opt.id,
              text: opt.text,
              count,
            };
          }
        }

        const accuracyPercent =
          gradedStudentCount > 0 ? Math.round((correctCount / gradedStudentCount) * 100) : 0;
        const needsReinforcement = gradedStudentCount > 0 && accuracyPercent < 60;

        blanks.push({
          itemId: item.id,
          itemIndex: itemIdx + 1,
          blankId: blank.id,
          blankIndex: blankIdx + 1,
          promptPreview:
            activity.type === ActivityType.listening
              ? item.prompt.length <= 160
                ? item.prompt
                : `${item.prompt.slice(0, 157).trimEnd()}…`
              : buildPromptPreview(item.prompt, item.blanks, blank.id),
          correctCount,
          incorrectCount,
          unansweredCount,
          accuracyPercent,
          needsReinforcement,
          expectedOptionText,
          topDistractor,
        });
      }
    }

    blanks.sort((a, b) => {
      if (a.accuracyPercent !== b.accuracyPercent) {
        return a.accuracyPercent - b.accuracyPercent;
      }
      if (a.itemIndex !== b.itemIndex) {
        return a.itemIndex - b.itemIndex;
      }
      return a.blankIndex - b.blankIndex;
    });

    return {
      assignmentId: assignment.id,
      activityId: activity.id,
      activityTitle: activity.title,
      activityType: activity.type,
      gradedStudentCount,
      evaluatedAt: new Date().toISOString(),
      blanks,
    };
  }
}
