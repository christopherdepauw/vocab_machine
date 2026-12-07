#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────
// test.js — pure-logic regression tests for vocab_machine.
//
// Run:  node test.js
//
// HOW IT WORKS: the logic functions live inside index.html (mixed with DOM
// code), so we can't import them. Instead we read index.html, pull out the
// specific pure functions/constants by name, eval just those in a sandbox,
// and assert known input→output. No browser, no deps, ~instant.
//
// WHEN YOU CHANGE LOGIC (stemmer, dup similarity, mScore…), add a case here.
// If a change turns a ✓ into a ✗, you broke something you didn't mean to.
// ─────────────────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');

// Pull a `function name(...){...}` by brace-matching.
function pullFunction(name) {
  const m = new RegExp('function\\s+' + name + '\\s*\\(').exec(script);
  if (!m) throw new Error('function not found in index.html: ' + name);
  let depth = 0, started = false, j = m.index;
  for (; j < script.length; j++) {
    if (script[j] === '{') { depth++; started = true; }
    else if (script[j] === '}') { depth--; if (started && depth === 0) { j++; break; } }
  }
  return script.slice(m.index, j);
}
// Pull a single-line `const name = ...;`.
function pullConst(name) {
  const m = new RegExp('const\\s+' + name + '\\s*=.*?;').exec(script);
  if (!m) throw new Error('const not found in index.html: ' + name);
  return m[0];
}

// Assemble the pure slice (order doesn't matter — they hoist / are consts).
const slice = [
  pullConst('MODEL_THRESHOLD'), pullConst('FUZZY_THRESHOLD'),
  pullConst('NOR_VOWELS'), pullConst('NOR_VALID_S'), pullConst('NOR_S1'), pullConst('NOR_S3'),
  pullFunction('stripParens'), pullFunction('levenshtein'), pullFunction('norStem'),
  pullFunction('normForDup'), pullFunction('dupStems'), pullFunction('dupTrigrams'),
  pullFunction('diceOnSets'), pullFunction('dupSimCore'), pullFunction('dupSimilarity'),
  pullFunction('dupMatchType'), pullFunction('computeModelScore'),
].join('\n');

const api = new Function(slice + `
  ;return { norStem, dupSimilarity, dupMatchType, computeModelScore, FUZZY_THRESHOLD, MODEL_THRESHOLD };`)();
const { norStem, dupSimilarity, dupMatchType, computeModelScore, FUZZY_THRESHOLD, MODEL_THRESHOLD } = api;

// ── tiny assertion harness ───────────────────────────────────────────────
let pass = 0, fail = 0;
const ok = (cond, label) => { cond ? pass++ : fail++; console.log(`  ${cond ? '✓' : '✗ FAIL'}  ${label}`); };
const section = s => console.log(`\n${s}`);

// ── 1. Stemmer: these pairs MUST share a base form ───────────────────────
section('Stemmer — same lemma collapses');
for (const [a, b] of [
  ['huset','hus'], ['begrepet','begrep'], ['reaksjoner','reaksjon'],
  ['forholdet','forhold'], ['katte','katt'], ['oppløsninger','oppløsning'],
  ['landet','land'], ['kvinnen','kvinne'],
]) ok(norStem(a) === norStem(b), `${a} ≡ ${b}  (${norStem(a)} / ${norStem(b)})`);

section('Stemmer — distinct words must NOT collapse');
for (const [a, b] of [['stå','forstå'], ['tak','takk'], ['katt','hund']])
  ok(norStem(a) !== norStem(b), `${a} ≠ ${b}`);

// ── 2. Duplicate similarity routing (>= threshold = flagged) ─────────────
section('Dup similarity — should flag (>= ' + FUZZY_THRESHOLD + ')');
for (const [a, b] of [
  ['stå i et forhold','stå i et forhold til'], ['ta hensyn til','ta til hensyn'],
  ['å gå','gå'], ['huset','hus'], ['bil','bil (vehicle)'],
]) ok(dupSimilarity(a, b) >= FUZZY_THRESHOLD, `${a}  ↔  ${b}  = ${dupSimilarity(a,b).toFixed(2)}`);

section('Dup similarity — must NOT flag');
for (const [a, b] of [
  ['gå i oppløsning','gå på tur'], ['få med seg','få tak i'],
  ['gå','gå i oppløsning'], ['stå','forstå'], ['katt','hund'],
]) ok(dupSimilarity(a, b) < FUZZY_THRESHOLD, `${a}  ↔  ${b}  = ${dupSimilarity(a,b).toFixed(2)}`);

// ── 3. Dup match-type classification ─────────────────────────────────────
section('Dup match-type');
ok(dupMatchType(['hus'], ['hus']) === 'base', 'identical stems → base');
ok(dupMatchType(['stå','i','et','forhold'], ['stå','i','et','forhold','til']) === 'phrase', 'containment → phrase');

// ── 4. mScore routing tiers ──────────────────────────────────────────────
section('mScore — routing tiers');
const dims = o => Object.assign({ D:1, I:1, Rr:2, Yp:1, Ys:1, Rk:0, S:0, mp:0, asp:0 }, o);
ok(computeModelScore(dims({ I:2, Ys:3, D:3, Yp:2, Ix:1 })) < MODEL_THRESHOLD, 'transparent stacked item → Sonnet (the "sette i perspektiv" bug)');
ok(computeModelScore(dims({ I:3 })) >= 60, 'false friend (I=3) → confident Opus (override)');
ok(computeModelScore(dims({ S:1 })) >= 60, 'structural word → confident Opus (override)');
ok(computeModelScore(dims({ Op:2 })) >= MODEL_THRESHOLD, 'opaque phraseme (Op=2) → Opus');
ok(computeModelScore(dims({})) < MODEL_THRESHOLD, 'plain low-signal item → Sonnet');

// ── summary ──────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
