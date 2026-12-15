// Today: the quick look. A greeting, the latest daily brief, pinned pages
// and views (in #dashboard), and a first-page hint when there are none.
// Ask Claude (#ask, its own screen): the box and the recent messages.
//
// The brief is an item of kind "brief" that Claude's morning run writes:
//   { date: 'YYYY-MM-DD', title, sections: [{ title, items: [{ text, short, share, url, source, sourceUrl, ref, color, attention }] }] }
// Each section has a Copy button: it copies the section as short plain text
// to send to someone (each line's `share`, else its `short`).
// A line is coloured as in the calendar (its own colour, else its ref event's,
// else amber for mail); attention (its own or the event's) makes it bright red.
// Dates and times in the text are bold and keep the plain text colour.
// On Today each line is one short row (its `short`, else its text cut to one
// line); tapping it opens a floating card with the whole text and links,
// and Done / Delete buttons. Those lines then leave the brief and go to the
// Done list (#done, js/done.js) for a week, then to its archive.

import { state } from './store.js';
import * as data from './data.js';
import { renderView } from './views.js';
import { titleOf } from './model.js';
import { eventColor, isColor } from './calendar.js';
import { BUILD } from './version.js';
import { ask, isConnected, preparePicture, MAX_PICTURES } from './ask.js';
import { onlineBuild, forceUpdate } from './update.js';
import { handledKeys, lineKey, markLine } from './done.js';
import { $, esc, clock, dayAndClock, safeHref, icon, boldWhen, toast } from './ui.js';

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
  // An older brief says so, so a missed morning run is easy to notice.
  const old = b.date && b.date < today;
  const when = b.date === today ? 'Today' : b.date ? (old ? 'Not updated since ' : '') + new Date(b.date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : '';
  el.className = 'brief' + (old ? ' stale' : '');
  // Each line is one short row (the text in its colour, cut to one line).
  // Tapping it opens a floating card with the whole text and its links.
  briefItems = [];
  briefSecs = [];
  briefDate = b.date || '';
  // Lines marked done or deleted are left out; a section left empty goes too.
  const keys = handledKeys();
  const sections = (b.sections || []).map((s) => ({ ...s, items: (s.items || []).filter((it) => !keys.has(lineKey(it))) }))
    .filter((s, i) => s.items.length || !(b.sections[i].items || []).length);
  const nDone = data.all('handled').length;
  el.innerHTML = '<div class="brief-head"><h2>' + esc(b.title || 'Daily brief') + '</h2><span class="muted small">' + esc(when) +
      ' · <a class="brief-done-link" href="#done">Done' + (nDone ? ' ✓' : '') + '</a></span></div>' +
    (b.summary ? '<p class="brief-sum">' + esc(b.summary) + '</p>' : '') +
    '<div class="brief-sections">' + sections.map((s) =>
      '<section class="brief-sec"><div class="brief-sec-head"><h3>' + esc(s.title || '') + '</h3>' +
        ((s.items || []).length ? '<button type="button" class="brief-copy small" data-copy="' + (briefSecs.push(s) - 1) + '" title="Copy as text to send">Copy</button>' : '') +
        '</div><ul>' + (s.items || []).map((it) => {
        const i = briefItems.push({ it, sec: s.title || '' }) - 1;
        return '<li><button type="button" class="bi ' + lineClass(it) + '" data-bi="' + i + '">' +
          '<span class="bi-text">' + boldWhen(esc(it.short || it.text || '')) + '</span></button></li>';
      }).join('') + '</ul></section>').join('') + '</div>';
  if (!el.dataset.wired) {
    el.dataset.wired = '1';
    el.addEventListener('click', (e) => {
      const cp = e.target.closest('[data-copy]');
      if (cp) { e.stopPropagation(); copySection(cp); return; }
      const btn = e.target.closest('[data-bi]');
      if (btn) { e.stopPropagation(); openBriefPop(btn); }
    });
  }
}

let briefItems = [];
let briefSecs = [];
let briefDate = '';

// A brief section as plain text to paste into a message: the title, then
// one line per item (its `share`, else its `short`, else its text).
export function sectionText(sec) {
  const lines = (sec.items || []).map((it) => String(it.share || it.short || it.text || '').trim()).filter(Boolean);
  return [sec.title || '', ...lines.map((l) => '- ' + l)].filter(Boolean).join('\n');
}

async function copySection(btn) {
  const sec = briefSecs[+btn.dataset.copy];
  if (!sec) return;
  const text = sectionText(sec);
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch (e) {
    // Older browsers, or no permission: copy through a hidden text box.
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
    ta.remove();
  }
  if (!ok && navigator.share) { try { await navigator.share({ text }); return; } catch (e) { return; } }
  btn.textContent = ok ? 'Copied' : 'Could not copy';
  setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
}

// The floating card for one brief line, next to the line on a computer and
// at the bottom of the screen on a phone. Closes on a tap outside or Escape.
function openBriefPop(btn) {
  const entry = briefItems[+btn.dataset.bi];
  if (!entry) return;
  const { it, sec } = entry;
  const pop = $('#briefPop');
  if (pop.dataset.for === btn.dataset.bi && !pop.hidden) { closeBriefPop(); return; }
  if (!pop.dataset.wired) {
    pop.dataset.wired = '1';
    document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target)) closeBriefPop(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) closeBriefPop(); });
    window.addEventListener('hashchange', closeBriefPop);
    window.addEventListener('resize', closeBriefPop);
  }
  for (const b of document.querySelectorAll('.bi.open')) b.classList.remove('open');
  btn.classList.add('open');
  pop.dataset.for = btn.dataset.bi;
  const href = safeHref(it.url);
  const src = sourceLabel(it);
  pop.className = 'brief-pop ' + lineClass(it);
  pop.innerHTML = '<button type="button" class="iconbtn brief-pop-x" aria-label="Close">×</button>' +
    (sec ? '<p class="brief-pop-kicker">' + esc(sec) + '</p>' : '') +
    '<p class="brief-pop-text">' + boldWhen(esc(it.text || it.short || '')) + '</p>' +
    ((href || src) ? '<p class="brief-pop-links">' +
      (href ? '<a class="primary small" href="' + esc(href) + '" target="_blank" rel="noopener">Open ↗</a>' : '') + src + '</p>' : '') +
    '<p class="brief-pop-acts"><button type="button" class="quiet small" data-mark="done">✓ Done</button>' +
      '<button type="button" class="quiet small" data-mark="deleted">Delete</button></p>';
  pop.querySelector('.brief-pop-x').addEventListener('click', closeBriefPop);
  for (const m of pop.querySelectorAll('[data-mark]')) {
    m.addEventListener('click', () => {
      const how = m.dataset.mark;
      const saved = markLine(it, how, { section: sec, briefDate });
      closeBriefPop();
      toast(how === 'done' ? 'Marked done' : 'Deleted from the brief', { label: 'Undo', run: () => data.remove(saved.id) });
    });
  }
  pop.hidden = false;
  // On a computer it floats just under (or above) the line it belongs to.
  if (window.matchMedia('(min-width: 900px)').matches) {
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  } else {
    pop.style.left = pop.style.top = '';
  }
}

function closeBriefPop() {
  $('#briefPop').hidden = true;
  for (const b of document.querySelectorAll('.bi.open')) b.classList.remove('open');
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
    ? '<div class="pin-view card flat' + (it.archetype === 'lines' ? ' wide' : '') + '"><div data-pin-view="' + esc(it.id) + '"></div></div>'
    : '<a class="pin-page card flat" href="#p/' + esc(it.id) + '">' + icon('page') + '<span>' + esc(titleOf(it)) + '</span></a>').join('') + '</div>';
  for (const host of el.querySelectorAll('[data-pin-view]')) {
    const v = data.get(host.dataset.pinView);
    // A pinned checklist shows every item, so the whole to-do list is visible.
    const limit = !v ? 5 : v.archetype === 'checklist' ? Infinity : v.archetype === 'lines' ? 10 : 5;
    renderView(host, host.dataset.pinView, { compact: true, limit });
  }
}

function renderRecent() {
  // Only a first-run hint; Today no longer lists recent pages.
  const el = $('#recentPages');
  el.innerHTML = data.all('page').length ? ''
    : '<h2>Pages</h2><p class="muted">No pages yet. <button type="button" class="link" data-new-page>Make your first page</button>, write anything in it, and Claude will organize it.</p>';
}
