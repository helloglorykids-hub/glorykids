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
 * @returns {{ kind: 'single'|'tie'|'broad'|'unranked', suggested: string[], reason?: 'incomplete'|'low' }}
 *   single   – one collection suggested
 *   tie      – 2 collections (fewer than `broadAt`) suggested equally
 *   broad    – `broadAt`+ collections within the margin → broad exploration (UI shows all six)
 *   unranked – a collection had too few answers, or the top mean was too low (UI shows all six, no ranking)
 *   `suggested` is always in canonical order, never ranked.
 */
export function scoreAnswers(questions, answers, cfg = CONFIG) {
  const stats = collectionStats(questions, answers);
  const incomplete = COLLECTION_ORDER.some(c => stats[c].answered < cfg.minAnsweredPerCollection);
  if (incomplete) return { kind: 'unranked', suggested: [], reason: 'incomplete' };

  const top = Math.max(...COLLECTION_ORDER.map(c => stats[c].mean));
  if (top < cfg.minTopMean - EPS) return { kind: 'unranked', suggested: [], reason: 'low' };

  const suggested = COLLECTION_ORDER.filter(c => stats[c].mean >= top - cfg.nearTieMargin - EPS);
  if (suggested.length >= cfg.broadAt) return { kind: 'broad', suggested };
  return { kind: suggested.length === 1 ? 'single' : 'tie', suggested };
}
