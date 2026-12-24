const rest='https://peksgdlfrnymkzlrbsgi.supabase.co/rest/v1/';
const minute=60000;
export async function database(path,method='GET',body) {
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const response=await fetch(rest+path,{
    method,signal:AbortSignal.timeout(8000),
    headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json',Prefer:'return=representation'},
    body:body===undefined?undefined:JSON.stringify(body)
  });
  if(!response.ok) throw Error('Scheduled content storage unavailable. Please try again.');
  return response.status===204?null:response.json();
}
const table='instagram_scheduled_posts';
const validId=id=>typeof id==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export function scheduleTime(value,now=Date.now()) {
  if(typeof value!=='string' || !/(Z|[+-]\d{2}:\d{2})$/.test(value)) throw Error('Choose a date and time with a timezone.');
  const time=Date.parse(value);
  if(!Number.isFinite(time) || time<now+2*minute || time>now+90*86400000) throw Error('Choose a time from two minutes to 90 days ahead.');
  return new Date(time).toISOString();
}
export function scheduler(deps) {
  const {checkBucket,write,remove,sign,validate,download,publish,video}=deps;
  return async function schedule(account,op,body={}) {
    const filter='account_id=eq.'+account.id;
    if(op==='schedules') return {items:await database(table+'?'+filter+'&order=scheduled_at.desc&limit=200')};
    if(op==='scheduledPreview') {
      if(!validId(body.id)) throw Error('Choose a scheduled post.');
      const [row]=await database(table+'?'+filter+'&id=eq.'+body.id);
      if(!row) throw Error('Scheduled post not found.');
      if(['published','canceled'].includes(row.status)) throw Error('The queued media has been removed.');
      const url=await sign(row.image_path);
      return {url};
    }
    if(op==='schedule' || op==='publishReelNow') {
      if(!validId(body.id)) throw Error('Review this post again before scheduling.');
      const reel=body.mediaType==='REELS';
      if(op==='publishReelNow' && !reel)throw Error('Choose a Reel first.');
      const due=op==='publishReelNow'?new Date().toISOString():scheduleTime(body.scheduledAt);
      const bytes=reel?null:validate(account,body);
      if(reel)await video.validate(account,body);
      await checkBucket(true);
      const imagePath=reel?body.videoPath:account.id+'/scheduled-images/'+body.id+'.jpg';
      // Keep each queue item immutable. The UUID also prevents double submission.
      if(!reel)await write(imagePath,bytes,false);
      try {
        const [row]=await database(table,'POST',{id:body.id,account_id:account.id,username:account.username,
          caption:body.caption,image_path:imagePath,scheduled_at:due,media_type:reel?'REELS':'IMAGE'});
        return {item:row};
      } catch {
        // Preserve the image when a timed-out database insert might have succeeded.
        // An administrator can inspect an orphaned image before removing it.
        throw Error('Scheduling was not confirmed. Refresh Scheduled Content before trying again.');
      }
    }
    if(op==='cancelSchedule') {
      if(!validId(body.id)) throw Error('Choose a scheduled post.');
      const [row]=await database(table+'?'+filter+'&id=eq.'+body.id+'&status=eq.scheduled','PATCH',
        {status:'canceled',updated_at:new Date().toISOString()});
      if(!row) throw Error('This post is already processing or no longer scheduled. Refresh the queue.');
      await remove(row.image_path).catch(()=>{});
      return {item:row};
    }
    if(op==='scheduleCron') {
      const [row]=await database('rpc/claim_instagram_scheduled_post','POST',{p_account_id:account.id});
      if(!row) return {processed:0};
      let result;
      try {
        if(row.media_type==='REELS'){
          if(!row.container_id){
            const container=await video.prepare(account,row);
            await database(table+'?id=eq.'+row.id+'&status=eq.publishing','PATCH',{
              status:'processing',container_id:container,processing_started_at:new Date().toISOString(),updated_at:new Date().toISOString()
            });
            return {processed:1,processing:row.id};
          }
          result=await video.finish(account,row);
          if(result.waiting){
            // Stop polling a broken container after thirty minutes.
            if(Date.now()-Date.parse(row.processing_started_at || row.updated_at)>30*60000)throw Error('Instagram processing timed out. Check the video and reschedule.');
            await database(table+'?id=eq.'+row.id+'&status=eq.publishing','PATCH',{
              status:'processing',updated_at:new Date().toISOString()
            });
            return {processed:1,processing:row.id};
          }
        }else{
          const bytes=await download(row.image_path);
          result=await publish(account,{confirmed:true,accountId:account.id,caption:row.caption,
            image:'data:image/jpeg;base64,'+bytes.toString('base64')});
        }
      } catch(error) {
        const uncertain=/unconfirmed|Already submitted/.test(error.message);
        await database(table+'?id=eq.'+row.id+'&status=eq.publishing','PATCH',{
          status:uncertain?'needs_review':'failed',error:error.message.slice(0,400),updated_at:new Date().toISOString()
        });
        return {processed:1,failed:true};
      }
      // If this save fails, keep 'publishing'. Never repeat the Meta publish.
      await database(table+'?id=eq.'+row.id+'&status=eq.publishing','PATCH',{
        status:'published',published_id:result.published,updated_at:new Date().toISOString()
      });
      await remove(row.image_path).catch(()=>{});
      return {processed:1,published:row.id};
    }
    throw Error('Unknown scheduling operation.');
  };
}
