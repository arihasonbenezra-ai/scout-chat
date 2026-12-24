import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGallery } from '../evals/build-design.mjs';

test('standalone gallery packages only the public examples and shared app assets', async t => {
  const dir = await buildGallery();
  t.after(() => rm(dir, {recursive:true, force:true}));
  const assets = ['favicon.svg', 'js/design.css', 'js/face.css', 'js/face.js', 'js/shell.css'];
  assert.deepEqual((await readdir(dir, {recursive:true})).sort(), [...assets,'index.html','js'].sort());
  for (const path of assets) {
    assert.deepEqual(await readFile(join(dir, path)), await readFile(new URL('../'+path, import.meta.url)));
  }
  const html = await readFile(join(dir,'index.html'), 'utf8');
  const linked = new Set();
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (url.startsWith('#')) {
      assert.ok(html.includes('id="'+url.slice(1)+'"'), url);
    } else if (!url.startsWith('https://fonts.googleapis.com/')) {
      assert.ok(url.startsWith('./'), url);
      linked.add(new URL(url, 'https://design.meetezzy.com/').pathname.slice(1));
    }
  }
  assert.deepEqual([...linked].sort(),assets);
  assert.doesNotMatch(html,/localhost|127\.0\.0\.1|\/api\/|EZZY_.*\.md/);
});
