// A synthetic six-turn interview. All storage, accounts and history stay in memory.
import chat from '../api/chat.js';

export function transcript() {
  const messages = [{role:'user',content:'Start the session now.'}];
  for (const [question,answer] of [
    ['What did you own?', 'I owned recruiting for two engineering teams.'],
    ['What changed?', 'I reduced time to hire from 60 days to 40 days.'],
    ['How did you do it?', 'I built a weekly review with hiring managers.'],
    ['Tell me about pushback.', 'One manager resisted so I piloted it with a single team.'],
    ['How did you measure that?', 'I tracked days from job opening to signed offer.'],
    ['How long did the pilot run?', 'Six weeks.']
  ]) messages.push({role:'assistant',content:question},{role:'user',content:answer});
  return messages;
}

export async function runMock(messages, model, {saved=[],fail=false,owned=true,role='Senior Recruiter'}={}) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (url === 'https://api.anthropic.com/v1/messages') return model(JSON.parse(opts.body), () => original(url,opts));
    const path = new URL(url).pathname;
    if (path.endsWith('/user')) return Response.json({id:'fixture'});
    if (path.endsWith('/subscriptions')) return Response.json([{plan:'career',status:'active'}]);
    if (path.endsWith('/conversations')) return Response.json(owned ? [{id:'session',prep_scores:saved.map(()=>({id:'score'}))}] : []);
    if (path.endsWith('/prep_scores')) {
      if (opts.method === 'POST') {
        if (fail) return Response.json({}, {status:503});
        saved.push(...JSON.parse(opts.body));
      }
      return Response.json(saved);
    }
    return Response.json([]);
  };
  try {
    return await chat({method:'POST',headers:{authorization:'Bearer fixture'},body:{
      mode:'mock',role,messages,conversationId:'session'
    }},{setHeader(){},status(n){this.code=n;return this;},json(d){
      if (this.code!==200) throw Error('Chat HTTP '+this.code);
      return d.content.find(b=>b.type==='text').text;
    }});
  } finally { globalThis.fetch = original; }
}
