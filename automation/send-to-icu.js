// Daily job: read the Xert plan and send planned workouts to intervals.icu.
// Runs in GitHub Actions (see .github/workflows/send-to-icu.yml) with TZ=Australia/Melbourne.
// Uses the same readers and event builder as the web app (xert-core.js).
'use strict';
const core = require('../xert-core.js');
const { env, mask, xertSession } = require('./xert-auth.js');

const DAYS = Math.min(28, Math.max(1, +env('ICU_DAYS') || 14));
const TIME = /^\d{1,2}:\d{2}$/.test(env('ICU_START_TIME')) ? env('ICU_START_TIME') : '07:00';
const ATHLETE = env('ICU_ATHLETE_ID') || '0';

async function main() {
  const icuKey = env('ICU_API_KEY');
  if (!icuKey) throw new Error('Missing secret: ICU_API_KEY is required.');
  mask(icuKey);

  // 1. New Xert access token (the rotated refresh token is saved inside xertSession)
  const { api } = await xertSession();

  // 2. Plan: calendar takes at most 31 days per call
  const today = core.isoLocal(0), mid = core.isoLocal(Math.min(DAYS, 27)), end = core.isoLocal(DAYS);
  const [user, calA, calB] = await Promise.all([
    api('/oauth/v2/user'),
    api(`/oauth/v2/calendar?from=${today}&to=${mid}`),
    DAYS > 27 ? api(`/oauth/v2/calendar?from=${core.isoLocal(28)}&to=${end}`) : null,
  ]);
  const calendar = core.readCalendar(core.mergeCalendars(calA, calB));
  if (!calendar) throw new Error('No calendar returned by Xert.');
  const sig = core.readSignature(user || {});
  const items = core.icuPlanItems(calendar, DAYS);
  console.log(`Planned workouts in the next ${DAYS} days (rest and recovery days under ${core.ICU_MIN_XSS} XSS skipped): ${items.length}`);

  const details = {};
  for (const { p } of items) if (p.path && !details[p.path]) details[p.path] = await core.fetchPlannedWorkout(api, p.path, { sets: !core.isXmb(p) });
  const events = core.buildIcuEvents(items, details, sig, TIME);

  // 3. Send (upsert by external_id) and remove this app's older entries that are no longer planned
  const r = await core.icuSync({ base: env('ICU_API_BASE') || 'https://intervals.icu', athlete: ATHLETE, auth: 'Basic ' + Buffer.from('API_KEY:' + icuKey).toString('base64'),
    events, from: core.icuCleanFrom(calendar), to: end });
  for (const e of events) console.log(`  ${e.start_date_local}  ${e.name}${e.moving_time ? ` (${Math.round(e.moving_time / 60)} min)` : ''}`);
  console.log(`Sent ${r.sent} workouts to intervals.icu${r.deleted ? `, removed ${r.deleted} old or rest-day entries` : ''}.`);
}

main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
