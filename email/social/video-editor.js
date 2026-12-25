import {reelRecovery} from './reel-recovery.js?v=1';
import {videoTemplates as presets,cleanScenes} from './video-templates.js?v=d530a450';
import {drawVideoFrame,timeline,renderMp4} from './video-render.js?v=ce1a15d5';

import {installVideoPlayback} from './video-playback.js?v=6e438883';

const videoTemplates=[...presets,...launchPlan.videos];
const $=id=>document.getElementById(id);
const clone=value=>structuredClone(value);
const message=text=>{$('videoMessage').textContent=text};
let scenes=clone(videoTemplates[0].scenes),voice=null,voiceUrl,outputUrl,rendered,renderController,busy=false;
let version=0,position=0,playing=false,frame,started,dirty=false,selectedTemplate='intro';
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
async function call(op,params={}){
  const response=await fetch('/api/admin',{method:'POST',
    headers:{'Content-Type':'application/json','x-admin-session':localStorage.getItem('ezzy_admin_session') || ''},
    body:JSON.stringify({action:'instagram',op,...params})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error || 'Please try again.');
  return result;
}
function node(tag,text){const element=document.createElement(tag);element.textContent=text;return element}
function spokenKey(){return JSON.stringify(scenes.map(s=>s.spoken.trim()))}
function currentTiming(){return timeline(scenes,voice?.key===spokenKey()?voice:null)}
function stop(){
  playing=false;cancelAnimationFrame(frame);$('videoNarration').pause();$('videoPlay').textContent='Play preview';
}
const playback=installVideoPlayback(document,{stopPreview:stop});
function paint(){
  if(busy)return;
  try{
    const timing=currentTiming();
    position=Math.min(position,timing.duration);
    drawVideoFrame($('videoCanvas'),scenes,timing,position,reduced);
    $('videoDuration').textContent=Math.round(timing.duration)+' seconds'+(voice?' · Narrated':' · Silent');
    $('videoSeek').max=timing.duration;$('videoSeek').value=position;
  }catch(error){message(error.message)}
}
const recovery=reelRecovery({status:$('recoveryStatus'),open:async record=>{
  if(!await loadReel(record.post))return false;
  document.dispatchEvent(new CustomEvent('reel-recovered',{detail:{at:record.at}}));
  return true;
}});
function checkpoint(){
  if(!busy)recovery.save(snapshotReel(),$('videoDate').value);
}
function invalidate(edited=true){
  version++;dirty=true;playback.pauseAll();rendered=null;
  $('videoResult').removeAttribute('src');$('videoResult').load();
  if(outputUrl){URL.revokeObjectURL(outputUrl);outputUrl=null}$('videoReview').disabled=true;
  $('videoDownload').hidden=$('videoResult').hidden=true;
  if(voice && voice.key!==spokenKey())clearVoice();
  if(edited)checkpoint();
  position=0;paint();
}
function clearVoice(){
  if(voice)recovery.begin();
  voice=null;if(voiceUrl)URL.revokeObjectURL(voiceUrl);voiceUrl=null;
  $('videoNarration').removeAttribute('src');$('videoNarration').hidden=$('videoClearVoice').hidden=$('videoDownloadNarration').hidden=true;
  $('videoDownloadNarration').removeAttribute('href');
  $('voiceStatus').textContent='No narration. Preview and export work silently.';
}
async function decode(bytes){
  const context=new AudioContext();
  try{return await context.decodeAudioData(bytes.slice(0))}
  finally{await context.close()}
}
async function attachVoice(record,takeId){
  const audioBuffer=await decode(record.bytes);
  if(audioBuffer.duration>60)throw Error('Use narration under sixty seconds.');
  recovery.begin(takeId);
  voice={...record,source:record.source || (typeof record.type==='string'?'upload':'elevenlabs'),duration:Math.max(record.duration,audioBuffer.duration),audioBuffer};
  if(voiceUrl)URL.revokeObjectURL(voiceUrl);
  voiceUrl=URL.createObjectURL(new Blob([record.bytes],{type:record.type || 'audio/mpeg'}));
  $('videoNarration').src=voiceUrl;
  $('videoNarration').hidden=$('videoClearVoice').hidden=$('videoDownloadNarration').hidden=false;
  $('videoDownloadNarration').href=voiceUrl;
  $('videoDownloadNarration').download=record.type?.includes('wav')?'ezzy-narration.wav':record.type?.includes('mp4')?'ezzy-narration.m4a':'ezzy-narration.mp3';
  $('voiceStatus').textContent=voice.source==='elevenlabs' && voice.settingsVersion!=='continuous-v3'?
    'This recording uses the earlier narration settings. Listen before exporting. Generating a new take uses credits.':
    'Narration loaded. Listen and preview before exporting.';
}
function field(scene,key,label,max,tag='textarea'){
  const wrapper=node('label',label);
  const input=document.createElement(tag);
  input.value=scene[key] || '';input.maxLength=max;
  if(tag==='textarea')input.rows=key==='spoken'?3:2;
  input.oninput=()=>{scene[key]=input.value;invalidate()};
  wrapper.append(input);return wrapper;
}
function sceneEditor(){
  $('videoScenes').replaceChildren();
  scenes.forEach((scene,index)=>{
    const card=document.createElement('details');card.className='video-scene';card.open=index===0;
    card.append(node('summary','Scene '+(index+1)),
      field(scene,'label','Section label',40,'input'),
      field(scene,'headline','On-screen headline',100),
      field(scene,'body','Supporting copy',220),
      field(scene,'spoken','Spoken script',280));
    const layoutLabel=node('label','Visual layout'),layoutSelect=document.createElement('select');
    for(const [value,label] of [['closeup','Chat close-up'],['mobile','Mobile screenshot'],['desktop','Web screenshot'],['devices','Mobile + web'],['portrait','Original portrait']])
      layoutSelect.add(new Option(label,value));
    layoutSelect.value=scene.layout || 'portrait';
    layoutSelect.onchange=()=>{scene.layout=layoutSelect.value;sceneEditor();invalidate()};
    layoutLabel.append(layoutSelect);
    const screenLabel=node('label','Product screenshot'),screenSelect=document.createElement('select');
    for(const item of ProductVisuals.list())screenSelect.add(new Option(item.name,item.id));
    screenSelect.value=scene.screen || 'strength';
    screenSelect.onchange=()=>{scene.screen=screenSelect.value;invalidate()};
    screenLabel.append(screenSelect);
    screenLabel.hidden=!ProductVisuals.layouts.includes(scene.layout);
    const uploadLabel=node('label','Upload your mobile or web screenshot'),upload=document.createElement('input');
    upload.type='file';upload.accept='image/png,image/jpeg,image/webp';
    upload.onchange=async()=>{
      try{scene.screen=await ProductVisuals.upload(upload.files[0]);scene.layout ||= 'closeup';sceneEditor();invalidate()}
      catch(error){message(error.message)}
    };
    uploadLabel.append(upload);uploadLabel.hidden=screenLabel.hidden;
    const colorLabel=node('label','Background'),colorSelect=document.createElement('select');
    for(const [value,label] of [['paper','Warm white'],['blush','Blush'],['ink','Ink']])colorSelect.add(new Option(label,value));
    colorSelect.value=scene.color || 'paper';colorSelect.onchange=()=>{scene.color=colorSelect.value;invalidate()};
    colorLabel.append(colorSelect);
    const expression=node('label','Expression'),select=document.createElement('select');
    for(const name of window.EzzyArt.names)select.add(new Option(name[0].toUpperCase()+name.slice(1),name));
    select.value=scene.expression;select.onchange=()=>{scene.expression=select.value;invalidate()};expression.append(select);expression.hidden=ProductVisuals.layouts.includes(scene.layout);
    const timing=node('label','Seconds without generated narration'),seconds=document.createElement('input');
    seconds.type='number';seconds.min='2';seconds.max='15';seconds.value=scene.seconds || 5;
    seconds.onchange=()=>{scene.seconds=Math.max(2,Math.min(15,Number(seconds.value)||5));invalidate()};timing.append(seconds);
    const actions=node('div','');actions.className='igbar';
    for(const [text,direction] of [['Move up',-1],['Move down',1]]){
      const button=node('button',text);button.disabled=index+direction<0 || index+direction>=scenes.length;
      button.onclick=()=>{[scenes[index],scenes[index+direction]]=[scenes[index+direction],scenes[index]];sceneEditor();invalidate()};
      actions.append(button);
    }
    const remove=node('button','Remove scene');remove.disabled=scenes.length<=2;
    remove.onclick=()=>{scenes.splice(index,1);sceneEditor();invalidate()};
    actions.append(remove);card.append(layoutLabel,screenLabel,uploadLabel,colorLabel,expression,timing,actions);$('videoScenes').append(card);
  });
  $('videoAdd').disabled=scenes.length>=8;
}
$('videoAdd').onclick=()=>{
  if(scenes.length>=8)return;
  scenes.push({label:'Your next step',headline:'What comes next?',body:'',spoken:'',expression:'encouraging',layout:'closeup',screen:'strength',color:'paper',seconds:5});
  sceneEditor();invalidate();
};
$('videoPlay').onclick=async()=>{
  if(playing){playback.pauseAll();return}
  playback.pauseAll();
  let timing;try{timing=currentTiming()}catch(error){message(error.message);return}
  if(position>=timing.duration)position=0;
  playing=true;started=performance.now()-position*1000;$('videoPlay').textContent='Pause preview';
  if(voice){$('videoNarration').currentTime=Math.min(position,voice.audioBuffer.duration);await $('videoNarration').play()}
  function tick(now){
    if(!playing)return;
    position=voice && !$('videoNarration').ended?$('videoNarration').currentTime:(now-started)/1000;
    paint();
    if(position>=timing.duration){stop();position=0;paint();return}
    frame=requestAnimationFrame(tick);
  }
  frame=requestAnimationFrame(tick);
};
$('videoSeek').oninput=()=>{stop();position=Number($('videoSeek').value);paint()};
new MutationObserver(()=>{if($('video').hidden)playback.pauseAll()}).observe($('video'),{attributes:true,attributeFilter:['hidden']});
$('videoVoice').onchange=()=>{if(voice){stop();clearVoice();invalidate();message('Voice changed. Generate narration to hear the selected voice.')}};
$('videoClearVoice').onclick=()=>{stop();clearVoice();invalidate()};
$('videoAudio').onchange=async()=>{
  const file=$('videoAudio').files[0];if(!file)return;
  try{
    if(file.size>12*1024*1024)throw Error('Use a narration file under 12 MB.');
    const bytes=await file.arrayBuffer(),audioBuffer=await decode(bytes);
    const cues=scenes.map((_,i)=>i*audioBuffer.duration/scenes.length);
    await attachVoice({bytes,type:file.type,key:spokenKey(),cues,duration:Math.max(3,Math.min(60,audioBuffer.duration+.6))});
    invalidate();
    $('voiceStatus').textContent='Uploaded narration. Scenes are spaced evenly across the audio. Review the timing before export.';
  }catch(error){message(error.message)}
  finally{$('videoAudio').value=''}
};
async function loadVoices(){
  const result=await call('videoVoices');
  if(!result.configured){$('voiceStatus').textContent='ElevenLabs is not configured. You can preview and export silently or upload narration.';return}
  const selected=$('videoVoice').value,selectedLabel=$('videoVoice').selectedOptions[0]?.textContent;
  $('videoVoice').replaceChildren(new Option('Choose a voice when you’re ready',''));
  for(const item of result.voices)$('videoVoice').add(new Option(item.name,item.id));
  if(selected){
    if(!result.voices.some(v=>v.id===selected))$('videoVoice').add(new Option(selectedLabel || 'Saved voice selection',selected));
    $('videoVoice').value=selected;
  }
  $('voiceStatus').textContent=voice?'Voice list updated. Your saved narration is still loaded.':'Choose a voice, then generate narration. This uses your ElevenLabs credits.';
}
$('videoLoadVoices').onclick=async()=>{
  try{await loadVoices()}catch(error){$('voiceStatus').textContent=error.message}
};
$('videoGenerateVoice').onclick=async()=>{
  if(!$('videoVoice').value)return message('Select an ElevenLabs voice first.');
  const button=$('videoGenerateVoice'),key=spokenKey(),selectedVoice=$('videoVoice').value;
  button.disabled=$('videoVoice').disabled=true;button.textContent='Generating narration…';playback.pauseAll();
  try{
    cleanScenes(scenes);
    const original=snapshotReel(),at=$('videoDate').value;
    const result=await call('videoVoiceover',{voiceId:selectedVoice,lines:scenes.map(s=>s.spoken)});
    const bytes=Uint8Array.from(atob(result.audio),c=>c.charCodeAt(0)).buffer;
    const recording={bytes,key,cues:result.cues,duration:result.duration,source:'elevenlabs',settingsVersion:result.settingsVersion,voiceId:result.voiceId};
    // Preserve the paid response before attempting playback, even if the user switched drafts.
    const takeId=crypto.randomUUID();
    const kept=await recovery.save({...original,voice:recording},at,takeId);
    if(key!==spokenKey())throw Error(kept?'The script changed. Find this take in Recover Reel edits.':'The script changed and recovery storage failed. Check ElevenLabs history.');
    await attachVoice(recording,takeId);
    invalidate();$('voiceStatus').textContent='Narration ready. Listen and preview before exporting.';
  }catch(error){message(error.message)}
  finally{button.disabled=$('videoVoice').disabled=false;button.textContent='Generate narration · uses credits'}
};
$('videoExport').onclick=async()=>{
  if(busy)return;
  let timing;try{cleanScenes(scenes);timing=currentTiming()}catch(error){message(error.message);return}
  playback.pauseAll();busy=true;
  const source=clone(scenes),audioBuffer=voice?.audioBuffer,revision=version;
  renderController=new AbortController();
  $('videoStopExport').hidden=$('videoProgress').hidden=false;
  $('videoExport').disabled=true;
  // Keep edits frozen so exported frames always match the reviewed script.
  for(const input of $('videoScenes').querySelectorAll('input,textarea,select,button'))input.disabled=true;
  $('videoAdd').disabled=$('videoTemplate').disabled=$('videoGenerateVoice').disabled=$('videoAudio').disabled=true;
  message('Exporting MP4. Keep this tab open.');
  try{
    cleanScenes(source);
    rendered=await renderMp4($('videoCanvas'),source,timing,audioBuffer,{
      signal:renderController.signal,progress:value=>{$('videoProgress').value=value}
    });
    if(revision!==version)throw Error('The video changed. Export again.');
    if(outputUrl)URL.revokeObjectURL(outputUrl);
    outputUrl=URL.createObjectURL(rendered);
    $('videoResult').src=$('videoDownload').href=outputUrl;
    $('videoDownload').download='ezzy-reel.mp4';
    $('videoResult').hidden=$('videoDownload').hidden=false;
    $('videoReview').disabled=false;
    message('MP4 ready. Play the finished video before publishing or scheduling.');
  }catch(error){rendered=null;message(error.message)}
  finally{
    busy=false;$('videoExport').disabled=false;$('videoStopExport').hidden=true;
    $('videoAdd').disabled=$('videoTemplate').disabled=$('videoGenerateVoice').disabled=$('videoAudio').disabled=false;
    sceneEditor();paint();
  }
};
$('videoStopExport').onclick=()=>renderController?.abort();
$('videoReview').onclick=()=>{
  if(!rendered)return;
  playback.pauseAll();
  $('videoReview').disabled=true;
  document.dispatchEvent(new CustomEvent('ezzy-video-ready',{detail:{
    blob:rendered,caption:$('videoCaption').value,complete:()=>{$('videoReview').disabled=!rendered}
  }}));
};
// IndexedDB keeps saved scripts and their voiceover together without localStorage's small size cap.
function db(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('ezzy_video_drafts',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts',{keyPath:'name'});
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Video draft storage is unavailable.'));
  });
}
async function drafts(operation,value){
  const database=await db();
  try{return await new Promise((resolve,reject)=>{
    const transaction=database.transaction('drafts',operation==='all'?'readonly':'readwrite'),store=transaction.objectStore('drafts');
    const request=operation==='all'?store.getAll():operation==='save'?store.put(value):store.delete(value);
    let result;request.onsuccess=()=>{result=request.result};
    transaction.oncomplete=()=>resolve(result);transaction.onerror=()=>reject(Error('Unable to save video drafts in this browser.'));
  })}finally{database.close()}
}
let saved=[];
async function menu(selected='intro'){
  try{saved=await drafts('all')}catch{saved=[];message('Saved drafts are unavailable in this browser. You can still edit and export.')}
  $('videoTemplate').replaceChildren();
  const starters=document.createElement('optgroup');starters.label='Starter videos';
  const reusable=document.createElement('optgroup');reusable.label='Reusable templates';
  for(const item of launchPlan.videos)reusable.append(new Option(item.name,item.id));
  $('videoTemplate').append(reusable);
  for(const item of presets)starters.append(new Option(item.name,item.id));
  $('videoTemplate').append(starters);
  if(saved.length){
    const group=document.createElement('optgroup');group.label='Saved video drafts';
    saved.forEach((item,index)=>group.append(new Option(item.name,'draft:'+index)));
    $('videoTemplate').append(group);
  }
  $('videoTemplate').value=selected;$('videoDelete').hidden=!selected.startsWith('draft:');
}
$('videoCaption').oninput=()=>{dirty=true;checkpoint()};
$('videoDate').onchange=checkpoint;
$('videoTemplate').onchange=async()=>{
  if(busy)return;
  if(dirty && !confirm('Replace your unsaved video edits?')){$('videoTemplate').value=selectedTemplate;return}
  resetProposal();stop();clearVoice();recovery.begin();
  try{
    const id=$('videoTemplate').value;
    if(id.startsWith('draft:')){
      const item=saved[Number(id.slice(6))];scenes=clone(item.scenes);$('videoCaption').value=item.caption;
      if(item.voice)await attachVoice(item.voice);
      if(item.voiceId && ![...$('videoVoice').options].some(option=>option.value===item.voiceId))
        $('videoVoice').add(new Option('Saved voice selection',item.voiceId));
      $('videoVoice').value=item.voiceId || '';
    }else{
      scenes=clone(videoTemplates.find(item=>item.id===id).scenes);$('videoCaption').value='';
    }
    $('videoDelete').hidden=!id.startsWith('draft:');sceneEditor();invalidate(false);dirty=false;selectedTemplate=id;message('');
  }catch(error){message(error.message)}
};
$('videoSave').onclick=async()=>{
  if(busy)return;
  const name=prompt('Video draft name',scenes[0]?.headline)?.trim();if(!name)return;
  try{
    cleanScenes(scenes);
    if(saved.some(d=>d.name===name) && !confirm('Replace this saved video draft?'))return;
    await drafts('save',{name,scenes:clone(scenes),caption:$('videoCaption').value,voiceId:$('videoVoice').value,
      voice:voice?{source:voice.source,settingsVersion:voice.settingsVersion,voiceId:voice.voiceId,bytes:voice.bytes,key:voice.key,cues:voice.cues,duration:voice.duration,type:voice.type}:null});
    await menu();selectedTemplate='draft:'+saved.findIndex(item=>item.name===name);$('videoTemplate').value=selectedTemplate;$('videoDelete').hidden=false;dirty=false;
    message('Video draft and narration saved in this browser.');
  }catch(error){message(error.message)}
};
$('videoDelete').onclick=async()=>{
  const item=saved[Number($('videoTemplate').value.slice(6))];
  if(!item || !confirm('Delete this video draft?'))return;
  try{await drafts('delete',item.name);await menu();selectedTemplate='intro';dirty=true;message('Saved draft deleted. Your current scene edits remain open.')}
  catch(error){message(error.message)}
};
sceneEditor();
document.fonts.ready.then(paint);
ProductVisuals.ready.then(()=>{sceneEditor();paint()});
const ready=menu().catch(error=>message(error.message));
async function loadReel(entry){
  await ready;
  if(busy)throw Error('Finish the current export before opening another Reel.');
  if(dirty && !confirm('Replace your unsaved video edits?'))return false;
  resetProposal();stop();clearVoice();recovery.begin();
  scenes=clone(entry.scenes);
  $('videoCaption').value=entry.caption;
  const voiceId=entry.voice?.voiceId || entry.voiceId;
  if(voiceId){
    if(![...$('videoVoice').options].some(v=>v.value===voiceId))$('videoVoice').add(new Option('Saved voice selection',voiceId));
    $('videoVoice').value=voiceId;
  }
  if(entry.voice)await attachVoice(entry.voice);
  $('videoTemplate').value=selectedTemplate=videoTemplates.some(t=>t.id===entry.id)?entry.id:'blank';
  $('videoDelete').hidden=true;
  sceneEditor();invalidate(false);dirty=false;message('');
  return true;
}
// Rendering helpers are also used by the explicit browser export regression test.
function snapshotReel(){
  if(busy)throw Error('Wait for the MP4 export to finish.');
  const recording=voice?{...voice}:null;
  if(recording)delete recording.audioBuffer;
  return clone({id:selectedTemplate,scenes,voiceId:$('videoVoice').value,caption:$('videoCaption').value,voice:recording});
}
async function renderPlanned(entry,options){
  cleanScenes(entry.scenes);
  const audio=entry.voice?await decode(entry.voice.bytes):null;
  return renderMp4(document.createElement('canvas'),entry.scenes,timeline(entry.scenes,entry.voice),audio,options);
}
window.EzzyVideo={snapshotReel,renderPlanned,loadReel,renderMp4,drawVideoFrame,timeline,videoTemplates};

// Keep the proposal separate from the editable Reel, its audio and any Planner record.
let proposal,requestId=0;
function resetProposal(){
  requestId++;
  proposal=null;
  $('reelFrames').replaceChildren();
  $('reelProposal').hidden=true;
  $('reelStatus').textContent='';
}
$('reelBrief').oninput=resetProposal;
$('discardReel').onclick=resetProposal;
$('draftReel').onclick=async()=>{
  const brief=$('reelBrief').value.trim();
  if(!brief){$('reelStatus').textContent='Describe your idea first.';$('reelBrief').focus();return}
  if($('draftReel').disabled)return;
  const id=++requestId;
  $('draftReel').disabled=true;
  $('reelStatus').textContent='Drafting three scenes and a caption…';
  try{
    const next=await call('reelDraft',{brief});
    await document.fonts.ready;
    if(id!==requestId)return;
    cleanScenes(next.scenes);
    const timing=timeline(next.scenes);
    const cards=next.scenes.map((scene,i)=>{
      const card=node('article',''),canvas=node('canvas',''),info=node('div','');
      drawVideoFrame(canvas,next.scenes,timing,timing.cues[i],true);
      canvas.setAttribute('aria-label',[scene.label,scene.headline,scene.body].join(' '));
      info.append(node('strong','Scene '+(i+1)+' · '+scene.seconds+'s'),node('p',scene.headline),node('p',scene.body));
      card.append(canvas,info);return card;
    });
    $('proposedScript').textContent=next.scenes.map(s=>s.spoken).join(' ');
    $('reelFrames').replaceChildren(...cards);
    $('reelProposedCaption').textContent=next.caption;
    proposal=next;
    $('reelProposal').hidden=false;
    $('reelStatus').textContent='Preview only. Using these scenes replaces the open scenes, caption and narration in the editor. Saved drafts stay intact.';
  }catch(error){if(id===requestId)$('reelStatus').textContent=error.message}
  finally{$('draftReel').disabled=false}
};
$('applyReel').onclick=()=>{
  if(!proposal || busy || $('draftReel').disabled)return;
  if((dirty || voice) && !confirm('Replace your current edits, caption and narration with this draft?'))return;
  stop();clearVoice();recovery.begin();
  scenes=clone(proposal.scenes);
  $('videoCaption').value=proposal.caption;
  selectedTemplate=$('videoTemplate').value='blank';
  $('videoDelete').hidden=true;
  resetProposal();
  $('launchHint').textContent='';
  sceneEditor();invalidate();
  for(const card of $('videoScenes').children)card.open=true;
  $('reelStatus').textContent=$('videoDateLabel').hidden?
    'Edit the scenes below. Add to plan lets you pick a date and time.':'Edit the scenes and date below, then save changes in Planner.';
  message('Draft only. Review & schedule in Planner when ready.');
};

// Bars are editable cut points only. Audio generation receives the words between them.
const scriptDialog=$('scriptDialog'),scriptBox=$('fullScript'),scriptStatus=$('scriptStatus');
let scriptRevision=0,openedAt;
function resetScript(){
  scriptRevision++;
  scriptBox.value=scenes.map(s=>s.spoken.trim()).join(' | ');
  scriptStatus.textContent='';
}
function readScript(complete){
  const lines=scriptBox.value.split('|').map(line=>line.trim().replace(/\s+/g,' '));
  if(lines.length!==scenes.length)throw Error('Keep '+(scenes.length-1)+' cut marks (|) for '+scenes.length+' scenes.');
  if(complete && lines.some(s=>!s))throw Error('Add words between each pair of cut marks.');
  if(lines.some(s=>s.length>280) || (complete && lines.join(' ').length>1200))
    throw Error('Keep each section under 281 characters and the whole script within 1,200.');
  return lines;
}
$('editScript').onclick=()=>{
  if(busy)return message('Finish exporting before editing the voiceover.');
  playback.pauseAll();
  openedAt=version;
  resetScript();
  $('cutHelp').textContent='Read this as one thought. Each | changes the picture without adding a pause. Keep '+(scenes.length-1)+' marks for '+scenes.length+' scenes.';
  scriptDialog.showModal();
};
$('cancelScript').onclick=()=>scriptDialog.close();
scriptDialog.onclose=()=>{scriptRevision++};
scriptBox.oninput=()=>{scriptRevision++;scriptStatus.textContent=''};
$('resetScript').onclick=resetScript;
$('smoothScript').onclick=async()=>{
  const revision=++scriptRevision;
  try{
    const lines=readScript(false);
    const source=scenes.map(({headline,body},i)=>({headline,body,spoken:lines[i]}));
    $('smoothScript').disabled=true;
    scriptStatus.textContent='Rewriting as one conversation…';
    const result=await call('reelDraft',{source});
    if(revision!==scriptRevision || !scriptDialog.open)return;
    scriptBox.value=result.lines.join(' | ');
    scriptStatus.textContent='Preview ready. Edit the wording or move the marks before applying.';
  }catch(error){if(revision===scriptRevision)scriptStatus.textContent=error.message}
  finally{$('smoothScript').disabled=false}
};
$('useScript').onclick=()=>{
  try{
    if(busy || version!==openedAt)throw Error('The Reel changed. Reopen the voiceover editor.');
    const lines=readScript(true);
    if(JSON.stringify(lines)===spokenKey()){scriptDialog.close();return}
    if(voice && !confirm('This will remove the old recording from the open edit. Save a video draft first to keep a copy. No audio will be generated. Apply script?'))return;
    stop();
    scenes.forEach((scene,i)=>scene.spoken=lines[i]);
    sceneEditor();invalidate();scriptDialog.close();
    message('Script updated. Generate narration when ready to record this version.');
  }catch(error){scriptStatus.textContent=error.message}
};
