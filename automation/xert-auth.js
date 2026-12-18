// Shared by the GitHub Action scripts: get a Xert access token from the stored refresh token,
// save the rotated refresh token back to the repo secret, and return a small GET helper.
'use strict';
const { execFileSync } = require('node:child_process');

const env = k => (process.env[k] || '').trim();
const XERT = env('XERT_API_BASE') || 'https://www.xertonline.com';
const mask = v => { if (v) console.log(`::add-mask::${v}`); };

async function xertSession() {
  const refresh = env('XERT_REFRESH_TOKEN'), clientId = env('XERT_CLIENT_ID');
  if (!refresh) throw new Error('Missing secret: XERT_REFRESH_TOKEN is required.');
  if (!clientId) throw new Error('Missing XERT_CLIENT_ID: add the xa_ client ID the app signed in with as a repo secret or variable.');
  mask(refresh);

  // Xert rotates refresh tokens, so save the new one straight away.
  const tr = await fetch(`${XERT}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh, client_id: clientId }) });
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
  return { api };
}

module.exports = { env, mask, xertSession };
