// Run from the repository root. Dependencies are isolated from the app.
import {readFileSync} from 'node:fs';
import opportunity from '../api/opportunity.js';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const deps = resolve(process.env.EZZY_TEST_DEPS || 'evals/node_modules');
const require = createRequire(resolve(deps, '../package.json'));
const {chromium} = require('playwright-core');
const {PGlite} = require('@electric-sql/pglite');
import {stagingSchema} from './staging-schema.mjs';
import assert from 'node:assert/strict';
const {default:extract} = await import(process.cwd()+'/api/extract.js');
const {default:chat} = await import(process.cwd()+'/api/chat.js');
const {transcript} = await import(process.cwd()+'/evals/mock-session.mjs');
const uid='00000000-0000-4000-8000-000000000001';
const db=new PGlite();
const sql=async (q,args=[]) => (await db.query(q,args)).rows;
await db.exec(`
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('${uid}');
create function auth.uid() returns uuid language sql stable as $$ select current_setting('test.uid')::uuid $$;
set test.uid='${uid}';
`);
await db.exec(stagingSchema());
await db.exec(readFileSync('supabase/migrations/0035_listing_skills.sql','utf8'));
await db.exec('grant usage on schema auth to authenticated');
let grades=0, offline=false;
const refresh=(data)=>sql('select * from refresh_opportunity_fit($1,$2,$3,$4,$5,$6)',
  [data.p_id,data.p_expected,data.p_version,JSON.stringify(data.p_requirements),data.p_score,JSON.stringify(data.p_gaps)]);
console.log('PostgreSQL migrations loaded');
const prompts=[],errors=[],checkoutPlans=[];
const messages=transcript();
let plan='free', editing=false;
const preserved={quiz:{q1:'Build hiring teams'},directions:{items:[{title:'Recruiting manager'}]},pull:'Teamwork',musts:'Remote'};
await sql('insert into career_profile(user_id,target_role_title,wants) values ($1,$2,$3)',[uid,'Senior Recruiter',JSON.stringify(preserved)]);
async function rest(url,method,data){
  const {pathname,searchParams:p}=new URL(url);
  const table=pathname.split('/').pop();
  const eq=k=>p.get(k)?.replace(/^eq\./,'');
  if (table==='user') return {id:uid,email:'test@example.org'};
  if (table==='profiles') return [{id:uid,name:'Test Recruiter'}];
  if (table==='subscriptions') return [{status:'active',plan}];
  if (table==='career_profile' && plan==='free') return [{}];
  if (table==='career_profile' && editing){
    if(method==='POST'){
      assert.equal(data.user_id,uid);
      await sql('update career_profile set target_locations=$1,wants=coalesce($2,wants) where user_id=$3',
        [data.target_locations,data.wants?JSON.stringify(data.wants):null,uid]);
    }
    return sql('select * from career_profile where user_id=$1',[uid]);
  }
  if (table==='career_profile') return [{target_role_title:'Senior Recruiter',onboarded_at:new Date().toISOString()}];
  if(table==='career_opportunities' && p.get('select')?.includes('career_outcomes(kind,source)')){
    return sql(`select o.*, (select json_agg(json_build_object('kind',e.kind,'source',e.source))
      from career_outcomes e where e.opportunity_id=o.id and e.user_id=o.user_id) as career_outcomes
      from career_opportunities o where o.user_id=$1 order by o.updated_at desc`,[uid]);
  }
  if(table==='career_opportunities')return sql('select * from career_opportunities where user_id=$1 and ($2::uuid is null or id=$2)',[uid,eq('id')||null]);
  if(table==='refresh_opportunity_fit')return refresh(data);
  if(table==='role_summary')return {all:2};
  if(table==='job_listings')return ['Customer onboarding','Training'].map((name,i)=>({
    id:String(i),company:'Company '+i,title:'Senior Recruiter',url:'https://example.org/'+i,skill_signals:[name],posted_at:new Date().toISOString()
  }));
  if(table==='career_claims'){
    if(method==='POST'){
      assert.equal(data.user_id,uid);
      return sql('insert into career_claims (user_id,claim_type,label,status,detail,evidence) values ($1,$2,$3,$4,$5,$6) returning *',
        [uid,data.claim_type,data.label,data.status,JSON.stringify(data.detail),JSON.stringify(data.evidence)]);
    }
    return sql('select * from career_claims where user_id=$1',[uid]);
  }
  if(table==='scoring_rubrics')return sql("select * from scoring_rubrics where family in ('All','People & Talent') order by sort");
  if(table==='prep_scores'){
    if(method==='POST'){
      const row=data[0];
      assert.equal(row.user_id,uid);
      const keys=['conversation_id','user_id','mode','role','family','dimensions','overall','scored_dims','total_dims'];
      return sql('insert into prep_scores ('+keys+') values ('+keys.map((_,i)=>'$'+(i+1))+') returning *',keys.map(k=>k==='dimensions'?JSON.stringify(row[k]):row[k]));
    }
    return sql('select * from prep_scores where user_id=$1 order by created_at desc',[uid]);
  }
  if(table==='conversations'){
    if(method==='POST')return sql('insert into conversations(user_id,mode,role) values ($1,$2,$3) returning *',[data.user_id,data.mode,data.role]);
    if(method==='PATCH')return sql('update conversations set archived_at=coalesce($1,archived_at), readiness_score=coalesce($2,readiness_score), answer_count=coalesce($3,answer_count) where id=$4 returning *',[data.archived_at??null,data.readiness_score??null,data.answer_count??null,eq('id')]);
    if(p.has('id'))return sql('select c.*, (select json_agg(id) from prep_scores where conversation_id=c.id) prep_scores from conversations c where id=$1 and user_id=$2 and mode=$3',[eq('id'),eq('user_id'),eq('mode')]);
    if(p.has('archived_at'))return sql('select * from conversations where user_id=$1 and role=$2 and mode=$3 and archived_at is null',[uid,eq('role'),eq('mode')]);
    return sql('select * from conversations');
  }
  if(table==='messages'){
    if(method==='POST')return sql('insert into messages(conversation_id,user_id,role,content) values ($1,$2,$3,$4) returning *',[data.conversation_id,uid,data.role,data.content]);
    return sql('select * from messages where conversation_id=$1 order by created_at',[eq('conversation_id')]);
  }
  return [];
}
globalThis.fetch=async(url,opts={})=>{
 const body=opts.body&&JSON.parse(opts.body);
 if(url==='https://api.anthropic.com/v1/messages'){
  if(body.tool_choice?.name==='record_gap_analysis'){
    grades++;
    assert.match(body.messages[0].content,/Trained 85 recruiters/);
    return Response.json({content:[{type:'tool_use',input:{gaps:[{requirement_id:1,status:'matched',qualification:'general',support:'transferable',
      evidence_quote:'Trained 85 recruiters',note:'Training can help with onboarding. Customer experience remains unclear.'}]}}]});
  }
  if(body.tool_choice?.name==='record_career_claims'){
    return Response.json({content:[{type:'tool_use',input:{claims:[]}}]});
  }
  if(body.tool_choice?.name==='explore_achievement'){
    const {answers} = JSON.parse(body.messages[0].content);
    const input = {quote:'Helped implement the recruiting platform.', next:answers ? 'finish' : 'ownership',
      draft:answers ? 'Trained 85 recruiters.' : ''};
    return Response.json({content:[{type:'tool_use',name:'explore_achievement',input}]});
  }
  if(body.tool_choice?.name==='record_scores'){
    const dimensions=['Specificity','Ownership','Results','Structure','Stakeholder management','Process & funnel'].map((dimension,i)=>({dimension,score:i===1?2:4,evidence_quote:messages[2*i+2].content,improvement:'Add detail.'}));
    return Response.json({content:[{type:'tool_use',input:{dimensions}}]});
  }
  prompts.push(body.system);
  if(body.stream) return new Response('data: '+JSON.stringify({type:'content_block_delta',delta:{text:messages[body.messages.length].content}})+'\n\ndata: [DONE]\n\n');
  return Response.json({content:[{type:'text',text:(body.messages.length<12 && messages[body.messages.length]?.content)||'You said "I owned recruiting for two engineering teams."'}]});
 }
 return Response.json(await rest(url,opts.method||'GET',body));
};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
try{
 const page=await browser.newPage();
 page.setDefaultTimeout(6000);
 page.on('pageerror',e=>{errors.push(e.message); console.log(e.message)});
 page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))});
 await page.route('**/*',async route=>{
 try{
 const req=route.request(),url=new URL(req.url()),p=url.pathname;
 const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'};
 if(req.method()==='OPTIONS')return route.fulfill({headers,body:''});
 if(url.hostname.endsWith('.supabase.co')){
   let data=await rest(url.href,req.method(),req.postDataJSON());
   if(req.headers().accept?.includes('vnd.pgrst.object'))data=data[0]??null;
   return route.fulfill({headers,json:data});
 }
 if(p==='/api/create-checkout-session'){
   checkoutPlans.push(req.postDataJSON().plan);
   return route.fulfill({json:{error:'Simulated checkout unavailable'}});
 }
 if(p==='/api/opportunity' && offline)return route.fulfill({status:503,json:{}});
 if(p==='/api/extract'||p==='/api/opportunity'){
   let status=200;
   const json=await (p==='/api/extract'?extract:opportunity)({method:'POST',headers:req.headers(),body:req.postDataJSON()},
     {status(n){status=n;return this},setHeader(){},json(d){return d}});
   return route.fulfill({status,json});
 }
 if(p==='/api/chat'){
   let out='',status=200;
   await chat({method:'POST',headers:req.headers(),body:req.postDataJSON()},{status(n){status=n;return this},setHeader(){},write(s){out+=s},end(){},json(d){out=JSON.stringify(d)}});
   if(status!==200)console.log(status,out.slice(0,180));
   return route.fulfill({status,contentType:'text/event-stream',body:out});
 }
 if(p==='/')return route.fulfill({path:'index.html'});
 if(p==='/favicon.svg')return route.fulfill({path:'favicon.svg'});
 if(p.startsWith('/js/'))return route.fulfill({path:'.'+p});
 const dep=p.includes('supabase-js')?'@supabase/supabase-js/dist/umd/supabase.js':p.includes('purify.min')?'dompurify/dist/purify.min.js':p.includes('marked.min')?'marked/marked.min.js':null;
 if(dep)return route.fulfill({path:resolve(deps,dep)});
 return route.fulfill({body:'',contentType:'application/javascript'});
 }catch(e){console.log('route',e.message);errors.push(e.message);await route.abort()}
 });
 const capture=async name=>{
   if(process.env.EZZY_UX_SHOTS)await page.screenshot({path:resolve(process.env.EZZY_UX_SHOTS,name+'.jpg'),animations:'disabled'});
 };
 await page.setViewportSize({width:390,height:844});
 await page.goto('https://ezzy.test/?choose=resume_review');
 await page.waitForSelector('#authModal.active');
 assert.match(await page.locator('#authModalSub').innerText(),/9\.99/);
 await page.evaluate(uid=>{
   window.supabaseClient.auth.signUp=async ({options})=>{
     window.confirmationLink=options.emailRedirectTo;
     return {data:{user:{id:uid,email:'test@example.org'},session:null}};
   };
 },uid);
 await page.fill('#authEmail','test@example.org');
 await page.fill('#authPassword','fixture-password');
 await page.click('#authSubmitBtn');
 await page.getByText('Check your email to confirm your account.').waitFor();
 assert.equal(await page.evaluate(()=>window.confirmationLink),'https://ezzy.test/?choose=resume_review');
 await page.keyboard.press('Escape');
 await page.goto('https://ezzy.test/?choose=career');
 await page.waitForSelector('#authModal.active');
 await page.click('#authToggleLink');
 await page.evaluate(uid=>{
   window.supabaseClient.auth.signInWithPassword=async()=>({data:{user:{id:uid,email:'test@example.org'}}});
 },uid);
 await page.fill('#authEmail','test@example.org');
 await page.fill('#authPassword','fixture-password');
 await page.click('#authSubmitBtn');
 await page.waitForSelector('#pricingOverlay[open]');
 assert.equal(await page.locator('.pricing-card').first().getAttribute('data-plan'),'career');
 assert.equal(checkoutPlans.length,0);
 await page.keyboard.press('Escape');
 await page.goto('https://ezzy.test/');
 await capture('welcome-mobile');
 // Advance only the inactivity timer so auth and network timing stay real.
 const idleStates=await page.evaluate(()=>{
   const nativeTimer=window.setTimeout;
   let sleep;
   window.setTimeout=(callback,ms,...args)=>{
     if(ms===120000){sleep=callback;return}
     return nativeTimer(callback,ms,...args);
   };
   document.dispatchEvent(new Event('pointermove'));
   window.setTimeout=nativeTimer;
   sleep();
   const face=document.querySelector('#ezzy-header');
   const before=face.dataset.expression;
   document.dispatchEvent(new Event('pointerdown'));
   return [before,face.dataset.expression];
 });
 assert.deepEqual(idleStates,['sleeping','default']);
 await page.evaluate(()=>showTyping());
 await page.waitForSelector('#ezzy-header[data-expression="thinking"]');
 await page.evaluate(()=>hideTyping());
 await page.waitForSelector('#ezzy-header[data-expression="default"]');
 const expressions=await page.evaluate(()=>{
   const states=[];
   const record=()=>states.push(document.getElementById('ezzy-header').dataset.expression);
   const done=EzzyFace.review(), other=EzzyFace.review();
   done(); record();
   other(); record();
   for(const score of [0,7.9,8]){
     EzzyFace.reply('**Scorecard** **Readiness: '+score+'/10**','trainer');
     record();
   }
   EzzyFace.reply('**Resume score: 3/10** Can you give an example?', 'resume');
   record();
   EzzyFace.react(null);
   return states;
 });
 assert.deepEqual(expressions,['focused','default','encouraging','encouraging','delighted','encouraging']);
 const findRoles=page.getByText('Find my next role',{exact:true});
 await findRoles.click();
 await page.waitForSelector('#authModal.active');
 assert.match(await page.locator('#authModalSub').innerText(),/search openings/);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#authModal').isVisible(),false);
 assert.ok(await findRoles.evaluate(el=>el===document.activeElement));
 await findRoles.click();
 await page.waitForSelector('#authModal.active');
 await page.addInitScript(uid=>{
  localStorage.setItem('sb-peksgdlfrnymkzlrbsgi-auth-token',JSON.stringify({access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+86400,user:{id:uid,email:'test@example.org'}}));
 },uid);
 await page.reload();
 await page.waitForSelector('#roleQuery');
 assert.equal(await page.locator('#authModal').isVisible(),false);
 await page.goto('https://ezzy.test/');
 await page.waitForFunction(()=>window._plan?.plan==='free');
 await findRoles.click();
 await page.fill('#roleQuery','Senior Recruiter');
 await page.press('#roleQuery','Enter');
 await page.waitForSelector('.role-row');
 assert.equal(await page.locator('#authModal').isVisible(),false);
 await capture('free-roles');
 for(const choice of ['career','resume_review']){
   await page.goto('https://ezzy.test/?choose='+choice);
   await page.waitForSelector('#pricingOverlay[open]');
   assert.equal(await page.locator('.pricing-card').first().getAttribute('data-plan'),choice);
   assert.equal(checkoutPlans.length,0);
   await page.keyboard.press('Escape');
 }
 plan='career';editing=true;
 await page.goto('https://ezzy.test/');
 await page.waitForSelector('#dashTargetCard');
 assert.deepEqual(await page.locator('.start-n').allTextContents(),['1','2']);
 await capture('career-mobile');
 for(const preferences of [false,true]){
   await page.locator('#dashTargetCard').getByText('Edit',{exact:true}).click();
   assert.equal(await page.locator('#dashTargetCard input:visible').count(),2);
   if(!preferences){
     await page.fill('#tgtLoc','Boston');
     await capture('target');
   }else{
     await page.locator('.target-options summary').click();
     await page.fill('#wantPull','');
   }
   await page.click('#tgtSave');
   await page.waitForSelector('#tgtSave',{state:'detached'});
   const [record]=await sql('select wants,target_locations from career_profile where user_id=$1',[uid]);
   assert.equal(record.wants.pull,preferences?'':preserved.pull);
   for(const key of ['quiz','directions','musts'])assert.deepEqual(record.wants[key],preserved[key]);
   assert.deepEqual(record.target_locations,['Boston']);
   await page.reload();
   await page.waitForSelector('#dashTargetCard');
 }
 editing=false;
 await page.setViewportSize({width:1280,height:720});
 console.log('PASS role search through sign-in and free access, target edits and preference clearing');
 const plans=page.locator('#pricingOverlay');
 const firstPlan=plans.locator('.pricing-card').first();
 await page.evaluate(()=>openPricingModal());
 assert.equal(await plans.locator('.pricing-card-btn:enabled').count(),0);
 await page.keyboard.press('Escape');
 await page.evaluate(()=>{
   window._plan={status:'active',plan:'free'};
   hideDashboard();enterAppShell('Recruiter');
 });
 await page.evaluate(()=>{MODE='resume';appendDownloadButton();appendDownloadButton()});
 assert.equal(await page.locator('.review-upgrade').count(),1);
 await page.evaluate(()=>showUpgradeGateMessage('free_resume_limit_reached'));
 for(const [width,height,plan] of [[320,568,'resume_review'],[390,844,'career'],[1366,768,'resume_review']]){
   await page.setViewportSize({width,height});
   if(width===390)await page.evaluate(()=>showUpgradeGateMessage('free_prep_limit_reached'));
   if(width===1366)await page.locator('.review-upgrade').click();
   await plans.waitFor();
   if(width===390)await capture('plans-mobile');
   assert.equal(await firstPlan.getAttribute('data-plan'),plan);
   assert.match(await firstPlan.innerText(),plan==='career'?/19\.99 per month/:/9\.99 one time/);
   assert.match(await plans.locator('.pricing-free').innerText(),/8 Practice Q&A replies/);
   assert.ok(await plans.evaluate(el=>el.scrollWidth<=el.clientWidth && el.scrollTop===0));
   const btn=firstPlan.locator('button');
   const bounds=await btn.boundingBox();
   assert.ok(bounds.y+bounds.height<=height,'First purchase option should fit on screen');
   if(process.env.EZZY_PRICING_SCREENSHOTS) await page.screenshot({path:resolve(process.env.EZZY_PRICING_SCREENSHOTS,'plans-'+width+'.jpg')});
   await btn.click();
   await plans.locator('#pricingError').waitFor();
   assert.ok((await plans.locator('#pricingError').boundingBox()).y<height);
   assert.equal(checkoutPlans.at(-1),plan);
   await page.keyboard.press('Escape');
   await plans.waitFor({state:'hidden'});
 }
 await page.setViewportSize({width:1280,height:720});
 await page.reload();
 await page.waitForFunction(()=>window._plan?.plan==='career');
 console.log('PASS contextual pricing, checkout selection, mobile layout and keyboard dismissal');
 for(let n=0;n<2;n++){
  if(n)await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>dashStartMode('Senior Recruiter','mock','Mock Interview'));
  await page.waitForFunction(()=>window._currentConversationId && convoHistory.length===1);
  await page.evaluate(()=>{
    const original=SpeechRec;
    SpeechRec=class {start(){} stop(){}};
    voiceStart();
    SpeechRec=original;
  });
  await page.waitForSelector('#ezzy-header[data-expression="listening"]');
  await page.evaluate(()=>voiceStop());
  for(let i=1;i<=6;i++){
    await page.fill('#input',messages[i*2].content);
    await page.press('#input','Enter');
    await page.waitForFunction(i=>convoHistory.length===2*i+1,i);
    if (n===0 && i===3) {
      await page.waitForFunction(async()=> (await supabaseClient.from('messages').select('id').eq('conversation_id',window._currentConversationId)).data?.length===7);
      await page.reload();
      await page.waitForFunction(()=>window._plan?.plan==='career');
      await page.evaluate(()=>dashStartMode('Senior Recruiter','mock','Mock Interview'));
      await page.waitForFunction(()=>convoHistory.length===7);
    }
  }
  await page.waitForFunction(()=>inputEl.disabled && !window._currentConversationId);
  const [card]=await sql('select * from prep_scores order by created_at desc');
  assert.equal(card.scored_dims,6);
  assert.equal((await sql('select * from conversations where archived_at is not null')).length,n+1);
  assert.equal(await page.evaluate(()=>spokenInterview(convoHistory.at(-1).content).includes('Scorecard')),false);
  assert.equal((await sql('select * from messages where conversation_id=$1',[card.conversation_id])).length,13);
  console.log('Archived',n+1,card.overall);
  await page.waitForSelector('#messages .score-table');
  if(n){
    for(const width of [320,430,390]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Live chat overflow at '+width);
      assert.ok(await page.locator('#messages .score-table tr:last-child td:last-child').last().evaluate(el=>el.dataset.heading==='Change one thing' && el.getBoundingClientRect().right<=innerWidth));
    }
    await capture('score');
    await page.getByText('Review answers',{exact:true}).click();
    await page.waitForSelector('.sess-msg .score-table');
    for(const width of [320,430,390]){
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('#dashBody').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Transcript overflow at '+width);
    }
  }
  await page.reload();
  // Session restoration opens the dashboard once the paid plan is known.
  await page.waitForFunction(()=>isCareerPlan() && DASH_ON);
  await page.waitForSelector('.dash-dims');
  if(n)await page.waitForFunction(()=>document.querySelector('.dash-dims').textContent.includes('Low in 2'));
  const panel=page.locator('#careerPlan');
  await panel.waitFor();
  assert.ok(await page.locator('.career-shortcuts').evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
  await capture(n?'dashboard':'dashboard-desktop');
  assert.match(await panel.innerText(),/Work on Ownership/);
  if(n) assert.match(await panel.innerText(),/Repeated gap[\s\S]*2\/5 → 2\/5/);
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await panel.getByText('Review answer').click();
  await page.waitForSelector('.sess-msg table');
  assert.equal(await page.locator('.sess-msg').count(),13);
 }
 // Submit a short resume through the real review flow, then opt into discovery.
 await page.evaluate(()=>dashStartMode('Senior Recruiter','resume','Resume Review'));
 await page.waitForFunction(()=>MODE==='resume' && RESUME_STAGE==='awaiting_resume');
 await page.fill('#input','Recruiter. Helped implement the recruiting platform.');
 await page.press('#input','Enter');
 await page.locator('#skipJdBtn').click();
 await page.locator('.discovery').waitFor();
 await capture('resume-review');
 await page.evaluate(()=>appendDownloadButton());
 const card=page.locator('.discovery');
 assert.equal(await card.count(),1);
 await card.getByText('Find a hidden accomplishment').click();
 const expression=()=>page.locator('#ezzy-header').getAttribute('data-expression');
 await card.locator('textarea').waitFor();
 assert.equal(await expression(),'curious');
 await card.locator('textarea').fill('I trained 85 recruiters.');
 await card.getByText('Continue',{exact:true}).click();
 const edit=card.getByLabel('Resume bullet');
 await edit.waitFor();
 assert.equal(await expression(),'surprised');
 assert.equal(await edit.inputValue(),'Trained 85 recruiters.');
 assert.equal((await sql('select * from career_claims')).length,0);
 const approved='Trained 85 recruiters on the new platform.';
 await edit.fill(approved);
 await card.getByText('Confirm and save').click();
 await card.getByText('Saved to My Career').waitFor();
 assert.equal(await expression(),'delighted');
 const [claim]=await sql('select * from career_claims');
 assert.equal(claim.label,approved);
 assert.equal(claim.evidence[0].quote,approved);
 assert.equal(claim.evidence[0].source,'user');
 await page.reload();
 await page.waitForFunction(()=>window._plan?.plan==='career');
 await page.evaluate(()=>dashStartMode('Senior Recruiter','mock','Mock Interview'));
 await page.waitForFunction(()=>convoHistory.length===1 && window._currentConversationId);
 assert.match(prompts.at(-1),/test Ownership/);
 await page.waitForLoadState('networkidle');
 assert.ok(prompts.at(-1).includes(approved));
 console.log('PASS discovery, explicit confirmation and cross-session recall');
 await page.evaluate(()=>showDashboard());
 await page.waitForSelector('.role-match');
 assert.match(await page.locator('.role-match').first().textContent(),/Experience in common/);
 await page.locator('.role-match summary').last().click();
 assert.match(await page.locator('.role-match').last().innerText(),/Transferable.*Training[\s\S]*Trained 85/);
 const requirements=[{requirement:'Customer onboarding',importance:'required'}];
 const [saved]=await sql("insert into career_opportunities(user_id,role_title,stage,posting,fit_score) values($1,'Recruiter','applied',$2,0) returning *",
   [uid,JSON.stringify({requirements,fixes:{items:[]},wants:{saved:true}})]);
 const [candidate]=await sql("insert into career_opportunities(user_id,company,role_title,stage,posting,fit_score,fit_reasons) values($1,$2,'Senior Recruiter','considering',$3,100,$4) returning *",
   [uid,'Example <b>Hiring</b>',JSON.stringify({requirements}),JSON.stringify([{requirement:'Customer onboarding',status:'matched',support:'direct',evidence_quote:'I onboarded customers.'}])]);
 await page.evaluate(()=>loadDashboard());
 await page.locator('#careerPlan').waitFor();
 assert.match(await page.locator('#careerPlan').innerText(),/Review before applying[\s\S]*Strong match[\s\S]*Prioritize/);
 assert.equal(await page.locator('#careerPlan b').count(),0);
 await page.locator('#careerPlan .plan-top button').click();
 await page.waitForFunction(id=>OPP_CURRENT?.id===id,candidate.id);
 assert.equal(grades,1);
 grades=0;
 console.log('PASS career strategy on desktop and mobile, competency history and application navigation');
 await db.exec('set role authenticated');
 const open=()=>page.evaluate(id=>dashShowOpportunity(id),saved.id);
 await open();
 assert.match(await page.locator('#dashBody').innerText(),/Confirmed by you/);
 assert.match(await page.locator('.opp-verdict').innerText(),/Check requirements/);
 const views=page.locator('.opp-views section');
 assert.equal(await views.count(),2);
 assert.match(await views.first().textContent(),/Recruiter screen[\s\S]*Verify a required qualification/);
 assert.match(await views.last().textContent(),/Hiring manager interview[\s\S]*Connect related experience[\s\S]*Confirmed by you/);
 assert.ok(await page.locator('.opp-views').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 const [updated]=await sql('select * from career_opportunities where id=$1',[saved.id]);
 assert.equal(updated.stage,'applied');
 assert.equal(Number(updated.fit_score),50);
 assert.equal(updated.posting.previous_fit,0);
 assert.deepEqual(updated.posting.wants,{saved:true});
 assert.equal(updated.posting.fixes,undefined);
 assert.deepEqual(updated.updated_at,saved.updated_at);
 await open();
 assert.equal(grades,1);
 offline=true;
 await open();
 assert.match(await page.locator('#dashBody').innerText(),/Showing the saved assessment/);
 assert.match(await page.locator('.opp-fit').innerText(),/50%/);
 const stale={p_id:saved.id,p_expected:null,p_version:'next',p_requirements:requirements,p_score:0,p_gaps:[]};
 assert.equal((await refresh(stale)).length,0);
 stale.p_expected=updated.posting.fit_version;
 assert.equal((await refresh({...stale,p_requirements:[]})).length,0);
 console.log('PASS career ranking, fit refresh, no repeat inference, offline recovery and stale updates');
 assert.equal((await sql('select * from prep_scores')).length,2);
 for(let i=0;i<3;i++){
   const [role]=await sql("insert into career_opportunities(user_id,role_title,company) values($1,'Senior Recruiter',$2) returning id",[uid,'Test '+i]);
   for(const kind of ['applied','interview','interview','rejected']){
     await sql('insert into career_outcomes(user_id,opportunity_id,kind) values($1,$2,$3)',[uid,role.id,kind]);
   }
 }
 await page.evaluate(()=>loadDashboard());
 const advice=page.locator('#careerPlan .plan-outcomes').first();
 await advice.waitFor();
 assert.match(await advice.innerText(),/3 reached interviews or later/);
 assert.match(await page.locator('#careerPlan .plan-top').innerText(),/Rehearse a decision/);
 await advice.locator('summary').click();
 assert.equal(await advice.locator('.plan-row').count(),3);
 await page.evaluate(()=>dashShowOpportunities());
 assert.match(await page.locator('#dashBody').innerText(),/3 reached interviews or later/);
 console.log('PASS recruiter and manager views, coaching and milestone counts after rejection');
 offline=false;
 await open();
 await page.selectOption('#oppStage','offer');
 await page.click('#oppLogBtn');
 await page.waitForSelector('#ezzy-header[data-expression="celebrating"]');
 await page.waitForLoadState('networkidle');
 await db.exec("set test.uid='00000000-0000-4000-8000-000000000002'");
 assert.equal((await refresh(stale)).length,0);
 assert.equal((await sql('select * from prep_scores')).length,0);
 for (const table of ['messages','conversations','career_claims']) {
   assert.equal((await sql('select * from '+table)).length,0);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS history, RLS, dashboard, transcript and next interview');
} finally {await browser.close();await db.close()}
