// Run with playwright-core. Even with --live, all admin requests are simulated
// in this process. Never use real credentials or change customer access.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const live=process.argv.includes('--live');
const base=live?'https://app.meetezzy.com':'https://admin.test';
const config=JSON.parse(fs.readFileSync('vercel.json','utf8'));
const routes=new Set(config.rewrites.map(r=>r.source));
const password=crypto.randomUUID(),salt=crypto.randomBytes(16);
process.env.ADMIN_EMAIL='demo@example.test';
process.env.ADMIN_PASSWORD_HASH=salt.toString('hex')+':'+crypto.scryptSync(password,salt,32).toString('hex');
process.env.ADMIN_SESSION_SECRET=crypto.randomBytes(32).toString('hex');
let grants=0;
globalThis.fetch=async(url,init)=>{
 const path=new URL(url).pathname;
 if(path.endsWith('increment_anon_usage'))return Response.json(1);
 if(path.endsWith('/admin/users'))return Response.json({users:[{id:'test'}]});
 if(path.endsWith('/subscriptions')){
  if(init.method==='POST'){
   const [row]=JSON.parse(init.body);
   assert.equal(row.plan,'career');
   assert(Math.abs(Date.parse(row.current_period_end)-Date.now()-7*86400000)<5000);
   grants++;
  }
  return Response.json([]);
 }
 throw Error('Unmocked API');
};
(async()=>{
 const {default:admin}=await import('../api/admin.js');
 const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
 try{
 const context=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 const errors=[];
 context.on('page',page=>page.on('pageerror',e=>{console.error(e);errors.push(e.message)}));
 await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{
   write:async ([item])=>{window.copied=await (await item.getType('text/html')).text()},
   writeText:async value=>{window.copied=value}
 }}));
 await context.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url()),path=u.pathname;
  if(u.origin!==base)return r.abort();
  if(path==='/api/admin'){
   const res={code:200,setHeader(){},status(n){this.code=n;return this},json(data){this.body=data}};
   await admin({method:req.method(),headers:req.headers(),body:req.postDataJSON()},res);
   return r.fulfill({status:res.code,json:res.body});
  }
  if(req.method()!=='GET')return r.abort();
  if(live)return r.continue();
  if(routes.has(path))return r.fulfill({path:'admin.html'});
  if(path==='/favicon.svg'||/^\/(js|email)\/[\w.\/-]+$/.test(path))return r.fulfill({path:'.'+path});
  return r.abort();
 });
 const p=await context.newPage();
 p.setDefaultTimeout(5500);
 const frame=p.frameLocator('#tool');
 const login=async()=>{
   await p.fill('#loginEmail',process.env.ADMIN_EMAIL);
   await p.fill('#loginPassword',password);
   await p.click('#loginBtn');
 };
 const check=async name=>{
   await p.evaluate(()=>document.fonts.ready);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
   if(await p.isVisible('#tool'))assert(await frame.locator('body').evaluate(el=>el.scrollWidth<=innerWidth),name+' tool');
   if(process.env.SHOTS)await p.screenshot({path:process.env.SHOTS+'/admin-'+name+'.png'});
 };
 await p.goto(base+'/email/social/make.html?post=career-brain');
 await p.waitForSelector('#gate');
 assert.equal(await p.getAttribute('#tool','srcdoc'),null);
 await check('login');
 await login();
 await frame.locator('#download[href]').waitFor();
 assert.equal(await frame.locator('#post').inputValue(),'career-brain');
 await frame.locator('#format').selectOption('1920');
 await frame.locator('#download[download$="1920.png"]').waitFor();
 await check('post');
 const [png]=await Promise.all([p.waitForEvent('download'),frame.locator('#download').click()]);
 assert.equal(png.suggestedFilename(),'ezzy-career-brain-1920.png');
 assert.equal(fs.readFileSync(await png.path()).readUInt32BE(20),1920);
 await frame.locator('a[href="index.html"]').last().click();
 await frame.locator('.grid figure').first().waitFor();
 const [zip]=await Promise.all([p.waitForEvent('download'),frame.locator('a[href$=".zip"]').click()]);
 assert.equal(zip.suggestedFilename(),'Ezzy-social-posts.zip');
 if(live)assert(fs.readFileSync(await zip.path()).equals(fs.readFileSync('email/social/Ezzy-social-posts.zip')));
 await frame.locator('.grid a[href*="post=interview"]').first().click();
 await frame.locator('#download[href]').waitFor();
 assert.equal(await frame.locator('#post').inputValue(),'interview');
 await p.click('#back');
 await p.waitForSelector('#home');
 assert.equal(await p.locator('.tile').count(),4);
 await check('home');
 await p.click('a[href="/admin/access"]');
 await p.fill('#email','customer@example.test');
 await p.selectOption('#plan','career');
 await p.click('[data-days="7"]');
 await p.click('#submitBtn');
 await p.waitForSelector('#resultMsg.success');
 assert.equal(grants,1);
 await check('access');
 await p.click('#back');
 await p.click('a[href="/admin/design"]');
 await frame.locator('.faces button').first().waitFor();
 assert.equal(await frame.locator('.faces button').count(),10);
 await frame.locator('a[href="#color"]').click();
 await frame.locator('.palette button').first().click();
 assert.equal(await frame.locator('body').evaluate(()=>window.copied),'var(--paper)');
 await check('design');
 for(const width of [375,320]){
   await p.setViewportSize({width,height:810});
   await p.click('#back');
   await p.waitForSelector('#home');
   await check('home'+width);
   await p.click('a[href="/email/invite.html"]');
   await frame.locator('#fn').fill('Jamie');
   await frame.locator('button:has-text("Copy email")').click();
   await frame.locator('#ok:has-text("Copied")').waitFor();
   assert.match(await frame.locator('body').evaluate(()=>window.copied),/Hi Jamie,/);
   assert(await frame.locator('#email img').evaluateAll(async images=>{await Promise.all(images.map(i=>i.decode()));return images.length===2}));
   await check('invite'+width);
   await p.click('#back');
   await p.click('a[href="/email/social/make.html"]');
   await frame.locator('#download[href]').waitFor();
   await check('social'+width);
 }
 await p.click('#logout');
 await p.waitForSelector('#gate');
 assert.equal(await p.getAttribute('#tool','srcdoc'),null);
 await p.goto(base+'/email/invite.html');
 await p.waitForSelector('#gate');
 await login();
 await frame.locator('#fn').waitFor();
 await p.evaluate(()=>localStorage.setItem('ezzy_admin_session','expired'));
 await p.reload();
 await p.waitForSelector('#gate');
 assert.equal(await p.getAttribute('#tool','srcdoc'),null);
 assert.deepEqual(errors,[]);
 console.log('Admin sign-in, access, gallery, email, editor, deep links, session expiry and logout passed.');
 }finally{await browser.close()}
})();
