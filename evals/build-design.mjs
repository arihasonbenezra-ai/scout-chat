// Package only the public component gallery. Never deploy the app directory as the gallery.
import { copyFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export async function buildGallery() {
  const out = await mkdtemp(join(tmpdir(), 'ezzy-design-'));
  await mkdir(join(out, 'js'));
  for (const file of ['favicon.svg', 'js/design.css', 'js/shell.css', 'js/face.css', 'js/face.js']) {
    await copyFile(new URL('../' + file, import.meta.url), join(out, file));
  }
  const source = await readFile(new URL('../api/_admin-pages/design.html', import.meta.url), 'utf8');
  // The exported page sits alongside js/ and can also be opened from disk.
  const html = source.replace(/(href|src)="\.\.\//g, '$1="./');
  await writeFile(join(out, 'index.html'), html);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(await buildGallery());
}
