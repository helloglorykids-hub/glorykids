/* Seeded question ordering: interleaves collections so the six never appear
   in blocks, and the same seed always gives the same order (stable on reload/Back). */
import { COLLECTION_ORDER } from './config.js';

/** mulberry32 — small, fast, deterministic PRNG. Returns floats in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Round-robin interleave: each round has one question from every collection
 * (in a shuffled collection order), and no two consecutive questions share a collection.
 */
export function orderQuestions(questions, seed) {
  const rand = rng(seed);
  const groups = Object.fromEntries(COLLECTION_ORDER.map(c => [c, shuffle(questions.filter(q => q.collection === c), rand)]));
  const rounds = Math.max(...COLLECTION_ORDER.map(c => groups[c].length));
  const out = [];
  for (let r = 0; r < rounds; r++) {
    let order = shuffle(COLLECTION_ORDER.filter(c => groups[c][r]), rand);
    const prev = out.length ? out[out.length - 1].collection : null;
    if (order.length > 1 && order[0] === prev) [order[0], order[1]] = [order[1], order[0]];
    order.forEach(c => out.push(groups[c][r]));
  }
  return out;
}

/** A fresh random seed (crypto when available). */
export function newSeed() {
  const c = globalThis.crypto;
  if (c && c.getRandomValues) return c.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 2 ** 32);
}
