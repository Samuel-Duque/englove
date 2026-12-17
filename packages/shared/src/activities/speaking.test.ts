import { describe, expect, it } from "vitest";
import { ActivityType } from "../enums";
import { toPublicConfig } from "./registry";
import { SpeakingConfigSchema } from "./speaking";

describe("ERR-06: validación de duración de speaking", () => {
  it("explica en español el límite máximo de grabación", () => {
    const result = SpeakingConfigSchema.safeParse({
      prompt: "Hello",
      maxDurationSeconds: 500,
    });
    expect(result.success).toBe(false);
    if (!result.success)
      expect(result.error.issues[0]?.message).toBe(
        "La grabación no puede durar más de 300 segundos",
      );
  });
});

describe("S01-01: consigna y exampleUrl de speaking (SPEC-03 RF-5)", () => {
  it("acepta exampleUrl ausente, null o HTTPS válido y conserva consigna y límites", () => {
    const withNull = SpeakingConfigSchema.safeParse({
      prompt: "Describe your day.",
      exampleUrl: null,
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect(withNull.success).toBe(true);
    if (withNull.success) {
      expect(withNull.data).toEqual({
        prompt: "Describe your day.",
        exampleUrl: undefined,
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
        showRubricToStudent: false,
      });
    }

    const withoutExample = SpeakingConfigSchema.safeParse({
      prompt: "Describe your day.",
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect(withoutExample.success).toBe(true);
    if (withoutExample.success) {
      expect(withoutExample.data.prompt).toBe("Describe your day.");
      expect(withoutExample.data.exampleUrl).toBeUndefined();
    }

    const withHttps = SpeakingConfigSchema.safeParse({
      prompt: "Describe your day.",
      exampleUrl: "https://assets.upwardenglish.edu/samples/day.mp3",
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect(withHttps.success).toBe(true);
    if (withHttps.success) {
      expect(withHttps.data.prompt).toBe("Describe your day.");
      expect(withHttps.data.exampleUrl).toBe(
        "https://assets.upwardenglish.edu/samples/day.mp3",
      );
    }
  });

  it("rechaza URLs inválidas y límites fuera de 2..300 s", () => {
    for (const invalidUrl of [
      "http://insecure.example/audio.mp3",
      "javascript:alert(1)",
      "not-a-url",
      "",
      "   ",
    ]) {
      const res = SpeakingConfigSchema.safeParse({
        prompt: "Describe your day.",
        exampleUrl: invalidUrl,
        minDurationSeconds: 2,
        maxDurationSeconds: 180,
      });
      expect(res.success).toBe(false);
    }

    expect(
      SpeakingConfigSchema.safeParse({
        prompt: "Describe your day.",
        minDurationSeconds: 3,
        maxDurationSeconds: 120,
      }).success,
    ).toBe(false);

    expect(
      SpeakingConfigSchema.safeParse({
        prompt: "Describe your day.",
        maxDurationSeconds: 1,
      }).success,
    ).toBe(false);

    expect(
      SpeakingConfigSchema.safeParse({
        prompt: "Describe your day.",
        maxDurationSeconds: 301,
      }).success,
    ).toBe(false);
  });

  it("toPublicConfig omite exampleUrl nulo y conserva exampleUrl HTTPS", () => {
    const withoutExample = toPublicConfig(ActivityType.speaking, {
      prompt: "Describe your day.",
      exampleUrl: null,
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect(withoutExample).toEqual({
      prompt: "Describe your day.",
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect("exampleUrl" in withoutExample).toBe(false);

    const withExample = toPublicConfig(ActivityType.speaking, {
      prompt: "Describe your day.",
      exampleUrl: "https://assets.upwardenglish.edu/samples/day.mp3",
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
    expect(withExample).toEqual({
      prompt: "Describe your day.",
      exampleUrl: "https://assets.upwardenglish.edu/samples/day.mp3",
      minDurationSeconds: 2,
      maxDurationSeconds: 180,
    });
  });

  it("SPEC-12 RF-3: SpeakingConfigSchema valida rubric y showRubricToStudent", () => {
    const parsed = SpeakingConfigSchema.parse({
      prompt: "Describe your home.",
      rubric: "Speak for 30 seconds with clear verbs.",
    });
    expect(parsed.rubric).toBe("Speak for 30 seconds with clear verbs.");
    expect(parsed.showRubricToStudent).toBe(false);
  });
});
