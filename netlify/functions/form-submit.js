/* POST /api/form-submit
   Body (JSON): { formId, data:{}, pageUrl?, _hp? (honeypot), newsletter? }
   Best-effort writes formSubmissions/{id} + (for 'contact') a support ticket.
   If Firestore is unavailable the submission still forwards to MailerLite and
   returns ok — EXCEPT 'contact', which returns an error so the visitor knows
   to email directly rather than lose their message silently. */
'use strict';
const { db, configured } = require('./_lib/firebase');
const { json, parseBody } = require('./_lib/http');
const mailerlite = require('./_lib/mailerlite');
const { notifyAdmin } = require('./_lib/notify');
const { allow, clientIp } = require('./_lib/rate-limit');

/* Mailing-list signups go to MailerLite. Every other form is a person writing
   to us, so Jandré gets an email with what they wrote. */
const LIST_FORMS = ['free-lessons', 'waitlist', 'newsletter', 'signup-nudge', 'book-waitlist'];
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
async function tellJandre({ formId, data, email, ip }) {
  if (!(await allow(db, { scope: 'form-alert', key: ip || email, limit: 10, windowMs: 3600000 }))) return;
  const name = [data.firstName, data.lastName].filter(Boolean).join(' ') || data.name || 'A website visitor';
  const lines = Object.entries(data).filter(([, v]) => v != null && String(v).trim())
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n').slice(0, 8000);
  await notifyAdmin(`${formId === 'contact' ? 'Message' : `“${formId}” form`} from ${name}`,
    `${name}${email ? ` (${email})` : ''} filled in the ${formId} form on your website:\n\n${lines}\n\nPress Reply to answer them, or use your admin inbox: https://www.glorykidsministry.com/admin.html#inbox`,
    EMAIL_RE.test(email) ? { replyTo: email } : {});
}


async function subscribeMailerLite({ action, ...input }) {
  try {
    return await mailerlite.upsert(action, input);
  } catch (e) {
    console.error('mailerlite call failed', e && e.message);
    return {};
  }
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { json: body } = parseBody(event);

  // Honeypot — silently accept, don't store
  if (body._hp) return json(200, { ok: true });

  const formId = String(body.formId || 'generic').slice(0, 40);
  const data = body.data && typeof body.data === 'object' ? body.data : {};
  const email = (data.email || data.Email || '').toString().toLowerCase().trim();

  if (!Object.keys(data).length) return json(400, { error: 'Empty submission' });

  const rec = {
    formId,
    data,
    pageUrl: (body.pageUrl || event.headers.referer || '').slice(0, 400),
    ip: event.headers['x-nf-client-connection-ip'] || '',
    createdAt: Date.now(),
    read: false
  };

  // ── Best-effort Firestore log ────────────────────────────────────
  let submissionId = null;
  let dbOk = false;
  if (db) {
    try {
      const ref = await db.collection('formSubmissions').add(rec);
      submissionId = ref.id;
      dbOk = true;
    } catch (e) {
      console.error('formSubmissions write failed', e && e.message);
    }
  } else {
    console.error('form-submit: Firestore not configured (FIREBASE_SERVICE_ACCOUNT missing)');
  }

  // Support ticket for the contact form
  if (formId === 'contact' && db) {
    try {
      await db.collection('tickets').add({
        name: [data.firstName, data.lastName].filter(Boolean).join(' ') || data.name || 'Website visitor',
        email,
        message: data.message || data.enquiry || JSON.stringify(data),
        transcript: [],
        status: 'open',
        source: 'contact-form',
        createdAt: Date.now()
      });
      dbOk = true;
    } catch (e) {
      console.error('ticket create failed', e && e.message);
    }
  }

  // Contact messages must not be lost silently — if nothing was stored, tell
  // the visitor so they can reach out another way.
  if (formId === 'contact' && !dbOk) {
    return json(503, { error: 'We could not save your message right now. Please email us directly at hello.glorykids@gmail.com.' });
  }

  if (!LIST_FORMS.includes(formId)) await tellJandre({ formId, data, email, ip: clientIp(event) });

  // Free-lessons opt-in / membership waitlist → MailerLite group (fires automation)
  if ((formId === 'free-lessons' || formId === 'waitlist') && email) {
    const j = await subscribeMailerLite({
      action: formId,
      email,
      name: data.firstName || data.name || '',
      lastName: data.lastName || '',
      source: rec.pageUrl,
      role: data.role
    });
    return json(200, { ok: true, id: submissionId, already: !!j.already });
  }

  // Newsletter opt-in → the same welcome funnel as free-lesson signups. The
  // redirect gives the welcome email's button its link (the lesson library).
  if ((body.newsletter || formId === 'newsletter') && email) {
    await subscribeMailerLite({
      action: 'signup-nudge',
      email,
      name: data.firstName || data.name || '',
      lastName: data.lastName || '',
      source: rec.pageUrl,
      redirect: '/free-bible-lessons.html',
      role: data.role
    });
  }

  return json(200, { ok: true, id: submissionId, logged: dbOk });
};
