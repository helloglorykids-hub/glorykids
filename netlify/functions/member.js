/* /api/member   Header: Authorization: Bearer <Firebase ID token>
   Everything the member area (dashboard.html) shows and saves.

   GET              → { me, membership, billing, receipts, prefs, saved, progress,
                        downloads, team, messages, library, upcoming, free }
   GET ?as=<uid>    → the same, for an admin looking at a member's area (read only)
   POST { action }  → prefs | save | step | plan | profile | teach | send-lesson |
                      message | reply | delete-account

   File paths never leave the server: downloads go through /api/member-file.
   Personal state lives in memberState/{uid}, which only functions can touch. */
'use strict';
const { admin, db, configured, FieldValue } = require('./_lib/firebase');
const { json, parseBody } = require('./_lib/http');
const { resolveMembership, paidUntil } = require('./_lib/membership');
const { notifyAdmin, trySendMail } = require('./_lib/notify');
const { allow } = require('./_lib/rate-limit');

const SITE = process.env.SITE_ORIGIN || 'https://www.glorykidsministry.com';
const HOUR = 3600000;
const KEY = /^[cp]_[A-Za-z0-9-]{1,80}(_w\d{1,2})?$/;   // c_<curriculum>_w<n>, c_<pack>, p_<post>
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const docs = snap => snap.docs.map(d => ({ id: d.id, ...d.data() }));
const month = (d = new Date()) => d.toISOString().slice(0, 7);
const names = files => (Array.isArray(files) ? files : []).filter(f => f && f.path).map(f => ({ name: f.name || f.path.split('/').pop() }));
const live = (c, now) => c.published && c.showInMembers !== false && (!c.publishAt || c.publishAt <= now);

const byKey = key => { const m = /^([cp])_(.+?)(?:_w(\d+))?$/.exec(key); return { kind: m[1], id: m[2], week: m[3] == null ? null : +m[3] }; };
async function lessonTitle(key) {
  const { kind, id, week } = byKey(key);
  const snap = await db.collection(kind === 'c' ? 'curriculum' : 'posts').doc(id).get();
  if (!snap.exists) return null;
  const d = snap.data();
  if (kind === 'p') return d.published ? d.title : null;
  if (!live(d, Date.now())) return null;
  if (week == null) return d.title;
  const w = (d.weeks || [])[week];
  return w ? String(w.title || d.title).replace(/^week\s*\d+\s*[:.\-–]\s*/i, '') : null;
}

/* Owner's own org, or the org this email has a seat in. */
async function findOrg(uid, membership) {
  const id = membership.via === 'org' ? membership.orgId : uid;
  const snap = await db.collection('orgs').doc(String(id)).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

async function people(emails) {
  const out = {};
  for (let i = 0; i < emails.length; i += 10) {
    const snap = await db.collection('users').where('email', 'in', emails.slice(i, i + 10)).get();
    docs(snap).forEach(u => { out[String(u.email).toLowerCase()] = u.displayName || ''; });
  }
  return out;
}

async function load(uid, email, verified) {
  const now = Date.now();
  const [uSnap, sSnap, subSnap, paySnap, curSnap, postSnap, tSnap] = await Promise.all([
    db.collection('users').doc(uid).get(),
    db.collection('memberState').doc(uid).get(),
    db.collection('subscriptions').where('uid', '==', uid).get(),
    db.collection('payments').where('uid', '==', uid).get(),
    db.collection('curriculum').where('published', '==', true).get(),
    db.collection('posts').where('category', '==', 'free_lessons')
      .select('title', 'slug', 'featuredImage', 'scripture', 'ageGroups', 'files', 'memberFiles', 'published', 'publishAt', 'isFreeLesson', 'freeWithAccount', 'createdAt').get(),
    db.collection('tickets').where('uid', '==', uid).get()
  ]);
  const user = uSnap.exists ? uSnap.data() : {};
  const state = sSnap.exists ? sSnap.data() : {};
  const mem = await resolveMembership(db, uid, email, user);

  // Contact-form messages carry only an email address, so they are shown only
  // when this account has proved it owns that address.
  let tickets = docs(tSnap);
  if (verified && email) {
    const more = docs(await db.collection('tickets').where('email', '==', email).get());
    tickets = tickets.concat(more.filter(t => !t.uid));
  }

  const rank = { active: 0, past_due: 1, cancelled: 2 };
  const sub = docs(subSnap).filter(s => s.status in rank)
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
  const paid = user.plan === 'glory_kids' || user.plan === 'church';
  const own = mem.via !== 'org';
  const church = mem.active && mem.plan === 'church';

  const org = church ? await findOrg(uid, mem) : null;
  const owner = !!(org && org.id === uid);
  let team = null;
  if (org) {
    const emails = (org.memberEmails || []).map(e => String(e).toLowerCase());
    const known = await people(owner ? emails : [email]);
    const teach = {};
    Object.entries(org.teach || {}).forEach(([k, e]) => { if (e && (owner || e === email)) teach[k] = e; });
    team = {
      owner, name: org.orgName || '', locations: org.locations || 1, teach,
      members: owner ? emails.map(e => ({ email: e, name: known[e] || '', joined: e in known })) : []
    };
  }

  const all = docs(curSnap).filter(c => c.showInMembers !== false);
  const library = all.filter(c => live(c, now))
    .sort((a, b) => (b.publishAt || b.createdAt || 0) - (a.publishAt || a.createdAt || 0))
    .map(c => ({
      id: c.id, title: c.title || '', description: c.description || '', image: c.coverImage || '',
      type: c.type === 'series' ? 'series' : 'pack', section: c.section === 'activities' ? 'activities' : 'curriculum',
      month: c.month || '', ages: c.ageGroups || [], topics: c.topics || [], at: c.publishAt || c.createdAt || null,
      files: mem.active ? names(c.files) : [],
      weeks: (c.weeks || []).map((w, i) => ({
        title: String(w.title || 'Week ' + (i + 1)).replace(/^week\s*\d+\s*[:.\-–]\s*/i, ''),
        text: w.description || '', image: w.image || '', files: mem.active ? names(w.files) : []
      }))
    }));
  const upcoming = all.filter(c => c.publishAt > now && c.section !== 'activities').sort((a, b) => a.publishAt - b.publishAt)
    .map(c => ({ id: c.id, title: c.title || '', description: c.description || '', image: c.coverImage || '', at: c.publishAt,
      weeks: (c.weeks || []).map(w => ({ title: String(w.title || '').replace(/^week\s*\d+\s*[:.\-–]\s*/i, ''), text: w.description || '' })) }));
  const free = docs(postSnap).filter(p => p.published && (!p.publishAt || p.publishAt <= now))
    .sort((a, b) => String(a.title).localeCompare(String(b.title)))
    .map(p => ({ id: p.id, title: p.title || '', slug: p.slug || '', image: p.featuredImage || '', scripture: p.scripture || '',
      ages: p.ageGroups || [], open: !!(p.isFreeLesson || p.freeWithAccount) || mem.active, files: names(p.files).concat(mem.active ? names(p.memberFiles) : []), extra: names(p.memberFiles) }));

  const until = user.accessEndsAt || (sub && paidUntil(sub)) || null;
  return {
    now,
    me: { uid, email, name: user.displayName || '', role: user.role || '', since: user.createdAt || null, isAdmin: user.isAdmin === true },
    membership: {
      active: mem.active, plan: !mem.active ? 'free' : church ? 'church' : 'individual', via: mem.via,
      status: own && paid ? (user.planStatus || 'active') : mem.active ? 'active' : 'free',
      endsAt: own && user.planStatus === 'cancelled' ? until : null, orgName: (org && org.orgName) || mem.orgName || ''
    },
    billing: own && sub ? {
      price: sub.comped ? 0 : Number(sub.estimatedPriceUSD || sub.priceUSD || 0), comped: !!sub.comped,
      frequency: sub.frequency === 'annual' ? 'annual' : 'monthly', status: sub.status,
      nextAt: sub.status === 'active' && !sub.comped && !sub.paidOnce ? paidUntil(sub) : null,
      provider: sub.pfToken ? 'PayFast' : sub.ppSubscriptionId || sub.paidOnce ? 'PayPal' : ''
    } : null,
    receipts: docs(paySnap).filter(p => p.status === 'paid' && Number(p.amount) > 0).sort((a, b) => (b.date || 0) - (a.date || 0))
      .map(p => ({ id: p.id, date: p.date, amount: Number(p.amount), note: p.note || 'Payment' })),
    prefs: state.prefs || null, plan: state.plan || null, saved: state.saved || [], progress: state.progress || {},
    downloads: (state.downloads || {})[month()] || 0,
    team, library, upcoming, free,
    messages: tickets.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0)).map(t => ({
      id: t.id, topic: t.topic || 'Your message', text: t.message || '', at: t.createdAt, status: t.status || 'open',
      priority: !!t.priority, replies: (t.replies || []).map(r => ({ from: r.from, text: r.text, at: r.at }))
    }))
  };
}

exports.load = load;
exports.handler = async (event) => {
  if (!configured || !db) return json(503, { error: 'The member area is resting for a moment. Please try again shortly.' });
  const token = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return json(401, { error: 'Please log in.' });
  let who;
  try { who = await admin.auth().verifyIdToken(token); } catch (e) { return json(401, { error: 'Please log in again.' }); }
  const uid = who.uid, email = (who.email || '').toLowerCase();

  if (event.httpMethod === 'GET') {
    const as = (event.queryStringParameters || {}).as;
    if (!as || as === uid) return json(200, await load(uid, email, who.email_verified === true));
    const caller = (await db.collection('users').doc(uid).get()).data();
    if (!caller || caller.isAdmin !== true) return json(403, { error: 'Admins only.' });
    const target = await db.collection('users').doc(String(as)).get();
    if (!target.exists) return json(404, { error: 'This account no longer exists.' });
    return json(200, { ...(await load(String(as), String(target.data().email || '').toLowerCase(), false)), viewing: true });
  }
  if (event.httpMethod !== 'POST') return json(405, { error: 'GET or POST only' });

  const { json: b } = parseBody(event);
  const state = db.collection('memberState').doc(uid);
  const keyOk = KEY.test(b.key || '');
  const mine = async () => {
    const user = (await db.collection('users').doc(uid).get()).data() || {};
    return { user, mem: await resolveMembership(db, uid, email, user) };
  };

  if (b.action === 'prefs') {
    const p = b.prefs || {};
    const prefs = {
      place: ['home', 'church', 'school'].includes(p.place) ? p.place : 'church',
      ages: ['3 to 5', '6 to 9', '10 to 13'].filter(a => (Array.isArray(p.ages) ? p.ages : []).includes(a)),
      day: Math.min(6, Math.max(0, parseInt(p.day, 10) || 0)),
      mins: [30, 45, 60].includes(+p.mins) ? +p.mins : 45
    };
    await state.set({ prefs, updatedAt: Date.now() }, { merge: true });
    return json(200, { ok: true, prefs });
  }

  if (b.action === 'save') {
    if (!keyOk) return json(400, { error: 'We couldn’t save that lesson.' });
    await state.set({ saved: b.on ? FieldValue.arrayUnion(b.key) : FieldValue.arrayRemove(b.key) }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'step') {
    if (!keyOk || !['print', 'pack'].includes(b.step)) return json(400, { error: 'We couldn’t save that step.' });
    await state.set({ progress: { [b.key]: { [b.step]: !!b.on } } }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'plan') {
    if (!keyOk || !/^\d{4}-\d\d-\d\d$/.test(b.date || '')) return json(400, { error: 'We couldn’t set that lesson.' });
    await state.set({ plan: { key: b.key, date: b.date } }, { merge: true });
    return json(200, { ok: true });
  }

  if (b.action === 'profile') {
    const name = str(b.name, 80);
    if (!name) return json(400, { error: 'Please add your name.' });
    await db.collection('users').doc(uid).set({ displayName: name, role: str(b.role, 60) }, { merge: true });
    await admin.auth().updateUser(uid, { displayName: name }).catch(() => {});
    return json(200, { ok: true });
  }

  if (b.action === 'teach' || b.action === 'send-lesson') {
    if (!keyOk) return json(400, { error: 'We couldn’t find that lesson.' });
    const { user, mem } = await mine();
    const ref = db.collection('orgs').doc(uid), snap = await ref.get();
    if (!mem.active || mem.via !== 'own' || !snap.exists) return json(403, { error: 'Only the church account owner can choose teachers.' });
    const to = str(b.email, 200).toLowerCase(), org = snap.data();
    if (to && to !== email && !(org.memberEmails || []).map(e => String(e).toLowerCase()).includes(to)) return json(400, { error: 'Add them to your team first.' });
    if (b.action === 'teach') {
      await ref.set({ teach: { [b.key]: to } }, { merge: true });
      return json(200, { ok: true });
    }
    if (!to) return json(400, { error: 'Choose who is teaching.' });
    if (!(await allow(db, { scope: 'send-lesson', key: uid, limit: 30, windowMs: HOUR }))) return json(429, { error: 'That’s a lot of emails. Please try again in an hour.' });
    const title = await lessonTitle(b.key);
    if (!title) return json(404, { error: 'We couldn’t find that lesson.' });
    const day = str(b.when, 60), from = user.displayName || 'Your church', url = `${SITE}/dashboard.html?lesson=${encodeURIComponent(b.key)}`;
    const line = `${from} has asked you to teach “${title}”${day ? ' on ' + day : ''}${org.orgName ? ' at ' + org.orgName : ''}.`;
    await ref.set({ teach: { [b.key]: to } }, { merge: true });
    const sent = await trySendMail({
      to, fromName: 'Glory Kids', subject: `You’re teaching: ${title}`,
      text: `${line}\n\nOpen the lesson and its files: ${url}\n\nLog in with ${to}. If you don’t have an account yet, sign up free with this email address and the lesson will be there.`,
      html: mail(`<p>${esc(line)}</p>${button(url, 'Open the lesson')}<p>Log in with <b>${esc(to)}</b>. If you don’t have an account yet, sign up free with this email address and the lesson will be there.</p>`)
    });
    return sent ? json(200, { ok: true }) : json(502, { error: 'They’re down as the teacher, but the email didn’t go out. Please try again later.', saved: true });
  }

  if (b.action === 'message' || b.action === 'reply') {
    const text = str(b.text, 4000);
    if (!text) return json(400, { error: 'Please write your message first.' });
    if (!(await allow(db, { scope: 'member-msg', key: uid, limit: 10, windowMs: HOUR }))) return json(429, { error: 'You’ve sent a few messages already. Please try again in an hour.' });
    const { user, mem } = await mine();
    const priority = mem.active && mem.plan === 'church', name = user.displayName || email, now = Date.now();
    if (b.action === 'reply') {
      const ref = db.collection('tickets').doc(str(b.id, 80) || '-'), t = await ref.get();
      if (!t.exists || t.data().uid !== uid) return json(404, { error: 'We couldn’t find that message.' });
      await ref.set({ replies: FieldValue.arrayUnion({ from: 'member', text, at: now }), status: 'open', updatedAt: now }, { merge: true });
    } else {
      await db.collection('tickets').add({ uid, email, name, message: text, topic: str(b.topic, 60) || 'A question', priority,
        orgName: mem.orgName || user.orgName || '', transcript: [], replies: [], status: 'open', source: 'member-area', createdAt: now, updatedAt: now });
    }
    await notifyAdmin(`${priority ? 'Priority message' : 'Message'} from ${name}`, `${name} (${email}) wrote:\n\n${text}\n\nReply in the admin panel: ${SITE}/admin.html#inbox`, { replyTo: email });
    return json(200, { ok: true });
  }

  if (b.action === 'delete-account') {
    if (b.confirm !== 'DELETE') return json(400, { error: 'Type DELETE to confirm.' });
    const subs = docs(await db.collection('subscriptions').where('uid', '==', uid).get());
    if (subs.some(s => (s.status === 'active' || s.status === 'past_due') && (s.ppSubscriptionId || s.pfToken))) {
      return json(409, { error: 'Cancel your membership first, so PayPal stops charging you. Then you can delete your account.' });
    }
    await removeAccount(uid, email);
    return json(200, { ok: true });
  }

  return json(400, { error: 'Unknown action.' });
};

/* Deletes the login and personal data. Payment and order records stay, because
   they are the ministry's financial records. */
async function removeAccount(uid, email) {
  if (email) {
    const seats = await db.collection('orgs').where('memberEmails', 'array-contains', email).get();
    for (const d of seats.docs) await d.ref.set({ memberEmails: FieldValue.arrayRemove(email) }, { merge: true });
  }
  await db.collection('memberState').doc(uid).delete();
  await db.collection('orgs').doc(uid).delete();
  await db.collection('users').doc(uid).delete();
  await admin.auth().deleteUser(uid).catch(e => { if (e && e.code !== 'auth/user-not-found') throw e; });
}
exports.removeAccount = removeAccount;

const button = (url, label) => `<p style="margin:26px 0"><a href="${esc(url)}" style="background:#FF4B32;color:#17191C;font-weight:700;text-decoration:none;padding:14px 26px;border-radius:99px;display:inline-block">${esc(label)}</a></p>`;
const mail = body => `<div style="font:17px/1.6 Figtree,Segoe UI,sans-serif;color:#06245A;max-width:560px;margin:0 auto;padding:24px">${body}<p style="margin-top:30px;color:#4a526b">Glory Kids Ministries<br><a href="${SITE}" style="color:#4a526b">glorykidsministry.com</a></p></div>`;
exports.mail = mail;
exports.button = button;
