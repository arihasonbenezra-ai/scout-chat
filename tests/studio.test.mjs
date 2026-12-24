import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const page=readFileSync(new URL('../api/_admin-pages/studio.html',import.meta.url),'utf8');
function setup(){
  const fields=Object.fromEntries([...page.matchAll(/id="(\w+)"/g)].map(([,id])=>[id,{value:'',append(){},focus(){},replaceChildren(){}}]));
  const storage=new Map();
  const clipboard={write([item]){this.item=item},writeText(text){this.text=text}};
  const context={
    document:{getElementById:id=>fields[id],createElement:()=>({append(){}})},
    Option:class {},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    navigator:{clipboard},ClipboardItem:class{constructor(data){Object.assign(this,data)}},
    URL,Blob,clearTimeout(){},setTimeout(){},confirm:()=>true,prompt:()=>'My email'
  };
  runInNewContext(page.split('<script>')[1].split('</script>')[0],context);
  return {fields,storage,clipboard,context};
}

test('one-off email uses safe personalized HTML and plain text without saving',async()=>{
  const {fields:f,storage,clipboard}=setup();
  f.first.value='Jo <&>';
  f.subject.value='For [FIRST NAME]';
  f.body.value='Hi [FIRST NAME],\n<script>test</script>';
  f.button.value='Visit';
  f.link.value='javascript:alert(1)';
  await f.copyEmail.onclick();
  assert.equal(clipboard.item,undefined);
  f.link.value='https://example.org/?a=1&b=2';
  await f.copyEmail.onclick();
  await f.copySubject.onclick();
  assert.equal(clipboard.text,'For Jo <&>');
  const html=await clipboard.item['text/html'].text();
  assert.match(html,/Jo &lt;&amp;&gt;/);
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('a=1&amp;b=2'));
  assert.ok((await clipboard.item['text/plain'].text()).includes(f.link.value));
  assert.equal(storage.size,0);
});

test('templates keep placeholders and exclude the recipient field',()=>{
  const {fields:f,storage}=setup();
  f.library.onchange({target:{value:'starter0'}});
  f.first.value='Recipient';
  f.save.onclick();
  assert.ok(![...storage.values()][0].includes('Recipient'));
  f.blank.onclick();
  f.library.onchange({target:{value:'saved0'}});
  assert.match(f.body.value,/\[FIRST NAME\]/);
  assert.equal(f.first.value,'');
  f.delete.onclick();
  assert.equal([...storage.values()][0],'[]');
});

test('late AI results leave edits intact',async()=>{
  const {fields:f,context}=setup();
  context.fetch=async()=>Response.json({draft:{body:'Generated'}});
  f.prompt.value='Draft a welcome';
  const pending=f.generate.onclick();
  f.body.value='Keep this';
  f.body.oninput();
  await pending;
  assert.equal(f.body.value,'Keep this');
  await f.generate.onclick();
  assert.equal(f.body.value,'Generated');
});
