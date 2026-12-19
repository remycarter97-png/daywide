import * as D from './dates.js';
import { canGoUnder, isUnder, screenInfo, stopUnder, tryUnder } from './duo.js';
import { icon } from './icons.js';
import { VERSION, api, deleteEvent, findEvent, saveEvent, saveSettings, setTrip, signOut, state, refreshWeather, changed, tripAround, trips } from './store.js';
import { THEMES, applyTheme } from './themes.js';
import { findResult } from './search.js';
import { esc, plain, when } from './views.js';
import { findPlace, herePlace } from './weather.js';

const sheet = document.getElementById('sheet'), $ = (s) => sheet.querySelector(s);
let toastTimer;
export function toast(msg, ms = 4000) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), ms);
}
const show = (html) => { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; };
export const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('[data-close]')) closeSheet(); });
const head = (title) => `<header class="s-head"><h2 id="sheet-title">${title}</h2><button type="button" class="ib" data-close aria-label="Close">${icon.close}</button></header>`;

const https = (u) => (/^https:\/\//.test(u || '') ? esc(u) : '');
let showDay = () => {};
export const onShowDay = (fn) => { showDay = fn; };
const visible = () => [D.addDays(D.monthStart(state.date), -7), D.addDays(D.addMonths(D.monthStart(state.date), 1), 7)];

async function run(button, label, work) {
  const form = $('.err'), old = button.textContent;
  form.textContent = ''; button.disabled = true; button.textContent = label;
  try { await work(); return true; } catch (e) {
    form.textContent = e.status === 0 ? "You're offline, so nothing was changed. Try again when you're connected." : e.status === 403 ? "You don't have permission to change this event." : e.status === 404 || e.status === 410 ? 'This event is no longer on the calendar.' : `Google didn't accept the change. ${e.message || ''}`;
    button.disabled = false; button.textContent = old; return false;
  }
}

export function openEvent(uid) {
  const searching = state.view === 'search', e = (searching && findResult(uid)) || findEvent(uid);
  if (!e) return;
  const r = e.raw, guests = (r.attendees || []).filter((a) => !a.resource), people = { accepted: 'Going', declined: 'Not going', tentative: 'Maybe' };
  const day = e.first === e.last ? D.fmt(e.first, { weekday: 'long', month: 'long', day: 'numeric' }) : D.spanLabel(e.first, e.last);
  const time = e.allDay ? 'All day' : e.first === e.last ? when(e) : `${D.fmt(e.first, { month: 'short', day: 'numeric' })}, ${D.time(e.s)} to ${D.fmt(D.key(e.e), { month: 'short', day: 'numeric' })}, ${D.time(e.e)}`;
  show(`${head(esc(e.title))}
    <p class="lead">${day}<br>${time}${r.recurringEventId ? '<br>Part of a repeating series' : ''}</p>
    <dl>${r.location ? `<dt>Where</dt><dd>${/^https:\/\/\S+$/.test(r.location) ? `<a href="${https(r.location)}" target="_blank" rel="noopener">${esc(r.location)}</a>` : `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.location)}" target="_blank" rel="noopener">${esc(r.location)}</a>`}</dd>` : ''}
      ${https(r.hangoutLink) ? `<dt>Call</dt><dd><a href="${https(r.hangoutLink)}" target="_blank" rel="noopener">Join Google Meet</a></dd>` : ''}
      ${r.description ? `<dt>Notes</dt><dd class="notes">${esc(plain(r.description))}</dd>` : ''}
      ${guests.length ? `<dt>Guests</dt><dd>${guests.slice(0, 30).map((g) => `<div>${esc(g.displayName || g.email)}<small>${people[g.responseStatus] || 'No reply yet'}</small></div>`).join('')}</dd>` : ''}
      <dt>Calendar</dt><dd>${[e.cal, ...e.also].map((c) => `<div><i class="dot" style="--c:${esc(c.color)}"></i>${esc(c.name)}</div>`).join('')}</dd></dl>
    <p class="err" role="alert"></p>
    <div class="actions">${e.canEdit ? '<button class="btn main" data-do="edit">Edit</button><button class="btn" data-do="delete">Delete</button>' : '<p class="hint">You can only view this event.</p>'}
      ${searching ? `<button class="btn" data-close data-day="${e.first}">Show on calendar</button>` : ''}${https(r.htmlLink) ? `<a class="btn" href="${https(r.htmlLink)}" target="_blank" rel="noopener">Open in Google</a>` : ''}</div>`);
  if (searching) $('[data-day]').onclick = () => showDay(e.first);
  if (!e.canEdit) return;
  $('[data-do=edit]').onclick = () => editEvent({ e });
  $('[data-do=delete]').onclick = () => confirmDelete(e, guests.length > 0);
}

const notifyBox = (verb) => `<label class="check"><input type="checkbox" name="notify" checked> Email guests about ${verb}</label>`;

function confirmDelete(e, guests) {
  const series = e.raw.recurringEventId;
  show(`${head(`Delete "${esc(e.title)}"?`)}<p class="lead">${D.fmt(e.first, { weekday: 'long', month: 'long', day: 'numeric' })}. It will be removed from ${esc(e.cal.name)}${e.cal.primary ? '' : ' for everyone who shares that calendar'}.</p>
    ${guests ? notifyBox('the cancellation') : ''}<p class="err" role="alert"></p>
    <div class="actions"><button class="btn danger" data-id="${esc(e.raw.id)}">${series ? 'Delete this one' : 'Delete event'}</button>
    ${series ? `<button class="btn danger" data-id="${esc(series)}">Delete the whole series</button>` : ''}<button class="btn" data-close>Keep it</button></div>`);
  sheet.querySelectorAll('[data-id]').forEach((b) => {
    b.onclick = async () => {
      const [from, to] = visible();
      if (await run(b, 'Deleting', () => deleteEvent({ cal: e.raw.cal, id: b.dataset.id, notify: $('[name=notify]')?.checked, from, to, also: e.first }))) { closeSheet(); toast('Event deleted'); }
    };
  });
}

const REPEAT = [['', 'Never'], ['DAILY', 'Every day'], ['WEEKDAYS', 'Every weekday'], ['WEEKLY', 'Every week'], ['MONTHLY', 'Every month'], ['YEARLY', 'Every year']];

export function editEvent({ e, day = state.date, hm }) {
  const cals = state.cals.filter((c) => c.canEdit);
  if (!cals.length) return toast("None of your calendars allow adding events");
  const now = new Date(), next = `${String(Math.min(22, now.getHours() + 1)).padStart(2, '0')}:00`;
  const start = hm || (day === D.today() ? next : '09:00');
  const v = e ? { title: e.raw.summary || '', allDay: e.allDay, d1: e.first, d2: e.allDay ? e.last : D.key(e.e), t1: e.allDay ? '09:00' : D.timeInput(e.s), t2: e.allDay ? '10:00' : D.timeInput(e.e), loc: e.raw.location || '', notes: plain(e.raw.description) }
    : { title: '', allDay: false, d1: day, t1: start, ...(() => { const x = D.at(day, start); x.setMinutes(x.getMinutes() + 60); return { d2: D.key(x), t2: D.timeInput(x) }; })(), loc: '', notes: '' };
  const series = e?.raw.recurringEventId, guests = e?.raw.attendees?.some((a) => !a.self);
  show(`<form novalidate>${head(e ? 'Edit event' : 'New event')}
    <label>Title<input name="title" value="${esc(v.title)}" autocomplete="off" ${e ? '' : 'autofocus'}></label>
    <label class="check"><input type="checkbox" name="allDay" ${v.allDay ? 'checked' : ''}> All day</label>
    <div class="pair"><label>Starts<input type="date" name="d1" value="${v.d1}" required></label><label class="timed"><span class="sr">Start time</span><input type="time" name="t1" value="${v.t1}" required></label></div>
    <div class="pair"><label>Ends<input type="date" name="d2" value="${v.d2}" required></label><label class="timed"><span class="sr">End time</span><input type="time" name="t2" value="${v.t2}" required></label></div>
    ${e ? '' : `<div class="pair"><label>Calendar<select name="cal">${cals.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>
    <label>Repeats<select name="repeat">${REPEAT.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label></div>`}
    <label>Location<input name="loc" value="${esc(v.loc)}" autocomplete="off"></label>
    <label>Notes<textarea name="notes" rows="3">${esc(v.notes)}</textarea></label>
    ${series ? '<fieldset><legend>Change</legend><label class="check"><input type="radio" name="scope" value="one" checked> Only this event</label><label class="check"><input type="radio" name="scope" value="all"> Every event in the series</label></fieldset>' : ''}
    ${guests ? notifyBox('the change') : ''}
    <p class="err" role="alert"></p>
    <div class="actions"><button class="btn main">${e ? 'Save changes' : 'Add event'}</button><button type="button" class="btn" data-close>Cancel</button></div></form>`);
  const form = $('form'), f = form.elements;
  const sync = () => form.classList.toggle('all-day', f.allDay.checked);
  sync(); f.allDay.onchange = sync;
  // Moving the start keeps the length.
  let was = D.at(v.d1, v.t1);
  const moved = () => {
    if (!f.d1.value || !f.t1.value || !f.d2.value || !f.t2.value) return;
    const s = D.at(f.d1.value, f.t1.value), end = new Date(D.at(f.d2.value, f.t2.value).getTime() + (s - was));
    was = s; f.d2.value = D.key(end); f.t2.value = D.timeInput(end);
  };
  f.d1.onchange = moved; f.t1.onchange = moved;
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    const err = $('.err'), allDay = f.allDay.checked, [d1, d2, t1, t2] = ['d1', 'd2', 't1', 't2'].map((k) => f[k].value);
    if (!d1 || !d2 || (!allDay && (!t1 || !t2))) { err.textContent = 'Fill in when it starts and ends.'; return; }
    if (allDay ? d2 < d1 : D.at(d2, t2) < D.at(d1, t1)) { err.textContent = 'The end is before the start. Choose a later end.'; f.d2.focus(); return; }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const times = allDay ? { start: { date: d1, dateTime: null, timeZone: null }, end: { date: D.addDays(d2, 1), dateTime: null, timeZone: null } }
      : { start: { dateTime: D.wall(D.at(d1, t1)), timeZone: zone, date: null }, end: { dateTime: D.wall(D.at(d2, t2)), timeZone: zone, date: null } };
    const timesChanged = !e || allDay !== v.allDay || d1 !== v.d1 || d2 !== v.d2 || (!allDay && (t1 !== v.t1 || t2 !== v.t2));
    const body = {};
    if (!e || f.title.value !== v.title) body.summary = f.title.value.trim();
    if (f.loc.value !== v.loc) body.location = f.loc.value.trim();
    if (f.notes.value !== v.notes) body.description = f.notes.value;
    const wholeSeries = series && f.scope.value === 'all';
    if (timesChanged && wholeSeries) {
      if (allDay !== v.allDay || d1 !== v.d1) { err.textContent = 'A whole series can change time here, but not day. Choose "Only this event", or change the series in Google Calendar.'; return; }
    } else if (timesChanged) Object.assign(body, state.demo ? { start: allDay ? { date: d1 } : { dateTime: D.at(d1, t1).toISOString() }, end: allDay ? { date: D.addDays(d2, 1) } : { dateTime: D.at(d2, t2).toISOString() } } : times);
    if (!e && f.repeat.value) body.recurrence = [f.repeat.value === 'WEEKDAYS' ? 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' : `RRULE:FREQ=${f.repeat.value}`];
    if (e && !Object.keys(body).length && !timesChanged) return closeSheet();
    const ok = await run($('.main'), 'Saving', async () => {
      const cal = e ? e.raw.cal : f.cal.value;
      if (wholeSeries && timesChanged) Object.assign(body, await shiftSeries(cal, series, v, { d1, d2, t1, t2, allDay }));
      if (!e) { state.date = d1; }
      const [from, to] = visible();
      await saveEvent({ cal, id: wholeSeries ? series : e?.raw.id, body, notify: f.notify?.checked, from, to, also: e?.first });
    });
    if (ok) { closeSheet(); toast(e ? 'Changes saved' : 'Event added'); }
  };
}

// Moves a series by the same amount as the edited event, in the series' own time zone.
export async function shiftSeries(cal, id, was, now) {
  const master = await api(`events?${new URLSearchParams({ cal, id })}`);
  const utc = (k, hm) => Date.parse(`${k}T${hm}:00Z`);
  const shift = (edge, by) => {
    if (edge.date) return { date: D.addDays(edge.date, Math.round(by / 864e5)) };
    return { dateTime: new Date(Date.parse(`${edge.dateTime.slice(0, 19)}Z`) + by).toISOString().slice(0, 19), timeZone: edge.timeZone };
  };
  const zero = (k, hm) => utc(k, now.allDay ? '00:00' : hm);
  return { start: shift(master.start, zero(now.d1, now.t1) - zero(was.d1, was.t1)), end: shift(master.end, zero(now.d2, now.t2) - zero(was.d2, was.t2)) };
}

const rangeText = (a, b) => (a === b ? D.fmt(a, { weekday: 'long', month: 'long', day: 'numeric' }) : D.spanLabel(a, b));
async function cityResults(q, out, pick) {
  if (!q) return;
  out.innerHTML = '<p>Searching</p>';
  try {
    const list = await findPlace(q);
    out.innerHTML = list.length ? list.map((p, i) => `<button type="button" class="btn" data-i="${i}">${esc(p.label)}</button>`).join('') : `<p>No city called "${esc(q)}". Check the spelling.</p>`;
    out.querySelectorAll('button').forEach((b) => { b.onclick = () => { const { label, ...place } = list[b.dataset.i]; pick(place); }; });
  } catch { out.innerHTML = '<p>City search needs a connection. Try again when you\'re online.</p>'; }
}

// Weather for somewhere else on one day or a whole trip.
export function openPlace(day) {
  const was = tripAround(day), home = state.settings.place;
  show(`${head(was ? `Weather in ${esc(was.place.name.split(',')[0])}` : 'Weather somewhere else')}
    <p class="lead">Going away? Set the dates, then choose the city.</p>
    <div class="pair dates"><label>From<input type="date" name="from" value="${was?.from || day}"></label><label>To<input type="date" name="to" value="${was?.to || day}"></label></div>
    <form class="find"><label>City<input name="q" autocomplete="off" enterkeyhint="search" value="${was ? esc(was.place.name.split(',')[0]) : ''}"></label><button class="btn main">Search</button></form>
    <div class="found" aria-live="polite"></div><p class="err" role="alert"></p>
    ${was ? `<div class="actions"><button class="btn" data-do="dates">Save new dates</button><button class="btn" data-do="clear">${home ? `Go back to ${esc(home.name)}` : 'Remove this place'}</button></div>` : ''}
    <p class="hint">Forecasts reach about 16 days ahead. For a later trip, the weather fills in as it gets closer.</p>`);
  const from = $('[name=from]'), to = $('[name=to]');
  from.onchange = () => { if (from.value && to.value < from.value) to.value = from.value; };
  const save = (place) => {
    const a = from.value, b = to.value, err = $('.err');
    if (!a || !b) { err.textContent = 'Fill in both dates.'; return; }
    if (b < a) { err.textContent = 'The last day is before the first. Choose a later one.'; return; }
    if (D.dayDiff(a, b) > 120) { err.textContent = 'Choose 120 days or fewer.'; return; }
    setTrip(a, b, place, was);
    closeSheet(); toast(`${place.name.split(',')[0]} weather set for ${rangeText(a, b)}`);
  };
  $('.find').onsubmit = (ev) => { ev.preventDefault(); $('.err').textContent = ''; cityResults(ev.target.elements.q.value.trim(), $('.found'), save); };
  if (!was) return;
  $('[data-do=dates]').onclick = () => save(was.place);
  $('[data-do=clear]').onclick = () => { setTrip(null, null, null, was); closeSheet(); toast(home ? `Back to ${home.name}` : 'Place removed'); };
}

export function openSettings(focus) {
  const s = state.settings;
  show(`${head('Settings')}
    <section><h3>Calendars</h3>${state.cals.map((c) => `<label class="check"><input type="checkbox" name="cal" value="${esc(c.id)}" ${(s.hidden || []).includes(c.id) ? '' : 'checked'}><i class="dot" style="--c:${esc(c.color)}"></i><span>${esc(c.name)}${c.canEdit ? '' : '<small>View only</small>'}</span></label>`).join('')}</section>
    <section><h3>Color</h3><div class="swatches" role="radiogroup" aria-label="Color">${THEMES.map(([id, name, hex]) => `<label style="--c:${hex}"><input type="radio" name="theme" value="${id}" ${s.theme === id ? 'checked' : ''}><i></i>${name}</label>`).join('')}
      <label style="--c:${s.custom}"><input type="radio" name="theme" value="custom" ${s.theme === 'custom' ? 'checked' : ''}><i></i>Your own</label></div>
      <label class="own" ${s.theme === 'custom' ? '' : 'hidden'}>Pick a color<input type="color" name="custom" value="${s.custom}"></label></section>
    <section id="set-weather"><h3>Weather</h3><p class="lead" id="place">${s.place ? `Showing ${esc(s.place.name)}` : 'Add a place to see the forecast on each day.'}</p>
      <div class="actions"><button class="btn" data-do="here">Use my location</button>${s.place ? '<button class="btn" data-do="noplace">Remove</button>' : ''}</div>
      <form class="find"><label>Or find a city<input name="q" autocomplete="off" enterkeyhint="search"></label><button class="btn">Search</button></form><div class="found" aria-live="polite"></div>
      ${trips().length ? `<p class="lead">Somewhere else</p><div class="found">${trips().map((t) => `<button class="btn" data-trip="${t.from}">${esc(t.place.name.split(',')[0])}, ${t.from === t.to ? D.fmt(t.from, { month: 'short', day: 'numeric' }) : D.spanLabel(t.from, t.to)}</button>`).join('')}</div>` : ''}
      <label>Temperature<select name="unit"><option value="fahrenheit">Fahrenheit</option><option value="celsius" ${s.unit === 'celsius' ? 'selected' : ''}>Celsius</option></select></label></section>
    <section><h3>Week starts on</h3><label><span class="sr">Week starts on</span><select name="first"><option value="0">Sunday</option><option value="1" ${s.weekStart === 1 ? 'selected' : ''}>Monday</option><option value="6" ${s.weekStart === 6 ? 'selected' : ''}>Saturday</option></select></label></section>
    ${canGoUnder() || s.under ? `<section><h3>Buttons</h3><p class="lead">${isUnder() ? 'The buttons are under the clock.' : 'iOS keeps apps out of the space under the clock, so the buttons sit beside it. You can try a workaround that moves them under it.'}</p><div class="actions"><button class="btn" data-do="under">${isUnder() ? 'Move them beside the clock' : 'Try them under the clock'}</button></div></section>` : ''}
    <section><h3>Account</h3><p class="err" role="alert"></p><div class="actions"><button class="btn" data-do="out">${state.demo ? 'Leave the sample calendar' : 'Sign out'}</button></div><p class="hint">${state.demo ? '' : 'Signing out also removes the calendar saved on this device. '}Weather by Open-Meteo.</p><p class="hint">Version ${VERSION}. Screen ${screenInfo()}.</p></section>`);
  const setPlace = (place) => { saveSettings({ place }); refreshWeather(); openSettings('weather'); };
  sheet.onchange = (ev) => {
    const t = ev.target;
    if (!t.closest('section')) return;
    if (t.name === 'cal') saveSettings({ hidden: [...sheet.querySelectorAll('[name=cal]')].filter((x) => !x.checked).map((x) => x.value) });
    else if (t.name === 'theme') { saveSettings({ theme: t.value }); $('.own').hidden = t.value !== 'custom'; applyTheme(s); }
    else if (t.name === 'unit') { saveSettings({ unit: t.value }); refreshWeather(); } else if (t.name === 'first') saveSettings({ weekStart: +t.value });
    else return;
    changed();
  };
  $('[name=custom]').oninput = (ev) => { saveSettings({ custom: ev.target.value }); $('.swatches label:last-child').style.setProperty('--c', ev.target.value); applyTheme(s); };
  $('[data-do=here]').onclick = async () => { $('#place').textContent = 'Finding you'; try { setPlace(await herePlace()); } catch { $('#place').textContent = "Couldn't get your location. Search for your city instead."; } };
  if ($('[data-do=noplace]')) $('[data-do=noplace]').onclick = () => setPlace(null);
  $('.find').onsubmit = (ev) => { ev.preventDefault(); cityResults(ev.target.elements.q.value.trim(), $('.found'), setPlace); };
  sheet.querySelectorAll('[data-trip]').forEach((b) => { b.onclick = () => openPlace(b.dataset.trip); });
  if ($('[data-do=under]')) $('[data-do=under]').onclick = async () => { closeSheet(); if (isUnder()) await stopUnder(); else await tryUnder((m) => toast(m, 7000)); };
  $('[data-do=out]').onclick = (ev) => run(ev.target, 'Signing out', async () => { await signOut(); closeSheet(); });
  if (focus) $('#set-weather').scrollIntoView();
}
