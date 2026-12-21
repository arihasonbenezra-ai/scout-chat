export const evidenceInstruction = [
  'For matched or partial, copy one exact passage (8-200 characters) into evidence_quote. For missing use an empty string.',
  'Explain what that passage establishes in note. Only award matched for direct evidence of the required responsibility and scope.',
  'Partnering with leaders does not demonstrate managing their teams. Supporting planning does not establish budget ownership.'
].join(' ');

function normalize(text) {
  return text.normalize('NFC').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

export function evidenceGuard(resume, claims = []) {
  const original = normalize(resume || '');
  const sources = claims.filter(c=>c.status==='fact' && c.evidence?.[0]?.verified!==false)
    .map(c=>c.evidence?.[0]).filter(e=>typeof e?.quote==='string')
    .map(e=>({text:normalize(e.quote),source:e.source==='user'?'confirmed':'profile'}));
  return grade => {
    const quote = typeof grade.evidence_quote === 'string' ? grade.evidence_quote.trim() : '';
    const q = normalize(quote);
    const result = { ...grade, evidence_quote: '', evidence_source:null };
    if (grade.status === 'missing' || grade.support === 'undocumented') {
      return { ...result, status: 'missing', support: 'undocumented', note: 'No supporting evidence found in the material reviewed.' };
    }
    if (grade.support === 'scope_gap' || grade.support === 'transferable') result.status = 'partial';
    let reason;
    const source = original.includes(q) ? 'resume' : sources.find(s=>s.text.includes(q))?.source;
    if (q.length < 8 || quote.length > 200 || !source) {
      reason = 'No supporting passage could be verified.';
    } else {
      result.evidence_quote = quote;
      result.evidence_source = source;
      const req = normalize(grade.requirement);
      if (/\b(manag(?:e|ed|ing)|supervis(?:e|ed|ing))\b.{0,40}\b(teams?|engineers?|employees?|staff)\b/.test(req)
          && /\b(partnered|collaborated|worked) with\b/.test(q)
          && !/\b(managed|supervised|led|direct reports?)\b/.test(q)) {
        result.support = 'scope_gap';
        reason = 'Collaboration is documented. Direct management remains unverified.';
      }
    }
    if (reason) return { ...result, status: 'partial', note: reason, unverified: true };
    return result;
  };
}
