import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {scheduler,scheduleTime} from '../api/_instagram-schedule.js';

function setup(t){
  const rows=new Map(),images=new Map();
  const state={publishes:0,uncertain:false,waiting:false};
  const account={id:'456',username:'demo'};
  t.mock.method(globalThis,'fetch',async(url,opts={})=>{
    const {pathname,searchParams:q}=new URL(url);
    const data=opts.body && JSON.parse(opts.body);
    if(pathname.endsWith('/rpc/claim_instagram_scheduled_post')){
      const row=[...rows.values()].find(r=>['scheduled','processing'].includes(r.status) && Date.parse(r.scheduled_at)<=Date.now() && r.account_id===data.p_account_id);
      if(!row)return Response.json([]);
      row.status='publishing';
      return Response.json([row]);
    }
    if(opts.method==='POST'){
      rows.set(data.id,{...data,status:'scheduled'});
      return Response.json([rows.get(data.id)]);
    }
    const items=[...rows.values()].filter(row=>[...q].every(([key,value])=>{
      if(['order','limit'].includes(key))return true;
      return row[key]===value.replace(/^eq\./,'');
    }));
    if(opts.method==='PATCH') items.forEach(row=>Object.assign(row,data));
    return Response.json(items);
  });
  const run=scheduler({
    checkBucket:async()=>true,
    write:async(path,bytes)=>{if(images.has(path))throw Error('Already submitted');images.set(path,bytes)},
    remove:async path=>images.delete(path),
    sign:async path=>'https://test.example/'+path,
    validate:(_,body)=>{if(body.confirmed!==true || body.accountId!==account.id)throw Error('Confirm account');return Buffer.from('image')},
    download:async path=>{assert.ok(images.has(path));return images.get(path)},
    video:{
      validate:async(account,body)=>{if(body.confirmed!==true || body.accountId!==account.id)throw Error('Confirm account')},
      prepare:async()=> 'container',
      finish:async()=>{if(state.waiting)return {waiting:true};state.publishes++;return {published:'reel999'}}
    },
    publish:async()=>{state.publishes++;if(state.uncertain)throw Error('Publication unconfirmed');return {published:'999'}}
  });
  const post=()=>({id:randomUUID(),accountId:account.id,confirmed:true,caption:'Test',
    scheduledAt:new Date(Date.now()+3600000).toISOString()});
  return {run:((op,body)=>run(account,op,body)),post,rows,images,state};
}

test('schedule dates require a timezone, sufficient notice and a bounded future',()=>{
  const now=Date.now();
  for(const value of ['',123,'2027-01-01T12:00',new Date(now).toISOString(),new Date(now+91*86400000).toISOString()]){
    assert.throws(()=>scheduleTime(value,now));
  }
  const date=new Date(now+3600000).toISOString();
  assert.equal(scheduleTime(date,now),date);
});

test('scheduling freezes content and cancellation prevents publishing',async t=>{
  const {run,post,rows,images,state}=setup(t);
  const data=post();
  const result=await run('schedule',data);
  assert.equal(result.item.status,'scheduled');
  assert.equal((await run('schedules')).items.length,1);
  assert.equal(images.size,1);
  await assert.rejects(run('schedule',data),/Already submitted/);
  await assert.rejects(run('schedule',{...post(),confirmed:false}),/Confirm account/);
  rows.get(data.id).scheduled_at=new Date(Date.now()-1000).toISOString();
  await run('cancelSchedule',{id:data.id});
  assert.equal((await run('scheduleCron')).processed,0);
  assert.equal(state.publishes,0);
  assert.equal(images.size,0);
});

test('overlapping workers claim each queued post once',async t=>{
  const {run,post,rows,images,state}=setup(t);
  const data=post();
  await run('schedule',data);
  rows.get(data.id).scheduled_at=new Date(Date.now()-1000).toISOString();
  await Promise.all([run('scheduleCron'),run('scheduleCron')]);
  assert.equal(state.publishes,1);
  assert.equal(rows.get(data.id).status,'published');
  assert.equal(images.size,0);
  await assert.rejects(run('cancelSchedule',{id:data.id}),/already processing/);
});

test('uncertain publishes require review and cannot be published automatically again',async t=>{
  const {run,post,rows,state}=setup(t);
  const data=post();
  await run('schedule',data);
  rows.get(data.id).scheduled_at=new Date(Date.now()-1000).toISOString();
  state.uncertain=true;
  assert.equal((await run('scheduleCron')).failed,true);
  assert.equal(rows.get(data.id).status,'needs_review');
  assert.equal((await run('scheduleCron')).processed,0);
  assert.equal(state.publishes,1);
});

test('the queue filters account IDs and rejects invalid item IDs',async t=>{
  const {run,post,rows}=setup(t);
  const data=post();
  await run('schedule',data);
  rows.get(data.id).account_id='other';
  assert.equal((await run('schedules')).items.length,0);
  await assert.rejects(run('cancelSchedule',{id:data.id}),/already processing/);
  await assert.rejects(run('cancelSchedule',{id:'invalid'}),/Choose/);
});

test('Reels keep processing across worker runs until ready without repeating the container upload',async t=>{
  const {run,post,rows,state}=setup(t);
  const data={...post(),mediaType:'REELS',videoPath:'456/videos/test.mp4'};
  const {item}=await run('publishReelNow',data);
  assert.equal(item.media_type,'REELS');
  assert.equal((await run('scheduleCron')).processing,data.id);
  assert.equal(rows.get(data.id).status,'processing');
  assert.equal(rows.get(data.id).container_id,'container');
  state.waiting=true;
  assert.equal((await run('scheduleCron')).processing,data.id);
  assert.equal(state.publishes,0);
  state.waiting=false;
  assert.equal((await run('scheduleCron')).published,data.id);
  assert.equal(state.publishes,1);
  assert.equal((await run('scheduleCron')).processed,0);
});
