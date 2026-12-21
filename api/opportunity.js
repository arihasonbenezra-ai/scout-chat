import { createHash } from 'node:crypto';
import { evidenceGuard, evidenceInstruction } from './_evidence.js';
import { gradingInstruction, gradeFields, gradeRequirements, fitScore } from './_requirements.js';
// Node runtime, not edge: this call reads a posting and makes model
// calls before it can answer, and an edge function that has not started
// its response within 25 seconds is cut off with no body. Node gets a
// minute.
export const config = { maxDuration: 60 };
import { fetchDescription, payFromText, payColumns } from './_jobs.js';
import { handleWants } from './_wants.js';

// Opportunities: a pasted posting -> a career_opportunities row with a fit
// score computed here, not by the model. The model does two bounded jobs:
// read the posting (company, role, stated facts, requirements) and grade
// each requirement against the candidate's evidence. Every number in a
// grading note must exist in that evidence or the row is downgraded, same
// rule as api/gap-analysis.js.

// Public anon key — same one already embedded in index.html. Not a secret.
const SUPABASE_URL = 'https://peksgdlfrnymkzlrbsgi.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_rVG6LNvp6Uzs7F6CxSgJlA_zVobq1hy';
const ALLOWED_ORIGINS = ['https://app.meetezzy.com', 'https://meetezzy.com', 'https://scout-chat.vercel.app'];

const POSTING_SYSTEM = [
  'You are reading a job posting for a career-coaching product. Record only what the posting itself states. Never guess a company, location, level, or salary that is not written in the text; leave the field out instead.',
  'company: the hiring company name as written. role_title: the job title as written.',
  'location: city/region if stated. work_type: remote | hybrid | onsite only if the posting says so.',
  'level: one of entry, mid, senior, staff, principal, manager, director, vp, exec, only if the posting states or clearly implies it (e.g. "Senior" in the title).',
  'comp_min / comp_max: annual base salary in whole currency units, only if a range or figure is printed in the posting.',
  'requirements: at most 10, the ones that would distinguish a strong candidate from a weak one, not boilerplate like "team player". importance is "required" if the posting treats it as a must-have, "preferred" if it reads as a nice-to-have.'
].join('\n');

const POSTING_TOOL = {
  name: 'record_job_posting',
  description: 'Record the facts a job posting states and its key requirements.',
  input_schema: {
    type: 'object',
    properties: {
      company: { type: 'string' },
      role_title: { type: 'string' },
      location: { type: 'string' },
      work_type: { type: 'string', enum: ['remote', 'hybrid', 'onsite'] },
      level: { type: 'string', enum: ['entry', 'mid', 'senior', 'staff', 'principal', 'manager', 'director', 'vp', 'exec'] },
      comp_min: { type: 'number' },
      comp_max: { type: 'number' },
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
    required: ['role_title', 'requirements']
  }
};

const GAP_SYSTEM = [
  gradingInstruction, evidenceInstruction,
  "You are Ezzy, assessing how well a candidate matches a job's requirements.",
  "Use only resume passages and verbatim quotes from fact claims as evidence. Profile labels and inferences are context only.",
  "You are given the requirements and everything Ezzy knows about the candidate: their most recent resume (may be absent), profile facts, and career claims each backed by a quote.",
  '',
  'For every requirement, decide:',
  '- "matched": the evidence shows this exact thing, at the level and scope the requirement names. Direct evidence, not adjacent evidence.',
  '- "partial": related experience exists but the level, scope, function, or specificity differs. Partial is the default whenever you have to reason from adjacent experience.',
  '- "missing": no supporting evidence anywhere provided.',
  '',
  'A recruiter will check this against the resume. Calibrate like one: ten matched is a red flag, not a compliment. Ground every judgment in the material given. Do not guess, assume, or go easy to be encouraging.',
  'Notes: under 20 words, and every number in a note must be copied from the evidence exactly (they are checked mechanically; a number not in the evidence downgrades the match).',
  'For matched and partial, copy the one passage from the resume or a claim that supports it into evidence_quote, verbatim, 8 to 200 characters. It is checked mechanically: a quote that is not verbatim is dropped, and a matched with no verifiable quote becomes partial.'
].join('\n');

const GAP_TOOL = {
  name: 'record_gap_analysis',
  description: 'Record how well the candidate matches each requirement.',
  input_schema: {
    type: 'object',
    properties: {
      gaps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            ...gradeFields,
            evidence_quote: { type: 'string', description: 'Verbatim passage from the resume or a claim that supports a matched or partial. Empty for missing.' }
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

function authHeaders(token) {
  return { apikey: SUPABASE_ANON_KEY, Authorization: 'Bearer ' + token };
}

async function getAuthedUser(token) {
  if (!token) return null;
  var res = await fetch(SUPABASE_URL + '/auth/v1/user', { headers: authHeaders(token) });
  if (!res.ok) return null;
  var data = await res.json();
  return data && data.id ? data : null;
}

async function restRows(token, path, strict = false) {
  try {
    var res = await fetch(SUPABASE_URL + '/rest/v1/' + path, { headers: authHeaders(token) });
    if (!res.ok) throw Error('Could not read the career record');
    const rows = await res.json();
    if (!Array.isArray(rows)) throw Error('Invalid career record');
    return rows;
  } catch (e) {
    if (strict) throw e;
    return [];
  }
}

function hasCareerPlan(sub) {
  if (!sub || sub.status !== 'active' || sub.plan !== 'career') return false;
  if (sub.current_period_end && new Date(sub.current_period_end).getTime() < Date.now()) return false;
  return true;
}

function claimsToText(claims) {
  if (!claims || !claims.length) return 'None.';
  return claims.map(function (c) {
    var quote = c.evidence && c.evidence[0] && c.evidence[0].quote;
    var prof = c.detail && c.detail.proficiency ? ', ' + c.detail.proficiency : '';
    return '- [' + c.claim_type + prof + '] ' + c.label + ' (' + c.status + ')' + (quote ? ' - "' + quote + '"' : '');
  }).join('\n');
}

function profileToText(p) {
  if (!p) return 'None.';
  var bits = [];
  if (p.current_role_title) bits.push('Current role: ' + p.current_role_title + (p.current_industry ? ' (' + p.current_industry + ')' : ''));
  if (p.years_experience) bits.push('Years of experience: ' + p.years_experience);
  if (p.seniority_level) bits.push('Seniority: ' + p.seniority_level);
  if (p.target_role_title) bits.push('Target role: ' + p.target_role_title + (p.target_level ? ', ' + p.target_level : ''));
  return bits.length ? bits.join('\n') : 'None.';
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
  if (!toolUse) {
    // Say why, in the log and to the caller, instead of a bare null.
    var why = data && data.error ? (data.error.type + ': ' + data.error.message) : ('no tool_use, stop_reason ' + (data && data.stop_reason));
    console.error('[anthropic] ' + model + ' ' + res.status + ' ' + why);
    anthropicToolCall.lastError = String(why).slice(0, 300);
    return null;
  }
  anthropicToolCall.lastError = null;
  return toolUse.input;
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

    var subs = await restRows(token, 'subscriptions?user_id=eq.' + user.id + '&select=plan,status,current_period_end');
    if (!hasCareerPlan(subs[0])) return res.status(403).json({ error: 'upgrade_required' });

    var body = req.body || {};
    // Is it for you? shares this function (deployment function cap).
    if (body.action === 'wants') return handleWants(req, res, user, token, restRows, authHeaders);
    var jdText = typeof body.jdText === 'string' ? body.jdText.trim().slice(0, 20000) : '';
    var url = typeof body.url === 'string' ? body.url.trim().slice(0, 500) : '';
    if (!/^https?:\/\//i.test(url)) url = '';

    let previous = null;
    if (body.action === 'refresh') {
      const id = body.opportunityId;
      if (typeof id !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id))
        return res.status(400).json({error:'Invalid opportunity'});
      [previous] = await restRows(token,'career_opportunities?id=eq.'+id+'&user_id=eq.'+user.id+'&select=*',true);
      if (!previous) return res.status(404).json({error:'Opportunity not found'});
      if (!['considering','applied','screening','interviewing'].includes(previous.stage))
        return res.status(200).json({opportunity:previous,unchanged:true});
      jdText = previous.jd_text || '';
    }

    // A role picked from "Roles for you": the posting is read from the
    // company's own job-board feed now, not from what the candidate pasted.
    var listing = null, listingKey = null;
    if (!previous && typeof body.listingId === 'string' && /^[0-9a-f-]{16,}$/i.test(body.listingId)) {
      var ls = await restRows(token, 'job_listings?id=eq.' + body.listingId + '&select=id,company,title,location,url,ats,slug,external_id,comp_min,comp_max,comp_currency,comp_interval');
      listing = ls[0];
      if (!listing) return res.status(404).json({ error: 'listing_not_found' });
      listingKey = listing.ats + ':' + listing.slug + ':' + listing.external_id;
      // Checked before: hand back the same opportunity instead of scoring twice.
      var prior = await restRows(token, 'career_opportunities?user_id=eq.' + user.id + '&source=eq.job_feed&external_id=eq.' + encodeURIComponent(listingKey) + '&select=*&limit=1');
      if (prior[0]) return res.status(200).json({ opportunity: prior[0], existing: true });
      var desc = '';
      try { desc = await fetchDescription(listing.ats, listing.slug, listing.external_id); }
      catch (e) { return res.status(502).json({ error: 'listing_unavailable', detail: String(e && e.message || e).slice(0, 160) }); }
      jdText = [listing.title, listing.company, listing.location ? 'Location: ' + listing.location : '', '', desc].join('\n').trim().slice(0, 20000);
      url = listing.url;
      // The full posting is in hand: read the pay range from it and keep it
      // on the listing. This is how feeds that do not carry the text in
      // the nightly call (SmartRecruiters, Rippling) get their ranges.
      if (listing.comp_min == null && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        var pay = payFromText(desc);
        if (pay) {
          listing.comp_min = pay.min; listing.comp_max = pay.max; listing.comp_currency = pay.currency; listing.comp_interval = pay.interval;
          fetch(SUPABASE_URL + '/rest/v1/job_listings?id=eq.' + listing.id, {
            method: 'PATCH', headers: { 'Content-Type': 'application/json', apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + process.env.SUPABASE_SERVICE_ROLE_KEY, Prefer: 'return=minimal' },
            body: JSON.stringify(payColumns(pay))
          }).catch(function (e) { console.log('[opp] pay write failed', String(e && e.message || e).slice(0, 120)); });
        }
      }
    }
    // A requirement list can only come from a real posting; a one-liner
    // would make the model invent requirements and then grade against them.
    var jdLines = jdText.split(/\n/).filter(function (l) { return l.trim(); }).length;
    if (!previous && (!jdText || (jdText.length < 400 && jdLines < 4))) {
      return res.status(400).json({ error: 'posting_too_short' });
    }

    // Never treat an unavailable evidence source as a missing qualification.
    const [evidence, posting] = await Promise.all([
      Promise.all([
        restRows(token, 'career_profile?user_id=eq.' + user.id + '&select=*', true),
        restRows(token, 'career_claims?user_id=eq.' + user.id + '&select=claim_type,label,status,detail,evidence&order=last_seen_at.desc,id.asc&limit=120', true),
        restRows(token, 'conversations?user_id=eq.' + user.id + '&mode=eq.resume&resume_text=not.is.null&select=resume_text&order=created_at.desc&limit=1', true)
      ]),
      previous ? {...previous.posting,role_title:previous.role_title} :
        anthropicToolCall('claude-haiku-5-5', POSTING_SYSTEM, 'Job posting:\n\n' + jdText, POSTING_TOOL, 1500)
    ]);
    if (!posting || !posting.role_title) return res.status(502).json({ error: 'Could not read that posting', detail: anthropicToolCall.lastError || 'the posting read returned no title' });
    var requirements = Array.isArray(posting.requirements) ? posting.requirements.slice(0, 10) : [];
    var meta = {
      location: posting.location ? String(posting.location).slice(0, 120) : null,
      work_type: posting.work_type || null,
      level: posting.level || null,
      comp_min: typeof posting.comp_min === 'number' && posting.comp_min > 0 ? Math.round(posting.comp_min) : null,
      comp_max: typeof posting.comp_max === 'number' && posting.comp_max > 0 ? Math.round(posting.comp_max) : null,
      requirements: requirements
    };
    // A range read straight from the feed beats the model's reading of the
    // same text. Yearly USD only: that is what the target compares against.
    if (listing && listing.comp_min != null && listing.comp_interval === 'year' && (listing.comp_currency || 'USD') === 'USD') {
      meta.comp_min = Math.round(Number(listing.comp_min)); meta.comp_max = Math.round(Number(listing.comp_max || listing.comp_min)); meta.comp_source = 'posted';
    }

    // 2. Everything Ezzy knows about the candidate.
    var profile = evidence[0][0] || null;
    // The profile carries the latest resume from any entry point (onboarding
    // or a review); the review row is the fallback for accounts from before
    // the profile column existed.
    var resumeText = (profile && profile.resume_text) || (evidence[2][0] && evidence[2][0].resume_text) || '';
    // Give confirmed additions a place even after another resume upload.
    // Older extractions could verify a quote against the target posting.
    // Recheck resume-sourced facts against the candidate's own document.
    const normalize = value => String(value || '').toLowerCase().replace(/\s+/g,' ').trim();
    const currentResume = normalize(resumeText);
    var claims = evidence[1].filter(c=>{
      const source = c.evidence?.[0];
      if (c.status!=='fact' || source?.verified===false) return false;
      return source?.source!=='resume' || (!!source.quote && currentResume.includes(normalize(source.quote)));
    })
      .sort((a,b)=>Number(b.evidence?.[0]?.source==='user')-Number(a.evidence?.[0]?.source==='user')).slice(0,40);
    var hasEvidence = !!(resumeText || claims.length);

    if (previous && (!requirements.length || requirements.length !== posting.requirements.length))
      return res.status(422).json({error:'No saved requirements to compare'});
    // A content fingerprint avoids new model calls when opening the same role
    // or re-saving identical evidence. No candidate passages in this field.
    const version = createHash('sha256').update(JSON.stringify([
      requirements.map(r=>[r.requirement,r.importance]), resumeText, profileToText(profile),
      claims.map(c=>JSON.stringify([claimsToText([c]),c.evidence?.[0]?.source])).sort()
    ])).digest('hex');
    if (previous && posting.fit_version === version)
      return res.status(200).json({opportunity:previous,unchanged:true});
    meta.fit_version = version;
    meta.fit_checked_at = new Date().toISOString();

    // 3. Grade each requirement, then score here.
    var gaps = [];
    var unverified = 0;
    if (hasEvidence && requirements.length) {
      var userContent = [
        'Today is ' + new Date().toISOString().slice(0, 10) + '. Count "present" and "current" roles up to today.',
        '',
        'Job requirements:',
        requirements.map(function (r, i) { return (i + 1) + '. [' + r.importance + '] ' + r.requirement; }).join('\n'),
        '',
        'Candidate profile:',
        profileToText(profile),
        '',
        'Candidate claims (each with the quote it rests on):',
        claimsToText(claims),
        '',
        'Most recent resume:',
        resumeText || '(none on file)'
      ].join('\n');
      gaps = await gradeRequirements(requirements, correction =>
        anthropicToolCall('claude-haiku-5-5', GAP_SYSTEM + correction, userContent, GAP_TOOL, 2400));
      if (!gaps) return res.status(502).json({ error: 'Ezzy could not assess every requirement. Please try again.' });

      var normT = function (t) { return String(t || '').toLowerCase().replace(/[‘’]/g, "'").replace(/[^a-z0-9$%'+.\-]+/g, ' ').trim(); };
      var srcText = resumeText + '\n' + profileToText(profile) + '\n' + claimsToText(claims);
      var srcTokens = normT(srcText).split(' ');
      var cores = {};
      srcTokens.forEach(function (t) { var c = t.replace(/[^0-9.]/g, '').replace(/\.$/, ''); if (c) cores[c] = true; });
      gaps = gaps.map(evidenceGuard(resumeText, claims)).map(function (g) {
        if (g.unverified) { unverified++; return g; }
        var quote = g.evidence_quote;
        var bad = normT(g.note).split(' ').filter(function (t) {
          if (!/\d/.test(t) || srcTokens.indexOf(t) !== -1) return false;
          var c = t.replace(/[^0-9.]/g, '').replace(/\.$/, '');
          return c && !cores[c];
        });
        if (!bad.length) return { ...g, requirement: g.requirement, status: g.status, note: String(g.note || '').slice(0, 240), evidence_quote: quote.slice(0, 240) };
        unverified++;
        return {
          ...g, unverified: true,
          status: g.status === 'matched' ? 'partial' : g.status,
          note: 'Evidence not verified against your profile (' + bad.join(', ') + ' not found). Treat as partial.',
          evidence_quote: quote.slice(0, 240)
        };
      });
      if (unverified) console.log('[opp-guard] unverified notes', unverified);
    }
    var score = hasEvidence ? fitScore(requirements, gaps) : null;

    if (previous) {
      const update = await fetch(SUPABASE_URL+'/rest/v1/rpc/refresh_opportunity_fit',{
        method:'POST',headers:{...authHeaders(token),'Content-Type':'application/json'},
        body:JSON.stringify({p_id:previous.id,p_expected:posting.fit_version ?? null,
          p_version:version,p_requirements:requirements,p_score:score,p_gaps:gaps})
      });
      if (!update.ok) return res.status(502).json({error:'Could not save updated fit'});
      const [savedRow] = await update.json();
      if (!savedRow) return res.status(409).json({error:'Opportunity changed during assessment'});
      return res.status(200).json({opportunity:savedRow,refreshed:true});
    }

    // 4. Save.
    var row = {
      user_id: user.id,
      company: listing ? listing.company : (posting.company ? String(posting.company).slice(0, 120) : null),
      role_title: listing ? String(listing.title).slice(0, 160) : String(posting.role_title).slice(0, 160),
      source: listing ? 'job_feed' : 'pasted_jd',
      external_id: listingKey,
      url: url || null,
      jd_text: jdText,
      fit_score: score,
      fit_reasons: gaps,
      posting: meta,
      stage: 'considering',
      updated_at: new Date().toISOString()
    };
    var ins = await fetch(SUPABASE_URL + '/rest/v1/career_opportunities?select=*', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=representation' }, authHeaders(token)),
      body: JSON.stringify([row])
    });
    if (!ins.ok) return res.status(502).json({ error: 'Could not save the opportunity', detail: await ins.text() });
    var saved = await ins.json();
    return res.status(200).json({ opportunity: saved[0], hasEvidence: hasEvidence, unverified: unverified });
  } catch (err) {
    return res.status(500).json({ error: 'Opportunity error', detail: err.message });
  }
}
