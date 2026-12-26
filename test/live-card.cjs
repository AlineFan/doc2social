// node test/live-card.cjs (Chrome and ffmpeg). Uses only a temporary video fixture.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {pathToFileURL}=require('node:url');

async function run(browser,dir){
  const sample=path.join(dir,'片段 A.mp4');
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24','-t','5','-c:v','libx264','-pix_fmt','yuv420p',sample]);
  const page=await browser.newPage({viewport:{width:1120,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  // The editor and export must work while the homepage gallery is still loading.
  let pendingImage;
  await page.route('**/xhs-showcase/morandi.png',r=>{pendingImage=r});
  await page.goto(pathToFileURL(path.resolve('web/index.html')).href,{waitUntil:'domcontentloaded'});
  await page.click('[data-view=xhs]');
  const result=await page.evaluate(async data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const source='# 片段\n\n![[附件/片段 A.mp4|160]]\n\n![](附件/演示%20B.mov)';
    addFiles([{name:'库/附件/片段 A.mp4',file:new File([bytes],'片段 A.mp4',{type:'video/mp4'})},
      {name:'库/附件/演示 B.mov',file:new File([bytes],'演示 B.mov',{type:'video/quicktime'})},
      {name:'库/笔记.md',file:new File([source],'笔记.md')}]);
    mdpick.value='0';mdpick.dispatchEvent(new Event('change'));
    while(editor.value!==source)await new Promise(r=>setTimeout(r,10));
    await flushRender();
    return [...xhsCard.querySelectorAll('img[data-live]')].map(i=>i.naturalWidth);
  },fs.readFileSync(sample,'base64'));
  assert.deepEqual(result,[320,320]);
  await page.click('#liveBtn');
  await page.waitForSelector('#clips fieldset:nth-child(2) video');
  assert.equal(await page.locator('#clips select').nth(1).locator('option[value="8"]').evaluate(o=>o.disabled),true);
  await page.locator('#clips select').nth(2).selectOption('1.5');
  assert.equal(await page.locator('#clips input[type=checkbox]').first().isDisabled(),true);
  await page.locator('#clips input[type=number]').first().fill('0.2');
  await page.locator('#clips input[type=number]').first().blur();
  const pending=page.waitForEvent('download',{timeout:60000});
  await page.click('#exportLive');
  const download=await pending;
  await pendingImage.continue();
  const mov=await page.evaluate(async data=>{
    const z=await JSZip.loadAsync(data,{base64:true});
    const names=Object.keys(z.files);
    const read=ext=>z.file(names.find(n=>n.endsWith(ext))).async('uint8array');
    const jpeg=new TextDecoder().decode(await read('.jpg'));
    const movie=new TextDecoder().decode(await read('.mov'));
    const id=jpeg.match(/[0-9A-F]{8}-(?:[0-9A-F]{4}-){3}[0-9A-F]{12}/)?.[0];
    return [!!id&&movie.includes(id),movie.includes('com.apple.quicktime.still-image-time'),names.some(n=>n.endsWith('.pvt/metadata.plist'))];
  },fs.readFileSync(await download.path(),'base64'));
  assert.deepEqual(mov,[true,true,true]);
  await page.click('#closeLive');
  await page.evaluate(async()=>{editor.value='![[未提供.mov]]';await render()});
  await page.click('#exportPng');
  await page.waitForFunction(()=>statusEl.textContent.includes('未提供.mov'));
  assert.deepEqual(errors,[]);
  console.log('Passed two Obsidian video embeds, speed, trim, pairing and missing media.');
}
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'doc2social-'));
  const browser=await chromium.launch({channel:'chrome'});
  try{await run(browser,dir)}finally{await browser.close();fs.rmSync(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
