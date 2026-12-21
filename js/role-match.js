// Browser and feed sync share a vocabulary. These are mentions in a posting,
// not proof of a requirement, level of proficiency, or hiring probability.
const topics = [
  ['Recruiting systems', /\b(?:ats|applicant tracking systems?|recruiting (?:systems?|platforms?|software)|greenhouse recruiting|lever ats)\b/],
  ['Hiring efficiency', /\b(?:time to (?:hire|fill)|recruiting (?:metrics|analytics|funnel)|offer acceptance)\b/],
  ['Sourcing', /\b(?:candidate sourcing|talent sourcing|sourc(?:e|ed|ing) (?:passive )?(?:talent|candidates)|talent pipelines?)\b/],
  ['Workforce planning', /\b(?:workforce|headcount) planning\b/],
  ['Training', /\b(?:train(?:ed|ing) (?:\d+ |new |staff|employees|teams|users|customers|recruiters)|delivered training|training (?:programs?|sessions?)|staff training|facilitated workshops?)\b/],
  ['Customer onboarding', /\b(?:(?:customer|client) onboarding|onboard(?:ed|ing) (?:\d+ )?(?:clients|customers))\b/],
  ['Employee onboarding', /\b(?:(?:employee|new hire) onboarding|onboard(?:ed|ing) (?:\d+ )?(?:employees|new hires))\b/],
  ['Change management', /\b(?:change management|organizational change|change adoption)\b/],
  ['System rollout', /\b(?:rollouts?|rolled out|system implementation|implemented (?:a |an |the )?(?:new )?(?:system|platform|software|ats))\b/],
  ['Process improvement', /\b(?:process (?:optimization|improvement|redesign)|streamlin(?:ed|ing) (?:the |our )?\w+ process|workflow automation)\b/],
  ['Project management', /\b(?:project management|manag(?:e|ed|ing) (?:multiple |complex )?projects?|project planning)\b/],
  ['Program management', /\b(?:program management|managed (?:multiple )?programs?)\b/],
  ['Product discovery', /\b(?:product discovery|customer interviews?|user interviews?)\b/],
  ['User research', /\b(?:user research|ux research|usability (?:testing|studies))\b/],
  ['Experimentation', /\b(?:a\/b test(?:ing|s)?|experimentation|randomized tests?)\b/],
  ['Product strategy', /\b(?:product strategy|product roadmaps?|roadmap planning)\b/],
  ['Budget management', /\b(?:budget management|budget ownership|(?:managed|owned) (?:a |the )?(?:\S+ ){0,3}budgets?)\b/],
  ['Forecasting', /\b(?:financial|sales|revenue|demand|pipeline) forecast(?:s|ing)?\b/],
  ['Sales pipeline', /\b(?:sales pipeline|pipeline management|managed (?:a |the )?sales funnel)\b/],
  ['Sales enablement', /\b(?:sales enablement|sales training)\b/],
  ['Customer retention', /\b(?:retention (?:strategy|rate)|customer retention|churn reduction|reduced churn|customer renewals?)\b/],
  ['Partnerships', /\b(?:strategic partnerships|channel partners|partner management)\b/],
  ['People management', /\b(?:people management|direct reports?|managed (?:a |the )?team|supervised \d+)\b/],
  ['Data analysis', /\b(?:data analysis|data analytics|analy[sz](?:ed|ing) (?:\w+ )?data)\b/],
  ['Reporting', /\b(?:business intelligence|data visuali[sz]ation|dashboards?|automated reporting)\b/],
  ['Data pipelines', /\b(?:etl|elt|data pipelines?|data ingestion)\b/],
  ['Distributed systems', /\b(?:distributed systems?|microservices|event driven architecture)\b/],
  ['Reliability', /\b(?:incident response|site reliability|observability|on call rotation)\b/],
  ['Cloud infrastructure', /\b(?:cloud infrastructure|cloud migration|infrastructure as code)\b/],
  ['Machine learning', /\b(?:machine learning|model training|ml models?)\b/],
  ['C++', /\bc\+\+(?!\w)/], ['C#', /\bc#(?!\w)/],
  ...['Python','SQL','Java','JavaScript','TypeScript','React','Kubernetes','Docker','Terraform','AWS','Azure','GCP','Snowflake','Tableau','Power BI','Salesforce','HubSpot','Workday','Excel','Figma','SAP','PostgreSQL'].map(name=>[name,new RegExp('\\b'+name.toLowerCase()+'\\b')])
];

// Directional relationships describe a skill to discuss, never an equivalency.
const bridges = {
  'Change management': [['System rollout','Rollout experience can help teams adopt a change.'],['Training','Teaching people a new process can support adoption.']],
  'System rollout': [['Change management','Helping teams adapt can support a systems launch.']],
  'Customer onboarding': [['Training','Teaching a new workflow can help customers get started.'],['Employee onboarding','Guiding new hires through setup can translate to customer onboarding.']],
  'Employee onboarding': [['Training','Training experience can help new hires learn their roles.']],
  'Sales enablement': [['Training','Teaching a team can translate to coaching sales reps.']],
  'Process improvement': [['Hiring efficiency','Improving hiring workflows can translate to other operations.']],
  'Program management': [['Project management','Coordinating one project can help with managing several related projects.']],
  'Product discovery': [['User research','Researching users can help identify product needs.']],
  'User research': [['Product discovery','Interviewing customers can help uncover user needs.']],
  'Reporting': [['Data analysis','Analyzing data can help explain trends in reports.']],
  'Data analysis': [['Reporting','Building reports can help with investigating data.']],
  'Forecasting': [['Sales pipeline','Pipeline experience can inform a forecast.']]
};

function clean(text) {
  return String(text || '').toLowerCase().replace(/[‐‑–—-]/g,' ').replace(/\s+/g,' ');
}
function mentions(text, pattern) {
  const match = pattern.exec(text);
  if (!match) return false;
  const before = text.slice(Math.max(0,match.index-55),match.index).split(/[.;!?]/).pop();
  const after = text.slice(match.index+match[0].length,match.index+match[0].length+32);
  if ((match[0]==='react' && /^ (?:to|quickly|appropriately)\b/.test(after)) ||
      (match[0]==='excel' && /^ (?:at|in|as|with)\b/.test(after))) return false;
  return !/\b(?:no|not|never|without|lack|lacks|lacking|didn['’]t|haven['’]t|want to learn|seeking)\b/.test(before)
    && !/^\s*(?:experience )?(?:is )?(?:not required|not needed|unnecessary)\b/.test(after);
}
export function skillSignals(text) {
  const normalized = clean(text);
  return topics.filter(([,pattern])=>mentions(normalized,pattern)).map(([name])=>name);
}

export function candidateSkills(profile,claims) {
  const found = new Map();
  const add = (quote,source)=>{
    if(typeof quote !== 'string') return;
    for(const name of skillSignals(quote)){
      if(!found.has(name)) found.set(name,{name,source,quote});
    }
  };
  for(const c of claims || []){
    if(c.status!=='fact' || !['skill','experience','achievement'].includes(c.claim_type)) continue;
    const ev=c.evidence?.[0];
    if(ev?.verified===false) continue;
    if(ev?.source==='user') add(ev.quote && ev.quote!=='Added by you' ? ev.quote : c.label,'Confirmed by you');
    else if(ev?.verified && ev.quote && clean(profile.resume_text).includes(clean(ev.quote))) add(ev.quote,'Resume');
  }
  for(const line of (profile.resume_text || '').split(/[\n•]+/)){
    if(!/^(objective|seeking|looking for|target role)\b/i.test(line.trim())) add(line.trim(),'Resume');
  }
  return found;
}

export function roleOverlap(listing, skills) {
  const metadata = skillSignals([listing.title,listing.department].join(' '));
  const posting = new Set(listing.skill_signals || []);
  const direct=[], related=[];
  const used=new Set();
  for(const name of new Set([...posting,...metadata])){
    const where=posting.has(name)?'Posting':'Title or department';
    if(skills.has(name)){
      direct.push({...skills.get(name),target:name,where});
      used.add(name);
    }
  }
  for(const name of posting){
    if(skills.has(name)) continue;
    const bridge=bridges[name]?.find(([source])=>skills.has(source)&&!used.has(source));
    if(!bridge) continue;
    used.add(bridge[0]);
    related.push({...skills.get(bridge[0]),target:name,where:'Posting',reason:bridge[1]});
  }
  // Within the same posting week only. Never let inferred transfer outweigh a direct match.
  return {bonus:Math.min(4,2*direct.length+(related.length?1:0)),matches:[...direct,...related].slice(0,3)};
}
