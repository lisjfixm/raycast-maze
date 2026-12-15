// --- 玩家近戰攻擊 ---
function playerAttack() {
  if (playerDead || gameWon || paused) return;
  if (settings.monsterMode === 'none' && !settings.towerDefense) return; // 無怪模式：沒有攻擊方式（塔防可協防）
  if (attackCooldown > 0) return;
  attackCooldown = 0.4;
  attackAnim = 0.2;
  playSwing();
  // 連擊計數：短時間內連續攻擊累積（不中斷，供傷害/經驗倍率與連擊成就）
  if (comboTimer > 0) comboCount++;
  else comboCount = 1;
  comboTimer = 0.8;
  // 每 3 擊為一次終擊（×2 傷害 + 擊退），但不歸零連擊數
  const isFinisher = (comboCount % 3 === 0);
  if (isFinisher) { comboTriggers++; setAchProgress('combo_master', comboTriggers); if (comboTriggers >= 10) unlockAchievement('combo_master'); }
  // 連擊 20 成就（只觸發一次）
  if (comboCount >= 20 && !combo20Fired) { combo20Fired = true; unlockAchievement('combo_20'); }
  // v2.5：連擊 30 成就（combo_30）
  if (comboCount >= 30) unlockAchievement('combo_30');
  // 連擊傷害倍率：×(1+0.05×comboCount)，上限 ×2
  const comboMult = Math.min(2, 1 + 0.05 * comboCount);
  // 準星擴散反饋
  const ch = document.getElementById('crosshair');
  ch.classList.remove('attack');
  void ch.offsetWidth; // 重啟動畫
  ch.classList.add('attack');
  setTimeout(() => ch.classList.remove('attack'), 120);
  let hitAny = false;
  const baseDmg = (25 + runXP.meleeBonus) * comboMult;
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const dx = e.x - player.x, dy = e.y - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > 1.5) continue;
    // 扇形：計算角度差
    const angToE = Math.atan2(dy, dx);
    let diff = angToE - player.dir;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) < Math.PI / 3) { // 60 度半徑 → 120 度扇形
      // tank 護甲減傷；終擊 x2 + 擊退
      let dmg = baseDmg;
      if (e.type === 'tank') dmg = Math.min(dmg, 15);
      // v4.0：盾槍兵方向性護盾——angToE（玩家→敵人）與 e.dir（面朝）夾角 <70° 視為正面格擋至 1 傷
      if (e.type === 'lancer') {
        let ld = angToE - e.dir;
        while (ld > Math.PI) ld -= Math.PI * 2;
        while (ld < -Math.PI) ld += Math.PI * 2;
        if (Math.abs(ld) * 180 / Math.PI < 70) {
          dmg = Math.min(dmg, 1);
          const now = performance.now() / 1000;
          if (now >= lancerBlockToastCd) { lancerBlockToastCd = now + 0.5; showFloatText('格擋', '#d4af37'); }
        } else {
          e._backstabLanded = true; // 從側/背命中（破盾者成就計數）
        }
      }
      if (isFinisher) {
        dmg *= 2;
        // 擊退
        const knockAng = Math.atan2(dy, dx);
        const nx = e.x + Math.cos(knockAng) * 0.4;
        const ny = e.y + Math.sin(knockAng) * 0.4;
        if (enemyCanMove(nx, e.y)) e.x = nx;
        if (enemyCanMove(e.x, ny)) e.y = ny;
      }
      // v5.0：戰爭號角——近戰傷害 ×1.5（Boss 不減半，與彈幕規則不同）
      if (buffs.warhorn > 0) dmg *= 1.5;
      // Boss 狂暴 1.2 秒無敵期間不吃近戰傷害
      if (!(e.type === 'boss' && e.berserkInvuln > 0)) {
        e.hp -= dmg;
      }
      e.hitFlash = 0.15;
      e.stunT = 0.2;
      hitAny = true;
      spawnParticle(
        e.x, e.y, 0.5,
        (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1,
        0.3, [255, 200, 100], 2
      );
      if (e.hp <= 0) {
        killEnemy(e);
      } else {
        playEnemyHurt(panForEnemy(e));
      }
    }
  }
  // v7.0：塔防模式——玩家可協防，近戰同樣命中 tdEnemies（扇形/距離規則與 enemies 一致）
  if (settings.towerDefense) {
    for (const e of tdEnemies) {
      if (e.reachedHome || e.hp <= 0) continue;
      const dx = e.x - player.x, dy = e.y - player.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > 1.5) continue;
      const angToE = Math.atan2(dy, dx);
      let diff = angToE - player.dir;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < Math.PI / 3) {
        let dmg = baseDmg;
        if (isFinisher) dmg *= 2;
        if (buffs.warhorn > 0) dmg *= 1.5;
        e.hp -= dmg;
        e.hitFlash = 0.15;
        hitAny = true;
        spawnParticle(
          e.x, e.y, 0.5,
          (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1,
          0.3, [255, 200, 100], 2
        );
      }
    }
  }
  if (hitAny) { playHit(); shakeTime = isFinisher ? 0.15 : 0.08; }
}

// --- XP / 升級 ---
function gainXP(amount) {
  // v5.0：豐收光環——事件期間 XP×2（開頭先乘，與連擊倍率疊乘）
  amount *= goldRushActive ? 2 : 1;
  // 連擊經驗倍率：×(1+0.10×comboCount)，上限 ×2
  const xpMult = Math.min(2, 1 + 0.10 * comboCount);
  runXP.xp += amount * xpMult;
  // v4.0 C7：升級經驗曲線 50*level^1.25，高級升級略放慢
  let need = Math.round(50 * Math.pow(runXP.level, 1.25));
  while (runXP.xp >= need) {
    runXP.xp -= need;
    runXP.level++;
    need = Math.round(50 * Math.pow(runXP.level, 1.25));
    // 升級獎勵
    player.hp = Math.min(player.maxHp, player.hp + 20);
    player.maxHp += 5;
    runXP.meleeBonus += 2;
    highestLevelThisRun = Math.max(highestLevelThisRun, runXP.level);
    highestLevelEver = Math.max(highestLevelEver, runXP.level);
    // v5.0：goldRush 期間升級計數——達 2 解鎖 gold_rush_2
    if (goldRushActive) {
      runGoldRushLevels++;
      if (runGoldRushLevels >= 2) unlockAchievement('gold_rush_2');
    }
    // 升級粒子爆發 + 音效
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      spawnParticle(player.x, player.y, 0.5, Math.cos(ang)*1.5, Math.sin(ang)*1.5, 2, 0.6, [100,255,180], 2.5);
    }
    showFloatText('升級！Lv.' + runXP.level, '#6fd');
    playLevelUp();
    updateHpHUD();
    if (runXP.level >= 5) unlockAchievement('level_5');
    if (runXP.level >= 10) unlockAchievement('level_10');
  }
  updateLevelHUD();
}

// --- Boss 擊殺後掉落 ---
function onBossDefeated(boss) {
  bossRef = null;
  // 掉落 3 個道具；逐個確認落點可行走，否則移到 Boss 所在格中心或最近空地
  const drops = ['health', 'speed', 'shield'];
  const bossCx = Math.floor(boss.x), bossCy = Math.floor(boss.y);
  for (const t of drops) {
    let dx = (Math.random()-0.5)*1.5, dy = (Math.random()-0.5)*1.5;
    let ix = boss.x + dx, iy = boss.y + dy;
    if (!isWalkable(mapAt(Math.floor(ix), Math.floor(iy)))) {
      // 在 Boss 四周找一個最近空地
      let placed = false;
      for (let r = 0; r <= 2 && !placed; r++) {
        for (let ox = -r; ox <= r && !placed; ox++) {
          for (let oy = -r; oy <= r && !placed; oy++) {
            if (isWalkable(mapAt(bossCx + ox, bossCy + oy))) {
              ix = bossCx + ox + 0.5; iy = bossCy + oy + 0.5;
              placed = true;
            }
          }
        }
      }
      if (!placed) { ix = bossCx + 0.5; iy = bossCy + 0.5; }
    }
    items.push({
      x: ix,
      y: iy,
      type: t, collected: false, phase: Math.random()*Math.PI*2,
    });
  }
  // 成就：本場 Boss 戰未受任何真實傷害 → 解鎖
  if (!bossHitTaken) unlockAchievement('boss_no_hit');
  playBossDie();
  showToast('迷宮守護者已被擊敗！');
}

// --- 玩家遠程射擊（能量水晶彈） ---
function playerShoot() {
  if (playerDead || gameWon || paused) return;
  if (settings.monsterMode === 'none') return; // 無怪模式：沒有攻擊方式
  if (shootCooldown > 0) return; // 射速限制，避免無限連射
  if (playerAmmo <= 0) { showToast('沒有能量彈！'); return; }
  playerAmmo--;
  shootCooldown = 0.35; // 約 0.35 秒射速
  spawnProjectile(
    player.x, player.y, player.dir,
    9.0, 30, [100, 200, 255],
    2.0, true
  );
  playSwing();
  updateAmmoHUD();
}

// --- 衝刺 ---
function tryDash() {
  if (playerDead || gameWon || paused) return;
  if (dashState.cd > 0 || dashState.active > 0) return;
  if (underMireTile()) { showToast('積水太深，無法衝刺！'); return; } // v4.0：腳下積水→衝刺失敗
  dashHitSet.clear(); // v2.8：新一次衝刺開始，重置命中表
  dashState.active = DASH_TIME;
  dashState.cd = DASH_CD;
  dashState.dirX = Math.cos(player.dir);
  dashState.dirY = Math.sin(player.dir);
  dashState.dist = DASH_DIST;   // 剩餘衝刺距離（撞牆立即停止）
  dashState.used++;
  runDashUsed = true; // v4.0：no_dash_win 成就追蹤（本局用過衝刺）
  setAchProgress('dash_master', dashState.used);
  buffs.invincible = Math.max(buffs.invincible, DASH_TIME); // 衝刺無敵
  playDash();
  if (dashState.used >= 20) unlockAchievement('dash_master');
  // 跨局累計衝刺次數（記憶體累計，持久化由 recordRunEnd 處理）
  stats.dashTotal = (stats.dashTotal || 0) + 1;
  if (stats.dashTotal >= 50) unlockAchievement('dash_total_50');
  updateDashHUD();
}
