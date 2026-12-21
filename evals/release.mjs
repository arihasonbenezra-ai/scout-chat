// Run from the repository root. Dependencies are isolated from the app.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
const deps = resolve(process.env.EZZY_TEST_DEPS || 'evals/node_modules');
const require = createRequire(resolve(deps, '../package.json'));
const {chromium} = require('playwright-core');
const {PGlite} = require('@electric-sql/pglite');
import {stagingSchema} from './staging-schema.mjs';
import assert from 'node:assert/strict';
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
console.log('PostgreSQL migrations loaded');
const prompts=[],errors=[];
const messages=transcript();
async function rest(url,method,data){
  const {pathname,searchParams:p}=new URL(url);
  const table=pathname.split('/').pop();
  const eq=k=>p.get(k)?.replace(/^eq\./,'');
  if (table==='user') return {id:uid,email:'test@example.org'};
  if (table==='subscriptions') return [{status:'active',plan:'career'}];
  if (table==='career_profile') return [{target_role_title:'Senior Recruiter',onboarded_at:new Date().toISOString()}];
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
 if(p==='/api/chat'){
   let out='',status=200;
   await chat({method:'POST',headers:req.headers(),body:req.postDataJSON()},{status(n){status=n;return this},setHeader(){},write(s){out+=s},end(){},json(d){out=JSON.stringify(d)}});
   if(status!==200)console.log(status,out.slice(0,180));
   return route.fulfill({status,contentType:'text/event-stream',body:out});
 }
 if(p==='/')return route.fulfill({path:'index.html'});
 if(p.startsWith('/js/'))return route.fulfill({path:'.'+p});
 const dep=p.includes('supabase-js')?'@supabase/supabase-js/dist/umd/supabase.js':p.includes('purify.min')?'dompurify/dist/purify.min.js':p.includes('marked.min')?'marked/marked.min.js':null;
 if(dep)return route.fulfill({path:resolve(deps,dep)});
 return route.fulfill({body:'',contentType:'application/javascript'});
 }catch(e){console.log('route',e.message);errors.push(e.message);await route.abort()}
 });
 await page.addInitScript(uid=>{
  localStorage.setItem('sb-peksgdlfrnymkzlrbsgi-auth-token',JSON.stringify({access_token:'fixture',refresh_token:'fixture',expires_at:Math.floor(Date.now()/1000)+86400,user:{id:uid,email:'test@example.org'}}));
 },uid);
 await page.goto('https://ezzy.test/');
 await page.waitForFunction(()=>window._plan?.plan==='career');
 for(let n=0;n<2;n++){
  if(n)await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>dashStartMode('Senior Recruiter','mock','Mock Interview'));
  await page.waitForFunction(()=>window._currentConversationId && convoHistory.length===1);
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
  await page.reload();
  await page.evaluate(()=>showDashboard());
  await page.waitForSelector('.dash-dims');
  if(n)await page.waitForFunction(()=>document.querySelector('.dash-dims').textContent.includes('Low in 2'));
  await page.evaluate(id=>dashShowSession(id,'Mock Interview'),card.conversation_id);
  await page.waitForSelector('.sess-msg table');
  assert.equal(await page.locator('.sess-msg').count(),13);
 }
 await page.evaluate(()=>dashStartMode('Senior Recruiter','mock','Mock Interview'));
 await page.waitForFunction(()=>convoHistory.length===1);
 assert.match(prompts.at(-1),/test Ownership/);
 await db.exec('set role authenticated');
 assert.equal((await sql('select * from prep_scores')).length,2);
 await db.exec("set test.uid='00000000-0000-4000-8000-000000000002'");
 assert.equal((await sql('select * from prep_scores')).length,0);
 for (const table of ['messages','conversations']) {
   assert.equal((await sql('select * from '+table)).length,0);
 }
 assert.deepEqual(errors,[]);
 console.log('PASS history, RLS, dashboard, transcript and next interview');
} finally {await browser.close();await db.close()}
