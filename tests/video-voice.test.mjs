import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneTiming} from '../api/_video-voice.js';
import videoVoice from '../api/_video-voice.js';
import {cleanScenes,videoTemplates} from '../email/social/video-templates.js';

test('video template copy fits the editable limits and uses the current URL',()=>{
  for(const template of videoTemplates){
    assert.equal(cleanScenes(template.scenes).length,template.scenes.length);
    assert.ok(template.scenes.at(-1).body.includes('meetezzy.com') || template.id==='blank');
    assert.ok(template.scenes.map(s=>s.spoken).join('\n\n').length<=1200);
  }
  assert.throws(()=>cleanScenes([{headline:'Missing fields'}]));
});
test('voiceover scene boundaries match returned character timings',()=>{
  const lines=['Hello Ezzy.','Try a question.'],text=lines.join('\n\n');
  const alignment={characters:[...text],character_start_times_seconds:[...text].map((_,i)=>i*.1),
    character_end_times_seconds:[...text].map((_,i)=>(i+1)*.1)};
  const timing=sceneTiming(lines,alignment);
  assert.equal(timing.cues[0],0);
  assert.equal(timing.cues[1],1.3);
  assert.ok(timing.duration>2.5);
  assert.throws(()=>sceneTiming(['Wrong copy'],alignment),/did not match/);
});
test('voice configuration keeps credentials server-side and validates speech input before generation',async t=>{
  const original={...process.env};t.after(()=>process.env=original);
  const send=async body=>{
    const res={status(code){this.code=code;return this},json(data){this.data=data}};
    await videoVoice(body,res);return res;
  };
  delete process.env.ELEVENLABS_API_KEY;
  assert.deepEqual((await send({op:'videoVoices'})).data,{configured:false,voices:[]});
  process.env.ELEVENLABS_API_KEY='private-key';
  t.mock.method(globalThis,'fetch',async()=>Response.json({voices:[{voice_id:'abc123456789',name:'Test',private:'do not return'}]}));
  const result=await send({op:'videoVoices'});
  assert.deepEqual(result.data.voices,[{id:'abc123456789',name:'Test'}]);
  assert.equal(JSON.stringify(result).includes('private-key'),false);
  assert.equal((await send({op:'videoVoiceover',lines:['short'],voiceId:'abc123456789'})).code,400);
  assert.equal((await send({op:'videoVoiceover',lines:['one','two'],voiceId:'../escape'})).code,400);
  assert.equal(fetch.mock.callCount(),1);
});

test('English Eliza narration explicitly fixes the language and stable delivery settings',async t=>{
  const original={...process.env};t.after(()=>process.env=original);
  process.env.ELEVENLABS_API_KEY='private-key';
  const lines=['Hello Ezzy.','Try a question.'],text=lines.join('\n\n');
  let request;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    request={url,body:JSON.parse(options.body)};
    return Response.json({audio_base64:'dGVzdA==',alignment:{
      characters:[...text],
      character_start_times_seconds:[...text].map((_,i)=>i*.1),
      character_end_times_seconds:[...text].map((_,i)=>(i+1)*.1)
    }});
  });
  const res={status(code){this.code=code;return this},json(data){this.data=data}};
  await videoVoice({op:'videoVoiceover',lines,voiceId:'ut2XM2wJyIZLTtW6lFzZ'},res);
  assert.equal(res.code,200);
  assert.match(request.url,/ut2XM2wJyIZLTtW6lFzZ/);
  assert.equal(request.body.language_code,'en');
  assert.equal(request.body.voice_settings.stability,1);
  assert.equal(request.body.model_id,'eleven_v3');
  assert.equal(res.data.settingsVersion,'english-stable-v1');
});
