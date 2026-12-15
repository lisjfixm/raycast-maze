// ============================================================
//  可訪問性應用
// ============================================================
function applyAccessibility() {
  document.body.classList.toggle('font-small', settings.fontSize === 'small');
  document.body.classList.toggle('font-large', settings.fontSize === 'large');
  document.body.classList.toggle('reduce-motion', settings.reduceMotion);
  document.body.classList.toggle('high-contrast', settings.highContrast);
  document.body.classList.toggle('no-screen-effects', settings.screenEffects === false);
}

// ============================================================
//  成就 / 統計面板
// ============================================================
const achOverlay = document.getElementById('ach-overlay');
const achList = document.getElementById('ach-list');
const statsGrid = document.getElementById('stats-grid');
const achSummary = document.getElementById('ach-summary');
const achOverlayTitle = document.getElementById('ach-overlay-title');
// v3.0：成就篩選狀態（all / unlocked / locked），僅影響成就列表，不影響統計與進度
let achFilter = 'all';

function renderAchPanel(tab) {
  const filterRow = document.getElementById('ach-filter-row');
  if (tab === 'stats') {
    achOverlayTitle.textContent = '統計數據';
    achSummary.textContent = '';
    if (filterRow) filterRow.style.display = 'none';
    achList.style.display = 'none';
    statsGrid.style.display = 'grid';
    const fmt = (s) => {
      const m = Math.floor(s / 60), sec = Math.floor(s % 60);
      return m + '分' + String(sec).padStart(2, '0') + '秒';
    };
    const cells = [
      ['總遊玩時間', fmt(stats.totalPlayTime)],
      ['總步數', (stats.totalSteps || 0).toLocaleString()],
      ['總寶石收集', (stats.totalGems || 0).toLocaleString()],
      ['總敵人擊殺', (stats.totalKills || 0).toLocaleString()],
      ['總死亡次數', (stats.totalDeaths || 0).toLocaleString()],
      ['總通關次數', (stats.totalWins || 0).toLocaleString()],
      ['連勝次數', (stats.winStreak || 0).toLocaleString()],
      ['最常用尺寸', MAZE_SIZES[stats.mostUsedSize]?.label || '—'],
    ];
    statsGrid.innerHTML = cells.map(([k, v]) =>
      `<div class="stat-cell"><div class="sk">${k}</div><div class="sv">${v}</div></div>`
    ).join('');
    return;
  }
  achOverlayTitle.textContent = '成就';
  statsGrid.style.display = 'none';
  if (filterRow) filterRow.style.display = 'flex';
  achList.style.display = 'flex';
  const unlockedCount = ACH_DEFS.filter(d => achievements[d.id]?.unlocked).length;
  achSummary.textContent = `已解鎖 ${unlockedCount} / ${ACH_DEFS.length}`;
  const sorted = ACH_DEFS.slice().sort((a, b) => {
    const au = achievements[a.id]?.unlocked ? 0 : 1;
    const bu = achievements[b.id]?.unlocked ? 0 : 1;
    return au - bu;
  });
  // v3.0：依篩選狀態過濾（all / unlocked / locked）
  const filtered = sorted.filter(def => {
    const u = !!achievements[def.id]?.unlocked;
    if (achFilter === 'unlocked') return u;
    if (achFilter === 'locked') return !u;
    return true;
  });
  achList.innerHTML = filtered.map(def => {
    const a = achievements[def.id] || { unlocked: false, progress: 0 };
    const cls = a.unlocked ? 'unlocked' : 'locked';
    const rar = def.rarity || 'normal';
    let prog = '';
    if (!a.unlocked && def.target) {
      const cur = Math.min(a.progress || 0, def.target);
      const pct = Math.round(cur / def.target * 100);
      prog = `<div class="ach-prog"><div class="ach-prog-bar"><span style="width:${pct}%"></span></div><div class="ach-prog-txt">${cur}/${def.target}（${pct}%）</div></div>`;
    } else if (!a.unlocked) {
      prog = `<div class="ach-prog">未解鎖</div>`;
    }
    return `<div class="ach-item ${cls} rarity-${rar}">
      <div class="ach-box">${a.unlocked ? def.icon : '?'}</div>
      <div class="ach-info"><div class="n">${def.name}</div><div class="d">${def.desc}</div></div>
      ${prog}
    </div>`;
  }).join('');
}
function openAchPanel(tab) {
  renderAchPanel(tab || 'ach');
  achOverlay.style.display = 'flex';
  document.querySelectorAll('.ach-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === (tab || 'ach')));
}
function closeAchPanel() {
  achOverlay.style.display = 'none';
  // 若從暫停選單開啟成就，返回時恢復暫停面板，避免空白遮罩
  if (paused) {
    settingsPanel.style.display = 'none';
    pausePanel.style.display = 'block';
  }
}
document.querySelectorAll('.ach-tab').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.ach-tab').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    renderAchPanel(b.dataset.tab);
  });
});
// v3.0：成就列表篩選（全部/已解鎖/未解鎖）
document.querySelectorAll('.ach-filter').forEach(b => {
  b.addEventListener('click', () => {
    achFilter = b.dataset.filter;
    document.querySelectorAll('.ach-filter').forEach(x => x.classList.toggle('active', x === b));
    renderAchPanel('ach');
  });
});
document.getElementById('ach-back-btn').addEventListener('click', closeAchPanel);
document.getElementById('ach-btn').addEventListener('click', () => openAchPanel('ach'));
document.getElementById('ach-pause-btn').addEventListener('click', () => {
  pausePanel.style.display = 'none';
  openAchPanel('ach');
});

// ============================================================
//  天氣選擇按鈕
// ============================================================
const weatherBtns = document.querySelectorAll('.weather-btn');
weatherBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    settings.weather = btn.dataset.weather;
    saveSettings();
    weatherBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    initAudio();
    applyWeather();
  });
});
weatherBtns.forEach(b => b.classList.toggle('active', b.dataset.weather === settings.weather));

// ============================================================
//  設定面板：新增選項同步
// ============================================================
const setFontSize = document.getElementById('set-fontsize');
const setColorblind = document.getElementById('set-colorblind');
const setReduceMotion = document.getElementById('set-reducemotion');
const setHighContrast = document.getElementById('set-highcontrast');

setFontSize.addEventListener('change', () => {
  settings.fontSize = setFontSize.value;
  saveSettings();
  applyAccessibility();
});
setColorblind.addEventListener('change', () => {
  // v2.4：四選一字串 off / protan / deutan / tritan
  settings.colorblind = setColorblind.value || 'off';
  saveSettings();
  applyAccessibility(); // 即時生效（下次渲染循環套用配色）
});
setReduceMotion.addEventListener('change', () => {
  settings.reduceMotion = (setReduceMotion.value === 'on');
  saveSettings();
  applyAccessibility();
});
setHighContrast.addEventListener('change', () => {
  settings.highContrast = (setHighContrast.value === 'on');
  saveSettings();
  applyAccessibility();
});
// 提示訊息時長
document.getElementById('set-toastduration').addEventListener('change', (e) => {
  settings.toastDuration = parseInt(e.target.value, 10) || 1500;
  saveSettings();
});
// 螢幕特效開關（即時生效）
document.getElementById('set-screeneffects').addEventListener('change', (e) => {
  settings.screenEffects = (e.target.value === 'on');
  saveSettings();
  applyAccessibility();
});
applyAccessibility();

// FPS 顯示開關（即時生效）
const setFps = document.getElementById('set-fps');
setFps.addEventListener('change', () => {
  settings.showFps = (setFps.value === 'on');
  saveSettings();
  fpsEl.style.display = settings.showFps ? 'block' : 'none';
});
fpsEl.style.display = settings.showFps ? 'block' : 'none';

// 重置教學提示
document.getElementById('set-reset-tut').addEventListener('click', () => {
  try { localStorage.removeItem(TUTORIAL_KEY); } catch (e) {}
  // v3.0：一併清除分步教學 key，讓分步教學下次重新出現
  try { localStorage.removeItem(STEP_TUTORIAL_KEY); } catch (e) {}
  showToast('教學提示已重置，下次進入遊戲將顯示');
});

// ============================================================
//  開始畫面動態背景（輕量粒子 + 迷宮剪影 + 光掃）
// ============================================================
const startBgCanvas = document.getElementById('start-bg-canvas');
const startBgCtx = startBgCanvas.getContext('2d');
let startBgParticles = [];
let startBgRaf = null;
let startBgT = 0;
function resizeStartBg() {
  startBgCanvas.width = startScreen.clientWidth;
  startBgCanvas.height = startScreen.clientHeight;
}
function initStartBgParticles() {
  startBgParticles = [];
  const n = Math.min(60, Math.floor(startBgCanvas.width / 20));
  for (let i = 0; i < n; i++) {
    startBgParticles.push({
      x: Math.random() * startBgCanvas.width,
      y: Math.random() * startBgCanvas.height,
      r: 1 + Math.random() * 2.2,
      s: 0.15 + Math.random() * 0.4,
      o: 0.2 + Math.random() * 0.5,
    });
  }
}
function drawStartBgFrame() {
  const w = startBgCanvas.width, h = startBgCanvas.height;
  startBgT += 0.016;
  // 深藍底
  startBgCtx.fillStyle = 'rgba(5,5,18,0.35)';
  startBgCtx.fillRect(0, 0, w, h);
  // 底部迷宮牆面剪影（平移）
  startBgCtx.fillStyle = 'rgba(30,60,120,0.35)';
  const bw = 46, bh = 60;
  const off = (startBgT * 18) % (bw * 2);
  for (let x = -bw * 2; x < w + bw; x += bw) {
    for (let y = h - bh; y < h; y += bh) {
      const parity = ((Math.floor((x + off) / bw) + Math.floor(y / bh)) % 2);
      if (parity === 0) startBgCtx.fillRect(x + off, y, bw - 4, bh - 4);
    }
  }
  // 光線掃描（一道斜向柔光）
  const sweepX = ((startBgT * 120) % (w + 300)) - 150;
  const grad = startBgCtx.createLinearGradient(sweepX - 80, 0, sweepX + 80, h);
  grad.addColorStop(0, 'rgba(68,170,255,0)');
  grad.addColorStop(0.5, 'rgba(68,170,255,0.10)');
  grad.addColorStop(1, 'rgba(68,170,255,0)');
  startBgCtx.fillStyle = grad;
  startBgCtx.fillRect(0, 0, w, h);
  // 飄浮粒子
  for (const p of startBgParticles) {
    p.y -= p.s;
    p.x += Math.sin(startBgT + p.r) * 0.2;
    if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w; }
    startBgCtx.beginPath();
    startBgCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    startBgCtx.fillStyle = `rgba(120,200,255,${p.o})`;
    startBgCtx.fill();
  }
  if (startBgRaf !== null) startBgRaf = requestAnimationFrame(drawStartBgFrame);
}
function startStartBg() {
  resizeStartBg();
  initStartBgParticles();
  if (settings.reduceMotion) { drawStartBgStatic(); return; }
  if (startBgRaf === null) startBgRaf = requestAnimationFrame(drawStartBgFrame);
}
function drawStartBgStatic() {
  startBgCtx.fillStyle = '#050512';
  startBgCtx.fillRect(0, 0, startBgCanvas.width, startBgCanvas.height);
}
function stopStartBg() {
  if (startBgRaf !== null) { cancelAnimationFrame(startBgRaf); startBgRaf = null; }
}
window.addEventListener('resize', () => { if (startScreen.style.display !== 'none' && startScreen.offsetParent !== null && startBgRaf === null) resizeStartBg(); });

// ============================================================
//  按鈕 Hover 音效（全域委派，節流）
// ============================================================
document.addEventListener('mouseover', (e) => {
  const btn = e.target.closest('button, .diff-btn, .size-btn, .weather-btn, .tool-btn, .brush-btn, .brush-shape-btn, .ach-tab');
  if (btn) { initAudio(); playHover(); }
});

// ============================================================
//  首次教學提示覆蓋層
// ============================================================
const TUTORIAL_KEY = 'raycast_tutorial_done';
const tutorialOverlay = document.getElementById('tutorial-overlay');
function buildTutorialRows() {
  const rows = document.getElementById('tut-rows');
  rows.innerHTML = isMobile
    ? '<div><span class="key">左側</span> 虛擬搖桿 移動</div>' +
      '<div><span class="key">右側滑動</span> 轉向</div>' +
      '<div><span class="key">擊</span> 攻擊 &nbsp; <span class="key">閃</span> 衝刺 &nbsp; <span class="key">彈</span> 能量彈</div>' +
      '<div><span class="key">速</span> 奔跑 &nbsp; <span class="key">地圖</span> 小地圖 &nbsp; <span class="key">暫停</span> 暫停</div>' +
      '<div><span class="key">自動</span> 自動尋路通關 &nbsp; <span class="key">神</span> 上帝視角</div>'
    : '<div><span class="key">W</span><span class="key">A</span><span class="key">S</span><span class="key">D</span> 移動 &nbsp; <span class="key">Shift</span> 奔跑</div>' +
      '<div><span class="key">滑鼠</span> 轉向 &nbsp; <span class="key">空白</span>/<span class="key">左鍵</span> 攻擊</div>' +
      '<div><span class="key">Q</span> 或 雙擊<span class="key">Shift</span> 衝刺 &nbsp; <span class="key">E</span> 發射能量彈 &nbsp; <span class="key">C</span> 蹲下</div>' +
      '<div><span class="key">G</span> 上帝視角 &nbsp; <span class="key">ESC</span> 暫停 &nbsp; <span class="key">M</span> 小地圖 &nbsp; <span class="key">F</span> 手電筒 &nbsp; <span class="key">P</span> 自動遊玩</div>';
}
function maybeShowTutorial() {
  let done = false;
  try { done = localStorage.getItem(TUTORIAL_KEY) === '1'; } catch (e) {}
  if (done) return false;
  buildTutorialRows();
  tutorialOverlay.classList.add('show');
  return true;
}
document.getElementById('tut-start-btn').addEventListener('click', () => {
  try { localStorage.setItem(TUTORIAL_KEY, '1'); } catch (e) {}
  tutorialOverlay.classList.remove('show');
  if (!isMobile && gameStarted && !gameWon && !playerDead) safeRequestPointerLock();
});

// ============================================================
//  v2.4：分步任務引導教學（狀態機）
//  第一次進入遊戲時依序高亮提示：移動 → 攻擊 → 拾取寶石 → 開門；
//  每步等待玩家完成對應動作才推進；全部可略過（按鈕）。
//  localStorage 獨立旗標 raycast_step_tutorial_done，不與 raycast_tutorial_done 衝突。
//  橫幅 pointer-events:none，不阻擋遊戲操作。
// ============================================================
const STEP_TUTORIAL_KEY = 'raycast_step_tutorial_done';
const stepTutEl = document.getElementById('step-tutorial');
const stepTutText = document.getElementById('step-tut-text');
const stepTutSkipBtn = document.getElementById('step-tut-skip');
let stepTutState = -1;          // -1 未啟動；0~3 步驟索引
let stepTutMoveRef = null;       // 步驟 1 參考位置
let doorJustOpened = false;      // 步驟 4 由 checkDoors 設定
const STEP_TUT_STEPS = [
  '步驟 1/4：使用 W A S D 或左側搖桿移動（Shift 可奔跑）',
  '步驟 2/4：靠近敵人後按 空白鍵 或 滑鼠左鍵 攻擊',
  '步驟 3/4：走過青色寶石即可自動拾取',
  '步驟 4/4：撿到鑰匙後，走過藍色鎖門即可開門',
];
function stepTutFinish() {
  try { localStorage.setItem(STEP_TUTORIAL_KEY, '1'); } catch (e) {}
  stepTutState = -1;
  if (stepTutEl) stepTutEl.classList.remove('show');
}
function startStepTutorial() {
  let done = false;
  try { done = localStorage.getItem(STEP_TUTORIAL_KEY) === '1'; } catch (e) {}
  if (done) return;
  stepTutState = 0;
  stepTutMoveRef = { x: player.x, y: player.y };
  doorJustOpened = false;
  stepTutText.textContent = STEP_TUT_STEPS[0];
  stepTutEl.classList.add('show');
}
// 每幀輪詢推進（不掛到各動作函式，避免侵入既有邏輯）
function updateStepTutorial() {
  if (stepTutState < 0) return;
  if (paused || playerDead || gameWon) return;
  let advance = false;
  if (stepTutState === 0) {
    // 移動：離開起點 > 1.5 格
    if (Math.hypot(player.x - stepTutMoveRef.x, player.y - stepTutMoveRef.y) > 1.5) advance = true;
  } else if (stepTutState === 1) {
    // 攻擊：揮砍動畫出現
    if (attackAnim > 0) advance = true;
  } else if (stepTutState === 2) {
    // 拾取寶石；本局無寶石（自訂地圖等）直接跳過此步，避免永遠卡住
    if (gemsTotal === 0 || gemsCollected > 0) advance = true;
  } else if (stepTutState === 3) {
    // 開門；本局無鑰匙/鎖門（keyItems 為空）直接跳過此步
    if (keyItems.length === 0 || doorJustOpened) advance = true;
  }
  if (advance) {
    stepTutState++;
    if (stepTutState >= STEP_TUT_STEPS.length) {
      stepTutFinish();
    } else {
      stepTutText.textContent = STEP_TUT_STEPS[stepTutState];
    }
  }
}
stepTutSkipBtn.addEventListener('click', stepTutFinish);
