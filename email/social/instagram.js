(() => {
  const $=byId;
  const draftKey='ezzy_social_drafts_v1', stateKey='ezzy_instagram_signin';
  let account={}, report={}, pendingPost, publishing=false, editVersion=0;
  const captions=new Map();
  const notice=text=>{$('igNotice').textContent=text};
  async function call(op,params={}) {
    const response=await fetch('/api/admin',{
      method:'POST',headers:{'Content-Type':'application/json','x-admin-session':localStorage.getItem('ezzy_admin_session') || ''},
      body:JSON.stringify({action:'instagram',op,...params})
    });
    const result=await response.json();
    if (!response.ok) throw Error(result.error || 'Request failed.');
    return result;
  }
  function action(id,task) {
    $(id).onclick=async()=>{
      notice('');
      const button=$(id), label=button.textContent;
      button.disabled=true;
      button.textContent='Working…';
      try {await task()}
      catch(error){notice(error.message || 'Check your connection and try again.')}
      finally {button.textContent=label;button.disabled=false;controls()}
    };
  }
  function panel(name) {
    for(const tab of document.querySelectorAll('[data-panel]')){
      const selected=tab.dataset.panel===name;
      tab.setAttribute('aria-pressed',String(selected));
      $(tab.dataset.panel).hidden=!selected;
    }
    if(name==='planner')planner.refresh();
    if(name==='library') library();
    if(name==='scheduled') loadSchedule().catch(error=>notice(error.message));
  }
  for(const tab of document.querySelectorAll('[data-panel]')) tab.onclick=()=>panel(tab.dataset.panel);
  function controls() {
    const ready=account.id && !account.expired;
    $('connect').hidden=!account.configured || !!ready;
    $('disconnect').hidden=!account.id || account.managed;
    $('sync').hidden=!ready;
    const story=$('format').value==='1920';
    $('review').disabled=!ready || story || publishing;
    $('publishHint').textContent=story?'Story format is download only. Choose Feed or Square to publish.':
      ready?'Review the image, caption and account, then publish now or choose a scheduled time.':'Connect Instagram to publish. You can still save drafts and download PNGs.';
    $('recommend').disabled=!(report.posts?.filter(p=>p.engagement!=null).length>=2) || $('recommend').textContent==='Working…';
  }
  async function status() {
    account=await call('status');
    $('igAccount').textContent=account.id?'Instagram · @'+account.username+(account.expired?' · Access expired':''):
      account.configured?'Instagram · Not connected':'Instagram setup needed. Connect the account through the server configuration.';
    controls();
    display(account.id ? await call('latest') : {});
    if(account.id && !report.at) notice('Sync now to import posts and insights.');
  }
  action('connect',async()=>{
    if(!confirm('Continue to Instagram? Save any unsaved edits as a draft first.')) return;
    const {state,url}=await call('begin');
    sessionStorage.setItem(stateKey,state);
    window.top.location.href=url;
  });
  action('disconnect',async()=>{
    if(!confirm('Remove the saved connection for @'+account.username+'? Historical snapshots will be retained.')) return;
    await call('disconnect',{accountId:account.id});
    await status();
  });
  action('sync',async()=>{
    display(await call('sync'));
    notice('Instagram synced. Open Insights to view the latest results.');
  });
  async function init(){
    const url=new URL(parent.location.href);
    const params=url.searchParams;
    if(params.has('code') || params.has('error')){
      parent.history.replaceState(null,'',url.pathname);
      const expected=sessionStorage.getItem(stateKey);
      sessionStorage.removeItem(stateKey);
      if(!expected || params.get('state')!==expected || !params.get('code')){
        notice('Sign-in canceled or expired. Connect Instagram again.');
      } else {
        await call('connect',{state:expected,code:params.get('code')});
        notice('Connected. Sync now to import posts and insights.');
      }
    }
    await status();
  }

  function node(tag,text) {
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  }
  function readDrafts() {
    const data=JSON.parse(localStorage.getItem(draftKey) || '[]');
    if(!Array.isArray(data)) throw Error('Unable to read saved drafts.');
    return data;
  }
  function library() {
    const list=$('localDrafts');
    list.replaceChildren();
    try {
      for(const draft of readDrafts()){
        const row=node('div','');
        row.className='entry';
        const open=node('button','Edit'), remove=node('button','Delete');
        open.onclick=()=>{
          if(!confirm('Open this draft and replace your current edits?')) return;
          openPost(draft,draft.original);
          panel('create');
        };
        remove.onclick=()=>{
          if(!confirm('Delete this saved draft?')) return;
          localStorage.setItem(draftKey,JSON.stringify(readDrafts().filter(item=>item.id!==draft.id)));
          library();
        };
        row.append(node('span',draft.name),open,remove);
        list.append(row);
      }
      if(!list.children.length) list.append(node('p','No saved drafts yet.'));
    } catch {notice('Draft storage is unavailable in this browser.')}
  }
  action('savePost',()=>{
    render();
    const name=prompt('Draft name',$('headline').value.replaceAll('\n',' ') || posts[current].title)?.trim();
    if(!name) return;
    const saved=readDrafts();
    if(saved.some(item=>item.name===name) && !confirm('Replace this saved draft?')) return;
    const item={id:crypto.randomUUID(),name,...snapshot(),original:originals.get(current)};
    localStorage.setItem(draftKey,JSON.stringify([item,...saved.filter(d=>d.name!==name)]));
    notice('Draft saved in this browser.');
  });
  picker.addEventListener('change',()=>{
    editVersion++;
    $('caption').value=captions.get(current) || '';
    controls();
  });
  $('create').addEventListener('input',()=>{
    editVersion++;
    captions.set(current,$('caption').value);
    controls();
  });
  action('aiCaption',async()=>{
    if($('caption').value && !confirm('Replace your current caption?')) return;
    render();
    const version=editVersion;
    const {text}=await call('caption',{copy:$('out').alt});
    if(version!==editVersion) return notice('The post changed. Generate a fresh caption.');
    $('caption').value=text.slice(0,2200);
    captions.set(current,$('caption').value);
  });
  function snapshot(){
    render();
    return {template:current,format:$('format').value,values:drafts.get(current),caption:$('caption').value};
  }
  function openPost(post,original,keepPlan=false){
    const {template,values,caption,format}=post;
    // Older drafts could pair any screenshot with a preset. Keep that work editable as a custom post.
    const custom=!values.customScreen && values.screen && values.screen!==posts[template]?.screen && ProductVisuals.layouts.includes(values.layout);
    const slug=custom || !Object.hasOwn(posts,template)?'blank':template;
    picker.value=slug;
    $('format').value=format;
    drafts.set(slug,values);
    captions.set(slug,caption);
    if(original)originals.set(slug,original);
    else originals.delete(slug);
    picker.dispatchEvent(Object.assign(new Event('change'),{keepPlan}));
  }
  const launch=$('launchDay');
  launchPlan.entries.forEach((entry,index)=>{
    launch.add(new Option('Week '+entry.week+' · '+entry.day+' · '+entry.name,String(index)));
  });
  launch.onchange=async()=>{
    if(!launch.value)return;
    const entry=launchPlan.entries[Number(launch.value)];
    launch.value='';
    try{
      if(entry.scenes){
        if(!window.EzzyVideo)throw Error('Video is loading. Please select the day again.');
        if(!await window.EzzyVideo.loadReel(entry))return;
        panel('video');
      }else{
        const {id,headline,body,example,caption}=entry;
        if(drafts.has(id) && !confirm('Load this day and replace the current '+entry.name+' edits? Saved drafts will stay in Library.'))return;
        const values={...launchPlan.images[id],headline,body:body || '',example};
        openPost({template:id,values,format:id==='demo'?'1350':'1920',caption:caption || ''});
        panel('create');
      }
      $('launchHint').textContent='Week '+entry.week+' · '+entry.day+' · '+entry.name+' · '+entry.format+
        (entry.options?' — Download PNG and add an Instagram poll with “'+entry.options.join('” and “')+'”.':
        entry.format.startsWith('Story')?' — Download PNG and share in Instagram.':'');
    }catch(error){notice(error.message)}
  };
  for(const id of ['post','videoTemplate','format'])$(id).addEventListener('change',()=>{$('launchHint').textContent=''});
  setupRecreation({call,snapshot,apply:(post,original,warning)=>{
    openPost(post,originals.get(current) || original,true);
    notice(warning || 'Version applied. Restore original brings back your starting post.');
  }});
  $('restorePost').onclick=()=>{
    const original=originals.get(current);
    if(!original || !confirm('Restore your original post and replace the current edits?'))return;
    openPost(original,null,true);
    notice('Original post restored.');
  };
  $('review').onclick=()=>{
    render();
    if($('error').textContent || canvas.height===1920 || !account.id) return notice('Check the artwork and feed format.');
    pendingPost={image:canvas.toDataURL('image/jpeg',0.94),caption:$('caption').value,accountId:account.id,id:crypto.randomUUID()};
    $('destination').textContent='Review post for @'+account.username;
    $('finalVideo').pause();$('finalVideo').hidden=true;
    $('finalImage').hidden=false;$('finalImage').src=pendingPost.image;
    $('finalCaption').textContent=pendingPost.caption || 'No caption';
    const local=date=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
    $('scheduleAt').min=local(new Date(Date.now()+3*60000));
    $('scheduleAt').max=local(new Date(Date.now()+90*86400000));
    $('scheduleAt').value=local(new Date(Date.now()+30*60000));
    scheduleSummary();
    $('confirmPost').showModal();
  };
  $('cancelPost').onclick=()=>{$('finalVideo').pause();$('confirmPost').close()};
  document.addEventListener('ezzy-video-ready',async event=>{
    if(!account.id){event.detail.complete?.();return notice('Connect Instagram before publishing a Reel.')}
    const {blob,caption}=event.detail;
    notice('Uploading the MP4 to private storage…');
    try{
      const upload=await call('videoUpload',{size:blob.size});
      const response=await fetch(upload.url,{method:'PUT',headers:{'Content-Type':'video/mp4'},body:blob});
      if(!response.ok)throw Error('Video upload failed. Try again.');
      pendingPost={id:crypto.randomUUID(),accountId:account.id,mediaType:'REELS',videoPath:upload.path,caption};
      $('finalImage').hidden=true;
      if($('finalVideo').src.startsWith('blob:'))URL.revokeObjectURL($('finalVideo').src);
      $('finalVideo').src=URL.createObjectURL(blob);$('finalVideo').hidden=false;
      $('finalCaption').textContent=caption || 'No caption';
      $('destination').textContent='Review Reel for @'+account.username;
      const local=date=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
      $('scheduleAt').min=local(new Date(Date.now()+3*60000));
      $('scheduleAt').max=local(new Date(Date.now()+90*86400000));
      $('scheduleAt').value=local(new Date(Date.now()+30*60000));
      scheduleSummary();$('confirmPost').showModal();notice('');
    }catch(error){notice(error.message)}
    finally{event.detail.complete?.()}
  });
  action('publish',async()=>{
    if(!pendingPost || publishing || !$('confirmPost').open) return;
    publishing=true;
    controls();
    $('confirmPost').close();
    notice('Publishing to Instagram…');
    try {
      const result=await call('publish',{...pendingPost,confirmed:true});
      if(result.queued){panel('scheduled');notice('Reel queued for publishing. Instagram processing can take a few minutes.')}
      else notice('Published to Instagram (ID '+result.published+'). Sync to update the library.');
    } catch(error) {
      notice(error.message+' Check Instagram before trying again.');
    } finally {pendingPost=null;publishing=false}
  });

  const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
  $('timeZone').textContent='Your timezone · '+zone;
  $('scheduleZone').textContent='Times shown in '+zone+'. Cancellations are available until processing begins.';
  function scheduleSummary(){
    const date=new Date($('scheduleAt').value);
    $('scheduleSummary').textContent=Number.isFinite(date.getTime())?
      'Schedule for '+date.toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})+' ('+zone+')':'Choose a date and time.';
  }
  $('scheduleAt').oninput=scheduleSummary;
  action('schedulePost',async()=>{
    if(!pendingPost || publishing || !$('confirmPost').open) return;
    const date=new Date($('scheduleAt').value);
    if(!Number.isFinite(date.getTime()) || date.getTime()<Date.now()+2*60000 || date.getTime()>Date.now()+90*86400000)
      throw Error('Choose a time from two minutes to 90 days ahead.');
    publishing=true;
    controls();
    try{
      await call('schedule',{...pendingPost,confirmed:true,scheduledAt:date.toISOString()});
      pendingPost=null;
      $('confirmPost').close();
      panel('scheduled');
      notice('Post scheduled. It will publish automatically at or shortly after the selected time.');
    }finally{publishing=false}
  });
  action('refreshSchedule',loadSchedule);
  async function loadSchedule(){
    const {items}=await call('schedules');
    const list=$('scheduledPosts');
    list.replaceChildren();
    const order={scheduled:0,processing:1,publishing:1,needs_review:2,failed:3,published:4,canceled:5};
    const labels={scheduled:'Scheduled',processing:'Processing Reel',publishing:'Publishing',needs_review:'Check Instagram',failed:'Failed',published:'Published',canceled:'Canceled'};
    for(const item of items.sort((a,b)=>order[a.status]-order[b.status] || Date.parse(a.scheduled_at)-Date.parse(b.scheduled_at))){
      const card=node('article','');
      card.className='scheduled-card';
      const header=node('div','');
      header.className='igbar';
      header.append(node('strong',labels[item.status]),node('span','@'+item.username+' · '+(item.media_type==='REELS'?'Reel · ':'')+new Date(item.scheduled_at).toLocaleString()));
      card.append(header,node('p',item.caption || 'No caption'));
      if(item.error) card.append(node('p',item.error));
      if(['scheduled','processing','publishing','failed','needs_review'].includes(item.status)){
        const preview=node('button','View artwork');
        preview.onclick=async()=>{
          preview.disabled=true;
          try{
            const {url}=await call('scheduledPreview',{id:item.id});
            const image=node(item.media_type==='REELS'?'video':'img','');
            image.controls=true;image.playsInline=true;image.src=url;image.alt='Scheduled artwork';image.className='scheduled-image';
            card.append(image);preview.remove();
          }catch(error){notice(error.message);preview.disabled=false}
        };
        card.append(preview);
      }
      if(item.status==='scheduled'){
        const cancel=node('button','Cancel post');
        cancel.onclick=async()=>{
          if(!confirm('Cancel this scheduled post for @'+item.username+'?')) return;
          cancel.disabled=true;
          try{await call('cancelSchedule',{id:item.id});await planner.canceled(item.id);await loadSchedule();notice('Scheduled post canceled.')}
          catch(error){notice(error.message);cancel.disabled=false}
        };
        card.append(cancel);
      }
      list.append(card);
    }
    if(!items.length) list.append(node('p','No scheduled content yet. Create a post, choose Review post, and set a time.'));
  }

  const number=value=>Number.isFinite(value)?value.toLocaleString():'—';
  function postLink(post) {
    const title=post.caption?.slice(0,90) || post.media_product_type || 'Instagram post';
    if(!/^https:\/\/(www\.)?instagram\.com\//i.test(post.permalink)) return node('span',title);
    const link=node('a',title);
    link.href=post.permalink;
    link.target='_blank';
    link.rel='noopener noreferrer';
    return link;
  }
  function table(id,headings,rows) {
    const grid=document.createElement('table');
    for(const [i,row] of [headings,...rows].entries()){
      const tr=grid.insertRow();
      for(const value of row){
        const cell=document.createElement(i?'td':'th');
        cell.append(value);
        tr.append(cell);
      }
    }
    $(id).replaceChildren(grid);
  }
  function display(data) {
    report=data;
    controls();
    const {posts=[],summary={},trend=[],countries=[]}=data;
    $('advice').textContent=report.posts?.filter(p=>p.engagement!=null).length>=2?'':'Sync at least two posts with engagement data to get started.';
    $('asOf').textContent=data.at?'Last seven days · Synced '+new Date(data.at).toLocaleString():
      'Connect Instagram and sync to see results.';
    if(data.at && posts.some(post=>post.unavailable)) $('asOf').textContent+=' · Some post insights unavailable';
    $('published').replaceChildren();
    if(!posts.length) $('published').append(node('p','No published posts synced.'));
    for(const post of posts){
      const row=node('div','');
      row.className='entry';
      row.append(postLink(post),node('small',new Date(post.timestamp).toLocaleDateString()));
      $('published').append(row);
    }
    $('stats').replaceChildren();
    const weekAgo=trend.find(item=>item.date===new Date((data.at || Date.now())-7*86400000).toISOString().slice(0,10));
    const stats={'Followers at sync':summary.followers,'Follower change':summary.followers-weekAgo?.followers,
      'Reach':summary.reach,'Views':summary.views,'Interactions':summary.total_interactions,'Contact taps':summary.profile_links_taps};
    for(const [label,value] of Object.entries(stats)){
      const card=node('div',label);
      card.append(node('strong',number(value)));
      $('stats').append(card);
    }
    $('countries').textContent=countries.length?'Top follower countries · '+countries.map(c=>c.country+' '+number(c.count)).join(' · '):
      'Follower locations appear when Instagram provides demographic data.';
    table('postTable',['Post','Reach','Views','Likes','Comments','Saves','Shares','Profile visits','Engagement'],
      [...posts].sort((a,b)=>(b.engagement??-1)-(a.engagement??-1)).map(p=>[postLink(p),
        ...[p.reach,p.views,p.like_count,p.comments_count,p.saved,p.shares,p.profile_visits].map(number),
        p.engagement==null?'—':p.engagement+'%']));
    table('history',['Date','Followers','Reach','Views','Interactions','Contact taps'],
      [...trend].reverse().map(s=>[s.date,...[s.followers,s.reach,s.views,s.total_interactions,s.profile_links_taps].map(number)]));
  }
  action('recommend',async()=>{
    $('advice').textContent=(await call('recommend')).text;
  });
  const planner=setupPlanner({panel,call,notice,snapshot,openPost,account:()=>account});
  const requestedTab=new URL(parent.location.href).searchParams.get('tab');
  if(['create','video','planner','scheduled','library','insights','ideas'].includes(requestedTab)) panel(requestedTab);
  controls();
  init().catch(error=>{
    notice(error.message);
    if(!account.id){
      $('igAccount').textContent='Instagram unavailable';
      $('connect').hidden=false;
    }
  });
})();
