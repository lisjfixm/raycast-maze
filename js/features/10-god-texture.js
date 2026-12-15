// 小地圖 (切換)
btnMap.addEventListener('touchstart', (e) => {
  e.preventDefault();
  if (settings.difficulty === 'nightmare') return;
  showMinimap = !showMinimap;
  updateMinimapVisibility();
}, { passive: false });

// 上帝視角 (切換)
const btnGod = document.getElementById('btn-god');
btnGod.addEventListener('touchstart', (e) => {
  e.preventDefault();
  toggleGodView();
}, { passive: false });
document.querySelector('.god-tip')?.addEventListener('click', () => toggleGodView());

// --- 上帝視角：縮放 / 平移控制 ---
const godCanvasEl = document.getElementById('god-canvas');
const godZoomLabel = document.getElementById('god-zoom-label');
function updateGodZoomUI() {
  if (godZoomLabel) godZoomLabel.textContent = Math.round(godViewZoom * 100) + '%';
}
function godZoomBy(factor, anchorX, anchorY) {
  const old = godViewZoom;
  godViewZoom = Math.min(8, Math.max(1, godViewZoom * factor));
  const ratio = godViewZoom / old;
  // 以錨點為中心縮放：維持錨點下的世界位置不變
  const cw = godCanvasEl ? godCanvasEl.width : 800, ch = godCanvasEl ? godCanvasEl.height : 600;
  const ax = anchorX !== undefined ? anchorX - cw / 2 : 0;
  const ay = anchorY !== undefined ? anchorY - ch / 2 : 0;
  godViewPanX = ax - (ax - godViewPanX) * ratio;
  godViewPanY = ay - (ay - godViewPanY) * ratio;
  updateGodZoomUI();
  renderGodView();
}
document.getElementById('god-zoom-in').addEventListener('click', () => godZoomBy(1.5));
document.getElementById('god-zoom-out').addEventListener('click', () => godZoomBy(1 / 1.5));
document.getElementById('god-reset').addEventListener('click', () => {
  godViewZoom = 1;
  godViewPanX = 0;
  godViewPanY = 0;
  godViewRotY = 0;
  godViewRotX = 0;
  updateGodZoomUI();
  renderGodView();
});
document.getElementById('god-exit').addEventListener('click', () => { if (godView) toggleGodView(); });
// 滾輪縮放
godCanvasEl.addEventListener('wheel', (e) => {
  e.preventDefault();
  const rect = godCanvasEl.getBoundingClientRect();
  godZoomBy(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - rect.left, e.clientY - rect.top);
}, { passive: false });
// 拖曳轉動視角（滑鼠 / 觸控單指：左右水平旋轉、上下俯仰）與雙指縮放（pinch）
let godDrag = null; // { mode:'pan'|'pinch', ids:[], pts:{pointerId:{x,y}}, dist0, lastX, lastY }
godCanvasEl.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!godDrag) {
    godDrag = { mode: 'pan', ids: [e.pointerId], pts: {}, dist0: 0, lastX: e.clientX, lastY: e.clientY };
    godDrag.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    try { godCanvasEl.setPointerCapture(e.pointerId); } catch (err) {}
  } else if (godDrag.ids.length === 1 && godDrag.ids[0] !== e.pointerId) {
    // 第二指落下 → 進入 pinch
    godDrag.mode = 'pinch';
    godDrag.ids.push(e.pointerId);
    godDrag.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
    const p1 = godDrag.pts[godDrag.ids[0]], p2 = godDrag.pts[godDrag.ids[1]];
    godDrag.dist0 = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 40;
    try { godCanvasEl.setPointerCapture(e.pointerId); } catch (err) {}
  }
});
godCanvasEl.addEventListener('pointermove', (e) => {
  if (!godDrag || !godDrag.pts[e.pointerId]) return;
  godDrag.pts[e.pointerId] = { x: e.clientX, y: e.clientY };
  if (godDrag.mode === 'pinch' && godDrag.ids.length === 2) {
    const p1 = godDrag.pts[godDrag.ids[0]], p2 = godDrag.pts[godDrag.ids[1]];
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 40;
    if (godDrag.dist0 > 0) godZoomBy(d / godDrag.dist0);
    godDrag.dist0 = d;
  } else if (godDrag.mode === 'pan') {
    // 左右拖曳轉動視角（水平旋轉），上下拖曳俯仰（夾住範圍）
    godViewRotY += (e.clientX - godDrag.lastX) * 0.012;
    godViewRotX = Math.min(0.7, Math.max(-0.7, godViewRotX + (e.clientY - godDrag.lastY) * 0.008));
    godDrag.lastX = e.clientX;
    godDrag.lastY = e.clientY;
    renderGodView();
  }
});
function endGodDrag(e) {
  if (!godDrag || !godDrag.ids.includes(e.pointerId)) return;
  godDrag.ids = godDrag.ids.filter(id => id !== e.pointerId);
  delete godDrag.pts[e.pointerId];
  if (godDrag.ids.length === 0) godDrag = null;
  else if (godDrag.ids.length === 1) {
    // 回到單指：以剩餘指頭為基準繼續拖曳
    godDrag.mode = 'pan';
    const rest = godDrag.pts[godDrag.ids[0]];
    godDrag.lastX = rest.x;
    godDrag.lastY = rest.y;
    godDrag.dist0 = 0;
  }
}
godCanvasEl.addEventListener('pointerup', endGodDrag);
godCanvasEl.addEventListener('pointercancel', endGodDrag);

// --- 紋理生成 ---
const TEX_SIZE = 64;
const textures = {};

function makeTexture(generator) {
  const c = document.createElement('canvas');
  c.width = TEX_SIZE; c.height = TEX_SIZE;
  const cx = c.getContext('2d');
  const img = cx.createImageData(TEX_SIZE, TEX_SIZE);
  generator(img.data);
  cx.putImageData(img, 0, 0);
  return { canvas: c, data: new Uint8ClampedArray(img.data) };
}

textures.brick = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const brickRow = Math.floor(y / 16);
      const offset = (brickRow % 2) * 16;
      const bx = (x + offset) % 32;
      const by = y % 16;
      const isMortar = (bx < 2 || by < 2);
      if (isMortar) {
        data[i] = 60; data[i+1] = 55; data[i+2] = 50;
      } else {
        const noise = (Math.sin(x * 0.5) * Math.cos(y * 0.3) * 0.5 + 0.5) * 30;
        const base = 140 + noise;
        data[i] = base + 20; data[i+1] = base * 0.5; data[i+2] = base * 0.3;
      }
      data[i+3] = 255;
    }
  }
});

textures.stone = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const n = Math.sin(x * 0.2 + y * 0.15) * Math.cos(x * 0.1 - y * 0.25);
      const n2 = Math.sin(x * 0.8 + y * 0.6) * 0.3;
      const v = 100 + n * 40 + n2 * 20 + (Math.random() - 0.5) * 10;
      data[i] = v * 0.9; data[i+1] = v * 0.95; data[i+2] = v;
      data[i+3] = 255;
    }
  }
});

textures.glow = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const cx = TEX_SIZE / 2, cy = TEX_SIZE / 2;
      const dist = Math.sqrt((x-cx)**2 + (y-cy)**2);
      const pulse = Math.sin(dist * 0.3) * 0.5 + 0.5;
      const v = 80 + pulse * 175;
      data[i] = v * 0.3; data[i+1] = v * 0.8; data[i+2] = v;
      data[i+3] = 255;
    }
  }
});

// 金屬板紋理：橫向板塊 + 鉚釘
textures.metal = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      // 水平板縫
      const seam = (y % 20 < 2);
      // 斜向金屬高光
      const sheen = Math.sin((x + y * 0.5) * 0.15) * 0.5 + 0.5;
      let v = 110 + sheen * 40;
      // 鉚釘（每 16px 交錯）
      const rivetX = (x % 16);
      const rivetY = (y % 20);
      const rowOffset = (Math.floor(y / 20) % 2) * 8;
      const isRivet = ((x + rowOffset) % 16 < 3 && rivetY < 3);
      if (seam) v = 50;
      if (isRivet) v = 180;
      const noise = (Math.random() - 0.5) * 12;
      v += noise;
      data[i] = v * 0.85; data[i+1] = v * 0.9; data[i+2] = v * 1.0;
      data[i+3] = 255;
    }
  }
});

// 木門紋理：垂直木板 + 橫檔 + 門把
textures.wood = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      // 垂直木板縫
      const plank = Math.floor(x / 8);
      const seam = (x % 8 === 0);
      let v = 110 + Math.sin(plank * 1.7) * 18;
      // 木紋
      v += Math.sin(y * 0.3 + plank) * 10;
      if (seam) v = 55;
      // 橫檔（上下 1/4 處）
      if (y < 5 || y > TEX_SIZE - 6 || (y > TEX_SIZE * 0.45 && y < TEX_SIZE * 0.55)) v += 25;
      // 門把（右側中間金屬色）
      if (x > TEX_SIZE - 8 && y > TEX_SIZE * 0.4 && y < TEX_SIZE * 0.6) {
        data[i] = 200; data[i+1] = 170; data[i+2] = 60; data[i+3] = 255;
        continue;
      }
      const noise = (Math.random() - 0.5) * 8;
      v += noise;
      data[i] = v * 0.9; data[i+1] = v * 0.6; data[i+2] = v * 0.35;
      data[i+3] = 255;
    }
  }
});

// 鐵柵欄紋理：垂直鐵條 + 橫檔，縫隙顯示深色（營造可透視感）
textures.bars = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      // 垂直鐵條：每 8px 一條，寬 3px
      const barX = x % 12;
      const isBar = (barX < 3);
      // 橫檔
      const crossY = (y % 24 < 3);
      if (isBar || crossY) {
        const sheen = Math.sin(y * 0.2) * 10 + 120;
        data[i] = sheen * 0.7; data[i+1] = sheen * 0.75; data[i+2] = sheen * 0.8;
      } else {
        // 縫隙：深色背景（看起來像透視到黑暗）
        data[i] = 8; data[i+1] = 10; data[i+2] = 14;
      }
      data[i+3] = 255;
    }
  }
});

// 藤蔓牆紋理：在磚牆基礎上疊加綠色藤蔓
textures.vine = makeTexture((data) => {
  // 先畫磚牆底色
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const brickRow = Math.floor(y / 16);
      const offset = (brickRow % 2) * 16;
      const bx = (x + offset) % 32;
      const by = y % 16;
      const isMortar = (bx < 2 || by < 2);
      if (isMortar) { data[i]=60; data[i+1]=55; data[i+2]=50; }
      else {
        const noise = (Math.sin(x * 0.5) * Math.cos(y * 0.3) * 0.5 + 0.5) * 30;
        const base = 140 + noise;
        data[i] = base + 20; data[i+1] = base * 0.5; data[i+2] = base * 0.3;
      }
      data[i+3] = 255;
    }
  }
  // 疊加綠色藤蔓（隨機垂直曲線）
  for (let v = 0; v < 3; v++) {
    let vx = Math.random() * TEX_SIZE;
    for (let y = 0; y < TEX_SIZE; y++) {
      vx += Math.sin(y * 0.15 + v) * 0.8;
      const ix = Math.floor(vx);
      for (let dx = -1; dx <= 1; dx++) {
        const px = ix + dx;
        if (px < 0 || px >= TEX_SIZE) continue;
        const i = (y * TEX_SIZE + px) * 4;
        data[i] = 40; data[i+1] = 120 + Math.sin(y*0.1)*20; data[i+2] = 40;
      }
    }
  }
});

// --- 光影 ---
// 苔蘚石牆：灰色石底 + 綠色斑塊
textures.moss = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const n = Math.sin(x * 0.2 + y * 0.15) * Math.cos(x * 0.1 - y * 0.25);
      let v = 90 + n * 30 + (Math.random() - 0.5) * 10;
      // 苔蘚斑塊：低頻雲狀雜訊
      const mossNoise = Math.sin(x * 0.12) * Math.cos(y * 0.11) + Math.sin(x * 0.05 + y * 0.07);
      if (mossNoise > 0.35) {
        data[i] = 40 + mossNoise * 25; data[i+1] = 90 + mossNoise * 40; data[i+2] = 45;
      } else {
        data[i] = v * 0.85; data[i+1] = v * 0.9; data[i+2] = v * 0.85;
      }
      data[i+3] = 255;
    }
  }
});

// 水晶牆：藍紫色發光晶簇
textures.crystal = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      // 菱形晶簇：多組斜向亮紋
      const d1 = Math.abs(((x + y) % 16) - 8);
      const d2 = Math.abs(((x - y + TEX_SIZE) % 16) - 8);
      const vein = Math.min(d1, d2);
      let base = 30 + Math.sin(x * 0.3) * 10;
      if (vein < 1.5) {
        data[i] = 150; data[i+1] = 120; data[i+2] = 255;
      } else if (vein < 3.5) {
        data[i] = 90; data[i+1] = 70; data[i+2] = 180;
      } else {
        data[i] = base * 0.7; data[i+1] = base * 0.6; data[i+2] = base * 1.2;
      }
      data[i+3] = 255;
    }
  }
});

// 裂縫磚牆：紅磚底 + 黑色鋸齒裂縫
textures.cracked = makeTexture((data) => {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const i = (y * TEX_SIZE + x) * 4;
      const brickRow = Math.floor(y / 16);
      const offset = (brickRow % 2) * 16;
      const bx = (x + offset) % 32;
      const by = y % 16;
      const isMortar = (bx < 2 || by < 2);
      if (isMortar) { data[i]=50; data[i+1]=45; data[i+2]=42; }
      else {
        const noise = (Math.sin(x * 0.5) * Math.cos(y * 0.3) * 0.5 + 0.5) * 25;
        const base = 120 + noise;
        data[i] = base + 15; data[i+1] = base * 0.45; data[i+2] = base * 0.28;
      }
      // 裂縫：折線
      let crack = 0;
      const cy = 20 + Math.floor(Math.sin(x * 0.3) * 6);
      if (Math.abs(y - cy) < 1.2 && x > 8 && x < 48) crack = 1;
      const cy2 = 45 + Math.floor(Math.sin(x * 0.2 + 2) * 5);
      if (Math.abs(y - cy2) < 1.0 && x > 20 && x < 58) crack = 1;
      if (crack) { data[i] = 20; data[i+1] = 15; data[i+2] = 12; }
      data[i+3] = 255;
    }
  }
});

// --- 光影 ---
function applyLighting(r, g, b, dist, side, isGlow) {
  let fog = Math.min(1, dist / CONFIG.fogDistance);
  let brightness;
  if (torchOn) {
    brightness = 0.3 + torchIntensity * 0.9 / (1 + dist * 0.15);
  } else {
    brightness = 0.25 / (1 + dist * 0.1);
  }
  if (side === 1) brightness *= 0.7;
  if (isGlow) {
    brightness = 0.8 + Math.sin(frameNow * 0.003) * 0.2;
    fog *= 0.3;
  }
  r = Math.min(255, r * brightness * (1 - fog * 0.8));
  g = Math.min(255, g * brightness * (1 - fog * 0.8));
  b = Math.min(255, b * brightness * (1 - fog * 0.8));
  const fogR = 10, fogG = 12, fogB = 20;
  r = r * (1 - fog) + fogR * fog;
  g = g * (1 - fog) + fogG * fog;
  b = b * (1 - fog) + fogB * fog;
  return [r|0, g|0, b|0];
}

// --- 星空天花板（預先產生星點） ---
const stars = [];
for (let i = 0; i < 80; i++) {
  stars.push({
    u: Math.random(),          // 0~1 水平
    v: Math.random(),          // 0~1 垂直（0=天頂）
    size: Math.random() * 1.5 + 0.5,
    phase: Math.random() * Math.PI * 2,
    bright: 0.4 + Math.random() * 0.6,
  });
}

// --- 主渲染 ---
// --- 上帝視角：2D 俯視全圖（牆/門/尖刺/寶石/鑰匙/傳送點/終點/敵人/玩家/自動路徑） ---
// --- 上帝視角：平面全圖模式（zoom=1） ---
function renderGodFlat(g, CW, CH) {
  const maxPx = 820;
  const cell = Math.max(2, Math.floor(Math.min(maxPx / MAP_W, maxPx / MAP_H)));
  const Wpx = MAP_W * cell, Hpx = MAP_H * cell;
  const cv = document.getElementById('god-canvas');
  if (cv.width !== Wpx || cv.height !== Hpx) { cv.width = Wpx; cv.height = Hpx; }
  g.fillStyle = '#0a0e18';
  g.fillRect(0, 0, Wpx, Hpx);
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const v = MAP[y][x];
      let col;
      if (v === 1 || v === 2 || v === 3) col = '#5a6276';
      else if (v === TILE_DOOR) col = '#c08a3e';
      else if (v === TILE_BARS) col = '#6b7488';
      else if (v === TILE_SPIKE) col = '#8e2f2f';
      else if (v === TILE_BOOST) col = '#8a5a20'; // v5.0：加速地板琥珀色
      else col = '#151b2b';
      g.fillStyle = col;
      g.fillRect(x * cell, y * cell, cell, cell);
      if (v === TILE_SPIKE && cell >= 5) {
        g.fillStyle = '#d44';
        g.beginPath();
        g.arc(x * cell + cell / 2, y * cell + cell / 2, cell * 0.14, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  // 自動遊玩規劃路徑
  if (autoPlay && autoPath && autoPath.length > 1) {
    g.strokeStyle = 'rgba(170,68,255,0.9)';
    g.lineWidth = Math.max(1, cell * 0.32);
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(player.x * cell, player.y * cell);
    for (let i = Math.max(1, autoPathIndex); i < autoPath.length; i++) {
      g.lineTo((autoPath[i].x + 0.5) * cell, (autoPath[i].y + 0.5) * cell);
    }
    g.stroke();
  }
  // 傳送點
  for (const tp of teleporters) {
    g.strokeStyle = '#a86cff';
    g.lineWidth = Math.max(1, cell * 0.15);
    for (const [ax, ay, tag] of [[tp.ax, tp.ay, 'A'], [tp.bx, tp.by, 'B']]) {
      g.beginPath();
      g.arc((ax + 0.5) * cell, (ay + 0.5) * cell, cell * 0.42, 0, Math.PI * 2);
      g.stroke();
      if (cell >= 6) {
        g.fillStyle = '#c9a7ff';
        g.font = Math.max(8, Math.floor(cell * 0.7)) + 'px sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tag, (ax + 0.5) * cell, (ay + 0.5) * cell);
      }
    }
  }
  // 寶石
  for (const gem of gems) {
    if (gem.collected) continue;
    g.fillStyle = '#ffd54a';
    g.beginPath();
    g.moveTo(gem.x * cell, (gem.y - 0.35) * cell);
    g.lineTo((gem.x + 0.35) * cell, gem.y * cell);
    g.lineTo(gem.x * cell, (gem.y + 0.35) * cell);
    g.lineTo((gem.x - 0.35) * cell, gem.y * cell);
    g.closePath();
    g.fill();
  }
  // 鑰匙
  for (const k of keyItems) {
    if (k.collected) continue;
    g.fillStyle = '#6ac8ff';
    g.beginPath();
    g.arc(k.x * cell, k.y * cell, Math.max(2, cell * 0.3), 0, Math.PI * 2);
    g.fill();
    if (cell >= 6) { g.strokeStyle = '#bde6ff'; g.beginPath(); g.arc(k.x * cell, k.y * cell, cell * 0.3, 0, Math.PI * 2); g.stroke(); }
  }
  // 終點
  g.fillStyle = '#3fbf5f';
  g.fillRect(END.x * cell, END.y * cell, cell, cell);
  g.strokeStyle = '#7dff9f';
  g.lineWidth = Math.max(1, cell * 0.18);
  g.strokeRect((END.x + 0.08) * cell, (END.y + 0.08) * cell, cell * 0.84, cell * 0.84);
  // 敵人
  const eColor = { chaser: '#ff4d4d', patrol: '#c9d23a', shooter: '#a24dff', tank: '#9aa0ad', swarm: '#ff9a3c', boss: '#ff2b2b', splitter: '#ff7ad9' };
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    g.fillStyle = eColor[e.type] || '#f66';
    g.beginPath();
    g.arc(e.x * cell, e.y * cell, Math.max(2, cell * 0.34), 0, Math.PI * 2);
    g.fill();
  }
  // v7.0：塔防標記（路徑 / 巢穴 / 家 / 塔 / 塔防敵人）
  if (settings.towerDefense) {
    if (tdPath.length > 1) {
      g.strokeStyle = 'rgba(180,130,80,0.7)';
      g.lineWidth = Math.max(1, cell * 0.16);
      g.setLineDash([cell * 0.3, cell * 0.25]);
      g.beginPath();
      tdPath.forEach((p, i) => {
        const ax = (p.x + 0.5) * cell, ay = (p.y + 0.5) * cell;
        if (i === 0) g.moveTo(ax, ay); else g.lineTo(ax, ay);
      });
      g.stroke();
      g.setLineDash([]);
    }
    if (tdNest) {
      g.fillStyle = '#6b4426';
      g.fillRect(tdNest.x * cell, tdNest.y * cell, cell, cell);
      g.strokeStyle = '#3a2412'; g.lineWidth = Math.max(1, cell * 0.1);
      g.strokeRect(tdNest.x * cell, tdNest.y * cell, cell, cell);
    }
    if (tdHome) {
      g.fillStyle = '#3fbf7f';
      g.fillRect(tdHome.x * cell, tdHome.y * cell, cell, cell);
      g.strokeStyle = '#2a8a5a';
      g.strokeRect(tdHome.x * cell, tdHome.y * cell, cell, cell);
    }
    const towerCol = { gun: '#f5a623', ice: '#6fc7ff', cannon: '#b85c38' };
    for (const t of towers) {
      g.fillStyle = towerCol[t.type] || '#f5a623';
      g.beginPath();
      g.arc(t.x * cell, t.y * cell, Math.max(2, cell * 0.28), 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ff8a5c';
    for (const e of tdEnemies) {
      if (e.reachedHome || e.hp <= 0) continue;
      g.beginPath();
      g.arc(e.x * cell, e.y * cell, Math.max(2, cell * 0.28), 0, Math.PI * 2);
      g.fill();
    }
  }
  // v7.0：密室標記（開關 / 箱子 / 壓板）
  if (settings.escapeRoom) {
    for (const s of erSwitches) {
      g.fillStyle = s.lit ? '#ffd54a' : '#7a828e';
      g.beginPath();
      g.arc((s.x + 0.5) * cell, (s.y + 0.5) * cell, Math.max(2, cell * 0.26), 0, Math.PI * 2);
      g.fill();
    }
    if (erBox) {
      g.fillStyle = '#b8864b';
      g.fillRect((erBox.x + 0.15) * cell, (erBox.y + 0.15) * cell, cell * 0.7, cell * 0.7);
    }
    if (erPlate) {
      g.fillStyle = '#9aa0ad';
      g.fillRect((erPlate.x + 0.2) * cell, (erPlate.y + 0.2) * cell, cell * 0.6, cell * 0.6);
    }
  }
  // v7.0：潛入寶物（金菱形）
  if (settings.stealthMode && stealthTreasure && !stealthTreasureTaken) {
    g.fillStyle = '#ffd74a';
    g.beginPath();
    g.moveTo(stealthTreasure.x * cell, (stealthTreasure.y - 0.35) * cell);
    g.lineTo((stealthTreasure.x + 0.35) * cell, stealthTreasure.y * cell);
    g.lineTo(stealthTreasure.x * cell, (stealthTreasure.y + 0.35) * cell);
    g.lineTo((stealthTreasure.x - 0.35) * cell, stealthTreasure.y * cell);
    g.closePath(); g.fill();
  }
  // v7.0：視野錐（淡紅扇形）
  if (settings.stealthMode) {
    g.fillStyle = 'rgba(255,90,60,0.15)';
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      g.beginPath();
      g.moveTo(e.x * cell, e.y * cell);
      g.arc(e.x * cell, e.y * cell, STEALTH_SEE_RANGE * cell, e.dir - 0.5, e.dir + 0.5);
      g.closePath(); g.fill();
    }
  }
  // v7.0：獵殺精英金環
  if (settings.huntMode) {
    for (const e of huntElites) {
      if (e.state === 'dead') continue;
      g.strokeStyle = '#ffd73c'; g.lineWidth = Math.max(1, cell * 0.14);
      g.beginPath();
      g.arc(e.x * cell, e.y * cell, Math.max(3, cell * 0.5), 0, Math.PI * 2);
      g.stroke();
    }
  }
  // 玩家（小人俯視：身體 + 頭 + 朝向）
  const px = player.x * cell, py = player.y * cell;
  const pr = Math.max(3, cell * 0.42);
  // 影子
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.ellipse(px, py + pr * 0.35, pr * 1.1, pr * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  // 身體（圓）
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(px, py, pr, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#9ad';
  g.lineWidth = Math.max(1, cell * 0.08);
  g.beginPath();
  g.arc(px, py, pr, 0, Math.PI * 2);
  g.stroke();
  // 朝向箭頭
  g.fillStyle = '#2a5';
  g.save();
  g.translate(px, py);
  g.rotate(player.dir);
  g.beginPath();
  g.moveTo(pr * 1.35, 0);
  g.lineTo(-pr * 0.45, pr * 0.5);
  g.lineTo(-pr * 0.45, -pr * 0.5);
  g.closePath();
  g.fill();
  g.restore();
  // 外框
  g.strokeStyle = '#333';
  g.lineWidth = 1;
  g.strokeRect(0, 0, Wpx, Hpx);
}

// --- 上帝視角：等距 3D 立體模式（牆有高度、玩家為 3D 小人，左右拖曳轉動視角） ---
function renderGod3D(g, CW, CH) {
  const minDim = Math.min(MAP_W, MAP_H);
  const R = Math.max(2, Math.round((minDim / 2) / godViewZoom)); // 可見半徑（格）
  const S = CH / (2 * R + 4);                                     // 每格邊長（畫素）
  const isoW = S * 0.866;
  const ox = CW / 2 + godViewPanX;
  const oy = CH / 2 + godViewPanY;
  const wallH = Math.min(2.2, godViewZoom * 0.4);                 // 牆高倍率（隨縮放增加）
  const px = player.x, py = player.y;
  const cx = Math.floor(px), cy = Math.floor(py);
  const cosY = Math.cos(godViewRotY), sinY = Math.sin(godViewRotY);
  // 世界座標繞玩家旋轉後再等距投影；俯仰（godViewRotX）對螢幕 y 施加傾斜
  function proj(wx, wy, h) {
    const dx = wx - px, dy = wy - py;
    const rx = dx * cosY - dy * sinY;
    const ry = dx * sinY + dy * cosY;
    const baseX = ox + (rx - ry) * isoW;
    const baseY = oy + (rx + ry) * S * 0.5 - h;
    return { x: baseX, y: baseY + godViewRotX * (rx + ry) * S * 0.35 };
  }
  function poly(pts, fill, stroke) {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
    g.closePath();
    g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1; g.stroke(); }
  }
  g.fillStyle = '#0a0e18';
  g.fillRect(0, 0, CW, CH);
  // 收集可見格子並由遠到近排序（x+y 遞增 = 先畫遠處）
  const cells = [];
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R; dx <= R; dx++) {
      const x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) continue;
      cells.push([x, y]);
    }
  }
  cells.sort((a, b) => {
    // 依旋轉後的投影深度由遠到近排序（遠 = rx+ry 大）
    const key = (x, y) => (x - px) * (cosY + sinY) + (y - py) * (cosY - sinY);
    return key(a[0], a[1]) - key(b[0], b[1]);
  });
  // 地面
  const groundCol = '#151b2b';
  for (const [x, y] of cells) {
    const p0 = proj(x, y, 0), p1 = proj(x + 1, y, 0), p2 = proj(x + 1, y + 1, 0), p3 = proj(x, y + 1, 0);
    poly([p0, p1, p2, p3], groundCol);
  }
  // 終點發光地面
  for (const [x, y] of cells) {
    if (x === Math.floor(END.x) && y === Math.floor(END.y)) {
      const p0 = proj(x, y, 0), p1 = proj(x + 1, y, 0), p2 = proj(x + 1, y + 1, 0), p3 = proj(x, y + 1, 0);
      poly([p0, p1, p2, p3], '#1f5c2f');
    }
  }
  // 格子牆體（含門/欄杆/尖刺）
  // v2.6：連續牆面＋隱面剔除——每個側面只在「鄰格非實心牆（暴露）」且「朝向視角（背面剔除）」時繪製，
  // 相鄰牆自動合併成連續牆體，不再是一格一格獨立積木；旋轉視角後背面自動隱藏。
  const wallCol = '#6a7390';
  const wallSide1 = '#4c536b';  // 東西向側面（暗）
  const wallSide2 = '#3a4055';  // 南北向側面（更暗）
  // 側面定義：世界法向量 (dx,dy)。可視 ⇔ 法向量旋轉後與東南視線點積 > 0。
  const SIDE_DEFS = [
    { dx: 1,  dy: 0,  col: wallSide1 },
    { dx: 0,  dy: 1,  col: wallSide2 },
    { dx: -1, dy: 0,  col: wallSide1 },
    { dx: 0,  dy: -1, col: wallSide2 },
  ];
  const solidAt = (gx, gy) => {
    if (gx < 0 || gy < 0 || gx >= MAP_W || gy >= MAP_H) return true; // 地圖外視為牆
    const t = MAP[gy][gx];
    return t === 1 || t === 2 || t === 3;
  };
  for (const [x, y] of cells) {
    const v = MAP[y][x];
    let col = null, h = 0, isSolid = false;
    if (v === 1 || v === 2 || v === 3) { col = wallCol; h = S * wallH; isSolid = true; }
    else if (v === TILE_DOOR) { col = '#c08a3e'; h = S * wallH * 0.55; }
    else if (v === TILE_BARS) { col = '#7b8498'; h = S * wallH * 0.5; }
    if (col) {
      const t0 = proj(x, y, h), t1 = proj(x + 1, y, h), t2 = proj(x + 1, y + 1, h), t3 = proj(x, y + 1, h);
      // 側面：只畫「暴露於空地」且「朝向視角」的面（背面/內部面不畫 → 連續牆體）
      for (const sd of SIDE_DEFS) {
        if (isSolid && solidAt(x + sd.dx, y + sd.dy)) continue;      // 相鄰實心牆：內部面合併
        const vis = sd.dx * (cosY + sinY) + sd.dy * (cosY - sinY);
        if (vis <= 0) continue;                                       // 背面剔除
        const ax = sd.dx === 1 ? x + 1 : x, ay = sd.dy === 1 ? y + 1 : y;
        const bx = sd.dx === -1 ? x : x + 1, by = sd.dy === -1 ? y : y + 1;
        const a0 = proj(ax, ay, 0), a1 = proj(ax, ay, h);
        const b0 = proj(bx, by, 0), b1 = proj(bx, by, h);
        poly([a0, a1, b1, b0], sd.col);
      }
      // 頂面（連續同色、無描邊 → 與相鄰牆格頂面連成一片）
      poly([t0, t1, t2, t3], col);
    } else if (v === TILE_BOOST) {
      // v5.0：加速地板——地面琥珀色平貼四邊形
      poly([proj(x, y, 0), proj(x + 1, y, 0), proj(x + 1, y + 1, 0), proj(x, y + 1, 0)], '#8a5a20');
    } else if (v === TILE_SPIKE) {
      const c = proj(x + 0.5, y + 0.5, 0);
      poly([
        proj(x + 0.5, y, 0), proj(x + 1, y + 0.5, 0), proj(x + 0.5, y + 1, 0), proj(x, y + 0.5, 0)
      ], '#8e2f2f');
      const tip = proj(x + 0.5, y + 0.5, S * 0.5);
      g.fillStyle = '#d44';
      g.beginPath();
      g.moveTo(proj(x + 0.5, y + 0.1, 0).x, proj(x + 0.5, y + 0.1, 0).y);
      g.lineTo(tip.x, tip.y);
      g.lineTo(proj(x + 0.9, y + 0.5, 0).x, proj(x + 0.9, y + 0.5, 0).y);
      g.lineTo(proj(x + 0.5, y + 0.9, 0).x, proj(x + 0.5, y + 0.9, 0).y);
      g.lineTo(proj(x + 0.1, y + 0.5, 0).x, proj(x + 0.1, y + 0.5, 0).y);
      g.closePath();
      g.fill();
    }
  }
  // 自動遊玩路徑（地面線）
  if (autoPlay && autoPath && autoPath.length > 1) {
    g.strokeStyle = 'rgba(170,68,255,0.85)';
    g.lineWidth = Math.max(1.5, S * 0.12);
    g.lineJoin = 'round';
    g.beginPath();
    const sp0 = proj(px, py, 0.01);
    g.moveTo(sp0.x, sp0.y);
    for (let i = Math.max(1, autoPathIndex); i < autoPath.length; i++) {
      const pp = proj(autoPath[i].x + 0.5, autoPath[i].y + 0.5, 0.01);
      g.lineTo(pp.x, pp.y);
    }
    g.stroke();
  }
  // 傳送點（地面紫圈 + 標籤）
  for (const tp of teleporters) {
    for (const [ax, ay, tag] of [[tp.ax, tp.ay, 'A'], [tp.bx, tp.by, 'B']]) {
      const c = proj(ax + 0.5, ay + 0.5, 0);
      g.strokeStyle = '#a86cff';
      g.lineWidth = Math.max(1.5, S * 0.14);
      g.beginPath();
      g.ellipse(c.x, c.y, S * 0.42, S * 0.24, -0.2, 0, Math.PI * 2);
      g.stroke();
      if (S >= 9) {
        g.fillStyle = '#c9a7ff';
        g.font = Math.max(8, Math.floor(S * 0.55)) + 'px sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tag, c.x, c.y - S * 0.2);
      }
    }
  }
  // 寶石（浮空菱形）
  for (const gem of gems) {
    if (gem.collected) continue;
    const c = proj(gem.x, gem.y, S * 0.42);
    g.fillStyle = '#ffd54a';
    g.beginPath();
    g.moveTo(c.x, c.y - S * 0.3);
    g.lineTo(c.x + S * 0.26, c.y);
    g.lineTo(c.x, c.y + S * 0.3);
    g.lineTo(c.x - S * 0.26, c.y);
    g.closePath();
    g.fill();
    g.strokeStyle = '#aa8c22';
    g.lineWidth = 1;
    g.stroke();
  }
  // 鑰匙（浮空圓）
  for (const k of keyItems) {
    if (k.collected) continue;
    const c = proj(k.x, k.y, S * 0.35);
    g.fillStyle = '#6ac8ff';
    g.beginPath();
    g.arc(c.x, c.y, Math.max(2, S * 0.22), 0, Math.PI * 2);
    g.fill();
  }
  // 敵人（3D 小圓柱）；v2.5：lurker 在上帝視角固定以青灰顯示位置（不因隱形而消失）
  const eColor = { chaser: '#ff4d4d', patrol: '#c9d23a', shooter: '#a24dff', tank: '#9aa0ad', swarm: '#ff9a3c', boss: '#ff2b2b', splitter: '#ff7ad9', lurker: '#8fb0b8' };
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const col = eColor[e.type] || '#f66';
    const er = S * 0.26;
    const eh = S * (e.type === 'boss' ? 1.1 : e.type === 'tank' ? 0.9 : 0.65);
    const b = proj(e.x, e.y, 0);
    const t = proj(e.x, e.y, eh);
    // 影子
    g.fillStyle = 'rgba(0,0,0,0.45)';
    g.beginPath();
    g.ellipse(b.x, b.y, er, er * 0.5, 0, 0, Math.PI * 2);
    g.fill();
    // 身體
    g.fillStyle = col;
    g.fillRect(b.x - er, t.y, er * 2, eh);
    g.beginPath();
    g.arc(t.x, t.y, er, 0, Math.PI * 2);
    g.fill();
  }
  // v7.0：上帝 3D——塔防實體（路徑 / 巢穴 / 家 / 塔 / 塔防敵人）
  if (settings.towerDefense) {
    if (tdPath.length > 1) {
      g.strokeStyle = 'rgba(180,130,80,0.8)';
      g.lineWidth = Math.max(1.5, S * 0.12);
      g.lineJoin = 'round';
      g.beginPath();
      tdPath.forEach((p, i) => {
        const pp = proj(p.x + 0.5, p.y + 0.5, 0.01);
        if (i === 0) g.moveTo(pp.x, pp.y); else g.lineTo(pp.x, pp.y);
      });
      g.stroke();
    }
    if (tdNest) {
      const c = proj(tdNest.x + 0.5, tdNest.y + 0.5, 0);
      const top = proj(tdNest.x + 0.5, tdNest.y + 0.5, S * 0.35);
      g.fillStyle = '#6b4426';
      g.fillRect(c.x - S * 0.3, top.y, S * 0.6, S * 0.35);
      g.beginPath(); g.arc(top.x, top.y, S * 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3a2412';
      g.beginPath(); g.arc(top.x, top.y, S * 0.14, 0, Math.PI * 2); g.fill();
    }
    if (tdHome) {
      const b = proj(tdHome.x + 0.5, tdHome.y + 0.5, 0);
      const t = proj(tdHome.x + 0.5, tdHome.y + 0.5, S * 0.7);
      g.fillStyle = '#3fbf7f';
      g.fillRect(b.x - S * 0.28, t.y, S * 0.56, S * 0.7);
      g.fillStyle = '#2a8a5a';
      g.beginPath();
      g.moveTo(t.x - S * 0.34, t.y); g.lineTo(t.x, t.y - S * 0.28); g.lineTo(t.x + S * 0.34, t.y);
      g.closePath(); g.fill();
    }
    const towerCol = { gun: '#f5a623', ice: '#6fc7ff', cannon: '#b85c38' };
    for (const t of towers) {
      const er = S * 0.22, eh = S * 0.5;
      const b = proj(t.x, t.y, 0), tt = proj(t.x, t.y, eh);
      g.fillStyle = towerCol[t.type] || '#f5a623';
      g.fillRect(b.x - er, tt.y, er * 2, eh);
      g.beginPath(); g.arc(tt.x, tt.y, er, 0, Math.PI * 2); g.fill();
    }
    for (const e of tdEnemies) {
      if (e.reachedHome || e.hp <= 0) continue;
      const er = S * 0.22, eh = S * 0.55;
      const b = proj(e.x, e.y, 0), tt = proj(e.x, e.y, eh);
      g.fillStyle = '#ff8a5c';
      g.fillRect(b.x - er, tt.y, er * 2, eh);
      g.beginPath(); g.arc(tt.x, tt.y, er, 0, Math.PI * 2); g.fill();
    }
  }
  // v7.0：上帝 3D——密室實體（開關 / 箱子 / 壓板）
  if (settings.escapeRoom) {
    for (const s of erSwitches) {
      const b = proj(s.x + 0.5, s.y + 0.5, 0), tt = proj(s.x + 0.5, s.y + 0.5, S * 0.4);
      g.fillStyle = '#464a52';
      g.fillRect(b.x - S * 0.08, tt.y, S * 0.16, S * 0.4);
      g.fillStyle = s.lit ? '#ffd54a' : '#7a828e';
      g.beginPath(); g.arc(tt.x, tt.y, S * 0.12, 0, Math.PI * 2); g.fill();
    }
    if (erBox) {
      const b = proj(erBox.x + 0.5, erBox.y + 0.5, 0), tt = proj(erBox.x + 0.5, erBox.y + 0.5, S * 0.5);
      g.fillStyle = '#b8864b';
      g.fillRect(b.x - S * 0.25, tt.y, S * 0.5, S * 0.5);
      g.strokeStyle = '#78542c'; g.lineWidth = 1;
      g.strokeRect(b.x - S * 0.25, tt.y, S * 0.5, S * 0.5);
    }
    if (erPlate) {
      const c = proj(erPlate.x + 0.5, erPlate.y + 0.5, 0.02);
      g.fillStyle = '#9aa0ad';
      g.fillRect(c.x - S * 0.25, c.y - S * 0.12, S * 0.5, S * 0.24);
    }
  }
  // v7.0：上帝 3D——潛入寶物（浮空金箱）
  if (settings.stealthMode && stealthTreasure && !stealthTreasureTaken) {
    const b = proj(stealthTreasure.x, stealthTreasure.y, S * 0.3);
    g.fillStyle = '#c98a3a';
    g.fillRect(b.x - S * 0.22, b.y - S * 0.2, S * 0.44, S * 0.34);
    g.fillStyle = '#ffd74a';
    g.beginPath(); g.arc(b.x, b.y - S * 0.24, S * 0.1, 0, Math.PI * 2); g.fill();
  }
  // v7.0：視野錐地面薄層
  if (settings.stealthMode) {
    g.fillStyle = 'rgba(255,90,60,0.15)';
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      g.beginPath();
      const ec = proj(e.x, e.y, 0.01);
      g.moveTo(ec.x, ec.y);
      for (let ai = -0.5; ai <= 0.51; ai += 0.1) {
        const px = e.x + Math.cos(e.dir + ai) * STEALTH_SEE_RANGE;
        const py = e.y + Math.sin(e.dir + ai) * STEALTH_SEE_RANGE;
        const pp = proj(px, py, 0.01);
        g.lineTo(pp.x, pp.y);
      }
      g.closePath(); g.fill();
    }
  }
  // v7.0：獵殺精英地面金環
  if (settings.huntMode) {
    g.strokeStyle = '#ffd73c'; g.lineWidth = Math.max(1.5, S * 0.1);
    for (const e of huntElites) {
      if (e.state === 'dead') continue;
      const b = proj(e.x, e.y, 0.02);
      g.beginPath(); g.ellipse(b.x, b.y, S * 0.4, S * 0.22, 0, 0, Math.PI * 2); g.stroke();
    }
  }
  // 玩家（3D 小人：身體 + 頭 + 朝向）
  const pr = S * 0.3;
  const ph = S * 1.0;
  const b = proj(px, py, 0);
  const t = proj(px, py, ph);
  // 影子
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath();
  g.ellipse(b.x, b.y, pr * 1.15, pr * 0.55, 0, 0, Math.PI * 2);
  g.fill();
  // 身體（矩形側面 + 圓柱頂）
  g.fillStyle = '#4a9eff';
  g.fillRect(b.x - pr * 0.85, t.y, pr * 1.7, ph);
  g.fillStyle = '#7fc0ff';
  g.beginPath();
  g.arc(t.x, t.y, pr * 0.85, 0, Math.PI * 2);
  g.fill();
  // 頭
  const hc = proj(px, py, ph + pr * 0.95);
  g.fillStyle = '#ffd9b3';
  g.beginPath();
  g.arc(hc.x, hc.y, pr * 0.7, 0, Math.PI * 2);
  g.fill();
  // 眼睛（朝向，扣除視角旋轉使眼睛始終指向玩家實際朝向）
  const eye = proj(px + Math.cos(player.dir - godViewRotY) * 0.28, py + Math.sin(player.dir - godViewRotY) * 0.28, ph + pr * 0.95);
  g.fillStyle = '#1a2430';
  g.beginPath();
  g.arc(eye.x, eye.y, pr * 0.22, 0, Math.PI * 2);
  g.fill();
  // 朝向箭頭（地面）
  g.fillStyle = '#2a5';
  g.save();
  g.translate(b.x, b.y);
  g.rotate(player.dir - 0.2);
  g.beginPath();
  g.moveTo(pr * 1.5, 0);
  g.lineTo(-pr * 0.4, pr * 0.55);
  g.lineTo(-pr * 0.4, -pr * 0.55);
  g.closePath();
  g.fill();
  g.restore();
}

// --- 上帝視角入口 ---
function renderGodView() {
  if (!gameStarted || gameWon || playerDead) { if (godView) toggleGodView(); return; }
  const cv = document.getElementById('god-canvas');
  if (!cv) return;
  const g = cv.getContext('2d');
  // 全屏渲染
  const CW = cv.width = window.innerWidth;
  const CH = cv.height = window.innerHeight;
  renderGod3D(g, CW, CH);
}
