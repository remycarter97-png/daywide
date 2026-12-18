import { accessToken, google, handler } from '../lib/session.js';

export default handler({
  async GET(req, res) {
    const token = await accessToken(req, res);
    const out = [];
    let page = '';
    do {
      const d = await google(token, `users/me/calendarList?maxResults=250${page && `&pageToken=${encodeURIComponent(page)}`}`);
      out.push(...(d.items || []));
      page = d.nextPageToken || '';
    } while (page);
    return {
      calendars: out.map((c) => ({
        id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor || '#5f7d95',
        primary: !!c.primary, selected: !!c.selected, canEdit: c.accessRole === 'owner' || c.accessRole === 'writer',
      })),
    };
  },
});
