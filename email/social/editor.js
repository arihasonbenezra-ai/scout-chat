const byId = id => document.getElementById(id);
const fields = ['layout','color','expression','label','headline','before','body','button','screen','screenNote'];
const picker = byId('post');
const canvas = byId('c');
const download = byId('download');
const drafts = new Map();
const originals = new Map();
const exampleFields = {question:'exampleQuestion',answer:'exampleAnswer',feedback:'exampleFeedback'};
let current,hasExample=false,customScreen=false;
EzzyArt.paint(document.querySelector('.brand svg'),'default');
const starters=document.createElement('optgroup'),examples=document.createElement('optgroup');
starters.label='Reusable templates';
examples.label='Product examples';
for(const [slug,p] of Object.entries(launchPlan.images))starters.append(new Option(p.title,slug));
for(const [slug,p] of Object.entries(posts))examples.append(new Option(p.title,slug));
picker.append(starters,examples);
Object.assign(posts,launchPlan.images);
picker.value='meet-ezzy';
byId('swapScreen').onclick=()=>{
  if(!confirm('Choose a different screenshot? The headline, supporting text, caption and example will clear so you can write matching copy. Restore original will undo this.'))return;
  render();
  if(!originals.has(current))originals.set(current,{template:current,format:byId('format').value,values:drafts.get(current),caption:byId('caption').value});
  customScreen=true;hasExample=false;
  for(const id of ['headline','body','before','button','caption',...Object.values(exampleFields)])byId(id).value='';
  byId('caption').dispatchEvent(new Event('input',{bubbles:true}));
  render();byId('screen').focus();
};
byId('writeExample').onclick=()=>{
  render();
  if(!originals.has(current))originals.set(current,{template:current,format:byId('format').value,values:drafts.get(current),caption:byId('caption').value});
  hasExample=true;
  byId('exampleEditor').open=true;
  render();
  byId('exampleQuestion').focus();
};
for (const name of EzzyArt.names) byId('expression').add(new Option(name[0].toUpperCase()+name.slice(1),name));

function render() {
  const product = ProductVisuals.layouts.includes(byId('layout').value);
  const custom = current==='blank' || customScreen;
  if(!custom){
    byId('screen').value=posts[current].screen;
    byId('screenNote').value=ProductVisuals.metadata(posts[current].screen).description;
  }
  byId('inkBackground').hidden = !product;
  byId('expressionControl').hidden=product;
  byId('expressionControl').parentElement.style.gridTemplateColumns=product?'1fr':'';
  if(!product && byId('color').value==='ink')byId('color').value='paper';
  const values = Object.fromEntries(fields.map(key=>[key,byId(key).value]));
  if(customScreen)values.customScreen=true;
  if(hasExample){
    values.example=Object.fromEntries(Object.entries(exampleFields).map(([key,id])=>[key,byId(id).value.trim()]));
    values.screenNote=Object.values(values.example).join(' ');
  }
  byId('recreateTools').hidden=!product && !originals.has(current);
  byId('recreatePost').hidden=!product;
  byId('restorePost').hidden=!originals.has(current);
  byId('swapScreen').hidden=!product || (custom && !hasExample);
  byId('writeExample').hidden=!product || hasExample;
  byId('pairedScreen').textContent=product && !custom && !hasExample ?
    'Includes “'+ProductVisuals.metadata(values.screen).name+'”. Change the screenshot or write a conversation for any role.' : '';
  byId('screenControls').hidden=!product || !custom || hasExample;
  byId('exampleEditor').hidden=!product || !hasExample;
  byId('screenSource').textContent=ProductVisuals.metadata(values.screen)?.illustrative?'Captured from the marketing site · illustrative coaching example.':'Uploaded screenshot · saved in this browser.';
  const chat = values.layout==='chat', brain = values.layout==='brain';
  byId('extra').hidden = !chat && values.layout!=='rewrite';
  byId('prompt').textContent = chat ? 'Ezzy’s question' : 'Before';
  byId('detail').textContent = brain ? 'Five connections, one per line' : chat ? 'Your reply' : values.layout==='rewrite' ? 'After' : product ? 'Supporting copy' : 'Body';
  byId('body').rows = brain ? 5 : 3;
  canvas.height = Number(byId('format').value);
  const error = product && hasExample && Object.values(values.example).some(line=>!line)
    ? 'Complete all three parts of the conversation.' : drawPost(canvas,values);
  byId('size').textContent = '1080 × '+canvas.height;
  byId('error').textContent = error;
  const image = byId('out');
  const source=hasExample?'Illustrative coaching example':ProductVisuals.metadata(values.screen)?.source;
  image.alt = [values.label,values.headline,!byId('extra').hidden && values.before,values.body,values.button,product && values.screenNote,product && source,'meetezzy.com'].filter(Boolean).join(' ');
  image.src = canvas.toDataURL('image/png');
  if (error) {
    download.removeAttribute('href');
    download.setAttribute('aria-disabled','true');
  } else {
    download.removeAttribute('aria-disabled');
    download.download = 'ezzy-'+current+'-'+canvas.height+'.png';
    download.href = image.src;
  }
  drafts.set(current,values);
}

function loadTemplate() {
  current = picker.value;
  const post = drafts.get(current) || posts[current];
  if(launchPlan.images[current] && !drafts.has(current))byId('format').value=current==='demo'?'1350':'1920';
  customScreen=!!post.customScreen;
  hasExample=!!post.example;
  byId('exampleEditor').open=hasExample;
  for(const [key,id] of Object.entries(exampleFields)) byId(id).value=post.example?.[key] || '';
  for (const key of fields) byId(key).value = post[key] ?? (key==='label' ? post.title : key==='screen' ? 'strength' : key==='screenNote' ? ProductVisuals.metadata(post.screen || 'strength')?.description || '' : '');
  render();
}
function screenMenu(selected=byId('screen').value || 'strength'){
  byId('screen').replaceChildren();
  for(const item of ProductVisuals.list())byId('screen').add(new Option(item.name,item.id));
  byId('screen').value=selected;
}
screenMenu();
byId('screen').addEventListener('change',()=>{
  byId('screenNote').value=ProductVisuals.metadata(byId('screen').value)?.description || '';
  render();
});
byId('screenUpload').onchange=async()=>{
  try{
    const id=await ProductVisuals.upload(byId('screenUpload').files[0]);
    if((current!=='blank' && !customScreen) || hasExample){screenMenu();return}
    screenMenu(id);byId('screenNote').value='';
    if(!ProductVisuals.layouts.includes(byId('layout').value))byId('layout').value='closeup';
    render();
  }catch(error){byId('error').textContent=error.message}
  finally{byId('screenUpload').value=''}
};
ProductVisuals.ready.then(()=>{screenMenu();render()});
const requested = window.frameElement?.dataset.post || new URLSearchParams(location.search).get('post');
if (Object.hasOwn(posts,requested)) picker.value = requested;
picker.addEventListener('change',loadTemplate);
let pending;
for (const id of [...fields,...Object.values(exampleFields),'format']) {
  byId(id).addEventListener('input',()=>{
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(render);
  });
}
loadTemplate();
document.fonts.load('500 48px Geist').then(render).catch(()=>{
  byId('error').textContent = 'Geist could not load. Preview and export use your system font.';
});
