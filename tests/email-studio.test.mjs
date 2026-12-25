import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const page=readFileSync(new URL('../api/_admin-pages/studio.html',import.meta.url),'utf8');
const url=readFileSync(new URL('../api/_admin-pages/invite.html',import.meta.url),'utf8').match(/id="bl"[^>]+value="([^"]+)"/)[1];
function studio(){
  const el=()=>({value:'',checked:false,replaceChildren(){},append(){},focus(){}});
  const fields=Object.fromEntries([...page.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],el()]));
  const drafts=new Map(),clipboard={write([item]){this.item=item}},requests=[];
  const draft={subject:'An invitation',headline:'Walkthrough',body:'Hello [FIRST NAME]',art:'none',button:'',link:''};
  runInNewContext(page.split('<script>')[1].split('</script>')[0],{
    document:{getElementById:id=>fields[id],createElement:el},
    localStorage:{getItem:key=>drafts.get(key),setItem:(key,value)=>drafts.set(key,value)},
    Option:class{},ClipboardItem:class{constructor(data){Object.assign(this,data)}},
    URL,Blob,navigator:{clipboard},setTimeout(){},clearTimeout(){},prompt:()=>'My invite',confirm:()=>true,
    fetch:async(_,options)=>{requests.push(JSON.parse(options.body));return Response.json({draft})}
  });
  const toggle=()=>{fields.booking.checked=!fields.booking.checked;fields.booking.onchange()};
  const choose=value=>fields.library.onchange({target:{value}});
  fields.prompt.value='Invite someone to try Ezzy';
  return {fields,toggle,choose,requests,clipboard,draft,count:()=>fields.email.innerHTML.split(url).length-1};
}
test('AI booking opt-in works without a URL in the prompt, including clipboard and saved templates',async()=>{
  const {fields:f,toggle,choose,requests,clipboard,count}=studio();
  toggle();await f.generate.onclick();
  assert.equal(requests[0].booking,true);
  assert.equal(count(),1);
  assert.equal(f.link.value,url);
  f.first.value='Taylor';
  await f.copyEmail.onclick();
  for(const type of ['text/html','text/plain']){
    const text=await clipboard.item[type].text();
    assert.equal(text.split(url).length,2);
    assert.match(text,/Pick a 30-minute slot/);assert.match(text,/Hello Taylor/);
  }
  f.save.onclick();f.blank.onclick();assert.equal(count(),0);
  choose('saved0');assert.equal(count(),1);assert.equal(f.first.value,'');
  toggle();assert.equal(count(),0);
  choose('starter0');assert.equal(count(),1);
  f.link.value='https://example.test/new';f.link.oninput();
  assert.equal(count(),0);assert.equal(f.booking.checked,false);
});
test('adding scheduling after AI keeps the original link and does not regenerate',async()=>{
  const {fields:f,toggle,choose,requests,count,draft}=studio();
  draft.button='Try Ezzy';draft.link='https://app.meetezzy.com/';
  await f.generate.onclick();assert.equal(count(),0);
  toggle();assert.equal(count(),1);assert.equal(f.link.value,draft.link);
  f.save.onclick();f.blank.onclick();choose('saved0');
  assert.equal(count(),1);assert.match(f.email.innerHTML,/Try Ezzy/);
  toggle();assert.equal(count(),0);assert.equal(f.link.value,draft.link);
  assert.equal(requests.length,1);
});
test('changing booking while drafting prevents an outdated response from replacing a draft',async()=>{
  const {fields:f,toggle,count}=studio();
  const pending=f.generate.onclick();toggle();await pending;
  assert.equal(count(),1);assert.equal(f.body.value,'');
});
