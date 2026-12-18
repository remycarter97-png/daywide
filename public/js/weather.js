// Forecasts from Open-Meteo (free, no key). Up to 16 days ahead.
const CODES = [
  [[0], 'sun', 'Clear'], [[1], 'sun', 'Mostly clear'], [[2], 'partly', 'Partly cloudy'], [[3], 'cloud', 'Cloudy'],
  [[45, 48], 'fog', 'Fog'], [[51, 53, 55, 56, 57], 'rain', 'Drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], 'rain', 'Rain'],
  [[71, 73, 75, 77, 85, 86], 'snow', 'Snow'], [[95, 96, 99], 'storm', 'Thunderstorms'],
];
const describe = (c) => CODES.find(([list]) => list.includes(c)) || [[], 'cloud', 'Cloudy'];

export async function findPlace(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error('search failed');
  return ((await r.json()).results || []).map((p) => ({
    lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2), name: [p.name, p.admin1 || p.country].filter(Boolean).join(', '),
  }));
}

export const herePlace = () => new Promise((ok, no) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: 'Current location' }), no, { timeout: 10000, maximumAge: 6e5 })
  : no(new Error('unavailable')));

export async function loadWeather(place, unit) {
  const id = `${place.lat},${place.lon},${unit}`;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem('dw-weather')); } catch { /* ignore */ }
  if (saved?.id !== id) saved = null;
  if (saved && Date.now() - saved.at < 36e5) return saved.days;
  const q = new URLSearchParams({
    latitude: place.lat, longitude: place.lon, timezone: 'auto', forecast_days: 16, past_days: 6, temperature_unit: unit,
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset', hourly: 'temperature_2m',
  });
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    if (!r.ok) throw new Error('forecast failed');
    const { daily: d, hourly: h } = await r.json();
    const mins = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);
    const days = {};
    d.time.forEach((k, i) => {
      if (d.temperature_2m_max[i] == null) return;
      const [, icon, label] = describe(d.weather_code[i]);
      days[k] = {
        icon, label, hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i],
        rise: mins(d.sunrise[i]), set: mins(d.sunset[i]), temps: h.temperature_2m.slice(i * 24, i * 24 + 24),
      };
    });
    try { localStorage.setItem('dw-weather', JSON.stringify({ id, at: Date.now(), days })); } catch { /* full */ }
    return days;
  } catch (e) { if (saved) return saved.days; throw e; }
}
