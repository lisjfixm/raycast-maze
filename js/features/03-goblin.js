// ============================================================
// v4.0：寶箱哥布林事件
//  白天每 25 秒擲骰 5% 生成 1 隻；遠離玩家逃、被打加速 3s、
//  存活 30s 後鑽地消失；被殺掉落 1 顆額外寶石。
// ============================================================
let goblinSpawned = false;
let goblinRollT = 0;
let goblinRef = null;   // 目前存活哥布林參照（死亡判定用）
function updateGoblinEvent(dt) {
  if (!gameStarted || gameWon || playerDead || paused) return;
  if (!settings.goblinEvent) return;
  if (settings.monsterMode === 'none') return;

  // --- 既有哥布林：逃離 AI / 計時 / 死亡判定 ---
  if (goblinRef) {
    const g = goblinRef;
    // 被玩家擊殺：state 已由 killEnemy 標 dead → 噴 1 顆額外寶石
    if (g.state === 'dead') {
      gems.push({ x: g.x, y: g.y, collected: false, phase: 0 });
      if (!autoPlay) showFloatText('哥布林掉落寶石！', '#fd0');
      goblinSpawned = false;
      goblinRef = null;
      return;
    }
    g.lifeT += dt;
    // 被打一下 → 加速 3 秒（hitFlash 上升沿偵測）
    if (g.hitFlash > 0 && (!g._prevHF || g._prevHF <= 0)) g.fleeBoostT = 3;
    g._prevHF = g.hitFlash;
    if (g.fleeBoostT > 0) g.fleeBoostT -= dt;
    // 存活 30 秒 → 鑽地消失（直接移出陣列，不噴寶石）
    if (g.lifeT >= 30) {
      const idx = enemies.indexOf(g);
      if (idx >= 0) enemies.splice(idx, 1);
      for (let k = 0; k < 10; k++) {
        spawnParticle(g.x, g.y, 0.2, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.5, 0.5, 0.5, [255, 210, 90], 2.5);
      }
      if (!autoPlay) showToast('寶箱哥布林鑽地逃走了…');
      goblinSpawned = false;
      goblinRef = null;
      return;
    }
    // 逃離移動：背對玩家全速逃
    g.state = 'flee';
    const ang = Math.atan2(g.y - player.y, g.x - player.x);
    const sp = g.speed * (g.fleeBoostT > 0 ? 1.8 : 1.0) * dt;
    const mvx = Math.cos(ang) * sp, mvy = Math.sin(ang) * sp;
    g.dir = ang + Math.PI;
    if (enemyCanMove(g.x + mvx, g.y)) g.x += mvx;
    if (enemyCanMove(g.x, g.y + mvy)) g.y += mvy;
    return;
  }

  // --- 擲骰生成（僅白天時段） ---
  if (!settings.dayNightCycle || dayPhaseName !== '白天') return;
  goblinRollT += dt;
  if (goblinRollT < 25) return;
  goblinRollT = 0;
  if (Math.random() >= 0.05) return;
  // 找出生點：地圖邊界優先、距玩家 >= 8 格；邊界牆多時退而求其次掃全圖可行走格
  let spot = null;
  const farCands = [];
  for (let cy = 1; cy < MAP_H - 1 && !spot; cy++) {
    for (let cx = 1; cx < MAP_W - 1; cx++) {
      if (!isWalkable(MAP[cy][cx])) continue;
      if (Math.hypot(cx + 0.5 - player.x, cy + 0.5 - player.y) < 8) continue;
      farCands.push({ x: cx, y: cy });
    }
  }
  if (farCands.length > 0) {
    // 偏好地圖最外圍兩圈的格子，否則隨機挑
    const perimeter = farCands.filter(c => c.x <= 2 || c.y <= 2 || c.x >= MAP_W - 3 || c.y >= MAP_H - 3);
    const pool = perimeter.length > 0 ? perimeter : farCands;
    spot = pool[Math.floor(Math.random() * pool.length)];
  }
  if (!spot) return;
  const g = makeEnemyOfType('goblin', spot);
  g.isGoblin = true;
  g.hp = g.maxHp = 15; g.speed = 3.5; g.touchDmg = 5;
  g.lifeT = 0; g.fleeBoostT = 0; g.state = 'flee';
  enemies.push(g);
  goblinRef = g;
  goblinSpawned = true;
  if (!autoPlay) showFloatText('寶箱哥布林現身！快追！', '#fd0');
}
