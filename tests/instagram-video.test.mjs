import test from 'node:test';
import assert from 'node:assert/strict';
import {videoPublishing} from '../api/_instagram-video.js';
function setup(){
  const state={requests:[],status:'FINISHED',throwPublish:false};
  const account={id:'456',token:'private-token'};
  const path='456/videos/12345678-1234-1234-1234-123456789abc.mp4';
  const api=videoPublishing({
    checkBucket:async()=>true,
    storage:async()=>({url:'/object/upload/sign/bucket/file?token=temporary'}),
    sign:async()=> 'https://storage.example/video.mp4',
    probe:async()=>({size:3000,type:'video/mp4',header:Buffer.from('00000018667479706d703432','hex')}),
    api:async(token,path,params,method)=>{
      state.requests.push({path,params,method});
      if(path.endsWith('/media_publish')){if(state.throwPublish)throw Error('timeout');return {id:'999'}}
      if(path.endsWith('/media'))return {id:'container'};
      return {status_code:state.status};
    }
  });
  return {api,account,path,state};
}
test('video uploads and publication accept only confirmed private account paths',async()=>{
  const {api,account,path}=setup();
  const body={confirmed:true,accountId:'456',videoPath:path,caption:'Caption'};
  assert.equal(await api.validate(account,body),path);
  await assert.rejects(api.validate(account,{...body,confirmed:false}),/Review/);
  await assert.rejects(api.validate(account,{...body,videoPath:'other/videos/file.mp4'}),/Review/);
  await assert.rejects(api.upload(account,{size:50*1024*1024}),/under 40/);
  assert.match((await api.upload(account,{size:1000})).path,/^456\/videos\/.*\.mp4$/);
});
test('Reels wait for processing and publish only when Meta reports FINISHED',async()=>{
  const {api,account,path,state}=setup();
  const row={image_path:path,caption:'Test',container_id:'container'};
  assert.equal(await api.prepare(account,row),'container');
  assert.equal(state.requests[0].params.media_type,'REELS');
  state.status='IN_PROGRESS';
  assert.deepEqual(await api.finish(account,row),{waiting:true});
  assert.equal(state.requests.filter(r=>r.path.endsWith('/media_publish')).length,0);
  state.status='FINISHED';
  assert.deepEqual(await api.finish(account,row),{published:'999'});
  state.throwPublish=true;
  await assert.rejects(api.finish(account,row),/Publication unconfirmed/);
});
