// node evals/social-posts.cjs [--export | --live] with playwright-core and Chrome installed.
// --export also refreshes the PNGs and the download bundle (requires python3).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {execFileSync} = require('node:child_process');
const {chromium} = require('playwright-core');
const social = path.resolve(__dirname,'../email/social');
const output = path.resolve(__dirname,'../marketing/instagram-posts');
const save = process.argv.includes('--export');
const live = process.argv.includes('--live');
assert(!(live && save),'Only export from the local editor');
const location = name => live ? 'https://app.meetezzy.com/email/social/'+name : pathToFileURL(path.join(social,name)).href;
const bundle = 'Ezzy-social-posts.zip';

function bundlePosts(slugs) {
  execFileSync('python3',['-c',`
from zipfile import ZipFile, ZIP_DEFLATED
import sys
with ZipFile(sys.argv[1], 'w', ZIP_DEFLATED) as archive:
    for height, label in [(1350,'Feed'), (1080,'Square'), (1920,'Story')]:
        for slug in sys.argv[2:]:
            name = {'no-guess':'resume-review', 'first-look':'get-started'}.get(slug, slug)
            archive.write(f'{height}/ig-{slug}.png', f'{label} 1080x{height}/ig-{name}.png')
`,path.join(output,'..',bundle),...slugs],{cwd:output});
  fs.copyFileSync(path.join(output,'..',bundle),path.join(social,bundle));
}

async function run(browser) {
  const page = await browser.newPage({viewport:{width:375,height:810}});
  const errors = [];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto(location('make.html'));
  await page.evaluate(()=>document.fonts.ready);
  assert(await page.evaluate(()=>document.fonts.check('500 48px Geist')));
  const slugs = await page.locator('#post option').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert(slugs.length);
  for (const height of [1350,1080,1920]) {
    if (save) fs.mkdirSync(path.join(output,String(height)),{recursive:true});
    await page.selectOption('#format',String(height));
    await page.waitForFunction(h=>document.querySelector('#c').height===h,height);
    for (const slug of slugs) {
      await page.selectOption('#post',slug);
      const filename = 'ig-'+slug+'.png';
      const link = page.locator('#download');
      assert.equal(await page.locator('#error').textContent(),'',slug);
      assert.equal(await link.getAttribute('download'),'ezzy-'+slug+'-'+height+'.png');
      const data = Buffer.from((await link.getAttribute('href')).split(',')[1],'base64');
      assert.equal(data.readUInt32BE(16),1080);
      assert.equal(data.readUInt32BE(20),height);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (save) {
        fs.writeFileSync(path.join(output,String(height),filename),data);
        if (height===1350) {
          fs.writeFileSync(path.join(social,filename),data);
          fs.writeFileSync(path.join(output,filename),data);
        }
      }
    }
  }
  await page.fill('#headline','x'.repeat(150));
  await page.waitForSelector('#download[aria-disabled]');
  assert.equal(await page.locator('#download').getAttribute('href'),null);
  await page.fill('#headline','Meet your coach.');
  await page.waitForSelector('#download[href]');
  if (save) bundlePosts(slugs);
  await page.goto(location(live ? '' : 'index.html'));
  assert.equal(await page.locator('.grid img').count(),slugs.length);
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all([...document.images].map(i=>i.decode()));
  });
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('a[href$=".zip"]').click()
  ]);
  assert.equal(download.suggestedFilename(),bundle);
  assert(fs.readFileSync(await download.path()).equals(fs.readFileSync(path.join(social,bundle))));
  await page.locator('.grid a[href*="post=career-brain"]').first().click();
  await page.waitForSelector('#download[href]');
  assert.equal(await page.inputValue('#post'),'career-brain');
  await page.goBack();
  if (save) {
    await page.setViewportSize({width:1150,height:1200});
    await page.locator('.grid').screenshot({path:path.join(output,'preview.png')});
  }
  const reels = await page.locator('.reels a').evaluateAll(nodes=>nodes.map(n=>n.href));
  for (const url of reels) {
    await page.goto(url);
    await page.evaluate(()=>document.fonts.ready);
    const inside = await page.evaluate(()=>{
      const duration = window.TOTAL || WIN[WIN.length-1][1];
      for(let t=.2;t<duration;t+=.2) {
        seek(t);
        for(const scene of document.querySelectorAll('.line,.sc')) {
          if(Number(scene.style.opacity)>.5 && scene.offsetTop+scene.offsetHeight>1920) return false;
        }
      }
      return true;
    });
    assert(inside,url);
  }
  assert.deepEqual(errors,[]);
  console.log(slugs.length*3,'post formats and',reels.length,'reel previews passed.');
}

(async()=>{
  const browser = await chromium.launch({channel:'chrome'});
  try {await run(browser);}
  finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
