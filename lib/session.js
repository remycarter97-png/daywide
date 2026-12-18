// Google sign-in session. The refresh token is encrypted into an HttpOnly
// cookie, so there is no database and the browser's own code never sees it.
import crypto from 'node:crypto';

const COOKIE = '__Host-dw';
const STATE = '__Host-dw-state';
const YEAR = 60 * 60 * 24 * 365;
export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

export class HttpError extends Error {
  constructor(status, code, detail) { super(detail || code); this.status = status; this.code = code; }
}

export const config = () => {
  const id = process.env.GOOGLE_CLIENT_ID?.trim(), secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret) throw new HttpError(503, 'not_configured');
  return { id, secret };
};

const key = () => Buffer.from(crypto.hkdfSync('sha256', config().secret, 'daywide', 'session-cookie-v1', 32));

export function seal(obj) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}

export function open(text) {
  try {
    const b = Buffer.from(text, 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8'));
  } catch (e) {
    if (e instanceof HttpError) throw e;
    return null;
  }
}

const cookies = (req) => Object.fromEntries((req.headers.cookie || '').split(/;\s*/).filter(Boolean)
  .map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));

const addCookie = (res, name, value, maxAge) => {
  const prev = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...[].concat(prev), `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`]);
};

export const setSession = (res, s) => addCookie(res, COOKIE, seal(s), YEAR);
export const clearSession = (res) => addCookie(res, COOKIE, '', 0);
export const readSession = (req) => { const c = cookies(req)[COOKIE]; return c ? open(c) : null; };
export const setState = (res, s) => addCookie(res, STATE, seal(s), 600);
export const clearState = (res) => addCookie(res, STATE, '', 0);
export const readState = (req) => { const c = cookies(req)[STATE]; return c ? open(c) : null; };

export const origin = (req) => {
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return `${/^(localhost|127\.0\.0\.1)(:|$)/.test(host) ? 'http' : 'https'}://${host}`;
};

export async function tokenRequest(params) {
  const { id, secret } = config();
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, ...params }),
  });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}

// Returns a valid access token, refreshing it when it is about to expire.
export async function accessToken(req, res) {
  config();
  const s = readSession(req);
  if (!s?.refresh) throw new HttpError(401, 'signed_out');
  if (s.access && s.expires > Date.now() + 60_000) return s.access;
  const { ok, data } = await tokenRequest({ grant_type: 'refresh_token', refresh_token: s.refresh });
  if (!ok) {
    if (data.error === 'invalid_grant') { clearSession(res); throw new HttpError(401, 'signed_out'); }
    throw new HttpError(502, 'google_unavailable');
  }
  setSession(res, { refresh: data.refresh_token || s.refresh, access: data.access_token, expires: Date.now() + data.expires_in * 1000 });
  return data.access_token;
}

export async function google(token, path, { method = 'GET', body } = {}) {
  const r = await fetch(`https://www.googleapis.com/calendar/v3/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 204) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status, 'google_error', data.error?.message || `Google returned ${r.status}`);
  return data;
}

// Wraps a handler with JSON errors, no caching, and a same-site check on writes.
export const handler = (methods) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const fn = methods[req.method];
    if (!fn) throw new HttpError(405, 'method_not_allowed');
    if (req.method !== 'GET' && req.headers['x-daywide'] !== '1') throw new HttpError(403, 'forbidden');
    const url = new URL(req.url, 'http://x');
    const out = await fn(req, res, url.searchParams);
    if (!res.writableEnded) res.status(200).json(out ?? { ok: true });
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.status(status).json({ error: e.code && e.status ? e.code : 'server_error', message: status === 500 ? undefined : e.message });
  }
};
