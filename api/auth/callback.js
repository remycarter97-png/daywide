import { SCOPES, clearState, origin, readState, setSession, tokenRequest } from '../../lib/session.js';

export default async function callback(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const go = (to) => { res.writeHead(302, { Location: to }); res.end(); };
  try {
    const q = new URL(req.url, 'http://x').searchParams;
    const saved = readState(req);
    clearState(res);
    if (q.get('error')) return go('/?signin=cancelled');
    if (!saved || saved.state !== q.get('state') || Date.now() - saved.at > 600_000) return go('/?signin=expired');
    const { ok, data } = await tokenRequest({
      grant_type: 'authorization_code', code: q.get('code') || '', code_verifier: saved.verifier,
      redirect_uri: `${origin(req)}/api/auth/callback`,
    });
    if (!ok || !data.refresh_token) { console.error('token exchange failed', data.error); return go('/?signin=failed'); }
    const granted = (data.scope || '').split(' ');
    if (!SCOPES.every((s) => granted.includes(s))) return go('/?signin=permissions');
    setSession(res, { refresh: data.refresh_token, access: data.access_token, expires: Date.now() + data.expires_in * 1000 });
    go('/');
  } catch (e) { console.error(e); go('/?signin=failed'); }
}
