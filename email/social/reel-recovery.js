// Browser-local recovery is independent of named drafts and the publishing queue.
// Each open edit and each new recording gets its own key, even across tabs.
export function reelRecovery({status,open}){
  let database,session=crypto.randomUUID(),pending=0,failed=false,revision=0;
  const storeName='reels';
  function db(){
    if(!database)database=new Promise((resolve,reject)=>{
      const req=indexedDB.open('ezzy_reel_recovery',1);
      req.onupgradeneeded=()=>req.result.createObjectStore(storeName,{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
    return database;
  }
  async function transaction(mode,operation){
    const database=await db();
    return new Promise((resolve,reject)=>{
      const tx=database.transaction(storeName,mode);
      const request=operation(tx.objectStore(storeName));
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  const read=id=>transaction('readonly',s=>s.get(id));
  function begin(id=crypto.randomUUID()){
    session=id;revision++;
    status.textContent='';
  }
  // Coalesce rapid edits while retaining the last snapshot of every session.
  const waiting=new Map();
  async function flush(){
    if(pending)return;
    pending++;
    while(waiting.size){
      const [key,entry]=waiting.entries().next().value;
      waiting.delete(key);
      try{
        await transaction('readwrite',s=>s.put(entry.record));
        if(entry.rev===revision)status.textContent='Recovery copy saved in this browser'+(entry.record.post.voice?' with narration.':'.');
        entry.resolve(true);
      }catch{
        failed=true;
        status.textContent='Recovery copy failed. Save a video draft and download your narration before leaving.';
        entry.resolve(false);
      }
    }
    pending--;
  }
  function save(post,at='',id=session){
    const rev=++revision;
    const record={id,at,savedAt:Date.now(),post};
    status.textContent='Saving recovery copy…';
    return new Promise(resolve=>{
      const previous=waiting.get(id);
      waiting.set(id,{record,rev,resolve:result=>{previous?.resolve(result);resolve(result)}});
      flush();
    });
  }
  window.addEventListener('beforeunload',event=>{
    if(pending || failed){event.preventDefault();event.returnValue=true}
  });
  const dialog=document.getElementById('recoverDialog'),list=document.getElementById('recoverList');
  async function show(){
    if(!dialog.open)dialog.showModal();
    list.textContent='Looking for saved edits…';
    try{
      const rows=await transaction('readonly',store=>{
        // Keep only labels in memory when listing large audio records.
        const request=store.openCursor(),items=[];
        request.onsuccess=()=>{
          const cursor=request.result;if(!cursor)return;
          const {id,at,savedAt,post}=cursor.value;
          items.push({id,at,savedAt,title:post.scenes[0].headline,hasVoice:!!post.voice,count:post.scenes.length});
          cursor.continue();
        };
        return {result:items};
      });
      list.textContent=rows.length?'':'No recovery copies in this browser yet.';
      for(const row of rows.sort((a,b)=>b.savedAt-a.savedAt)){
        const section=document.createElement('section'),label=document.createElement('strong'),detail=document.createElement('p');
        label.textContent=row.title || 'Untitled Reel';
        detail.textContent=[new Date(row.savedAt).toLocaleString(),row.count+' scenes',row.hasVoice?'Includes narration':'No recording',row.at?.replace('T',' ')].filter(Boolean).join(' · ');
        const restore=document.createElement('button'),remove=document.createElement('button');
        restore.textContent='Open a copy';remove.textContent='Delete backup';
        restore.onclick=async()=>{
          try{
            const record=await read(row.id);
            if(!record)throw Error('This backup is no longer available.');
            if(await open(record))dialog.close();
          }catch(error){detail.textContent=error.message}
        };
        remove.onclick=async()=>{
          if(!confirm('Permanently delete this recovery copy, including its saved audio?'))return;
          try{await transaction('readwrite',s=>s.delete(row.id));await show()}
          catch{detail.textContent='Could not delete this recovery copy.'}
        };
        section.append(label,detail,restore,remove);list.append(section);
      }
    }catch{list.textContent='Could not read recovery copies. Check site storage permissions.'}
  }
  document.getElementById('recoverClose').onclick=()=>dialog.close();
  for(const id of ['recoverVideo','recoverPlanner'])document.getElementById(id).onclick=show;
  return {begin,save};
}
