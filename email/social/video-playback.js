// Media play/pause events do not bubble. Capture them so dynamically added queue previews join the group.
export function installVideoPlayback(document,{stopPreview,narrationId='videoNarration'}){
  const media=()=>[...document.querySelectorAll('audio,video')];
  function pauseAll(){stopPreview();for(const player of media())player.pause()}
  document.addEventListener('play',event=>{
    if(!event.target.matches?.('audio,video'))return;
    for(const player of media())if(player!==event.target)player.pause();
    if(event.target.id!==narrationId)stopPreview();
  },true);
  document.addEventListener('pause',event=>{
    if(event.target.id===narrationId && event.target.paused && !event.target.ended)stopPreview();
  },true);
  document.addEventListener('close',event=>{
    if(event.target.tagName==='DIALOG')for(const player of event.target.querySelectorAll('audio,video'))player.pause();
  },true);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseAll()});
  return {pauseAll};
}
