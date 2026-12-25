// Run explicitly with node --test tests/social-studio.browser.mjs.
// CHROME_BIN may select another installed Chromium-compatible browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const root=resolve('.');
const page=readFileSync(join(root,'api/_admin-pages/make.html'),'utf8');
const setup=`<script>
window.queued=[];
window.fetch=async(url,options)=>{
  if(url==='/test-upload' && options.method==='PUT')return new Response('');
  const body=JSON.parse(options.body);window.lastRequest=body;
  if(body.op==='reelDraft'){
    if(body.source)return Response.json({lines:['If you ran','the project,','you can show','what changed.']});
    if(body.brief==='error')return Response.json({error:'Draft failed'},{status:502});
    return Response.json({scenes:['A different title','Check one duty','Ask Ezzy about coverage'].map(headline=>({
      headline,body:'Compare the work.',label:'Job fit',expression:'thinking',layout:'portrait',color:'blush',seconds:6,spoken:'Would you apply for this job?'
    })),caption:'Consider a scheduling role.'});
  }
  if(body.op==='videoUpload')return Response.json({url:'/test-upload',path:'test.mp4'});
  if(body.op==='schedule'){
    window.queued.push(body);
    if(window.failSchedule)return Response.json({error:'Timeout'},{status:500});
    return Response.json({item:body});
  }
  if(body.op==='schedules')return Response.json({items:window.queued.map(x=>({id:x.id,status:'scheduled',scheduled_at:x.scheduledAt,caption:x.caption}))});
  if(body.op==='creativeHooks' && window.holdPreview)await new Promise(resolve=>window.releasePreview=resolve);
  if(body.op==='creativeHooks')return Response.json({ideas:[1,2,3].map(n=>({
    headline:'What changed on shift '+n+'?',body:'Make the result clear.',caption:'Example '+n,
    ...(body.mode==='example'?{example:{question:'How did you know?',answer:'Our team saved '+n+' hours.',feedback:'Explain where the time went.'}}:{})
  }))});
  return Response.json(body.action==='redditDraft'?{drafts:[1,2,3].map(n=>({title:'What did you build? '+n,body:'An illustrative example.\\n\\nDisclosure: I’m part of the team behind Ezzy.'})),notes:'Check the community rules.'}:{configured:true,id:'555',username:'test',items:[]});
};
window.confirm=()=>true;
window.prompt=()=>'AI draft';
Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text},configurable:true});
window.finish=result=>navigator.sendBeacon('/result',JSON.stringify(result));
window.onerror=message=>window.finish({error:String(message)});
</script>`;
const checks=`<script>
setTimeout(async()=>{
  try{
    const panels=[...document.querySelectorAll('[data-panel]')];
    for(const tab of panels){
      tab.click();
      await new Promise(resolve=>setTimeout(resolve,10));
      const visible=panels.filter(button=>{
        const element=document.getElementById(button.dataset.panel);
        return getComputedStyle(element).display!=='none' && element.getBoundingClientRect().height>0;
      }).map(button=>button.dataset.panel);
      if(visible.length!==1 || visible[0]!==tab.dataset.panel)
        throw Error('Selected '+tab.dataset.panel+' but visible panels are '+visible.join(', '));
      if(tab.getAttribute('aria-pressed')!=='true') throw Error('Tab selection was not announced.');
    }
    const el=id=>document.getElementById(id);
    await ProductVisuals.ready;
    document.querySelector('[data-panel="create"]').click();
    function template(slug){
      el('post').value=slug;
      el('post').dispatchEvent(new Event('change'));
    }
    for(const [slug,post] of Object.entries(posts)){
      template(slug);
      if(el('screen').value!==post.screen || el('screenControls').hidden!==(slug!=='blank'))
        throw Error('Wrong template screenshot controls for '+slug);
    }
    template('interview');
    el('headline').value='My edited headline';
    el('caption').value='My edited caption';
    el('caption').dispatchEvent(new Event('input',{bubbles:true}));
    el('screen').value='strength';
    el('screen').dispatchEvent(new Event('change'));
    if(el('screen').value!=='interview')throw Error('A preset lost its paired screenshot');
    window.holdPreview=true;
    el('recreatePost').click();
    el('generateHooks').click();
    for(let i=0;i<100 && !window.releasePreview;i++)await new Promise(resolve=>setTimeout(resolve,10));
    document.querySelector('[data-mode="example"]').click();
    window.holdPreview=false;
    window.releasePreview();
    await new Promise(resolve=>setTimeout(resolve,40));
    if(document.querySelector('.hook-idea'))throw Error('Old previews appeared under a different mode');
    el('closeRecreate').click();
    await new Promise(resolve=>setTimeout(resolve,40));
    async function generate(mode){
      el('recreatePost').click();
      document.querySelector('[data-mode="'+mode+'"]').click();
      el('generateHooks').click();
      for(let i=0;i<100 && el('generateHooks').disabled;i++)await new Promise(resolve=>setTimeout(resolve,10));
      const previews=document.querySelectorAll('.hook-idea canvas');
      if(previews.length!==3 || window.lastRequest.mode!==mode || new Set([...previews].map(c=>c.toDataURL())).size!==3)
        throw Error(mode+' previews failed: '+el('recreateStatus').textContent);
      if(document.documentElement.scrollWidth>innerWidth || el('recreateDialog').scrollWidth>el('recreateDialog').clientWidth)
        throw Error('Recreation dialog overflow');
      if(el('headline').value!=='My edited headline' || el('caption').value!=='My edited caption')throw Error('Original changed before selection');
      const chosen=previews[1].toDataURL();
      document.querySelectorAll('.hook-idea button')[1].click();
      if(el('out').src!==chosen || el('caption').value!=='Example 2')throw Error('Selected preview and output differ');
      await new Promise(resolve=>setTimeout(resolve,30));
    }
    for(const mode of ['copy','variation','example']){
      await generate(mode);
      const changed=mode==='variation';
      if((el('layout').value!=='closeup')!==changed || (el('color').value!=='blush')!==changed)throw Error('Wrong styling for '+mode);
      if(mode==='example'){
        if(el('exampleEditor').hidden || !el('out').alt.includes('saved 2 hours') || el('out').alt.includes('six hires'))
          throw Error('Example contains the wrong conversation');
        el('exampleAnswer').value='We saved time.';
        el('savePost').click();
        template('resume');
        document.querySelector('[data-panel="library"]').click();
        document.querySelector('#localDrafts button').click();
        if(el('exampleAnswer').value!=='We saved time.' || !el('out').alt.includes('We saved time.'))throw Error('Lost example draft');
      }
      el('restorePost').click();
      if(el('headline').value!=='My edited headline' || el('caption').value!=='My edited caption' || !el('exampleEditor').hidden)
        throw Error('Lost original draft');
    }
    const storageKey='ezzy_social_drafts_v1';
    const legacy={id:'legacy',name:'Old custom post',format:'1080',template:'interview',caption:'Keep this caption',
      values:{...posts.interview,screen:'strength',headline:'Custom headline'}};
    localStorage.setItem(storageKey,JSON.stringify([legacy]));
    document.querySelector('[data-panel="library"]').click();
    document.querySelector('#localDrafts button').click();
    if(el('post').value!=='blank' || el('screenControls').hidden || el('screen').value!=='strength' ||
        el('headline').value!=='Custom headline' || el('caption').value!=='Keep this caption')
      throw Error('Legacy draft lost its custom screenshot or copy');
    template('interview');
    if(el('screen').value!=='interview') throw Error('Custom draft changed a preset');
    document.querySelector('[data-panel="reddit"]').click();
    el('redditBrief').value='Show a practical resume example.';el('redditRules').value='No promotional links.';
    el('redditCommunity').value='r/example';el('redditGenerate').click();
    for(let i=0;i<100 && document.querySelectorAll('.reddit-option').length!==3;i++)await new Promise(resolve=>setTimeout(resolve,10));
    if(document.querySelectorAll('.reddit-option').length!==3)throw Error('Reddit options did not render');
    if(window.lastRequest.action!=='redditDraft' || window.lastRequest.rules!=='No promotional links.')throw Error('Reddit context missing');
    document.querySelector('.reddit-option button').click();
    if(el('redditTitle').value!=='What did you build? 1')throw Error('Reddit option did not apply');
    el('redditTitle').value='An edited title';el('redditSave').click();
    const savedId=el('redditSaved').value;
    if(!savedId)throw Error('Reddit draft not saved');
    el('redditNew').click();el('redditSaved').value=savedId;el('redditSaved').dispatchEvent(new Event('change'));
    if(el('redditTitle').value!=='An edited title' || el('redditCommunity').value!=='r/example')throw Error('Reddit draft not restored');
    el('redditCopyAll').click();await new Promise(resolve=>setTimeout(resolve,10));
    if(!window.copied?.startsWith('An edited title') || !window.copied.includes('Disclosure:'))throw Error('Reddit copy missing content');
    navigator.clipboard.writeText=async()=>{throw Error('Clipboard blocked')};
    el('redditCopyAll').click();await new Promise(resolve=>setTimeout(resolve,10));
    if(el('redditCopyFallback').hidden || !el('redditClipboardText').value.startsWith('An edited title'))throw Error('Full post clipboard fallback lost the title');
    el('redditDelete').click();
    if(el('redditSaved').options.length!==1 || el('redditBody').value==='')throw Error('Reddit delete lost editor copy');
    if(el('launchDay').options.length!==21)throw Error('Incomplete launch menu');
    await document.fonts.ready;
    for(const [index,item] of launchPlan.entries.entries()){
      el('launchDay').value=String(index);
      await el('launchDay').onchange();
      if(!el('launchHint').textContent.includes(item.name))throw Error('Missing template '+index);
      if(item.scenes){
        const v=window.EzzyVideo;
        if(el('video').hidden || el('videoTemplate').value!==item.id || el('videoCaption').value!==item.caption)
          throw Error('Wrong Reel '+index);
        const timing=v.timeline(item.scenes);
        for(const cue of timing.cues)v.drawVideoFrame(document.createElement('canvas'),item.scenes,timing,cue,true);
      }else{
        if(el('create').hidden || el('post').value!==item.id || el('headline').value!==item.headline ||
          el('format').value!==(item.example?'1350':'1920') || el('error').textContent)
          throw Error('Wrong post '+index+' '+el('error').textContent);
        if(item.example && !el('out').alt.includes(item.example.answer))throw Error('Wrong conversation');
        if(item.options && !item.options.every(o=>el('launchHint').textContent.includes(o)))throw Error('Missing poll choices');
      }
    }
    template('resume');
    el('writeExample').click();
    if(el('exampleEditor').hidden || el('download').hasAttribute('href'))throw Error('Incomplete custom conversation');
    el('exampleQuestion').value='What changed?';
    el('exampleAnswer').value='We simplified setup.';
    el('exampleFeedback').value='Explain the change.';
    render();
    if(!el('out').alt.includes('simplified setup') || !el('download').hasAttribute('href'))throw Error('Cannot replace role');
    const waitFor=async(fn,name)=>{
      for(let i=0;i<150;i++){
        if(fn())return;
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      throw Error(name+' '+el('igNotice').textContent+' '+el('planError').textContent);
    };
    const rows=()=>[...document.querySelectorAll('#weekDays .planRow')];
    const tab=name=>document.querySelector('[data-panel="'+name+'"]').click();
    const click=(row,text)=>[...row.querySelectorAll('button')].find(b=>b.textContent===text).click();
    el('swapScreen').click();
    if(el('screenControls').hidden || el('headline').value || el('caption').value)throw Error('Stale screenshot copy');
    el('screen').value='fit';el('screen').dispatchEvent(new Event('change'));
    el('headline').value='Any role';el('format').value='1350';
    el('createTemplateSave').click();el('planName').value='My own template';el('planSubmit').click();
    await waitFor(()=>document.querySelector('#myTemplates .planRow'),'Template not saved');
    await el('nextWeek').onclick();
    if(document.querySelectorAll('.planDay').length!==7 || rows().length)throw Error('Expected blank 7 day week');
    document.querySelectorAll('.planDay')[6].querySelector('button').click();
    if(el('planSource').selectedOptions[0].textContent!=='My own template')throw Error('Missing custom starter');
    el('planSubmit').click();
    await waitFor(()=>!el('createContext').hidden,'Add & edit');
    if(el('screen').value!=='fit' || el('headline').value!=='Any role')throw Error('Lost template edits');
    el('headline').value='Sunday post';await el('createUpdate').onclick();
    await waitFor(()=>rows()[0]?.textContent.includes('Sunday post'),'Save changes');
    click(document.querySelector('#myTemplates .planRow'),'Edit');
    await waitFor(()=>!el('createContext').hidden,'Edit template');
    if(el('headline').value!=='Any role')throw Error('Editing post modified template');
    el('headline').value='Changed starter';await el('createUpdate').onclick();
    await waitFor(()=>rows()[0]?.textContent.includes('Sunday post'),'Editing template modified post');
    el('copyWeek').click();el('planSubmit').click();
    await waitFor(()=>!el('planDialog').open && rows()[0]?.textContent.includes('Sunday post'),'Copy');
    await el('reviewWeek').onclick();
    if(!el('confirmWeek').disabled || window.queued.length)throw Error('Scheduled without review');
    document.querySelector('#reviewList input').click();await el('confirmWeek').onclick();
    if(window.queued.length!==1 || !window.queued[0].image || !el('reviewWeek').disabled)throw Error('Schedule once');
    await el('prevWeek').onclick();
    if(el('reviewWeek').disabled)throw Error('Scheduling a copy affected original');
    window.failSchedule=true;
    await el('reviewWeek').onclick();document.querySelector('#reviewList input').click();await el('confirmWeek').onclick();
    if(!el('reviewWeek').disabled || window.queued.length!==2)throw Error('Unexpected retry');
    await el('nextWeek').onclick();await el('nextWeek').onclick();await el('importWeek').onclick();
    if(rows().length!==5 || document.querySelectorAll('#weekDays a').length!==2)throw Error('Import week');
    const renderVideo=window.EzzyVideo.renderPlanned;
    window.EzzyVideo.renderPlanned=async()=>new Blob(['test'],{type:'video/mp4'});
    await el('reviewWeek').onclick();
    if(document.querySelectorAll('#reviewList input').length!==3 || document.querySelectorAll('#reviewList video').length!==2)throw Error('Wrong weekly review');
    el('closeWeek').click();window.EzzyVideo.renderPlanned=renderVideo;
    click(rows()[0],'Edit');
    await waitFor(()=>!el('videoContext').hidden,'Open planned Reel');
    const prior=el('videoCaption').value;
    el('reelBrief').value='error';await el('draftReel').onclick();
    if(el('videoCaption').value!==prior || !el('reelProposal').hidden)throw Error('Error changed draft');
    el('reelBrief').value='Show a shift lead applying for a coordinator role';
    await el('draftReel').onclick();
    if(el('videoCaption').value!==prior || document.querySelectorAll('#reelFrames canvas').length!==3)throw Error('Missing three scene preview');
    el('discardReel').click();
    if(!el('reelProposal').hidden || el('videoCaption').value!==prior)throw Error('Discard changed draft');
    await el('draftReel').onclick();el('applyReel').click();
    if(el('videoCaption').value!=='Consider a scheduling role.' || document.querySelectorAll('#videoScenes details[open]').length!==3 ||
       el('videoDateLabel').hidden || el('videoContext').hidden)throw Error('Draft lost planning context');
    el('videoAdd').click();
    const beforeScript=window.EzzyVideo.snapshotReel();
    el('editScript').click();
    await el('smoothScript').onclick();
    if(!el('fullScript').value.includes('project, | you') || JSON.stringify(window.EzzyVideo.snapshotReel())!==JSON.stringify(beforeScript))
      throw Error('Rewrite preview changed the current Reel');
    el('useScript').click();
    const afterScript=window.EzzyVideo.snapshotReel();
    if(afterScript.scenes.map(s=>s.spoken).join(' ')!=='If you ran the project, you can show what changed.')throw Error('Voiceover did not apply');
    afterScript.scenes.forEach((s,i)=>s.spoken=beforeScript.scenes[i].spoken);
    if(JSON.stringify(afterScript)!==JSON.stringify(beforeScript))throw Error('Script changed other Reel content');
    el('videoDate').value=el('videoDate').value.slice(0,11)+'14:35';
    const firstHeadline=el('videoScenes').querySelector('textarea');
    firstHeadline.value='Edited first scene';firstHeadline.dispatchEvent(new Event('input'));
    el('videoCaption').value='Changed Reel caption';
    await el('videoUpdate').onclick();
    await waitFor(()=>!el('planner').hidden && rows().length===5,'Save Reel');
    click(rows()[0],'Edit');
    await waitFor(()=>!el('videoContext').hidden && el('videoCaption').value==='Changed Reel caption','Read Reel');
    if(!el('videoDate').value.endsWith('14:35') || el('videoScenes').querySelector('textarea').value!=='Edited first scene')
      throw Error('Planned changes not persisted');
    tab('planner');
    await waitFor(()=>rows().length===5,'Week reload');
    if(document.documentElement.scrollWidth>innerWidth)throw Error('Planner overflow');
    click(rows()[0],'Remove');
    await waitFor(()=>rows().length===4,'Remove to recovery');
    await el('openTrash').onclick();
    const removed=document.querySelector('#trashList .entry');
    if(!removed?.textContent.includes('Edited first scene'))throw Error('Missing deleted draft');
    click(removed,'Restore');
    await waitFor(()=>rows().length===5 && rows()[0].textContent.includes('Edited first scene'),'Restore to original Monday');
    if(window.queued.length!==2)throw Error('Restore affected publishing');
    window.failSchedule=false;
    window.EzzyVideo.renderPlanned=async()=>new Blob(['test'],{type:'video/mp4'});
    await el('reviewWeek').onclick();
    for(const box of document.querySelectorAll('#reviewList input'))box.click();
    await el('confirmWeek').onclick();
    const batch=window.queued.slice(2);
    if(batch.length!==3 || batch[0].caption!=='Changed Reel caption' || batch[0].mediaType!=='REELS' ||
       !batch[1].image || batch[2].mediaType!=='REELS' || !el('reviewWeek').disabled ||
       new Set(batch.map(item=>item.id)).size!==3)throw Error('Batch scheduling mismatch');
    window.EzzyVideo.renderPlanned=renderVideo;
    await el('nextWeek').onclick();
    el('createSaved').selectedIndex=1;
    await el('createSaved').onchange();
    if(el('headline').value!=='Changed starter' || !el('createContext').hidden)throw Error('Reuse saved template');
    el('createPlan').click();el('planSubmit').click();
    await waitFor(()=>rows()[0]?.textContent.includes('Changed starter'),'Ad hoc post');
    window.finish({passed:panels.map(tab=>tab.dataset.panel)});
  }catch(error){window.finish({error:error.message})}
},300);
</script>`;

test('Social Studio planning, weekly scheduling, templates, AI previews, drafts and Reddit on mobile and desktop',async()=>{
  // Wait for real image decoding and IndexedDB instead of advancing Chrome's virtual clock.
  let finish;
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(url.pathname==='/result' && req.method==='POST'){
      let result='';
      req.on('data',chunk=>result+=chunk);
      req.on('end',()=>{res.end();finish(result)});
      return;
    }
    if(url.pathname==='/email/social/make.html'){
      const html=page.replace('<head>','<head>'+setup).replace('</body>',checks+'</body>');
      res.setHeader('Content-Type','text/html;charset=utf-8');
      res.end('<title>Waiting</title><iframe style="width:'+Number(url.searchParams.get('width'))+'px;height:850px" srcdoc="'+
        html.replaceAll('&','&amp;').replaceAll('"','&quot;')+'"></iframe>');
      return;
    }
    const path=decodeURIComponent(url.pathname).slice(1);
    if(!/^(email\/social\/[\w./-]+|js\/face.js)$/.test(path) || path.includes('..')){
      res.writeHead(404);res.end();return;
    }
    res.setHeader('Content-Type',path.endsWith('.png')?'image/png':path.endsWith('.css')?'text/css':/\.m?js$/.test(path)?'application/javascript':'font/woff2');
    res.end(readFileSync(join(root,path)));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try{
    for(const width of [390,1200]){
      const profile=mkdtempSync(join(tmpdir(),'ezzy-tabs-'));
      const completed=new Promise(resolve=>{finish=resolve});
      const browser=spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
          '--headless','--disable-background-networking','--disable-gpu',
          '--user-data-dir='+profile,'--window-size='+width+',950',
          'http://127.0.0.1:'+server.address().port+'/email/social/make.html?width='+width
      ],{stdio:'ignore'});
      const closed=new Promise(resolve=>browser.once('close',resolve));
      let timeout;
      try{
        const result=JSON.parse(await Promise.race([completed,new Promise((_,reject)=>{
          browser.on('error',reject);
          timeout=setTimeout(()=>reject(Error('Timed out waiting for Social Studio at '+width)),20000);
        })]));
        assert.ok(!result.error,'At '+width+'px: '+result.error);
        assert.deepEqual(result.passed,['create','video','planner','reddit','scheduled','library','insights','ideas']);
      }finally{
        clearTimeout(timeout);
        browser.kill();
        await closed;
        rmSync(profile,{recursive:true,force:true});
      }
    }
  }finally{await new Promise(resolve=>server.close(resolve))}
});
