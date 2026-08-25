# VoltaCheck

Community map showing the live status of Portugal's deposit-return machines
(the SDR system, branded "Volta" by SDR Portugal — **we are unaffiliated**, and
nothing in the UI should imply otherwise). Users see which machines are working,
full, or broken, and report status themselves.

Live at https://isabelhdias.github.io/voltacheck/

## Current work

Read `docs/seed-data-plan.md` first. It carries the active roadmap, what's
blocked and why, and what still needs Isabel.

Roadmap, in priority order:

1. ~~Real seed data~~ — done. 2,444 machines imported from OpenStreetMap
   (ODbL), covering the mainland, Madeira and the Azores.
2. ~~Rate limiting on reports~~ — done. Writes go through
   `public.report_machine()`, a Postgres function that rate-limits by device
   and IP and checks proximity to the machine; see
   `docs/rate-limiting-plan.md`.
3. ~~Search by town~~ — done. A box in the topbar matches concelhos as you
   type, ignoring accents, and frames a town's machines on the map.
4. ~~Filter by supermarket~~ — done. Chips under the search box narrow the
   map to one chain. `chain` is a real column, set once at import time by
   `tools/import_osm.py`, not guessed client-side — this app is meant to be
   the base for iOS/Android clients later, and those want to query it
   server-side.
5. ~~Distance from the user, and filter by status~~ — done. The locate
   button records a fix (`store.userPos`) that the sheet shows a distance
   from and the pin cap prefers when trimming the list; status and chain
   filters compose by AND.
6. ~~Moderated machine submissions~~ — done. Anonymous insert into
   `machines` is revoked outright; the "adicionar" form now calls
   `public.submit_machine()`, which writes to `machine_submissions` — a
   table anon can neither read nor write. Isabel approves rows in the
   Supabase Table Editor and a trigger copies them into `machines`.
   Submitting needs no proximity (people map from home); *reporting* a
   machine's state still does, now within 5 km — and a report with no
   position at all is refused, where it used to be waved through. Approving
   is a checkbox in the review-queue issue, not a trip to the Table Editor.
   See `docs/supabase-setup.md`.
7. ~~Set the machine's details instead of inferring them~~ — done. The form
   now asks for the concelho (prefilled from a machine within 2 km, and
   left blank when there is none) and an optional address, and
   `submit_machine()` stores what was typed. It used to derive the concelho
   from the nearest machine at any distance, which filed the first real
   submission 18.8 km away under the wrong one.
8. ~~Group the pins when zoomed out~~ — done. Below zoom 15 the map draws one
   counted bubble per patch of screen holding three machines or more, which
   also retired the quiet lie in the `MAX_PINS` cap: the country view used to
   show 400 machines while the count line said 2.444. The threshold started
   at 13 so the opening view stayed all pins, and moved to 15 because that
   view was still a wall of overlapping pins in central Lisbon. Fewer than
   `CLUSTER_MIN` machines in a cell stay pins at any zoom — two pins side by
   side are not a crowd, and they still say what state each machine is in.
   The grouping itself is `clusterize()` in `app/domain.js`, so a native port
   gets it too.

9. ~~Admin dashboard and observability~~ — done. A private `/admin/` panel,
   in English, showing what the map's coverage actually looks like, what
   people do, and what is failing. Telemetry is stored in two tiers so it
   fits Supabase's free tier: aggregates upserted in place and kept forever,
   individual records only for errors, slow spans and a 2% sample, pruned
   after 14 days. The gate is `public.is_admin()` in Postgres — uid on an
   allowlist, `aal2` in the token, email still matching — never the page,
   which is public like the rest of the site. Read
   `docs/observability-plan.md` before touching any of it: it carries the
   design, the arithmetic behind the storage, and the login policy.

10. ~~Adding a machine is two steps~~ — done. Placing the spot and describing
    it are separate screens: step 1 is the map with the aiming circle and a
    two-line bar, step 2 is the form with the chosen spot marked on the map
    above it. As one screen they fought over the same phone — once the form
    grew the concelho and address fields it was tall enough to cover the
    circle people were told to drag the machine into, and the coordinate it
    saved was `map.getCenter()`, a spot nobody was ever shown. `picked` is
    now read once, when the person commits to it. **The circle is only ever
    drawn in step 1**: it is fixed to the screen, so with the map still
    pannable behind step 2's form it would slide off the machine it was
    pointing at while still looking authoritative. Step 2 marks the spot
    with a Leaflet marker instead, which is anchored to the coordinate.

The app is live and shared — the Supabase project exists, so local mode is
now the fallback path, not the default.

## Hard constraints

- **No build step for the app.** Isabel works entirely from a phone and
  cannot run a local dev server, so anything requiring a local toolchain to
  see the result is a non-starter. What ships is plain files served by GitHub
  Pages from `main` — ES modules load natively in the browser, nothing is
  compiled or bundled. Test tooling in `package.json` is dev-only and never
  reaches a user.
- **Keep files small enough to read on a phone.** This replaced the original
  "single static index.html" rule for the reason that rule existed: a 243 KB
  file is unopenable in GitHub's mobile web view. Prefer several short
  modules over one long file.
- **Ask before adding any dependency or build tooling.** Leaflet and
  supabase-js load from CDN; that's the whole stack.
- **The local-mode fallback must keep working.** The CONFIG block at the top of
  the script holds `SUPABASE_URL` / `SUPABASE_ANON_KEY`. Filled, the app runs
  shared and shows an "em direto" badge; empty, it falls back to localStorage
  with seed data. Never break the empty case.
- **Three taps may ask for location, and only those three:** the locate
  button, picking a distance in the filter sheet, and filing a report.
  Never on load, never on opening a sheet. "Todas" does not ask, because it
  needs no position. Reporting has always asked — `pushReport()` calls
  `getFix()` — and it now *needs* the answer: a report with no coordinates
  is refused (`nopos`) rather than accepted. This rule used to say "two",
  which undercounted. See `docs/redesign.md`.
- **The app's UI copy is Portuguese** (pt-PT). Match the existing register —
  plain and direct, not formal. **The admin panel under `admin/` is English**,
  including its number formatting (`2,444`, `14.1%`): the map is for people
  standing in a supermarket in Portugal, the dashboard is for whoever
  maintains it. Where the two meet — the outcome strings `report_machine()`
  returns — each side translates for its own audience and the database keeps
  the terse originals.
- **Don't restyle.** Design tokens are CSS vars at the top of `index.html`:
  `--ink #14202E`, `--paper #F4F2EC`, `--azulejo #1F4FD8`, and status colours
  `--ok #12A05F`, `--full #E39B22`, `--down #DE4A3F`, `--stale #98A0AE`.
  Type is Archivo, loaded as a variable font because the wordmark needs the
  `wdth` axis. These come from `design/VoltaCheck.dc.html`; match what's
  there. Aged reports add `--ok-faded`/`--ok-deep` and the two matching
  pairs — the washed-out fill, and the dark tone of the same hue that keeps
  the glyph readable on it. `COLOR`, `FADED` and `FADED_INK` in
  `app/config.js` duplicate these for JS-painted elements — change both
  together, and `test/unit/tokens.test.js` fails if you don't.

## Key mechanic

A report decays after 18h, so the map can't silently go stale. It doesn't go
grey: the pin keeps its colour and turns **hollow** — pale fill, coloured
ring, the hue's dark tone for the glyph — because dropping to grey threw away
the one thing the app knew about the machine. Grey now means only "nobody has
ever reported this". The sheet always shows when the last report was filed
("Último report: 20/08, 08:06"), and adds "sem dados recentes" beside it once
that report has aged out. When a machine's last report is over 3h old, the
sheet prompt changes from "Estiveste lá agora?" to "Ainda está assim?" to
invite reconfirmation. `STALE_AFTER` and `RECONFIRM_AFTER` live in
`app/config.js`.

The split that keeps this honest: `statusOf()` still collapses an aged report
to `"stale"`, so the filters and the counts are unchanged — "Cheias" means
machines someone *confirmed* were full, not ones that were full yesterday.
Only `paintOf()` keeps the hue, and it marks what it returns `faded`.

This decay is the point of the product. Don't add anything that makes a stale
report look fresh — a faded pin must never be mistakable for a solid one.
The zoomed-out cluster bubbles obey the same rule from the other side: they
are `--ink` and a number, never a status colour, because a group holds
machines in every state at once and colouring it would claim a status nobody
reported.

## Files

- `README.md` — the front door: what the app is, screenshots, the decay
  mechanic, how to run it, and an index of everything below.
- `index.html` — markup and styles, plus a single
  `<script type="module" src="app/main.js">` that loads the app. No inline
  app logic lives here any more.
- `app/config.js` — `SUPABASE_URL` / `SUPABASE_ANON_KEY` and the other
  tunables (`STALE_AFTER`, `RECONFIRM_AFTER`, `LOOKBACK_H`, `MAX_PINS`,
  `CLUSTER_BELOW_ZOOM`/`CLUSTER_CELL_PX`/`CLUSTER_MIN` for the zoomed-out
  grouping, colours
  including the `FADED`/`FADED_INK` pair for aged reports, labels, and the
  telemetry knobs `RELEASE`/`TELEMETRY_FLUSH_MS`/`TRACE_SAMPLE`/`SLOW_SPAN_MS`).
  Isabel pastes her Supabase values in here, not in `index.html`.
- `app/domain.js` — pure status/search logic (decay, how a decayed machine is
  painted, reconfirm threshold, town search, chain filtering, distance,
  status filtering, concelho suggestion, and `clusterize()`, the screen-pixel
  grid the zoomed-out map groups machines into). No
  `document`/`window`/`localStorage`/`navigator`/`fetch` — this is the spec
  an iOS/Android port would mirror, and what `node --test` unit-tests
  directly.
- `app/store.js` — the `machines`/`selected`/`activeChain`/`activeStatuses`/
  `userPos` state and localStorage persistence (`localSeed`, `localLoad`,
  `localSave`, `deviceId`). `activeStatuses` and `userPos` are never
  persisted — filters are ephemeral, and a fix only exists once locate is
  tapped.
- `app/api.js` — Supabase reads and writes (`connect`, `pull`, `pushReport`,
  `pushMachine`, `getFix`), and the PostgREST paging.
- `app/map.js` — Leaflet init, pins, viewport culling (preferring the
  machines nearest `store.userPos` when trimming the list), and the counted
  bubbles it draws below `CLUSTER_BELOW_ZOOM` instead of pins — each one kept
  inside its own grid cell so two can never overlap. It also owns the
  add-machine picker: `layoutPicker()` puts the aiming circle in the strip of
  map still visible between the topbar and the form's panel, and
  `pickPoint()` reads the coordinate off that same pixel. Once step 2 takes
  over, `showPicked()`/`framePicked()` swap that screen-fixed circle for a
  Leaflet marker on the chosen coordinate and slide the map so the form
  cannot cover it — a circle glued to the screen would drift off the
  supermarket as soon as the map moved. The circle and the point it promises
  must never drift apart, which is exactly what happened when one was
  `top:50%` in CSS and the other `map.getCenter()` in `main.js`.
- `app/ui.js` — the bottom sheet (including the distance line), town search,
  the filter sheet (status checklist, chain chips, distance segmented
  control), the topbar filter bar and its per-filter chips, the count line,
  empty-state reset, toast.
- `admin/` — the private dashboard, served at `/admin/`. `index.html`
  (markup + styles), `auth.js` (password then TOTP), `data.js` (the five
  read RPCs and the reshaping the charts want), `charts.js` (inline SVG —
  no chart library), `screens.js` (the four screens), `main.js` (wiring).
  **English, unlike the app.** It reads `../app/config.js`, so blanking the
  Supabase values takes the panel offline with the app — which is what makes
  a PR preview of it harmless.
- `app/telemetry.js` — spans, counters, histograms and logs for the admin
  dashboard, in OpenTelemetry's data model without its SDK (which needs a
  bundler and would cost 150 KB on a phone). Off unless the app is live —
  local mode and PR previews send nothing — never throws into the app, and
  sends nothing anyone typed: no cookies, no coordinates, no free text. The
  one module everything may call and nothing may depend on.
- `app/main.js` — wires the modules together and boots the app, and calls
  `telemetry.start()` once live-or-local has been decided. Also runs the
  two-step add flow (`openStep1`/`closeAdd`, the `pick-next`/`add-back`
  handlers) and owns `picked`, the coordinate step 1 settled on. `picked` is
  read once, when the person commits to it, and submitted verbatim — never
  re-read at save time, because by then the map may have been panned to see
  past the keyboard.
- `seed/machines.js` — the generated `SEED` array (2,444 rows), imported by
  `app/store.js`. Don't edit it by hand: run `python3 tools/import_osm.py`.
- `schema.sql` — Postgres schema for Supabase (machines, reports,
  machine_submissions, and the `private` telemetry tables) and its RLS
  policies. Anon reads machines and reports and can call three functions —
  `report_machine()`, `submit_machine()` and `ingest_telemetry()` — and has
  no direct write anywhere. Applied by the Migrate workflow, not by hand;
  safe to re-run. Note the "Known gap" comment at the bottom.
- `tools/import_osm.py` — the machine importer. Python 3 stdlib, no install.
  Run it to refresh the data; it rewrites `seed/`, including `seed/machines.js`
  directly.
- `seed/machines.csv`, `seed/machines.sql` — generated. Load either one into
  Supabase.
- `docs/seed-data-plan.md` — where the data comes from and how to refresh it.
- `docs/rate-limiting-plan.md` — how report writes are guarded, and what that
  does and doesn't stop.
- `docs/observability-plan.md` — the admin dashboard: what it shows, how the
  telemetry is stored so it fits the free tier (the arithmetic is in there),
  where the OpenTelemetry data model is kept and where the wire format
  deliberately isn't, and the login policy. Read before touching anything
  under `private.telemetry_*`.
- `docs/supabase-setup.md` — the step-by-step for creating the project and
  going from local mode to shared. Written for an iPad; no CLI.
- `docs/branch-protection.md` — why nothing pushes to `main` and the exact
  ruleset that enforces it. A GitHub setting, not code: agents can't apply
  it, so it's one of the few things only Isabel can do.
- `design/VoltaCheck.dc.html` — the redesign handoff from Claude Design,
  committed because the share link needs a login agents here cannot hold.
  A prototype: read it for values, not structure.
- `docs/map-style.md` — why the basemap is still plain OSM, the measurements
  that killed a CSS tint (OSM's land was already on-target; its
  colourfulness is the actual difference), and what swapping to a flat
  basemap would take. Read before trying to restyle the map.
- `docs/redesign.md` — what shipped from that file, where the build
  deliberately differs, and why distance filtering widened the geolocation
  rule.
- `docs/domain-contract.md` — what `app/domain.js` guarantees and how an
  iOS/Android port should consume `test/vectors/*.json`.
- `docs/architecture.md` — the module layout, why `domain.js` takes `now` as
  a parameter, and what each of the four test layers is for. Start here.
- `docs/diagrams.md` — the same system drawn: Mermaid diagrams of the whole
  stack, the module graph, the boot sequence, the decay clock, and the paths
  a report and a submission each take. Renders inline on GitHub, phone
  included.
- `docs/images/admin-*.jpg` — the three panel screenshots in
  `docs/observability-plan.md`, generated by the same script with demo
  numbers (the real ones are the live site's, and this repo is public).
- `docs/images/*.jpg` — the README screenshots, including `add.jpg` and
  `add-details.jpg`, the two steps of the add flow, and `clusters.jpg`,
  the country view the map draws as counted bubbles. Generated by
  `node tools/screenshots.mjs`, which drives the real `index.html` in
  Chromium in **local mode** (supabase-js stubbed exactly as the e2e suite
  does it, so it can never reach the live database) with demo reports seeded
  into localStorage. Don't hand-crop replacements: re-run the script.
- `test/integration/admin.test.js` — mints real signed JWTs against the same
  containers and walks every way past `public.is_admin()` that must not
  work: no token, a stranger's session, the right uid at `aal1`, the right
  uid with a changed email, a token signed with the wrong secret. This is
  where the dashboard's security is actually tested; the Playwright spec
  only covers what the panel *shows*.
- `test/vectors/*.json` — the language-agnostic contract `domain.js` is
  tested against; also the contract future native ports assert against.
  `telemetry-envelope.json` is a different kind of vector: a real payload
  captured from the browser, which the integration suite feeds to the real
  `ingest_telemetry()`. Re-capture it, never hand-edit it.
- `test/unit/domain.test.js` — loads the vectors and runs them through
  `domain.js` with `node --test`. No I/O, ~100ms.
- `test/integration/` — `api.test.js` runs `app/api.js`'s paging and
  `report_machine()` against real Postgres + PostgREST containers that
  `docker-env.js` builds and tears down itself; `telemetry.test.js` runs
  `ingest_telemetry()` against the same pair, mostly testing what it
  refuses. Needs Docker. Both files drive one set of fixed-name containers,
  so `npm run test:integration` passes `--test-concurrency=1` — without it
  node runs the files in parallel and each tears down the other's
  database.
- `test/e2e/` — Playwright specs driving the real `index.html` in Chromium.
  Runs in local mode; `fixtures.js` stubs `supabase-js` so it can never
  reach the production database. The one exception is `telemetry.spec.js`,
  which swaps in a fake in-memory client so the app goes *live* and its
  telemetry switches on — every request to supabase.co is intercepted, and
  the spec fails if one addresses anything but the ingest endpoint.
- `.github/workflows/ci.yml` — runs unit, integration, and e2e tests on every
  push to `main`. The only feedback loop Isabel has, since she can't run
  anything locally — read as pass/fail on her phone.
- `.github/workflows/pages.yml` — publishes the site and a preview of
  every open PR at `/preview/pr-N/`. Previews run in **local mode**: the
  workflow blanks `SUPABASE_URL`/`SUPABASE_ANON_KEY` in its copy, then
  refuses to publish if the live URL or key appears anywhere in the
  preview at all — an unreviewed branch must never be able to write to
  the real database. The whole site is rebuilt each run, so previews are
  always exactly the open PRs and a closed one disappears by itself. A
  failed preview is a warning, never a blocked deploy: previewing a change
  must not be able to stop the live site shipping. Serves only
  `seed/machines.js`, not the CSV/SQL beside it — those are Supabase import
  inputs, 486 KB, and nothing in the browser reads them. It also stamps the
  short commit sha into `RELEASE` in its *copy* of `app/config.js`, so the
  dashboard can tell "this error started on Tuesday" from "this error has
  always been there"; the repo's copy stays `"dev"`.

  **Pages source must be "GitHub Actions".** While it is set to "deploy
  from a branch", GitHub also runs its own `pages-build-deployment` on
  every push, which publishes main's files alone and overwrites the
  previews seconds later — both deployments report success and the preview
  URL 404s a minute after it worked.
- `.github/workflows/migrate.yml` — applies `schema.sql` and
  `seed/machines.sql` to the live database in one transaction, manual
  trigger only. Runs the integration suite first and verifies row counts
  and the guard salt afterwards, so the partial-migration incident can't
  recur. Needs the `SUPABASE_DB_URL` secret (Session pooler string).
- `.github/workflows/review-queue.yml` — a few times a day, opens or
  updates one labelled GitHub issue listing pending `machine_submissions`,
  and closes it when the queue empties. Silent when there's nothing
  waiting. Rendering lives in `tools/review_queue.sh` because the apply
  workflow needs it too. It also calls
  `private.telemetry_rollup_daily()` — the dashboard's daily snapshot rides
  along here rather than on pg_cron, because this workflow already holds
  `SUPABASE_DB_URL` and enabling an extension is one more thing to do by
  hand on a phone.
- `.github/workflows/review-apply.yml` — turns a ticked checkbox in that
  issue into an approval or rejection, then redraws the issue. The one
  workflow reachable from a public event, so read its header comment
  before changing it: it is gated on `github.actor` being the repo owner,
  and the issue body is treated as untrusted input. This is how Isabel finds out something needs approving — and the
  one piece of the system that can fail silently, since GitHub disables
  scheduled workflows after 60 days without a commit. See "The one way this
  alerting can go quiet" in `docs/supabase-setup.md`.
- `package.json` / `package-lock.json` — test tooling only, never served.
  The app itself still has no build step.

## Keeping the docs true

`README.md`, `docs/architecture.md` and `docs/diagrams.md` describe the code
rather than plan it, so a change to the code can quietly make them wrong. A
wrong diagram is worse than no diagram — someone acts on it. **Update the
docs in the same commit as the change that outdates them**, never as a
follow-up nobody gets to.

| If you change | Also update |
|---|---|
| what a module in `app/` does, or add/remove one | the module table in `docs/architecture.md`, diagram 2 in `docs/diagrams.md`, the `app/` row in the README's "Where things are", and the Files list above |
| `STALE_AFTER` / `RECONFIRM_AFTER`, or anything about the decay | the decay clock (diagram 4), the README's decay table, "Key mechanic" above, `docs/domain-contract.md`, and the vectors |
| `domain.js`'s exported surface | `docs/domain-contract.md`, `docs/architecture.md`, `test/vectors/*.json` |
| the boot path, or how live vs. local mode is decided | diagram 3, and "How it's built" in the README |
| the guards in `report_machine()` or `submit_machine()` — limits, radius, return strings | diagram 5 or 6, `docs/rate-limiting-plan.md`, and "How it's built" in the README |
| the telemetry tables, the metric registry, `ingest_telemetry()` or the retention windows | diagram 8, `docs/observability-plan.md` (including the free-tier arithmetic), and `test/integration/telemetry.test.js` |
| `public.is_admin()`, `private.admins`, or any `admin_*` read function | diagram 9, the login section of `docs/observability-plan.md`, and `test/integration/admin.test.js` |
| anything visible in the admin panel | re-run `node tools/screenshots.mjs` and commit the `docs/images/admin-*.jpg` it writes |
| the moderation flow or the review-queue workflows | diagram 6 and `docs/supabase-setup.md` |
| what CI, Pages or Migrate do | diagram 7, the test table in `docs/architecture.md`, and "Tests" in the README |
| anything visible in the app's map, topbar, sheet, filters, search or add form — pins and cluster bubbles included | re-run `node tools/screenshots.mjs` and commit what it writes to `docs/images/` |
| a top-level file or directory | the Files list above and the README's "Where things are" |

Three rules that go with that:

- **Never hand-edit `docs/images/`.** Those are generated. Re-run the script
  so the screenshots stay the real app rather than a picture of an older one.
- **Diagrams must parse.** Mermaid renders on GitHub, so a syntax error is a
  broken grey block on Isabel's phone, not a build failure anyone catches.
  Check every block you touched before pushing — paste it into
  <https://mermaid.live>, or parse it headlessly with the mermaid UMD build.
- **Deleting a diagram beats shipping a wrong one.** If a change makes one
  untrue and redrawing it properly is out of scope for that commit, remove
  it and say so, rather than leaving a picture that lies.

## Working style

**This project is worked fully through agents. Isabel does not edit code and
is on a phone.** Plan the work, dispatch agents to implement it, and verify
their output yourself before reporting it as done — do not hand her a diff to
check. Treat CI as the thing that proves a change is good, because she cannot
run anything locally.

- Small, single-purpose commits with clear messages. **`main` is protected —
  nothing pushes to it directly.** Work on a branch and open a PR; Isabel
  merges it from her phone. Every open PR gets CI and its own preview at
  `/preview/pr-N/`, so hand her both links, not a diff. See
  `docs/branch-protection.md`.
- Say plainly when a step needs something only Isabel can do — creating the
  Supabase project, pasting keys, widening the session network policy. Keep
  that list as short as possible; every manual step is one she has to do by
  hand on a phone, and it is where mistakes have actually happened (a schema
  migration ran without its data reload and shipped an empty column).
- On external data sources: flag terms-of-use problems rather than working
  around them.
- A change that outdates a doc or a diagram isn't done until that doc is
  updated in the same commit — see "Keeping the docs true" above.

## Secrets

The repo is public and deploys from `main`. The anon key is designed to be
public and belongs in `app/config.js`; the **service key never goes in the
repo** — importers read it from the environment.
