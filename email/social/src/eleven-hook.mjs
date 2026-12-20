// One take: three alternative hooks + the shared body. Prints start/end per line so each
// variant can be cut as hook + body at sentence breaks.
import fs from 'fs';
const key = fs.readFileSync(process.env.HOME+'/.config/ezzy/elevenlabs.key','utf8').trim();
const [,, voiceId, outBase] = process.argv;
const LINES = [
  '[serious] This answer gets people rejected. "We kind of improved the whole process."',
  '[serious] One follow-up question sinks a lot of candidates. "What did you do, specifically?"',
  '[serious] Stop saying "we" in your interviews.',
  "[warm] Vague answers don't land. Hiring managers want what you did, and what changed.",
  'Ezzy runs your mock interview like a real one.',
  'It catches the vague answer, and asks the follow-up.',
  'Then it gives you the one thing to fix.',
  '[upbeat] Try it free at meet ezzy dot com.'];
const text = LINES.join('\n\n');
const body = { text, model_id:'eleven_v3', voice_settings:{ stability:0.5, similarity_boost:0.8, use_speaker_boost:true } };
const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, { method:'POST', headers:{'xi-api-key':key,'Content-Type':'application/json'}, body: JSON.stringify(body) });
if(!r.ok){ console.error('tts failed', r.status, (await r.text()).slice(0,300)); process.exit(1); }
const d = await r.json();
fs.writeFileSync(outBase+'.mp3', Buffer.from(d.audio_base64,'base64'));
const al = d.alignment || d.normalized_alignment, aligned = al.characters.join(''), st = al.character_start_times_seconds, en = al.character_end_times_seconds;
const out=[]; let from=0;
for (const l of LINES){ const b=l.replace(/^\[[^\]]*\]\s*/,''); const k=aligned.indexOf(b.slice(0,14), from); const e=aligned.indexOf(b.slice(-8), k)+7; out.push({line:b, start:+st[k].toFixed(3), end:+en[e].toFixed(3)}); from=e; }
const subs = {}; for (const p of ['"We kind','"What did','"we"']) { const k=aligned.indexOf(p); subs[p]=k<0?null:+st[k].toFixed(3); }
fs.writeFileSync(outBase+'.json', JSON.stringify({ lines:out, subs, total:+en[en.length-1].toFixed(3) }, null, 1));
console.log(JSON.stringify(out), JSON.stringify(subs), 'chars', text.length);
