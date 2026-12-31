# Xert Companion

A personal, mobile-first training dashboard backed by Xert's official API (v2). Five tabs along the bottom:

- **Home:** freshness and star rating, focus target, XSS done and remaining (Low / High / Peak), XFAI's reason for today's target, your fitness signature (TP, HIE, PP, LTP, estimated 20-minute power), and the recommended session with its interval profile and alternatives (tap to preview).
- **Calendar:** a scrolling feed of the past 14 days, today and the next 21 days. Past days show what you rode with actual XSS and breakthroughs, today shows done and remaining, and future days show planned workouts with forecast XSS. "Load" puts a planned workout on Home with its interval chart.
- **Availability:** **Mark unavailable** on today or any day ahead in the calendar saves that single day to Xert and leaves your weekly pattern as it is. **Undo** or **Make available** puts back how the day was set. Your plan doesn't move by itself: **Preview new forecast** opens Adapt, which plans around the day once you apply it.
- **Profile:** your weekly availability, one setting per weekday: available or not, start time, duration (or let Xert choose), intensity and whether the length is flexible or fixed. Tap a day to change it for every week, with **Undo**. Below it are your name, weight and rider type, view only because Xert's API can't change them. Program and Calendar link here with **Edit availability**.
- **Program:** the Goal, Event or Race plan you follow in Xert: day count and days to go, Xert's verdict on whether it's on track, how much of the planned training you've done, your signature against what the plan predicted for today, and training load and TP forecast up to the target day. On an adaptive program (no plan) it says which one, and before a plan starts it counts down to it.
- **Fitness:** trend charts of TP, HIE and PP over 7, 30 or 90 days, 6 months or a year with breakthroughs marked, training and recovery load with form, a breakthrough list, and a local what-if signature editor with estimated max power. What-if changes stay on the device and are never sent to Xert.
- **Ride details:** tap **Details** on any completed ride in the calendar, or a breakthrough, to see its summary, XSS split, power and MPA chart, and the signature change it caused, plus a route map for outdoor rides. Xert only keeps GPS for rides recorded with its EBC app or sent by Hammerhead, so for other rides the app finds the same ride in intervals.icu (using the API key saved under **Settings → intervals.icu**) and draws its GPS track. Rides that reached intervals.icu from Strava have no GPS there, because Strava doesn't allow intervals.icu to share it. Map images come from OpenStreetMap (no key needed).
- **Weather:** the daily forecast from [Open-Meteo](https://open-meteo.com/) (free, no key) on today and the planned days, up to 16 days ahead. Search for your town or use your device's location under **Settings → Weather**. The location is rounded to about 1 km, kept on the device and sent only to Open-Meteo; no weather request is made until you set one. The forecast refreshes when it is more than an hour old.
- **Offline:** a service worker keeps the app itself available offline, and your last sync is stored on the device, so it opens without a connection and shows when it was last synced.
- **Settings (the cog):** Xert connection, weather, intervals.icu, dark mode, and sync diagnostics with the raw JSON from every API call.

It is one static page with no build step, no server code and no third-party scripts. It runs in demo mode with sample data until you connect.

## How it talks to Xert

- **Sign-in:** OAuth Authorization Code with PKCE (S256), the flow Xert requires for a personal "My App". No client secret exists or is stored.
- **No proxy needed:** Xert allows browser calls (CORS) from `localhost` / `127.0.0.1` and from the origin of any https redirect URI you register.
- **Scopes:** `profile training:read workouts:read activities:read calendar:read`, all read-only. Two features write to Xert, only when you tap them, and each asks for its own permission the first time: **Adapt** (`plan:write`) and changing your availability (`availability:write`).
- **Tokens:** kept in this browser's localStorage only. Access tokens last about an hour; the app refreshes them automatically and stores the rotated refresh token. "Disconnect" revokes the token.
- **Endpoints used per sync (about 10 calls; the personal limit is 60/min):**
  - `GET /oauth/v2/user` (signature, freshness)
  - `GET /oauth/v2/training/status` (stars, level, freshness, loads)
  - `GET /oauth/v2/training/today?limit=5&kinds=workout` (targets + reason, workout of the day, suggestions)
  - `GET /oauth/v2/training/targets?from=today&to=today` (daily / completed / remaining XSS)
  - `GET /oauth/v2/calendar`, as two calls (-14 to +6 days and +7 to +21 days) because each call is limited to 31 days. If it fails, the app falls back to `/oauth/v2/activity` plus a 14-day `/training/targets`.
  - `GET /oauth/v2/fitness/history?from=-365d&kind=completed&fields=signature,training_load,recovery_load,form` (trends)
  - `GET /oauth/v2/plan/progress` (the plan and how it is going) and `GET /oauth/v2/fitness/history?from=today&to=+365d&kind=planned&fields=signature,training_load` (its forecast), for the Program tab
  - After the sync, when a plan is running: `GET /oauth/v2/plan/conflicts` (days ahead that break one of the plan's limits), for the dot on **Adapt**. It takes Xert a few seconds
  - `GET /oauth/v2/workout/{path}` (interval sets for the chart)
  - For a planned calendar session: `GET /oauth/v2/training/suggestions?alternatives_to={planned path}&limit=1` first. The calendar gives the planned activity's path, not the workout's; `reference.workout_id` in this answer is the workout to load
  - When you open the Calendar tab, at most every 30 minutes: `GET /oauth/v2/calendar/availability?date=…` for today and each of the next 21 days, because it takes one date per call. The Profile tab asks for the next 7 days the same way
  - When you save a weekday: `POST /oauth/v2/calendar/availability` with `scope=weekday`
  - On demand: `GET /oauth/v2/activity/{path}?include_session_data=1&resolution=5` when you open a ride
  - On demand, for the route map when the ride's streams have no GPS: `GET /oauth/activity/{path}/analysis?include_streams=1&resolution=5` (Xert's recorded columns, GPS included for EBC and Hammerhead rides)
  - Then, only if an intervals.icu key is saved: intervals.icu `GET /api/v1/athlete/{id}/activities?oldest=…&newest=…` and `GET /api/v1/activity/{id}/streams.json?types=latlng`
- Only if a weather location is set: Open-Meteo `GET https://api.open-meteo.com/v1/forecast?daily=…&forecast_days=16`, and `GET https://geocoding-api.open-meteo.com/v1/search?name=…` when you search for a town
- It re-syncs when opened if the last sync is older than 10 minutes, or when you tap **Sync**.

## Setup (5 minutes)

1. **Create your Xert personal app.** In Xert, go to **Integrations → My App** (https://www.xertonline.com/integrations/myapp). Keep the default "What it may do" preset. Copy the client ID (starts with `xa_`). Don't use the **Client Key** (`xk_`) and **Client Secret** (`xs_`) shown on the same page: those are for unattended scripts, only reach a few endpoints (no status, targets or calendar), and the secret should never sit in a web page. A Xert subscription or trial is required for API access.
2. **Run the page on localhost.** From this folder:
   ```
   python3 -m http.server 8080
   ```
   (or `npx http-server -p 8080`). Then open **http://localhost:8080**. Do not open `index.html` as a file; sign-in needs an http origin.
3. **Connect.** Tap the gear, paste your client ID, and tap **Save & connect**. Xert asks you to approve the scopes, then sends you back to the dashboard.

The redirect URI is `http://localhost:8080/callback`. Xert pre-approves `http://localhost/callback` and `http://127.0.0.1/callback` on any port, so nothing else needs registering. The `callback/` folder just hands the sign-in code back to the main page.

## Using it on your phone

Localhost only works on the computer running it. To use it on your phone, host the folder on any https static host (GitHub Pages, Netlify, Cloudflare Pages), then:

1. Open the hosted page and tap the gear. Copy the **Redirect URI** it shows (for example `https://you.github.io/xert/callback`).
2. Add that URI on your Xert My App page. Its origin is then allowed to call the API.
3. Connect. On iOS/Android you can "Add to Home Screen"; the page has a manifest and icon.

## What has and hasn't been verified

- The auth flow, endpoint paths, scopes, units and the XSS object shape (`{total, low, high, peak}`) come from Xert's API docs (API.html, llms.txt, openapi.yaml, the PKCE and My App pages), as of December 2026.
- The app was tested end to end in a headless browser against a mock Xert server: PKCE sign-in, token refresh, parallel sync, calendar fallback, suggestion preview and HTML escaping.
- It has **not** yet run against your real Xert account. The docs did not show complete field lists for `/oauth/v2/calendar` and `/oauth/v2/workout/{path}`, so those readers accept several likely shapes (including the v1 names `xss/xlss/xhss/xpss` and `workout[]` sets with `power`, `duration`, `interval_count`, `power_rest`, `duration_rest`). If a tile shows "—" after you connect, open **Sync diagnostics**: it shows the exact JSON Xert returned, which is what to adjust the reader for.

## Releasing

Raise the build number in all four places, or phones keep the old version: `BUILD` in `sw.js`, `BUILD` and the footer in `index.html`, and `CORE_BUILD` in `xert-core.js`. On localhost the service worker steps aside, so edits show on reload.

## Changes

- **Build 68:** the red dot on **Adapt** shows only when days ahead break one of the plan's limits. It no longer comes on just because your riding or availability differs from the saved plan, which could happen when adapting would change nothing. **Target reached** on the Adapt screen shows Xert's answer instead of "—".
- **Build 67:** every ride that Xert gives a gold, silver or bronze breakthrough medal now shows as a breakthrough. Before, the app could hide it as "near" when TP, HIE and PP had not gone up since the previous ride. That check now applies only to rides without a medal.
- **Build 66:** a red dot on the calendar's **Adapt** button when your plan may benefit from adapting, with the reasons at the top of the Adapt screen. It uses Xert's own signals (your riding or availability has changed since the plan was saved, or days ahead break one of the plan's limits), so it should closely follow the dot on Xert's site, which the API doesn't give directly.
- **Build 65:** **Change weight on Xert** opens Xert's account settings, where the weight is, instead of the profile page.
- **Build 64:** new Profile tab, where you can see and change your weekly availability. It takes the place of the Sync tab, whose settings moved behind the cog at the top, together with dark mode. Program and Calendar get an **Edit availability** link.
- **Build 63:** new Program tab showing your plan and how you're tracking against it. After you adapt the plan, it asks Xert for a fresh status instead of its 10-minute copy.
- **Build 62:** the build 61 fix for gym sessions now works with Xert's real answer, which has status 422. Build 61 only looked for 400.
- **Build 61:** gym sessions and other planned items without a duration no longer show an error. Xert has no workout behind them, so the app now treats its "no duration or difficulty" answer as no data. They also no longer stop the automatic send to intervals.icu. Home says "Planned: Gym" on a 0 XSS day instead of offering it as a ride, and shows the ride first when a day has both.
- **Build 60:** the Magic Buckets show High and Peak XSS you rode even when none was planned, marked "not planned", instead of "— XSS, not needed". An empty bucket with no target now says "not required". With no target to fill against, their level is drawn against the day's biggest target.
- **Build 59:** the day bar on Today splits what you've done into Low, High and Peak colours; what's left is a faded version of the same colours, and the green "Done" is gone.
- **Build 58:**
  - The Magic Buckets show the right power for each bucket: Low is under TP, High is over TP and Peak is short sprints. They used to say High was LTP to TP, which fills Low.
  - Plan changes go to intervals.icu by themselves when the app syncs, once your key is saved there. Turn it off under **Settings → intervals.icu**. The daily job also starts earlier.
  - A day with a 0 XSS target says "Rest day", and a workout Xert still suggests is shown as optional.
  - Opened offline on a later day, the app shows that day's plan from the last sync instead of the earlier day's target and workout.
  - A workout you opened from the calendar stays open after a sync, and "Last 7 days" counts breakthroughs from those 7 days only (it counted 14).
- **Build 56:** mark a day as unavailable from the calendar. It is saved in Xert for that day only, with Undo, and Adapt can then plan around it. Days marked unavailable on Xert's site show it too.
- **Build 55:** weather forecast for your planned days: conditions, high and low, chance of rain and wind on today and every calendar day up to 16 days ahead, a weather icon and high under each of the next 7 days on Home, and the day's weather on the session card. Set where you ride under **Settings → Weather**.
- **Build 54:** High and Peak XSS show one decimal, as on Xert's Today page (7.6 / 8.8 instead of 8 / 9), so the numbers match the bucket fill. A bucket gets its tick from 80% of the target, a rule inferred from what Xert ticks (it isn't published), and a ✓ shows on Home when all of today's targets are met. Remaining keeps its decimals (1.6 = 1.2H + 0.4P).
- **Build 53:** fix: today's Remaining adds up. Its total is now the sum of the Low / High / Peak shown next to it (1 XSS for 0L / 1H / 0P, where it said 2), on Home, in the calendar and in the widget data. "What's this?" explains why some can remain when Done is above the target.
- **Build 52:** XMB rides go to intervals.icu (from the app and the daily job) with Xert's planned duration instead of one estimated from the XSS target.
- **Build 51:** the Magic Buckets show the XSS you actually did (for example 132 / 83) instead of stopping at the target, and a long workout description starts folded to two lines with "Show more".
- **Build 50:** fix: an update can no longer mix files from two builds (the "fetchPlannedWorkout is not defined" sync error). The app downloads a new build whole, checks that its files belong together, and only then switches to it; until then it keeps running the current one. "New version ready" appears when there is one to load. Also: the Magic Buckets stay on Today after the ride. Xert then renames the XMB entry to the day's target (for example "High Intensity Training"), which the app took for a workout with missing intervals.
- **Build 49:** fix: a planned workout opened from the calendar shows its intervals and duration. The app was asking Xert for the workout with the calendar entry's ID, which Xert doesn't recognise as a workout; it now looks up the workout behind the entry first. Sending to intervals.icu (in the app and the daily job) uses the same lookup, so planned workouts go with their real intervals instead of an estimated shape.
- **Build 48:** fix: a rest day no longer shows a sync error. When Xert answers "nothing here" (404 or 204) for today's workout, target or similar, the app treats it as no data instead of a failed call, and an empty or "Rest" workout placeholder is ignored.
- **Build 47:** Today gets a "Next 7 days" strip of XSS targets with tomorrow highlighted (tap a day to see it in the calendar); the session card is slimmer and labelled as today's (duration, XSS and Low/High/Peak on one line, no duplicate Focus tile or icon) with Xert's other suggestions folded into an "Other options" row; the phone's back gesture now returns to the previous tab or closes ride details instead of leaving the app.
- **Build 46:** in the calendar, tapping anywhere on a day card (date, target, XSS table) opens its ride or planned session when the day has just one.
- **Build 45:** in the calendar, tapping anywhere on a ride or planned session opens it, the same as its Details or Load button (the buttons stay as the visible cue).
- **Build 44:** fix: on phones, a workout loaded from another day in the calendar no longer shows today's target reason.
- **Build 43:** Fitness trends add 7-day and 30-day ranges (alongside 90 days, 6 months and 1 year); load, form and the breakthrough list follow the same range.
- **Build 42:** Today shows one bar for the day's target (done in green, then what's left as Low / High / Peak); each signature tile shows its change over the last 7 days and opens its trend on the Fitness tab when tapped (LTP opens the trends, 20 min opens estimated max power).
- **Build 41:** smaller, lighter freshness word (Fresh, Very tired…) so it no longer dominates the status card; LTP now comes before 20 min power in the signature.
- **Build 40:** a more compact Today screen on phones, so status and the fitness signature fit on the first screen without smaller text: the status card drops its header and moves "What's this?" to the corner, the signature is one row of five tiles (TP, HIE, PP, 20 min, LTP), and the reason for today's target moves into the recommended session card. Tablet and desktop layouts are unchanged.
- **Build 39:** the route map uses OpenStreetMap tiles again, which need no API key (CARTO's tiles asked for one); dark mode dims and inverts them.
- **Build 38:** clearer route map: sharper high-resolution CARTO tiles (light Voyager and a real dark style instead of an inverted map), bolder route with a casing, direction arrows, start and finish markers with a legend, a taller map and an Expand button.
- **Build 37:** route map on ride details, from Xert's GPS when it has it and otherwise from intervals.icu, drawn on OpenStreetMap tiles (dimmed in dark mode). The demo's outdoor rides show a sample loop.
- **Build 36:** estimated max power no longer goes above TP at 60 minutes (the HIE term is anchored to zero at 60 min, and longer durations ease below TP); weight shown to 0.1 kg as Xert stores it; Today in the calendar shows its forecast like other days; a "What do these numbers mean?" glossary (TL, RL, stars, L/H/P, signature); screen-reader text for the star rating and keyboard access to the interval chart; a visible status when a sync fails, partly fails or the sign-in expires; notes on what's stored on the device and on the daily-job token's scope and how to turn it off; demo data that follows real weekdays and includes a missed session, a cut-short ride, an over-target ride and an unplanned commute.
- Full history: the repo's commit log.

## Files

- `index.html`: the whole app
- `callback/index.html`: OAuth return page
- `sw.js`: offline support
- `manifest.webmanifest`, `icon.svg`, `icon-*.png`: home-screen install

Personal tool, not affiliated with Xert. API terms: https://www.xertonline.com/legal/api

## Daily automatic send to intervals.icu

A GitHub Action (`.github/workflows/send-to-icu.yml`) runs early every morning Melbourne time and sends the next 14 days of planned Xert workouts to intervals.icu, even when the app is closed. It uses the same logic as the app's **Send planned workouts** button (`xert-core.js`), and you can also run it by hand from the Actions tab. It is scheduled for 1:17 am (12:17 am in winter) because GitHub has been starting it 3 to 6 hours late. The app also sends plan changes itself when it syncs.

Setup (repo **Settings → Secrets and variables → Actions**):

| Name | Type | What |
|---|---|---|
| `XERT_REFRESH_TOKEN` | Secret | From the app: Settings → intervals.icu → Send automatically every morning → Get token for the daily job |
| `XERT_CLIENT_ID` | Variable or secret | Your `xa_` client ID, the same one the app signed in with (the token only works with it) |
| `ICU_API_KEY` | Secret | intervals.icu → Settings → Developer Settings → API key |
| `GH_PAT` | Secret | Fine-grained GitHub token for this repo with **Secrets: Read and write**. Xert rotates refresh tokens, so the job saves the new one each run |
| `ICU_ATHLETE_ID` | Variable (optional) | e.g. `i12345`; defaults to the key's own athlete |
| `ICU_DAYS` | Variable (optional) | Days ahead, default 14 |
| `ICU_START_TIME` | Variable (optional) | Start time when Xert has none, default `07:00` |

GitHub pauses scheduled workflows in repos with no activity for 60 days; re-enable it from the Actions tab if that happens.

## Android home screen widget data

A second GitHub Action (`.github/workflows/widget-data.yml`) runs every 30 minutes and writes a small summary of today to `today.json` on the `widget-data` branch: the workout of the day (name, length, XSS), today's XSS target, done and remaining (Low / High / Peak), training status (freshness, stars, level) and form, plus XFAI's reason for today's target. The Claude home screen widget "Xert Today" reads it from
`https://raw.githubusercontent.com/stealthcycle/xert-companion/widget-data/today.json`.

- It reuses the `XERT_REFRESH_TOKEN`, `XERT_CLIENT_ID` and `GH_PAT` secrets of the intervals.icu job. No token is ever written to the file.
- Both jobs share the `xert-token` concurrency group, because Xert rotates the refresh token on every use and two runs at once would invalidate each other's token.
- The repo is public, so this summary is publicly readable by anyone who has the address. It holds training numbers only, no name or account details.
- Run it by hand from the Actions tab to fill the widget right away.
