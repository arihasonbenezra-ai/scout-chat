// IDs are the one-based numbers in this posting's ordered requirement list.
// Restore original text for existing clients and stored analyses.
export const gradingInstruction = 'Return exactly one assessment per numbered requirement. Use its list number as requirement_id. ' +
  'Classify each requirement as eligibility only for explicit mandatory credentials or other non-negotiable prerequisites, trainable for learnable tools or processes, otherwise general. ' +
  'Classify evidence as direct, transferable (similar work in another setting), scope_gap (insufficient seniority, scale or ownership), or undocumented. ' +
  'Only direct evidence earns matched. Explain transferable skills and scope differences in the note. Silence means undocumented, never assume the person lacks experience.';
export const gradeFields = {
  requirement_id: { type: 'integer', minimum: 1, maximum: 10 },
  status: { type: 'string', enum: ['matched', 'partial', 'missing'] },
  qualification: { type: 'string', enum: ['eligibility', 'trainable', 'general'] },
  support: { type: 'string', enum: ['direct', 'transferable', 'scope_gap', 'undocumented'] },
  note: { type: 'string' }
};

export function alignGrades(requirements, grades) {
  if (!Array.isArray(grades) || grades.length !== requirements.length) return null;
  const ordered = [];
  for (const grade of grades) {
    const id = grade?.requirement_id;
    if (!Number.isInteger(id) || id < 1 || id > requirements.length || ordered[id - 1]) return null;
    if (!gradeFields.status.enum.includes(grade.status) || typeof grade.note !== 'string') return null;
    if (!gradeFields.qualification.enum.includes(grade.qualification) || !gradeFields.support.enum.includes(grade.support)) return null;
    ordered[id - 1] = { ...grade, requirement: requirements[id - 1].requirement };
  }
  return ordered;
}

export async function gradeRequirements(requirements, run) {
  const first = await run('');
  if (!first) return null;
  const aligned = alignGrades(requirements, first.gaps);
  if (aligned) return aligned;
  const retry = await run('\nYour previous assessment was incomplete. Include each requirement_id from 1 through ' + requirements.length + ' exactly once.');
  return alignGrades(requirements, retry?.gaps);
}

// Score only the complete, ordered assessments after evidence checks.
export function fitScore(requirements, gaps) {
  if (!requirements.length || gaps.length !== requirements.length) return null;
  let got = 0, max = 0;
  for (const [i, r] of requirements.entries()) {
    const g = gaps[i];
    if (g?.requirement !== r.requirement || !gradeFields.status.enum.includes(g.status)) return null;
    const weight = r.importance === 'required' ? 2 : 1;
    max += weight;
    if (g.status === 'matched') got += weight;
    if (g.status === 'partial') got += weight / 2;
  }
  return Math.round(100 * got / max);
}
