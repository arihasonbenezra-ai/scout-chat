import assert from 'node:assert/strict';
import test from 'node:test';
import crypto from 'node:crypto';
import {readFileSync} from 'node:fs';
import handler from '../api/admin.js';

async function request(body,token,method='POST'){
  const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(data){this.body=data}};
  await handler({body,method,headers:{'x-admin-session':token}},res);
  assert.match(res.headers['Cache-Control'],/no-store/);
  return res;
}
const pages={email:'A little about Ezzy',design:'Ezzy design system',social:'Make a post',templates:'Social templates'};

test('admin checks sessions before returning any tool, including access grants',async t=>{
  t.mock.method(globalThis,'fetch',async()=>{throw Error('No external request expected')});
  for(const body of [{action:'session'},{action:'grant'},...Object.keys(pages).map(tool=>({action:'tool',tool}))]){
    for(const token of [undefined,'no-session']){
      const res=await request(body,token);
      assert.equal(res.code,401);
      assert.deepEqual(res.body,{error:'Unauthorized'});
    }
  }
  assert.equal(globalThis.fetch.mock.callCount(),0);
  assert.equal((await request({action:'tool',tool:'design'},null,'GET')).code,405);
});

test('login, all admin tools and expiration use the same session',async t=>{
  const previous={...process.env};
  t.after(()=>{process.env=previous});
  process.env.ADMIN_SESSION_SECRET=crypto.randomBytes(32).toString('hex');
  const password=crypto.randomUUID(),salt=crypto.randomBytes(16);
  process.env.ADMIN_PASSWORD_HASH=salt.toString('hex')+':'+crypto.scryptSync(password,salt,32).toString('hex');
  process.env.ADMIN_EMAIL='demo@example.test';
  t.mock.method(globalThis,'fetch',async()=>Response.json(1));
  const signed=await request({action:'login',email:process.env.ADMIN_EMAIL,password});
  assert.equal(signed.code,200);
  const token=signed.body.token;
  const {expiresAt}= (await request({action:'session'},token)).body;
  assert.ok(expiresAt>Date.now());
  for(const [tool,marker] of Object.entries(pages)){
    const res=await request({action:'tool',tool},token);
    assert.equal(res.code,200);
    assert.equal(res.body.expiresAt,expiresAt);
    assert.ok(res.body.html.includes(marker));
  }
  assert.equal((await request({action:'tool',tool:'unknown'},token)).code,400);
  assert.equal((await request({action:'grant',days:0},token)).code,400);
  assert.equal(globalThis.fetch.mock.callCount(),1);
  t.mock.method(Date,'now',()=>expiresAt+1);
  for(const action of ['session','grant','tool']){
    assert.equal((await request({action,tool:'email'},token)).code,401);
  }
});

test('bookmarked tools open the admin shell and shareable assets stay static',()=>{
  const config=JSON.parse(readFileSync('vercel.json','utf8'));
  const routes=config.rewrites.filter(r=>r.destination==='/admin.html').map(r=>r.source);
  for(const path of ['/admin','/admin/access','/admin/design','/email/invite.html','/email/social/make.html','/email/social/index.html']){
    assert.ok(routes.includes(path));
  }
  assert.ok(config.redirects.some(r=>r.source==='/api/_admin-pages/:path*'));
  for(const file of ['email/ezzy-coral.png','email/ezzy-encouraging.png','email/social/ig-meet-ezzy.png']){
    assert.ok(!routes.includes('/'+file));
    assert.ok(readFileSync(file).length);
  }
});
