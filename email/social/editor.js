const byId = id => document.getElementById(id);
const fields = ['layout','color','expression','label','headline','before','body','button','screen','screenNote'];
const picker = byId('post');
const canvas = byId('c');
const download = byId('download');
const drafts = new Map();
let current;
EzzyArt.paint(document.querySelector('.brand svg'),'default');
for (const [slug,p] of Object.entries(posts)) picker.add(new Option(p.title,slug));
for (const name of EzzyArt.names) byId('expression').add(new Option(name[0].toUpperCase()+name.slice(1),name));

function render() {
  const product = ProductVisuals.layouts.includes(byId('layout').value);
  byId('inkBackground').hidden = !product;
  byId('expressionControl').hidden=product;
  byId('expressionControl').parentElement.style.gridTemplateColumns=product?'1fr':'';
  if(!product && byId('color').value==='ink')byId('color').value='paper';
  const values = Object.fromEntries(fields.map(key=>[key,byId(key).value]));
  byId('screenControls').hidden=!product;
  byId('screenSource').textContent=ProductVisuals.metadata(values.screen)?.illustrative?'Captured from the marketing site · illustrative coaching example.':'Uploaded screenshot · saved in this browser.';
  const chat = values.layout==='chat', brain = values.layout==='brain';
  byId('extra').hidden = !chat && values.layout!=='rewrite';
  byId('prompt').textContent = chat ? 'Ezzy’s question' : 'Before';
  byId('detail').textContent = brain ? 'Five connections, one per line' : chat ? 'Your reply' : values.layout==='rewrite' ? 'After' : product ? 'Supporting copy' : 'Body';
  byId('body').rows = brain ? 5 : 3;
  canvas.height = Number(byId('format').value);
  const error = drawPost(canvas,values);
  byId('size').textContent = '1080 × '+canvas.height;
  byId('error').textContent = error;
  const image = byId('out');
  image.alt = [values.label,values.headline,!byId('extra').hidden && values.before,values.body,values.button,product && values.screenNote,product && ProductVisuals.metadata(values.screen)?.source,'meetezzy.com'].filter(Boolean).join(' ');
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
for (const id of [...fields,'format']) {
  byId(id).addEventListener('input',()=>{
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(render);
  });
}
loadTemplate();
document.fonts.load('500 48px Geist').then(render).catch(()=>{
  byId('error').textContent = 'Geist could not load. Preview and export use your system font.';
});
