/* Pure quiz-state transitions (no DOM, no storage) so flow rules are unit-testable. */

export const initialState = seed => ({ age: null, role: null, seed, answers: {}, i: 0 });

/** Saving the profile. Changing the age band clears every answer and restarts at prompt 1. */
export function setProfile(state, { age, role }) {
  const changed = state.age !== null && state.age !== age;
  return changed
    ? { ...state, age, role, answers: {}, i: 0 }
    : { ...state, age, role };
}

/** Record an answer (0..3, or null = Not observed / not sure) for the current prompt. */
export function recordAnswer(state, id, value) {
  return { ...state, answers: { ...state.answers, [id]: value } };
}

export const goTo = (state, i, total) => ({ ...state, i: Math.max(0, Math.min(total - 1, i)) });

/** Every prompt in the list has a recorded response (a "not sure" counts as a response). */
export const isComplete = (state, ids) => ids.every(id => id in state.answers);
