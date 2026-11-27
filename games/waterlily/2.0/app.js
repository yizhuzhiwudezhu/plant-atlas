'use strict';
(() => {
  const el = id => document.getElementById(id);
  const icon = name => '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"></use></svg>';
  const video = el('lessonVideo');
  const chapters = Array.from(document.querySelectorAll('.chapter'));
  const starts = [0, 9, 19];
  const narrationDuration = 32;
  let currentChapter = -1;
  let viewingGame = false;
  let game, mode = 'single', phase = 'menu', playerName = '', lastHeldFlap = 0, freshId = 0;
  let selectedLevel = 1;
  const levelButtons = Array.from(document.querySelectorAll('[data-level]'));
  const panels = [el('menuScreen'), el('pauseScreen'), el('endScreen')];
  const rankKey = 'pondlab.continuous.ranks.v1';
  const music = el('pondMusic');
  const musicButton = el('musicToggle');
  const voiceButton = el('voiceToggle');
  const phaseNames = {day:'白天', dusk:'黄昏', night:'夜间', dawn:'黎明'};
  function savedOff(key) {
    try { return localStorage.getItem('pondlab.audio.'+key) === 'off'; } catch { return false; }
  }
  function saveSound(key, enabled) {
    try { localStorage.setItem('pondlab.audio.'+key, enabled ? 'on' : 'off'); } catch {}
  }
  let musicWanted = !savedOff('music');
  let soundActivated = false;
  video.muted = savedOff('narration');
  function updateMusicButton() {
    const active = !music.paused;
    const label = active ? '关闭背景配乐' : '播放背景配乐';
    musicButton.title = label;
    musicButton.setAttribute('aria-label',label);
    musicButton.setAttribute('aria-pressed',String(active));
  }
  function mixAudio() {
    const narrating = !video.paused && !video.ended && !video.muted;
    music.volume = narrating ? .16 : .45;
  }
  function updateVoiceButton() {
    const label = video.muted ? '开启动画旁白' : '关闭动画旁白';
    voiceButton.title = label;
    voiceButton.setAttribute('aria-label',label);
    voiceButton.setAttribute('aria-pressed',String(!video.muted));
    voiceButton.innerHTML = icon(video.muted ? 'muted' : 'sound');
    mixAudio();
  }
  function playMusic() {
    if (!soundActivated || !musicWanted || document.hidden) return;
    mixAudio();
    if (music.paused) music.play().catch(error => {
      if (error.name !== 'AbortError' && error.name !== 'NotAllowedError')
        el('audioNotice').textContent = '配乐暂时无法播放，请再点一次配乐按钮。';
      updateMusicButton();
    });
  }
  function activateAudio() { soundActivated = true; playMusic(); }
  musicButton.addEventListener('click', () => {
    musicWanted = music.paused;
    saveSound('music',musicWanted);
    if (musicWanted) activateAudio();
    else music.pause();
    if (viewingGame && phase === 'running') el('pond').focus({preventScroll:true});
  });
  music.addEventListener('play',updateMusicButton);
  music.addEventListener('pause',updateMusicButton);
  voiceButton.addEventListener('click', () => { video.muted=!video.muted; saveSound('narration',!video.muted); });
  video.addEventListener('volumechange',updateVoiceButton);
  updateVoiceButton();
  function timeLabel(t) {
    const total = Math.floor(t + .001);
    return Math.floor(total / 60) + ':' + String(total % 60).padStart(2,'0');
  }
  chapters.forEach((row,i) => row.querySelector('.chapter-time').textContent = timeLabel(starts[i]));

  function showChapter(index) {
    if (currentChapter === index) return;
    currentChapter = index;
    chapters.forEach((chapter, i) => {
      const selected = i === index;
      chapter.classList.toggle('chosen', selected);
      chapter.querySelector('button').setAttribute('aria-expanded', String(selected));
      chapter.querySelector('p').hidden = !selected;
    });
  }
  function syncVideo() {
    const t = video.currentTime || 0;
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : narrationDuration;
    el('elapsed').textContent = timeLabel(t);
    el('totalTime').textContent = timeLabel(duration);
    el('scrub').max = duration;
    el('scrub').value = t;
    el('scrub').style.setProperty('--v', Math.min(100, t / duration * 100) + '%');
    showChapter(t >= starts[2] ? 2 : t >= starts[1] ? 1 : 0);
  }
  function showPlayback() {
    const paused = video.paused || video.ended;
    el('bigPlay').hidden = !paused;
    el('play').innerHTML = icon(paused ? 'play' : 'pause');
    el('play').setAttribute('aria-label', paused ? '播放动画' : '暂停动画');
    mixAudio();
  }
  function playVideo() {
    if (video.ended) video.currentTime = 0;
    video.play().catch(() => { video.controls = true; showPlayback(); });
    activateAudio();
  }
  function toggleVideo() { if (video.paused) playVideo(); else video.pause(); }
  for (const id of ['bigPlay', 'play']) el(id).addEventListener('click', toggleVideo);
  video.addEventListener('click', toggleVideo);
  for (const ev of ['timeupdate', 'seeked', 'loadedmetadata']) video.addEventListener(ev, syncVideo);
  for (const ev of ['play', 'pause', 'ended']) video.addEventListener(ev, showPlayback);
  let seekableSource, latestSeek = 0;
  const originalVideo = video.src;
  function waitForMetadata() {
    if (video.readyState >= 1) return Promise.resolve();
    return new Promise((ok, fail) => {
      function cleanup() { video.removeEventListener('loadedmetadata', ready); video.removeEventListener('error', broken); }
      function ready() { cleanup(); ok(); }
      function broken() { cleanup(); fail(new Error('video metadata')); }
      video.addEventListener('loadedmetadata', ready); video.addEventListener('error', broken);
    });
  }
  async function prepareSeek() {
    await waitForMetadata();
    const ranges = video.seekable;
    if (location.protocol === 'file:' || (ranges.length && ranges.end(ranges.length-1) >= video.duration-.05)) return;
    // Basic static servers can deliver the MP4 without byte-range support.
    // Keep chapter jumps available when the clip is served without byte ranges.
    if (!seekableSource) seekableSource = (async () => {
      const response = await fetch(originalVideo);
      if (!response.ok) throw new Error('video download');
      const url = URL.createObjectURL(await response.blob());
      const resumeVideo = !video.paused;
      video.src = url;
      video.load();
      await waitForMetadata();
      if (resumeVideo && !viewingGame) playVideo();
    })().catch(() => { seekableSource = null; });
    await seekableSource;
  }
  async function seek(t) {
    const version = ++latestSeek;
    try { await prepareSeek(); } catch { video.controls = true; return; }
    if (version !== latestSeek) return;
    video.currentTime = t; syncVideo();
  }
  chapters.forEach((row, index) => row.querySelector('button').addEventListener('click', () => { showChapter(index); seek(starts[index]); }));
  el('scrub').addEventListener('input', event => seek(Number(event.target.value)));
  el('expand').addEventListener('click', async () => {
    const player = el('player');
    if (player.classList.contains('expanded')) { player.classList.remove('expanded'); return; }
    if (document.fullscreenElement) { await document.exitFullscreen(); return; }
    if (player.requestFullscreen) { try { await player.requestFullscreen(); return; } catch {} }
    player.classList.add('expanded');
  });
  function ranks() {
    try {
      const data = JSON.parse(localStorage.getItem(rankKey) || '[]');
      return Array.isArray(data) ? data.filter(row => row && typeof row.name === 'string' && Number.isSafeInteger(row.score) && row.score >= 0) : [];
    } catch { return []; }
  }
  let sessionRanks = ranks();
  function refreshRanks() {
    const root = el('leaders');
    const results = sessionRanks.filter(row => (row.level ?? 1) === selectedLevel);
    el('rankLabel').textContent = '难度 ' + selectedLevel + ' · 本机最高记录';
    root.replaceChildren();
    results.slice(0,5).forEach(row => {
      const entry=document.createElement('li'), name=document.createElement('span'), score=document.createElement('b');
      name.textContent=row.name;score.textContent=row.score+' 朵';entry.append(name,score);root.append(entry);
    });
    el('rankEmpty').hidden = results.length > 0;
  }
  function saveRank(score) {
    const list = sessionRanks.filter(row => (row.level ?? 1) === selectedLevel);
    const old = list.find(row => row.name === playerName);
    if (old) old.score = Math.max(score,old.score); else list.push({name:playerName,score,level:selectedLevel});
    list.sort((a,b) => b.score-a.score);
    sessionRanks = sessionRanks.filter(row => (row.level ?? 1) !== selectedLevel).concat(list.slice(0,60));
    try { localStorage.setItem(rankKey,JSON.stringify(sessionRanks)); } catch {}
    refreshRanks();
  }
  function chooseMode(selected) {
    mode = selected;
    const endless = mode === 'endless';
    el('nickRow').hidden = !endless;
    el('modeNote').textContent = endless ? '白天授粉，夜里避障，看看你能授粉几朵。' : '完成一次取粉和授粉即可过关。';
    el('nightManual').hidden = !endless;
    el('cycleReadout').hidden = !endless;
    if (phase === 'menu') {
      updateCycle('day',selectedLevel);
      updateHint({daylight:'day', openness:1, flowersOpen:true, carrying:false});
    }
    document.querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.mode === mode)));
    el('modeLabel').textContent = endless ? '连续授粉' : '单次授粉';
  }
  function chooseLevel(level) {
    selectedLevel = level;
    for (const button of levelButtons) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.level) === level));
    }
    game.preview(level);
    const {heightScale, speedScale} = game.getConditions();
    el('difficultyFacts').textContent = '花高差 ×' + heightScale + ' · 速度 ×' + speedScale;
    updateCycle('day', level);
    refreshRanks();
  }
  function panel(which) {
    panels.forEach(p => p.hidden = p !== which);
    el('pauseBtn').disabled = phase !== 'running';
  }
  function updateCycle(daylight, difficulty) {
    const badge = el('cycleReadout');
    badge.dataset.phase = daylight;
    badge.querySelector('use').setAttribute('href',daylight === 'night' ? '#i-moon' : '#i-sun');
    el('cycleText').textContent = phaseNames[daylight] || '白天';
    el('difficultyText').textContent = '难度 '+difficulty+'/5';
  }
  let hintFrame = 0, lastDraw = 0;
  let hintState = { daylight:'day', openness:1, carrying:false };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  function stopHint() {
    if (hintFrame) cancelAnimationFrame(hintFrame);
    hintFrame = 0;
  }
  function drawHint(now) {
    hintFrame = 0;
    if (!viewingGame || document.hidden) return;
    const environment = game?.getConditions?.() || hintState;
    const moving = phase === 'running' && environment.daylight !== 'day';
    if (!moving || now - lastDraw >= 80) {
      const opening = environment.openness ?? 1;
      window.drawLilyHint(el('flowerHintArt'), {
        openness: reducedMotion.matches ? Math.round(opening*4)/4 : opening,
        daylight: environment.daylight, carrying: hintState.carrying,
        time: reducedMotion.matches ? 0 : (environment.seconds || 0)
      });
      lastDraw = now;
    }
    if (moving && !(reducedMotion.matches && environment.daylight === 'night'))
      hintFrame = requestAnimationFrame(drawHint);
  }
  function hintCopy(state, ending) {
    if (state.daylight === 'night') return ['夜晚，睡莲睡觉了', state.carrying
      ? '花瓣已经合拢。带着花粉飞过花苞，天亮后再去授粉。'
      : '花心藏进了花苞。先飞过它们，等花瓣重新打开再取粉。'];
    if (ending?.win) return ['花粉送到了！','花粉从一朵花的花药，来到了另一朵花湿润的柱头上。你完成了一次异花授粉。'];
    if (ending?.reason?.includes('已经有蜜蜂')) return ['这朵花已有访客','降落前看看花心。游戏中已有蜜蜂的花被占用，要飞向下一朵空闲的花。'];
    if (state.daylight === 'dusk') return ['黄昏，花瓣渐渐合拢', state.flowersOpen
      ? (state.carrying ? '你身上带着花粉。还可以在敞开的湿润花心授粉；花苞闭合后要绕过。' : '趁花心还露着，可以落到金色花药上取粉。花苞闭合后要绕过。')
      : '花心已收拢。绕过花苞，身上的花粉可以留到天亮。'];
    if (state.daylight === 'dawn') return ['天亮了，花瓣慢慢展开', state.flowersOpen
      ? (state.carrying ? '已取粉，找一朵柱头湿润又空闲的花，把花粉送到花心。' : '花心重新露出来了，找有金色花药的睡莲取粉。')
      : '再飞一小段，等花心露出来就可以落花了。'];
    return state.carrying
      ? ['已取粉，去另一朵花授粉','寻找柱头湿润、没有蜜蜂的睡莲，让花粉落到青绿色的花心上。']
      : ['空手时，先到散粉花取粉','寻找金色花药已经开裂的睡莲。这时柱头已停止收粉，落到花药上就能沾到花粉。'];
  }
  function updateHint(state, ending) {
    hintState = state;
    el('flowerHint').dataset.stage = state.daylight;
    const [title,body] = hintCopy(state,ending);
    if (el('hintTitle').textContent !== title) el('hintTitle').textContent = title;
    if (el('hintBody').textContent !== body) el('hintBody').textContent = body;
    stopHint();
    lastDraw = -100;
    drawHint(performance.now());
  }
  function gameEvent(type,data) {
    if(type === 'status'){
      el('hudScore').textContent = data.score;
      updateCycle(data.daylight,data.difficulty);
      const target = data.flowersOpen === false ? '绕过花苞' : data.carrying ? '寻找受粉花' : '寻找散粉花';
      el('goalChip').textContent = (data.carrying ? '已携粉' : '目标') + ' · ' + target;
      const summary = (data.mode === 'endless' ? el('cycleReadout').innerText + '，' : '') + el('goalChip').textContent + '，已授粉 ' + data.score + ' 朵。';
      if (el('announce').textContent !== summary) el('announce').textContent = summary;
      updateHint(data);
    } else if(type === 'end'){
      phase = 'end';
      el('endTitle').textContent = data.win ? '授粉成功！' : '本次飞行结束';
      el('reason').textContent = data.reason;
      el('endScore').textContent = data.score;
      if(data.mode === 'endless') saveRank(data.score);
      panel(el('endScreen'));el('again').focus({preventScroll:true});
      el('announce').textContent = data.reason + ' 已授粉 ' + data.score + ' 朵。';
      updateHint(hintState,data);
    } else if(type === 'pause'){
      phase = 'paused';stopHint();panel(el('pauseScreen'));el('resume').focus({preventScroll:true});
    }
  }
  function showMenu() {
    if(!game) game=window.createBeeGame(el('pond'),gameEvent);
    phase='menu';el('hudScore').textContent='0';el('goalChip').textContent='目标 · 寻找散粉花';
    chooseLevel(selectedLevel);chooseMode(mode);panel(el('menuScreen'));
  }
  function startGame() {
    if(!game || !viewingGame) return;
    if(mode === 'endless') {
      const typed = el('nickname').value.trim();
      if(typed) playerName=typed;
      else {
        do { freshId++; playerName='蜜蜂 '+String(freshId).padStart(2,'0'); } while(sessionRanks.some(row => row.name===playerName));
      }
    }
    phase='running';panel(null);game.start(mode,selectedLevel);activateAudio();el('pond').focus({preventScroll:true});
  }
  function resume() { if(phase==='paused'){phase='running';panel(null);game.resume();updateHint(hintState);activateAudio();el('pond').focus({preventScroll:true});} }
  function pause() { if(game && phase==='running') game.pause(); }
  document.querySelectorAll('[data-mode]').forEach(button=>button.addEventListener('click',()=>chooseMode(button.dataset.mode)));
  levelButtons.forEach(button => button.addEventListener('click', () => chooseLevel(Number(button.dataset.level))));
  el('start').addEventListener('click',startGame);el('again').addEventListener('click',startGame);
  el('pauseBtn').addEventListener('click',pause);el('resume').addEventListener('click',resume);
  document.querySelectorAll('.show-menu').forEach(button=>button.addEventListener('click',()=>{showMenu();el('start').focus({preventScroll:true});}));
  el('pond').addEventListener('pointerdown',event=>{if(phase==='running'){event.preventDefault();game.flap();el('pond').focus({preventScroll:true});}});
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape'){
      el('player').classList.remove('expanded');
      if(viewingGame){if(phase==='running')pause();else if(phase==='paused')resume();}
      return;
    }
    if(!viewingGame || (event.code!=='Space'&&event.key!==' ') || (event.target instanceof HTMLInputElement))return;
    if(phase==='running' && !event.target.closest('button,a')){
      event.preventDefault();
      if(!event.repeat || performance.now()-lastHeldFlap>150){game.flap();lastHeldFlap=performance.now();}
    }else if(!event.repeat && !event.target.closest('button,a,summary')){
      event.preventDefault();
      if(phase==='menu'||phase==='end')startGame();else if(phase==='paused')resume();
    }
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){pause();video.pause();music.pause();}
    else playMusic();
  });
  window.addEventListener('blur',pause);
  function route(){
    const hash=location.hash;
    const next=hash==='#game';
    if(next && !viewingGame){
      video.pause();viewingGame=true;el('learnView').hidden=true;el('gameView').hidden=false;showMenu();
      window.scrollTo({top:0,behavior:'instant'});
    }else if(!next){
      if(viewingGame&&game){game.stop();stopHint();}
      viewingGame=false;el('gameView').hidden=true;el('learnView').hidden=false;
      if(hash==='#sources')el('sources').open=true;
      if(hash==='#mechanism'||hash==='#sources')requestAnimationFrame(()=>document.querySelector(hash).scrollIntoView({block:'start'}));
      else if(hash==='#learn')window.scrollTo({top:0,behavior:'instant'});
    }
    for(const [id,on] of [['navGame',next],['navLearn',!next&&hash!=='#sources'],['navSources',hash==='#sources']]){
      const item=el(id);item.classList.toggle('active',on);if(on)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
    }
  }
  window.addEventListener('hashchange',route);
  document.querySelectorAll('a[href="#sources"]').forEach(a=>a.addEventListener('click',()=>{el('sources').open=true;}));
  route();showPlayback();syncVideo();
})();

