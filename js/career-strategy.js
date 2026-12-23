import {comparableSets} from './prep-trends.js?v=6997794b';

const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g,' ');
const label = o => [o.role_title,o.company].filter(Boolean).join(' · ');
const modes = {mock:'Mock interview',practice:'Practice',star:'STAR coaching'};

// Read the durable scorecards on each visit. Keep role, mode and rubric separate.
export function competencies(scores, target) {
  const groups = [];
  for (const mode of Object.keys(modes)) {
    const latest = scores.find(s=>s.mode===mode && norm(s.role)===norm(target) && s.family);
    if (!latest) continue;
    const dimensions = new Map();
    for (const set of comparableSets(scores,latest)) {
      const seen = new Set();
      for (const d of set.dimensions) {
        if (d?.verified!==true || !Number.isInteger(d.score) || d.score<1 || d.score>5 ||
            !d.dimension || seen.has(d.dimension)) continue;
        seen.add(d.dimension);
        if (!dimensions.has(d.dimension)) dimensions.set(d.dimension,[]);
        dimensions.get(d.dimension).push({score:d.score,tip:d.improvement,session:set.conversation_id,date:set.created_at});
      }
    }
    for (const [name,history] of dimensions) {
      const recent = history.slice(0,3);
      const weak = recent.filter(d=>d.score<=3).length;
      const state = history[0].score<=3 ? (weak>=2?'Repeated gap':'Practice next')
        : history.length===1 ? 'First rating' : !weak ? 'Consistent strength'
        : history[1].score<=3 ? 'Improving' : 'Mixed results';
      groups.push({name,mode,modeLabel:modes[mode],state,history});
    }
  }
  return groups.sort((a,b)=>Number(b.state==='Repeated gap')-Number(a.state==='Repeated gap') ||
    a.history[0].score-b.history[0].score || Date.parse(b.history[0].date)-Date.parse(a.history[0].date));
}

// Keep the whole target phrase. A team suffix is fine, intervening words aren't.
function onTarget(o,p) {
  const words=s=>' '+norm(s).replace(/[^\p{L}\p{N}+#]+/gu,' ').trim()+' ';
  return !!norm(p.target_role_title) && words(o.role_title).includes(words(p.target_role_title)) &&
    (!p.target_level || !o.posting?.level || p.target_level===o.posting.level);
}

function assess(o,p,verdict,available) {
  const m=o.posting || {}, stance=m.wants?.stance;
  const reqs=Array.isArray(m.requirements)?m.requirements:[];
  const grades=Array.isArray(o.fit_reasons)?o.fit_reasons:[];
  const complete=reqs.length && reqs.length===grades.length && reqs.every((r,i)=>
    r?.requirement && r.requirement===grades[i]?.requirement && ['matched','partial','missing'].includes(grades[i].status));
  const result=(tier,action,reason)=>({o,tier,action,reason,title:label(o),target:onTarget(o,p)});
  if(stance?.key==='pass') return result(5,'Set aside',stance.why || 'Conflicts with a non-negotiable.');
  if(o.fit_score==null || !complete) return result(3,'Check fit','Open the role to review the evidence and requirements.');
  const v=verdict(o);
  if(v.key==='skip') return result(5,'Set aside',v.why);
  const blocker=grades.find((g,i)=>reqs[i].importance==='required' &&
    (g.unverified || g.support==='transferable' || g.support==='scope_gap' ||
      (g.status!=='matched' && (g.qualification==='eligibility' || g.status==='missing' || !g.evidence_quote))));
  if(blocker || v.key==='review') return result(2,'Verify first',blocker ?
    'Confirm you can demonstrate “'+blocker.requirement+'”.' : v.why);
  if(m.work_type && p.target_work_type && p.target_work_type!=='any' && m.work_type!==p.target_work_type)
    return result(2,'Check work setup','Listed as '+m.work_type+'. You selected '+p.target_work_type+'.');
  if(m.comp_max && p.target_comp_min && Number(m.comp_max)<Number(p.target_comp_min))
    return result(2,'Check compensation','The posted maximum is below your target minimum.');
  if(stance?.key==='test') return result(2,'Check preferences',stance.why);
  if(o.source==='job_feed' && available!==true) return result(3,'Check listing','Confirm the role is still open.');
  if(v.key==='fix') return result(1,'Tailor first',v.why);
  const direct=grades.filter(g=>g.status==='matched' && !g.unverified && g.support==='direct' && g.evidence_quote);
  if(v.key!=='apply' || !direct.length || grades.some(g=>g.status==='matched' && !direct.includes(g)))
    return result(2,'Review evidence','Check the saved assessment against your current experience.');
  const reason=reqs.length===1 ? 'Direct evidence for “'+direct[0].requirement+'”.'
    : direct.length+' of '+reqs.length+' requirements have direct evidence, including “'+direct[0].requirement+'”.';
  return result(0,onTarget(o,p)?'Prioritize for your target':'Prioritize',reason);
}

export function priorities(opps,profile,verdict,availability=new Map()) {
  return opps.filter(o=>o.stage==='considering' && (o.source!=='job_feed' || availability.get(o.external_id)!==false))
    .map(o=>assess(o,profile,verdict,availability.get(o.external_id)))
    .sort((a,b)=>a.tier-b.tier || Number(b.target)-Number(a.target) || Number(b.o.fit_score)-Number(a.o.fit_score) ||
      Date.parse(b.o.updated_at)-Date.parse(a.o.updated_at));
}

export function trajectory(p, ranked) {
  const target=p.target_role_title;
  if(!target) return {title:'Choose a direction',text:'Set a target to compare your experience with real openings.'};
  const title=norm(p.current_role_title)===norm(target)?target:[p.current_role_title,target].filter(Boolean).join(' → ');
  const tracks=[['intern','entry','mid','senior','staff','principal'],['manager','director','vp','exec']];
  const track=tracks.find(t=>t.includes(p.seniority_level) && t.includes(p.target_level));
  const levels=p.seniority_level && p.target_level && p.seniority_level!==p.target_level;
  const step=!levels?'':!track?'Possible change of track':track.indexOf(p.target_level)>track.indexOf(p.seniority_level)?'Step up':'Change of level';
  const matching=ranked.filter(r=>r.tier<5 && r.target);
  const ready=matching.find(r=>r.tier===0);
  const gapFor=r=>r.o.fit_reasons?.find?.((g,i)=>g?.status==='partial' && !g.unverified &&
    ['scope_gap','transferable'].includes(g.support) && r.o.posting?.requirements?.[i]?.importance==='required');
  const stretch=matching.find(r=>r.tier===2 && gapFor(r));
  const gap=stretch && gapFor(stretch);
  const text=[];
  if(step) text.push(step+' from '+p.seniority_level+' to '+p.target_level+'.');
  if(ready) text.push('Strong match at '+(ready.o.company || ready.title)+'.');
  if(gap) text.push('Stretch at '+(stretch.o.company || stretch.title)+' · '+gap.requirement+'. '+(gap.note || 'Find an example at the requested scope.'));
  if(!ready && !gap) text.push(matching.length?matching[0].reason:'Check a posting for this target to see what the move requires.');
  const alternative=ranked.find(r=>r.tier===0 && !r.target);
  if(alternative) text.push('Another match to explore · '+alternative.title+'.');
  return {title,text:text.join(' '),role:stretch?.o || ready?.o || matching[0]?.o || alternative?.o};
}

export function today(p,opps,ranked,skills,coach=outcomeCoach(opps,p)) {
  const active=['offer','interviewing','screening'].map(stage=>opps.find(o=>o.stage===stage)).find(Boolean);
  if(active){
    const gap=active.fit_reasons?.find?.(g=>g.status==='partial' || g.status==='missing');
    return {title:(active.stage==='offer'?'Review the offer':'Prepare for your interview')+' · '+label(active),
      text:active.stage==='offer'?'Compare the offer with your priorities before deciding.':
        gap?'Prepare an example or an honest question about “'+gap.requirement+'”.':'Rehearse your strongest example for this role.',role:active};
  }
  const first=ranked[0];
  if(coach?.examples.length>=3 && (!first || first.tier>1)) return coach;
  if(first?.tier<=1) return {title:(first.tier?'Tailor your resume':'Review before applying')+' · '+first.title,text:first.reason,role:first.o};
  if(!p.target_role_title) return {title:'Choose your target',text:'Pick the role you want Ezzy to track.',action:'target'};
  const low=skills[0];
  if(low?.history[0].score<=3) return {title:'Work on '+low.name,text:low.modeLabel+' · '+low.history[0].score+'/5. '+
    (low.history[0].tip || 'Review your last answer and prepare a more specific example.'),skill:low};
  if(first?.tier<5) return {title:first.action+' · '+first.title,text:first.reason,role:first.o};
  if(!p.resume_text && !p.resume_updated_at) return {title:'Review your resume',text:'Give Ezzy the evidence to assess your target.',action:'resume'};
  return {title:'Compare a new opening',text:'Check a '+p.target_role_title+' posting to decide where to spend your time.',action:'roles'};
}

// Render user content as text. Buttons capture only records from this dashboard.
export function renderPlan(root, data, actions) {
  const {profile,opps,scores,availability}=data;
  const ranked=priorities(opps,profile,actions.verdict,availability);
  const skills=competencies(scores,profile.target_role_title);
  const path=trajectory(profile,ranked);
  const coach=outcomeCoach(opps,profile);
  const focus=today(profile,opps,ranked,skills,coach);
  const titles={target:'Set target',roles:'See roles',resume:'Review resume',mock:'Start mock interview',
    practice:'Start practice',story:'Build a story',history:'Log progress'};
  const el=(parent,tag,cls,text)=>{
    const node=document.createElement(tag);
    node.className=cls;
    if(text!=null) node.textContent=text;
    parent.appendChild(node);
    return node;
  };
  const button=(parent,title,run,cls='dash-link')=>{
    const btn=el(parent,'button',cls,title);
    btn.type='button';
    btn.addEventListener('click',run);
    return btn;
  };
  const top=el(root,'div','plan-top');
  const intro=el(top,'div','');
  el(intro,'div','dash-label','Today’s focus');
  el(intro,'h2','plan-title',focus.title);
  el(intro,'div','plan-copy',focus.text);
  if(focus.role) button(top,'Open opportunity',()=>actions.open(focus.role.id),'dash-btn primary');
  else if(focus.skill) button(top,'Review answer',()=>actions.session(focus.skill.history[0].session,focus.skill.modeLabel),'dash-btn primary');
  else button(top,titles[focus.action],actions[focus.action],'dash-btn primary');

  const grid=el(root,'div','plan-grid');
  const pathBox=el(grid,'div','');
  el(pathBox,'div','dash-label','Career path');
  el(pathBox,'strong','plan-name',path.title);
  el(pathBox,'div','plan-copy',path.text);
  if(path.role) button(pathBox,'See requirements',()=>actions.open(path.role.id));
  else button(pathBox,'Explore directions',actions.directions);

  const jobs=el(grid,'div','');
  el(jobs,'div','dash-label','Application priorities');
  if(!ranked.length) el(jobs,'div','plan-copy','Check a posting to compare roles you’re considering.');
  const jobRow=(parent,r)=>{
    const row=button(parent,'',()=>actions.open(r.o.id),'plan-row');
    el(row,'strong','',r.title);
    el(row,'span','plan-copy',r.action+' · '+r.reason);
  };
  ranked.slice(0,2).forEach(r=>jobRow(jobs,r));
  if(ranked.length>2){
    const more=el(jobs,'details','');
    el(more,'summary','', 'Show '+(ranked.length-2)+' more');
    ranked.slice(2).forEach(r=>jobRow(more,r));
  }
  if(ranked.length) el(jobs,'small','','Based on your 25 most recent opportunities. Within each priority, target matches come first. Open a role to recheck it.');
  button(jobs,'Add a posting',actions.add);

  const progress=el(grid,'div','');
  el(progress,'div','dash-label','Interview skills');
  if(!skills.length){
    el(progress,'div','plan-copy',profile.target_role_title?'Complete a rated set for '+profile.target_role_title+' to start tracking skills.':'Choose a role to track your interview skills.');
    button(progress,profile.target_role_title?'Start practice':'Set target',profile.target_role_title?actions.practice:actions.target);
  } else {
    const row=(parent,s)=>{
      const line=button(parent,'',()=>actions.session(s.history[0].session,s.modeLabel),'plan-row');
      el(line,'strong','',s.name+' · '+s.state);
      el(line,'span','plan-copy',s.modeLabel+' · '+s.history.slice(0,3).reverse().map(r=>r.score+'/5').join(' → '));
      line.title='Open latest rated session';
    };
    const visible=[skills[0],skills.find(s=>s.state==='Consistent strength' && s!==skills[0]) || skills[1]].filter(Boolean);
    visible.forEach(s=>row(progress,s));
    const rest=skills.filter(s=>!visible.includes(s));
    if(rest.length){
      const more=el(progress,'details','');
      el(more,'summary','', 'Show '+rest.length+' more');
      rest.forEach(s=>row(more,s));
    }
    el(progress,'small','',profile.target_role_title+' · Up to three verified ratings per skill from your last 24 sets, oldest first.');
    button(progress,'Practice again',actions.practice);
  }
  if(coach){
    const box=el(root,'div','plan-outcomes');
    el(box,'div','dash-label','Your outcomes · '+profile.target_role_title);
    el(box,'div','plan-copy',coach.summary);
    if(coach!==focus){
      el(box,'strong','',coach.title);
      el(box,'div','plan-copy',coach.text);
      button(box,titles[coach.action],actions[coach.action]);
    }
    if(coach.examples.length){
      const details=el(box,'details','');
      el(details,'summary','','View supporting records');
      for(const o of coach.examples) button(details,label(o),()=>actions.open(o.id),'plan-row');
    }
    el(box,'small','','Based on logged milestones in the last 25 opportunities. Missing updates can change the pattern.');
  }
  const bands=calibration(opps);
  if(bands.length){
    const box=el(root,'details','plan-outcomes');
    el(box,'summary','','Current fit scores and logged results across roles');
    for(const line of bands) el(box,'div','plan-copy',line);
    el(box,'small','','Scores can change after you apply. Open applications may still be waiting for a response.');
  }
  root.hidden=false;
}

// A later rejection must never erase an interview. Count each opportunity
// once, at its furthest recorded milestone. Never infer a rejection reason.
function milestones(o) {
  const events=Array.isArray(o.career_outcomes)?o.career_outcomes:[];
  const kinds=new Set(events.filter(e=>['self_reported','ezzy_flow'].includes(e?.source)).map(e=>e.kind));
  const offer=['offer','accepted','hired','started_role'].some(k=>kinds.has(k));
  const interview=offer || kinds.has('interview') || kinds.has('final_round');
  const screen=interview || kinds.has('recruiter_screen');
  return {offer,interview,screen,applied:screen || kinds.has('applied'),
    rejected:kinds.has('rejected') && !offer && !kinds.has('withdrew')};
}

export function funnel(rows) {
  const records=rows.map(milestones);
  const count=key=>records.filter(r=>r[key]).length;
  return rows.length+' tracked · '+count('applied')+' with applications or later steps logged · '+
    count('interview')+' reached interviews or later · '+count('offer')+' reached offers.';
}

export function outcomeCoach(opps,p) {
  const seen=new Set(), records=[];
  for(const o of opps){
    if(!o.id || seen.has(o.id) || !onTarget(o,p)) continue;
    seen.add(o.id);
    const progress=milestones(o);
    if(progress.applied) records.push({o,...progress});
  }
  if(!records.length) return null;
  const counts={total:records.length};
  for(const key of ['screen','interview','offer']) counts[key]=records.filter(r=>r[key]).length;
  const summary=counts.total+' tracked · '+counts.screen+' reached screening or later · '+
    counts.interview+' reached interviews or later · '+counts.offer+' reached offers';
  // A small sample can prompt an experiment, never a probability or a fit penalty.
  const closed=records.filter(r=>r.rejected && r.o.stage==='rejected');
  const groups=[
    {rows:closed.filter(r=>r.interview),title:'Rehearse a decision you owned',
      text:'ended in rejection after a logged interview. Try a mock interview and explain one decision, its trade-off and the result.',action:'mock'},
    {rows:closed.filter(r=>r.screen && !r.interview),title:'Practice your opening pitch',
      text:'ended in rejection with a screen logged and no later round recorded. Try a short introduction that ties one result to the role.',action:'practice'},
    {rows:closed.filter(r=>!r.screen),title:'Check the top of your resume',
      text:'ended in rejection with no screen logged. Check for missing updates, then try moving your clearest required qualification into the first few lines.',action:'resume'}
  ];
  const group=groups.sort((a,b)=>b.rows.length-a.rows.length)[0];
  if(group.rows.length>=3 && group.rows.length>records.filter(r=>r.offer).length){
    const n=group.rows.length;
    return {counts,summary,title:group.title,text:n+' '+p.target_role_title+' applications '+group.text,
      action:group.action,examples:group.rows.map(r=>r.o)};
  }
  const win=records.find(r=>r.offer);
  if(win) return {counts,summary,title:'Capture what went well',text:'You logged an offer for '+label(win.o)+'. Save an example you used while it’s fresh.',action:'story',examples:[win.o]};
  return {counts,summary,title:'Keep your history current',text:'Log each screen, interview and offer. Ezzy looks for repeated outcomes across roles before suggesting a change.',action:'history',examples:[]};
}

export function perspectives(o) {
  const reqs=o.posting?.requirements, gaps=o.fit_reasons;
  if(o.fit_score==null || !Array.isArray(reqs) || !reqs.length || !Array.isArray(gaps)) return [];
  if(reqs.some(r=>!r?.requirement)) return [];
  const items=reqs.map((r,i)=>{
    const g=gaps.find(x=>x?.requirement_id===i+1) || gaps.find(x=>x?.requirement===r.requirement);
    const aligned=g?.requirement===r.requirement && !g.unverified;
    const quote=aligned && typeof g.evidence_quote==='string' && g.status!=='missing' &&
      ['resume','profile','confirmed'].includes(g.evidence_source) ? g.evidence_quote.trim() : '';
    return {name:r.requirement,required:r.importance==='required',credential:r.category==='education' || (aligned && g.qualification==='eligibility'),
      quote,source:quote?g.evidence_source:null,direct:!!quote && g.status==='matched' && g.support==='direct',
      support:quote?g.support:null};
  });
  const required=items.filter(r=>r.required);
  const missing=required.filter(r=>!r.direct);
  const check=missing.find(r=>r.credential) || missing[0] || required.find(r=>r.source!=='resume') || required[0] || items.find(r=>r.direct) || items[0];
  const recruiter={title:'Recruiter screen',name:check.name,quote:check.quote,source:check.source,
    headline:missing.length?'Verify a required qualification':!required.length?'Review preferred qualifications':
      check.source!=='resume'?'Make the evidence visible':'Required qualifications documented',
    text:missing.length?(check.credential?'Confirm the exact credential or eligibility rule before applying.':
      'Show direct experience with this requirement, or ask whether related experience counts.'):
      !required.length?'The saved posting lists no mandatory criteria. Lead with your strongest relevant example.':
      check.source!=='resume'?'This evidence is on file. Check that the resume you send includes it.':
      'Keep this example easy to find in the version you send.'};
  const work=items.filter(r=>!r.credential).sort((a,b)=>Number(b.required)-Number(a.required) || Number(a.direct)-Number(b.direct));
  const example=work[0];
  const manager={title:'Hiring manager interview',headline:'Show ownership',name:example?.name || 'Day-to-day responsibilities',
    quote:example?.quote,source:example?.source,text:'Ask which results matter in the first 90 days and prepare an example of a similar challenge.'};
  if(example){
    if(example.support==='scope_gap'){
      manager.headline='Clarify your scope';
      manager.text='Which decision was yours? Describe the scale you owned and where someone else took over.';
    }else if(example.support==='transferable'){
      manager.headline='Connect related experience';
      manager.text='What would carry over to this setting? Name one difference and how you would handle it.';
    }else if(example.direct){
      manager.text='What trade-off did you make? Walk through the decision and the result you can substantiate.';
    }else{
      manager.headline='Prepare an honest example';
      manager.text='What is the closest work you have done? Explain what you would need to learn.';
    }
  }
  return [recruiter,manager];
}

export function calibration(opps) {
  const rows=opps.filter(o=>o.fit_score!=null && milestones(o).applied);
  if(rows.length<10) return [];
  return [[70,101,'70 and up'],[50,70,'50 to 69'],[0,50,'under 50']].flatMap(([min,max,label])=>{
    const band=rows.filter(o=>o.fit_score>=min && o.fit_score<max);
    return band.length?['Fit '+label+' · '+band.filter(o=>milestones(o).screen).length+' of '+band.length+' reached screening or later.']:[];
  });
}
