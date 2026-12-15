// ========================================================================
// v6.0 模式一：塔防 towerDefense
// ========================================================================
let homeHP = 20;
const homeMaxHP = 20;
let tdWave = 0;
let tdWaveT = 0;
let tdEnemies = [];      // 塔防專用敵人（獨立於 enemies，避免既有 AI 干擾）
let towers = [];         // {type, x, y, cd}
let tdPath = [];         // 從巢穴到家的格徑 [{x,y},...]
let tdNest = null;       // {x,y} 巢穴格
let tdHome = null;       // {x,y} 家格
let tdSelectedTower = 0; // 0=未選 1=槍 2=冰 3=砲
let tdGameOver = false;
// v7.0：塔防經濟 / 限制常數（數值以可玩性為準）
const TD_TOWER_COST = { gun: 30, ice: 40, cannon: 60 }; // 各塔型成本
const TD_MAX_TOWERS = 12;      // 同場塔數上限
const TD_PLACE_CD = 0.6;       // 成功放置後冷卻（秒）
const TD_START_GOLD = 300;     // 開局金幣
const TD_KILL_GOLD = 10;       // 擊殺一隻塔防敵人獎勵
let tdGold = TD_START_GOLD;
let tdPlaceCd = 0;
let tdLastFail = '';           // 最近一次放置失敗原因（供回饋/探針讀取）

// 在可行走格中找離 (fx,fy) 最遠的一格（作為巢穴/家）
function tdFindFarWalkable(fx, fy) {
  let best = null, bestD = -1;
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (!isWalkable(MAP[y][x])) continue;
      const d = (x + 0.5 - fx) ** 2 + (y + 0.5 - fy) ** 2;
      if (d > bestD) { bestD = d; best = { x, y }; }
    }
  }
  return best;
}

function startTowerDefense() {
  tdWave = 0;
  tdWaveT = 5; // 開局 5 秒後第一波
  tdEnemies = [];
  towers = [];
  homeHP = homeMaxHP;
  tdGameOver = false;
  tdSelectedTower = 0;
  tdGold = TD_START_GOLD;
  tdPlaceCd = 0;
  tdLastFail = '';
  END = { x: -100, y: -100 }; // 塔防不判定終點
  // 巢穴：離玩家最遠的格；家：離巢穴最遠的格
  tdNest = tdFindFarWalkable(START.x, START.y);
  tdHome = tdNest ? tdFindFarWalkable(tdNest.x + 0.5, tdNest.y + 0.5) : null;
  tdPath = [];
  if (tdNest && tdHome) {
    const p = findPath(tdNest.x, tdNest.y, tdHome.x, tdHome.y);
    if (p) tdPath = p;
  }
  // 顯示 HUD
  const wc = document.getElementById('td-wave-chip');
  const hp = document.getElementById('td-home-hp');
  if (wc) { wc.textContent = '準備中...'; wc.classList.add('show'); }
  if (hp) { hp.classList.add('show'); tdUpdateHomeHpHUD(); }
  if (!autoPlay) showToast('塔防開始——守住家！按 1/2/3 選塔，F 放置');
}

function tdUpdateHomeHpHUD() {
  const hp = document.getElementById('td-home-hp');
  if (!hp) return;
  const fill = hp.querySelector('.td-home-fill');
  if (fill) fill.style.width = Math.max(0, (homeHP / homeMaxHP) * 100) + '%';
  const lbl = hp.querySelector('.td-home-label');
  if (lbl) lbl.textContent = '家 HP ' + Math.max(0, homeHP) + '/' + homeMaxHP;
}

function tdSpawnWave() {
  tdWave++;
  const count = tdWave + 2;
  const hpMult = 1 + 0.15 * (tdWave - 1);
  const wc = document.getElementById('td-wave-chip');
  if (wc) wc.textContent = '第 ' + tdWave + ' 波';
  if (tdPath.length < 2) return;
  for (let i = 0; i < count; i++) {
    tdEnemies.push({
      x: tdNest.x + 0.5,
      y: tdNest.y + 0.5,
      hp: Math.round(30 * hpMult),
      maxHp: Math.round(30 * hpMult),
      speed: 1.2,            // 慢速行進
      pathIndex: 0,
      slowT: 0,
      slowMult: 1,
      reachedHome: false,
    });
  }
  if (!autoPlay) showToast('第 ' + tdWave + ' 波來襲！');
}

// 格是否落在敵人行走路徑上
function tdCellOnPath(col, row) {
  for (const p of tdPath) if (p.x === col && p.y === row) return true;
  return false;
}

// 放置前檢查：回傳 { ok, reason }；type 傳 null 時只檢查格位（預覽用）
function tdCanPlaceAt(col, row, type) {
  if (!settings.towerDefense) return { ok: false, reason: '非塔防模式' };
  if (col < 0 || row < 0 || col >= MAP_W || row >= MAP_H) return { ok: false, reason: '超出邊界' };
  if (!isWalkable(MAP[row][col])) return { ok: false, reason: '牆上無法放置' };
  if (tdNest && tdNest.x === col && tdNest.y === row) return { ok: false, reason: '巢穴無法放置' };
  if (tdHome && tdHome.x === col && tdHome.y === row) return { ok: false, reason: '家無法放置' };
  if (tdCellOnPath(col, row)) return { ok: false, reason: '不可蓋在敵人路徑上' };
  for (const t of towers) if (Math.floor(t.x) === col && Math.floor(t.y) === row) return { ok: false, reason: '此格已有塔' };
  if (towers.length >= TD_MAX_TOWERS) return { ok: false, reason: '塔數已達上限' };
  if (type) {
    const cost = TD_TOWER_COST[type] || 0;
    if (tdGold < cost) return { ok: false, reason: '金幣不足' };
  }
  return { ok: true, reason: '' };
}

// 玩家面向的放置候選格（優先面向格，其次鄰格）；無候選回傳 null
function tdCandidateCell() {
  const pcx = Math.floor(player.x), pcy = Math.floor(player.y);
  const fx = Math.floor(player.x + Math.cos(player.dir));
  const fy = Math.floor(player.y + Math.sin(player.dir));
  const cands = [[fx, fy], [pcx + 1, pcy], [pcx - 1, pcy], [pcx, pcy + 1], [pcx, pcy - 1]];
  for (const [x, y] of cands) {
    if (x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1) return { x, y };
  }
  return null;
}

// 程式放置塔（E2E/AI 用）：type 'gun'|'ice'|'cannon'，col/row 格座標；成功回 true
function tdPlaceTower(type, col, row) {
  const check = tdCanPlaceAt(col, row, type);
  if (!check.ok) { tdLastFail = check.reason; return false; }
  const cost = TD_TOWER_COST[type] || 0;
  tdGold -= cost;
  towers.push({ type, x: col + 0.5, y: row + 0.5, cd: 0 });
  tdPlaceCd = TD_PLACE_CD; // 互動放置冷卻（僅鍵盤/觸控路徑節流；不擋程式呼叫）
  tdLastFail = '';
  // 成功回饋：放置粒子 + 浮字（音效沿用既有介面）
  spawnParticle(col + 0.5, row + 0.5, 0.5, 0, 0, 1.0, 0.5, [120, 220, 255], 3);
  if (!autoPlay) showFloatText('塔已放置（金幣 ' + tdGold + ')', '#8df');
  return true;
}

// 玩家操作放置：面向候選格；成功/失敗皆有回饋（鍵盤 F 與觸控放置鈕共用）
function tdTryPlaceAtCandidate() {
  if (!settings.towerDefense || !gameStarted || playerDead || gameWon || tdGameOver) return false;
  if (tdSelectedTower <= 0) { if (!autoPlay) showToast('先按 1/2/3 選塔型'); return false; }
  if (tdPlaceCd > 0) { tdLastFail = '放置冷卻中'; if (!autoPlay) showToast('放置冷卻中'); return false; }
  const cand = tdCandidateCell();
  if (!cand) { if (!autoPlay) showToast('附近無可放置格'); return false; }
  const type = tdSelectedTower === 1 ? 'gun' : tdSelectedTower === 2 ? 'ice' : 'cannon';
  const ok = tdPlaceTower(type, cand.x, cand.y);
  if (!ok && !autoPlay) showToast('無法放置：' + (tdLastFail || '不可放置'));
  return ok;
}

function updateTowerDefense(dt) {
  if (!settings.towerDefense) return;
  if (!gameStarted || gameWon || playerDead || paused || tdGameOver) return;
  // 波次倒數
  tdWaveT -= dt;
  if (tdPlaceCd > 0) tdPlaceCd -= dt;
  if (tdWaveT <= 0) {
    tdWaveT = 15;
    tdSpawnWave();
  }
  // 推進敵人沿路徑
  for (const e of tdEnemies) {
    if (e.reachedHome) continue;
    if (e.slowT > 0) { e.slowT -= dt; if (e.slowT <= 0) e.slowMult = 1; }
    if (tdPath.length < 2) continue;
    const target = tdPath[Math.min(e.pathIndex + 1, tdPath.length - 1)];
    if (!target) { e.reachedHome = true; continue; }
    const tx = target.x + 0.5, ty = target.y + 0.5;
    const dx = tx - e.x, dy = ty - e.y;
    const dist = Math.hypot(dx, dy);
    const sp = e.speed * e.slowMult * dt;
    if (dist <= sp) {
      e.x = tx; e.y = ty;
      e.pathIndex++;
      if (e.pathIndex >= tdPath.length - 1) {
        // 到家
        e.reachedHome = true;
        homeHP -= 1;
        tdUpdateHomeHpHUD();
        if (!autoPlay) showFloatText('家受攻擊！HP ' + homeHP, '#f66');
      }
    } else {
      e.x += (dx / dist) * sp;
      e.y += (dy / dist) * sp;
    }
  }
  // 擊殺獎勵金幣（在移除死亡敵人前結算）
  for (const e of tdEnemies) if (!e.reachedHome && e.hp <= 0) tdGold += TD_KILL_GOLD;
  // 移除到家/死亡敵人
  tdEnemies = tdEnemies.filter(e => !e.reachedHome && e.hp > 0);
  // 塔攻擊
  for (const t of towers) {
    t.cd -= dt;
    if (t.type === 'gun') {
      // 射程 4，每秒 8 傷
      if (t.cd <= 0) {
        t.cd = 0.1; // 每 0.1s 打 0.8 傷 ≈ 每秒 8
        let best = null, bd = 4;
        for (const e of tdEnemies) {
          const d = Math.hypot(e.x - t.x, e.y - t.y);
          if (d <= bd) { bd = d; best = e; }
        }
        if (best) best.hp -= 0.8;
      }
    } else if (t.type === 'ice') {
      // 射程 3，命中後速度 ×0.55 持續 1.5s
      if (t.cd <= 0) {
        t.cd = 0.5;
        for (const e of tdEnemies) {
          const d = Math.hypot(e.x - t.x, e.y - t.y);
          if (d <= 3) { e.slowMult = 0.55; e.slowT = 1.5; }
        }
      }
    } else if (t.type === 'cannon') {
      // 射程 5，每 2.5s，半徑 1.5 爆炸 20 傷
      if (t.cd <= 0) {
        t.cd = 2.5;
        let best = null, bd = 5;
        for (const e of tdEnemies) {
          const d = Math.hypot(e.x - t.x, e.y - t.y);
          if (d <= bd) { bd = d; best = e; }
        }
        if (best) {
          const ex = best.x, ey = best.y;
          for (const e of tdEnemies) {
            if (Math.hypot(e.x - ex, e.y - ey) <= 1.5) e.hp -= 20;
          }
        }
      }
    }
  }
  // 放塔預覽：選塔後在面向候選格以粒子標示可放（綠）/不可放（紅）
  if (tdSelectedTower > 0) {
    const cand = tdCandidateCell();
    if (cand) {
      const pType = tdSelectedTower === 1 ? 'gun' : tdSelectedTower === 2 ? 'ice' : 'cannon';
      const can = tdCanPlaceAt(cand.x, cand.y, pType);
      if (Math.random() < 0.35) {
        const col = can.ok ? [110, 230, 140] : [240, 90, 90];
        spawnParticle(cand.x + 0.5, cand.y + 0.5, 0.4, 0, 0, 0.6, 0.35, col, 2);
      }
    }
  }
  // 家 HP 歸零 → 失敗
  if (homeHP <= 0 && !tdGameOver) {
    tdGameOver = true;
    lastDamageCause = '家被摧毀';
    playerDead = true;
    stopAutoPlay();
    gameElapsed = (performance.now() - gameStartTime) / 1000;
    recordRunEnd(false);
    setTxtSafe('death-cause', '家被敵人攻陷（撐 ' + tdWave + ' 波）');
    setTxtSafe('death-time', formatTime(gameElapsed));
    setTxtSafe('death-kills', String(runKills));
    setTxtSafe('death-gems', gemsTotal > 0 ? gemsCollected + '/' + gemsTotal : '—');
    const ds = document.getElementById('death-stats');
    if (ds) ds.innerHTML = `家 HP 歸零<br>撐過波次 <span style="color:#fa5;">${tdWave}</span><br>存活時間 <span>${formatTime(gameElapsed)}</span>`;
    const dsc = document.getElementById('death-screen');
    if (dsc) dsc.style.display = 'flex';
    if (document.pointerLockElement) document.exitPointerLock();
    clearKeys();
  }
  // v7.0：清完最後一波才通關（波次抵達 20 但仍有殘敵時不算勝利）
  if (tdWave >= 20 && tdEnemies.length === 0 && !gameWon) {
    gameWon = true;
    playWin();
    showWinScreen();
  }
}

function setTxtSafe(id, v) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}
