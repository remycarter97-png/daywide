import { clearSession, handler, readSession } from '../../lib/session.js';

export default handler({
  async POST(req, res) {
    const s = readSession(req);
    clearSession(res);
    if (s?.refresh) {
      await fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: s.refresh }),
      }).catch(() => {});
    }
  },
});
