import crypto from 'node:crypto';
import { SCOPES, config, origin, setState } from '../../lib/session.js';

export default function login(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  let id;
  try { ({ id } = config()); } catch { res.writeHead(302, { Location: '/?signin=not_configured' }); return res.end(); }
  const state = crypto.randomBytes(24).toString('base64url');
  const verifier = crypto.randomBytes(48).toString('base64url');
  setState(res, { state, verifier, at: Date.now() });
  const q = new URLSearchParams({
    client_id: id,
    redirect_uri: `${origin(req)}/api/auth/callback`,
    response_type: 'code',
    scope: SCOPES.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
    code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  res.writeHead(302, { Location: `https://accounts.google.com/o/oauth2/v2/auth?${q}` });
  res.end();
}
