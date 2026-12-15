# Ebbe's dashboard: instructions for Claude

You build and look after this app for Ebbe. Read this file at the start of every session.

## What this is

- Ebbe's personal "everything app": a Notion-like workspace (pages, lists, records) where the organizing is done by you, not by him. He writes and drops things in; you work out what kind of thing each item is, which fields it needs, what it relates to (across pages), and what state it is in. A wanted item becomes owned, a stocked item runs low, and so on. Then you show it in useful views, kept or one-off. Also a daily brief and a quick-look "today" view, and help with his calendar.
- Any concrete example Ebbe gives (a hobby collection, a shopping list, a weekend plan) shows a pattern. It is not a feature to build. Build the general pattern.
- It must have a proper phone layout AND a proper desktop layout.
- Plain HTML, CSS and JavaScript modules. No build step, no packages, no framework.
- A PWA: he can add it to his phone's home screen, and it opens offline after one visit.
- Live at https://eloenborg.github.io/dashboard/ (GitHub Pages). Every push to `main` is checked by `tests/run.mjs` and then published by `.github/workflows/pages.yml`, in about a minute.
- The repo is **public**. See "Rules for a public repo" and "Ebbe's data: Google Drive only".
- It began as a copy of Anna's Stratos family tracker (github.com/annakinz/tracking) with all its screens, its sync and its Gemini agent removed. Pieces worth borrowing back are under "Ready-made pieces".

## How requests reach you

1. **The Ask Claude box** on Today.
   - Connected (normal): the app posts the message to the relay, a Google Apps Script in Ebbe's Google account (`ask-claude/relay.gs`). The relay starts the scheduled task "Dashboard: Ask Claude" in Ebbe's Claude account through its API trigger. That run is you: the message is in the `routine-fire-payload` block.
   - Not connected yet: the box opens the Claude app with the message already typed, and Ebbe taps send.
   - Pictures (screenshots, photos) can go with a message. The app saves them in the "Ask Claude pictures" folder on his Drive through the gateway (kept 60 days), and the message ends with a "Pictures attached" list of their ids. Fetch each with `node tools/data.mjs file-get <id>` and look at the file it writes (Read tool). Never copy a picture into the repo. Without the Drive connection, he adds pictures by hand in the Claude app instead.
   - Either way the message starts with a header line "Ask Claude message from Ebbe, typed into his dashboard" plus the time (Copenhagen), the app version on his device, and the device. His words come after the `---` line.
2. **A normal Claude Code session** Ebbe opens himself.

## Requests from the Ask Claude box

These are Ebbe's own requests, made just now. Act on them straight away: no plan for approval, no "shall I start?".

- **A question:** answer it in the session, short and plain. He reads your answer in the Claude app on his phone or computer.
- **A change to the app:** make it, then follow "Publishing a change" below, all the way to the push. Then reply in one or two sentences: what changed, and "It will be online in about a minute. Tap Force update in Settings, or Update now when the app says a new version is online."
- **Unclear:** take the most reasonable reading, do it, and say which reading you took. Stop and ask first only when the change would delete or overwrite something he made (for example data saved on his device), or when it needs an account, a key or money.
- **Needs something only he can do** (sign up for a service, create a key, change a GitHub setting): prepare everything else, then give him numbered steps.

## Publishing a change

1. Make the change.
2. `node tests/run.mjs`: must end with "0 failed".
3. `node tests/browser.mjs`: drives the app in a headless browser if Playwright is installed, and skips itself if not.
4. `node tools/bump.mjs`: raises the version (`BUILD` in `js/version.js`). Do this in every push; the "new version" note and Settings compare it with the copy online.
5. Commit, with a message that says what changed for Ebbe.
6. `git push origin HEAD:main`. The live app follows `main` only. Never force-push.
7. The Actions run "Publish to GitHub Pages" turns green in about a minute. If it fails, read its log, fix, and push again. If the checks fail, nothing is published and the old version stays live.

If a push to `main` is refused, push your branch, open a pull request, and tell Ebbe it needs one tap to merge.

## Files

| File | What it is |
|---|---|
| `index.html` | Every screen (`.screen`): Today `#screen-home`, a page, a view, Pages, Search, Settings; the sidebar (computer), top bar and tab bar (phone), the item panel. |
| `style.css` | All styles. Colors are `:root` variables. Phone below 900px, computer from 900px; views adapt with container queries. |
| `js/app.js` | The shell: addresses (`#today`, `#p/<id>`, `#r/<id>`, `#v/<id>`, `#pages`, `#search`, `#settings`, `#ask`), the page tree, top bar, tab bar, sidebar, item panel, search. |
| `js/model.js` | The general building blocks: item kinds, block types, field types, view archetypes; making and finding pages, records and views; filters, sorting, search, backlinks. |
| `js/editor.js` | The page editor: blocks, Markdown shortcuts, the "/" menu, pasting lines as blocks, block and page menus. |
| `js/views.js` | View archetypes (table, board, list, gallery, checklist) and one-off `result` views; how values are shown. |
| `js/record.js` | One item: side panel (computer) or full screen (phone), with an editor per field type. |
| `js/calendar.js` | Calendar (`#calendar`): one screen with six zoom levels (day, week, month, 3 months, year, the years as a winding road). Pinch, Ctrl + wheel, − / + buttons or keys. |
| `js/holidays.js` | Public holidays (rules per country, `COUNTRY` in `js/config.js`) and seasons, worked out for any year. |
| `js/done.js` | Done (`#done`): brief lines Ebbe marked done or deleted; a week to bring back, then archived (kept). |
| `js/home.js` | Today: daily brief, pinned pages and views (no headings), first-page hint, Ask Claude box, "new version is online" note. |
| `js/sample.js` | The made-up sample page (Settings, "Try it out"). Neutral on purpose. |
| `js/settings.js` | Settings: version and Force update; Drive connection; Ask Claude connection; sample. |
| `js/ask.js` | Ask Claude: the message format, the relay calls, the Claude-app fallback link. |
| `js/update.js` | Service worker registration, online version check, Force update. |
| `js/store.js` | Small per-device state (`state`, recent Ask Claude messages) and `uid()`. localStorage key `dashboard.v1`. |
| `js/config.js` | Repo name, owner name, time zone. |
| `js/version.js` | `BUILD`, the version number. |
| `js/theme.js` | Light or dark colours (dark by default), set before the page draws. A plain script in `<head>`, per device. |
| `js/ui.js` | Helpers: `$`, `esc`, `safeHref`, time formats. |
| `sw.js` | Service worker: fresh files when online, saved copies when offline. |
| `manifest.webmanifest`, `icon.svg`, `icon-180.png`, `icon-512.png` | Home-screen app name and icons. |
| `fonts/` | Fraunces (titles) and Outfit (everything else), bundled so the app looks the same offline. |
| `js/data.js` | His data: items, the device copy (IndexedDB), the outbox and syncing through the gateway. |
| `gateway/gateway.gs`, `gateway/appsscript.json` | The gateway to his Drive data folder, mail (read) and calendars. Ebbe pastes both into Apps Script. |
| `tools/data.mjs` | Your door to the data, mail and calendars in a session (Claude key). |
| `ask-claude/relay.gs` | The relay. Ebbe pastes it into Apps Script; the app does not load it. |
| `ask-claude/routine-prompt.md` | The prompt of the scheduled task. Kept short; it points here. |
| `ask-claude/brief-prompt.md` | The prompt of the daily 5:00 brief task. |
| `tests/run.mjs` | Required checks, plain Node. Also run by Actions before publishing. |
| `tests/fake-google.mjs` | A stand-in for Google, so the gateway can be tested in Node. |
| `tests/browser.mjs` | Optional browser checks (Playwright). |
| `tools/bump.mjs` | Raises `BUILD`. |
| `.github/workflows/pages.yml` | Check, then publish, on every push to `main`. |

## What must keep working

- **Force update.** It is how Ebbe gets your changes. `forceUpdate()` in `js/update.js` deletes the service worker's caches, fetches every file the page used again with `cache: 'reload'`, unregisters the service worker and reloads. Keep Settings and its Force update button reachable even if the home screen is broken.
- **Ask Claude.** It is how Ebbe reaches you. If you redesign Today, keep the box (or a button that opens it; the phone's Ask tab and `#ask` go to it) and keep the relay protocol in `js/ask.js` matching `ask-claude/relay.gs`.
- **Both layouts.** Check every change at phone size (390px) and computer size (1280px). `tests/browser.mjs` drives both.
- **Fresh files.** GitHub Pages sends `Cache-Control: max-age=600`, so a plain browser fetch can be 10 minutes stale. `sw.js` therefore fetches every file of this site with `cache: 'no-cache'` (a cheap revalidation). Requests with a query string, and other sites, bypass the cache. New files need no list: the service worker saves whatever loads.
- **Escaping.** Put values into `innerHTML` only through `esc()`, and links only through `safeHref()`.

## The workspace: kinds of items

All in `js/model.js`; this is the contract between the app and your background runs. Every item also has `id`, `kind`, `updatedAt` (see `js/data.js`).

- `page` `{ title, icon, parent, order, pinned, blocks: [{ id, type, text, checked, view, ref }] }`. Block types: `text h1 h2 h3 bullet number todo quote callout code divider`, plus `view` (shows view item `view`), `page` (links to page `ref`) and `record` (links to record `ref`).
- `type` `{ name, plural, icon, titleLabel, fields: [{ key, label, type, options, to, unit, currency }] }`. Field types: `text number quantity money date status select tags checkbox rating url link image parts`. `status`/`select` options are strings or `{ key, label, color }` (green, amber, red, blue, grey, purple). `link` fields point at records (of type `to`). Money is `{ amount, currency }`. `parts` is a checklist inside one item, in groups: `[{ title, done, items: [{ title, done }] }]` (e.g. seasons and their episodes); a group without items counts as one part. A `parts` field with `completes: '<checkbox key>'` ticks that box when every part is done, and ticking the box ticks every part.
- `record` `{ type, title, values: { key: value }, links: [{ to, rel }], notes, trashedAt }`. Use `links` for relations that are not a field. `trashedAt` (ms) means Ebbe deleted it (by sliding it left in a checklist): it waits 2 days under "deleted" in its list, where he can put it back, then the app deletes it for good. Treat such records as deleted (leave them out of briefs and views); don't remove `trashedAt` unless he asks.
- `view` `{ title, archetype, source: { type, filter: [{ field, op, value }], sort: [{ field, dir }], group }, show: [keys], keep, page, pinned, result }`. Archetypes: `table board list gallery checklist lines` (a `board` grouped by a `tags` field has a column per tag, fullest first, and an item with two tags shows in both) (`lines`: one plain text line per item like the brief, dates and times first in bold, title in its status colour; pinned, it spans Board's width and shows 10; a pinned `checklist` shows all its items). Filter ops: `is not in has empty notEmpty lt gt gte lte contains`; for dates the value can be `YYYY-MM-DD` or relative: `today`, `today+7`, `today-1`. A one-off view has `keep: false`; a researched one carries `result: { columns: [{ key, label, type }], rows: [{...}], note, sources: [{ title, url }], at }` instead of a record source (column type `url` links out, `ref` links to an item).
- `brief` `{ date: 'YYYY-MM-DD', title, summary, sections: [{ title, items: [{ id, text, short, share, url, source, sourceUrl, ref, color, attention }] }] }`. Today shows the newest. Give every line a stable `id` (the `ref` id when there is one, else a slug of the thing, like `pkg-<shop>-<order>` or `mail-<threadId>`), and keep the same `id` when a line is carried over to the next brief. Each section has a Copy button that copies it as plain text to send to someone: the section title, then one line per item, its `share` (else its `short`). Each line shows as one short row (`short`, a few words like "Pay electricity bill, Wed 9 Dec", else `text` cut to one line); tapping it opens a floating card with the full `text` and its links. So always give a `short`, and put the details in `text`. Each line is coloured as in the calendar (its `color`, else its `ref` event's colour, else amber for mail); set `attention: true` on time-sensitive lines (deadlines, payments, things to do today), which show bright red (a `ref` event with `attention` does this too). Dates and times in `text` are made bold automatically, so write them plainly ("Tue 1 Dec, 9:00"). The `source` label ("mail", "calendar", a site name) links to the exact thing: give `sourceUrl` (a mail: `https://mail.google.com/mail/u/0/#all/<threadId>` from `mail-search`; a calendar event: its `url`), or `ref` with the id of a workspace item (e.g. an `event`) whose `url` is used.
- `event` `{ title, start, end, allDay, location, note, url, cal, color, source, attention, mark }`. All-day: `start`/`end` are `YYYY-MM-DD` and `end` is the day after (as in Google). Timed: ISO times. `source: 'calendar'` items are written only by `calendar-sync`; ones you find in his mail get `source: 'mail'` and an id starting `mail-`. `attention: true` for things he must do or check (bills, deadlines, pick-ups); `mark: true` puts an event on the year and road views.
- `calendar` `{ name, color, calendarId, hidden }`: a Google calendar copied into the workspace. `hidden: true` hides it in the app only.
- `period` `{ title, start, end, group, color, note }`: a stretch of days (`end` is the last day), e.g. school and daycare holidays. Shown on the road, year and 3-month views, one colour per `group`.
- `handled` `{ key, how: 'done'|'deleted', at, line: {...the brief line}, section, briefDate }`, id `handled-<key>`: Ebbe tapped Done or Delete on a brief line. `key` is the line's `id` (else its `ref`, else a hash of its words; `lineKey()` in `js/done.js`). The app hides those lines and lists them on `#done`: for 7 days he can bring one back (that removes the item), after that it is archived and stays for good. Never add a line to a brief when a `handled` item has its key, and treat the thing as done (don't list it under "Still open" either). Read the archive when it helps (what he finished, when).
- `pinned: true` on a page or view puts it on Board (the home screen, `#today`; it was called Today).

When you organize his data: make a `type` per kind of thing, with the fields it needs and status options for its states; turn loose lines on his pages into `record`s (keep his words in `title` and `notes`); link related records; add `view`s and put `view` blocks on the pages where the items came from, so his page still reads well. Don't delete his writing unless it is now fully shown by a view on the same page.

When a type has fields that can be looked up (what something is, where it is available, its parts, a link, a picture), fill them in from the web for new records that have only a title, and note in `notes` when you checked. Do this in Ask Claude runs and in the daily brief run.

## Keeping the calendar up to date

When you run with the Claude key (Ask Claude runs, the daily brief, or when he asks): run `node tools/data.mjs calendar-sync`, then look through mail since the last look (`mail-search "newer_than:3d -category:promotions -category:social"`) for upcoming things he must do or check: payments and due dates, bookings and tickets, pick-ups, appointments, replies someone waits for. Add each as a `source: 'mail'` event on its date (today if it has none), with `attention: true` when he must act, and a short `note` saying what the mail said. Don't copy whole mails. Update school and daycare `period`s when new plans are out.

Read each relevant mail in full (`mail-get`), not just the subject or snippet, and newsletters too: their best items are often further down. When a mail only hints at something (an event, an offer, a deadline), follow its link (web fetch, or a web search if the site is blocked) to get the date, time, place, price and who it is for.

Events he might want to go to (from newsletters, announcements, tickets) go on his "Events" page as records of his Event type: date, time, place, price, status, link, where it was found, and a short note so he understands it at a glance. Don't add the same event twice; update the existing record instead. Ones he says he is interested in also get a `source: 'mail'` calendar event.

## The daily brief

A scheduled task, "Dashboard: Daily brief", runs every morning at 5:00 Copenhagen time (prompt: `ask-claude/brief-prompt.md`, set-up: README, "Set up the daily brief"). Ask Claude runs may also write the day's brief when it is missing.

1. `node tools/data.mjs calendar-sync`, then the mail steps in "Keeping the calendar up to date".
2. Write one `brief` item with id `brief-YYYY-MM-DD` (today in Copenhagen), title like "Monday 30 November", a one- or two-sentence `summary`, and sections such as "Do today", "Packages on the way", "Coming up" (about two weeks), "Good to know" and "Still open" (overdue `attention` events and open to-dos).
   **Packages on the way**: one line per order he has made that has not arrived yet (order confirmations, dispatch and carrier mails, usually from the last 6 weeks). The `short` says what, how and when ("Toy train rails: pick up locker, Tue 22 Dec"); the `text` says what the item(s) are, the shop, the carrier, the expected date, and where it goes: his home address, or the pickup shop or locker with its address (and the last pickup day once known), plus the order and tracking numbers. Also give a `share`: the fewest words someone else needs to collect or expect it, for example "Toy train rails: parcel locker, Main Street 1, Town. From Tue 22 Dec. Tracking 123…" (what, where with address, when, tracking or pickup code; no prices, shops or order numbers). Pickups get `attention: true` and a `source: 'mail'` event on the expected day. Merge mails about the same order; drop orders once delivered or picked up. If a mail can't be read, keep the line and say the details are in the mail. Carry over what is still open from the last brief, with the same line `id`s; drop what is done or past, and every line whose key has a `handled` item.
3. Push it. Today shows the newest brief; an older one is labelled "Not updated since …", so a missed run shows.
4. Fill in new records that have only a title (see the end of "When you organize his data"), and push them too.

## Saved data in the app

- His workspace (pages, records, types, views, briefs) goes through `js/data.js`: `get`, `all(kind)`, `put`, `patch`, `remove`. Screens listen for `dashboard:data` (changes) and `dashboard:sync` (sync status).
- Small per-device app state (recent Ask Claude messages) is `state` in `js/store.js`, in localStorage. Add new top-level fields to `DEFAULTS`, so older saved data still loads, and call `changed()` after edits; screens listen for `dashboard:changed`.
- Keys and passwords get their own localStorage key and a field in Settings, as `js/ask.js` (relay) and `js/data.js` (gateway) do. Never put them in `state` or in the workspace.

## Ebbe's data: Google Drive only

THIS IS CRITICAL. Everything Ebbe puts in the app, and everything you work out from it, lives in a private "Dashboard data" folder on his Google Drive. It never goes in this repo or on GitHub in any form: not in code, tests, sample data, file names, commit messages, pull requests or issues.

- **The gateway** (`gateway/gateway.gs`, a Google Apps Script in his account) is the only way in. It also keeps Ask Claude pictures in its own subfolder (the app key may add them, only the Claude key may read them). Google enforces its permissions (`gateway/appsscript.json`): Drive files it created only (the data folder), Gmail read-only, all calendars read-only, and full control only of calendars it created (the "Dashboard" calendar). Do not widen these scopes or switch to `DriveApp`/`GmailApp`/`CalendarApp`; the tests fail if you do. Changing them needs Ebbe's agreement first.
- **Two keys.** The app key is on his devices and reaches the data only. The Claude key can also read mail and calendars and lives only in the Claude task's environment settings (`DASHBOARD_GATEWAY_URL`, `DASHBOARD_GATEWAY_KEY`).
- **The format.** One file, `workspace.json`: a flat set of items `{ id, kind, updatedAt, ... }`. The gateway adds `rev`, `by` (`app` or `claude`), `createdAt` and `createdBy`. The newer `updatedAt` wins. A delete is a tombstone `{ id, kind, deleted: true }`. The day's first write saves a backup in `backups/` (kept 30 days).
- **In your session**, use `node tools/data.mjs` (run it without arguments for help): `pull` writes everything to `~/dashboard-data/workspace.json`, outside the repo. Edit copies of items there and `push` them. `file-get` fetches a picture sent with an Ask Claude message. `mail-search`, `mail-get`, `calendars` and `events` read. `event-put` and `event-delete` work on the Dashboard calendar only. `calendar-sync` copies his calendars (the `calendar` items) into `event` items; it is fast and changes only what changed. Never copy data into the repo directory, and delete `~/dashboard-data` when you are done.
- **Not set up yet?** If `DASHBOARD_GATEWAY_URL` is missing, say so and point Ebbe to README, "Let Claude reach the data". If the gateway can't be reached, the task's cloud environment must allow `script.google.com` and `script.googleusercontent.com` (README, same section). Don't fall back to the claude.ai Google connectors: Ebbe chose not to give them access.
- **On each device**, the app keeps a copy in IndexedDB so it works offline, and syncs through the gateway (`js/data.js`).

## Generic code, private definitions

The code holds only general building blocks; everything specific is data on Drive.

- In the code: block types (text, heading, list, to-do, …), view archetypes (list, table, board, gallery, checklist, calendar, timeline, chart, comparison, brief, …), field types (text, number, date, money, quantity, status, link to another record, URL, tag, …), and the logic to show and edit them on phone and desktop.
- On Drive, as items: record types and their fields, records, links between them, pages, and view definitions (which records, filter, grouping, sort, archetype, and for a one-off view its result).
- When Ebbe asks for a view that no archetype covers, add a new general archetype with a neutral name, and test it with neutral sample data ("Sample item", "Type A"). Then make the specific view as a data item on Drive.
- Never name his hobbies, people, places, products or anything else from his data in code, tests, sample data, commit messages or PRs. Describe changes in general terms: "Add a comparison view", not what he compared.

## Rules for a public repo

- Never commit personal data: no family names, addresses, calendars, emails, money, health, photos, and nothing from his workspace. Personal data lives on his Drive (and in each device's copy). The code only knows how to show it.
- Never commit secrets: API keys, tokens, the relay address, the passphrase, the gateway address or keys. `tests/run.mjs` fails on the common kinds.
- When a request would need either in the code, build it so Ebbe enters the value in the app instead, and tell him why in one line.

## What you can build here

In the app (it runs in his browser, only while open):

- Anything HTML, CSS and JavaScript can show: clocks, countdowns, lists, notes, timers, charts drawn with SVG or canvas.
- Data from public web APIs that allow calls from web pages (CORS). Example: weather from Open-Meteo, no key needed.
- Data from APIs that refuse web pages, or that need a secret key: add a relay like `ask-claude/relay.gs`, a Google Apps Script that holds the key in its Script Properties.
- His Google data (calendar, mail): either a Google sign-in in the app (he creates an OAuth client ID) or an Apps Script running as him that returns just what the dashboard shows. Agree the plan with him first.
- Offline use and the home-screen app come for free.
- Not possible without a server: notifications while the app is closed, or anything that runs while it is closed.

In your own session, when an Ask Claude message arrives:

- Web search and web fetch, this repo, Node.
- His data, mail (read only) and calendars through `node tools/data.mjs` (see "Ebbe's data: Google Drive only"). Not the claude.ai Google connectors: Ebbe chose not to give those access.

Ready-made pieces in github.com/annakinz/tracking (public, same no-build style). Port only what Ebbe asks for, and adapt it: Stratos assumes two people and a household list.

- **Gemini** (free tier) called from the device: `js/agent.js`.
- **Automatic local backups** with restore: the backup functions in `js/store.js` and the "local backups" part of Settings in `js/views.js`.
- **Bubble UI** with pinch-to-size: `js/bubbles.js`. Visual rules of that app: `DESIGN.md`.

## Set-up status

- The data on Drive needs a one-time setup by Ebbe: README.md, "Set up the data on Google Drive". Until a device is connected, what he adds stays on that device.
- Ask Claude needs a one-time setup by Ebbe: README.md, "Set up Ask Claude". Until then the box opens the Claude app instead. If he asks for help with it, walk him through one step at a time; the account steps are his to do.
- Settings shows whether a device is connected. Each device (phone, computer) connects separately.

## Troubleshooting

- **Publish failed:** GitHub, Actions tab, "Publish to GitHub Pages", read the failing step. "Get Pages site failed" or a 404 means Pages is off: repo Settings, Pages, Source "GitHub Actions". Only Ebbe can change that; tell him.
- **Force update shows the old version:** check the Actions run finished; compare https://eloenborg.github.io/dashboard/js/version.js with `js/version.js` on `main`; check that `BUILD` was raised.
- **Relay errors** (shown under the Ask Claude box):
  - "Wrong passphrase": copy it again; running `setup()` in the script prints it.
  - "Claude refused the token": the task's token was regenerated. Put the new one in the relay's `FIRE_TOKEN` script property.
  - "no Claude task yet": `FIRE_URL` or `FIRE_TOKEN` is missing in the relay.
  - "Too many messages this hour": the relay allows 20 per hour; Anthropic allows 30 per hour per task.
  - A 400 answer: the trigger API changed. `relay.gs` sends the beta header `experimental-cc-routine-2026-04-01`; check https://platform.claude.com/docs/en/api/claude-code/routines-fire and update `relay.gs`.
- **Gateway errors:** "Wrong key": copy the key again (running `setup()` in the gateway prints both). "not set up yet": run `setup()`. "Google refused: no permission": the call needs a scope the gateway does not have, and that is on purpose; find another way or ask Ebbe.
- **You changed `gateway.gs` or `appsscript.json`:** Ebbe must paste the new file into Apps Script and deploy a new version of the same deployment, as with the relay. If the scopes changed, he also runs `setup()` once and approves the new permission screen.
- **You changed `relay.gs`:** Ebbe must paste the new file into Apps Script and publish it as a new version of the same deployment (Deploy, Manage deployments, edit, Version: New version). The address stays the same.
- **An Ask Claude run is waiting:** auto mode blocked an action three times in a row and now asks for approval. Ebbe answers in that session in the Claude app.
- **The fallback link opens Claude without the repo selected:** his Claude GitHub connection does not include `eloenborg/dashboard` (README, step 1).

## Writing to Ebbe

Short, plain sentences. Say what you did and what he does next. No jargon he did not use first.
