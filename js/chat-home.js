// One composer moves between the welcome screen and the active thread.
// Specialized tools keep their existing histories, scoring and server gates.
window.EzzyChat = (function(){
  const byId = id => document.getElementById(id);
  const dock = byId('welcomeDock');
  const title = emptyState.querySelector('h1');
  const actions = byId('returnActions');
  const attach = byId('attachResume');
  const fileInput = byId('chatFile');
  const head = byId('chatHead');
  let interview = null, alternate = false, attachment = null, picking = false;
  let chatId = null, chatOwner = null, pendingSave = Promise.resolve();
  let chatScroll = 0, lookup = 0, guideStep = '', fileRevision = 0;

  function resize(){
    inputEl.style.height = 'auto';
    inputEl.style.height = Math.min(inputEl.scrollHeight,155)+'px';
  }
  function navigate(dashboard){
    const nav = byId('appNav');
    nav.hidden = !DASH_OWNER;
    for(const button of nav.children){
      if(dashboard === (button.id==='navHome')) button.setAttribute('aria-current','page');
      else button.removeAttribute('aria-current');
    }
    document.querySelector('.app').classList.toggle('in-career',dashboard);
    if(dashboard){
      chatScroll = mainEl.scrollTop;
      if(VOICE.listening) voiceStop();
      speakStop();
      closeModePopover();
    }
  }
  function welcome(){
    if(DASH_ON || emptyState.style.display==='none' || TOP_INTENT==='prep') return;
    const name = byId('authUserName').textContent.trim().split(/\s+/)[0];
    const personal = DASH_OWNER && name;
    const suggest = personal && interview && !alternate;
    title.textContent = personal ? 'Hey, '+name+'.' : 'What’s on your mind?';
    emptySub.hidden = !personal;
    emptySub.textContent = suggest ? 'You’re interviewing '+(interview.company?'with '+interview.company:'for '+interview.role_title)+'. Want to practice a few questions?' : 'What’s on your mind?';
    actions.hidden = !suggest;
    intentPills.hidden = !!suggest;
    dock.hidden = false;
    if(!dock.contains(inputArea))dock.append(inputArea);
    head.hidden = true;
    inputEl.disabled = false;
    if(!VOICE.listening) inputEl.placeholder = attachment?'Add a target role or job posting (optional)':personal?'Ask me anything…':'Tell me what’s happening in your career…';
    setInputAreaVisible(true);
    resize();
    updateSendBtnState();
  }
  function topic(){
    alternate=true;
    welcome();
    inputEl.focus();
  }
  function thread(label){
    if(VOICE.listening) voiceStop();
    if(dock.contains(inputArea)) document.querySelector('.app').insertBefore(inputArea,mainEl.nextSibling);
    head.hidden=false;
    byId('threadTitle').textContent=label||'Chat';
    inputEl.disabled=false;
    setInputAreaVisible(true);
    resize();
    updateSendBtnState();
  }
  function back(){
    if(!DASH_ON) return;
    hideDashboard();
    if(!head.hidden) mainEl.scrollTop=chatScroll;
    else if(TOP_INTENT!=='prep') welcome();
    resize();
    syncMicBtn();
  }
  function clearFile(){
    fileRevision++;
    attachment=null;
    picking=false;
    attach.querySelector('span').textContent='Attach resume';
    attach.disabled=false;
  }
  function reset(){
    if(VOICE.listening) voiceStop();
    speakStop();
    clearFile();
    chatId=null;
    chatOwner=null;
    guideStep='';
    VOICE_META=null;
    inputEl.value='';
    window._practiceFocus=null;
    window._practiceOpportunityId=null;
    window._decideOpportunityId=null;
    window.resetConversationTracking();
    OPP_RETURN=null;
    syncBackToOpp();
    alternate=false;
    head.hidden=true;
    welcome();
  }
  function home(){
    if(isSending || window._isRestoring || picking){showSimpleToast('Wait for the current step to finish.');return}
    if((inputEl.value.trim() || attachment) && !confirm('Discard your unsent draft and open a new chat?'))return;
    pendingGatedRetry=null;
    try{localStorage.removeItem('ezzy_pending_retry')}catch{}
    hideDashboard();
    clearChatState();
    mainEl.scrollTop=0;
  }
  function pickPrep(){
    if(VOICE.listening)voiceStop();
    dock.hidden=true;
    actions.hidden=true;
    title.textContent='Let’s practice.';
    emptySub.hidden=false;
    setInputAreaVisible(false);
  }
  function setInterview(row){
    interview=row;
    welcome();
  }
  function identity(){
    lookup++;
    interview=null;
    alternate=false;
    navigate(DASH_ON);
    welcome();
  }
  async function personalize(){
    const uid=DASH_OWNER, run=++lookup;
    navigate(DASH_ON);
    welcome();
    if(!uid||!isCareerPlan())return;
    try{
      const r=await window.supabaseClient.from('career_opportunities')
        .select('id,company,role_title,stage,updated_at').eq('user_id',uid)
        .eq('stage','interviewing').order('updated_at',{ascending:false}).limit(1);
      if(run===lookup && uid===DASH_OWNER) setInterview(recent(r.data||[]));
    }catch{ /* A greeting needs no data. */ }
  }
  function recent(rows){
    return rows.find(o=>o.stage==='interviewing'&&o.role_title&&oppDaysQuiet(o)>=0&&!oppStale(o))||null;
  }
  async function practice(id){
    if(!isCareerPlan()||isSending)return;
    const uid=DASH_OWNER;
    const r=await window.supabaseClient.from('career_opportunities').select('id,role_title,company,posting,fit_reasons,stage')
      .eq('id',id).eq('user_id',uid).maybeSingle();
    if(uid!==DASH_OWNER)return;
    if(!r.data?.role_title){showSimpleToast('Open My Career to check this role.');return}
    const history=await window.supabaseClient.from('career_outcomes').select('kind,detail,created_at')
      .eq('opportunity_id',id).order('created_at',{ascending:false}).limit(10);
    if(uid!==DASH_OWNER||isSending)return;
    OPP_CURRENT=r.data;
    OPP_OUTCOMES=history.data||[];
    await dashOppPractice();
  }
  byId('practiceNow').onclick=()=>{if(interview)practice(interview.id)};

  // Keep free paths local. They open the real tools; they never spend a
  // practice credit, or send a document for review without a separate action.
  function choices(items){
    msgEl.querySelector('.chat-choices')?.remove();
    const row=document.createElement('div');
    row.className='ez-actions chat-choices';
    for(const [label,action] of items){
      const b=document.createElement('button');
      b.className='ez-button'; b.textContent=label;
      b.onclick=()=>{if(!isSending)action()};
      row.append(b);
    }
    msgEl.append(row);scrollMain();
  }
  function guide(text){
    const resume=['Review my resume',()=>dashResume()];
    const jobs=['Find my next role',findMyNextRole];
    const prep=['Practice an interview',()=>{clearChatState();pickTopIntent('prep')}];
    const advice=['Explore Career coaching',()=>openPricingModal('career')];
    const wantsPractice=/\b(interview|practice|mock|star method|prep)\b/i.test(text);
    const wantsResume=/\b(resum[eé]|r[ée]sum[ée]|cv|bullet)\b/i.test(text);
    const wantsRoles=/\b(find|search|roles?|jobs?|hiring|positions?|layoff|laid off)\b/i.test(text);
    if(guideStep==='role'&&!wantsResume&&!wantsPractice&&text.length<=90&&!text.includes('?')){
      guideStep='';
      addMsg('bot','Ready to practice? Choose a format for this role.');
      choices([['Practice Q&A',()=>dashStartMode(text,'practice','Practice Q&A')],['Other formats',()=>pickRole(text)],jobs]);
    }else if(wantsPractice){
      guideStep='role';
      addMsg('bot','Which role are you practicing for? Type the job title here, or choose a practice option below.');
      choices([prep,['General practice',()=>dashStartMode('General interview','practice','Practice Q&A')]]);
    }else if(wantsResume){
      guideStep='';
      addMsg('bot','Attach your resume or open Resume Review to paste the text. You can include a specific job posting or get general feedback.');
      choices([resume,jobs]);
    }else if(wantsRoles){
      guideStep='';
      addMsg('bot','You can search open roles by title or use a resume review to identify strengths for your next move. Which would help most?');
      choices([jobs,resume,advice]);
    }else{
      guideStep='';
      addMsg('bot','Where would you like to start? I can guide you to a job search, a resume review or interview practice. Open-ended coaching is available on the Career plan.');
      choices([jobs,resume,prep,advice]);
    }
  }
  function begin(){
    TOP_INTENT=null;
    enterAppShell(null);
    modePill.style.display='none';
    MODE='chat'; TRAINER_MODE='chat'; ROLE=null;
    inputEl.placeholder='Message Ezzy…';
    thread('Chat');
  }
  function storeTurn(uid,question,reply){
    const session=chatOwner;
    pendingSave=pendingSave.then(async()=>{
      if(uid!==DASH_OWNER||session!==chatOwner)return;
      const sb=window.supabaseClient;
      let id=chatId;
      if(!id){
        const created=await sb.from('conversations').insert({user_id:uid,mode:'chat'}).select('id').single();
        if(!created.data)throw Error('chat');
        id=created.data.id;
        if(session===chatOwner)chatId=id;
      }
      const now=Date.now();
      const rows=[question,reply].map((content,i)=>({user_id:uid,conversation_id:id,content,
        role:i?'assistant':'user',created_at:new Date(now+i).toISOString()}));
      const saved=await sb.from('messages').insert(rows);
      if(saved.error)throw saved.error;
      await sb.from('conversations').update({updated_at:new Date().toISOString()}).eq('id',id).eq('user_id',uid);
    }).catch(()=>{if(uid===DASH_OWNER)showSimpleToast('This turn could not be saved to history.')});
  }
  async function resumeChat(id){
    const uid=DASH_OWNER;
    const r=await window.supabaseClient.from('messages').select('role,content')
      .eq('user_id',uid).eq('conversation_id',id).order('created_at',{ascending:true});
    if(uid!==DASH_OWNER||!DASH_ON)return;
    if(!r.data?.length){showSimpleToast('Could not open this chat.');return}
    hideDashboard();clearChatState();begin();chatId=id;chatOwner={};
    convoHistory=r.data;
    for(const m of convoHistory)addMsg(m.role==='assistant'?'bot':'user',m.content);
  }
  async function send(text){
    if(isSending||picking)return;
    if(VOICE.listening)voiceStop();
    text=text.trim();
    if(!text&&!attachment)return;
    if(attachment){
      if(EzzyLimits.exhausted('resume')){
        if(!MODE)begin();
        inputEl.value=text;
        EzzyLimits.show('resume',true);
        return;
      }
      const file=attachment;
      clearFile();
      inputEl.value='';
      const uid=DASH_OWNER;
      await dashResume();
      if(uid!==DASH_OWNER||MODE!=='resume'||RESUME_STAGE!=='awaiting_resume')return;
      resumeDropDismissed=true;
      updateDropZoneVisibility();
      handleSendText(file.text);
      inputEl.value=text;
      inputEl.placeholder='Paste a job posting or type a target role…';
      resize();updateSendBtnState();
      return;
    }
    inputEl.value='';
    resize();updateSendBtnState();
    if(!MODE)begin();
    addMsg('user',text);
    if(!DASH_OWNER||!isCareerPlan()){guide(text);return}
    const owner=DASH_OWNER;
    if(!chatOwner)chatOwner={};
    const session=chatOwner;
    msgEl.querySelector('.chat-choices')?.remove();
    isSending=true;updateSendBtnState();showTyping();
    const question={role:'user',content:text};
    streamBotReply([...convoHistory.slice(-16),question],reply=>{
      if(owner!==DASH_OWNER||session!==chatOwner)return;
      convoHistory.push(question,{role:'assistant',content:reply});
      storeTurn(owner,text,reply);
      choices([['Find roles',findMyNextRole],['Resume review',dashResume],['Interview practice',()=>{clearChatState();pickTopIntent('prep')}],['Save to Career Brain',()=>saveExperience(text)]]);
    });
  }
  function offerSave(text){
    if(!text||text.length<30)return;
    const button=document.createElement('button');
    button.className='ez-link save-experience';
    button.textContent='＋ Save to Career Brain';
    button.onclick=()=>saveExperience(text);
    msgEl.append(button);
  }
  function saveExperience(text){
    if(!DASH_OWNER||!isCareerPlan())return;
    const dlg=byId('experienceDialog');
    dlg.querySelector('textarea').value=text;
    byId('experienceError').hidden=true;
    dlg.showModal();
  }
  byId('experienceForm').onsubmit=async e=>{
    e.preventDefault();
    const form=e.currentTarget,uid=DASH_OWNER;
    const label=form.querySelector('textarea').value.trim();
    if(!label||!uid||!isCareerPlan())return;
    const button=form.querySelector('[type=submit]');
    button.disabled=true;
    try{
      const result=await window.supabaseClient.from('career_claims').insert({
        user_id:uid,claim_type:'experience',label,status:'fact',
        evidence:[{source:'user',quote:label,date:new Date().toISOString().slice(0,10)}]
      });
      if(uid!==DASH_OWNER)return;
      if(result.error && result.error.code!=='23505')throw result.error;
      byId('experienceDialog').close();
      showSimpleToast(result.error?'Already saved to Career Brain.':'Saved to Career Brain.');
      if(DASH_ON&&!result.error)loadDashboard();
    }catch{
      if(uid!==DASH_OWNER)return;
      const error=byId('experienceError');
      error.textContent='Could not save your experience. Please try again.';
      error.hidden=false;
    }finally{button.disabled=false}
  };
  attach.onclick=()=>{
    if(attachment){clearFile();EzzyLimits.detach();welcome();updateSendBtnState();return}
    if(VOICE.listening)voiceStop();
    fileInput.click();
  };
  fileInput.onchange=async()=>{
    const file=fileInput.files[0];
    fileInput.value='';
    if(!file)return;
    const run=++fileRevision;
    picking=true;attach.disabled=true;updateSendBtnState();
    try{
      const text=await readResumeFile(file);
      if(run!==fileRevision)return;
      if(!text||text.trim().length<20)throw Error('The file looks empty. Try another file or paste the text.');
      if(MODE==='resume'&&RESUME_STAGE==='awaiting_resume'){
        resumeDropDismissed=true;updateDropZoneVisibility();handleSendText(text);
      }else{
        attachment={text,name:file.name};
        attach.querySelector('span').textContent=file.name+' · Remove';
        inputEl.placeholder='Add a target role or job posting (optional)';
      }
    }catch(err){if(run===fileRevision)showSimpleToast(err.message||'Could not read this file.')}
    finally{if(run===fileRevision){picking=false;attach.disabled=false;updateSendBtnState()}}
  };
  function sync(){
    attach.hidden=!!MODE && MODE!=='chat' && !(MODE==='resume'&&RESUME_STAGE==='awaiting_resume');
    const paused=EzzyLimits.paused();
    if(paused)attach.hidden=!attachment;
    else sendBtn.removeAttribute('aria-describedby');
    sendBtn.disabled=paused||picking||isSending||inputEl.disabled||(!attachment&&!inputEl.value.trim());
    resize();
  }
  function starting(label){
    clearFile();
    chatId=chatOwner=null;
    guideStep='';
    inputEl.value='';
    thread(label);
  }
  inputEl.addEventListener('input',resize);
  window.addEventListener('pagehide',()=>{if(VOICE.listening)voiceStop()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&VOICE.listening)voiceStop()});
  welcome();
  return {home,back,reset,topic,welcome,personalize,identity,navigate,thread,pickPrep,practice,send,
    sync,starting,offerSave,saveExperience,recent,setInterview,resumeChat,hasFile:()=>!!attachment};
})();
