/* Made to Encounter — scoring configuration.
   These thresholds are EDITORIAL DEFAULTS FOR A PILOT, not validated
   psychometric cutoffs. Change them here only; nothing else hard-codes them. */
export const CONFIG = Object.freeze({
  /** Answered items (excluding "Not observed / not sure") needed per collection to compare. */
  minAnsweredPerCollection: 3,
  /** If the highest collection mean is below this, show all six unranked. */
  minTopMean: 1.5,
  /** Collections within this distance of the top mean are all suggested. */
  nearTieMargin: 0.25,
  /** This many suggestions or more = "broad exploration". */
  broadAt: 3,
});

/** Canonical display order. Never implies a ranking. */
export const COLLECTION_ORDER = Object.freeze(['dreamer', 'listener', 'feeler', 'knower', 'wonderer', 'explorer']);

export const AGE_BANDS = Object.freeze(['3-5', '6-8', '9-13']);

/** Response scale. `null` = We haven’t seen this yet / I’m not sure (excluded from scoring). Labels are copy v3; values unchanged. */
export const SCALE = Object.freeze([
  { key: '1', value: 0, label: 'Rarely' },
  { key: '2', value: 1, label: 'Sometimes' },
  { key: '3', value: 2, label: 'Often' },
  { key: '4', value: 3, label: 'Most times they have the chance' },
  { key: '0', value: null, label: 'We haven’t seen this yet / I’m not sure' },
]);
