// @ts-check
/** @param {number} n */
const space=n=>getComputedStyle(document.documentElement).getPropertyValue('--s'+n).trim();
// 按顶层 Markdown 块计算；列表和引用内部的标题不改变正文层级。
/**
 * @param {readonly Element[]} blocks
 * @param {readonly string[]} tags
 * @param {boolean} [green]
 * @returns {readonly (0|8|16|24|32|48)[]}
 */
function blockGaps(blocks,tags,green=false){
  /** @param {Element} el */
  const paragraph=el=>el.matches('p')&&!el.querySelector('img');
  /** @param {Element} el */
  const picture=el=>el.matches('p')&&el.querySelector('img:only-child')&&!el.textContent?.trim();
  let level=0;
  return blocks.map((el,i)=>{
    const next=/^H[1-6]$/.test(tags[i])?Number(tags[i][1]):0;
    const previousTitle=/^H[1-6]$/.test(tags[i-1]);
    if(next){
      const parent=level;
      level=next;
      if(!i)return 0;
      if(!parent)return next===1?48:32;
      if(next<parent)return 48;
      if(next===parent)return 32;
      return previousTitle?16:24;
    }
    if(!i)return 0;
    if(previousTitle)return 8;
    const prev=blocks[i-1];
    if(green&&tags[i]==='P'&&((picture(prev)&&!picture(el))||
        (tags[i-1]==='P'&&picture(el)&&!picture(prev))))return 16;
    return paragraph(el)&&paragraph(prev)?16:24;
  });
}

// 每块只在上方留一次间距，用公众号保留的内联 margin。
/**
 * @param {HTMLElement} root
 * @param {readonly string[]} tags
 * @param {boolean} green
 */
function spaceGzhBlocks(root,tags,green){
  const blocks=/** @type {HTMLElement[]} */ (Array.from(root.children));
  const gaps=blockGaps(blocks,tags,green);
  blocks.forEach((el,i)=>{
    if(green&&tags[i]==='P'){
      if(tags[i-1]==='H1'&&el.textContent&&!el.textContent.includes('\n')){
        const bold=/** @type {HTMLElement|null} */ (el.querySelector(':scope > strong:only-child'));
        const unclosed=!el.childElementCount&&/^\*\*[^*]+$/.test(el.textContent);
        if(unclosed||(bold&&bold.textContent===el.textContent)){
          if(unclosed)el.textContent=el.textContent.slice(2);
          else if(bold)Object.assign(bold.style,{color:'inherit',fontWeight:'inherit'});
          Object.assign(el.style,{color:'#5c706a',fontWeight:'500',lineHeight:space(24),letterSpacing:'.4px'});
        }
      }
    }
    const section=document.createElement('section');
    section.style.boxSizing='border-box';
    section.style.marginTop=i?space(gaps[i]):'0px';
    el.style.margin='0';
    if(/^H[1-6]$/.test(tags[i])){
      el.style.padding='0';
      if(el.style.borderBottomWidth)el.style.paddingBottom=space(8);
      if(el.style.borderLeftWidth)el.style.paddingLeft=space(12);
      el.style.lineHeight='1.4';
      el.style.textWrap='balance';
    }
    el.replaceWith(section);
    section.append(el);
  });
}
