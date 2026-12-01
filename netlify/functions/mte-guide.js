/* POST /api/mte-guide — Made to Encounter guide request.

   Body (JSON, nothing else accepted):
     { firstName, surname?, email, guide, marketingConsent, website }
   `website` is a honeypot and must be empty.

   Privacy rule (brief): MailerLite receives ONLY first name, surname, email,
   guide_requested (way slug) and marketing_consent. Never quiz answers,
   scores, ages, nicknames or child data. The schema is .strict(), so a body
   carrying any other key is rejected outright rather than silently passed on.

   MailerLite:
   - Always: join "Made to Encounter – Guide Delivered" (fires the delivery
     automation). If already in that group, leave + re-join so a new request
     re-triggers it; the automation's own "repeat after 1 day" setting stops
     the same person being emailed more than once a day.
   - Box ticked: also join "Nurture (Opt-in)" and set marketing_consent "yes".
   - Box unticked: a NEW subscriber gets "no"; an existing subscriber's consent
     and Nurture membership are left alone (unticked ≠ withdrawal).
     TODO(legal): POPIA direct-marketing review of this rule before launch.

   Responses:
     200 { ok: true }                       sent (or honeypot / dry run)
     400 { error: 'validation', fields: [] } which fields failed
     429 { error: 'rate_limited' }
     502 { error: 'upstream' }              MailerLite failed
     503 { error: 'unavailable' }           not configured */
'use strict';
const { z } = require('zod');
const { json, parseBody } = require('./_lib/http');
const { db } = require('./_lib/firebase');
const { allow, clientIp } = require('./_lib/rate-limit');

const API = 'https://connect.mailerlite.com/api';
const GROUP_GUIDE = process.env.MAILERLITE_GROUP_MTE_GUIDE || '205590374369985862';
const GROUP_NURTURE = process.env.MAILERLITE_GROUP_MTE_NURTURE || '205590374842893569';
const WAYS = ['dreamer', 'listener', 'feeler', 'knower', 'wonderer', 'explorer'];

const Body = z.object({
  firstName: z.string().trim().min(1).max(60),
  surname: z.string().trim().max(60).optional().default(''),
  email: z.string().trim().toLowerCase().max(254).email(),
  guide: z.enum(WAYS),
  marketingConsent: z.boolean(),
  website: z.string().max(200).optional().default('')
}).strict();

async function ml(path, method, body) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${process.env.MAILERLITE_API_KEY}` },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** Build exactly what MailerLite receives. Pure, so it's unit-tested. */
function buildPayload(input, existing) {
  const fields = { name: input.firstName, guide_requested: input.guide };
  if (input.surname) fields.last_name = input.surname;
  if (input.marketingConsent) fields.marketing_consent = 'yes';
  else if (!existing) fields.marketing_consent = 'no';
  const groups = [GROUP_GUIDE];
  if (input.marketingConsent) groups.push(GROUP_NURTURE);
  return { email: input.email, fields, groups };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'POST only' });

  const { json: raw } = parseBody(event);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    const fields = [...new Set(parsed.error.issues.map(i => String(i.path[0] || 'body')))];
    return json(400, { error: 'validation', fields });
  }
  const input = parsed.data;

  if (input.website) return json(200, { ok: true }); // honeypot: pretend success, do nothing

  const okIp = await allow(db, { scope: 'mte-ip', key: clientIp(event), limit: 5, windowMs: 10 * 60 * 1000 });
  const okEmail = okIp && await allow(db, { scope: 'mte-email', key: input.email, limit: 3, windowMs: 60 * 60 * 1000 });
  if (!okIp || !okEmail) return json(429, { error: 'rate_limited' });

  if (!process.env.MAILERLITE_API_KEY) {
    if (process.env.MTE_DRY_RUN === '1') {
      const p = buildPayload(input, null);
      console.log('[mte-guide dry run] would send', { fields: Object.keys(p.fields), groups: p.groups.length });
      return json(200, { ok: true, dryRun: true });
    }
    return json(503, { error: 'unavailable' });
  }

  try {
    const found = await ml('/subscribers/' + encodeURIComponent(input.email), 'GET');
    const existing = found.ok && found.data && found.data.data ? found.data.data : null;
    const inGuide = !!existing && (existing.groups || []).some(g => String(g && g.id) === GROUP_GUIDE);

    // Re-join so the delivery automation fires for this request.
    if (inGuide) await ml(`/subscribers/${existing.id}/groups/${GROUP_GUIDE}`, 'DELETE');

    const r = await ml('/subscribers', 'POST', buildPayload(input, existing));
    if (!r.ok) {
      console.error('mte-guide upsert failed', r.status);
      return json(502, { error: 'upstream' });
    }
    return json(200, { ok: true });
  } catch (e) {
    console.error('mte-guide failed', e && e.message);
    return json(502, { error: 'upstream' });
  }
};

exports._test = { Body, buildPayload, GROUP_GUIDE, GROUP_NURTURE };
