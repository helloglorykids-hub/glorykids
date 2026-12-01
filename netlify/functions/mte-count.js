/* POST /api/mte-count — aggregate-only page counters for Made to Encounter.

   Body: { event } where event is one of EVENTS. Nothing else is read or kept:
   no cookies, no IP, no user agent, no IDs, no URL. Each call adds 1 to
   mteCounts/{YYYY-MM-DD}.{event}. Replaces GA4 on these pages. */
'use strict';
const { json, parseBody } = require('./_lib/http');
const { db, FieldValue } = require('./_lib/firebase');

const EVENTS = ['visit', 'quiz_start', 'quiz_complete', 'guide_request', 'thank_you_view'];

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { json: body } = parseBody(event);
  const name = body && body.event;
  if (!EVENTS.includes(name)) return json(400, { error: 'unknown event' });
  if (!db) return json(200, { ok: true });
  const day = new Date().toISOString().slice(0, 10);
  try {
    await db.collection('mteCounts').doc(day).set({ [name]: FieldValue.increment(1) }, { merge: true });
  } catch (e) {
    console.error('mte-count failed', e && e.message);
  }
  return json(200, { ok: true });
};

exports.EVENTS = EVENTS;
