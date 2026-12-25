// Explicit browser test. Generates silent test video and muxes only an existing local voice recording.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdtempSync,existsSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {spawn,spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const root=resolve('.');
test('Video Studio renders real H.264 MP4s, preserves uploaded speech, and saves editable drafts', {timeout:120000},async()=>{
  const page=readFileSync(join(root,'api/_admin-pages/make.html'),'utf8');
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/email/social/make.html'){
      const setup=`<script>window.fetch=async(url,options)=>{
      const body=JSON.parse(options.body);window.lastAdminRequest=body;
      return Response.json(body.op==="creativeHooks"?{ideas:[
        {headline:"What did you build?",body:"Show the useful detail.",caption:"Try one concrete example.",layout:"closeup"},
        {headline:"Name what you owned.",body:"Look at the work behind the bullet.",caption:"Bring a resume bullet.",layout:"mobile"},
        {headline:"What changed?",body:"Give the result some context.",caption:"Practice a follow-up.",layout:"desktop"}
      ]}:{configured:true,id:"555",username:"test",items:[]});
    };window.confirm=()=>true;window.prompt=()=>"Browser video draft";</script>`;
      const html=page.replace('<head>','<head>'+setup);
      res.setHeader('Content-Type','text/html;charset=utf-8');
      res.end('<title>Video test</title><iframe style="border:0;width:1200px;height:950px" srcdoc="'+html.replaceAll('&','&amp;').replaceAll('"','&quot;')+'"></iframe>');
      return;
    }
    const path=decodeURIComponent(url.pathname).slice(1);
    if(!/^(email\/social\/[\w./-]+|js\/face.js)$/.test(path) || path.includes('..')){
      res.writeHead(404);res.end();return;
    }
    res.setHeader('Content-Type',path.endsWith('.png')?'image/png':path.endsWith('.css')?'text/css':/\.m?js$/.test(path)?'application/javascript':path.endsWith('.mp3')?'audio/mpeg':'font/woff2');
    res.end(readFileSync(join(root,path)));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const profile=mkdtempSync(join(tmpdir(),'ezzy-video-browser-'));
  const browser=spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
    '--headless','--disable-background-networking','--disable-gpu','--remote-debugging-port=0',
    '--autoplay-policy=no-user-gesture-required','--user-data-dir='+profile,'--window-size=1300,1100','about:blank'
  ],{stdio:'ignore'});
  let socket;
  try{
    let ready=false;
    for(let i=0;i<100;i++){
      if(existsSync(join(profile,'DevToolsActivePort'))){ready=true;break}
      await pause(50);
    }
    assert.ok(ready,'Chrome debugging endpoint did not start');
    const port=readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0];
    const targets=await (await fetch('http://127.0.0.1:'+port+'/json')).json();
    socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
    await new Promise(resolve=>socket.onopen=resolve);
    let counter=0;const pending=new Map();
    socket.onmessage=event=>{
      const item=JSON.parse(event.data);
      if(item.id){pending.get(item.id)?.(item);pending.delete(item.id)}
    };
    function send(method,params={}){
      return new Promise(resolve=>{const id=++counter;pending.set(id,resolve);socket.send(JSON.stringify({id,method,params}))});
    }
    async function evaluate(expression){
      const response=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,timeout:90000});
      if(response.result?.exceptionDetails)throw Error(response.result.exceptionDetails.exception?.description || 'Browser script failed');
      if(response.error)throw Error(response.error.message);
      return response.result?.result?.value;
    }
    await send('Page.enable');
    await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/email/social/make.html'});
    let loaded=false;
    for(let i=0;i<100;i++){
      if(await evaluate('!!document.querySelector("iframe")?.contentWindow.EzzyVideo')){loaded=true;break}
      await pause(50);
    }
    assert.ok(loaded,'Video editor module did not initialize');
    const result=await evaluate(`(async()=>{
      const w=document.querySelector('iframe').contentWindow,d=w.document,v=w.EzzyVideo;
      await d.fonts.ready;await w.ProductVisuals.ready;
      d.querySelector('[data-panel="video"]').click();
      if(d.getElementById('videoVoice').value!=='tnSpp4vdxKPjI9w0GnoV')throw Error('Hope is not the default voice');
      for(const template of v.videoTemplates){
        const timing=v.timeline(template.scenes,null);
        template.scenes.forEach((scene,index)=>v.drawVideoFrame(d.getElementById('videoCanvas'),template.scenes,timing,timing.cues[index]+.4));
      }


      d.querySelector('[data-panel="create"]').click();
      d.getElementById('recreatePost').click();
      d.getElementById('generateHooks').click();
      for(let i=0;i<100 && d.querySelectorAll('.hook-idea').length!==3;i++)await new Promise(resolve=>setTimeout(resolve,10));
      if(d.querySelectorAll('.hook-idea').length!==3)throw Error('Hook choices did not render');
      if(!w.lastAdminRequest.image?.startsWith('data:image/jpeg;base64,'))throw Error('The selected screenshot was not sent with the hook request');
      d.querySelector('.hook-idea button').click();
      if(d.getElementById('headline').value!=='What did you build?' || d.getElementById('caption').value!=='Try one concrete example.')
        throw Error('Selected hook was not applied to the post');
      d.querySelector('[data-panel="video"]').click();
      const imagePosts=w.eval('posts');
      for(const [slug,post] of Object.entries(imagePosts)){
        for(const height of [1080,1350,1920]){
          const canvas=d.createElement('canvas');canvas.width=1080;canvas.height=height;
          const error=w.drawPost(canvas,{...post,label:post.label || post.title});
          if(error)throw Error(slug+' failed at '+height+': '+error);
        }
      }
      const customBytes=await (await fetch('/email/social/screens/interview-detail.png')).arrayBuffer();
      const custom=await w.ProductVisuals.upload(new w.File([customBytes],'my-screen.png',{type:'image/png'}));
      if(w.ProductVisuals.metadata(custom).illustrative)throw Error('Uploaded screenshot marked as a marketing example');
      const proof=d.createElement('canvas');proof.width=1080;proof.height=1350;
      const error=w.drawPost(proof,{layout:'closeup',screen:custom,color:'paper',headline:'A screenshot I chose',body:'',label:''});
      if(error)throw Error('Uploaded screenshot did not render: '+error);
      const scenes=structuredClone(v.videoTemplates[3].scenes);
      const canvas=d.getElementById('videoCanvas'),timing={cues:[0,2],duration:4};
      scenes.forEach(scene=>scene.seconds=2);
      const silent=await v.renderPlanned({scenes},{progress:()=>{}});
      const context=new w.AudioContext();
      const bytes=await (await fetch('/email/social/src/mock-voice.mp3')).arrayBuffer();
      const original=await context.decodeAudioData(bytes.slice(0));
      const sample=context.createBuffer(1,44100*4,44100);
      sample.copyToChannel(original.getChannelData(0).subarray(0,44100*4),0);
      const narrated=await v.renderMp4(canvas,scenes,timing,sample);
      await context.close();
      const transfer=new w.DataTransfer();
      transfer.items.add(new w.File([bytes],'existing-narration.mp3',{type:'audio/mpeg'}));
      d.getElementById('videoAudio').files=transfer.files;
      d.getElementById('videoAudio').dispatchEvent(new Event('change'));
      for(let i=0;i<100 && !d.getElementById('voiceStatus').textContent.includes('Uploaded');i++)
        await new Promise(resolve=>setTimeout(resolve,10));
      if(d.getElementById('videoNarration').hidden)throw Error('Existing narration did not load');
      d.getElementById('videoSave').click();
      await new Promise(resolve=>setTimeout(resolve,200));
      if(!d.getElementById('videoMessage').textContent.includes('saved'))throw Error('Draft save failed');
      const selected=d.getElementById('videoTemplate').value;
      if(!selected.startsWith('draft:'))throw Error('Saved video draft not selected');
      d.getElementById('videoTemplate').value='blank';
      d.getElementById('videoTemplate').dispatchEvent(new Event('change'));
      d.getElementById('videoTemplate').value=selected;
      d.getElementById('videoTemplate').dispatchEvent(new Event('change'));
      await new Promise(resolve=>setTimeout(resolve,100));
      if(d.getElementById('videoNarration').hidden || !d.getElementById('videoNarration').src.startsWith('blob:'))
        throw Error('Saved narration was not restored');

      const narration=d.getElementById('videoNarration'),result=d.getElementById('videoResult'),final=d.getElementById('finalVideo');
      narration.muted=result.muted=final.muted=true;
      result.src=w.URL.createObjectURL(narrated);result.hidden=false;
      await narration.play();
      await result.play();
      await new Promise(resolve=>setTimeout(resolve,50));
      if(!narration.paused)throw Error('Narration overlaps the exported video');
      d.getElementById('videoPlay').click();
      await new Promise(resolve=>setTimeout(resolve,50));
      if(!result.paused || narration.paused)throw Error('Preview overlaps the exported video');
      d.getElementById('videoScenes').querySelector('textarea').dispatchEvent(new Event('input'));
      await new Promise(resolve=>setTimeout(resolve,30));
      if(!narration.paused || !result.paused)throw Error('Hidden media keeps playing after an edit');
      result.src=w.URL.createObjectURL(narrated);result.hidden=false;await result.play();
      d.querySelector('[data-panel="library"]').click();
      await new Promise(resolve=>setTimeout(resolve,30));
      if(!result.paused)throw Error('Video keeps playing after leaving the Video tab');
      final.src=w.URL.createObjectURL(narrated);final.hidden=false;
      d.getElementById('confirmPost').showModal();
      await final.play();
      d.getElementById('confirmPost').close();
      await new Promise(resolve=>setTimeout(resolve,30));
      if(!final.paused)throw Error('Dialog video keeps playing after closing');
      const data=async blob=>{
        const bytes=new Uint8Array(await blob.arrayBuffer());let text='';
        for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
        return btoa(text);
      };
      return {silent:await data(silent),narrated:await data(narrated),scenes:d.getElementById('videoScenes').children.length};
    })()`);
    assert.ok(result.scenes>=2);
    for(const name of ['silent','narrated']){
      const path=join(tmpdir(),'ezzy-video-test-'+name+'.mp4');
      writeFileSync(path,Buffer.from(result[name],'base64'));
      const probe=spawnSync('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,width,height','-of','json',path],{encoding:'utf8'});
      assert.equal(probe.status,0);
      const {streams}=JSON.parse(probe.stdout);
      assert.ok(streams.some(s=>s.codec_name==='h264' && s.width===1080 && s.height===1920));
      assert.equal(streams.some(s=>s.codec_name==='aac'),name==='narrated');
      console.log(name+' MP4 verified');
    }
    const expectedWeek=await evaluate(`(async()=>{
      const w=document.querySelector('iframe').contentWindow,d=w.document;
      d.querySelector('[data-panel="planner"]').click();
      await d.getElementById('nextWeek').onclick();
      const week=d.getElementById('weekDate').value;
      const spoken=d.querySelectorAll('#videoScenes textarea')[2];
      spoken.value='New script after the recording';spoken.dispatchEvent(new Event('input'));
      for(let i=0;i<100&&!d.getElementById('recoveryStatus').textContent.includes('saved');i++)await new Promise(r=>setTimeout(r,20));
      if(!d.getElementById('recoveryStatus').textContent.includes('saved'))throw Error('Recovery write failed');
      return week;
    })()`);
    await send('Page.reload',{ignoreCache:true});
    await pause(350);
    for(let i=0;i<100;i++){
      if(await evaluate('!!document.querySelector("iframe")?.contentWindow.EzzyVideo'))break;
      await pause(50);
    }
    const recovery=await evaluate(`(async()=>{
      const w=document.querySelector('iframe').contentWindow,d=w.document;
      d.querySelector('[data-panel="planner"]').click();
      await d.getElementById('recoverPlanner').onclick();
      const take=[...d.querySelectorAll('#recoverList section')].find(row=>row.textContent.includes('Includes narration'));
      if(!take)throw Error('Narration backup missing after refresh');
      await take.querySelector('button').onclick();
      const record=w.EzzyVideo.snapshotReel();
      const original=await (await fetch('/email/social/src/mock-voice.mp3')).arrayBuffer();
      const audio=new Uint8Array(record.voice.bytes),source=new Uint8Array(original);
      if(audio.length!==source.length || !audio.every((b,i)=>source[i]===b))throw Error('Restored audio changed');
      if(!d.getElementById('videoContext').hidden)throw Error('Recovery must open a separate copy');
      return d.getElementById('weekDate').value;
    })()`);
    assert.equal(recovery,expectedWeek);
    const screenshot=await send('Page.captureScreenshot',{format:'png'});
    writeFileSync(join(tmpdir(),'ezzy-video-editor.png'),Buffer.from(screenshot.result.data,'base64'));
  }finally{
    socket?.close();browser.kill();
    await new Promise(resolve=>{if(browser.exitCode!==null)resolve();else browser.once('close',resolve)});
    await new Promise(resolve=>server.close(resolve));
    rmSync(profile,{recursive:true,force:true});
  }
});
