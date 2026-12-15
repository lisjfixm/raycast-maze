// ============================================================
//  光影迷宮 - Pseudo-3D Raycasting Engine (桌面 + 移動端)
// ============================================================

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const miniCanvas = document.getElementById('minimap');
const miniCtx = miniCanvas.getContext('2d');
const fpsEl = document.getElementById('fps');
const startScreen = document.getElementById('start-screen');
const startBtn = document.getElementById('start-btn');
const startControls = document.getElementById('start-controls');
// v2.4：每幀都會存取的 DOM 參照提早快取（避免每幀 getElementById）
const dmgVigEl = document.getElementById('damage-vignette');
const attackSwingEl = document.getElementById('attack-swing');
// v3.3：每幀存取的 DOM 參照提早快取（終點箭頭/距離、後處理疊層、Boss HUD、增益 HUD）
const exitArrowEl = document.getElementById('exit-arrow');
const exitDistEl = document.getElementById('exit-dist');
const postfxOverlayEl = document.getElementById('postfx-overlay');
const bossHudEl = document.getElementById('boss-hud');
const bossBarInnerEl = document.getElementById('boss-bar-inner');
const buffsHudEl = document.getElementById('buffs-hud');
// v6.0：版本字串常數——開始畫面版本標籤統一引用此處，避免改版漏改
const GAME_VERSION = 'v7.3.2';
// v3.3：傷害方向指示 overlay（JS 建立，紅色弧形暗角依受擊方向轉向）
const damageDirEl = document.createElement('div');
damageDirEl.id = 'damage-dir';
damageDirEl.style.opacity = '0';
document.body.appendChild(damageDirEl);
// v3.3：傷害方向狀態 _dmgDirT=剩餘秒數，_dmgDirAngle=overlay 旋轉角（rad）
let _dmgDirT = 0;
let _dmgDirAngle = 0;
function triggerDamageDirection() {
  if (!settings.screenEffects) return;
  // 找最近的活體敵人或投射物作為方向來源（自包含，免改呼叫點）
  let bestD = Infinity, ang = 0, found = false;
  for (const e of enemies) {
    if (!e || e.state === 'dead') continue;
    const dx = e.x - player.x, dy = e.y - player.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; ang = Math.atan2(dy, dx); found = true; }
  }
  for (const pr of projectiles) {
    if (!pr || !pr.active) continue;
    const dx = pr.x - player.x, dy = pr.y - player.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) { bestD = d; ang = Math.atan2(dy, dx); found = true; }
  }
  if (!found) {
    // v4.0 F2：無攻擊源的環境傷害（尖刺/冰面/崩落）——不顯示方向箭頭，
    // 僅觸發簡短中央暗紅脈衝（重用 damageFlash 既有機制；damagePlayer 已先設 0.4，此處保底）
    damageFlash = Math.max(damageFlash, 0.35);
    return;
  }
  let rel = ang - player.dir;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  // 預設暗角在「上方」，旋轉 -rel 把它對準受擊螢幕邊緣
  _dmgDirAngle = -rel;
  _dmgDirT = 0.25;
}
function updateDamageDir(dt) {
  if (!damageDirEl) return;
  if (_dmgDirT > 0) {
    _dmgDirT -= dt;
    damageDirEl.style.opacity = Math.max(0, Math.min(1, _dmgDirT / 0.25)).toFixed(3);
    damageDirEl.style.transform = `rotate(${_dmgDirAngle}rad)`;
  } else if (damageDirEl.style.opacity !== '0') {
    damageDirEl.style.opacity = '0';
  }
}

// --- 偵測移動端 ---
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)
  || ('ontouchstart' in window && navigator.maxTouchPoints > 0 && window.innerWidth < 900);
if (isMobile) document.body.classList.add('is-mobile');

// --- 全域常數設定 ---
const CONFIG = {
  baseMouseSens: 0.0035,   // 滑鼠基礎係數（再乘以靈敏度倍率）
  defaultFovDeg: 60,        // 預設 FOV（度）
  moveSpeed: 3.0,
  rotSpeed: 2.5,
  radius: 0.2,
  fogDistance: 12,
};

// --- 使用者設定（localStorage 持久化） ---
const SETTINGS_KEY = 'raycast_settings';
const BEST_KEY = 'raycast_best_time';
const settings = {
  mouseSensitivity: 1.0,   // 0.5 ~ 3.0
  fovDeg: CONFIG.defaultFovDeg,
  renderQuality: isMobile ? 'medium' : 'high', // low/medium/high
  soundOn: true,           // 音效開關
  difficulty: 'normal',    // easy / normal / hard / nightmare
  enemyDensity: 'normal',  // none / few / normal / many
  monsterMode: 'on',       // on / none：有怪模式 / 無怪模式
  bossMode: 'off',         // on / off：是否出現 Boss（僅有怪模式生效）
  weather: 'clear',         // clear / rain / fog / storm / snow / sand / aurora（v2.5 補上極光）
  fontSize: 'medium',       // small / medium / large
  colorblind: false,
  reduceMotion: false,
  highContrast: false,
  showFps: true,            // FPS 顯示開關
  dayNightCycle: true,       // 日夜循環開關
  autoQuality: false,        // 自動品質（依 FPS 調整解析度）
  showResState: false,       // 顯示目前解析度狀態
  learningMode: false,       // 學習模式（記錄玩家路徑對比最優）
  activeSaveSlot: 1,         // 目前使用的存檔槽 1/2/3
  particleDensity: 'high',   // 粒子密度 low/medium/high
  toastDuration: 1500,       // Toast 提示顯示時長（ms）
  screenEffects: true,       // 螢幕特效（傷害暗角 / 鏡頭震動）開關
  // v2.4 新增
  musicVol: 1.0,             // 音樂分軌音量 0~1
  sfxVol: 1.0,               // 音效分軌音量 0~1
  envVol: 1.0,               // 環境音（雨聲等）分軌音量 0~1
  mazeLoopRate: 0.03,       // 迷宮環路率 0 / 0.03 / 0.08
  mazeBranching: 'corridor', // 迷宮走廊密度 'corridor' 單通道 / 'branch' 多分支
  mazeSymmetry: false,       // 迷宮是否鏡射對稱
  bloodMoon: true,           // v2.5：血月隨機事件開關（預設開）
  // v3.0：新內容開關（事件／模式，皆可在設定面板/開始畫面切換）
  meteorEvent: true,         // v3.0：隕石雨事件開關（預設開）
  eclipseEvent: true,        // v3.0：日蝕事件開關（預設開）
  goblinEvent: true,          // v4.0：寶箱哥布林事件開關（預設開）
  goldRushEvent: true,      // v5.0：豐收光環事件開關（預設開，低機率）
  gemHunter: false,         // v5.0：寶石獵殺限時計分模式（預設關）
  timeAttack: false,        // v3.0：計時挑戰模式（預設關）
  hardcore: false,           // v3.0：一命模式（死亡即結算回主選單）
  dailyMode: false,          // v3.0：每日迷宮（當日固定種子迷宮）
  endlessMode: false,        // v4.0：無盡波次模式（預設關）
  towerDefense: false,      // v6.0：塔防模式（預設關）
  escapeRoom: false,        // v6.0：密室逃脫模式（預設關）
  stealthMode: false,       // v6.0：潛入模式（預設關）
  huntMode: false,          // v6.0：獵殺模式（預設關）
};
function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) Object.assign(settings, JSON.parse(raw));
  } catch (e) {}
  if (!settings.particleDensity) settings.particleDensity = 'high';
  // v2.4 向後相容：舊存檔 colorblind 為布林 true/false → 映射為新模式
  if (typeof settings.colorblind === 'boolean') {
    settings.colorblind = settings.colorblind ? 'protan' : 'off';
  }
  if (!settings.colorblind) settings.colorblind = 'off';
  // v2.4 新欄位預設值（確保舊存檔缺欄位時有合理預設）
  if (typeof settings.musicVol !== 'number') settings.musicVol = 1.0;
  if (typeof settings.sfxVol !== 'number') settings.sfxVol = 1.0;
  if (typeof settings.envVol !== 'number') settings.envVol = 1.0;
  if (settings.mazeLoopRate !== 0.0 && settings.mazeLoopRate !== 0.03 && settings.mazeLoopRate !== 0.08) {
    settings.mazeLoopRate = 0.03;
  }
  if (settings.mazeBranching !== 'corridor' && settings.mazeBranching !== 'branch') {
    settings.mazeBranching = 'corridor';
  }
  if (typeof settings.mazeSymmetry !== 'boolean') settings.mazeSymmetry = false;
  // v2.5 新欄位預設值（確保舊存檔缺欄位時有合理預設）
  if (typeof settings.bloodMoon !== 'boolean') settings.bloodMoon = true;

  // B-08：型別/範圍白名單驗證（防壞值污染 UI 與數學運算；向後相容缺 key 補預設）
  const enumFix = (key, allowed, dflt) => {
    if (!allowed.includes(settings[key])) settings[key] = dflt;
  };
  const numFix = (key, lo, hi, dflt) => {
    const v = settings[key];
    if (typeof v !== 'number' || !isFinite(v)) settings[key] = dflt;
    else settings[key] = Math.max(lo, Math.min(hi, v));
  };
  const boolFix = (key, dflt) => {
    if (settings[key] !== true && settings[key] !== false) settings[key] = dflt;
  };
  enumFix('difficulty', ['easy','normal','hard','nightmare'], 'normal');
  enumFix('enemyDensity', ['none','few','normal','many'], 'normal');
  enumFix('monsterMode', ['on','none'], 'on');
  enumFix('bossMode', ['on','off'], 'off');
  enumFix('weather', ['clear','rain','fog','storm','snow','sand','aurora'], 'clear');
  enumFix('fontSize', ['small','medium','large'], 'medium');
  enumFix('renderQuality', ['low','medium','high'], isMobile ? 'medium' : 'high');
  enumFix('colorblind', ['off','protan','deutan','tritan'], 'off');
  enumFix('particleDensity', ['low','medium','high'], 'high');
  numFix('mouseSensitivity', 0.5, 3.0, 1.0);
  numFix('fovDeg', 30, 120, 60);
  numFix('activeSaveSlot', 1, 3, 1);
  numFix('toastDuration', 300, 5000, 1500);
  boolFix('soundOn', true);
  boolFix('reduceMotion', false);
  boolFix('highContrast', false);
  boolFix('showFps', true);
  boolFix('dayNightCycle', true);
  boolFix('autoQuality', false);
  boolFix('showResState', false);
  boolFix('learningMode', false);
  boolFix('mazeSymmetry', false);
  boolFix('bloodMoon', true);
  boolFix('screenEffects', true);
  // v3.0：新事件/模式開關型別驗證（防壞值）
  boolFix('meteorEvent', true);
  boolFix('eclipseEvent', true);
  boolFix('goblinEvent', true); // v4.0
  boolFix('goldRushEvent', true); // v5.0
  boolFix('gemHunter', false);    // v5.0
  boolFix('timeAttack', false);
  boolFix('hardcore', false);
  boolFix('dailyMode', false);
  boolFix('endlessMode', false); // v4.0
  boolFix('towerDefense', false); // v6.0
  boolFix('escapeRoom', false);   // v6.0
  boolFix('stealthMode', false);  // v6.0
  boolFix('huntMode', false);     // v6.0
}
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
}
loadSettings();

// v2.4：色盲模式調色盤（off / protan 紅弱 / deutan 綠弱 / tritan 藍弱）
// 回傳 [r,g,b]；敵我色盤分別映射，確保紅綠/藍色弱者仍能區分敵人類型與寶石
function getEnemyRGB(type) {
  const mode = settings.colorblind || 'off';
  // 預設（off）色盤
  let pal = {
    chaser:   [255, 60, 60],
    patrol:   [180, 255, 80],
    shooter:  [180, 80, 255],
    tank:     [90, 90, 100],
    swarm:    [255, 150, 40],
    splitter: [80, 230, 110],
    sentinel: [255, 220, 90],
    healer:   [90, 255, 190],
    echo:     [190, 120, 255],  /* v3.0 */
    miner:    [160, 120, 60],   /* v3.0 */
    lancer:   [200, 200, 90],   /* v4.0 盾槍兵：金黃 */
    wraith:   [110, 105, 190],  /* v5.0 相位幽靈：去飽和靛藍（與 echo 紫/shooter 紫區分） */
  };
  if (mode === 'protan') {
    // 紅色弱視：紅色難辨 → chaser 改紫、patrol 改金黃、shooter 改粉紅
    pal = {
      chaser:   [200, 80, 255],
      patrol:   [255, 200, 60],
      shooter:  [255, 90, 140],
      tank:     [90, 90, 100],
      swarm:    [255, 150, 40],
      splitter: [120, 220, 120],
      sentinel: [255, 220, 90],
      healer:   [90, 255, 190],
      echo:     [255, 110, 200],  /* v3.0 */
      miner:    [160, 120, 60],   /* v3.0 */
      lancer:   [255, 170, 90],   /* v4.0 盾槍兵：橘（與 patrol 金黃區分） */
      wraith:   [90, 130, 230],   /* v5.0 相位幽靈：藍（與 echo 粉/shooter 粉紅區分） */
    };
  } else if (mode === 'deutan') {
    // 綠色弱視：綠色難辨 → patrol 改黃、shooter 改藍、chaser 改紅粉
    pal = {
      chaser:   [255, 60, 120],
      patrol:   [255, 210, 60],
      shooter:  [90, 110, 255],
      tank:     [90, 90, 100],
      swarm:    [255, 150, 40],
      splitter: [140, 220, 140],
      sentinel: [255, 220, 90],
      healer:   [90, 255, 220],
      echo:     [120, 130, 255],  /* v3.0 */
      miner:    [180, 130, 60],   /* v3.0 */
      lancer:   [255, 150, 100],  /* v4.0 盾槍兵：暖橘（與 patrol 黃區分） */
      wraith:   [150, 90, 200],   /* v5.0 相位幽靈：暗紫（與 echo 亮藍紫區分） */
    };
  } else if (mode === 'tritan') {
    // 藍色弱視：藍色難辨 → shooter 改橘、patrol 改青綠
    pal = {
      chaser:   [255, 70, 70],
      patrol:   [90, 210, 130],
      shooter:  [255, 180, 60],
      tank:     [90, 90, 100],
      swarm:    [255, 150, 40],
      splitter: [80, 230, 110],
      sentinel: [255, 230, 120],
      healer:   [120, 255, 160],
      echo:     [200, 130, 255],  /* v3.0 */
      miner:    [170, 120, 60],   /* v3.0 */
      lancer:   [220, 190, 80],   /* v4.0 盾槍兵：琥珀（與 patrol 青綠區分） */
      wraith:   [110, 110, 190],  /* v5.0 相位幽靈：深靛（與 echo 淺紫區分） */
    };
  }
  return pal[type] || pal.patrol;
}
// v2.4：寶石顏色（色盲模式統一用高飽和黃色，與青藍原樣區分）
function getGemRGB() {
  const mode = settings.colorblind || 'off';
  if (mode === 'off') return [100, 255, 255];
  return [255, 220, 50];
}

// --- v7.3：預渲染精靈快取（離屏烤圖一次，運行時只取樣貼圖；不引入 WebGL／外部模型／CDN） ---
// 每張 atlas 存 grayscale 明暗 + 形狀 alpha，另拆 eye／edge／glyph 遮罩；配色在運行時依現有
// getEnemyRGB／道具色盤疊上，因此色盲模式映射仍生效。快取惰性建立，每型別只烤一次。
const spriteAtlasCache = Object.create(null);

function enemyAtlasParams(type) {
  switch (type) {
    case 'tank':     return { headW: 0.32, bodyW: 0.80, bottomW: 0.78, shape: 'human' };
    case 'swarm':    return { headW: 0.30, bodyW: 0.42, bottomW: 0.36, shape: 'spike' };
    case 'bomber':   return { headW: 0.50, bodyW: 0.62, bottomW: 0.60, shape: 'circle' };
    case 'sentinel': return { headW: 0.28, bodyW: 0.70, bottomW: 0.70, shape: 'turret' };
    case 'healer':   return { headW: 0.36, bodyW: 0.50, bottomW: 0.72, shape: 'robe' };
    case 'echo':     return { headW: 0.40, bodyW: 0.48, bottomW: 0.35, shape: 'hood' };
    case 'miner':    return { headW: 0.30, bodyW: 0.62, bottomW: 0.55, shape: 'oval' };
    case 'wraith':   return { headW: 0.40, bodyW: 0.45, bottomW: 0.15, shape: 'wisp' };
    case 'boss':     return { headW: 0.45, bodyW: 0.85, bottomW: 0.80, shape: 'crown' };
    case 'chaser':   return { headW: 0.40, bodyW: 0.60, bottomW: 0.55, shape: 'human' };
    case 'shooter':  return { headW: 0.38, bodyW: 0.50, bottomW: 0.45, shape: 'human' };
    case 'lurker':   return { headW: 0.40, bodyW: 0.50, bottomW: 0.42, shape: 'hunched' };
    default:         return { headW: 0.42, bodyW: 0.55, bottomW: 0.50, shape: 'human' };
  }
}

function enemyAtlasFill(p, relX, dyR) {
  const isHead = dyR < -0.3;
  const halfW = isHead ? p.headW : p.bodyW + (p.bottomW - p.bodyW) * Math.min(1, Math.max(0, (dyR + 0.3) / 1.3));
  let filled = Math.abs(relX) <= halfW;
  if (p.shape === 'circle' && relX * relX + dyR * dyR > 0.64) filled = false;
  else if (p.shape === 'oval' && (relX / 0.62) * (relX / 0.62) + (dyR / 0.6) * (dyR / 0.6) > 1) filled = false;
  else if (p.shape === 'spike' && Math.abs(relX) > 0.36 && !(Math.abs(relX) <= 0.52 && dyR > -0.15 && dyR < 0.25)) filled = false;
  else if (p.shape === 'hood' && dyR < -0.75 && Math.abs(relX) > 0.2) filled = false;
  else if (p.shape === 'crown' && dyR < -0.72 && !(Math.abs(relX) < 0.15 || Math.abs(Math.abs(relX) - 0.3) < 0.12)) filled = false;
  return filled;
}

function getEnemyAtlas(type) {
  const key = 'e:' + type;
  if (spriteAtlasCache[key]) return spriteAtlasCache[key];
  const W = 48, H = 64;
  const data = new Uint8ClampedArray(W * H * 4);
  const eye = new Uint8Array(W * H);
  const edge = new Uint8Array(W * H);
  const p = enemyAtlasParams(type);
  for (let ay = 0; ay < H; ay++) {
    const dyR = ay / (H - 1) * 2 - 1;
    const isHead = dyR < -0.3;
    const halfW = isHead ? p.headW : p.bodyW + (p.bottomW - p.bodyW) * Math.min(1, Math.max(0, (dyR + 0.3) / 1.3));
    for (let ax = 0; ax < W; ax++) {
      const relX = ax / (W - 1) * 2 - 1;
      if (!enemyAtlasFill(p, relX, dyR)) continue;
      const axAbs = Math.abs(relX);
      // 體積明暗：頭部高光 → 軀幹中調 → 下擺壓暗；左側 rim light，右側稍暗
      let shade = isHead ? 1.10 : 0.84;
      shade *= 1 - 0.22 * Math.max(0, dyR);
      if (relX < -0.25) shade += 0.10;
      if (relX > 0.30) shade -= 0.06;
      const isEdge = axAbs > halfW - 0.10 || dyR > 0.85;
      if (isEdge) shade *= 0.40;
      const isEye = isHead && ((relX < -0.12 && relX > -0.32) || (relX > 0.12 && relX < 0.32)) && Math.abs(dyR + 0.55) < 0.12;
      const i = ay * W + ax, idx = i * 4;
      const v = Math.max(0, Math.min(255, Math.round(shade * 255)));
      data[idx] = data[idx + 1] = data[idx + 2] = v;
      data[idx + 3] = 255;
      if (isEye) eye[i] = 1; else if (isEdge) edge[i] = 1;
    }
  }
  const at = { w: W, h: H, data, eye, edge };
  spriteAtlasCache[key] = at;
  return at;
}

// 道具圖案判定（烤圖與運行時後備共用）
function itemGlyphFlag(type, relX, dyR, ar, ad) {
  if (type === 'health') return (ar < 0.18 && ad < 0.55) || (ad < 0.18 && ar < 0.55);
  if (type === 'speed') return (ar < 0.14 && ad < 0.2) || (relX > 0 && ad < 0.42 - relX * 0.35);
  if (type === 'shield') return ar < 0.45 && dyR < 0.45 && (ar > 0.3 || ad > 0.3 || (dyR > 0.2 && ar > 0.15));
  if (type === 'star') return ar + ad < 0.28 || (ad > 0.26 && ar < 0.1) || (ad < -0.26 && ar < 0.1) || (ar > 0.26 && ad < 0.1);
  if (type === 'crystal') return ar * 0.8 + ad < 0.5 && ar < 0.3;
  if (type === 'xpgem') { const rr = relX * relX + dyR * dyR; return (rr > 0.09 && rr < 0.18) || rr < 0.04; }
  if (type === 'maxup') return (ar < 0.16 && dyR > -0.45 && dyR < 0.3) || (dyR < -0.05 && ad < 0.45 - ar * 0.7);
  if (type === 'reveal' || type === 'clair') { const ex = ar / 0.5, ey = ad / 0.28, ee = ex * ex + ey * ey; return (ee > 0.5 && ee <= 1) || relX * relX + dyR * dyR < 0.08; }
  if (type === 'grenade' || type === 'frost_grenade') { const rr = relX * relX + dyR * dyR; return (rr > 0.14 && rr < 0.25) || (ar < 0.1 && ad > 0.42) || (type === 'frost_grenade' && (ar < 0.07 || ad < 0.07)); }
  if (type === 'cannon') { const rr = relX * relX + dyR * dyR; return relX < -0.1 && dyR < -0.1 && rr < 0.12; }
  if (type === 'scroll') return ar < 0.42 && ad < 0.3 && (ad > 0.18 || ad < 0.18 || ar < 0.06);
  if (type === 'charm') return ar + ad < 0.45 && ar + ad < 0.22;
  if (type === 'recall_scroll') { const rr = relX * relX + dyR * dyR; return ar < 0.42 && ad < 0.3 && ((rr > 0.05 && rr < 0.14) || (relX > 0.15 && ad < 0.12)); }
  if (type === 'smoke_bomb') return (ar < 0.09 && ad > 0.38) || (ad > 0.28 && ar < 0.25);
  if (type === 'warhorn') return (relX > 0.25 && ad < 0.3) || (relX < -0.3 && ad < 0.1);
  return false;
}

function getItemAtlas(type) {
  const key = 'i:' + type;
  if (spriteAtlasCache[key]) return spriteAtlasCache[key];
  const W = 32, H = 32;
  const data = new Uint8ClampedArray(W * H * 4);
  const glyph = new Uint8Array(W * H);
  for (let ay = 0; ay < H; ay++) {
    const dyR = ay / (H - 1) * 2 - 1;
    const ad = Math.abs(dyR);
    for (let ax = 0; ax < W; ax++) {
      const relX = ax / (W - 1) * 2 - 1;
      const ar = Math.abs(relX);
      const rr = relX * relX + dyR * dyR;
      const blob = rr < 0.64;
      const glow = Math.max(0, (1 - ar) * (1 - ad * 0.5));
      if (!blob && glow < 0.05) continue;
      const g = itemGlyphFlag(type, relX, dyR, ar, ad);
      let shade = blob ? 0.95 : 0.55;
      shade *= 1 - 0.18 * Math.max(0, dyR);
      let alpha = blob ? 210 : Math.round(glow * 90);
      if (g) shade = 1.0;
      const i = ay * W + ax, idx = i * 4;
      data[idx] = data[idx + 1] = data[idx + 2] = Math.max(0, Math.min(255, Math.round(shade * 255)));
      data[idx + 3] = alpha;
      if (g) glyph[i] = 1;
    }
  }
  const at = { w: W, h: H, data, glyph };
  spriteAtlasCache[key] = at;
  return at;
}

// --- 粒子密度上限（須早於 applySettings 首次呼叫，故在此宣告） ---
let particleLimit = 200;

// 更新開始畫面控制提示
startControls.innerHTML = isMobile
  ? '從綠色起點出發，找到金色終點！<br>左側搖桿移動 &nbsp;|&nbsp; 右側滑動轉向<br>擊鍵攻擊 &nbsp;|&nbsp; AI自動遊玩 &nbsp;|&nbsp; 自訂地圖'
  : '從綠色起點出發，找到金色終點！<br>WASD 移動 &nbsp;|&nbsp; 滑鼠/方向鍵 轉向 &nbsp;|&nbsp; 空白鍵/左鍵 攻擊<br>Q 衝刺 &nbsp;|&nbsp; E 能量彈 &nbsp;|&nbsp; C 蹲下 &nbsp;|&nbsp; G 上帝視角<br>P 自動遊玩 &nbsp;|&nbsp; F 手電筒 &nbsp;|&nbsp; M 小地圖 &nbsp;|&nbsp; Esc 暫停';

// --- 畫布尺寸 ---
const QUALITY_SCALE = { low: 0.3, medium: 0.4, high: 0.5 };
let RENDER_SCALE = isMobile ? 0.4 : (QUALITY_SCALE[settings.renderQuality] || 0.5);
let W, H, dispW, dispH;

// 重複使用的渲染緩衝區（避免每幀配置）
let zBuffer = null;
let frameImageData = null;
let frameNow = 0; // 每幀快取的 Date.now()

function ensureBuffers() {
  if (!zBuffer || zBuffer.length !== W) zBuffer = new Float32Array(W);
  if (!frameImageData || frameImageData.width !== W || frameImageData.height !== H) {
    frameImageData = ctx.createImageData(W, H);
  }
}

function resize() {
  dispW = window.innerWidth;
  dispH = window.innerHeight;
  W = Math.max(160, Math.floor(dispW * RENDER_SCALE));
  H = Math.max(120, Math.floor(dispH * RENDER_SCALE));
  canvas.width = W;
  canvas.height = H;
  canvas.style.width = dispW + 'px';
  canvas.style.height = dispH + 'px';
  // 同步武器視角畫布尺寸（避免視窗縮放/轉屏後武器拉伸）；
  // 用 getElementById 取得，避开 const weaponCanvas 在初始化時的 TDZ（resize 在 3025 行即被呼叫）
  const _weaponCanvas = document.getElementById('weapon-canvas');
  if (_weaponCanvas) { _weaponCanvas.width = dispW; _weaponCanvas.height = dispH; }
  ensureBuffers();
}

// 依粒子密度設定調整粒子上限
function applyParticleDensity() {
  const d = settings.particleDensity || 'high';
  particleLimit = (d === 'low') ? 100 : (d === 'medium') ? 150 : 200;
}

// 套用設定到遊戲狀態（在 player 定義後於下方統一呼叫）
function applySettings() {
  player.fov = settings.fovDeg * Math.PI / 180;
  // v3.0：移除 !isMobile 閘門，手機端渲染品質也可切換（低/中/高）
  RENDER_SCALE = QUALITY_SCALE[settings.renderQuality] || 0.5;
  resize();
  applyParticleDensity();
}

// 同步小地圖可見性（容器顯示/隱藏 + 按鈕狀態），並強制下次重繪
function updateMinimapVisibility() {
  const wrap = document.getElementById('minimap-wrap');
  if (wrap) wrap.style.display = showMinimap ? 'block' : 'none';
  if (typeof btnMap !== 'undefined') {
    btnMap.classList.toggle('active', showMinimap);
    // 噩夢難度：按鈕視覺禁用（灰色不可點）
    btnMap.classList.toggle('disabled', settings.difficulty === 'nightmare');
  }
  // 切換後立即重繪（不要沿用上一張地圖的殘影）
  miniLastDynamic = 0;
  miniCacheVersion = -1;
}

// 套用難度到遊戲狀態
// v2.4：resetMinimap=false 時只調整 fog/torch，不覆蓋玩家按 M 手動切換的小地圖狀態
function applyDifficulty(resetMinimap = true) {
  const d = settings.difficulty;
  if (d === 'easy') {
    torchIntensity = 0.8;
    CONFIG.fogDistance = 12;
    if (resetMinimap) showMinimap = true;
  } else if (d === 'hard') {
    torchIntensity = 0.4;
    CONFIG.fogDistance = 8;
    if (resetMinimap) showMinimap = true;
  } else if (d === 'nightmare') {
    torchIntensity = 0.3;
    CONFIG.fogDistance = 6;
    if (resetMinimap) showMinimap = false;
  } else {
    torchIntensity = 0.6;
    CONFIG.fogDistance = 12;
    if (resetMinimap) showMinimap = true;
  }
  // 同步滑桿與按鈕狀態
  if (typeof torchSlider !== 'undefined') {
    torchSlider.value = Math.round(torchIntensity * 100);
    if (typeof mobileTorchSliderEl !== 'undefined') mobileTorchSliderEl.value = torchSlider.value;
  }
  // 天氣為霧時，難度不得覆蓋霧的視線限制
  if (settings.weather === 'fog') CONFIG.fogDistance = Math.min(CONFIG.fogDistance, 6);
  updateMinimapVisibility();
}

// 動態難度：依連敗/連勝調整敵人 HP 與數量乘數（夾在 0.7~1.3）
// v3.3：難度跨閾 toast 狀態——tier: -1=連敗變弱, 0=正常, 1=連勝變強
let _diffTierInit = false;
let _lastDiffTier = 0;
let _lastDiffHpMult = 1;      // v4.0 C7：上一次 hpMult，偵測跨 0.8/1.2 門檻
let _lastDiffSysToastT = 0;   // v4.0 C7：系統難度 toast 節流時間戳（60s）
let _suppressStreakToast = false; // v4.0 C7：系統 toast 已跳時，本 tick 壓掉連勝/連敗 toast
function computeDifficultyAdjust() {
  const adj = { hpMult: 1, countMult: 1 };
  const deathStreak = stats.deathStreak || 0;
  const winStreak = stats.winStreak || 0;
  let tier = 0;
  if (deathStreak >= 3) { adj.hpMult = 0.8; adj.countMult = 0.8; tier = -1; }
  else if (winStreak >= 3) { adj.hpMult = 1.2; adj.countMult = 1.1; tier = 1; }
  adj.hpMult = Math.min(1.3, Math.max(0.7, adj.hpMult));
  adj.countMult = Math.min(1.3, Math.max(0.7, adj.countMult));
  // v4.0 C7：跨 hpMult 0.8（變簡單）/1.2（變困難）門檻時，系統提示一次（60s 節流）
  if (_diffTierInit && typeof showToast === 'function') {
    const nowBand = adj.hpMult <= 0.8 ? -1 : (adj.hpMult >= 1.2 ? 1 : 0);
    const prevBand = _lastDiffHpMult <= 0.8 ? -1 : (_lastDiffHpMult >= 1.2 ? 1 : 0);
    if (nowBand !== prevBand) {
      const now = (typeof performance !== 'undefined') ? performance.now() : Date.now();
      // ===0 代表本局尚未跳過系統 toast，首次跨門檻一律放行；之後 60s 節流
      if (_lastDiffSysToastT === 0 || now - _lastDiffSysToastT >= 60000) {
        showToast('系統感應到你的實力，調整難度');
        _lastDiffSysToastT = now;
        _suppressStreakToast = true; // 已跳系統 toast，本 tick 壓掉連勝/連敗 toast，避免洗版
      }
    }
  }
  // v3.3：連勝/連敗跨閾時簡潔 toast（初次不跳；v4.0 C7 與系統 toast 錯開不洗版）
  if (_diffTierInit && tier !== _lastDiffTier && typeof showToast === 'function' && !_suppressStreakToast) {
    if (tier === 1) showToast('連勝中！敵人變強了');
    else if (tier === -1) showToast('連敗中…敵人變弱了');
  }
  _suppressStreakToast = false;
  _lastDiffHpMult = adj.hpMult;
  _lastDiffTier = tier;
  _diffTierInit = true;
  return adj;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 200));
resize();

// --- 迷宮地圖 ---
let MAP = [
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1],
  [1,0,1,1,1,0,1,1,1,1,0,1,0,1,0,1,1,1,1,0,1,1,0,1],
  [1,0,1,0,0,0,1,0,0,0,0,1,0,0,0,1,0,0,1,0,1,0,0,1],
  [1,0,1,0,1,1,1,0,1,1,1,1,1,1,1,1,0,1,1,0,1,0,1,1],
  [1,0,0,0,1,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,1],
  [1,1,1,0,1,0,1,1,1,1,0,1,1,1,1,1,1,0,1,0,1,1,0,1],
  [1,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1,0,0,0,1,0,0,1],
  [1,0,1,1,1,1,1,0,1,1,1,1,1,1,0,1,1,1,1,1,1,0,1,1],
  [1,0,1,0,0,0,0,0,1,0,0,0,0,1,0,0,0,0,0,0,0,0,0,1],
  [1,0,1,0,1,1,1,1,1,0,1,1,0,1,1,1,1,1,1,1,1,1,0,1],
  [1,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0,0,1,0,1],
  [1,1,1,0,1,0,1,1,1,1,1,0,1,1,1,1,1,1,1,0,1,1,0,1],
  [1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,1],
  [1,0,1,1,1,1,1,0,1,1,1,1,1,0,1,1,1,0,1,1,1,1,0,1],
  [1,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,0,1,0,1],
  [1,0,1,0,1,1,1,1,1,0,1,1,1,1,1,0,1,1,1,1,0,1,0,1],
  [1,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,0,1],
  [1,1,1,1,1,0,1,1,1,1,1,0,1,1,1,1,1,0,1,1,1,1,0,1],
  [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1],
  [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
];
let MAP_W = MAP[0].length;
let MAP_H = MAP.length;
let currentMapVersion = 0; // 地圖版本號：小地圖/快取失效用

// 預設地圖副本（用於重置）
const DEFAULT_MAP = MAP.map(row => [...row]);
const DEFAULT_START = { x: 2.5, y: 1.5 };
const DEFAULT_END = { x: 21.5, y: 19.5 };

// --- 起點與終點 (可動態修改) ---
let START = { x: 2.5, y: 1.5 };
let END = { x: 21.5, y: 19.5 };
let gameWon = false;

function mapAt(x, y) {
  // v5.0 F3：NaN/Infinity 邊界——視為牆，避免索引變成 NaN 拋 TypeError 或讀出 undefined
  if (!Number.isFinite(x) || !Number.isFinite(y)) return 1;
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return 1;
  return MAP[y][x];
}

// --- 方塊類型常數 ---
// 0=空地, 1=磚牆, 2=石牆(發光), 3=金屬板, 4=尖刺陷阱(可走但會受傷), 5=鎖門(需鑰匙), 6=鐵柵欄
// v2.5 新增：7=冰面(滑行低摩擦), 8=崩落地板(踏上後倒數碎裂成牆)
const TILE_EMPTY = 0, TILE_SPIKE = 4, TILE_DOOR = 5, TILE_BARS = 6;
const TILE_ICE = 7;       // 冰面：可行走，移動慣性大、摩擦極低
const TILE_CRUMBLE = 8;   // 崩落地板：可行走，踏上後倒數碎裂成牆
const TILE_MIRE = 9;      // v4.0：積水：可行走，踏入減速、無法衝刺
const TILE_BOOST = 10;    // v5.0：加速地板：可行走，腳下移動 ×1.55（僅玩家，敵人不受影響）
// 可行走（腳踏上去不會被牆擋住）
function isWalkable(v) { return v === 0 || v === TILE_SPIKE || v === TILE_ICE || v === TILE_CRUMBLE || v === TILE_MIRE || v === TILE_BOOST; }
// 會阻擋光線投射與移動（視為牆）
function isBlocking(v) { return v === 1 || v === 2 || v === 3 || v === TILE_DOOR || v === TILE_BARS; }
// v2.5：新地板機制預留掛鉤判定函數（下一輪可直接掛成就/計數）
function isIceTile(v) { return v === TILE_ICE; }
function isCrumbleTile(v) { return v === TILE_CRUMBLE; }
function isMireTile(v) { return v === TILE_MIRE; } // v4.0：積水判定
function isBoostTile(v) { return v === TILE_BOOST; } // v5.0：加速地板判定
function underBoostTile() { return isBoostTile(mapAt(Math.floor(player.x), Math.floor(player.y))); } // v5.0：玩家腳下加速判定

// --- 玩家 ---
const player = {
  x: START.x, y: START.y,
  dir: 0,
  fov: settings.fovDeg * Math.PI / 180,
  moveSpeed: CONFIG.moveSpeed,
  rotSpeed: CONFIG.rotSpeed,
  radius: CONFIG.radius,
  hp: 100,
  maxHp: 100,
};
applySettings(); // 套用渲染品質（桌面端 RENDER_SCALE）

// --- 狀態 ---
const keys = {};
let showMinimap = true;
let torchOn = true;
let torchIntensity = 0.6;
let mouseLocked = false;
let lockEngageT = 0;  // pointer lock 由 false→true 的時間戳（用於過濾啟動合成 mousemove 跳動）
let gameStarted = false;
let gameStartTime = 0;
let gameElapsed = 0;
// v5.1：AI 自動運行倍速（0.5 / 1.5 / 2 / 5 / 10 / 20），1 = 正常
let gameSpeedMult = 1;
const SPEED_OPTIONS = [0.5, 1, 1.5, 2, 5, 10, 20, 50, 100];
let paused = false;
let pauseStartTime = 0;
