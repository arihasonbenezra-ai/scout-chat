export const evidenceInstruction = [
  'For matched or partial, copy one exact passage (8-200 characters) into evidence_quote. For missing use an empty string.',
  'Explain what that passage establishes in note. Only award matched for direct evidence of the required responsibility and scope.',
  'Partnering with leaders does not demonstrate managing their teams. Supporting planning does not establish budget ownership.'
].join(' ');

function normalize(text) {
  return text.normalize('NFC').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
}

export function evidenceGuard(resume, claims = []) {
  const sources = [resume, ...claims.filter(c => c.status === 'fact').map(c => c.evidence?.[0]?.quote)]
    .filter(s => typeof s === 'string').map(normalize);
  return grade => {
    const quote = typeof grade.evidence_quote === 'string' ? grade.evidence_quote.trim() : '';
    const q = normalize(quote);
    const result = { ...grade, evidence_quote: '' };
    if (grade.status === 'missing' || grade.support === 'undocumented') {
      return { ...result, status: 'missing', support: 'undocumented', note: 'No supporting evidence found in the material reviewed.' };
    }
    if (grade.support === 'scope_gap' || grade.support === 'transferable') result.status = 'partial';
    let reason;
    if (q.length < 8 || quote.length > 200 || !sources.some(s => s.includes(q))) {
      reason = 'No supporting passage could be verified.';
    } else {
      result.evidence_quote = quote;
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
