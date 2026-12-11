// Revisión offline y regeneración de documentos derivados; no carga contenido en la API.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { toPublicConfig } from '../../packages/shared/dist/index.mjs';

const folder = dirname(fileURLToPath(import.meta.url));
const repo = resolve(folder, '../..');
const levels = ['A1', 'A2', 'B1', 'B2'];
const types = ['fill_blank', 'open_question', 'speaking', 'game', 'exam'];
const files = levels.flatMap(level => readdirSync(resolve(folder, level)).filter(f => f.endsWith('.json')).sort().map(f => resolve(folder, level, f)));
const entries = files.map(file => JSON.parse(readFileSync(file, 'utf8')));
const results = [];
for (const file of files) {
  const run = spawnSync(process.execPath, [resolve(repo, '.agents/skills/upward-english-cefr-content/scripts/validate-cefr-content.mjs'), file, '--publish', '--json'], { encoding: 'utf8', cwd: repo, windowsHide: true });
  assert.equal(run.status, 0, `${file}: ${run.stderr || run.stdout}`);
  const result = JSON.parse(run.stdout);
  assert.equal(result.total, 1);
  assert.equal(result.warningsCount, 0, JSON.stringify(result));
  results.push({ file: relative(folder, file).replaceAll('\\', '/'), ...result });
}
assert.equal(entries.length, 21);
assert.equal(new Set(entries.map(e => e.bankId)).size, 21);
assert.equal(new Set(entries.map(e => e.activity.title.toLowerCase())).size, 21);
const coverage = levels.map(level => ({ level, ...Object.fromEntries(types.map(type => [type, entries.filter(e => e.activity.level === level && e.activity.type === type).length])) }));
for (const row of coverage) for (const type of types) assert.ok(row[type] >= 1);
const mechanics = entries.filter(e => e.activity.type === 'game').map(e => e.activity.config.mechanic).sort();
assert.deepEqual(mechanics, ['drag_drop', 'match', 'memory', 'order_words', 'timed_choice']);
const allIds = [];
const prompts = [];
function inspect(value) {
  if (Array.isArray(value)) return value.forEach(inspect);
  if (!value || typeof value !== 'object') return;
  for (const [key, item] of Object.entries(value)) {
    if (key === 'id') allIds.push(item);
    if (key === 'prompt') prompts.push(item.replace(/\{\{[^}]+\}\}/g, '___').trim().toLowerCase());
    inspect(item);
  }
}
for (const e of entries) {
  inspect(e.activity.config);
  if (e.activity.type === 'exam') assert.equal(e.activity.config.items.reduce((sum, i) => sum + i.weight, 0), 100);
}
assert.equal(new Set(allIds).size, allIds.length, 'UUID declarados duplicados');
assert.equal(new Set(prompts).size, prompts.length, 'Enunciados exactos duplicados');

const student = ['# Banco A1–B2 — Hoja de lectura del alumno', '', '> Borrador para revisión docente. Solo contenido visible de las tareas, sin claves ni criterios internos. No es una captura de la aplicación ni simula sus controles, barajado o cronómetro. En fill_blank/exam se imprime la consigna aunque S07-02 limita su visibilidad en la aplicación; los títulos también indican la acción.', ''];
const teacher = ['# Banco A1–B2 — Guía docente', '', '> Uso interno. Borradores sin aprobación ni carga en el panel. JSON por actividad = fuente editable; este documento y la hoja del alumno se regeneran con `node planning/banco-actividades-a1-b2/revisar-banco.mjs`.', '', 'Leer la tarea en [la hoja del alumno](./vista-alumno.md) por el mismo ID. En respuestas abiertas, los modelos son ejemplos, nunca claves obligatorias. Crédito parcial por criterio; escala final 0,0–5,0 y autoría de la profesora. Las duraciones propuestas no se han cronometrado con alumnos.', ''];
const rows = [];
const previews = [];
for (let index = 0; index < entries.length; index++) {
  const e = entries[index], a = e.activity, g = e.teacherGuide;
  const config = toPublicConfig(a.type, a.config, a.answerKey);
  // Hoja de lectura: tampoco mostrar las claves de práctica ni la rúbrica transportada en config.
  delete config.answerKey;
  delete config.rubric;
  if (config.items) for (const item of config.items) delete item.rubric;
  previews.push({ bankId: e.bankId, title: a.title, type: a.type, level: a.level, config });
  student.push(`## ${e.bankId} · ${a.title}`, '');
  if (config.instructions) student.push(config.instructions, '');
  if (config.prompt) student.push(config.prompt, '');
  if (config.items) for (const [n, item] of config.items.entries()) {
    student.push(`${n + 1}. ${item.prompt.replace(/\{\{[^}]+\}\}/g, '___')}`);
    for (const blank of item.blanks ?? []) student.push(`   Opciones: ${blank.options.map(o => o.text).join(' / ')}`);
  }
  if (a.type === 'game') {
    const s = config.settings;
    if (config.mechanic === 'match') student.push(`English: ${s.left.map(i => i.text).join(' · ')}`, '', `Español: ${s.right.map(i => i.text).join(' · ')}`);
    if (config.mechanic === 'memory') student.push('Tablero: cuatro pares de verbos y sus formas de pasado. Las cartas se descubren al jugar; no se listan aquí para evitar mostrar las parejas.');
    if (config.mechanic === 'drag_drop') student.push(`Categorías: ${s.targets.map(t => t.text).join(' / ')}`, '', ...s.objects.map(o => `- ${o.text}`));
    if (config.mechanic === 'order_words') student.push(...s.sentences.map((s,n) => `${n+1}. ${[...s.tokens].reverse().map(t => t.text).join(' / ')}`));
    if (config.mechanic === 'timed_choice') student.push(...s.questions.map((q,n) => `${n+1}. ${q.prompt} (${q.options.map(o => o.text).join(' / ')})`));
  }
  student.push('');
  const source = results[index].file;
  rows.push(`| [${e.bankId}](./${source}) | ${a.level} | ${e.targetSegment} | ${a.type} | ${a.config.mechanic ?? '—'} | ${e.pedagogicalGoal} |`);
  teacher.push(`## ${e.bankId} · ${a.title}`, '', `**Ficha:** ${a.level} · ${e.targetSegment} · ${a.type}${a.config.mechanic ? ' / '+a.config.mechanic : ''}. [JSON editable](./${source}).`, '', `**Objetivo:** ${e.pedagogicalGoal}.`, '', `**Duración estimada de trabajo:** ${a.expectedDurationSeconds} s; mínimo técnico plausible propuesto: ${a.minPlausibleSeconds} s.`, '', `**Revisión semántica (D1–D3):** ${g.semanticReview}`, '');
  if (g.distractorNotes) teacher.push(`**Distractores (D2):** ${g.distractorNotes}`, '');
  if (g.solutions) teacher.push('**Soluciones y justificación:**', '', ...g.solutions.map((s,n) => `${n+1}. **${s.answer}** — ${s.explanation}`), '');
  if (a.type === 'game') {
    const s=a.config.settings, key=a.answerKey.solution;
    const textById = Object.fromEntries([...(s.left??[]),...(s.right??[]),...(s.cards??[]),...(s.objects??[]),...(s.targets??[])].map(x=>[x.id,x.text]));
    let answers=[];
    if (key.pairs) answers=(Array.isArray(key.pairs)?key.pairs:Object.entries(key.pairs)).map(([x,y])=>`${textById[x]} → ${textById[y]}`);
    if (key.placements) answers=Object.entries(key.placements).map(([x,y])=>`${textById[x]} → ${textById[y]}`);
    if (key.sentences) answers=s.sentences.map(sentence=>key.sentences[sentence.id].map(id=>sentence.tokens.find(t=>t.id===id).text).join(' '));
    if (key.choices) answers=s.questions.map(q=>`${q.prompt} → ${q.options.find(o=>o.id===key.choices[q.id]).text}`);
    teacher.push('**Solución:**', '', ...answers.map(answer=>`- ${answer}`), '', `**Apoyo docente:** ${g.practiceSupport}`, '');
  }
  for (const item of a.config.items ?? []) if (item.rubric) teacher.push(`**Rúbrica (D5):** ${item.rubric}`, '');
  if (g.assessmentRubric) teacher.push(`**Rúbrica (D5):** ${g.assessmentRubric}`, '');
  if (g.assessmentNotes) teacher.push(g.assessmentNotes, '');
  if (g.modelAnswer) teacher.push(`**Ejemplo de respuesta:** ${g.modelAnswer}`, '');
  if (g.audioModelScript) teacher.push(`**Guion para grabar:** ${g.audioModelScript}`, '');
  if (g.sampleReview) teacher.push(`**Feedback ilustrativo, condicionado a la entrega:** ${g.sampleReview.scenario}`, '', g.sampleReview.comment, '', `Stickers propuestos: ${g.sampleReview.stickers.join(', ')}.`, '');
  teacher.push(`**Gamificación (D6):** ${g.gamification}`, '', '**D4:** contrato de publicación validado; consultar [evidencia por archivo](./validacion.json).', '', `**Decisiones pendientes:** ${g.pendingTeacherDecisions.join(', ')}.`, '', '- [ ] Profesora: aprobar o pedir cambios; registrar fecha, observación y versión del JSON.', '');
}
function forbidPrivate(value) {
  if (Array.isArray(value)) return value.forEach(forbidPrivate);
  if (!value || typeof value !== 'object') return;
  for (const [key,item] of Object.entries(value)) {
    assert.ok(!['answerKey','answer_key','teacherGuide','rubric','solutions','sampleReview'].includes(key));
    forbidPrivate(item);
  }
}
forbidPrivate(previews);
const report = { date: '2026-12-11', total: entries.length, passed: results.filter(r=>r.ok).length, failed: 0, warningsCount: 0, coverage, mechanics, segments: Object.fromEntries(['kids','teens'].map(s=>[s,entries.filter(e=>e.targetSegment===s).length])), uniqueDeclaredIds: allIds.length, uniquePrompts: prompts.length, checks: { duplicateTitles: 0, duplicateIds: 0, duplicatePrompts: 0, examWeights100: true, studentSheetPrivateFieldsAbsent: true }, results };
writeFileSync(resolve(folder,'validacion.json'), JSON.stringify(report,null,2)+'\n');
writeFileSync(resolve(folder,'vista-alumno.md'), student.join('\n').trimEnd()+'\n');
writeFileSync(resolve(folder,'guia-docente.md'), teacher.join('\n').trimEnd()+'\n');
writeFileSync(resolve(folder,'indice.md'), '# Índice de actividades\n\nEstado de todas las filas: pendiente de revisión docente. [Alcance y cobertura](./README.md).\n\n| ID / archivo | Nivel | Segmento | Tipo | Mecánica | Objetivo |\n| --- | --- | --- | --- | --- | --- |\n'+rows.join('\n')+'\n');
console.log(`Validación MCER (publish): ${report.passed}/${report.total} aprobadas · ${report.warningsCount} aviso(s)`);
console.log(JSON.stringify({ coverage, mechanics, segments:report.segments, declaredIds:allIds.length, prompts:prompts.length, checks:report.checks },null,2));
