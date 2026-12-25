// Plans are editable local records. Only explicitly confirmed media enters the server queue.
function setupPlanner({panel,call,notice,snapshot,openPost,account}){
  const $=byId,uid=()=>crypto.randomUUID();
  const node=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el};
  const guard=fn=>async event=>{try{await fn(event)}catch(error){notice(error.message)}};
  function button(label,fn){
    const el=node('button',label);el.onclick=guard(fn);return el;
  }
  const local=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const date=d=>local(d).slice(0,10);
  function shift(day,n){
    const d=new Date(day+'T12:00');d.setDate(d.getDate()+n);return date(d);
  }
  const monday=day=>shift(day,-((new Date(day+'T12:00').getDay()+6)%7));
  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  const when=at=>new Date(at).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const kind=p=>p.scenes?'Reel':p.format==='1920'?'Story':'Feed';
  const headline=p=>p.scenes?p.scenes[0].headline:p.values.headline;
  const fresh=(post,at,note='')=>({key:uid(),revision:0,post,at,note});
  let start=monday(date(new Date())),week=[],templates=[],generation=0,dbPromise;
  const weekKey='ezzy_planner_week';
  try{
    const requested=new URL(parent.location.href).searchParams.get('week') || localStorage.getItem(weekKey);
    if(/^\d{4}-\d{2}-\d{2}$/.test(requested))start=monday(requested);
  }catch{/* Keep the current week if browser preferences are unavailable. */}
  function db(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('ezzy_social_planner',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('plans',{keyPath:'key'}).createIndex('period','period');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(Error('Planner storage unavailable. Allow site storage in this browser.'));
    });
    return dbPromise;
  }
  async function records(period){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const request=database.transaction('plans').objectStore('plans').index('period').getAll(period);
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  // Compare revisions inside one transaction, including before starting a network submission.
  async function save(items,remove=false){
    const database=await db();
    await new Promise((resolve,reject)=>{
      const tx=database.transaction('plans','readwrite'),store=tx.objectStore('plans');
      let conflict=false;
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(Error(conflict?'This item changed. Reopen Planner for the latest version.':'Could not save. Check browser storage space.'));
      for(const item of items){
        const request=store.get(item.key);
        request.onsuccess=()=>{
          if((request.result?.revision??0)!==item.revision){conflict=true;tx.abort();return}
          const removedAt=remove?Date.now():null;
          store.put({...item,removedAt,period:remove?'removed':item.at?monday(item.at.slice(0,10)):'templates',revision:item.revision+1});
        };
      }
    });
    items.forEach(item=>item.revision++);
  }
  function example(entry){
    if(entry.scenes)return {id:entry.id,scenes:entry.scenes,caption:entry.caption};
    const {id,headline,body,example,caption}=entry;
    return {template:id,format:id==='demo'?'1350':'1920',caption:caption||'',
      values:{...launchPlan.images[id],headline,body:body||'',example}};
  }
  function artwork(post){
    const c=node('canvas');c.width=1080;c.height=Number(post.format);
    if(post.values.example && Object.values(post.values.example).some(x=>!x.trim()))throw Error('Complete the example conversation first.');
    const error=drawPost(c,post.values);
    if(error)throw Error(error);
    return c;
  }
  const contexts={};
  function context(type,item){
    if(type==='video')recoveredAt='';
    contexts[type]=item;
    const bar=$(type+'Context');bar.hidden=!item;
    $(type+'Plan').textContent=item?.at?'Add another copy':'Add to plan';
    if(type==='video'){
      $('videoDateLabel').hidden=!item?.at;
      $('videoDate').value=item?.at||'';
    }
    if(type==='create')$('review').hidden=!!item;
    else $('videoReview').hidden=!!item;
    if(item)bar.querySelector('strong').textContent=item.at?when(item.at)+' · '+(item.note||'Planned draft'):'Editing template · '+item.name;
  }
  async function edit(item,copy=false){
    const p=item.post,type=p.scenes?'video':'create';
    if(p.scenes){
      if(!await window.EzzyVideo.loadReel(p))return;
    }else{
      if(drafts.has(p.template) && !confirm('Replace the open editor copy? Saved work will stay in Planner and Library.'))return;
      openPost(structuredClone(p));
    }
    panel(type);context(type,copy?null:item);
    $(type+'Plan').scrollIntoView({block:'center'});
  }
  function clearEditor(type){
    context(type,null);
    $('launchHint').textContent='';
  }
  let recoveredAt='';
  document.addEventListener('reel-recovered',event=>{
    clearEditor('video');recoveredAt=event.detail.at||'';panel('video');
    notice('Recovery copy open. Choose Add to plan to save this version to your calendar.');
  });
  const capture=type=>type==='video'?window.EzzyVideo.snapshotReel():structuredClone(snapshot());
  for(const type of ['create','video']){
    $(type+'Plan').onclick=guard(()=>form('add',null,capture(type)));
    $(type+'TemplateSave').onclick=guard(()=>form('template',null,capture(type)));
    $(type+'Detach').onclick=()=>context(type,null);
    $(type+'Update').onclick=guard(async()=>{
      const item=contexts[type];
      if(!item)return;
      const changed={...item,post:capture(type)};
      if(type==='video' && item.at){
        const value=$('videoDate').value;
        if(!value || local(new Date(value))!==value)throw Error('Choose a valid local date and time.');
        changed.at=value;
      }
      await save([changed]);context(type,null);
      start=changed.at?monday(changed.at.slice(0,10)):start;
      panel('planner');notice(item.at?'Plan updated.':'Template updated. Existing posts are unchanged.');
    });
  }
  picker.addEventListener('change',event=>{if(!event.keepPlan)clearEditor('create')});
  $('videoTemplate').addEventListener('change',()=>clearEditor('video'));
  $('launchDay').addEventListener('change',()=>context('video',null));
  function savedMenus(library){
    for(const type of ['create','video']){
      const menu=$(type+'Saved');
      const list=library.filter(item=>type==='video'?!!item.post.scenes:!item.post.scenes);
      $(type+'SavedLabel').hidden=!list.length;
      menu.replaceChildren(new Option('Use a saved template…',''));
      for(const item of list)menu.add(new Option(item.name,item.key));
      menu.onchange=guard(async()=>{
        const template=list.find(t=>t.key===menu.value);
        menu.value='';
        if(template)await edit(template,true);
      });
    }
  }
  records('templates').then(savedMenus).catch(()=>notice('Planner storage is unavailable in this browser.'));
  function renderItem(item){
    const row=node('div');row.className='planRow';
    const copy=node('div');copy.className='planCopy';
    const p=item.post,story=kind(p)==='Story';
    try{
      const preview=p.scenes?node('canvas'):artwork(p);
      if(p.scenes)window.EzzyVideo.drawVideoFrame(preview,p.scenes,window.EzzyVideo.timeline(p.scenes,item.post.voice),0,true);
      row.append(preview);
      if(story && item.at){
        const link=node('a','PNG');link.href=preview.toDataURL();link.download='ezzy-story-'+item.at.slice(0,10)+'.png';row.append(link);
      }
    }catch{copy.append(node('small','Open to check artwork'))}
    copy.append(node('strong',item.name || headline(p) || 'Untitled'));
    const status=item.queue?' · '+item.queue.status:item.done?' · Shared':story?' · Share manually':' · Draft';
    copy.append(node('small',(item.at?item.at.slice(11)+' · ':'')+kind(p)+(item.at?status:'')+(item.note?'\n'+item.note:'')));
    row.append(copy);
    if(item.queue){
      row.append(button('View queue',()=>panel('scheduled')));
      if(item.queue.status==='Check queue')row.append(button('Check status',async()=>{
        if(account().id!==item.queue.accountId)throw Error('Reconnect the original Instagram account.');
        const {items}=await call('schedules');
        const queued=items.find(x=>x.id===item.queue.id);
        if(queued && queued.status!=='canceled'){
          await save([{...item,queue:{...item.queue,status:queued.status}}]);
        }else{
          if(!queued && !confirm('No match in the recent queue. Check Instagram and Scheduled Content first. Return this item to drafts only if you are sure it was never scheduled.'))return;
          await save([{...item,queue:null}]);
        }
        await refresh();
      }));
    }else{
      if(!item.at)row.append(button('Use',()=>edit(item,true)));
      row.append(button('Edit',()=>edit(item)));
      if(item.at){
        row.append(button('Move / notes',()=>form('move',item)));
        if(story)row.append(button(item.done?'Undo shared':'Mark shared',async()=>{
          await save([{...item,done:!item.done}]);await refresh();
        }));
      }else row.append(button('Rename',()=>form('template',item,item.post)));
      row.append(button('Remove',async()=>{
        if(!confirm('Remove this '+(item.at?'planned item':'template')+'?'))return;
        await save([item],true);await refresh();
      }));
    }
    return row;
  }
  $('trashClose').onclick=()=>$('trashDialog').close();
  $('openTrash').onclick=guard(async()=>{
    const removed=await records('removed'),list=$('trashList');
    list.textContent=removed.length?'':'No removed items in this browser.';
    for(const item of removed.sort((a,b)=>b.removedAt-a.removedAt)){
      const row=node('div');row.className='entry';
      const detail=item.at?when(item.at)+' · '+headline(item.post):item.name;
      row.append(node('span',detail),button('Restore',async()=>{
        try{
          await save([item]);
          $('trashDialog').close();
          if(item.at)start=monday(item.at.slice(0,10));
          await refresh();notice('Restored. Nothing was scheduled.');
        }catch(error){row.append(node('small',error.message))}
      }));
      list.append(row);
    }
    $('trashDialog').showModal();
  });
  async function drawWeek(){
    const request=++generation;
    $('weekDays').replaceChildren();$('myTemplates').replaceChildren();
    $('reviewWeek').disabled=$('copyWeek').disabled=true;
    const [items,library]=await Promise.all([records(start),records('templates'),ProductVisuals.ready,document.fonts.ready]);
    if(request!==generation)return;
    if(items.some(i=>i.queue && i.queue.accountId===account().id)){
      try{
        const response=await call('schedules');
        if(request!==generation)return;
        for(const item of items.filter(i=>i.queue)){
          const match=response.items.find(row=>row.id===item.queue.id);
          if(match?.status==='canceled'){
            item.queue=null;await save([item]);
          }else if(match)item.queue.status=match.status;
        }
      }catch{notice('Could not refresh queue status. Check Scheduled Content before rescheduling.')}
    }
    if(request!==generation)return;
    week=items.sort((a,b)=>a.at.localeCompare(b.at));
    templates=library.sort((a,b)=>a.name.localeCompare(b.name));
    savedMenus(templates);
    try{localStorage.setItem(weekKey,start)}catch{/* Calendar still works without preferences. */}
    $('weekDate').value=start;
    const pretty=day=>new Date(day+'T12:00').toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'});
    $('weekRange').textContent=pretty(start)+' – '+pretty(shift(start,6));
    const candidates=week.filter(i=>!i.queue && kind(i.post)!=='Story');
    $('reviewWeek').disabled=!candidates.length;
    $('copyWeek').disabled=!week.length;
    $('weekSummary').textContent=week.length?week.length+' planned · '+candidates.length+' available for review · '+zone:'Choose any day to add a post, or start with an example week below. Times in '+zone+'.';
    for(let i=0;i<7;i++){
      const day=shift(start,i),row=node('div'),list=node('div');
      row.className='planDay'+(day===date(new Date())?' today':'');
      const title=new Date(day+'T12:00').toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
      const add=button('+ Add',()=>form('choose',null,null,day));
      add.setAttribute('aria-label','Add to '+title);
      for(const item of week.filter(x=>x.at.startsWith(day)))list.append(renderItem(item));
      row.append(node('strong',title),list,add);$('weekDays').append(row);
    }
    $('myTemplates').replaceChildren(...templates.map(renderItem));
  }
  const refresh=guard(drawWeek);
  function go(day){start=monday(day);return refresh()}
  $('weekDate').onchange=()=>{if($('weekDate').value)go($('weekDate').value)};
  $('prevWeek').onclick=()=>go(shift(start,-7));
  $('nextWeek').onclick=()=>go(shift(start,7));
  $('thisWeek').onclick=()=>go(date(new Date()));
  $('copyWeek').onclick=()=>form('copy');
  launchPlan.weeks.forEach((w,i)=>$('exampleWeek').add(new Option(w.topic,String(i+1))));
  $('importWeek').onclick=guard(async()=>{
    if(week.length && !confirm('Add five example drafts alongside the existing plan?'))return;
    const items=launchPlan.entries.filter(e=>e.week===Number($('exampleWeek').value))
      .map((e,i)=>fresh(example(e),shift(start,i)+'T10:00',e.options?.join(' / ')));
    await save(items);await refresh();notice('Five drafts added. Edit the wording and times before scheduling.');
  });
  $('planCancel').onclick=()=>$('planDialog').close();
  function form(mode,item,post,day){
    const template=mode==='template',choose=mode==='choose',copy=mode==='copy';
    $('planTitle').textContent=template?'Save template':copy?'Copy as drafts':mode==='move'?'Move or edit notes':'Add to plan';
    $('planNameLabel').hidden=!template;$('planName').required=template;
    $('planName').value=item?.name||(post && headline(post)?.slice(0,90))||'';
    $('planSourceLabel').hidden=!choose;
    const options=new Map();
    if(choose){
      const menu=$('planSource');menu.replaceChildren();
      function group(label,pairs){
        if(!pairs.length)return;
        const group=node('optgroup');group.label=label;
        for(const [name,value] of pairs){
          const key=String(options.size);options.set(key,value);group.append(new Option(name,key));
        }
        menu.append(group);
      }
      group('My templates',templates.map(t=>[t.name,t.post]));
      group('Posts and Stories',Object.entries(posts).map(([template,p])=>[p.title,{template,values:p,caption:'',format:['poll','founder','advice'].includes(template)?'1920':'1350'}]));
      group('Reels',window.EzzyVideo.videoTemplates.map(v=>[v.name,{id:v.id,scenes:v.scenes,caption:''}]));
    }
    $('planTimeLabel').hidden=template;
    $('planTimeLabel').firstChild.data=copy?'Choose a date in the destination week':'Local date and time';
    const time=$('planTime');time.type=copy?'date':'datetime-local';time.required=!template;
    time.value=copy?shift(start,7):item?.at||(post?.scenes && recoveredAt)||(day?day+'T10:00':local(new Date(Date.now()+3600000)));
    $('planNoteLabel').hidden=template||copy;
    $('planNote').value=item?.note||'';$('planError').textContent='';
    $('planSubmit').textContent=copy?'Copy week':choose?'Add & edit':'Save';
    $('planForm').onsubmit=async event=>{
      event.preventDefault();$('planSubmit').disabled=true;
      try{
        let target=start,added;
        if(template){
          const name=$('planName').value.trim();
          if(!name)throw Error('Name the template.');
          const existing=(await records('templates')).find(t=>t.name.toLowerCase()===name.toLowerCase());
          if(existing && existing.key!==item?.key)throw Error('Name already used. Edit the saved template in Planner or choose another name.');
          await save([{...(item||fresh(post)),name}]);
        }else if(copy){
          target=monday(time.value);
          if(target===start)throw Error('Choose a different week.');
          if((await records(target)).length && !confirm('Add drafts alongside existing posts for this week?'))return;
          await save(week.map(i=>fresh(i.post,shift(target,(new Date(i.at).getDay()+6)%7)+i.at.slice(10),i.note)));
        }else{
          if(local(new Date(time.value))!==time.value)throw Error('Choose a valid local time.');
          added={...(item||fresh(choose?options.get($('planSource').value):post)),at:time.value,note:$('planNote').value.trim()};
          await save([added]);target=monday(time.value.slice(0,10));
        }
        $('planDialog').close();start=target;panel('planner');
        notice(template?'Template saved in My templates.':copy?'Week copied as drafts. Nothing was scheduled.':'Saved to your plan.');
        if(choose)await edit(added);
      }catch(error){if($('planDialog').open)$('planError').textContent=error.message;else notice(error.message)}
      finally{$('planSubmit').disabled=false}
    };
    $('planDialog').showModal();
  }
  // Use the same preview bytes for scheduling. Keep ambiguous requests locked until checked.
  const dialog=$('weekReview'),confirmButton=$('confirmWeek'),reviewStatus=$('reviewStatus');
  let prepared=[],controller,submitting=false,destination;
  function release(){
    controller?.abort();
    for(const row of prepared)if(row.url)URL.revokeObjectURL(row.url);
    prepared=[];
  }
  dialog.oncancel=event=>{if(submitting)event.preventDefault()};
  dialog.onclose=release;
  $('closeWeek').onclick=()=>dialog.close();
  const validTime=at=>{
    const ms=new Date(at).getTime()-Date.now();
    return ms>=120000 && ms<=90*86400000;
  };
  function selection(){
    const count=prepared.filter(r=>r.box.checked && !r.box.disabled).length;
    confirmButton.disabled=!count || submitting || !destination.id || destination.expired;
    confirmButton.textContent='Schedule selected ('+count+')';
  }
  $('reviewWeek').onclick=async()=>{
    release();
    controller=new AbortController();
    const signal=controller.signal;
    destination={id:account().id,username:account().username,expired:account().expired};
    $('reviewAccount').textContent=(destination.id && !destination.expired?'Instagram · @'+destination.username:'Connect Instagram to schedule')+' · '+zone+'. Check each post to include it. Share Stories manually.';
    $('reviewList').replaceChildren();confirmButton.disabled=true;reviewStatus.textContent='Preparing previews…';
    dialog.showModal();
    for(const item of week){
      if(item.queue || kind(item.post)==='Story')continue;
      const card=node('article'),label=node('label'),box=node('input');
      box.type='checkbox';box.disabled=true;box.onchange=selection;
      label.append(box,kind(item.post)+' · '+when(item.at));
      card.append(label);$('reviewList').append(card);
      const row={item,box,card};
      try{
        if(!validTime(item.at))throw Error('Move this draft to a time between two minutes and 90 days from now.');
        if(item.post.scenes){
          row.blob=await window.EzzyVideo.renderPlanned(item.post,{signal,progress:f=>{
            if(!signal.aborted)reviewStatus.textContent='Preparing '+when(item.at)+' · '+Math.round(f*100)+'%';
          }});
          if(signal.aborted)return;
          const video=node('video');video.controls=true;video.playsInline=true;
          row.url=video.src=URL.createObjectURL(row.blob);card.append(video);
        }else{
          const img=node('img');img.alt=headline(item.post);
          row.image=img.src=artwork(item.post).toDataURL('image/jpeg',.94);card.append(img);
        }
        card.append(node('p',item.post.caption||'No caption'));
        prepared.push(row);
      }catch(error){if(signal.aborted)return;card.append(node('p',error.message))}
    }
    for(const row of prepared)row.box.disabled=false;
    reviewStatus.textContent=prepared.length?'Only selected posts will be scheduled.':'No drafts ready to schedule.';
    selection();
  };
  confirmButton.onclick=async()=>{
    if(submitting || !dialog.open || !destination.id || account().id!==destination.id)return;
    const selected=prepared.filter(r=>r.box.checked && !r.box.disabled);
    if(!selected.length)return;
    submitting=true;confirmButton.disabled=$('closeWeek').disabled=true;
    prepared.forEach(r=>r.box.disabled=true);
    let count=0;
    try{
      for(const row of selected){
        const {item,blob,image}=row;
        if(!validTime(item.at))throw Error('Update the time for '+when(item.at)+'.');
        reviewStatus.textContent='Scheduling '+(count+1)+' of '+selected.length+'…';
        const payload={accountId:destination.id,confirmed:true,id:uid(),caption:item.post.caption||'',scheduledAt:new Date(item.at).toISOString()};
        if(blob){
          const upload=await call('videoUpload',{size:blob.size});
          const response=await fetch(upload.url,{method:'PUT',headers:{'Content-Type':'video/mp4'},body:blob});
          if(!response.ok)throw Error('Reel upload failed.');
          payload.videoPath=upload.path;payload.mediaType='REELS';
        }else payload.image=image;
        const locked={...item,queue:{id:payload.id,status:'Check queue',accountId:destination.id}};
        await save([locked]);
        await call('schedule',payload);
        count++;
        locked.queue.status='Scheduled';
        await save([locked]);
      }
      notice(count+' scheduled for @'+destination.username+'. See Scheduled Content for status and cancellations.');
    }catch(error){notice(count+' confirmed. '+error.message+' Check Scheduled Content before retrying.')}
    finally{submitting=false;$('closeWeek').disabled=false;dialog.close();await refresh()}
  };
  async function canceled(id){
    const item=week.find(i=>i.queue?.id===id);
    if(item)await save([{...item,queue:null}]);
  }
  return {refresh,canceled};
}
