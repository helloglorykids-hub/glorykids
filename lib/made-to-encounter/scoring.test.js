import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scoreAnswers, collectionStats, isAnswered } from './scoring.js';
import { orderQuestions, rng } from './order.js';
import { initialState, setProfile, recordAnswer, isComplete } from './quiz-state.js';
import { CONFIG, COLLECTION_ORDER, AGE_BANDS } from './config.js';

const BANK = JSON.parse(readFileSync(new URL('../../data/made-to-encounter/questions.json', import.meta.url), 'utf8'));
const band = b => BANK.filter(q => q.ageBand === b);
const Q = band('6-8');

/** answers from { dreamer: [3,3,2,null], ... }; collections not listed get `rest` (default all 0s). */
function build(qs, spec, rest = [0, 0, 0, 0]) {
  const out = {};
  for (const c of COLLECTION_ORDER) {
    const vals = spec[c] ?? rest;
    qs.filter(q => q.collection === c).forEach((q, k) => { if (vals[k] !== undefined) out[q.id] = vals[k]; });
  }
  return out;
}

/* ---------------- Question bank ---------------- */
test('bank: 72 prompts, 24 per age band, 4 per collection, unique ids, exact schema', () => {
  assert.equal(BANK.length, 72);
  assert.equal(new Set(BANK.map(q => q.id)).size, 72);
  for (const b of AGE_BANDS) {
    const qs = band(b);
    assert.equal(qs.length, 24, b);
    for (const c of COLLECTION_ORDER) assert.equal(qs.filter(q => q.collection === c).length, 4, `${b} ${c}`);
  }
  for (const q of BANK) {
    assert.deepEqual(Object.keys(q).sort(), ['ageBand', 'collection', 'id', 'text']);
    assert.ok(q.text.length > 10 && /[.?]$/.test(q.text), q.id);
  }
});

/* ---------------- Scoring ---------------- */
test('clear single suggestion', () => {
  const r = scoreAnswers(Q, build(Q, { dreamer: [3, 3, 2, 3], listener: [1, 1, 1, 1] }));
  assert.deepEqual(r, { kind: 'single', suggested: ['dreamer'] });
});

test('"Not observed / not sure" (null) is excluded, not scored as 0', () => {
  const r = scoreAnswers(Q, build(Q, { wonderer: [3, 3, 3, null], explorer: [2, 2, 2, 2] }));
  assert.deepEqual(r, { kind: 'single', suggested: ['wonderer'] });
  assert.equal(collectionStats(Q, build(Q, { wonderer: [3, 3, 3, null] })).wonderer.answered, 3);
});

test('missing answers (never answered) are excluded too', () => {
  const r = scoreAnswers(Q, build(Q, { feeler: [3, 3, 3] }));
  assert.deepEqual(r, { kind: 'single', suggested: ['feeler'] });
});

test('a guide with fewer than 3 answers cannot beat one the family answered properly', () => {
  const r = scoreAnswers(Q, build(Q, { dreamer: [2, 2, 2, 2], knower: [3, null, null, null] }));
  assert.deepEqual(r, { kind: 'single', suggested: ['dreamer'] });
});

test('mostly "not sure": still one guide, from whatever was answered', () => {
  const r = scoreAnswers(Q, build(Q, { knower: [2, null, null, null], listener: [1, null, null, null] }, [null, null, null, null]));
  assert.deepEqual(r, { kind: 'single', suggested: ['knower'] });
});

test('every prompt "not sure" → none', () => {
  assert.deepEqual(scoreAnswers(Q, build(Q, {}, [null, null, null, null])), { kind: 'none', suggested: [] });
});

test('low answers still give one guide', () => {
  assert.deepEqual(scoreAnswers(Q, build(Q, { explorer: [1, 0, 0, 0] })), { kind: 'single', suggested: ['explorer'] });
});

test('close scores: the higher one wins', () => {
  assert.deepEqual(scoreAnswers(Q, build(Q, { dreamer: [2, 2, 2, 2], feeler: [2, 2, 2, 1] })).suggested, ['dreamer']);
  assert.deepEqual(scoreAnswers(Q, build(Q, { knower: [3, 2, 2, null], wonderer: [2, 2, 2, 3] })).suggested, ['knower']);
});

test('exact tie: more "Most times" answers, then more answers', () => {
  assert.deepEqual(scoreAnswers(Q, build(Q, { listener: [2, 2, 2, 2], knower: [3, 3, 1, 1] })).suggested, ['knower']);
  assert.deepEqual(scoreAnswers(Q, build(Q, { listener: [2, 2, 2, null], wonderer: [2, 2, 2, 2] })).suggested, ['wonderer']);
});

test('all answers the same: one guide, stable for a quiz, and no guide favoured across quizzes', () => {
  const ans = build(Q, {}, [2, 2, 2, 2]), wins = {};
  for (let seed = 1; seed <= 3000; seed++) {
    const a = scoreAnswers(orderQuestions(Q, seed), ans), b = scoreAnswers(orderQuestions(Q, seed), ans);
    assert.deepEqual(a, b);
    assert.equal(a.suggested.length, 1);
    wins[a.suggested[0]] = (wins[a.suggested[0]] || 0) + 1;
  }
  for (const c of COLLECTION_ORDER) assert.ok(wins[c] > 400 && wins[c] < 600, `${c}: ${wins[c]}`);
});

test('any mix of answers, every age band: exactly one guide', () => {
  const rand = rng(99);
  for (const b of AGE_BANDS) for (let n = 0; n < 4000; n++) {
    const qs = orderQuestions(band(b), n);
    const ans = Object.fromEntries(qs.map(q => [q.id, rand() < .25 ? null : Math.floor(rand() * 4)]));
    const r = scoreAnswers(qs, ans);
    assert.equal(r.kind, 'single'); assert.equal(r.suggested.length, 1);
  }
});

test('invalid values are ignored rather than scored', () => {
  for (const v of [4, -1, '2', 1.5, undefined, 'x']) assert.equal(isAnswered(v), false, String(v));
  const r = scoreAnswers(Q, build(Q, { dreamer: [3, 3, 3, 9] }));
  assert.deepEqual(r, { kind: 'single', suggested: ['dreamer'] });
});

test('result carries no numbers (no means, percentages or ranks reach the UI)', () => {
  const r = scoreAnswers(Q, build(Q, { dreamer: [3, 3, 2, 3] }));
  assert.ok(!JSON.stringify(r).match(/\d/));
});

test('all three age banks score correctly', () => {
  for (const b of AGE_BANDS) {
    const qs = band(b);
    assert.deepEqual(scoreAnswers(qs, build(qs, { wonderer: [3, 3, 3, 3] })), { kind: 'single', suggested: ['wonderer'] }, b);
  }
});

test('answers from another age band are ignored', () => {
  const other = build(band('3-5'), {}, [3, 3, 3, 3]);
  assert.equal(scoreAnswers(Q, other).kind, 'none');
});

/* ---------------- Ordering ---------------- */
test('ordering: deterministic per seed, a permutation of the band, differs across seeds', () => {
  const a = orderQuestions(Q, 42), b = orderQuestions(Q, 42), c = orderQuestions(Q, 43);
  assert.deepEqual(a.map(q => q.id), b.map(q => q.id));
  assert.notDeepEqual(a.map(q => q.id), c.map(q => q.id));
  assert.deepEqual(a.map(q => q.id).sort(), Q.map(q => q.id).sort());
});

test('ordering: collections interleaved — never two in a row, every round of 6 has all six', () => {
  for (let seed = 1; seed <= 500; seed++) {
    for (const b of AGE_BANDS) {
      const o = orderQuestions(band(b), seed);
      for (let i = 1; i < o.length; i++) assert.notEqual(o[i].collection, o[i - 1].collection, `seed ${seed} ${b} @${i}`);
      for (let r = 0; r < 4; r++) assert.equal(new Set(o.slice(r * 6, r * 6 + 6).map(q => q.collection)).size, 6);
    }
  }
});

/* ---------------- Quiz state ---------------- */
test('changing the age band mid-flow resets answers and position cleanly', () => {
  let s = setProfile(initialState(7), { age: '6-8', role: 'parent' });
  s = recordAnswer(s, Q[0].id, 3);
  s = { ...s, i: 5 };
  const same = setProfile(s, { age: '6-8', role: 'teacher' });
  assert.equal(same.i, 5);
  assert.equal(same.answers[Q[0].id], 3);
  const changed = setProfile(s, { age: '9-13', role: 'parent' });
  assert.deepEqual(changed.answers, {});
  assert.equal(changed.i, 0);
  assert.equal(changed.age, '9-13');
  assert.equal(s.answers[Q[0].id], 3, 'previous state not mutated');
});

test('"not sure" counts as a response for completion', () => {
  let s = initialState(1);
  s = recordAnswer(s, 'a', null);
  s = recordAnswer(s, 'b', 0);
  assert.equal(isComplete(s, ['a', 'b']), true);
  assert.equal(isComplete(s, ['a', 'b', 'c']), false);
});
