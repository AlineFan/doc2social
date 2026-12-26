function downloadZip(blob,name){
  const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

const Live=(()=>{
  const dialog=$('#liveDialog'),status=$('#liveStatus'),clips=$('#clips'),picker=$('#liveFiles');
  const isVideo=s=>/\.(mp4|mov|m4v|webm)$/i.test(s);
  const files=new Map(),byFile=new WeakMap();
  let serial=0,position;
  function index(name,file){files.set(norm(name.replace(/^\/+/,'')),file)}
  function fileFor(ref){
    let path=norm(ref);
    try{path=norm(decodeURIComponent(path))}catch{}
    path=path.replace(/^\.\//,'');
    if(files.has(path))return files.get(path);
    const matches=[...files].filter(([name])=>name.endsWith('/'+path));
    if(matches.length===1)return matches[0][1];
    if(!matches.length&&path.includes('/'))return fileFor(path.split('/').pop());
  }
  function refs(){
    return [...new Set([...editor.value.matchAll(imageRef)].map(m=>(m[1]||m[4]).trim()).filter(isVideo))];
  }
  function wait(v,event){
    return new Promise((resolve,reject)=>{
      const done=()=>{
        clearTimeout(timer);v.removeEventListener(event,done);v.removeEventListener('error',fail);resolve();
      };
      const fail=()=>{reject(Error('无法读取视频，请换用 H.264 MP4。'));done()};
      const timer=setTimeout(fail,15000);
      v.addEventListener(event,done);v.addEventListener('error',fail);
    });
  }
  async function open(file){
    const v=document.createElement('video'),url=URL.createObjectURL(file);
    v.muted=true;v.playsInline=true;v.preload='auto';
    const loaded=wait(v,'loadeddata');v.src=url;
    try{await loaded;return v}catch(e){URL.revokeObjectURL(url);throw e}
  }
  function release(v){v.pause();URL.revokeObjectURL(v.src);v.removeAttribute("src");v.load()}
  async function seek(v,t){
    const target=Math.min(t,Math.max(0,v.duration-.025));
    if(!v.seeking&&Math.abs(v.currentTime-target)<.0001)return;
    const ready=wait(v,'seeked');v.currentTime=target;await ready;
  }
  function crop(v,ratio){
    const w=v.videoWidth,h=v.videoHeight,r=ratio||w/h;
    const sw=Math.min(w,h*r),sh=Math.min(h,w/r);
    return [(w-sw)/2,(h-sh)/2,sw,sh];
  }
  async function poster(ref){
    const file=fileFor(ref);
    if(!file)return;
    let c=byFile.get(file);
    if(!c){
      c={id:String(++serial),file,start:0,ratio:0,speed:1,seconds:3,sound:false};
      byFile.set(file,c);
    }
    if(!c.pending)c.pending=(async()=>{
      const v=await open(file);
      try{
        c.duration=v.duration;
        if(!Number.isFinite(v.duration)||v.duration<=0)throw Error('视频缺少时长，请重新导出 MP4。');
        await seek(v,c.start);
        const src=crop(v,c.ratio),canvas=document.createElement('canvas'),scale=Math.min(1,1536/src[2],2048/src[3]);
        canvas.width=Math.max(1,Math.round(src[2]*scale));canvas.height=Math.max(1,Math.round(src[3]*scale));
        canvas.getContext('2d').drawImage(v,...src,0,0,canvas.width,canvas.height);
        c.poster=canvas.toDataURL('image/jpeg',.95);
        return c;
      }finally{release(v)}
    })().catch(e=>{c.error=e.message;return c});
    return c.pending;
  }
  function ensureReady(){
    for(const ref of refs()){
      const clip=byFile.get(fileFor(ref));
      if(!clip?.poster)throw Error(ref+' · '+(clip?.error||'找不到唯一附件，请添加视频或指定完整路径。'));
    }
  }
  function options(list){
    return list.map(([value,label])=>'<option value="'+value+'">'+label+'</option>').join('');
  }
  function clearPlayers(){
    clips.querySelectorAll('video').forEach(release);
    clips.replaceChildren();
  }
  async function settings(){
    clearPlayers();status.textContent='';
    const shown=new Set();
    for(const ref of refs()){
      const clip=await poster(ref);
      const field=document.createElement('fieldset');
      if(!clip?.poster){field.textContent=ref+' · '+(clip?.error||'请添加同名视频，重名时请写完整路径。');clips.append(field);continue}
      if(shown.has(clip.id))continue;
      shown.add(clip.id);
      field.innerHTML='<legend></legend><div class="player"></div>'+
        '<div class="pair"><label>起点（秒）<input type="number" min="0" step="0.01"></label><label>画幅<select>'+options([[0,'原比例'],[1,'1:1'],[4/3,'4:3'],[.75,'3:4'],[16/9,'16:9'],[9/16,'9:16']])+'</select></label></div>'+
        '<div class="pair"><label>实况时长<select>'+options([3,5,8].map(n=>[n,n+' 秒']))+'</select></label><label>倍速<select>'+options([1,1.5,2,3].map(n=>[n,n+'×']))+'</select></label></div>'+
        '<label><input type="checkbox"> 保留原声（每页限一条，限原速）</label><small></small>';
      clips.append(field);
      field.querySelector('legend').textContent=ref+' · '+clip.duration.toFixed(2)+' 秒';
      const [start,ratio,seconds,speed,sound]=field.querySelectorAll('input,select');
      const v=await open(clip.file);
      if(!field.isConnected){release(v);return}
      v.controls=true;field.querySelector('.player').append(v);
      function update(){
        const max=Math.max(0,clip.duration-clip.seconds*clip.speed);
        clip.start=Math.min(Math.max(0,clip.start),max);
        start.max=max;start.value=clip.start;
        ratio.value=clip.ratio;seconds.value=clip.seconds;speed.value=clip.speed;
        for(const o of seconds.options)o.disabled=o.value*clip.speed>clip.duration&&o.value!=='3';
        for(const o of speed.options)o.disabled=o.value*clip.seconds>clip.duration&&o.value!=='1';
        sound.disabled=clip.speed!==1;
        sound.checked=clip.sound=clip.sound&&!sound.disabled;
        v.currentTime=clip.start;v.playbackRate=clip.speed;
        field.querySelector('small').textContent=clip.duration<3?'不足 3 秒，末帧停留至 3 秒。':'同页短片播完后停在末帧。';
      }
      update();
      field.onchange=async()=>{
        Object.assign(clip,{start:+start.value,ratio:+ratio.value,seconds:+seconds.value,speed:+speed.value,sound:sound.checked,pending:null,poster:null});
        update();await render();
      };
    }
  }
  function locations(page){
    const root=xhsCard.getBoundingClientRect(),scale=root.width/XW;
    const result=[];
    for(const img of xhsCard.querySelectorAll('img[data-live]')){
      const r=img.getBoundingClientRect(),top=(r.top-root.top)/scale;
      if(top+r.height/scale<=page.start||top>=page.end)continue;
      result.push({key:img.dataset.live,x:2*((r.left-root.left)/scale+img.clientLeft),
        y:2*(top+img.clientTop-page.start+page.dest),w:2*img.clientWidth,h:2*img.clientHeight,
        radius:2*parseFloat(getComputedStyle(img).borderRadius)||0});
    }
    return result;
  }
  async function exportZip(){
    await flushRender();ensureReady();
    const {pages,frame}=drawCutlines(),version=renderVersion;
    const sources=new Map();
    for(const ref of refs()){
      const clip=byFile.get(fileFor(ref));
      sources.set(clip.id,clip);
    }
    if(!sources.size)throw Error('请先选择本地视频。');
    const zip=new JSZip(),used=new Set();
    for(const [i,page] of pages.entries()){
      const name='xhs-'+String(i+1).padStart(2,'0'),spots=locations(page);
      const bg=new Image();bg.src=await renderPage(page,frame);await bg.decode();
      if(!spots.length){zip.file(name+'.png',bg.src.split(',')[1],{base64:true});continue}
      const active=[...new Set(spots.map(p=>sources.get(p.key)))],sounds=active.filter(c=>c.sound);
      if(sounds.length>1)throw Error('第 '+(i+1)+' 页请只选一条原声。');
      const videos=new Map();
      try{
        for(const c of active){used.add(c.id);videos.set(c,await open(c.file))}
        const seconds=Math.max(...active.map(c=>c.seconds));
        const canvas=document.createElement('canvas');canvas.width=bg.width;canvas.height=bg.height;
        const ctx=canvas.getContext('2d');
        await LivePair.encode(zip.folder(name+'.pvt'),name,canvas,seconds,async t=>{
          if(renderVersion!==version||renderTimer)throw Error('内容已更改，请重新导出。');
          status.textContent='正在合成第 '+(i+1)+' / '+pages.length+' 页 · '+Math.floor(t*100/seconds)+'%';
          await Promise.all(active.map(c=>seek(videos.get(c),c.start+Math.min(t,c.seconds-1/24)*c.speed)));
          ctx.drawImage(bg,0,0);
          for(const {key,x,y,w,h,radius} of spots){
            const c=sources.get(key);
            ctx.save();
            ctx.beginPath();ctx.rect(0,page.dest*2,bg.width,(page.end-page.start)*2);ctx.clip();
            ctx.beginPath();ctx.roundRect(x,y,w,h,radius||0);ctx.clip();
            ctx.drawImage(videos.get(c),...crop(videos.get(c),c.ratio),x,y,w,h);ctx.restore();
          }
        },sounds[0]);
      }finally{videos.forEach(release)}
    }
    if(!used.size||used.size!==sources.size)throw Error('请将视频单独放在正文段落中。');
    const blob=await zip.generateAsync({type:'blob'});
    downloadZip(blob,'Doc2Social-Live.zip');
    status.textContent='已导出 '+pages.length+' 页，请解压 ZIP。';
  }
  $('#liveBtn').onclick=async()=>{
    position=editor.selectionStart;
    dialog.showModal();await flushRender();await settings();
  };
  dialog.onclose=clearPlayers;
  $('#closeLive').onclick=()=>dialog.close();
  $('#addVideo').onclick=()=>picker.click();
  picker.onchange=async()=>{
    for(const f of picker.files){
      if(!isVideo(f.name))continue;
      const exists=refs().some(r=>norm(r.split('/').pop())===norm(f.name)||fileFor(r)===f);
      index(f.name,f);
      if(!exists){
        const md='\n\n![['+f.name+']]\n\n';
        editor.setRangeText(md,position,position,'end');position+=md.length;
      }
    }
    picker.value='';await render();await settings();
  };
  $('#exportLive').onclick=async()=>{
    const controls=[...dialog.querySelectorAll('button,input,select')].filter(el=>!el.disabled);
    controls.forEach(el=>el.disabled=true);dialog.oncancel=e=>e.preventDefault();
    try{await exportZip()}catch(e){status.textContent=e.message}
    finally{controls.forEach(el=>el.disabled=false);dialog.oncancel=null}
  };
  return {isVideo,index,poster,ensureReady};
})();
