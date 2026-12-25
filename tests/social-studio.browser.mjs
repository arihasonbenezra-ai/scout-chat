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
window.fetch=async(url,options)=>{
  const body=JSON.parse(options.body);window.lastRequest=body;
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
    window.finish({passed:panels.map(tab=>tab.dataset.panel)});
  }catch(error){window.finish({error:error.message})}
},300);
</script>`;

test('Social Studio tabs, AI post previews, draft recovery and Reddit on mobile and desktop',async()=>{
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
        assert.deepEqual(result.passed,['create','video','reddit','scheduled','library','insights','ideas']);
      }finally{
        clearTimeout(timeout);
        browser.kill();
        await closed;
        rmSync(profile,{recursive:true,force:true});
      }
    }
  }finally{await new Promise(resolve=>server.close(resolve))}
});
