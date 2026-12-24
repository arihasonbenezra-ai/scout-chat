// The same 32-unit drawing drives the app and the expression preview.
(function(){
  // Ezzy always supports the user. Keep smiles warm, even during hard feedback.
  // Eye offset X/Y, half-width, half-height, arch, right-eye drop.
  // Mouth half-width, Y, corner lift, curve depth, opening.
  const shapes = {
    default:     [[0,0,1.8,1.8,0,1],    [3.5,21,0,1.4,0]],
    listening:   [[0,0,2.32,2.32,0,.7],   [3.2,21,0,1.1,0]],
    thinking:    [[1.65,-2.65,1.7,1.7,0,.5],  [2,20.7,0,.8,0]],
    curious:     [[1.7,0,1.8,1.8,0,.7], [3.6,21.4,1.4,1.2,0]],
    delighted:   [[0,.6,2.3,0,1.7,0],   [4.7,20,0,2.6,0]],
    encouraging: [[0,.3,1.85,1.7,.35,.3], [4.6,20.7,0,1.55,0]],
    surprised:   [[0,-.5,2.4,2.4,0,0],  [1.45,21,0,-1.45,2.9]],
    focused:     [[-1,1.2,1.8,1.8,0,.2], [2.8,21.5,0,1.1,0]],
    celebrating: [[0,0,2.3,0,1.8,0],    [4.6,19,0,.35,3.6]],
    sleeping:    [[0,1,2.1,0,0,0],      [3,21,0,1,0]]
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const instances = new WeakMap();

  function mount(svg){
    svg.classList.add('ezzy-face');
    svg.innerHTML = '<circle cx="16" cy="16" r="14" fill="#F26B5E"/>' +
      '<g class="features" fill="#000"><g class="gaze"><g class="eyes"><path/><path/></g></g><path class="mouth"/></g>' +
      '<g class="confetti" fill="none" stroke-width="1.35" stroke-linecap="round">' +
      '<path stroke="#df5447" d="M2 6l-1-2m29 1 1-2"/><path stroke="#bc851d" d="M5 3V1m24 8 2-1"/>' +
      '<path stroke="#37816d" d="M1 11l1.5.4M26 3l-.5-2"/></g>';
    const eyes = svg.querySelectorAll('.eyes path');
    const mouth = svg.querySelector('.mouth');
    let pose, frame;

    function draw(values){
      pose = values;
      const [dx,dy,w,h,arch,drop,width,y,lift,curve,open] = values;
      eyes.forEach((eye,i)=>{
        const x = 11 + i*10 + dx, cy = 14 + dy + i*drop;
        // Closed eyes keep a soft round stroke as the open oval flattens.
        const stroke = Math.max(0,1.6-2*h);
        const r = w - stroke*.35;
        const top = cy - (arch+h)*4/3, bottom = cy - (arch-h)*4/3;
        eye.setAttribute('stroke-width',stroke);
        eye.setAttribute('d',`M${x-r} ${cy} C${x-r} ${top} ${x+r} ${top} ${x+r} ${cy} C${x+r} ${bottom} ${x-r} ${bottom} ${x-r} ${cy}Z`);
      });
      const a = 16-width, b = 16+width, mid = y-lift/2;
      const inset = Math.max(0,1-open/2)*width*2/3;
      const top = mid+curve*4/3, bottom = mid+(curve+open)*4/3;
      mouth.setAttribute('d',`M${a} ${y} C${a+inset} ${top} ${b-inset} ${top} ${b} ${y-lift} C${b-inset} ${bottom} ${a+inset} ${bottom} ${a} ${y}Z`);
    }
    return name=>{
      if(svg.dataset.expression===name) return;
      svg.dataset.expression = name;
      svg.classList.toggle('can-blink',shapes[name][0][3]>0);
      cancelAnimationFrame(frame);
      const target = shapes[name].flat(), from = pose;
      if(!from || reduced.matches){ draw(target); return; }
      const start = performance.now();
      function tick(now){
        const t = Math.max(0, Math.min(1,(now-start)/230));
        const ease = t*t*(3-2*t);
        draw(target.map((n,i)=>from[i]+(n-from[i])*ease));
        if(t<1) frame=requestAnimationFrame(tick);
      }
      frame=requestAnimationFrame(tick);
    };
  }

  function paint(svg,name){
    if(!instances.has(svg)) instances.set(svg,mount(svg));
    instances.get(svg)(name);
  }
  window.EzzyArt = {paint, names:Object.keys(shapes)};
  const header = document.getElementById('ezzy-header');
  // Keep the static mark if this environment cannot render animated SVG.
  if(!header || typeof SVGElement==='undefined') return;
  const welcome = document.querySelector('.empty-face');
  const messages = document.getElementById('messages');
  const mic = document.getElementById('micBtn');
  const dashboard = document.getElementById('dashboard');
  const jobs = new Set();
  let listening = false;
  let reaction, resetTimer, idleTimer, asleep = false;

  function update(){
    const chat = !dashboard.classList.contains('show');
    listening = chat && mic.classList.contains('listening');
    const thinking = chat && messages.querySelector('#typing, .discovery[data-busy]');
    let state = reaction || (asleep ? 'sleeping' : 'default');
    if(jobs.size && reaction!=='celebrating') state='focused';
    if(thinking) state='thinking';
    if(listening) state='listening';
    paint(header,state);
    paint(welcome,listening || asleep ? state : (welcome.matches(':hover')?'curious':'default'));
  }
  function react(name){
    clearTimeout(resetTimer);
    reaction = name;
    if(name) resetTimer=setTimeout(()=>react(null),name==='celebrating' ? 4200 : 3000);
    update();
  }
  function wake(){
    if(asleep){ asleep=false; update(); }
    clearTimeout(idleTimer);
    idleTimer=setTimeout(()=>{ asleep=true; update(); },120000);
  }
  for(const event of ['pointerdown','keydown','scroll','focusin','pointermove']){
    document.addEventListener(event,wake,{capture:true,passive:true});
  }
  const observer = new MutationObserver(records=>{
    const navigation = records.some(r=>r.target===dashboard && r.oldValue!==dashboard.className);
    const startListening = !listening && mic.classList.contains('listening');
    if(navigation) jobs.clear();
    if(navigation || startListening || messages.querySelector('#typing') || !messages.childElementCount && !dashboard.classList.contains('show')){
      react(null);
    }else update();
  });
  for(const el of [dashboard,mic]) observer.observe(el,{attributeFilter:['class'],attributeOldValue:true});
  observer.observe(messages,{childList:true,subtree:true,attributeFilter:['data-busy']});
  window.EzzyFace = {
    react,
    review(){
      const job = {};
      jobs.add(job);
      update();
      return ()=>{ jobs.delete(job); update(); };
    },
    reply(text,mode){
      if(mode==='trainer' && text.includes('**Scorecard**')){
        const rating = text.match(/\*\*Readiness:\s*([\d.]+)\s*\/\s*10\*\*/);
        const score = Number(rating?.[1]);
        react(score>=8 && score<=10 ? 'delighted' : 'encouraging');
      }else if(mode==='resume' && text.includes('**Resume score:')){
        react('encouraging');
      }else if(/\?[*_”"'\s]*$/.test(text)) react('curious');
      else if(mode==='resume' || mode==='trainer') react('encouraging');
    }
  };
  wake();
  update();
})();
