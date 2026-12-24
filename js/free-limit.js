// Usage is enforced by /api/chat. The view only decides what to offer next.
window.EzzyLimits = (function(){
  const reached = new Set();
  const card = () => msgEl.querySelector('.free-limit');
  const paused = () => card()?.dataset.paused==='true';
  function exhausted(mode){
    const plan=window._plan;
    if(!DASH_OWNER || (planActive() && ['career','job_search'].includes(plan.plan)))return false;
    if(mode==='resume' && plan?.resume_review_credits>0)return false;
    if(mode==='practice')return reached.has(mode) || plan?.free_prep_turns_used>=8;
    if(mode==='resume')return reached.has(mode) || plan?.free_resume_reviews_used>=1;
    return false;
  }
  function reset(){reached.clear()}
  function refresh(){
    const panel=card();
    if(!panel || exhausted(panel.dataset.mode))return;
    panel.remove();
    if(MODE==='resume' && RESUME_STAGE==='awaiting_jd')appendSkipJDButton();
    inputEl.placeholder=MODE==='chat'?'Message Ezzy…':MODE==='resume'
      ? (RESUME_STAGE==='awaiting_resume'?'Paste your resume…':RESUME_STAGE==='awaiting_jd'?'Add a job posting or target role…':'Ask about your resume…')
      : 'Type your answer…';
    updateSendBtnState();
    refreshStartOverRow();
  }
  function show(mode,blocked){
    const resume=mode==='resume';
    if(!resume && mode!=='practice')return;
    reached.add(mode);
    const stop=blocked || !resume;
    // Preserve the current review and its follow-ups. A new review is separate.
    if(resume){
      msgEl.querySelectorAll('.review-upgrade,.restart-review').forEach(el=>el.remove());
    }
    const prior=card();
    if(prior?.dataset.mode===mode && paused()===stop)return;
    prior?.remove();
    const panel=document.createElement('section');
    panel.className='ez-card free-limit';
    panel.dataset.mode=mode;
    panel.dataset.paused=String(stop);
    panel.setAttribute('aria-labelledby','freeLimitTitle');
    const label=document.createElement('div');
    label.className='ez-label';
    label.textContent=resume?'Resume review · Free plan':'Practice Q&A · Free plan';
    const title=document.createElement('h2');
    title.id='freeLimitTitle';
    const name=document.getElementById('authUserName').textContent.trim().split(/\s+/)[0];
    const email=document.getElementById('authUserEmail').textContent;
    const first=name && name!==email.split('@')[0] && name.length<=30 ? ', '+name : '';
    title.textContent=resume
      ? (blocked?'You’ve used your free resume review.':'Your free resume review is complete.')
      : blocked?'You’ve used all 8 free practice replies.':'We’ve made a good start'+first+'.';
    const detail=document.createElement('p');
    const goal=DASH_PROFILE?.target_role_title;
    const confirmed=goal && goal.length<=70 && ['stated','discovered'].includes(DASH_PROFILE.target_source);
    const invitation=confirmed
      ? 'Explore '+goal+' roles in My Career or revisit your past work.'
      : 'In My Career, you can set a goal, explore roles and revisit past work.';
    detail.textContent=resume && !blocked
      ? 'You can still ask questions about this review. Explore My Career to plan your next step, or see options for a new review.'
      : (!blocked?'You’ve used all 8 free practice replies. ':'')+invitation;
    const copy=document.createElement('div');
    copy.setAttribute('role','status');
    copy.append(title,detail);
    const actions=document.createElement('div');
    actions.className='ez-actions';
    const explore=document.createElement('button');
    explore.className='ez-button primary';
    explore.textContent='Explore My Career';
    explore.onclick=goToDashboard;
    const plans=document.createElement('button');
    plans.className='ez-button';
    plans.textContent='View plans and pricing';
    plans.onclick=()=>openPricingModal(mode);
    actions.append(explore,plans);
    panel.append(label,copy,actions);
    msgEl.append(panel);
    inputEl.placeholder=stop?'Draft here or start a new chat…':'Ask about this review…';
    if(stop)sendBtn.setAttribute('aria-describedby',title.id);
    updateSendBtnState();
    refreshStartOverRow();
    scrollMain();
  }
  // Keep rejected input out of history. A draft typed while waiting belongs
  // to the user too, so preserve both parts in their original order.
  function restoreDraft(text){
    if(!text)return;
    if(VOICE.listening)voiceStop();
    inputEl.value=text+(inputEl.value?'\n\n'+inputEl.value:'');
    updateSendBtnState();
  }
  function detach(){
    if(MODE!=='chat' || card()?.dataset.mode!=='resume')return;
    card().remove();
    inputEl.placeholder='Message Ezzy…';
  }
  return {show,refresh,reset,paused,exhausted,restoreDraft,detach};
})();
