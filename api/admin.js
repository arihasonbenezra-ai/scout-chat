// Keep admin tools on the existing function. Only serve allowlisted pages
// after verifying the same session used to grant access.
import { readFile } from 'node:fs/promises';
import login from './_admin-login.js';
import grant, { sessionExpiry } from './_admin-grant.js';

import instagram from './_instagram.js';
import reelDraft from './_reel-draft.js';
import socialHooks from './_social-hooks.js';
import redditCopy from './_reddit-copy.js';
import videoVoice from './_video-voice.js';
import draftEmail from './_draft-email.js';

const pages = new Map([
  ['studio', 'studio.html'],
  ['design', 'design.html'],
  ['email', 'invite.html'],
  ['social', 'make.html'],
  ['templates', 'social.html']
]);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'GET' && process.env.INSTAGRAM_SCHEDULE_SECRET?.trim() &&
      req.headers?.authorization === 'Bearer '+process.env.INSTAGRAM_SCHEDULE_SECRET.trim()) {
    return instagram({op:'scheduleCron'},null,res);
  }
  if (req.method === 'GET' && process.env.CRON_SECRET &&
      req.headers?.authorization === 'Bearer '+process.env.CRON_SECRET) {
    return instagram({op:'cron'},null,res);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { action, tool } = req.body || {};
  if (action === 'login') return login(req, res);
  if (action === 'grant') return grant(req, res);
  const expiresAt = sessionExpiry(req.headers?.['x-admin-session']);
  if (!expiresAt) return res.status(401).json({ error: 'Unauthorized' });
  if (action === 'instagram' && req.body.op==='reelDraft') return reelDraft(req.body,res);
  if (action === 'redditDraft') return redditCopy(req.body,res);
  if (action === 'instagram' && req.body.op==='creativeHooks') return socialHooks(req.body,res);
  if (action === 'instagram' && ['videoVoices','videoVoiceover'].includes(req.body.op)) return videoVoice(req.body,res);
  if (action === 'instagram' && !['cron','scheduleCron'].includes(req.body.op)) return instagram(req.body,req.headers['x-admin-session'],res);
  if (action === 'draftEmail') return draftEmail(req.body.prompt, res, req.body.booking===true);
  if (action === 'session') return res.status(200).json({ ok: true, expiresAt });
  if (action !== 'tool' || !pages.has(tool)) return res.status(400).json({ error: 'Unknown admin tool' });
  try {
    const html = await readFile(process.cwd() + '/api/_admin-pages/' + pages.get(tool), 'utf8');
    return res.status(200).json({ html, expiresAt });
  } catch {
    return res.status(500).json({ error: 'This tool is temporarily unavailable.' });
  }
}
