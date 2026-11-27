(() => {
  'use strict';

  // Face, lower lobe, light rim, radial vein, underside and reflected light.
  const padTones = [
    { day: ['#638f7c','#568373','#94ab89','#81a487','#48776f','#8eb7a4'],
      night: ['#446d6b','#3e6165','#647e79','#587a74','#385861','#577a82'] },
    { day: ['#859865','#758a60','#a3ad79','#9aa575','#617e65','#9eb8a0'],
      night: ['#626f62','#536562','#7e8873','#748171','#43595c','#71868a'] },
    { day: ['#958185','#87767e','#b29893','#a28d91','#716f78','#a2aaa4'],
      night: ['#6c6474','#625c70','#887b84','#7e7382','#515268','#737d88'] },
  ];

  function blend(dark, light, ratio) {
    let hex = '#';
    for (let channel = 1; channel < 7; channel += 2) {
      const a = parseInt(dark.slice(channel, channel + 2),16);
      const b = parseInt(light.slice(channel, channel + 2),16);
      hex += Math.round(a + (b - a) * ratio).toString(16).padStart(2,'0');
    }
    return hex;
  }
  const lightSteps = 32;
  const padRamps = Array.from({length: lightSteps + 1}, (_, step) =>
    padTones.map(({day, night}) => day.map((col, i) => blend(night[i],col,step/lightSteps))));
  function level(light01) {
    return Math.round(Math.max(0,Math.min(1,light01))*lightSteps);
  }

  // Rasterize the silhouettes once. Each stored span is a one-pixel-high run.
  // The open V removes actual pixels so the moving water shows through the leaf.
  function padSprite(rx, ry, notch, spread) {
    const spans = Array.from({length:5},() => []);
    const rays = [-2.60,-1.60,-.63,.26,1.88].filter(a => Math.cos(a-notch)<.84);
    function tone(x,y) {
      const nx = x / rx, ny = y / ry;
      const radius = Math.hypot(nx,ny);
      const angle = Math.atan2(ny,nx);
      if (radius>1 || Math.cos(angle-notch)>Math.cos(spread)) return -1;
      if ((nx*nx+(ny+1/ry)**2)>1.02 && ny>.12) return 4;
      if (radius>.88 && ny<-.17 && nx<.53) return 2;
      if (radius>.17 && radius<.77 && rays.some(a =>
        Math.cos(angle-a)>0 && Math.abs(Math.sin(angle-a))*radius*ry<.44)) return 3;
      return ny>.25 || (ny>-.1 && nx>.46) ? 1 : 0;
    }
    for (let y=-ry; y<=ry; y++) {
      let start=-rx, previous=-1;
      for (let x=-rx; x<=rx+1; x++) {
        const current = x<=rx ? tone(x,y) : -1;
        if (current!==previous) {
          if (previous>=0) spans[previous].push([start,y,x-start]);
          start=x; previous=current;
        }
      }
    }
    return {spans,rx,ry};
  }
  const distant = [
    padSprite(11,4,.58,.40), padSprite(8,4,2.22,.45), padSprite(13,5,-.76,.41),
  ];
  const nearby = [
    padSprite(20,8,.81,.42), padSprite(17,7,2.45,.46), padSprite(15,7,-.79,.40),
  ];
  function noise(cell, seed) {
    let mix=(Math.imul(cell,0x1e35a7bd)+seed)|0;
    mix=Math.imul(mix^(mix>>>16),0x45d9f3b);
    return ((mix^(mix>>>15))>>>0)/4294967296;
  }
  function stamp(ctx,sprite,x,y,tones,seconds,phase) {
    const reflectionX = x - Math.round(sprite.rx*.30) + Math.round(Math.sin(seconds*.83+phase));
    ctx.fillStyle = tones[5];
    ctx.fillRect(reflectionX,y+sprite.ry+2,Math.max(3,Math.round(sprite.rx*.85)),1);
    sprite.spans.forEach((rows,i) => {
      ctx.fillStyle=tones[i];
      for (const [left,offset,width] of rows) ctx.fillRect(x+left,y+offset,width,1);
    });
  }
  const layers = [
    {spacing:91, depth:183, spread:3, salt:8153, sprites:distant},
    {spacing:127, depth:201, spread:5, salt:39217, sprites:nearby},
  ];
  function drawPads(ctx,distance,seconds,light01 = 1) {
    const tones = padRamps[level(light01)];
    ctx.save();
    for (const layer of layers) {
      const first=Math.floor((distance-64)/layer.spacing);
      const last=Math.ceil((distance+420+44)/layer.spacing);
      for (let cell=first; cell<=last; cell++) {
        const seed=layer.salt;
        const worldX=cell*layer.spacing+8+Math.round(noise(cell,seed)*37);
        const x=Math.round(worldX-distance);
        const y=Math.round(layer.depth+noise(cell,seed+19743)*layer.spread);
        const variant=Math.floor(noise(cell,seed+1379)*layer.sprites.length);
        const chance=noise(cell,seed+8483);
        const colours=tones[chance<.50?0:chance<.89?1:2];
        const sprite=layer.sprites[variant];
        if (x+sprite.rx>=0 && x-sprite.rx<420) stamp(ctx,sprite,x,y,colours,seconds,cell);
        if (noise(cell,seed+31141)<.29) {
          const sibling=distant[(variant+1)%distant.length], sx=x+sprite.rx+5;
          if (sx+sibling.rx>=0 && sx-sibling.rx<420)
            stamp(ctx,sibling,sx,y+2,tones[variant%2],seconds,cell+4);
        }
      }
    }
    ctx.restore();
  }
  window.PondArt=Object.freeze({drawPads});
})();
