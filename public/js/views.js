import * as D from './dates.js';
import { icon } from './icons.js';
import { eventsIn, isLoaded, placeOn, state } from './store.js';
import { inkOn } from './themes.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const paint = (e) => `--c:${/^#[0-9a-f]{6}$/i.test(e.color) ? e.color : '#5f7d95'};--ci:${inkOn(e.color)}`;
// Google sometimes stores notes as HTML. Read it as plain text, never as markup.
export const plain = (s = '') => (/<[a-z/]/i.test(s)
  ? new DOMParser().parseFromString(s.replace(/<(br|\/p|\/div|\/li)[^>]*>/gi, '\n'), 'text/html').body.textContent.trim() : s);
export const when = (e, day) => {
  if (e.allDay) return e.first === e.last ? 'All day' : `All day, ${D.spanLabel(e.first, e.last)}`;
  if (e.first === e.last || !day) return `${D.time(e.s)} to ${D.time(e.e)}`;
  return day === e.first ? `From ${D.time(e.s)}` : day === e.last ? `Until ${D.time(e.e)}` : 'All day';
};
const where = (e) => (e.raw.location ? e.raw.location.split(/,|\n/)[0] : '');
const openAttr = (e) => `data-act="open" data-arg="${esc(e.uid)}"`;
export const cls = (e) => (e.declined ? ' declined' : '');
export const dots = (e) => e.also.map((c) => `<i class="also" style="--c:${esc(c.color)}" title="Also on ${esc(c.name)}"></i>`).join('');

const weatherChip = (k, full) => {
  const w = state.weather[k];
  if (!w) return '';
  return `<span class="wx" title="${w.label}"><span class="sr">${w.label}, </span>${icon[w.icon]}<b>${w.hi}°</b>${full ? `<span>${w.lo}°</span>${w.rain >= 20 ? `<span>${w.rain}% rain</span>` : ''}` : ''}</span>`;
};

/* The day ribbon: midnight to midnight, with daylight, temperature and what you have on. */
function ribbon(k, evs) {
  const w = state.weather[k], x = (m) => (m / 1440) * 100, timed = evs.filter((e) => !e.allDay);
  const placed = overlap(timed.map((e) => span(e, k)));
  const blocks = placed.map((p) => `<i class="rb${cls(p.e)}" style="${paint(p.e)};left:${x(p.a)}%;width:${Math.max(x(p.b - p.a), 0.8)}%;top:${(p.col / p.cols) * 100}%;height:${100 / p.cols}%"></i>`).join('');
  let line = '';
  const lag = w ? awayMinutes(w, k) : 0; // events use this device's clock, so shift the weather to match
  if (w?.temps.length === 24) {
    const lo = Math.min(...w.temps), hi = Math.max(...w.temps), y = (t) => 30 - ((t - lo) / (hi - lo || 1)) * 24;
    line = `<svg class="temp" viewBox="0 0 240 34" preserveAspectRatio="none" aria-hidden="true"><polyline points="${w.temps.map((t, i) => `${i * 10 + 5 + lag / 6},${y(t).toFixed(1)}`).join(' ')}"/></svg>`;
  }
  const now = k === D.today() ? `<i class="now" style="left:${x(D.minutes(new Date()))}%"></i>` : '';
  return `<div class="ribbon" aria-hidden="true">
    ${w ? `<i class="light" style="left:${x(w.rise + lag)}%;width:${x(w.set - w.rise)}%"></i>` : ''}${line}
    <div class="lane">${blocks}</div>${now}
    <div class="ticks">${[6, 12, 18].map((h) => `<span style="left:${x(h * 60)}%">${D.hourLabel(h)}</span>`).join('')}</div></div>`;
}

const span = (e, k) => {
  const a = e.first < k ? 0 : D.minutes(e.s);
  // Ending exactly at midnight reads as minute 0 of the next day.
  const b = e.last > k || (D.key(e.e) > k) ? 1440 : D.minutes(e.e);
  return { e, a, b: Math.max(a, b) };
};

/* Side-by-side columns for events that overlap. */
export function overlap(items, min = 0) {
  items.sort((p, q) => p.a - q.a || q.b - p.b);
  let group = [], end = -1;
  const close = () => { const n = Math.max(...group.map((g) => g.col)) + 1; group.forEach((g) => { g.cols = n; }); group = []; };
  for (const it of items) {
    if (group.length && it.a >= end) close();
    if (!group.length) end = -1;
    const used = new Set(group.filter((g) => Math.max(g.b, g.a + min) > it.a).map((g) => g.col));
    it.col = 0; while (used.has(it.col)) it.col++;
    group.push(it); end = Math.max(end, it.b, it.a + min);
  }
  if (group.length) close();
  return items;
}

const emptyDay = (k) => (isLoaded(k) ? 'Nothing planned' : state.offline ? 'Not saved for offline' : 'Loading');

export function agenda() {
  const days = D.range(state.agendaFrom, state.agendaDays), all = eventsIn(days[0], days.at(-1));
  let month = '';
  const rows = days.map((k) => {
    const evs = all.filter((e) => e.first <= k && e.last >= k), m = D.fmt(k, { month: 'long', year: 'numeric' });
    const head = m === month ? '' : `<h3 class="a-month">${m}</h3>`;
    month = m;
    return `${head}<section class="a-day${k === state.date ? ' sel' : ''}${k === D.today() ? ' today' : ''}" data-day="${k}">
      <button class="a-date" data-act="day" data-arg="${k}" aria-label="${D.fmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}"><b>${+k.slice(8)}</b><span>${D.weekday(k, 'short')}</span></button>
      <div class="a-list">${evs.length ? evs.map((e) => `<button class="a-ev${cls(e)}" style="${paint(e)}" ${openAttr(e)}><i class="bar"></i><span class="t">${esc(e.title)}${dots(e)}</span><span class="m">${when(e, k)}${where(e) ? `<em>${esc(where(e))}</em>` : ''}</span></button>`).join('') : `<p class="none">${emptyDay(k)}</p>`}</div>
      ${weatherChip(k)}</section>`;
  }).join('');
  return `<div class="agenda" data-scroll="agenda"><button class="more" data-act="earlier">Show earlier days</button>${rows}<div class="sentinel"></div></div>`;
}

const whole = (n) => (n == null ? null : Math.round(n));
const clock = (m) => D.time(new Date(2026, 0, 1, 0, m));
const uvWord = (n) => (n < 3 ? 'low' : n < 6 ? 'moderate' : n < 8 ? 'high' : n < 11 ? 'very high' : 'extreme');

// How far this device's clock is ahead of the clock at the forecast's place, in minutes.
const awayMinutes = (w, k) => (w.offset == null ? 0 : -D.at(k, '12:00').getTimezoneOffset() - w.offset / 60);

function forecast(k) {
  const w = state.weather[k];
  const p = placeOn(k), away = !!state.settings.dayPlaces[k], gap = D.dayDiff(D.today(), k);
  const spot = `<button class="spot${away ? ' away' : ''}" data-act="place">${icon.pin}<span>${p ? esc(p.name) : state.demo ? 'Sample city' : 'Choose a place for this day'}</span>${p || state.demo ? '<u>Change</u>' : ''}</button>`;
  if (!w) {
    const why = !p ? '' : gap > 15 ? `The forecast for this day should appear around ${D.fmt(D.addDays(k, -15), { month: 'long', day: 'numeric' })}.` : gap < -6 ? '' : state.offline ? 'The forecast will load when you are back online.' : 'No forecast yet. It will try again shortly.';
    return `<section class="weather">${!p && !state.demo ? '<button class="more" data-act="settings" data-arg="weather">Add your weather</button>' : ''}${gap < -6 ? '' : spot}${why ? `<p class="none">${why}</p>` : ''}</section>`;
  }
  const lag = awayMinutes(w, k);
  const more = state.settings.moreWeather && w.hours, speed = w.us ? 'mph' : 'km/h', amount = (n, big, small) => `${n < 1 ? +n.toFixed(2) : +n.toFixed(1)} ${w.us ? big : small}`;
  const facts = more ? [
    ['Feels like', w.feelsHi != null && `${whole(w.feelsHi)}° / ${whole(w.feelsLo)}°`],
    w.snow > 0 ? ['Snow', `${w.rain ?? 0}%, ${amount(w.snow, 'in', 'cm')}`] : ['Rain', `${w.rain ?? 0}%${w.wet > 0 ? `, ${amount(w.wet, 'in', 'mm')}` : ''}`],
    ['Wind', w.wind != null && `${whole(w.wind)} ${speed} ${w.from}`],
    ['Gusts', w.gust != null && `${whole(w.gust)} ${speed}`],
    ['Humidity', w.humidity != null && `${whole(w.humidity)}%`],
    ['UV index', w.uv != null && `${whole(w.uv)}, ${uvWord(Math.round(w.uv))}`],
    ['Sunrise', clock(w.rise)], ['Sunset', clock(w.set)],
  ].filter((f) => f[1]) : [];
  const there = new Date(Date.now() - lag * 6e4), isNow = D.key(there) === k, from = isNow ? there.getHours() : 0;
  return `<section class="weather"><button class="forecast" data-act="weather" aria-expanded="${!!more}">${icon[w.icon]}<span><b>${w.label}</b> ${w.hi}° high, ${w.lo}° low${!more && w.rain ? `, ${w.rain}% chance of ${w.icon === 'snow' ? 'snow' : 'rain'}` : ''}</span><i class="chev">${icon.down}</i></button>${spot}
    ${more ? `<dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <ol class="hourly" data-scroll="hourly" tabindex="0" aria-label="Hour by hour">${w.hours.map((h, i) => (i < from || h.t == null ? '' : `<li><span>${isNow && i === from ? 'Now' : D.hourLabel(i)}</span>${icon[h.icon]}<b>${whole(h.t)}°</b><small>${h.rain ?? 0}%</small></li>`)).join('')}</ol>${lag ? `<p class="none local">Weather times are local to ${esc(p?.name.split(',')[0] || 'that place')}.</p>` : ''}` : ''}</section>`;
}

/* The whole week in one pane, sized so nothing needs scrolling. */
export function glance(height) {
  const days = D.range(D.weekStart(state.date, state.settings.weekStart), 7), all = eventsIn(days[0], days[6]);
  const rowH = Math.max(46, Math.floor(height / 7)), lines = Math.max(2, Math.floor((rowH - 9) / 18)), room = lines * 2;
  return `<div class="glance" data-scroll="glance" style="--row:${rowH}px;--lines:${lines}">${days.map((k) => {
    const evs = all.filter((e) => e.first <= k && e.last >= k), shown = evs.length > room ? evs.slice(0, room - 1) : evs, w = state.weather[k];
    return `<section class="${k === state.date ? 'sel' : ''}${k === D.today() ? ' today' : ''}" data-act="day" data-arg="${k}">
      <button class="g-date" data-act="day" data-arg="${k}" ${k === state.date ? 'aria-current="date"' : ''} aria-label="${D.fmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}"><span>${D.weekday(k, 'short')}</span><b>${+k.slice(8)}</b>${w && lines > 3 ? `<small>${w.hi}°</small>` : ''}</button>
      <div class="g-evs">${shown.map((e) => `<button class="g-ev${cls(e)}" style="${paint(e)}" ${openAttr(e)}><i class="bar"></i><span>${esc(e.title)}</span>${e.allDay || e.first < k ? '' : `<small>${D.time(e.s)}</small>`}</button>`).join('')}${evs.length > shown.length ? `<span class="g-more">+${evs.length - shown.length} more</span>` : ''}${evs.length ? '' : `<span class="g-more">${emptyDay(k)}</span>`}</div></section>`;
  }).join('')}</div>`;
}

export function dayPanel(withStrip) {
  const k = state.date, evs = eventsIn(k, k), all = evs.filter((e) => e.allDay), timed = evs.filter((e) => !e.allDay), isToday = k === D.today(), now = new Date();
  const ws = D.weekStart(k, state.settings.weekStart);
  const strip = withStrip ? `<div class="strip">${D.range(ws, 7).map((d) => `<button data-act="day" data-arg="${d}" class="${d === k ? 'sel' : ''}${d === D.today() ? ' today' : ''}" ${d === k ? 'aria-current="date"' : ''} aria-label="${D.fmt(d, { weekday: 'long', month: 'long', day: 'numeric' })}"><span>${D.weekday(d, 'short')}</span><b>${+d.slice(8)}</b><i>${eventsIn(d, d).slice(0, 3).map((e) => `<u style="${paint(e)}"></u>`).join('')}</i></button>`).join('')}</div>` : '';
  const nextUp = isToday && timed.find((e) => e.s > now);
  const card = (e) => `<button class="card${cls(e)}${isToday && !e.allDay && e.e < now ? ' past' : ''}" style="${paint(e)}" ${openAttr(e)}><i class="bar"></i><span class="t">${esc(e.title)}${dots(e)}</span><span class="m">${when(e, k)}</span>${e.raw.location ? `<span class="m">${esc(e.raw.location)}</span>` : ''}${e === nextUp ? `<span class="soon">${until(e.s - now)}</span>` : ''}</button>`;
  return `<div class="day" data-scroll="day">${strip}
    <header class="day-head"><h2>${D.weekday(k)}</h2><p>${D.longDate(k)}</p></header>
    ${forecast(k)}
    ${ribbon(k, evs)}
    <div class="cards">${all.map(card).join('')}${timed.map(card).join('')}${evs.length ? '' : `<p class="none">${emptyDay(k)}</p>`}</div></div>`;
}
const until = (ms) => { const m = Math.round(ms / 6e4); return m < 1 ? 'Starting now' : m < 60 ? `In ${m} min` : `In ${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`; };

const dayHead = (k, tag = 'button') => `<${tag} class="col-head${k === D.today() ? ' today' : ''}${k === state.date ? ' sel' : ''}" data-act="day" data-arg="${k}" aria-label="${D.fmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}"><span>${D.weekday(k, 'short')}</span><b>${+k.slice(8)}</b>${weatherChip(k)}</${tag}>`;

export function weekDays(narrow) {
  return narrow && state.settings.weekMode === 'blocks' ? D.range(state.date, 3) : D.range(D.weekStart(state.date, state.settings.weekStart), 7);
}

export function week(narrow) {
  const days = weekDays(narrow);
  return state.settings.weekMode === 'list' ? weekList(days) : weekBlocks(days);
}

function weekList(days) {
  return `<div class="wk-list" data-scroll="wk-list">${days.map((k) => {
    const evs = eventsIn(k, k);
    return `<section>${dayHead(k)}${evs.map((e) => `<button class="pill${cls(e)}" style="${paint(e)}" ${openAttr(e)}><span class="t">${esc(e.title)}</span><span class="m">${e.allDay ? 'All day' : e.first < k ? `Until ${D.time(e.e)}` : D.time(e.s)}</span></button>`).join('') || `<p class="none">${emptyDay(k)}</p>`}</section>`;
  }).join('')}</div>`;
}

/* Places multi-day events in lanes; returns [{e, from, to, lane}]. */
function lanes(evs, days) {
  const rows = [];
  return evs.map((e) => {
    const from = Math.max(0, D.dayDiff(days[0], e.first)), to = Math.min(days.length - 1, D.dayDiff(days[0], e.last));
    let lane = 0; while (rows[lane]?.some((r) => r.from <= to && r.to >= from)) lane++;
    (rows[lane] ||= []).push({ from, to });
    return { e, from, to, lane };
  });
}

export function weekBlocks(days) {
  const n = days.length, evs = eventsIn(days[0], days.at(-1)), now = new Date();
  const top = lanes(evs.filter((e) => e.allDay).sort((a, b) => a.s - b.s || b.e - a.e), days);
  const cols = days.map((k) => {
    const items = overlap(evs.filter((e) => !e.allDay && e.first <= k && e.last >= k).map((e) => span(e, k)), 25);
    return `<div class="col${k === D.today() ? ' today' : ''}" data-slot="${k}">${items.map(({ e, a, b, col, cols: c }) => {
      const h = Math.max(b - a, 25);
      return `<button class="block${cls(e)}${h < 45 ? ' short' : ''}" style="${paint(e)};top:${(a / 1440) * 100}%;height:${(h / 1440) * 100}%;left:${(col / c) * 100}%;width:${100 / c}%" ${openAttr(e)} aria-label="${esc(e.title)}, ${when(e, k)}"><span class="t">${esc(e.title)}</span><span class="m">${D.time(e.s)}${where(e) ? `<br>${esc(where(e))}` : ''}</span></button>`;
    }).join('')}${k === D.today() ? `<i class="now" style="top:${(D.minutes(now) / 1440) * 100}%"></i>` : ''}</div>`;
  }).join('');
  return `<div class="wk" style="--n:${n}"><div class="wk-head"><span></span>${days.map((k) => dayHead(k)).join('')}</div>
    ${top.length ? `<div class="wk-all">${top.map((t) => `<button class="pill${cls(t.e)}" style="${paint(t.e)};grid-column:${t.from + 2}/${t.to + 3};grid-row:${t.lane + 1}" ${openAttr(t.e)}><span class="t">${esc(t.e.title)}</span></button>`).join('')}</div>` : ''}
    <div class="wk-scroll" data-scroll="wk"><div class="wk-grid"><div class="hours">${Array.from({ length: 23 }, (_, i) => `<span style="top:${((i + 1) / 24) * 100}%">${D.hourLabel(i + 1)}</span>`).join('')}</div>${cols}</div></div></div>`;
}

export function month(height, narrow, dense) {
  const first = D.weekStart(D.monthStart(state.date), state.settings.weekStart);
  const lastDay = D.addDays(D.addMonths(D.monthStart(state.date), 1), -1);
  const weeks = Math.ceil((D.dayDiff(first, lastDay) + 1) / 7), rowH = narrow || dense ? 17 : 21;
  const slots = Math.max(1, Math.floor((height / weeks - (dense ? 26 : narrow ? 28 : 32)) / rowH));
  const rows = Array.from({ length: weeks }, (_, w) => {
    const days = D.range(D.addDays(first, w * 7), 7), evs = eventsIn(days[0], days[6]);
    const spans = lanes(evs.filter((e) => e.span).sort((a, b) => a.s - b.s || b.e - a.e), days);
    const placed = [...spans];
    days.forEach((k, i) => {
      const used = new Set(spans.filter((s) => s.from <= i && s.to >= i).map((s) => s.lane));
      let lane = 0;
      evs.filter((e) => !e.span && e.first === k).forEach((e) => { while (used.has(lane)) lane++; used.add(lane); placed.push({ e, from: i, to: i, lane }); });
    });
    // A day with too many gives its last line to a "+3" count.
    const over = days.map((_, i) => placed.some((p) => p.from <= i && p.to >= i && p.lane >= slots));
    const cut = (p) => p.lane >= slots || (p.lane === slots - 1 && over.slice(p.from, p.to + 1).some(Boolean));
    const cells = days.map((k, i) => {
      const total = placed.filter((p) => p.from <= i && p.to >= i), hid = total.filter(cut).length;
      return `<button class="cell${k === D.today() ? ' today' : ''}${k === state.date ? ' sel' : ''}${D.monthKey(k) !== D.monthKey(state.date) ? ' out' : ''}" style="grid-column:${i + 1}" data-act="pick" data-arg="${k}" aria-label="${D.fmt(k, { weekday: 'long', month: 'long', day: 'numeric' })}, ${total.length} event${total.length === 1 ? '' : 's'}"><b>${+k.slice(8)}</b></button>${hid ? `<span class="plus" style="grid-column:${i + 1};grid-row:${slots + 1}">+${hid}</span>` : ''}`;
    }).join('');
    return `<div class="mrow" style="--slots:${slots}">${cells}${placed.filter((p) => !cut(p)).map((p) => `<button class="${p.e.span ? 'mspan' : 'mev'}${cls(p.e)}" style="${paint(p.e)};grid-column:${p.from + 1}/${p.to + 2};grid-row:${p.lane + 2}" ${openAttr(p.e)} ${narrow ? 'tabindex="-1"' : ''}>${esc(p.e.title)}</button>`).join('')}</div>`;
  }).join('');
  return `<div class="month${narrow ? ' narrow' : dense ? ' dense' : ''}"><div class="mhead">${D.range(first, 7).map((k) => `<span>${D.weekday(k, narrow ? 'narrow' : 'short')}</span>`).join('')}</div><div class="mrows">${rows}</div></div>`;
}
