// ============================================================
//  v2.5：崩落地板（tile 8）倒數推進
//  玩家踏上開始 1.2 秒倒數，碎裂前 0.3 秒閃紅警示，碎裂後變牆(tile 1)；
//  碎裂瞬間若玩家仍站上面，安全傳送到最近可行走格（優先身後一格）避免死當。
// ============================================================
function updateCrumbleTiles(dt) {
  // 1) 偵測玩家踏上崩落格 → 開始倒數
  const pcx = Math.floor(player.x), pcy = Math.floor(player.y);
  const pKey = pcy * MAP_W + pcx;
  if (mapAt(pcx, pcy) === TILE_CRUMBLE && !crumbleTimers.has(pKey)) {
    crumbleTimers.set(pKey, CRUMBLE_FUSE);
  }
  // 2) 推進倒數
  for (const [key, remain] of crumbleTimers) {
    const newRemain = remain - dt;
    const x = key % MAP_W, y = Math.floor(key / MAP_W);
    // 已碎裂成牆（格被外力改變）→ 清掉紀錄
    if (mapAt(x, y) !== TILE_CRUMBLE) { crumbleTimers.delete(key); crumbleWarnSet.delete(key); continue; }
    if (newRemain <= CRUMBLE_WARN) crumbleWarnSet.add(key);
    if (newRemain <= 0) {
      // 碎裂：變成磚牆
      MAP[y][x] = 1;
      currentMapVersion++;
      crumbleTimers.delete(key);
      crumbleWarnSet.delete(key);
      pendingReplann = true; // 地形改變：要求自動遊玩重算
      // v2.6：連鎖碎裂 30% 機率——4 鄰格中任一 TILE_CRUMBLE 立即以 0.5s fuse 開始倒數並閃警示
      if (Math.random() < 0.30) {
        const nbrs = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]];
        for (const [nx2, ny2] of nbrs) {
          if (nx2 < 0 || ny2 < 0 || nx2 >= MAP_W || ny2 >= MAP_H) continue;
          if (mapAt(nx2, ny2) !== TILE_CRUMBLE) continue;
          const nk = ny2 * MAP_W + nx2;
          if (!crumbleTimers.has(nk)) {
            crumbleTimers.set(nk, 0.5);
            crumbleWarnSet.add(nk);
            break; // 每次只連鎖一格
          }
        }
      }
      // 碎裂灰塵粒子
      spawnParticle(x + 0.5, y + 0.5, 0.3, 0, 0, 1.5, 0.5, [150, 130, 110], 3);
      // 玩家仍站在該格 → 安全傳送到最近可行走格（避免死當）
      const px = Math.floor(player.x), py = Math.floor(player.y);
      if (px === x && py === y) {
        evacuateFromCrumble(x, y);
      }
    } else {
      crumbleTimers.set(key, newRemain);
    }
  }
}

// 從已碎裂格安全撤離：優先身後一格，否則向外搜尋最近可行走格
function evacuateFromCrumble(cx, cy) {
  // 候選：身後（移動反方向）、上下左右、對角，依可行性第一個放置
  const behindX = cx - Math.round(Math.cos(player.dir));
  const behindY = cy - Math.round(Math.sin(player.dir));
  const cands = [[behindX, behindY], [cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1],
                 [cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1], [cx + 1, cy + 1]];
  for (const [nx, ny] of cands) {
    if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
    // v2.6：排除崩落格本身與已在倒數的崩落格，避免傳送過去立刻踩新倒數形成連鎖
    if (isWalkable(mapAt(nx, ny)) && !isCrumbleTile(mapAt(nx, ny)) && !crumbleTimers.has(ny * MAP_W + nx)) {
      player.x = nx + 0.5; player.y = ny + 0.5;
      spawnParticle(player.x, player.y, 0.5, 0, 0, 1, 0.4, [180, 200, 220], 2.5);
      // v2.5：記錄一次成功安全撤離（crumble_survivor 成就：3 次解鎖）
      crumbleEvacCount++;
      if (crumbleEvacCount >= 3) unlockAchievement('crumble_survivor');
      if (!autoPlay) showToast('地板碎裂！已緊急撤離');
      return;
    }
  }
  // 極罕見：四周全是牆，向外擴大搜尋（保險起見避免死當）
  for (let r = 2; r <= 4; r++) {
    for (let ox = -r; ox <= r; ox++) {
      for (let oy = -r; oy <= r; oy++) {
        const nx = cx + ox, ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        if (isWalkable(mapAt(nx, ny)) && !isCrumbleTile(mapAt(nx, ny)) && !crumbleTimers.has(ny * MAP_W + nx)) {
          player.x = nx + 0.5; player.y = ny + 0.5;
          return;
        }
      }
    }
  }
}

// 鑰匙拾取
function checkKeys() {
  for (const k of keyItems) {
    if (k.collected) continue;
    const d = Math.sqrt((player.x - k.x) ** 2 + (player.y - k.y) ** 2);
    if (d < 0.5) {
      k.collected = true;
      keyCount++;
      playKey();
      spawnParticle(k.x, k.y, 0.5, 0, 0, 1, 0.4, [255, 220, 80], 2);
      updateKeyHUD();
      unlockAchievement('first_key');
    }
  }
}

// 鎖門互動：站在門格旁邊嘗試開門
function checkDoors() {
  // 檢查玩家四周 4 格是否有鎖門，若有且玩家面對/靠近則開門
  const px = Math.floor(player.x), py = Math.floor(player.y);
  // v2.6：移除 [0,0] 自身格（玩家不可能站在門格上，永遠不會命中，純多餘）
  const neighbors = [[1,0],[-1,0],[0,1],[0,-1]];
  for (const [dx, dy] of neighbors) {
    const nx = px + dx, ny = py + dy;
    if (mapAt(nx, ny) === TILE_DOOR) {
      // 玩家必須貼近門格中心
      const doorCenterX = nx + 0.5, doorCenterY = ny + 0.5;
      const d = Math.sqrt((player.x - doorCenterX) ** 2 + (player.y - doorCenterY) ** 2);
      if (d < 0.8) {
        if (keyCount > 0 || autoPlay) {
          if (!autoPlay) keyCount--;
          MAP[ny][nx] = 0;
          currentMapVersion++;
          doorJustOpened = true; // v2.4：分步教學步驟 4（開門）偵測旗標
          pendingReplann = true; // 地形改變：要求自動遊玩重算
          playDoorOpen();
          if (!autoPlay) { showToast('門已開啟'); updateKeyHUD(); }
          spawnParticle(doorCenterX, doorCenterY, 0.5, 0, 0, 1, 0.5, [180, 120, 60], 2);
        } else {
          // 只提示一次（避免每幀刷）
          if (!checkDoors._toastCd || checkDoors._toastCd <= 0) {
            showToast('需要鑰匙');
            checkDoors._toastCd = 1.5;
          }
        }
      }
    }
  }
}

// 傳送點：玩家踩在 A 點傳送到 B 點（半秒冷卻防反覆）
let teleporterCooldown = 0;
function checkTeleporters(dt) {
  if (teleporterCooldown > 0) { teleporterCooldown -= dt; return; }
  if (!teleporters.length) return;
  const cx = Math.floor(player.x), cy = Math.floor(player.y);
  for (const tp of teleporters) {
    if (cx === tp.ax && cy === tp.ay) {
      // 目標格必須可行走，否則不傳送（避免傳進牆裡造成軟鎖）
      if (!isWalkable(mapAt(tp.bx, tp.by))) continue;
      player.x = tp.bx + 0.5; player.y = tp.by + 0.5;
      teleporterCooldown = 0.6;
      spawnParticle(player.x, player.y, 0.5, 0, 0, 1, 0.5, [180, 90, 255], 3);
      if (!autoPlay) showToast('傳送！');
      pendingReplann = true;
      return;
    }
    if (cx === tp.bx && cy === tp.by) {
      if (!isWalkable(mapAt(tp.ax, tp.ay))) continue;
      player.x = tp.ax + 0.5; player.y = tp.ay + 0.5;
      teleporterCooldown = 0.6;
      spawnParticle(player.x, player.y, 0.5, 0, 0, 1, 0.5, [180, 90, 255], 3);
      if (!autoPlay) showToast('傳送！');
      pendingReplann = true;
      return;
    }
  }
}
