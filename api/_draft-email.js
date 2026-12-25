const properties = {
  subject: {type:'string'},
  headline: {type:'string'},
  body: {type:'string'},
  art: {type:'string', enum:['none','encouraging','coral']},
  button: {type:'string'},
  link: {type:'string'}
};

export default async function draftEmail(prompt, res, booking=false) {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000) {
    return res.status(400).json({error:'Describe the email in 1–2,000 characters.'});
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return res.status(503).json({error:'AI drafting is unavailable. You can still write your email.'});
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:'POST',
      signal:AbortSignal.timeout(25000),
      headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01'},
      body:JSON.stringify({
        model:'claude-haiku-5-5', max_tokens:1400,
        system:`Draft a short email from Ari, founder of Ezzy, a personal AI career coach. Use a warm, direct, conversational voice. No hype, invented facts, HTML or Markdown. Use a short subject and headline. Write the body in short paragraphs separated by blank lines, including a greeting with [FIRST NAME] and a sign-off. Choose art for the tone. Only include a button and link together for an exact HTTPS URL supplied by the user. Otherwise return empty strings for both and use a reply request if appropriate.${booking?' Studio will add a separate 30-minute scheduling button. Invite the recipient to choose a time using the button below. Do not print or invent a booking URL, use a placeholder, or ask them to reply with availability.':''}`,
        messages:[{role:'user',content:prompt}],
        tools:[{name:'draft_email',description:'Return the editable email draft.',input_schema:{
          type:'object',properties,required:Object.keys(properties),additionalProperties:false
        }}],
        tool_choice:{type:'tool',name:'draft_email'}
      })
    });
    if (!response.ok) throw Error();
    const data = await response.json();
    const draft = data.content.find(item=>item.type==='tool_use' && item.name==='draft_email')?.input;
    if (!Object.keys(properties).every(k=>typeof draft?.[k]==='string') ||
        !draft.subject.trim() || !draft.body.trim() || !properties.art.enum.includes(draft.art)) throw Error();
    if (!draft.button.trim() || !/^https:\/\//i.test(draft.link) || !prompt.includes(draft.link)) {
      draft.button = draft.link = '';
    }
    return res.status(200).json({draft});
  } catch {
    return res.status(502).json({error:'Couldn’t generate a draft. Try again or write your own.'});
  }
}
