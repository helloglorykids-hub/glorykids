/* Shared membership-access logic — used by member-file, org, etc.
   A user has content access if ANY of:
     • their own plan is glory_kids / church and active, or cancelled but
       still inside the time they paid for (accessEndsAt)
     • their plan is past_due but still inside the grace window
     • their email is on an active church org's seat list */
'use strict';

const GRACE_MS = (Number(process.env.MEMBERSHIP_GRACE_DAYS) || 7) * 86400000;

function ownPlanActive(rec) {
  if (!rec) return false;
  const paid = rec.plan === 'glory_kids' || rec.plan === 'church';
  if (!paid) return false;
  if (rec.planStatus === 'active') return true;
  // accessEndsAt is written when a membership is cancelled. Records cancelled
  // before that existed have none, so they keep the access they had.
  if (rec.planStatus === 'cancelled') return !rec.accessEndsAt || Date.now() < rec.accessEndsAt;
  if (rec.planStatus === 'past_due' && rec.pastDueSince && (Date.now() - rec.pastDueSince) < GRACE_MS) return true;
  return false;
}

/* When the time already paid for runs out: one month or one year after the
   last payment. */
function paidUntil(sub) {
  const from = sub && (sub.lastPaymentAt || sub.activatedAt);
  if (!from) return null;
  const d = new Date(from), day = d.getUTCDate();
  if (sub.frequency === 'annual') d.setUTCFullYear(d.getUTCFullYear() + 1); else d.setUTCMonth(d.getUTCMonth() + 1);
  if (d.getUTCDate() !== day) d.setUTCDate(0);   // 31 January + 1 month = end of February
  return d.getTime();
}

// Returns { active, plan, via } — `via` is 'own' | 'org' | null.
async function resolveMembership(db, uid, email, userRec) {
  const rec = userRec || (uid ? (await db.collection('users').doc(uid).get()).data() : null);
  if (ownPlanActive(rec)) return { active: true, plan: rec.plan, via: 'own' };

  const addr = (email || (rec && rec.email) || '').toLowerCase().trim();
  if (addr) {
    const snap = await db.collection('orgs').where('memberEmails', 'array-contains', addr).limit(3).get();
    for (const d of snap.docs) {
      const org = d.data();
      if (org.planStatus === 'active' || (org.planStatus === 'cancelled' && org.accessEndsAt > Date.now())) return { active: true, plan: 'church', via: 'org', orgId: d.id, orgName: org.orgName || '' };
    }
  }
  return { active: false, plan: (rec && rec.plan) || 'free', via: null };
}

module.exports = { resolveMembership, ownPlanActive, paidUntil, GRACE_MS };
