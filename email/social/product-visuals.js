// Real browser captures from the marketing site. Conversations are illustrative examples.
(() => {
  const descriptions={
    strength:['Finding a strength','Ezzy asks who created the onboarding program. The example user says they built it and trained six new hires. Ezzy connects this to program design experience.'],
    resume:['Resume rewrite','The original bullet is “Helped with onboarding.” After confirming the person’s role, it becomes “Designed the onboarding program and trained six new hires.”'],
    fit:['Evidence for job fit','An illustrative training specialist role asks for designing and delivering training. The person’s onboarding program supports those skills; measuring results still needs a stronger example.'],
    interview:['Interview follow-up','Ezzy asks how the person knew their training worked. The example answer says all six hires handled customer calls independently by week two.']
  };
  const records=new Map(Object.entries(descriptions).map(([id,[name,description]])=>[id,{
    id,name,description,illustrative:true,images:{},source:'Marketing coaching example'
  }]));
  const image=async url=>{const img=new Image();img.src=url;await img.decode();return img};
  async function database(operation,value){
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('ezzy_social_screens',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('screens',{keyPath:'id'});
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(Error('Screenshot storage is unavailable.'));
    });
    try{return await new Promise((resolve,reject)=>{
      const tx=db.transaction('screens',operation==='all'?'readonly':'readwrite');
      const request=operation==='all'?tx.objectStore('screens').getAll():tx.objectStore('screens').put(value);
      let result;request.onsuccess=()=>result=request.result;
      tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(Error('Unable to save this screenshot in your browser.'));
    })}finally{db.close()}
  }
  async function addUpload(record){
    const url=URL.createObjectURL(record.blob),img=await image(url);
    if(img.width>10000 || img.height>10000){URL.revokeObjectURL(url);throw Error('Use a screenshot under 10,000 pixels per side.')}
    records.set(record.id,{...record,illustrative:false,source:'Uploaded screenshot',images:{mobile:img,web:img,detail:img}});
    return record.id;
  }
  const ready=(async()=>{
    await Promise.all([...records.values()].map(async record=>{
      await Promise.allSettled(['mobile','web','detail'].map(async variant=>{
        record.images[variant]=await image('/email/social/screens/'+record.id+'-'+variant+'.png');
      }));
    }));
    try{for(const record of await database('all'))await addUpload(record)}catch{/* The captured examples remain available. */}
  })();
  const list=()=>[...records.values()].map(({id,name,description,illustrative,source})=>({id,name,description,illustrative,source}));
  const metadata=id=>{const item=records.get(id);return item?{id:item.id,name:item.name,description:item.description,illustrative:item.illustrative,source:item.source}:null};
  function round(ctx,x,y,w,h,r,fill,stroke){
    ctx.beginPath();ctx.roundRect(x,y,w,h,r);
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.lineWidth=2;ctx.strokeStyle=stroke;ctx.stroke()}
  }
  function contain(img,x,y,w,h){
    const scale=Math.min(w/img.width,h/img.height);
    return {x:x+(w-img.width*scale)/2,y:y+(h-img.height*scale)/2,w:img.width*scale,h:img.height*scale};
  }
  function photo(ctx,img,x,y,w,h,r=10){
    ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip();
    ctx.drawImage(img,x,y,w,h);ctx.restore();
  }
  function phone(ctx,img,x,y,w,h){
    const bounds=contain(img,x+12,y+40,w-24,h-64);
    const frame={x:bounds.x-12,y:bounds.y-40,w:bounds.w+24,h:bounds.h+64};
    round(ctx,frame.x,frame.y,frame.w,frame.h,38,'#252422','#5a554f');
    round(ctx,frame.x+frame.w*.38,frame.y+13,frame.w*.24,5,3,'#65615c');
    photo(ctx,img,bounds.x,bounds.y,bounds.w,bounds.h,12);
    round(ctx,frame.x+frame.w*.37,frame.y+frame.h-14,frame.w*.26,4,2,'#e9e6e2');
  }
  function browser(ctx,img,x,y,w,h,illustrative=true){
    const bounds=contain(img,x+8,y+48,w-16,h-56);
    const frame={x:bounds.x-8,y:bounds.y-48,w:bounds.w+16,h:bounds.h+56};
    round(ctx,frame.x,frame.y,frame.w,frame.h,16,'#fff','#d8d4cf');
    for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(frame.x+22+i*16,frame.y+23,4,0,Math.PI*2);ctx.fillStyle='#b6b1aa';ctx.fill()}
    if(frame.w>350){
      ctx.font='400 19px Geist,Arial,sans-serif';ctx.letterSpacing='0px';ctx.fillStyle='#65615c';ctx.textAlign='right';ctx.textBaseline='middle';
      ctx.fillText(illustrative?'Ezzy · Coaching example':'Ezzy · Screenshot',frame.x+frame.w-18,frame.y+24);
    }
    photo(ctx,img,bounds.x,bounds.y,bounds.w,bounds.h,6);
  }
  // Keep generated chats as text in drafts. Redraw at the right width for each device.
  function chatImage(example,narrow){
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    const width=canvas.width=narrow?620:960,pad=40,size=narrow?30:36,line=Math.round(size*1.34);
    const font='400 '+size+'px Geist,Arial,sans-serif';
    ctx.font=font;
    function wrap(value,limit){
      const lines=[];
      for(const word of value.trim().split(/\s+/)){
        const last=lines.at(-1);
        if(ctx.measureText(word).width>limit)throw Error('Shorten the long word in the example.');
        if(last && ctx.measureText(last+' '+word).width<=limit)lines[lines.length-1]+=' '+word;
        else lines.push(word);
      }
      return lines;
    }
    const inset=narrow?44:92;
    const question=wrap(example.question,width-2*pad);
    const answer=wrap(example.answer,width-2*pad-inset-48);
    const feedback=wrap(example.feedback,width-2*pad);
    canvas.height=2*pad+72+line*(question.length+answer.length+feedback.length)+100;
    ctx.fillStyle='white';ctx.fillRect(0,0,width,canvas.height);
    ctx.textBaseline='top';ctx.fillStyle='#252422';ctx.font='600 40px Geist,Arial,sans-serif';
    ctx.fillText('Ezzy.',pad,pad);
    let top=pad+72;
    function write(lines,x){
      ctx.fillStyle='#252422';ctx.font=font;
      for(const row of lines){ctx.fillText(row,x,top);top+=line}
    }
    write(question,pad);
    top+=28;
    round(ctx,pad+inset,top,width-2*pad-inset,line*answer.length+44,18,'#faf1ed');
    top+=22;write(answer,pad+inset+24);top+=50;
    write(feedback,pad);
    return canvas;
  }
  function draw(ctx,{layout,screen='strength',example,x,y,width,height}){
    const record=example?{illustrative:true,images:{}}:records.get(screen);
    if(!record)throw Error('Choose a product screenshot.');
    if(example){
      record.images.detail=record.images.web=chatImage(example,false);
      record.images.mobile=chatImage(example,true);
    }
    const mobile=record.images.mobile,web=record.images.web,detail=record.images.detail;
    if(!mobile || !web || !detail)throw Error('Loading the product screenshot. Try again in a moment.');
    ctx.save();
    if(layout==='mobile')phone(ctx,mobile,x,y,width,height);
    else if(layout==='desktop')browser(ctx,web,x,y,width,height,record.illustrative);
    else if(layout==='devices'){
      browser(ctx,web,x,y+height*.08,width*.64,height*.82,record.illustrative);
      phone(ctx,mobile,x+width*.66,y,width*.34,height);
    }else{
      const bounds=contain(detail,x,y,width,height);
      round(ctx,bounds.x-2,bounds.y-2,bounds.w+4,bounds.h+4,18,'#fff','#d8d4cf');
      photo(ctx,detail,bounds.x,bounds.y,bounds.w,bounds.h,16);
    }
    ctx.restore();
    return record.illustrative?'Illustrative coaching example':'Uploaded screenshot';
  }
  async function upload(file){
    if(!file || !['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>10*1024*1024)
      throw Error('Choose a PNG, JPEG or WebP screenshot under 10 MB.');
    const record={id:'upload-'+crypto.randomUUID(),name:file.name,description:'',blob:file};
    const id=await addUpload(record);
    try{await database('save',record)}catch{/* This session can still use the uploaded screenshot. */}
    return id;
  }
  function thumbnail(id){
    const img=records.get(id)?.images.detail;
    if(!img)throw Error('Wait for the screenshot to load.');
    const scale=Math.min(1,1000/Math.max(img.width,img.height)),canvas=document.createElement('canvas');
    canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    return canvas.toDataURL('image/jpeg',.82);
  }
  window.ProductVisuals={ready,list,metadata,draw,upload,thumbnail,layouts:['mobile','desktop','devices','closeup']};
})();
