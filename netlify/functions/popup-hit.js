/* POST /api/popup-hit   Body: { id, what: 'shown' | 'used' }
   Counts how often each website popup is seen and used, on popupStats/{id}.
   Only totals are kept, nothing about the visitor. The Admin Panel reads them
   through /api/admin-action { action:'popup-stats' }. Always returns 200. */
'use strict';
const { db, FieldValue } = require('./_lib/firebase');
const { json, parseBody } = require('./_lib/http');
const { allow, clientIp } = require('./_lib/rate-limit');

const IDS = ['lessons', 'quiz', 'church', 'series', 'own'];

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { json: b } = parseBody(event);
  if (!IDS.includes(b.id) || !['shown', 'used'].includes(b.what)) return json(400, { error: 'unknown popup' });
  if (!db) return json(200, { ok: false });
  try {
    if (!(await allow(db, { scope: 'popup', key: clientIp(event), limit: 20, windowMs: 3600000 }))) return json(200, { ok: false });
    await db.collection('popupStats').doc(b.id).set({ [b.what]: FieldValue.increment(1), updatedAt: Date.now() }, { merge: true });
  } catch (e) {
    console.error('popup-hit write failed', e && e.message);
    return json(200, { ok: false });
  }
  return json(200, { ok: true });
};
