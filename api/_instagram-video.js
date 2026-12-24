import {randomUUID} from 'node:crypto';
const maxSize=40*1024*1024;
const validPath=(account,path)=>typeof path==='string' &&
  path.startsWith(account.id+'/videos/') && /^[0-9a-f-]{36}\.mp4$/.test(path.slice((account.id+'/videos/').length));
export function videoPublishing({storage,checkBucket,api,sign,probe}) {
  async function validate(account,body){
    if(body.confirmed!==true || body.accountId!==account.id || !validPath(account,body.videoPath) ||
      typeof body.caption!=='string' || body.caption.length>2200)throw Error('Review the Reel and destination account first.');
    const {size,type,header}=await probe(body.videoPath);
    if(!(size>0 && size<=maxSize) || !type.startsWith('video/mp4') || header.subarray(4,8).toString()!=='ftyp')
      throw Error('Upload a valid MP4 under 40 MB.');
    return body.videoPath;
  }
  return {
    validate,
    async upload(account,body){
      if(!Number.isFinite(body.size) || body.size<1 || body.size>maxSize)throw Error('Export an MP4 under 40 MB.');
      await checkBucket(true);
      const path=account.id+'/videos/'+randomUUID()+'.mp4';
      const result=await storage('/object/upload/sign/ezzy-admin-instagram/'+path,'POST',{});
      if(typeof result.url!=='string' || !result.url.startsWith('/object/upload/sign/'))throw Error('Could not prepare the private video upload.');
      return {path,url:'https://peksgdlfrnymkzlrbsgi.supabase.co/storage/v1'+result.url};
    },
    async prepare(account,row){
      if(!validPath(account,row.image_path))throw Error('The queued video path is invalid.');
      const url=await sign(row.image_path);
      const result=await api(account.token,account.id+'/media',{
        media_type:'REELS',video_url:url,caption:row.caption,share_to_feed:'true'
      },'POST');
      if(!result.id)throw Error('Instagram could not prepare the Reel.');
      return result.id;
    },
    async finish(account,row){
      const {status_code}=await api(account.token,row.container_id,{fields:'status_code'});
      if(status_code==='IN_PROGRESS')return {waiting:true};
      if(status_code!=='FINISHED')throw Error('Instagram could not process the Reel. Check the MP4 and account status.');
      // As soon as this request is sent, failure is uncertain. Never retry it.
      try{
        const result=await api(account.token,account.id+'/media_publish',{creation_id:row.container_id},'POST');
        if(!result.id)throw Error();
        return {published:result.id};
      }catch{throw Error('Publication unconfirmed. Check Instagram before rescheduling.')}
    }
  };
}
