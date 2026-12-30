/* Xert Companion shared core: pure helpers used by the web app (index.html) and by the
   scheduled intervals.icu job (automation/send-to-icu.js). No DOM, no storage. */
'use strict';
const CORE_BUILD = 65; // keep equal to BUILD in index.html and sw.js
const num = v => (v == null || v === '' || isNaN(+v)) ? null : +v;

const round = (v, d = 0) => v == null ? null : Math.round(v * 10 ** d) / 10 ** d;

function isoLocal(offsetDays = 0) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Day of a timestamp in the rider's own time zone: "2026-11-14T21:05:00Z" is Sun 15 Nov in Melbourne
function localDay(v) {
  const t = String(v || '');
  if (t.length > 10 && /[zZ]|[+-]\d\d:?\d\d$/.test(t)) { const d = new Date(t); if (!isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  return t.slice(0, 10);
}

// Clock time in the rider's time zone: "2026-12-18T20:00:00Z" is 07:00 in Melbourne; "07:00" or a time without offset is taken as is
function localTime(v) {
  const t = String(v || '');
  if (/T\d{1,2}:\d{2}.*([zZ]|[+-]\d\d:?\d\d)$/.test(t)) { const d = new Date(t); if (!isNaN(d)) return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
  return (t.match(/(?:T|^|\s)(\d{1,2}:\d{2})/) || [])[1] || null;
}
function dateFromIso(iso) { const [y, m, d] = iso.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }

function dayDiff(iso) { return Math.round((dateFromIso(iso) - dateFromIso(isoLocal(0))) / 864e5); }

function fmtDur(sec) {
  sec = num(sec); if (sec == null) return '—'; if (sec <= 0) return '0m';
  const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

const xssZero = () => ({ total: 0, low: 0, high: 0, peak: 0 });

// Accepts v2 {total,low,high,peak}, v1 {xss,xlss,xhss,xpss}, a bare number, or null.
function normXss(o) {
  if (o == null) return null;
  if (typeof o === 'number') return { total: o, low: null, high: null, peak: null };
  if (typeof o !== 'object') return null;
  const low = num(o.low ?? o.xlss ?? o.lss), high = num(o.high ?? o.xhss ?? o.hss), peak = num(o.peak ?? o.xpss ?? o.pss);
  let total = num(o.total ?? o.xss);
  if (total == null && (low != null || high != null || peak != null)) total = (low || 0) + (high || 0) + (peak || 0);
  if (total == null) return null;
  return { total, low, high, peak };
}

function addXss(a, b) {
  if (!b) return a; if (!a) return { ...b };
  return { total: (a.total || 0) + (b.total || 0), low: (a.low || 0) + (b.low || 0), high: (a.high || 0) + (b.high || 0), peak: (a.peak || 0) + (b.peak || 0) };
}

// XSS left today, rounded as shown (Low whole, High and Peak to 0.1), with a total that is the sum of those parts
function shownLeft(x) {
  if (!x || (x.low == null && x.high == null && x.peak == null)) return x;
  const low = Math.round(x.low || 0), high = round(x.high || 0, 1), peak = round(x.peak || 0, 1);
  return { total: round(low + high + peak, 1), low, high, peak };
}

// Is a day's Low, High or Peak target met? Xert ticks a target that is nearly reached (seen: 7.6 of 8.8 and 1.6 of 2.0)
// but doesn't publish the rule. 80% of the numbers as shown is inferred from that.
const XSS_NEEDED = 0.5; // a target up to this is treated as none
const xssMet = (done, target) => round(done || 0, 1) >= round(target || 0, 1) * 0.8 - 1e-9;
const dayMet = (target, done) => !!target && !!done && target.low != null && done.low != null && target.total > 0
  && ['low', 'high', 'peak'].every(k => (target[k] || 0) <= XSS_NEEDED || xssMet(done[k], target[k]));

const fx = v => v == null ? '—' : String(round(v));

const f1 = v => v == null ? '—' : round(v, 1) ? round(v, 1).toFixed(1) : '0'; // High and Peak XSS are small: one decimal, as Xert shows them
const lhp = x => x ? `${fx(x.low)}L / ${f1(x.high)}H / ${f1(x.peak)}P` : '—';

const arr = v => Array.isArray(v) ? v : (v ? [v] : []);

function readSignature(...srcs) {
  for (const s of srcs) {
    const sig = s?.signature || s?.sig || s;
    if (!sig || typeof sig !== 'object') continue;
    const tp = num(sig.tp ?? sig.ftp), hie = num(sig.hie ?? sig.atc), pp = num(sig.pp), ltp = num(sig.ltp);
    if (tp != null || pp != null) return { tp, hie, pp, ltp };
  }
  return { tp: null, hie: null, pp: null, ltp: null };
}

// GET /oauth/v2/workout/{path}: resolved sets [{name, power(W), duration(s), interval_count, power_rest, duration_rest}]
function readWorkoutSegments(w) {
  if (!w || typeof w !== 'object') return null;
  const sets = arr(w.workout || w.sets || w.intervals || w.steps);
  const segs = [];
  for (const s of sets) {
    const reps = Math.max(1, Math.min(200, num(s.interval_count ?? s.repeat ?? s.reps) || 1));
    const p = num(s.power ?? s.watts), d = num(s.duration ?? s.duration_s);
    const pr = num(s.power_rest), dr = num(s.duration_rest);
    for (let i = 0; i < reps && segs.length < 600; i++) {
      if (d > 0) segs.push({ label: s.name || 'Interval', rep: reps > 1 ? `${i + 1}/${reps}` : '', sec: d, watts: p });
      if (dr > 0 && pr != null) segs.push({ label: (s.name || 'Interval') + ' (rest)', rep: reps > 1 ? `${i + 1}/${reps}` : '', sec: dr, watts: pr });
    }
  }
  if (!segs.length) return null;
  return { segments: segs, totalSec: segs.reduce((a, s) => a + s.sec, 0), xss: normXss(w.xss), difficulty: num(w.difficulty), focus: w.focus || null, name: w.name, description: w.description };
}

// Workout behind a planned calendar activity. The calendar's `path` identifies the planned activity, not the workout,
// so /workout/{path} answers 404 for it. /training/suggestions?alternatives_to={path} names the workout in `reference`
// ({path, name, workout_id, duration, xss, difficulty}). `get(url)` resolves to JSON, or null when Xert has nothing.
// Returns the /workout payload plus `planned_duration`, or null. sets: false skips the intervals (Magic Buckets rides).
async function fetchPlannedWorkout(get, path, { sets = true } = {}) {
  const ref = (await get(`/oauth/v2/training/suggestions?alternatives_to=${encodeURIComponent(path)}&limit=1`))?.reference || null;
  const id = ref ? ref.workout_id : path; // no answer: the path may be a workout's own
  const w = sets && id ? await get(`/oauth/v2/workout/${encodeURIComponent(id)}`) : null;
  const planned_duration = num(ref?.duration);
  return w || planned_duration ? { ...w, planned_duration } : null;
}

// Xert's answer when a planned session has no duration or difficulty (e.g. a gym session): HTTP 422 to alternatives_to.
// It means there is no workout behind it, not that the call failed.
const noWorkoutBehind = (status, body) => (status === 422 || status === 400) && body?.error === 'invalid_request' && /no duration or difficulty/i.test(body.message || '');

// The session to show for a day: a ride with an XSS target before one without (gym, note)
const mainPlanned = planned => arr(planned).find(p => p.xss?.total > 0) || arr(planned)[0] || null;

// Breakthrough flag as Xert may send it: boolean, number, medal string, or an object such as
// {occurred, medal, near}. Returns 'bt', 'near' or null. Unknown shapes count as no breakthrough.
function btStatus(v) {
  if (v == null || v === false || v === '') return null;
  if (v === true) return 'bt';
  if (typeof v === 'number') return v >= 1 ? 'bt' : null;
  if (typeof v === 'string') {
    const t = v.trim().toLowerCase();
    if (/near|almost|close/.test(t)) return 'near';
    if (/^(false|no|none|null|0|n\/a)$/.test(t)) return null;
    return /^(true|yes|1|gold|silver|bronze|breakthrough)$/.test(t) ? 'bt' : null;
  }
  if (Array.isArray(v)) return v.length ? btStatus(v[0]) : null;
  if (typeof v === 'object') {
    for (const k of ['occurred', 'is_breakthrough', 'breakthrough', 'status', 'happened', 'value']) if (k in v) { const r = btStatus(v[k]); if (r) return r; if (v[k] === false) return v.near || v.near_breakthrough ? 'near' : null; }
    if (v.medal != null) return btStatus(v.medal);
    if (v.near || v.near_breakthrough) return 'near';
  }
  return null;
}

function medalOf(v) {
  if (v == null) return null;
  if (typeof v === 'string' && !/^\d+$/.test(v)) { const m = v.toLowerCase().match(/gold|silver|bronze|copper/); return m ? (m[0] === 'copper' ? 'bronze' : m[0]) : null; }
  if (typeof v === 'number' || /^\d+$/.test(String(v))) return ({ 1: 'bronze', 2: 'silver', 3: 'gold' })[+v] || null;
  if (typeof v === 'object') return medalOf(v.medal ?? v.level ?? v.type ?? null);
  return null;
}

// A breakthrough flag can be 1/true for "yes": only a word (gold/silver/bronze) or an explicit medal field counts
function medalFromFlag(v) { return typeof v === 'number' || typeof v === 'boolean' || /^\d+$/.test(String(v ?? '')) ? null : medalOf(v); }

function btOf(...objs) {
  let near = false;
  for (const o of objs) {
    if (!o || typeof o !== 'object') continue;
    const r = btStatus(o.breakthrough);
    if (r === 'bt') return 'bt';
    if (r === 'near' || btStatus(o.near_breakthrough) || o.near_breakthrough === true) near = true;
  }
  return near ? 'near' : null;
}

function readCalendarItem(it, kind) {
  if (!it || typeof it !== 'object') return null;
  const summary = it.summary || {};
  return {
    kind,
    name: it.name || it.title || it.workout || (kind === 'completed' ? 'Activity' : 'Planned workout'),
    durationSec: num(it.duration ?? summary.duration ?? it.duration_s ?? summary.elapsed_time ?? summary.moving_time),
    xss: normXss(it.xss ?? summary.xss ?? it.target),
    path: it.path || null,
    noWorkout: it.workout_id === null || it.workout_id === '', // Xert says there is no set workout behind it (undefined: unknown)
    notes: it.description || it.notes || '',
    startTime: localTime(it.start_time || it.time || it.start_date || it.date),
    breakthrough: btOf(it, summary) === 'bt', nearBreakthrough: btOf(it, summary) === 'near', medal: medalOf(it.medal ?? summary.medal) || medalFromFlag(it.breakthrough ?? summary.breakthrough),
  };
}

// GET /oauth/v2/calendar: one entry per day with target, planned, completed
function readCalendar(raw) {
  if (!raw) return null;
  const days = Array.isArray(raw) ? raw : arr(raw.days || raw.calendar || raw.data);
  if (!days.length) return null;
  return days.map(d => ({
    date: String(d.date || d.day || '').slice(0, 10),
    target: normXss(d.target ?? d.target_xss ?? d.daily),
    planned: arr(d.planned).map(x => readCalendarItem(x, 'planned')).filter(Boolean),
    completed: arr(d.completed ?? d.activities).map(x => readCalendarItem(x, 'completed')).filter(Boolean),
  })).filter(d => d.date);
}

function isXmb(wo) { return /\bXMB\b|magic bucket/i.test(`${wo?.name || ''} ${wo?.type || ''}`); }

function mergeCalendars(...parts) {
  const days = [];
  for (const p of parts) if (p) days.push(...(Array.isArray(p) ? p : arr(p.days || p.calendar || p.data)));
  return days.length ? { days } : null;
}

function icuDur(sec) { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60; return (h ? h + 'h' : '') + (m ? m + 'm' : '') + (s || (!h && !m) ? s + 's' : ''); }

function icuSteps(detail) { // merge back-to-back identical steps, then write intervals.icu workout text
  const out = [];
  for (const sg of detail.segments) {
    const w = sg.watts == null ? null : Math.round(sg.watts), last = out[out.length - 1];
    if (last && last.w === w && last.label === sg.label.replace(/ \(rest\)$/, '') && !sg.rep) last.sec += sg.sec;
    else out.push({ sec: sg.sec, w, label: sg.label.replace(/ \(rest\)$/, '') });
  }
  return out.map(x => `- ${icuDur(x.sec)} ${x.w != null ? x.w + 'w' : 'Z2'}`).join('\n');
}

// Free rides (XMB, recovery days): one steady step whose power matches the XSS target, so intervals.icu
// (and apps reading it, like Hexis) get a duration, average power and intensity. XSS ≈ hours × 100 × IF².
function icuFreePlan(p, sig) {
  const x = p.xss || {}, tp = sig?.tp || null, total = num(x.total) || 0;
  if (!total) return null;
  const hard = ((num(x.high) || 0) + (num(x.peak) || 0)) / total;
  let sec = p.durationSec || null, IF;
  if (sec) IF = Math.sqrt(total / (sec / 3600 * 100));
  else { IF = hard < 0.05 ? 0.65 : hard < 0.15 ? 0.72 : 0.8; sec = Math.round(total / (100 * IF * IF) * 3600 / 300) * 300; }
  IF = Math.min(1.05, Math.max(0.45, IF));
  sec = Math.max(1200, sec);
  return { sec, IF, watts: tp ? Math.round(tp * IF) : null, estimated: !p.durationSec };
}

// Mixed free days (e.g. 75 Low / 15 High / 5 Peak): a shaped session so the structure carries the split.
// Effort counts are a rule of thumb (about 4 High XSS per 3-min effort above TP, 1.5 Peak XSS per 20 s sprint);
// the endurance block is then sized so total load (hours × 100 × IF²) matches the XSS target.
function icuShapedSteps(p, sig) {
  const x = p.xss || {}, tp = sig?.tp, ltp = sig?.ltp || (tp ? tp * 0.8 : null), total = num(x.total) || 0;
  const hi = num(x.high) || 0, pk = num(x.peak) || 0;
  if (!tp || !total || (hi + pk) / total < 0.05) return null;
  const load = (sec, w) => sec / 3600 * 100 * (w / tp) ** 2;
  const easy = Math.round(tp * 0.55), steps = [];
  const nH = hi >= 1 ? Math.min(10, Math.max(1, Math.round(hi / 4))) : 0;
  const nP = pk >= 0.5 ? Math.min(10, Math.max(1, Math.round(pk / 1.5))) : 0;
  const wH = Math.round(tp * 1.1), wP = Math.round(Math.min(sig.pp ? sig.pp * 0.75 : Infinity, tp * 1.7));
  const warm = { sec: 900, w: Math.round(tp * 0.6), label: 'Warm-up' }, cool = { sec: 600, w: Math.round(tp * 0.5), label: 'Cool-down' };
  const hard = [];
  if (nH) hard.push({ rep: nH, on: { sec: 180, w: wH }, off: { sec: 180, w: easy }, label: 'High: above TP' });
  if (nP) hard.push({ rep: nP, on: { sec: 20, w: wP }, off: { sec: 160, w: easy }, label: 'Peak: sprint' });
  let fixedSec = warm.sec + cool.sec, fixedLoad = load(warm.sec, warm.w) + load(cool.sec, cool.w);
  for (const h of hard) { fixedSec += h.rep * (h.on.sec + h.off.sec); fixedLoad += h.rep * (load(h.on.sec, h.on.w) + load(h.off.sec, h.off.w)); }
  const remLoad = Math.max(0, total - fixedLoad);
  let endSec, endW;
  if (p.durationSec) {
    if (p.durationSec <= fixedSec + 300) return null; // the efforts don't fit Xert's planned length: send a steady ride of that length

    endSec = p.durationSec - fixedSec;
    endW = Math.round(Math.min(ltp, Math.max(tp * 0.5, tp * Math.sqrt(remLoad / (endSec / 3600 * 100)))));
  } else {
    endW = Math.round(Math.min(ltp, tp * 0.65));
    endSec = Math.max(600, Math.round(remLoad / (100 * (endW / tp) ** 2) * 3600 / 300) * 300);
  }
  const half = Math.round(endSec / 2 / 60) * 60;
  const lines = [`Warm-up\n- ${icuDur(warm.sec)} ${warm.w}w`, `Endurance\n- ${icuDur(half)} ${endW}w`];
  for (const h of hard) lines.push(`${h.label}${h.rep > 1 ? ' ' + h.rep + 'x' : ''}\n- ${icuDur(h.on.sec)} ${h.on.w}w\n- ${icuDur(h.off.sec)} ${h.off.w}w`);
  lines.push(`Endurance\n- ${icuDur(endSec - half)} ${endW}w`, `Cool-down\n- ${icuDur(cool.sec)} ${cool.w}w`);
  return { text: lines.join('\n\n'), sec: fixedSec + endSec };
}

/* ---------- intervals.icu events from the Xert calendar ---------- */
// Planned items from today (unless already ridden) to `days` ahead
function icuPlanItems(calendar, days = 14) {
  const items = [];
  for (const d of calendar || []) {
    const off = dayDiff(d.date); if (off < 0 || off > days) continue;
    if (off === 0 && d.completed.length) continue; // already ridden today
    for (const p of d.planned) if (!isRestItem(p)) items.push({ date: d.date, p });
  }
  return items;
}
// Rest and recovery days are left out of intervals.icu so fuelling apps (e.g. Hexis) don't add calories for them
const ICU_MIN_XSS = 30;
// Clean-up starts tomorrow once today has been ridden, so today's planned entry stays paired with the ride
function icuCleanFrom(calendar) { const t = (calendar || []).find(d => dayDiff(d.date) === 0); return t?.completed?.length ? isoLocal(1) : isoLocal(0); }
function isRestItem(p) { const t = num(p?.xss?.total) || 0; return t < ICU_MIN_XSS || /\b(rest|recovery)\b/i.test(p?.name || ''); }

// Send events (upsert by external_id) and delete this app's older entries in the range that are no longer planned
async function icuSync({ base = 'https://intervals.icu', athlete = '0', auth, events, from, to }) {
  const root = `${base}/api/v1/athlete/${encodeURIComponent(athlete)}`;
  const headers = { Authorization: auth, Accept: 'application/json' };
  const out = { sent: 0, deleted: 0, listed: false };
  if (events.length) {
    const r = await fetch(`${root}/events/bulk?upsert=true`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(events) });
    const t = await r.text();
    if (!r.ok) throw Object.assign(new Error(`intervals.icu error ${r.status}${t ? ': ' + t.slice(0, 200) : ''}`), { status: r.status });
    out.sent = events.length;
  }
  const keep = new Set(events.map(e => e.external_id));
  // date-only range; filter on our external_id prefix here (no category filter, in case the API ignores or rejects it)
  const lr = await fetch(`${root}/events?oldest=${from}&newest=${to}`, { headers });
  out.listStatus = lr.status;
  if (lr.ok) {
    out.listed = true;
    const stale = (await lr.json().catch(() => [])).filter(e => typeof e.external_id === 'string' && e.external_id.startsWith('xert-') && !keep.has(e.external_id));
    if (stale.length) {
      const dr = await fetch(`${root}/events/bulk-delete`, { method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(stale.map(e => ({ id: e.id }))) });
      if (dr.ok) out.deleted = stale.length;
    }
  }
  return out;
}
function buildIcuEvents(items, workoutDetails, sig, time = '07:00') {
  return items.map(({ date, p: item }) => {
    // the calendar gives no length; Xert's planned one comes with the workout lookup
    const p = { ...item, durationSec: item.durationSec || num(workoutDetails?.[item.path]?.planned_duration) };
    const detail = p.path ? readWorkoutSegments(workoutDetails?.[p.path]) : null;
    const x = p.xss;
    const head = [p.notes, x ? `Xert target: ${fx(x.total)} XSS (Low ${fx(x.low)} / High ${fx(x.high)} / Peak ${fx(x.peak)})` : null, isXmb(p) && !/magic bucket/i.test(p.notes || '') ? 'Xert Magic Buckets: no fixed intervals, ride to the target.' : null].filter(Boolean).join('\n');
    const shaped = detail ? null : icuShapedSteps(p, sig);
    const free = detail || shaped ? null : icuFreePlan(p, sig);
    const at = (p.startTime || time).padStart(5, '0');
    const ev = { category: 'WORKOUT', type: 'Ride', start_date_local: `${date}T${at}:00`, name: p.name, external_id: `xert-${date}-${String(p.path || p.name).replace(/[^\w-]+/g, '-').slice(0, 60)}`,
      description: detail ? `${head}\n\n${icuSteps(detail)}` : shaped ? `${head}\nShaped from the Low/High/Peak target: ride it your way, the structure is a guide for load and fuelling.\n\n${shaped.text}` : free ? `${head}${free.estimated ? '\nDuration estimated from the XSS target.' : ''}\n\n- ${icuDur(free.sec)} ${free.watts != null ? free.watts + 'w' : Math.round(free.IF * 100) + '%'}` : head };
    const secs = detail?.totalSec || shaped?.sec || p.durationSec || free?.sec; if (secs) ev.moving_time = Math.round(secs);
    if (x?.total != null) ev.icu_training_load = Math.round(x.total);
    return ev;
  });
}

if (typeof module !== 'undefined') module.exports = { icuSync, icuCleanFrom, ICU_MIN_XSS, isRestItem, num, round, arr, fx, isoLocal, localDay, dateFromIso, dayDiff, normXss, shownLeft, xssMet, dayMet, f1, readSignature, readWorkoutSegments, fetchPlannedWorkout, noWorkoutBehind, mainPlanned, readCalendarItem, readCalendar, mergeCalendars, isXmb, icuPlanItems, buildIcuEvents };
