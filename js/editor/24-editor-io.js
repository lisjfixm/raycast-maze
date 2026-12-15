// ============================================================
//  編輯器：3D 預覽
// ============================================================
const previewCanvas = document.getElementById('preview3d');
const previewCtx = previewCanvas.getContext('2d');
let previewOn = false;
let previewYaw = 0;       // 旋轉角度
let previewDrag = false;

function renderPreview3D() {
  if (!previewOn) return;
  const W = previewCanvas.width, H = previewCanvas.height;
  const img = previewCtx.createImageData(W, H);
  const buf = img.data;
  // 相機位於起點
  const px = editor.start.x + 0.5, py = editor.start.y + 0.5;
  const dirX = Math.cos(previewYaw), dirY = Math.sin(previewYaw);
  const planeLen = Math.tan((60 * Math.PI / 180) / 2);
  const planeX = -dirY * planeLen, planeY = dirX * planeLen;
  const mw = editor.cols, mh = editor.rows;
  for (let x = 0; x < W; x++) {
    const cameraX = 2 * x / W - 1;
    const rdx = dirX + planeX * cameraX;
    const rdy = dirY + planeY * cameraX;
    let mapX = Math.floor(px), mapY = Math.floor(py);
    const ddx = Math.abs(1 / rdx), ddy = Math.abs(1 / rdy);
    let stepX, stepY, sdX, sdY;
    if (rdx < 0) { stepX = -1; sdX = (px - mapX) * ddx; } else { stepX = 1; sdX = (mapX + 1 - px) * ddx; }
    if (rdy < 0) { stepY = -1; sdY = (py - mapY) * ddy; } else { stepY = 1; sdY = (mapY + 1 - py) * ddy; }
    let hit = 0, side = 0, dist = 0;
    for (let it = 0; it < mw + mh; it++) {
      if (sdX < sdY) { sdX += ddx; mapX += stepX; side = 0; } else { sdY += ddy; mapY += stepY; side = 1; }
      if (mapX < 0 || mapY < 0 || mapX >= mw || mapY >= mh) { hit = 1; dist = side===0?(mapX-px+(1-stepX)/2)/rdx:(mapY-py+(1-stepY)/2)/rdy; break; }
      if (isBlocking(editor.map[mapY][mapX])) { hit = 1; dist = side===0?(mapX-px+(1-stepX)/2)/rdx:(mapY-py+(1-stepY)/2)/rdy; break; }
    }
    if (!hit) dist = 20;
    if (dist < 0.01) dist = 0.01;
    const lineH = Math.floor(H / dist);
    let ds = Math.floor(-lineH/2 + H/2), de = Math.floor(lineH/2 + H/2);
    if (ds < 0) ds = 0; if (de >= H) de = H-1;
    const bright = Math.max(0.15, 0.8 / (1 + dist*0.2));
    for (let y = 0; y < H; y++) {
      const pi = (y*W + x)*4;
      if (y >= ds && y <= de) {
        let r = 70, g = 110, b = 180;
        if (side === 1) { r *= 0.7; g *= 0.7; b *= 0.7; }
        buf[pi] = r*bright; buf[pi+1] = g*bright; buf[pi+2] = b*bright;
      } else if (y < H/2) {
        buf[pi] = 10; buf[pi+1] = 10; buf[pi+2] = 25;
      } else {
        buf[pi] = 35; buf[pi+1] = 33; buf[pi+2] = 40;
      }
      buf[pi+3] = 255;
    }
  }
  previewCtx.putImageData(img, 0, 0);
}

// 在編輯器動畫迴圈中呼叫 3D 預覽
const _origEditorLoop = editorLoop;
editorLoop = function() {
  renderEditor();
  renderPreview3D();
  editorAnimId = requestAnimationFrame(editorLoop);
};

document.getElementById('editor-preview3d').addEventListener('click', () => {
  previewOn = !previewOn;
  document.getElementById('preview3d-wrap').classList.toggle('on', previewOn);
  document.getElementById('editor-preview3d').classList.toggle('active', previewOn);
});
// 拖動旋轉視角
previewCanvas.addEventListener('mousedown', (e) => { previewDrag = true; previewCanvas.style.cursor = 'grabbing'; e.preventDefault(); });
window.addEventListener('mousemove', (e) => {
  if (previewDrag) previewYaw += e.movementX * 0.005;
});
window.addEventListener('mouseup', () => { previewDrag = false; previewCanvas.style.cursor = 'grab'; });

// ============================================================
//  編輯器：JSON 匯出 / 匯入
// ============================================================
const ioModal = document.getElementById('io-modal');
const ioTitle = document.getElementById('io-title');
const ioTextarea = document.getElementById('io-textarea');
const ioMsg = document.getElementById('io-msg');
document.getElementById('editor-export').addEventListener('click', () => {
  ioTitle.textContent = '匯出地圖 JSON';
  ioTextarea.value = JSON.stringify({
    version: 1,
    cols: editor.cols, rows: editor.rows,
    map: editor.map,
    start: editor.start, end: editor.end,
    entities: editor.entities,
    name: editor.mapName || '自訂迷宮', // v2.5：帶上地圖名供下載檔名使用
  });
  document.getElementById('io-copy').style.display = 'inline-block';
  document.getElementById('io-download').style.display = 'inline-block';
  document.getElementById('io-load').style.display = 'none';
  ioMsg.textContent = '';
  ioModal.classList.add('on');
});
document.getElementById('editor-import').addEventListener('click', () => {
  ioTitle.textContent = '匯入地圖 JSON';
  ioTextarea.value = '';
  ioTextarea.placeholder = '貼上地圖 JSON 字串...';
  document.getElementById('io-copy').style.display = 'none';
  document.getElementById('io-download').style.display = 'none';
  document.getElementById('io-load').style.display = 'inline-block';
  ioMsg.textContent = '';
  ioModal.classList.add('on');
});
document.getElementById('io-close').addEventListener('click', () => ioModal.classList.remove('on'));
document.getElementById('io-copy').addEventListener('click', () => {
  ioTextarea.select();
  try { navigator.clipboard.writeText(ioTextarea.value); ioMsg.textContent = '已複製到剪貼簿'; }
  catch (e) { document.execCommand('copy'); ioMsg.textContent = '已複製'; }
});
document.getElementById('io-download').addEventListener('click', () => {
  const blob = new Blob([ioTextarea.value], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  // v2.5：檔名含地圖名（從 JSON 內容解析 name；無法解析則用預設檔名）
  let fname = 'raycast-map';
  try {
    const data = JSON.parse(ioTextarea.value);
    if (data && data.name) fname = String(data.name).replace(/[\\/:*?"<>|]/g, '_');
  } catch (e) {}
  a.download = fname + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// UB4：把目前編輯器地圖繪到離屏 canvas 並下載為 PNG
function exportEditorImage() {
  const scale = 24;
  const c = document.createElement('canvas');
  c.width = editor.cols * scale;
  c.height = editor.rows * scale;
  const g = c.getContext('2d');
  for (let y = 0; y < editor.rows; y++) {
    for (let x = 0; x < editor.cols; x++) {
      const v = editor.map[y][x];
      const px = x * scale, py = y * scale;
      // B-05：與 renderEditor 共用 tile 繪製邏輯（牆/石/金屬/尖刺/門/欄杆/冰/崩裂）
      drawTileCell(g, v, px, py, scale);
    }
  }
  // 起點/終點
  g.fillStyle = 'rgba(80,255,80,0.5)'; g.fillRect(editor.start.x*scale, editor.start.y*scale, scale, scale);
  g.fillStyle = 'rgba(255,180,0,0.5)'; g.fillRect(editor.end.x*scale, editor.end.y*scale, scale, scale);
  // 實體
  for (const en of editor.entities) {
    const cx = en.x*scale + scale/2, cy = en.y*scale + scale/2;
    if (en.type === 'enemy') {
      // B-05：與 renderEditor 一致的 10 色敵人色盤
      const ec = { chaser:'#f44', shooter:'#f88', tank:'#a84', swarm:'#ee4', splitter:'#4e4', boss:'#f0f', bomber:'#fa4', sentinel:'#4af', lurker:'#8fb0b8', echo:'#be78ff', miner:'#a0783c' };
      g.fillStyle = ec[en.enemyType] || '#8c4';
      g.beginPath(); g.arc(cx, cy, scale*0.32, 0, Math.PI*2); g.fill();
    } else if (en.type === 'item') {
      // B-05：與 renderEditor 一致的道具色盤（補 crystal/xpgem/maxup/reveal）
      const colors = { health:'#f55', speed:'#5af', shield:'#cdf', star:'#fd8', crystal:'#5cf', xpgem:'#fd6', maxup:'#f6a', reveal:'#8f8', random:'#fa0', scroll:'#dcf', charm:'#7fa' };
      g.fillStyle = colors[en.itemType] || '#fa0';
      g.fillRect(en.x*scale + scale*0.25, en.y*scale + scale*0.25, scale*0.5, scale*0.5);
    } else if (en.type === 'key') {
      g.fillStyle = '#fd4'; g.beginPath(); g.arc(cx, cy, scale*0.25, 0, Math.PI*2); g.fill();
    } else if (en.type === 'gem') {
      g.fillStyle = '#4ff'; g.save(); g.translate(cx, cy); g.rotate(Math.PI/4);
      g.fillRect(-scale*0.22, -scale*0.22, scale*0.44, scale*0.44); g.restore();
    } else if (en.type === 'tele') {
      g.fillStyle = '#b6f'; g.beginPath(); g.arc(cx, cy, scale*0.3, 0, Math.PI*2); g.fill();
    }
  }
  const url = c.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = url;
  // B-10：檔名帶 mapName（清洗非法字元）
  a.download = (editor.mapName || 'raycast-maze').replace(/[\\/:*?"<>|]/g, '_') + '.png';
  a.click();
  showToastMsg('已匯出地圖圖片');
  return url;
}
document.getElementById('editor-export-img').addEventListener('click', exportEditorImage);
document.getElementById('io-load').addEventListener('click', () => {
  try {
    const data = JSON.parse(ioTextarea.value);
    if (!data.map || !Array.isArray(data.map)) throw new Error('缺少 map 陣列');
    if (!data.start || typeof data.start.x !== 'number') throw new Error('缺少 start');
    if (!data.end || typeof data.end.x !== 'number') throw new Error('缺少 end');
    const rows = data.map.length, cols = data.map[0].length;
    if (rows < 5 || cols < 5) throw new Error('地圖太小');
    // 驗證起點/終點在邊界內
    const sx = Math.floor(data.start.x), sy = Math.floor(data.start.y);
    const ex = Math.floor(data.end.x), ey = Math.floor(data.end.y);
    if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) throw new Error('起點超出地圖範圍');
    if (ex < 0 || ey < 0 || ex >= cols || ey >= rows) throw new Error('終點超出地圖範圍');
    if (data.map[sy][sx] !== 0) throw new Error('起點必須放在空格上');
    if (data.map[ey][ex] !== 0) throw new Error('終點必須放在空格上');
    // 驗證每列為陣列且數值為合法 tile
    for (let y = 0; y < rows; y++) {
      if (!Array.isArray(data.map[y]) || data.map[y].length !== cols) throw new Error('map 列長度不一致');
      for (let x = 0; x < cols; x++) {
        const tv = data.map[y][x];
        if (typeof tv !== 'number' || !Number.isInteger(tv) || tv < 0 || tv > 8) throw new Error(`非法 tile 值 @${x},${y}`);
      }
    }
    pushHistory();
    editor.map = data.map.map(r => r.slice());
    editor.cols = cols; editor.rows = rows;
    editor.start = { x: sx, y: sy };
    editor.end = { x: ex, y: ey };
    // B14：驗證實體座標 — 越界/在牆上/與起訖重疊的實體剔除並提示數量
    let dropped = 0;
    editor.entities = [];
    if (Array.isArray(data.entities)) {
      for (const e of data.entities) {
        if (!e || !e.type) continue;
        const ex2 = Math.floor(e.x), ey2 = Math.floor(e.y);
        const onBorder = ex2 <= 0 || ey2 <= 0 || ex2 >= cols - 1 || ey2 >= rows - 1;
        const onWall = !onBorder && editor.map[ey2][ex2] === 1;
        const onStartEnd = (ex2 === sx && ey2 === sy) || (ex2 === ex && ey2 === ey);
        if (onBorder || onWall || onStartEnd) { dropped++; continue; }
        editor.entities.push({ ...e, x: ex2, y: ey2 });
      }
    }
    editor.selectedEntity = null;
    editor.selection = null;
    mapSizeSelect.value = (cols === 24 && rows === 21) ? '24' : String(cols);
    calcCellSize();
    updateEditorStats();
    ioMsg.textContent = dropped > 0 ? `載入成功（剔除 ${dropped} 個無效實體）` : '載入成功！';
    setTimeout(() => ioModal.classList.remove('on'), 600);
  } catch (err) {
    ioMsg.textContent = '匯入失敗：' + err.message;
  }
});

// 遊戲啟動時檢查是否有自訂地圖（若有則預設使用它，不再每次隨機生成）
let savedCustomMap = loadCustomMap();
if (savedCustomMap) {
  applyMapToGame(savedCustomMap.map, savedCustomMap.start, savedCustomMap.end);
  useRandomMaze = false;
  if (Array.isArray(savedCustomMap.entities) && savedCustomMap.entities.length) {
    customEntities = savedCustomMap.entities.map(e => ({ ...e }));
  }
  // 同步尺寸按鈕狀態（取消所有 active，自訂地圖不對應特定尺寸）
  sizeBtns.forEach(b => b.classList.remove('active'));
}

// 防止雙擊縮放
document.addEventListener('dblclick', (e) => e.preventDefault());
document.addEventListener('gesturestart', (e) => e.preventDefault());

// 全域按鈕點擊音效（委派）
document.addEventListener('click', (e) => {
  const btn = e.target.closest('button, .tool-btn, .brush-btn, .diff-btn');
  if (btn) { initAudio(); playClick(); }
});
