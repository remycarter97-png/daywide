import { addDays, at, today, toDate, weekStart } from './dates.js';

export const DEMO_CALS = [
  { id: 'me', name: 'Me', color: '#3f8fd2', primary: true, canEdit: true },
  { id: 'work', name: 'Work', color: '#e2673f', canEdit: true },
  { id: 'home', name: 'Home', color: '#4fa36b', canEdit: true },
  { id: 'hol', name: 'Holidays', color: '#b58ae0', canEdit: false },
];

export function demoEvents() {
  const out = [], base = addDays(weekStart(today(), 0), -28);
  let n = 0;
  const add = (cal, title, day, from, to, where) => out.push({
    id: `d${n++}`, cal, summary: title, location: where, organizer: { self: true },
    start: from ? { dateTime: at(day, from).toISOString() } : { date: day },
    end: from ? { dateTime: at(day, to).toISOString() } : { date: addDays(to || day, 1) },
  });
  for (let w = 0; w < 14; w++) {
    const d = (i) => addDays(base, w * 7 + i);
    for (const i of [1, 2, 3, 4, 5]) add('work', 'Standup', d(i), '09:15', '09:30');
    add('me', 'Yoga', d(1), '07:00', '08:00', 'Studio on Elm');
    add('work', 'Planning', d(1), '10:00', '11:30', 'Room 4');
    add('work', 'Design review', d(2), '13:00', '14:00');
    add('me', 'Pottery class', d(2), '18:30', '20:30', 'Clay Yard');
    add('work', 'Client call', d(3), '11:00', '12:00');
    add('work', 'Budget check', d(3), '11:30', '12:15');
    add('home', 'Groceries', d(3), '17:45', '18:30');
    add('work', 'Focus time', d(4), '13:00', '16:00');
    add('me', 'Book club', d(4), '19:00', '21:00', "Nora's place");
    add('work', 'Team lunch', d(5), '12:00', '13:00', 'Noodle House');
    add('me', 'Film night', d(5), '19:30', '22:00');
    add('home', 'Farmers market', d(6), '09:00', '10:30');
    add('home', 'Laundry and plants', d(0), '10:00', '11:00');
    if (w % 2) add('me', 'Dinner with Sam', d(6), '18:30', '20:30', 'Trattoria Lucia');
    if (w % 3 === 1) add('home', 'Houseguests', d(5), null, d(7));
    if (w % 4 === 0) add('me', 'Trip to the coast', d(3), null, d(6));
  }
  const y = +today().slice(0, 4);
  for (const yr of [y, y + 1]) for (const [md, t] of [['01-01', "New Year's Day"], ['07-04', 'Independence Day'], ['12-25', 'Christmas Day']]) add('hol', t, `${yr}-${md}`, null);
  return out;
}

export function demoWeather() {
  const out = {}, icons = [['sun', 'Clear'], ['partly', 'Partly cloudy'], ['cloud', 'Cloudy'], ['rain', 'Rain'], ['partly', 'Partly cloudy'], ['snow', 'Snow']];
  for (let i = -6; i < 16; i++) {
    const k = addDays(today(), i), m = toDate(k).getDate(), [icon, label] = icons[m % 6], hi = 44 + (m * 7) % 13, lo = hi - 12;
    const wet = icon === 'rain' || icon === 'snow';
    out[k] = { us: true, feelsHi: hi - 3, feelsLo: lo - 6, wet: wet ? 0.24 : 0, snow: icon === 'snow' ? 2.1 : 0, wind: 8 + (m % 9), gust: 17 + (m % 13), from: ['NW', 'W', 'SW', 'N'][m % 4], uv: 1 + (m % 2), humidity: 48 + (m * 7) % 35,
      hours: Array.from({ length: 24 }, (_, h) => { const t = lo + (hi - lo) * (0.5 + 0.5 * Math.cos(((h - 15) / 24) * 2 * Math.PI)); return { t, feels: t - 4, rain: wet ? 40 + (h * 7) % 40 : (h * 3) % 18, wind: 5 + (h % 8), icon: icon === 'sun' && (h < 7 || h > 16) ? 'moon' : icon }; }), icon, label, hi, lo, rain: icon === 'rain' || icon === 'snow' ? 70 : (m * 5) % 25, rise: 428, set: 975,
      temps: Array.from({ length: 24 }, (_, h) => lo + (hi - lo) * (0.5 + 0.5 * Math.cos(((h - 15) / 24) * 2 * Math.PI))) };
  }
  return out;
}
