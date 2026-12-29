/* Made to Encounter — scoring configuration.
   An editorial default, not a validated psychometric cutoff. */
export const CONFIG = Object.freeze({
  /** Answered items (excluding "Not observed / not sure") a collection needs to be compared fairly. */
  minAnsweredPerCollection: 3,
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
