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
window.fetch=async()=>Response.json({configured:true,id:'555',username:'test',items:[]});
window.onerror=message=>parent.document.title=JSON.stringify({error:String(message)});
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
    parent.document.title=JSON.stringify({passed:panels.map(tab=>tab.dataset.panel)});
  }catch(error){parent.document.title=JSON.stringify({error:error.message})}
},300);
</script>`;

test('each Social Studio tab displays only its selected section on mobile and desktop',async()=>{
  const server=createServer((req,res)=>{
    const url=new URL(req.url,'http://localhost');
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
      try{
        const browser=spawn(process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',[
          '--headless','--disable-background-networking','--disable-gpu','--virtual-time-budget=3500',
          '--user-data-dir='+profile,'--window-size='+width+',950','--dump-dom',
          'http://127.0.0.1:'+server.address().port+'/email/social/make.html?width='+width
        ]);
        let html='';
        browser.stdout.on('data',chunk=>html+=chunk);
        browser.stderr.resume();
        const code=await new Promise((resolve,reject)=>{browser.on('error',reject);browser.on('close',resolve)});
        assert.equal(code,0);
        const title=html.match(/<title>(.*?)<\/title>/)?.[1];
        const result=JSON.parse(title);
        assert.ok(!result.error,'At '+width+'px: '+result.error);
        assert.deepEqual(result.passed,['create','video','scheduled','library','insights','ideas']);
      }finally{rmSync(profile,{recursive:true,force:true})}
    }
  }finally{await new Promise(resolve=>server.close(resolve))}
});
