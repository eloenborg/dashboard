// Views: general ways of showing records. Each archetype draws the same
// data differently; none knows what the records are about.
//
//   table      rows and columns; on narrow screens every row becomes a card
//   board      columns by a status or select field; drag cards between columns
//              on a computer, swipe between columns on a phone. Grouped by a
//              tags field, an item shows in a column per tag, and the columns
//              with the most items come first (no dragging then).
//   list       compact rows with the main values as chips
//   gallery    cards in a grid, with a picture if the type has an image field
//   checklist  tick boxes, for types with a checkbox field
//   lines      one plain line of text per item, like the daily brief: dates
//              first and bold, then the title (in its status colour), then
//              the other values; a link field becomes a small 'site ↗'
//
// A view item can also carry a `result` instead of a record source: rows that
// Claude researched for a one-off view (see model.js). Those show as a table
// or list with their sources.

import { get, patch, remove, put } from './data.js';
import { ARCHETYPES, viewRecords, typeOf, recordsOf, newRecord, formatPlain, optionsOf, shownValues, valueOf, matches,
  trash, untrash, trashedOf, TRASH_DAYS, partsCount, checkValues } from './model.js';
import { esc, safeHref, icon, isDesktop, openMenu, toast, timeAgo, boldWhen } from './ui.js';
import { imageField, missingPictures, findPictures } from './pictures.js';

const MAX_COLUMNS = 7;

// Draws a view into host. opts.compact: fewer rows (Today), no switcher.
export function renderView(host, viewId, opts = {}) {
  const view = get(viewId);
  if (!view) {
    host.className = 'view gone';
    host.innerHTML = '<p class="muted small">This view was removed.</p>';
    const b = host.closest('.block');
    if (b) b.classList.add('missing');
    return;
  }
  if (view.result) { renderResult(host, view, opts); return; }
  const type = get(view.source && view.source.type);
  let records = viewRecords(view);
  const total = records.length;
  if (opts.compact) records = records.slice(0, opts.limit || 6);
  const arch = view.archetype || 'table';

  const head = '<div class="view-head">' +
    '<button class="view-title" type="button" data-open-view="' + esc(view.id) + '">' + esc(view.title || (type ? type.plural || type.name : 'View')) + '</button>' +
    '<span class="view-count">' + total + '</span>' +
    '<div class="spacer"></div>' +
    (opts.compact ? '' : '<div class="seg" role="group" aria-label="Show as">' + ARCHETYPES.map((a) =>
      '<button type="button" class="seg-btn' + (a.key === arch ? ' on' : '') + '" data-arch="' + a.key + '" title="' + esc(a.label) + '" aria-pressed="' + (a.key === arch) + '">' +
      '<span class="seg-ico">' + esc(a.icon) + '</span><span class="seg-label">' + esc(a.label) + '</span></button>').join('') + '</div>') +
    '<button type="button" class="iconbtn sm" data-view-menu aria-label="View options">' + icon('more') + '</button>' +
    '</div>';

  let body;
  if (!type) body = '<p class="muted small">This view has no kind of item to show yet. Claude sets that up when it organizes your data.</p>';
  else if (!records.length) body = '<p class="muted small v-empty">Nothing here yet.</p>';
  else body = ({ table, board, list, gallery, checklist, lines }[arch] || table)(view, type, records, opts);

  const more = opts.compact && total > records.length
    ? '<button type="button" class="link small" data-open-view="' + esc(view.id) + '">Show all ' + total + '</button>' : '';
  const add = type && !opts.compact && arch !== 'board' && !(arch === 'checklist' && records.length)
    ? '<button type="button" class="add-row" data-add>' + icon('plus') + '<span>New</span></button>' : '';

  host.className = 'view arch-' + arch + (opts.compact ? ' compact' : '');
  host.dataset.view = view.id;
  host.innerHTML = head + '<div class="view-body">' + body + '</div>' + add + more;
  wire(host, view, type);
  if (refocus === view.id) {
    refocus = null;
    const q = host.querySelector('[data-quick-add]');
    if (q) q.focus();
  }
}

function columns(view, type) {
  const fields = type.fields || [];
  const keys = view.show && view.show.length ? view.show : fields.map((f) => f.key);
  return keys.map((k) => fields.find((f) => f.key === k)).filter(Boolean).slice(0, MAX_COLUMNS);
}

// ---------------------------------------------------------------- table

function table(view, type, records) {
  const cols = columns(view, type);
  const sort = (view.source.sort || [])[0] || {};
  const th = (key, label) => '<th><button type="button" class="th" data-sort="' + esc(key) + '">' + esc(label) +
    (sort.field === key ? (sort.dir === 'desc' ? ' ↓' : ' ↑') : '') + '</button></th>';
  return '<div class="table-wrap"><table class="tbl"><thead><tr>' + th('title', type.titleLabel || 'Name') +
    cols.map((f) => th(f.key, f.label)).join('') + '</tr></thead><tbody>' +
    records.map((r) => '<tr data-open="' + esc(r.id) + '" tabindex="0">' +
      '<td class="t-title" data-label="' + esc(type.titleLabel || 'Name') + '">' + esc(r.title || 'Untitled') + '</td>' +
      cols.map((f) => '<td data-label="' + esc(f.label) + '" class="' + (empty(valueOf(r, f.key)) ? 'is-empty' : '') + '">' + valueHTML(f, valueOf(r, f.key)) + '</td>').join('') +
      '</tr>').join('') + '</tbody></table></div>';
}

// ---------------------------------------------------------------- board

export function groupField(view, type) {
  const fields = type.fields || [];
  return fields.find((f) => f.key === view.source.group && ['status', 'select', 'tags'].includes(f.type)) ||
    fields.find((f) => f.type === 'status') || fields.find((f) => f.type === 'select') || null;
}

function board(view, type, records) {
  const g = groupField(view, type);
  if (!g) return '<p class="muted small">A board needs a status or choice field to make columns. ' + list(view, type, records) + '</p>';
  if (g.type === 'tags') return tagBoard(g, view, type, records);
  const opts = optionsOf(g);
  const cols = [...opts, { key: '', label: 'No ' + g.label.toLowerCase() }];
  const others = columns(view, type).filter((f) => f.key !== g.key).slice(0, 2);
  return '<div class="board" data-group="' + esc(g.key) + '">' + cols.map((o) => {
    const inCol = records.filter((r) => (o.key === '' ? !opts.some((x) => x.key === valueOf(r, g.key)) : valueOf(r, g.key) === o.key));
    if (o.key === '' && !inCol.length) return '';
    return '<section class="col" data-col="' + esc(o.key) + '">' +
      '<header class="col-head"><span class="pill ' + esc(colorClass(o)) + '">' + esc(o.label) + '</span><span class="view-count">' + inCol.length + '</span></header>' +
      '<div class="col-cards">' + inCol.map((r) => card(r, others, true)).join('') + '</div>' +
      '<button type="button" class="add-row" data-add data-add-value="' + esc(o.key) + '">' + icon('plus') + '<span>New</span></button>' +
      '</section>';
  }).join('') + '</div>';
}

// Columns by a tags field: one per tag, the fullest first; an item with two
// tags is in both columns.
function tagBoard(g, view, type, records) {
  const tagsOf = (r) => { const v = valueOf(r, g.key); return (Array.isArray(v) ? v : v ? [v] : []).map(String).filter(Boolean); };
  const count = new Map();
  for (const r of records) for (const t of new Set(tagsOf(r))) count.set(t, (count.get(t) || 0) + 1);
  const tags = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b));
  const others = columns(view, type).filter((f) => f.key !== g.key).slice(0, 2);
  const col = (label, key, inCol, cls) => '<section class="col" data-tagcol="' + esc(key) + '">' +
    '<header class="col-head"><span class="pill ' + cls + '">' + esc(label) + '</span><span class="view-count">' + inCol.length + '</span></header>' +
    '<div class="col-cards">' + inCol.map((r) => card(r, others, false)).join('') + '</div>' +
    (key ? '<button type="button" class="add-row" data-add data-add-tag="' + esc(key) + '">' + icon('plus') + '<span>New</span></button>' : '') +
    '</section>';
  const none = records.filter((r) => !tagsOf(r).length);
  return '<div class="board" data-group="' + esc(g.key) + '">' +
    tags.map((t, i) => col(t, t, records.filter((r) => tagsOf(r).includes(t)), i === 0 ? 'p-green' : 'p-grey')).join('') +
    (none.length ? col('No ' + String(g.label || g.key).toLowerCase(), '', none, 'p-grey') : '') + '</div>';
}

function card(r, fields, draggable) {
  const vals = fields.map((f) => ({ f, v: valueOf(r, f.key) })).filter((x) => !empty(x.v));
  return '<article class="rcard" data-open="' + esc(r.id) + '" tabindex="0"' + (draggable ? ' draggable="true" data-drag="' + esc(r.id) + '"' : '') + '>' +
    '<div class="rcard-title">' + esc(r.title || 'Untitled') + '</div>' +
    (vals.length ? '<div class="chips">' + vals.map((x) => '<span class="chip">' + valueHTML(x.f, x.v) + '</span>').join('') + '</div>' : '') +
    '</article>';
}

// ---------------------------------------------------------------- list

function list(view, type, records) {
  const cols = columns(view, type).slice(0, 4);
  return '<ul class="rlist">' + records.map((r) => {
    const vals = cols.map((f) => ({ f, v: valueOf(r, f.key) })).filter((x) => !empty(x.v));
    return '<li class="rrow" data-open="' + esc(r.id) + '" tabindex="0"><span class="rrow-title">' + esc(r.title || 'Untitled') + '</span>' +
      '<span class="chips">' + vals.map((x) => '<span class="chip">' + valueHTML(x.f, x.v) + '</span>').join('') + '</span></li>';
  }).join('') + '</ul>';
}

// ---------------------------------------------------------------- lines

const LOOKS_LIKE_TIME = /^\D{0,10}\d{1,2}[:.]\d{2}/;
function lines(view, type, records) {
  const cols = columns(view, type).filter((f) => f.type !== 'image');
  const colorOf = (r) => {
    for (const f of cols) {
      if (f.type !== 'status' && f.type !== 'select') continue;
      const o = optionsOf(f).find((x) => x.key === valueOf(r, f.key));
      if (o && o.color) return String(o.color).toLowerCase();
    }
    return '';
  };
  return '<ul class="rlines">' + records.map((r) => {
    const when = [], rest = [];
    let link = '';
    for (const f of cols) {
      const v = valueOf(r, f.key);
      if (empty(v) || f.type === 'status' || f.type === 'checkbox') continue;
      if (f.type === 'url') { if (!link) link = valueHTML(f, v); continue; }
      const t = formatPlain(f, f.type === 'date' ? String(v).slice(0, 10) : v);
      if (f.type === 'date') when.push(shortDate(v));
      else if (f.type === 'text' && LOOKS_LIKE_TIME.test(t)) when.push(t);
      else rest.push(t);
    }
    const c = colorOf(r);
    return '<li data-open="' + esc(r.id) + '" tabindex="0">' +
      (when.length ? '<b class="when">' + esc(when.join(', ')) + '</b> ' : '') +
      '<span class="lt' + (c ? ' c-' + esc(c) : '') + '">' + esc(r.title || 'Untitled') + '</span>' +
      (rest.length ? ' <span class="lr">· ' + boldWhen(esc(rest.join(' · '))) + '</span>' : '') +
      (link ? ' <span class="lk small">' + link + '</span>' : '') + '</li>';
  }).join('') + '</ul>';
}

// "Today", "Tomorrow", else "Fri 4 Dec" (with the year when it is not this one).
function shortDate(v) {
  const d = new Date(String(v).slice(0, 10) + 'T12:00:00');
  if (isNaN(d)) return String(v);
  const now = new Date();
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5);
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' }).replace(',', '');
}

// ---------------------------------------------------------------- gallery

function gallery(view, type, records) {
  const img = (type.fields || []).find((f) => f.type === 'image');
  const cols = columns(view, type).filter((f) => f.type !== 'image').slice(0, 3);
  return '<div class="gallery">' + records.map((r) => {
    const src = img ? safeHref(valueOf(r, img.key)) : '';
    return '<article class="gcard" data-open="' + esc(r.id) + '" tabindex="0">' +
      (img ? '<div class="gimg">' + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '<span>' + esc((r.title || '?').slice(0, 1)) + '</span>') + '</div>' : '') +
      '<div class="gbody"><div class="rcard-title">' + esc(r.title || 'Untitled') + '</div>' +
      cols.map((f) => empty(valueOf(r, f.key)) ? '' : '<div class="gval"><span class="muted">' + esc(f.label) + '</span> ' + valueHTML(f, valueOf(r, f.key)) + '</div>').join('') +
      '</div></article>';
  }).join('') + '</div>';
}

// ---------------------------------------------------------------- checklist
// Works like a phone's reminders app: round tick circles, a "New item" line
// at the bottom to type the next one straight in, ticked items folded away.
// Slide an item to the left to delete it: it waits in a folded "deleted"
// part for TRASH_DAYS days, where it can be put back (model.js, bin).

function checklist(view, type, records, opts = {}) {
  const box = (type.fields || []).find((f) => f.type === 'checkbox');
  if (!box) return '<p class="muted small">A checklist needs a tick-box field. Showing a list instead.</p>' + list(view, type, records);
  const pf = priorityField(type);
  const others = columns(view, type).filter((f) => f.key !== box.key && (!pf || f.key !== pf.key)).slice(0, 2);
  const prio = (r) => priorityOf(r, pf);
  // open items: priority 1 first, then 2, then 3, then those without one
  const open = records.filter((r) => !valueOf(r, box.key)).map((r, i) => ({ r, i }))
    .sort((a, b) => ((prio(a.r) || 9) - (prio(b.r) || 9)) || (a.i - b.i)).map((x) => x.r);
  const done = records.filter((r) => valueOf(r, box.key));
  const row = (r) => '<li class="crow' + (valueOf(r, box.key) ? ' done' : '') + '" data-id="' + esc(r.id) + '">' +
    '<input type="checkbox" class="circle" data-check="' + esc(r.id) + '" data-field="' + esc(box.key) + '"' + (valueOf(r, box.key) ? ' checked' : '') + ' aria-label="' + esc(r.title || 'Untitled') + '">' +
    '<button type="button" class="crow-title" data-open="' + esc(r.id) + '">' + esc(r.title || 'Untitled') +
    (r.notes ? '<span class="crow-notes">' + esc(String(r.notes).split('\n')[0]) + '</span>' : '') + '</button>' +
    others.map((f) => empty(valueOf(r, f.key)) ? '' : '<span class="chip">' + valueHTML(f, valueOf(r, f.key)) + '</span>').join('') +
    (opts.compact && !prio(r) ? '' : '<button type="button" class="prio' + (prio(r) ? ' p' + prio(r) : '') + '" data-prio="' + esc(r.id) + '"' + (opts.compact ? ' disabled' : '') +
      ' title="Priority: tap to change" aria-label="Priority ' + (prio(r) || 'none') + '">' + (prio(r) || '–') + '</button>') + '</li>';
  const quick = opts.compact ? '' : '<li class="crow quick"><span class="circle ghost" aria-hidden="true"></span>' +
    '<input type="text" class="quick-add" data-quick-add enterkeyhint="done" placeholder="New ' + esc((type.name || 'item').toLowerCase()) + '" aria-label="Add a new ' + esc((type.name || 'item').toLowerCase()) + '"></li>';
  const binned = opts.compact ? [] : trashedOf(type.id).filter((r) => (view.source.filter || []).every((f) => matches(r, f)));
  const binRow = (r) => '<li class="crow binned"><span class="circle ghost" aria-hidden="true"></span>' +
    '<span class="crow-title">' + esc(r.title || 'Untitled') + '<span class="crow-notes">Deleted ' + esc(timeAgo(r.trashedAt)) + '</span></span>' +
    '<button type="button" class="link small" data-untrash="' + esc(r.id) + '">Put back</button></li>';
  return '<ul class="clist">' + open.map(row).join('') + quick + '</ul>' +
    (done.length ? '<details class="done-list"' + (openDone.has(view.id) ? ' open' : '') + '><summary>' + done.length + ' done</summary><ul class="clist">' + done.map(row).join('') + '</ul></details>' : '') +
    (binned.length ? '<details class="done-list bin-list"' + (openBin.has(view.id) ? ' open' : '') + '><summary>' + binned.length + ' deleted' +
      '<span class="bin-hint"> · gone for good after ' + TRASH_DAYS + ' days</span></summary><ul class="clist">' + binned.map(binRow).join('') + '</ul></details>' : '');
}

// Priority 1, 2 or 3 on a checklist item. The type's field with the key or
// label "priority" holds it; the first tap adds that field if there is none.
function priorityField(type) {
  return (type.fields || []).find((f) => f.key === 'priority' || /^priority$/i.test(f.label || '')) || null;
}
function priorityOf(r, pf) {
  const n = pf ? parseInt(valueOf(r, pf.key), 10) : 0;
  return n >= 1 && n <= 3 ? n : 0;
}
function cyclePriority(type, id) {
  const r = get(id);
  if (!r || !type) return;
  let pf = priorityField(type);
  if (!pf) {
    pf = { key: 'priority', label: 'Priority', type: 'number' };
    patch(type.id, { fields: [...(type.fields || []), pf] });
  }
  const next = (priorityOf(r, pf) + 1) % 4; // none → 1 → 2 → 3 → none
  const values = { ...(r.values || {}) };
  if (next) values[pf.key] = pf.type === 'number' ? next : String(next); else delete values[pf.key];
  patch(r.id, { values });
}

// Views whose "done" part is unfolded, and the view whose quick-add line
// should keep the cursor after the screen is drawn again.
const openDone = new Set();
const openBin = new Set();
let refocus = null;

// Values a new record gets so it shows in the view it was added from:
// the view's "is" filters.
function valuesFromFilters(view) {
  const values = {};
  for (const f of (view.source && view.source.filter) || []) {
    if (f.op === 'is' && f.field && f.field !== 'title') values[f.field] = f.value;
  }
  return values;
}

// ---------------------------------------------------------------- one-off results

function renderResult(host, view, opts) {
  const res = view.result || {};
  const cols = res.columns || [];
  let rows = res.rows || [];
  const total = rows.length;
  if (opts.compact) rows = rows.slice(0, opts.limit || 6);
  const asList = view.archetype === 'list';
  const cell = (c, row) => {
    const v = row[c.key];
    if (c.type === 'url') { const h = safeHref(v); return h ? '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + esc(row[c.key + 'Label'] || new URL(h).hostname) + ' ↗</a>' : ''; }
    if (c.type === 'ref') { const it = get(v); return it ? '<button type="button" class="link" data-open="' + esc(it.id) + '">' + esc(it.title || 'Untitled') + '</button>' : esc(v); }
    return esc(formatPlain(c, v));
  };
  const head = '<div class="view-head"><button class="view-title" type="button" data-open-view="' + esc(view.id) + '">' + esc(view.title || 'View') + '</button>' +
    '<span class="view-count">' + total + '</span><div class="spacer"></div>' +
    (view.keep ? '' : '<span class="pill p-amber" title="Made for one moment; keep it to save it">One-off</span>') +
    '<button type="button" class="iconbtn sm" data-view-menu aria-label="View options">' + icon('more') + '</button></div>';
  const body = !rows.length ? '<p class="muted small v-empty">Nothing found.</p>' : asList
    ? '<ul class="rlist">' + rows.map((row) => '<li class="rrow"><span class="rrow-title">' + cell(cols[0] || { key: 'title' }, row) + '</span><span class="chips">' +
        cols.slice(1).map((c) => empty(row[c.key]) ? '' : '<span class="chip">' + cell(c, row) + '</span>').join('') + '</span></li>').join('') + '</ul>'
    : '<div class="table-wrap"><table class="tbl"><thead><tr>' + cols.map((c) => '<th><span class="th">' + esc(c.label) + '</span></th>').join('') + '</tr></thead><tbody>' +
      rows.map((row) => '<tr>' + cols.map((c, i) => '<td data-label="' + esc(c.label) + '"' + (i === 0 ? ' class="t-title"' : '') + '>' + cell(c, row) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  const foot = (res.note ? '<p class="muted small">' + esc(res.note) + '</p>' : '') +
    (res.sources && res.sources.length && !opts.compact ? '<details class="sources"><summary>Sources</summary><ul>' + res.sources.map((s) => {
      const h = safeHref(s.url);
      return '<li>' + (h ? '<a href="' + esc(h) + '" target="_blank" rel="noopener">' + esc(s.title || h) + '</a>' : esc(s.title)) + '</li>';
    }).join('') + '</ul></details>' : '') +
    (res.at ? '<p class="muted small">Found ' + esc(timeAgo(res.at)) + (view.by === 'claude' || view.createdBy === 'claude' ? ' by Claude' : '') + '.</p>' : '');
  host.className = 'view arch-' + (asList ? 'list' : 'table') + ' result' + (opts.compact ? ' compact' : '');
  host.dataset.view = view.id;
  host.innerHTML = head + '<div class="view-body">' + body + '</div>' + foot;
  wire(host, view, null);
}

// ---------------------------------------------------------------- values

// Nothing worth showing (an unticked box counts as nothing, too).
export function empty(v) {
  return v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length);
}

function colorClass(o) {
  const c = String(o.color || '').toLowerCase();
  return ['green', 'amber', 'red', 'blue', 'grey', 'purple'].includes(c) ? 'p-' + c : 'p-grey';
}

// A value as HTML, for tables, cards and the record panel.
export function valueHTML(field, v) {
  if (empty(v)) return '';
  switch (field.type) {
    case 'status': case 'select': {
      const o = optionsOf(field).find((x) => x.key === v) || { key: v, label: v };
      return '<span class="pill ' + esc(colorClass(o)) + '">' + esc(o.label) + '</span>';
    }
    case 'tags': return (Array.isArray(v) ? v : [v]).map((t) => '<span class="tag">' + esc(t) + '</span>').join(' ');
    case 'checkbox': return v ? '<span class="tick">✓</span>' : '';
    case 'parts': {
      const c = partsCount(v);
      if (!c.total) return '';
      const pct = Math.round((c.done / c.total) * 100);
      return '<span class="prog' + (c.done === c.total ? ' full' : '') + '" title="' + c.done + ' of ' + c.total + ' done"><span class="prog-bar"><span style="width:' + pct + '%"></span></span>' + c.done + '/' + c.total + '</span>';
    }
    case 'url': {
      const h = safeHref(v);
      return h ? '<a href="' + esc(h) + '" target="_blank" rel="noopener" data-stop>' + esc(new URL(h).hostname.replace(/^www\./, '')) + ' ↗</a>' : esc(v);
    }
    case 'image': {
      const h = safeHref(v);
      return h ? '<img class="thumb" src="' + esc(h) + '" alt="" loading="lazy" referrerpolicy="no-referrer">' : '';
    }
    case 'link': {
      const ids = Array.isArray(v) ? v : [v];
      return ids.map((id) => get(id)).filter(Boolean).map((it) => '<span class="ref">' + esc(it.title || 'Untitled') + '</span>').join(' ');
    }
    default: return esc(formatPlain(field, v));
  }
}

// ---------------------------------------------------------------- behaviour

function wire(host, view, type) {
  host.onclick = (e) => {
    if (e.target.closest('[data-stop]')) return;
    const arch = e.target.closest('[data-arch]');
    if (arch) { patch(view.id, { archetype: arch.dataset.arch }); return; }
    const sortBtn = e.target.closest('[data-sort]');
    if (sortBtn) {
      const cur = (view.source.sort || [])[0] || {};
      const dir = cur.field === sortBtn.dataset.sort && cur.dir === 'asc' ? 'desc' : 'asc';
      patch(view.id, { source: { ...view.source, sort: [{ field: sortBtn.dataset.sort, dir }] } });
      return;
    }
    const openV = e.target.closest('[data-open-view]');
    if (openV) { location.hash = '#v/' + openV.dataset.openView; return; }
    const menu = e.target.closest('[data-view-menu]');
    if (menu) { viewMenu(menu, view, type); return; }
    const add = e.target.closest('[data-add]');
    if (add && type) {
      const values = valuesFromFilters(view);
      const g = groupField(view, type);
      if (add.dataset.addValue !== undefined && g && add.dataset.addValue) values[g.key] = add.dataset.addValue;
      if (add.dataset.addTag && g) values[g.key] = [add.dataset.addTag];
      const r = newRecord(type.id, '', values);
      location.hash = '#r/' + r.id;
      return;
    }
    if (e.target.closest('[data-check]')) return;
    const back = e.target.closest('[data-untrash]');
    if (back) { untrash(back.dataset.untrash); toast('Put back.'); return; }
    const pr = e.target.closest('[data-prio]');
    if (pr) { cyclePriority(type, pr.dataset.prio); return; }
    const open = e.target.closest('[data-open]');
    if (open) location.hash = '#r/' + open.dataset.open;
  };
  host.onkeydown = (e) => {
    const q = e.target.closest && e.target.closest('[data-quick-add]');
    if (q) {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      const title = q.value.trim();
      if (!title || !type) return;
      q.value = '';
      refocus = view.id;
      const box = (type.fields || []).find((f) => f.type === 'checkbox');
      newRecord(type.id, title, { ...valuesFromFilters(view), ...(box ? { [box.key]: false } : {}) });
      // if nothing redraws the view, the cursor simply stays here
      setTimeout(() => { if (refocus === view.id) refocus = null; }, 1000);
      return;
    }
    const open = e.target.closest && e.target.closest('[data-open]');
    if (open && e.key === 'Enter' && open.tagName !== 'BUTTON') location.hash = '#r/' + open.dataset.open;
  };
  host.onchange = (e) => {
    const box = e.target.closest('[data-check]');
    if (box) {
      const r = get(box.dataset.check);
      const row = box.closest('.crow');
      if (row) row.classList.toggle('done', box.checked);
      // a short pause so the circle is seen filling before the item moves
      if (r) setTimeout(() => patch(r.id, { values: checkValues(type, (get(r.id) || r).values, box.dataset.field, box.checked) }), box.checked ? 450 : 0);
    }
  };
  if (!host.dataset.toggleWired) {
    host.dataset.toggleWired = '1';
    host.addEventListener('toggle', (e) => {
      if (!e.target.matches || !e.target.matches('details.done-list')) return;
      const set = e.target.classList.contains('bin-list') ? openBin : openDone;
      if (e.target.open) set.add(host.dataset.view); else set.delete(host.dataset.view);
    }, true);
  }
  wireSwipe(host);
  // drag a card to another column (computer)
  host.ondragstart = (e) => {
    const c = e.target.closest('[data-drag]');
    if (!c) return;
    e.dataTransfer.setData('text/plain', c.dataset.drag);
    e.dataTransfer.effectAllowed = 'move';
    c.classList.add('dragging');
  };
  host.ondragend = (e) => { const c = e.target.closest && e.target.closest('[data-drag]'); if (c) c.classList.remove('dragging'); };
  host.ondragover = (e) => {
    const col = e.target.closest('[data-col]');
    if (!col) return;
    e.preventDefault();
    for (const c of host.querySelectorAll('.col.over')) if (c !== col) c.classList.remove('over');
    col.classList.add('over');
  };
  host.ondragleave = (e) => { const col = e.target.closest('[data-col]'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('over'); };
  host.ondrop = (e) => {
    const col = e.target.closest('[data-col]');
    if (!col || !type) return;
    e.preventDefault();
    col.classList.remove('over');
    const r = get(e.dataTransfer.getData('text/plain'));
    const g = groupField(view, type);
    if (r && g) patch(r.id, { values: { ...(r.values || {}), [g.key]: col.dataset.col || null } });
  };
}

// Slide a checklist item to the left to delete it (into the bin, see
// model.js). Works with a finger and with a mouse; up and down still scrolls.
const SWIPE_START = 12;
function wireSwipe(host) {
  let s = null;
  const reset = (li) => { li.classList.remove('swiping', 'armed'); li.style.removeProperty('--dx'); };
  host.onpointerdown = (e) => {
    if (e.button || s) return;
    const li = e.target.closest('.clist .crow[data-id]');
    if (!li || e.target.closest('input[type=text]')) return;
    s = { li, id: li.dataset.id, x: e.clientX, y: e.clientY, dx: 0, on: false, pid: e.pointerId };
  };
  host.onpointermove = (e) => {
    if (!s || e.pointerId !== s.pid) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.on) {
      if (Math.abs(dy) > SWIPE_START && Math.abs(dy) > Math.abs(dx)) { s = null; return; }   // scrolling
      if (dx > -SWIPE_START || Math.abs(dx) < Math.abs(dy)) return;
      s.on = true;
      s.li.classList.add('swiping');
      try { s.li.setPointerCapture(e.pointerId); } catch (_) { /* fine without */ }
    }
    s.dx = Math.min(0, dx);
    s.li.style.setProperty('--dx', s.dx + 'px');
    s.li.classList.toggle('armed', -s.dx > threshold(s.li));
  };
  const end = (e) => {
    if (!s || e.pointerId !== s.pid) return;
    const { li, id, on, dx } = s;
    s = null;
    if (!on) return;
    // the tap that ends a swipe must not open the item or tick it
    const swallow = (c) => { c.preventDefault(); c.stopPropagation(); };
    host.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => host.removeEventListener('click', swallow, true), 400);
    if (e.type === 'pointerup' && -dx > threshold(li)) {
      li.style.setProperty('--dx', -li.offsetWidth + 'px');
      li.classList.add('gone');
      setTimeout(() => {
        trash(id);
        toast('Deleted. Kept ' + TRASH_DAYS + ' days under “deleted”.', { label: 'Undo', run: () => untrash(id) });
      }, 180);
    } else reset(li);
  };
  host.onpointerup = end;
  host.onpointercancel = end;
}
function threshold(li) { return Math.min(110, li.offsetWidth * 0.35); }

function viewMenu(anchor, view, type) {
  const items = [];
  // Board only shows things; taking a view off Board never touches its items.
  const home = view.page && get(view.page);
  const where = home ? 'It is still on “' + (home.title || 'Untitled') + '”' : 'Nothing is deleted';
  if (view.pinned) items.push({ label: 'Remove from Board', hint: 'Only hides it here', icon: '📌', action: () => {
    patch(view.id, { pinned: false });
    toast('Removed from Board. ' + where + '.', { label: 'Undo', run: () => patch(view.id, { pinned: true }) });
  } });
  else items.push({ label: 'Show on Board', icon: '📌', action: () => { patch(view.id, { pinned: true }); toast('Shown on Board.'); } });
  if (!view.keep) items.push({ label: 'Keep this view', hint: 'It is one-off now', icon: '✓', action: () => { patch(view.id, { keep: true }); toast('Kept.'); } });
  items.push({ label: 'Open on its own', icon: '↗', action: () => { location.hash = '#v/' + view.id; } });
  if (type) {
    const g = groupField(view, type);
    const choices = (type.fields || []).filter((f) => f.type === 'status' || f.type === 'select' || f.type === 'tags');
    if (choices.length > 1 && (view.archetype === 'board')) {
      items.push({ heading: 'Columns by' });
      for (const f of choices) items.push({ label: f.label, icon: g && g.key === f.key ? '•' : '', action: () => patch(view.id, { source: { ...view.source, group: f.key } }) });
    }
  }
  if (type && imageField(type)) {
    const n = missingPictures(type).length;
    if (n) items.push({ label: 'Find pictures', hint: n + ' without one, from Wikipedia', icon: '🖼', action: () => runFindPictures(type) });
  }
  items.push({ heading: '' });
  items.push({ label: 'Rename', icon: '✎', action: () => {
    const t = prompt('Name of this view', view.title || '');
    if (t !== null) patch(view.id, { title: t.trim() });
  } });
  items.push({ label: 'Delete view', hint: 'The items stay', icon: '🗑', danger: true, action: () => {
    if (!confirm('Delete the view “' + (view.title || 'Untitled') + '”? The items in it stay; only this way of showing them goes.')) return;
    const before = get(view.id);
    remove(view.id);
    toast('View deleted.', { label: 'Undo', run: () => put({ ...before }) });
  } });
  openMenu(anchor, items);
}

let finding = false;
async function runFindPictures(type) {
  if (finding) { toast('Already looking for pictures.'); return; }
  finding = true;
  toast('Looking for pictures…');
  try {
    const st = await findPictures(type, (p) => { if (p.done % 25 === 0 && p.done < p.total) toast('Pictures: ' + p.done + ' of ' + p.total + ' looked up, ' + p.found + ' found.'); });
    toast('Found ' + st.found + ' of ' + st.total + ' pictures.' + (st.failed ? ' ' + st.failed + ' lookups failed (offline?).' : ''));
  } finally { finding = false; }
}

// For a type without a view yet: an ad-hoc view object (not saved).
export function defaultViewFor(type) {
  return { kind: 'view', title: type.plural || type.name, archetype: 'table', source: { type: type.id, filter: [], sort: [] }, show: [], keep: true };
}

export function countOf(typeId) { return recordsOf(typeId).length; }
export { shownValues };
