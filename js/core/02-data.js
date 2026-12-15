// --- 隨機迷宮尺寸定義 ---
const MAZE_SIZES = {
  micro:      { cols: 7, rows: 7, label: '迷你' },
  tiny:       { cols: 11, rows: 11, label: '極小' },
  small:      { cols: 15, rows: 15, label: '小' },
  smallmid:   { cols: 17, rows: 17, label: '中小' },
  medium:     { cols: 21, rows: 21, label: '中' },
  midlarge:   { cols: 25, rows: 25, label: '中大' },
  large:      { cols: 29, rows: 29, label: '大' },
  largeplus:  { cols: 33, rows: 33, label: '頗大' },
  huge:       { cols: 37, rows: 37, label: '超大' },
  enormous:   { cols: 47, rows: 47, label: '極大' },
  gigantic:   { cols: 59, rows: 59, label: '巨型' },
  colossal:   { cols: 73, rows: 73, label: '浩瀚' },
  limitless:  { cols: 89, rows: 89, label: '無邊' },
  infinite:   { cols: 107, rows: 107, label: '無盡' },
  eternal:    { cols: 129, rows: 129, label: '永劫' },
};
let selectedMazeSize = 'medium';
let useRandomMaze = true; // 預設每次遊玩自動生成

// 生成隨機迷宮並直接應用到遊戲（遞迴回溯法）
function generateAndApplyRandomMap(sizeKey) {
  const sz = MAZE_SIZES[sizeKey] || MAZE_SIZES.medium;
  let cols = sz.cols, rows = sz.rows;
  if (cols % 2 === 0) cols++;
  if (rows % 2 === 0) rows++;

  // 自清：清掉上一張地圖（含自訂地圖殘留）的實體/道具/傳送點/彈幕，獨立呼叫也安全
  try {
    if (typeof enemies !== 'undefined') enemies.length = 0;
    if (typeof items !== 'undefined') items.length = 0;
    if (typeof teleporters !== 'undefined') teleporters.length = 0;
    if (typeof gems !== 'undefined') gems.length = 0;
    if (typeof projectiles !== 'undefined') clearProjectiles(); // v2.5：投射物池清空
  } catch (e) {}

  // 全部設為牆
  const map = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) row.push(1);
    map.push(row);
  }
  // 遞迴回溯 carving
  const stack = [[1, 1]];
  map[1][1] = 0;
  const dirs = [[0, -2], [0, 2], [-2, 0], [2, 0]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const neighbors = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && map[ny][nx] === 1) {
        neighbors.push([nx, ny, dx, dy]);
      }
    }
    if (neighbors.length) {
      const [nx, ny, dx, dy] = neighbors[Math.floor(Math.random() * neighbors.length)];
      map[cy + dy / 2][cx + dx / 2] = 0;
      map[ny][nx] = 0;
      stack.push([nx, ny]);
    } else {
      stack.pop();
    }
  }
  // 随機打通一些牆，增加環路（避免完美迷宮太單一）
  // v2.4：環路率由 settings.mazeLoopRate 決定（0 / 0.03 / 0.08，預設 0.03 等同舊行為）
  const LOOP_RATE = settings.mazeLoopRate !== undefined ? settings.mazeLoopRate : 0.03;
  let extraOpens = Math.floor((cols * rows) * LOOP_RATE);
  // v2.4：多分支模式 —— 在環路率基礎上額外打通一批內部牆，增加岔路
  if (settings.mazeBranching === 'branch') {
    extraOpens += Math.floor((cols * rows) * 0.05);
  }
  for (let i = 0; i < extraOpens; i++) {
    const ox = 1 + Math.floor(Math.random() * (cols - 2));
    const oy = 1 + Math.floor(Math.random() * (rows - 2));
    map[oy][ox] = 0;
  }

  // v2.4：鏡射對稱 —— 左右鏡像，右半 = 左半翻轉
  if (settings.mazeSymmetry) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < Math.floor(cols / 2); x++) {
        map[y][cols - 1 - x] = map[y][x];
      }
    }
  }

  // 起點左上角、終點右下角
  const start = { x: 1.5, y: 1.5 };
  const end = { x: cols - 2 + 0.5, y: rows - 2 + 0.5 };
  map[1][1] = 0;
  map[rows - 2][cols - 2] = 0;

  // 應用到遊戲
  MAP = map;
  MAP_W = cols;
  MAP_H = rows;
  currentMapVersion++;
  START = start;
  END = end;
  player.x = start.x;
  player.y = start.y;
  player.dir = 0;
}

// --- 寶石收集品 ---
let gems = [];            // {x, y, collected, phase}
let gemsCollected = 0;
let gemsTotal = 0;
let gemsGenerated = false;

// --- 戰鬥 / 生命值狀態 ---
let playerDead = false;
let invulnTimer = 0;       // 受傷後短暫無敵（陷阱）
let shieldActive = false;  // 舊護盾（吸收下一次傷害，保留相容）
let shieldImmuneT = 0;     // 護盾道具：啟動後 N 秒免疫傷害
let itemInv = { shield: 0, grenade: 0, cannon: 0, frostGrenade: 0, recall: 0, smoke: 0 }; // 道具欄庫存（有怪模式）/* v3.0 新增 frostGrenade/recall；v4.0 新增 smoke 煙霧彈 */
let cannonAiming = false;  // 炮彈瞄準模式
let cannonCd = 0;          // AI 炮彈冷卻
let cannonTargets = [];    // 炮彈落點 {x,y,t}（t 倒數，1 秒後爆炸）
// v2.4：原 `let explosions = []` 死變數全檔無讀寫，已移除
let attackCooldown = 0;    // 攻擊冷卻
let attackAnim = 0;        // 攻擊揮砍動畫時間
let damageFlash = 0;       // 傷害暗角剩餘時間
let toastTimer = 0;        // 提示訊息計時

// --- 每局成就追蹤 ---
let runKills = 0;           // 本局擊殺數
let runItemTypes = new Set(); // 本局拾取過的道具類型
let runUsedItems = new Set(); // v2.5：本局實際使用過的戰鬥道具（護盾/手雷/炮彈/卷軸）
let stepAccum = 0;           // 步數累積器
let runDamaged = false;      // 本局是否受過真實傷害（毫髮無傷成就判定）
let iceSlideDist = 0;        // v2.5：本局冰面滑行累計距離（ice_runner 成就用）
let bloodMoonEverOn = false; // v2.5：本局血月是否曾經觸發（blood_moon_survivor 成就用）
let crumbleEvacCount = 0;    // v2.5：本局崩落地板安全撤離次數（crumble_survivor 成就用）
let silenceT = 0;            // v2.5：全團沉默剩餘秒數（治療術士被殺後觸發，期間敵人不施放特殊技能）

// --- v4.0：新敵人/新道具/新成就跨區狀態 ---
let smokeT = 0;               // 煙霧彈剩餘秒數：>0 時敵人失去對玩家的主動視線（接觸傷害仍可）
let lancerBlockToastCd = 0;   // 盾槍兵「格擋」浮字 0.5s 節流（牽制用）
let runBackstabKills = 0;     // v4.0：本局從背面/側面擊殺盾槍兵數（lancer_backstab）
let runSmokeUsed = 0;          // v4.0：本局使用煙霧彈次數（smoke_master）
let runMireSteps = 0;         // v4.0：本局穿越積水格數（mire_walker；TILE_MIRE 由 C 代理定義）
let runBoostSteps = 0;      // v5.0：本局穿越加速地板步數（resetGameState 歸零）
let runGoblinKills = 0;       // v4.0：本局擊殺寶箱哥布林數（goblin_loot；isGoblin 由 C 代理標記）
let runCrouchT = 0;           // v4.0：本局累計蹲下秒數（crouch_win：>50% 通關）
let runDashUsed = false;      // v4.0：本局是否用過衝刺（no_dash_win：未用衝刺通關）
let v4bLastMireCell = '';     // v4.0：上一次站過的積水格 key（避免同格重複計數）

// --- v5.0：wraith / warhorn / 新成就跨區狀態 ---
let runWraithBlinkTouched = false; // v5.0：本局是否曾被 wraith 閃現貼身（wraith_no_blink 判定；C 區通關點讀取）
// runBoostSteps 由 C 代理在 3692 宣告並於移動處累加；此處僅保留本格去重 key
let v5LastBoostCell = '';          // v5.0：上一次站過的加速格 key（避免同格重複計數）

// --- 增益狀態 ---
const buffs = {
  speed: 0,      // 加速剩餘秒數
  invincible: 0, // 無敵星剩餘秒數
  charm: false,  // v2.5：護符——受致命傷時消耗並無敵 2 秒
  warhorn: 0,    // v5.0：戰爭號角剩餘秒數——期間近戰/彈幕傷害 ×1.5（對 Boss 加成減半）
};

// --- 敵人系統 ---
let enemies = [];          // {x,y,hp,maxHp,speed,state,type,attackCd,hitFlash,dir,patrolDir,patrolT,stunT,repathT}
// type: 'patrol' (巡邏者, 綠黃, HP30, 慢) / 'chaser' (追獵者, 紅, HP50, 快)
//       'shooter' (遠程射手, 紫, HP40, 中, 發射投射物) / 'tank' (裝甲坦克, 深灰, HP100, 慢, 護甲)
//       'swarm' (群聚速行, 橙, HP15, 極速) / 'boss' (迷宮守護者, 紅黑, HP300, 三階段)

// --- 投射物系統 ---
// --- 投射物（v2.5：物件池預配置，消除 push/splice 的每幀 GC） ---
const PROJ_POOL_SIZE = 64;
const projectiles = new Array(PROJ_POOL_SIZE);
for (let pj = 0; pj < PROJ_POOL_SIZE; pj++) {
  projectiles[pj] = { x: 0, y: 0, dir: 0, speed: 0, damage: 0, color: [0, 0, 0], life: 0, fromPlayer: false, trailT: 0, active: false };
}
let projCursor = 0;
let projActive = 0;
// 統一投射物生成入口（寫入環狀池，取代各處 projectiles.push）
function spawnProjectile(x, y, dir, speed, damage, color, life, fromPlayer) {
  const pr = projectiles[projCursor];
  pr.x = x; pr.y = y; pr.dir = dir; pr.speed = speed; pr.damage = damage;
  pr.color = color; pr.life = life; pr.fromPlayer = fromPlayer; pr.trailT = 0; pr.active = true;
  projCursor = (projCursor + 1) % PROJ_POOL_SIZE;
  if (projActive < PROJ_POOL_SIZE) projActive++;
}
// v2.5：清空投射物池（取代舊 projectiles.length = 0）
function clearProjectiles() {
  for (const pr of projectiles) pr.active = false;
  projCursor = 0; projActive = 0;
}

// --- 等級 / XP 系統（單局） ---
const runXP = { level: 1, xp: 0, pending: 0, meleeBonus: 0 };
let highestLevelThisRun = 1;
let highestLevelEver = 1;

// --- 技能：衝刺 / 連擊 ---
const dashState = { cd: 0, active: 0, dirX: 0, dirY: 0, used: 0, trailT: 0, dist: 0 };
// v2.6：衝刺＝立刻向正前方衝 3 格，撞牆立即停止，冷卻 5 秒
const DASH_CD = 5.0, DASH_TIME = 0.28, DASH_DIST = 3.0;
let comboCount = 0;         // 目前連擊數（短時間內連續攻擊）
let comboTimer = 0;
let comboTriggers = 0;      // 本局觸發 3 連擊次數
let lastDashShiftTime = 0;
// v2.8：衝刺穿越傷害——本次衝刺已命中的敵人（避免同一衝刺重複傷害），衝刺結束清空
const dashHitSet = new Set();
let dashKillCount = 0;      // 本局衝刺擊殺數（dash_kill 成就用）

// --- Boss 狀態 ---
let bossRef = null;         // 指向 boss 敵人物件
let bossSummonCd = 0;
let bossWarnPending = false;
let bossWarnTimer = 0;

// --- 玩家遠程彈藥（能量水晶） ---
let playerAmmo = 0;

// --- 日夜循環 ---
const DAY_LENGTH = 240;     // 一完整循環秒數（4 分鐘）
let dayTime = 0;             // 0~1（0=白天開始）
// 四階段關鍵色：白天 / 黃昏 / 夜晚 / 黎明
const DAYPHASES = [
  { t: 0.00, name: '白天', sky: [40, 70, 130], amb: 1.00, fog: [10,12,20] },
  { t: 0.25, name: '黃昏', sky: [120, 60, 50],  amb: 0.62, fog: [40,18,14] },
  { t: 0.50, name: '夜晚', sky: [6, 8, 24],     amb: 0.32, fog: [4,5,12] },
  { t: 0.75, name: '黎明', sky: [110, 80, 120], amb: 0.62, fog: [30,20,40] },
  { t: 1.00, name: '白天', sky: [40, 70, 130], amb: 1.00, fog: [10,12,20] },
];
let dayPhaseName = '白天';
let lastDayPhase = null;
let ambientMult = 1.0;       // 目前環境光倍率（由日夜循環計算）
let ambientFog = [10, 12, 20]; // 目前霧色
let ambientSkyTop = [12, 10, 28]; // 目前天花板頂色
let ambientSkyBot = [6, 8, 18];   // 目前天花板底色

// --- 學習模式 ---
let learningPath = [];       // 玩家走過的格子序列 [{x,y}, ...]
let learningOptPath = null;   // A* 最優路徑（通關時計算）
let learningResult = null;    // 通關後的對比結果

// --- 自適應品質 ---
let autoQualityTimer = 0;
let autoQualityCooldown = 0;
let recentFps = 60;

// 依 dayTime(0~1) 計算目前環境光參數（線性插值四階段）
function updateDayNight() {
  const t = dayTime;
  let i = 0;
  for (let k = 0; k < DAYPHASES.length - 1; k++) {
    if (t >= DAYPHASES[k].t && t <= DAYPHASES[k+1].t) { i = k; break; }
  }
  const a = DAYPHASES[i], b = DAYPHASES[i+1];
  const span = b.t - a.t || 1;
  const f = (t - a.t) / span;
  ambientMult = a.amb + (b.amb - a.amb) * f;
  ambientFog = [
    a.fog[0] + (b.fog[0] - a.fog[0]) * f,
    a.fog[1] + (b.fog[1] - a.fog[1]) * f,
    a.fog[2] + (b.fog[2] - a.fog[2]) * f,
  ];
  ambientSkyTop = [
    a.sky[0] + (b.sky[0] - a.sky[0]) * f,
    a.sky[1] + (b.sky[1] - a.sky[1]) * f,
    a.sky[2] + (b.sky[2] - a.sky[2]) * f,
  ];
  ambientSkyBot = [
    ambientSkyTop[0] * 0.5, ambientSkyTop[1] * 0.5, ambientSkyTop[2] * 0.6,
  ];
  // 時段名稱
  dayPhaseName = (f < 0.5) ? a.name : b.name;
  const el = document.getElementById('dayphase-hud');
  if (el) el.textContent = dayPhaseName;
}

// v2.5：血月事件推進——觸發 / 倒數 / 結束。獨立事件層，不影響天氣系統本身。
function updateBloodMoon(dt) {
  if (bloodMoonActive) {
    bloodMoonT -= dt;
    if (bloodMoonT <= 0) {
      bloodMoonActive = false;
      bloodMoonT = 0;
      showFloatText('血月退去', '#8c8');
    }
    return;
  }
  // 未觸發：條件齊全才擲骰
  if (!settings.bloodMoon) return;                 // settings 開關
  if (settings.monsterMode === 'none') return;     // 僅有怪模式
  if (!settings.dayNightCycle) return;             // 無日夜循環則無「白天」基準
  if (dayPhaseName !== '白天') return;             // 僅白天時段
  bloodMoonRollCd -= dt;
  if (bloodMoonRollCd > 0) return;
  bloodMoonRollCd = BLOODMOON_ROLL_INTERVAL;
  // 白天每 BLOODMOON_ROLL_INTERVAL 秒擲一次，約 8% 機率觸發
  if (Math.random() < 0.08) {
    bloodMoonActive = true;
    bloodMoonT = BLOODMOON_DURATION;
    bloodMoonEverOn = true; // v2.5：記錄本局血月曾觸發（blood_moon_survivor 成就用）
    showFloatText('血月降臨！', '#f44');
    if (!autoPlay) showToast('血月降臨：敵人狂暴加速！');
  }
}

// v3.0：隕石雨事件——持續 12 秒，最多 3 個落點，0.8 秒警告圈，落地半徑 1 格傷害 25
function updateMeteorEvent(dt) {
  if (meteorActive) {
    meteorT -= dt;
    if (meteorWarnEdgeT > 0) { meteorWarnEdgeT -= dt; }
    else if (meteorStrikes.length < 3 && Math.random() < dt * 1.2) {
      const cx = 1 + Math.floor(Math.random() * (MAP_W - 2));
      const cy = 1 + Math.floor(Math.random() * (MAP_H - 2));
      if (isWalkable(mapAt(cx, cy))) meteorStrikes.push({ x: cx + 0.5, y: cy + 0.5, t: 0.8 });
    }
    for (let i = meteorStrikes.length - 1; i >= 0; i--) {
      const st = meteorStrikes[i];
      st.t -= dt;
      if (st.t > 0 && Math.random() < 0.6) {
        const ang = Math.random() * Math.PI * 2;
        spawnParticle(st.x + Math.cos(ang) * 0.6, st.y + Math.sin(ang) * 0.6, 0.1, 0, 0, 0, 0.3, [255, 120, 60], 2);
      }
      if (st.t <= 0) {
        meteorStrikes.splice(i, 1);
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2, sp = Math.random() * 2;
          spawnParticle(st.x, st.y, 0.3 + Math.random() * 0.4, Math.cos(a) * sp, Math.sin(a) * sp, 0, 0.4, [255, 90, 40], 3);
        }
        if (Math.hypot(player.x - st.x, player.y - st.y) <= 1) damagePlayer(25, '隕石雨');
        for (const e of enemies) {
          if (e.state === 'dead') continue;
          if (Math.hypot(e.x - st.x, e.y - st.y) <= 1) { e.hp -= 25; e.hitFlash = 0.2; if (e.hp <= 0) killEnemy(e); }
        }
      }
    }
    if (meteorT <= 0) {
      meteorActive = false;
      meteorStrikes = [];
      if (!playerDead) {
        stats.meteorSurvived = (stats.meteorSurvived || 0) + 1;
        if (stats.meteorSurvived >= 3) unlockAchievement('meteor_dodger');
      }
      showFloatText('隕石雨停歇', '#fc6');
    }
    return;
  }
  if (!settings.meteorEvent) return;
  if (settings.monsterMode === 'none') return;
  if (!settings.dayNightCycle) return;
  if (dayPhaseName !== '白天') return;
  meteorRollCd -= dt;
  if (meteorRollCd > 0) return;
  meteorRollCd = METEOR_ROLL_INTERVAL;
  if (Math.random() < 0.06) {
    meteorActive = true;
    meteorT = METEOR_DURATION;
    meteorWarnEdgeT = 1.0;
    meteorStrikes = [];
    meteorEverOn = true;
    showFloatText('隕石雨來襲！', '#f84');
    if (!autoPlay) showToast('隕石雨：注意地面紅圈！');
  }
}

// v3.0：日蝕事件——持續 20 秒純視覺（藍紫濾鏡＋環境光下降 40%）
function updateEclipseEvent(dt) {
  if (eclipseActive) {
    eclipseT -= dt;
    if (eclipseT <= 0) {
      eclipseActive = false;
      eclipseT = 0;
      unlockAchievement('eclipse_seer'); // 經歷 1 次日蝕
      showFloatText('日蝕結束', '#9ad');
    }
    return;
  }
  if (!settings.eclipseEvent) return;
  if (settings.monsterMode === 'none') return;
  if (!settings.dayNightCycle) return;
  if (dayPhaseName !== '白天') return;
  eclipseRollCd -= dt;
  if (eclipseRollCd > 0) return;
  eclipseRollCd = ECLIPSE_ROLL_INTERVAL;
  if (Math.random() < 0.05) {
    eclipseActive = true;
    eclipseT = ECLIPSE_DURATION;
    eclipseEverOn = true;
    showFloatText('日蝕降臨', '#88f');
    if (!autoPlay) showToast('日蝕：天空暗下來了');
  }
}

// v5.0：豐收光環事件——持續 15 秒 XP×2，金暖色環境偏色（沿用日蝕後處理手法），不新增粒子
function updateGoldRushEvent(dt) {
  if (!gameStarted || gameWon || playerDead || paused) return;
  if (goldRushActive) {
    goldRushT -= dt;
    if (goldRushT <= 0) {
      goldRushActive = false;
      goldRushT = 0;
      showFloatText('豐收光環散去', '#da6');
    }
    return;
  }
  if (!settings.goldRushEvent) return;
  if (!settings.dayNightCycle) return;
  if (dayPhaseName !== '白天') return;
  goldRushRollCd -= dt;
  if (goldRushRollCd > 0) return;
  goldRushRollCd = GOLDRUSH_ROLL_INTERVAL;
  if (Math.random() < 0.05) {
    goldRushActive = true;
    goldRushT = GOLDRUSH_DURATION;
    showFloatText('豐收光環！XP ×2', '#fd4');
    if (!autoPlay) showToast('豐收光環：15 秒內經驗值兩倍！');
  }
}

// v5.0：寶石獵殺——限時補寶石推進；時間到觸發結算
function replenishHunterGems() {
  const taken = new Set(gems.filter(g => !g.collected).map(g => Math.floor(g.y) * MAP_W + Math.floor(g.x)));
  let placed = 0;
  for (let tries = 0; tries < 60 && placed < 5; tries++) {
    const cx = 1 + Math.floor(Math.random() * (MAP_W - 2));
    const cy = 1 + Math.floor(Math.random() * (MAP_H - 2));
    if (MAP[cy][cx] !== 0) continue;
    const key = cy * MAP_W + cx;
    if (taken.has(key)) continue;
    if (Math.hypot(cx + 0.5 - player.x, cy + 0.5 - player.y) < 2.5) continue;
    gems.push({ x: cx + 0.5, y: cy + 0.5, collected: false, phase: Math.random() * Math.PI * 2 });
    taken.add(key);
    placed++;
  }
  updateGemHUD();
}
function updateGemHunter(dt) {
  if (!settings.gemHunter) return;
  if (!gameStarted || gameWon || playerDead || paused) return;
  gemHunterT -= dt;
  // 連收視窗滑動歸零
  if (gemHunterComboWinT > 0) {
    gemHunterComboWinT -= dt;
    if (gemHunterComboWinT <= 0) { gemHunterComboWinT = 0; gemHunterCombo = 0; }
  }
  // 每 12 秒補一批寶石
  gemHunterReplenishT -= dt;
  if (gemHunterReplenishT <= 0) {
    gemHunterReplenishT = GEMHUNTER_REPLENISH;
    replenishHunterGems();
  }
  // 時間到：結算（showWinScreen 走 gemHunter 分支）
  if (gemHunterT <= 0) {
    gemHunterT = 0;
    gameWon = true;
    showWinScreen();
  }
}
