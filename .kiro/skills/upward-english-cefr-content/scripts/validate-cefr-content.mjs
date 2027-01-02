#!/usr/bin/env node
// Validador determinista de contenido MCER para Upward English (skill upward-english-cefr-content).
//
// Verifica contratos reales de @upward-english/shared (validateActivityPayload, resolveActivityDurations,
// toPublicConfig y esquemas Zod compilados en packages/shared/dist) más heurísticas pedagógicas D1-D6 de
// planning/rubrica-pedagogica-a1-b2.md.
//
// Uso (desde la raíz del repositorio):
//   node .agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs <archivo.json> [--publish] [--draft] [--json]
//   cat ejemplo.json | node .agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs - [--publish] [--json]
//
// Códigos de salida:
//   0 = Todos los elementos cumplen el contrato (puede incluir avisos pedagógicos no bloqueantes)
//   1 = Error de JSON, error de contrato (D4) o bloqueo estructural (p. ej. tarjetas/lados duplicados)
//   2 = No se encontró el repositorio, el archivo de entrada o packages/shared/dist compilado

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

function fatal(message) {
  console.error(`validate-cefr-content: ${message}`);
  process.exit(2);
}

function findRepoRoot(startDir) {
  let current = resolve(startDir);
  for (;;) {
    if (
      existsSync(join(current, 'packages', 'shared', 'package.json')) &&
      existsSync(join(current, 'planning', 'rubrica-pedagogica-a1-b2.md'))
    ) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function parseArgs(argv) {
  const opts = {
    input: null,
    isPublishing: true,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(
        'Uso: node validate-cefr-content.mjs <archivo.json | -> [--publish | --draft] [--json]\n' +
          'Por defecto valida en modo publicación (--publish).',
      );
      process.exit(0);
    } else if (arg === '--publish') {
      opts.isPublishing = true;
    } else if (arg === '--draft') {
      opts.isPublishing = false;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg.startsWith('--')) {
      fatal(`opción desconocida: ${arg}`);
    } else if (!opts.input) {
      opts.input = arg;
    } else {
      fatal(`argumento extra inesperado: ${arg}`);
    }
  }
  if (!opts.input) {
    fatal('debes indicar una ruta JSON o "-" para leer desde stdin');
  }
  return opts;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function countWords(text) {
  if (typeof text !== 'string') return 0;
  return text
    .replace(/\{\{[^}]+\}\}/g, ' ___ ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function normalizeEntries(parsedRoot) {
  if (Array.isArray(parsedRoot)) {
    return parsedRoot.map((entry, idx) => unwrapEntry(entry, `items[${idx}]`));
  }
  if (isRecord(parsedRoot) && Array.isArray(parsedRoot.activities)) {
    return parsedRoot.activities.map((entry, idx) => unwrapEntry(entry, `activities[${idx}]`));
  }
  return [unwrapEntry(parsedRoot, 'root')];
}

function unwrapEntry(entry, pathLabel) {
  if (isRecord(entry) && isRecord(entry.activity)) {
    return {
      pathLabel,
      envelope: entry,
      activity: entry.activity,
    };
  }
  return {
    pathLabel,
    envelope: null,
    activity: entry,
  };
}

function collectDetailedZodIssues(shared, type, config, answerKey, isPublishing) {
  const issues = [];
  const pushZod = (prefix, result) => {
    if (!result.success) {
      for (const issue of result.error.issues) {
        const loc = issue.path.length > 0 ? `${prefix}.${issue.path.join('.')}` : prefix;
        issues.push(`${loc}: ${issue.message}`);
      }
    }
  };

  if (type === shared.ActivityType.fill_blank) {
    pushZod('config', shared.FillBlankConfigSchema.safeParse(config));
    if (answerKey !== undefined && answerKey !== null) {
      pushZod('answerKey', shared.FillBlankAnswerKeySchema.safeParse(answerKey));
      if (isRecord(answerKey) && isRecord(answerKey.items)) {
        const values = Object.values(answerKey.items);
        if (values.some((v) => typeof v === 'string')) {
          issues.push(
            'answerKey.items: estructura plana detectada (blankId -> optionId, patrón defectuoso S07-01); debe ser anidada { [itemId]: { [blankId]: optionId } }.',
          );
        }
      }
    }
  } else if (type === shared.ActivityType.exam) {
    const cfgSchema = isPublishing ? shared.ExamPublishConfigSchema : shared.ExamConfigSchema;
    pushZod('config', cfgSchema.safeParse(config));
    if (answerKey !== undefined && answerKey !== null) {
      pushZod('answerKey', shared.ExamAnswerKeySchema.safeParse(answerKey));
    }
  } else if (type === shared.ActivityType.open_question) {
    pushZod('config', shared.OpenQuestionConfigSchema.safeParse(config));
  } else if (type === shared.ActivityType.speaking) {
    pushZod('config', shared.SpeakingConfigSchema.safeParse(config));
  } else if (type === shared.ActivityType.listening) {
    pushZod('config', shared.ListeningConfigSchema.safeParse(config));
    if (answerKey !== undefined && answerKey !== null) {
      pushZod('answerKey', shared.ListeningAnswerKeySchema.safeParse(answerKey));
    }
  } else if (type === shared.ActivityType.game) {
    pushZod('config', shared.GameConfigSchema.safeParse(config));
    if (answerKey !== undefined && answerKey !== null) {
      pushZod('answerKey', shared.GameAnswerKeySchema.safeParse(answerKey));
    }
  }

  return issues;
}

function runPedagogicalChecks(shared, itemWrapper) {
  const blocking = [];
  const warnings = [];
  const { envelope, activity } = itemWrapper;

  const targetSegment =
    envelope && typeof envelope.targetSegment === 'string' ? envelope.targetSegment : null;

  if (envelope) {
    if (
      envelope.targetSegment !== undefined &&
      envelope.targetSegment !== shared.AgeSegment.kids &&
      envelope.targetSegment !== shared.AgeSegment.teens
    ) {
      blocking.push(
        `envelope.targetSegment inválido ("${String(envelope.targetSegment)}"); usa "kids" o "teens".`,
      );
    }
    if (
      envelope.pedagogicalGoal !== undefined &&
      (typeof envelope.pedagogicalGoal !== 'string' || envelope.pedagogicalGoal.trim().length < 8)
    ) {
      warnings.push('D1: envelope.pedagogicalGoal es muy corto; describe el objetivo MCER concreto.');
    }
    if (isRecord(envelope.teacherGuide) && isRecord(envelope.teacherGuide.sampleReview)) {
      const review = envelope.teacherGuide.sampleReview;
      if (typeof review.comment !== 'string' || review.comment.trim().length < 20) {
        warnings.push(
          'D5: teacherGuide.sampleReview.comment debería incluir logro + foco de mejora + pista accionable.',
        );
      }
      if (Array.isArray(review.stickers)) {
        if (review.stickers.length > 3) {
          blocking.push('D5: teacherGuide.sampleReview.stickers excede el máximo de 3 stickers (SPEC-07).');
        }
        for (const code of review.stickers) {
          if (!shared.STICKER_CODES.includes(code)) {
            blocking.push(
              `D5: sticker desconocido "${String(code)}"; códigos válidos: ${shared.STICKER_CODES.join(', ')}.`,
            );
          }
          if (code === 'good_pronunciation' && activity.type !== shared.ActivityType.speaking) {
            warnings.push('D5: el sticker "good_pronunciation" debería reservarse para actividades speaking.');
          }
        }
      }
    }
  }

  const type = activity.type;
  const level = activity.level;
  const config = activity.config;
  if (!isRecord(config)) return { blocking, warnings };

  // D1: instrucciones demasiado vagas
  if (typeof config.instructions === 'string') {
    const trimmed = config.instructions.trim();
    if (trimmed.length > 0 && countWords(trimmed) < 3) {
      warnings.push(
        `D1: config.instructions ("${trimmed}") es demasiado breve/genérica; indica verbo de acción y criterio.`,
      );
    }
  }

  if (type === shared.ActivityType.fill_blank || type === shared.ActivityType.exam) {
    const items = Array.isArray(config.items) ? config.items : [];
    if (type === shared.ActivityType.fill_blank) {
      if (targetSegment === 'kids' && items.length > 8) {
        warnings.push(
          `D1/Edad: ${items.length} ítems en fill_blank para Kids puede sobrecargar la lectura (recomendado 4–6).`,
        );
      }
    }

    if (type === shared.ActivityType.exam && items.length >= 2) {
      const weights = items.map((it) => (typeof it.weight === 'number' ? it.weight : 0));
      const weightSum = weights.reduce((a, b) => a + b, 0);
      if (Math.abs(weightSum - 100) > 0.1) {
        warnings.push(
          `D4: la suma de weight en exam es ${weightSum} (el servidor la normalizará a 100 %, pero se recomienda que sume 100 explícitamente).`,
        );
      }
      if (weights.some((w) => w <= 0)) {
        warnings.push('D4: hay ítems con weight <= 0 en exam; evita preguntas sin valor en la nota.');
      }
      const maxW = Math.max(...weights);
      const minW = Math.min(...weights.filter((w) => w > 0));
      if (minW > 0 && maxW / minW >= 4) {
        warnings.push(
          `D3/D4: desbalance fuerte de pesos en exam (máx ${maxW} vs mín ${minW}); verifica que la complejidad lo justifique.`,
        );
      }
    }

    items.forEach((item, idx) => {
      if (!isRecord(item)) return;
      const words = countWords(item.prompt);
      if (targetSegment === 'kids' && level === 'A1' && words > 16) {
        warnings.push(
          `D1/Edad: item[${idx}] tiene ${words} palabras para Kids A1 (recomendado 5–12 palabras).`,
        );
      }
      const blanks = Array.isArray(item.blanks) ? item.blanks : [];
      blanks.forEach((blank, bIdx) => {
        const opts = Array.isArray(blank.options) ? blank.options : [];
        if ((level === 'A2' || level === 'B1' || level === 'B2') && opts.length < 3) {
          warnings.push(
            `D2: item[${idx}].blanks[${bIdx}] solo tiene ${opts.length} opciones en nivel ${level} (recomendado 3–4 opciones plausibles).`,
          );
        }
      });
    });
  }

  if (type === shared.ActivityType.open_question) {
    const items = shared.getOpenQuestionItems(config);
    items.forEach((it, idx) => {
      const rubric = typeof it.rubric === 'string' ? it.rubric.trim() : '';
      if (!rubric) {
        warnings.push(
          `D5: open_question item[${idx}] no define rubric; añade criterios observables sobre 0,0–5,0 para /revision.`,
        );
      } else if (
        rubric.length < 30 ||
        /^grammar,?\s*vocabulary,?\s*(and\s*)?coherence\.?$/i.test(rubric)
      ) {
        warnings.push(
          `D5: open_question item[${idx}] usa una rúbrica genérica ("${rubric}"); desglosa criterios verificables para ${level}.`,
        );
      }
      if (countWords(it.prompt) < 6) {
        warnings.push(
          `D1: open_question item[${idx}] tiene un prompt muy corto (${countWords(it.prompt)} palabras); especifica extensión y estructura esperada.`,
        );
      }
    });
  }

  if (type === shared.ActivityType.speaking) {
    const maxSec = typeof config.maxDurationSeconds === 'number' ? config.maxDurationSeconds : 120;
    if ((level === 'A1' || level === 'A2') && targetSegment === 'kids' && maxSec > 120) {
      warnings.push(
        `D1/D4: maxDurationSeconds=${maxSec}s es intimidante para Kids ${level} (recomendado 45–90 s).`,
      );
    }
    if (countWords(config.prompt) < 6) {
      warnings.push(
        `D1: speaking.prompt es muy breve (${countWords(config.prompt)} palabras); indica cuántas ideas decir e incluye un ejemplo guía.`,
      );
    }
  }

  if (type === shared.ActivityType.game) {
    const mechanic = config.mechanic;
    const settings = isRecord(config.settings) ? config.settings : {};

    if (typeof activity.title === 'string' && !/\b(A1|A2|B1|B2)\b/i.test(activity.title)) {
      warnings.push(
        'D6/DEC-PED-06: en /juegos no hay filtro por nivel (DEC 130); conviene incluir el nivel (A1–B2) en el título del microjuego.',
      );
    }

    if (mechanic === shared.GameMechanic.memory) {
      const cards = Array.isArray(settings.cards) ? settings.cards : [];
      const normalizedTexts = new Map();
      for (const card of cards) {
        if (!isRecord(card) || typeof card.text !== 'string') continue;
        const norm = card.text.trim().toLowerCase();
        if (normalizedTexts.has(norm)) {
          blocking.push(
            `D3 (Bloqueante): memory contiene tarjetas con texto duplicado "${card.text.trim()}" (provoca falsos fallos al voltear el homónimo de otra pareja).`,
          );
        }
        normalizedTexts.set(norm, card.id);
      }
      const pairCount = cards.length / 2;
      if (pairCount < 4) {
        warnings.push(
          `D4: memory solo tiene ${pairCount} parejas (${cards.length} cartas); recomendado 4–6 en Kids y 6–8 en Teens.`,
        );
      }
      if (targetSegment === 'kids' && pairCount > 6) {
        warnings.push(
          `D1/Edad: memory tiene ${pairCount} parejas para Kids (recomendado 4–6 parejas).`,
        );
      }
    }

    if (mechanic === shared.GameMechanic.match) {
      const left = Array.isArray(settings.left) ? settings.left : [];
      const right = Array.isArray(settings.right) ? settings.right : [];
      const checkSideDuplicates = (arr, sideName) => {
        const seen = new Set();
        for (const el of arr) {
          if (!isRecord(el) || typeof el.text !== 'string') continue;
          const norm = el.text.trim().toLowerCase();
          if (seen.has(norm)) {
            blocking.push(
              `D3 (Bloqueante): match.${sideName} repite el texto "${el.text.trim()}", rompiendo la unicidad semántica del emparejamiento.`,
            );
          }
          seen.add(norm);
        }
      };
      checkSideDuplicates(left, 'left');
      checkSideDuplicates(right, 'right');
      if (left.length < 4) {
        warnings.push(`D4: match solo tiene ${left.length} pares (recomendado 4–8 pares).`);
      }
    }

    if (mechanic === shared.GameMechanic.drag_drop) {
      const objects = Array.isArray(settings.objects) ? settings.objects : [];
      const targets = Array.isArray(settings.targets) ? settings.targets : [];
      const seenTargets = new Set();
      for (const t of targets) {
        if (!isRecord(t) || typeof t.text !== 'string') continue;
        const norm = t.text.trim().toLowerCase();
        if (seenTargets.has(norm)) {
          blocking.push(`D3 (Bloqueante): drag_drop repite la categoría destino "${t.text.trim()}".`);
        }
        seenTargets.add(norm);
      }
      const seenObjects = new Set();
      for (const o of objects) {
        if (!isRecord(o) || typeof o.text !== 'string') continue;
        const norm = o.text.trim().toLowerCase();
        if (seenObjects.has(norm)) {
          warnings.push(`D3: drag_drop repite el objeto "${o.text.trim()}"; verifica que vaya a la misma categoría.`);
        }
        seenObjects.add(norm);
      }
    }

    if (mechanic === shared.GameMechanic.order_words) {
      if (Array.isArray(settings.tokens) && !Array.isArray(settings.sentences)) {
        warnings.push(
          'D4: order_words usa el formato legado settings.tokens; prefiere settings.sentences multi-oración.',
        );
      }
      const sentences = shared.getOrderWordsSentences(
        settings,
        isRecord(activity.answerKey) && isRecord(activity.answerKey.solution)
          ? activity.answerKey.solution
          : undefined,
      );
      sentences.forEach((s, idx) => {
        const texts = s.tokens.map((t) => t.text.trim().toLowerCase());
        if (texts.includes('and') || texts.includes('or')) {
          warnings.push(
            `D3: order_words oración[${idx}] contiene "${texts.includes('and') ? 'and' : 'or'}"; comprueba manualmente que no permita permutar dos sustantivos/adjetivos válidos (ej. "dogs and cats").`,
          );
        }
        const movableAdverbs = ['yesterday', 'today', 'tomorrow', 'often', 'usually', 'sometimes', 'always'];
        const foundMovable = movableAdverbs.filter((adv) => texts.includes(adv));
        if (foundMovable.length > 0) {
          warnings.push(
            `D3: order_words oración[${idx}] incluye adverbio potencialmente móvil (${foundMovable.join(', ')}); verifica que mayúsculas y puntuación pegada al token fijen un único orden posible.`,
          );
        }
      });
    }

    if (mechanic === shared.GameMechanic.timed_choice) {
      const limit = typeof settings.timeLimitSeconds === 'number' ? settings.timeLimitSeconds : 20;
      const questions = Array.isArray(settings.questions) ? settings.questions : [];
      if (targetSegment === 'kids' && limit < 15) {
        warnings.push(
          `D1/Edad: timed_choice tiene timeLimitSeconds=${limit}s para Kids (recomendado 20–30 s).`,
        );
      }
      questions.forEach((q, idx) => {
        if (!isRecord(q)) return;
        const words = countWords(q.prompt);
        if (words > 20 || (limit <= 10 && words > 12)) {
          warnings.push(
            `D1/D4: timed_choice questions[${idx}] tiene ${words} palabras con límite de ${limit}s; riesgo de evaluar velocidad lectora en vez de inglés (recomendado <= 18 palabras y tiempo suficiente).`,
          );
        }
        const opts = Array.isArray(q.options) ? q.options : [];
        if ((level === 'B1' || level === 'B2') && opts.length < 3) {
          warnings.push(
            `D2: timed_choice questions[${idx}] solo tiene ${opts.length} opciones en ${level} (recomendado 3–4).`,
          );
        }
      });
    }
  }

  if (type === shared.ActivityType.listening) {
    const questions = Array.isArray(config.questions) ? config.questions : [];
    if (targetSegment === 'kids' && questions.length > 6) {
      warnings.push(
        `D1/Edad: ${questions.length} preguntas de listening para Kids puede sobrecargar la atención auditiva (recomendado 3–6).`,
      );
    }
    if (config.maxPlays !== undefined && config.maxPlays !== null) {
      if (targetSegment === 'kids' && typeof config.maxPlays === 'number' && config.maxPlays < 2) {
        warnings.push(
          'D1/Edad: maxPlays=1 en Kids A1–A2 puede generar ansiedad; considera 2–3 o null (ilimitadas).',
        );
      }
    }
    if (config.showTranscriptAfterClose === true && (!config.transcript || !String(config.transcript).trim())) {
      warnings.push(
        'D1: showTranscriptAfterClose=true pero transcript está vacío; agrega la transcripción o desactiva el indicador.',
      );
    }
    questions.forEach((q, idx) => {
      if (!isRecord(q)) return;
      const opts = Array.isArray(q.options) ? q.options : [];
      if (q.kind === 'multiple_choice' && (level === 'B1' || level === 'B2') && opts.length < 3) {
        warnings.push(
          `D2: listening questions[${idx}] tiene ${opts.length} opciones en ${level} (recomendado 3–4).`,
        );
      }
      if (!q.explanation || typeof q.explanation !== 'string' || !q.explanation.trim()) {
        warnings.push(
          `D5: listening questions[${idx}] no tiene explanation («¿Por qué?») para la revelación posterior al cierre.`,
        );
      }
    });
  }

  return { blocking, warnings };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const repoRoot = findRepoRoot(scriptDir) ?? findRepoRoot(process.cwd());
  if (!repoRoot) {
    fatal('no se encontró la raíz del repositorio Upward English');
  }

  const sharedDistPath = join(repoRoot, 'packages', 'shared', 'dist', 'index.mjs');
  if (!existsSync(sharedDistPath)) {
    fatal(
      'no existe packages/shared/dist/index.mjs; ejecuta primero "pnpm --filter @upward-english/shared build"',
    );
  }

  const shared = await import(pathToFileURL(sharedDistPath).href);

  let rawText = '';
  if (opts.input === '-') {
    rawText = readFileSync(0, 'utf8');
  } else {
    const targetPath = resolve(process.cwd(), opts.input);
    if (!existsSync(targetPath)) {
      fatal(`no existe el archivo: ${opts.input}`);
    }
    rawText = readFileSync(targetPath, 'utf8');
  }

  let parsedJson;
  try {
    parsedJson = JSON.parse(rawText.replace(/^\uFEFF/, ''));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (opts.json) {
      console.log(
        JSON.stringify(
          {
            ok: false,
            parseError: msg,
            results: [],
          },
          null,
          2,
        ),
      );
    } else {
      console.error(`ERROR [JSON inválido]: ${msg}`);
    }
    process.exit(1);
  }

  const entries = normalizeEntries(parsedJson);
  const results = [];
  let hasBlockingErrors = false;

  const validTypes = Object.values(shared.ActivityType);
  const validLevels = Object.values(shared.Level);

  for (const item of entries) {
    const contractErrors = [];
    const act = item.activity;

    if (!isRecord(act)) {
      contractErrors.push('El elemento activity debe ser un objeto JSON.');
      hasBlockingErrors = true;
      results.push({
        path: item.pathLabel,
        title: null,
        type: null,
        level: null,
        ok: false,
        contractErrors,
        pedagogicalBlocking: [],
        warnings: [],
      });
      continue;
    }

    if (typeof act.title !== 'string' || act.title.trim().length < 1 || act.title.length > 100) {
      contractErrors.push(
        'title: obligatorio, string de 1 a 100 caracteres (CreateActivityDto).',
      );
    }
    if (!validTypes.includes(act.type)) {
      contractErrors.push(
        `type: valor inválido "${String(act.type)}"; permitidos: ${validTypes.join(', ')}.`,
      );
    }
    if (!validLevels.includes(act.level)) {
      contractErrors.push(
        `level: valor inválido "${String(act.level)}"; permitidos: ${validLevels.join(', ')}.`,
      );
    }
    if (act.config === undefined) {
      contractErrors.push('config: campo obligatorio (CreateActivityDto).');
    }

    // Check prohibited extra scoring/timestamp fields (G-C02 / G-C03)
    for (const forbiddenKey of ['score', 'createdAt', 'updatedAt', 'startedAt', 'finishedAt', 'gradedAt']) {
      if (forbiddenKey in act) {
        contractErrors.push(
          `${forbiddenKey}: no debe incluirse en payloads de actividad (reglas G-C02 / G-C03: servidor exclusivo).`,
        );
      }
    }

    let durations = null;
    let weightsAdjusted = false;
    let publicLeakCheckOk = true;

    if (validTypes.includes(act.type) && act.config !== undefined) {
      try {
        const validated = shared.validateActivityPayload(
          act.type,
          act.config,
          act.answerKey,
          opts.isPublishing,
        );
        weightsAdjusted = validated.weightsAdjusted;

        const publicView = shared.toPublicConfig(
          act.type,
          validated.validConfig,
          validated.validAnswerKey,
        );
        if (
          act.type !== shared.ActivityType.game &&
          ('answerKey' in publicView || 'answer_key' in publicView)
        ) {
          publicLeakCheckOk = false;
          contractErrors.push('G-C04: toPublicConfig expuso answerKey en una actividad calificada.');
        }
        if (
          act.type === shared.ActivityType.listening &&
          ('transcript' in publicView || 'showTranscriptAfterClose' in publicView)
        ) {
          publicLeakCheckOk = false;
          contractErrors.push(
            'SPEC-23 RF-1: toPublicConfig expuso transcript o showTranscriptAfterClose en un intento activo de listening.',
          );
        }
      } catch (err) {
        const mainMsg = err instanceof Error ? err.message : String(err);
        contractErrors.push(`validateActivityPayload: ${mainMsg}`);
        const detailed = collectDetailedZodIssues(
          shared,
          act.type,
          act.config,
          act.answerKey,
          opts.isPublishing,
        );
        for (const issue of detailed) {
          if (!contractErrors.some((existing) => existing.includes(issue))) {
            contractErrors.push(issue);
          }
        }
      }

      try {
        durations = shared.resolveActivityDurations(act.type, act.config, {
          expectedDurationSeconds: act.expectedDurationSeconds,
          minPlausibleSeconds: act.minPlausibleSeconds,
        });
      } catch (err) {
        contractErrors.push(
          `resolveActivityDurations: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }

    const ped =
      contractErrors.length === 0
        ? runPedagogicalChecks(shared, item)
        : { blocking: [], warnings: [] };

    const itemOk = contractErrors.length === 0 && ped.blocking.length === 0 && publicLeakCheckOk;
    if (!itemOk) hasBlockingErrors = true;

    results.push({
      path: item.pathLabel,
      title: typeof act.title === 'string' ? act.title : null,
      type: typeof act.type === 'string' ? act.type : null,
      mechanic:
        act.type === 'game' && isRecord(act.config) && typeof act.config.mechanic === 'string'
          ? act.config.mechanic
          : null,
      level: typeof act.level === 'string' ? act.level : null,
      targetSegment:
        item.envelope && typeof item.envelope.targetSegment === 'string'
          ? item.envelope.targetSegment
          : null,
      ok: itemOk,
      weightsAdjusted,
      durations,
      contractErrors,
      pedagogicalBlocking: ped.blocking,
      warnings: ped.warnings,
    });
  }

  const summary = {
    ok: !hasBlockingErrors,
    mode: opts.isPublishing ? 'publish' : 'draft',
    total: results.length,
    passed: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
    warningsCount: results.reduce((acc, r) => acc + r.warnings.length, 0),
    results,
  };

  if (opts.json) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `Validación MCER (${summary.mode}): ${summary.passed}/${summary.total} aprobadas · ${summary.warningsCount} aviso(s)`,
    );
    for (const r of results) {
      const tag = r.ok ? 'OK' : 'FALLO';
      const kind = r.mechanic ? `${r.type}:${r.mechanic}` : r.type ?? '?';
      const seg = r.targetSegment ? ` · ${r.targetSegment}` : '';
      console.log(`- [${tag}] ${r.path} (${r.level ?? '?'}${seg} · ${kind}) — ${r.title ?? '<sin título>'}`);
      for (const err of r.contractErrors) {
        console.log(`    ERROR [Contrato D4]: ${err}`);
      }
      for (const blk of r.pedagogicalBlocking) {
        console.log(`    ERROR [Rúbrica]: ${blk}`);
      }
      for (const warn of r.warnings) {
        console.log(`    AVISO: ${warn}`);
      }
    }
  }

  process.exit(hasBlockingErrors ? 1 : 0);
}

main().catch((err) => {
  fatal(err instanceof Error ? err.stack ?? err.message : String(err));
});
