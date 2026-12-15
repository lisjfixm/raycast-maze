// --- 小地圖 ---
// 靜態牆面快取到離屏 canvas，僅在地圖變更時重繪；動態元素（玩家/寶石/路徑）節流更新
let miniWallCache = null;
let miniCacheVersion = -1;
let miniLastDynamic = 0;
const MINI_DYNAMIC_INTERVAL = 0.15; // 秒

function invalidateMinimap() { miniCacheVersion = -1; }

function renderMinimap() {
  if (!showMinimap) return;
  const diff = settings.difficulty;
  const showTerrain = (diff === 'easy');
  const showEntities = (diff === 'easy' || diff === 'normal');
  const showPlayer = (diff === 'easy' || diff === 'normal');

  // (2) 動態元素節流（終點脈動、寶石、玩家、路徑）：
  // 必須在清空背景之前檢查，否則節流幀會清空畫面卻不重繪動態元素，導致閃爍。
  const now = frameNow / 1000;
  if (now - miniLastDynamic < MINI_DYNAMIC_INTERVAL) return;
  miniLastDynamic = now;

  const mw = miniCanvas.width, mh = miniCanvas.height;
  const cellW = mw / MAP_W;
  const cellH = mh / MAP_H;

  // 背景
  miniCtx.fillStyle = '#0a0a12';
  miniCtx.fillRect(0, 0, mw, mh);

  // (1) 靜態牆面：僅簡單難度顯示地形
  if (showTerrain) {
    if (!miniWallCache || miniCacheVersion !== currentMapVersion) {
      if (!miniWallCache) {
        miniWallCache = document.createElement('canvas');
        miniWallCache.width = mw; miniWallCache.height = mh;
      }
      const mc = miniWallCache.getContext('2d');
      mc.fillStyle = '#0a0a12';
      mc.fillRect(0, 0, mw, mh);
      for (let y = 0; y < MAP_H; y++) {
        for (let x = 0; x < MAP_W; x++) {
          const cell = MAP[y][x];
          if (cell === 1) mc.fillStyle = '#3a5a8a';
          else if (cell === 2) mc.fillStyle = '#4af';
          else if (cell === TILE_DOOR) mc.fillStyle = '#a75';
          else if (cell === TILE_SPIKE) { mc.fillStyle = '#533'; mc.fillRect(x * cellW, y * cellH, cellW + 0.5, cellH + 0.5); continue; }
          else if (cell === TILE_BOOST) mc.fillStyle = '#a87028'; // v5.0：加速地板琥珀點
          else continue;
          mc.fillRect(x * cellW, y * cellH, cellW + 0.5, cellH + 0.5);
        }
      }
      miniCacheVersion = currentMapVersion;
    }
    miniCtx.drawImage(miniWallCache, 0, 0);
  }

  // 起點標記 (綠色方框) — 僅 easy/normal
  if (showEntities) {
    miniCtx.strokeStyle = '#4f4';
    miniCtx.lineWidth = 1.5;
    miniCtx.strokeRect(Math.floor(START.x) * cellW, Math.floor(START.y) * cellH, cellW, cellH);
  }
  // 終點標記 (金色脈動方框) — 所有難度都顯示
  const endPulse = 0.5 + Math.sin(frameNow * 0.005) * 0.5;
  miniCtx.strokeStyle = `rgba(255, ${180 + endPulse * 75}, 0, ${0.7 + endPulse * 0.3})`;
  miniCtx.lineWidth = 2;
  miniCtx.strokeRect(Math.floor(END.x) * cellW - 1, Math.floor(END.y) * cellH - 1, cellW + 2, cellH + 2);
  miniCtx.fillStyle = `rgba(255, 200, 0, ${0.15 + endPulse * 0.15})`;
  miniCtx.fillRect(Math.floor(END.x) * cellW, Math.floor(END.y) * cellH, cellW, cellH);
  // 寶石位置（青色點）— 僅 easy/normal
  if (showEntities) {
    miniCtx.fillStyle = '#4ff';
    for (const gem of gems) {
      if (gem.collected) continue;
      miniCtx.beginPath();
      miniCtx.arc(gem.x * cellW, gem.y * cellH, 2.5, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
  // v3.3：透視藥水——不分難度，以淡青色小環標示未收集寶石（不擋視野）
  if (clairTimer > 0) {
    const pulse = 0.5 + Math.sin(frameNow * 0.008) * 0.5;
    miniCtx.strokeStyle = `rgba(120, 255, 200, ${0.55 + pulse * 0.35})`;
    miniCtx.lineWidth = 1;
    for (const gem of gems) {
      if (gem.collected) continue;
      miniCtx.beginPath();
      miniCtx.arc(gem.x * cellW, gem.y * cellH, 3.5, 0, Math.PI * 2);
      miniCtx.stroke();
    }
  }
  // 敵人位置（紅點）— 預設 easy/normal；地圖卷軸或閃電揭露時不受難度限制
  const showEnemies = showEntities || revealTimer > 0 || lightningRevealT > 0;
  if (showEnemies) {
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      if (e.type === 'boss') {
        miniCtx.fillStyle = '#f00';
        miniCtx.beginPath();
        miniCtx.arc(e.x * cellW, e.y * cellH, 5, 0, Math.PI * 2);
        miniCtx.fill();
        miniCtx.strokeStyle = '#f88';
        miniCtx.lineWidth = 1;
        miniCtx.stroke();
      } else {
        // v2.5：潛伏者在小地圖固定以青灰點顯示位置（否則隱形無法反制）
        miniCtx.fillStyle = (e.type === 'lurker') ? '#8fb0b8' : '#f44';
        miniCtx.beginPath();
        miniCtx.arc(e.x * cellW, e.y * cellH, 2.5, 0, Math.PI * 2);
        miniCtx.fill();
      }
    }
  }
  // 學習模式路徑：玩家(白) / 最優(綠)
  if (settings.learningMode && learningPath.length > 1) {
    miniCtx.strokeStyle = 'rgba(255,255,255,0.7)';
    miniCtx.lineWidth = 1.5;
    miniCtx.beginPath();
    for (let i = 0; i < learningPath.length; i++) {
      const p = learningPath[i];
      const px = (p.x + 0.5) * cellW, py = (p.y + 0.5) * cellH;
      if (i === 0) miniCtx.moveTo(px, py); else miniCtx.lineTo(px, py);
    }
    miniCtx.stroke();
  }
  if (learningOptPath && learningOptPath.length > 1) {
    miniCtx.strokeStyle = 'rgba(80,255,140,0.7)';
    miniCtx.lineWidth = 1.5;
    miniCtx.beginPath();
    for (let i = 0; i < learningOptPath.length; i++) {
      const p = learningOptPath[i];
      const px = (p.x + 0.5) * cellW, py = (p.y + 0.5) * cellH;
      if (i === 0) miniCtx.moveTo(px, py); else miniCtx.lineTo(px, py);
    }
    miniCtx.stroke();
  }
  // 鑰匙位置（金點）— 僅 easy/normal
  if (showEntities) {
    miniCtx.fillStyle = '#fc4';
    for (const k of keyItems) {
      if (k.collected) continue;
      miniCtx.beginPath();
      miniCtx.arc(k.x * cellW, k.y * cellH, 2, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
  // 玩家位置 + 朝向 + FOV — 僅 easy/normal
  if (showPlayer) {
    const px = player.x * cellW;
    const py = player.y * cellH;
    miniCtx.fillStyle = '#ff4';
    miniCtx.beginPath();
    miniCtx.arc(px, py, 3, 0, Math.PI * 2);
    miniCtx.fill();
    miniCtx.strokeStyle = 'rgba(255,255,68,0.6)';
    miniCtx.lineWidth = 1;
    miniCtx.beginPath();
    miniCtx.moveTo(px, py);
    miniCtx.lineTo(px + Math.cos(player.dir) * 12, py + Math.sin(player.dir) * 12);
    miniCtx.stroke();
    miniCtx.fillStyle = 'rgba(68,170,255,0.1)';
    miniCtx.beginPath();
    miniCtx.moveTo(px, py);
    miniCtx.arc(px, py, 14, player.dir - player.fov/2, player.dir + player.fov/2);
    miniCtx.closePath();
    miniCtx.fill();
  }

  // 演算法對比模式：繪製 4 條路徑 — 僅 easy/normal
  if (showEntities && compareMode && compareResults) {
    for (const a of ['astar', 'bfs', 'dfs', 'greedy']) {
      const r = compareResults[a];
      if (!r || !r.path) continue;
      miniCtx.strokeStyle = ALGO_COLORS[a];
      miniCtx.lineWidth = (a === pathfindAlgo) ? 2 : 1;
      miniCtx.beginPath();
      for (let i = 0; i < r.path.length; i++) {
        const pxx = (r.path[i].x + 0.5) * cellW;
        const pyy = (r.path[i].y + 0.5) * cellH;
        if (i === 0) miniCtx.moveTo(pxx, pyy);
        else miniCtx.lineTo(pxx, pyy);
      }
      miniCtx.stroke();
    }
  }
  // 自動遊玩路徑可視化 — 僅 easy/normal
  if (showEntities && autoPlay && autoPath.length > 1) {
    const px = player.x * cellW;
    const py = player.y * cellH;
    miniCtx.strokeStyle = ALGO_COLORS[pathfindAlgo] || 'rgba(170,68,255,0.6)';
    miniCtx.lineWidth = 2;
    miniCtx.beginPath();
    for (let i = autoPathIndex; i < autoPath.length; i++) {
      const pxx = (autoPath[i].x + 0.5) * cellW;
      const pyy = (autoPath[i].y + 0.5) * cellH;
      if (i === autoPathIndex) miniCtx.moveTo(px, py);
      else miniCtx.lineTo(pxx, pyy);
    }
    miniCtx.stroke();
    // 路徑點
    miniCtx.fillStyle = ALGO_COLORS[pathfindAlgo] || 'rgba(170,68,255,0.8)';
    for (let i = autoPathIndex; i < autoPath.length; i += 2) {
      const pxx = (autoPath[i].x + 0.5) * cellW;
      const pyy = (autoPath[i].y + 0.5) * cellH;
      miniCtx.beginPath();
      miniCtx.arc(pxx, pyy, 1.5, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
  // 幽靈玩家位置 — 僅 easy/normal
  if (showEntities && ghostMode && ghost) {
    miniCtx.fillStyle = 'rgba(255,255,255,0.7)';
    miniCtx.beginPath();
    miniCtx.arc(ghost.x * cellW, ghost.y * cellH, 2.5, 0, Math.PI * 2);
    miniCtx.fill();
  }
  // v7.0：塔防模式標記（路徑 / 巢穴 / 家 / 塔 / 塔防敵人）
  if (settings.towerDefense) {
    if (tdPath.length > 1) {
      miniCtx.strokeStyle = 'rgba(180,130,80,0.55)';
      miniCtx.lineWidth = 1.5;
      miniCtx.setLineDash([3, 3]);
      miniCtx.beginPath();
      tdPath.forEach((p, i) => {
        const px = (p.x + 0.5) * cellW, py = (p.y + 0.5) * cellH;
        if (i === 0) miniCtx.moveTo(px, py); else miniCtx.lineTo(px, py);
      });
      miniCtx.stroke();
      miniCtx.setLineDash([]);
    }
    if (tdNest) {
      miniCtx.fillStyle = '#6b4426';
      miniCtx.fillRect(tdNest.x * cellW - 1, tdNest.y * cellH - 1, cellW + 2, cellH + 2);
      miniCtx.strokeStyle = '#3a2412'; miniCtx.lineWidth = 1;
      miniCtx.strokeRect(tdNest.x * cellW - 1, tdNest.y * cellH - 1, cellW + 2, cellH + 2);
    }
    if (tdHome) {
      miniCtx.fillStyle = '#3fbf7f';
      miniCtx.fillRect(tdHome.x * cellW - 1, tdHome.y * cellH - 1, cellW + 2, cellH + 2);
      miniCtx.strokeStyle = '#2a8a5a';
      miniCtx.strokeRect(tdHome.x * cellW - 1, tdHome.y * cellH - 1, cellW + 2, cellH + 2);
    }
    const towerCol = { gun: '#f5a623', ice: '#6fc7ff', cannon: '#b85c38' };
    for (const t of towers) {
      miniCtx.fillStyle = towerCol[t.type] || '#f5a623';
      miniCtx.beginPath();
      miniCtx.arc(t.x * cellW, t.y * cellH, 2.5, 0, Math.PI * 2);
      miniCtx.fill();
    }
    miniCtx.fillStyle = '#ff8a5c';
    for (const e of tdEnemies) {
      if (e.reachedHome || e.hp <= 0) continue;
      miniCtx.beginPath();
      miniCtx.arc(e.x * cellW, e.y * cellH, 2.5, 0, Math.PI * 2);
      miniCtx.fill();
    }
  }
  // v7.0：密室標記（開關 / 箱子 / 壓板）
  if (settings.escapeRoom) {
    for (const s of erSwitches) {
      miniCtx.fillStyle = s.lit ? '#ffd54a' : '#7a828e';
      miniCtx.beginPath();
      miniCtx.arc((s.x + 0.5) * cellW, (s.y + 0.5) * cellH, 2.5, 0, Math.PI * 2);
      miniCtx.fill();
    }
    if (erBox) {
      miniCtx.fillStyle = '#b8864b';
      miniCtx.fillRect((erBox.x + 0.2) * cellW, (erBox.y + 0.2) * cellH, cellW * 0.6, cellH * 0.6);
    }
    if (erPlate) {
      miniCtx.fillStyle = '#9aa0ad';
      miniCtx.fillRect((erPlate.x + 0.25) * cellW, (erPlate.y + 0.25) * cellH, cellW * 0.5, cellH * 0.5);
    }
  }
  // v7.0：潛入寶物（金菱形）
  if (settings.stealthMode && stealthTreasure && !stealthTreasureTaken) {
    miniCtx.fillStyle = '#ffd74a';
    miniCtx.beginPath();
    miniCtx.moveTo(stealthTreasure.x * cellW, (stealthTreasure.y - 0.3) * cellH);
    miniCtx.lineTo((stealthTreasure.x + 0.3) * cellW, stealthTreasure.y * cellH);
    miniCtx.lineTo(stealthTreasure.x * cellW, (stealthTreasure.y + 0.3) * cellH);
    miniCtx.lineTo((stealthTreasure.x - 0.3) * cellW, stealthTreasure.y * cellH);
    miniCtx.closePath(); miniCtx.fill();
  }
  // v7.0：視野錐（潛入模式，淡紅扇形）
  if (settings.stealthMode) {
    miniCtx.fillStyle = 'rgba(255,90,60,0.13)';
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      miniCtx.beginPath();
      miniCtx.moveTo(e.x * cellW, e.y * cellH);
      miniCtx.arc(e.x * cellW, e.y * cellH, STEALTH_SEE_RANGE * cellW, e.dir - 0.5, e.dir + 0.5);
      miniCtx.closePath(); miniCtx.fill();
    }
  }
  // v7.0：獵殺精英：金色雙環
  if (settings.huntMode) {
    for (const e of huntElites) {
      if (e.state === 'dead') continue;
      miniCtx.strokeStyle = '#ffd73c';
      miniCtx.lineWidth = 1.5;
      miniCtx.beginPath();
      miniCtx.arc(e.x * cellW, e.y * cellH, 4.5, 0, Math.PI * 2);
      miniCtx.stroke();
    }
  }
}

// --- 碰撞 ---
