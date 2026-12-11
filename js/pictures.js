// Find pictures: fills an empty image field of records with a picture from
// Wikipedia (the lead image of the best matching article; for films and
// series that is usually the poster or cover). Runs in the browser, needs no
// key: the Wikipedia API allows calls from web pages (origin=*).
//
// The search uses the record's title, plus its year and the label of its
// first select/status value when it has them ("Title 2015 Movie"), so a
// common title finds the right article.

import { get, patch } from './data.js';
import { recordsOf, valueOf, optionsOf } from './model.js';

const API = 'https://en.wikipedia.org/w/api.php';
const AT_ONCE = 4;

export function imageField(type) {
  return (type && (type.fields || []).find((f) => f.type === 'image')) || null;
}

// Records of the type whose image field is still empty.
export function missingPictures(type) {
  const f = imageField(type);
  if (!f) return [];
  return recordsOf(type.id).filter((r) => !r.trashedAt && !valueOf(r, f.key));
}

export function searchText(type, r) {
  const parts = [String(r.title || '').trim()];
  for (const f of type.fields || []) {
    const v = valueOf(r, f.key);
    if (v == null || v === '') continue;
    if (f.key === 'year' || (f.type === 'number' && /year/i.test(f.label || f.key))) parts.push(String(v));
  }
  const sel = (type.fields || []).find((f) => f.type === 'select' && valueOf(r, f.key));
  if (sel) {
    const o = optionsOf(sel).find((x) => x.key === valueOf(r, sel.key));
    if (o && o.label) parts.push(o.label);
  }
  return parts.filter(Boolean).join(' ');
}

// One lookup: the picture address, or '' when none is found.
export async function lookPicture(text, fetchFn = fetch) {
  const url = API + '?action=query&format=json&origin=*&generator=search&gsrlimit=3&gsrnamespace=0' +
    '&prop=pageimages&piprop=thumbnail&pithumbsize=500&pilicense=any&gsrsearch=' + encodeURIComponent(text);
  const res = await fetchFn(url);
  if (!res.ok) throw new Error('Wikipedia answered ' + res.status);
  const data = await res.json();
  const pages = Object.values((data.query && data.query.pages) || {}).sort((a, b) => (a.index || 0) - (b.index || 0));
  const hit = pages.find((p) => p.thumbnail && p.thumbnail.source);
  return hit ? hit.thumbnail.source : '';
}

// Fills the pictures of every record of the type that has none.
// onProgress({ done, total, found }) after each one. Returns the last counts.
export async function findPictures(type, onProgress = () => {}, fetchFn = fetch) {
  const f = imageField(type);
  const todo = missingPictures(type);
  const st = { done: 0, total: todo.length, found: 0, failed: 0 };
  let next = 0;
  async function worker() {
    while (next < todo.length) {
      const r = todo[next++];
      try {
        const src = await lookPicture(searchText(type, r), fetchFn);
        const cur = get(r.id);
        if (src && cur && !valueOf(cur, f.key)) {
          patch(r.id, { values: { ...(cur.values || {}), [f.key]: src } });
          st.found++;
        }
      } catch { st.failed++; }
      st.done++;
      onProgress({ ...st });
    }
  }
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, worker));
  return st;
}
