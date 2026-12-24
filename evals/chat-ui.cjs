// Run from the repo root with playwright-core available and CHROME_PATH set.
// Intercept all app requests. Only the public Geist stylesheet/font may load.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const sessionStub=()=>{
 const user={id:'owner',email:'test@example.com'};
 const session={user,access_token:'fixture'};
 const opp={id:'aaabbbcc-dddd-4444-bbbb-121212121212',company:'Example',role_title:'Operations Director',stage:'interviewing',updated_at:new Date().toISOString(),posting:{requirements:[]}};
 window.records={
  profiles:[{name:'Ari Example'}],career_profile:[{resume_text:'Managed training across three sites and led a team of twelve.',target_role_title:opp.role_title,onboarded_at:opp.updated_at}],
  career_opportunities:[opp],career_claims:[{label:'Team leadership',claim_type:'skill',status:'fact'}],
  subscriptions:[{plan:'career',status:'active'}],conversations:[],messages:[]
 };
 window.signed=false;
 function from(table){
  const rows=records[table]||[];
  let result=rows;
  const api={
   then:resolve=>Promise.resolve({data:result}).then(resolve),
   select:()=>api,eq(key,val){result=result.filter(r=>!(key in r)||r[key]===val);return api},order:()=>api,in:()=>api,limit:()=>api,is:()=>api,or:()=>api,
   neq:()=>api,ilike:()=>api,not:()=>api,gt:()=>api,gte:()=>api,range:()=>api,
   insert(obj){const items=[obj].flat().map((r,i)=>({id:'record-'+(rows.length+i),updated_at:new Date().toISOString(),...r}));rows.push(...items);result=items;return api},
   upsert:()=>api,update:()=>api,maybeSingle:()=>Promise.resolve({data:result[0]||null}),single:()=>api.maybeSingle()
  };
  return api;
 }
 window.supabaseClient={from,auth:{
  getSession:async()=>({data:{session:signed?session:null}}),getUser:async()=>({data:{user}}),onAuthStateChange:()=>{},
  signOut:async()=>{window.signed=false;await updateAuthUI(null)}
 }};
 window.login=async(plan='career')=>{signed=true;records.subscriptions[0].plan=plan;await updateAuthUI(user)};
 window.SpeechRecognition=class{
  start(){window.rec=this}
  stop(){this.stopped=true}
  say(t){this.onresult({resultIndex:0,results:[{0:{transcript:t},isFinal:false}]})}
 };
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try{
 const p=await browser.newPage({deviceScaleFactor:0.72,reducedMotion:'reduce'});
 p.setDefaultTimeout(2500);
 const errors=[],calls=[];
 let nextLimit=null;
 p.on('pageerror',err=>{console.error(err);errors.push(err.message)});
 await p.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(['fonts.googleapis.com','fonts.gstatic.com'].includes(u.hostname))return r.continue();
  if(u.hostname!=='local.test')return r.abort();
  if(u.pathname==='/js/supabase-init.js')return r.fulfill({body:'('+sessionStub.toString()+')()',contentType:'application/javascript'});
  if(/^\/(index\.html|favicon\.svg|js\/[\w-]+\.(css|js))$/.test(u.pathname))return r.fulfill({path:'.'+u.pathname});
  if(u.pathname==='/api/chat'){
   const req=r.request().postDataJSON();
   calls.push(req);
   const limit=nextLimit;
   nextLimit=null;
   if(limit?.error)return r.fulfill({status:limit.status,json:{error:limit.error}});
   const headers=limit?{'X-Ezzy-Free-Limit':limit}:{};
   const text=limit==='practice'?'“I trained six new hires” gives the interviewer a clear sense of scale. Add one example of something they could do on their own after your training.':'Tell me about a time you improved a process.';
   return r.fulfill({headers,contentType:'text/event-stream',body:'data: '+JSON.stringify({type:'content_block_delta',delta:{text}})+'\n\n'});
  }
  return r.fulfill({json:{}});
 });
 const click=sel=>p.locator(sel).first().click();
 const wait=()=>p.waitForFunction(()=>!isSending);
 const shot=async name=>{
  await p.waitForTimeout(100);
  const issues=await p.evaluate(()=>[...document.querySelectorAll('.header,.main,.main-inner,.input-area,.input-inner,.dash,.dash-inner,.overview,.ez-card,.empty,.dash-card')].filter(x=>x.clientWidth&&x.scrollWidth>x.clientWidth+2).map(x=>[x.className,x.scrollWidth,x.clientWidth]));
  assert.deepEqual(issues,[],name+' overflows '+JSON.stringify(issues));
  if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/'+name+'.png'});
 };
 for(const width of [1360,375,320,768]){
  console.log('Checking',width);
  await p.setViewportSize({width,height:width>800?900:810});
  await p.goto('https://local.test/index.html');
  await p.evaluate(()=>document.fonts.ready);
  await shot('home'+width);
  assert(await p.locator('#welcomeDock #input').isEditable());
  await click('#micBtn');await p.evaluate(()=>rec.say('Interview practice'));await click('#micBtn');
  assert.equal(await p.inputValue('#input'),'Interview practice');
  await click('#sendBtn');await p.fill('#input','Account manager');await p.press('#input','Enter');
  assert.match(await p.innerText('#messages'),/Choose a format/);
  await click('#chatHead .new-chat');
  await p.setInputFiles('#chatFile',{name:'sample.txt',mimeType:'text/plain',buffer:Buffer.from('Managed training across three sites and led a team of twelve.')});
  await p.waitForSelector('#attachResume:has-text("Remove")');
  await click('#sendBtn');
  await p.waitForFunction(()=>RESUME_STAGE==='awaiting_jd');
  await p.waitForTimeout(250);
  await click('#chatHead .new-chat');
  await p.evaluate(()=>login('free'));
  await p.fill('#input','How do I find a job?');await click('#sendBtn');
  assert.match(await p.innerText('#messages'),/open roles/);
  await click('#chatHead .new-chat');
  await p.evaluate(()=>login());
  await p.waitForSelector('#practiceNow');
  await shot('return'+width);
  await p.fill('#input','I led onboarding for three locations and built a playbook.');
  await click('#navHome');
  await p.waitForSelector('#dashPracticeNext');
  await shot('dashboard'+width);
  assert(!(await p.locator('#input').isVisible()));
  await click('#navChat');
  assert.match(await p.inputValue('#input'),/onboarding/);
  await click('#sendBtn');await wait();
  assert.equal(calls.at(-1).mode,'chat');
  await p.waitForSelector('.chat-choices');
  await shot('chat'+width);
  await click('.chat-choices button:has-text("Save to Career Brain")');
  await click('#experienceForm [type=submit]');
  assert.equal(await p.evaluate(()=>records.career_claims.length),2);
  await click('#navHome');
  await click('#dashPracticeNext');await wait();
  assert.equal(calls.at(-1).mode,'practice');
  assert.equal(calls.at(-1).focus.company,'Example');
  await shot('interview'+width);
  await p.fill('#input','My current draft');
  await click('#navHome');await click('#navChat');
  assert.equal(await p.inputValue('#input'),'My current draft');
  await p.fill('#input','');
  await click('#chatHead .new-chat');
  await click('#navHome');
  await click('button:has-text("Review in Chat")');
  await p.waitForFunction(()=>RESUME_STAGE==='awaiting_jd');
  assert.match(await p.innerText('#messages'),/Managed training/);
  await click('#chatHead .new-chat');
  await p.evaluate(()=>supabaseClient.auth.signOut());
  await p.waitForTimeout(250);
  assert.equal(await p.innerText('#messages'),'');
  assert.equal(await p.innerText('.empty-headline'),'What’s on your mind?');
  assert(!(await p.locator('#appNav').isVisible()));
  await click('#intentPills button:has-text("Practice")');
  await click('#rolePills .empty-pill');
  await click('.choice-pill');await wait();
  assert.equal(calls.at(-1).role,'Software Engineer');
  assert.equal(calls.at(-1).focus,null);
 }
 // Use fresh sessions so practice and review counters cannot leak across accounts.
 for(const width of [1360,375,320,768]){
  console.log('Checking limits',width);
  await p.setViewportSize({width,height:width>800?900:810});
  const fresh=async()=>{
   await p.goto('https://local.test/index.html');
   await p.evaluate(()=>login('free'));
  };
  const panel=p.locator('.free-limit');
  const pricing=p.locator('#pricingOverlay');
  await fresh();
  await p.evaluate(()=>dashStartMode('Manager','practice','Practice Q&A'));
  await wait();
  assert.equal(await panel.count(),0);
  nextLimit='practice';
  await p.fill('#input','I trained six new hires.');await click('#sendBtn');await wait();
  assert.equal(await panel.count(),1);
  assert.equal(await p.locator('.msg-bot-row').count(),2);
  assert.equal(await pricing.isVisible(),false);
  assert.equal(await p.evaluate(()=>records.messages.filter(r=>r.role==='user').length),1);
  assert.match(await panel.innerText(),/good start, Ari/);
  await shot('limit'+width);
  const before=calls.length;
  await p.fill('#input','Keep this draft');await p.press('#input','Enter');
  assert.equal(calls.length,before);
  await click('.free-limit .primary');
  await p.waitForSelector('#dashBody .up-next');
  assert.match(await p.innerText('#dashBody'),/Free preview/i);
  assert.match(await p.innerText('#dashBody'),/Team leadership/);
  assert.equal(await pricing.isVisible(),false);
  await shot('preview'+width);
  await click('#dashBody button:has-text("Back to Chat")');
  assert.equal(await p.inputValue('#input'),'Keep this draft');
  await click('.free-limit button:has-text("View plans")');
  assert(await pricing.isVisible());
  assert.match(await p.innerText('#pricingTitle'),/practic/);
  await p.keyboard.press('Escape');
  assert.equal(await p.inputValue('#input'),'Keep this draft');
  await p.evaluate(()=>login('career'));
  assert.equal(await panel.count(),0);
  assert(await p.isEnabled('#sendBtn'));
  await fresh();
  await p.evaluate(()=>dashStartMode('Director','practice','Practice Q&A'));await wait();
  nextLimit={status:429,error:'free_prep_limit_reached'};
  await p.fill('#input','Draft in flight');await click('#sendBtn');await wait();
  assert.equal(await p.inputValue('#input'),'Draft in flight');
  assert.equal(await p.evaluate(()=>records.messages.filter(r=>r.role==='user').length),0);
  assert.equal(await pricing.isVisible(),false);
  assert.equal(await panel.count(),1);
  await fresh();
  await p.evaluate(async()=>{await dashResume();handleSendText(records.career_profile[0].resume_text)});
  nextLimit='resume';
  await click('#skipJdBtn');await wait();
  assert.match(await panel.innerText(),/free resume review is complete/);
  assert.equal(await pricing.isVisible(),false);
  assert.equal(await p.locator('.review-upgrade,.restart-review').count(),0);
  await p.fill('#input','Could you explain the first point?');
  assert(await p.isEnabled('#sendBtn'));
  await click('#sendBtn');await wait();
  assert.equal(await panel.count(),1);
  await click('.free-limit button:has-text("View plans")');
  assert.equal(await pricing.locator('.pricing-card').first().getAttribute('data-plan'),'resume_review');
  await click('#pricingOverlay .brain-close');
  await fresh();
  await p.evaluate(async()=>{await dashResume();handleSendText(records.career_profile[0].resume_text)});
  nextLimit={status:403,error:'free_resume_limit_reached'};
  await p.fill('#input','Product manager');await click('#sendBtn');await wait();
  assert.equal(await p.inputValue('#input'),'Product manager');
  assert.equal(await pricing.isVisible(),false);
  assert.equal(await panel.count(),1);
  assert.equal(await p.evaluate(()=>RESUME_STAGE),'awaiting_jd');
  await shot('resume-limit'+width);
  if(width===375){
   await fresh();
   await p.evaluate(async()=>{
    records.subscriptions[0].free_resume_reviews_used=1;
    records.subscriptions[0].free_prep_turns_used=8;
    records.career_profile=[];records.career_claims=[];
    await login('free');
   });
   const requests=calls.length;
   await p.setInputFiles('#chatFile',{name:'draft.txt',mimeType:'text/plain',buffer:Buffer.from('Managed training across three sites and led a team of twelve.')});
   await p.waitForSelector('#attachResume:has-text("Remove")');
   await p.fill('#input','Marketing lead');await click('#sendBtn');
   assert.equal(await panel.count(),1);
   await click('#attachResume');
   assert.equal(await p.inputValue('#input'),'Marketing lead');
   assert(await p.isEnabled('#sendBtn'));
   await p.fill('#input','');await click('#chatHead .new-chat');
   await p.evaluate(()=>dashStartMode('Writer','practice','Practice Q&A'));await wait();
   assert.equal(calls.length,requests);
   assert.equal(await panel.count(),1);
   await click('.free-limit .primary');
   await p.waitForSelector('#dashBody .up-next');
   assert.match(await p.innerText('#dashBody'),/Set a goal/);
   assert.doesNotMatch(await p.innerText('#dashBody'),/Team leadership/);
   await click('#dashBody button:has-text("View practice plans")');
   assert(await pricing.isVisible());
   await p.keyboard.press('Escape');await click('#navChat');
   assert.equal(await panel.count(),1);
   await fresh();
   await p.evaluate(()=>dashStartMode('Designer','practice','Practice Q&A'));await wait();
   nextLimit={status:503,error:'usage_unavailable'};
   await p.fill('#input','Keep my example');await click('#sendBtn');await wait();
   assert.equal(await p.inputValue('#input'),'Keep my example');
   assert.equal(await panel.count(),0);
   assert.equal(await pricing.isVisible(),false);
   assert(await p.isEnabled('#sendBtn'));
  }
 }
 assert.deepEqual(errors,[]);
 console.log('Chat and dashboard passed.');
 }finally{await browser.close()}
})()
