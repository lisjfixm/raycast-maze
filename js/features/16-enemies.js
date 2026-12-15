// --- 敵人移動碰撞 ---
function enemyCanMove(nx, ny) {
  const r = 0.2;
  return isWalkable(mapAt(Math.floor(nx - r), Math.floor(ny - r))) &&
         isWalkable(mapAt(Math.floor(nx + r), Math.floor(ny - r))) &&
         isWalkable(mapAt(Math.floor(nx - r), Math.floor(ny + r))) &&
         isWalkable(mapAt(Math.floor(nx + r), Math.floor(ny + r)));
}

// 兩格間視線（浮點座標版，供敵人偵測玩家）
function enemyHasLOS(ex, ey, px, py) {
  return hasLineOfSight({ x: Math.floor(ex), y: Math.floor(ey) }, { x: Math.floor(px), y: Math.floor(py) });
}

// 敵人死亡爆發
function spawnEnemyDeathBurst(e) {
  const colorMap = {
    chaser: [255, 80, 80], patrol: [180, 255, 80],
    shooter: [180, 80, 255], tank: [120, 120, 130],
    swarm: [255, 150, 40], boss: [255, 60, 60],
    bomber: [255, 120, 30], sentinel: [255, 220, 80],
  };
  const color = colorMap[e.type] || [180, 255, 80];
  const count = e.type === 'boss' ? 60 : 16;
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = 0.6 + Math.random() * 1.8;
    spawnParticle(
      e.x, e.y, 0.4 + Math.random() * 0.3,
      Math.cos(angle) * spd, Math.sin(angle) * spd, (Math.random() - 0.3) * 1.5,
      0.5 + Math.random() * 0.4,
      color,
      e.type === 'boss' ? 3 + Math.random() * 3 : 2 + Math.random() * 2
    );
  }
}

// 炸彈兵爆炸：橙紅色範圍粒子 + 對 2.0 半徑內玩家造成傷害（走 damagePlayer 尊重無敵/autoPlay）
function bomberExplode(e) {
  for (let i = 0; i < 26; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = 1 + Math.random() * 2.5;
    spawnParticle(
      e.x, e.y, 0.4 + Math.random() * 0.3,
      Math.cos(angle) * spd, Math.sin(angle) * spd, (Math.random() - 0.3) * 1.5,
      0.5 + Math.random() * 0.35,
      [255, 100 + Math.random() * 120, 30],
      2.5 + Math.random() * 2
    );
  }
  const d = Math.hypot(player.x - e.x, player.y - e.y);
  if (d <= 2.0) damagePlayer(35, '炸彈兵爆炸');
}

// 投射物更新
function updateProjectiles(dt) {
  // v2.5：遍歷預配置池，命中/壽命盡 → active=false（不 splice、不配置）
  const deact = (pr) => { pr.active = false; if (projActive > 0) projActive--; };
  for (let i = 0; i < PROJ_POOL_SIZE; i++) {
    const pr = projectiles[i];
    if (!pr.active) continue;
    pr.life -= dt;
    if (pr.life <= 0) { deact(pr); continue; }
    pr.x += Math.cos(pr.dir) * pr.speed * dt;
    pr.y += Math.sin(pr.dir) * pr.speed * dt;
    // 尾跡粒子（節流：每 0.05 秒一顆）
    pr.trailT = (pr.trailT || 0) - dt;
    if (pr.trailT <= 0) {
      pr.trailT = 0.05;
      spawnParticle(pr.x, pr.y, 0.5, 0, 0, 0, 0.25, pr.color, 1.5);
    }
    // 撞牆消失
    if (isBlocking(mapAt(Math.floor(pr.x), Math.floor(pr.y)))) {
      spawnParticle(pr.x, pr.y, 0.5, 0, 0, 1, 0.3, pr.color, 2);
      deact(pr);
      continue;
    }
    // 命中玩家
    if (!pr.fromPlayer && !autoPlay && !playerDead && !gameWon) {
      const dx = player.x - pr.x, dy = player.y - pr.y;
      if (dx*dx + dy*dy < 0.3*0.3) {
        damagePlayer(pr.damage, '遠程射手的能量彈');
        deact(pr);
        continue;
      }
    }
    // 玩家投射物命中敵人
    if (pr.fromPlayer) {
      for (const e of enemies) {
        if (e.state === 'dead') continue;
        const dx = e.x - pr.x, dy = e.y - pr.y;
        if (dx*dx + dy*dy < 0.4*0.4) {
          // v4.0：盾槍兵投射物同樣吃方向性護盾判定（與近戰同一套角度規則）
          let applied = pr.damage;
          if (e.type === 'lancer') {
            const angFromPlayer = Math.atan2(e.y - pr.y, e.x - pr.x);
            let ld = angFromPlayer - e.dir;
            while (ld > Math.PI) ld -= Math.PI * 2;
            while (ld < -Math.PI) ld += Math.PI * 2;
            if (Math.abs(ld) * 180 / Math.PI < 70) {
              applied = 1;
              const now = performance.now() / 1000;
              if (now >= lancerBlockToastCd) { lancerBlockToastCd = now + 0.5; showFloatText('格擋', '#d4af37'); }
            } else {
              e._backstabLanded = true;
            }
          }
          // v5.0：戰爭號角——彈幕傷害 ×1.5；對 Boss 效果減半（額外 50%→25%，即 ×1.25）避免秒 Boss
          if (buffs.warhorn > 0) applied *= (e.type === 'boss') ? 1.25 : 1.5;
          if (!(e.type === 'boss' && e.berserkInvuln > 0)) e.hp -= applied;
          e.hitFlash = 0.15;
          spawnParticle(e.x, e.y, 0.5, 0, 0, 1, 0.3, pr.color, 2);
          if (e.hp <= 0) killEnemy(e);
          else playEnemyHurt(panForEnemy(e));
          deact(pr);
          break;
        }
      }
    }
  }
}

// 擊殺敵人（統一處理 XP / 成就 / 粒子）
function killEnemy(e) {
  e.state = 'dead';
  spawnEnemyDeathBurst(e);
  // v3.0：clone 幻影：死亡無獎勵（不計擊殺/不噴掉落/不觸發擊殺類成就），僅計 clone_bane 進度
  if (e.type === 'clone') {
    stats.cloneKills = (stats.cloneKills || 0) + 1;
    if (stats.cloneKills >= 20) unlockAchievement('clone_bane');
    saveStats();
    return;
  }
  playEnemyDie(panForEnemy(e));
  runKills++;
  stats.totalKills++;
  unlockAchievement('first_kill');
  if (stats.totalKills >= 20) unlockAchievement('kills_20');
  // XP 獎勵
  const xpMap = { patrol: 10, chaser: 15, shooter: 20, tank: 30, swarm: 5, splitter: 20, bomber: 20, sentinel: 25, lurker: 25, healer: 30, echo: 25, miner: 15, wraith: 25, boss: 200 };
  gainXP(xpMap[e.type] || 10);
  // 炸彈兵被擊殺時也會爆炸（範圍傷害玩家）
  if (e.type === 'bomber') bomberExplode(e);
  // splitter 死亡：在其四周空地生成 2 隻 swarm（只分裂一次，不無限遞迴）
  if (e.type === 'splitter') {
    for (let s = 0; s < 2; s++) {
      const ang = Math.random() * Math.PI * 2;
      const sx = e.x + Math.cos(ang) * 0.7, sy = e.y + Math.sin(ang) * 0.7;
      if (!enemyCanMove(sx, sy)) continue; // v2.8：落點不可行走（如 1 格走廊）則跳過，避免幼蟲卡牆
      const baby = makeEnemyOfType('swarm', { x: sx - 0.5, y: sy - 0.5 });
      baby.state = 'chase';
      enemies.push(baby);
      spawnParticle(sx, sy, 0.5, 0, 0, 1.5, 0.4, [120, 255, 120], 2.5);
    }
  }
  // 類型成就
  if (e.type === 'shooter') unlockAchievement('shooter_killer');
  if (e.type === 'tank') unlockAchievement('tank_breaker');
  // v2.5：累計擊殺 Lurker（跨局累計，存 stats）
  if (e.type === 'lurker') {
    stats.lurkerKills = (stats.lurkerKills || 0) + 1;
    if (stats.lurkerKills >= 5) unlockAchievement('lurker_hunter');
  }
  // v2.5：治療術士被殺 → 全團沉默 5 秒
  if (e.type === 'healer') {
    silenceT = 5;
    if (!autoPlay) showToast('治療術士倒下！敵方全團沉默 5 秒！');
  }
  // v3.0：echo 迴聲擊殺計數（echo_slayer：10 隻）；miner 地雷蟲擊殺計數（miner_hunter：5 隻）
  if (e.type === 'echo') {
    stats.echoKills = (stats.echoKills || 0) + 1;
    if (stats.echoKills >= 10) unlockAchievement('echo_slayer');
  }
  if (e.type === 'miner') {
    stats.minerKills = (stats.minerKills || 0) + 1;
    if (stats.minerKills >= 5) unlockAchievement('miner_hunter');
  }
  // v5.0：相位幽靈擊殺計數（wraith_bane：5 隻）
  if (e.type === 'wraith') {
    stats.wraithKills = (stats.wraithKills || 0) + 1;
    if (stats.wraithKills >= 5) unlockAchievement('wraith_bane');
  }
  // v4.0：寶箱哥布林擊殺計數（isGoblin 由 C 代理在生成時標記）；盾槍兵背面擊殺計數
  if (e.isGoblin) {
    runGoblinKills++;
    if (runGoblinKills >= 3) unlockAchievement('goblin_loot');
  }
  if (e.type === 'lancer' && e._backstabLanded) {
    runBackstabKills++;
    if (runBackstabKills >= 5) unlockAchievement('lancer_backstab');
  }
  if (e.type === 'boss') {
    unlockAchievement('boss_slayer');
    onBossDefeated(e);
  }
  if (e.type === 'swarm') {
    // 計算剩餘 swarm 數量；若全滅則解成就
    const remaining = enemies.filter(x => x.type === 'swarm' && x.state !== 'dead').length;
    if (remaining === 0) unlockAchievement('swarm_exterminator');
  }
  // v2.8：非 Boss 的 chaser/tank/shooter 死亡 10% 機率掉落地面道具（health 30% / xpgem 70%）
  if (e.type !== 'boss' && (e.type === 'chaser' || e.type === 'tank' || e.type === 'shooter')) {
    if (Math.random() < 0.10) {
      items.push({
        x: e.x, y: e.y,
        type: Math.random() < 0.30 ? 'health' : 'xpgem',
        collected: false,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  saveStats();
}

// 敵人更新
function updateEnemies(dt) {
  // v4.0：煙霧彈倒數 + 本局成就追蹤（蹲下秒數 / 積水格穿越）——置於最前，炮彈瞄準時也持續
  if (smokeT > 0) {
    smokeT -= dt;
    if (smokeT < 0) smokeT = 0;
    for (let k = 0; k < 4; k++) {
      const sang = Math.random() * Math.PI * 2, srad = Math.random() * 1.2;
      spawnParticle(player.x + Math.cos(sang) * srad, player.y + Math.sin(sang) * srad,
        0.2 + Math.random() * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0,
        0.6 + Math.random() * 0.4, [150, 150, 150], 3);
    }
  }
  if (typeof crouching !== 'undefined' && crouching && gameStarted && !gameWon && !playerDead) runCrouchT += dt;
  if (typeof TILE_MIRE !== 'undefined' && gameStarted && !gameWon && !playerDead) {
    const mcx = Math.floor(player.x), mcy = Math.floor(player.y);
    if (mapAt(mcx, mcy) === TILE_MIRE) {
      const mkey = mcx + ',' + mcy;
      if (mkey !== v4bLastMireCell) {
        v4bLastMireCell = mkey;
        runMireSteps++;
        if (runMireSteps >= 15) unlockAchievement('mire_walker');
      }
    } else {
      v4bLastMireCell = '';
    }
  }
  // v5.0：戰爭號角倒數（衰減集中在 updateEnemies 頂——update 主迴圈屬 C 區不動；
  //  此處連炮彈瞄準幀也持續衰減，避免 buff 在瞄準期間暫停）
  if (buffs.warhorn > 0) {
    buffs.warhorn -= dt;
    if (buffs.warhorn <= 0) { buffs.warhorn = 0; updateBuffsHUD(); }
  }
  // v5.0：加速地板追蹤——玩家腳下 tile===TILE_BOOST（值 10，由 C 代理定義）即計一格；
  //  同格不重複計（沿用 mire 模式），達 15 解鎖 boost_rider
  if (typeof TILE_BOOST !== 'undefined' && gameStarted && !gameWon && !playerDead) {
    const bcx = Math.floor(player.x), bcy = Math.floor(player.y);
    if (mapAt(bcx, bcy) === TILE_BOOST) {
      const bkey = bcx + ',' + bcy;
      if (bkey !== v5LastBoostCell) {
        v5LastBoostCell = bkey;
        runBoostSteps++;
        if (runBoostSteps >= 15) unlockAchievement('boost_rider');
      }
    } else {
      v5LastBoostCell = '';
    }
  }
  // v2.4：炮彈瞄準層開啟期間（玩家退出 pointer lock 用滑鼠點地圖）暫停敵人更新，
  // 避免玩家毫無防備被圍毆
  if (cannonAiming) return;
  // v2.5：全團沉默倒數（治療術士被殺後觸發；期間敵人不施放特殊技能：射擊/召喚/彈幕/治療）
  if (silenceT > 0) silenceT -= dt;
  // 夜晚增益：敵速 ×1.25、偵測距離 8→11、射手射速加快（冷卻 ×0.7）
  const isNight = (dayPhaseName === '夜晚');
  // v2.5：血月事件期間敵方移動速度再 ×1.3（nightMult 同時作為「夜晚+血月」速度乘數；
  //  偵測距離 seeRange 與射速 shootCdMult 另依 isNight 計算，不受血月影響）
  const bloodMoonMult = (typeof bloodMoonActive !== 'undefined' && bloodMoonActive) ? 1.3 : 1.0;
  const nightMult = (isNight ? 1.25 : 1.0) * bloodMoonMult;
  // 蹲下潛行：偵測距離 ×0.4
  const crouchMult = (typeof crouching !== 'undefined' && crouching) ? 0.4 : 1.0;
  const seeRange = (isNight ? 11 : 8) * crouchMult;
  const shootCdMult = isNight ? 0.7 : 1.0;
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.state === 'dead') { enemies.splice(i, 1); continue; }
    // 計時器
    if (e.attackCd > 0) e.attackCd -= dt;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.stunT > 0) { e.stunT -= dt; continue; } // 硬直不能移動
    // v3.0：冰霜手雷凍結：凍結期間不移動/不攻擊（Boss 免疫，永不被設定 freezeT）
    if (e.freezeT > 0) { e.freezeT -= dt; continue; }

    const dx = player.x - e.x, dy = player.y - e.y;
    const distToPlayer = Math.sqrt(dx * dx + dy * dy);

    // === Boss 階段判定 ===
    if (e.type === 'boss') {
      const ratio = e.hp / e.maxHp;
      let spdMult = 1.0;
      if (ratio < 0.33) { e.touchDmg = 40; spdMult = 1.9; }
      else if (ratio < 0.66) { e.touchDmg = 25; spdMult = 1.4; }
      else { e.touchDmg = 25; spdMult = 1.0; }
      // === 第四階段狂暴（HP 首次 <10%）：速度×2.2、觸傷×1.6、召喚間隔減半、1.2 秒無敵閃紅 ===
      const berserk = ratio < 0.10;
      if (berserk) {
        spdMult *= 2.2;
        e.touchDmg = Math.round(e.touchDmg * 1.6);
        if (!e.berserkTriggered) {
          e.berserkTriggered = true;
          e.berserkInvuln = 1.2;
          e.hitFlash = 1.2; // 閃白/紅
        }
      }
      if (e.berserkInvuln > 0) e.berserkInvuln -= dt;
      // 階段2/3 定期召喚 swarm
      if (ratio < 0.66) {
        e.summonT -= dt;
        if (e.summonT <= 0 && silenceT <= 0) {
          e.summonT = berserk ? 4 : 8; // 狂暴時召喚間隔減半
          for (let s = 0; s < 2; s++) {
            const ang = Math.random() * Math.PI * 2;
            const sx = e.x + Math.cos(ang) * 1.2, sy = e.y + Math.sin(ang) * 1.2;
            if (enemyCanMove(sx, sy)) {
              const swarm = makeEnemyOfType('swarm', { x: sx - 0.5, y: sy - 0.5 });
              enemies.push(swarm);
              spawnParticle(sx, sy, 0.5, 0, 0, 2, 0.5, [255,150,40], 3);
            }
          }
        }
        // 階段2 扇形彈幕：每 6 秒朝玩家發射 5 發扇形能量彈（角度間距 0.25 rad）
        e.fanT = (e.fanT === undefined ? 4 : e.fanT) - dt;
        if (e.fanT <= 0 && silenceT <= 0) {
          e.fanT = 6;
          const baseAng = Math.atan2(dy, dx);
          for (let f = -2; f <= 2; f++) {
            spawnProjectile(
              e.x, e.y, baseAng + f * 0.25,
              4.0, 18, [255, 90, 60],
              3.5, false
            );
          }
        }
      }
      // Boss：全圖環繞巡邏，發現玩家（接近且有視線）時才追擊攻擊
      const bossSee = (isNight ? 13 : 10) * crouchMult; // Boss 偵測範圍
      const bossCanSee = distToPlayer < bossSee && (distToPlayer < 6 || enemyHasLOS(e.x, e.y, player.x, player.y));
      if (bossCanSee) {
        e.state = 'chase';
        const ang = Math.atan2(dy, dx);
        const spd = e.speed * spdMult * nightMult;
        const mvx = Math.cos(ang) * spd * dt;
        const mvy = Math.sin(ang) * spd * dt;
        e.dir = ang;
        if (enemyCanMove(e.x + mvx, e.y)) e.x += mvx;
        if (enemyCanMove(e.x, e.y + mvy)) e.y += mvy;
      } else {
        // 未發現玩家：沿全圖巡邏
        e.state = 'patrol';
        bossPatrolMove(e, dt);
      }
      // 移動後重新算距離再做接觸判定（舊 distToPlayer 是移動前的，會誤判）
      const bossDist = Math.hypot(player.x - e.x, player.y - e.y);
      if (bossDist < 0.7 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    // === 旋轉哨兵：固定位置，光束每秒旋轉約 1.2 弧度掃射 ===
    if (e.type === 'sentinel') {
      e.beamAng += 1.2 * dt;
      if (e.beamHitCd > 0) e.beamHitCd -= dt;
      let angDiff = Math.atan2(dy, dx) - e.beamAng;
      while (angDiff > Math.PI) angDiff -= Math.PI * 2;
      while (angDiff < -Math.PI) angDiff += Math.PI * 2;
      if (Math.abs(angDiff) <= 0.1 && distToPlayer <= 6.5 && e.beamHitCd <= 0 &&
          enemyHasLOS(e.x, e.y, player.x, player.y)) {
        e.beamHitCd = 0.5;
        damagePlayer(15, '旋轉哨兵光束');
      }
      continue;
    }

    // === 炸彈兵：追擊玩家，靠近點燃引信，到點爆炸（範圍傷害） ===
    if (e.type === 'bomber') {
      e.state = 'chase';
      if (e.lit) {
        e.fuseT -= dt;
        if (distToPlayer > 3.0) { e.lit = false; e.fuseT = -1; } // 玩家逃出→解除點燃
        else if (e.fuseT <= 0) {
          bomberExplode(e);
          e.state = 'dead';
          continue;
        }
      } else if (distToPlayer < 2.2) {
        e.lit = true; e.fuseT = 0.8; // 點燃閃爍
      }
      const ang = Math.atan2(dy, dx);
      e.dir = ang;
      const spd = e.speed * nightMult;
      const bmvx = Math.cos(ang) * spd * dt;
      const bmvy = Math.sin(ang) * spd * dt;
      if (enemyCanMove(e.x + bmvx, e.y)) e.x += bmvx;
      if (enemyCanMove(e.x, e.y + bmvy)) e.y += bmvy;
      const bTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (bTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, '炸彈兵');
      }
      continue;
    }

    // === v2.5：潛伏者 lurker ===
    // 平時幾乎隱形、緩慢巡邏；玩家距離 <2.5 格才「現身」並加速衝刺追擊；
    // 拉開到 >4.0 格後重新沉入隱形。無視線要求（潛伏者靠本體距離感測，
    // 否則會躲在暗處永遠無法反制——小地圖仍固定顯示其位置）。
    if (e.type === 'lurker') {
      const REVEAL_DIST = 2.5, UNREVEAL_DIST = 4.0;
      if (!e.revealed && distToPlayer < REVEAL_DIST) e.revealed = true;
      else if (e.revealed && distToPlayer > UNREVEAL_DIST) e.revealed = false;
      if (e.revealed) {
        // 現身：高速衝刺直撲玩家
        e.state = 'chase';
        const ang = Math.atan2(dy, dx);
        e.dir = ang;
        const spd = e.speed * 1.9 * nightMult; // 衝刺加速
        const lmvx = Math.cos(ang) * spd * dt;
        const lmvy = Math.sin(ang) * spd * dt;
        if (enemyCanMove(e.x + lmvx, e.y)) e.x += lmvx;
        if (enemyCanMove(e.x, e.y + lmvy)) e.y += lmvy;
      } else {
        // 隱形巡邏：極緩慢漂移，定時隨機換向
        e.state = 'patrol';
        e.patrolT -= dt;
        if (e.patrolT <= 0) { e.dir = Math.random() * Math.PI * 2; e.patrolT = 2.0 + Math.random() * 2.0; }
        const spd = e.speed * 0.35 * nightMult;
        const lmvx = Math.cos(e.dir) * spd * dt;
        const lmvy = Math.sin(e.dir) * spd * dt;
        if (enemyCanMove(e.x + lmvx, e.y)) e.x += lmvx;
        else e.patrolT = 0;
        if (enemyCanMove(e.x, e.y + lmvy)) e.y += lmvy;
        else e.patrolT = 0;
      }
      // 接觸傷害
      const lTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (lTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    // === v2.5：治療術士 healer ===
    // 不主動攻擊，固定站位；每 3 秒為半徑 4 內「最弱」友軍回 20 HP（綠色治療投射物視覺）。
    // 被打死後全團沉默 5 秒（silenceT 由 killEnemy 設定，期間含治療在內的特殊技能全數停用）。
    if (e.type === 'healer') {
      e.state = 'idle';
      e.healT -= dt;
      if (e.healT <= 0 && silenceT <= 0) {
        // 找半徑 4 內 HP 比例最低的友軍（不含自己、不含已死、不含滿血）
        let target = null, worstRatio = 1.0;
        for (const o of enemies) {
          if (o === e || o.state === 'dead') continue;
          if (Math.hypot(o.x - e.x, o.y - e.y) > 4) continue;
          const ratio = o.hp / o.maxHp;
          if (ratio < worstRatio) { worstRatio = ratio; target = o; }
        }
        if (target && worstRatio < 1.0) {
          e.healT = 3;
          target.hp = Math.min(target.maxHp, target.hp + 20);
          // 綠色治療粒子流（從術士飄向目標）
          for (let k = 0; k < 10; k++) {
            const t = k / 10;
            spawnParticle(e.x + (target.x - e.x) * t, e.y + (target.y - e.y) * t,
              0.4, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6,
              (Math.random() - 0.5) * 0.5, 0.4, [120, 255, 150], 2);
          }
        } else {
          e.healT = 1; // 沒人可補，1 秒後再檢查
        }
      }
      // 被摸到也會撞人（極弱）
      const hTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (hTouch < 0.5 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, '治療術士');
      }
      continue;
    }

    /* v3.0：echo 迴聲巫妖——遠程型，每 6 秒在自身旁生成 1 隻分身(clone) */
    if (e.type === 'echo') {
      e.state = 'idle';
      e.cloneT -= dt;
      if (e.cloneT <= 0 && silenceT <= 0) {
        e.cloneT = 6;
        // v3.0：最多嘗試 8 個角度找可行走落點（迷宮牆多，避免单次落空）
        let sx = 0, sy = 0, placed = false;
        for (let tries = 0; tries < 8 && !placed; tries++) {
          const ang = Math.random() * Math.PI * 2;
          sx = e.x + Math.cos(ang) * 0.8; sy = e.y + Math.sin(ang) * 0.8;
          placed = enemyCanMove(sx, sy);
        }
        if (placed) {
          const cl = makeEnemyOfType('clone', { x: sx - 0.5, y: sy - 0.5 });
          cl.state = 'chase';
          enemies.push(cl);
          spawnParticle(sx, sy, 0.4, 0, 0, 0, 0.5, [180, 140, 255], 3);
        }
      }
      const ecTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (ecTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    /* v3.0：miner 地雷蟲——緩慢追蹤，玩家 ≤3 格時停頓 0.8s 埋尖刺後死亡 */
    if (e.type === 'miner') {
      if (e.burying > 0) {
        // 埋設中：停頓，最後 0.5 秒地面閃爍警示
        e.burying -= dt;
        if (e.burying > 0 && e.burying <= 0.5 && Math.random() < 0.5) {
          spawnParticle(e.x, e.y, 0.1, (Math.random()-0.5)*0.5, (Math.random()-0.5)*0.5, 0.3, 0.25, [255,120,80], 2);
        }
        if (e.burying <= 0) {
          const cx = Math.floor(e.x), cy = Math.floor(e.y);
          // 僅空地格埋設；不覆蓋既有尖刺/牆/門/欄杆/冰/崩落；全圖上限 4 顆
          if (minerPlacedCount < MINER_SPIKE_LIMIT && mapAt(cx, cy) === TILE_EMPTY) {
            MAP[cy][cx] = TILE_SPIKE;
            minerPlacedCount++;
            currentMapVersion++;
            spawnParticle(e.x, e.y, 0.1, 0, 0, 0, 0.4, [255, 90, 90], 3);
          }
          e.state = 'dead'; // 埋設後死亡（無掉落、計擊殺）
          killEnemy(e);
        }
        continue;
      }
      e.state = 'chase';
      const ang = Math.atan2(dy, dx);
      e.dir = ang;
      const spd = e.speed * nightMult;
      const mvx = Math.cos(ang) * spd * dt, mvy = Math.sin(ang) * spd * dt;
      if (enemyCanMove(e.x + mvx, e.y)) e.x += mvx;
      if (enemyCanMove(e.x, e.y + mvy)) e.y += mvy;
      if (distToPlayer <= 3.0 && minerPlacedCount < MINER_SPIKE_LIMIT) e.burying = 0.8;
      const mnTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (mnTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    /* v4.0：lancer 盾槍兵——方向性護盾。chase 時持續面向玩家、緩步直推、不橫移；
       煙霧（smokeT>0）或失去視線時退回緩慢隨機巡邏。接觸傷害維持 18。 */
    if (e.type === 'lancer') {
      const lSee = smokeT <= 0 && distToPlayer < seeRange && enemyHasLOS(e.x, e.y, player.x, player.y);
      if (lSee) {
        e.state = 'chase';
        const ang = Math.atan2(dy, dx);
        e.dir = ang; // 持續面向玩家
        const spd = e.speed * nightMult;
        const mvx = Math.cos(ang) * spd * dt;
        const mvy = Math.sin(ang) * spd * dt;
        if (enemyCanMove(e.x + mvx, e.y)) e.x += mvx;
        if (enemyCanMove(e.x, e.y + mvy)) e.y += mvy;
      } else {
        e.state = 'patrol';
        e.patrolT -= dt;
        if (e.patrolT <= 0) { e.dir = Math.random() * Math.PI * 2; e.patrolT = 2 + Math.random() * 2; }
        const spd = e.speed * 0.4 * nightMult;
        if (enemyCanMove(e.x + Math.cos(e.dir) * spd * dt, e.y)) e.x += Math.cos(e.dir) * spd * dt;
        else e.patrolT = 0;
        if (enemyCanMove(e.x, e.y + Math.sin(e.dir) * spd * dt)) e.y += Math.sin(e.dir) * spd * dt;
        else e.patrolT = 0;
      }
      const lTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (lTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    /* v5.0：wraith 相位幽靈——緩步直追玩家，每 4-6 秒朝玩家方向閃現 2-3 格。
       閃現前 0.5 秒以 hitFlash 白閃提示（沿用既有機制）；找不到落點就放棄本次閃現（不硬傳）。 */
    if (e.type === 'wraith') {
      e.state = 'chase';
      e.blinkT -= dt;
      // 閃現前 0.5 秒：hitFlash 白閃預告
      if (e.blinkT <= 0.5 && e.blinkT > 0) e.hitFlash = Math.max(e.hitFlash, 0.1);
      if (e.blinkT <= 0) {
        // 以 wraith 自身為基點、朝玩家方向 ±70° 扇區掃 8 個角度，距離 2~3 格隨機（沿用 echo 分身落點搜尋）
        let sx = e.x, sy = e.y, placed = false;
        const baseAng = Math.atan2(dy, dx);
        for (let tries = 0; tries < 8 && !placed; tries++) {
          const ang = baseAng + (Math.random() - 0.5) * 1.4;
          const dist = 2 + Math.random(); // 2~3 格
          sx = e.x + Math.cos(ang) * dist;
          sy = e.y + Math.sin(ang) * dist;
          const dToP = Math.hypot(player.x - sx, player.y - sy);
          placed = enemyCanMove(sx, sy) && dToP > 0.9;
        }
        if (placed) {
          // 閃現：出/入各 1 顆粒子（共 2 顆走 spawnParticle）
          spawnParticle(e.x, e.y, 0.5, 0, 0, 0, 0.5, [110, 105, 190], 3);
          e.x = sx; e.y = sy;
          spawnParticle(e.x, e.y, 0.5, 0, 0, 0, 0.5, [110, 105, 190], 3);
          // 落點直接貼到玩家身上（≤0.7 格）→ 標記本局曾被閃現貼身
          if (Math.hypot(player.x - e.x, player.y - e.y) <= 0.7) runWraithBlinkTouched = true;
          e.blinkT = 4 + Math.random() * 2; // 下次閃現 4-6 秒後
        } else {
          e.blinkT = 1.0; // 找不到可行走落點：1 秒後重試，不硬傳
        }
      }
      // 一般追擊移動（緩步 1.2）
      const ang = Math.atan2(dy, dx);
      e.dir = ang;
      const spd = e.speed * nightMult;
      const wmvx = Math.cos(ang) * spd * dt;
      const wmvy = Math.sin(ang) * spd * dt;
      if (enemyCanMove(e.x + wmvx, e.y)) e.x += wmvx;
      if (enemyCanMove(e.x, e.y + wmvy)) e.y += wmvy;
      const wTouch = Math.hypot(player.x - e.x, player.y - e.y);
      if (wTouch < 0.55 && e.attackCd <= 0) {
        e.attackCd = 1.0;
        damagePlayer(e.touchDmg, enemyDeathName(e));
      }
      continue;
    }

    // 偵測玩家：距離 < seeRange 且有視線（夜晚提升、蹲下壓低）
    let canSee = distToPlayer < seeRange && enemyHasLOS(e.x, e.y, player.x, player.y);
    // v7.0：潛入模式視野錐——巡邏中背對玩家方向不算看見（已追擊者維持既有追丟規則）
    if (canSee && settings.stealthMode && e.state !== 'chase') {
      const angToP = Math.atan2(dy, dx);
      let diff = angToP - (typeof e.dir === 'number' ? e.dir : 0);
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) > STEALTH_CONE_HALF) canSee = false;
    }
    // v4.0：煙霧彈生效期間，一般敵人失去對玩家的主動視線（接觸傷害仍可）
    if (smokeT > 0) { canSee = false; e.state = (e.state === 'chase' && distToPlayer > seeRange + 3) ? 'patrol' : e.state; }

    if (e.state === 'patrol') {
      if (canSee) e.state = 'chase';
    } else if (e.state === 'chase') {
      // 追丟了（距離太遠或無視線）回到巡邏
      if (distToPlayer > seeRange + 3) e.state = 'patrol';
    }

    let mvx = 0, mvy = 0;
    if (e.state === 'chase') {
      let ang = Math.atan2(dy, dx);
      // shooter：保持距離，太遠靠近、太遠太近退卻，並射擊
      if (e.type === 'shooter') {
        const desired = 4.5;
        if (distToPlayer < desired - 1) ang = ang + Math.PI; // 後退
        else if (distToPlayer > desired + 1) ang = ang;     // 靠近
        else ang = ang + Math.PI / 2;                       // 橫移
        e.shootT -= dt;
        if (e.shootT <= 0 && distToPlayer < 9 && canSee && silenceT <= 0) {
          e.shootT = 2.2 * shootCdMult;
          spawnProjectile(
            e.x, e.y, Math.atan2(dy, dx),
            5.0, 15, [180, 80, 255],
            3.0, false
          );
        }
      }
      mvx = Math.cos(ang) * e.speed * nightMult * dt;
      mvy = Math.sin(ang) * e.speed * nightMult * dt;
      e.dir = ang;
    } else {
      // 巡邏：先依 e.dir 算當幀位移；patrolT 歸零（計時到或撞牆）才換向
      mvx = Math.cos(e.dir) * e.speed * nightMult * 0.6 * dt;
      mvy = Math.sin(e.dir) * e.speed * nightMult * 0.6 * dt;
      e.patrolT -= dt;
      if (e.patrolT <= 0) {
        e.dir = Math.random() * Math.PI * 2;
        e.patrolT = 1.5 + Math.random() * 2;
        mvx = Math.cos(e.dir) * e.speed * nightMult * 0.6 * dt;
        mvy = Math.sin(e.dir) * e.speed * nightMult * 0.6 * dt;
      }
    }

    // 嘗試移動（軸分開，碰到牆就停該軸）
    if (enemyCanMove(e.x + mvx, e.y)) e.x += mvx;
    else if (e.state === 'patrol') e.patrolT = 0;
    if (enemyCanMove(e.x, e.y + mvy)) e.y += mvy;
    else if (e.state === 'patrol') e.patrolT = 0;

    // 接觸玩家造成傷害（移動後重新算距離，避免用移動前的舊距離誤判）
    const touchDist = Math.hypot(player.x - e.x, player.y - e.y);
    const touchRange = e.type === 'tank' ? 0.7 : 0.55;
    if (touchDist < touchRange && e.attackCd <= 0) {
      e.attackCd = 1.0;
      damagePlayer(e.touchDmg || (e.type === 'chaser' ? 20 : 10), enemyDeathName(e));
    }
  }
}

// 敵人類型 → 中文名稱（用於死亡原因）
function enemyDeathName(e) {
  const t = (typeof e === 'string') ? e : e.type; // 向後相容：允許直接傳 type 字串
  let name;
  switch (t) {
    case 'boss': name = '迷宮守護者 (Boss)'; break;
    case 'shooter': name = '遠程射手'; break;
    case 'tank': name = '裝甲坦克'; break;
    case 'swarm': name = '蟲群 (Swarm)'; break;
    case 'bomber': name = '炸彈兵'; break;
    case 'sentinel': name = '旋轉哨兵'; break;
    case 'splitter': name = '分裂體'; break;
    case 'lurker': name = '潛伏者'; break;
    case 'healer': name = '治療術士'; break;
    // v3.0：新敵人中文名稱
    case 'echo': name = '迴聲巫妖'; break;
    case 'clone': name = '迴聲分身'; break;
    case 'miner': name = '地雷蟲'; break;
    case 'lancer': name = '盾槍兵'; break; // v4.0
    case 'goblin': name = '寶箱哥布林'; break; // v4.0
    case 'wraith': name = '相位幽靈'; break; // v5.0
    case 'chaser':
    default: name = '追蹤者'; break;
  }
  // v6.0：獵殺模式精英——名稱加前綴
  if (typeof e !== 'string' && e && e.isElite) name = '精英' + name;
  return name;
}
