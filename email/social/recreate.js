// Render candidates with the same drawing code used for export. Only a selection changes the editor.
function setupRecreation({call, snapshot, apply}) {
  const dialog=byId('recreateDialog'),ideas=byId('hookIdeas'),status=byId('recreateStatus');
  const brief=byId('creativeBrief'),generate=byId('generateHooks');
  const choices=dialog.querySelectorAll('[data-mode]');
  const descriptions={
    copy:'Keep the screenshot and design. Get three new headlines, supporting lines and captions.',
    example:'Keep the topic and design. Get three new illustrative conversations with matching copy and captions.',
    variation:'Keep the screenshot and topic. Try three combinations of copy, layout and background.'
  };
  let mode='copy',revision=0;
  function reset(){
    revision++;
    ideas.replaceChildren();
    status.textContent='';
  }
  function select(next){
    reset();
    mode=next;
    for(const option of choices)option.setAttribute('aria-pressed',option.dataset.mode===mode);
    byId('modeDescription').textContent=descriptions[mode];
  }
  for(const option of choices)option.onclick=()=>select(option.dataset.mode);
  brief.oninput=reset;
  byId('closeRecreate').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  byId('recreatePost').onclick=()=>{
    select('copy');
    brief.value='';
    byId('aiSource').textContent=hasExample ?
      'Generates from the current conversation and post text. Your original stays available.' :
      'Sends the post text and a screenshot thumbnail to Claude. Your original stays available.';
    dialog.showModal();
  };

  function preview(original,idea,index){
    const values={...original.values,headline:idea.headline,body:idea.body};
    if(mode==='example')values.example=idea.example;
    if(mode==='variation'){
      // Each option uses a different design, even when the model prefers one layout.
      values.layout=ProductVisuals.layouts.filter(name=>name!==values.layout)[index];
      values.color=['paper','blush','ink','coral'].filter(name=>name!==values.color)[index];
    }
    const canvas=document.createElement('canvas');
    canvas.width=1080;canvas.height=Number(original.format);
    const error=drawPost(canvas,values);
    if(error)throw Error(error);
    canvas.setAttribute('role','img');
    canvas.setAttribute('aria-label',[values.label,values.headline,values.body,
      values.example?Object.values(values.example).join(' '):values.screenNote,values.button].filter(Boolean).join(' '));
    const card=document.createElement('article'),button=document.createElement('button'),caption=document.createElement('p');
    card.className='hook-idea';
    button.textContent='Use version '+(index+1);
    caption.textContent=idea.caption;
    button.onclick=()=>{
      if(!unchanged(original))return;
      apply({...original,values,caption:idea.caption},original,idea.warning);
      dialog.close();
    };
    card.append(canvas);
    if(idea.warning){
      const warning=document.createElement('p');
      warning.className='copy-warning';
      warning.textContent=idea.warning;
      card.append(warning);
    }
    card.append(button,caption);
    return card;
  }
  function unchanged(original){
    if(JSON.stringify(snapshot())===JSON.stringify(original))return true;
    reset();
    status.textContent='The post changed. Generate previews again for the latest version.';
    return false;
  }

  generate.onclick=async()=>{
    reset();
    const request=revision;
    generate.disabled=true;
    generate.textContent='Creating previews…';
    status.textContent='Your post will stay as it is until you choose a version.';
    try{
      await ProductVisuals.ready;
      await document.fonts.ready;
      if(request!==revision)return;
      const original=snapshot(),post=original.values;
      const source=[posts[original.template].title,post.label,post.headline,post.body,post.button].filter(Boolean).join('\n');
      if(post.example && Object.values(post.example).some(line=>!line))throw Error('Finish the example before creating more versions.');
      const result=await call('creativeHooks',{
        mode,source,brief:brief.value.trim() || 'Show one useful moment in this career coaching example.',
        screenshotContext:post.screenNote,illustrative:!!post.example || ProductVisuals.metadata(post.screen)?.illustrative!==false,
        image:post.example?undefined:ProductVisuals.thumbnail(post.screen)
      });
      if(request!==revision || !unchanged(original))return;
      if(result.ideas?.length!==3 || (mode==='example' && result.ideas.some(idea=>!idea.example)))
        throw Error('Couldn’t create three complete options. Please try again.');
      ideas.replaceChildren(...result.ideas.map((idea,index)=>preview(original,idea,index)));
      status.textContent='Choose a version to edit or close to keep your current post.';
      status.scrollIntoView({block:'nearest'});
    }catch(error){
      if(request===revision)status.textContent=error.message || 'Unable to generate previews. Try again.';
    }finally{
      generate.disabled=false;
      generate.textContent='Generate 3 previews';
    }
  };
}
