// node test/web-render.cjs (Chrome). Set HTML2CANVAS_PATH for offline testing.
const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright-core');

async function run(browser) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  await page.route('**/marked.min.js', r=>r.fulfill({path:path.resolve('node_modules/marked/lib/marked.umd.js')}));
  if(process.env.HTML2CANVAS_PATH)await page.route('**/html2canvas.min.js',r=>r.fulfill({path:process.env.HTML2CANVAS_PATH}));
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve('index.html')).href);
  await page.click('[data-view=xhs]');
  const outline=['# 章节','## 开始','正文','第二段','### 子节','内容','### 同级','内容','## 返回','正文','## 同级','#### 跳级','正文','## 返回','## 同级','![[菜单.png|100]]','说明','![[菜单.png|100]]','> 引用','### 子节','段落','##### 五级','###### 六级','段落','### 返回'];
  async function checkGroups(xhs,tpl){
    const gaps=await page.evaluate(async ({xhs,outline})=>{
      const original=editor.value;
      editor.value=outline.join('\n\n');await render();
      const blocks=xhs?[...document.querySelectorAll('#xhsBody > *')]:[...gzhPreview.children].map(el=>el.firstElementChild);
      const scale=xhs?xhsCard.getBoundingClientRect().width/xhsCard.offsetWidth:1;
      const rects=blocks.slice(0,outline.length).map(el=>el.getBoundingClientRect());
      const gaps=rects.slice(1).map((r,i)=>{
        const css=getComputedStyle(blocks[i+1]);
        const inset=xhs&&blocks[i+1].matches('h2')?parseFloat(css.paddingTop)+parseFloat(css.borderTopWidth):0;
        return Math.round((r.top-rects[i].bottom)/scale+inset);
      });
      editor.value=original;await render();
      return gaps;
    },{xhs,outline});
    const green=!xhs&&tpl==='绿色科技';
    assert.deepEqual(gaps,[16,8,16,24,8,32,8,48,8,32,16,8,48,32,8,green?16:24,green?16:24,24,24,8,24,16,8,48],tpl+' outline');
  }
  const headings=await page.evaluate(async()=>{
    editor.value='# 大标题\n\n## 章节\n\n### 小标题\n\n#### 小节\n\n正文';
    await render();
    return [...document.querySelectorAll('#xhsBody :is(h1,h2,h3,h4)')].map(el=>{
      const css=getComputedStyle(el);
      return [css.fontSize,css.borderBottomWidth,css.borderLeftWidth];
    });
  });
  assert.deepEqual(headings,[['30px','1px','0px'],['24px','0px','4px'],['21px','2px','0px'],['18px','0px','0px']]);
  const md='# 总览\n\n## 先更新\n\n### 注意事项\n\n#### 检查\n\n##### 说明\n\n###### 备注\n\n'+'这段正文用于验证分页和**加粗**。'.repeat(21)+
    '\n\n![[菜单.png]]\n\n更新后\n\n'+'长文跨页测试。'.repeat(200)+'\n\n```\n'+'跨页代码\n'.repeat(45)+'```';
  await page.evaluate(async md=>{
    const c=document.createElement('canvas');
    c.width=300;c.height=1000;
    const ctx=c.getContext('2d');
    ctx.fillStyle='#eef0e6';ctx.fillRect(0,0,300,1000);
    ctx.fillStyle='#e31539';ctx.fillRect(0,0,300,20);ctx.fillRect(0,980,300,20);
    imageIndex['菜单.png']=await new Promise(r=>c.toBlob(r));
    editor.value=md;
    await render();
  },md);
  const templates=await page.locator('#xhsTpl option').evaluateAll(opts=>opts.map(o=>o.value));
  for(const tpl of templates){
    const result=await page.evaluate(async tpl=>{
      xhsTpl.value=tpl;
      // Override the X banner so its first article image stays in the body.
      bannerUrl=IMG_PLACEHOLDER;
      await render();
      const {pages}=drawCutlines();
      const top=xhsCard.getBoundingClientRect().top;
      const img=document.querySelector('#xhsBody img');
      const titles=[...document.querySelectorAll('#xhsBody :is(h1,h2,h3,h4,h5,h6)')];
      const decorated=titles.map(el=>{
        const css=getComputedStyle(el),marker=getComputedStyle(el,'::before');
        return [css.borderTopWidth,css.borderBottomWidth,css.borderLeftWidth].some(w=>parseFloat(w)>0)||
          (marker.content!=='none'&&parseFloat(marker.width)>0);
      });
      const rects=[img,...titles].map(el=>el.getBoundingClientRect());
      const walker=document.createTreeWalker(xhsCard,NodeFilter.SHOW_TEXT);
      const range=document.createRange();
      while(walker.nextNode()){
        const text=walker.currentNode;
        if(!text.data.trim()||text.parentElement.closest('.cutline'))continue;
        range.selectNodeContents(text);
        rects.push(...range.getClientRects());
      }
      const clipped=rects.filter(r=>pages.filter(p=>r.top-top>=p.start&&r.bottom-top<=p.end).length!==1);
      return {decorated,clipped:clipped.length,height:img.offsetHeight,ratio:(img.offsetWidth-2)/(img.offsetHeight-2),
        valid:pages.every(p=>p.end>p.start&&p.dest+p.end-p.start<=XTILE),pages:pages.length};
    },tpl);
    await checkGroups(true,tpl);
    assert.deepEqual(result.decorated,[true,true,true,true,true,true],tpl+' heading decorations');
    assert.equal(result.clipped,0,tpl+' clipped text or image');
    assert.ok(result.valid&&result.pages>2&&result.height<797&&Math.abs(result.ratio-.3)<.01,tpl);
  }

  await page.setViewportSize({width:375,height:812});
  await page.selectOption('#xhsTpl','极简风');
  await page.evaluate(async()=>{singleCard.checked=true;await render();});
  await page.waitForFunction(()=>xhsCard.getBoundingClientRect().width<375);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const downloads=[];
  page.on('download',download=>downloads.push(download));
  await page.click('#exportPng');
  await page.waitForFunction(()=>!document.querySelector('#exportPng').disabled);
  const count=await page.locator('.cutline').count()+1;
  assert.equal(downloads.length,count,await page.locator('#status').innerText());
  let markedPages=0;
  for(const download of downloads){
    const image=await require('node:fs/promises').readFile(await download.path(),'base64');
    const red=await page.evaluate(async data=>{
      const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
      if(img.width!==1196||img.height!==1594)throw Error('Wrong PNG dimensions');
      const c=document.createElement('canvas');c.width=1;c.height=img.height;
      const ctx=c.getContext('2d');ctx.drawImage(img,-img.width/2,0);
      const pixels=ctx.getImageData(0,0,1,img.height).data;
      const rows=[];
      for(let i=0;i<pixels.length;i+=4)if(pixels[i]>200&&pixels[i+1]<50)rows.push(i/4);
      return rows;
    },image);
    if(red.length){
      markedPages++;
      assert.ok(red.at(-1)-red[0]>1300&&red[0]>=48&&red.at(-1)<1594-48,'both ends of the tall image fit');
    }
  }
  assert.equal(markedPages,1);
  await page.evaluate(async()=>{
    editor.value='短文\n\n![[菜单.png|64]]\n\n![[菜单.png|64]]';
    await render();
  });
  assert.equal(await page.locator('.cutline').count(),0,'short text with images stays on one card');
  await page.locator('#xhsBody img').first().click();
  await page.locator('#imageWidth').fill('20');
  await page.locator('#xhsBody img').last().click();
  await page.locator('#imageWidth').fill('25');
  assert.equal(await page.locator('#editor').inputValue(),'短文\n\n![[菜单.png|20%]]\n\n![[菜单.png|25%]]');
  await page.click('#imageReset');
  assert.ok((await page.locator('#editor').inputValue()).endsWith('![[菜单.png]]'));
  await page.click('[data-view=gzh]');
  await page.evaluate(async()=>{
    editor.value='第一行\n第二行\n\n下一段 **加粗** ==高亮==\n\n![[菜单.png|120]]\n\n![说明](菜单.png)\n\n这是一个长段落，用来检查窄屏自动换行和段间距。\n\n# 提示词，侧重给目标、给示例\n\n## 写清楚目标\n\n下一段正文\n\n## 新一节\n\n正文\n\n```\nexample\n```\n\n![[菜单.png]]\n\n### 三级标题\n\n正文\n\n#### 小节\n\n##### 说明\n\n###### 备注';
    await render();
    // Capture the actual ClipboardItem without overwriting the system clipboard.
    Object.defineProperty(navigator,'clipboard',{value:{write:async items=>{
      window.copied=await (await items[0].getType('text/html')).text();
    }}});
  });
  await page.locator('#gzhPreview img').nth(1).click();
  await page.locator('#imageWidth').fill('60');
  await page.waitForFunction(()=>editor.value.includes('![说明|60%]'));
  for(const tpl of await page.locator('#theme option').allTextContents()){
    await page.selectOption('#theme',tpl);
    await checkGroups(false,tpl);
    await page.evaluate(()=>{window.copied=null;});
    await page.click('#copy');
    await page.waitForFunction(()=>window.copied);
    const checks=await page.evaluate(()=>{
      const article=document.createElement('div');
      article.innerHTML=window.copied;
      const [px,percent,auto]=article.querySelectorAll('img');
      const refWidth=parseFloat(gzhPreview.style.maxWidth);
      for(const block of gzhPreview.children){
        const css=getComputedStyle(block);
        if(parseFloat(css.paddingLeft)||parseFloat(css.paddingRight))throw Error(themeSel.value+' preview inset: '+css.padding);
      }
      return [!window.copied.includes('gradient('),article.firstElementChild.style.maxWidth,
        px.style.width.endsWith('%')&&Math.abs(parseFloat(px.style.width)*refWidth/100-120)<0.1,
        percent.style.width,auto.style.width,[px,percent,auto].every(img=>img.dataset.w==='300')];
    });
    assert.deepEqual(checks,[true,'100%',true,'60%','100%',true],tpl);
    const pasted=await page.evaluate(()=>{
      const target=document.createElement('div');
      target.contentEditable='true';
      target.style.cssText='position:fixed;top:0;left:0;width:375px;background:white';
      document.body.append(target);target.focus();
      document.execCommand('insertHTML',false,window.copied);
      // 保留剪贴板原有的外层样式，直接测量粘贴结果。
      const [first,second]=target.querySelectorAll('p'),[a,b]=target.querySelectorAll('img');
      const bold=[...second.children].find(el=>el.textContent==='加粗');
      const blocks=[...target.firstElementChild.children].slice(0,11).map(el=>el.firstElementChild||el);
      const rects=blocks.map(el=>el.getBoundingClientRect());
      const gap=i=>Math.round(rects[i].top-rects[i-1].bottom);
      const result={
        lines:[first.querySelectorAll('br').length,getComputedStyle(first).lineHeight,Math.round(rects[0].height)],
        gutters:rects.every(r=>r.left===0&&r.right===375),
        gaps:[gap(1),gap(5),gap(6),gap(7),gap(8),gap(9),gap(10)],
        styles:[getComputedStyle(bold).fontWeight,a.style.width.endsWith('%'),b.style.width,b.style.borderRadius,
          getComputedStyle(b).borderTopWidth,target.querySelector('[data-start]')===null]
      };
      const imgs=[...target.querySelectorAll('img')];
      result.responsive=[353,375,585,677].every(width=>{
        target.style.width=width+'px';
        const paragraph=first.getBoundingClientRect();
        return paragraph.left===0&&paragraph.width===width&&target.scrollWidth<=width&&imgs.every(img=>{
          const r=img.getBoundingClientRect();
          return Math.abs(r.left+r.right-width)<1&&Math.abs(r.width-width*parseFloat(img.style.width)/100)<1;
        });
      });
      const title=target.querySelector('h3');
      const line=title.querySelector('span')||title;
      const style=getComputedStyle(line);
      result.underline=[style.borderBottomWidth,style.borderBottomColor,line.offsetWidth<title.offsetWidth];
      result.chapters=blocks.slice(5,7).map(el=>el.textContent.includes('01')||el.textContent.startsWith('▍')||
        [el,...el.children].some(e=>e.style.borderBottomWidth||e.style.borderLeftWidth));
      result.markers=[...target.querySelectorAll('h4,h5,h6')].map(el=>el.firstElementChild?.offsetWidth>0);
      target.remove();
      return result;
    });
    const {underline,chapters,markers,...body}=pasted;
    assert.deepEqual(chapters,[true,true],tpl+' chapter styles');
    assert.deepEqual(markers,[true,true,true],tpl+' small heading markers');
    if(tpl==='绿色科技')assert.deepEqual(underline,['2px','rgb(5, 150, 105)',true]);
    else if(tpl==='苹方周刊')assert.deepEqual(underline,['1px','rgb(134, 134, 139)',true]);
    else assert.ok(parseFloat(underline[0])>0&&underline[2],tpl+' short underline');
    const green=tpl==='绿色科技';
    assert.deepEqual(body,{lines:green?[1,'28.8px',58]:[1,'24px',48],gutters:true,gaps:[16,48,16,8,32,8,24],
      responsive:true,styles:['700',true,'60%',green?'4px':'12px',green?'0px':'1px',true]},tpl);
  }
  await page.selectOption('#theme','绿色科技');
  const article=await page.evaluate(async()=>{
    editor.value='# 3. 如何治理系统\n\n**从文字约束转向工程兜底**\n\n第一段\n\n第二段\n\n![[菜单.png]]\n\n图后说明\n\n# 1.5 版本\n\n**副标题\n\n- 列表内容';
    await render();
    const box=document.createElement('div');
    box.innerHTML=wechatHtml(gzhPreview);
    const blocks=[...box.firstElementChild.children],[head,sub,p,q,pic,caption,next,end]=blocks;
    return [head.textContent,sub.firstElementChild.style.fontWeight,
      ...[sub,p,q,pic,caption].map(el=>el.style.marginTop),next.textContent,end.textContent,box.querySelector('li').style.lineHeight,
      head.style.marginTop,blocks.at(-1).style.marginBottom,blocks.at(-1).style.paddingBottom];
  });
  assert.deepEqual(article,['01PART3. 如何治理系统','500','8px','16px','16px','16px','16px','02PART1.5 版本','副标题','1.8','0px','','']);
  assert.deepEqual(errors,[]);
  console.log('Passed 7 XHS themes, '+count+' PNG pages, 375px preview, image resizing and 5 WeChat themes.');
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{await run(browser);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
