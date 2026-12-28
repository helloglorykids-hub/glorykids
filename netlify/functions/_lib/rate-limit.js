/* Fixed-window rate limiter backed by Firestore.

   Privacy: the key (an IP address or an email) is never stored. Only an
   HMAC of it is used as the document id, salted with a server secret, so
   the stored id can't be reversed into an IP or email. Each document has
   `expireAt` — set a Firestore TTL policy on `rateLimits.expireAt` so old
   windows are deleted automatically.

   Fails OPEN: if Firestore isn't configured or errors, the request is
   allowed (a broken limiter must not block real parents). Pass strict: true
   for anything that costs money per use (the chat's AI): then no database or
   no key means no. */
'use strict';
const crypto = require('crypto');

function salt() {
  return process.env.RATE_LIMIT_SALT || process.env.TOKEN_SECRET || process.env.MAILERLITE_API_KEY || '';
}

const hashKey = (scope, key) =>
  crypto.createHmac('sha256', salt()).update(`${scope}:${String(key).toLowerCase()}`).digest('hex').slice(0, 40);

/**
 * @param {object} db Firestore instance (or null)
 * @param {{ scope: string, key: string, limit: number, windowMs: number }} rule
 * @returns {Promise<boolean>} true when the request is allowed
 */
async function allow(db, { scope, key, limit, windowMs, strict }) {
  if (!db || !key) return !strict;
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  const ref = db.collection('rateLimits').doc(`${scope}_${hashKey(scope, key)}_${windowStart}`);
  try {
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const count = snap.exists ? snap.data().count || 0 : 0;
      if (count >= limit) return false;
      tx.set(ref, { count: count + 1, expireAt: new Date(windowStart + windowMs + 86400000) }, { merge: true });
      return true;
    });
  } catch (e) {
    console.error(`rate-limit check failed (${strict ? 'refusing' : 'allowing'})`, e && e.message);
    return !strict;
  }
}

/* Netlify passes the real client IP in this header. */
const clientIp = (event) => {
  const h = event.headers || {};
  return h['x-nf-client-connection-ip'] || String(h['x-forwarded-for'] || '').split(',')[0].trim() || '';
};

module.exports = { allow, clientIp, hashKey };
