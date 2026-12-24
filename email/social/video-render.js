const palette={paper:'#FDFCFB',ink:'#252422',muted:'#65615C',line:'#E9E6E2',blush:'#FAF3F0',coral:'#F26B5E'};
const faces=new Map();
const ease=x=>1-Math.pow(1-Math.max(0,Math.min(1,x)),3);
function face(ctx,x,y,size,name,time){
  if(!faces.has(name)){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    window.EzzyArt.paint(svg,window.EzzyArt.names.includes(name)?name:'encouraging');
    faces.set(name,[...svg.querySelectorAll('.features path')].map(el=>({
      path:new Path2D(el.getAttribute('d')),eye:!!el.closest('.eyes'),
      stroke:el.matches('.mouth')?(name==='encouraging'?1.4:1.65):Number(el.getAttribute('stroke-width')) || 0
    })));
  }
  ctx.save();ctx.translate(x,y);ctx.scale(size/32,size/32);ctx.translate(-16,-16);
  ctx.fillStyle=palette.coral;ctx.beginPath();ctx.arc(16,16,14,0,Math.PI*2);ctx.fill();
  const d=time%4.3,blink=d>3.9&&d<4.1?Math.max(.1,Math.abs(d-4)/.1):1;
  for(const part of faces.get(name)){
    ctx.save();
    if(part.eye){ctx.translate(0,14*(1-blink));ctx.scale(1,blink)}
    ctx.fillStyle=ctx.strokeStyle=palette.ink;
    ctx.fill(part.path);
    if(part.stroke){ctx.lineWidth=part.stroke;ctx.lineJoin=ctx.lineCap='round';ctx.stroke(part.path)}
    ctx.restore();
  }
  ctx.restore();
}
function font(ctx,size,weight=500){
  ctx.font=weight+' '+size+'px Geist,Arial,sans-serif';
  ctx.letterSpacing=(-size*.035)+'px';
}
function lines(ctx,text,width,size){
  font(ctx,size);
  const result=[];
  for(const paragraph of text.split('\n')){
    let line='';
    for(const word of paragraph.split(/\s+/).filter(Boolean)){
      const next=line?line+' '+word:word;
      if(line && ctx.measureText(next).width>width){result.push(line);line=word}
      else line=next;
    }
    if(line)result.push(line);
  }
  return result;
}
function copy(ctx,text,y,start,min,maxHeight,color){
  let rows,size;
  for(size=start;size>=min;size-=2){
    rows=lines(ctx,text,880,size);
    if(rows.length*size*1.15<=maxHeight && rows.every(line=>ctx.measureText(line).width<=880))break;
  }
  if(size<min)throw Error('Shorten the scene copy to fit the video.');
  font(ctx,size);
  ctx.fillStyle=color;ctx.textAlign='center';ctx.textBaseline='top';
  rows.forEach((line,index)=>ctx.fillText(line,540,y+index*size*1.15));
  return rows.length*size*1.15;
}
export function timeline(scenes,voice){
  if(voice){
    if(voice.cues.length!==scenes.length)throw Error('Generate narration again after changing scenes.');
    return {cues:voice.cues,duration:voice.duration};
  }
  const cues=[];let duration=0;
  for(const scene of scenes){cues.push(duration);duration+=Number(scene.seconds)||5}
  if(duration>60)throw Error('Keep the video under sixty seconds.');
  return {cues,duration};
}
export function drawVideoFrame(canvas,scenes,timing,time,reduced=false){
  const ctx=canvas.getContext('2d');
  if(canvas.width!==1080)canvas.width=1080;
  if(canvas.height!==1920)canvas.height=1920;
  let index=0;
  timing.cues.forEach((cue,i)=>{if(cue<=time)index=i});
  const scene=scenes[index],elapsed=Math.max(0,time-timing.cues[index]);
  const dark=scene.color==='ink',foreground=dark?'#fff':palette.ink,muted=dark?'#e3ddd6':palette.muted;
  ctx.fillStyle=palette[scene.color] || palette.paper;ctx.fillRect(0,0,1080,1920);
  face(ctx,118,250,64,'default',0);
  font(ctx,48,600);ctx.fillStyle=foreground;ctx.textAlign='left';ctx.textBaseline='middle';
  ctx.fillText('Ezzy.',164,252);
  ctx.strokeStyle=dark?'#57524c':palette.line;ctx.lineWidth=2;
  for(const y of [308,1640]){ctx.beginPath();ctx.moveTo(88,y);ctx.lineTo(992,y);ctx.stroke()}
  ctx.save();
  ctx.globalAlpha=reduced || index===0?1:ease(elapsed/.28);
  ctx.translate(0,reduced || index===0?0:18*(1-ease(elapsed/.35)));
  ctx.fillStyle=palette.coral;ctx.beginPath();ctx.arc(101,380,6,0,Math.PI*2);ctx.fill();
  font(ctx,30);ctx.fillStyle=muted;ctx.textAlign='left';
  ctx.fillText(scene.label,124,380);
  if(window.ProductVisuals?.layouts.includes(scene.layout)){
    const height=copy(ctx,scene.headline,455,98,64,270,foreground);
    const bodyY=480+height;
    const bodyHeight=copy(ctx,scene.body,bodyY,40,30,150,muted);
    const screenshotY=bodyY+bodyHeight+35;
    const source=window.ProductVisuals.draw(ctx,{layout:scene.layout,screen:scene.screen || 'strength',
      x:88,y:screenshotY,width:904,height:1565-screenshotY});
    font(ctx,24,400);ctx.fillStyle=muted;ctx.textAlign='left';ctx.textBaseline='middle';
    ctx.fillText(source,88,1605);
  }else{
  face(ctx,540,650+(reduced?0:Math.sin(time*1.4)*6),270,scene.expression,time);
  const height=copy(ctx,scene.headline,900,106,66,370,foreground);
  copy(ctx,scene.body,Math.max(1190,940+height),44,32,275,muted);
  }
  ctx.restore();
  font(ctx,34);ctx.fillStyle=muted;ctx.textAlign='left';ctx.textBaseline='middle';
  ctx.fillText('meetezzy.com',88,1700);
  font(ctx,28);ctx.textAlign='right';
  ctx.fillText((index+1)+' / '+scenes.length,992,1700);
}
let library;
export async function renderMp4(canvas,scenes,timing,audioBuffer,{progress=()=>{},signal}={}){
  if(window.ProductVisuals)await window.ProductVisuals.ready;
  library ||= await import('./vendor/mediabunny-1.66.8.mjs');
  const {Output,Mp4OutputFormat,BufferTarget,CanvasSource,AudioBufferSource,Quality,canEncodeVideo,canEncodeAudio}=library;
  if(!await canEncodeVideo('avc',{width:1080,height:1920})) throw Error('This browser cannot export H.264 video. Open Social Studio in a current Chrome or Safari browser.');
  if(audioBuffer && !await canEncodeAudio('aac',{sampleRate:audioBuffer.sampleRate,numberOfChannels:audioBuffer.numberOfChannels}))
    throw Error('This browser cannot encode the narration as AAC. Try a current Chrome or Safari browser.');
  await document.fonts.load('500 106px Geist');
  await document.fonts.load('600 48px Geist');
  const output=new Output({format:new Mp4OutputFormat({fastStart:'in-memory'}),target:new BufferTarget()});
  const video=new CanvasSource(canvas,{codec:'avc',quality:new Quality({bitrate:4500000}),keyFrameInterval:2});
  output.addVideoTrack(video,{frameRate:30});
  let audio;
  if(audioBuffer){
    audio=new AudioBufferSource({codec:'aac',quality:new Quality({bitrate:128000})});
    output.addAudioTrack(audio);
  }
  try{
    await output.start();
    // Feed both tracks concurrently so the muxer can release buffered packets.
    const sound=audio?(async()=>{await audio.add(audioBuffer);audio.close()})():Promise.resolve();
    const frames=Math.ceil(timing.duration*30);
    const picture=(async()=>{
      for(let i=0;i<frames;i++){
        if(signal?.aborted)throw Error('Export canceled.');
        drawVideoFrame(canvas,scenes,timing,i/30);
        await video.add(i/30,1/30);
        if(i%15===0){progress(i/frames);await new Promise(resolve=>setTimeout(resolve,0))}
      }
      video.close();
    })();
    await Promise.all([sound,picture]);
    await output.finalize();
    progress(1);
    return new Blob([output.target.buffer],{type:'video/mp4'});
  }catch(error){await output.cancel().catch(()=>{});throw error}
}
