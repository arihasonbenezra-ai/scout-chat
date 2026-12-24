// Uses the logged-in Supabase CLI. No production credentials are downloaded.
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const secret=process.env.INSTAGRAM_SCHEDULE_SECRET;
if(!secret || !/^[0-9a-f]{64}$/.test(secret)) throw Error('Set a 32-byte hex INSTAGRAM_SCHEDULE_SECRET in the server environment first.');
const dir=mkdtempSync(join(tmpdir(),'ezzy-instagram-cron-'));
const file=join(dir,'install.sql');
const sql=`
begin;
do $$
declare existing uuid;
begin
  select id into existing from vault.secrets where name='ezzy_instagram_schedule_secret';
  if existing is null then
    perform vault.create_secret('${secret}', 'ezzy_instagram_schedule_secret', 'Instagram scheduled publishing worker');
  else
    perform vault.update_secret(existing, '${secret}');
  end if;
end $$;
select cron.schedule(
  'ezzy-instagram-scheduled-posts',
  '* * * * *',
  $job$
    select net.http_get(
      url := 'https://app.meetezzy.com/api/admin?job=instagram-scheduled',
      headers := jsonb_build_object('Authorization', 'Bearer ' ||
        (select decrypted_secret from vault.decrypted_secrets where name='ezzy_instagram_schedule_secret')),
      timeout_milliseconds := 55000
    );
  $job$
);
commit;
`;
try{
  writeFileSync(file,sql,{mode:0o600});
  const result=spawnSync('supabase',['db','query','--linked','--file',file,'--output','json'],{encoding:'utf8'});
  if(result.status!==0) throw Error('Scheduler installation failed. Inspect the database job configuration.');
  console.log('Instagram publishing worker installed. Runs every minute.');
}finally{unlinkSync(file);rmdirSync(dir)}
