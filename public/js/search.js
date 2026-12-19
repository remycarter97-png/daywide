// Finding events by words, guests, place, notes and dates.
// Saved months are searched straight away. Google then searches the rest, and
// because it can't limit words to one field, the same checks run on its answers.
import * as D from './dates.js';
import { icon } from './icons.js';
import { api, changed, compose, savedLists, state } from './store.js';
import { cls, dots, esc, paint, plain, when } from './views.js';

const EMPTY = { text: '', who: '', place: '', notes: '', from: '', to: '' };
export const search = { ...EMPTY, remote: [], busy: false, error: '', more: false, open: new Set(), limit: 60 };
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (s) => fold(s).split(/\s+/).filter(Boolean);
const has = (hay, q) => { const h = fold(hay); return words(q).every((w) => h.includes(w)); };
const people = (r) => [...(r.attendees || []).filter((a) => !a.resource), ...(r.organizer ? [r.organizer] : [])];
const names = (r) => people(r).map((a) => `${a.displayName || ''} ${a.email || ''}`).join(' \n ');
const active = () => ['text', 'who', 'place', 'notes', 'from', 'to'].some((k) => search[k].trim());

// Blank dates mean a year either side of today, or of the date that is filled in.
export function span() {
  const now = D.today();
  const from = search.from || D.addMonths(search.to && search.to < now ? search.to : now, -12);
  const to = search.to || D.addMonths(search.from && search.from > now ? search.from : now, 12);
  return [from, to];
}

const matches = (e) => {
  const r = e.raw, notes = plain(r.description);
  return has(`${e.title} \n ${r.location || ''} \n ${notes} \n ${names(r)}`, search.text)
    && has(names(r), search.who) && has(r.location, search.place) && has(notes, search.notes);
};

let found = [];
export const findResult = (uid) => found.find((e) => e.uid === uid);
function collect() {
  if (!active()) return (found = []);
  const [from, to] = span();
  found = compose([search.remote, ...savedLists()]).filter((e) => e.first <= to && e.last >= from && matches(e));
  return found;
}

// People and places from saved events, offered as you type.
function suggestions() {
  const who = new Map(), places = new Set();
  for (const list of savedLists()) for (const e of list) {
    for (const a of people(e)) if (!a.self && a.email && !/calendar\.google\.com$/.test(a.email) && (!who.get(a.email) || a.displayName)) who.set(a.email, a.displayName || '');
    if (e.location) places.add(e.location);
  }
  return { who: [...who], places: [...places] };
}

let run = 0, timer = 0;
export function runSearch(wait = 0) {
  clearTimeout(timer);
  const mine = ++run;
  search.limit = 60;
  if (!active() || state.demo) { Object.assign(search, { remote: [], busy: false, error: '', more: false }); return changed(); }
  search.busy = true; search.error = ''; changed();
  timer = setTimeout(async () => {
    const [from, to] = span();
    if (from > to) { Object.assign(search, { busy: false, remote: [] }); return changed(); }
    // Short ranges come back whole, so parts of words match too.
    const whole = D.dayDiff(from, to) <= 45;
    const rest = [search.text, search.place, search.notes].join(' ').trim(), asks = new Set();
    if (whole) asks.add('');
    else {
      asks.add(`${rest} ${search.who}`.trim());
      // A first name may only appear in someone's address, so ask for matching addresses as well.
      if (search.who.trim()) suggestions().who.filter(([mail, name]) => has(`${name} ${mail}`, search.who)).slice(0, 3).forEach(([mail]) => asks.add(`${rest} ${mail}`.trim()));
    }
    const hidden = state.settings.hidden || [], cals = state.cals.filter((c) => !hidden.includes(c.id));
    const jobs = cals.flatMap((c) => [...asks].map((find) => api(`events?${new URLSearchParams({ cal: c.id, find, from: D.toDate(from).toISOString(), to: D.toDate(D.addDays(to, 1)).toISOString() })}`)));
    const done = await Promise.allSettled(jobs);
    if (mine !== run) return;
    const ok = done.filter((d) => d.status === 'fulfilled').map((d) => d.value), bad = done.find((d) => d.status === 'rejected')?.reason;
    Object.assign(search, {
      busy: false, remote: ok.flatMap((d) => d.events), more: ok.some((d) => d.more),
      error: !bad ? '' : bad.status === 0 ? "You're offline, so this only covers events saved on this device." : bad.code === 'signed_out' ? 'Google signed you out. Sign in again to search everything.' : ok.length ? "Some calendars couldn't be searched, so results may be missing." : "Google couldn't be searched just now, so this only covers events saved on this device.",
    });
    changed();
  }, wait);
}

const row = (e, again) => {
  const r = e.raw, notes = plain(r.description).replace(/\s+/g, ' '), q = words(search.notes || search.text)[0];
  let bit = '';
  if (q && !fold(e.title).includes(q) || search.notes.trim()) {
    const at = fold(notes).indexOf(q);
    if (at >= 0) bit = `${at > 30 ? '…' : ''}${notes.slice(Math.max(0, at - 30), at + 90)}${notes.length > at + 90 ? '…' : ''}`;
  }
  const guests = (r.attendees || []).filter((a) => !a.self && !a.resource).map((a) => a.displayName || a.email);
  return `<div class="hit"><button class="hit-ev${cls(e)}" style="${paint(e)}" data-act="open" data-arg="${esc(e.uid)}">
    <span class="hit-day"><b>${D.fmt(e.first, { month: 'short', day: 'numeric' })}</b>${D.weekday(e.first, 'short')}${e.first.slice(0, 4) !== D.today().slice(0, 4) ? ` ${e.first.slice(0, 4)}` : ''}</span><i class="bar"></i>
    <span class="hit-text"><span class="t">${esc(e.title)}${dots(e)}</span><span class="m">${when(e)}${r.location ? `, ${esc(r.location.split(/\n|,/)[0])}` : ''}</span>${guests.length ? `<span class="m">With ${esc(guests.slice(0, 3).join(', '))}${guests.length > 3 ? ` and ${guests.length - 3} more` : ''}</span>` : ''}${bit ? `<span class="m">${esc(bit)}</span>` : ''}</span></button>
    ${again ? `<button class="again" data-act="dates" data-arg="${esc(r.recurringEventId)}" aria-expanded="${search.open.has(r.recurringEventId)}">${search.open.has(r.recurringEventId) ? 'Hide other dates' : `${again} other date${again === 1 ? '' : 's'}`}</button>` : ''}</div>`;
};

// A repeating event is listed once, with its other dates behind a button.
function group(list) {
  const out = [], seen = new Map();
  for (const e of list) {
    const id = e.raw.recurringEventId;
    if (!id) { out.push({ e, rest: [] }); continue; }
    if (seen.has(id)) seen.get(id).rest.push(e); else { const g = { e, rest: [] }; seen.set(id, g); out.push(g); }
  }
  return out;
}

export function results() {
  if (!active()) return `<p class="none">Search by any words, or use the filters on their own.</p>`;
  const [from, to] = span();
  if (from > to) return '<p class="err">The last date is before the first. Choose a later one.</p>';
  const list = collect(), now = D.today();
  const next = list.filter((e) => e.last >= now).sort((a, b) => a.s - b.s), past = list.filter((e) => e.last < now).sort((a, b) => b.s - a.s);
  let left = search.limit, total = 0;
  const section = (name, evs) => {
    const gs = group(evs); total += gs.length;
    const shown = gs.slice(0, Math.max(0, left)); left -= shown.length;
    return shown.length ? `<h3>${name}</h3>${shown.map((g) => row(g.e, g.rest.length) + (search.open.has(g.e.raw.recurringEventId) ? g.rest.slice(0, 100).map((e) => row(e, 0)).join('') : '')).join('')}` : '';
  };
  const html = section('Coming up', next) + section('Past', past), year = { month: 'short', day: 'numeric', year: 'numeric' };
  return `<p class="found-count" role="status">${search.busy ? `Searching${list.length ? `, ${list.length} so far` : ''}` : `${list.length || 'No'} event${list.length === 1 ? '' : 's'}`}, ${D.fmt(from, year)} to ${D.fmt(to, year)}</p>
    ${search.error ? `<p class="notice">${search.error}</p>` : ''}${search.more && !search.busy ? '<p class="notice">There are too many matches to check them all. Add a word or shorten the dates.</p>' : ''}
    ${html}${total > search.limit ? '<button class="btn" data-act="morehits">Show more</button>' : ''}
    ${!list.length && !search.busy ? '<p class="none">Try a whole word, fewer filters or different dates.</p>' : ''}`;
}

export function searchPage(filtersOpen) {
  const { who, places } = suggestions(), v = (k) => esc(search[k]);
  return `<div class="search"><form class="s-form" role="search" autocomplete="off">
      <label class="s-main"><span class="sr">Search events</span>${icon.search}<input name="text" type="search" value="${v('text')}" placeholder="Search events" enterkeyhint="search"></label>
      <details ${filtersOpen || ['who', 'place', 'notes', 'from', 'to'].some((k) => search[k]) ? 'open' : ''}><summary>Filters</summary><div class="s-filters">
        <label>Invited<input name="who" list="s-who" value="${v('who')}" placeholder="Name or email" autocapitalize="off"></label>
        <label>Location<input name="place" list="s-place" value="${v('place')}"></label>
        <label>Description<input name="notes" value="${v('notes')}"></label>
        <div class="pair"><label>From<input type="date" name="from" value="${v('from')}"></label><label>To<input type="date" name="to" value="${v('to')}"></label></div>
        <button type="button" class="btn" data-act="clearsearch">Clear</button></div></details>
      <datalist id="s-who">${who.slice(0, 200).map(([mail, name]) => `<option value="${esc(name || mail)}">${name ? esc(mail) : ''}</option>`).join('')}</datalist>
      <datalist id="s-place">${places.slice(0, 200).map((p) => `<option value="${esc(p.replace(/\n/g, ', '))}"></option>`).join('')}</datalist></form>
    <div id="hits" data-scroll="hits">${results()}</div></div>`;
}

export function listen(app) {
  const read = (t) => t.form?.matches('.s-form') && t.name in EMPTY;
  app.addEventListener('input', (e) => { if (read(e.target)) { search[e.target.name] = e.target.value; runSearch(e.target.type === 'date' ? 0 : 500); } });
  app.addEventListener('submit', (e) => { if (e.target.matches('.s-form')) { e.preventDefault(); document.activeElement?.blur(); runSearch(); } });
}
export const forgetSearch = () => { run++; clearTimeout(timer); found = []; Object.assign(search, EMPTY, { remote: [], busy: false, error: '', more: false, open: new Set() }); };
export function clearSearch() { Object.assign(search, EMPTY, { open: new Set() }); runSearch(); }
