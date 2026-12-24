import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import handler from '../api/admin.js';
import {engagement} from '../api/_instagram.js';

function setup(t) {
  const original={...process.env};
  t.after(()=>{process.env=original});
  Object.assign(process.env,{ADMIN_SESSION_SECRET:randomUUID(),CRON_SECRET:randomUUID(),
    META_APP_ID:'12345',META_APP_SECRET:randomUUID(),INSTAGRAM_CONFIG_ID:'config',SUPABASE_SERVICE_ROLE_KEY:randomUUID(),
    ANTHROPIC_API_KEY:randomUUID()});
  const payload=Buffer.from(JSON.stringify({exp:Date.now()+60000})).toString('base64url');
  const session=payload+'.'+createHmac('sha256',process.env.ADMIN_SESSION_SECRET).update(payload).digest('hex');
  const files=new Map();
  const log=[];
  const state={bucket:false,failPublish:false};
  t.mock.method(globalThis,'fetch',async(url,opts={})=>{
    const {hostname,pathname,searchParams}=new URL(url);
    log.push(pathname);
    const ok=data=>Response.json(data);
    const missing=()=>Response.json({statusCode:'404'},{status:400});
    if(hostname.endsWith('.supabase.co')){
      const path=pathname.replace('/storage/v1/','');
      if(path==='bucket'){
        assert.equal(JSON.parse(opts.body).public,false);
        state.bucket=true;
        return ok({});
      }
      if(path.startsWith('bucket/')) return state.bucket?ok({public:false}):missing();
      if(path.startsWith('object/sign/')) return ok({signedURL:'/object/sign/temp?token=123'});
      const key=path.replace(/^object\/(authenticated\/)?ezzy-admin-instagram\/?/,'');
      if(opts.method==='GET') return files.has(key)?ok(files.get(key)):missing();
      if(opts.method==='DELETE'){
        for(const k of JSON.parse(opts.body).prefixes) files.delete(k);
        return ok([]);
      }
      if(files.has(key) && !opts.headers['x-upsert']) return Response.json({error:'Duplicate'},{status:409});
      files.set(key,Buffer.isBuffer(opts.body)?opts.body:JSON.parse(opts.body));
      return ok({});
    }
    if(hostname==='api.anthropic.com'){
      assert.equal(JSON.parse(opts.body).model,'claude-sonnet-5-5');
      return ok({content:[{type:'text',text:'Draft caption #test'}]});
    }
    if(pathname==='/v27.0/oauth/access_token') return ok({access_token:'secret-token'});
    if(pathname==='/access_token') return ok({access_token:'secret-token',expires_in:5184000});
    if(pathname.endsWith('/me/assigned_instagram_accounts')) return ok({data:[{id:'456',username:'demo'}]});
    if(pathname.endsWith('/me')) return ok({client_business_id:'77'});
    if(pathname.endsWith('/456')) return ok({id:'456',username:'demo',followers_count:100});
    if(pathname.endsWith('/456/media') && opts.method==='POST'){
      assert.match(opts.body.get('image_url'),/^https:.*\/object\/sign\//);
      return ok({id:'900'});
    }
    if(pathname.endsWith('/900')) return ok({status_code:'FINISHED'});
    if(pathname.endsWith('/media_publish')){
      if(state.failPublish) throw Error('timeout');
      return ok({id:'901'});
    }
    if(pathname.endsWith('/456/media')) return ok({data:[
      {id:'101',caption:'post',media_product_type:'FEED',like_count:1,comments_count:2},
      {id:'102',media_product_type:'REELS',like_count:5,comments_count:0}
    ]});
    if(pathname.endsWith('/456/insights')){
      if(searchParams.get('metric')==='follower_demographics') return ok({data:[]});
      return ok({data:[{name:'reach',total_value:{value:120}}]});
    }
    if(pathname.endsWith('/102/insights')) return Response.json({error:{}},{status:400});
    if(pathname.endsWith('/101/insights')) return ok({data:['reach','saved','shares'].map((name,i)=>({name,values:[{value:[100,1,0][i]}]}))});
    throw Error('Unexpected URL');
  });
  async function send(op,params={},headers={'x-admin-session':session},method='POST'){
    const res={setHeader(){},status(code){this.code=code;return this},json(data){this.data=data}};
    await handler({method,headers,query:{job:params.job},body:{action:'instagram',op,...params}},res);
    assert.ok(!JSON.stringify(res.data).includes('secret-token'));
    return res;
  }
  async function connect(){
    const {data}=await send('begin');
    assert.equal(new URL(data.url).searchParams.get('state'),data.state);
    const result=await send('connect',{state:data.state,code:'code'});
    assert.equal(result.code,200,JSON.stringify(result.data));
    assert.ok(!JSON.stringify(files.get('connection.json')).includes('secret-token'));
  }
  return {send,connect,state,files,log};
}

test('Instagram admin actions and cron are separate and require authorization',async t=>{
  const {send,log}=setup(t);
  for(const op of ['status','begin','connect','publish','sync','recommend','caption','disconnect','schedule','schedules','cancelSchedule','scheduledPreview','scheduleCron','videoUpload','videoVoices','videoVoiceover','creativeHooks']){
    assert.equal((await send(op,{},{})).code,401);
  }
  assert.equal((await send('cron',{},{authorization:'Bearer bad'},'GET')).code,405);
  assert.equal((await send('cron')).code,400);
  assert.equal((await send('connect',{code:'x',state:'invalid'})).code,400);
  assert.equal(log.length,0);
  delete process.env.META_APP_ID;
  assert.deepEqual((await send('status')).data,{configured:false});
  assert.equal((await send('caption',{copy:'Try Ezzy'})).data.text,'Draft caption #test');
});

test('sync stores account-specific snapshots and preserves missing data',async t=>{
  const {send,connect,files}=setup(t);
  await connect();
  assert.equal((await send('status')).data.username,'demo');
  const {data}=await send('sync');
  assert.equal(data.summary.followers,100);
  assert.equal(data.summary.reach,120);
  assert.equal(data.posts[0].engagement,4);
  assert.equal(data.posts[1].engagement,null);
  assert.equal(engagement({reach:0,like_count:3,saved:2,shares:2,comments_count:3}),null);
  assert.equal((await send('recommend')).code,400);
  assert.ok((await send('cron',{},{authorization:'Bearer '+process.env.CRON_SECRET},'GET')).data.synced);
  assert.equal((await send('latest')).data.trend.length,1);
  assert.ok(files.has('456/history.json'));
  await send('disconnect',{accountId:'456'});
  assert.equal((await send('status')).data.id,undefined);
  assert.ok(!files.has('connection.json'));
});

test('publishing requires confirmed feed image, cleans up and blocks duplicate submissions',async t=>{
  const {send,connect,log,files,state}=setup(t);
  await connect();
  const post={image:'data:image/jpeg;base64,'+Buffer.from('ffd8ffc0000b080546043801011100ffd9','hex').toString('base64'),
    caption:'Test',accountId:'456',confirmed:true};
  for(const invalid of [{confirmed:false},{accountId:'123'},{image:'bad'},{caption:'a'.repeat(2201)}]){
    assert.equal((await send('publish',{...post,...invalid})).code,400);
  }
  assert.equal((await send('publish',post)).data.published,'901');
  assert.equal((await send('publish',post)).code,400);
  state.failPublish=true;
  const retry={...post,caption:'second'};
  assert.match((await send('publish',retry)).data.error,/unconfirmed/);
  assert.equal((await send('publish',retry)).code,400);
  assert.equal(log.filter(p=>p.endsWith('/media_publish')).length,2);
  assert.ok(![...files.keys()].some(k=>k.startsWith('uploads/')));
});

test('server-managed tokens resolve the configured account and stay out of responses',async t=>{
  const {send,files}=setup(t);
  process.env.INSTAGRAM_ACCESS_TOKEN='secret-token';
  process.env.INSTAGRAM_ACCOUNT_ID='456';
  delete process.env.META_APP_ID;
  delete process.env.META_APP_SECRET;
  const status=await send('status');
  assert.equal(status.data.username,'demo');
  assert.equal(status.data.managed,true);
  assert.equal((await send('sync')).data.summary.followers,100);
  assert.ok(files.has('456/history.json'));
  assert.equal((await send('disconnect',{accountId:'456'})).code,400);
  assert.equal((await send('begin')).code,400);
});

test('scheduled worker requires its separate server credential',async t=>{
  const {send,log}=setup(t);
  process.env.INSTAGRAM_SCHEDULE_SECRET=randomUUID()+'\n';
  delete process.env.META_APP_ID;
  const params={job:'instagram-scheduled'};
  assert.equal((await send('scheduleCron',params,{},'GET')).code,405);
  assert.equal((await send('scheduleCron',params,{authorization:'Bearer wrong'},'GET')).code,405);
  assert.equal((await send('scheduleCron')).code,400);
  const result=await send('scheduleCron',params,{authorization:'Bearer '+process.env.INSTAGRAM_SCHEDULE_SECRET.trim()},'GET');
  assert.equal(result.code,200);
  assert.deepEqual(result.data,{configured:false});
  assert.equal(log.length,0);
});
