function toggleGodView() {
  if (!gameStarted || gameWon || playerDead) return;
  godView = !godView;
  const gv = document.getElementById('god-view');
  const b = document.getElementById('btn-god');
  if (gv) gv.style.display = godView ? 'flex' : 'none';
  if (b) b.classList.toggle('active', godView);
  // v2.6：body 標記 god-open，讓移動端搖桿/按鈕浮到上帝畫布之上仍可操控
  document.body.classList.toggle('god-open', godView);
  if (godView) {
    if (document.pointerLockElement) document.exitPointerLock();
    renderGodView();
  }
}

function render() {
  if (godView) { renderGodView(); return; }
  ensureBuffers();
  const imageData = frameImageData;
  const buf = imageData.data;

  const dirX = Math.cos(player.dir);
  const dirY = Math.sin(player.dir);
  const planeLen = Math.tan(player.fov / 2);
  const planeX = -dirY * planeLen;
  const planeY = dirX * planeLen;

  // v7.0：重建貼地標記快取（路徑格 + 潛入視野錐格），每幀一次
  if (settings.towerDefense) {
    const tdKey = tdPath.length + '_' + (tdPath[0] ? tdPath[0].x + ',' + tdPath[0].y : '') + '_' + (tdPath[tdPath.length - 1] ? tdPath[tdPath.length - 1].x + ',' + tdPath[tdPath.length - 1].y : '');
    if (tdKey !== tdPathCacheKey) {
      tdPathCellSet.clear();
      for (const p of tdPath) tdPathCellSet.add(p.y * MAP_W + p.x);
      tdPathCacheKey = tdKey;
    }
  } else if (tdPathCacheKey !== '') {
    tdPathCellSet.clear(); tdPathCacheKey = '';
  }
  stealthConeCells.clear();
  if (settings.stealthMode) {
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      const r = STEALTH_SEE_RANGE;
      const gx0 = Math.max(0, Math.floor(e.x - r)), gx1 = Math.min(MAP_W - 1, Math.ceil(e.x + r));
      const gy0 = Math.max(0, Math.floor(e.y - r)), gy1 = Math.min(MAP_H - 1, Math.ceil(e.y + r));
      for (let cy = gy0; cy <= gy1; cy++) {
        for (let cx = gx0; cx <= gx1; cx++) {
          const dx = cx + 0.5 - e.x, dy = cy + 0.5 - e.y;
          const d = Math.hypot(dx, dy);
          if (d > r) continue;
          let a = Math.atan2(dy, dx) - e.dir;
          while (a > Math.PI) a -= Math.PI * 2;
          while (a < -Math.PI) a += Math.PI * 2;
          if (Math.abs(a) < 0.5) stealthConeCells.add(cy * MAP_W + cx);
        }
      }
    }
  }

  // 視角晃動：僅渲染時偏移垂直位置，不影響碰撞
  const renderY = player.y + bobOffset;

  for (let x = 0; x < W; x++) {
    const cameraX = 2 * x / W - 1;
    const rayDirX = dirX + planeX * cameraX;
    const rayDirY = dirY + planeY * cameraX;

    let mapX = Math.floor(player.x);
    let mapY = Math.floor(renderY);
    const deltaDistX = Math.abs(1 / rayDirX);
    const deltaDistY = Math.abs(1 / rayDirY);

    let stepX, stepY, sideDistX, sideDistY;
    if (rayDirX < 0) { stepX = -1; sideDistX = (player.x - mapX) * deltaDistX; }
    else { stepX = 1; sideDistX = (mapX + 1 - player.x) * deltaDistX; }
    if (rayDirY < 0) { stepY = -1; sideDistY = (renderY - mapY) * deltaDistY; }
    else { stepY = 1; sideDistY = (mapY + 1 - renderY) * deltaDistY; }

    let hit = 0, side = 0, wallType = 1, steps = 0;
    const maxSteps = MAP_W + MAP_H + 4; // 依地圖大小動態上限，避免大迷宮射線提前中斷
    while (!hit && steps < maxSteps) {
      if (sideDistX < sideDistY) { sideDistX += deltaDistX; mapX += stepX; side = 0; }
      else { sideDistY += deltaDistY; mapY += stepY; side = 1; }
      const cell = mapAt(mapX, mapY);
      if (isBlocking(cell)) { hit = 1; wallType = cell; }
      steps++;
    }

    let perpWallDist;
    if (side === 0) perpWallDist = (mapX - player.x + (1 - stepX) / 2) / rayDirX;
    else perpWallDist = (mapY - renderY + (1 - stepY) / 2) / rayDirY;
    if (perpWallDist < 0.001) perpWallDist = 0.001;
    zBuffer[x] = perpWallDist;

    const lineHeight = Math.floor(H / perpWallDist);
    let drawStart = Math.floor(-lineHeight / 2 + H / 2);
    let drawEnd = Math.floor(lineHeight / 2 + H / 2);
    if (drawStart < 0) drawStart = 0;
    if (drawEnd >= H) drawEnd = H - 1;

    let wallX;
    if (side === 0) wallX = renderY + perpWallDist * rayDirY;
    else wallX = player.x + perpWallDist * rayDirX;
    wallX -= Math.floor(wallX);
    let texX = Math.floor(wallX * TEX_SIZE);
    if (side === 0 && rayDirX > 0) texX = TEX_SIZE - texX - 1;
    if (side === 1 && rayDirY < 0) texX = TEX_SIZE - texX - 1;

    let tex, isGlow = false;
    if (wallType === 2) { tex = textures.glow; isGlow = true; }
    else if (wallType === TILE_DOOR) { tex = textures.wood; }
    else if (wallType === TILE_BARS) { tex = textures.bars; }
    else {
      // 依格子座標雜湊分配紋理，變化更自然
      const h = ((mapX * 7 + mapY * 13) % 4 + 4) % 4;
      // 部分磚牆隨機變為藤蔓牆（雜湊決定）
      const vine = ((mapX * 31 + mapY * 17) % 7) === 0;
      // 新紋理：苔蘚(石牆變體)、水晶(自帶光源)、裂縫磚牆
      const mossH = ((mapX * 11 + mapY * 19) % 9) === 0;
      const crystalH = ((mapX * 23 + mapY * 29) % 11) === 0;
      const crackedH = ((mapX * 5 + mapY * 3) % 8) === 0;
      if (crystalH) { tex = textures.crystal; isGlow = true; }
      else if (mossH) tex = textures.moss;
      else if (vine) tex = textures.vine;
      else if (crackedH) tex = textures.cracked;
      else if (h === 0) tex = textures.stone;
      else if (h === 2) tex = textures.metal;
      else tex = textures.brick;
    }
    const texData = tex.data;

    // 預先計算本欄共用的光照因子（避免每像素重複計算與配置陣列）
    const fogWall = Math.min(1, perpWallDist / CONFIG.fogDistance);
    let brightWall = torchOn
      ? 0.3 + torchIntensity * 0.9 / (1 + perpWallDist * 0.15)
      : 0.25 / (1 + perpWallDist * 0.1);
    // 日夜循環：環境光縮放（白天更亮、夜晚更暗、手電筒夜晚更強）
    brightWall *= ambientMult;
    if (torchOn) brightWall *= (1 + (1 - ambientMult) * 0.6); // 夜晚手電筒相對更亮
    if (side === 1) brightWall *= 0.7;
    if (isGlow) {
      brightWall = 0.8 + Math.sin(frameNow * 0.003) * 0.2;
    }
    const visFog = fogWall * (isGlow ? 0.24 : 0.8);
    const brightVis = brightWall * (1 - visFog);
    const fogR = ambientFog[0], fogG = ambientFog[1], fogB = ambientFog[2];

    const texStep = TEX_SIZE / lineHeight;
    let texPos = (drawStart - H / 2 + lineHeight / 2) * texStep;
    for (let y = drawStart; y <= drawEnd; y++) {
      const texY = Math.min(TEX_SIZE - 1, Math.floor(texPos));
      texPos += texStep;
      const ti = (texY * TEX_SIZE + texX) * 4;
      let r = texData[ti] * brightVis + fogR * visFog;
      let g = texData[ti+1] * brightVis + fogG * visFog;
      let b = texData[ti+2] * brightVis + fogB * visFog;
      if (r > 255) r = 255;
      if (g > 255) g = 255;
      if (b > 255) b = 255;
      const pi = (y * W + x) * 4;
      buf[pi] = r; buf[pi+1] = g; buf[pi+2] = b; buf[pi+3] = 255;
    }

    // 天花板：依日夜循環的漸層（星點於 putImageData 後疊加，較高效）
    // v3.3：ambientSkyTop/Bot 提到欄迴圈外，避免每像素重讀陣列
    const sr = ambientSkyTop[0], sg = ambientSkyTop[1], sb = ambientSkyTop[2];
    const tr = ambientSkyBot[0], tg = ambientSkyBot[1], tb = ambientSkyBot[2];
    for (let y = 0; y < drawStart; y++) {
      const pi = (y * W + x) * 4;
      const t = y / (H / 2);
      const fog = t * 0.7;
      buf[pi]   = sr * (1 - fog) + tr * fog;
      buf[pi+1] = sg * (1 - fog) + tg * fog;
      buf[pi+2] = sb * (1 - fog) + tb * fog;
      buf[pi+3] = 255;
    }
    // 地板
    for (let y = drawEnd + 1; y < H; y++) {
      const pi = (y * W + x) * 4;
      const t = (y - H / 2) / (H / 2);
      const fog = t * 0.6;
      const rowDist = (H / 2) / (y - H / 2 + 0.001);
      const floorX = player.x + rowDist * rayDirX;
      const floorY = renderY + rowDist * rayDirY;
      const fx = Math.floor(floorX * 4) % 2;
      const fy = Math.floor(floorY * 4) % 2;
      const tile = (fx + fy) % 2;

      // 判斷是否在起點或終點格子上
      const cellMX = Math.floor(floorX);
      const cellMY = Math.floor(floorY);
      const isStartCell = (cellMX === Math.floor(START.x) && cellMY === Math.floor(START.y));
      const isEndCell = (cellMX === Math.floor(END.x) && cellMY === Math.floor(END.y));
      // v3.3：mapAt 只算一次，避免尖刺/冰/崩落三分支重複查詢
      const cellTile = mapAt(cellMX, cellMY);

      let baseR, baseG, baseB;
      if (isStartCell) {
        // 起點：綠色棋盤
        baseR = tile ? 30 : 20;
        baseG = tile ? 120 : 90;
        baseB = tile ? 40 : 30;
      } else if (isEndCell) {
        // 終點：金色脈動
        const pulse = 0.5 + Math.sin(frameNow * 0.004) * 0.5;
        baseR = tile ? 180 + pulse * 60 : 140 + pulse * 50;
        baseG = tile ? 140 + pulse * 50 : 100 + pulse * 40;
        baseB = tile ? 20 : 15;
      } else if (cellTile === TILE_SPIKE) {
        // 尖刺陷阱：深紅底 + 四個亮紅尖刺（依玩家距離升起）
        const lx = floorX - cellMX, ly = floorY - cellMY;
        const gx = (lx < 0.5 ? 0.25 : 0.75);
        const gy = (ly < 0.5 ? 0.25 : 0.75);
        const sdx = lx - gx, sdy = ly - gy;
        const d2 = sdx*sdx + sdy*sdy;
        const dpx = player.x - (cellMX + 0.5), dpy = player.y - (cellMY + 0.5);
        const dToPlayer = Math.sqrt(dpx*dpx + dpy*dpy);
        const rise = Math.max(0, 1 - dToPlayer / 2.5);
        baseR = tile ? 45 : 32; baseG = 12; baseB = 12;
        if (d2 < 0.022) {
          const bright = 130 + rise * 110;
          baseR = bright; baseG = 40; baseB = 40;
        }
      } else if (cellTile === TILE_ICE) {
        // v2.5：冰面——冰藍色棋盤，略帶高光反射感
        baseR = tile ? 120 : 95;
        baseG = tile ? 195 : 165;
        baseB = tile ? 225 : 195;
        // 微弱高光閃爍（冰晶反光）
        const sparkle = (Math.sin(floorX * 6.3 + floorY * 4.1) * 0.5 + 0.5) * 12;
        baseR += sparkle; baseG += sparkle; baseB += sparkle;
      } else if (cellTile === TILE_CRUMBLE) {
        // v2.5：崩落地板——灰褐基底；倒數中依 crackState 紅色警示閃爍
        baseR = tile ? 90 : 70;
        baseG = tile ? 78 : 60;
        baseB = tile ? 70 : 55;
        // 倒數最後 0.3 秒紅色警示（由 updateCrumbleTiles 寫入 crumbleWarn 集合）
        if (crumbleWarnSet && crumbleWarnSet.has(cellMY * MAP_W + cellMX)) {
          const blink = (Math.floor(frameNow / 90) % 2 === 0) ? 55 : 0;
          baseR += blink; baseG *= 0.5; baseB *= 0.5;
        }
      } else if (cellTile === TILE_MIRE) {
        // v4.0：積水——深青灰 #3a5a6a 純地板著色，無動畫（踏入才噴水泡粒子）
        baseR = tile ? 58 : 46;
        baseG = tile ? 90 : 72;
        baseB = tile ? 106 : 84;
      } else if (cellTile === TILE_BOOST) {
        // v5.0：加速地板——暖琥珀基底 + 靜態 chevron（<<<）暗示方向感，紋理克制無動畫
        baseR = tile ? 150 : 120;
        baseG = tile ? 96 : 76;
        baseB = tile ? 40 : 32;
        const lxf = floorX - cellMX, lyf = floorY - cellMY;
        // chevron 條帶：沿 x 方向每 0.33 格一條 V 形亮線（靜態，只用空間函式）
        const chevBand = Math.abs(((lxf * 3) % 1) - 0.5);
        const chevLine = Math.max(0, 1 - Math.abs(chevBand - Math.abs(lyf - 0.5) * 0.9) / 0.06);
        baseR += chevLine * 55; baseG += chevLine * 38; baseB += chevLine * 8;
      } else {
        baseR = tile ? 50 : 40;
        baseG = tile ? 48 : 38;
        baseB = tile ? 52 : 42;
        // 石磚縫：每格邊緣變暗
        const lxf = floorX - cellMX, lyf = floorY - cellMY;
        const edge = Math.min(lxf, 1 - lxf, lyf, 1 - lyf);
        if (edge < 0.06) { baseR *= 0.6; baseG *= 0.6; baseB *= 0.6; }
        // 輕微雜訊
        const n = (Math.sin(floorX * 12.9) * Math.cos(floorY * 7.8)) * 4;
        baseR += n; baseG += n; baseB += n;
      }

      if (torchOn) {
        const light = torchIntensity * 0.6 / (1 + rowDist * 0.2);
        const am = ambientMult * (1 + (1 - ambientMult) * 0.6);
        baseR += light * 80 * am; baseG += light * 80 * am; baseB += light * 90 * am;
      }
      // 環境光（日夜循環）：遠處地板被環境光照亮
      {
        const amb = ambientMult * 0.5 / (1 + rowDist * 0.15);
        baseR += amb * 30; baseG += amb * 32; baseB += amb * 40;
      }
      // 終點格子自帶光暈
      if (isEndCell) {
        const glow = 0.4 / (1 + rowDist * 0.3);
        baseR += glow * 100; baseG += glow * 70;
      }
      // 自動遊玩路徑光帶：即將走=青色亮，已走=暗藍
      if (pathMarkGrid && cellMX >= 0 && cellMY >= 0 && cellMX < MAP_W && cellMY < MAP_H) {
        const mk = pathMarkGrid[cellMY * MAP_W + cellMX];
        if (mk === 1) {
          const g = 0.55 / (1 + rowDist * 0.25);
          baseR += g * 40; baseG += g * 200; baseB += g * 220;
        } else if (mk === 2) {
          const g = 0.18 / (1 + rowDist * 0.25);
          baseR += g * 30; baseG += g * 90; baseB += g * 110;
        }
      }
      // v7.0：塔防路徑貼地暗紋（暖棕細帶，不擋視野）
      if (settings.towerDefense && tdPathCellSet.has(cellMY * MAP_W + cellMX)) {
        const g = 0.35 / (1 + rowDist * 0.25);
        baseR += g * 40; baseG += g * 28; baseB += g * 18;
      }
      // v7.0：潛入敵人視野錐（貼地淡紅薄層）
      if (settings.stealthMode && stealthConeCells.has(cellMY * MAP_W + cellMX)) {
        const g = 0.30 / (1 + rowDist * 0.25);
        baseR += g * 70; baseG += g * 22; baseB += g * 14;
      }
      buf[pi] = Math.min(255, baseR * (1 - fog) + 12 * fog);
      buf[pi+1] = Math.min(255, baseG * (1 - fog) + 12 * fog);
      buf[pi+2] = Math.min(255, baseB * (1 - fog) + 16 * fog);
      buf[pi+3] = 255;
    }
  }

  // --- 精靈渲染：光柱 / 寶石 / 粒子，統一依深度由遠到近排序後繪製 ---
  const invDetSpr = 1.0 / (planeX * dirY - dirX * planeY);
  // v2.5：drawList 改為預配置池（drawListPool + drawCount），取代每幀 new Array 與 push 小物件
  drawCount = 0;
  const addDraw = (depth, kind, ref) => {
    if (drawCount >= DRAWLIST_POOL_SIZE) return;
    const slot = drawListPool[drawCount];
    slot.depth = depth; slot.kind = kind; slot.ref = ref;
    drawCount++;
  };

  // 收集終點光柱
  if (!gameWon) {
    const sX = END.x - player.x, sY = END.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY > 0.1) {
      addDraw(tY, 'beam', null);
    }
  }
  // 收集寶石
  for (const gem of gems) {
    if (gem.collected) continue;
    const sX = gem.x - player.x, sY = gem.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'gem', gem);
  }
  // 收集敵人
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const sX = e.x - player.x, sY = e.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'enemy', e);
  }
  // 收集鑰匙
  for (const k of keyItems) {
    if (k.collected) continue;
    const sX = k.x - player.x, sY = k.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'key', k);
  }
  // 收集道具
  for (const it of items) {
    if (it.collected) continue;
    const sX = it.x - player.x, sY = it.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'item', it);
  }
  // 收集粒子（跳過已死亡/遠處/不可見；v2.5 物件池需檢查 active）
  for (const p of particles) {
    if (!p.active || p.life <= 0) continue;
    const sX = p.x - player.x, sY = p.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'particle', p);
  }
  // 收集投射物（v2.5 物件池需檢查 active）
  for (const pr of projectiles) {
    if (!pr.active) continue;
    const sX = pr.x - player.x, sY = pr.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY <= 0.1) continue;
    addDraw(tY, 'proj', pr);
  }
  // 收集幽靈玩家（半透明白色精靈）
  if (ghostMode && ghost) {
    const sX = ghost.x - player.x, sY = ghost.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY > 0.1) addDraw(tY, 'ghost', null);
  }
  // v7.0：塔防實體（塔 / 塔防敵人 / 巢穴 / 家）
  if (settings.towerDefense) {
    for (const t of towers) {
      const sX = t.x - player.x, sY = t.y - player.y;
      const tY = invDetSpr * (-planeY * sX + planeX * sY);
      if (tY <= 0.1) continue;
      addDraw(tY, 'tower', t);
    }
    for (const e of tdEnemies) {
      if (e.reachedHome || e.hp <= 0) continue;
      const sX = e.x - player.x, sY = e.y - player.y;
      const tY = invDetSpr * (-planeY * sX + planeX * sY);
      if (tY <= 0.1) continue;
      addDraw(tY, 'td-enemy', e);
    }
    if (tdNest) {
      const nx = tdNest.x + 0.5, ny = tdNest.y + 0.5;
      const tY = invDetSpr * (-planeY * (nx - player.x) + planeX * (ny - player.y));
      if (tY > 0.1) addDraw(tY, 'td-nest', tdNest);
    }
    if (tdHome) {
      const hx = tdHome.x + 0.5, hy = tdHome.y + 0.5;
      const tY = invDetSpr * (-planeY * (hx - player.x) + planeX * (hy - player.y));
      if (tY > 0.1) addDraw(tY, 'td-home', tdHome);
    }
  }
  // v7.0：密室實體（開關 / 箱子 / 壓板；座標為整格，渲染時補 0.5 置中）
  if (settings.escapeRoom) {
    for (const s of erSwitches) {
      const sx = s.x + 0.5, sy = s.y + 0.5;
      const tY = invDetSpr * (-planeY * (sx - player.x) + planeX * (sy - player.y));
      if (tY <= 0.1) continue;
      addDraw(tY, 'er-switch', s);
    }
    if (erBox) {
      const bx = erBox.x + 0.5, by = erBox.y + 0.5;
      const tY = invDetSpr * (-planeY * (bx - player.x) + planeX * (by - player.y));
      if (tY > 0.1) addDraw(tY, 'er-box', erBox);
    }
    if (erPlate) {
      const pxx = erPlate.x + 0.5, pyy = erPlate.y + 0.5;
      const tY = invDetSpr * (-planeY * (pxx - player.x) + planeX * (pyy - player.y));
      if (tY > 0.1) addDraw(tY, 'er-plate', erPlate);
    }
  }
  // v7.0：潛入寶物（未被偷取）
  if (settings.stealthMode && stealthTreasure && !stealthTreasureTaken) {
    const sX = stealthTreasure.x - player.x, sY = stealthTreasure.y - player.y;
    const tY = invDetSpr * (-planeY * sX + planeX * sY);
    if (tY > 0.1) addDraw(tY, 'treasure', stealthTreasure);
  }
  // 遠 → 近（v2.5：僅排序前 drawCount 個槽位，插入排序 n 小可忽略）
  for (let i = 1; i < drawCount; i++) {
    const key = drawListPool[i];
    let j = i - 1;
    while (j >= 0 && drawListPool[j].depth < key.depth) { drawListPool[j + 1] = drawListPool[j]; j--; }
    drawListPool[j + 1] = key;
  }

  for (let di = 0; di < drawCount; di++) {
    const sp = drawListPool[di];
    if (sp.kind === 'beam') {
      const tY = sp.depth;
      const sX = END.x - player.x, sY = END.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const beamHeight = Math.floor(H / tY * 1.5);
      const beamWidth = Math.floor(H / tY * 0.4);
      const drawStartY = Math.floor(-beamHeight / 2 + H / 2);
      const drawStartX = Math.floor(-beamWidth / 2 + spriteScreenX);
      const drawEndX = Math.floor(beamWidth / 2 + spriteScreenX);
      const pulse = 0.5 + Math.sin(frameNow * 0.005) * 0.5;
      const allGemsDone = gemsTotal > 0 && gemsCollected >= gemsTotal;
      // v6.0：潛入未偷寶物 / 獵殺未殺夠 → 出口光柱灰色（封鎖中）
      const exitLocked = (settings.stealthMode && !stealthTreasureTaken) || (settings.huntMode && huntKills < huntQuota);

      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY < zBuffer[stripe]) {
          const stripePos = (stripe - drawStartX) / beamWidth;
          const centerDist = Math.abs(stripePos - 0.5) * 2;
          const alpha = (1 - centerDist * centerDist) * (0.35 + pulse * 0.25);
          for (let y = Math.max(0, drawStartY); y < H; y++) {
            const vertPos = (y - drawStartY) / beamHeight;
            const vertFade = Math.max(0, 1 - vertPos * 0.7);
            const a = alpha * vertFade;
            if (a <= 0.01) continue;
            const pi = (y * W + stripe) * 4;
            if (exitLocked) {
              // 灰色封印光柱
              const g = 120 + pulse * 30;
              buf[pi]   = buf[pi]   * (1 - a) + g * a;
              buf[pi+1] = buf[pi+1] * (1 - a) + g * a;
              buf[pi+2] = buf[pi+2] * (1 - a) + g * a;
            } else if (allGemsDone) {
              const hue = (y * 0.05 + frameNow * 0.02) % 360;
              const cr = Math.sin(hue * Math.PI / 180) * 0.5 + 0.5;
              const cg = Math.sin((hue + 120) * Math.PI / 180) * 0.5 + 0.5;
              const cb = Math.sin((hue + 240) * Math.PI / 180) * 0.5 + 0.5;
              buf[pi]   = buf[pi]   * (1 - a) + cr * 255 * a;
              buf[pi+1] = buf[pi+1] * (1 - a) + cg * 255 * a;
              buf[pi+2] = buf[pi+2] * (1 - a) + cb * 255 * a;
            } else {
              buf[pi]   = buf[pi]   * (1 - a) + 255 * a;
              buf[pi+1] = buf[pi+1] * (1 - a) + (200 + pulse * 55) * a;
              buf[pi+2] = buf[pi+2] * (1 - a) + 60 * a;
            }
          }
        }
      }
    } else if (sp.kind === 'gem') {
      const gem = sp.ref;
      const tY = sp.depth;
      const sX = gem.x - player.x, sY = gem.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const bob = Math.sin(frameNow * 0.003 + gem.phase) * 0.15;
      const size = Math.floor(H / tY * 0.25);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + bob * H / tY * 0.3);
      const rotate = Math.sin(frameNow * 0.004 + gem.phase);
      // v3.3：寶石顏色只依色盲模式（每幀常數），提到精靈開頭算一次，避免每像素呼叫
      const gemRGB = getGemRGB();
      const gemR = gemRGB[0], gemG = gemRGB[1], gemB = gemRGB[2];

      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > (0.6 + rotate * 0.2)) continue;
        const halfH = size * (1 - absRelX) * 0.7;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const glow = (1 - absRelX) * (1 - Math.abs(dyR) * 0.5);
          const a = glow * 0.9;
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - a) + gemR * a;
          buf[pi+1] = buf[pi+1] * (1 - a) + gemG * a;
          buf[pi+2] = buf[pi+2] * (1 - a) + gemB * a;
        }
      }
    } else if (sp.kind === 'enemy') {
      const e = sp.ref;
      const tY = sp.depth;
      const sX = e.x - player.x, sY = e.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      // Boss 體型 2 倍，tank 略大，swarm 略小
      let sizeMult = 1.0;
      if (e.type === 'boss') sizeMult = 2.0;
      else if (e.type === 'tank') sizeMult = 1.3;
      else if (e.type === 'swarm') sizeMult = 0.6;
      else if (e.type === 'shooter') sizeMult = 0.95;
      else if (e.isElite) sizeMult = 1.25; // v7.0：獵殺精英更高大
      const size = Math.floor(H / tY * 0.45 * sizeMult);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.1);
      // 顏色：chaser=紅, patrol=綠黃, shooter=紫, tank=深灰, swarm=橙, boss=紅黑
      let cr, cg, cb;
      if (e.hitFlash > 0) { cr = cg = cb = 255; }
      else if (e.type === 'chaser') {
        // v2.4：依色盲模式映射色盤
        const c = getEnemyRGB('chaser'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'shooter') {
        const c = getEnemyRGB('shooter'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'tank') {
        cr = 90; cg = 90; cb = 100;
      } else if (e.type === 'swarm') {
        cr = 255; cg = 150; cb = 40;
      } else if (e.type === 'splitter') {
        cr = 80; cg = 230; cb = 110;
      } else if (e.type === 'bomber') {
        // 炸彈兵：未點燃深橄欖；點燃時紅白閃爍警示
        if (e.lit && Math.floor(frameNow / 80) % 2 === 0) { cr = 255; cg = 30; cb = 30; }
        else { cr = 90; cg = 110; cb = 40; }
      } else if (e.type === 'sentinel') {
        cr = 255; cg = 220; cb = 90; // 金黃色砲塔
      } else if (e.type === 'boss') {
        // 紅黑相間；階段3 狂暴偏亮紅；階段4 (<10% HP) 白熱化
        const enraged = e.hp < e.maxHp * 0.33;
        const berserk = e.hp < e.maxHp * 0.10;
        cr = berserk ? 255 : (enraged ? 255 : 180);
        cg = berserk ? 140 : (enraged ? 40 : 20);
        cb = berserk ? 70 : (enraged ? 40 : 30);
      } else if (e.type === 'lurker') {
        // v2.5：潛伏者半透青灰色；透明度由下方 lurkerAlpha 控制（未現身近乎隱形）
        cr = 120; cg = 150; cb = 160;
      } else if (e.type === 'healer') {
        // v2.5：治療術士——翡翠綠（色盲模式對應 getEnemyRGB('healer')）
        const c = getEnemyRGB('healer'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'echo') {
        // v3.0：迴聲巫妖：紫羅蘭（色盲模式對應 getEnemyRGB('echo')）
        const c = getEnemyRGB('echo'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'clone') {
        // v3.0：迴聲分身：沿用 echo 色，透明度由下方 cloneAlpha 控制
        const c = getEnemyRGB('echo'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'miner') {
        // v3.0：地雷蟲：土褐（色盲模式對應 getEnemyRGB('miner')）
        const c = getEnemyRGB('miner'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'wraith') {
        // v5.0：相位幽靈：去飽和靛藍（色盲模式對應 getEnemyRGB('wraith')）
        const c = getEnemyRGB('wraith'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'lancer') {
        const c = getEnemyRGB('lancer'); cr = c[0]; cg = c[1]; cb = c[2];
      } else if (e.type === 'goblin') {
        cr = 230; cg = 190; cb = 70;
      } else {
        // patrol（巡邏兵）：依色盲模式映射色盤
        const c = getEnemyRGB('patrol'); cr = c[0]; cg = c[1]; cb = c[2];
      }

      // v7.2：各型別專屬剪影寬度（headW 頭部 / bodyW 軀幹 / bottomW 下擺，相對 size/2）
      const et = e.type;
      // v7.3：覆蓋型別走預渲染 atlas billboard；其餘（splitter/clone/lancer/goblin）保留 v7.2 程式繪製後備
      const ATLAS_ENEMIES = { patrol: 1, chaser: 1, tank: 1, swarm: 1, bomber: 1, shooter: 1, sentinel: 1, lurker: 1, healer: 1, echo: 1, miner: 1, wraith: 1, boss: 1 };
      const eatlas = ATLAS_ENEMIES[et] ? getEnemyAtlas(et) : null;
      let headW = 0.42, bodyW = 0.55, bottomW = 0.5;
      if (et === 'tank') { headW = 0.32; bodyW = 0.80; bottomW = 0.78; }
      else if (et === 'swarm') { headW = 0.30; bodyW = 0.42; bottomW = 0.36; }
      else if (et === 'bomber') { headW = 0.50; bodyW = 0.62; bottomW = 0.60; }
      else if (et === 'sentinel') { headW = 0.28; bodyW = 0.70; bottomW = 0.70; }
      else if (et === 'healer') { headW = 0.36; bodyW = 0.50; bottomW = 0.72; }
      else if (et === 'echo' || et === 'clone') { headW = 0.40; bodyW = 0.48; bottomW = 0.35; }
      else if (et === 'miner') { headW = 0.30; bodyW = 0.62; bottomW = 0.55; }
      else if (et === 'wraith') { headW = 0.40; bodyW = 0.45; bottomW = 0.15; }
      else if (et === 'boss') { headW = 0.45; bodyW = 0.85; bottomW = 0.80; }
      else if (et === 'lancer') { headW = 0.40; bodyW = 0.55; bottomW = 0.50; }
      else if (et === 'goblin') { headW = 0.42; bodyW = 0.45; bottomW = 0.40; }
      else if (et === 'chaser') { headW = 0.40; bodyW = 0.60; bottomW = 0.55; }
      else if (et === 'splitter') { headW = 0.45; bodyW = 0.60; bottomW = 0.55; }
      else if (et === 'shooter') { headW = 0.38; bodyW = 0.50; bottomW = 0.45; }
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.9) continue;
        // v4.1：實心人形剪影——頭（亮）+ 白眼睛 + 身體（暗）+ 深色描邊，遠看一眼就知道是敵人
        const halfH = size * 0.55;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          if (Math.abs(dyR) > 1.0) continue;
          // 區域判定：頭部 dyR<-0.3，眼睛在頭部偏上兩側
          const isHead = dyR < -0.3;
          // v2.5：潛伏者未現身時透明度壓到 0.12~0.15（近乎隱形），現身則正常
          let alpha = 1.0;
          if (e.type === 'lurker') alpha = e.revealed ? 1.0 : 0.13;
          // v3.0：迴聲分身幻影：淡化半透明（約 0.45）
          if (e.type === 'clone') alpha = 0.45;
          // v5.0：相位幽靈：半透明（0.7，沿用 clone alpha 模式）
          if (e.type === 'wraith') alpha = 0.7;
          let drawR = cr, drawG = cg, drawB = cb;
          let isEye = false;
          if (eatlas) {
            // v7.3：取樣預渲染 atlas（明暗／描邊／眼睛已烤入），配色仍用上方運行時色盤
            const u = (relX + 1) / 2, v = (dyR + 1) / 2;
            const ax = Math.min(eatlas.w - 1, (u * eatlas.w) | 0);
            const ay = Math.min(eatlas.h - 1, (v * eatlas.h) | 0);
            const ai = ay * eatlas.w + ax, a4 = ai * 4;
            if (eatlas.data[a4 + 3] < 8) continue;
            const shade = eatlas.data[a4] / 255;
            isEye = eatlas.eye[ai] === 1;
            const isEdge = eatlas.edge[ai] === 1;
            if (e.hitFlash > 0) { drawR = drawG = drawB = 255; }
            else if (isEye) { drawR = drawG = drawB = 255; }
            else {
              drawR = cr * shade; drawG = cg * shade; drawB = cb * shade;
              if (e.isElite && isEdge) { drawR = 255; drawG = 215; drawB = 60; }
              else if (isEdge) { drawR *= 0.35; drawG *= 0.35; drawB *= 0.35; }
              // Boss 狂暴紅光
              if (e.type === 'boss' && e.hp < e.maxHp * 0.33) { drawR = Math.min(255, drawR * 1.4); drawG *= 0.8; drawB *= 0.8; }
            }
          } else {
            let halfW = isHead ? headW : bodyW + (bottomW - bodyW) * Math.min(1, Math.max(0, (dyR + 0.3) / 1.3));
            // 專屬造型遮罩：圓身／甲蟲卵殼／尖刺／耳朵／兜帽尖頂／Boss 頭冠
            let filled = absRelX <= halfW;
            if (et === 'bomber' && relX * relX + dyR * dyR > 0.64) filled = false;
            else if (et === 'miner' && (relX / 0.62) * (relX / 0.62) + (dyR / 0.6) * (dyR / 0.6) > 1) filled = false;
            else if (et === 'swarm' && absRelX > 0.36 && !(absRelX <= 0.52 && dyR > -0.15 && dyR < 0.25)) filled = false;
            else if (et === 'goblin' && absRelX > 0.42 && !(absRelX <= 0.55 && dyR > -0.72 && dyR < -0.4)) filled = false;
            else if ((et === 'echo' || et === 'clone') && dyR < -0.75 && absRelX > 0.2) filled = false;
            else if (et === 'boss' && dyR < -0.72 && !(absRelX < 0.15 || Math.abs(absRelX - 0.3) < 0.12)) filled = false;
            if (!filled) continue;
            const eyeL = isHead && relX < -0.12 && relX > -0.32 && Math.abs(dyR + 0.55) < 0.12;
            const eyeR = isHead && relX >  0.12 && relX <  0.32 && Math.abs(dyR + 0.55) < 0.12;
            isEye = eyeL || eyeR;
            if (e.hitFlash > 0) { drawR = drawG = drawB = 255; }
            else if (isEye) { drawR = drawG = drawB = 255; }
            else {
              // 頭部提亮、身體壓暗，拉出立體層次
              if (isHead) {
                drawR = Math.min(255, drawR * 1.25 + 25);
                drawG = Math.min(255, drawG * 1.25 + 25);
                drawB = Math.min(255, drawB * 1.25 + 25);
              } else {
                drawR *= 0.72; drawG *= 0.72; drawB *= 0.72;
              }
              // 造型裝甲／裝飾亮色：盾槍盾面、哨兵砲管、坦克甲帶、法袍中線、Boss 頭冠
              let plate = false;
              if (et === 'lancer' && relX > 0.15 && dyR > -0.1 && dyR < 0.5) plate = true;
              else if (et === 'sentinel' && Math.abs(relX) < 0.18 && dyR < -0.1) plate = true;
              else if (et === 'tank' && dyR > 0.0 && dyR < 0.22) plate = true;
              else if (et === 'healer' && Math.abs(relX) < 0.12) plate = true;
              else if (et === 'boss' && dyR < -0.72) plate = true;
              if (plate) { drawR = Math.min(255, drawR * 1.15 + 20); drawG = Math.min(255, drawG * 1.15 + 20); drawB = Math.min(255, drawB * 1.15 + 20); }
              // 分裂體中線暗紋
              if (et === 'splitter' && Math.abs(relX) < 0.08 && dyR > -0.1 && dyR < 0.5) { drawR *= 0.6; drawG *= 0.6; drawB *= 0.6; }
              // 邊緣深色描邊：左右側邊與頭頂/下巴，拉開與背景的層次
              const isEdge = absRelX > halfW - 0.12 || dyR > 0.85;
              if (e.isElite && (absRelX > 0.55 || dyR < -0.85)) {
                // v7.0：精英金色光環描邊
                drawR = 255; drawG = 215; drawB = 60;
              } else if (isEdge) { drawR *= 0.35; drawG *= 0.35; drawB *= 0.35; }
              // Boss 狂暴紅光
              if (e.type === 'boss' && e.hp < e.maxHp * 0.33) { drawR = Math.min(255, drawR * 1.4); drawG *= 0.8; drawB *= 0.8; }
            }
          }
          // v3.0：冰霜凍結：冰藍色調覆蓋（e.freezeT>0）
          if (e.freezeT > 0 && !isEye) {
            const fr = 0.6;
            drawR = drawR * (1 - fr) + 150 * fr;
            drawG = drawG * (1 - fr) + 210 * fr;
            drawB = drawB * (1 - fr) + 255 * fr;
          }
          // 血月：眼睛發紅（覆蓋白眼睛）
          if (typeof bloodMoonActive !== 'undefined' && bloodMoonActive && isEye) { drawR = 255; drawG = 30; drawB = 30; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - alpha) + drawR * alpha;
          buf[pi+1] = buf[pi+1] * (1 - alpha) + drawG * alpha;
          buf[pi+2] = buf[pi+2] * (1 - alpha) + drawB * alpha;
        }
        // HP 條（在精靈頭頂）
        const barY = Math.max(0, Math.floor(centerY - halfH - 6));
        if (barY < H && size > 10) {
          const hpRatio = e.hp / e.maxHp;
          const barW = size;
          const bx = spriteScreenX - barW / 2;
          // 背景 + 血量填充：填充須覆蓋全部 3 列（原本只填 barY 一列）
          const filled = (stripe >= bx && stripe <= bx + barW * hpRatio);
          for (let y = barY; y < barY + 3 && y < H; y++) {
            const pi = (y * W + stripe) * 4;
            if (filled) {
              buf[pi] = 80 + hpRatio * 175; buf[pi+1] = 220; buf[pi+2] = 60;
            } else {
              buf[pi] = 40; buf[pi+1] = 0; buf[pi+2] = 0;
            }
          }
        }
        // v7.0：精英頭頂金色光環（高於 HP 條）
        if (e.isElite && size > 10) {
          const haloY = Math.max(0, Math.floor(centerY - halfH - 12));
          const haloW = size * 0.72;
          const hdx = (stripe - spriteScreenX) / (haloW / 2);
          if (Math.abs(hdx) <= 1 && haloY < H) {
            const pi = (haloY * W + stripe) * 4;
            buf[pi]   = buf[pi]   * 0.35 + 255 * 0.65;
            buf[pi+1] = buf[pi+1] * 0.35 + 215 * 0.65;
            buf[pi+2] = buf[pi+2] * 0.35 + 60  * 0.65;
          }
        }
        // 腳下橢圓陰影（半透明深色，隨距離縮小）
        {
          const footY = centerY + halfH;
          const shW = size * 0.45;
          const shH = Math.max(2, size * 0.07);
          const dxSh = stripe - spriteScreenX;
          if (Math.abs(dxSh) < shW) {
            const ell = 1 - (dxSh / shW) * (dxSh / shW);
            const shAlpha = 0.32 * ell;
            for (let sy = Math.max(0, Math.floor(footY - shH)); sy < Math.min(H, Math.floor(footY + shH)); sy++) {
              const pi = (sy * W + stripe) * 4;
              buf[pi]   = buf[pi]   * (1 - shAlpha);
              buf[pi+1] = buf[pi+1] * (1 - shAlpha);
              buf[pi+2] = buf[pi+2] * (1 - shAlpha);
            }
          }
        }
      }
      // 旋轉哨兵光束：半透明黃色線，長度取到最近牆（≤6.5）
      if (e.type === 'sentinel') {
        for (let bi = 1; bi <= 40; bi++) {
          const bt = (bi / 40) * 6.5;
          const bx = e.x + Math.cos(e.beamAng) * bt;
          const by = e.y + Math.sin(e.beamAng) * bt;
          if (isBlocking(mapAt(Math.floor(bx), Math.floor(by)))) break;
          const bSX = bx - player.x, bSY = by - player.y;
          const bTY = invDetSpr * (-planeY * bSX + planeX * bSY);
          if (bTY <= 0.1) continue;
          const bTX = invDetSpr * (dirY * bSX - dirX * bSY);
          const bScrX = Math.floor((W / 2) * (1 + bTX / bTY));
          if (bScrX < 0 || bScrX >= W) continue;
          if (bTY >= zBuffer[bScrX]) continue;
          const bAlpha = 0.28 * (1 - bt / 6.5);
          const bScrY = Math.floor(H / 2);
          for (let byy = bScrY - 2; byy <= bScrY + 2 && byy >= 0 && byy < H; byy++) {
            const pi = (byy * W + bScrX) * 4;
            buf[pi]   = buf[pi]   * (1 - bAlpha) + 255 * bAlpha;
            buf[pi+1] = buf[pi+1] * (1 - bAlpha) + 240 * bAlpha;
            buf[pi+2] = buf[pi+2] * (1 - bAlpha) + 120 * bAlpha;
          }
        }
      }
    } else if (sp.kind === 'key') {
      const k = sp.ref;
      const tY = sp.depth;
      const sX = k.x - player.x, sY = k.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const bob = Math.sin(frameNow * 0.003 + k.phase) * 0.15;
      const size = Math.floor(H / tY * 0.22);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + bob * H / tY * 0.3);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        // 鑰匙：圓環 + 鑰柄
        const halfH = size * 0.7;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const glow = (1 - Math.abs(relX) * 0.6) * (1 - Math.abs(dyR) * 0.4);
          const a = Math.max(0, glow) * 0.9;
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - a) + 255 * a;
          buf[pi+1] = buf[pi+1] * (1 - a) + 210 * a;
          buf[pi+2] = buf[pi+2] * (1 - a) + 60 * a;
        }
      }
    } else if (sp.kind === 'item') {
      const it = sp.ref;
      const tY = sp.depth;
      const sX = it.x - player.x, sY = it.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const bob = Math.sin(frameNow * 0.003 + it.phase) * 0.12;
      const size = Math.floor(H / tY * 0.24);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + bob * H / tY * 0.3);
      // v7.2：依道具類型專屬配色（補齊原先掉落預設黃的型別）
      let cr, cg, cb;
      if (it.type === 'health') { cr = 255; cg = 70; cb = 70; }
      else if (it.type === 'speed') { cr = 70; cg = 150; cb = 255; }
      else if (it.type === 'shield') { cr = 200; cg = 220; cb = 255; }
      else if (it.type === 'star') { cr = 255; cg = 220; cb = 80; }
      else if (it.type === 'crystal') { cr = 80; cg = 200; cb = 255; }
      else if (it.type === 'xpgem') { cr = 255; cg = 215; cb = 60; }
      else if (it.type === 'maxup') { cr = 255; cg = 60; cb = 120; }
      else if (it.type === 'reveal') { cr = 200; cg = 120; cb = 255; }
      else if (it.type === 'grenade') { cr = 255; cg = 140; cb = 40; }
      else if (it.type === 'cannon') { cr = 255; cg = 70; cb = 70; }
      else if (it.type === 'scroll') { cr = 220; cg = 200; cb = 255; } // v2.5 閃電卷軸：白紫電光
      else if (it.type === 'charm') { cr = 120; cg = 255; cb = 180; } // v2.5 護符：翠綠護身
      else if (it.type === 'frost_grenade') { cr = 150; cg = 220; cb = 255; }
      else if (it.type === 'recall_scroll') { cr = 200; cg = 180; cb = 230; }
      else if (it.type === 'clair') { cr = 120; cg = 255; cb = 200; }
      else if (it.type === 'smoke_bomb') { cr = 150; cg = 150; cb = 160; }
      else if (it.type === 'warhorn') { cr = 255; cg = 170; cb = 60; }
      else { cr = 255; cg = 220; cb = 80; }
      const itType = it.type;
      const iatlas = getItemAtlas(itType); // v7.3：預渲染道具貼圖（圖案／明暗／光暈 alpha 已烤入）
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const halfH = size * 0.6;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const ar = Math.abs(relX), ad = Math.abs(dyR);
          let a, dr, dg, db;
          if (iatlas) {
            const u = (relX + 1) / 2, v = (dyR + 1) / 2;
            const ax = Math.min(iatlas.w - 1, (u * iatlas.w) | 0);
            const ay = Math.min(iatlas.h - 1, (v * iatlas.h) | 0);
            const ai = ay * iatlas.w + ax, a4 = ai * 4;
            const cov = iatlas.data[a4 + 3];
            if (cov < 8) continue;
            const shade = iatlas.data[a4] / 255;
            const g = iatlas.glyph[ai] === 1;
            a = cov / 255;
            if (g) {
              dr = Math.min(255, cr * 0.45 + 255 * 0.55);
              dg = Math.min(255, cg * 0.45 + 255 * 0.55);
              db = Math.min(255, cb * 0.45 + 255 * 0.55);
            } else {
              dr = cr * shade; dg = cg * shade; db = cb * shade;
            }
          } else {
            // v7.2 程式繪製後備
            let glyph = false;
            if (itType === 'health') { glyph = (ar < 0.18 && ad < 0.55) || (ad < 0.18 && ar < 0.55); }
            else if (itType === 'speed') { glyph = (ar < 0.14 && ad < 0.2) || (relX > 0 && ad < 0.42 - relX * 0.35); }
            else if (itType === 'shield') { glyph = ar < 0.45 && dyR < 0.45 && (ar > 0.3 || ad > 0.3 || (dyR > 0.2 && ar > 0.15)); }
            else if (itType === 'star') { glyph = ar + ad < 0.28 || (ad > 0.26 && ar < 0.1) || (ad < -0.26 && ar < 0.1) || (ar > 0.26 && ad < 0.1); }
            else if (itType === 'crystal') { glyph = ar * 0.8 + ad < 0.5 && ar < 0.3; }
            else if (itType === 'xpgem') { const rr = relX * relX + dyR * dyR; glyph = rr > 0.09 && rr < 0.18 || rr < 0.04; }
            else if (itType === 'maxup') { glyph = (ar < 0.16 && dyR > -0.45 && dyR < 0.3) || (dyR < -0.05 && ad < 0.45 - ar * 0.7); }
            else if (itType === 'reveal' || itType === 'clair') { const ex = ar / 0.5, ey = ad / 0.28, ee = ex * ex + ey * ey; glyph = ee > 0.5 && ee <= 1 || relX * relX + dyR * dyR < 0.08; }
            else if (itType === 'grenade' || itType === 'frost_grenade') { const rr = relX * relX + dyR * dyR; glyph = (rr > 0.14 && rr < 0.25) || (ar < 0.1 && ad > 0.42) || (itType === 'frost_grenade' && (ar < 0.07 || ad < 0.07)); }
            else if (itType === 'cannon') { const rr = relX * relX + dyR * dyR; glyph = relX < -0.1 && dyR < -0.1 && rr < 0.12; }
            else if (itType === 'scroll') { glyph = ar < 0.42 && ad < 0.3 && (ad > 0.18 || ad < 0.18 || ar < 0.06); }
            else if (itType === 'charm') { glyph = ar + ad < 0.45 && ar + ad < 0.22; }
            else if (itType === 'recall_scroll') { const rr = relX * relX + dyR * dyR; glyph = ar < 0.42 && ad < 0.3 && ((rr > 0.05 && rr < 0.14) || relX > 0.15 && ad < 0.12); }
            else if (itType === 'smoke_bomb') { glyph = ar < 0.09 && ad > 0.38 || (ad > 0.28 && ar < 0.25); }
            else if (itType === 'warhorn') { glyph = relX > 0.25 && ad < 0.3 || (relX < -0.3 && ad < 0.1); }
            const blob = relX * relX + dyR * dyR < 0.64;
            if (glyph) {
              a = 0.95;
              dr = Math.min(255, cr * 0.45 + 255 * 0.55);
              dg = Math.min(255, cg * 0.45 + 255 * 0.55);
              db = Math.min(255, cb * 0.45 + 255 * 0.55);
            } else if (blob) {
              a = 0.8; dr = cr; dg = cg; db = cb;
            } else {
              const glow = (1 - ar) * (1 - ad * 0.5);
              a = Math.max(0, glow) * 0.35; dr = cr; dg = cg; db = cb;
            }
          }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - a) + dr * a;
          buf[pi+1] = buf[pi+1] * (1 - a) + dg * a;
          buf[pi+2] = buf[pi+2] * (1 - a) + db * a;
        }
      }
    } else if (sp.kind === 'ghost') {
      // 幽靈玩家：半透明白色人型精靈
      const tY = sp.depth;
      const sX = ghost.x - player.x, sY = ghost.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.42);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.1);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.65) continue;
        const halfH = size * 0.55;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const glow = (1 - absRelX) * (0.5 - Math.abs(dyR) * 0.25);
          const a = Math.max(0, glow) * 0.45; // 半透明
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - a) + 255 * a;
          buf[pi+1] = buf[pi+1] * (1 - a) + 255 * a;
          buf[pi+2] = buf[pi+2] * (1 - a) + 255 * a;
        }
      }
    } else if (sp.kind === 'proj') {
      const pr = sp.ref;
      const tY = sp.depth;
      const sX = pr.x - player.x, sY = pr.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.12);
      if (size < 2) continue;
      const screenY = Math.floor(H / 2);
      const col = pr.color;
      const half = size / 2;
      for (let stripe = Math.max(0, Math.floor(spriteScreenX - half)); stripe < Math.min(W, Math.floor(spriteScreenX + half)); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        for (let y = Math.max(0, Math.floor(screenY - half)); y < Math.min(H, Math.floor(screenY + half)); y++) {
          const dx = (stripe - spriteScreenX) / half;
          const dy = (y - screenY) / half;
          if (dx*dx + dy*dy > 1) continue;
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.4 + col[0] * 0.6;
          buf[pi+1] = buf[pi+1] * 0.4 + col[1] * 0.6;
          buf[pi+2] = buf[pi+2] * 0.4 + col[2] * 0.6;
        }
      }
    } else if (sp.kind === 'tower') {
      // v7.0：塔防塔——槍(琥珀)/冰(冰藍)/砲(磚紅)，基座暗、塔頭亮
      const t = sp.ref;
      const tY = sp.depth;
      const sX = t.x - player.x, sY = t.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.32);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.15);
      let cr, cg, cb, topNarrow = 0.7;
      if (t.type === 'ice') { cr = 111; cg = 199; cb = 255; topNarrow = 0.45; }
      else if (t.type === 'cannon') { cr = 184; cg = 92; cb = 56; topNarrow = 0.75; }
      else { cr = 245; cg = 166; cb = 35; }
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        const halfH = size * 0.5;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const topCut = dyR < -0.5 ? topNarrow : 0.7;
          if (absRelX > topCut) continue;
          let dr = cr, dg = cg, db = cb;
          if (dyR > 0.1) { dr *= 0.6; dg *= 0.6; db *= 0.6; }
          if (dyR < -0.55) { dr *= 0.45; dg *= 0.45; db *= 0.45; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.08 + dr * 0.92;
          buf[pi+1] = buf[pi+1] * 0.08 + dg * 0.92;
          buf[pi+2] = buf[pi+2] * 0.08 + db * 0.92;
        }
      }
    } else if (sp.kind === 'td-enemy') {
      // v7.0：塔防敵人——橘紅人形，冰緩時轉冰藍，頭頂小血條
      const e = sp.ref;
      const tY = sp.depth;
      const sX = e.x - player.x, sY = e.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.38);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.1);
      let cr = 255, cg = 138, cb = 92;
      if (e.slowT > 0) { cr = 150; cg = 210; cb = 255; }
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.7) continue;
        const halfH = size * 0.55;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const isHead = dyR < -0.3;
          const eye = isHead && Math.abs(relX) > 0.12 && Math.abs(dyR + 0.55) < 0.12;
          let dr = cr, dg = cg, db = cb;
          if (eye) { dr = dg = db = 255; }
          else if (isHead) { dr = Math.min(255, dr * 1.25 + 25); dg = Math.min(255, dg * 1.25 + 25); db = Math.min(255, db * 1.25 + 25); }
          else { dr *= 0.72; dg *= 0.72; db *= 0.72; }
          if (absRelX > 0.55 || dyR > 0.85) { dr *= 0.35; dg *= 0.35; db *= 0.35; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.05 + dr * 0.95;
          buf[pi+1] = buf[pi+1] * 0.05 + dg * 0.95;
          buf[pi+2] = buf[pi+2] * 0.05 + db * 0.95;
        }
        // 小血條
        const barY = Math.max(0, Math.floor(centerY - halfH - 5));
        if (barY < H && size > 10) {
          const hpRatio = Math.max(0, Math.min(1, e.hp / e.maxHp));
          const bx = spriteScreenX - size / 2;
          const filled = (stripe >= bx && stripe <= bx + size * hpRatio);
          const pi = (barY * W + stripe) * 4;
          if (filled) { buf[pi] = 80 + hpRatio * 175; buf[pi+1] = 220; buf[pi+2] = 60; }
          else { buf[pi] = 40; buf[pi+1] = 0; buf[pi+2] = 0; }
        }
      }
    } else if (sp.kind === 'td-nest') {
      // v7.0：巢穴——暗褐色土堆，中央深色洞口
      const n = sp.ref;
      const tY = sp.depth;
      const sX = n.x + 0.5 - player.x, sY = n.y + 0.5 - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.4);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size * 0.1);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.85) continue;
        const halfH = size * 0.32 * (1 - absRelX * 0.4);
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / (size * 0.32);
          const hole = absRelX < 0.35 && Math.abs(dyR) < 0.45;
          let dr = 107, dg = 68, db = 38;
          if (hole) { dr = 32; dg = 20; db = 12; }
          else if (dyR > 0.3) { dr *= 0.6; dg *= 0.6; db *= 0.6; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.08 + dr * 0.92;
          buf[pi+1] = buf[pi+1] * 0.08 + dg * 0.92;
          buf[pi+2] = buf[pi+2] * 0.08 + db * 0.92;
        }
      }
    } else if (sp.kind === 'td-home') {
      // v7.0：家——綠色屋身 + 深綠屋頂 + 深色門
      const h = sp.ref;
      const tY = sp.depth;
      const sX = h.x + 0.5 - player.x, sY = h.y + 0.5 - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.36);
      if (size < 3) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.12);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.7) continue;
        const halfH = size * 0.55;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          let dr, dg, db;
          if (dyR < -0.25) { dr = 42; dg = 138; db = 90; }
          else if (absRelX < 0.22 && dyR > 0.15) { dr = 40; dg = 30; db = 22; }
          else { dr = 63; dg = 191; db = 127; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.08 + dr * 0.92;
          buf[pi+1] = buf[pi+1] * 0.08 + dg * 0.92;
          buf[pi+2] = buf[pi+2] * 0.08 + db * 0.92;
        }
      }
    } else if (sp.kind === 'er-switch') {
      // v7.0：密室開關——未亮灰 / 已亮金，柱座 + 頂部按鈕
      const s = sp.ref;
      const tY = sp.depth;
      const sX = s.x + 0.5 - player.x, sY = s.y + 0.5 - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.22);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2);
      const bcr = s.lit ? 255 : 122, bcg = s.lit ? 213 : 130, bcb = s.lit ? 74 : 142;
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.6) continue;
        const halfH = size * 0.7;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          let dr, dg, db;
          if (dyR < -0.2) { dr = bcr; dg = bcg; db = bcb; }
          else { dr = 70; dg = 74; db = 82; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.1 + dr * 0.9;
          buf[pi+1] = buf[pi+1] * 0.1 + dg * 0.9;
          buf[pi+2] = buf[pi+2] * 0.1 + db * 0.9;
        }
      }
    } else if (sp.kind === 'er-box') {
      // v7.0：密室箱子——木色立方 + 深色十字木板
      const b = sp.ref;
      const tY = sp.depth;
      const sX = b.x + 0.5 - player.x, sY = b.y + 0.5 - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.26);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + size * 0.1);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.7) continue;
        const halfH = size * 0.55;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          const plank = absRelX < 0.12 || Math.abs(dyR) < 0.12;
          let dr = 184, dg = 134, db = 75;
          if (plank) { dr = 120; dg = 84; db = 44; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.08 + dr * 0.92;
          buf[pi+1] = buf[pi+1] * 0.08 + dg * 0.92;
          buf[pi+2] = buf[pi+2] * 0.08 + db * 0.92;
        }
      }
    } else if (sp.kind === 'er-plate') {
      // v7.0：密室壓板——貼地鋼灰薄板，亮邊框
      const p = sp.ref;
      const tY = sp.depth;
      const sX = p.x + 0.5 - player.x, sY = p.y + 0.5 - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * 0.26);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 + size * 0.1);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.75) continue;
        const halfH = size * 0.16;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const edge = absRelX > 0.55;
          let dr = 154, dg = 160, db = 173;
          if (edge) { dr = 200; dg = 206; db = 218; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.12 + dr * 0.88;
          buf[pi+1] = buf[pi+1] * 0.12 + dg * 0.88;
          buf[pi+2] = buf[pi+2] * 0.12 + db * 0.88;
        }
      }
    } else if (sp.kind === 'treasure') {
      // v7.0：潛入寶物——金色寶箱 + 蓋縫 + 頂部寶石（金色粒子由 updateStealth 維持）
      const tr = sp.ref;
      const tY = sp.depth;
      const sX = tr.x - player.x, sY = tr.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const bob = Math.sin(frameNow * 0.003) * 0.12;
      const size = Math.floor(H / tY * 0.26);
      if (size < 2) continue;
      const drawStartX = Math.floor(-size / 2 + spriteScreenX);
      const drawEndX = Math.floor(size / 2 + spriteScreenX);
      const centerY = Math.floor(H / 2 - size / 2 + bob * H / tY * 0.3);
      for (let stripe = Math.max(0, drawStartX); stripe < Math.min(W, drawEndX); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        const relX = (stripe - spriteScreenX) / (size / 2);
        const absRelX = Math.abs(relX);
        if (absRelX > 0.7) continue;
        const halfH = size * 0.6;
        for (let y = Math.max(0, Math.floor(centerY - halfH)); y < Math.min(H, Math.floor(centerY + halfH)); y++) {
          const dyR = (y - centerY) / halfH;
          let dr, dg, db;
          if (dyR < -0.35) { dr = 255; dg = 215; db = 74; }
          else if (dyR < 0) { dr = 138; dg = 90; db = 32; }
          else { dr = 201; dg = 138; db = 58; }
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * 0.08 + dr * 0.92;
          buf[pi+1] = buf[pi+1] * 0.08 + dg * 0.92;
          buf[pi+2] = buf[pi+2] * 0.08 + db * 0.92;
        }
      }
    } else { // particle
      const p = sp.ref;
      const tY = sp.depth;
      const sX = p.x - player.x, sY = p.y - player.y;
      const tX = invDetSpr * (dirY * sX - dirX * sY);
      const spriteScreenX = Math.floor((W / 2) * (1 + tX / tY));
      const size = Math.floor(H / tY * p.size * 0.02);
      if (size < 1) continue;
      const screenY = Math.floor(H / 2 - p.z * H / tY * 0.5);
      const lifeRatio = p.life / p.maxLife;
      const a = lifeRatio * 0.8;
      const half = size / 2;
      for (let stripe = Math.max(0, Math.floor(spriteScreenX - half)); stripe < Math.min(W, Math.floor(spriteScreenX + half)); stripe++) {
        if (tY >= zBuffer[stripe]) continue;
        for (let y = Math.max(0, Math.floor(screenY - half)); y < Math.min(H, Math.floor(screenY + half)); y++) {
          const dx = (stripe - spriteScreenX) / half;
          const dy = (y - screenY) / half;
          if (dx*dx + dy*dy > 1) continue;
          const pi = (y * W + stripe) * 4;
          buf[pi]   = buf[pi]   * (1 - a) + p.color[0] * a;
          buf[pi+1] = buf[pi+1] * (1 - a) + p.color[1] * a;
          buf[pi+2] = buf[pi+2] * (1 - a) + p.color[2] * a;
        }
      }
    }
  }

  // --- 螢幕震動偏移 ---
  let shakeX = 0, shakeY = 0;
  if (shakeTime > 0 && settings.screenEffects !== false) {
    const decay = shakeTime / shakeDuration;
    shakeX = (Math.random() - 0.5) * 2 * shakeAmp * decay;
    shakeY = (Math.random() - 0.5) * 2 * shakeAmp * decay;
  }
  // v5.0 F1：震屏 putImageData 位移貼上時，邊緣條帶不會被新幀覆寫而留下上一幀殘影。
  // 修法：先把 imageData 寫進離屏中轉 canvas(0,0)，主 ctx 整張填黑後再 drawImage 位移貼上，
  // 確保整個主畫布每幀都被完整重繪，邊緣不留舊幀。
  if (shakeX !== 0 || shakeY !== 0) {
    if (!shakeTransferCv || shakeTransferCv.width !== W || shakeTransferCv.height !== H) {
      shakeTransferCv = document.createElement('canvas');
      shakeTransferCv.width = W; shakeTransferCv.height = H;
    }
    shakeTransferCv.getContext('2d').putImageData(imageData, 0, 0);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(shakeTransferCv, Math.round(shakeX), Math.round(shakeY));
  } else {
    ctx.putImageData(imageData, 0, 0);
  }

  // --- 星點疊加（天花板上半部，閃爍；夜晚更亮） ---
  const starVis = torchOn ? (0.35 + (1 - ambientMult) * 0.9) : 1.2;
  for (const s of stars) {
    const tw = (Math.sin(frameNow * 0.003 + s.phase) * 0.5 + 0.5) * s.bright * starVis;
    if (tw < 0.05) continue;
    ctx.fillStyle = `rgba(${200+tw*55|0},${200+tw*55|0},255,${Math.min(1,tw)})`;
    ctx.fillRect(s.u * W, s.v * (H / 2), s.size, s.size);
  }

  // --- 手電筒體積光暈（錐形，畫面中央上方） ---
  if (torchOn) {
    const grad = ctx.createRadialGradient(W/2, H*0.3, 0, W/2, H*0.35, W * 0.45);
    const intensity = torchIntensity;
    grad.addColorStop(0, `rgba(255,245,210,${0.10 * intensity})`);
    grad.addColorStop(0.5, `rgba(255,240,200,${0.04 * intensity})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  // 暗角
  const vignette = ctx.createRadialGradient(W/2, H/2, W*0.3, W/2, H/2, W*0.7);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.5)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);
}
