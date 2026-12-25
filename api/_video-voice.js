const base='https://api.elevenlabs.io';
// Only the narration and its timing use phonetic spelling. Keep the editor copy intact.
export function narrationLine(line){
  return line.trim()
    .replace(/\b(?:https?:\/\/)?(?:www\.)?meet\s*(?:ezzy|easy)\s*(?:\.|\bdot\b)\s*com\b\/?/gi,'meet Ehz-ee dot com')
    .replace(/\bmeetezzy\b/gi,'meet Ehz-ee')
    .replace(/\bezzy\b/gi,'Ehz-ee');
}

export function sceneTiming(lines,alignment) {
  const chars=alignment?.characters?.join('');
  const starts=alignment?.character_start_times_seconds,ends=alignment?.character_end_times_seconds;
  if(!chars || !Array.isArray(starts) || !Array.isArray(ends) || chars.length!==starts.length) throw Error('ElevenLabs did not return usable narration timing. Try generating again.');
  let from=0;
  const cues=lines.map(line=>{
    const start=chars.toLowerCase().indexOf(line.toLowerCase(),from);
    if(start<0 || !Number.isFinite(starts[start])) throw Error('The narration timing did not match the script. Try spelling out numbers or abbreviations.');
    from=start+line.length;
    return starts[start];
  });
  const end=ends.at(-1);
  if(!Number.isFinite(end) || end>60 || end<1 || cues.some((cue,i)=>i && cue<=cues[i-1])) throw Error('Keep the narration between one and sixty seconds.');
  return {cues:cues.map((cue,i)=>i?cue:0),duration:Math.max(3,Math.min(60,end+0.6))};
}
export default async function videoVoice(body,res) {
  const key=process.env.ELEVENLABS_API_KEY?.trim();
  if(!key) return res.status(body.op==='videoVoices'?200:503).json(body.op==='videoVoices'?{configured:false,voices:[]}:{error:'Add a working ElevenLabs key to generate narration. You can still preview and export silently.'});
  try{
    if(body.op==='videoVoices'){
      const response=await fetch(base+'/v2/voices?page_size=100',{headers:{'xi-api-key':key},signal:AbortSignal.timeout(12000)});
      if(!response.ok){
        const error=await response.json().catch(()=>({}));
        return res.status(400).json({error:error.detail?.status==='missing_permissions'?
          'Enable Voices read on the ElevenLabs key.':'ElevenLabs rejected the saved key. Update it and try again.'});
      }
      const data=await response.json();
      return res.status(200).json({configured:true,voices:(data.voices || []).map(v=>({id:v.voice_id,name:v.name})).sort((a,b)=>a.name.localeCompare(b.name))});
    }
    if(body.op!=='videoVoiceover') return res.status(400).json({error:'Unknown video operation.'});
    const {lines,voiceId}=body;
    if(!Array.isArray(lines) || lines.length<2 || lines.length>8 ||
      !lines.every(s=>typeof s==='string' && s.trim() && s.length<=280) ||
      lines.join(' ').length>1200 || !/^[a-zA-Z0-9_-]{10,80}$/.test(voiceId || '')){
      return res.status(400).json({error:'Use two to eight scenes, under 1,200 spoken characters, and select a voice.'});
    }
    const spoken=lines.map(line=>narrationLine(line).replace(/\s+/g,' '));
    // Scene boundaries are timing cues, not paragraph breaks.
    const text=spoken.join(' ');
    if(text.length>1200)return res.status(400).json({error:'Shorten the narration to 1,200 characters including the spoken website address.'});
    const response=await fetch(base+'/v1/text-to-speech/'+voiceId+'/with-timestamps?output_format=mp3_44100_128',{
      method:'POST',headers:{'xi-api-key':key,'Content-Type':'application/json'},signal:AbortSignal.timeout(45000),
      body:JSON.stringify({text,model_id:'eleven_v3',language_code:'en',
        voice_settings:{stability:1,similarity_boost:0.8,use_speaker_boost:true}})
    });
    if(!response.ok){
      const error=await response.json().catch(()=>({}));
      return res.status(400).json({error:error.detail?.status==='missing_permissions'?
        'Enable Text-to-speech on the ElevenLabs key.':response.status===401?
          'ElevenLabs rejected the key. Update it and try again.':'ElevenLabs could not generate narration. Check voice access and available credits.'});
    }
    const data=await response.json();
    const timing=sceneTiming(spoken,data.alignment || data.normalized_alignment);
    if(typeof data.audio_base64!=='string' || data.audio_base64.length>1800000) throw Error('The generated audio was too large. Shorten the script.');
    return res.status(200).json({audio:data.audio_base64,settingsVersion:'continuous-v3',voiceId,...timing});
  }catch(error){
    return res.status(502).json({error:/^ElevenLabs|^The narration|^Keep the narration|^The generated/.test(error.message)?error.message:'Voice generation timed out. Check ElevenLabs history before generating again.'});
  }
}
