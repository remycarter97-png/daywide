import { HttpError, accessToken, google, handler } from '../lib/session.js';

const FIELDS = 'nextPageToken,items(id,iCalUID,status,summary,description,location,start,end,colorId,recurringEventId,recurrence,htmlLink,hangoutLink,eventType,transparency,organizer(self,email,displayName),guestsCanModify,attendees(email,displayName,self,responseStatus,resource))';
const ISO = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/;
const base = (cal) => `calendars/${encodeURIComponent(cal)}/events`;
const need = (q, name) => { const v = q.get(name); if (!v) throw new HttpError(400, 'bad_request', `Missing ${name}`); return v; };
const notify = (q) => `sendUpdates=${q.get('notify') === '1' ? 'all' : 'none'}`;
const EDITABLE = ['summary', 'description', 'location', 'start', 'end', 'recurrence'];
const pick = (b) => Object.fromEntries(EDITABLE.filter((k) => b && k in b).map((k) => [k, b[k]]));

// One page is plenty for a search, and keeps the reply small.
async function find(token, cal, from, to, text) {
  const p = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '1000', timeMin: from, timeMax: to, fields: FIELDS });
  if (text) p.set('q', text);
  const d = await google(token, `${base(cal)}?${p}`);
  return { events: (d.items || []).filter((e) => e.status !== 'cancelled' && e.start).map((e) => ({ ...e, cal })), more: !!d.nextPageToken };
}

async function list(token, cal, from, to) {
  const items = [];
  let page = '';
  do {
    const p = new URLSearchParams({ singleEvents: 'true', maxResults: '2500', timeMin: from, timeMax: to, fields: FIELDS });
    if (page) p.set('pageToken', page);
    const d = await google(token, `${base(cal)}?${p}`);
    items.push(...(d.items || []));
    page = d.nextPageToken || '';
  } while (page);
  return items.filter((e) => e.status !== 'cancelled' && e.start);
}

export default handler({
  // Many calendars at once; one that fails does not hide the others.
  async GET(req, res, q) {
    const token = await accessToken(req, res);
    if (q.get('id')) return google(token, `${base(need(q, 'cal'))}/${encodeURIComponent(q.get('id'))}`);
    const from = need(q, 'from'), to = need(q, 'to'), cals = q.getAll('cal').slice(0, 60);
    if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, 'bad_request');
    if (q.has('find')) return find(token, need(q, 'cal'), from, to, q.get('find').slice(0, 300));
    const results = await Promise.allSettled(cals.map((c) => list(token, c, from, to)));
    const events = [], failed = [];
    results.forEach((r, i) => (r.status === 'fulfilled' ? events.push(...r.value.map((e) => ({ ...e, cal: cals[i] }))) : failed.push(cals[i])));
    if (cals.length && failed.length === cals.length) throw results[0].reason;
    return { events, failed };
  },
  async POST(req, res, q) {
    const token = await accessToken(req, res);
    return google(token, `${base(need(q, 'cal'))}?${notify(q)}`, { method: 'POST', body: JSON.parse(JSON.stringify(pick(req.body), (k, v) => v ?? undefined)) });
  },
  async PATCH(req, res, q) {
    const token = await accessToken(req, res);
    return google(token, `${base(need(q, 'cal'))}/${encodeURIComponent(need(q, 'id'))}?${notify(q)}`, { method: 'PATCH', body: pick(req.body) });
  },
  async DELETE(req, res, q) {
    const token = await accessToken(req, res);
    await google(token, `${base(need(q, 'cal'))}/${encodeURIComponent(need(q, 'id'))}?${notify(q)}`, { method: 'DELETE' });
  },
});
