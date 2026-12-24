// New copy follows EZZY_DESIGN_SYSTEM.md. On-screen text and narration are separate editable fields.
export const videoTemplates = [
  {id:'intro',name:'Meet Ezzy',scenes:[
    {label:'Meet Ezzy',headline:'Your experience has a story.',body:'Let’s find the parts worth telling.',spoken:'Your experience has a story. Let’s find the parts worth telling.',expression:'encouraging'},
    {label:'Resume',headline:'Start with what you did.',body:'Ezzy is your AI career coach. Bring your resume and explore the strengths behind your experience.',spoken:'Ezzy is your AI career coach. Bring your resume and explore the strengths and results behind your experience.',expression:'thinking'},
    {label:'Interview practice',headline:'Give your answer a little practice.',body:'Try a question. Then work through the follow-up.',spoken:'Practice an interview question, then work through the follow-up.',expression:'listening'},
    {label:'Your next step',headline:'What are you working toward?',body:'Start a conversation at meetezzy.com.',spoken:'What are you working toward? Start a conversation at meet ezzy dot com.',expression:'encouraging'}
  ]},
  {id:'interview',name:'Practice the follow-up',scenes:[
    {label:'Interview practice',headline:'“We improved the whole process.”',body:'There’s a story here. Which part did you lead?',spoken:'We improved the whole process. There’s a story here. Which part did you lead?',expression:'curious'},
    {label:'Make it specific',headline:'Give your role a little more room.',body:'What did you do? What changed because of it?',spoken:'Give your role a little more room. What did you do? What changed because of it?',expression:'thinking'},
    {label:'Practice with Ezzy',headline:'Try the follow-up.',body:'Rehearse your answer and get one thing to work on next.',spoken:'Rehearse your answer with Ezzy and get one thing to work on next.',expression:'listening'},
    {label:'Your next step',headline:'Practice before it counts.',body:'Bring a role you’re considering. meetezzy.com',spoken:'Practice before it counts. Bring a role you’re considering to meet ezzy dot com.',expression:'encouraging'}
  ]},
  {id:'resume',name:'Find the result',scenes:[
    {label:'Resume',headline:'“Helped with onboarding.”',body:'What happened when you got involved?',spoken:'Helped with onboarding. What happened when you got involved?',expression:'curious'},
    {label:'Look a little closer',headline:'Who did you help? What changed?',body:'The useful details may be hiding in work you do every day.',spoken:'Who did you help? What changed? The useful details may be hiding in work you do every day.',expression:'thinking'},
    {label:'Work with Ezzy',headline:'Give that experience some context.',body:'Bring your resume. Explore a clearer way to tell your story.',spoken:'Bring your resume to Ezzy. Explore a clearer way to tell your story.',expression:'encouraging'},
    {label:'Your next step',headline:'Start with one bullet.',body:'Let’s work through it together. meetezzy.com',spoken:'Start with one bullet. Let’s work through it together at meet ezzy dot com.',expression:'encouraging'}
  ]},
  {id:'blank',name:'From scratch',scenes:[
    {label:'Your topic',headline:'Start with a question.',body:'What would you like someone to think about?',spoken:'What would you like someone to think about?',expression:'curious'},
    {label:'One useful idea',headline:'Give them a next step.',body:'Keep it clear, specific and useful.',spoken:'Give them one clear, specific and useful next step.',expression:'encouraging'}
  ]}
];
export function cleanScenes(input) {
  if(!Array.isArray(input) || input.length<2 || input.length>8) throw Error('Use two to eight scenes.');
  return input.map(scene=>{
    const out={};
    for(const [key,max] of [['label',40],['headline',100],['body',220],['spoken',280]]){
      if(typeof scene[key]!=='string' || scene[key].length>max) throw Error('Shorten the '+key+' to fit this scene.');
      out[key]=scene[key].trim();
    }
    if(!out.headline) throw Error('Add a headline to each scene.');
    out.expression=typeof scene.expression==='string'?scene.expression:'encouraging';
    return out;
  });
}
