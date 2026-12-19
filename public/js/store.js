import { addDays, addMonths, key, monthKey, monthStart, toDate, today } from './dates.js';
import { DEMO_CALS, demoEvents, demoWeather } from './demo.js';
import { loadWeather } from './weather.js';

const DEFAULTS = {
  theme: 'petrol', custom: '#7a5cc4', weekStart: 0, weekMode: 'blocks', sideWeek: 'list', moreWeather: true, hidden: null, place: null, under: false, dayPlaces: {},
  unit: /US$/i.test(navigator.language) ? 'fahrenheit' : 'celsius',
};
const readSettings = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('dw-settings')) }; } catch { return { ...DEFAULTS }; } };

export const VERSION = 6;
export const state = {
  phase: 'loading', // loading | signedout | unconfigured | ready
  demo: false, view: 'day', date: today(), agendaFrom: today(), agendaDays: 21,
  cals: [], months: new Map(), weather: {}, settings: readSettings(),
  offline: !navigator.onLine, busy: 0, failed: [],
};
let onChange = () => {};
export const subscribe = (fn) => { onChange = fn; };
export const changed = () => { index = null; onChange(); };
export function saveSettings(patch) {
  Object.assign(state.settings, patch);
  try { localStorage.setItem('dw-settings', JSON.stringify(state.settings)); } catch { /* private mode */ }
}

// --- offline copy (IndexedDB) ---
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('daywide', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function kv(mode, fn) {
  try {
    const d = await db();
    return await new Promise((ok, no) => {
      const t = d.transaction('kv', mode), req = fn(t.objectStore('kv'));
      t.oncomplete = () => { d.close(); ok(req?.result); }; t.onerror = () => { d.close(); no(t.error); };
    });
  } catch { return undefined; }
}
const keep = () => !state.demo && kv('readwrite', (s) => s.put({ cals: state.cals, months: [...state.months] }, 'calendar'));

// --- talking to the server ---
let epoch = 0; // bumped on sign-out so late replies are dropped
export class ApiError extends Error { constructor(status, code, message) { super(message || code); this.status = status; this.code = code; } }
export async function api(path, { method = 'GET', body } = {}) {
  let r;
  try {
    r = await fetch(`/api/${path}`, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { 'X-Daywide': '1' } : {}) }, body: body && JSON.stringify(body) });
  } catch { throw new ApiError(0, 'offline', "You're offline."); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error, data.message);
  return data;
}

function fail(e) {
  if (e.code === 'signed_out') { state.phase = 'signedout'; state.months.clear(); state.cals = []; kv('readwrite', (s) => s.clear()); }
  else if (e.code === 'not_configured') state.phase = 'unconfigured';
  else if (e.status === 0) state.offline = true;
  else state.error = e.message;
  changed();
}

export async function start() {
  const saved = await kv('readonly', (s) => s.get('calendar'));
  if (saved?.cals?.length) { state.cals = saved.cals; state.months = new Map(saved.months); state.phase = 'ready'; changed(); }
  await loadCalendars();
}

async function loadCalendars() {
  const mine = epoch;
  try {
    const { calendars } = await api('calendars');
    if (mine !== epoch) return;
    state.offline = false;
    state.cals = calendars.sort((a, b) => b.primary - a.primary || b.canEdit - a.canEdit || a.name.localeCompare(b.name));
    if (!state.settings.hidden) saveSettings({ hidden: calendars.filter((c) => !c.selected && !c.primary).map((c) => c.id) });
    state.phase = 'ready';
    changed(); keep(); refreshWeather();
  } catch (e) {
    if (mine !== epoch) return;
    if (e.status === 0 && state.phase === 'loading') state.phase = 'signedout';
    fail(e);
  }
}

export function startDemo() {
  epoch++;
  Object.assign(state, { demo: true, phase: 'ready', cals: DEMO_CALS, weather: demoWeather(), demoEvents: demoEvents(), offline: false });
  state.settings.hidden ||= [];
  changed();
}

export async function signOut() {
  epoch++;
  if (!state.demo) {
    try { await api('auth/logout', { method: 'POST' }); } catch (e) { if (e.status === 0) throw e; }
    await kv('readwrite', (s) => s.clear());
  }
  state.settings.hidden = null; saveSettings({});
  Object.assign(state, { demo: false, phase: 'signedout', cals: [], months: new Map(), weather: {}, view: 'day', date: today() });
  changed();
}

const FRESH = 120_000;
const loading = new Set();
// Loads whole months, so moving around mostly needs no waiting.
export async function ensure(from, to, force = false) {
  if (state.phase !== 'ready' || state.demo || !state.cals.length) return;
  const want = [];
  for (let m = monthStart(from); m <= to; m = addMonths(m, 1)) {
    const k = monthKey(m), have = state.months.get(k);
    if (!loading.has(k) && (force || !have || Date.now() - have.at > FRESH)) want.push(k);
  }
  if (!want.length || (state.offline && !force && !navigator.onLine)) return;
  const mine = epoch;
  want.forEach((k) => loading.add(k));
  state.busy++;
  try {
    await Promise.all(want.map(async (k) => {
      const q = new URLSearchParams({ from: toDate(`${k}-01`).toISOString(), to: toDate(addMonths(`${k}-01`, 1)).toISOString() });
      state.cals.forEach((c) => q.append('cal', c.id));
      const { events, failed } = await api(`events?${q}`);
      if (mine !== epoch) return;
      const old = state.months.get(k)?.events || [];
      state.months.set(k, { at: Date.now(), events: [...events, ...old.filter((e) => failed.includes(e.cal))] });
      state.failed = failed; state.offline = false; state.error = null;
    }));
    if (mine === epoch) {
      // Keep a year or so; drop the months furthest from today.
      const near = [...state.months.keys()].sort((a, b) => Math.abs(toDate(`${a}-01`) - Date.now()) - Math.abs(toDate(`${b}-01`) - Date.now()));
      near.slice(18).forEach((k) => { if (!want.includes(k)) state.months.delete(k); });
      keep();
    }
  } catch (e) {
    if (mine === epoch) { want.forEach((k) => { const h = state.months.get(k); if (h) h.at = Date.now() - FRESH + 30_000; }); fail(e); }
  } finally {
    want.forEach((k) => loading.delete(k)); state.busy--;
    if (mine === epoch) changed();
  }
}
export const isLoaded = (k) => state.demo || state.months.has(monthKey(k));

let weatherRun = 0;
export async function refreshWeather() {
  const { place, unit } = state.settings;
  if (state.demo) return;
  const mine = ++weatherRun, first = addDays(today(), -6), last = addDays(today(), 15);
  const trips = Object.entries(state.settings.dayPlaces).filter(([k]) => k >= first && k <= last);
  const spot = (p) => `${p.lat},${p.lon}`, places = new Map([...(place ? [place] : []), ...trips.map((t) => t[1])].map((p) => [spot(p), p]));
  const got = new Map();
  await Promise.all([...places].map(async ([id, p]) => { try { got.set(id, await loadWeather(p, unit)); } catch { /* handled below */ } }));
  if (mine !== weatherRun || state.demo) return;
  const days = place ? { ...(got.get(spot(place)) || Object.fromEntries(Object.entries(state.weather).filter(([, w]) => w.at === spot(place)))) } : {};
  for (const k in days) days[k] = { ...days[k], at: spot(place) };
  for (const [k, p] of trips) {
    // A day set to another place never shows home's weather, even if that place can't be loaded.
    const old = state.weather[k], w = got.get(spot(p))?.[k] || (old?.at === spot(p) ? old : null);
    if (w) days[k] = { ...w, at: spot(p) }; else delete days[k];
  }
  state.weather = days;
  changed();
}

// --- weather somewhere else on some days, such as a trip ---
export const placeOn = (k) => state.settings.dayPlaces[k] || state.settings.place;
// The run of days around k that share its place.
export function tripAround(k) {
  const p = state.settings.dayPlaces[k];
  if (!p) return null;
  const same = (d) => { const q = state.settings.dayPlaces[d]; return q && q.lat === p.lat && q.lon === p.lon; };
  let from = k, to = k;
  while (same(addDays(from, -1))) from = addDays(from, -1);
  while (same(addDays(to, 1))) to = addDays(to, 1);
  return { from, to, place: p };
}
export function trips() {
  const out = [];
  for (const k of Object.keys(state.settings.dayPlaces).sort()) if (k >= today() && !out.some((t) => t.from <= k && t.to >= k)) out.push(tripAround(k));
  return out;
}
export function setTrip(from, to, place, was) {
  const days = { ...state.settings.dayPlaces }, old = addDays(today(), -30);
  if (was) for (let k = was.from; k <= was.to; k = addDays(k, 1)) delete days[k];
  if (place) for (let k = from; k <= to; k = addDays(k, 1)) days[k] = place;
  for (const k in days) if (k < old) delete days[k];
  saveSettings({ dayPlaces: days });
  changed();
  return refreshWeather();
}

// --- events, ready to draw ---
export const EVENT_COLORS = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
let index = null;

function normalise(e, cal) {
  const allDay = !!e.start.date;
  const s = allDay ? toDate(e.start.date) : new Date(e.start.dateTime);
  const end = allDay ? toDate(e.end.date) : new Date(e.end.dateTime);
  const last = allDay ? addDays(e.end.date, -1) : key(end > s ? new Date(end - 1) : end);
  const first = key(s);
  return {
    uid: `${e.cal}|${e.id}`, raw: e, cal, title: e.summary || (e.summary === undefined && !cal.canEdit ? 'Busy' : 'Untitled'), allDay, s, e: end,
    first, last: last < first ? first : last, span: allDay || last > first, color: EVENT_COLORS[e.colorId] || cal.color, also: [],
    declined: e.attendees?.some((a) => a.self && a.responseStatus === 'declined'),
    canEdit: cal.canEdit && (!e.eventType || e.eventType === 'default') && (!e.attendees?.length || e.organizer?.self || e.guestsCanModify),
  };
}

export function compose(raw) {
  const cals = new Map(state.cals.map((c) => [c.id, c])), hidden = new Set(state.settings.hidden || []), seen = new Set(), merged = new Map();
  for (const list of raw) for (const e of list) {
    const cal = cals.get(e.cal), id = `${e.cal}|${e.id}`;
    if (!cal || hidden.has(e.cal) || seen.has(id) || e.eventType === 'workingLocation') continue;
    seen.add(id);
    const ev = normalise(e, cal), same = e.iCalUID && `${e.iCalUID}|${ev.s.getTime()}`;
    const twin = same && merged.get(same);
    // The same invitation on two calendars is shown once.
    if (twin) {
      const [a, b] = !twin.canEdit && ev.canEdit || !twin.cal.primary && ev.cal.primary ? [ev, twin] : [twin, ev];
      a.also = [...a.also, ...b.also, b.cal]; merged.set(same, a);
    } else merged.set(same || id, ev);
  }
  return [...merged.values()].sort((a, b) => b.allDay - a.allDay || a.s - b.s || b.e - a.e || a.title.localeCompare(b.title));
}
export const savedLists = () => (state.demo ? [state.demoEvents] : [...state.months.values()].map((m) => m.events));
const all = () => (index ||= compose(savedLists()));
export const eventsIn = (from, to) => all().filter((e) => e.first <= to && e.last >= from);
export const findEvent = (uid) => all().find((e) => e.uid === uid);
let edited = () => {};
export const onEdited = (fn) => { edited = fn; };

// --- changes ---
export async function saveEvent({ cal, id, body, notify, from, to, also }) {
  if (state.demo) {
    if (id) Object.assign(state.demoEvents.find((e) => e.id === id), body);
    else state.demoEvents.push({ ...body, id: `n${Date.now()}`, cal, organizer: { self: true } });
    changed(); return edited();
  }
  const q = new URLSearchParams({ cal, ...(id ? { id } : {}), ...(notify ? { notify: '1' } : {}) });
  await api(`events?${q}`, { method: id ? 'PATCH' : 'POST', body });
  if (id) forget((e) => e.cal === cal && e.id === id);
  await reload(from, to, also);
}
export async function deleteEvent({ cal, id, notify, from, to, also }) {
  if (state.demo) { state.demoEvents = state.demoEvents.filter((e) => e.id !== id); changed(); return edited(); }
  await api(`events?${new URLSearchParams({ cal, id, ...(notify ? { notify: '1' } : {}) })}`, { method: 'DELETE' });
  forget((e) => e.cal === cal && (e.id === id || e.recurringEventId === id));
  await reload(from, to, also);
}
// A change may touch other weeks (a series, say), so every other month is marked stale too.
async function reload(from, to, also) {
  state.months.forEach((m) => { m.at = 0; });
  await Promise.all([ensure(from, to, true), ...(also && (also < from || also > to) ? [ensure(also, also, true)] : [])]);
  edited();
}
const forget = (test) => state.months.forEach((m) => { m.events = m.events.filter((e) => !test(e)); });
