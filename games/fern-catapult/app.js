import { createGame, drawCapsule } from './game.js';

const $ = (id) => document.getElementById(id);
const learnPage = $('learn-page');
const battlePage = $('battle-page');
const video = $('mechanism-video');
const music = $('battle-music');
const musicButton = $('music-toggle');
music.volume = 0.5;
const preferences = {
  getItem(key) { try { return localStorage.getItem(key); } catch { return null; } },
  setItem(key, value) { try { localStorage.setItem(key, value); } catch { /* Preferences are optional. */ } }
};
let mode = 'ai';
let difficulty = ['easy', 'normal', 'hard'].includes(preferences.getItem('fern-difficulty')) ? preferences.getItem('fern-difficulty') : 'normal';
let game;
let lastState;
let inBattle = false;
let hasStarted = false;
let paused = false;
let soundEnabled = preferences.getItem('fern-sound') !== 'off';
let musicEnabled = preferences.getItem('fern-music') !== 'off';
let musicRequest = 0;
let toastTimer;
let resumeAfterHelp = false;
let learned = preferences.getItem('fern-learned') === 'yes';
let chargeInput = null;
let suppressFireClickUntil = 0;
const heldKeys = new Set();
const AIM_HOLD_DELAY = 150;
const CONTROL_TARGETS = 'button, a, input, select, textarea, label, summary, [contenteditable="true"], [role="button"], [role="slider"], .controls-dock, .battle-tools';
let aimPointerType = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ? 'mouse' : 'touch';
let hoverFrame = 0;
let queuedHover = null;

class NatureAudio {
  constructor() { this.context = null; this.chargeStops = []; }
  unlock() {
    if (!soundEnabled) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    if (!this.context) this.context = new Context();
    if (this.context.state === 'suspended') this.context.resume().catch(() => {});
  }
  tone(frequency, endFrequency, duration, gain, type = 'sine', delay = 0) {
    if (!soundEnabled || !this.context) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const volume = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), start + duration);
    volume.gain.setValueAtTime(0.001, start);
    volume.gain.exponentialRampToValueAtTime(gain, start + Math.min(.04, duration / 4));
    volume.gain.exponentialRampToValueAtTime(.001, start + duration);
    oscillator.connect(volume).connect(this.context.destination);
    oscillator.start(start);
    oscillator.stop(start + duration + .02);
    return () => { try { volume.gain.cancelScheduledValues(this.context.currentTime); volume.gain.setTargetAtTime(.001, this.context.currentTime, .015); oscillator.stop(this.context.currentTime + .07); } catch { /* Already ended. */ } };
  }
  rustle(duration, cutoff, gain) {
    if (!soundEnabled || !this.context) return;
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.5);
    const source = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const volume = ctx.createGain();
    source.buffer = buffer;
    filter.type = 'bandpass'; filter.frequency.value = cutoff; filter.Q.value = .8;
    volume.gain.value = gain;
    source.connect(filter).connect(volume).connect(ctx.destination);
    source.start();
    return () => { try { volume.gain.setTargetAtTime(.001, ctx.currentTime, .015); source.stop(ctx.currentTime + .07); } catch { /* Already ended. */ } };
  }
  stopCharge() {
    this.chargeStops.forEach((stop) => stop?.());
    this.chargeStops = [];
  }
  play(type) {
    if (['cancel', 'cancelCharge', 'launch', 'pause', 'start', 'win'].includes(type)) this.stopCharge();
    this.unlock();
    if (type === 'charge') { this.stopCharge(); this.chargeStops = [this.tone(150, 440, 1.8, .035, 'triangle'), this.rustle(1.8, 1100, .04)]; }
    if (type === 'launch') { this.tone(650, 100, .22, .095, 'triangle'); this.rustle(.26, 2500, .15); }
    if (type === 'impact') { this.tone(110, 36, .38, .16); this.rustle(.42, 800, .23); }
    if (type === 'win') [392, 494, 587, 784].forEach((frequency, i) => this.tone(frequency, frequency, .42, .07, 'sine', i * .14));
    if (type === 'turn') this.tone(440, 580, .09, .025);
  }
}
const audio = new NatureAudio();

function showToast(message) {
  if (!message) return;
  $('event-toast').textContent = message;
  $('event-toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('event-toast').classList.remove('show'), 2400);
}

function isHumanTurn(state) {
  return Boolean(state && (state.mode === 'local' || state.team === 0));
}

function humanControlsAvailable(state = lastState) {
  return Boolean(inBattle && hasStarted && !paused && !state?.paused && isHumanTurn(state)
    && !$('help-dialog').open && $('lobby').hidden && $('result-overlay').hidden);
}

function beginInputCharge(input) {
  if (chargeInput || !humanControlsAvailable() || lastState?.phase !== 'aiming') return false;
  clearFreeAim();
  // Keep the physical gesture latched even after the engine auto-fires at full power.
  // A held key or finger must be released before another shot can be initiated.
  chargeInput = input;
  audio.unlock();
  if (!game.beginCharge()) { chargeInput = null; return false; }
  return true;
}

function sameAimTurn(input, state) {
  return humanControlsAvailable(state) && state?.phase === 'aiming'
    && state.round === input.round && state.team === input.team && state.selectedId === input.selectedId;
}

function setRingHover(value) {
  const canvas = $('game-canvas');
  canvas.classList.toggle('is-aiming-ring', value);
  canvas.style.cursor = chargeInput?.target === canvas ? 'grabbing' : value ? 'crosshair' : '';
}

function clearFreeAim() {
  queuedHover = null;
  if (hoverFrame) cancelAnimationFrame(hoverFrame);
  hoverFrame = 0;
  setRingHover(false);
}

function queueFreeAim(event) {
  queuedHover = { x: event.clientX, y: event.clientY, pointerType: event.pointerType };
  if (hoverFrame) return;
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0;
    const point = queuedHover;
    queuedHover = null;
    if (!point || chargeInput || !humanControlsAvailable() || lastState?.phase !== 'aiming') return;
    const aimed = point.pointerType === 'mouse' || !point.pointerType
      ? game.aimInDirection(point.x, point.y)
      : game.aimAtClientPoint(point.x, point.y, { pointerType: point.pointerType });
    setRingHover(aimed);
  });
}

function trackAimPointer(event) {
  const type = event.pointerType === 'touch' ? 'touch' : 'mouse';
  if (aimPointerType === type) return;
  aimPointerType = type;
  if (lastState) updateState(lastState);
}

function captureChargePointer(input) {
  try { input.target.setPointerCapture(input.id); } catch { /* Window listeners still handle release. */ }
}

function beginAimPress(event, scope) {
  clearFreeAim();
  const state = game.getState();
  const input = { kind: 'pointer', target: $('game-canvas'), id: event.pointerId, pending: true,
    scope, round: state.round, team: state.team, selectedId: state.selectedId, timer: 0 };
  chargeInput = input;
  captureChargePointer(input);
  input.timer = setTimeout(() => {
    if (chargeInput !== input) return;
    if (!sameAimTurn(input, game.getState())) { endInputCharge(false); return; }
    input.pending = false;
    audio.unlock();
    if (!game.beginCharge()) endInputCharge(false);
  }, AIM_HOLD_DELAY);
  updateState(state);
}

function endInputCharge(shouldFire = false) {
  const input = chargeInput;
  chargeInput = null;
  if (input?.timer) clearTimeout(input.timer);
  suppressFireClickUntil = performance.now() + 400;
  if (input?.kind === 'pointer' && input.target?.hasPointerCapture?.(input.id)) {
    try { input.target.releasePointerCapture(input.id); } catch { /* The browser may already have cancelled capture. */ }
  }
  clearFreeAim();
  audio.stopCharge();
  const state = game?.getState();
  if (state?.phase === 'charging' && isHumanTurn(state)) {
    if (input && shouldFire && humanControlsAvailable(state)) game.releaseCharge();
    else game.cancelCharge();
  }
  if (lastState) updateState(lastState);
}

function updateDifficulty() {
  $('difficulty-settings').hidden = mode !== 'ai';
  document.querySelectorAll('[data-difficulty]').forEach((button) => {
    const selected = button.dataset.difficulty === difficulty;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function updateSoundButton() {
  $('sound-toggle').textContent = soundEnabled ? '音效开' : '音效关';
  $('sound-toggle').setAttribute('aria-pressed', String(soundEnabled));
}

function updateMusicButton() {
  musicButton.textContent = musicEnabled ? '音乐开' : '音乐关';
  musicButton.setAttribute('aria-pressed', String(musicEnabled));
}

function syncBattleMusic() {
  const request = ++musicRequest;
  if (!musicEnabled || !inBattle || !hasStarted || paused || document.hidden ||
      $('help-dialog').open || lastState?.phase === 'over') {
    music.pause();
    return;
  }
  music.play().catch(() => {
    // A later pause or play request owns the current button state.
    if (request !== musicRequest) return;
    musicEnabled = false;
    updateMusicButton();
    showToast('音乐未能播放，点「音乐关」可重试');
  });
}

function updateState(state) {
  lastState = state;
  if (!state?.units) return;
  if (chargeInput?.pending && !sameAimTurn(chargeInput, state)) {
    endInputCharge(false);
    return;
  }
  const activeTeam = state.team ?? 0;
  const available = humanControlsAvailable(state);
  const ready = available && state.phase === 'aiming' && !chargeInput;
  const charging = available && state.phase === 'charging';
  if (!ready) clearFreeAim();
  const hint = $('arena-aim-hint');
  hint.hidden = !available || (!ready && !chargeInput && !charging);
  const hintText = chargeInput?.pending ? (chargeInput.scope === 'page' ? '方向已锁定 · 继续按住蓄力' : '继续按住蓄力 · 短点只定角')
    : charging ? '仰角已锁定 · 松开发射'
      : chargeInput ? '已发射 · 请先松开'
        : aimPointerType === 'touch' ? '点按定角 · 长按圆环蓄力' : '全页移动鼠标瞄准 · 空白处长按蓄力';
  if (hint.textContent !== hintText) hint.textContent = hintText;
  const teamNames = ['金蕨队', '赤蕨队'];
  for (let team = 0; team < 2; team++) {
    const members = state.units.filter((unit) => unit.team === team);
    const alive = members.filter((unit) => unit.hp > 0).length;
    const prefix = team === 0 ? 'a' : 'b';
    $(`team-${prefix}-count`).textContent = `${alive} / 5`;
    const iconKey = members.map((unit) => unit.hp > 0 ? '1' : '0').join('');
    const icons = $(`team-${prefix}-icons`);
    if (icons.dataset.key !== iconKey) {
      icons.dataset.key = iconKey;
      icons.replaceChildren(...members.map((unit) => {
        const icon = document.createElement('i');
        if (unit.hp <= 0) icon.className = 'lost';
        icon.setAttribute('aria-hidden', 'true');
        return icon;
      }));
    }
  }
  if (hasStarted) {
    $('round-label').textContent = `第 ${state.round || 1} 回合`;
    const phaseText = { charging: '环带外弯 · 蓄力中', recoiling: '空化触发 · 环带回弹', flying: '孢子飞行中', impact: '冲击扩散', over: '对战结束' };
    $('turn-label').textContent = phaseText[state.phase] || `${teamNames[activeTeam]}${isHumanTurn(state) ? '的回合' : '正在瞄准'}`;
    $('turn-label').style.color = activeTeam === 0 ? 'var(--gold)' : 'var(--coral)';
    const wind = Number(state.wind || 0);
    $('wind-label').textContent = Math.abs(wind) < .1 ? '微风暂歇' : `${wind > 0 ? '向右' : '向左'}的风 · ${Math.abs(wind).toFixed(1)}`;
  }
  const ownUnits = state.units.filter((unit) => unit.team === activeTeam);
  const buttonKey = `${activeTeam}/${state.selectedId}/${ready}/${ownUnits.map((unit) => Math.ceil(unit.hp)).join(',')}`;
  const unitButtons = $('unit-buttons');
  if (unitButtons.dataset.key !== buttonKey) {
    unitButtons.dataset.key = buttonKey;
    unitButtons.replaceChildren(...ownUnits.map((unit, index) => {
      const button = document.createElement('button');
      button.textContent = String(index + 1);
      button.classList.toggle('selected', unit.id === state.selectedId);
      button.setAttribute('aria-label', `${teamNames[activeTeam]}第${index + 1}个孢子囊，生命${Math.round(unit.hp)}`);
      button.setAttribute('aria-pressed', String(unit.id === state.selectedId));
      button.disabled = unit.hp <= 0 || !ready;
      const bar = document.createElement('small');
      bar.style.width = `${Math.max(0, unit.hp)}%`;
      button.append(bar);
      button.addEventListener('click', () => {
        clearFreeAim();
        if (game.selectUnit(index)) $('game-canvas').focus({ preventScroll: true });
      });
      return button;
    }));
  }
  const selectedIndex = ownUnits.findIndex((unit) => unit.id === state.selectedId);
  $('selected-label').textContent = selectedIndex < 0 ? '—' : `${selectedIndex + 1} / 5`;
  $('angle').value = state.angle ?? 55;
  $('angle-output').textContent = `${Math.round(state.angle ?? 55)}°`;
  const power = state.phase === 'aiming' ? 0 : Math.max(0, Math.min(100, Math.round(state.power || 0)));
  $('power-output').textContent = `${power}%`;
  $('charge-fill').style.width = `${power}%`;
  $('charge-meter').setAttribute('aria-valuenow', String(power));
  $('charge-meter').setAttribute('aria-valuetext', state.phase === 'aiming' ? '等待按住蓄力' : `${power}% 蓄力`);
  $('charge-control').classList.toggle('is-charging', state.phase === 'charging');
  $('charge-control').classList.toggle('is-locked', !ready && !charging);
  $('charge-hint').textContent = chargeInput?.pending ? '角度已选定 · 继续按住开始蓄力'
    : charging ? '松开立即发射 · 满力自动发射'
    : state.phase === 'recoiling' ? '力度已锁定 · 环带正在回弹'
      : !isHumanTurn(state) && hasStarted && state.phase !== 'over' ? '观察电脑的蓄力与落点'
        : state.phase === 'flying' || state.phase === 'impact' ? '本发力度 · 等待下一回合'
          : '松开发射 · 1.8 秒满力自动发射';
  $('angle').disabled = !ready;
  // Do not disable a captured button before physical release: pointerup must still arrive.
  $('fire').disabled = !(ready || charging || chargeInput);
  $('fire').setAttribute('aria-disabled', String(!ready && !charging));
  $('fire').classList.toggle('is-charging', charging);
  $('fire-label').textContent = chargeInput?.pending ? (chargeInput.scope === 'page' ? '方向已锁定' : '圆环瞄准中') : charging ? '松开发射' : !isHumanTurn(state) && hasStarted && state.phase !== 'over' ? '电脑的回合'
    : state.phase === 'recoiling' ? '环带回弹中' : state.phase === 'flying' || state.phase === 'impact' ? '等待落点' : '按住蓄力';
  $('fire-hint').textContent = chargeInput?.pending ? '继续按住开始蓄力' : charging ? '已蓄力 · 松开即可' : chargeInput ? '已发射 · 请先松开' : '也可按住空格';
  const tips = ['蓄力像拉弓。真实环带靠失水变形，储存弹性能。', '发射的开关藏在水里。细胞液空化，触发环带回弹。', '留意风向。真实孢子弹出后，会受气流带动。'];
  $('game-tip').textContent = tips[((state.round || 1) - 1) % tips.length];
  if (hasStarted && state.phase === 'over') {
    if ($('result-overlay').hidden) syncBattleMusic();
    $('result-title').textContent = state.winner === 0 ? '金蕨队获胜' : state.winner === 1 ? '赤蕨队获胜' : '双方同归于尽';
    $('result-detail').textContent = `经过 ${state.round || 1} 个回合，这一次的叶间对决落幕。`;
    $('result-overlay').hidden = false;
  }
}

function onGameEvent(event) {
  const type = typeof event === 'string' ? event : event.type;
  audio.play(type);
  if (event.message) showToast(event.message);
  else if (type === 'charge') showToast('环带外弯，积蓄弹性能');
  else if (type === 'launch') showToast('空化触发回弹 · 孢子出发');
  else if (type === 'impact' && event.damageTotal > 0) showToast(`命中 · 造成 ${Math.round(event.damageTotal)} 点伤害`);
}

function ensureGame() {
  if (!game) game = createGame({ canvas: $('game-canvas'), onState: updateState, onEvent: onGameEvent });
}

function enterBattle() {
  video.pause();
  inBattle = true;
  learnPage.hidden = true;
  battlePage.hidden = false;
  document.body.classList.add('playing');
  window.scrollTo(0, 0);
  ensureGame();
  if (hasStarted && lastState?.phase !== 'over') setPaused(false);
  if (location.hash !== '#game') history.replaceState(null, '', '#game');
  (hasStarted ? $('game-canvas') : $('start-game')).focus({ preventScroll: true });
}

function leaveBattle(target = '#mechanism') {
  endInputCharge(false);
  heldKeys.clear();
  resumeAfterHelp = false;
  if ($('help-dialog').open) $('help-dialog').close();
  inBattle = false;
  syncBattleMusic();
  game?.pause();
  paused = hasStarted;
  video.pause();
  battlePage.hidden = true;
  learnPage.hidden = false;
  document.body.classList.remove('playing');
  history.replaceState(null, '', target);
  requestAnimationFrame(() => document.querySelector(target)?.scrollIntoView({ behavior: 'smooth' }));
}

function startGame() {
  endInputCharge(false);
  heldKeys.clear();
  audio.unlock();
  ensureGame();
  hasStarted = true;
  paused = false;
  $('lobby').hidden = true;
  $('result-overlay').hidden = true;
  $('pause-overlay').hidden = true;
  $('pause-toggle').textContent = '暂停';
  game.start(mode, difficulty);
  music.currentTime = 0;
  syncBattleMusic();
  $('game-canvas').focus({ preventScroll: true });
  showToast(mode === 'local' ? '金蕨队先手 · 移动鼠标瞄准，空白处长按蓄力' : `金蕨队先手 · ${{ easy: '新手', normal: '标准', hard: '高手' }[difficulty]}电脑 · 移动鼠标瞄准`);
}

function setPaused(value) {
  if (value) endInputCharge(false);
  if (!hasStarted || lastState?.phase === 'over') return;
  paused = value;
  if (paused) game.pause(); else game.resume();
  syncBattleMusic();
  $('pause-overlay').hidden = !paused;
  $('pause-toggle').textContent = paused ? '继续' : '暂停';
  if (lastState) updateState(lastState);
}

document.querySelectorAll('[data-enter-game]').forEach((button) => button.addEventListener('click', enterBattle));
document.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => {
  mode = button.dataset.mode;
  document.querySelectorAll('[data-mode]').forEach((other) => {
    const selected = other === button;
    other.classList.toggle('selected', selected);
    other.setAttribute('aria-pressed', String(selected));
  });
  updateDifficulty();
}));
document.querySelectorAll('[data-difficulty]').forEach((button) => button.addEventListener('click', () => {
  difficulty = button.dataset.difficulty;
  preferences.setItem('fern-difficulty', difficulty);
  game?.setDifficulty(difficulty);
  updateDifficulty();
}));
$('start-game').addEventListener('click', startGame);
$('back-learn').addEventListener('click', () => leaveBattle());
$('result-learn').addEventListener('click', () => leaveBattle());
$('play-again').addEventListener('click', () => {
  endInputCharge(false); heldKeys.clear();
  $('result-overlay').hidden = true; $('lobby').hidden = false; hasStarted = false; paused = false;
  $('pause-overlay').hidden = true; game.pause(); updateDifficulty();
  if (lastState) updateState(lastState);
  $('start-game').focus({ preventScroll: true });
});
$('fire').addEventListener('pointerdown', (event) => {
  if (chargeInput) { event.preventDefault(); return; }
  if (event.defaultPrevented || event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  $('fire').focus({ preventScroll: true });
  const input = { kind: 'pointer', id: event.pointerId, target: $('fire') };
  if (beginInputCharge(input)) captureChargePointer(input);
});
// Delegate mouse aiming to the whole battle page. Native controls always keep
// their own pointer behavior, and the learning page has no aiming listeners.
battlePage.addEventListener('pointerdown', (event) => {
  clearFreeAim();
  if (event.target?.closest?.(CONTROL_TARGETS)) return;
  if (chargeInput) { event.preventDefault(); return; }
  if (event.defaultPrevented || event.button !== 0 || !event.isPrimary
    || !humanControlsAvailable() || lastState?.phase !== 'aiming') return;
  trackAimPointer(event);
  const mouse = event.pointerType === 'mouse' || !event.pointerType;
  if (!mouse && event.target !== $('game-canvas')) return;
  // Preserve the existing visible-arc/core-unit priority at overlapping edges.
  // Touch/pen use that geometry directly, not the wider desktop unit hit area.
  let onVisibleArc = false;
  if (mouse && game.unitAtClientPoint(event.clientX, event.clientY, { pointerType: event.pointerType })) {
    onVisibleArc = game.aimAtClientPoint(event.clientX, event.clientY, { pointerType: event.pointerType });
    if (!onVisibleArc) {
      if (event.target === $('game-canvas')) $('game-canvas').focus({ preventScroll: true });
      return;
    }
  }
  const aimed = onVisibleArc || (mouse ? game.aimInDirection(event.clientX, event.clientY)
    : game.aimAtClientPoint(event.clientX, event.clientY, { pointerType: event.pointerType }));
  if (!aimed) return;
  event.preventDefault();
  $('game-canvas').focus({ preventScroll: true });
  beginAimPress(event, mouse ? 'page' : 'ring');
}, true);
battlePage.addEventListener('pointermove', (event) => {
  if (chargeInput) {
    if (chargeInput.pending && chargeInput.scope === 'ring' && chargeInput.id === event.pointerId) {
      // Touch keeps its existing arc adjustment before the hold threshold.
      // Mouse direction is locked immediately on down to ignore hand tremor.
      if (!sameAimTurn(chargeInput, game.getState())
        || !game.aimAtClientPoint(event.clientX, event.clientY, { pointerType: event.pointerType })) endInputCharge(false);
    }
    return;
  }
  if (!event.isPrimary || event.buttons !== 0 || event.pointerType === 'touch'
    || !humanControlsAvailable() || lastState?.phase !== 'aiming'
    || event.target?.closest?.(CONTROL_TARGETS)) { clearFreeAim(); return; }
  trackAimPointer(event);
  queueFreeAim(event);
});
$('game-canvas').addEventListener('pointerleave', () => {
  if (chargeInput?.pending && chargeInput.scope === 'ring') endInputCharge(false);
  else if (!chargeInput) clearFreeAim();
});
battlePage.addEventListener('pointerleave', () => { if (!chargeInput) clearFreeAim(); });
window.addEventListener('pointerup', (event) => {
  if (chargeInput?.kind === 'pointer' && chargeInput.id === event.pointerId) endInputCharge(true);
}, true);
window.addEventListener('pointercancel', (event) => {
  if (chargeInput?.kind === 'pointer' && chargeInput.id === event.pointerId) endInputCharge(false);
}, true);
[$('fire'), $('game-canvas')].forEach((target) => {
  target.addEventListener('lostpointercapture', (event) => {
    if (chargeInput?.kind === 'pointer' && chargeInput.target === target && chargeInput.id === event.pointerId) endInputCharge(false);
  });
  target.addEventListener('contextmenu', (event) => event.preventDefault());
  target.addEventListener('dragstart', (event) => event.preventDefault());
});
$('fire').addEventListener('click', (event) => {
  // Pointer and keyboard gestures are handled above/below. A standalone click
  // remains available to assistive technology, without creating a second shot.
  if (event.detail !== 0 || chargeInput || performance.now() < suppressFireClickUntil) return;
  if (beginInputCharge({ kind: 'assistive' })) endInputCharge(true);
});
$('angle').addEventListener('input', (event) => { clearFreeAim(); game.setAngle(Number(event.target.value)); });
$('pause-toggle').addEventListener('click', () => setPaused(!paused));
$('resume-game').addEventListener('click', () => setPaused(false));
musicButton.addEventListener('click', () => {
  musicEnabled = !musicEnabled;
  preferences.setItem('fern-music', musicEnabled ? 'on' : 'off');
  updateMusicButton();
  syncBattleMusic();
});
$('sound-toggle').addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  preferences.setItem('fern-sound', soundEnabled ? 'on' : 'off');
  updateSoundButton();
  if (soundEnabled) audio.unlock(); else { audio.stopCharge(); audio.context?.suspend(); }
});
$('help-open').addEventListener('click', () => { resumeAfterHelp = hasStarted && !paused && lastState?.phase !== 'over'; setPaused(true); $('help-dialog').showModal(); });
$('help-close').addEventListener('click', () => $('help-dialog').close());
$('help-dialog').addEventListener('close', () => { if (resumeAfterHelp && inBattle && !document.hidden) setPaused(false); resumeAfterHelp = false; });
$('help-dialog').addEventListener('click', (event) => { if (event.target === $('help-dialog')) { const rect = event.target.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close(); } });
document.addEventListener('keydown', (event) => {
  if (!inBattle || $('help-dialog').open || !hasStarted) return;
  if (event.code === 'Escape') { if (!event.repeat) { event.preventDefault(); setPaused(!paused); } return; }
  if (chargeInput && (/^Arrow/.test(event.code) || /^[1-5]$/.test(event.key))) {
    event.preventDefault();
    return;
  }
  if (/^Arrow/.test(event.code) || /^[1-5]$/.test(event.key)) clearFreeAim();
  let target = event.target;
  const fireKey = event.code === 'Space' || (event.code === 'Enter' && target === $('fire'));
  const angleShortcut = target === $('angle') && event.code === 'Space';
  const otherControl = target !== $('fire') && !angleShortcut && target?.closest?.('input, textarea, select, button, a, summary, [contenteditable="true"], [role="textbox"]');
  if (fireKey && !otherControl) {
    event.preventDefault();
    if (event.repeat || heldKeys.has(event.code)) return;
    heldKeys.add(event.code);
    if (angleShortcut && humanControlsAvailable() && lastState?.phase === 'aiming') {
      // Transfer focus before charge disables the range; otherwise its focusout
      // would look like the user abandoning the gesture.
      $('game-canvas').focus({ preventScroll: true });
      target = $('game-canvas');
    }
    beginInputCharge({ kind: 'keyboard', code: event.code, target });
  }
});
document.addEventListener('keyup', (event) => {
  heldKeys.delete(event.code);
  if (chargeInput?.kind === 'keyboard' && chargeInput.code === event.code) {
    event.preventDefault();
    endInputCharge(true);
  }
});
document.addEventListener('focusout', (event) => {
  if (chargeInput?.kind === 'keyboard' && chargeInput.target === event.target) endInputCharge(false);
  else if (chargeInput?.kind === 'pointer' && event.target === chargeInput.target) endInputCharge(false);
});
function suspendInput() {
  resumeAfterHelp = false;
  heldKeys.clear();
  endInputCharge(false);
  if (inBattle && hasStarted) setPaused(true);
}
window.addEventListener('blur', suspendInput);
window.addEventListener('pagehide', suspendInput);
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendInput(); });
window.addEventListener('hashchange', () => { if (location.hash === '#game') enterBattle(); else if (inBattle) leaveBattle(location.hash || '#top'); });

const stageButtons = [...document.querySelectorAll('[data-seek]')];
const filmDownload = $('download-film');
if (filmDownload.getAttribute('href') === '#mechanism-video') {
  filmDownload.href = video.querySelector('source').src;
}
function playVideo(time) {
  if (typeof time === 'number') video.currentTime = time;
  video.play().catch(() => {});
}
$('watch-hero').addEventListener('click', () => { $('mechanism').scrollIntoView({ behavior: 'smooth' }); playVideo(0); });
$('replay-video').addEventListener('click', () => playVideo(0));
stageButtons.forEach((button) => button.addEventListener('click', () => playVideo(Number(button.dataset.seek))));
video.addEventListener('timeupdate', () => {
  const current = Math.max(0, stageButtons.findLastIndex((button) => video.currentTime >= Number(button.dataset.start ?? button.dataset.seek)));
  stageButtons.forEach((button, index) => button.classList.toggle('active', index === current));
});
video.addEventListener('ended', () => { learned = true; preferences.setItem('fern-learned', 'yes'); $('after-film').classList.add('watched'); });

function drawHero() {
  const canvas = $('hero-capsule');
  const ctx = canvas.getContext('2d');
  let visible = true;
  const observer = new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; });
  observer.observe(canvas);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(timestamp) {
    if (visible && !inBattle && !document.hidden) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const y = 422 + (reduced ? 0 : Math.sin(timestamp / 2300) * 5);
      const glow = ctx.createRadialGradient(350, 290, 15, 350, 290, 250);
      glow.addColorStop(0, '#ffce7020'); glow.addColorStop(1, '#ffce7000');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 700, 660);
      drawCapsule(ctx, 350, y, 4.5, { loading: 0, team: 0, dead: false, selected: false });
      for (let i = 0; i < 18; i++) {
        const x = 110 + ((i * 97 + (reduced ? 0 : timestamp * .003)) % 480);
        const py = 160 + (i * 53 % 310) + (reduced ? 0 : Math.sin(timestamp / 1700 + i) * 11);
        ctx.fillStyle = `rgba(244,218,160,${.07 + (i % 4) * .025})`;
        ctx.beginPath(); ctx.arc(x, py, 1 + (i % 3) * .5, 0, Math.PI * 2); ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

updateSoundButton();
updateMusicButton();
updateDifficulty();
drawHero();
if (location.hash === '#game') enterBattle();

// Exposes normal controls for integration checks and keyboard-driven access.
window.fernApp = { enterBattle, leaveBattle, startGame, getState: () => game?.getState(),
  beginCharge: () => beginInputCharge({ kind: 'assistive' }), releaseCharge: () => endInputCharge(true), cancelCharge: () => endInputCharge(false),
  fire: () => { if (beginInputCharge({ kind: 'assistive' })) endInputCharge(true); },
  setAngle: (value) => game?.setAngle(value), selectUnit: (index) => game?.selectUnit(index) };
