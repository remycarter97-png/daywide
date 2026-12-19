import * as D from './dates.js';
import { closeSheet, editEvent, onShowDay, openEvent, openPlace, openSettings, toast } from './editor.js';
import { checkStrip, startDuo } from './duo.js';
import { icon } from './icons.js';
import { changed, ensure, onEdited, refreshWeather, saveSettings, start, startDemo, state, subscribe } from './store.js';
import { clearSearch, forgetSearch, listen, results, runSearch, search, searchPage } from './search.js';
import { applyTheme } from './themes.js';
import { agenda, dayPanel, glance, month, week, weekBlocks, weekDays } from './views.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const wide = matchMedia('(min-width: 680px)'), desk = matchMedia('(min-width: 1100px)');
const VIEWS = [['agenda', 'Agenda'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month']];
const SIGNIN = {
  cancelled: 'Sign-in was cancelled. Try again when you\'re ready.', expired: 'That sign-in took too long. Please try again.',
  failed: "Google sign-in didn't finish. Please try again.", permissions: 'Daywide needs both calendar permissions. Sign in again and tick both boxes.',
};
const view = () => state.view;
const strip = () => document.documentElement.hasAttribute('data-strip');
const tall = matchMedia('(min-width: 600px) and (max-width: 679px) and (min-height: 760px)'); // the Duo open, held upright
const scrolls = {};
let wantScroll = true, pulseTimer;

function welcome() {
  const bad = state.phase === 'unconfigured', msg = SIGNIN[params.get('signin')];
  return `<main class="welcome"><div class="w-ribbon" aria-hidden="true">${[[8, 14, '#f3b93b'], [26, 9, '#93d2b3'], [39, 20, '#f28a6e'], [66, 7, '#c6b4ec'], [78, 13, '#93c6ea']].map(([l, w, c]) => `<i style="left:${l}%;width:${w}%;background:${c}"></i>`).join('')}</div>
    <h1>Daywide</h1>
    ${bad ? `<p>Your app is live. One step is left: connecting it to Google.</p><ol class="steps">
        <li>In Google Cloud, create a web application OAuth client.</li>
        <li>Give it this redirect address:<code id="redirect">${location.origin}/api/auth/callback</code><button class="btn" data-act="copy">Copy address</button></li>
        <li>In Vercel, save its ID and secret as <b>GOOGLE_CLIENT_ID</b> and <b>GOOGLE_CLIENT_SECRET</b>, then redeploy.</li></ol>`
    : `<p>Every Google calendar you can see, together in one place.</p>${msg ? `<p class="notice" role="alert">${msg}</p>` : ''}<a class="btn main" href="/api/auth/login">Sign in with Google</a>`}
    <button class="btn" data-act="demo">Look around with sample events</button></main>`;
}

// The week can show as lists or time blocks, on its own and beside the day.
const modeKey = () => (view() === 'week' ? 'weekMode' : view() === 'day' && wide.matches ? 'sideWeek' : null);

function title(v) {
  if (v === 'search') return 'Search';
  if (v === 'month') return `${D.fmt(state.date, { month: 'long' })} <span>${state.date.slice(0, 4)}</span>`;
  if (v === 'week') { const d = weekDays(!wide.matches); return D.spanLabel(d[0], d.at(-1)); }
  return D.fmt(state.date, { month: 'long', year: 'numeric' }).replace(/(\d+)/, '<span>$1</span>');
}

function body(v) {
  const main = document.getElementById('main'), narrow = !wide.matches;
  const space = main?.clientHeight || innerHeight - 60;
  if (v === 'search') return searchPage(!narrow);
  if (v === 'agenda') return narrow ? agenda() : `<div class="two">${agenda()}${dayPanel(false)}</div>`;
  if (v === 'day') {
    if (tall.matches) return `<div class="stack">${glance(space * 0.46)}${dayPanel(false)}</div>`;
    if (narrow) return dayPanel(true);
    const days = D.range(D.weekStart(state.date, state.settings.weekStart), 7);
    return `<div class="two">${state.settings.sideWeek === 'list' ? glance(space - (strip() ? 18 : 12)) : weekBlocks(days)}${dayPanel(false)}</div>`;
  }
  if (v === 'week') return week(narrow);
  const h = space - (strip() ? 42 : 28), m = month(h, innerWidth < 600, strip() && !narrow);
  return desk.matches ? `<div class="two month-two">${m}${dayPanel(false)}</div>` : m;
}

// A redraw in the middle of a tap would swallow it, so background updates wait for the finger to lift.
let pressed = false, waiting = false;
app.addEventListener('pointerdown', () => { pressed = true; });
const lift = () => setTimeout(() => { pressed = false; if (waiting) { waiting = false; render(); } }, 30);
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);

function render() {
  if (state.phase === 'loading') { app.innerHTML = '<main class="welcome"><p>Opening your calendar</p></main>'; return; }
  if (state.phase !== 'ready') { document.getElementById('sheet').close(); app.innerHTML = welcome(); forgetSearch(); return; }
  const v = view(), a = document.activeElement, focus = a?.dataset?.act && app.contains(a) ? [a.dataset.act, a.dataset.arg] : null;
  document.querySelectorAll('#main [data-scroll]').forEach((el) => { scrolls[el.dataset.scroll] = [el.scrollTop, el.scrollLeft]; });
  if (!document.getElementById('main')) {
    app.innerHTML = `<div class="shell"><header class="top"><div class="heading"><h1 id="title"></h1><div id="status" class="status"></div></div><div id="tools"></div></header><main id="main"></main><nav id="nav" aria-label="Views"></nav></div>`;
  }
  document.getElementById('title').innerHTML = title(v);
  const sideBar = wide.matches || strip(); // buttons down one side, with room for Settings
  // A way into Settings that still works if taps under the clock ever stop.
  document.querySelector('.heading').toggleAttribute('data-act', false);
  if (strip()) document.querySelector('.heading').dataset.act = 'settings';
  const listed = state.settings[modeKey()] === 'list';
  document.getElementById('status').textContent = state.offline ? 'Offline, showing saved events' : state.demo ? 'Sample events' : state.failed.length ? `${state.failed.length} calendar${state.failed.length > 1 ? 's' : ''} didn't load` : '';
  document.getElementById('tools').innerHTML = `${modeKey() ? `<button class="ib" data-act="mode" aria-label="${listed ? 'Show time blocks' : 'Show lists'}" title="${listed ? 'Show time blocks' : 'Show lists'}">${listed ? icon.blocks : icon.list}</button>` : ''}
    ${v === 'search' ? '' : `<button class="ib" data-act="move" data-arg="-1" aria-label="Previous">${icon.prev}</button><button class="now-btn" data-act="today">Today</button><button class="ib" data-act="move" data-arg="1" aria-label="Next">${icon.next}</button>`}
    ${sideBar ? '' : `<button class="ib" data-act="view" data-arg="search" aria-label="Search" title="Search">${icon.search}</button><button class="ib gear" data-act="settings" aria-label="Settings" title="Settings">${icon.settings}</button>`}`;
  const tabs = VIEWS.map(([k, n]) => `<button data-act="view" data-arg="${k}" ${v === k ? 'aria-current="page"' : ''}>${icon[k]}<span>${n}</span></button>`);
  tabs.splice(wide.matches || strip() ? 0 : 2, 0, `<button class="add" data-act="new" aria-label="New event" title="New event">${icon.plus}</button>`);
  if (sideBar) tabs.push(`<button data-act="view" data-arg="search" ${v === 'search' ? 'aria-current="page"' : ''}>${icon.search}<span>Search</span></button><button class="set" data-act="settings">${icon.settings}<span>Settings</span></button>`);
  document.getElementById('nav').innerHTML = tabs.join('');
  const main = document.getElementById('main');
  // While searching, only the results change, so the keyboard and cursor stay put.
  if (v === 'search' && main.querySelector('.search')) document.getElementById('hits').innerHTML = results();
  else main.innerHTML = body(v);
  main.dataset.view = v;
  main.querySelectorAll('[data-scroll]').forEach((el) => { const p = scrolls[el.dataset.scroll]; if (p) [el.scrollTop, el.scrollLeft] = p; });
  if (wantScroll) {
    wantScroll = false;
    const wk = main.querySelector('.wk-scroll');
    if (wk) { const h = D.range(weekDays(!wide.matches)[0], 7).includes(D.today()) ? new Date().getHours() - 2 : 7; wk.scrollTop = (wk.scrollHeight / 24) * Math.max(0, Math.min(h, 8)); }
    const sel = main.querySelector('.a-day.sel'), box = sel?.closest('.agenda');
    if (box && (sel.offsetTop < box.scrollTop || sel.offsetTop > box.scrollTop + box.clientHeight - 80)) box.scrollTop = sel.offsetTop - 34;
  }
  if (focus) app.querySelector(`[data-act="${focus[0]}"]${focus[1] != null ? `[data-arg="${CSS.escape(focus[1])}"]` : ''}`)?.focus({ preventScroll: true });
  const end = main.querySelector('.sentinel');
  grow.disconnect();
  if (end) grow.observe(end);
  pageTitle();
}
const pageTitle = () => { document.title = `${D.fmt(state.date, { month: 'long', day: 'numeric' })} | Daywide`; };
const grow = new IntersectionObserver((es) => {
  if (!es.some((e) => e.isIntersecting) || state.agendaDays >= 370) return;
  grow.disconnect(); state.agendaDays += 14; go();
}, { rootMargin: '200px' });

// Draw what we have, then fetch whatever the view still needs.
function go() {
  changed();
  if (state.phase !== 'ready') return;
  const v = view(), ms = D.monthStart(state.date);
  if (v === 'search') return;
  let from = state.date, to = state.date;
  if (v === 'month') [from, to] = [D.addDays(ms, -6), D.addDays(D.addMonths(ms, 1), 6)];
  else if (v === 'week' || v === 'day') [from, to] = [D.weekStart(state.date, state.settings.weekStart), D.addDays(D.weekStart(state.date, state.settings.weekStart), 9)];
  else [from, to] = [state.agendaFrom < state.date ? state.agendaFrom : state.date, D.addDays(state.agendaFrom, state.agendaDays)];
  ensure(from, to);
}

function setDate(k, scroll = true) {
  state.date = k;
  if (k < state.agendaFrom || D.dayDiff(state.agendaFrom, k) >= state.agendaDays) { state.agendaFrom = k; state.agendaDays = 21; scrolls.agenda = null; }
  wantScroll ||= scroll;
  scrolls.day = scrolls.hourly = null;
}

const actions = {
  demo: () => { history.replaceState(null, '', '/?demo=1'); startDemo(); },
  copy: async () => { try { await navigator.clipboard.writeText(document.getElementById('redirect').textContent); toast('Address copied'); } catch { toast('Press and hold the address to copy it'); } },
  view: (v) => {
    state.view = v; wantScroll = true; go();
    if (v === 'search') document.querySelector('.s-main input')?.focus();
  },
  clearsearch: () => { clearSearch(); document.querySelector('.search').outerHTML = searchPage(true); },
  dates: (id) => { if (!search.open.delete(id)) search.open.add(id); changed(); },
  morehits: () => { search.limit += 60; changed(); },
  move: (n) => {
    const v = view();
    if (v === 'search') return;
    setDate(v === 'month' ? D.addMonths(state.date, +n) : D.addDays(state.date, +n * (v === 'week' ? (!wide.matches && state.settings.weekMode === 'blocks' ? 3 : 7) : v === 'agenda' && !wide.matches ? 7 : 1)));
    go();
  },
  today: () => { if (view() === 'search') state.view = 'day'; setDate(D.today()); wantScroll = true; go(); },
  day: (k) => { setDate(k, false); if (view() !== 'day' && !(wide.matches && view() === 'agenda')) { state.view = 'day'; wantScroll = true; } go(); },
  pick: (k) => { if (desk.matches) { setDate(k, false); go(); } else actions.day(k); },
  earlier: () => {
    const box = document.querySelector('.agenda'), gap = box.scrollHeight - box.scrollTop;
    state.agendaFrom = D.addDays(state.agendaFrom, -14); state.agendaDays += 14; go();
    const b = document.querySelector('.agenda'); b.scrollTop = b.scrollHeight - gap;
  },
  weather: () => { saveSettings({ moreWeather: !state.settings.moreWeather }); changed(); },
  mode: () => { saveSettings({ [modeKey()]: state.settings[modeKey()] === 'list' ? 'blocks' : 'list' }); wantScroll = true; go(); },
  settings: (focus) => openSettings(focus),
  place: () => openPlace(state.date),
  open: (uid) => openEvent(uid),
  new: () => editEvent({}),
};

let swiped = 0;
app.addEventListener('click', (e) => {
  if (Date.now() - swiped < 400) return;
  const b = e.target.closest('[data-act]');
  pressed = false;
  if (b) return actions[b.dataset.act](b.dataset.arg);
  const slot = e.target.closest('[data-slot]');
  if (slot) {
    const r = slot.getBoundingClientRect(), m = Math.min(1410, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * 48) * 30));
    editEvent({ day: slot.dataset.slot, hm: `${String(Math.floor(m / 60)).padStart(2, '0')}:${m % 60 ? '30' : '00'}` });
  }
});

let touch = null;
app.addEventListener('touchstart', (e) => { touch = e.touches.length === 1 && e.target.closest('#main') && !e.target.closest('.hourly') ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
app.addEventListener('touchend', (e) => {
  if (!touch || view() === 'search' || (view() === 'agenda' && !wide.matches)) return;
  const dx = e.changedTouches[0].clientX - touch[0], dy = e.changedTouches[0].clientY - touch[1];
  if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 2) { swiped = Date.now(); pressed = false; actions.move(dx < 0 ? 1 : -1); }
});

addEventListener('keydown', (e) => {
  if (state.phase !== 'ready' || e.metaKey || e.ctrlKey || e.altKey || document.getElementById('sheet').open || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  const k = { ArrowLeft: ['move', -1], ArrowRight: ['move', 1], t: ['today'], n: ['new'], a: ['view', 'agenda'], d: ['view', 'day'], w: ['view', 'week'], m: ['view', 'month'], '/': ['view', 'search'] }[e.key];
  if (k) { e.preventDefault(); actions[k[0]](k[1]); }
});

const refresh = () => { if (document.visibilityState === 'visible' && state.phase === 'ready') { go(); refreshWeather(); } };
document.addEventListener('visibilitychange', refresh);
addEventListener('online', () => { state.offline = false; refresh(); });
addEventListener('offline', () => { state.offline = true; changed(); });
setInterval(refresh, 300_000);
wide.addEventListener('change', () => { wantScroll = true; go(); });
desk.addEventListener('change', go);
addEventListener('resize', () => { clearTimeout(pulseTimer); pulseTimer = setTimeout(async () => { await checkStrip(); if (state.phase === 'ready' && !document.getElementById('sheet').open) changed(); }, 120); });
tall.addEventListener('change', go);

applyTheme(state.settings);
listen(app);
onEdited(() => { if (state.view === 'search') runSearch(); });
onShowDay((k) => { state.view = 'day'; setDate(k); go(); });
// iOS can leave the page nudged up after the keyboard closes.
addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches('input, textarea, select')) scrollTo(0, 0); }, 50));
let lastError, queued = false;
subscribe(() => {
  if (state.error && state.error !== lastError) toast(`Couldn't update from Google. ${state.error}`);
  lastError = state.error;
  if (pressed && state.phase === 'ready') waiting = true; else render();
  if (!queued && state.phase === 'ready') {
    queued = true; // first time the calendar is ready
    if (params.has('new')) { history.replaceState(null, '', '/'); editEvent({}); }
    queueMicrotask(go);
  } else if (state.phase !== 'ready') queued = false;
});
render();
startDuo(() => { if (state.phase === 'ready') changed(); });
if (params.has('demo')) startDemo(); else start();
if ('serviceWorker' in navigator) {
  const updating = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('/sw.js').then((r) => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); })).catch(() => {});
  // Switch to a new version as soon as it is ready, unless something is open.
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating && !document.getElementById('sheet').open) location.reload(); });
}
