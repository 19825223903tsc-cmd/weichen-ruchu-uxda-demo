const canvas = document.querySelector('#ambient-flow');
const context = canvas?.getContext('2d');

if (context) {
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const ribbonCount = 13;
  const palette = ['164,172,255', '183,164,249', '128,160,245'];
  const flecks = [];
  let seed = 79139;
  let width = 0, height = 0, elapsed = 0, previous = null, frame = 0;

  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (let index = 0; index < 1200; index++) {
    flecks.push({
      x:random(), pace:0.031+random()*0.079, strand:random()*(ribbonCount-1),
      offset:(random()+random()-1)*0.082, phase:random()*Math.PI*2,
      radius:0.43+random()*0.91, opacity:0.16+random()*0.56,
      tone:Math.floor(random()*3), trail:random()<0.12,
    });
  }

  function smooth(from,to,value) {
    const ratio=Math.max(0,Math.min(1,(value-from)/(to-from)));
    return ratio*ratio*(3-2*ratio);
  }

  function flowY(x,strand,t) {
    const bend = Math.pow(smooth(0.49,1.11,x),1.53);
    const fan = (strand-(ribbonCount-1)*0.5)*0.0105*(0.75+bend);
    const ripple = Math.sin(x*8.4+strand*0.45-t*0.42)*0.025
      + Math.sin(x*17+strand*0.29+t*0.39)*0.013;
    return 0.898+fan+ripple-bend*0.71;
  }

  function paint() {
    const t=elapsed;
    context.clearRect(0,0,width,height);
    context.globalCompositeOperation='lighter';
    const line=context.createLinearGradient(0,0,width,0);
    line.addColorStop(0,'rgba(113,151,250,0.115)');
    line.addColorStop(0.45,'rgba(151,157,249,0.18)');
    line.addColorStop(0.76,'rgba(181,159,255,0.26)');
    line.addColorStop(1,'rgba(166,185,255,0.09)');
    context.strokeStyle=line;
    for(let strand=0;strand<ribbonCount;strand++) {
      context.beginPath();
      context.lineWidth=strand===6 ? 1.05 : 0.62;
      for(let segment=0;segment<=60;segment++) {
        const x=-0.03+segment/60*1.08;
        const y=flowY(x,strand,t)*height;
        if(segment===0) context.moveTo(x*width,y);
        else context.lineTo(x*width,y);
      }
      context.stroke();
    }

    const count=width<640 ? 530 : width<1000 ? 820 : flecks.length;
    for(let index=0;index<count;index++) {
      const p=flecks[index];
      const x=((p.x+t*p.pace/5.5)%1)*1.19-0.09;
      const belt=flowY(x,p.strand,t);
      const drift=Math.sin(t*0.52+p.phase)*0.007;
      const y=(belt+p.offset+drift)*height;
      if(x<0 || x>1 || y<0 || y>height) continue;
      const gradient=0.65+smooth(0.25,0.9,x)*0.35;
      const wave=0.84+0.16*Math.cos(x*13-t*1.65+p.strand*0.11);
      const alpha=p.opacity*gradient*wave*(0.77+0.23*Math.sin(p.phase+t*0.9));
      context.fillStyle='rgba('+palette[p.tone]+','+alpha.toFixed(3)+')';
      if(p.trail) {
        const length=3.3+p.radius*3.5;
        const behind=x-length/width;
        context.strokeStyle=context.fillStyle;
        context.lineWidth=0.65;
        context.beginPath();
        context.moveTo(behind*width,(flowY(behind,p.strand,t)+p.offset+drift)*height);
        context.lineTo(x*width,y);
        context.stroke();
      }
      context.fillRect(x*width,y,p.radius,p.radius);
    }
    context.globalCompositeOperation='source-over';
  }

  function tick(now) {
    frame=0;
    if(document.hidden || quiet.matches) return;
    if(previous===null || now-previous>=32) {
      if(previous!==null) elapsed+=Math.min((now-previous)/1000,0.1);
      previous=now;
      paint();
    }
    frame=requestAnimationFrame(tick);
  }

  function update() {
    if(frame) cancelAnimationFrame(frame);
    frame=0;
    previous=null;
    if(document.hidden) return;
    paint();
    if(!quiet.matches) frame=requestAnimationFrame(tick);
  }

  function resize() {
    width=window.innerWidth;
    height=window.innerHeight;
    const scale=Math.min(1.5,devicePixelRatio || 1);
    canvas.width=Math.ceil(width*scale);
    canvas.height=Math.ceil(height*scale);
    context.setTransform(scale,0,0,scale,0,0);
    update();
  }

  window.addEventListener('resize',resize);
  document.addEventListener('visibilitychange',update);
  quiet.addEventListener('change',update);
  resize();
}
