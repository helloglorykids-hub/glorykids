/* Made to Encounter quiz. Everything stays in this browser tab:
   the only network request is the GET for the static question bank.
   Answers, age band, role and nickname live in sessionStorage (cleared when the tab closes)
   and are never sent to the server, analytics or ad trackers. */
import { scoreAnswers } from '/lib/made-to-encounter/scoring.js';
import { orderQuestions, newSeed } from '/lib/made-to-encounter/order.js';
import { initialState, setProfile, recordAnswer, goTo, isComplete } from '/lib/made-to-encounter/quiz-state.js';
import { SCALE } from '/lib/made-to-encounter/config.js';
import { count } from './count.js';

const KEY_STATE = 'mte_quiz';
const KEY_NICK = 'mte_nick';
const KEY_RESULT = 'mte_result';

const store = {
  get(k) { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode: state just won't survive reload */ } },
  del(k) { try { sessionStorage.removeItem(k); } catch {} },
};

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const spring = getComputedStyle(document.documentElement).getPropertyValue('--spring').trim() || 'ease-out';

const $ = id => document.getElementById(id);
const profile = $('profile'), prompts = $('prompts'), qText = $('q-text'), qcard = $('qcard');
const answerBtns = [...document.querySelectorAll('.answer')];
const marks = [...document.querySelectorAll('#trail li:not(.trail__count)')];

if (new URLSearchParams(location.search).has('restart')) { store.del(KEY_STATE); store.del(KEY_RESULT); history.replaceState(null, '', location.pathname); }

let state = store.get(KEY_STATE) || initialState(newSeed());
let bank = null;      // full question bank
let list = [];        // this band's 24 prompts, in seeded interleaved order
const save = () => store.set(KEY_STATE, state);

/* ---------- restore profile fields ---------- */
if (state.age) profile.querySelector(`input[name=age][value="${state.age}"]`)?.setAttribute('checked', '');
if (state.role) profile.querySelector(`input[name=role][value="${state.role}"]`)?.setAttribute('checked', '');
$('nick').value = store.get(KEY_NICK) || '';

/* ---------- load bank (static GET, no data sent) ---------- */
const bankReady = fetch('/data/made-to-encounter/questions.json', { credentials: 'omit' })
  .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then(d => { bank = d; })
  .catch(() => { bank = null; });

/* ---------- step 1: profile ---------- */
profile.addEventListener('submit', async e => {
  e.preventDefault();
  const fd = new FormData(profile);
  const err = $('profile-err');
  const age = fd.get('age'), role = fd.get('role');
  if (!age || !role) {
    err.textContent = !age ? 'Choose your child’s age band to continue.' : 'Choose your role to continue.';
    err.hidden = false;
    profile.querySelector(`input[name=${!age ? 'age' : 'role'}]`).focus();
    return;
  }
  await bankReady;
  if (!bank) {
    err.textContent = 'We couldn’t load the questions. Check your connection and try again.';
    err.hidden = false;
    return;
  }
  err.hidden = true;
  const nick = String(fd.get('nick') || '').trim().slice(0, 24);
  nick ? store.set(KEY_NICK, nick) : store.del(KEY_NICK);

  state = setProfile(state, { age, role });
  list = orderQuestions(bank.filter(q => q.ageBand === age), state.seed);
  save();
  profile.hidden = true;
  prompts.hidden = false;
  count('quiz_start'); // event name only
  show(state.i, 0);
});

/* ---------- step 2: prompts ---------- */
const valueOf = btn => (btn.dataset.v === 'x' ? null : Number(btn.dataset.v));

function render() {
  const q = list[state.i];
  qText.textContent = q.text;
  answerBtns.forEach(b => b.setAttribute('aria-pressed', String(q.id in state.answers && state.answers[q.id] === valueOf(b))));
  const done = list.filter(x => x.id in state.answers).length;
  const per = list.length / marks.length;
  marks.forEach((m, k) => m.style.setProperty('--fill', Math.max(0, Math.min(1, (done - k * per) / per))));
  $('trail-count').textContent = `${state.i + 1} of ${list.length}`;
  $('q-progress').textContent = `Question ${state.i + 1} of ${list.length}`;
  $('instruction').open = state.i === 0;
}

function show(i, dir) {
  const go = () => { state = goTo(state, i, list.length); save(); render(); qText.focus({ preventScroll: true }); };
  if (reduce || !dir) return go();
  qcard.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-24 * dir}px)` }], { duration: 140, easing: 'ease-in' })
    .finished.then(() => {
      go();
      qcard.animate([{ opacity: 0, transform: `translateX(${32 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 520, easing: spring });
    });
}

let busy = false; // ignore double-taps while advancing
function answer(value) {
  if (busy || prompts.hidden) return;
  state = recordAnswer(state, list[state.i].id, value);
  save();
  render();
  const ids = list.map(q => q.id);
  if (state.i < list.length - 1) {
    busy = true;
    setTimeout(() => { busy = false; show(state.i + 1, 1); }, reduce ? 0 : 180);
  } else if (isComplete(state, ids)) {
    finish();
  } else {
    show(list.findIndex(q => !(q.id in state.answers)), -1); // jump back to the first skipped prompt
  }
}

function finish() {
  const result = scoreAnswers(list, state.answers); // { kind, suggested } — no numbers
  store.set(KEY_RESULT, result);
  count('quiz_complete'); // event name only — the result never leaves this tab
  location.href = new URL('../result/', location.href).href;
}

answerBtns.forEach(b => b.addEventListener('click', () => answer(valueOf(b))));
$('back').addEventListener('click', () => {
  if (state.i === 0) {
    prompts.hidden = true;
    profile.hidden = false;
    (profile.querySelector('input[name=age]:checked') || profile.querySelector('input[name=age]')).focus();
  } else show(state.i - 1, -1);
});
document.addEventListener('keydown', e => {
  if (prompts.hidden || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target instanceof HTMLInputElement) return;
  const s = SCALE.find(x => x.key === e.key);
  if (s) { e.preventDefault(); answer(s.value); }
});
