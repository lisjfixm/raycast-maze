
// ============================================================
//  v2.5：崩落地板（tile 8）狀態
//  crumbleTimers：已被玩家踏上、正在倒數的崩落格（key=y*W+x → 剩餘秒數）
//  crumbleWarnSet：倒數最後 0.3 秒的格（地板渲染疊紅色閃爍警示）
// ============================================================
const CRUMBLE_FUSE = 1.2;     // 踏上後碎裂總倒數（秒）
const CRUMBLE_WARN = 0.3;     // 碎裂前 0.3 秒開始紅色閃爍警示
let crumbleTimers = new Map();
let crumbleWarnSet = new Set();

// ============================================================
//  v2.5：血月事件狀態（獨立於天氣系統的事件層）
//  僅有怪模式、白天時段隨機觸發，持續 30 秒：全畫面紅色偏色、敵速×1.3、
//  敵人眼睛發光；期間暫停晝夜推進。下一輪可直接掛「血月倖存」成就。
// ============================================================
const BLOODMOON_DURATION = 30;      // 事件持續秒數
const BLOODMOON_ROLL_INTERVAL = 8; // 白天每 8 秒擲一次觸發機率
let bloodMoonActive = false;
let bloodMoonT = 0;                 // 剩餘持續秒數
let bloodMoonRollCd = 0;            // 距下次擲骰冷卻

// ============================================================
//  v3.0：新敵人 / 新事件 / 新模式狀態
// ============================================================
// 新敵人：echo 迴聲巫妖 / miner 地雷蟲（clone 為 echo 召唤的幻影）
let minerPlacedCount = 0;           // v3.0：本局全圖已埋地雷數（上限 MINER_SPIKE_LIMIT）
const MINER_SPIKE_LIMIT = 4;        // v3.0：每局全圖尖刺埋設上限
// 隕石雨事件
const METEOR_DURATION = 12;         // v3.0：事件持續秒數
const METEOR_ROLL_INTERVAL = 10;    // v3.0：白天每 10 秒擲一次
let meteorActive = false;           // v3.0：是否進行中
let meteorT = 0;                    // v3.0：剩餘秒數
let meteorRollCd = 0;               // v3.0：距下次擲骰
let meteorWarnEdgeT = 0;            // v3.0：開場前 1 秒紅框警示倒數
let meteorStrikes = [];             // v3.0：待落地落點 [{x,y,t}]，t 為落地倒數（0.8s 警告圈）
let meteorPlayerSurvived = false;   // v3.0：本局玩家是否完整存活過一場隕石雨
let meteorEverOn = false;           // v3.0：本局隕石雨是否觸發過
// 日蝕事件（純視覺）
const ECLIPSE_DURATION = 20;       // v3.0：事件持續秒數
const ECLIPSE_ROLL_INTERVAL = 12;  // v3.0：白天每 12 秒擲一次
let eclipseActive = false;          // v3.0：是否進行中
let eclipseT = 0;                  // v3.0：剩餘秒數
let eclipseRollCd = 0;             // v3.0：距下次擲骰
let eclipseEverOn = false;          // v3.0：本局是否經歷過日蝕（成就用）
// v5.0：豐收光環（goldRush）——白天每 30 秒擲骰 5%，觸發後 15 秒 XP×2
const GOLDRUSH_DURATION = 15;      // v5.0：事件持續秒數
const GOLDRUSH_ROLL_INTERVAL = 30; // v5.0：白天每 30 秒擲一次
let goldRushActive = false;        // v5.0：是否進行中
let goldRushT = 0;                  // v5.0：剩餘秒數
let goldRushRollCd = 0;             // v5.0：距下次擲骰
let runGoldRushLevels = 0;         // v5.0：本局 goldRush 期間升級次數（成就 gold_rush_2）
// v5.0：寶石獵殺模式——90 秒限時計分，每 12 秒補一批寶石
const GEMHUNTER_DURATION = 90;       // v5.0：限時秒數
const GEMHUNTER_REPLENISH = 12;     // v5.0：補寶石間隔秒數
let gemHunterT = 0;                 // v5.0：剩餘秒數
let gemHunterScore = 0;             // v5.0：本局分數
let gemHunterReplenishT = 0;        // v5.0：距下一批寶石
let gemHunterCombo = 0;             // v5.0：60 秒滑動視窗內連收數
let gemHunterComboWinT = 0;        // v5.0：連收視窗剩餘秒數
const HUNTER_BEST_KEY = 'raycast_hunter_best'; // v5.0：獨立最佳分 localStorage key
// 每日迷宮：獨立 PRNG（mulberry32），僅 dailyMode 生成期間暫時接管 Math.random
function mulberry32(a) {           /* v3.0 */
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function dailySeedValue() {        // v3.0：以當地日期為種子（YYYYMMDD）
  const d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// v3.3：每日迷宮連續打卡——localStorage 記錄上次完成日期＋連續天數
const DAILY_STREAK_KEY = 'raycast_daily_streak_v1';
function loadDailyStreak() {
  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_STREAK_KEY));
    if (raw && typeof raw === 'object') return { streak: raw.streak|0, lastDate: raw.lastDate||'' };
  } catch (e) {}
  return { streak: 0, lastDate: '' };
}
function saveDailyStreak(data) {
  try { localStorage.setItem(DAILY_STREAK_KEY, JSON.stringify(data)); } catch (e) {}
}
// 通關每日迷宮時呼叫：回傳更新後的連續天數（當日重複通關不重複累加）
function recordDailyStreakWin() {
  const today = String(dailySeedValue());
  const data = loadDailyStreak();
  if (data.lastDate === today) return data.streak; // 今日已打卡
  // 計算昨天 YYYYMMDD
  const d = new Date(); d.setDate(d.getDate() - 1);
  const yesterday = String(d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate());
  data.streak = (data.lastDate === yesterday) ? (data.streak|0) + 1 : 1;
  data.lastDate = today;
  saveDailyStreak(data);
  return data.streak;
}

// --- 腳步聲計時 ---
let stepTimer = 0;

// 清空按鍵狀態（避免 alert / 彈窗導致 keyup 未觸發而卡住）
function clearKeys() {
  for (const k in keys) keys[k] = false;
  touch.joyX = 0; touch.joyY = 0; touch.run = false;
}

// --- 自動遊玩狀態 ---
let autoPlay = false;
let aiDashReplan = false;    // v2.6：AI 衝刺結束後強制重算路徑（防止跳過路徑點後折返）
let wonByAuto = false;       // 本局是否以自動遊玩通關（成就判定用）
let autoPath = [];       // 路徑格子陣列 [{x,y}, ...]
let autoPathIndex = 0;   // 當前路徑索引
let autoTurnSpeed = 7.0;  // 自動轉向速度（更快轉彎）
let stealthEvadeCd = 0;   // v7.1：潛入閃避冷卻，避免長期壓過走位卡在角落
let autoMoveSpeed = 4.2;  // 自動移動速度（最高速）
// 卡住檢測
let stuckTimer = 0;       // 卡住計時（秒）
let stuckLastX = 0, stuckLastY = 0; // 上一幀位置
let autoStuckCount = 0;   // 連續卡住次數（≥2 時退回格中心路徑，避免再次卡牆）
// v2.8：卡住偵測重做為「淨位移累積窗口」——累積逐幀位移的淨向量，
// 牆角微震盪的單幀位移雖略高於舊閾值 0.02，但淨向量仍趨近 0，不再反覆歸零計時。
let stuckNetX = 0, stuckNetY = 0; // 窗口內累積的淨位移（格）
const autoAvoidGems = new Set();  // 連續卡住升級：黑名單格 key=y*MAP_W+x（不再作為寶石目標）

// --- 自動遊玩：多演算法 / 對比 / 幽靈 / 路徑光帶 ---
let pathfindAlgo = 'astar';      // astar | bfs | dfs | greedy
let compareMode = false;         // 對比模式：同時顯示 4 條路徑
let compareResults = null;       // {astar:{path,len,ms,visited}, bfs:..., ...}
let ghostMode = false;           // 幽靈玩家
let ghost = null;                // {x,y,dir,path,idx}
let pathGlowEnabled = true;      // 3D 路徑光帶開關
let lastReplannTime = 0;         // 即時重算節流（ms 時間戳）
let pendingReplann = false;      // 地形改變待重算旗標
// 自動遊玩戰鬥鎖死逃逸：連續戰鬥但玩家與敵人距離幾乎不變時強制退出戰鬥分支
let combatLockT = 0;             // 連續處於戰鬥分支的秒數
let combatLockX = 0, combatLockY = 0; // 進入戰鬥時的玩家錨點位置
let combatLockNearD = 0;         // 進入戰鬥時與最近敵人的距離
let shootCooldown = 0;           // 能量彈射速限制（秒）
let testMode = false;            // 編輯器測試模式（不影響已儲存地圖）
let customEntities = null;       // 編輯器放置的實體（進入遊戲時生效）
let teleporters = [];            // 執行期傳送點 [{ax,ay,bx,by}]
let pathMarkGrid = null;         // Uint8Array：1=即將走, 2=已走（地板光帶用）
let pathMarkWalked = new Set();  // 已走過的路徑格（逐漸變暗）

// 演算法路徑顏色（小地圖 / 對比）
const ALGO_COLORS = {
  astar:  'rgba(190,90,255,0.85)',
  bfs:    'rgba(80,255,140,0.85)',
  dfs:    'rgba(255,120,60,0.85)',
  greedy: 'rgba(255,220,80,0.85)',
};
const ALGO_COLORS_HEX = { astar: '#be5aff', bfs: '#50ff8c', dfs: '#ff783c', greedy: '#ffdc50' };

// --- 觸控輸入狀態 ---
const touch = {
  joystickId: null,
  joystickCX: 0, joystickCY: 0,
  joyX: 0, joyY: 0, // -1 ~ 1
  lookId: null,
  lookLastX: 0, lookLastY: 0,
  run: false,
};

const joystickBase = document.getElementById('joystick-base');
const joystickKnob = document.getElementById('joystick-knob');
const joystickZone = document.getElementById('joystick-zone');
const lookZone = document.getElementById('look-zone');
const btnRun = document.getElementById('btn-run');
const btnTorch = document.getElementById('btn-torch');
const btnMap = document.getElementById('btn-map');

// 初始化按鈕狀態
if (torchOn) btnTorch.classList.add('active');
if (showMinimap) btnMap.classList.add('active');

// --- 虛擬搖桿 ---
joystickZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (touch.joystickId !== null) return;
  const t = e.changedTouches[0];
  touch.joystickId = t.identifier;
  const rect = joystickZone.getBoundingClientRect();
  touch.joystickCX = t.clientX - rect.left;
  touch.joystickCY = t.clientY - rect.top;
  // 移動搖桿底座到觸控點
  joystickBase.style.left = touch.joystickCX + 'px';
  joystickBase.style.bottom = 'auto';
  joystickBase.style.top = touch.joystickCY + 'px';
  joystickBase.style.transform = 'translate(-50%, -50%)';
  joystickBase.classList.add('active');
  updateJoystick(t.clientX, t.clientY);
}, { passive: false });

joystickZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === touch.joystickId) {
      updateJoystick(t.clientX, t.clientY);
    }
  }
}, { passive: false });

function endJoystick(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === touch.joystickId) {
      touch.joystickId = null;
      touch.joyX = 0; touch.joyY = 0;
      joystickKnob.style.transform = 'translate(-50%, -50%)';
      joystickBase.classList.remove('active');
      // 重置位置
      joystickBase.style.left = '50%';
      joystickBase.style.top = 'auto';
      joystickBase.style.bottom = '40px';
      joystickBase.style.transform = 'translateX(-50%)';
    }
  }
}
joystickZone.addEventListener('touchend', endJoystick);
joystickZone.addEventListener('touchcancel', endJoystick);

function updateJoystick(clientX, clientY) {
  const rect = joystickZone.getBoundingClientRect();
  const dx = (clientX - rect.left) - touch.joystickCX;
  const dy = (clientY - rect.top) - touch.joystickCY;
  const maxR = 45;
  const dist = Math.sqrt(dx*dx + dy*dy);
  const clamped = Math.min(dist, maxR);
  const angle = Math.atan2(dy, dx);
  const kx = Math.cos(angle) * clamped;
  const ky = Math.sin(angle) * clamped;
  // 死區：手指微顫（< 6px）不產生移動輸入，避免角色原地蠕動
  const deadR = 6;
  if (Math.hypot(kx, ky) < deadR) {
    touch.joyX = 0; touch.joyY = 0;
    joystickKnob.style.transform = 'translate(-50%, -50%)';
    return;
  }
  joystickKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
  touch.joyX = kx / maxR;
  touch.joyY = ky / maxR;
}

// --- 右側觸控轉向 ---
lookZone.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (touch.lookId !== null) return;
  const t = e.changedTouches[0];
  touch.lookId = t.identifier;
  touch.lookLastX = t.clientX;
  touch.lookLastY = t.clientY;
}, { passive: false });

lookZone.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === touch.lookId) {
      const dx = t.clientX - touch.lookLastX;
      touch.lookLastX = t.clientX;
      touch.lookLastY = t.clientY;
      player.dir += dx * 0.005;
    }
  }
}, { passive: false });

function endLook(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === touch.lookId) {
      touch.lookId = null;
    }
  }
}
lookZone.addEventListener('touchend', endLook);
lookZone.addEventListener('touchcancel', endLook);

// --- 觸控按鈕 ---
function bindTouchBtn(btn, onStart, onEnd) {
  btn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    btn.classList.add('active');
    if (onStart) onStart();
  }, { passive: false });
  const end = (e) => {
    e.preventDefault();
    if (onEnd) onEnd();
    else btn.classList.remove('active');
  };
  btn.addEventListener('touchend', end);
  btn.addEventListener('touchcancel', end);
}

// 奔跑 (按住)；雙擊觸發衝刺
let lastRunTap = 0;
bindTouchBtn(btnRun, () => {
  const now = performance.now();
  if (now - lastRunTap < 300) { tryDash(); lastRunTap = 0; touch.run = false; return; }
  lastRunTap = now;
  touch.run = true;
}, () => { touch.run = false; btnRun.classList.remove('active'); });

// 手電筒 (切換)
btnTorch.addEventListener('touchstart', (e) => {
  e.preventDefault();
  torchOn = !torchOn;
  if (torchOn) runTorchUsed = true;
  btnTorch.classList.toggle('active', torchOn);
}, { passive: false });
