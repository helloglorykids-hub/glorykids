/* POST /api/password-reset
   Body (JSON): { email, _hp? (honeypot) }

   Sends the password-reset email ourselves (Firebase Admin generates the
   link, Gmail SMTP delivers it) instead of relying on Firebase's built-in
   sender. Firebase's default mail comes from noreply@<project>.firebaseapp.com,
   which many inboxes junk or drop silently — members were getting nothing.
   Mail from the real Glory Kids Gmail address lands far more reliably.

   The link points at our own reset-password.html (not the firebaseapp.com
   handler), so the whole flow stays on glorykidsministry.com.

   No account enumeration: the response is the same { ok:true } whether or
   not the address has an account. An address with no account gets a
   "we couldn't find an account" email instead. Only the inbox owner sees
   that, and it tells a member who signed up under another email what to do.

   Returns 503 { fallback:true } when the server can't send (no service
   account / no Gmail credentials / SMTP error). The browser then falls back
   to Firebase's own sendPasswordResetEmail, so a reset is never blocked. */
'use strict';
const fb = require('./_lib/firebase');
const { admin, db } = fb;
const { json, parseBody } = require('./_lib/http');
const { trySendMail } = require('./_lib/notify');
const { allow, clientIp } = require('./_lib/rate-limit');

const SITE = (process.env.SITE_ORIGIN || 'https://www.glorykidsministry.com').replace(/\/$/, '');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HOUR = 60 * 60 * 1000;
const FROM_NAME = 'Glory Kids Ministries';

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function shell(title, bodyHtml) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f4f4f7;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f7;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:14px;overflow:hidden;">
<tr><td style="background:#06245A;padding:22px 28px;color:#ffffff;font-size:20px;font-weight:bold;">Glory <span style="color:#FF4B32;">Kids</span> Ministries</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.65;">
<h1 style="font-size:21px;margin:0 0 14px;color:#06245A;">${esc(title)}</h1>
${bodyHtml}
</td></tr>
<tr><td style="padding:18px 28px;background:#f9fafb;font-size:12px;color:#6b7280;line-height:1.6;">
Need help? Just reply to this email and we'll sort it out with you.<br>Glory Kids Ministries · <a href="${SITE}" style="color:#6b7280;">glorykidsministry.com</a>
</td></tr></table></td></tr></table></body></html>`;
}

const button = (href, label) =>
  `<p style="margin:24px 0;"><a href="${esc(href)}" style="display:inline-block;background:#FF4B32;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 26px;border-radius:10px;">${esc(label)}</a></p>`;

function resetEmail({ name, link, googleOnly }) {
  const hi = name ? `Hi ${esc(name.split(' ')[0])},` : 'Hi there,';
  const googleNote = googleOnly
    ? `<p>You originally joined with <strong>Google</strong>. You can keep using the <em>Continue with Google</em> button on the sign-in page, or use the button above to set a password too.</p>`
    : '';
  const html = shell('Reset your password', `
<p>${hi}</p>
<p>We got a request to reset the password for your Glory Kids account. Tap the button below to choose a new one:</p>
${button(link, 'Choose a new password')}
${googleNote}
<p style="font-size:13px;color:#6b7280;">This link expires in 1 hour and can only be used once. If the button doesn't work, copy this link into your browser:<br><a href="${esc(link)}" style="color:#6b7280;word-break:break-all;">${esc(link)}</a></p>
<p style="font-size:13px;color:#6b7280;">Didn't ask for this? You can safely ignore this email. Your password won't change.</p>`);
  const text = `${name ? `Hi ${name.split(' ')[0]},` : 'Hi there,'}

We got a request to reset the password for your Glory Kids account. Open this link to choose a new one (expires in 1 hour):

${link}
${googleOnly ? '\nYou originally joined with Google. You can also keep using "Continue with Google" on the sign-in page.\n' : ''}
Didn't ask for this? Ignore this email and your password won't change.

Glory Kids Ministries`;
  return { subject: 'Reset your Glory Kids password', html, text };
}

function noAccountEmail(email) {
  const html = shell("We couldn't find your account", `
<p>Hi there,</p>
<p>Someone (hopefully you) asked to reset the Glory Kids password for <strong>${esc(email)}</strong>, but there's no account under this email address.</p>
<p>A few things that might help:</p>
<ul style="padding-left:20px;">
<li>You may have signed up with a <strong>different email address</strong>. Try resetting with that one.</li>
<li>If you joined with <strong>Google</strong>, just use the <em>Continue with Google</em> button on the sign-in page.</li>
<li>If you're a paying member and still can't get in, <strong>reply to this email</strong> and we'll find your account for you.</li>
</ul>
${button(`${SITE}/login.html`, 'Go to sign in')}
<p style="font-size:13px;color:#6b7280;">New here? <a href="${SITE}/signup.html" style="color:#FF4B32;">Create a free account</a>.</p>
<p style="font-size:13px;color:#6b7280;">Didn't ask for this? You can safely ignore this email.</p>`);
  const text = `Hi there,

Someone asked to reset the Glory Kids password for ${email}, but there's no account under this email address.

- You may have signed up with a different email. Try that one.
- If you joined with Google, use "Continue with Google" on ${SITE}/login.html
- If you're a paying member and still can't get in, reply to this email and we'll help.

New here? Create a free account: ${SITE}/signup.html

Glory Kids Ministries`;
  return { subject: 'Glory Kids password reset: no account found', html, text };
}

/* Turn Firebase's generated link (…firebaseapp.com/__/auth/action?mode=resetPassword&oobCode=…)
   into a link to our own page. */
function ownResetLink(firebaseLink) {
  const code = new URL(firebaseLink).searchParams.get('oobCode');
  if (!code) throw new Error('no oobCode in generated link');
  return `${SITE}/reset-password.html?oobCode=${encodeURIComponent(code)}`;
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });
  const { json: body } = parseBody(event);
  if (body._hp) return json(200, { ok: true });

  const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
  if (!EMAIL_RE.test(email)) return json(400, { error: 'invalid-email' });

  if (!fb.configured) return json(503, { fallback: true });

  const ipOk = await allow(db, { scope: 'pwreset-ip', key: clientIp(event), limit: 10, windowMs: HOUR });
  const emailOk = await allow(db, { scope: 'pwreset-email', key: email, limit: 4, windowMs: HOUR });
  if (!ipOk || !emailOk) return json(429, { error: 'too-many-requests' });

  let user = null;
  try {
    user = await admin.auth().getUserByEmail(email);
  } catch (e) {
    if (!e || e.code !== 'auth/user-not-found') {
      console.error('password-reset: lookup failed', e && e.message);
      return json(503, { fallback: true });
    }
  }

  let msg;
  if (!user) {
    msg = noAccountEmail(email);
  } else if (user.disabled) {
    return json(200, { ok: true }); // say nothing about disabled accounts
  } else {
    let link;
    try {
      link = ownResetLink(await admin.auth().generatePasswordResetLink(email, { url: `${SITE}/login.html` }));
    } catch (e) {
      console.error('password-reset: link generation failed', e && e.message);
      return json(503, { fallback: true });
    }
    const providers = (user.providerData || []).map(p => p.providerId);
    msg = resetEmail({
      name: user.displayName || '',
      link,
      googleOnly: providers.includes('google.com') && !providers.includes('password')
    });
  }

  const sent = await trySendMail({ to: email, fromName: FROM_NAME, ...msg });
  if (!sent) return json(503, { fallback: true });
  return json(200, { ok: true });
};

exports._test = { ownResetLink, resetEmail, noAccountEmail };
