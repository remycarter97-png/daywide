import test from 'node:test';
import assert from 'node:assert/strict';
process.env.GOOGLE_CLIENT_ID = 'id'; process.env.GOOGLE_CLIENT_SECRET = 'secret';
const load = async (p) => (await import(`../api/${p}.js`)).default;
const res = () => ({ h: {}, statusCode: 200, setHeader(k, v) { this.h[k] = v; }, getHeader(k) { return this.h[k]; }, writeHead(c, h) { this.statusCode = c; Object.assign(this.h, h); }, end() { this.writableEnded = true; }, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; this.writableEnded = true; } });
const jar = (r) => (r.h['Set-Cookie'] || []).map((c) => c.split(';')[0]).join('; ');
const req = (method, url, extra = {}) => ({ method, url, headers: { host: 'app.test', ...extra.headers }, body: extra.body });
const reply = (o, status = 200) => new Response(status === 204 ? null : JSON.stringify(o), { status });
const SCOPE = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly';

async function signIn(expires_in = 3600, scope = SCOPE) {
  const r1 = res(); (await load('auth/login'))(req('GET', '/api/auth/login'), r1);
  const to = new URL(r1.h.Location);
  global.fetch = async () => reply({ access_token: 'a1', refresh_token: 'refresh-token-marker', expires_in, scope });
  const r2 = res(); await (await load('auth/callback'))(req('GET', `/api/auth/callback?code=c&state=${to.searchParams.get('state')}`, { headers: { cookie: jar(r1) } }), r2);
  return { to, r1, r2, cookie: jar(r2) };
}

test('sign-in round trip', async () => {
  const { to, r2 } = await signIn();
  assert.equal(to.searchParams.get('redirect_uri'), 'https://app.test/api/auth/callback');
  assert.equal(r2.h.Location, '/');
  const session = r2.h['Set-Cookie'].find((c) => c.startsWith('__Host-dw='));
  assert.match(session, /HttpOnly; Secure; SameSite=Lax/);
  assert.doesNotMatch(session, /refresh-token-marker/);
});
test('wrong state and missing permissions are refused', async () => {
  const { r1 } = await signIn(); const r = res();
  await (await load('auth/callback'))(req('GET', '/api/auth/callback?code=c&state=bad', { headers: { cookie: jar(r1) } }), r);
  assert.equal(r.h.Location, '/?signin=expired');
  assert.equal((await signIn(3600, SCOPE.split(' ')[0])).r2.h.Location, '/?signin=permissions');
});
test('signed out and tampered cookies give 401', async () => {
  for (const cookie of ['', '__Host-dw=garbage']) { const r = res(); await (await load('calendars'))(req('GET', '/api/calendars', { headers: { cookie } }), r); assert.equal(r.statusCode, 401); }
});
test('expired access token is refreshed; one bad calendar does not hide others', async () => {
  const { cookie } = await signIn(1), used = [];
  global.fetch = async (u, o) => {
    if (u.includes('/token')) return reply({ access_token: 'a2', expires_in: 3600 });
    used.push(o.headers.Authorization);
    return u.includes('bad') ? reply({ error: { message: 'nope' } }, 404) : reply({ items: [{ id: '1', start: { date: '2026-12-01' }, end: { date: '2026-12-02' } }] });
  };
  const r = res(); await (await load('events'))(req('GET', '/api/events?from=2026-12-01T05:00:00.000Z&to=2027-01-01T05:00:00.000Z&cal=good%40x&cal=bad', { headers: { cookie } }), r);
  assert.deepEqual([r.body.events.length, r.body.events[0].cal, r.body.failed], [1, 'good@x', ['bad']]);
  assert.ok(used.every((x) => x === 'Bearer a2'));
});
test('revoked access signs out', async () => {
  const { cookie } = await signIn(1);
  global.fetch = async () => reply({ error: 'invalid_grant' }, 400);
  const r = res(); await (await load('calendars'))(req('GET', '/api/calendars', { headers: { cookie } }), r);
  assert.equal(r.statusCode, 401); assert.match(r.h['Set-Cookie'][0], /Max-Age=0/);
});
test('writes need the app header and only send known fields', async () => {
  const { cookie } = await signIn(); let sent;
  global.fetch = async (u, o) => { sent = { u, ...o }; return o.method === 'DELETE' ? reply(null, 204) : reply({ id: 'n' }); };
  const ev = await load('events'); let r = res();
  await ev(req('POST', '/api/events?cal=me', { headers: { cookie }, body: {} }), r); assert.equal(r.statusCode, 403); assert.equal(sent, undefined);
  r = res(); await ev(req('PATCH', '/api/events?cal=a%2Fb&id=x%2Fy&notify=1', { headers: { cookie, 'x-daywide': '1' }, body: { summary: 'T', attendees: [] } }), r);
  assert.equal(sent.body, '{"summary":"T"}'); assert.match(sent.u, /calendars\/a%2Fb\/events\/x%2Fy\?sendUpdates=all/);
  r = res(); await ev(req('DELETE', '/api/events?cal=me&id=1', { headers: { cookie, 'x-daywide': '1' } }), r); assert.equal(r.statusCode, 200);
});
test('search asks one calendar for one page and says when there is more', async () => {
  const { cookie } = await signIn(); let asked;
  global.fetch = async (u) => { asked = new URL(u); return reply({ items: [{ id: '1', start: { date: '2026-12-01' }, end: { date: '2026-12-02' } }, { id: '2', status: 'cancelled' }], nextPageToken: 'x' }); };
  const r = res(); await (await load('events'))(req('GET', '/api/events?from=2026-12-01T05:00:00.000Z&to=2027-01-01T05:00:00.000Z&cal=a&find=book%20club', { headers: { cookie } }), r);
  assert.equal(asked.searchParams.get('q'), 'book club');
  assert.deepEqual([r.body.events.length, r.body.events[0].cal, r.body.more], [1, 'a', true]);
});
