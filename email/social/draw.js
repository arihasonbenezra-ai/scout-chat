// Draw at export resolution. Story artwork stays inside the central 4:5 area.
function drawPost(canvas, post) {
  if(window.ProductVisuals?.layouts.includes(post.layout))return drawProductPost(canvas,post);
  const ctx = canvas.getContext('2d');
  const ink = '#252422', coral = '#F26B5E', blush = '#FBF0EC', paper = '#FDFCFB';
  const solid = post.color === 'coral';
  const muted = solid ? ink : '#65615C', rule = solid ? '#ad463d' : '#dbd7d2';
  const H = Math.min(canvas.height,1350), square = H === 1080;
  const bottom = H - 154;
  const center = (bottom + 154) / 2;
  const errors = new Set();

  function box(x,y,w,h,r,color,border) {
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fillStyle = color;
    ctx.fill();
    if (border) {
      ctx.lineWidth = 2;
      ctx.strokeStyle = border;
      ctx.stroke();
    }
  }
  function line(x,y,x2,y2,color=rule,width=2) {
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.lineTo(x2,y2);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // Read the same paths as the in-app character. A fresh SVG gives a still pose.
  function face(x,y,size,name=post.expression) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    EzzyArt.paint(svg,name);
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(size/32,size/32);
    if (name === 'curious') ctx.rotate(7*Math.PI/180);
    ctx.translate(-16,-16);
    ctx.lineJoin = ctx.lineCap = 'round';
    box(2,2,28,28,14,coral,solid ? paper : null);
    ctx.fillStyle = ctx.strokeStyle = '#000';
    for (const el of svg.querySelectorAll('.features path')) {
      const path = new Path2D(el.getAttribute('d'));
      ctx.fill(path);
      const width = el.matches('.mouth') ? (name === 'encouraging' ? 1.4 : 1.65) : Number(el.getAttribute('stroke-width'));
      if (width) {
        ctx.lineWidth = width;
        ctx.stroke(path);
      }
    }
    if (name === 'celebrating') {
      for (const el of svg.querySelectorAll('.confetti path')) {
        ctx.strokeStyle = el.getAttribute('stroke');
        ctx.lineWidth = 1.35;
        ctx.stroke(new Path2D(el.getAttribute('d')));
      }
    }
    ctx.restore();
  }
  function font(size,weight) {
    ctx.font = weight+' '+size+'px Geist, "Helvetica Neue", Arial, sans-serif';
    ctx.letterSpacing = (-size*(size>=68 ? .044 : .022))+'px';
  }
  function measure(str) { return ctx.measureText(str).width; }
  function text(str,x,y,size,weight=500,color=ink,align='left') {
    font(size,weight);
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(str,x,y);
  }
  // Fit complete lines, respecting manual breaks. Never silently trim a caption.
  function fit(str,width,height,start,min,weight,field) {
    const leading = weight === 550 ? 1.055 : 1.23;
    let lines, size = start;
    for (; size>=min; size--) {
      font(size,weight);
      lines = [];
      for (const para of str.trim().split('\n')) {
        let row = '';
        for (const word of para.trim().split(/\s+/)) {
          const next = row ? row+' '+word : word;
          if (row && measure(next)>width) {
            lines.push(row);
            row = word;
          } else row = next;
        }
        if (row) lines.push(row);
      }
      if (str.includes('\n') && lines.length > str.split('\n').length && size>min) continue;
      if (lines.length*size*leading <= height && lines.every(s=>measure(s)<=width)) break;
    }
    if (size<min) {
      errors.add('Shorten the '+field+' to fit this format.');
      lines = [];
    }
    const step = size*leading;
    return {
      height: lines.length*step,
      draw(x,y,color=ink,align='left') {
        lines.forEach((s,i)=>text(s,x,y+(i+.5)*step,size,weight,color,align));
      }
    };
  }

  box(0,0,1080,canvas.height,0,{paper,blush,coral}[post.color]);
  ctx.translate(0,(canvas.height-H)/2);
  face(108,92,64,post.layout==='lockup' ? post.expression : 'default');
  text('Ezzy.',152,94,48,600);
  const label = fit(post.label,690,43,32,23,500,'section label');
  label.draw(1000,92-label.height/2,muted,'right');
  line(80,154,1000,154);
  line(80,bottom,1000,bottom);
  text('meetezzy.com',80,H-85,34,500);
  if (post.button) {
    const btn = fit(post.button,480,43,34,23,500,'button text');
    const width = Math.min(measure(post.button),480)+80;
    box(1000-width,H-128,width,86,15,ink);
    btn.draw(1000-width/2,H-85-btn.height/2,'white','center');
  } else {
    const x=990, y=H-98;
    line(x-30,y+30,x,y,ink,4);
    line(x-29,y,x+2,y,ink,4);
    line(x,y,x,y+29,ink,4);
  }

  const {layout, headline, body, before} = post;
  if (layout==='poster' || layout==='lockup') {
    const stacked = layout==='poster';
    const size = square ? 285 : 395;
    const title = fit(headline,stacked ? 910 : 655,square ? 240 : 350,stacked ? 113 : 92,60,550,'headline');
    const copy = fit(body,900,square ? 142 : 192,47,32,400,'body');
    const gap = copy.height ? 35 : 0;
    const art = stacked ? size+42 : 0;
    const titleArea = stacked ? title.height : Math.max(240,title.height);
    const y = center-(art+titleArea+gap+copy.height)/2;
    if (stacked) face(540,y+size/2,size);
    else if (headline || body) face(194,y+titleArea/2,244);
    title.draw(stacked ? 540 : 345,y+art+(titleArea-title.height)/2,ink,stacked ? 'center' : 'left');
    copy.draw(stacked ? 540 : 80,y+art+titleArea+gap,muted,stacked ? 'center' : 'left');
  } else {
    const top = square ? 195 : 225;
    const title = fit(headline,920,square ? 205 : 275,102,60,550,'headline');
    title.draw(80,top);
    const y = (top + title.height + bottom)/2;
    if (layout==='brain') {
      const terms = body.split('\n').map(s=>s.trim()).filter(Boolean);
      if (terms.length!==5) errors.add('Enter five connections, one per line.');
      const dy = square ? 168 : 220;
      const points = [[205,-dy*.68],[825,-dy*.85],[820,dy*.77],[237,dy*.89],[205,dy*.08]];
      for (const [x,d] of points) line(552,y,x,y+d,solid ? ink : '#cd938a',2.5);
      face(552,y,square ? 222 : 270);
      points.forEach(([x,d],i)=>{
        const term = terms[i] || '';
        const name = fit(term,300,47,34,23,500,'connection labels');
        const w = Math.min(measure(term)+60,360);
        box(x-w/2,y+d-40,w,80,18,paper,'#e7dcd6');
        name.draw(x,y+d-name.height/2,ink,'center');
      });
    } else if (layout==='rewrite') {
      const height = square ? 368 : 470, panelY = y-height/2+(square ? 42 : 65);
      const first = fit(before,830,square ? 94 : 115,48,34,500,'original line');
      const after = fit(body,830,square ? 146 : 195,50,34,500,'rewrite');
      const divider = panelY+height*.405;
      face(842,panelY-(square ? 52 : 70),square ? 188 : 248);
      box(80,panelY,920,height,26,'#fff','#dedbd8');
      text('Before',124,panelY+45,30,500,'#65615c');
      first.draw(124,(panelY+64+divider-first.height)/2,'#65615c');
      line(124,divider,956,divider,'#e9e6e2');
      text('After',124,divider+46,30,500,'#a43c32');
      after.draw(124,(divider+62+panelY+height-after.height)/2);
    } else if (layout==='chat') {
      const q = fit(before,680,square ? 150 : 220,50,32,500,'question');
      const a = fit(body,690,square ? 195 : 254,46,32,400,'response');
      const gap = square ? 34 : 56;
      const start = y-(q.height+a.height+144+gap)/2;
      face(151,start+q.height/2+36,164);
      box(242,start,758,q.height+72,[24,24,24,6],post.color==='blush' ? '#fff' : blush);
      q.draw(281,start+36);
      const replyY = start+q.height+72+gap;
      box(80,replyY,768,a.height+72,[24,24,6,24],paper,'#dad6d2');
      a.draw(119,replyY+36);
    }
  }
  return [...errors].join(' ');
}
