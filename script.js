// AquaLogic - Final update: fully functional powers (Undo/Shuffle/Skip), costs check, popup, 1:30 timer & 10 moves
// Keeps all other visuals/logic same as your previous version

/* -------------------- Config -------------------- */
const MAX_LEVELS = 100;
const MAX_STACK = 4;
const COLOR_PALETTE = [
  '#ff6b6b','#ff9f43','#ffd93d','#6be3ff','#7ef5b3','#7f9cff','#b687ff','#ff7fb6',
  '#ffa07a','#9de0ff','#c6ffdd','#ffcf6b','#9be2ff','#d7b7ff','#f7a3ff','#8be6a3'
];

// Hard-mode economy config (unchanged)
const POWER_CONFIG = {
  undo:   {baseCost:20, multiplier:1.5, maxUses:5},
  shuffle:{baseCost:40, multiplier:2.0, maxUses:3},
  skip:   {baseCost:100,multiplier:3.0, maxUses:1}
};

/* -------------------- State -------------------- */
let state = {
  level: 1,
  tubes: [],
  selected: -1,
  moves: 0,
  movesLeft: null,
  timeLeft: null,
  running: false,
  intervalId: null,
  history: [],             // store previous tube arrays for undo
  unlocked: 1,
  bests: {},
  soundOn: true,
  coins: 0,
  powerUses: { undo:0, shuffle:0, skip:0 } // resets each level
};

/* -------------------- DOM -------------------- */
const qs = s => document.querySelector(s);
const qsa = s => Array.from(document.querySelectorAll(s));

const home = qs('#home');
const levelsScreen = qs('#levels');
const game = qs('#game');

const btnPlay = qs('#btnPlay');
const btnLevels = qs('#btnLevels');
const backFromLevels = qs('#backFromLevels');
const levelsGrid = qs('#levelsGrid');
const playArea = qs('#playArea');
const levelLabel = qs('#levelLabel');
const movesLeftLabel = qs('#movesLeft');
const timeLeftLabel = qs('#timeLeft');
const btnHome = qs('#btnHome');
const pauseBtn = qs('#pauseBtn');
const resetBtn = qs('#resetBtn');
const toast = qs('#toast');
const soundToggle = qs('#soundToggle');
const bestUnlocked = qs('#bestUnlocked');

const coinCountHome = qs('#coinCount');
const coinsInGame = qs('#coinsInGame');

const undoPowerEl = qs('#undoPower');
const shufflePowerEl = qs('#shufflePower');
const skipPowerEl = qs('#skipPower');
const undoCostLabel = qs('#undoCost');
const shuffleCostLabel = qs('#shuffleCost');
const skipCostLabel = qs('#skipCost');
const undoUsesLabel = qs('#undoUses');
const shuffleUsesLabel = qs('#shuffleUses');
const skipUsesLabel = qs('#skipUses');

const winPopup = qs('#winPopup');
const popupRewardEl = qs('#popupReward');
const nextLevelBtn = qs('#nextLevelBtn');
const closePopupBtn = qs('#closePopupBtn');

/* -------------------- Storage -------------------- */
function loadStorage(){
  state.unlocked = Number(localStorage.getItem('al_unlocked') || '1');
  try { state.bests = JSON.parse(localStorage.getItem('al_bests') || '{}') || {}; } catch(e){ state.bests = {}; }
  state.soundOn = (localStorage.getItem('al_sound') || '1') === '1';
  state.coins = Number(localStorage.getItem('al_coins') || '0');
  if(bestUnlocked) bestUnlocked.textContent = state.unlocked;
  if(coinCountHome) coinCountHome.textContent = state.coins;
}
function saveStorage(){
  localStorage.setItem('al_unlocked', String(state.unlocked));
  localStorage.setItem('al_bests', JSON.stringify(state.bests));
  localStorage.setItem('al_sound', state.soundOn ? '1' : '0');
  localStorage.setItem('al_coins', String(state.coins));
}

/* -------------------- WebAudio (synth + coin chime) -------------------- */
const AudioCtx = window.AudioContext || window.webkitAudioContext;
const audioCtx = AudioCtx ? new AudioCtx() : null;
function tone(freq, dur=0.08, type='sine', vol=0.03){
  if(!audioCtx || !state.soundOn) return;
  const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
  o.type = type; o.frequency.value = freq; g.gain.value = vol; o.connect(g); g.connect(audioCtx.destination);
  o.start(); g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur); o.stop(audioCtx.currentTime + dur + 0.02);
}
function clickSfx(){ tone(880, 0.04, 'sine', 0.02); }
function pourSfx(){ tone(220, 0.28, 'triangle', 0.02); }
function successSfx(){ tone(880, 0.12, 'sine', 0.03); tone(1320, 0.18, 'sine', 0.025); }
function coinChime(){ if(!audioCtx || !state.soundOn) return; tone(1250,0.06,'sine',0.03); setTimeout(()=> tone(1600,0.06,'sine',0.02),80); }

/* Resume audio on first user gesture (mobile) */
document.addEventListener('touchstart', ()=>{ if(audioCtx && audioCtx.state === 'suspended') audioCtx.resume(); }, {passive:true});

/* -------------------- UI helpers -------------------- */
function showScreen(screenEl){
  [home, levelsScreen, game].forEach(s => s.classList.remove('active'));
  screenEl.classList.add('active');
}
function showToast(text = 'Level Complete!'){
  if(!toast) return;
  toast.textContent = text; toast.style.display = 'block';
  setTimeout(()=> toast.style.display = 'none', 1600);
}
function formatTime(sec){
  if(sec === null) return '--:--';
  const m = Math.floor(sec/60).toString().padStart(2,'0');
  const s = (sec%60).toString().padStart(2,'0');
  return `${m}:${s}`;
}

/* -------------------- Level generator (UNCHANGED) -------------------- */
function generateLevel(levelNum){
  const colorCount = Math.min(2 + Math.floor((levelNum - 1) / 12), Math.min(COLOR_PALETTE.length, 8));
  const colors = COLOR_PALETTE.slice(0, colorCount);

  const tubesBase = Math.min(14, colorCount + 2 + Math.floor(levelNum / 15));
  const tubeCount = Math.min(14, tubesBase + Math.floor((levelNum % 15) / 7));

  let tokens = [];
  for(let c=0;c<colors.length;c++){ for(let k=0;k<MAX_STACK;k++) tokens.push(colors[c]); }
  for(let i=tokens.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [tokens[i],tokens[j]]=[tokens[j],tokens[i]]; }

  const tubes = Array.from({length:tubeCount}, ()=>[]);
  while(tokens.length){
    const t = Math.floor(Math.random()*tubeCount);
    if(tubes[t].length < MAX_STACK) tubes[t].push(tokens.pop());
  }

  const empties = tubes.filter(t=>t.length===0).length;
  if(empties < 2 && tubeCount < 14){
    for(let i=0;i<tubes.length && empties < 2;i++){
      if(tubes[i].length > 0){
        for(let j=0;j<tubes.length;j++){
          if(i===j) continue;
          if(tubes[j].length < MAX_STACK){
            tubes[j].push(tubes[i].pop());
            if(tubes[i].length===0) break;
          }
        }
      }
    }
  }

  return {tubes, colors, tubeCount};
}

/* -------------------- Difficulty: FORCED 1:30 timer & 10 moves -------------------- */
function calcLimitsForLevel(levelNum){
  // The user requested fixed per-level limits: 1:30 and 10 moves
  return { movesLeft: 10, timeLeft: 90 };
}

/* Hard-mode coin reward per level (unchanged) */
function rewardForLevel(levelNum){
  if(levelNum <= 10) return 10;
  if(levelNum <= 30) return 20;
  if(levelNum <= 60) return 50;
  return 100 + Math.floor((levelNum - 60) * 1.6);
}

/* -------------------- Rendering -------------------- */
function renderPlayArea(){
  if(!playArea) return;
  playArea.innerHTML = '';
  state.tubes.forEach((tubeArr, idx) => {
    const t = document.createElement('div'); t.className = 'tube'; t.dataset.idx = idx;
    const glass = document.createElement('div'); glass.className = 'glass';

    for(let s=0;s<MAX_STACK;s++){
      const slot = document.createElement('div'); slot.className = 'slot';
      const inner = document.createElement('div'); inner.className = 'liquid';
      const color = tubeArr[s];
      if(color){
        inner.style.background = color;
        inner.style.opacity = 1;
        inner.style.transform = 'scaleY(1)';
      } else {
        inner.style.background = 'transparent';
        inner.style.opacity = 0.06;
        inner.style.boxShadow = 'none';
      }
      slot.appendChild(inner);
      glass.appendChild(slot);
    }

    t.appendChild(glass);
    t.addEventListener('click', ()=> onTubeClick(idx, t));
    playArea.appendChild(t);
  });

  if(movesLeftLabel) movesLeftLabel.textContent = state.movesLeft !== null ? state.movesLeft : '--';
  if(timeLeftLabel) timeLeftLabel.textContent = state.timeLeft !== null ? formatTime(state.timeLeft) : '--:--';
  if(coinCountHome) coinCountHome.textContent = state.coins;
  if(coinsInGame) coinsInGame.textContent = state.coins;
  updatePowerUI();
}

/* -------------------- Game logic: click & pour -------------------- */
function onTubeClick(i, el){
  if(!state.running) return;
  if(state.selected === -1){
    if(state.tubes[i].length === 0) return;
    state.selected = i;
    markSelected(i);
    clickSfx();
  } else if(state.selected === i){
    state.selected = -1;
    markSelected(-1);
    clickSfx();
  } else {
    attemptPour(state.selected, i);
  }
}
function markSelected(idx){
  document.querySelectorAll('.tube').forEach(t=>{t.classList.remove('selected')});
  if(idx > -1){
    const el = document.querySelector(`.tube[data-idx='${idx}']`); if(el) el.classList.add('selected');
  }
}
function topInfo(tube){
  if(!tube.length) return null;
  const top = tube[tube.length-1];
  let count=0; for(let i=tube.length-1;i>=0;i--){ if(tube[i]===top) count++; else break; }
  return {color: top, count};
}
function canPour(fromTube,toTube){
  if(fromTube.length===0) return false;
  if(toTube.length>=MAX_STACK) return false;
  const top = topInfo(fromTube); if(!top) return false;
  if(toTube.length===0) return true;
  const destTop = topInfo(toTube); if(destTop.color !== top.color) return false;
  return true;
}

async function attemptPour(fromIdx,toIdx){
  const fromTube = state.tubes[fromIdx]; const toTube = state.tubes[toIdx];
  if(!canPour(fromTube,toTube)){ state.selected=-1; markSelected(-1); clickSfx(); return; }

  const top = topInfo(fromTube); const space = MAX_STACK - toTube.length; const moveCount = Math.min(top.count, space);

  // record undo state (deep clone)
  state.history.push(JSON.stringify(state.tubes));
  if(state.history.length > 100) state.history.shift();

  // animate
  const fromEl = document.querySelector(`.tube[data-idx='${fromIdx}']`);
  const toEl = document.querySelector(`.tube[data-idx='${toIdx}']`);
  if(fromEl) fromEl.classList.add('pouring'); if(toEl) toEl.classList.add('pouring');
  pourSfx();
  await new Promise(r=>setTimeout(r, 340));

  for(let i=0;i<moveCount;i++){
    const col = fromTube.pop();
    toTube.push(col);
  }

  state.moves++;
  if(state.movesLeft !== null) state.movesLeft = Math.max(0, state.movesLeft - 1);
  state.selected = -1; markSelected(-1);
  renderPlayArea();

  await new Promise(r=>setTimeout(r, 160));
  if(fromEl) fromEl.classList.remove('pouring'); if(toEl) toEl.classList.remove('pouring');

  if(state.movesLeft !== null && state.movesLeft <= 0){ onFail('Out of moves'); return; }
  if(checkWin()) onLevelComplete();
}

/* -------------------- Win / Fail / Level flow (popup) -------------------- */
function checkWin(){
  return state.tubes.every(t=> t.length===0 || (t.length===MAX_STACK && t.every(c=> c===t[0])));
}

function onLevelComplete(){
  stopTimer();
  successSfx();

  // reward (hard mode)
  const reward = rewardForLevel(state.level);
  state.coins += reward;
  saveStorage();

  // record best
  const prev = state.bests[state.level];
  if(!prev || state.moves < prev.moves || (state.moves === prev.moves && state.timeLeft > (prev.remainingTime || 0))){
    state.bests[state.level] = {moves: state.moves, remainingTime: state.timeLeft};
  }

  // unlock next
  if(state.unlocked < MAX_LEVELS && state.level >= state.unlocked) state.unlocked = Math.min(MAX_LEVELS, state.level + 1);
  saveStorage();
  if(bestUnlocked) bestUnlocked.textContent = state.unlocked;

  // show popup with reward & next button
  showWinPopup(reward);
}

function showWinPopup(reward){
  if(!winPopup) return;
  if(popupRewardEl) popupRewardEl.textContent = `+${reward}`;
  winPopup.classList.remove('hidden');
  winPopup.setAttribute('aria-hidden','false');
  // play chime
  coinChime();
  // pause interactions
  state.running = false;
  // bind next button to advance to next level
  if(nextLevelBtn) nextLevelBtn.onclick = () => {
    winPopup.classList.add('hidden');
    winPopup.setAttribute('aria-hidden','true');
    const next = Math.min(MAX_LEVELS, state.level + 1);
    startLevel(next);
  };
  if(closePopupBtn) closePopupBtn.onclick = () => {
    winPopup.classList.add('hidden');
    winPopup.setAttribute('aria-hidden','true');
    showScreen(home);
  };
}

function onFail(reason){
  stopTimer();
  showToast(reason + ' — Resetting');
  tone(160,0.24,'sawtooth',0.03);
  setTimeout(()=> { startLevel(state.level); }, 900);
}

/* -------------------- Undo / Shuffle / Skip: costs, uses & logic -------------------- */

function powerCost(name){
  const cfg = POWER_CONFIG[name];
  const uses = state.powerUses[name] || 0;
  return Math.ceil(cfg.baseCost * Math.pow(cfg.multiplier, uses));
}
function powerUsesLeft(name){
  return POWER_CONFIG[name].maxUses - (state.powerUses[name] || 0);
}
function updatePowerUI(){
  if(undoCostLabel) undoCostLabel.textContent = powerCost('undo');
  if(shuffleCostLabel) shuffleCostLabel.textContent = powerCost('shuffle');
  if(skipCostLabel) skipCostLabel.textContent = powerCost('skip');
  if(undoUsesLabel) undoUsesLabel.textContent = powerUsesLeft('undo');
  if(shuffleUsesLabel) shuffleUsesLabel.textContent = powerUsesLeft('shuffle');
  if(skipUsesLabel) skipUsesLabel.textContent = powerUsesLeft('skip');
  togglePowerUI('undo', undoPowerEl);
  togglePowerUI('shuffle', shufflePowerEl);
  togglePowerUI('skip', skipPowerEl);
}
function togglePowerUI(name, el){
  if(!el) return;
  const usesLeft = powerUsesLeft(name);
  if(usesLeft <= 0) el.classList.add('out'); else el.classList.remove('out');
}

/* Undo implementation (checks coins before action) */
function useUndo(){
  if(powerUsesLeft('undo') <= 0){ showToast('Undo out of uses'); tone(220,0.06,'sawtooth',0.02); return; }
  const cost = powerCost('undo');
  if(state.coins < cost){ showToast('⚠️ Not enough coins!'); tone(220,0.06,'sawtooth',0.02); return; }

  // Deduct & mark use
  state.coins -= cost;
  state.powerUses.undo = (state.powerUses.undo || 0) + 1;
  saveStorage();
  coinChime();

  // Perform undo if available
  if(state.history.length > 0){
    const last = state.history.pop();
    try{ state.tubes = JSON.parse(last); }catch(e){}
    renderPlayArea();
    showToast('↶ Undo performed');
  } else {
    showToast('Nothing to undo');
  }
  updatePowerUI();
}

/* Shuffle implementation (checks coins before action) */
function useShuffle(){
  if(powerUsesLeft('shuffle') <= 0){ showToast('Shuffle out of uses'); tone(220,0.06,'sawtooth',0.02); return; }
  const cost = powerCost('shuffle');
  if(state.coins < cost){ showToast('⚠️ Not enough coins!'); tone(220,0.06,'sawtooth',0.02); return; }

  // Deduct & mark use
  state.coins -= cost;
  state.powerUses.shuffle = (state.powerUses.shuffle || 0) + 1;
  saveStorage();
  coinChime();

  // Shuffle tokens preserving tube lengths
  let tokens = [];
  for(let t of state.tubes) for(let v of t) tokens.push(v);
  for(let i=tokens.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [tokens[i],tokens[j]]=[tokens[j],tokens[i]]; }
  const lengths = state.tubes.map(t=>t.length);
  const newTubes = lengths.map(len=>{
    const arr=[];
    for(let i=0;i<len;i++) arr.push(tokens.pop());
    return arr;
  });
  state.tubes = newTubes;
  // allow undo by recording the new state
  state.history.push(JSON.stringify(state.tubes));
  renderPlayArea();
  showToast('🔀 Shuffled');
  updatePowerUI();
}

/* Skip implementation (checks coins before action) */
function useSkip(){
  if(powerUsesLeft('skip') <= 0){ showToast('Skip out of uses'); tone(220,0.06,'sawtooth',0.02); return; }
  const cost = powerCost('skip');
  if(state.coins < cost){ showToast('⚠️ Not enough coins!'); tone(220,0.06,'sawtooth',0.02); return; }

  // Deduct & mark use
  state.coins -= cost;
  state.powerUses.skip = (state.powerUses.skip || 0) + 1;
  saveStorage();
  coinChime();

  showToast('⏭️ Level Skipped');
  updatePowerUI();

  // Treat as level complete (will show popup & grant reward)
  onLevelComplete();
}

/* -------------------- Timer & level start/reset -------------------- */
function startTimer(){
  if(state.intervalId) clearInterval(state.intervalId);
  state.intervalId = setInterval(()=> {
    if(!state.running) return;
    if(state.timeLeft !== null){
      state.timeLeft = Math.max(0, state.timeLeft - 1);
      if(timeLeftLabel) timeLeftLabel.textContent = formatTime(state.timeLeft);
      if(state.timeLeft <= 0) onFail('Time up');
    }
  }, 1000);
}
function stopTimer(){ if(state.intervalId) clearInterval(state.intervalId); state.intervalId = null; }

function startLevel(levelNum){
  state.level = levelNum;
  state.selected = -1;
  state.moves = 0;
  state.history = [];
  state.powerUses = { undo:0, shuffle:0, skip:0 }; // reset per-level usage
  const gen = generateLevel(levelNum);
  state.tubes = gen.tubes.map(t => t.slice());
  const limits = calcLimitsForLevel(levelNum);
  state.movesLeft = limits.movesLeft;
  state.timeLeft = limits.timeLeft;
  if(levelLabel) levelLabel.textContent = levelNum;
  if(movesLeftLabel) movesLeftLabel.textContent = state.movesLeft;
  if(timeLeftLabel) timeLeftLabel.textContent = formatTime(state.timeLeft);
  renderPlayArea();
  showScreen(game);
  state.running = true;
  startTimer();
}

/* -------------------- Initialization & UI wiring -------------------- */
function bindPowerButtons(){
  if(undoPowerEl){
    undoPowerEl.onclick = () => { useUndo(); clickSfx(); renderPlayArea(); };
    undoPowerEl.addEventListener('keydown', e => { if(e.key === 'Enter') { useUndo(); }});
  }
  if(shufflePowerEl){
    shufflePowerEl.onclick = () => { useShuffle(); clickSfx(); renderPlayArea(); };
    shufflePowerEl.addEventListener('keydown', e => { if(e.key === 'Enter') { useShuffle(); }});
  }
  if(skipPowerEl){
    skipPowerEl.onclick = () => { useSkip(); clickSfx(); };
    skipPowerEl.addEventListener('keydown', e => { if(e.key === 'Enter') { useSkip(); }});
  }
}

function renderLevelsGrid(){
  if(!levelsGrid) return;
  levelsGrid.innerHTML = '';
  for(let i=1;i<=MAX_LEVELS;i++){
    const card = document.createElement('div'); card.className = 'level-card';
    if(i > state.unlocked) card.classList.add('locked');
    const num = document.createElement('div'); num.className = 'num'; num.textContent = i;
    const small = document.createElement('div'); small.className = 'small';
    small.textContent = (state.bests[i] ? `${state.bests[i].moves}m · ${formatTime(state.bests[i].remainingTime||0)}` : '—');
    card.appendChild(num); card.appendChild(small);
    card.addEventListener('click', ()=> {
      if(i > state.unlocked){ tone(220,0.06,'sawtooth',0.02); return; }
      startLevel(i);
    });
    levelsGrid.appendChild(card);
  }
}

/* -------------------- Event bindings (controls) -------------------- */
if(btnPlay) btnPlay.addEventListener('click', ()=>{ const start = Math.min(MAX_LEVELS, Math.max(1, state.unlocked)); startLevel(start); clickSfx(); });
if(btnLevels) btnLevels.addEventListener('click', ()=>{ renderLevelsGrid(); showScreen(levelsScreen); clickSfx(); });
if(backFromLevels) backFromLevels.addEventListener('click', ()=>{ showScreen(home); clickSfx(); });
if(btnHome) btnHome.addEventListener('click', ()=>{ stopTimer(); showScreen(home); clickSfx(); });

if(pauseBtn) pauseBtn.addEventListener('click', ()=>{ state.running = !state.running; pauseBtn.textContent = state.running ? '⏸ Pause' : '▶ Resume'; clickSfx(); });
if(resetBtn) resetBtn.addEventListener('click', ()=> { startLevel(state.level); clickSfx(); });

if(soundToggle) soundToggle.addEventListener('click', ()=>{ state.soundOn = !state.soundOn; saveStorage(); soundToggle.textContent = state.soundOn ? '🔊' : '🔈'; clickSfx(); });

/* -------------------- Boot -------------------- */
function init(){
  loadStorage();
  if(soundToggle) soundToggle.textContent = state.soundOn ? '🔊' : '🔈';
  showScreen(home);
  renderLevelsGrid();
  // Do NOT auto-start level (preserve previous behavior). Prepare UI.
  state.running = false;
  if(coinCountHome) coinCountHome.textContent = state.coins;
  updatePowerUI();
  bindPowerButtons();
}
init();



// GameMonetize Ad Functions
function showBannerAd() {
    if (typeof sdk !== "undefined") {
        sdk.showBanner();
        console.log("Banner shown");
    }
}

function showInterstitialAd() {
    if (typeof sdk !== "undefined") {
        sdk.showBanner();
        console.log("Interstitial triggered");
    }
}
