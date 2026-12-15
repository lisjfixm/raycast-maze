// ============================================================
//  道具欄（有怪模式）：護盾 / 手雷 / 炮彈
// ============================================================
function updateItemBar() {
  const shieldBtn = document.getElementById('item-shield');
  const grenadeBtn = document.getElementById('item-grenade');
  const cannonBtn = document.getElementById('item-cannon');
  if (!shieldBtn) return;
  document.getElementById('item-shield-count').textContent = itemInv.shield;
  document.getElementById('item-grenade-count').textContent = itemInv.grenade;
  document.getElementById('item-cannon-count').textContent = itemInv.cannon;
  shieldBtn.style.display = itemInv.shield > 0 ? '' : 'none';
  grenadeBtn.style.display = itemInv.grenade > 0 ? '' : 'none';
  cannonBtn.style.display = itemInv.cannon > 0 ? '' : 'none';
  // v3.0：冰霜手雷 / 回溯捲軸計數
  const fgBtn = document.getElementById('item-frostgrenade');
  const rcBtn = document.getElementById('item-recall');
  if (fgBtn) {
    document.getElementById('item-frostgrenade-count').textContent = itemInv.frostGrenade;
    fgBtn.style.display = itemInv.frostGrenade > 0 ? '' : 'none';
  }
  if (rcBtn) {
    document.getElementById('item-recall-count').textContent = itemInv.recall;
    rcBtn.style.display = itemInv.recall > 0 ? '' : 'none';
  }
  // v4.0：煙霧彈格（動態建立，重用既有 item-btn 樣式；若 C 代理已加靜態 DOM 則直接沿用）
  let smokeBtn = document.getElementById('item-smoke');
  if (!smokeBtn) {
    const bar = document.getElementById('item-bar');
    if (bar) {
      smokeBtn = document.createElement('button');
      smokeBtn.id = 'item-smoke';
      smokeBtn.className = 'item-btn';
      smokeBtn.title = '煙霧彈：產生 5 秒煙霧，敵人失去視線不再主動追蹤（數字鍵 6）';
      smokeBtn.innerHTML = '<span class="item-name">煙霧</span><span class="item-count" id="item-smoke-count">0</span>';
      smokeBtn.addEventListener('pointerdown', (ev) => { ev.preventDefault(); useSmokeBomb(); });
      bar.appendChild(smokeBtn);
    }
  }
  if (smokeBtn) {
    const scnt = document.getElementById('item-smoke-count');
    if (scnt) scnt.textContent = itemInv.smoke;
    smokeBtn.style.display = itemInv.smoke > 0 ? '' : 'none';
  }
}

// 護盾：5 秒免疫傷害
function useShieldItem() {
  if (itemInv.shield <= 0) return;
  itemInv.shield--;
  runUsedItems.add('shield');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  shieldImmuneT = 5;
  updateItemBar();
  updateBuffsHUD();
  spawnParticle(player.x, player.y, 0.6, 0, 0, 1, 0.9, [120, 200, 255], 3);
  if (!autoPlay) showToast('護盾啟動：5 秒免疫傷害！');
  playItemPickup('shield');
}

// 手雷：玩家前方一定空間爆炸，高額範圍傷害
function useGrenadeItem() {
  if (itemInv.grenade <= 0) return;
  itemInv.grenade--;
  runUsedItems.add('grenade');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  updateItemBar();
  const bx = player.x + Math.cos(player.dir) * 2.5;
  const by = player.y + Math.sin(player.dir) * 2.5;
  boomAt(bx, by, 3.5, 120, [255, 140, 40]);
  playItemPickup('grenade');
  // v2.4：自動遊玩 AI 每丟一顆手雷就跳 toast 會洗版，加 autoPlay 守衛
  if (!autoPlay) showToast('手雷引爆！');
}

// 炮彈：開啟地圖瞄準
function useCannonItem() {
  if (cannonAiming) return; // v2.6：瞄準模式中重入防護
  if (itemInv.cannon <= 0) return;
  runUsedItems.add('cannon');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  cannonAiming = true;
  // 退出 pointer lock，讓玩家能用滑鼠點選地圖
  if (document.pointerLockElement) document.exitPointerLock();
  document.getElementById('cannon-aim').style.display = 'flex';
  renderCannonAim();
  playItemPickup('cannon');
}

// v3.0：冰霜手雷——朝前方拋出，落地半徑 3 格敵人凍結 2 秒（Boss 免疫）
function useFrostGrenade() {
  if (itemInv.frostGrenade <= 0) return;
  itemInv.frostGrenade--;
  runUsedItems.add('frost_grenade');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  updateItemBar();
  const bx = player.x + Math.cos(player.dir) * 2.5;
  const by = player.y + Math.sin(player.dir) * 2.5;
  for (let i = 0; i < 30; i++) {
    const ang = Math.random() * Math.PI * 2, spd = 0.5 + Math.random() * 1.5;
    spawnParticle(bx, by, 0.3 + Math.random() * 0.4, Math.cos(ang) * spd, Math.sin(ang) * spd, 0, 0.5 + Math.random() * 0.4, [150, 210, 255], 3);
  }
  let froze = 0;
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    if (e.type === 'boss') continue; // Boss 免疫凍結
    if (Math.hypot(e.x - bx, e.y - by) <= 3) {
      e.freezeT = 2; // 已凍結不疊加，直接重置為 2 秒
      froze++;
    }
  }
  if (froze > 0) {
    stats.frozenTotal = (stats.frozenTotal || 0) + froze;
    if (stats.frozenTotal >= 30) unlockAchievement('frost_master');
  }
  playItemPickup('shield');
  if (!autoPlay) showToast('冰霜手雷！半徑 3 格敵人凍結 2 秒');
}

// v4.0：煙霧彈——全域 5 秒煙霧，敵人失去主動視線（接觸傷害仍可）
function useSmokeBomb() {
  if (itemInv.smoke <= 0) return;
  if (playerDead || gameWon || paused) return;
  itemInv.smoke--;
  runUsedItems.add('smoke_bomb');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  runSmokeUsed++;
  if (runSmokeUsed >= 10) unlockAchievement('smoke_master');
  smokeT = 5;
  updateItemBar();
  for (let i = 0; i < 20; i++) {
    const ang = Math.random() * Math.PI * 2, rad = Math.random() * 1.2;
    spawnParticle(player.x + Math.cos(ang) * rad, player.y + Math.sin(ang) * rad,
      0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0,
      0.8 + Math.random() * 0.5, [150, 150, 150], 3.5);
  }
  if (!autoPlay) showToast('煙霧彈！5 秒內敵人失去對你的視線');
  playItemPickup('shield');
}

// v3.0：回溯捲軸——立即回到最後一個寶石檢查點，消耗 1
function useRecallScroll() {
  if (itemInv.recall <= 0) return;
  if (!checkpoint || !isWalkable(mapAt(Math.floor(checkpoint.x), Math.floor(checkpoint.y)))) {
    if (!autoPlay) showToast('尚無寶石檢查點，無法回溯');
    return;
  }
  const lowHp = (player.hp / player.maxHp) < 0.25;
  itemInv.recall--;
  runUsedItems.add('recall_scroll');
  if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  player.x = checkpoint.x;
  player.y = checkpoint.y;
  clearProjectiles();
  updateItemBar();
  if (lowHp) {
    stats.recallLowCount = (stats.recallLowCount || 0) + 1;
    if (stats.recallLowCount >= 3) unlockAchievement('recall_escape');
  }
  spawnParticle(player.x, player.y, 0.5, 0, 0, 0, 0.6, [200, 180, 255], 3);
  if (!autoPlay) showToast('回溯至寶石檢查點');
  playItemPickup('scroll');
}

function hideCannonAim() {
  cannonAiming = false;
  document.getElementById('cannon-aim').style.display = 'none';
  // 關閉後若仍在遊戲中，恢復滑鼠鎖定
  if (gameStarted && !paused && !playerDead && !gameWon && !isMobile) safeRequestPointerLock();
}

// 炮彈瞄準層：半透明小地圖，只畫地圖輪廓 + 玩家位置與指向（不顯示怪物）
function renderCannonAim() {
  const cv = document.getElementById('cannon-canvas');
  const g = cv.getContext('2d');
  const cw = 640, ch = Math.max(300, Math.round(640 * MAP_H / MAP_W));
  cv.width = cw; cv.height = ch;
  g.fillStyle = 'rgba(8,12,24,0.88)';
  g.fillRect(0, 0, cw, ch);
  const cell = Math.min(cw / MAP_W, ch / MAP_H);
  const ox = (cw - cell * MAP_W) / 2, oy = (ch - cell * MAP_H) / 2;
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const v = MAP[y][x];
      if (v === 0) continue;
      g.fillStyle = v === TILE_DOOR ? 'rgba(120,200,255,0.55)'
        : v === TILE_BARS ? 'rgba(255,180,60,0.5)'
        : v === TILE_SPIKE ? 'rgba(255,90,90,0.5)'
        : v === TILE_BOOST ? 'rgba(255,170,60,0.45)' // v5.0：加速地板琥珀
        : 'rgba(140,150,170,0.85)';
      g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }
  // 玩家位置（綠點）
  const px = ox + player.x * cell, py = oy + player.y * cell;
  g.fillStyle = '#4f4';
  g.beginPath();
  g.arc(px, py, Math.max(5, cell * 0.45), 0, Math.PI * 2);
  g.fill();
  // 玩家指向（箭頭）
  const al = Math.max(10, cell * 1.4);
  const ax2 = px + Math.cos(player.dir) * al, ay2 = py + Math.sin(player.dir) * al;
  g.strokeStyle = '#fff';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(px, py);
  g.lineTo(ax2, ay2);
  g.stroke();
  g.fillStyle = '#fff';
  g.beginPath();
  const ah = Math.max(5, cell * 0.4);
  g.save();
  g.translate(ax2, ay2);
  g.rotate(player.dir);
  g.beginPath();
  g.moveTo(ah, 0);
  g.lineTo(-ah * 0.6, -ah * 0.6);
  g.lineTo(-ah * 0.6, ah * 0.6);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.75)';
  g.font = '12px sans-serif';
  g.fillText('玩家', px + 8, py - 8);
}

// 炮彈發射到指定世界座標，1 秒後大範圍爆炸
function fireCannonAt(wx, wy) {
  if (itemInv.cannon <= 0) return; // v2.6：彈藥防護，避免被扣成負數
  itemInv.cannon--;
  updateItemBar();
  cannonTargets.push({ x: wx, y: wy, t: 1.0 });
  spawnParticle(wx, wy, 0.5, 0, 0, 0.6, 0.9, [255, 110, 50], 4);
  if (!autoPlay) showToast('炮彈發射！1 秒後爆炸');
}

// 範圍爆炸：粒子 + 對半徑內敵人造成傷害
function boomAt(x, y, radius, damage, color) {
  for (let i = 0; i < 46; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 0.6 + Math.random() * 2.2;
    spawnParticle(x, y, 0.3 + Math.random() * 0.5,
      Math.cos(ang) * spd, Math.sin(ang) * spd, (Math.random() - 0.4) * 1.6,
      0.4 + Math.random() * 0.4, color, 3 + Math.random() * 2.5);
  }
  let kills = 0; // v2.5：回傳本次爆炸擊殺數（供 cannon_triple 成就判定）
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    if (Math.hypot(e.x - x, e.y - y) <= radius) {
      e.hp -= damage;
      e.hitFlash = 0.2;
      if (e.hp <= 0) { killEnemy(e); kills++; }
    }
  }
  playItemPickup('grenade');
  return kills;
}

// 更新炮彈落點倒數與爆炸
function updateCannonTargets(dt) {
  for (let i = cannonTargets.length - 1; i >= 0; i--) {
    const ct = cannonTargets[i];
    ct.t -= dt;
    // 落點預告粒子（持續上升）
    if (Math.random() < 0.4) spawnParticle(ct.x, ct.y, 0.2, 0, 0, 0.5, 0.5, [255, 120, 40], 3);
    if (ct.t <= 0) {
      cannonTargets.splice(i, 1);
      const boomKills = boomAt(ct.x, ct.y, 6, 200, [255, 80, 30]);
      // v2.5：單次炮彈爆炸擊殺 ≥3 隻敵人 → cannon_triple 成就
      if (boomKills >= 3) unlockAchievement('cannon_triple');
    }
  }
}

// 道具按鈕綁定（桌面 click / 移動端 pointer）
function bindItemBtns() {
  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
  };
  bind('item-shield', () => useShieldItem());
  bind('item-grenade', () => useGrenadeItem());
  bind('item-cannon', () => useCannonItem());
  bind('item-frostgrenade', () => useFrostGrenade()); // v3.0
  bind('item-recall', () => useRecallScroll());       // v3.0
  // 炮彈瞄準層：點擊畫布選落點
  const cc = document.getElementById('cannon-canvas');
  cc.addEventListener('click', (e) => {
    if (!cannonAiming) return;
    const rect = cc.getBoundingClientRect();
    const sx = (e.clientX - rect.left) / rect.width * cc.width;
    const sy = (e.clientY - rect.top) / rect.height * cc.height;
    const cell = Math.min(cc.width / MAP_W, cc.height / MAP_H);
    const ox = (cc.width - cell * MAP_W) / 2, oy = (cc.height - cell * MAP_H) / 2;
    const wx = (sx - ox) / cell, wy = (sy - oy) / cell;
    if (wx < 0 || wy < 0 || wx >= MAP_W || wy >= MAP_H) return;
    hideCannonAim();
    fireCannonAt(wx, wy);
  });
}
bindItemBtns();

// v7.0：塔防觸控鈕接線（HTML 結構由 UI 代理提供；非塔防模式下 handler 內部防護不作用）
function bindTdTouchButtons() {
  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (!el || el.dataset.tdBound) return;
    el.dataset.tdBound = '1';
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
  };
  bind('td-btn-gun', () => { if (settings.towerDefense) { tdSelectedTower = 1; if (!autoPlay) showToast('已選：火槍塔'); } });
  bind('td-btn-ice', () => { if (settings.towerDefense) { tdSelectedTower = 2; if (!autoPlay) showToast('已選：冰凍塔'); } });
  bind('td-btn-cannon', () => { if (settings.towerDefense) { tdSelectedTower = 3; if (!autoPlay) showToast('已選：砲塔'); } });
  bind('td-btn-place', () => tdTryPlaceAtCandidate());
}
bindTdTouchButtons();
window.addEventListener('load', bindTdTouchButtons);
setTimeout(bindTdTouchButtons, 300);

// 數字鍵快捷使用道具（1 護盾 / 2 手雷 / 3 炮彈）
document.addEventListener('keydown', (e) => {
  if (cannonAiming) {
    if (e.key === 'Escape' || e.key === 'Esc') {
      hideCannonAim();
      e.preventDefault();
      e.stopImmediatePropagation(); // 避免同時觸發暫停
    }
    return;
  }
  if (!gameStarted || playerDead || gameWon || paused) return;
  // v5.1：+/− 切換遊戲倍速（AI 觀看用）
  if (e.key === '+' || e.key === '=') {
    const i = SPEED_OPTIONS.indexOf(gameSpeedMult);
    gameSpeedMult = SPEED_OPTIONS[Math.min(SPEED_OPTIONS.length - 1, i + 1)];
    const ssEl = document.getElementById('speed-select'); if (ssEl) ssEl.value = gameSpeedMult;
    showSpeedToast();
    return;
  }
  if (e.key === '-' || e.key === '_') {
    const i = SPEED_OPTIONS.indexOf(gameSpeedMult);
    gameSpeedMult = SPEED_OPTIONS[Math.max(0, i - 1)];
    const ssEl = document.getElementById('speed-select'); if (ssEl) ssEl.value = gameSpeedMult;
    showSpeedToast();
    return;
  }
  // v6.0：塔防模式——1/2/3 選塔型（覆蓋道具快捷鍵）
  if (settings.towerDefense && gameStarted && !playerDead && !gameWon) {
    if (e.key === '1') { tdSelectedTower = 1; showToast('已選：火槍塔'); return; }
    if (e.key === '2') { tdSelectedTower = 2; showToast('已選：冰凍塔'); return; }
    if (e.key === '3') { tdSelectedTower = 3; showToast('已選：砲塔'); return; }
    if (e.key === 'f' || e.key === 'F') {
      // 在玩家面向格（其次鄰格）放置；失敗給明確原因
      tdTryPlaceAtCandidate();
      return;
    }
  }
  if (e.key === '1') useShieldItem();
  else if (e.key === '2') useGrenadeItem();
  else if (e.key === '3') useCannonItem();
  else if (e.key === '4') useFrostGrenade(); // v3.0
  else if (e.key === '5') useRecallScroll();  // v3.0
  else if (e.key === '6') useSmokeBomb(); // v4.0 煙霧彈
});

// 道具拾取
function checkItems() {
  for (const it of items) {
    if (it.collected) continue;
    const d = Math.sqrt((player.x - it.x) ** 2 + (player.y - it.y) ** 2);
    if (d < 0.5) {
      it.collected = true;
      applyItem(it.type);
      playItemPickup(it.type);
      const colMap = { health: [255,80,80], speed: [80,160,255], shield: [200,220,255], star: [255,220,80], crystal: [80,200,255], xpgem: [255,215,60], maxup: [255,60,120], reveal: [200,120,255], grenade: [255,140,40], cannon: [255,70,70], scroll: [220,200,255], charm: [120,255,180], clair: [120,255,200], warhorn: [255,170,60], frost_grenade: [150,220,255], recall_scroll: [200,180,230], smoke_bomb: [150,150,160] };
      spawnParticle(it.x, it.y, 0.5, 0, 0, 1.2, 0.5, colMap[it.type] || [255,255,255], 2);
      runItemTypes.add(it.type);
      stats.totalItemsPicked++;
      saveStats();
    }
  }
}

// 套用道具效果
function applyItem(type) {
  if (type === 'health') {
    player.hp = Math.min(player.maxHp, player.hp + 30);
    updateHpHUD();
    showToast('回復 30 HP');
  } else if (type === 'speed') {
    buffs.speed = 10;
    showToast('加速藥水！');
  } else if (type === 'shield') {
    itemInv.shield++;
    updateItemBar();
    showToast('獲得護盾！點擊道具欄「護盾」使用（5 秒免疫）');
  } else if (type === 'grenade') {
    itemInv.grenade++;
    updateItemBar();
    showToast('獲得手雷！點擊道具欄「手雷」朝前方引爆');
  } else if (type === 'cannon') {
    itemInv.cannon++;
    updateItemBar();
    showToast('獲得炮彈！點擊道具欄「炮彈」開啟地圖瞄準');
  } else if (type === 'star') {
    buffs.invincible = 5;
    showToast('無敵星星！');
  } else if (type === 'crystal') {
    playerAmmo += 3;
    updateAmmoHUD();
    showToast('獲得 3 發能量彈（按 E 發射）');
    stats.totalCrystals = (stats.totalCrystals || 0) + 1;
    setAchProgress('crystal_collector', stats.totalCrystals);
    if (stats.totalCrystals >= 5) unlockAchievement('crystal_collector');
    saveStats();
  } else if (type === 'xpgem') {
    gainXP(50);
    showToast('獲得 50 XP');
  } else if (type === 'maxup') {
    player.maxHp += 20;
    player.hp += 20;
    updateHpHUD();
    showToast('最大 HP +20！');
  } else if (type === 'reveal') {
    revealTimer = 10;   // 小地圖短暫揭露所有敵人
    showToast('地圖卷軸：敵人位置顯示 10 秒！');
  } else if (type === 'clair') {
    // v3.3：透視藥水——8 秒內小地圖標示未收集寶石位置（不分難度）
    clairTimer = 8;
    runUsedItems.add('clair');
    if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
    stats.clairUsed = (stats.clairUsed || 0) + 1;
    setAchProgress('clair_10', stats.clairUsed);
    unlockAchievement('clair_first');
    if (stats.clairUsed >= 10) unlockAchievement('clair_10');
    saveStats();
    showToast('透視藥水：未收集寶石位置顯示 8 秒！');
  } else if (type === 'scroll') {
    // v2.5：閃電卷軸——拾取即施放，半徑 5 格內所有敵人 80 傷害＋0.5 秒硬直
    castLightning();
    runUsedItems.add('scroll');
    if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
  } else if (type === 'charm') {
    // v2.5：護符——裝備於身，下次受傷時自動消耗並無敵 2 秒
    buffs.charm = true;
    showToast('獲得護符！下次受傷將自動抵擋並無敵 2 秒');
  } else if (type === 'frost_grenade') {
    // v3.0：冰霜手雷——庫存式戰鬥道具（數字鍵 4）
    itemInv.frostGrenade++;
    updateItemBar();
    showToast('獲得冰霜手雷！數字鍵 4 朝前方拋出，凍結半徑 3 格敵人');
  } else if (type === 'recall_scroll') {
    // v3.0：回溯捲軸——庫存式道具（數字鍵 5），回到寶石檢查點
    itemInv.recall++;
    updateItemBar();
    showToast('獲得回溯捲軸！數字鍵 5 回到最後寶石檢查點');
  } else if (type === 'smoke_bomb') {
    // v4.0：煙霧彈——庫存式戰鬥道具（數字鍵 6），產生 5 秒煙霧破壞敵人視線
    itemInv.smoke++;
    updateItemBar();
    showToast('獲得煙霧彈！數字鍵 6 釋放煙霧，5 秒內敵人失去對你的視線');
  } else if (type === 'warhorn') {
    // v5.0：戰爭號角——拾取即生效，8 秒內近戰/彈幕傷害 ×1.5（對 Boss 彈幕加成減半）
    buffs.warhorn = 8;
    runUsedItems.add('warhorn');
    if (runUsedItems.size >= 5) unlockAchievement('item_all5'); // v5.0
    stats.warhornUsed = (stats.warhornUsed || 0) + 1;
    setAchProgress('warhorn_10', stats.warhornUsed);
    if (stats.warhornUsed >= 10) unlockAchievement('warhorn_10');
    saveStats();
    showToast('戰爭號角！8 秒內傷害提升 50%！');
  }
  updateBuffsHUD();
}

// v2.5：閃電卷軸——白紫色電擊鏈，對半徑 5 內所有敵人造成 80 傷害＋0.5 秒硬直
function castLightning() {
  const R = 5, DMG = 80, STUN = 0.5;
  // 視覺：玩家位置放射狀白紫電光粒子
  for (let i = 0; i < 40; i++) {
    const ang = Math.random() * Math.PI * 2;
    const dist = Math.random() * R;
    spawnParticle(player.x + Math.cos(ang) * dist, player.y + Math.sin(ang) * dist,
      0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2,
      (Math.random() - 0.3) * 2.5, 0.35, [220, 200, 255], 2 + Math.random() * 1.5);
  }
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    if (Math.hypot(e.x - player.x, e.y - player.y) <= R) {
      e.hp -= DMG;
      e.hitFlash = 0.3;
      e.stunT = Math.max(e.stunT || 0, STUN);
      // 電擊命中閃電粒子
      for (let k = 0; k < 8; k++) {
        spawnParticle(e.x, e.y, 0.3, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3,
          (Math.random() - 0.3) * 2, 0.3, [230, 210, 255], 1.5);
      }
      if (e.hp <= 0) killEnemy(e);
    }
  }
  playItemPickup('scroll');
  showToast('閃電卷軸！半徑 5 格內敵人麻痺！');
}

// --- FPS ---
let lastTime = performance.now();
let frameCount = 0, fpsTime = 0;
const timerEl = document.getElementById('timer-hud');

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}

function loop(now) {
  const realDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  frameNow = now; // 快取給 render / minimap / lighting 使用

  // v5.1：AI 自動運行倍速。把 dt 拆成小步，避免高倍速單幀跳太多造成穿牆。
  // v7.0：倍速僅套用於自動遊玩；手動局 update 使用真實 dt，計時器維持真實時間
  const speedMult = (typeof gameSpeedMult !== 'undefined' && autoPlay) ? gameSpeedMult : 1;
  const effDt = realDt * speedMult;
  let steps = 1, subDt = effDt;
  if (speedMult > 1.001) {
    const SUB_STEP = 1 / 60;
    steps = Math.max(1, Math.ceil(effDt / SUB_STEP));
    subDt = effDt / steps;
  }

  if (gameStarted) {
    if (!paused) {
      for (let s = 0; s < steps; s++) update(subDt);
      updateParticles(effDt);
      // 終點持續生成金色光塵
      if (!gameWon) {
        endParticleTimer -= effDt;
        if (endParticleTimer <= 0) {
          spawnEndDust();
          endParticleTimer = 0.12;
        }
      }
      if (shakeTime > 0 && !settings.reduceMotion) shakeTime -= effDt;
    // 天氣更新
    if (!paused) updateWeather(effDt);
    // 步數統計：每移動約一格記一步
    if (stepAccum > 0.3) {
      stats.totalSteps++;
      if (stats.totalSteps >= 1000) unlockAchievement('steps_1000');
      stepAccum = 0;
    }
  }
  render();
  drawEnemyLights();
  drawWeapon();
  renderMinimap();
  updatePostFX();
  updateBossHUD();
  updateDamageDir(effDt); // v3.3：傷害方向弧形暗角衰減
  updateBuffsHUDTick(effDt); // v3.3：增益殘秒 0.1s 節流更新

    // 計時器更新（暫停與勝利時凍結）
    if (!paused && !gameWon) {
      gameElapsed = (performance.now() - gameStartTime) / 1000;
      // v5.0：寶石獵殺——限時倒數＋分數（沿用既有計時區，不新增 HUD）
      if (settings.gemHunter) {
        timerEl.textContent = '獵殺 ' + Math.max(0, Math.ceil(gemHunterT)) + 's　分數 ' + gemHunterScore;
      } else if (settings.timeAttack) {
        // v3.0：計時挑戰模式——秒錶＋個人最佳（該尺寸）
        const best = getBestTime();
        timerEl.textContent = formatTime(gameElapsed) + (best != null ? ' / 最佳 ' + formatTime(best) : '');
      } else {
        timerEl.textContent = formatTime(gameElapsed);
      }
    }

    // 更新終點方向與距離
    if (!gameWon) {
      const dx = END.x - player.x;
      const dy = END.y - player.y;
      const dist = Math.sqrt(dx*dx + dy*dy);
      const angleToEnd = Math.atan2(dy, dx);
      let relAngle = angleToEnd - player.dir;
      while (relAngle > Math.PI) relAngle -= Math.PI * 2;
      while (relAngle < -Math.PI) relAngle += Math.PI * 2;
      // v3.3：使用模組層快取參照，避免每幀 getElementById
      exitArrowEl.style.transform = `rotate(${relAngle}rad)`;
      exitArrowEl.classList.toggle('close', dist < 6);
      exitDistEl.textContent = dist.toFixed(1) + 'm';
    }
  }
  frameCount++;
  fpsTime += realDt;
  if (fpsTime >= 0.5) {
    const fps = Math.round(frameCount / fpsTime);
    fpsEl.textContent = `FPS: ${fps}`;
    recentFps = fps;
    frameCount = 0; fpsTime = 0;
    // 自適應品質
    if (settings.autoQuality && !isMobile) autoQualityAdjust(fps);
  }
  requestAnimationFrame(loop);
}

// --- 後處理效果（Canvas 覆蓋層色偏） ---
function updatePostFX() {
  const el = postfxOverlayEl; // v3.3：模組層快取
  if (!el) return;
  // 上帝視角下關閉後處理色偏，保持地圖可讀性
  if (godView) { el.style.opacity = 0; return; }
  if (!gameStarted || playerDead || gameWon) { el.style.opacity = 0; return; }
  if (settings.reduceMotion) { el.style.opacity = 0; return; }
  let bg = 'rgba(255,0,0,0)';
  // 受傷色偏：damageFlash 全畫面紅色
  if (damageFlash > 0) {
    bg = `rgba(200,0,0,${damageFlash * 0.5})`;
  }
  // 低血量脈動：HP<30% 邊緣紅色暈影（心跳節奏）
  const hpPct = player.hp / player.maxHp;
  if (hpPct < 0.3) {
    const beat = 0.5 + Math.sin(frameNow * 0.012) * 0.5;
    const a = (0.3 - hpPct) / 0.3 * (0.25 + beat * 0.25);
    bg = `radial-gradient(ellipse at center, rgba(255,0,0,0) 55%, rgba(200,0,0,${a}) 100%)`;
  }
  // v2.5：血月事件——全畫面紅色偏色疊層（置於最上層，不影響受傷/低血效果）
  if (bloodMoonActive) {
    const redLayer = `radial-gradient(ellipse at center, rgba(150,15,15,0.16) 0%, rgba(100,0,0,0.30) 100%)`;
    bg = redLayer + ', ' + bg;
  }
  // v3.0：日蝕——全屏藍紫濾鏡覆蓋層（與血月疊加不衝突）
  if (eclipseActive) {
    const eclLayer = `linear-gradient(rgba(90,80,180,0.22), rgba(60,50,140,0.28))`;
    bg = eclLayer + ', ' + bg;
  }
  // v5.0：豐收光環——全屏金暖色偏色（與日蝕/血月疊加不衝突）
  if (goldRushActive) {
    const grLayer = `radial-gradient(ellipse at center, rgba(255,210,90,0.16) 0%, rgba(255,160,40,0.22) 100%)`;
    bg = grLayer + ', ' + bg;
  }
  // v3.0：隕石雨開場紅框警示（前 1 秒全螢幕邊緣紅框）
  if (meteorWarnEdgeT > 0) {
    const edge = `radial-gradient(ellipse at center, rgba(255,0,0,0) 62%, rgba(220,30,30,0.45) 100%)`;
    bg = edge + ', ' + bg;
  }
  el.style.background = bg;
  el.style.opacity = 1;
}

// --- 自適應品質調整 ---
function autoQualityAdjust(fps) {
  if (autoQualityCooldown > 0) { autoQualityCooldown -= 0.5; return; }
  const order = ['low', 'medium', 'high'];
  let idx = order.indexOf(settings.renderQuality);
  if (idx < 0) idx = 1;
  if (fps > 55 && idx < order.length - 1) {
    idx++; settings.renderQuality = order[idx];
    autoQualityCooldown = 2;
    applySettings();
  } else if (fps < 35 && idx > 0) {
    idx--; settings.renderQuality = order[idx];
    autoQualityCooldown = 2;
    applySettings();
  }
  const resEl = document.getElementById('res-state');
  if (resEl) resEl.textContent = '解析度:' + settings.renderQuality;
}

// --- 鍵盤輸入 ---
document.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  // ESC：上帝視角 > 成就面板 > 教學覆蓋層 > 暫停
  if (k === 'escape') {
    if (godView) { toggleGodView(); return; }
    const achOv = document.getElementById('ach-overlay');
    if (achOv && achOv.style.display === 'flex') { if (typeof closeAchPanel === 'function') closeAchPanel(); return; }
    const tutOv = document.getElementById('tutorial-overlay');
    if (tutOv && tutOv.classList.contains('show')) return;
    if (gameStarted && !gameWon) togglePause();
    return;
  }
  keys[k] = true;
  if (k === 'm' && settings.difficulty !== 'nightmare' && gameStarted && !paused && !gameWon && !playerDead) { showMinimap = !showMinimap; updateMinimapVisibility(); }
  if (k === 'f' && gameStarted && !paused && !gameWon && !playerDead) { torchOn = !torchOn; if (torchOn) runTorchUsed = true; btnTorch.classList.toggle('active', torchOn); }
  // C：蹲下/潛行切換（速度半減、降低被敵人偵測距離）
  if (k === 'c' && gameStarted && !gameWon && !playerDead && !paused) { crouching = !crouching; document.body.classList.toggle('crouching', crouching); showToast(crouching ? '蹲下潛行中' : '站起'); }
  // R：密室卡住時把箱子重置回歸位點
  if (k === 'r' && settings.escapeRoom && gameStarted && !gameWon && !playerDead && !paused) { erResetBox(); }
  // G：上帝視角（2D 俯視全圖）
  if (k === 'g' && gameStarted && !gameWon && !playerDead) toggleGodView();
  if (k === 'p' && gameStarted && !gameWon) toggleAutoPlay();
  if (k === ' ' && gameStarted && !gameWon && !playerDead && !paused) { playerAttack(); }
  if (k === 'q' && gameStarted && !gameWon && !playerDead && !paused) { tryDash(); }
  if (k === 'e' && gameStarted && !gameWon && !playerDead && !paused) { playerShoot(); }
  // 雙擊 Shift 衝刺
  if (k === 'shift') {
    const now = performance.now();
    if (now - lastDashShiftTime < 300) { tryDash(); lastDashShiftTime = 0; }
    else lastDashShiftTime = now;
  }
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
});
document.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
// A6：視窗失焦或分頁隱藏時清空按鍵，避免按鍵卡住
window.addEventListener('blur', () => { clearKeys(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  clearKeys();
  // v3.3：分頁自動暫停——遊戲進行中且非上帝視角/編輯器時自動暫停，回來由玩家手動 resume
  if (gameStarted && !paused && !gameWon && !playerDead && !godView) {
    const editorOpen = (typeof editorScreen !== 'undefined' && editorScreen && editorScreen.style.display !== 'none');
    if (!editorOpen) pauseGame();
  }
});

// --- 滑鼠 (桌面) ---
function safeRequestPointerLock() {
  if (isMobile || !canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => { /* 失敗時降級為滑鼠點擊重試 */ });
  } catch (e) { /* ignore */ }
}
canvas.addEventListener('mousedown', (e) => {
  if (!gameStarted || gameWon || playerDead || paused) return;
  if (e.button === 0) {
    if (!mouseLocked && !isMobile) { safeRequestPointerLock(); return; }
    playerAttack();
  }
});
canvas.addEventListener('click', () => {
  if (gameStarted && !isMobile && !mouseLocked && !paused) safeRequestPointerLock();
});
document.addEventListener('pointerlockchange', () => {
  const nowLocked = document.pointerLockElement === canvas;
  if (!mouseLocked && nowLocked) lockEngageT = performance.now();  // false→true 轉變瞬間記錄時間
  mouseLocked = nowLocked;
});
document.addEventListener('pointerlockerror', () => { /* 靜默降級：玩家可再點擊畫面重試 */ });
// 合併的 mousemove 監聽：轉向 + 中斷自動遊玩
document.addEventListener('mousemove', (e) => {
  if (!mouseLocked || !gameStarted || paused) return;
  // 鎖定後 1.5 秒寬限期：過濾 Chromium pointer lock 啟動瞬間的合成 mousemove 大跳動，避免誤停自動遊玩
  if (Math.abs(e.movementX) > 2 && autoPlay && performance.now() - lockEngageT > 1500) stopAutoPlay();
  player.dir += e.movementX * CONFIG.baseMouseSens * settings.mouseSensitivity;
});

// --- 手電筒滑桿（桌面 / 移動端雙向同步） ---
const torchSlider = document.getElementById('torch-slider');
const mobileTorchSliderEl = document.getElementById('mobile-torch-slider');
torchSlider.addEventListener('input', () => {
  torchIntensity = torchSlider.value / 100;
  if (torchIntensity > 0.5) runTorchUsed = true;
  mobileTorchSliderEl.value = torchSlider.value;
});
mobileTorchSliderEl.addEventListener('input', () => {
  torchIntensity = mobileTorchSliderEl.value / 100;
  if (torchIntensity > 0.5) runTorchUsed = true;
  torchSlider.value = mobileTorchSliderEl.value;
});
applyDifficulty(); // 依難度預設手電筒強度與小地圖

// --- 難度選擇 ---
const diffBtns = document.querySelectorAll('.diff-btn');
const diffDesc = document.getElementById('diff-desc');
const DIFF_DESC = {
  easy: '手電筒較亮 (0.8) • 小地圖顯示全部',
  normal: '手電筒正常 (0.6) • 小地圖僅顯示寶石與終點',
  hard: '手電筒較暗 (0.4) • 能見距離縮短 • 小地圖僅顯示終點',
  nightmare: '手電筒極暗 (0.3) • 能見距離極短 • 小地圖完全關閉',
};
function syncDiffUI() {
  diffBtns.forEach(b => b.classList.toggle('active', b.dataset.diff === settings.difficulty));
  diffDesc.textContent = DIFF_DESC[settings.difficulty] || '';
}
diffBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    settings.difficulty = btn.dataset.diff;
    saveSettings();
    syncDiffUI();
    applyDifficulty();
    initAudio();
  });
});
syncDiffUI();

// 迷宮尺寸選擇（只選取 data-size 按鈕；敵人數量按鈕共用 .size-btn class，不可混入）
const sizeBtns = document.querySelectorAll('.size-btn[data-size]');
sizeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    selectedMazeSize = btn.dataset.size;
    useRandomMaze = true; // 選擇尺寸後恢復隨機生成
    sizeBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    initAudio();
  });
});

// 首次使用者互動時初始化音訊（瀏覽器自動播放政策）
function firstInteract() {
  initAudio();
  document.removeEventListener('pointerdown', firstInteract);
  document.removeEventListener('keydown', firstInteract);
}
document.addEventListener('pointerdown', firstInteract);
document.addEventListener('keydown', firstInteract);

// --- 開始 ---
startBtn.addEventListener('click', () => {
  startScreen.style.display = 'none';
  stopStartBg();
  const bigMaze = ['enormous', 'gigantic', 'colossal', 'limitless', 'infinite', 'eternal'].includes(selectedMazeSize);
  if (bigMaze) showLoading('生成迷宮中...');
  requestAnimationFrame(() => {
    gameStarted = true;
    gameSpeedMult = 1; // v7.0：手動局不套用自動倍速
    resetGameState();
    applyWeather();
    hideLoading();
    maybeShowTutorial();
    startStepTutorial(); // v2.4：首次進入遊戲啟動分步教學（已完成或已略過則不顯示）
    if (!isMobile) safeRequestPointerLock();
  });
});

// --- 自動遊玩按鈕 ---
const autoplayBtn = document.getElementById('autoplay-btn');
const speedSelect = document.getElementById('speed-select');
function syncSpeedChips() {
  const cur = parseFloat(speedSelect.value) || 1;
  document.querySelectorAll('.speed-chip').forEach(b => b.classList.toggle('active', parseFloat(b.dataset.speed) === cur));
}
document.querySelectorAll('.speed-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    speedSelect.value = chip.dataset.speed;
    gameSpeedMult = parseFloat(chip.dataset.speed) || 1;
    syncSpeedChips();
    if (autoPlay) showSpeedToast();
  });
});
autoplayBtn.addEventListener('click', () => {
  startScreen.style.display = 'none';
  stopStartBg();
  const bigMaze = ['enormous', 'gigantic', 'colossal', 'limitless', 'infinite', 'eternal'].includes(selectedMazeSize);
  if (bigMaze) showLoading('生成迷宮中...');
  requestAnimationFrame(() => {
    gameStarted = true;
    resetGameState();
    gameSpeedMult = parseFloat(speedSelect.value) || 1; // v7.0：重置後再套用倍速，避免被 stopAutoPlay 歸一
    applyWeather();
    hideLoading();
    maybeShowTutorial();
    // 延遲一幀再啟動自動遊玩，確保遊戲循環已開始
    setTimeout(() => { startAutoPlay(); }, 100);
    if (!isMobile) safeRequestPointerLock();
  });
});

// 遊戲內自動遊玩按鈕（移動端）
const btnAutoplay = document.getElementById('btn-autoplay');
btnAutoplay.addEventListener('touchstart', (e) => {
  e.preventDefault();
  toggleAutoPlay();
}, { passive: false });

// --- 自動遊玩演算法工具列 ---
document.querySelectorAll('#algo-bar button[data-algo]').forEach(btn => {
  btn.addEventListener('click', () => {
    pathfindAlgo = btn.dataset.algo;
    document.querySelectorAll('#algo-bar button[data-algo]').forEach(b => b.classList.toggle('active', b === btn));
    if (autoPlay) planNextAutoTarget();
  });
});
document.getElementById('algo-compare-btn').addEventListener('click', (e) => {
  compareMode = !compareMode;
  e.target.classList.toggle('active', compareMode);
  if (!compareMode) clearComparisonUI();
  else if (autoPlay) planNextAutoTarget();
});
document.getElementById('algo-ghost-btn').addEventListener('click', (e) => {
  ghostMode = !ghostMode;
  e.target.classList.toggle('active', ghostMode);
  if (ghostMode && autoPlay) initGhost();
  if (!ghostMode) ghost = null;
});
document.getElementById('algo-glow-btn').addEventListener('click', (e) => {
  pathGlowEnabled = !pathGlowEnabled;
  e.target.classList.toggle('active', pathGlowEnabled);
  if (autoPlay) rebuildPathMarks();
});

// 遊戲內攻擊按鈕（移動端）
const btnAttack = document.getElementById('btn-attack');
btnAttack.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (gameStarted && !gameWon && !playerDead && !paused) playerAttack();
}, { passive: false });

// 移動端衝刺按鈕
const btnDash = document.getElementById('btn-dash');
btnDash.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (gameStarted && !gameWon && !playerDead && !paused) tryDash();
}, { passive: false });

// 移動端能量彈按鈕
const btnShoot = document.getElementById('btn-shoot');
btnShoot.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (gameStarted && !gameWon && !playerDead && !paused) playerShoot();
}, { passive: false });

// --- 勝利畫面 ---
const winScreen = document.getElementById('win-screen');
const winStats = document.getElementById('win-stats');
const restartBtn = document.getElementById('restart-btn');

function getBestTime() {
  try {
    // 最佳紀錄依迷宮尺寸分開儲存，避免小地圖紀錄汙染大地圖
    const key = BEST_KEY + '_' + (useRandomMaze ? selectedMazeSize : 'custom');
    const v = parseFloat(localStorage.getItem(key));
    // v4.0 F1：localStorage 被篡改時不顯示負/零最佳紀錄
    // v5.0 F2：parseFloat('Infinity') 回 Infinity，isNaN 擋不住——用 isFinite 一併擋掉
    return (!isFinite(v) || v <= 0) ? null : v;
  } catch (e) { return null; }
}
function setBestTime(t) {
  try {
    if (!isFinite(t) || !(t > 0)) return; // v4.0 F1：只接受正數秒數；v5.0 F2：拒絕 Infinity/NaN 寫入
    const key = BEST_KEY + '_' + (useRandomMaze ? selectedMazeSize : 'custom');
    localStorage.setItem(key, String(t));
  } catch (e) {}
}

function showWinScreen() {
  gameElapsed = (performance.now() - gameStartTime) / 1000;
  const prevBest = getBestTime();
  let newRecord = false;
  if (!testMode && (prevBest === null || gameElapsed < prevBest)) {
    setBestTime(gameElapsed);
    newRecord = true;
  }
  const best = Math.min(prevBest ?? gameElapsed, gameElapsed);
  // v3.3：每日迷宮連續打卡——先計算連續天數（測試模式不寫入）
  let dailyStreakShown = 0;
  if (!testMode && settings.dailyMode) dailyStreakShown = recordDailyStreakWin();
  // v4.0：無盡模式——結算顯示存活波次
  if (settings.endlessMode) {
    winStats.innerHTML = `你撐過了 <span style="color:#fc0;">${endlessWave}</span> 波！<br>存活時間 <span>${formatTime(gameElapsed)}</span><br>擊殺 <span style="color:#fa5;">${runKills}</span>`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (!testMode) recordRunEnd(true);
    return;
  }
  // v5.0：寶石獵殺——時間到結算：顯示分數、獨立最佳分 key、50 分解 hunter_score50
  if (settings.gemHunter) {
    let best = 0;
    try {
      const raw = parseFloat(localStorage.getItem(HUNTER_BEST_KEY));
      if (isFinite(raw) && raw > 0) best = raw;
    } catch (e) {}
    const isNew = gemHunterScore > best;
    if (isNew) { try { localStorage.setItem(HUNTER_BEST_KEY, String(gemHunterScore)); } catch (e) {} }
    winStats.innerHTML = `寶石獵殺結束！<br>得分 <span style="color:#fd4;">${gemHunterScore}</span>${isNew ? '　<span style="color:#fc0;">新紀錄！</span>' : ''}<br>歷史最佳 <span>${Math.max(best, gemHunterScore)}</span>`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (gemHunterScore >= 50) unlockAchievement('hunter_score50');
    if (!testMode) recordRunEnd(true);
    return;
  }
  // v6.0/v7.0：塔防——撐過實際波次通關
  if (settings.towerDefense) {
    winStats.innerHTML = `塔防成功！<br>撐過 <span style="color:#fc0;">${tdWave}</span> 波<br>存活時間 <span>${formatTime(gameElapsed)}</span>`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (!testMode) { recordRunEnd(true); unlockAchievement('td_win'); unlockAchievement('td_clear'); }
    return;
  }
  // v6.0/v7.0：密室逃脫——依實際解鎖流程顯示房間數
  if (settings.escapeRoom) {
    const erSolvedRooms = erExitUnlocked ? 3 : erRoomIndex;
    winStats.innerHTML = `密室逃脫成功！<br>解開 <span style="color:#6fd;">${erSolvedRooms}</span> 間密室<br>用時 <span>${formatTime(gameElapsed)}</span>`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (!testMode) { recordRunEnd(true); unlockAchievement('escape_win'); unlockAchievement('escape_clear'); }
    return;
  }
  // v6.0：潛入——偷到寶物並逃出
  if (settings.stealthMode) {
    winStats.innerHTML = `潛入成功！<br>盜取寶物並安全逃出<br>用時 <span>${formatTime(gameElapsed)}</span><br>被抓次數 <span style="color:#f88;">${stealthCaught}</span>/3`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (!testMode) {
      recordRunEnd(true);
      unlockAchievement('stealth_win');
      if (stealthCaught === 0) unlockAchievement('stealth_clean');
    }
    return;
  }
  // v6.0/v7.0：獵殺——殲滅全部精英
  if (settings.huntMode) {
    winStats.innerHTML = `獵殺成功！<br>殲滅全部精英 <span style="color:#fa5;">${huntKills}/${huntQuota}</span><br>用時 <span>${formatTime(gameElapsed)}</span>`;
    winScreen.style.display = 'flex';
    clearKeys();
    if (document.pointerLockElement) document.exitPointerLock();
    startFireworks();
    if (!testMode) {
      recordRunEnd(true);
      unlockAchievement('hunt_win');
      if (huntQuota > 0 && huntKills >= huntQuota) unlockAchievement('hunt_all');
    }
    return;
  }
  let html = `用時 <span>${formatTime(gameElapsed)}</span><br>`;
  html += `最佳紀錄 <span>${formatTime(best)}</span><br>`;
  html += `等級 <span style="color:#6fd;">Lv.${runXP.level}</span>　擊殺 <span style="color:#fa5;">${runKills}</span>　寶石 <span style="color:#4ff;">${gemsCollected}/${gemsTotal}</span><br>`;
  html += newRecord ? '<span style="color:#fc0;">新紀錄！</span><br>' : '';
  if (dailyStreakShown > 0) html += `<span style="color:#6f8;">連續打卡 ${dailyStreakShown} 天</span><br>`;
  html += '找到迷宮出口！';
  winStats.innerHTML = html;
  winScreen.style.display = 'flex';
  clearKeys();
  if (document.pointerLockElement) document.exitPointerLock();
  startFireworks();

  // === 成就與統計（測試模式：跳過成就解鎖與統計累計，避免刷紀錄） ===
  if (!testMode) {
    recordRunEnd(true);
    unlockAchievement('first_win');
    if (selectedMazeSize === 'tiny' && useRandomMaze) unlockAchievement('tiny_win');
    if (selectedMazeSize === 'limitless' && useRandomMaze) unlockAchievement('limitless_win');
    if (selectedMazeSize === 'infinite' && useRandomMaze) unlockAchievement('infinite_win');
    if (selectedMazeSize === 'eternal' && useRandomMaze) unlockAchievement('eternal_win');
    if (settings.difficulty === 'hard') unlockAchievement('hard_win');
    if (settings.difficulty === 'nightmare') unlockAchievement('nightmare_win');
    if (!runDamaged) unlockAchievement('no_death_win');  if (gameElapsed < 60) unlockAchievement('speed_win');
    if (gemsTotal > 0 && gemsCollected >= gemsTotal) unlockAchievement('all_gems');
    if (runKills >= 5) unlockAchievement('kill_5');
    // v2.4：無怪模式（monsterMode==='none'）根本不會生成敵人，runKills 永遠為 0，
    // 不再視為「和平主義」成就，避免無怪模式洗成就
    if (runKills === 0 && settings.monsterMode === 'on') unlockAchievement('pacifist');
    if (runItemTypes.size >= 4) unlockAchievement('all_items');
    if (wonByAuto || autoPlay) unlockAchievement('autoplay_win');
    if (!useRandomMaze) unlockAchievement('custom_win');
    // 夜晚通關成就
    if (settings.dayNightCycle && dayPhaseName === '夜晚') unlockAchievement('night_survivor');
    // v2.5：本輪新通關成就
    if (bloodMoonEverOn) unlockAchievement('blood_moon_survivor'); // 血月期間存活並通關
    if (dayPhaseName === '夜晚') unlockAchievement('overnight_win'); // 夜晚時段通關
    if (runUsedItems.size >= 3) unlockAchievement('item_hopper');    // 單局用過 3 種戰鬥道具
    // 零傷連勝（no_hit_3）：無傷則連勝累計、受傷則歸零
    if (!runDamaged) {
      stats.noHitWinStreak = (stats.noHitWinStreak || 0) + 1;
      if (stats.noHitWinStreak >= 3) unlockAchievement('no_hit_3');
    } else {
      stats.noHitWinStreak = 0;
    }
    // 跨區成就：未使用火把通關 / 雨天通關（unlockAchievement 對未定義 id 有防護）
    if (!runTorchUsed) unlockAchievement('torch_off_win');
    if (settings.weather === 'rain') unlockAchievement('rain_win');
    // 連勝成就（recordRunEnd(true) 已先遞增 winStark，此處依最新連勝數解鎖）
    if (stats.winStreak >= 5) unlockAchievement('win_streak5');
    if (stats.winStreak >= 10) unlockAchievement('win_streak10');
    if (stats.winStreak >= 20) unlockAchievement('win_streak20');
    // v3.0：新模式通關成就
    if (settings.timeAttack) {
      stats.timeAttackWins = (stats.timeAttackWins || 0) + 1;
      if (stats.timeAttackWins >= 5) unlockAchievement('time_win_5');
      if (newRecord) { unlockAchievement('time_record'); showFloatText('NEW RECORD', '#fc0'); }
    }
    if (settings.hardcore) unlockAchievement('hardcore_win');
    if (settings.dailyMode) {
      stats.dailyWins = (stats.dailyWins || 0) + 1;
      unlockAchievement('daily_win');
      if (stats.dailyWins >= 3) unlockAchievement('daily_3');
      // v3.3：連續打卡成就
      if (dailyStreakShown >= 3) unlockAchievement('daily_streak3');
      if (dailyStreakShown >= 7) unlockAchievement('daily_streak7');
    }
    // v4.0：無衝刺通關 / 蹲下潛行通關（run* 追蹤變數由 B 代理宣告，防護未就緒）
    const _noDashUsed = (typeof runDashUsed !== 'undefined') ? !runDashUsed : (dashState.used === 0);
    if (_noDashUsed) unlockAchievement('no_dash_win');
    // v5.0：本局未觸碰相位幽靈閃現即通關（runWraithBlinkTouched 由 B 宣告，防護未就緒）
    const _noWraithBlink = (typeof runWraithBlinkTouched !== 'undefined') ? !runWraithBlinkTouched : true;
    if (_noWraithBlink) unlockAchievement('wraith_no_blink');
    const _crouchRatio = (typeof runCrouchT !== 'undefined' && gameElapsed > 0) ? (runCrouchT / gameElapsed) : 0;
    if (_crouchRatio > 0.5) unlockAchievement('crouch_win');
    // 記錄最高等級
    stats.highestLevel = Math.max(stats.highestLevel || 1, highestLevelEver);
    saveStats();
  }
  // 學習模式對比結果
  if (settings.learningMode && !autoPlay) {
    computeLearningResult();
    if (learningResult) {
      html += `<br><span style="color:#8df;">--- 學習模式對比 ---</span><br>`;
      html += `你的路徑 <span style="color:#fff;">${learningResult.playerLen}</span> 格<br>`;
      html += `最短路徑 <span style="color:#5f8;">${learningResult.optLen}</span> 格<br>`;
      html += `效率 <span style="color:#fc0;">${learningResult.effPct}%</span><br>`;
      html += `繞路 <span style="color:#f88;">${learningResult.extra}</span> 格`;
      winStats.innerHTML = html;
    }
  }
}

// 計算學習模式對比結果
function computeLearningResult() {
  const r = findPathRaw(Math.floor(START.x), Math.floor(START.y), Math.floor(END.x), Math.floor(END.y), 'astar');
  if (!r.path) { learningResult = null; return; }
  learningOptPath = r.path;
  const optLen = r.path.length - 1;
  const playerLen = learningPath.length - 1;
  const extra = Math.max(0, playerLen - optLen);
  const effPct = optLen > 0 ? Math.round(optLen / Math.max(1, playerLen) * 100) : 100;
  learningResult = { playerLen, optLen, extra, effPct };
}

// 重置玩家到起點並重啟計時
function resetGameState() {
  stopAutoPlay();
  normalizeExclusiveModes(); // v7.0：互斥模式只保留一個，避免殘留疊加
  gems = []; gemsCollected = 0; gemsTotal = 0; // v7.0：先清上一局殘留寶石，再走本局生成
  // 重置時關閉上帝視角
  if (godView) {
    godView = false;
    const gvEl = document.getElementById('god-view');
    if (gvEl) gvEl.style.display = 'none';
    const gbEl = document.getElementById('btn-god');
    if (gbEl) gbEl.classList.remove('active');
  }
  // v3.0：每日迷宮——以日期種子暫時接管 Math.random（生成結束後還原，不干擾測試覆寫）
  const _origRand = Math.random;
  if (settings.dailyMode && useRandomMaze) Math.random = mulberry32(dailySeedValue());
  // 每次遊玩生成新的隨機迷宮（除非使用自訂地圖）
  if (useRandomMaze) {
    generateAndApplyRandomMap(selectedMazeSize);
  }
  player.x = START.x;
  player.y = START.y;
  player.dir = 0;
  gameWon = false;
  playerDead = false;
  gameElapsed = 0;
  gameStartTime = performance.now();
  timerEl.textContent = '0:00.0';
  clearKeys();
  // 重置收集品與特效
  const useCustom = customEntities && customEntities.length && !useRandomMaze;
  if (useCustom) {
    // v7.0：自訂地圖不支援四新模式——退回一般模式，避免塔防/密室在自訂圖上幽靈勝敗
    const NEW_MODE_KEYS = ['towerDefense', 'escapeRoom', 'stealthMode', 'huntMode'];
    let downgraded = false;
    for (const k of NEW_MODE_KEYS) { if (settings[k]) { settings[k] = false; downgraded = true; } }
    if (downgraded) { saveSettings(); try { showToast('自訂地圖不支援新模式，已切回一般模式'); } catch (e) {} }
    spawnCustomEntities();
  } else if (!settings.endlessMode && !settings.stealthMode && !settings.huntMode && !settings.towerDefense && !settings.escapeRoom) { // v4.0：無盡模式不生成寶石；v6.0 潛入/獵殺以專屬目標取代寶石；v7.0 塔防/密室亦不生成寶石
    generateGems();
  }
  // 重置戰鬥/生命值
  player.maxHp = 100; // 每局重置最大HP（max up 為單局成長）
  player.hp = player.maxHp;
  invulnTimer = 1.5; // v7.1：出生短暫無敵緩衝，避免開局貼臉即被抓
  shieldActive = false;
  shieldImmuneT = 0;
  itemInv = { shield: 0, grenade: 0, cannon: 0, frostGrenade: 0, recall: 0 }; // v3.0：新道具庫存歸零
  cannonAiming = false;
  cannonCd = 0;
  cannonTargets = [];
  document.getElementById('cannon-aim').style.display = 'none';
  updateItemBar();
  attackCooldown = 0;
  attackAnim = 0;
  damageFlash = 0;
  buffs.speed = 0;
  buffs.invincible = 0;
  buffs.charm = false; // v2.5：護符每局重置
  silenceT = 0;        // v2.5：全團沉默每局重置
  checkDoors._toastCd = 0;
  // 跨局狀態清理：蹲下指示燈 / 揭露計時器 / 自動遊玩旗標 / 射擊冷卻 / 戰鬥鎖
  crouching = false;
  document.body.classList.remove('crouching');
  revealTimer = 0;
  lightningRevealT = 0;
  clairTimer = 0; // v3.3：透視藥水每局重置
  pendingReplann = false;
  lastReplannTime = 0;
  shootCooldown = 0;
  combatLockT = 0;
  // 重置新增系統
  runXP.level = 1; runXP.xp = 0; runXP.pending = 0; runXP.meleeBonus = 0;
  highestLevelThisRun = 1;
  // 跨區欄位（含 typeof 防護：玩法代理可能尚未宣告）
  checkpoint = null;
  bossHitTaken = false;
  runTorchUsed = false;
  diffAdj = (typeof computeDifficultyAdjust === 'function') ? computeDifficultyAdjust() : { hpMult: 1, countMult: 1 };
  dashState.cd = 0; dashState.active = 0; dashState.used = 0; dashState.trailT = 0; dashState.dist = 0;
  dashHitSet.clear(); dashKillCount = 0; // v2.6：衝刺命中表與本局衝刺擊殺數重置
  comboCount = 0; comboTimer = 0; comboTriggers = 0;
  clearProjectiles(); // v2.5：投射物池清空（取代舊 projectiles.length = 0）
  playerAmmo = 0;
  bossRef = null; bossSummonCd = 0;
  bossWarnPending = false; bossWarnTimer = 0;
  lastDayPhase = null;
  lastDamageCause = '未知';
  document.body.classList.remove('boss-active');
  dayTime = 0;
  learningPath = []; learningOptPath = null; learningResult = null;
  document.getElementById('damage-vignette').classList.remove('flash');
  document.getElementById('attack-swing').style.opacity = 0;
  document.getElementById('death-screen').style.display = 'none';
  // v6.0：重置前先隱藏所有模式 HUD（避免上一局殘留）
  {
    const wc = document.getElementById('td-wave-chip'); if (wc) wc.classList.remove('show');
    const wh = document.getElementById('td-home-hp'); if (wh) wh.classList.remove('show');
    const rc = document.getElementById('er-room-chip'); if (rc) rc.classList.remove('show');
    const eh = document.getElementById('er-puzzle-hint'); if (eh) eh.classList.remove('show');
  }
  // v6.0/v7.0：塔防/密室/潛入/獵殺狀態跨局重置（必須在生成分支之前，避免蓋掉本局新生成的狀態）
  homeHP = homeMaxHP; tdWave = 0; tdWaveT = 5; tdEnemies = []; towers = []; tdGameOver = false;
  tdPath = []; tdNest = null; tdHome = null; tdSelectedTower = 0;
  tdGold = TD_START_GOLD; tdPlaceCd = 0; tdLastFail = '';
  erRoomIndex = 1; erPuzzleState = 'idle'; erP1Progress = 0; erP3Progress = 0; erExitUnlocked = false;
  erSwitches = []; erBox = null; erPlate = null; erBoxHome = null;
  erStandingSwitch = -1; erWrongToastCd = 0; erBoxPushCd = 0; erFlashActive = false; erFlashIdx = 0; erFlashT = 0; erFlashSeq = []; erApiLatch = false; erAiActing = false;
  stealthDetect = 0; stealthAlarm = false; stealthAlarmT = 0; stealthTreasureTaken = false; stealthEvadeCd = 0;
  stealthCaught = 0; stealthCatchCd = 0; stealthHintedEnd = false; stealthTreasure = null;
  huntKills = 0; huntElites = []; huntQuota = 0;
  // 生成陷阱、鎖門鑰匙、敵人、道具（自訂實體模式則由實體決定）
  if (useCustom) {
    spawnCustomEntityActors();
  } else if (settings.endlessMode) {
    // v4.0：無盡模式——無寶石門鑰/常駐敵人，改由波次系統生成；終點移出地圖
    END = { x: -100, y: -100 };
    startEndlessWaves();
  } else if (settings.gemHunter) {
    // v5.0：寶石獵殺——跳過 generateDoorsAndKeys、終點移出地圖；保留陷阱/敵人/道具增加壓力
    END = { x: -100, y: -100 };
    generateTraps();
    generateEnemies();
    generateItems();
  } else if (settings.stealthMode) {
    // v6.0：潛入——標準迷宮生成（陷阱/門鑰/敵人/道具），中央深處放寶物
    generateTraps();
    generateDoorsAndKeys();
    generateEnemies();
    generateItems();
    startStealth();
  } else if (settings.huntMode) {
    // v6.0：獵殺——標準迷宮生成，從常駐敵人中挑 3-5 隻升級為精英
    generateTraps();
    generateDoorsAndKeys();
    generateEnemies();
    generateItems();
    startHunt();
  } else if (settings.towerDefense) {
    // v6.0：塔防——無寶石門鑰/常駐敵人，由波次系統生成；終點移出地圖
    END = { x: -100, y: -100 };
    startTowerDefense();
  } else if (settings.escapeRoom) {
    // v6.0：密室逃脫——無常駐敵人，謎題元件由 startEscapeRoom 放置
    generateTraps();
    generateItems();
    startEscapeRoom();
  } else {
    generateTraps();
    generateDoorsAndKeys();
    generateEnemies();
    generateItems();
  }
  // v3.0：還原 Math.random（每日迷宮種子接管僅限生成階段）
  if (settings.dailyMode && useRandomMaze) Math.random = _origRand;
  teleporterCooldown = 0;
  // 僅隨機模式才清空傳送點；自訂地圖已由 spawnCustomEntityActors() 塞入成對傳送點，不可清空
  if (!useCustom) teleporters = [];
  // v2.5：粒子物件池重置（const particles 已改為預配置固定陣列，不可用 length=0 清空）
  for (const p of particles) p.active = false;
  particleCursor = 0; particleActive = 0;
  // v2.5：重置崩落地板倒數、冰面滑行慣性、血月事件狀態
  crumbleTimers.clear();
  autoAvoidGems.clear(); // v2.6：新一局清空自動遊玩卡住黑名單
  crumbleWarnSet.clear();
  slideVX = 0; slideVY = 0;
  bloodMoonActive = false; bloodMoonT = 0; bloodMoonRollCd = 0;
  // v3.0：重置新事件狀態與地雷蟲埋設計數
  meteorActive = false; meteorT = 0; meteorRollCd = 0; meteorWarnEdgeT = 0; meteorStrikes = []; meteorEverOn = false;
  eclipseActive = false; eclipseT = 0; eclipseRollCd = 0; eclipseEverOn = false;
  minerPlacedCount = 0;
  // v4.0：重置寶箱哥布林與無盡波次狀態（endlessWaveT 在非無盡局不會被 startEndlessWaves 呼叫，故在此統一歸 4）
  goblinSpawned = false; goblinRollT = 0; goblinRef = null;
  endlessWave = 0; endlessWaveT = 4;
  bobPhase = 0; bobOffset = 0;
  shakeTime = 0;
  stepTimer = 0;
  updateGemHUD();
  updateHpHUD();
  updateKeyHUD();
  updateBuffsHUD();
  updateLevelHUD();
  updateDashHUD();
  updateAmmoHUD();
  updateBossHUD();
  updateDayNight();
  // 重置每局成就追蹤
  runKills = 0;
  runItemTypes = new Set();
  runUsedItems = new Set(); // v2.5：本局使用過的戰鬥道具
  iceSlideDist = 0;         // v2.5：冰面滑行距離
  bloodMoonEverOn = false;  // v2.5：本局血月是否觸發過
  crumbleEvacCount = 0;     // v2.5：本局崩落地板撤離次數
  stepAccum = 0;
  runDamaged = false;
  wonByAuto = false;
  // v4.0：本局追蹤變數重置（煙霧彈/積水/哥布林/蹲下/衝刺/盾槍兵背刺成就）
  smokeT = 0; runBackstabKills = 0; runSmokeUsed = 0; runMireSteps = 0;
  runGoblinKills = 0; runCrouchT = 0; runDashUsed = false;
  if (typeof v4bLastMireCell !== 'undefined') v4bLastMireCell = '';
  if (itemInv) itemInv.smoke = 0; // itemInv 上方已重新指派為不含 smoke 的物件，此處補回歸零
  // v5.0：goldRush / gemHunter 狀態歸零
  goldRushActive = false; goldRushT = 0; goldRushRollCd = 0; runGoldRushLevels = 0;
  gemHunterT = GEMHUNTER_DURATION; gemHunterScore = 0; gemHunterReplenishT = GEMHUNTER_REPLENISH;
  gemHunterCombo = 0; gemHunterComboWinT = 0;
  // v5.0：重置 B 的新變數（typeof 防護未就緒）＋本局加速地板步數／塵計時
  if (typeof runWraithBlinkTouched !== 'undefined') runWraithBlinkTouched = false;
  runBoostSteps = 0; boostStepT = 0;
  if (typeof buffs !== 'undefined' && buffs) buffs.warhorn = 0;
}

restartBtn.addEventListener('click', () => {
  resetGameState();
  winScreen.style.display = 'none';
  if (!isMobile) safeRequestPointerLock();
});

// 死亡畫面按鈕
const deathRetryBtn = document.getElementById('death-retry-btn');
const deathMenuBtn = document.getElementById('death-menu-btn');
deathRetryBtn.addEventListener('click', () => {
  resetGameState();
  if (!isMobile) safeRequestPointerLock();
});
deathMenuBtn.addEventListener('click', () => {
  returnToMainMenu();
});

// 怪物模式選擇（有怪 / 無怪）
const monsterBtns = document.querySelectorAll('.size-btn[data-monster]');
const enemyLabel = document.getElementById('enemy-label');
const enemyRow = document.getElementById('enemy-row');
const bossLabel = document.getElementById('boss-label');
const bossRow = document.getElementById('boss-row');
function syncMonsterUI() {
  const none = settings.monsterMode === 'none';
  monsterBtns.forEach(b => b.classList.toggle('active', b.dataset.monster === settings.monsterMode));
  // 無怪模式：隱藏敵人數量與 Boss 選項
  if (enemyLabel) enemyLabel.style.display = none ? 'none' : '';
  if (enemyRow) enemyRow.style.display = none ? 'none' : '';
  if (bossLabel) bossLabel.style.display = none ? 'none' : '';
  if (bossRow) bossRow.style.display = none ? 'none' : '';
}
monsterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    settings.monsterMode = btn.dataset.monster;
    saveSettings();
    syncMonsterUI();
    // 切回有怪模式時，若敵人密度為「無」則自動改回「普通」，避免有怪卻無怪
    if (settings.monsterMode === 'on' && settings.enemyDensity === 'none') {
      settings.enemyDensity = 'normal';
      enemyBtns.forEach(b => b.classList.toggle('active', b.dataset.enemy === settings.enemyDensity));
      saveSettings();
    }
    initAudio();
  });
});
// Boss 開關選擇（有 / 無）
const bossBtns = document.querySelectorAll('.size-btn[data-boss]');
bossBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    settings.bossMode = btn.dataset.boss;
    saveSettings();
    bossBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    initAudio();
  });
});
bossBtns.forEach(b => b.classList.toggle('active', b.dataset.boss === settings.bossMode));

// v7.0：模式互斥分組——四新模式 + 無盡/寶石獵殺同屬互斥組；timeAttack/hardcore/dailyMode 可疊加
const EXCLUSIVE_MODES = ['towerDefense', 'escapeRoom', 'stealthMode', 'huntMode', 'endlessMode', 'gemHunter'];
function normalizeExclusiveModes() {
  let first = null;
  for (const k of EXCLUSIVE_MODES) {
    if (settings[k]) { if (!first) first = k; else settings[k] = false; }
  }
  return first;
}
function applyModeMutex(turnOnKey) {
  if (!EXCLUSIVE_MODES.includes(turnOnKey)) return;
  for (const k of EXCLUSIVE_MODES) { if (k !== turnOnKey) settings[k] = false; }
}
// v3.0：模式開關（計時挑戰 / 一命 / 每日迷宮，互斥可疊加，按下切換）
const modeBtns = document.querySelectorAll('.size-btn[data-mode]');
function syncModeUI() {
  normalizeExclusiveModes(); // v7.0：直接改 settings 後同步 UI 時也強制互斥
  modeBtns.forEach(b => {
    const key = b.dataset.mode;
    b.classList.toggle('active', settings[key] === true);
  });
  // 每日迷宮：開始按鈕文字改為「今日迷宮」
  const sb = document.getElementById('start-btn');
  if (sb) sb.textContent = settings.dailyMode ? '今日迷宮' : '進入迷宮';
}
modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.mode;
    const turningOn = !settings[key];
    settings[key] = turningOn;
    if (turningOn) applyModeMutex(key); // v7.0：開啟互斥組模式時關閉其餘互斥模式
    saveSettings();
    syncModeUI();
    initAudio();
  });
});
syncModeUI();
syncMonsterUI();

// 敵人密度選擇
const enemyBtns = document.querySelectorAll('.size-btn[data-enemy]');
enemyBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    settings.enemyDensity = btn.dataset.enemy;
    saveSettings();
    enemyBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    initAudio();
  });
});
// 同步敵人密度按鈕狀態
enemyBtns.forEach(b => b.classList.toggle('active', b.dataset.enemy === settings.enemyDensity));

// v2.4：迷宮進階生成選項（環路率 / 走廊密度 / 鏡射對稱）
function syncMazeAdvancedUI() {
  document.querySelectorAll('.size-btn[data-loop]').forEach(b => {
    b.classList.toggle('active', parseFloat(b.dataset.loop) === (settings.mazeLoopRate || 0.03));
  });
  document.querySelectorAll('.size-btn[data-branch]').forEach(b => {
    b.classList.toggle('active', b.dataset.branch === (settings.mazeBranching || 'corridor'));
  });
  document.querySelectorAll('.size-btn[data-sym]').forEach(b => {
    b.classList.toggle('active', b.dataset.sym === (settings.mazeSymmetry ? 'on' : 'off'));
  });
}
document.querySelectorAll('.size-btn[data-loop]').forEach(btn => {
  btn.addEventListener('click', () => {
    settings.mazeLoopRate = parseFloat(btn.dataset.loop);
    saveSettings(); syncMazeAdvancedUI(); initAudio();
  });
});
document.querySelectorAll('.size-btn[data-branch]').forEach(btn => {
  btn.addEventListener('click', () => {
    settings.mazeBranching = btn.dataset.branch;
    saveSettings(); syncMazeAdvancedUI(); initAudio();
  });
});
document.querySelectorAll('.size-btn[data-sym]').forEach(btn => {
  btn.addEventListener('click', () => {
    settings.mazeSymmetry = (btn.dataset.sym === 'on');
    saveSettings(); syncMazeAdvancedUI(); initAudio();
  });
});
syncMazeAdvancedUI();
