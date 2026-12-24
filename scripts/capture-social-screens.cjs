// Captures the actual marketing site's illustrative coaching UI, without changing its contents.
// NODE_PATH must resolve playwright-core. CHROME_PATH selects an existing Chrome installation.
const {chromium}=require('playwright-core');
const {writeFileSync,mkdirSync}=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../email/social/screens');
(async()=>{
  mkdirSync(root,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  try{
    for(const [device,width,height] of [['mobile',390,1000],['web',1440,1000]]){
      const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:3,reducedMotion:'reduce'});
      await page.goto('https://meetezzy.com/',{waitUntil:'networkidle'});
      await page.evaluate(()=>document.fonts.ready);
      // The decorative face sits outside the card; exclude its overlap from the capture.
      await page.locator('.friend').evaluate(element=>element.style.visibility='hidden');
      for(const [index,name] of ['strength','resume','fit','interview'].entries()){
        const current=await page.locator('.stage').getAttribute('data-step');
        if(Number(current)!==index)throw Error('Unexpected marketing example step.');
        await page.locator('.demo').screenshot({path:path.join(root,name+'-'+device+'.png')});
        if(device==='mobile')await page.locator('.demo article:visible').screenshot({path:path.join(root,name+'-detail.png')});
        await page.locator('.controls button').last().click();
      }
      await page.close();
    }
    writeFileSync(path.join(root,'README.md'),
      '# Captured coaching screens\n\nCaptured from https://meetezzy.com/ with scripts/capture-social-screens.cjs.\nThese are the marketing site’s illustrative coaching conversations. They are not customer data or authenticated app sessions.\n\nMobile captures use a 390px viewport. Web captures use a 1440px viewport. Both use a 3× device scale factor. Detail crops preserve the original message text.\n');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
