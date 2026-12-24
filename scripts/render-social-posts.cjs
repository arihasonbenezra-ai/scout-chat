// Export the actual screenshot-based layouts, preserving the existing image URLs.
const {chromium}=require('playwright-core');
const {createServer}=require('node:http');
const {readFileSync,writeFileSync,mkdtempSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),bundle=mkdtempSync(path.join(tmpdir(),'ezzy-social-bundle-'));
const server=createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/admin'){res.setHeader('Content-Type','application/json');res.end('{"configured":false,"items":[]}');return}
  const file=url.pathname==='/email/social/make.html'?'api/_admin-pages/make.html':decodeURIComponent(url.pathname).slice(1);
  if(file.includes('..') || !/^(api\/_admin-pages\/make.html|email\/social\/[\w./-]+|js\/face.js)$/.test(file)){res.writeHead(404);res.end();return}
  const types={'.html':'text/html;charset=utf-8','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.png':'image/png','.woff2':'font/woff2'};
  res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');res.end(readFileSync(path.join(root,file)));
});
(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
    await page.goto('http://127.0.0.1:'+server.address().port+'/email/social/make.html');
    await page.evaluate(async()=>{await ProductVisuals.ready;await document.fonts.load('500 98px Geist');await document.fonts.load('600 42px Geist')});
    const slugs=await page.evaluate(()=>Object.keys(posts));
    for(const slug of slugs){
      for(const [height,format] of [[1350,'feed'],[1080,'square'],[1920,'story']]){
        const png=await page.evaluate(({slug,height})=>{
          const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=height;
          const error=drawPost(canvas,{...posts[slug],label:posts[slug].label || posts[slug].title});
          if(error)throw Error(slug+' '+height+': '+error);
          return canvas.toDataURL('image/png').split(',')[1];
        },{slug,height});
        const bytes=Buffer.from(png,'base64');
        writeFileSync(path.join(bundle,'ezzy-'+slug+'-'+format+'.png'),bytes);
        if(format==='feed')writeFileSync(path.join(root,'email/social/ig-'+slug+'.png'),bytes);
      }
    }
    const zip=path.join(bundle,'Ezzy-social-posts.zip');
    const result=spawnSync('zip',['-q','-j',zip,...slugs.flatMap(slug=>['feed','square','story'].map(format=>path.join(bundle,'ezzy-'+slug+'-'+format+'.png')))]);
    if(result.status!==0)throw Error('PNG bundle creation failed');
    writeFileSync(path.join(root,'email/social/Ezzy-social-posts.zip'),readFileSync(zip));
    console.log('Exported '+slugs.length+' templates in three formats ('+slugs.length*3+' PNGs).');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
})().catch(error=>{console.error(error);server.close();process.exitCode=1});
