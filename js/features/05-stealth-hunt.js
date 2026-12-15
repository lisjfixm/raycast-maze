// ========================================================================
// v6.0 模式二：潛入 stealthMode —— 偷寶物到終點；偵測度/警報/被抓
// v6.0 模式三：獵殺 huntMode —— 追殺 3-5 隻精英，殺夠才開出口
// ========================================================================
// ---- 潛入狀態 ----
let stealthDetect = 0;          // 0-100 偵測度
let stealthAlarm = false;       // 警報中（全體敵人 chase 15 秒）
let stealthAlarmT = 0;          // 警報剩餘秒數
let stealthTreasureTaken = false; // 寶物是否已偷
let stealthCaught = 0;          // 被抓次數（滿 3 失敗）
let stealthTreasure = null;      // 寶物座標 {x,y}
let stealthCatchCd = 0;         // 被抓冷卻（避免同一幀連續觸發）
let stealthHintedEnd = false;   // 到終點但未偷寶物的提示只顯示一次
const STEALTH_SEE_RANGE = 8;    // 潛入模式敵人偵測距離
const STEALTH_CONE_HALF = 90 * Math.PI / 180; // 視野錐半角（前方 180° 半平面；背對方向不被發現）
const STEALTH_CROUCH_RANGE_MULT = 0.7;        // 蹲下時偵測範圍縮減倍率
const STEALTH_CROUCH_RATE_MULT = 0.5;         // 蹲下時偵測上升倍率
// ---- 獵殺狀態 ----
let huntQuota = 0;              // 實際生成的精英數（= 需擊殺數）
let huntKills = 0;              // 已擊殺精英數
let huntElites = [];            // 精英獵物參照列表

// 在迷宮中找離起點最遠的可行走格（作為潛入寶物位置）
function findStealthTreasureCell() {
  const sx = Math.floor(START.x), sy = Math.floor(START.y);
  const ex = Math.floor(END.x), ey = Math.floor(END.y);
  const W = MAP_W, H = MAP_H;
  // v7.0：先 BFS 標記起點可達格，避免寶物生成在牆壁隔離的口袋區（AI 尋不到路）
  const reach = new Uint8Array(W * H);
  const q = [[sx, sy]];
  reach[sy * W + sx] = 1;
  let qh = 0;
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  while (qh < q.length) {
    const [cx, cy] = q[qh++];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const idx = ny * W + nx;
      if (reach[idx]) continue;
      if (!isWalkable(MAP[ny][nx])) continue;
      reach[idx] = 1; q.push([nx, ny]);
    }
  }
  let best = null, bestD = -1;
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      if (!isWalkable(MAP[y][x])) continue;
      if (x === sx && y === sy) continue;
      if (x === ex && y === ey) continue;
      if (!reach[y * W + x]) continue;
      const d = (x - sx) * (x - sx) + (y - sy) * (y - sy);
      if (d > bestD) { bestD = d; best = { x: x + 0.5, y: y + 0.5 }; }
    }
  }
  return best || { x: END.x, y: END.y };
}

function startStealth() {
  stealthDetect = 0;
  stealthAlarm = false;
  stealthAlarmT = 0;
  stealthTreasureTaken = false;
  stealthCaught = 0;
  stealthCatchCd = 0;
  stealthHintedEnd = false;
  stealthTreasure = findStealthTreasureCell();
}

function startHunt() {
  huntKills = 0;
  huntElites = [];
  // 從 generateEnemies 已生成的常駐敵人中，選 3-5 隻升級為精英
  const pool = enemies.filter(e => e.state !== 'dead' && e.type !== 'boss');
  // v7.0：無可升級獵物時（如無怪模式/小圖候選為空），保底生成一隻巡邏者作為精英，避免 quota=0 誤通關
  if (pool.length === 0) {
    const cands = collectEmptyCandidates(2);
    if (cands.length > 0) {
      const fb = makeEnemyOfType('patrol', cands[0]);
      enemies.push(fb);
      pool.push(fb);
    }
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const n = Math.min(3 + Math.floor(Math.random() * 3), pool.length, 5); // 3-5 隻
  for (let i = 0; i < n; i++) {
    const e = pool[i];
    e.maxHp = Math.max(1, Math.round(e.maxHp * 2));
    e.hp = e.maxHp;
    e.speed = e.speed * 1.25;
    e.isElite = true;
    huntElites.push(e);
  }
  huntQuota = huntElites.length;
}

// 潛入每幀推進：偵測度、警報、偷寶物、被抓、勝利
function updateStealth(dt) {
  if (!settings.stealthMode) { updateStealthHUD(); return; }
  if (!gameStarted || gameWon || playerDead || paused) { updateStealthHUD(); return; }

  // 1) 偵測：是否被任一敵人看見（重用 enemyHasLOS＋視野錐；蹲下縮減範圍）
  const seeRange = STEALTH_SEE_RANGE * (crouching ? STEALTH_CROUCH_RANGE_MULT : 1);
  let seenByAny = false;
  let seenByChaser = false;
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const d = Math.hypot(player.x - e.x, player.y - e.y);
    if (d >= seeRange) continue;
    if (!enemyHasLOS(e.x, e.y, player.x, player.y)) continue;
    // 視野錐：警報狀態下全圖追蹤，不檢查朝向；其餘僅敵人前方扇形內才算看見
    if (!stealthAlarm) {
      const angToP = Math.atan2(player.y - e.y, player.x - e.x);
      let diff = angToP - (typeof e.dir === 'number' ? e.dir : 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > STEALTH_CONE_HALF) continue;
    }
    seenByAny = true;
    if (e.state === 'chase') seenByChaser = true;
  }

  // 2) 偵測度增減：未被看見 -4/s；被看見 +18/s（已在追 +10/s）；蹲下上升減半
  const riseMult = crouching ? STEALTH_CROUCH_RATE_MULT : 1;
  if (stealthAlarm) {
    // 警報中：全體敵人強制 chase；偵測度緩降讓玩家有機會解除
    stealthAlarmT -= dt;
    for (const e of enemies) { if (e.state !== 'dead') e.state = 'chase'; }
    stealthDetect -= (seenByAny ? 0 : 6) * dt;
    if (stealthAlarmT <= 0) { stealthAlarm = false; stealthAlarmT = 0; if (!autoPlay) showToast('警報解除'); }
  } else {
    if (seenByAny) stealthDetect += (seenByChaser ? 10 : 18) * riseMult * dt;
    else stealthDetect -= 4 * dt;
  }
  stealthDetect = Math.max(0, Math.min(100, stealthDetect));

  // 3) 偵測度滿 → 警報（全圖敵人 15 秒 chase）
  if (stealthDetect >= 100 && !stealthAlarm) {
    stealthAlarm = true;
    stealthAlarmT = 15;
    for (const e of enemies) { if (e.state !== 'dead') e.state = 'chase'; }
    showFloatText('警報！', '#f55');
    if (!autoPlay) showToast('警報！');
  }

  // 4) 偷寶物：走到寶物格上
  if (!stealthTreasureTaken && stealthTreasure) {
    if (Math.hypot(player.x - stealthTreasure.x, player.y - stealthTreasure.y) < 0.6) {
      stealthTreasureTaken = true;
      showFloatText('取得寶物！趕緊逃出！', '#fd4');
      if (!autoPlay) showToast('寶物到手！終點已開啟');
    }
    // 寶物視覺：週期性金色光塵（重用粒子環狀池）
    if (Math.random() < 0.3) {
      spawnParticle(stealthTreasure.x + (Math.random()-0.5)*0.5, stealthTreasure.y + (Math.random()-0.5)*0.5,
        0.5, 0, 0, 1.2, 0.6, [255, 215, 80], 3);
    }
  }

  // 5) 被抓：敵人接觸 → stealthCaught++，遣返回起點；滿 3 失敗
  if (stealthCatchCd > 0) stealthCatchCd -= dt;
  if (stealthCatchCd <= 0) {
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      if (invulnTimer > 0) continue; // v7.1：無敵期間不計接觸被抓（與戰鬥無敵一致，避免遣返後瞬間連抓）
      if (Math.hypot(player.x - e.x, player.y - e.y) < 0.6) {
        stealthCaught++;
        stealthCatchCd = 2.5;
        stealthDetect = 0;
        if (stealthCaught >= 3) {
          checkpoint = null;           // 避免 die() 走檢查點復活
          lastDamageCause = '已被抓獲';
          player.hp = 0;
          die();
        } else {
          if (!autoPlay) showToast('被抓！(' + stealthCaught + '/3) 遣返回起點');
          player.x = START.x; player.y = START.y;
          player.hp = player.maxHp;
          invulnTimer = 2;
          // v7.1：遣返後守衛失去追蹤（回到巡邏），避免 chase 個體蹲守出生點；警報一併解除
          stealthAlarm = false; stealthAlarmT = 0;
          for (const e of enemies) { if (e.state !== 'dead') e.state = 'patrol'; }
          // v7.0：遣返後舊 autoPath 已失效；自動遊玩需重新規劃，避免沿舊路線走回被抓點
          if (autoPlay) { try { planNextAutoTarget(); } catch (e) {} }
        }
        break;
      }
    }
  }

  // 6) 勝利：偷到寶物且到終點
  if (stealthTreasureTaken && !gameWon) {
    if (Math.hypot(player.x - END.x, player.y - END.y) < 0.6) {
      gameWon = true; playWin(); showWinScreen();
    }
  } else if (!stealthTreasureTaken && !stealthHintedEnd) {
    // 未偷寶物到終點附近：提示一次
    if (Math.hypot(player.x - END.x, player.y - END.y) < 2.0) {
      stealthHintedEnd = true;
      showFloatText('出口封鎖：先偷寶物！', '#f88');
    }
  }

  updateStealthHUD();
}

// 獵殺每幀推進：重算擊殺數、勝利判定
function updateHunt(dt) {
  if (!settings.huntMode) { updateHuntHUD(); return; }
  if (!gameStarted || gameWon || playerDead || paused) { updateHuntHUD(); return; }
  huntKills = huntElites.filter(e => e.state === 'dead').length;
  if (huntQuota > 0 && huntKills >= huntQuota && !gameWon) {
    if (Math.hypot(player.x - END.x, player.y - END.y) < 0.6) {
      gameWon = true; playWin(); showWinScreen();
    }
  }
  updateHuntHUD();
}

// HUD：偵測條（僅潛入模式顯示）
let stealthBarInnerEl = null;
function updateStealthHUD() {
  const bar = document.getElementById('stealth-detect-bar');
  if (!bar) return;
  if (!settings.stealthMode) { bar.style.display = 'none'; return; }
  bar.style.display = 'block';
  if (!stealthBarInnerEl) stealthBarInnerEl = document.getElementById('stealth-detect-inner');
  if (stealthBarInnerEl) stealthBarInnerEl.style.width = Math.round(stealthDetect) + '%';
  bar.classList.toggle('alarm', !!stealthAlarm);
}

// HUD：剩餘獵物 chip（僅獵殺模式顯示）
let huntChipEl = null;
function updateHuntHUD() {
  if (!huntChipEl) huntChipEl = document.getElementById('hunt-prey-chip');
  if (!huntChipEl) return;
  if (!settings.huntMode) { huntChipEl.style.display = 'none'; return; }
  huntChipEl.style.display = 'block';
  huntChipEl.textContent = '剩餘獵物 ' + Math.max(0, huntQuota - huntKills);
}
