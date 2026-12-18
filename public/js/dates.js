// Days are handled as local 'YYYY-MM-DD' keys, so time zones never shift them.
const pad = (n) => String(n).padStart(2, '0');
export const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const today = () => key(new Date());
export const addDays = (k, n) => { const d = toDate(k); d.setDate(d.getDate() + n); return key(d); };
export const addMonths = (k, n) => {
  const d = toDate(k), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return key(d);
};
export const dayDiff = (a, b) => Math.round((Date.UTC(...split(b)) - Date.UTC(...split(a))) / 864e5);
const split = (k) => { const [y, m, d] = k.split('-').map(Number); return [y, m - 1, d]; };
export const weekStart = (k, first) => addDays(k, -((toDate(k).getDay() - first + 7) % 7));
export const monthKey = (k) => k.slice(0, 7);
export const monthStart = (k) => `${k.slice(0, 7)}-01`;
export const range = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));

export const fmt = (k, opts) => toDate(k).toLocaleDateString(undefined, opts);
export const weekday = (k, style = 'long') => fmt(k, { weekday: style });
export const longDate = (k) => fmt(k, { month: 'long', day: 'numeric', ...(k.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
export const time = (d) => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).replace(/:00(?=\s?[AP]M)/i, '');
export const hourLabel = (h) => time(new Date(2026, 0, 1, h));
export const minutes = (d) => d.getHours() * 60 + d.getMinutes();
export const timeInput = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const at = (k, hm) => { const d = toDate(k); const [h, m] = hm.split(':').map(Number); d.setHours(h, m); return d; };
export const wall = (d) => `${key(d)}T${timeInput(d)}:00`;
export const spanLabel = (a, b) => {
  const same = a.slice(0, 7) === b.slice(0, 7);
  return `${fmt(a, { month: 'short', day: 'numeric' })} to ${fmt(b, same ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
};
