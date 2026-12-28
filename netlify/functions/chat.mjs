/* POST /api/chat   Header (optional): Authorization: Bearer <Firebase ID token>
     { q, history }                      → the answer, streamed one JSON line at a time
     { action:'message', text, email, name, history } → sends a message to the team

   Needs ANTHROPIC_API_KEY in Netlify. Without it the chat still works, answering
   from the website and the person's account in plain sentences.
   The thinking, limits and safety rules are in _lib/chat.js. */
import Anthropic from '@anthropic-ai/sdk';
// Our _lib files use these two. Netlify only packs what this file names itself.
import 'firebase-admin';
import 'nodemailer';
import firebase from './_lib/firebase.js';
import memberArea from './member.js';
import membership from './_lib/membership.js';
import notify from './_lib/notify.js';
import chat from './_lib/chat.js';
import known from './_lib/chat-known.js';

const { admin, db, configured, FieldValue } = firebase;
const client = process.env.ANTHROPIC_API_KEY ? new Anthropic({ timeout: 25000, maxRetries: 1 }) : null;
const MODEL = 'claude-opus-5-6';

/* One plain request: no tools, so the answer is the only thing it can do. */
const asker = signal => client && (async ({ system, messages }, onText) => {
  const stream = client.beta.messages.stream({
    model: MODEL, max_tokens: 3000,
    output_config: { effort: 'low' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    messages
  }, { signal });
  stream.on('text', onText);
  const m = await stream.finalMessage(), u = m.usage || {};
  console.log(`chat: in ${u.input_tokens} cached ${u.cache_read_input_tokens} written ${u.cache_creation_input_tokens} out ${u.output_tokens} ${m.stop_reason}`);
  return { refused: m.stop_reason === 'refusal' };
});

async function verifyToken(token) {
  if (!configured) throw new Error('not configured');
  const t = await admin.auth().verifyIdToken(token, true);   // true: a signed-out-everywhere or disabled login stops at once
  return { uid: t.uid, email: (t.email || '').toLowerCase(), verified: t.email_verified === true };
}

let settings = { at: 0, v: {} };
async function chatSettings() {
  if (db && Date.now() - settings.at > 60000) {
    try { settings = { at: Date.now(), v: ((await db.collection('site').doc('config').get()).data() || {}).chat || {} }; } catch (e) { console.error('chat settings failed', e && e.message); }
  }
  return settings.v;
}

const reply = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export default async (req, context) => {
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  const from = req.headers.get('origin');
  if (from && new URL(req.url).host !== (URL.canParse(from) ? new URL(from).host : '')) return reply(403, { error: 'Please use the chat on our website.' });
  if (!/^application\/json/i.test(req.headers.get('content-type') || '')) return reply(415, { error: 'JSON only' });
  const raw = await req.text();
  if (raw.length > 60000) return reply(413, { error: 'That’s too long.' });
  let body; try { body = JSON.parse(raw); } catch (e) { body = null; }
  if (!body || typeof body !== 'object') return reply(400, { error: 'We couldn’t read that.' });

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''), ip = context.ip || '';
  const base = { db, FieldValue, verifyToken, load: memberArea.load, known, notifyAdmin: notify.notifyAdmin, resolveMembership: membership.resolveMembership };
  if (body.action === 'message') {
    try { const { status, ...o } = await chat.message({ body, token, ip }, base); return reply(status, o); }
    catch (e) { console.error('chat message failed', e && e.message); return reply(503, { error: 'We couldn’t send that. Please email us at hello.glorykids@gmail.com.' }); }
  }

  const stop = new AbortController(), enc = new TextEncoder();
  let open = true;
  return new Response(new ReadableStream({
    async start(out) {
      const emit = o => { if (open) try { out.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch (e) { open = false; } };
      try { await chat.answer({ body, token, ip }, { ...base, ask: asker(stop.signal), config: await chatSettings(), gone: () => !open }, emit); }
      catch (e) { console.error('chat failed', e && e.message); emit({ error: 'Something went wrong on our side. Please try again.' }); }
      if (open) { open = false; try { out.close(); } catch (e) {} }
    },
    cancel() { open = false; stop.abort(); }   // they closed the chat: stop paying for the answer
  }), { headers: { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' } });
};

export const config = { path: '/api/chat' };
