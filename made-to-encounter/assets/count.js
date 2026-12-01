/* Aggregate-only counters (no GA4 on these pages).
   Sends just { event } — one of five names. No answers, results, nicknames,
   IDs, cookies or URLs. Fire-and-forget; failures are ignored. */
const EVENTS = new Set(['visit', 'quiz_start', 'quiz_complete', 'guide_request', 'thank_you_view']);

export function count(event) {
  if (!EVENTS.has(event)) return;
  const body = JSON.stringify({ event });
  try {
    if (navigator.sendBeacon && navigator.sendBeacon('/api/mte-count', new Blob([body], { type: 'application/json' }))) return;
  } catch {}
  fetch('/api/mte-count', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, credentials: 'omit', keepalive: true }).catch(() => {});
}
