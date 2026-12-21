import { discover } from './_discovery.js';
import { handleDirections } from './_directions.js';

// Public anon key — same one already embedded in index.html. Not a secret.
const SUPABASE_URL = 'https://peksgdlfrnymkzlrbsgi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rVG6LNvp6Uzs7F6CxSgJlA_zVobq1hy';
const ALLOWED_ORIGINS = ['https://app.meetezzy.com', 'https://meetezzy.com', 'https://scout-chat.vercel.app'];

const EXTRACT_SYSTEM = [
  'You are a structured-data extractor for a career-coaching product. You are not talking to the candidate - you are reading their resume and pulling out factual claims about their career.',
  '',
  'Extract only what is directly supported by the text. Do not invent experience, metrics, or skills.',
  '',
  'For every claim, set "status":',
  '- "fact": the resume states this directly.',
  '- "inference": reasonably concluded from the resume but not stated in those words (e.g. seniority implied by scope of responsibility).',
  '',
  'Every claim needs an evidence_quote: the exact phrase from the resume it is based on.',
  '',
  'claim_type is one of: experience, skill, achievement, goal, preference.',
  'For skill claims, set detail.proficiency to one of beginner, intermediate, advanced based on how the resume uses the skill (years, depth, ownership). Include the important skills - tools, methods, domains - not just programming languages.',
  'Extract at most 20 claims. Prioritize the highest-signal ones over exhaustive coverage.',
  '',
  'Profile fields: years_experience is total professional years (a number, estimate from dates). seniority_level is one of intern, entry, mid, senior, staff, principal, manager, director, vp, exec. Set target_role_title ONLY if the resume itself states an objective or target role (e.g. a headline or summary saying what they are looking for); otherwise omit it.'
].join('\n');

const EXTRACT_TOOL = {
  name: 'record_career_claims',
  description: "Record structured career claims extracted from the candidate's resume.",
  input_schema: {
    type: 'object',
    properties: {
      profile: {
        type: 'object',
        properties: {
          career_stage: { type: 'string' },
          current_role: { type: 'string' },
          current_industry: { type: 'string' },
          years_experience: { type: 'number' },
          seniority_level: { type: 'string', enum: ['intern', 'entry', 'mid', 'senior', 'staff', 'principal', 'manager', 'director', 'vp', 'exec'] },
          target_role_title: { type: 'string' }
        }
      },
      claims: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            claim_type: { type: 'string', enum: ['experience', 'skill', 'achievement', 'goal', 'preference'] },
            label: { type: 'string' },
            status: { type: 'string', enum: ['fact', 'inference'] },
            confidence: { type: 'number' },
            detail: { type: 'object' },
            evidence_quote: { type: 'string' }
          },
          required: ['claim_type', 'label', 'status', 'evidence_quote']
        }
      }
    },
    required: ['claims']
  }
};

function corsOrigin(req) {
  var origin = req.headers && (req.headers.origin || req.headers.Origin);
  return ALLOWED_ORIGINS.indexOf(origin) !== -1 ? origin : ALLOWED_ORIGINS[0];
}

async function getAuthedUser(token) {
  if (!token) return null;
  var res = await fetch(SUPABASE_URL + '/auth/v1/user', {
    headers: { Authorization: 'Bearer ' + token, apikey: SUPABASE_ANON_KEY }
  });
  if (!res.ok) return null;
  var data = await res.json();
  return data && data.id ? data : null;
}

async function fetchProfile(token, userId) {
  try {
    var res = await fetch(
      SUPABASE_URL + '/rest/v1/career_profile?user_id=eq.' + userId + '&select=*',
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token } }
    );
    if (!res.ok) return null;
    var rows = await res.json();
    return rows && rows[0] ? rows[0] : null;
  } catch (e) {
    return null;
  }
}

async function fetchSubscription(token, userId) {
  try {
    var res = await fetch(
      SUPABASE_URL + '/rest/v1/subscriptions?user_id=eq.' + userId + '&select=*',
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token } }
    );
    if (!res.ok) return null;
    var rows = await res.json();
    return rows && rows[0] ? rows[0] : null;
  } catch (e) {
    return null;
  }
}

function hasActiveAccess(sub) {
  if (!sub || sub.status !== 'active') return false;
  if (sub.plan !== 'job_search' && sub.plan !== 'career') return false;
  if (sub.current_period_end && new Date(sub.current_period_end).getTime() < Date.now()) return false;
  return true;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', corsOrigin(req));
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    var authHeader = req.headers && (req.headers.authorization || req.headers.Authorization);
    var token = authHeader && authHeader.indexOf('Bearer ') === 0 ? authHeader.slice(7) : null;
    var user = await getAuthedUser(token);
    if (!user) return res.status(401).json({ error: 'Sign in required' });

    var body = req.body || {};
    // Directions shares this function (function cap) and is open to every
    // signed-in account: it is the door that leads to a target.
    if (body.action === 'directions') return handleDirections(req, res, user, token);

    var sub = await fetchSubscription(token, user.id);
    if (!hasActiveAccess(sub) && !(sub && sub.resume_review_credits > 0)) {
      return res.status(403).json({ error: 'upgrade_required' });
    }

    var resumeText = typeof body.resumeText === 'string' ? body.resumeText.slice(0, 20000) : '';
    var jdText = typeof body.jdText === 'string' ? body.jdText.slice(0, 20000) : '';
    if (!resumeText) return res.status(400).json({ error: 'resumeText required' });

    if (body.action === 'discover') {
      if (!hasActiveAccess(sub) || sub.plan !== 'career') return res.status(403).json({error:'upgrade_required'});
      const result = await discover(body, resumeText, jdText);
      return res.status(result.status || 200).json(result);
    }

    // Keep the resume itself on the profile before anything else can fail:
    // the opportunity verdict, the written fixes and the review shortcut all
    // read it from here, whichever door it came in through (onboarding or a
    // review). A resume shorter than this is a fragment, not a resume.
    if (resumeText.trim().length >= 200) {
      var stamp = new Date().toISOString();
      await fetch(SUPABASE_URL + '/rest/v1/career_profile?on_conflict=user_id', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + token,
          Prefer: 'resolution=merge-duplicates'
        },
        body: JSON.stringify([{ user_id: user.id, resume_text: resumeText, resume_updated_at: stamp, updated_at: stamp }])
      }).catch(function (e) { console.error('[extract] resume_text write failed', e && e.message); });
    }

    // Job requirements describe the employer, never the candidate.
    var userMsg = 'Resume:\n\n' + resumeText;

    const claudeRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        max_tokens: 2000,
        system: EXTRACT_SYSTEM + '\n\n' + 'Today is ' + new Date().toISOString().slice(0, 10) + '. Count "present" and "current" roles up to today.',
        messages: [{ role: 'user', content: userMsg }],
        tools: [EXTRACT_TOOL],
        tool_choice: { type: 'tool', name: 'record_career_claims' }
      })
    });
    const claudeData = await claudeRes.json();
    const toolUse = (claudeData.content || []).find(function (b) { return b.type === 'tool_use'; });
    if (!toolUse) return res.status(502).json({ error: 'Extraction failed', detail: claudeData });

    var extracted = toolUse.input || {};
    var claims = Array.isArray(extracted.claims) ? extracted.claims.slice(0, 20) : [];
    var today = new Date().toISOString().slice(0, 10);

    // A "fact" must be backed by a quote that is actually in the resume.
    // The model is told to quote exactly but sometimes paraphrases (and
    // can change a number in the process). Compare with whitespace and
    // punctuation loosened; if the quote is not found, the claim is kept
    // but downgraded to an inference so the panel never shows an invented
    // quote as a fact.
    var normalize = function (t) {
      return String(t || '').toLowerCase().replace(/[\u2018\u2019\u201c\u201d]/g, "'").replace(/[^a-z0-9$%+.\-]+/g, ' ').trim();
    };
    var resumeNorm = normalize(resumeText);
    var quoteInSource = function (q) {
      var n = normalize(q);
      return n.length >= 8 && resumeNorm.indexOf(n) !== -1;
    };

    var rows = claims
      .filter(function (c) { return c && c.claim_type && c.label && c.evidence_quote; })
      .map(function (c) {
        var verified = quoteInSource(c.evidence_quote);
        return {
          user_id: user.id,
          claim_type: c.claim_type,
          label: String(c.label).slice(0, 200),
          status: (c.status === 'inference' || !verified) ? 'inference' : 'fact',
          confidence: typeof c.confidence === 'number' ? c.confidence : null,
          detail: c.detail && typeof c.detail === 'object' ? c.detail : {},
          evidence: [{ source: 'resume', quote: String(c.evidence_quote).slice(0, 400), date: today, verified: verified }],
          last_seen_at: new Date().toISOString()
        };
      });

    if (rows.length) {
      const upsertRes = await fetch(SUPABASE_URL + '/rest/v1/career_claims?on_conflict=user_id,claim_type,label', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + token,
          Prefer: 'resolution=merge-duplicates,return=representation'
        },
        body: JSON.stringify(rows)
      });
      if (!upsertRes.ok) {
        const errText = await upsertRes.text();
        return res.status(502).json({ error: 'Could not save claims', detail: errText });
      }
    }

    var profile = extracted.profile && typeof extracted.profile === 'object' ? extracted.profile : null;
    if (profile) {
      // Merge into the existing row rather than overwriting: a resume that
      // says less than the last one must not blank out what Ezzy already
      // knows, and a user-stated target (target_source = 'stated' or
      // 'discovered') is never replaced by a resume objective line.
      var existing = (await fetchProfile(token, user.id)) || {};
      var next = { user_id: user.id, updated_at: new Date().toISOString() };
      if (profile.career_stage) next.career_stage = String(profile.career_stage).slice(0, 80);
      if (profile.current_role) next.current_role_title = String(profile.current_role).slice(0, 120);
      if (profile.current_industry) next.current_industry = String(profile.current_industry).slice(0, 120);
      if (typeof profile.years_experience === 'number' && profile.years_experience >= 0 && profile.years_experience < 70) {
        next.years_experience = Math.round(profile.years_experience * 10) / 10;
      }
      if (profile.seniority_level) next.seniority_level = String(profile.seniority_level).slice(0, 40);
      var resumeTarget = profile.target_role_title ? String(profile.target_role_title).trim().slice(0, 120) : '';
      var canSetTarget = !existing.target_role_title || existing.target_source === 'prep_role';
      if (resumeTarget && canSetTarget) {
        next.target_role_title = resumeTarget;
        next.target_source = 'resume';
        next.target_set_at = new Date().toISOString();
      }
      if (Object.keys(next).length > 2) {
        await fetch(SUPABASE_URL + '/rest/v1/career_profile?on_conflict=user_id', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            Authorization: 'Bearer ' + token,
            Prefer: 'resolution=merge-duplicates'
          },
          body: JSON.stringify([next])
        });
      }
    }

    return res.status(200).json({ savedCount: rows.length, claims: rows });
  } catch (err) {
    return res.status(500).json({ error: 'Extraction error', detail: err.message });
  }
}
