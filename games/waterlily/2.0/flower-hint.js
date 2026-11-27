/* Pixel-art close-up of a water lily. Time is in seconds and openness ranges from 0 to 1. */
(() => {
  'use strict';
  const width = 100, height = 58;
  const cache = new WeakMap();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = n => Math.min(1, Math.max(0, n));
  const ease = n => { const t = clamp(n); return t*t*(3-2*t); };
  const rgb = (r,g,b) => (255<<24 | b<<16 | g<<8 | r) >>> 0;
  const colors = {
    skyTop: ['#292641','#e6daf0'], skyLow: ['#45435d','#f9e5d3'],
    cloud: ['#4e4964','#fff0dd'], far: ['#52556e','#baaac3'],
    water: ['#414d66','#b5c8cd'], ripple: ['#5e7182','#96b8bc'],
    gleam: ['#8990a2','#e8e0d6'], star: ['#e4cfb2','#fff1cf'],
    outline: ['#373249','#593f61'], edge: ['#665575','#ae829c'],
    low: ['#887592','#d6a8b9'], mid: ['#ac99ac','#f0cdd2'],
    high: ['#d5c1cd','#fff1e5'], face: ['#bcadbc','#f7dde0'],
    padEdge: ['#384d56','#586b70'], pad: ['#526761','#86a585'],
    vein: ['#738378','#acc391'], gold: ['#be9a62','#efb854'],
    pollen: ['#e6c57e','#fff2a2'], green: ['#639c94','#76cbb7'],
    wet: ['#a1d1be','#d7f6d6']
  };
  const endpoints = Object.entries(colors).map(([name,pair]) => [
    name, ...pair.map(color => [1,3,5].map(i => parseInt(color.slice(i,i+2),16)))
  ]);

  // Base x, open angle from vertical, closed angle, length, petal half-width, opening delay.
  const back = [[-2,-57,-8,26,4.9,.20],[0,-23,-3,28,4.6,.13],
    [2,22,4,27,4.9,.23],[3,53,9,27,5.2,.14]];
  const middle = [[-3,-75,-11,29,5.1,.08],[-1,-43,-6,23,5.2,.20],
    [2,37,5,24,5.1,.26],[3,72,11,30,5.0,.10]];
  const sides = [[-3,-88,-14,32,4.7,.02],[3,87,13,32,4.8,.04]];
  const front = [[-2,-103,-9,24,4.4,.07],[2,102,7,23,4.2,.15]];

  function drawLilyHint(canvas, state = {}) {
    if (!canvas) return;
    let surface = cache.get(canvas);
    if (!surface) {
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const image = ctx.createImageData(width,height);
      surface = {ctx,image,pixels:new Uint32Array(image.data.buffer),last:''};
      cache.set(canvas,surface);
    }
    const openness = clamp(Number.isFinite(state.openness) ? state.openness : 1);
    const day = state.daylight;
    const light = typeof day === 'number' ? clamp(day) :
      day === 'night' ? 0 : day === 'dusk' || day === 'dawn' ? .15+.76*openness : 1;
    const time = still.matches || !Number.isFinite(state.time) ? 0 : state.time;
    const bob = openness < .24 && Math.sin(time*1.9) > .3 ? 1 : 0;
    const blink = Math.sin(time*2.6) > .35 ? 1 : 0;
    const key = [Math.round(openness*100),Math.round(light*60),!!state.carrying,bob,blink].join();
    if (surface.last === key) return;
    surface.last=key;
    const c = {};
    for (const [name,night,daytime] of endpoints) {
      c[name] = rgb(...night.map((value,i) => Math.round(value+(daytime[i]-value)*light)));
    }
    const pixels=surface.pixels;
    function dot(x,y,col) {
      x=Math.round(x); y=Math.round(y);
      if(x>=0 && x<width && y>=0 && y<height) pixels[y*width+x]=col;
    }
    function bar(x,y,w,h,col) {
      for(let j=0;j<h;j++) for(let i=0;i<w;i++) dot(x+i,y+j,col);
    }
    function line(a,b,col) {
      let [x,y]=a.map(Math.round); const [u,v]=b.map(Math.round);
      const dx=Math.abs(u-x),dy=-Math.abs(v-y),sx=x<u?1:-1,sy=y<v?1:-1;
      let error=dx+dy;
      for(;;) {
        dot(x,y,col); if(x===u && y===v) return;
        const twice=2*error;
        if(twice>=dy){error+=dy;x+=sx;} if(twice<=dx){error+=dx;y+=sy;}
      }
    }
    function polygon(points,col,stroke) {
      const ps=points.map(([x,y])=>[Math.round(x),Math.round(y)]);
      const ys=ps.map(p=>p[1]);
      for(let y=Math.min(...ys);y<Math.max(...ys);y++) {
        const crossings=[];
        for(let i=0;i<ps.length;i++){
          const a=ps[i],b=ps[(i+1)%ps.length];
          if((a[1]>y+.5)!==(b[1]>y+.5))
            crossings.push(a[0]+(y+.5-a[1])*(b[0]-a[0])/(b[1]-a[1]));
        }
        crossings.sort((a,b)=>a-b);
        for(let i=0;i<crossings.length;i+=2) {
          const first=Math.ceil(crossings[i]-.5),last=Math.floor(crossings[i+1]-.5);
          for(let x=first;x<=last;x++) dot(x,y,col);
        }
      }
      if(stroke!==undefined) ps.forEach((a,i)=>line(a,ps[(i+1)%ps.length],stroke));
    }

    pixels.fill(c.skyTop); pixels.fill(c.skyLow,20*width);
    bar(0,32,width,4,c.far); pixels.fill(c.water,36*width);
    bar(7,18,12,1,c.cloud); bar(12,17,11,1,c.cloud);
    bar(73,23,19,1,c.cloud); bar(80,22,9,1,c.cloud);
    bar(2,42,12,1,c.gleam);bar(7,44,9,1,c.ripple);bar(81,38,14,1,c.gleam);
    bar(76,48,18,1,c.ripple);bar(21,53,17,1,c.ripple);bar(66,53,7,1,c.gleam);
    if(light<.43) {
      polygon([[86,5],[83,8],[83,12],[85,14],[89,15],[92,13],[89,13],[86,11],[85,8]],c.star);
      if(blink) {bar(72,6,3,1,c.star);bar(73,5,1,3,c.star);}
    }
    // A notch, dark edge and several veins distinguish the flat floating leaf.
    polygon([[10,48],[14,45],[22,43],[32,43],[40,44],[52,43],[63,44],[74,47],
      [73,49],[61,51],[45,51],[37,50],[29,51],[18,50]],c.pad,c.padEdge);
    line([16,47],[28,45],c.vein);line([28,45],[38,46],c.vein);
    line([40,48],[23,48],c.padEdge);line([48,49],[61,47],c.vein);
    line([51,45],[51,48],c.padEdge);
    const x=49,y=42+bob;
    function blade(spec, face, depth) {
      const [pivot,opened,closed,len,span,delay]=spec;
      const t=ease((openness-delay)/(1-delay));
      const angle=(closed+(opened-closed)*t)*Math.PI/180;
      const dx=Math.sin(angle),dy=-Math.cos(angle);
      const length=len*(.78+.22*t);
      const width=span*(.78+.22*t);
      const baseX=x+pivot,baseY=y+depth;
      const p=(along,across)=>[baseX+length*along*dx-width*across*dy,
        baseY+length*along*dy+width*across*dx];
      polygon([p(0,0),p(.20,-.80),p(.48,-1),p(.68,-.75),p(1,0),
        p(.74,.66),p(.51,1),p(.27,.85)],face,c.outline);
      polygon([p(.08,0),p(.29,.24),p(.64,.36),p(.86,.10),p(.66,.62),
        p(.47,.82),p(.28,.64)],c.low);
      line(p(.33,-.54),p(.65,-.46),c.high);
    }
    back.forEach(s=>blade(s,c.mid,-2));middle.forEach(s=>blade(s,c.face,-1));
    sides.forEach(s=>blade(s,c.high,0));
    if(openness>.20){
      const a=ease((openness-.2)/.70);
      const radius=Math.round(2+8*a);
      if(state.carrying){
        polygon([[x-radius,y-1],[x-radius+2,y-3],[x+radius-2,y-3],[x+radius,y-1],
          [x+radius-3,y+2],[x-radius+3,y+2]],c.green,c.padEdge);
        bar(x-4*a,y-2,Math.round(6*a),1,c.wet);dot(x+4*a,y,c.wet);
      }else{
        for(let n=-3;n<=3;n++){
          const bx=Math.round(x+n*a*2.6),top=y-Math.round((4+(3-Math.abs(n))*.7)*a);
          line([bx,y],[bx,top],c.edge);bar(bx-1,top-1,3,2,c.gold);dot(bx-1,top-1,c.pollen);
        }
      }
    }
    front.forEach(s=>blade(s,c.mid,2));
    // Short outer green sepals remain visible beneath the white petals at every phase.
    polygon([[x-8,y],[x-3,y+3],[x,y+4],[x+6,y+1],[x+4,y+5],
      [x,y+6],[x-4,y+5]],c.pad,c.padEdge);
    surface.ctx.putImageData(surface.image,0,0);
  }
  window.drawLilyHint = drawLilyHint;
})();
