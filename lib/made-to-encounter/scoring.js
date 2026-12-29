/* Made to Encounter — pure, client-side scoring. No I/O, no globals.
   Output deliberately contains NO numbers: the UI must never show
   means, percentages or rankings. */
import { CONFIG, COLLECTION_ORDER } from './config.js';

const EPS = 1e-9;

/** A recorded answer counts only if it is an integer 0..3. Anything else (null, 'x', undefined) is excluded. */
export const isAnswered = v => Number.isInteger(v) && v >= 0 && v <= 3;

/**
 * Per-collection stats for the given questions and answers.
 * @param {{id:string, collection:string}[]} questions  the band's questions
 * @param {Record<string, number|null>} answers          id → 0..3, or null for not observed
 * @returns {Record<string, {answered:number, mean:number|null}>}
 */
export function collectionStats(questions, answers) {
  const acc = Object.fromEntries(COLLECTION_ORDER.map(c => [c, { sum: 0, answered: 0 }]));
  for (const q of questions) {
    const v = answers[q.id];
    if (!acc[q.collection] || !isAnswered(v)) continue;
    acc[q.collection].sum += v;
    acc[q.collection].answered += 1;
  }
  return Object.fromEntries(COLLECTION_ORDER.map(c => {
    const { sum, answered } = acc[c];
    return [c, { answered, mean: answered ? sum / answered : null }];
  }));
}

/**
 * One guide per child: the collection with the strongest answers.
 * @returns {{ kind: 'single'|'none', suggested: string[] }}
 *   single – exactly one collection
 *   none   – every prompt was "not sure", so there is nothing to go on (UI asks for a few answers)
 *
 * Ties are settled in this order: more "Most times" answers, then more prompts answered,
 * then whichever came up first in this family's quiz. `questions` is in the quiz's seeded
 * order, so no guide is favoured overall and a reload never changes the result.
 */
export function scoreAnswers(questions, answers, cfg = CONFIG) {
  const stats = collectionStats(questions, answers);
  const seen = COLLECTION_ORDER.filter(c => stats[c].answered > 0);
  if (!seen.length) return { kind: 'none', suggested: [] };

  // One lucky answer shouldn't outrank a collection the family answered properly.
  const enough = seen.filter(c => stats[c].answered >= cfg.minAnsweredPerCollection);
  const pool = enough.length ? enough : seen;

  const most = c => questions.filter(q => q.collection === c && answers[q.id] === 3).length;
  const first = c => questions.findIndex(q => q.collection === c);
  const byMean = (a, b) => { const d = stats[b].mean - stats[a].mean; return Math.abs(d) < EPS ? 0 : d; };
  const [winner] = [...pool].sort((a, b) =>
    byMean(a, b) || most(b) - most(a) || stats[b].answered - stats[a].answered || first(a) - first(b));
  return { kind: 'single', suggested: [winner] };
}
