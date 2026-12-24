(() => {
  const $=id=>document.getElementById(id),key='ezzy_reddit_drafts_v1';
  const fields=['Mode','Community','Rules','Brief','Title','Body'];
  let active='',saved=[];
  const status=text=>{$('redditStatus').textContent=text};
  const values=()=>Object.fromEntries(fields.map(name=>[name.toLowerCase(),$('reddit'+name).value]));
  const count=()=>{$('redditTitleCount').textContent=$('redditTitle').value.length+' / 300'};
  function menu(){
    $('redditSaved').replaceChildren(new Option('Choose a saved draft',''));
    for(const draft of saved)$('redditSaved').add(new Option(draft.title || 'Untitled Reddit post',draft.id));
    $('redditSaved').value=active;$('redditDelete').hidden=!active;
  }
  function persist(next){localStorage.setItem(key,JSON.stringify(next));saved=next;menu()}
  try{
    const stored=JSON.parse(localStorage.getItem(key) || '[]');
    if(!Array.isArray(stored))throw Error();
    saved=stored.filter(d=>d && typeof d.id==='string' && fields.every(f=>typeof d[f.toLowerCase()]==='string')).slice(0,50);
  }catch{status('Saved Reddit drafts could not be loaded. You can still write and copy a post.')}
  menu();
  $('redditTitle').oninput=count;
  $('redditGenerate').onclick=async()=>{
    const input=values();
    if(!input.brief.trim())return status('Add a topic and the facts you want to use.');
    const button=$('redditGenerate');button.disabled=true;button.textContent='Drafting…';status('');
    try{
      const response=await fetch('/api/admin',{method:'POST',headers:{'Content-Type':'application/json','x-admin-session':localStorage.getItem('ezzy_admin_session') || ''},
        body:JSON.stringify({action:'redditDraft',mode:input.mode,community:input.community,rules:input.rules,brief:input.brief})});
      const result=await response.json();
      if(!response.ok)throw Error(result.error || 'Couldn’t draft Reddit posts.');
      $('redditOptions').replaceChildren();$('redditNotes').textContent=result.notes;
      result.drafts.forEach((draft,index)=>{
        const card=document.createElement('article');card.className='reddit-option';
        const title=document.createElement('h3');title.textContent=draft.title;
        const body=document.createElement('p');body.textContent=draft.body;
        const use=document.createElement('button');use.textContent='Use option '+(index+1);
        use.onclick=()=>{
          if(($('redditTitle').value.trim() || $('redditBody').value.trim()) && !confirm('Replace the current title and body with this option?'))return;
          $('redditTitle').value=draft.title;$('redditBody').value=draft.body;count();status('Option selected. Edit and save when ready.');
        };
        card.append(title,body,use);$('redditOptions').append(card);
      });
      status('Three options ready. Choose one to edit.');
    }catch(error){status(error.message || 'Check your connection and try again.')}
    finally{button.disabled=false;button.textContent='Draft three options'}
  };
  async function copy(text){
    if(!text.trim())return status('Add a title or body before copying.');
    try{await navigator.clipboard.writeText(text);$('redditCopyFallback').hidden=true;status('Copied to clipboard.')}
    catch{
      $('redditCopyFallback').hidden=false;const fallback=$('redditClipboardText');fallback.value=text;
      fallback.focus();fallback.select();status('Clipboard access is unavailable. Copy the selected text below.');
    }
  }
  $('redditCopyTitle').onclick=()=>copy($('redditTitle').value,$('redditTitle'));
  $('redditCopyBody').onclick=()=>copy($('redditBody').value,$('redditBody'));
  $('redditCopyAll').onclick=()=>copy([$('redditTitle').value,$('redditBody').value].filter(Boolean).join('\n\n'),$('redditBody'));
  $('redditSave').onclick=()=>{
    const draft=values();
    if(!draft.title.trim() && !draft.body.trim())return status('Write a title or body before saving.');
    const previous=active;active ||= crypto.randomUUID();
    try{persist([{...draft,id:active},...saved.filter(d=>d.id!==active)].slice(0,50));status('Reddit draft saved in this browser.')}
    catch{active=previous;status('Couldn’t save in this browser. Copy your post before leaving.')}
  };
  $('redditSaved').onchange=()=>{
    const draft=saved.find(d=>d.id===$('redditSaved').value);
    if(!draft){$('redditSaved').value=active;return}
    if(($('redditTitle').value.trim() || $('redditBody').value.trim()) && !confirm('Open this saved draft and replace the current edits?')){$('redditSaved').value=active;return}
    for(const name of fields)$('reddit'+name).value=draft[name.toLowerCase()];
    active=draft.id;menu();count();$('redditOptions').replaceChildren();$('redditNotes').textContent='';status('Saved draft opened.');
  };
  $('redditNew').onclick=()=>{
    if(($('redditTitle').value.trim() || $('redditBody').value.trim() || $('redditBrief').value.trim()) && !confirm('Start a new post? Save any edits you want to keep first.'))return;
    active='';for(const name of fields)$('reddit'+name).value=name==='Mode'?'discussion':'';
    menu();count();$('redditOptions').replaceChildren();$('redditNotes').textContent='';status('');
  };
  $('redditDelete').onclick=()=>{
    if(!active || !confirm('Delete this saved Reddit draft? The editor copy will stay here.'))return;
    const id=active;active='';try{persist(saved.filter(d=>d.id!==id));status('Saved draft deleted. The editor copy is still here.')}
    catch{active=id;status('Couldn’t delete the saved draft.')}
  };
})();
