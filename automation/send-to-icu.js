// Daily job: read the Xert plan and send planned workouts to intervals.icu.
// Runs in GitHub Actions (see .github/workflows/send-to-icu.yml) with TZ=Australia/Melbourne.
// Uses the same readers and event builder as the web app (xert-core.js).
'use strict';
const { execFileSync } = require('node:child_process');
const core = require('../xert-core.js');

const env = k => (process.env[k] || '').trim();
const XERT = env('XERT_API_BASE') || 'https://www.xertonline.com';
const CLIENT_ID = env('XERT_CLIENT_ID');
const DAYS = Math.min(28, Math.max(1, +env('ICU_DAYS') || 14));
const TIME = /^\d{1,2}:\d{2}$/.test(env('ICU_START_TIME')) ? env('ICU_START_TIME') : '07:00';
const ATHLETE = env('ICU_ATHLETE_ID') || '0';
const mask = v => { if (v) console.log(`::add-mask::${v}`); };

async function main() {
  const refresh = env('XERT_REFRESH_TOKEN'), icuKey = env('ICU_API_KEY');
  if (!refresh || !icuKey) throw new Error('Missing secrets: XERT_REFRESH_TOKEN and ICU_API_KEY are required.');
  if (!CLIENT_ID) throw new Error('Missing XERT_CLIENT_ID: add the xa_ client ID the app signed in with as a repo secret or variable.');
  mask(refresh); mask(icuKey);

  // 1. New access token. Xert rotates refresh tokens, so save the new one straight away.
  const tr = await fetch(`${XERT}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: CLIENT_ID }) });
  const tok = await tr.json().catch(() => ({}));
  if (!tr.ok || !tok.access_token) throw new Error(`Xert token refresh failed (${tr.status}): ${tok.error_description || tok.error || 'no access token'}. Get a new token in the app (Sync → Send to intervals.icu → Send automatically) and update the XERT_REFRESH_TOKEN secret.`);
  mask(tok.access_token); mask(tok.refresh_token);
  if (tok.refresh_token && tok.refresh_token !== refresh) {
    if (!env('GH_TOKEN')) throw new Error('Xert issued a new refresh token but GH_PAT is not set, so it cannot be saved. Add the GH_PAT secret.');
    execFileSync('gh', ['secret', 'set', 'XERT_REFRESH_TOKEN', '--repo', env('GITHUB_REPOSITORY')], { input: tok.refresh_token, stdio: ['pipe', 'inherit', 'inherit'] });
    console.log('Saved the rotated Xert refresh token.');
  }

  const api = async path => {
    const r = await fetch(XERT + path, { headers: { Authorization: `Bearer ${tok.access_token}`, Accept: 'application/json' } });
    if (!r.ok) { console.log(`  ${path} -> HTTP ${r.status}`); return null; }
    return r.json();
  };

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
  for (const { p } of items) if (p.path && !details[p.path]) details[p.path] = await api(`/oauth/v2/workout/${encodeURIComponent(p.path)}`);
  const events = core.buildIcuEvents(items, details, sig, TIME);

  // 3. Send (upsert by external_id) and remove this app's older entries that are no longer planned
  const r = await core.icuSync({ base: env('ICU_API_BASE') || 'https://intervals.icu', athlete: ATHLETE, auth: 'Basic ' + Buffer.from('API_KEY:' + icuKey).toString('base64'),
    events, from: core.icuCleanFrom(calendar), to: end });
  for (const e of events) console.log(`  ${e.start_date_local}  ${e.name}${e.moving_time ? ` (${Math.round(e.moving_time / 60)} min)` : ''}`);
  console.log(`Sent ${r.sent} workouts to intervals.icu${r.deleted ? `, removed ${r.deleted} old or rest-day entries` : ''}.`);
}

main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
