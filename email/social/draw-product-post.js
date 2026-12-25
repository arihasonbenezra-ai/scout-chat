function drawProductPost(canvas,post){
  const ctx=canvas.getContext('2d'),H=canvas.height;
  const pad=76,top=H===1920?285:0,activeH=Math.min(H,1350),bottom=top+activeH-85;
  const ink=post.color==='ink',coral=post.color==='coral';
  const background={paper:'#FDFCFB',blush:'#FAF3F0',coral:'#F26B5E',ink:'#252422'}[post.color] || '#FDFCFB';
  const foreground=ink?'#fff':'#252422',muted=ink?'#e3ddd6':'#65615c';
  ctx.fillStyle=background;ctx.fillRect(0,0,1080,H);
  function font(size,weight=500){ctx.font=weight+' '+size+'px Geist,Arial,sans-serif';ctx.letterSpacing=(-size*.035)+'px'}
  function text(value,x,y,size,color=foreground,weight=500,align='left'){
    font(size,weight);ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='top';ctx.fillText(value,x,y);
  }
  function fit(value,width,maxHeight,start,min,weight=500){
    let result=[],size;
    for(size=start;size>=min;size--){
      font(size,weight);result=[];
      for(const paragraph of value.trim().split('\n')){
        let line='';
        for(const word of paragraph.split(/\s+/).filter(Boolean)){
          const next=line?line+' '+word:word;
          if(line && ctx.measureText(next).width>width){result.push(line);line=word}else line=next;
        }
        if(line)result.push(line);
      }
      if(result.length*size*1.12<=maxHeight && result.every(line=>ctx.measureText(line).width<=width))break;
    }
    if(size<min)throw Error('Shorten the headline or supporting copy to fit this format.');
    return {height:result.length*size*1.12,draw(x,y,color=foreground){
      result.forEach((line,i)=>text(line,x,y+i*size*1.12,size,color,weight));
    }};
  }
  try{
    text('Ezzy.',pad,top+48,42,foreground,600);
    text(post.label || 'One useful conversation',1004,top+58,25,muted,500,'right');
    const title=fit(post.headline,930,H===1080?190:270,H===1080?86:98,56,500);
    title.draw(pad,top+145);
    const copy=fit(post.body,920,H===1080?80:112,36,28,400);
    const copyY=top+145+title.height+20;copy.draw(pad,copyY,coral?foreground:muted);
    const imageY=copyY+copy.height+35,imageHeight=bottom-imageY-82;
    if(imageHeight<210)throw Error('Shorten the copy to leave space for the screenshot.');
    const source=window.ProductVisuals.draw(ctx,{layout:post.layout,screen:post.screen || 'strength',example:post.example,
      x:pad,y:imageY,width:928,height:imageHeight});
    text(source,pad,bottom-49,24,muted,400);
    ctx.strokeStyle=ink?'#57524c':coral?'#c85246':'#e9e6e2';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(pad,bottom);ctx.lineTo(1004,bottom);ctx.stroke();
    text('meetezzy.com',pad,bottom+24,31,foreground,500);
    text(post.button || 'Take a closer look',1004,bottom+28,26,foreground,500,'right');
    return '';
  }catch(error){return error.message}
}
