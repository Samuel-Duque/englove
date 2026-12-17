import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActivityType } from "@upward-english/shared";
import { CorrectionFeedback } from "./CorrectionFeedback";

describe("ERR-01 & SPEC-12 RF-1/RF-2: retroalimentación de respuestas", () => {
  it("muestra una respuesta por elemento de juego y respeta su resultado (respaldo sin config)", () => {
    const html = renderToStaticMarkup(
      <CorrectionFeedback
        correction={{
          a: { correct: true, expected: "x", submitted: "x" },
          b: { correct: false, expected: "y", submitted: null },
        }}
      />,
    );
    expect(html).toContain("Respuesta 1: Correcto");
    expect(html).toContain("Respuesta 2: Incorrecto");
    expect(html).not.toContain("Espacio");
  });

  it("conserva la retroalimentación por espacios de actividades y exámenes (respaldo sin config)", () => {
    const html = renderToStaticMarkup(
      <CorrectionFeedback
        correction={{ item: { a: { correct: true }, b: { correct: false } } }}
      />,
    );
    expect(html).toContain("Espacio 1: Correcto");
    expect(html).toContain("Espacio 2: Incorrecto");
  });

  it("muestra el resumen de memoria sin convertir sus métricas en errores", () => {
    const html = renderToStaticMarkup(
      <CorrectionFeedback
        correction={{
          summary: { foundPairs: 2, totalPairs: 3, failedSelections: 1 },
          pairs: [],
        }}
      />,
    );
    expect(html).toContain("Parejas encontradas: 2 de 3");
    expect(html).toContain("Intentos fallidos: 1");
    expect(html).not.toContain("Incorrecto");
  });

  it("SPEC-12 RF-1: muestra enunciado, opción elegida y ¿Por qué? en fill_blank/exam sin exponer answer_key", () => {
    const html = renderToStaticMarkup(
      <CorrectionFeedback
        activityType={ActivityType.fill_blank}
        activityConfig={{
          items: [
            {
              id: "item-1",
              prompt: "She {{b-1}} soccer every Sunday.",
              blanks: [
                {
                  id: "b-1",
                  options: [
                    { id: "opt-plays", text: "plays" },
                    { id: "opt-play", text: "play" },
                  ],
                },
              ],
            },
          ],
        }}
        answers={{ "item-1": { "b-1": "opt-play" } }}
        correction={{ "item-1": { "b-1": { correct: false } } }}
        explanations={{
          "item-1": "En presente simple con he/she/it el verbo lleva -s.",
        }}
      />,
    );

    expect(html).toContain("She _____ soccer every Sunday.");
    expect(html).toContain("Incorrecto");
    expect(html).toContain("Tu respuesta:");
    expect(html).toContain("play");
    expect(html).toContain("¿Por qué?");
    expect(html).toContain("En presente simple con he/she/it el verbo lleva -s.");
    // Jamás expone la opción correcta de answer_key cuando el alumno falló
    expect(html).not.toContain(">plays<");
  });

  it("SPEC-12 RF-2: traduce UUIDs submitted/expected a texto legible en match, order_words, drag_drop y timed_choice", () => {
    const matchHtml = renderToStaticMarkup(
      <CorrectionFeedback
        activityType={ActivityType.game}
        activityConfig={{
          mechanic: "match",
          settings: {
            left: [{ id: "l-1", text: "Apple" }],
            right: [
              { id: "r-1", text: "Manzana" },
              { id: "r-2", text: "Pera" },
            ],
          },
        }}
        correction={{
          "l-1": { correct: false, submitted: "r-2", expected: "r-1" },
        }}
      />,
    );
    expect(matchHtml).toContain("Apple");
    expect(matchHtml).toContain("Pera");
    expect(matchHtml).toContain("Manzana");
    expect(matchHtml).not.toContain("l-1");

    const orderHtml = renderToStaticMarkup(
      <CorrectionFeedback
        activityType={ActivityType.game}
        activityConfig={{ mechanic: "order_words", settings: { sentences: [] } }}
        correction={{
          "sent-1": {
            correct: false,
            submitted: "Cat the sleeps",
            expected: "The cat sleeps",
          },
        }}
      />,
    );
    expect(orderHtml).toContain("Oración 1: Incorrecto");
    expect(orderHtml).toContain("Cat the sleeps");
    expect(orderHtml).toContain("The cat sleeps");

    const dragHtml = renderToStaticMarkup(
      <CorrectionFeedback
        activityType={ActivityType.game}
        activityConfig={{
          mechanic: "drag_drop",
          settings: {
            objects: [{ id: "obj-1", text: "Dog" }],
            targets: [
              { id: "tgt-1", text: "Animals" },
              { id: "tgt-2", text: "Fruits" },
            ],
          },
        }}
        correction={{
          "obj-1": { correct: true, submitted: "tgt-1", expected: "tgt-1" },
        }}
      />,
    );
    expect(dragHtml).toContain("Dog");
    expect(dragHtml).toContain("Animals");
    expect(dragHtml).not.toContain("tgt-1");

    const timedHtml = renderToStaticMarkup(
      <CorrectionFeedback
        activityType={ActivityType.game}
        activityConfig={{
          mechanic: "timed_choice",
          settings: {
            timeLimitSeconds: 20,
            questions: [
              {
                id: "q-1",
                prompt: "Capital of UK?",
                options: [
                  { id: "o-1", text: "London" },
                  { id: "o-2", text: "Paris" },
                ],
              },
            ],
          },
        }}
        correction={{
          "q-1": { correct: false, submitted: "o-2", expected: "o-1" },
        }}
      />,
    );
    expect(timedHtml).toContain("Capital of UK?");
    expect(timedHtml).toContain("Paris");
    expect(timedHtml).toContain("London");
    expect(timedHtml).not.toContain("q-1");
  });
});
