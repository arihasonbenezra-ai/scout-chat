(() => {
  const byId = id => document.getElementById(id);
  const key = 'ezzy_admin_session';
  const routes = new Map([
    ['/admin/access', ['access','Access management']],
    ['/admin/design', ['design','Design system']],
    ['/admin/email', ['studio','Email Studio']],
    ['/email/invite.html', ['email','Walkthrough invitation']],
    ['/email/social/make.html', ['social','Social studio']],
    ['/email/social/index.html', ['templates','Social templates']]
  ]);
  const [tool, title] = routes.get(location.pathname.replace(/\/$/,'')) || ['home','Dashboard'];
  const frame = byId('tool');
  const views = ['gate','notice','access','home','tool'];
  const chips = Array.from(document.querySelectorAll('[data-days]'));
  let revision = 0, expiry;
  document.title = title+' · Ezzy Admin';
  byId('current').textContent = title;
  byId('destination').textContent = 'Sign in to open '+(tool==='home'?'your dashboard':title)+'.';
  frame.title = title;
  frame.dataset.post = new URLSearchParams(location.search).get('post') || '';

  function show(view) {
    for(const id of views) byId(id).hidden = id !== view;
    const signed = ['access','home','tool'].includes(view);
    byId('logout').hidden = !signed;
    byId('back').hidden = byId('current').hidden = !signed || view==='home';
    byId('place').hidden = !byId('back').hidden;
  }
  function token(){
    try {return localStorage.getItem(key)} catch {return null}
  }
  function reset(message=''){
    revision++;
    clearTimeout(expiry);
    frame.removeAttribute('srcdoc');
    byId('grantForm').reset();
    updateChips();
    byId('loginForm').reset();
    byId('resultMsg').textContent = '';
    byId('loginError').textContent = message;
    show('gate');
  }
  function logout(message){
    try {localStorage.removeItem(key)} catch {}
    reset(message);
  }
  function checkExpiry(at){
    clearTimeout(expiry);
    const left = at-Date.now();
    if(left<=0){logout('Your session expired. Please sign in again.');return}
    expiry = setTimeout(()=>checkExpiry(at),Math.min(left,86400000));
  }

  async function request(body){
    const headers = {'Content-Type':'application/json'};
    if(body.action!=='login')headers['x-admin-session'] = token() || '';
    const res = await fetch('/api/admin',{method:'POST',headers,body:JSON.stringify(body),cache:'no-store'});
    if(res.status===401 && body.action!=='login'){
      if(headers['x-admin-session']===token())logout('Your session expired. Please sign in again.');
      return null;
    }
    const data = await res.json();
    if(!res.ok) throw new Error(data.error || 'Please try again.');
    return data;
  }
  async function open(){
    const run = ++revision;
    if(!token()){reset();return}
    show('notice');
    byId('retry').hidden = true;
    byId('status').textContent = 'Opening '+title+'…';
    try {
      const embedded = !['home','access'].includes(tool);
      const data = await request(embedded ? {action:'tool',tool} : {action:'session'});
      if(run!==revision || !data)return;
      if(embedded){
        if(!data.html)throw new Error('This tool is unavailable.');
        frame.srcdoc = data.html;
      }
      show(embedded ? 'tool' : tool);
      checkExpiry(data.expiresAt);
    } catch(e) {
      if(run!==revision)return;
      byId('status').textContent = 'Couldn’t open '+title+'. Check your connection or try again.';
      byId('retry').hidden = false;
      byId('logout').hidden = false;
    }
  }
  byId('loginForm').onsubmit = async event=>{
    event.preventDefault();
    const btn=byId('loginBtn'), run=++revision;
    btn.disabled=true;
    btn.textContent='Signing in…';
    byId('loginError').textContent='';
    try {
      const data=await request({action:'login',email:byId('loginEmail').value.trim(),password:byId('loginPassword').value});
      if(run!==revision)return;
      byId('loginPassword').value='';
      try {localStorage.setItem(key,data.token)} catch {throw new Error('Allow storage in this browser to sign in.')}
      await open();
    } catch(e) {
      if(run===revision)byId('loginError').textContent=e.message;
    } finally {
      btn.disabled=false;
      btn.textContent='Sign in';
    }
  };
  function updateChips(){
    for(const chip of chips)chip.setAttribute('aria-pressed',String(chip.dataset.days===byId('daysInput').value));
  }
  for(const chip of chips)chip.onclick=()=>{
    byId('daysInput').value=chip.dataset.days;
    updateChips();
  };
  byId('daysInput').oninput=updateChips;
  byId('grantForm').onsubmit=async event=>{
    event.preventDefault();
    const btn=byId('submitBtn'),result=byId('resultMsg'),run=revision;
    if(btn.disabled || !token())return;
    const email=byId('email').value.trim(),plan=byId('plan').value,days=Number(byId('daysInput').value);
    const label=byId('plan').selectedOptions[0].textContent;
    btn.disabled=true;
    btn.textContent='Granting…';
    result.classList.remove('success');
    result.textContent='';
    try {
      const data=await request({action:'grant',email,plan,days});
      if(!data || run!==revision)return;
      const end = new Date(data.newExpiry).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
      result.textContent=email+' has '+label+' access until '+end+'.'+(data.hadExistingAccess?' Added to existing time.':'');
      result.classList.add('success');
    } catch(e) {
      if(run===revision)result.textContent=e.message;
    } finally {
      btn.disabled=false;
      btn.textContent='Grant access';
    }
  };
  byId('logout').onclick=()=>logout();
  byId('retry').onclick=open;
  window.addEventListener('storage',e=>{
    if(e.key===key || e.key===null){reset();if(token())open()}
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)open()});
  window.addEventListener('pagehide',e=>{if(e.persisted)reset()});
  updateChips();
  open();
})();
