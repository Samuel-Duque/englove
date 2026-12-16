import { describe, expect, it, vi } from 'vitest';
import { speak, speechSegments } from './speech';

describe('SPEC-12 RF-7 · Detección bilingüe es-CO / en-US en speech.ts', () => {
  it('SPEC-12 RF-7: detecta español en consignas pedagógicas sin tildes ni signos', () => {
    const spanishPrompts = [
      'Ordena las palabras para formar la oracion correcta.',
      'Empareja cada palabra con su significado.',
      'Clasifica los sustantivos en la categoria correcta.',
      'Encuentra las parejas de vocabulario.',
      'Relaciona cada verbo con su tiempo pasado.',
      'Escoge la respuesta correcta antes del tiempo limite.',
    ];

    for (const prompt of spanishPrompts) {
      expect(speechSegments(prompt)).toEqual([{ text: prompt, lang: 'es-CO' }]);
    }
  });

  it('SPEC-12 RF-7: detecta inglés en consignas B1–B2 y mezcla bilingüe con dos puntos', () => {
    const englishPrompt = 'Match each expression with its formal definition.';
    expect(speechSegments(englishPrompt)).toEqual([{ text: englishPrompt, lang: 'en-US' }]);

    expect(speechSegments('Escucha y repite: Describe your daily routine.')).toEqual([
      { text: 'Escucha y repite:', lang: 'es-CO' },
      { text: 'Describe your daily routine.', lang: 'en-US' },
    ]);
  });

  it('invoca onEnd sin lanzar si falta speechSynthesis o el texto está vacío', () => {
    const onEndNoWindow = vi.fn();
    speak('Hello', onEndNoWindow);
    expect(onEndNoWindow).toHaveBeenCalledTimes(1);

    const cancel = vi.fn();
    const speakMock = vi.fn();
    vi.stubGlobal('window', { speechSynthesis: { cancel, speak: speakMock } });
    vi.stubGlobal('SpeechSynthesisUtterance', class {});
    try {
      const onEndEmpty = vi.fn();
      speak('   ', onEndEmpty);
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(speakMock).not.toHaveBeenCalled();
      expect(onEndEmpty).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
