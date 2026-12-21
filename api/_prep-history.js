import { prepTrends, coachingFocus } from '../js/prep-trends.js';

export async function prepHistory(url, key, token, userId, target, currentId) {
  if (!target.role?.trim()) return '';
  const query = new URLSearchParams({
    user_id: 'eq.' + userId, mode: 'eq.' + target.mode, family: 'eq.' + target.family,
    select: 'conversation_id,mode,role,family,dimensions', order: 'created_at.desc', limit: '24'
  });
  try {
    const response = await fetch(url + '/rest/v1/prep_scores?' + query, {
      headers: { apikey: key, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(1800)
    });
    if (!response.ok) return '';
    return coachingFocus(prepTrends(await response.json(), target, currentId));
  } catch {
    // Optional context must never prevent a session from starting.
    return '';
  }
}
