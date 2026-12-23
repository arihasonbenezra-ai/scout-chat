// A self-contained interview beside the review. Only the approved bullet
// becomes a claim. Never replace the uploaded resume or rescore it here.
function mountDiscovery() {
  if (!RESUME_TEXT || !isCareerPlan()) return;
  const existing = msgEl.querySelector('.discovery');
  if (existing) { msgEl.appendChild(existing); return; }
  const resumeText = RESUME_TEXT;
  const jdText = JD_TEXT;
  const target = TARGET_HINT || ROLE;
  const box = document.createElement('section');
  box.className = 'discovery';
  box.setAttribute('aria-label','Accomplishment discovery');
  box.setAttribute('aria-live','polite');
  msgEl.appendChild(box);
  let owner, quote = '', turns = [], excluded = [], revision = 0;

  function add(tag,text) {
    const elem = document.createElement(tag);
    elem.textContent = text;
    box.appendChild(elem);
    return elem;
  }
  function button(text, action, primary=false) {
    const el = add('button',text);
    el.type = 'button';
    el.className = 'dash-btn' + (primary ? ' primary' : '');
    el.onclick = action;
    return el;
  }
  function field(label, limit, value='') {
    const input = add('textarea','');
    input.setAttribute('aria-label',label);
    input.maxLength = limit;
    input.value = value;
    input.rows = 3;
    return input;
  }
  function reset(title) {
    delete box.dataset.busy;
    box.replaceChildren();
    add('strong',title);
  }
  function start() {
    revision++;
    window.EzzyFace?.react(null);
    quote = '';
    turns = [];
    reset('What’s missing from your resume?');
    add('p','Explore one example in up to three questions. You’ll review the new bullet before saving it.');
    button('Find a hidden accomplishment',()=>ask([]),true);
  }
  function another() {
    if (quote) excluded = [...excluded,quote].slice(-6);
    quote = '';
    turns = [];
    ask([]);
  }
  async function session() {
    const {data} = await window.supabaseClient.auth.getSession();
    const current = data.session;
    if (!current || (owner && current.user.id !== owner)) throw Error('session changed');
    owner = current.user.id;
    return current;
  }
  async function ask(nextTurns, finish=false) {
    const request = ++revision;
    reset(quote ? 'Reviewing this example…' : 'Looking for a detail worth exploring…');
    box.dataset.busy = 'true';
    button('Cancel',start);
    try {
      const auth = await session();
      if (request !== revision || !box.isConnected) return;
      const r = await fetch(EXTRACT_URL,{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+auth.access_token},
        body:JSON.stringify({action:'discover',resumeText,jdText,target,quote,turns:nextTurns,excluded,finish})
      });
      if (!r.ok) throw Error('request failed');
      const result = await r.json();
      if (request !== revision || !box.isConnected) return;
      turns = nextTurns;
      if (result.done) {
        reset(quote ? 'No new details saved' : 'No other example stood out');
        if (quote) button('Try another example',another,true);
        button('Close',start);
      } else {
        quote = result.quote;
        if (result.question) question(result);
        else review(result);
      }
      scrollMain();
    } catch {
      if (request !== revision || !box.isConnected) return;
      reset('Couldn’t continue this example. Nothing was saved.');
      button('Try again',()=>ask(nextTurns,finish),true);
      button('Cancel',start);
    }
  }
  function question(result) {
    reset('Question ' + (turns.length+1) + ' of up to 3');
    add('blockquote',quote);
    window.EzzyFace?.react('curious');
    add('p',result.question);
    const answer = field(result.question,600);
    answer.placeholder = 'Describe what happened in your own words.';
    const submit = skip => {
      const text = skip ? '' : answer.value.trim();
      ask([...turns,{kind:result.kind,answer:text}]);
    };
    const next = button(turns.length===2 ? 'Review bullet' : 'Continue',()=>submit(false),true);
    next.disabled = true;
    answer.oninput = ()=>{ next.disabled = !answer.value.trim(); };
    button('Skip question',()=>submit(true));
    if (turns.some(t=>t.answer)) button('Draft now',()=>{
      const text=answer.value.trim();
      ask(text ? [...turns,{kind:result.kind,answer:text}] : turns,true);
    });
    if (!turns.length) button('Try another example',another);
    button('Cancel',start);
    answer.focus({preventScroll:true});
  }
  function review(result) {
    reset('Check your new bullet');
    window.EzzyFace?.react('surprised');
    add('blockquote',quote);
    for (const text of result.answers) add('p',text);
    add('small',result.verbatim ? 'Use your own words above to shape a bullet of up to 400 characters.' : 'Edit the draft to reflect exactly what you did.');
    const input = field('Resume bullet',400,result.draft);
    add('small','Saving confirms this bullet is accurate. Ezzy will use it for future coaching and job matches. Your uploaded resume stays unchanged.');
    const status = add('p','');
    const save = button('Confirm and save',async ()=>{
      const text = input.value.trim();
      if (save.disabled) return;
      for (const el of box.querySelectorAll('button, textarea')) el.disabled=true;
      try {
        await session();
        if (!box.isConnected) return;
        const {error} = await window.supabaseClient.from('career_claims').insert({
          user_id:owner,claim_type:'achievement',label:text,status:'fact',
          detail:{origin:'resume_discovery',resume_quote:quote},
          evidence:[{source:'user',quote:text,date:new Date().toISOString().slice(0,10)}]
        });
        if (error && error.code!=='23505') throw error;
        if (!box.isConnected) return;
        if (!error) window.EzzyFace?.react('delighted');
        reset(error ? 'Already in My Career' : 'Saved to My Career');
        add('p',text);
        copyButton(()=>text);
        button('Find another',another);
        scrollMain();
      } catch {
        status.textContent='Couldn’t confirm the save. Your edits are still here. Try again.';
        for (const el of box.querySelectorAll('button, textarea')) el.disabled=false;
      }
    },true);
    input.oninput = ()=>{
      save.disabled = input.value.trim().length < 12;
      status.textContent = save.disabled ? 'Write at least 12 characters to save.' : '';
    };
    input.oninput();
    copyButton(()=>input.value);
    button('Discard',start);
  }
  function copyButton(value) {
    const btn = button('Copy bullet',async ()=>{
      if (!value().trim()) return;
      try { await navigator.clipboard.writeText(value()); btn.textContent='Copied'; }
      catch { btn.textContent='Select the text to copy'; }
    });
  }
  start();
}
