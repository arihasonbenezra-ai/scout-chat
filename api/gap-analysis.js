import { evidenceGuard, evidenceInstruction } from './_evidence.js';
import { gradingInstruction, gradeFields, gradeRequirements } from './_requirements.js';
// Node runtime, not edge: this call reads a posting and makes model
// calls before it can answer, and an edge function that has not started
// its response within 25 seconds is cut off with no body. Node gets a
// minute.
export const config = { maxDuration: 60 };

// Public anon key — same one already embedded in index.html. Not a secret.
const SUPABASE_URL = 'https://peksgdlfrnymkzlrbsgi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rVG6LNvp6Uzs7F6CxSgJlA_zVobq1hy';
// The coaching library (knowledge_items, question_archetypes) is server-only: read it with the
// service key. Falls back to the publishable key only if the env var is missing.
const LIBRARY_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY;
const ALLOWED_ORIGINS = ['https://app.meetezzy.com', 'https://meetezzy.com', 'https://scout-chat.vercel.app'];

const REQUIREMENTS_SYSTEM = [
  'Extract the most important requirements from this job description.',
  'Return at most 10 - the ones that would actually distinguish a strong candidate from a weak one, not boilerplate like "team player" or "excellent communication".',
  'category is one of: experience, skill, competency, technical, domain, education, other.',
  'importance is "required" if the JD treats it as a must-have, "preferred" if it reads as a nice-to-have.'
].join('\n');

const REQUIREMENTS_TOOL = {
  name: 'record_job_requirements',
  description: 'Record structured requirements extracted from a job description.',
  input_schema: {
    type: 'object',
    properties: {
      requirements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            requirement: { type: 'string' },
            category: { type: 'string', enum: ['experience', 'skill', 'competency', 'technical', 'domain', 'education', 'other'] },
            importance: { type: 'string', enum: ['required', 'preferred'] }
          },
          required: ['requirement', 'category', 'importance']
        }
      }
    },
    required: ['requirements']
  }
};

const GAP_SYSTEM = [
  gradingInstruction, evidenceInstruction,
  'Use only the resume for evidence_quote. Prior claims are context only.',
  "You are Ezzy, assessing how well a candidate matches a target job's requirements.",
  "You are given the job's requirements, the candidate's resume, and additional career evidence Ezzy already has about this candidate from earlier sessions (may be empty).",
  '',
  'For every requirement, decide:',
  '- "matched": the resume shows this exact thing, at the level and scope the requirement names. Direct evidence, not adjacent evidence.',
  '- "partial": related experience exists but the level, scope, function, or specificity differs - e.g. the requirement says staff engineers and the evidence is senior leaders; it says a skill and the evidence is a tool that touches it. Partial is the default whenever you have to reason from adjacent experience.',
  '- "missing": no supporting evidence anywhere provided.',
  '',
  'A recruiter reading this will check it against the resume. Calibrate like one: a list of ten matched is a red flag, not a compliment. Ground every judgment in the material given. Do not guess, assume, or go easy to be encouraging - an honest "missing" is more useful than a flattering "partial".',
  'Notes: under 20 words, and every number in a note must be copied from the resume exactly (they are checked mechanically; a number not in the resume downgrades the match).'
].join('\n');

const GAP_TOOL = {
  name: 'record_gap_analysis',
  description: 'Record how well the candidate matches each job requirement.',
  input_schema: {
    type: 'object',
    properties: {
      gaps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            ...gradeFields,
            evidence_quote: { type: 'string' }
          },
          required: [...Object.keys(gradeFields), 'evidence_quote']
        }
      }
    },
    required: ['gaps']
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

async function useResumeReviewCredit(userId) {
  try {
    var res = await fetch(SUPABASE_URL + '/rest/v1/rpc/use_resume_review_credit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY
      },
      body: JSON.stringify({ p_user_id: userId })
    });
    if (!res.ok) return false;
    return await res.json();
  } catch (e) {
    return false;
  }
}

async function fetchKnownClaims(token, userId) {
  try {
    var res = await fetch(
      SUPABASE_URL + '/rest/v1/career_claims?user_id=eq.' + userId +
      '&select=claim_type,label,status,evidence&order=last_seen_at.desc&limit=20',
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token } }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch (e) {
    return [];
  }
}

function claimsToText(claims) {
  if (!claims || !claims.length) return 'None yet.';
  return claims.map(function (c) {
    var quote = c.evidence && c.evidence[0] && c.evidence[0].quote;
    return '- [' + c.claim_type + '] ' + c.label + ' (' + c.status + ')' + (quote ? ' - "' + quote + '"' : '');
  }).join('\n');
}

// Shared, non-personal knowledge (see 0012_ezzy_knowledge_base.sql /
// 0018_seed_recruiting_knowledge.sql) - one Postgres read, not an extra
// Anthropic call, same pattern as api/chat.js's resume mode.
async function fetchRecruitingKnowledge() {
  try {
    var res = await fetch(
      SUPABASE_URL + '/rest/v1/knowledge_items?category=eq.recruiting&subject=is.null' +
      '&select=claim,status&order=confidence.desc.nullslast&limit=5',
      { headers: { apikey: LIBRARY_KEY, Authorization: 'Bearer ' + LIBRARY_KEY } }
    );
    if (!res.ok) return [];
    return await res.json();
  } catch (e) {
    return [];
  }
}

function knowledgeToText(items) {
  if (!items || !items.length) return null;
  return items.map(function (i) {
    return '- ' + i.claim + (i.status === 'opinion' ? ' (advice)' : '');
  }).join('\n');
}

async function anthropicToolCall(model, system, userContent, tool, maxTokens) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': process.env.ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    },
    body: JSON.stringify({
      model: model,
      output_config: { effort: 'high' },
      max_tokens: maxTokens,
      system: system,
      messages: [{ role: 'user', content: userContent }],
      tools: [tool],
      tool_choice: { type: 'tool', name: tool.name }
    })
  });
  const data = await res.json();
  const toolUse = (data.content || []).find(function (b) { return b.type === 'tool_use'; });
  return toolUse ? toolUse.input : null;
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

    var sub = await fetchSubscription(token, user.id);
    var entitled = hasActiveAccess(sub);
    var hasCredit = sub && sub.resume_review_credits > 0;
    if (!entitled && !hasCredit) {
      return res.status(403).json({ error: 'upgrade_required' });
    }

    var body = req.body || {};
    var resumeText = typeof body.resumeText === 'string' ? body.resumeText.slice(0, 20000) : '';
    var jdText = typeof body.jdText === 'string' ? body.jdText.slice(0, 20000) : '';
    if (!resumeText || !jdText) return res.status(400).json({ error: 'resumeText and jdText required' });
    // A requirement list can only come from a real posting. A short entry
    // ("Senior Recruiter @ Figma") would make the model invent requirements
    // and then grade the resume against its own invention. Refuse here as
    // well as in the client so no path can produce a fabricated match box.
    var jdLines = jdText.split(/\n/).filter(function (l) { return l.trim(); }).length;
    if (jdText.trim().length < 400 && jdLines < 4) {
      return res.status(200).json({ requirements: [], gaps: [], skipped: 'jd_too_short' });
    }

    var reqOutput = await anthropicToolCall(
      'claude-haiku-5-5', REQUIREMENTS_SYSTEM, 'Job description:\n\n' + jdText,
      REQUIREMENTS_TOOL, 1200
    );
    var requirements = (reqOutput && Array.isArray(reqOutput.requirements)) ? reqOutput.requirements.slice(0, 10) : [];
    if (!requirements.length) return res.status(200).json({ requirements: [], gaps: [] });

    var claims = await fetchKnownClaims(token, user.id);
    var userContent = [
      'Job requirements:',
      requirements.map(function (r, i) { return (i + 1) + '. [' + r.importance + '] ' + r.requirement; }).join('\n'),
      '',
      'Candidate resume:',
      resumeText,
      '',
      'Additional known evidence about this candidate from earlier sessions:',
      claimsToText(claims)
    ].join('\n');

    var recruitingKnowledgeText = knowledgeToText(await fetchRecruitingKnowledge());
    var gapSystem = GAP_SYSTEM + '\n\n' + 'Today is ' + new Date().toISOString().slice(0, 10) + '. Count "present" and "current" roles up to today.';
    if (recruitingKnowledgeText) {
      gapSystem += '\n\nEzzy knowledge base - general recruiting/resume-screening knowledge to inform your judgment (do not cite it in the notes, just use it to judge more like an experienced recruiter would):\n' + recruitingKnowledgeText;
    }

    var gaps = await gradeRequirements(requirements, correction =>
      anthropicToolCall('claude-haiku-5-5', gapSystem + correction, userContent, GAP_TOOL, 2400));
    if (!gaps) return res.status(502).json({ error: 'Ezzy could not assess every requirement. Please try again.' });

    // Evidence notes are paraphrases, not quotes, so the one hard check that
    // is cheap and decisive is numbers: every number in a note must exist in
    // the resume (whole-number match). A note that fails is marked unverified
    // and a "matched" on it drops to "partial".
    var normT = function (t) { return String(t || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9$%'+.\-]+/g, ' ').trim(); };
    var srcTokens = normT(resumeText).split(' ');
    var cores = {};
    srcTokens.forEach(function (t) { var c = t.replace(/[^0-9.]/g, '').replace(/\.$/, ''); if (c) cores[c] = true; });
    var unverified = 0;
    gaps = gaps.map(evidenceGuard(resumeText)).map(function (g) {
      if (g.unverified) { unverified++; return g; }
      if (!g || typeof g.note !== 'string') return g;
      var bad = normT(g.note).split(' ').filter(function (t) {
        if (!/\d/.test(t) || srcTokens.indexOf(t) !== -1) return false;
        var c = t.replace(/[^0-9.]/g, '').replace(/\.$/, '');
        return c && !cores[c];
      });
      if (!bad.length) return g;
      unverified++;
      return {
        ...g, unverified: true,
        status: g.status === 'matched' ? 'partial' : g.status,
        note: 'Evidence not verified against your resume (' + bad.join(', ') + ' not found). Treat as partial.'
      };
    });
    if (unverified) console.log('[gap-guard] unverified notes', unverified);

    if (gaps.length) {
      try {
        await fetch(SUPABASE_URL + '/rest/v1/resume_gap_analyses', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            apikey: SUPABASE_ANON_KEY,
            Authorization: 'Bearer ' + token
          },
          body: JSON.stringify([{
            user_id: user.id,
            jd_text: jdText,
            requirements: requirements,
            gaps: gaps
          }])
        });
      } catch (e) {
        // saving history is best-effort - never block returning the analysis over it
      }
    }

    // Only spend a purchased credit - an active Job Search/Career plan grants
    // this for free, nothing to consume.
    if (!entitled && hasCredit) {
      await useResumeReviewCredit(user.id);
    }

    return res.status(200).json({ requirements: requirements, gaps: gaps });
  } catch (err) {
    return res.status(500).json({ error: 'Gap analysis error', detail: err.message });
  }
}
