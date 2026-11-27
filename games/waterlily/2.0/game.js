(function () {
  'use strict';

  const W = 420, H = 218, WATER = 174, FLIGHT_X = 85;
  const LAUNCH_VY = -65, GRAVITY = 100, MAX_FALL = 72;
  const beeSprite = [
    '     ii    ii       ',
    '    ihhi  ihhi      ',
    '    ihhhiihhhi   i  ',
    '     ihhihhhi   i   ',
    '      iiiiii  i  i  ',
    '    iiiiiyyyiiiyi   ',
    '  iiyyiiiyyiyyyyyi  ',
    ' iyyykiiyykiyykyyi  ',
    'iiiyykiiiykiyyiwwyi ',
    '  iyykiiiyyiyyiikyi ',
    '   iykiiiyyiiyyyyyi ',
    '    iiiiyyiiiooyyi  ',
    '      iiiiioiiii    ',
    '       i  i  i      ',
  ];
  const wingUp = [
    '      ii    ii      ',
    '     ihhi  ihhi     ',
    '     ihhhiihhhi     ',
    '      ihhihhhi   i  ',
    '       iiiiii   i   ',
  ];
  const wingDown = [
    '                    ',
    '                    ',
    '       iii   ii     ',
    '     iihhhiiihhi i  ',
    '     iihhhhhhhiii   ',
  ];
  const beeColours = { i:'#392e47', k:'#514054', y:'#ffc853', o:'#d18639', h:'#b9e7eb', w:'#fff9cf' };
  const petals = [
    [-1, 2, -25,-11, -20, 4, -10, 8],
    [ 1, 3,  25,-11,  20, 4,  10, 8],
    [-2, 2, -16,-17, -17,-3, -10, 5],
    [ 2, 2,  16,-17,  17,-3,  10, 5],
    [-2, 1,  -7,-19, -11,-8,  -7, 2],
    [ 2, 1,   7,-19,  11,-8,   7, 2],
  ];
  const foldedPetals = [
    [-1,7,-3,-17,-9,-6,-7,4], [1,7,2,-17,8,-6,7,4],
    [-2,4,-2,-20,-7,-10,-6,2], [2,4,-1,-20,6,-10,5,2],
    [-2,3,-2,-22,-5,-12,-4,0], [2,3,-2,-22,4,-12,4,0],
  ];
  const lip=[-23,1,-15,2,-9,7,0,9,10,7,16,1,23,0,17,7,7,12,-6,12,-18,8];
  const foldedLip=[-9,-8,-7,-5,-4,0,0,4,4,0,6,-5,8,-9,8,1,3,10,-3,10,-8,3];
  const lightLip=[-22,0,-13,2,-4,7,3,7,16,1,22,0,13,6,5,10,-5,10,-14,6];
  const foldedLightLip=[-8,-6,-6,-4,-1,3,0,5,6,-4,7,-7,6,1,2,8,-3,7,-6,2];
  // All flowers share the original pink-white petals. Each pair is daylight, then moonlight.
  const petalTones = {
    outerEdge: ['#c78fa8','#8e758f'], innerEdge: ['#dbafbb','#a395aa'],
    outer: ['#e3bbcc','#ac9bb4'], inner: ['#f8e3d6','#cbc4d2'], rim: ['#f6dcd4','#c1baca'],
    lipEdge: ['#c98fa8','#8e778f'], lipFace: ['#f2cbd0','#b8a6bb']
  };
  const sin = Math.sin;
  const rounded = Math.round;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mix = (a, b, progress) => a + (b-a)*progress;
  function noise(n) { const v = sin(n*91.271+8.531)*43758.241; return v-Math.floor(v); }
  const CYCLE = 40;
  const colours = {
    // Sky, water, hills, clouds, shoreline and water glints.
    day:  ['#66acca','#99d1dc','#d8e9d5','#f6e7b8','#92c1b7','#74aaa7','#538d95','#a3b1a4','#839c91','#d3e6d9','#f4eed6','#bdd0b5','#b2d3c4','#89b8b3'],
    dusk: ['#59547e','#ac7b95','#ecab91','#ffd7a1','#af9c9f','#8b8c99','#64798a','#b48e9a','#897a8d','#c598a4','#ecc0ac','#d3ac9c','#c4aba4','#a49ba4'],
    night:['#1d294f','#344468','#55617f','#7d8395','#586f89','#435d78','#30475e','#555e79','#424e69','#555f80','#707795','#828ba0','#8297ab','#617f94'],
    dawn: ['#737699','#b69fb1','#edc3b3','#fff0c7','#a5b8ba','#8ca9b0','#688a9a','#b1a4ac','#918b9a','#d2b1bc','#f1d4bf','#c6beb2','#c3caca','#a1b7b9']
  };
  function blendColour(left,right,amount) {
    let out='#';
    for(let i=1;i<7;i+=2) {
      const a=parseInt(left.slice(i,i+2),16), b=parseInt(right.slice(i,i+2),16);
      out+=rounded(mix(a,b,amount)).toString(16).padStart(2,'0');
    }
    return out;
  }
  function makeRandom(seed) {
    let value=seed>>>0;
    return () => {
      value=(value+0x6D2B79F5)>>>0;
      let bits=Math.imul(value^(value>>>15),1|value);
      bits^=bits+Math.imul(bits^(bits>>>7),61|bits);
      return ((bits^(bits>>>14))>>>0)/4294967296;
    };
  }

  function createBeeGame(canvas, onEvent = () => {}) {
    canvas.width = W;
    canvas.height = H;
    canvas.style.imageRendering = 'pixelated';
    const ctx = canvas.getContext('2d', {alpha:false});
    ctx.imageSmoothingEnabled = false;
    const paletteCache=new Map();
    let phase, mode, score, carrying, bee, distance, seconds, targets, nextX, grip, particles;
    let seed, random, daylight, difficulty, speed, speedScale, heightScale, openness, flowersOpen;
    let previousLandingHeight, previousLanding;
    let frameId = 0, prevTime = null, accumulator = 0, readyTime = 0;
    const rect = (colour, x,y,w,h) => {
      ctx.fillStyle = colour; ctx.fillRect(rounded(x),rounded(y),Math.max(1,rounded(w)),Math.max(1,rounded(h)));
    };
    function poly(colour, points) {
      ctx.fillStyle = colour;
      ctx.beginPath(); ctx.moveTo(rounded(points[0]),rounded(points[1]));
      for(let i=2;i<points.length;i+=2) ctx.lineTo(rounded(points[i]),rounded(points[i+1]));
      ctx.closePath(); ctx.fill();
    }
    function stepLine(colour, x1,y1,x2,y2, thickness = 1) {
      const count = Math.max(Math.abs(x2-x1), Math.abs(y2-y1), 1);
      for(let i=0;i<=count;i++) rect(colour,mix(x1,x2,i/count),mix(y1,y2,i/count),thickness,thickness);
    }
    function sprite(x,y,t,scale=1,hasPollen=false) {
      const flapRows = Math.floor(t*13)%2 ? wingUp : wingDown;
      const left = rounded(x-10*scale), top = rounded(y-7*scale);
      for(let r=0;r<beeSprite.length;r++) {
        const row = r<5 ? flapRows[r] : beeSprite[r];
        for(let c=0;c<row.length;c++) {
          const col = beeColours[row[c]];
          if(col) {
            const ax=rounded(c*scale), ay=rounded(r*scale);
            const width=rounded((c+1)*scale)-ax, height=rounded((r+1)*scale)-ay;
            if(width&&height) rect(col,left+ax,top+ay,width,height);
          }
        }
      }
      if(hasPollen) {
        rect('#966247',left+3*scale,top+11*scale,5*scale,3*scale);
        rect('#ffcf55',left+3*scale,top+11*scale,3*scale,2*scale);
        rect('#fff2a0',left+3*scale,top+10*scale,2*scale,2*scale);
        rect('#ffe699',left+8*scale,top+12*scale,2*scale,2*scale);
      }
    }
    function skyAt(t) {
      const time=mode==='endless'?t%CYCLE:0;
      let a='day',b='day',fraction=0;
      if(time>=37) {a='dawn';b='day';fraction=(time-37)/3;}
      else if(time>=34) {a='night';b='dawn';fraction=(time-34)/3;}
      else if(time>=25) {a='night';b='night';}
      else if(time>=22.5) {a='dusk';b='night';fraction=(time-22.5)/2.5;}
      else if(time>=20) {a='day';b='dusk';fraction=(time-20)/2.5;}
      const step=rounded(fraction*32), key=a+b+step;
      if(paletteCache.has(key)) return paletteCache.get(key);
      const weight=step/32, palette=colours[a].map((v,i)=>blendColour(v,colours[b][i],weight));
      const sky=ctx.createLinearGradient(0,0,0,WATER), water=ctx.createLinearGradient(0,WATER,0,H);
      [0,.42,.74,1].forEach((stop,i)=>sky.addColorStop(stop,palette[i]));
      [0,.36,1].forEach((stop,i)=>water.addColorStop(stop,palette[i+4]));
      const levels={day:0,dusk:.32,night:1,dawn:.38};
      const dark=mix(levels[a],levels[b],weight);
      const petals=Object.fromEntries(Object.entries(petalTones).map(([name,[day,night]]) =>
        [name,blendColour(day,night,dark)]));
      const result={palette,sky,water,dark,petals};
      paletteCache.set(key,result);return result;
    }
    function paintSky(d,t) {
      const light=skyAt(t), palette=light.palette;
      ctx.fillStyle=light.sky;ctx.fillRect(0,0,W,WATER);
      ctx.globalAlpha=light.dark;
      for(let i=0;i<45;i++) {
        if(light.dark===0) break;
        const x = (noise(i)*W-d*.022%(W)+W)%W, y = noise(i+51)*84+4;
        const twinkle = sin(t*.85+i*4)>.58;
        rect(twinkle?'#e9d2be':'#b1a5ad',x,y,1,1);
        if(i%12===1 && twinkle) {
          rect('#cfc0bd',x-1,y,3,1); rect('#cfc0bd',x,y-1,1,3);
        }
      }
      const moonX=W-71-d*.012%28;
      for(let iy=-10;iy<=10;iy++) for(let ix=-10;ix<=10;ix++) {
        if(light.dark>0 && ix*ix+iy*iy<102 && (ix-4)*(ix-4)+(iy+3)*(iy+3)>82)
          rect('#f9e6bb',moonX+ix,35+iy,1,1);
      }
      ctx.globalAlpha=1-light.dark;
      const time=t%CYCLE;
      const sunX=mode!=='endless'?120:time>=34?72+(time-34)/6*20:92+Math.min(1,time/25)*65;
      const sunY=34+light.dark*130;
      if(light.dark<1) {
        for(let y=-10;y<=10;y++) {
          const half=Math.floor(Math.sqrt(108-y*y));
          rect('#ffe8a2',sunX-half,sunY+y,half*2+1,1);
        }
        rect('#fff3bc',sunX-5,sunY-7,8,2);
        for(let i=0;i<8;i++) {
          const angle=i*Math.PI/4;
          stepLine('#f5da98',sunX+Math.cos(angle)*14,sunY+sin(angle)*14,
            sunX+Math.cos(angle)*16,sunY+sin(angle)*16);
        }
      }
      ctx.globalAlpha=1;
      for(let i=0;i<4;i++) {
        const x=((i*131+27-d*.055)%(W+90)+(W+90))%(W+90)-44;
        const y=54+noise(i+1)*30;
        rect(palette[9],x,y,38,2);rect(palette[9],x+8,y-2,15,3);
        rect(palette[9],x+19,y-3,8,4);rect(palette[9],x+32,y+1,14,2);
        rect(palette[10],x+11,y+2,38,1);
      }
      for(let x=0;x<W;x+=3) {
        const f=x+d*.12;
        const ridge=141+6*sin(f*.019)+4*sin(f*.042);
        rect(palette[7],x,ridge,3,WATER-ridge);
        const near=153+5*sin((x+d*.19)*.025+1)+2*sin((x+d*.19)*.11);
        rect(palette[8],x,near,3,WATER-near);
      }
      for(let j=-1;j<10;j++) {
        const k = Math.floor(d*.15/61)+j;
        const x=k*61-d*.15+noise(k+20)*18;
        const h=3+noise(k+71)*8;
        stepLine('#696d81',x,171,x-2,171-h);
        stepLine('#696d81',x+2,171,x+5,170-h);
        rect('#696d81',x-3,168-h,2,4);
      }
      rect(palette[11],0,WATER-2,W,2);
      ctx.fillStyle=light.water;ctx.fillRect(0,WATER,W,H-WATER);
      for(let i=0;i<64;i++) {
        const depth=noise(i+90);
        const x=((noise(i+140)*(W+20)-d*(.12+depth*.16))%(W+20)+W+20)%(W+20)-10;
        const y=WATER+1+depth*(H-WATER-2);
        const colour=i%5===0?palette[12]:i%3===0?palette[13]:palette[5];
        rect(colour,x+sin(t*.65+i)*1.8,y,3+noise(i+58)*13,1);
      }
      for(let i=-1;!window.PondArt&&i<6;i++) {
        const k=Math.floor(distance/94)+i;
        const x=k*94+Math.round(noise(k+16)*21)-distance;
        const y=WATER+8+noise(k+15)*29;
        const w=11+noise(k+11)*13;
        poly('#416c70',[x-w,y, x-w+5,y-2, x+w-2,y-2,x+w,y,x+w-3,y+2,x+3,y+2,x-1,y,x-3,y+2,x-w+4,y+2]);
        rect('#729487',x-w+5,y-2,w,1);
      }
      for(let i=-1;i<4;i++) {
        const k=Math.floor(d*.48/151)+i;
        const x=k*151+noise(k+112)*55-d*.48;
        const y=H-6+noise(k+43)*5;
        for(let leaf=0;leaf<6;leaf++) {
          const side=leaf%2?1:-1, base=x+side*noise(k+leaf+13)*10;
          const tip=base+side*(4+noise(k+leaf)*8), h=5+noise(k+leaf+71)*11;
          poly(leaf%3===0?'#315e64':'#3e7070',[base,y,tip,y-h,tip-side*3,y-4,base+3,y]);
          stepLine('#648984',base,y-1,tip,y-h);
        }
        rect('#70928d',x-13,y+1,26,1);
      }
    }
    function flowerTop(y,t) {
      const base=150+(y-150)/heightScale;
      return y+heightScale*rounded(sin(t*1.9+base*.13)*.6);
    }
    function petalShape(open,closed,x,y) {
      return open.map((value,i)=>(i%2?y:x)+mix(closed[i],value,openness));
    }
    function flower(x,y,type,done,t,palette) {
      const occupied = type==='occupied', donor=type==='donor';
      y=flowerTop(y,t);
      const foot=WATER+5;
      stepLine('#365f66',x+1,y+5,x-2,foot,3);
      stepLine('#719a88',x+1,y+5,x-2,foot,1);
      rect('#a4b0a2',x-11,foot+1,19,1);rect('#7a9394',x-6,foot+3,15,1);
      for(let i=0;i<petals.length;i++) {
        const absolute=petalShape(petals[i],foldedPetals[i],x,y);
        poly(i<2?palette.outerEdge:palette.innerEdge,absolute);
        const a=absolute.slice();
        a[2]+=i%2?-1:1; a[3]+=1; a[4]+=i%2?-2:2; a[5]-=2;
        poly(i<2?palette.outer:palette.inner,a);
        stepLine(palette.rim,absolute[2],absolute[3]+1,absolute[0],absolute[1]);
      }
      poly(blendColour('#567773',palette.lipEdge,openness),petalShape(lip,foldedLip,x,y));
      poly(blendColour('#789a86',palette.lipFace,openness),petalShape(lightLip,foldedLightLip,x,y));
      const centerAlpha=clamp((openness-.24)/.42,0,1);
      ctx.globalAlpha=centerAlpha;
      if(donor&&centerAlpha>0) {
        rect('#a57454',x-9,y-1,19,3);
        for(let i=-2;i<=2;i++) {
          const ax=x+i*3*openness, h=(4+(2-Math.abs(i))*1.5)*openness;
          rect('#b48f54',ax,y-h,1,h+1);
          rect(done?'#cdad77':'#e9a847',ax-1,y-h-3,3,4);
          if(!done) rect('#fff1a3',ax-1,y-h-3,2,2);
        }
      } else if(!donor&&centerAlpha>0) {
        rect('#648f85',x-10*openness,y-1,21*openness,3);
        rect(done?'#9fa785':'#7cd3be',x-8*openness,y-3,17*openness,3);
        rect(done?'#c3bc91':'#d1f4d9',x-4*openness,y-3,8*openness,1);
      }
      if(occupied&&centerAlpha>0) sprite(x+1,y-8,t+.5,.85,true);
      ctx.globalAlpha=1;
      if(openness<.65) {
        ctx.globalAlpha=1-openness/.65;
        stepLine(palette.outerEdge,x-2,y-20,x+2,y-7);
        stepLine(palette.rim,x+2,y-7,x,y+1);
        ctx.globalAlpha=1;
      }
      if(flowersOpen&&!done&&!occupied) {
        const markerY=y-26+rounded(sin(t*3)*1.1);
        if(donor) {
          for(const [dx,dy] of [[0,-2],[-3,1],[3,1]]) {
            rect('#ad805f',x+dx-1,markerY+dy-1,3,3);rect('#ffdf7d',x+dx,markerY+dy-1,2,2);
          }
        } else {
          poly('#4e8e91',[x,markerY-5,x+4,markerY+1,x+3,markerY+4,x-3,markerY+4,x-4,markerY+1]);
          poly('#adf0d8',[x,markerY-4,x+3,markerY+1,x+2,markerY+3,x-2,markerY+3,x-3,markerY+1]);
          rect('#e3f9dd',x-1,markerY,1,2);
        }
      }
    }
    function stalk(x,y) {
      const foot=WATER+9;
      rect('#344f59',x-3,y+3,6,foot-y-3);
      rect('#739382',x-2,y+3,2,foot-y-3);
      rect('#506d64',x,y+4,2,foot-y-4);
      poly('#435e5b',[x-7,y+1,x-5,y-6,x-2,y-8,x+2,y-7,x+5,y-3,x+5,y+2,x+2,y+6,x-2,y+5]);
      poly('#8d9a74',[x-6,y,x-4,y-5,x-1,y-6,x+3,y-4,x+3,y,x,y+2]);
      poly('#e3bbcc',[x-4,y-4,x-2,y-7,x,y-6,x+1,y-3,x-1,y-1]);
      rect('#f8e3d6',x-2,y-6,1,3);rect('#4f6761',x+1,y-3,1,2);
      for(let i=0;i<5 && y+8+i*6<foot;i++) rect('#ada381',x+(i%2?2:-3),y+8+i*6,2,1);
      rect('#96a8a1',x-8,foot+1,17,1);
    }
    function birdPosition(target) {
      if(!target.dive) {
        // Each bird commits to its route on entry. Its turns use pond coordinates, never the bee's location.
        const key=target.x*.57+(seed%65521)*.37;
        const pick=(n,min,max)=>min+rounded(noise(key+n)*(max-min));
        const styles=[
          {name:'early',bottom:[190,248],drop:[54,81],skim:[9,24],climb:[59,83],low:[94,119]},
          {name:'long',bottom:[134,174],drop:[48,78],skim:[44,78],climb:[46,70],low:[87,110]},
          {name:'late',bottom:[53,94],drop:[66,98],skim:[9,23],climb:[40,63],low:[105,125]}
        ];
        const style=styles[Math.floor(noise(key)*styles.length)];
        const warning=pick(2,53,68);
        const drop=Math.min(pick(1,...style.drop),target.x-warning-67);
        // A bird already in view at the start of the run still shows its entire warning.
        const bottom=Math.min(pick(3,...style.bottom),target.x-drop-warning-6);
        const rise=Math.max(40,bottom-pick(4,...style.skim));
        target.dive={style:style.name, signal:bottom+drop+warning,start:bottom+drop,bottom,rise,
          finish:rise-pick(5,...style.climb),low:pick(6,...style.low),exit:pick(7,37,66),
          thrust:pick(8,6,17),lift:pick(9,6,13)};
      }
      const arc=target.dive;
      const trackX=phase==='preview'?W+38-((seconds*48+70)%(W+90)):target.x-distance;
      const high=target.y-arc.lift;
      if(trackX>arc.signal || trackX<arc.finish) {
        const entering=trackX>arc.signal;
        const gap=entering?trackX-arc.signal:arc.finish-trackX;
        const y=(entering?target.y:arc.exit)+clamp(gap/16,0,1)*sin(seconds*2+target.x)*2;
        return {x:trackX,y,angle:0,motion:'glide',route:arc.style};
      }
      let start,end,from,to,motion,initialDrift=0,finalDrift=0;
      if(trackX>arc.start) {
        start=arc.signal;end=arc.start;from=target.y;to=high;motion='signal';
      } else if(trackX>arc.bottom) {
        start=arc.start;end=arc.bottom;from=high;to=arc.low;motion='dive';finalDrift=-arc.thrust;
      } else if(trackX>=arc.rise) {
        return {x:trackX-arc.thrust,y:arc.low,angle:0,motion:'bottom',route:arc.style};
      } else {
        start=arc.rise;end=arc.finish;from=arc.low;to=arc.exit;motion='rise';initialDrift=-arc.thrust;
      }
      const p=(start-trackX)/(start-end), curve=p*p*(3-2*p);
      const derivative=6*p*(1-p)/(start-end);
      const x=trackX+mix(initialDrift,finalDrift,curve), y=mix(from,to,curve);
      const slope=(to-from)*derivative/(1-(finalDrift-initialDrift)*derivative);
      return {x,y,angle:-Math.atan(slope)*.86,motion,route:arc.style};
    }
    function birdShape(target,pos) {
      const beat=sin(seconds*6+target.x);
      const lift=pos.motion==='signal'?12:pos.motion==='dive'?2:
        pos.motion==='rise'?9+beat*3:5+beat*5;
      const cos=Math.cos(pos.angle),sine=sin(pos.angle);
      function points(local) {
        const out=[];
        for(let i=0;i<local.length;i+=2) {
          out.push(rounded(pos.x+local[i]*cos-local[i+1]*sine),
            rounded(pos.y+local[i]*sine+local[i+1]*cos));
        }
        return out;
      }
      return {
        body:points([-13,0,-8,-2,-6,-4,0,-3,7,0,16,-3,11,2,15,5,4,4,-2,5,-7,3,-9,1]),
        wing:points([-2,0,2,-4,8,-5-lift,15,-6-lift,12,-2-lift,7,1,2,3]),
        farWing:points([-1,1,4,2,9,5+lift*.55,5,6,1,4]),
        feathers:points([4,-4,12,-5-lift]), breast:points([-8,1,-3,3]),
        eye:points([-7,-2]), beak:points([-13,0,-9,-1])
      };
    }
    function touchesBird(shape) {
      // Test the same rotated outline and wings used for painting against the bee's oval body.
      return [shape.body,shape.wing,shape.farWing].some(points=>{
        let inside=false;
        let ax=(points.at(-2)-bee.x)/8,ay=(points.at(-1)-bee.y)/4.5;
        for(let i=0;i<points.length;i+=2) {
          const bx=(points[i]-bee.x)/8,by=(points[i+1]-bee.y)/4.5;
          const dx=bx-ax,dy=by-ay;
          const u=clamp(-(ax*dx+ay*dy)/(dx*dx+dy*dy||1),0,1);
          if((ax+u*dx)**2+(ay+u*dy)**2<=1) return true;
          if((ay>0)!==(by>0) && ax-ay*dx/dy>0) inside=!inside;
          ax=bx;ay=by;
        }
        return inside;
      });
    }
    function bird(target,pos) {
      const shape=birdShape(target,pos);
      poly('#827589',shape.farWing);
      poly('#463f59',shape.body);
      poly('#615771',shape.wing);
      stepLine('#b9a6af',...shape.feathers);
      stepLine('#cdac9e',...shape.breast);
      stepLine('#f0c589',...shape.beak);
      rect('#f4dfb6',...shape.eye,1,1);
    }
    function render() {
      const backdrop = phase==='preview'?seconds*7*(speed/48):distance;
      paintSky(backdrop,seconds);
      const light=skyAt(seconds);
      window.PondArt?.drawPads(ctx,distance,seconds,1-light.dark);
      for(const target of targets) {
        if(target.type==='bird') {
          const pos=birdPosition(target);
          if(pos.x>=-30 && pos.x<=W+30) bird(target,pos);
          continue;
        }
        const x=target.x-distance;
        if(x < -30 || x>W+30) continue;
        if(target.type==='stalk') stalk(x,target.y);
        else flower(x,target.y,target.type,target.done,seconds,light.petals);
      }
      for (const p of particles) {
        const alpha=Math.min(1,p.life*4);
        ctx.globalAlpha=alpha;
        rect(p.colour,p.x-distance,p.y,p.size,p.size);
      }
      ctx.globalAlpha=1;
      const y=phase==='preview'?bee.y+sin(seconds*2.25)*3:bee.y;
      sprite(bee.x,y,seconds,1.45,carrying);
    }
    function getConditions() {
      return {daylight,difficulty,speed,heightScale,speedScale,flowersOpen,openness,seconds};
    }
    function status() { onEvent('status',{score,carrying,mode,...getConditions()}); }
    function range(low,high) { return low+Math.floor(random()*(high-low+1)); }
    function choose(list) { return list[range(0,list.length-1)]; }
    function speedAt(time) {
      const base=mode==='endless'?48+Math.min(24,time*.2):48;
      return base*speedScale;
    }
    function scaleFlowerHeight(height) {
      return 150+(height-150)*heightScale;
    }
    function landingGap(nextHeight) {
      const drop=nextHeight-previousLanding.y;
      // After docking, the bee launches upwards at 65 px/s. A descent must also
      // allow time for gravity to reverse that launch and reach terminal speed.
      const fallRamp=(MAX_FALL-LAUNCH_VY)/GRAVITY;
      const rampDistance=(MAX_FALL+LAUNCH_VY)*fallRamp/2;
      const flight=drop<0 ? -drop/48 : fallRamp+Math.max(0,drop-rampDistance)/MAX_FALL;
      const lookahead=seconds+Math.max(0,nextX-distance-FLIGHT_X)/speed;
      return Math.ceil((.45+flight)*speedAt(lookahead));
    }
    function flowerHeight(type) {
      const top = 107, bottom = 155, minSeparation = 24;
      if(type==='occupied') return range(top,bottom);
      if(previousLandingHeight===null) {
        previousLandingHeight=range(top,bottom);
        return previousLandingHeight;
      }
      // Draw uniformly from the two vertical ranges outside the previous bloom's height band.
      const above = Math.max(0,previousLandingHeight-minSeparation-top+1);
      const belowStart = previousLandingHeight+minSeparation;
      const below = Math.max(0,bottom-belowStart+1);
      const pick = range(0,above+below-1);
      previousLandingHeight = pick<above ? top+pick : belowStart+pick-above;
      return previousLandingHeight;
    }
    function layout() {
      // Each block has a usable donor followed by a receiver; decoys never replace either one.
      const row=[];
      if(random()<.70) row.push(choose(['receiver','occupied','stalk','bird']));
      row.push('donor');
      const decoyCount=range(0,2);
      for(let i=0;i<decoyCount;i++) {
        const previous=row[row.length-1];
        const options=['occupied','stalk','bird','donor'].filter(type=>type!==previous);
        row.push(choose(options));
      }
      row.push('receiver');
      if(targets.length===0 && !row.includes('bird')) {
        const donor=row.indexOf('donor');
        const firstDecoy=donor+1, lastDecoy=row.length-2;
        if(row.length>=4 && firstDecoy<=lastDecoy) {
          row[range(firstDecoy,lastDecoy)]='bird';
        } else {
          row.splice(random()<.5?donor:donor+1,0,'bird');
        }
      }
      for(const type of row) {
        // Allow time to change lanes after taking off or passing a bird, even at the highest speed.
        const birdRunway=difficulty>1?Math.max(0,speed-48):0;
        if(type==='bird' && targets.length) nextX+=28+birdRunway*1.5;
        else if(targets.at(-1)?.type==='bird') nextX+=birdRunway*1.1;
        const height=type==='bird'?range(38,61):
          scaleFlowerHeight(type==='stalk'?range(114,154):flowerHeight(type));
        if(type==='donor'||type==='receiver') {
          if(difficulty>1 && previousLanding)
            nextX=Math.max(nextX,previousLanding.x+landingGap(height));
          previousLanding={x:nextX,y:height};
        }
        targets.push({type,x:nextX,y:height,done:false});
        nextX+=range(115,154);
      }
    }
    function reset(nextMode,showcase=false,level=1) {
      mode=nextMode==='endless'?'endless':'single';
      score=0;carrying=false;distance=0;seconds=0;readyTime=0;daylight='day';
      difficulty=clamp(Math.round(Number(level))||1,1,5);
      heightScale=1+(difficulty-1)/4;speedScale=1+(difficulty-1)/8;speed=speedAt(0);
      openness=1;flowersOpen=true;
      previousLandingHeight=null;previousLanding=null;
      bee={x:FLIGHT_X,y:92,vy:0};targets=[];grip=null;particles=[];
      if(showcase) {
        targets=[['donor',177,152],['receiver',283,112],['bird',344,53],['stalk',394,126]]
          .map(([type,x,y])=>({type,x,y:type==='bird'?y:scaleFlowerHeight(y),done:false}));
        seed=0;return;
      }
      seed=window.crypto?.getRandomValues?window.crypto.getRandomValues(new Uint32Array(1))[0]:
        Math.floor(Math.random()*4294967296);
      random=makeRandom(seed);nextX=FLIGHT_X+range(113,149);
      layout();layout();
    }
    function burst(target,colour) {
      const top=flowerTop(target.y,seconds);
      for(let i=0;i<10;i++) {
        const a=i*2.399;
        particles.push({x:target.x+Math.cos(a)*3,y:top-6,
          dx:Math.cos(a)*15,dy:-12-noise(i+score)*18,life:.42+noise(i)*.28,
          colour:i%3===0?'#fff2be':colour,size:i%3===0?2:1});
      }
    }
    function finish(win, reason) {
      phase='ended';render();
      onEvent('end',{score,win,reason,mode});
    }
    function visit(target) {
      if(target.type==='occupied') return finish(false,'这朵花上已经有蜜蜂了。');
      if(target.type==='receiver'&&!carrying) return finish(false,'还没有花粉，先到金色花药上采粉。');
      if(target.type==='donor'&&carrying) return finish(false,'已经带着花粉了，要送到青绿色的柱头上。');
      target.done=true;carrying=target.type==='donor';
      burst(target,carrying?'#efbb58':'#9be3cc');
      grip={target,elapsed:0,startX:bee.x,startY:bee.y};
      bee.vy=0;
      if(!carrying) score++;
      status();
    }
    function tick(dt) {
      seconds+=dt;
      if(phase==='preview') return;
      readyTime+=dt;
      if(mode==='endless') {
        const time=seconds%CYCLE, previous=daylight, previousOpen=flowersOpen;
        daylight=time<20?'day':time<25?'dusk':time<34?'night':'dawn';
        openness=daylight==='day'?1:daylight==='dusk'?(25-time)/5:daylight==='dawn'?(time-34)/6:0;
        flowersOpen=openness>=.3;
        speed=speedAt(seconds);
        if(previous!==daylight || previousOpen!==flowersOpen) {
          if(previousOpen!==flowersOpen) {
            for(const p of targets) {
              const nearby=Math.abs(p.x-distance-bee.x)<28 && Math.abs(p.y-bee.y)<29;
              if(nearby||grip?.target===p) p.transitionGrace=true;
            }
          }
          status();
        }
      }
      distance+=speed*dt;
      for(const p of particles) {p.x+=p.dx*dt;p.y+=p.dy*dt;p.dy+=26*dt;p.life-=dt;}
      particles=particles.filter(p=>p.life>0);
      if(targets[targets.length-1].x-distance < W+140) layout();
      if(targets[0].x-distance < -60) targets.shift();
      if(grip) {
        grip.elapsed+=dt;
        const blend=clamp(grip.elapsed/.18,0,1);
        bee.x=mix(grip.startX,grip.target.x-distance,blend);
        bee.y=mix(grip.startY,flowerTop(grip.target.y,seconds)-7,blend);
        if(grip.elapsed>=.42) {
          if(mode==='single'&&score===1) return finish(true,'花粉落上了另一朵花的柱头！');
          grip=null;bee.vy=LAUNCH_VY;
        }
        return;
      }
      bee.x=mix(bee.x,FLIGHT_X,Math.min(1,dt*5));
      // Give first-time players a short glide before gravity takes full effect.
      bee.vy=Math.min(MAX_FALL,bee.vy+dt*(readyTime<.65?19:GRAVITY));
      bee.y+=bee.vy*dt;
      if(bee.y<10) {bee.y=10;bee.vy=Math.max(0,bee.vy);}
      if(bee.y+6>=WATER) return finish(false,'小蜜蜂碰到水面了。');
      for(const target of targets) {
        if(target.type==='bird') {
          const pos=birdPosition(target);
          if(Math.abs(pos.x-bee.x)<32 && Math.abs(pos.y-bee.y)<32 && touchesBird(birdShape(target,pos)))
            return finish(false,'撞到飞鸟了。看到它抬翼，给俯冲路线留出空间。');
          continue;
        }
        const dx=target.x-distance-bee.x;
        if(dx>36 || dx< -28) continue;
        if(target.type==='stalk') {
          if(Math.abs(dx)<10 && bee.y+4>=target.y-7)
            return finish(false,'撞到伸出水面的莲茎了。');
          continue;
        }
        const x=target.x-distance;
        const top=flowerTop(target.y,seconds);
        // The stalk becomes visible below the lowest petal and leans left at the waterline.
        if(bee.y+4>=top+12) {
          const fraction=clamp((bee.y-top-5)/(WATER-top),0,1);
          const stemX=mix(x+2,x-1,fraction);
          if(Math.abs(bee.x-stemX)<9) return finish(false,'撞到睡莲花下方的花茎了。');
        }
        const above=top-bee.y;
        if(target.transitionGrace) {
          if(Math.abs(dx)<29 && Math.abs(above)<30) continue;
          target.transitionGrace=false;
        }
        if(!flowersOpen) {
          if(above<=24 && above>=-8 && Math.abs(dx)<(above>16?7:12))
            return finish(false,'花苞合拢了，等花瓣重新舒展后再落花。');
          continue;
        }
        if(target.done) continue;
        const correct=target.type===(carrying?'receiver':'donor');
        if(correct && Math.abs(dx)<21 && above>=-5 && above<=21)
          return visit(target);
        if(!correct && Math.abs(dx)<16 && above<=9 && above>=-7)
          return visit(target);
      }
    }
    function run(timestamp) {
      frameId=0;
      if(phase!=='running'&&phase!=='preview') return;
      if(prevTime!==null) accumulator+=clamp((timestamp-prevTime)/1000,0,.075);
      prevTime=timestamp;
      while(accumulator>=1/60&&(phase==='running'||phase==='preview')) {
        accumulator-=1/60;tick(1/60);
      }
      if(phase==='running'||phase==='preview') {render();frameId=requestAnimationFrame(run);}
    }
    function schedule() {
      if(frameId) cancelAnimationFrame(frameId);
      prevTime=null;accumulator=0;render();frameId=requestAnimationFrame(run);
    }
    function start(nextMode='single',level=1) { reset(nextMode,false,level);phase='running';schedule();status(); }
    function flap() {
      if(phase!=='running'||grip) return;
      bee.vy=-56;
    }
    function pause() {
      if(phase!=='running') return;
      phase='paused';if(frameId) cancelAnimationFrame(frameId);frameId=0;
      onEvent('pause',{});
    }
    function resume() {
      if(phase!=='paused') return;
      phase='running';schedule();
    }
    function stop() {
      phase='stopped';if(frameId) cancelAnimationFrame(frameId);
      frameId=0;prevTime=null;accumulator=0;
    }
    function preview(level=1) { reset('single',true,level);phase='preview';schedule(); }
    function getState() {
      return {phase,mode,score,carrying,distance,seed,docked:!!grip,bee:{...bee},...getConditions(),
        targets:targets.map(p=>({type:p.type,...(p.type==='bird'?birdPosition(p):{x:p.x-distance,y:p.y}),done:p.done,
          closed:!flowersOpen && p.type!=='bird' && p.type!=='stalk'}))
          .filter(p=>p.x>=-28&&p.x<W+30)};
    }
    preview();
    return {start,flap,pause,resume,stop,preview,getState,getConditions};
  }
  window.createBeeGame=createBeeGame;
})();
