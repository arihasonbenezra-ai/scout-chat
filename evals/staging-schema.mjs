// Build from committed SQL so unrelated working-tree edits cannot enter staging.
// Run at the repository root. Never connects to a database.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function stagingSchema() {
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'});
  const revision = git('rev-parse','HEAD').trim();
  const files = git('ls-tree','-r','--name-only',revision,'--','supabase/migrations')
    .split('\n').filter(file=>file.endsWith('.sql')).sort();
  if (!files.length) throw Error('Missing migration history');
  return [
    '-- Isolated staging only. Committed migrations from ' + revision,
    'begin;',
    readFileSync('supabase/staging/legacy.sql','utf8'),
    ...files.map(file=>'-- '+file+'\n'+git('show',revision+':'+file)),
    'commit;'
  ].join('\n');
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  process.stdout.write(stagingSchema());
}
