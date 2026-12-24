// Hooks lead into screenshots of the marketing site's illustrative conversations.
export const videoTemplates = [
  {id:'intro',name:'The detail behind “helped”',scenes:[
    {label:'Find the useful detail',headline:'Your bullet says “helped.”\nWhat did you build?',body:'Start with the work behind the words.',spoken:'Your bullet says helped. What did you build?',expression:'curious',layout:'closeup',screen:'strength',color:'paper'},
    {label:'A clearer resume',headline:'One follow-up.\nA more specific story.',body:'See what changes when your own role becomes clear.',spoken:'A follow-up can bring out what you built, who you helped, and what changed.',expression:'thinking',layout:'mobile',screen:'resume',color:'ink'},
    {label:'Interview practice',headline:'The next question:\n“How did you know it worked?”',body:'Practice the question after the answer.',spoken:'Then practice the question after your answer. How did you know it worked?',expression:'listening',layout:'desktop',screen:'interview',color:'paper'},
    {label:'Your next step',headline:'Bring one bullet.\nStart a conversation.',body:'Work through the details at meetezzy.com.',spoken:'Bring one bullet. Start a conversation at meet ezzy dot com.',expression:'encouraging',layout:'devices',screen:'strength',color:'blush'}
  ]},
  {id:'interview',name:'Practice the second question',scenes:[
    {label:'Interview practice',headline:'“We improved the process.”\nWhich part did you lead?',body:'Give your own role some room in the answer.',spoken:'We improved the process. Which part did you lead?',expression:'curious',layout:'closeup',screen:'strength',color:'ink'},
    {label:'Make it specific',headline:'What changed?\nHow did you know?',body:'A concrete result gives the interviewer more to work with.',spoken:'What changed? How did you know? A concrete result gives the interviewer more to work with.',expression:'thinking',layout:'mobile',screen:'interview',color:'paper'},
    {label:'Practice with Ezzy',headline:'Practice the follow-up.',body:'Bring a role you’re considering to meetezzy.com.',spoken:'Practice the follow-up with Ezzy. Bring a role you’re considering to meet ezzy dot com.',expression:'encouraging',layout:'desktop',screen:'interview',color:'blush'}
  ]},
  {id:'resume',name:'The resume bullet',scenes:[
    {label:'Resume review',headline:'“Helped with onboarding”\nleaves out the useful part.',body:'What did you build? Who did you train?',spoken:'Helped with onboarding leaves out the useful part. What did you build? Who did you train?',expression:'curious',layout:'closeup',screen:'resume',color:'paper'},
    {label:'Look a little closer',headline:'Name what you owned.',body:'Use details you can explain and support.',spoken:'Name what you owned. Use details you can explain and support.',expression:'thinking',layout:'desktop',screen:'resume',color:'ink'},
    {label:'Your next step',headline:'Start with one bullet.',body:'Work through your experience at meetezzy.com.',spoken:'Start with one bullet. Work through your experience at meet ezzy dot com.',expression:'encouraging',layout:'mobile',screen:'resume',color:'blush'}
  ]},
  {id:'blank',name:'From scratch',scenes:[
    {label:'Your topic',headline:'Start with a question.',body:'Choose a screenshot that shows why it matters.',spoken:'Start with a question that matters to your audience.',expression:'curious',layout:'closeup',screen:'strength',color:'paper'},
    {label:'One useful next step',headline:'Show the useful detail.',body:'Make the next step clear. meetezzy.com',spoken:'Show the useful detail, then make the next step clear.',expression:'encouraging',layout:'mobile',screen:'interview',color:'ink'}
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
    out.layout=typeof scene.layout==='string'?scene.layout:'portrait';
    out.screen=typeof scene.screen==='string'?scene.screen:'strength';
    out.color=typeof scene.color==='string'?scene.color:'paper';
    return out;
  });
}
