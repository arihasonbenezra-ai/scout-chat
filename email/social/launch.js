// The template defines the structure. Each week's content can be replaced independently.
const launchPlan = (() => {
  const weeks=[
    {
      topic:'A stronger resume',channels:'Instagram only',
      hook:['50 applications. Silence.','Where do you even start?','“Helped with onboarding.”','Who actually built the training?'],
      poll:['What’s harder to explain?','What I owned','What changed'],
      demo:['What did “helped” leave out?','One question can change a whole bullet.','Who put the training together?','I built the program and trained six new hires.','Try “Designed the onboarding program and trained six new hires.”'],
      story:['Why I built Ezzy','I kept seeing capable people struggle to explain work they’d done. Sometimes one follow-up question brought out the best part.'],
      tip:['Find one “helped” bullet.','What did you build? Who used it?','Put both in the rewrite.','“Designed onboarding and trained six new hires.”'],
      prompt:'Here’s one line from my resume. Ask me one question at a time to find out what I actually owned, then help me rewrite it using only what I confirm.',
    },{
      topic:'A different job title',channels:'Instagram + Reddit',
      hook:['Never been a coordinator?','It’s tempting to skip the listing.','Read the scheduling duty.','Have you arranged shift coverage across teams?'],
      poll:['Ever skipped a job because of the title?','All the time','I read the duties first'],
      demo:['Could a shift lead do this job?','Compare one requirement at a time.','The coordinator role asks for scheduling. What have you done?','I arranged shift coverage across three departments.','That supports scheduling. Vendor management still needs its own example.'],
      story:['Cover the job title.','Circle the first three verbs. For each one, name a time you did that work.'],
      tip:['Would you apply?','Sort the requirements into three groups.','Done, similar or new?','Scheduling fits. Staffing is related to resource planning. Vendors are a gap.'],
      prompt:'I’m considering a job with a different title. Help me compare one requirement with work I’ve done. Tell me where my evidence falls short.',
    },{
      topic:'Credit for a team win',channels:'Instagram + Reddit + one Ezzy guide',
      hook:['“We launched on time.”','A good team result. One thing is missing.','What part was yours?','Think of one decision you made before launch.'],
      poll:['Which feels worse?','Taking too much credit','Leaving out my part'],
      demo:['Who got the launch back on track?','Give credit to the team and name your part.','What did you do when the launch dates didn’t match?','I brought both leads together to agree on a date.','Keep that decision in your answer. Then add the shared result, “We launched on time.”'],
      story:['The second question','I wanted people to have someone who asks the second question. “What did you decide?” can change the whole answer.'],
      tip:['Keep the “we”.','Add one “I” for the decision you made.','Say both out loud.','“I got both leads to agree on a date. We launched on time.”'],
      prompt:'Help me describe a team win without taking all the credit. Ask about the decision I made and what the team achieved together.',
    },{
      topic:'Results without numbers',channels:'Instagram + Reddit + Ezzy guides',
      hook:['No percentage to share?','You can still describe what changed.','Think of a setup guide.','What could a new teammate do after the rewrite?'],
      poll:['Where do you get stuck?','I have no numbers','I can’t prove impact'],
      demo:['What changed after the rewrite?','Use a result you actually saw.','How did you know the new setup guide helped?','A new teammate finished setup without asking for help.','Use that observation. You don’t need to invent a percentage.'],
      story:['After I changed it…','Finish the sentence with something someone could do. “A new teammate completed setup on their own.”'],
      tip:['Don’t guess a percentage.','Look for a change you observed.','What got easier?','Fewer repeat questions, independent setup or a simpler handoff?'],
      prompt:'Help me explain a result I didn’t measure. Ask what I saw before and after. Keep the wording accurate without making up a number.',
    }
  ];
  const base={screen:'strength',expression:'curious',color:'paper',layout:'poster'};
  const images={
    poll:{...base,title:'Story poll',label:'Your turn',headline:'What’s harder to explain?',body:''},
    demo:{...base,title:'Coaching conversation',layout:'closeup',label:'Ask Ezzy',headline:'What did you do?',body:'Start with a specific example.',
      example:{question:'Which part was yours?',answer:'I made the decision.',feedback:'Explain what informed your decision.'}},
    founder:{...base,title:'Founder note',label:'Ari B. · Founder, Meet Ezzy',color:'blush',expression:'encouraging',headline:'Why I built Ezzy',body:'One good question can bring out the part you forgot to mention.'},
    advice:{...base,title:'Quick tip',label:'Try this',color:'coral',headline:'Start with one action.',body:'Write down what changed next.'}
  };
  function scenes([a,b,c,d],label){
    return [[a,b],[c,d],['Try it with Ezzy','Bring your own example to meetezzy.com.']].map(([headline,body],i)=>({
      headline,body,label,spoken:headline+' '+body,layout:'portrait',expression:['curious','thinking','encouraging'][i],color:['paper','blush','paper'][i]
    }));
  }
  const videos=[
    {id:'struggle',name:'Job search struggle',scenes:scenes(['Feeling stuck?','Start with one moment.','What happened next?','Describe the obstacle in your own words.'],'Job search')},
    {id:'exercise',name:'One practical exercise',scenes:scenes(['Try this today.','Choose one example.','Say it out loud.','What detail would make it clearer?'],'Try this')}
  ];
  const entries=weeks.flatMap((w,i)=>{
    const [headline,body,question,answer,feedback]=w.demo;
    const story=i%2?'advice':'founder';
    return [
      {day:'Monday',id:'struggle',scenes:scenes(w.hook,'Job search'),caption:w.hook.join(' ')},
      {day:'Tuesday',id:'poll',headline:w.poll[0],options:w.poll.slice(1)},
      {day:'Wednesday',id:'demo',headline,body,example:{question,answer,feedback},caption:headline+' '+body+' Try it with your own example at meetezzy.com.'},
      {day:'Thursday',id:story,headline:w.story[0],body:w.story[1]},
      {day:'Friday',id:'exercise',scenes:scenes(w.tip,'Try this'),caption:w.tip.slice(0,2).join(' ')+'\n\nTry this at meetezzy.com. Paste the prompt below and add your own example.\n\n'+w.prompt}
    ].map(item=>({...item,week:i+1,name:images[item.id]?.title || videos.find(v=>v.id===item.id).name,
      format:item.scenes?'Reel':item.id==='demo'?'Feed · 4:5':'Story · 9:16'}));
  });
  return {images,videos,weeks,entries};
})();
