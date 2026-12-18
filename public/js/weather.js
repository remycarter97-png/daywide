// Forecasts from Open-Meteo (free, no key). Up to 16 days ahead.
const CODES = [
  [[0], 'sun', 'Clear'], [[1], 'sun', 'Mostly clear'], [[2], 'partly', 'Partly cloudy'], [[3], 'cloud', 'Cloudy'],
  [[45, 48], 'fog', 'Fog'], [[51, 53, 55, 56, 57], 'rain', 'Drizzle'], [[61, 63, 65, 66, 67, 80, 81, 82], 'rain', 'Rain'],
  [[71, 73, 75, 77, 85, 86], 'snow', 'Snow'], [[95, 96, 99], 'storm', 'Thunderstorms'],
];
const iconFor = (c, day) => { const i = describe(c)[1]; return i === 'sun' && !day ? 'moon' : i; };
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const describe = (c) => CODES.find(([list]) => list.includes(c)) || [[], 'cloud', 'Cloudy'];

export async function findPlace(name) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&name=${encodeURIComponent(name)}`);
  if (!r.ok) throw new Error('search failed');
  return ((await r.json()).results || []).map((p) => ({
    lat: +p.latitude.toFixed(2), lon: +p.longitude.toFixed(2), name: [p.name, p.admin1 || p.country].filter(Boolean).join(', '), label: [p.name, p.admin1, p.country].filter(Boolean).join(', '),
  }));
}

export const herePlace = () => new Promise((ok, no) => navigator.geolocation
  ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), name: 'Current location' }), no, { timeout: 10000, maximumAge: 6e5 })
  : no(new Error('unavailable')));

export async function loadWeather(place, unit) {
  const id = `2,${place.lat},${place.lon},${unit}`, us = unit === 'fahrenheit';
  let store = {};
  try { store = JSON.parse(localStorage.getItem('dw-forecasts')) || {}; } catch { /* ignore */ }
  const saved = store[id];
  if (saved && Date.now() - saved.at < 36e5) return saved.days;
  const q = new URLSearchParams({
    latitude: place.lat, longitude: place.lon, timezone: 'auto', forecast_days: 16, past_days: 6, temperature_unit: unit, wind_speed_unit: us ? 'mph' : 'kmh', precipitation_unit: us ? 'inch' : 'mm',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset,apparent_temperature_max,apparent_temperature_min,precipitation_sum,snowfall_sum,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant,uv_index_max',
    hourly: 'temperature_2m,apparent_temperature,precipitation_probability,relative_humidity_2m,wind_speed_10m,weather_code,is_day',
  });
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    if (!r.ok) throw new Error('forecast failed');
    const { daily: d, hourly: h, daily_units: units, utc_offset_seconds: offset = 0 } = await r.json();
    const snowIn = us && units?.snowfall_sum === 'cm' ? 1 / 2.54 : 1;
    const mins = (iso) => +iso.slice(11, 13) * 60 + +iso.slice(14, 16);
    const days = {};
    d.time.forEach((k, i) => {
      if (d.temperature_2m_max[i] == null) return;
      const [, icon, label] = describe(d.weather_code[i]);
      const cut = (name) => h[name].slice(i * 24, i * 24 + 24), hum = cut('relative_humidity_2m').filter((v) => v != null);
      const code = cut('weather_code'), feels = cut('apparent_temperature'), rainH = cut('precipitation_probability'), windH = cut('wind_speed_10m'), light = cut('is_day');
      days[k] = {
        us, offset, feelsHi: d.apparent_temperature_max[i], feelsLo: d.apparent_temperature_min[i], wet: d.precipitation_sum[i], snow: (d.snowfall_sum[i] || 0) * snowIn,
        wind: d.wind_speed_10m_max[i], gust: d.wind_gusts_10m_max[i], from: d.wind_direction_10m_dominant[i] == null ? '' : POINTS[Math.round(d.wind_direction_10m_dominant[i] / 45) % 8], uv: d.uv_index_max[i],
        humidity: hum.length ? hum.reduce((a, b) => a + b, 0) / hum.length : null,
        hours: cut('temperature_2m').map((t, n) => ({ t, feels: feels[n], rain: rainH[n], wind: windH[n], icon: iconFor(code[n], light[n]) })),
        icon, label, hi: Math.round(d.temperature_2m_max[i]), lo: Math.round(d.temperature_2m_min[i]), rain: d.precipitation_probability_max[i],
        rise: mins(d.sunrise[i]), set: mins(d.sunset[i]), temps: h.temperature_2m.slice(i * 24, i * 24 + 24),
      };
    });
    try { 
      // Places load side by side, so read again before adding this one. Keep the newest few.
      store = JSON.parse(localStorage.getItem('dw-forecasts')) || {};
      store[id] = { at: Date.now(), days };
      localStorage.setItem('dw-forecasts', JSON.stringify(Object.fromEntries(Object.entries(store).sort((a, b) => b[1].at - a[1].at).slice(0, 6))));
      localStorage.removeItem('dw-weather');
    } catch { /* full */ }
    return days;
  } catch (e) { if (saved) return saved.days; throw e; }
}
