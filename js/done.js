// Done and deleted brief lines (#done).
//
// Marking a brief line Done or Delete (in its floating card on Board) saves a
// `handled` item:
//   { id: 'handled-<key>', kind: 'handled', key, how: 'done' | 'deleted', at,
//     line: { short, text, share, url, source, sourceUrl, ref, color, attention },
//     section, briefDate }
// The key is the line's `id` (Claude gives each line a stable one and keeps it
// when a line is carried over to the next brief), else its `ref`, else a hash
// of its words. Board hides every line whose key has a handled item.
//
// The #done screen lists them, newest first. For a week a line can be brought
// back (the handled item is removed, so the line shows again). After that it
// is archived: it stays in the list (and on Drive, for Claude) under "All",
// without the Bring back button.

import * as data from './data.js';
import { $, esc, safeHref, boldWhen, toast } from './ui.js';

export const KEEP_DAYS = 7;
const DAY = 864e5;

export function lineKey(it) {
  if (!it) return '';
  if (it.id) return String(it.id);
  if (it.ref) return String(it.ref);
  const s = String(it.short || it.text || '').trim().toLowerCase();
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return 'h' + (h >>> 0).toString(36);
}

const idOf = (key) => 'handled-' + String(key).replace(/[^\w-]/g, '_');

export function handledKeys() {
  return new Set(data.all('handled').map((h) => h.key));
}

export function isHandled(it, keys = handledKeys()) {
  return keys.has(lineKey(it));
}

export function markLine(it, how, { section = '', briefDate = '' } = {}) {
  const key = lineKey(it);
  const pick = ['short', 'text', 'share', 'url', 'source', 'sourceUrl', 'ref', 'color', 'attention'];
  const line = {};
  for (const k of pick) if (it[k] !== undefined && it[k] !== '') line[k] = it[k];
  return data.put({ id: idOf(key), kind: 'handled', key, how, at: Date.now(), line, section, briefDate });
}

export function bringBack(id) {
  data.remove(id);
}

export const canBringBack = (h, now = Date.now()) => now - (h.at || 0) < KEEP_DAYS * DAY;

// ---------------------------------------------------------------- the screen

const UI_KEY = 'dashboard.done';
let showAll = false;
try { showAll = localStorage.getItem(UI_KEY) === 'all'; } catch (e) { /* private mode */ }
let openId = '';

export function initDone() {
  const el = $('#doneList');
  $('#doneSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-show]');
    if (!b) return;
    showAll = b.dataset.show === 'all';
    try { localStorage.setItem(UI_KEY, showAll ? 'all' : 'week'); } catch (err) { /* ignore */ }
    renderDone();
  });
  el.addEventListener('click', (e) => {
    const back = e.target.closest('[data-back]');
    if (back) {
      const h = data.get(back.dataset.back);
      bringBack(back.dataset.back);
      if (h) toast('Back in the brief', { label: 'Undo', run: () => data.put({ ...h, deleted: undefined, updatedAt: undefined }) });
      return;
    }
    const row = e.target.closest('[data-open]');
    if (row && !e.target.closest('a')) { openId = openId === row.dataset.open ? '' : row.dataset.open; renderDone(); }
  });
  document.addEventListener('dashboard:data', () => { if (!$('#screen-done').hidden) renderDone(); });
}

const dayLabel = (t) => new Date(t).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export function renderDone() {
  const now = Date.now();
  for (const b of document.querySelectorAll('#doneSeg [data-show]')) b.classList.toggle('on', (b.dataset.show === 'all') === showAll);
  const all = data.all('handled').sort((a, b) => (b.at || 0) - (a.at || 0));
  const recent = all.filter((h) => canBringBack(h, now));
  const list = showAll ? all : recent;
  const archived = all.length - recent.length;
  $('#doneHint').textContent = showAll
    ? 'Everything you marked done or deleted, most recent first. After ' + KEEP_DAYS + ' days a line is archived: it stays here for good.'
    : 'Marked in the last ' + KEEP_DAYS + ' days. Bring one back to show it in the brief again.' +
      (archived ? ' ' + archived + ' older in All.' : '');
  const el = $('#doneList');
  if (!list.length) {
    el.innerHTML = '<p class="muted">' + (all.length ? 'Nothing in the last ' + KEEP_DAYS + ' days.' :
      'Nothing yet. Tap a line in the brief, then Done or Delete.') + '</p>';
    return;
  }
  let lastDay = '';
  el.innerHTML = list.map((h) => {
    const l = h.line || {};
    const day = dayLabel(h.at || 0);
    const head = day !== lastDay ? '<h3 class="done-day">' + esc(day) + '</h3>' : '';
    lastDay = day;
    const open = openId === h.id;
    const old = !canBringBack(h, now);
    const href = safeHref(l.url);
    const src = safeHref(l.sourceUrl) || safeHref(l.ref && data.get(l.ref) && data.get(l.ref).url);
    return head + '<div class="done-row' + (old ? ' old' : '') + (open ? ' open' : '') + '">' +
      '<button type="button" class="done-main" data-open="' + esc(h.id) + '" aria-expanded="' + open + '">' +
        '<span class="done-how ' + (h.how === 'deleted' ? 'del' : 'ok') + '">' + (h.how === 'deleted' ? 'Deleted' : 'Done') + '</span>' +
        '<span class="done-text">' + boldWhen(esc(l.short || l.text || '')) + '</span>' +
      '</button>' +
      (old ? '<span class="muted small done-arch">Archived</span>'
        : '<button type="button" class="quiet small" data-back="' + esc(h.id) + '">Bring back</button>') +
      (open ? '<div class="done-more">' +
        (h.section ? '<p class="brief-pop-kicker">' + esc(h.section) + (h.briefDate ? ' · brief of ' + esc(dayLabel(h.briefDate + 'T12:00:00')) : '') + '</p>' : '') +
        '<p>' + boldWhen(esc(l.text || l.short || '')) + '</p>' +
        ((href || src) ? '<p class="brief-pop-links">' +
          (href ? '<a class="primary small" href="' + esc(href) + '" target="_blank" rel="noopener">Open ↗</a>' : '') +
          (src ? '<a class="brief-src small" href="' + esc(src) + '" target="_blank" rel="noopener">' + esc(l.source || 'source') + ' ↗</a>' : '') + '</p>' : '') +
      '</div>' : '') +
      '</div>';
  }).join('');
}
