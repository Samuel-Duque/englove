import React from "react";
import { ActivityType } from "@upward-english/shared";
import { formatBlankPrompt } from "../../lib/blank-prompt";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface ParsedOption {
  id: string;
  text: string;
}

interface ParsedBlank {
  id: string;
  options: ParsedOption[];
}

interface ParsedBlankItem {
  id: string;
  prompt: string;
  blanks: ParsedBlank[];
}

function parseBlankItems(config: unknown): ParsedBlankItem[] {
  if (!isRecord(config) || !Array.isArray(config.items)) return [];
  const items: ParsedBlankItem[] = [];
  for (const rawItem of config.items) {
    if (!isRecord(rawItem) || typeof rawItem.id !== "string") continue;
    const prompt = typeof rawItem.prompt === "string" ? rawItem.prompt : "";
    const blanks: ParsedBlank[] = [];
    if (Array.isArray(rawItem.blanks)) {
      for (const rawBlank of rawItem.blanks) {
        if (!isRecord(rawBlank) || typeof rawBlank.id !== "string") continue;
        const options: ParsedOption[] = [];
        if (Array.isArray(rawBlank.options)) {
          for (const rawOpt of rawBlank.options) {
            if (
              isRecord(rawOpt) &&
              typeof rawOpt.id === "string" &&
              typeof rawOpt.text === "string"
            ) {
              options.push({ id: rawOpt.id, text: rawOpt.text });
            }
          }
        }
        blanks.push({ id: rawBlank.id, options });
      }
    }
    items.push({ id: rawItem.id, prompt, blanks });
  }
  return items;
}

function buildTextMap(arr: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(arr)) return map;
  for (const entry of arr) {
    if (isRecord(entry) && typeof entry.id === "string" && typeof entry.text === "string") {
      map.set(entry.id, entry.text);
    }
  }
  return map;
}

export interface CorrectionFeedbackProps {
  correction: Record<string, unknown>;
  activityType?: ActivityType;
  activityConfig?: unknown;
  answers?: Record<string, unknown>;
  explanations?: Record<string, string>;
  transcript?: string;
}

export function CorrectionFeedback({
  correction,
  activityType,
  activityConfig,
  answers,
  explanations,
  transcript,
}: CorrectionFeedbackProps) {
  const summary = correction.summary;
  if (
    isRecord(summary) &&
    typeof summary.foundPairs === "number" &&
    typeof summary.totalPairs === "number" &&
    typeof summary.failedSelections === "number"
  ) {
    return (
      <div>
        <p>
          Parejas encontradas: {summary.foundPairs} de {summary.totalPairs}
        </p>
        <p>Intentos fallidos: {summary.failedSelections}</p>
      </div>
    );
  }

  if (
    (activityType === ActivityType.fill_blank || activityType === ActivityType.exam) &&
    isRecord(activityConfig)
  ) {
    const blankItems = parseBlankItems(activityConfig);
    if (blankItems.length > 0) {
      return (
        <div className="space-y-3">
          {blankItems.map((item, itemIdx) => {
            const rawItemCorr = correction[item.id];
            const itemCorr = isRecord(rawItemCorr) ? rawItemCorr : {};
            const rawItemAns = answers?.[item.id];
            const itemAns = isRecord(rawItemAns) ? rawItemAns : {};
            const explanationText = explanations?.[item.id]?.trim() || "";

            return (
              <div
                key={item.id}
                className="rounded-xl border border-amber-200/80 bg-white/80 p-3 space-y-2"
              >
                <p className="font-semibold text-[var(--ink-1,#2B150A)]" lang="en">
                  {itemIdx + 1}. {formatBlankPrompt(item.prompt, item.blanks)}
                </p>

                <div className="space-y-1">
                  {item.blanks.map((blank, blankIdx) => {
                    const blankResult = itemCorr[blank.id];
                    const isCorrect =
                      isRecord(blankResult) && typeof blankResult.correct === "boolean"
                        ? blankResult.correct
                        : null;
                    const rawChosen =
                      typeof itemAns[blank.id] === "string"
                        ? itemAns[blank.id]
                        : answers && typeof answers[blank.id] === "string"
                          ? answers[blank.id]
                          : undefined;
                    const chosenId = typeof rawChosen === "string" ? rawChosen : "";
                    const chosenOption = blank.options.find((opt) => opt.id === chosenId);
                    const chosenText = chosenOption ? chosenOption.text : "Sin responder";

                    return (
                      <div
                        key={blank.id}
                        data-correct={isCorrect ?? undefined}
                        className="flex flex-wrap items-center gap-x-2 gap-y-1"
                      >
                        <span aria-hidden="true">
                          {isCorrect === true ? "✅" : isCorrect === false ? "❌" : "•"}
                        </span>
                        <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                          {item.blanks.length > 1 ? `Espacio ${blankIdx + 1}: ` : ""}
                          {isCorrect === true
                            ? "Correcto"
                            : isCorrect === false
                              ? "Incorrecto"
                              : "Registrada"}
                        </span>
                        <span className="text-[var(--ink-2,#5c3a21)]">
                          · Tu respuesta:{" "}
                          <strong lang={chosenOption ? "en" : undefined}>{chosenText}</strong>
                        </span>
                      </div>
                    );
                  })}
                </div>

                {explanationText && (
                  <div className="rounded-lg bg-amber-50/90 border border-amber-200 p-2.5 text-[var(--ink-1,#2B150A)]">
                    <p className="font-bold text-amber-900">¿Por qué?</p>
                    <p>{explanationText}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }
  }

  if (activityType === ActivityType.listening && isRecord(activityConfig)) {
    const rawQuestions = Array.isArray(activityConfig.questions) ? activityConfig.questions : [];
    const parsedQuestions: Array<{
      id: string;
      prompt: string;
      options: Array<{ id: string; text: string }>;
    }> = [];
    for (const q of rawQuestions) {
      if (!isRecord(q) || typeof q.id !== 'string') continue;
      const options: Array<{ id: string; text: string }> = [];
      if (Array.isArray(q.options)) {
        for (const opt of q.options) {
          if (isRecord(opt) && typeof opt.id === 'string' && typeof opt.text === 'string') {
            options.push({ id: opt.id, text: opt.text });
          }
        }
      }
      parsedQuestions.push({
        id: q.id,
        prompt: typeof q.prompt === 'string' ? q.prompt : '',
        options,
      });
    }

    if (parsedQuestions.length > 0) {
      const trimmedTranscript = transcript?.trim() || '';
      return (
        <div className="space-y-3">
          {parsedQuestions.map((question, qIdx) => {
            const rawCorr = correction[question.id];
            const isCorrect =
              isRecord(rawCorr) && typeof rawCorr.correct === 'boolean' ? rawCorr.correct : null;
            const chosenId =
              answers && typeof answers[question.id] === 'string' ? answers[question.id] : '';
            const chosenOption = question.options.find((opt) => opt.id === chosenId);
            const chosenText = chosenOption ? chosenOption.text : 'Sin responder';
            const explanationText = explanations?.[question.id]?.trim() || '';

            return (
              <div
                key={question.id}
                className="rounded-xl border border-amber-200/80 bg-white/80 p-3 space-y-2"
              >
                <p className="font-semibold text-[var(--ink-1,#2B150A)]" lang="en">
                  {qIdx + 1}. {question.prompt}
                </p>
                <div
                  data-correct={isCorrect ?? undefined}
                  className="flex flex-wrap items-center gap-x-2 gap-y-1"
                >
                  <span aria-hidden="true">
                    {isCorrect === true ? '✅' : isCorrect === false ? '❌' : '•'}
                  </span>
                  <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                    {isCorrect === true
                      ? 'Correcto'
                      : isCorrect === false
                        ? 'Incorrecto'
                        : 'Registrada'}
                  </span>
                  <span className="text-[var(--ink-2,#5c3a21)]">
                    · Tu respuesta:{' '}
                    <strong lang={chosenOption ? 'en' : undefined}>{chosenText}</strong>
                  </span>
                </div>
                {explanationText && (
                  <div className="rounded-lg bg-amber-50/90 border border-amber-200 p-2.5 text-[var(--ink-1,#2B150A)]">
                    <p className="font-bold text-amber-900">¿Por qué?</p>
                    <p>{explanationText}</p>
                  </div>
                )}
              </div>
            );
          })}

          {trimmedTranscript && (
            <details className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
              <summary
                data-testid="student-listening-transcript-toggle"
                className="cursor-pointer font-bold text-amber-950 min-h-12 flex items-center"
              >
                Ver transcripción del audio
              </summary>
              <p
                data-testid="student-listening-transcript-content"
                lang="en"
                className="mt-2 whitespace-pre-wrap text-[var(--ink-1,#2B150A)]"
              >
                {trimmedTranscript}
              </p>
            </details>
          )}
        </div>
      );
    }
  }

  if (activityType === ActivityType.game && isRecord(activityConfig)) {
    const mechanic = typeof activityConfig.mechanic === "string" ? activityConfig.mechanic : "";
    const settings = isRecord(activityConfig.settings) ? activityConfig.settings : null;

    if (mechanic === "match" && settings) {
      const leftMap = buildTextMap(settings.left);
      const rightMap = buildTextMap(settings.right);
      return (
        <div className="space-y-1.5">
          {Object.entries(correction).map(([leftId, value], index) => {
            if (!isRecord(value) || typeof value.correct !== "boolean") return null;
            const leftLabel = leftMap.get(leftId) ?? `Elemento ${index + 1}`;
            const submittedText =
              typeof value.submitted === "string"
                ? (rightMap.get(value.submitted) ?? "Sin responder")
                : "Sin responder";
            const expectedText =
              typeof value.expected === "string" ? (rightMap.get(value.expected) ?? "") : "";
            return (
              <div key={leftId} data-correct={value.correct} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span aria-hidden="true">{value.correct ? "✅" : "❌"}</span>
                  <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                    <span lang="en">{leftLabel}</span>:{" "}
                    {value.correct ? "Correcto" : "Incorrecto"}
                  </span>
                </div>
                <p className="pl-5 text-[var(--ink-2,#5c3a21)]">
                  Tu respuesta: <strong>{submittedText}</strong>
                  {!value.correct && expectedText ? (
                    <>
                      {" "}
                      · Correcta: <strong>{expectedText}</strong>
                    </>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
      );
    }

    if (mechanic === "order_words") {
      return (
        <div className="space-y-1.5">
          {Object.entries(correction).map(([itemId, value], index) => {
            if (!isRecord(value) || typeof value.correct !== "boolean") return null;
            const submittedText =
              typeof value.submitted === "string" && value.submitted.trim().length > 0
                ? value.submitted
                : "Sin responder";
            const expectedText =
              typeof value.expected === "string" ? value.expected : "";
            return (
              <div key={itemId} data-correct={value.correct} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span aria-hidden="true">{value.correct ? "✅" : "❌"}</span>
                  <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                    Oración {index + 1}: {value.correct ? "Correcto" : "Incorrecto"}
                  </span>
                </div>
                <p className="pl-5 text-[var(--ink-2,#5c3a21)]">
                  Tu respuesta:{" "}
                  <strong lang={submittedText !== "Sin responder" ? "en" : undefined}>
                    {submittedText}
                  </strong>
                  {!value.correct && expectedText ? (
                    <>
                      {" "}
                      · Orden esperado: <strong lang="en">{expectedText}</strong>
                    </>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
      );
    }

    if (mechanic === "drag_drop" && settings) {
      const objectMap = buildTextMap(settings.objects);
      const targetMap = buildTextMap(settings.targets);
      return (
        <div className="space-y-1.5">
          {Object.entries(correction).map(([objectId, value], index) => {
            if (!isRecord(value) || typeof value.correct !== "boolean") return null;
            const objLabel = objectMap.get(objectId) ?? `Elemento ${index + 1}`;
            const submittedText =
              typeof value.submitted === "string"
                ? (targetMap.get(value.submitted) ?? "Sin clasificar")
                : "Sin clasificar";
            const expectedText =
              typeof value.expected === "string" ? (targetMap.get(value.expected) ?? "") : "";
            return (
              <div key={objectId} data-correct={value.correct} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span aria-hidden="true">{value.correct ? "✅" : "❌"}</span>
                  <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                    <span lang="en">{objLabel}</span>:{" "}
                    {value.correct ? "Correcto" : "Incorrecto"}
                  </span>
                </div>
                <p className="pl-5 text-[var(--ink-2,#5c3a21)]">
                  Tu respuesta: <strong>{submittedText}</strong>
                  {!value.correct && expectedText ? (
                    <>
                      {" "}
                      · Categoría correcta: <strong>{expectedText}</strong>
                    </>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
      );
    }

    if (mechanic === "timed_choice" && settings) {
      const questionsMap = new Map<
        string,
        { prompt: string; options: Map<string, string> }
      >();
      if (Array.isArray(settings.questions)) {
        for (const q of settings.questions) {
          if (isRecord(q) && typeof q.id === "string" && typeof q.prompt === "string") {
            questionsMap.set(q.id, {
              prompt: q.prompt,
              options: buildTextMap(q.options),
            });
          }
        }
      }
      return (
        <div className="space-y-1.5">
          {Object.entries(correction).map(([qId, value], index) => {
            if (!isRecord(value) || typeof value.correct !== "boolean") return null;
            const qMeta = questionsMap.get(qId);
            const promptText = qMeta?.prompt ?? `Pregunta ${index + 1}`;
            const submittedText =
              typeof value.submitted === "string"
                ? (qMeta?.options.get(value.submitted) ?? "Sin responder")
                : "Sin responder";
            const expectedText =
              typeof value.expected === "string" ? (qMeta?.options.get(value.expected) ?? "") : "";
            return (
              <div key={qId} data-correct={value.correct} className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span aria-hidden="true">{value.correct ? "✅" : "❌"}</span>
                  <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                    <span lang={qMeta ? "en" : undefined}>{promptText}</span>:{" "}
                    {value.correct ? "Correcto" : "Incorrecto"}
                  </span>
                </div>
                <p className="pl-5 text-[var(--ink-2,#5c3a21)]">
                  Tu respuesta: <strong>{submittedText}</strong>
                  {!value.correct && expectedText ? (
                    <>
                      {" "}
                      · Correcta: <strong>{expectedText}</strong>
                    </>
                  ) : null}
                </p>
              </div>
            );
          })}
        </div>
      );
    }
  }

  return Object.entries(correction).map(([itemId, value], index) => {
    if (!isRecord(value)) return null;
    if (typeof value.correct === "boolean") {
      return (
        <div key={itemId} data-correct={value.correct}>
          <span aria-hidden="true">{value.correct ? "✅" : "❌"}</span>{" "}
          <span className="font-semibold text-[var(--ink-1,#2B150A)]">
            Respuesta {index + 1}: {value.correct ? "Correcto" : "Incorrecto"}
          </span>
        </div>
      );
    }
    return (
      <div key={itemId} className="space-y-1">
        {Object.entries(value).map(([blankId, result], blankIndex) => {
          if (!isRecord(result) || typeof result.correct !== "boolean")
            return null;
          return (
            <div key={blankId} data-correct={result.correct} className="flex items-center gap-2">
              <span aria-hidden="true">{result.correct ? "✅" : "❌"}</span>
              <span className="font-semibold text-[var(--ink-1,#2B150A)]">
                Espacio {blankIndex + 1}:{" "}
                {result.correct ? "Correcto" : "Incorrecto"}
              </span>
            </div>
          );
        })}
      </div>
    );
  });
}
