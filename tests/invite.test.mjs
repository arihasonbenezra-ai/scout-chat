import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const page = readFileSync(new URL('../api/_admin-pages/invite.html', import.meta.url), 'utf8');

function setup() {
  const fields = {
    fn: { value: '' },
    bl: { value: page.match(/id="bl"[^>]+value="([^"]+)"/)[1] },
    email: {
      innerHTML: page.split('<div id="email">')[1].split('</div>')[0].replace('&rarr;', '→'),
      get innerText() { return this.innerHTML.replace(/<[^>]*>/g, ''); }
    },
    ok: {}
  };
  const clipboard = { write([item]) { this.item = item; } };
  const context = {
    document: { getElementById: id => fields[id] },
    navigator: { clipboard },
    ClipboardItem: class { constructor(data) { Object.assign(this, data); } },
    URL, Blob
  };
  runInNewContext(page.split('<script>')[1].split('</script>')[0], context);
  return { ...fields, clipboard, copy: context.copyEmail };
}

test('invite initializes both links and copies personalized HTML and a usable text URL', async () => {
  const { fn, bl, email, clipboard, copy } = setup();
  assert.equal(email.innerHTML.split(bl.value).length, 3);
  fn.value = 'Jo & <Sam>';
  bl.value = 'https://example.com/book?a=1&b=2';
  await copy();
  const html = await clipboard.item['text/html'].text();
  assert.ok(html.includes('src="https://app.meetezzy.com/email/ezzy-coral.png"'));
  assert.ok(html.includes('src="https://app.meetezzy.com/email/ezzy-encouraging.png"'));
  assert.ok(html.includes('bgcolor="#faf3f0"'));
  assert.ok(html.includes('A little about Ezzy'));
  assert.match(html, /Hi Jo &amp; &lt;Sam&gt;,/);
  assert.equal(html.split('href="https://example.com/book?a=1&amp;b=2"').length, 3);
  assert.ok((await clipboard.item['text/plain'].text()).includes(bl.value));
});

test('missing name or invalid booking link prevents copying', async () => {
  const { fn, bl, email, clipboard, copy } = setup();
  await copy();
  assert.equal(clipboard.item, undefined);
  fn.value = 'Jo';
  for (const value of ['', 'bad link', 'javascript:void(0)']) {
    bl.value = value;
    await copy();
    assert.equal(clipboard.item, undefined);
    assert.equal(email.innerHTML.match(/href=/g).length, 1);
  }
});
