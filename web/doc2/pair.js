// QuickTime, one chunk per track. Baseline AVC has no reordered frames.
// JPEG MakerApple tag 17 and the movie content identifier must match.
const LivePair=(()=>{
  const z=n=>new Uint8Array(n),utf=new TextEncoder();
  function cat(...items){
    const chunks=items.map(x=>typeof x==='string'?utf.encode(x):x);
    const out=z(chunks.reduce((n,x)=>n+x.length,0));
    let i=0;
    for(const c of chunks){out.set(c,i);i+=c.length}
    return out;
  }
  const u=(...nums)=>new Uint8Array(nums.flatMap(n=>[n>>>24,n>>>16,n>>>8,n]));
  const s=(...nums)=>new Uint8Array(nums.flatMap(n=>[n>>>8,n]));
  function box(type,...data){
    const payload=cat(...data);
    return cat(u(8+payload.length),type,payload);
  }
  const full=(type,flags,...data)=>box(type,u(flags),...data);
  function jpeg(jpg,id){
    const maker=cat('Apple iOS\0',s(1),'MM',s(1,17,2),u(37,32,0),id,z(1));
    const exif=cat('Exif\0\0MM',s(42),u(8),s(1,0x8769,4),u(1,26,0),
      s(1,0x927c,7),u(maker.length,44,0),maker);
    return new Blob([s(0xffd8,0xffe1,exif.length+2),exif,jpg.slice(2)],{type:'image/jpeg'});
  }
  const matrix=u(65536,0,0,0,65536,0,0,0,0x40000000);
  function movie(id,w,h,frames,keys,avc,audio){
    const header=box('ftyp','qt  ',u(0),'qt  ');
    const duration=frames.length*25,parts=[];
    let offset=header.length+8;
    function track(n,kind,entry,media,samples,delta,rate=600){
      const start=offset,length=delta*samples.length;
      for(const sample of samples){offset+=sample.length;parts.push(sample)}
      return box('trak',
        full('tkhd',7,u(0,0,n,0,n===2?25:duration),z(12),s(n===3?256:0,0),matrix,n===1?u(w*65536,h*65536):z(8)),
        box('mdia',full('mdhd',0,u(0,0,rate,length),z(4)),
          full('hdlr',0,'mhlr',kind,'appl',z(9)),
          box('minf',media,full('hdlr',0,'dhlr','alis','appl',z(9)),
            box('dinf',full('dref',0,u(1),full('alis',1))),
            box('stbl',full('stsd',0,u(1),entry),full('stts',0,u(1,samples.length,delta)),
              n===1?full('stss',0,u(keys.length,...keys)):z(0),
              full('stsc',0,u(1,1,samples.length,1)),
              full('stsz',0,u(0,samples.length,...samples.map(a=>a.length))),
              full('stco',0,u(1,start))))));
    }
    const video=track(1,'vide',box('avc1',z(6),s(1),z(16),s(w,h),u(0x480000,0x480000,0),s(1),z(32),s(24,65535),box('avcC',avc)),
      full('vmhd',1,z(8)),frames,25);
    const marker=track(2,'meta',box('mebx',z(6),s(1),box('keys',box(u(1),
      box('keyd','mdtacom.apple.quicktime.still-image-time'),box('dtyp',u(0,65))))),
      box('gmhd',full('gmin',0,s(64,32768,32768,32768,0,0))),[cat(u(9,1),z(1))],25);
    // MPEG-4 ES descriptor for AAC-LC, stereo at 48 kHz.
    const sound=audio?.length?track(3,'soun',box('mp4a',z(6),s(1),z(8),s(2,16,0,0),u(48000*65536),
      full('esds',0,new Uint8Array([3,25,0,3,0,4,17,64,21,0,0,0]),u(128000,128000),new Uint8Array([5,2,17,144,6,1,2]))),
      full('smhd',0,z(4)),audio,1024,48000):z(0);
    const meta=box('meta',full('hdlr',0,z(4),'mdta',z(14)),
      full('keys',0,u(1),box('mdta','com.apple.quicktime.content.identifier')),
      box('ilst',box(u(1),box('data',u(1,0),id))));
    const moov=box('moov',full('mvhd',0,u(0,0,600,duration,65536),s(256),z(10),matrix,z(24),u(4)),video,marker,sound,meta);
    return new Blob([header,u(offset-header.length),'mdat',...parts,moov],{type:'video/quicktime'});
  }
  const bytes=chunk=>{const a=z(chunk.byteLength);chunk.copyTo(a);return a};
  async function originalAudio(clip,seconds){
    if(!clip)return;
    if(!window.AudioEncoder)throw Error('浏览器无法编码 AAC，请取消保留原声。');
    const decoder=new OfflineAudioContext(2,1,48000);
    const buffer=await decoder.decodeAudioData(await clip.file.arrayBuffer()).catch(()=>{throw Error('没有可读取的音轨，请取消保留原声。')});
    let failure;
    const audio=[],encoder=new AudioEncoder({output:c=>audio.push(bytes(c)),error:e=>failure=e});
    try{
      encoder.configure({codec:'mp4a.40.2',sampleRate:48000,numberOfChannels:2,bitrate:128000});
      // Pad a shorter clip with silence when another video keeps the page playing.
      const end=Math.round((clip.start+clip.seconds)*48000);
      for(let i=0;i<seconds*48000;i+=1024){
        const data=new Float32Array(2048);
        const start=Math.round(clip.start*48000)+i;
        for(let j=0;j<2;j++)data.set(buffer.getChannelData(j%buffer.numberOfChannels).subarray(start,Math.min(start+1024,end)),j*1024);
        const sample=new AudioData({format:'f32-planar',sampleRate:48000,numberOfFrames:1024,numberOfChannels:2,timestamp:Math.round(i*1e6/48000),data});
        encoder.encode(sample);sample.close();
      }
      await encoder.flush();
      if(failure)throw failure;
      return audio;
    }finally{if(encoder.state!=='closed')encoder.close()}
  }
  async function encode(folder,base,canvas,seconds,draw,clip){
    if(!window.VideoEncoder||!crypto.randomUUID)throw Error('实况导出需支持 WebCodecs 的 Chrome 和安全页面。');
    const w=canvas.width,h=canvas.height,id=crypto.randomUUID().toUpperCase();
    const config={codec:'avc1.420033',width:w,height:h,bitrate:10000000,framerate:24,latencyMode:'realtime',avc:{format:'avc'}};
    if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('当前浏览器不支持此尺寸的 H.264 编码。');
    const audio=await originalAudio(clip,seconds);
    const frames=[],keys=[];
    let avc,failure;
    const encoder=new VideoEncoder({output(chunk,meta){
      if(meta.decoderConfig?.description)avc=new Uint8Array(meta.decoderConfig.description);
      if(chunk.type==='key')keys.push(frames.length+1);
      frames.push(bytes(chunk));
    },error:e=>failure=e});
    try{
      encoder.configure(config);
      for(let i=0;i<seconds*24;i++){
        await draw(i/24);
        if(!i){
          const still=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.97));
          folder.file(base+'.jpg',jpeg(still,id));
        }
        if(failure)throw failure;
        const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/24),duration:41667});
        encoder.encode(frame,{keyFrame:i%24===0});frame.close();
        if(encoder.encodeQueueSize>5)await encoder.flush();
      }
      await encoder.flush();
      if(!avc||frames.length!==seconds*24)throw Error('视频编码未完成，请更换浏览器。');
      folder.file(base+'.mov',movie(id,w,h,frames,keys,avc,audio));
      folder.file('metadata.plist','<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>PFVideoComplementMetadataVersionKey</key><integer>1</integer></dict></plist>');
    }finally{if(encoder.state!=='closed')encoder.close()}
  }
  return {encode};
})();
