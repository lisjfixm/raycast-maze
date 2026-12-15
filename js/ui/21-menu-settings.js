// ============================================================
//  暫停選單 / 設定 / 返回主選單
// ============================================================
const pauseOverlay = document.getElementById('pause-overlay');
const pausePanel = document.getElementById('pause-panel');
const settingsPanel = document.getElementById('settings-panel');
const resumeBtn = document.getElementById('resume-btn');
const settingsBtn = document.getElementById('settings-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const pauseMenuBtn = document.getElementById('pause-menu-btn');
const settingsBack = document.getElementById('settings-back');
const btnPause = document.getElementById('btn-pause');

function pauseGame() {
  if (paused || gameWon || !gameStarted || playerDead) return;
  paused = true;
  pauseStartTime = performance.now();
  clearKeys();
  pausePanel.style.display = 'block';
  settingsPanel.style.display = 'none';
  pauseOverlay.style.display = 'flex';
  if (masterGain) masterGain.gain.value = 0; // 暫停靜音
  if (audioCtx && audioCtx.state === 'running') audioCtx.suspend();
  if (document.pointerLockElement) document.exitPointerLock();
}
function resumeGame() {
  if (!paused) return;
  paused = false;
  gameStartTime += performance.now() - pauseStartTime;
  pauseOverlay.style.display = 'none';
  clearKeys();
  if (masterGain && settings.soundOn) masterGain.gain.value = 0.5;
  if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  if (!isMobile) safeRequestPointerLock();
}
function togglePause() {
  if (paused) resumeGame();
  else pauseGame();
}
function returnToMainMenu() {
  paused = false;
  pauseOverlay.style.display = 'none';
  winScreen.style.display = 'none';
  document.getElementById('death-screen').style.display = 'none';
  stopAutoPlay();
  testMode = false;
  document.getElementById('back-to-editor-btn').classList.remove('on');
  document.getElementById('back-editor-btn').style.display = 'none';
  // 還原 customEntities：依 localStorage 中已儲存地圖重設，避免測試模式實體外洩
  savedCustomMap = loadCustomMap(); // 重新讀取，確保使用最新儲存版本
  customEntities = (savedCustomMap && savedCustomMap.entities && savedCustomMap.entities.length)
    ? savedCustomMap.entities.map(e => ({ ...e })) : null;
  useRandomMaze = !savedCustomMap;
  resetGameState();
  gameStarted = false;
  startScreen.style.display = 'flex';
  startStartBg(); // 返回主選單：恢復動態背景
  if (document.pointerLockElement) document.exitPointerLock();
  // v2.4：返回主選單關閉環境雨聲（雨聲是局內環境音，主選單不應持續播放）
  if (typeof stopRainSound === 'function') stopRainSound();
}

resumeBtn.addEventListener('click', resumeGame);
pauseRestartBtn.addEventListener('click', () => {
  paused = false;
  pauseOverlay.style.display = 'none';
  resetGameState();
  if (!isMobile) safeRequestPointerLock();
});
pauseMenuBtn.addEventListener('click', returnToMainMenu);
btnPause.addEventListener('touchstart', (e) => {
  e.preventDefault();
  togglePause();
}, { passive: false });

// 設定面板
const setSens = document.getElementById('set-sensitivity');
const setSensVal = document.getElementById('set-sensitivity-val');
const setFov = document.getElementById('set-fov');
const setFovVal = document.getElementById('set-fov-val');
const setQuality = document.getElementById('set-quality');
const setSound = document.getElementById('set-sound');

function syncSettingsUI() {
  setSens.value = settings.mouseSensitivity;
  setSensVal.textContent = Number(settings.mouseSensitivity).toFixed(1) + 'x';
  setFov.value = settings.fovDeg;
  setFovVal.textContent = settings.fovDeg + '°';
  setQuality.value = settings.renderQuality;
  setSound.value = settings.soundOn ? 'on' : 'off';
  // v2.4：三條音量滑桿同步
  const mv = document.getElementById('set-musicvol');
  const sv = document.getElementById('set-sfxvol');
  const ev = document.getElementById('set-envvol');
  if (mv) { mv.value = settings.musicVol; document.getElementById('set-musicvol-val').textContent = Math.round(settings.musicVol * 100) + '%'; }
  if (sv) { sv.value = settings.sfxVol;   document.getElementById('set-sfxvol-val').textContent   = Math.round(settings.sfxVol * 100)   + '%'; }
  if (ev) { ev.value = settings.envVol;  document.getElementById('set-envvol-val').textContent  = Math.round(settings.envVol * 100)  + '%'; }
  setFontSize.value = settings.fontSize || 'medium';
  setColorblind.value = settings.colorblind || 'off';
  setReduceMotion.value = settings.reduceMotion ? 'on' : 'off';
  setHighContrast.value = settings.highContrast ? 'on' : 'off';
  document.getElementById('set-fps').value = settings.showFps ? 'on' : 'off';
  document.getElementById('set-daynight').value = settings.dayNightCycle ? 'on' : 'off';
  // v2.5：血月事件開關同步
  const bmSel = document.getElementById('set-bloodmoon');
  if (bmSel) bmSel.value = (settings.bloodMoon !== false) ? 'on' : 'off';
  // v3.0：新事件開關同步
  const mtSel = document.getElementById('set-meteor');
  if (mtSel) mtSel.value = (settings.meteorEvent !== false) ? 'on' : 'off';
  const ecSel = document.getElementById('set-eclipse');
  if (ecSel) ecSel.value = (settings.eclipseEvent !== false) ? 'on' : 'off';
  const gbSel = document.getElementById('set-goblin'); // v4.0
  if (gbSel) gbSel.value = (settings.goblinEvent !== false) ? 'on' : 'off';
  const grSel = document.getElementById('set-goldrush'); // v5.0
  if (grSel) grSel.value = (settings.goldRushEvent !== false) ? 'on' : 'off';
  document.getElementById('set-autoquality').value = settings.autoQuality ? 'on' : 'off';
  document.getElementById('set-learning').value = settings.learningMode ? 'on' : 'off';
  document.getElementById('set-toastduration').value = String(settings.toastDuration || 1500);
  document.getElementById('set-screeneffects').value = (settings.screenEffects !== false) ? 'on' : 'off';
  // 移動端不開放渲染品質
  document.getElementById('quality-row').style.display = isMobile ? 'none' : 'flex';
  // 粒子密度 UI 由 UI 代理建立，存在才同步
  if (typeof syncParticleDensityUI === 'function') syncParticleDensityUI();
}
// 新設定事件
document.getElementById('set-daynight').addEventListener('change', (e) => {
  settings.dayNightCycle = (e.target.value === 'on'); saveSettings();
});
// v2.5：血月事件開關
document.getElementById('set-bloodmoon').addEventListener('change', (e) => {
  settings.bloodMoon = (e.target.value === 'on');
  saveSettings();
  // 若玩家關閉時事件正在進行，立刻中止本次血月
  if (!settings.bloodMoon && bloodMoonActive) {
    bloodMoonActive = false; bloodMoonT = 0;
    showFloatText('血月退去', '#8c8');
  }
});
// v3.0：隕石雨 / 日蝕事件開關
document.getElementById('set-meteor').addEventListener('change', (e) => {
  settings.meteorEvent = (e.target.value === 'on'); saveSettings();
  if (!settings.meteorEvent && meteorActive) { meteorActive = false; meteorStrikes = []; }
});
document.getElementById('set-eclipse').addEventListener('change', (e) => {
  settings.eclipseEvent = (e.target.value === 'on'); saveSettings();
  if (!settings.eclipseEvent && eclipseActive) { eclipseActive = false; eclipseT = 0; }
});
// v4.0：寶箱哥布林事件開關
document.getElementById('set-goblin').addEventListener('change', (e) => {
  settings.goblinEvent = (e.target.value === 'on'); saveSettings();
});
// v5.0：豐收光環事件開關
document.getElementById('set-goldrush').addEventListener('change', (e) => {
  settings.goldRushEvent = (e.target.value === 'on'); saveSettings();
  if (!settings.goldRushEvent && goldRushActive) { goldRushActive = false; goldRushT = 0; }
});
document.getElementById('set-autoquality').addEventListener('change', (e) => {
  settings.autoQuality = (e.target.value === 'on'); saveSettings();
  const resEl = document.getElementById('res-state');
  if (resEl) resEl.style.display = settings.autoQuality ? 'block' : 'none';
});
document.getElementById('set-learning').addEventListener('change', (e) => {
  settings.learningMode = (e.target.value === 'on');
  learningPath = []; learningOptPath = null;
  saveSettings();
});
setSens.addEventListener('input', () => {
  settings.mouseSensitivity = parseFloat(setSens.value);
  setSensVal.textContent = settings.mouseSensitivity.toFixed(1) + 'x';
  saveSettings();
});
setFov.addEventListener('input', () => {
  settings.fovDeg = parseInt(setFov.value, 10);
  setFovVal.textContent = settings.fovDeg + '°';
  player.fov = settings.fovDeg * Math.PI / 180;
  saveSettings();
});
setQuality.addEventListener('change', () => {
  settings.renderQuality = setQuality.value;
  saveSettings();
  applySettings();
});
setSound.addEventListener('change', () => {
  settings.soundOn = (setSound.value === 'on');
  saveSettings();
  initAudio();
  applySoundVolume();
  playClick();
});

// v2.4：音效分軌三條音量滑桿事件
function bindVolSlider(id, key, valId) {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', () => {
    settings[key] = parseFloat(el.value);
    document.getElementById(valId).textContent = Math.round(settings[key] * 100) + '%';
    saveSettings();
    if (!audioCtx) initAudio();
    applySoundVolume();
  });
}
bindVolSlider('set-musicvol', 'musicVol', 'set-musicvol-val');
bindVolSlider('set-sfxvol',   'sfxVol',   'set-sfxvol-val');
bindVolSlider('set-envvol',   'envVol',   'set-envvol-val');
settingsBtn.addEventListener('click', () => {
  syncSettingsUI();
  pausePanel.style.display = 'none';
  settingsPanel.style.display = 'block';
});
settingsBack.addEventListener('click', () => {
  settingsPanel.style.display = 'none';
  pausePanel.style.display = 'block';
});
