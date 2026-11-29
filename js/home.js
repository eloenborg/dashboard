// Today: the quick look. A greeting, the latest daily brief, pinned pages
// and views (in #dashboard), and a first-page hint when there are none.
// Ask Claude (#ask, its own screen): the box and the recent messages.
//
// The brief is an item of kind "brief" that Claude's morning run writes:
//   { date: 'YYYY-MM-DD', title, sections: [{ title, items: [{ text, url, source, sourceUrl, ref, color, attention }] }] }
// A line is coloured as in the calendar (its own colour, else its ref event's,
// else amber for mail); attention (its own or the event's) makes it bright red.
// Dates and times in the text are bold and keep the plain text colour.

import { state } from './store.js';
import * as data from './data.js';
import { renderView } from './views.js';
import { titleOf } from './model.js';
import { eventColor, isColor, buildIndex } from './calendar.js';
import { BUILD } from './version.js';
import { ask, isConnected, preparePicture, MAX_PICTURES } from './ask.js';
import { onlineBuild, forceUpdate } from './update.js';
import { $, esc, clock, dayAndClock, safeHref, icon } from './ui.js';

const SHOW = 8;                  // past messages listed under the box
const WATCH_MS = 15 * 60e3;      // after sending, look for a new version this long
const WATCH_EVERY = 20e3;

let pictures = [];               // ready to send with the next message
let preparing = 0;
let watchUntil = 0;
let watchTimer = null;

export function initHome() {
  const box = $('#askText');
  $('#askSend').addEventListener('click', send);
  // Ctrl/Cmd + Enter sends from a keyboard
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); }
  });
  $('#updateNow').addEventListener('click', () => {
    $('#updateNow').textContent = 'Updating…';
    forceUpdate();
  });
  // pictures: the Picture button, pasting a screenshot, or dropping a file
  $('#askAddPic').addEventListener('click', () => $('#askFile').click());
  $('#askFile').addEventListener('change', (e) => {
    addPictures([...e.target.files]);
    e.target.value = '';
  });
  box.addEventListener('paste', (e) => {
    const files = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); addPictures(files); }
  });
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', (e) => {
    box.classList.remove('drop');
    const files = [...((e.dataTransfer && e.dataTransfer.files) || [])].filter((f) => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); addPictures(files); }
  });
  $('#askPics').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-unpic]');
    if (!btn) return;
    pictures.splice(Number(btn.dataset.unpic), 1);
    renderPictures();
  });
  $('#askHistory').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-refill]');
    if (!btn) return;
    const item = state.asks.find((a) => a.id === btn.dataset.refill);
    if (item) { box.value = item.text; box.focus(); }
  });
  document.addEventListener('dashboard:changed', renderHistory);
  document.addEventListener('dashboard:data', () => { if (!$('#screen-home').hidden) renderToday(); });
  document.addEventListener('dashboard:sync', () => { if (!$('#screen-home').hidden) renderLocalNote(); });
  // coming back to the app (e.g. from the Claude app) is a good moment to look
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
  checkForUpdate();
}

export function renderHome() {
  renderToday();
}

export function renderAsk() {
  $('#askMode').textContent = isConnected()
    ? 'Goes straight to Claude.'
    : 'Opens the Claude app with your message filled in. Connect in Settings to skip that step.';
  renderHistory();
}

async function addPictures(files) {
  const status = $('#askStatus');
  status.className = 'status';
  status.textContent = '';
  for (const f of files) {
    if (pictures.length + preparing >= MAX_PICTURES) {
      status.className = 'status bad';
      status.textContent = 'At most ' + MAX_PICTURES + ' pictures per message.';
      break;
    }
    preparing++;
    renderPictures();
    try { pictures.push(await preparePicture(f)); }
    catch (e) { status.className = 'status bad'; status.textContent = e.message; }
    finally { preparing--; renderPictures(); }
  }
}

function renderPictures() {
  const el = $('#askPics');
  el.hidden = !pictures.length && !preparing;
  el.innerHTML = pictures.map((p, i) =>
    '<div class="ask-pic"><img src="' + esc(p.thumb) + '" alt="' + esc(p.name) + '">' +
    '<button type="button" data-unpic="' + i + '" aria-label="Remove this picture">×</button></div>').join('') +
    (preparing ? '<div class="ask-pic busy">Adding…</div>' : '');
}

async function send() {
  const box = $('#askText');
  const btn = $('#askSend');
  const status = $('#askStatus');
  if (preparing) { status.className = 'status'; status.textContent = 'One moment, the picture is still being added.'; return; }
  status.className = 'status';
  btn.disabled = true;
  btn.textContent = pictures.length ? 'Sending pictures…' : 'Sending…';
  const sentPictures = pictures.length;
  try {
    const entry = await ask(box.value, pictures);
    if (entry.status === 'sent' || entry.status === 'opened') { pictures = []; renderPictures(); }
    if (entry.status === 'sent') {
      box.value = '';
      status.innerHTML = 'Sent to Claude at ' + esc(clock(entry.at)) + '. Claude is working on it now.' +
        (safeHref(entry.sessionUrl) ? ' <a href="' + esc(safeHref(entry.sessionUrl)) + '" target="_blank" rel="noopener">Open in Claude ↗</a>' : '');
      watchForUpdate();
    } else if (entry.status === 'opened') {
      box.value = '';
      status.textContent = sentPictures
        ? 'Opened in Claude with your message filled in. Add your picture there (the + button), then tap send.'
        : 'Opened in Claude with your message filled in. Tap send there.';
      watchForUpdate();
    } else {
      status.className = 'status bad';
      status.textContent = 'Not sent: ' + entry.error;
    }
  } catch (e) {
    status.className = 'status bad';
    status.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ask Claude';
  }
}

function renderHistory() {
  const list = $('#askHistory');
  const items = state.asks.slice(0, SHOW);
  if (!items.length) { list.innerHTML = ''; return; }
  list.innerHTML = '<h2>Recent messages</h2>' + items.map((a) => {
    let meta;
    const href = safeHref(a.sessionUrl);
    if (a.status === 'sent') {
      meta = 'Sent ' + esc(dayAndClock(a.at)) +
        (href ? ' · <a href="' + esc(href) + '" target="_blank" rel="noopener">Open in Claude ↗</a>' : '');
    } else if (a.status === 'opened') {
      meta = 'Opened in the Claude app ' + esc(dayAndClock(a.at));
    } else if (a.status === 'failed') {
      meta = '<span class="bad">Not sent ' + esc(dayAndClock(a.at)) + ': ' + esc(a.error) + '</span>' +
        ' · <button class="link" data-refill="' + esc(a.id) + '">Put back in the box</button>';
    } else {
      meta = 'Sending…';
    }
    if (a.pictures) meta += ' · ' + a.pictures + (a.pictures > 1 ? ' pictures' : ' picture');
    return '<div class="ask-item"><div class="ask-text">' + esc(a.text) + '</div>' +
      '<div class="ask-meta">' + meta + '</div></div>';
  }).join('');
}

// After a message goes out, keep checking whether Claude's change is online.
function watchForUpdate() {
  watchUntil = Date.now() + WATCH_MS;
  if (watchTimer) return;
  watchTimer = setInterval(() => {
    if (Date.now() > watchUntil) { clearInterval(watchTimer); watchTimer = null; return; }
    checkForUpdate();
  }, WATCH_EVERY);
}

async function checkForUpdate() {
  const online = await onlineBuild();
  const note = $('#updateNote');
  if (online && online > BUILD) {
    $('#updateText').textContent = 'A new version (v' + online + ') is online. This device has v' + BUILD + '.';
    note.hidden = false;
  } else {
    note.hidden = true;
  }
}

// ---------------------------------------------------------------- the quick look

function renderToday() {
  renderLocalNote();
  renderBrief();
  renderEvents();
  renderPinned();
  renderRecent();
}

function renderLocalNote() {
  const el = $('#localNote');
  const n = data.all().length;
  if (!data.isDataConnected() && n) {
    el.hidden = false;
    el.innerHTML = 'Saved on this device only. <a href="#settings">Connect Google Drive</a> to keep it safe and use it everywhere.';
  } else if (data.sync.state === 'error') {
    el.hidden = false;
    el.innerHTML = '<span class="bad">Sync problem: ' + esc(data.sync.error) + '</span> <a href="#settings">Settings</a>';
  } else {
    el.hidden = true;
  }
}

function renderBrief() {
  const el = $('#briefCard');
  const briefs = data.all('brief').sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.updatedAt || 0) - (a.updatedAt || 0));
  const b = briefs[0];
  if (!b) {
    el.className = 'brief empty';
    el.innerHTML = '<h2>Daily brief</h2><p class="muted">Each morning Claude will put a short brief here: mail, calendar and the sites you follow. It starts once the morning task is set up.</p>';
    return;
  }
  const today = new Date().toLocaleDateString('en-CA');
  const when = b.date === today ? 'Today' : b.date ? new Date(b.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  el.className = 'brief';
  el.innerHTML = '<div class="brief-head"><h2>' + esc(b.title || 'Daily brief') + '</h2><span class="muted small">' + esc(when) + '</span></div>' +
    (b.summary ? '<p class="brief-sum">' + esc(b.summary) + '</p>' : '') +
    '<div class="brief-sections">' + (b.sections || []).map((s) =>
      '<section class="brief-sec"><h3>' + esc(s.title || '') + '</h3><ul>' + (s.items || []).map((it) => {
        const href = safeHref(it.url);
        const text = boldWhen(esc(it.text || ''));
        return '<li><span class="' + lineClass(it) + '">' + (href ? '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + text + '</a>' : text) +
          '</span>' + sourceLabel(it) + '</li>';
      }).join('') + '</ul></section>').join('') + '</div>';
}

// Upcoming events: the next two weeks of event items (hidden calendars left
// out), as plain lines in the brief's style. Hidden when there are none.
const EVENT_DAYS = 14;
const EVENT_MAX = 12;
function renderEvents() {
  const el = $('#eventsCard');
  const now = new Date();
  const until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + EVENT_DAYS);
  const seen = new Set();
  const list = [];
  for (const l of buildIndex(data.all()).byDay.values()) for (const o of l) {
    if (seen.has(o.id)) continue;
    seen.add(o.id);
    if (o.end > now && o.start < until) list.push(o);
  }
  list.sort((a, b) => a.firstDay - b.firstDay || (a.allDay !== b.allDay ? (a.allDay ? -1 : 1) : a.start - b.start) || (a.title < b.title ? -1 : 1));
  if (!list.length) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  const more = list.length - EVENT_MAX;
  el.innerHTML = '<div class="brief-head"><h2>Upcoming events</h2><a class="muted small" href="#calendar">Calendar</a></div>' +
    '<div class="brief-sections one"><section class="brief-sec"><ul>' + list.slice(0, EVENT_MAX).map((o) => {
      const it = o.item;
      const text = '<b class="when">' + esc(eventWhen(o, now)) + '</b> ' + esc(o.title) + (it.location ? ' <span class="muted">· ' + esc(it.location) + '</span>' : '');
      return '<li><span class="' + (o.attention ? 'bt urgent' : 'bt c-' + o.color) + '">' + text + '</span>' +
        sourceLabel({ source: it.source === 'mail' ? 'mail' : 'calendar', sourceUrl: it.url }) + '</li>';
    }).join('') + '</ul>' + (more > 0 ? '<p class="muted small">and ' + more + ' more in the <a href="#calendar">calendar</a></p>' : '') +
    '</section></div>';
}

// "Today 9:00", "Tomorrow", "Tue 1 Dec 14:30", "Tue 1 Dec – Thu 3 Dec".
function eventWhen(o, now) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = (d) => {
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 864e5);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  };
  const first = o.firstDay < today ? today : o.firstDay;
  const multi = +o.lastDay > +o.firstDay;
  if (o.allDay) return multi ? day(first) + ' – ' + day(o.lastDay) : day(first);
  const t = (d) => d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  if (o.start < today) return day(first) + ' until ' + t(o.end);
  return day(first) + ' ' + t(o.start);
}

// The colour class of a brief line (see the top of this file).
function lineClass(it) {
  const ref = it.ref ? data.get(it.ref) : null;
  const ev = ref && ref.kind === 'event' ? ref : null;
  if (it.attention || it.urgent || (ev && ev.attention)) return 'bt urgent';
  let c = isColor(it.color) ? it.color : '';
  if (!c && ev) c = eventColor(ev, ev.cal ? data.get(ev.cal) : null);
  if (!c && /mail/i.test(it.source || '')) c = 'amber';
  return c ? 'bt c-' + c : 'bt';
}

// Bold the dates and times in an (already escaped) brief line.
const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)(?:[a-z]+|\\.)?';
const WDAY = '(?:Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)(?:day|nesday|sday|urday|\\.)?';
const WHEN = new RegExp('\\b(?:' + [
  '\\d{4}-\\d{2}-\\d{2}',                                                   // 2026-12-01
  '(?:' + WDAY + ',?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\.?\\s+' + MON + '(?:\\s+\\d{4})?',  // Tue 1 Dec, 13 November
  '(?:' + WDAY + ',?\\s+)?' + MON + '\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?',   // Dec 1
  '(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)',                                          // the 10th
  '\\d{1,2}[:.]\\d{2}(?:\\s*(?:–|-|to)\\s*\\d{1,2}[:.]\\d{2})?(?:\\s*[ap]m)?(?![\\d.,])', // 9:00, 9.00–10.30
  '\\d{1,2}\\s*[apAP][mM]',                                                          // 9am
  WDAY, '[Tt]oday', '[Tt]onight', '[Tt]omorrow', '[Yy]esterday',
].join('|') + ')(?![\\w])', 'g');
function boldWhen(html) {
  return html.replace(WHEN, (m) => '<b class="when">' + m + '</b>');
}

// The little "mail" / "calendar" label after a brief line. It links to the
// exact mail or event when the brief gives one: sourceUrl, or ref (an item
// in the workspace, e.g. an event, whose url is used).
function sourceLabel(it) {
  if (!it.source && !it.sourceUrl && !it.ref) return '';
  const label = esc(it.source || 'source');
  const ref = it.ref ? data.get(it.ref) : null;
  const href = safeHref(it.sourceUrl) || safeHref(ref && ref.url);
  if (href) return ' <a class="brief-src small" href="' + esc(href) + '" target="_blank" rel="noopener">' + label + ' ↗</a>';
  return ' <span class="muted small">' + label + '</span>';
}

function renderPinned() {
  const el = $('#dashboard');
  const pinned = data.all().filter((it) => it.pinned && (it.kind === 'view' || it.kind === 'page'))
    .sort((a, b) => (a.pinOrder || 0) - (b.pinOrder || 0) || (b.updatedAt || 0) - (a.updatedAt || 0));
  if (!pinned.length) { el.innerHTML = ''; return; }
  el.innerHTML = '<div class="pins">' + pinned.map((it) => it.kind === 'view'
    ? '<div class="pin-view card flat"><div data-pin-view="' + esc(it.id) + '"></div></div>'
    : '<a class="pin-page card flat" href="#p/' + esc(it.id) + '">' + icon('page') + '<span>' + esc(titleOf(it)) + '</span></a>').join('') + '</div>';
  for (const host of el.querySelectorAll('[data-pin-view]')) renderView(host, host.dataset.pinView, { compact: true, limit: 5 });
}

function renderRecent() {
  // Only a first-run hint; Today no longer lists recent pages.
  const el = $('#recentPages');
  el.innerHTML = data.all('page').length ? ''
    : '<h2>Pages</h2><p class="muted">No pages yet. <button type="button" class="link" data-new-page>Make your first page</button>, write anything in it, and Claude will organize it.</p>';
}
