// Both callers supply newest-first rows. A retry is not a new practice set.
function title(role) {
  return String(role || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function comparableSets(rows, target, currentId) {
  const sets = [];
  const seen = new Set([currentId]);
  if (!target || !title(target.role)) return [];
  for (const row of rows) {
    if (!row?.conversation_id || seen.has(row.conversation_id) ||
        row.mode !== target.mode || row.family !== target.family ||
        title(row.role) !== title(target.role) || !Array.isArray(row.dimensions)) continue;
    seen.add(row.conversation_id);
    sets.push(row);
  }
  return sets;
}

export function prepTrends(rows, target, currentId) {
  const history = new Map();
  for (const row of comparableSets(rows, target, currentId)) {
    const recorded = new Set();
    for (const d of row.dimensions) {
      if (!d?.verified || !Number.isInteger(d.score) || d.score < 1 || d.score > 5 ||
          !d.dimension || recorded.has(d.dimension)) continue;
      recorded.add(d.dimension);
      if (!history.has(d.dimension)) history.set(d.dimension, []);
      history.get(d.dimension).push(d.score);
    }
  }
  const results = [];
  for (const [dimension, scores] of history) {
    const recent = scores.slice(0, 3);
    const low = recent.filter(v => v <= 3).length;
    const base = {dimension, latest:scores[0], low};
    if (low >= 2) {
      results.push({...base, key:'recurring', label:'Low in ' + low + ' of ' + recent.length + ' rated sets'});
    } else if (recent.length === 3 && !low && scores.slice(3).some(v => v <= 3)) {
      results.push({...base, key:'improved', label:'4/5 or higher for 3 rated sets'});
    }
  }
  return results.sort((a,b) => b.low - a.low || a.latest - b.latest);
}

export function coachingFocus(trends) {
  const weak = trends.find(t => t.key === 'recurring');
  const improved = trends.find(t => t.key === 'improved');
  if (!weak && !improved) return '';
  return [
    '\n\nPrivate coaching context from earlier sets for this role and mode.',
    weak && 'In the first available question, test ' + weak.dimension + ' with a fresh question or follow-up when relevant. ' + weak.label + '.',
    improved && 'Increase difficulty for ' + improved.dimension + ' if it comes up. ' + improved.label + '.',
    'Prioritize explicit posting requirements and the current question sequence. Do not add questions or mention historical ratings. Judge the current answers independently.'
  ].filter(Boolean).join(' ');
}
