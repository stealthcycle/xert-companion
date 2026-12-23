// Every 30 minutes: write a small summary of today for the Android home screen widget.
// Output: widget-data/today.json (the workflow pushes it to the widget-data branch).
// It holds no token: only today's workout, XSS target/done/remaining, training status and form.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const core = require('../xert-core.js');
const { xertSession } = require('./xert-auth.js');

const { num, arr, normXss, isoLocal, localDay } = core;

// /training/targets: {days:[{date,today,daily,completed,remaining}]} or flattened
function readTargets(t) {
  if (!t) return null;
  const days = arr(t.days);
  const d = days.find(x => x.today) || days.find(x => x.date === isoLocal(0)) || days[days.length - 1] || t;
  return { daily: normXss(d.daily), completed: normXss(d.completed), remaining: normXss(d.remaining) };
}

function lastForm(history) {
  const pts = Array.isArray(history) ? history : arr(history?.points || history?.data || history?.history);
  const done = pts.filter(p => !p.planned && num(p.form) != null && localDay(p.date || p.start_date));
  done.sort((a, b) => new Date(a.date || a.start_date) - new Date(b.date || b.start_date));
  return done.length ? num(done[done.length - 1].form) : null;
}

function buildSummary({ user, status, today, targets, calendar, history }) {
  user = user || {}; status = status || {}; today = today || {};
  const t = readTargets(targets);
  const daily = t?.daily || normXss(today.targets?.daily);
  const remaining = t?.remaining || normXss(today.targets?.remaining);
  let completed = t?.completed;
  if (!completed && daily && remaining) completed = { total: Math.max(0, daily.total - remaining.total), low: null, high: null, peak: null };

  const reason = today.targets?.reason || {};
  let wo = today.workout_of_the_day || null;
  let workout = wo ? { name: wo.name || wo.title || 'Workout', durationSec: num(wo.duration ?? wo.duration_s), xss: normXss(wo.xss)?.total ?? null } : null;
  if (workout && (workout.durationSec == null || workout.xss == null)) { // fill from the matching suggestion
    const m = arr(today.suggestions).find(s => (s.path && s.path === (wo.path || wo.workout_id)) || s.name === workout.name);
    if (m) { workout.durationSec ??= num(m.duration ?? m.duration_s); workout.xss ??= normXss(m.xss)?.total ?? null; }
  }
  if (!workout) { // no workout of the day: what Xert assigned on today's calendar
    const p = core.readCalendar(calendar)?.find(d => d.date === isoLocal(0))?.planned?.[0];
    if (p) workout = { name: p.name, durationSec: p.durationSec, xss: p.xss?.total ?? null };
  }

  const tl = normXss(status.training_load)?.total ?? null, rl = normXss(status.recovery_load)?.total ?? null;
  const form = num(status.form) ?? lastForm(history) ?? (tl != null && rl != null ? tl - rl : null);
  const round1 = v => (v == null ? null : Math.round(v * 10) / 10);
  const x = o => (o ? { total: round1(o.total), low: round1(o.low), high: round1(o.high), peak: round1(o.peak) } : null);

  return {
    at: new Date().toISOString(),
    date: isoLocal(0),
    status: {
      freshness: status.freshness || user.freshness || reason.freshness || null,
      stars: round1(num(status.stars ?? user.training_status)),
      level: status.level || null,
      tl: round1(tl), rl: round1(rl), form: round1(form),
    },
    xss: { daily: x(daily), completed: x(completed), remaining: x(core.wholeLeft(remaining)) },
    workout,
    reason: typeof reason.summary === 'string' ? reason.summary.slice(0, 300) : null,
  };
}

async function main() {
  const { api } = await xertSession();
  const today = isoLocal(0);
  const [user, status, todayRaw, targets, calendar, history] = await Promise.all([
    api('/oauth/v2/user'),
    api('/oauth/v2/training/status'),
    api('/oauth/v2/training/today?limit=5&kinds=workout'),
    api(`/oauth/v2/training/targets?from=${today}&to=${today}`),
    api(`/oauth/v2/calendar?from=${today}&to=${today}`),
    api(`/oauth/v2/fitness/history?from=${isoLocal(-14)}&to=${today}&kind=completed&fields=form`),
  ]);
  if (!status && !todayRaw && !targets) throw new Error('Xert returned no training status, today or targets.');
  const summary = buildSummary({ user, status, today: todayRaw, targets, calendar, history });
  const out = path.join(process.cwd(), 'widget-data');
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'today.json'), JSON.stringify(summary, null, 1) + '\n');
  console.log(`Wrote widget-data/today.json: ${summary.workout?.name || 'no workout'}, ${summary.xss.remaining?.total ?? '–'} XSS left, ${summary.status.freshness || '–'}, form ${summary.status.form ?? '–'}`);
}

if (require.main === module) main().catch(e => { console.error(`::error::${e.message}`); process.exit(1); });
module.exports = { buildSummary };
