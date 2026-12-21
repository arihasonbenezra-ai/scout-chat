// Rows arrive newest first. Keep recency as the tie-breaker and fallback.
const ignored = new Set('the a an of in for to on with and or at is are was were i my we you your our how what when where why tell me about can could would did do have has had this that from into as it one time years experience role job work working required skills ability please give example describe'.split(' '));
function terms(text) {
  const words = String(text || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+[+#]*/gu) || [];
  return new Set(words.filter(w => !ignored.has(w) && !/^\d+$/.test(w)));
}

export function selectMemory({claims = [], stories = [], role, company, focus, topic}) {
  const queries = [
    [terms(focus?.items?.map(i => i.requirement).join(' ')), 8],
    [terms([role, company, focus?.role, focus?.company].join(' ')), 4],
    [terms(topic?.slice(-600)), 2]
  ];
  function rank(rows, fields, quality, limit) {
    return rows.map(row => {
      const tokens = terms(fields(row));
      let relevance = 0;
      for (const [query, weight] of queries) {
        let hits = 0;
        for (const term of query) if (tokens.has(term)) hits++;
        relevance += Math.min(3, hits) * weight;
      }
      return {row, score: relevance ? relevance + quality(row) : 0};
    }).sort((a,b) => b.score - a.score).slice(0,limit).map(item => item.row);
  }
  return {
    claims: rank(claims.filter(c => c.status !== 'unknown'),
      c => [c.label, c.evidence?.[0]?.verified === false ? '' : c.evidence?.[0]?.quote].join(' '),
      c => (c.status === 'fact' ? 1 : 0) + (c.evidence?.[0]?.verified ? 0.5 : 0)
        + Math.min(1, Math.max(0, Number(c.confidence) || 0)) / 4, 30),
    stories: rank(stories.filter(s => s.status !== 'archived'),
      s => [s.title, s.situation, s.task, s.action, s.result, ...(s.competencies || [])].join(' '),
      s => (s.status === 'ready' ? 1 : 0) + (s.result ? 0.5 : 0), 12)
  };
}
