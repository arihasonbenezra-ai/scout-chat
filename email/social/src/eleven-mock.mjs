import fs from 'fs';
const key = fs.readFileSync(process.env.HOME+'/.config/ezzy/elevenlabs.key','utf8').trim();
const [,, voiceId, outBase] = process.argv;
const LINES = ['[warm] Ever wish you could practice with someone who actually pushes back?', 'Ezzy runs your mock interview like a real hiring manager would.', 'It asks the follow-up... "What did you do, specifically?"', 'It catches the vague answer. "We kind of improved the whole process"? That won\'t land.', '[gently] Then it tells you the one thing to change. Not a pep talk. Just the fix.', '[upbeat] Practice before it counts. Try it free at meet ezzy dot com.'];
const SEP = ['  ', '  ', '  ', '  ', '  '];
const SUBS = ['What did you', 'We kind of', "That won", 'Not a pep'];
let text='', starts=[];
LINES.forEach((l,i)=>{ const body = l.replace(/^\[[^\]]*\]\s*/,''); starts.push(text.length + (l.length - body.length)); text += l + (SEP[i]||''); });
const body = { text, model_id:'eleven_v3', voice_settings:{ stability:0.5, similarity_boost:0.8, use_speaker_boost:true } };
let r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, { method:'POST', headers:{'xi-api-key':key,'Content-Type':'application/json'}, body: JSON.stringify(body) });
if (r.ok) {
  const d = await r.json();
  fs.writeFileSync(outBase+'.mp3', Buffer.from(d.audio_base64,'base64'));
  const al = d.alignment || d.normalized_alignment; const chars = al.characters, st = al.character_start_times_seconds, en = al.character_end_times_seconds;
  // normalized alignment may not be 1:1 with text when tags are stripped; locate each line body in the aligned string
  const aligned = chars.join('');
  let cues=[], from=0;
  for (const l of LINES){ const b=l.replace(/^\[[^\]]*\]\s*/,''); const probe=b.slice(0,12); let k=aligned.indexOf(probe, from); if(k<0){ k=aligned.toLowerCase().indexOf(probe.toLowerCase(), from); } if(k<0){ cues.push(null); continue; } cues.push(+st[k].toFixed(3)); from=k+probe.length; }
  const end = +en[en.length-1].toFixed(3);
  const subs = SUBS.map(p=>{ const k=aligned.indexOf(p); return k<0?null:+st[k].toFixed(3); });
  fs.writeFileSync(outBase+'.json', JSON.stringify({ cues, subs, end, lines: LINES, via:'timestamps' }));
  console.log('cues', JSON.stringify(cues), 'subs', JSON.stringify(subs), 'end', end);
} else {
  const err = await r.text(); console.error('with-timestamps refused', r.status, err.slice(0,200));
  r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, { method:'POST', headers:{'xi-api-key':key,'Content-Type':'application/json'}, body: JSON.stringify(body) });
  if(!r.ok){ console.error('tts failed', r.status, (await r.text()).slice(0,300)); process.exit(1); }
  fs.writeFileSync(outBase+'.mp3', Buffer.from(await r.arrayBuffer()));
  fs.writeFileSync(outBase+'.json', JSON.stringify({ cues:null, lines: LINES, via:'plain' }));
  console.log('plain audio saved; cues to be derived from silences');
}
