// ============================================================
//  地圖編輯器
// ============================================================
const editorScreen = document.getElementById('editor-screen');
const editorCanvas = document.getElementById('editor-canvas');
const editorCtx = editorCanvas.getContext('2d');
const editorBtn = document.getElementById('editor-btn');
const editorSave = document.getElementById('editor-save');
const editorBack = document.getElementById('editor-back');
const editorClear = document.getElementById('editor-clear');
const editorDefault = document.getElementById('editor-default');
const mapSizeSelect = document.getElementById('map-size-select');
const toolBtns = document.querySelectorAll('.tool-btn');

const editor = {
  map: [],
  start: { x: 2, y: 1 },
  end: { x: 21, y: 19 },
  tool: 'wall',          // 地圖工具
  etool: 'enemy',        // 實體工具
  mode: 'tile',          // 'tile' | 'entity'
  drawing: false,
  eraseMode: false,
  cellSize: 24,
  cols: 24,
  rows: 21,
  brushSize: 1,
  brushShape: 'square',  // 'square' | 'circle'
  undoStack: [],
  redoStack: [],
  entities: [],          // 實體清單
  selectedEntity: null,  // 選取中的實體
  selection: null,       // 選擇區域 {x0,y0,x1,y1}
  selecting: false,
  selStart: null,
  clipboard: null,       // 剪下/複製的區塊
  pasteAnchor: null,     // 貼上跟隨滑鼠的錨點
  mapName: null,         // v2.5：目前編輯地圖名稱（JSON 下載檔名用）
  _dragStartSnapshot: null, // B-03：拖實體前的快照（mouseup 確認位移才壓入 undoStack）
  _dragFrom: null,          // B-03：拖實體前的座標
};

// 歷史堆疊操作（快照 map + entities + 尺寸）
function editorSnapshot() {
  return {
    map: editor.map.map(row => [...row]),
    entities: editor.entities.map(e => ({ ...e })),
    start: { ...editor.start },
    end: { ...editor.end },
    cols: editor.cols,
    rows: editor.rows,
  };
}
function applySnapshot(s) {
  editor.cols = s.cols;
  editor.rows = s.rows;
  // B2：快照 map 無效/空 → 用快照尺寸重新初始化，避免首次 undo 時 map 為空陣列導致凍結
  const validMap = s.map && Array.isArray(s.map) && s.map.length > 0 && Array.isArray(s.map[0]) && s.map[0].length > 0;
  if (validMap) {
    editor.map = s.map.map(row => [...row]);
  } else {
    initEditorMap(editor.cols, editor.rows);
  }
  editor.entities = Array.isArray(s.entities) ? s.entities.map(e => ({ ...e })) : [];
  editor.start = s.start ? { ...s.start } : { x: 1, y: 1 };
  editor.end = s.end ? { ...s.end } : { x: editor.cols - 2, y: editor.rows - 2 };
  editor.selectedEntity = null;
  editor.selection = null;
  // B3：undo/redo 後同步畫布尺寸與尺寸下拉選單數值
  calcCellSize();
  syncMapSizeSelect();
  // B-06：undo/redo 後刷新右側實體屬性面板，避免殘留已刪除實體的幽靈面板
  if (typeof updatePropsPanel === 'function') updatePropsPanel();
}
// 依目前 editor.cols/rows 同步尺寸下拉選單
function syncMapSizeSelect() {
  if (!mapSizeSelect) return;
  if (editor.cols === 24 && editor.rows === 21) mapSizeSelect.value = '24';
  else mapSizeSelect.value = String(editor.cols);
}
function pushHistory() {
  editor.undoStack.push(editorSnapshot());
  if (editor.undoStack.length > 100) editor.undoStack.shift();
  editor.redoStack = [];
  updateHistoryButtons();
}
function undo() {
  if (editor.undoStack.length === 0) return;
  editor.redoStack.push(editorSnapshot());
  applySnapshot(editor.undoStack.pop());
  updateHistoryButtons();
}
function redo() {
  if (editor.redoStack.length === 0) return;
  editor.undoStack.push(editorSnapshot());
  applySnapshot(editor.redoStack.pop());
  updateHistoryButtons();
}
function updateHistoryButtons() {
  const u = document.getElementById('editor-undo');
  const r = document.getElementById('editor-redo');
  if (u) {
    u.classList.toggle('disabled', editor.undoStack.length === 0);
    u.textContent = '復原 (' + editor.undoStack.length + ')';
  }
  if (r) {
    r.classList.toggle('disabled', editor.redoStack.length === 0);
    r.textContent = '重做 (' + editor.redoStack.length + ')';
  }
  updateEditorStats();
}

// UB3：更新地圖統計列 — 牆/空地/起訖距離/實體數/可達性
function updateEditorStats() {
  const el = document.getElementById('editor-stats');
  if (!el) return;
  try {
    if (!Array.isArray(editor.map) || editor.map.length === 0 || !Array.isArray(editor.map[0])) {
      el.textContent = '地圖統計：尚未初始化'; return;
    }
    let walls = 0, empty = 0;
    for (let y = 0; y < editor.rows; y++) {
      for (let x = 0; x < editor.cols; x++) {
        const v = editor.map[y][x];
        if (v === 1) walls++;
        else if (v === 0) empty++;
      }
    }
    const dist = Math.abs(editor.start.x - editor.end.x) + Math.abs(editor.start.y - editor.end.y);
    const ents = editor.entities || [];
    const entCount = ents.length;
    let reach = '是';
    try {
      const ok = isEditorMapReachable(editor.map, editor.cols, editor.rows,
        editor.start.x, editor.start.y, editor.end.x, editor.end.y);
      reach = ok ? '是' : '否';
    } catch (e) { reach = '未知'; }
    // Bug1：統計門 vs 鑰匙；Feature7：傳送點必須成對
    let doorCount = 0;
    for (let y = 0; y < editor.rows; y++)
      for (let x = 0; x < editor.cols; x++)
        if (editor.map[y][x] === TILE_DOOR) doorCount++;
    // v3.3：改名 editorKeyCount，避免遮蔽全域遊戲 keyCount（已收集鑰匙數）
    const editorKeyCount = ents.filter(e => e.type === 'key').length;
    const teleCount = ents.filter(e => e.type === 'tele').length;
    let warn = '';
    if (doorCount > editorKeyCount) warn += `　<span style="color:#f66;">警告：鎖門 ${doorCount} 個但鑰匙僅 ${editorKeyCount} 把</span>`;
    if (teleCount % 2 === 1) warn += `　<span style="color:#f66;">警告：傳送點 ${teleCount} 個（奇數，無法成對）</span>`;
    el.innerHTML = `牆 ${walls}｜空地 ${empty}｜起訖距離 ${dist}｜實體 ${entCount}｜可達：${reach}${warn}`;
  } catch (e) {
    el.textContent = '地圖統計：計算錯誤';
  }
}

const STORAGE_KEY = 'raycast_custom_map';

// B9：驗證地圖 2D 陣列 — 列長一致、tile 值合法 (0-6)、地圖非空；不合法回 null
function sanitizeMapData(mapData) {
  try {
    if (!mapData || !Array.isArray(mapData) || mapData.length === 0) return null;
    const rows = mapData.length;
    const cols = mapData[0].length;
    if (cols === 0 || rows < 3 || cols < 3) return null;
    for (let y = 0; y < rows; y++) {
      if (!Array.isArray(mapData[y]) || mapData[y].length !== cols) return null;
      for (let x = 0; x < cols; x++) {
        const v = mapData[y][x];
        // v2.5：tile 上限由 6 放寬至 8（7=冰面、8=崩落地板）；v4.0 放寬至 9（9=積水）；v5.0 放寬至 10（10=加速地板）
        if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 10) return null;
      }
    }
    return { rows, cols };
  } catch (e) { return null; }
}

// 從 localStorage 載入自訂地圖
function loadCustomMap() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data.map || !data.start || !data.end) return null;
    const chk = sanitizeMapData(data.map);
    if (!chk) return null;
    // B9：起點/終點必須在邊界內
    const sx = Math.floor(data.start.x), sy = Math.floor(data.start.y);
    const ex = Math.floor(data.end.x), ey = Math.floor(data.end.y);
    if (sx < 0 || sy < 0 || sx >= chk.cols || sy >= chk.rows) return null;
    if (ex < 0 || ey < 0 || ex >= chk.cols || ey >= chk.rows) return null;
    if (!Array.isArray(data.entities)) data.entities = [];
    return data;
  } catch (e) { return null; }
}

// 儲存自訂地圖到 localStorage（version: 2；無 version 欄位的舊檔視為 v1 直接相容）
function saveCustomMap(mapData, start, end, entities) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      version: 2, cols: mapData[0].length, rows: mapData.length,
      map: mapData, start, end, entities: entities || [],
    }));
    // 跨區成就 editor_5maps：累計儲存自訂地圖（unlockAchievement 對未定義 id 有防護）
    stats.editorMapsSaved = (stats.editorMapsSaved || 0) + 1;
    saveStats();
    if (stats.editorMapsSaved >= 5) unlockAchievement('editor_5maps');
    if (stats.editorMapsSaved >= 10) unlockAchievement('editor_10'); // v2.5：累計 10 張
    return true;
  } catch (e) {
    showToast('儲存失敗：瀏覽器儲存空間已滿');
    return false;
  }
}

// 應用地圖到遊戲
function applyMapToGame(mapData, start, end) {
  MAP = mapData.map(row => [...row]);
  MAP_W = MAP[0].length;
  MAP_H = MAP.length;
  currentMapVersion++;
  START = { x: start.x + 0.5, y: start.y + 0.5 };
  END = { x: end.x + 0.5, y: end.y + 0.5 };
  player.x = START.x;
  player.y = START.y;
  player.dir = 0;
}

// 初始化編輯器地圖
function initEditorMap(cols, rows) {
  editor.cols = cols;
  editor.rows = rows;
  editor.entities = [];
  editor.selectedEntity = null;
  editor.selection = null;
  editor.map = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) {
      // 邊界為牆
      if (x === 0 || y === 0 || x === cols - 1 || y === rows - 1) row.push(1);
      else row.push(0);
    }
    editor.map.push(row);
  }
  // 預設起點終點
  editor.start = { x: 1, y: 1 };
  editor.end = { x: cols - 2, y: rows - 2 };
  // 確保起點終點不是牆
  editor.map[editor.start.y][editor.start.x] = 0;
  editor.map[editor.end.y][editor.end.x] = 0;
}

// 計算格子大小以適應畫面
function calcCellSize() {
  const wrap = document.querySelector('.editor-grid-wrap');
  const maxW = wrap.clientWidth - 20;
  const maxH = wrap.clientHeight - 20;
  const sizeByW = Math.floor(maxW / editor.cols);
  const sizeByH = Math.floor(maxH / editor.rows);
  editor.cellSize = Math.max(8, Math.min(sizeByW, sizeByH, 36));
  editorCanvas.width = editor.cols * editor.cellSize;
  editorCanvas.height = editor.rows * editor.cellSize;
}

// B-05：共用 tile 繪製邏輯（2D 編輯器畫布與 PNG 匯出離屏畫布一致）
// g: canvas 2D context；v: tile 值；px/py: 左上角像素；cs: 格子大小（像素）
function drawTileCell(g, v, px, py, cs) {
  if (v === 1) {
    g.fillStyle = '#3a5a8a';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#4a6a9a';
    g.fillRect(px + 1, py + 1, cs - 2, cs - 2);
  } else if (v === 2) {
    // F-03：石牆（發光）——暖灰雙層
    g.fillStyle = '#5a5a6a';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#6a6a7a';
    g.fillRect(px + 1, py + 1, cs - 2, cs - 2);
  } else if (v === 3) {
    // F-04：金屬板——冷銀底 + 水平板縫
    g.fillStyle = '#4a5a6a';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#5a6a7a';
    g.fillRect(px + 1, py + 1, cs - 2, cs - 2);
    g.fillStyle = '#2a3a4a';
    g.fillRect(px + 1, py + Math.floor(cs / 2), cs - 2, Math.max(1, cs * 0.08));
  } else if (v === TILE_SPIKE) {
    g.fillStyle = '#522';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#f55';
    g.fillRect(px + cs*0.3, py + cs*0.3, cs*0.4, cs*0.4);
  } else if (v === TILE_DOOR) {
    g.fillStyle = '#864';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#a75';
    g.fillRect(px + 1, py + 1, cs - 2, cs - 2);
  } else if (v === TILE_BARS) {
    g.fillStyle = '#2a2a35';
    g.fillRect(px, py, cs, cs);
    g.fillStyle = '#9ab0c8';
    const barsCount = Math.max(2, Math.floor(cs / 6));
    for (let b = 1; b <= barsCount; b++) {
      const bx = px + (cs * b) / (barsCount + 1);
      g.fillRect(bx - Math.max(1, cs * 0.06), py + 1, Math.max(2, cs * 0.12), cs - 2);
    }
  } else if (v === TILE_ICE) {
    g.fillStyle = '#9fd8ee';
    g.fillRect(px, py, cs, cs);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = Math.max(1, cs * 0.08);
    g.beginPath();
    g.moveTo(px, py + cs); g.lineTo(px + cs, py);
    g.stroke();
  } else if (v === TILE_CRUMBLE) {
    g.fillStyle = '#8a7a6a';
    g.fillRect(px, py, cs, cs);
    g.strokeStyle = 'rgba(40,30,20,0.7)';
    g.lineWidth = Math.max(1, cs * 0.06);
    g.beginPath();
    g.moveTo(px + cs * 0.2, py + cs * 0.2);
    g.lineTo(px + cs * 0.5, py + cs * 0.55);
    g.lineTo(px + cs * 0.8, py + cs * 0.4);
    g.moveTo(px + cs * 0.5, py + cs * 0.55);
    g.lineTo(px + cs * 0.6, py + cs * 0.85);
    g.stroke();
  } else if (v === TILE_MIRE) {
    // v4.0：積水——深青灰底 + 水面反光線條
    g.fillStyle = '#3a5a6a';
    g.fillRect(px, py, cs, cs);
    g.strokeStyle = 'rgba(160,210,230,0.45)';
    g.lineWidth = Math.max(1, cs * 0.05);
    g.beginPath();
    g.moveTo(px + cs * 0.15, py + cs * 0.35); g.lineTo(px + cs * 0.85, py + cs * 0.35);
    g.moveTo(px + cs * 0.25, py + cs * 0.65); g.lineTo(px + cs * 0.75, py + cs * 0.65);
    g.stroke();
  } else if (v === TILE_BOOST) {
    // v5.0：加速地板——琥珀底 + 雙 chevron（<<）靜態提示
    g.fillStyle = '#8a5a20';
    g.fillRect(px, py, cs, cs);
    g.strokeStyle = 'rgba(255,220,140,0.6)';
    g.lineWidth = Math.max(1, cs * 0.07);
    g.beginPath();
    g.moveTo(px + cs * 0.35, py + cs * 0.25); g.lineTo(px + cs * 0.15, py + cs * 0.5); g.lineTo(px + cs * 0.35, py + cs * 0.75);
    g.moveTo(px + cs * 0.75, py + cs * 0.25); g.lineTo(px + cs * 0.55, py + cs * 0.5); g.lineTo(px + cs * 0.75, py + cs * 0.75);
    g.stroke();
  } else {
    g.fillStyle = '#15151f';
    g.fillRect(px, py, cs, cs);
  }
}

// 繪製編輯器網格
function renderEditor() {
  const cs = editor.cellSize;
  editorCtx.fillStyle = '#0a0a10';
  editorCtx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);

  const lv = editor.layerVisible || { terrain: true, entities: true, marks: true };
  if (lv.terrain) {
  for (let y = 0; y < editor.rows; y++) {
    for (let x = 0; x < editor.cols; x++) {
      const cell = editor.map[y][x];
      const px = x * cs, py = y * cs;
      drawTileCell(editorCtx, cell, px, py, cs);
      // 網格線
      editorCtx.strokeStyle = 'rgba(255,255,255,0.05)';
      editorCtx.lineWidth = 1;
      editorCtx.strokeRect(px + 0.5, py + 0.5, cs - 1, cs - 1);
    }
  }
  }

  // 起點標記（依 marks 圖層顯示）
  if (lv.marks) {
  const sx = editor.start.x * cs, sy = editor.start.y * cs;
  editorCtx.fillStyle = 'rgba(80,255,80,0.4)';
  editorCtx.fillRect(sx, sy, cs, cs);
  editorCtx.strokeStyle = '#4f4';
  editorCtx.lineWidth = 2;
  editorCtx.strokeRect(sx + 1, sy + 1, cs - 2, cs - 2);
  if (cs >= 18) {
    editorCtx.fillStyle = '#4f4';
    editorCtx.font = `bold ${Math.floor(cs * 0.5)}px monospace`;
    editorCtx.textAlign = 'center';
    editorCtx.textBaseline = 'middle';
    editorCtx.fillText('S', sx + cs / 2, sy + cs / 2);
  }

  // 終點標記
  const ex = editor.end.x * cs, ey = editor.end.y * cs;
  const pulse = 0.5 + Math.sin(frameNow * 0.005) * 0.5;
  editorCtx.fillStyle = `rgba(255,${180 + pulse * 75},0,${0.3 + pulse * 0.2})`;
  editorCtx.fillRect(ex, ey, cs, cs);
  editorCtx.strokeStyle = `rgb(255,${180 + pulse * 75},0)`;
  editorCtx.lineWidth = 2;
  editorCtx.strokeRect(ex + 1, ey + 1, cs - 2, cs - 2);
  if (cs >= 18) {
    editorCtx.fillStyle = '#fc0';
    editorCtx.font = `bold ${Math.floor(cs * 0.5)}px monospace`;
    editorCtx.textAlign = 'center';
    editorCtx.textBaseline = 'middle';
    editorCtx.fillText('E', ex + cs / 2, ey + cs / 2);
  }
  }

  // --- 繪製實體（依 entities 圖層顯示） ---
  if (lv.entities) for (const en of editor.entities) {
    const px = en.x * cs, py = en.y * cs;
    const cx = px + cs / 2, cy = py + cs / 2;
    if (en.type === 'enemy') {
      const ec = { chaser:'#f44', shooter:'#f88', tank:'#a84', swarm:'#ee4', splitter:'#4e4', boss:'#f0f', bomber:'#fa4', sentinel:'#4af', lurker:'#8fb0b8', echo:'#be78ff', miner:'#a0783c' };
      editorCtx.fillStyle = ec[en.enemyType] || '#8c4';
      editorCtx.beginPath();
      editorCtx.arc(cx, cy, cs * 0.32, 0, Math.PI * 2);
      editorCtx.fill();
    } else if (en.type === 'item') {
      const colors = { health:'#f55', speed:'#5af', shield:'#cdf', star:'#fd8', crystal:'#5cf', xpgem:'#fd6', maxup:'#f6a', reveal:'#8f8', random:'#fa0', scroll:'#dcf', charm:'#7fa' };
      editorCtx.fillStyle = colors[en.itemType] || '#fa0';
      editorCtx.fillRect(px + cs*0.25, py + cs*0.25, cs*0.5, cs*0.5);
    } else if (en.type === 'key') {
      editorCtx.fillStyle = '#fd4';
      editorCtx.beginPath();
      editorCtx.arc(cx, cy, cs * 0.25, 0, Math.PI * 2);
      editorCtx.fill();
    } else if (en.type === 'gem') {
      editorCtx.fillStyle = '#4ff';
      editorCtx.save();
      editorCtx.translate(cx, cy);
      editorCtx.rotate(Math.PI / 4);
      editorCtx.fillRect(-cs*0.22, -cs*0.22, cs*0.44, cs*0.44);
      editorCtx.restore();
    } else if (en.type === 'tele') {
      editorCtx.fillStyle = '#b6f';
      editorCtx.beginPath();
      editorCtx.arc(cx, cy, cs * 0.3, 0, Math.PI * 2);
      editorCtx.fill();
      editorCtx.strokeStyle = '#eaf';
      editorCtx.lineWidth = 1.5;
      editorCtx.stroke();
    }
    // 選中高亮
    if (editor.selectedEntity === en) {
      editorCtx.strokeStyle = '#fff';
      editorCtx.lineWidth = 2;
      editorCtx.strokeRect(px + 1, py + 1, cs - 2, cs - 2);
    }
  }

  // --- 選擇區域框 ---
  if (editor.selection) {
    const s = editor.selection;
    editorCtx.strokeStyle = '#4af';
    editorCtx.lineWidth = 2;
    editorCtx.setLineDash([4, 3]);
    editorCtx.strokeRect(s.x0 * cs + 1, s.y0 * cs + 1, (s.x1 - s.x0 + 1) * cs - 2, (s.y1 - s.y0 + 1) * cs - 2);
    editorCtx.setLineDash([]);
  }
  // 貼上預覽
  if (editor.clipboard && editor.pasteAnchor) {
    const a = editor.pasteAnchor;
    editorCtx.globalAlpha = 0.5;
    for (let j = 0; j < editor.clipboard.h; j++) {
      for (let i = 0; i < editor.clipboard.w; i++) {
        const mx = a.x + i, my = a.y + j;
        if (mx <= 0 || my <= 0 || mx >= editor.cols - 1 || my >= editor.rows - 1) continue;
        const v = editor.clipboard.map[j][i];
        if (v === 0) continue;
        editorCtx.fillStyle = v === 1 ? '#3a5a8a' : '#a75';
        editorCtx.fillRect(mx * cs, my * cs, cs, cs);
      }
    }
    editorCtx.globalAlpha = 1;
  }

  // UB1：矩形/直線拖曳預覽
  if (editor.dragShape) {
    const s = editor.dragShape;
    editorCtx.globalAlpha = 0.6;
    editorCtx.strokeStyle = '#0ff';
    editorCtx.lineWidth = 2;
    editorCtx.setLineDash([5, 3]);
    if (s.type === 'rect') {
      const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1);
      const y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
      editorCtx.strokeRect(x0 * cs + 1, y0 * cs + 1, (x1 - x0 + 1) * cs - 2, (y1 - y0 + 1) * cs - 2);
    } else {
      editorCtx.beginPath();
      editorCtx.moveTo((s.x0 + 0.5) * cs, (s.y0 + 0.5) * cs);
      editorCtx.lineTo((s.x1 + 0.5) * cs, (s.y1 + 0.5) * cs);
      editorCtx.stroke();
    }
    editorCtx.setLineDash([]);
    editorCtx.globalAlpha = 1;
  }
}

// 編輯器動畫循環（用於終點脈動動畫）
let editorAnimId = null;
function editorLoop() {
  renderEditor();
  editorAnimId = requestAnimationFrame(editorLoop);
}

// 取得滑鼠/觸控對應的格子
function getCellFromEvent(e) {
  const rect = editorCanvas.getBoundingClientRect();
  const clientX = e.touches ? e.touches[0].clientX : e.clientX;
  const clientY = e.touches ? e.touches[0].clientY : e.clientY;
  const x = Math.floor((clientX - rect.left) / editor.cellSize);
  const y = Math.floor((clientY - rect.top) / editor.cellSize);
  if (x < 0 || y < 0 || x >= editor.cols || y >= editor.rows) return null;
  return { x, y };
}

// 泛洪填充：把相連的同值區域換成目標值
function floodFill(cell, targetVal) {
  const startVal = editor.map[cell.y][cell.x];
  // B13：只處理 0(空地) ↔ 1(牆)；點到尖刺(4)/鎖門(5)等特殊格不回填
  if (startVal !== 0 && startVal !== 1) return;
  if (startVal === targetVal) return;
  const visited = new Uint8Array(editor.cols * editor.rows);
  const stack = [[cell.x, cell.y]];
  visited[cell.y * editor.cols + cell.x] = 1;
  const dirs = [[0,-1],[0,1],[-1,0],[1,0]];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    // 不覆蓋起點/終點
    if (!(cx === editor.start.x && cy === editor.start.y) && !(cx === editor.end.x && cy === editor.end.y)) {
      editor.map[cy][cx] = targetVal;
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx <= 0 || ny <= 0 || nx >= editor.cols - 1 || ny >= editor.rows - 1) continue;
      const idx = ny * editor.cols + nx;
      if (visited[idx] || editor.map[ny][nx] !== startVal) continue;
      visited[idx] = 1;
      stack.push([nx, ny]);
    }
  }
}

// 在格子上執行當前工具
function applyTool(cell, erase) {
  if (!cell) return;
  const { x, y } = cell;
  // 不能在邊界上操作
  if (x === 0 || y === 0 || x === editor.cols - 1 || y === editor.rows - 1) return;

  // 填充工具
  if (editor.tool === 'fill') {
    // 點空地 -> 填成牆；點牆 -> 填成空地
    const cur = editor.map[y][x];
    floodFill(cell, cur === 1 ? 0 : 1);
    return;
  }
  // 選擇工具由滑鼠事件處理，此處不做
  if (editor.tool === 'select') return;

  // 起點/終點工具：單格放置（歷史已在 mousedown/touchstart 時推入）
  if (editor.tool === 'start') {
    editor.map[y][x] = 0;
    editor.start = { x, y };
    return;
  }
  if (editor.tool === 'end') {
    editor.map[y][x] = 0;
    editor.end = { x, y };
    return;
  }
  if (editor.tool === 'spike') {
    editor.map[y][x] = TILE_SPIKE;
    return;
  }
  if (editor.tool === 'door') {
    editor.map[y][x] = TILE_DOOR;
    return;
  }
  if (editor.tool === 'bars') {
    editor.map[y][x] = TILE_BARS;
    return;
  }
  // v2.5：冰面 / 崩落地板筆刷
  if (editor.tool === 'ice') {
    editor.map[y][x] = TILE_ICE;
    return;
  }
  if (editor.tool === 'crumble') {
    editor.map[y][x] = TILE_CRUMBLE;
    return;
  }
  // v4.0：積水筆刷
  if (editor.tool === 'mire') {
    editor.map[y][x] = TILE_MIRE;
    return;
  }
  // v5.0：加速地板筆刷
  if (editor.tool === 'boost') {
    editor.map[y][x] = TILE_BOOST;
    return;
  }

  // 牆/擦除：依筆刷大小/形狀以當前格為中心
  const half = Math.floor(editor.brushSize / 2);
  const radius = editor.brushSize / 2;
  for (let dy = -half; dy <= half; dy++) {
    for (let dx = -half; dx <= half; dx++) {
      // 圓形筆刷：在圓內才畫
      if (editor.brushShape === 'circle' && (dx*dx + dy*dy) > radius*radius + 0.3) continue;
      const cx = x + dx, cy = y + dy;
      if (cx <= 0 || cy <= 0 || cx >= editor.cols - 1 || cy >= editor.rows - 1) continue;
      const isStart = (cx === editor.start.x && cy === editor.start.y);
      const isEnd = (cx === editor.end.x && cy === editor.end.y);
      if (isStart || isEnd) continue;
      if (editor.tool === 'wall' && !erase) editor.map[cy][cx] = 1;
      else editor.map[cy][cx] = 0;
    }
  }
}

// --- 實體模式：放置 / 選取 / 刪除 ---
function entityAt(cell) {
  return editor.entities.find(e => e.x === cell.x && e.y === cell.y) || null;
}
function placeEntity(cell, erase) {
  if (cell.x === 0 || cell.y === 0 || cell.x === editor.cols - 1 || cell.y === editor.rows - 1) return;
  // 右鍵擦除：移除該格實體
  if (erase) {
    const idx = editor.entities.findIndex(e => e.x === cell.x && e.y === cell.y);
    if (idx >= 0) { editor.entities.splice(idx, 1); editor.selectedEntity = null; updatePropsPanel(); }
    return;
  }
  const existing = entityAt(cell);
  if (existing) {
    // 點已有實體：選取它
    editor.selectedEntity = existing;
    updatePropsPanel();
    return;
  }
  // 不放疊在牆上
  if (editor.map[cell.y][cell.x] === 1) return;
  const en = { type: editor.etool, x: cell.x, y: cell.y };
  if (editor.etool === 'enemy') en.enemyType = 'patrol';
  if (editor.etool === 'item') en.itemType = 'random';
  editor.entities.push(en);
  editor.selectedEntity = en;
  updatePropsPanel();
}

// 實體屬性面板
function updatePropsPanel() {
  const panel = document.getElementById('editor-props');
  const en = editor.selectedEntity;
  if (!en) { panel.classList.remove('on'); panel.innerHTML = ''; return; }
  panel.classList.add('on');
  let html = `<div>選中實體：${en.type} (${en.x},${en.y})</div>`;
  if (en.type === 'enemy') {
    const opt = (val, label) => `<option value="${val}" ${en.enemyType===val?'selected':''}>${label}</option>`;
    html += `<div>類型 <select id="prop-enemy">
      ${opt('patrol','巡邏者')}
      ${opt('chaser','追獵者')}
      ${opt('shooter','射擊者')}
      ${opt('tank','坦克')}
      ${opt('swarm','蜂群')}
      ${opt('splitter','分裂體')}
      ${opt('boss','首領')}
      ${opt('bomber','轟炸者')}
      ${opt('sentinel','哨兵')}
      ${opt('lurker','潛伏者')}
      ${opt('healer','治療術士')}
      ${opt('echo','迴聲巫妖')}/* v3.0 */
      ${opt('miner','地雷蟲')}/* v3.0 */
      ${opt('lancer','盾槍兵')}/* v4.0：金色盾槍兵 */
      ${opt('wraith','相位幽靈')}/* v5.0：相位幽靈 */</select></div>`;
  } else if (en.type === 'item') {
    const opt = (val, label) => `<option value="${val}" ${en.itemType===val?'selected':''}>${label}</option>`;
    html += `<div>類型 <select id="prop-item">
      ${opt('random','隨機')}
      ${opt('health','回復')}
      ${opt('speed','加速')}
      ${opt('shield','護盾')}
      ${opt('star','無敵')}
      ${opt('crystal','能量彈')}
      ${opt('xpgem','經驗寶石')}
      ${opt('maxup','上限強化')}
      ${opt('reveal','地圖卷軸')}
      ${opt('scroll','閃電卷軸')}
      ${opt('charm','護符')}
      ${opt('frost_grenade','冰霜手雷')}/* v3.0 */
      ${opt('recall_scroll','回溯捲軸')}/* v3.0 */</select></div>`;
  }
  if (en.type === 'tele') {
    const idx = editor.entities.indexOf(en);
    html += `<div style="color:#c9f;">傳送點 #${idx+1}（與下一個成對）</div>`;
  }
  panel.innerHTML = html;
  const es = document.getElementById('prop-enemy');
  if (es) es.onchange = () => { en.enemyType = es.value; };
  const it = document.getElementById('prop-item');
  if (it) it.onchange = () => { en.itemType = it.value; };
}

// --- 選擇區域複製/剪下/貼上 ---
function selectionBounds() {
  if (!editor.selection) return null;
  const s = editor.selection;
  const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1);
  const y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
  return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
function editorCopy(cut) {
  const b = selectionBounds();
  if (!b) return;
  const mapCopy = [];
  for (let y = b.y0; y <= b.y1; y++) mapCopy.push(editor.map[y].slice(b.x0, b.x1 + 1));
  const entCopy = editor.entities.filter(e => e.x >= b.x0 && e.x <= b.x1 && e.y >= b.y0 && e.y <= b.y1)
    .map(e => ({ ...e, x: e.x - b.x0, y: e.y - b.y0 }));
  editor.clipboard = { map: mapCopy, w: b.w, h: b.h, entities: entCopy };
  if (cut) {
    pushHistory();
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) editor.map[y][x] = 0;
    editor.entities = editor.entities.filter(e => !(e.x >= b.x0 && e.x <= b.x1 && e.y >= b.y0 && e.y <= b.y1));
  }
  editor.pasteAnchor = { x: b.x0, y: b.y0 };
}
function editorPaste(cell) {
  if (!editor.clipboard) return;
  // B5：以貼上錨點（滑鼠即時所在格）為左上角基準貼上
  const base = editor.pasteAnchor || cell;
  if (!base) return;
  const clip = editor.clipboard;
  // B-02：與 commitShape 一致的 blocked 判斷（含起點/終點格）
  const blocked = (x, y) =>
    (x <= 0 || y <= 0 || x >= editor.cols - 1 || y >= editor.rows - 1) ||
    (x === editor.start.x && y === editor.start.y) ||
    (x === editor.end.x && y === editor.end.y);
  // 先掃描計畫：UB-J 全空不推歷史；B-11 防呆畸形剪貼簿；B-07 實體重疊擋下
  const tilePlan = [];
  if (Array.isArray(clip.map)) {
    for (let j = 0; j < clip.h; j++) {
      if (!Array.isArray(clip.map[j])) continue; // B-11：非陣列列跳過
      for (let i = 0; i < clip.w; i++) {
        const mx = base.x + i, my = base.y + j;
        if (blocked(mx, my)) continue;
        const v = clip.map[j][i];
        if (v === undefined || v === null || typeof v !== 'number') continue; // B-11：undefined 值跳過
        tilePlan.push([mx, my, v]);
      }
    }
  }
  const entPlan = [];
  if (Array.isArray(clip.entities)) {
    for (const e of clip.entities) {
      if (!e || e.x == null || e.y == null) continue;
      const nx = Math.floor(e.x) + base.x, ny = Math.floor(e.y) + base.y;
      if (blocked(nx, ny)) continue;
      // B-07：目標格已有實體（或本次貼上已排入同格）則不貼
      if (editor.entities.some(o => o.x === nx && o.y === ny)) continue;
      if (entPlan.some(o => o.x === nx && o.y === ny)) continue;
      entPlan.push({ ...e, x: nx, y: ny });
    }
  }
  if (tilePlan.length === 0 && entPlan.length === 0) { editor.pasteAnchor = null; return; } // UB-J：全空不推歷史
  pushHistory();
  for (const [mx, my, v] of tilePlan) editor.map[my][mx] = v;
  for (const e of entPlan) editor.entities.push(e);
  editor.pasteAnchor = null;
  updateEditorStats();
}
function editorDeleteSelection() {
  const b = selectionBounds();
  if (!b) return;
  pushHistory();
  for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) editor.map[y][x] = 0;
  editor.entities = editor.entities.filter(e => !(e.x >= b.x0 && e.x <= b.x1 && e.y >= b.y0 && e.y <= b.y1));
  editor.selection = null;
}

// UB1：提交矩形/直線拖曳結果（牆或依橡皮擦值），整次拖曳只呼叫一次
function commitShape() {
  const s = editor.dragShape;
  if (!s) return;
  const val = editor.eraseMode ? 0 : 1;
  const blocked = (x, y) =>
    (x <= 0 || y <= 0 || x >= editor.cols - 1 || y >= editor.rows - 1) ||
    (x === editor.start.x && y === editor.start.y) ||
    (x === editor.end.x && y === editor.end.y);
  if (s.type === 'rect') {
    const x0 = Math.min(s.x0, s.x1), x1 = Math.max(s.x0, s.x1);
    const y0 = Math.min(s.y0, s.y1), y1 = Math.max(s.y0, s.y1);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        if (!blocked(x, y)) editor.map[y][x] = val;
  } else {
    // Bresenham 直線
    let x0 = s.x0, y0 = s.y0, x1 = s.x1, y1 = s.y1;
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      if (!blocked(x0, y0)) editor.map[y0][x0] = val;
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  updateEditorStats();
}

// 滑鼠事件
editorCanvas.addEventListener('mousedown', (e) => {
  e.preventDefault();
  const cell = getCellFromEvent(e);
  if (!cell) return;
  editor.eraseMode = (e.button === 2);

  // 貼上確認
  if (editor.clipboard && editor.pasteAnchor && editor.tool === 'select') {
    editorPaste(cell);
    return;
  }

  if (editor.mode === 'entity') {
    // B10：只有實際變更（放置/刪除成功）才推入歷史，純選取不佔用堆疊
    const existing = entityAt(cell);
    const willChange = editor.eraseMode
      ? !!existing
      : (!existing && editor.map[cell.y][cell.x] !== 1);
    if (willChange) pushHistory();
    // B-03：純選中既有實體準備拖動 → 先記拖動前快照（mouseup 確認位移才壓入堆疊）
    if (existing && !editor.eraseMode) {
      editor._dragStartSnapshot = editorSnapshot();
      editor._dragFrom = { x: existing.x, y: existing.y };
    } else {
      editor._dragStartSnapshot = null;
      editor._dragFrom = null;
    }
    placeEntity(cell, editor.eraseMode);
    editor.drawing = true; // 允許拖動選取中的實體
    return;
  }

  // 地圖模式
  // 選擇工具：開始拖曳框選
  if (editor.tool === 'select') {
    editor.selecting = true;
    editor.selStart = cell;
    editor.selection = { x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y };
    return;
  }

  // UB1：矩形/直線工具 — 開始拖曳，整次拖曳只推一次歷史
  if (editor.tool === 'rect' || editor.tool === 'line') {
    pushHistory();
    editor.drawing = true;
    editor.dragShape = { type: editor.tool, x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y };
    return;
  }

  pushHistory();
  editor.drawing = true;
  applyTool(cell, editor.eraseMode);
});
editorCanvas.addEventListener('mousemove', (e) => {
  const cell = getCellFromEvent(e);
  // B5：貼上模式預覽即時跟隨滑鼠所在格
  if (editor.clipboard && editor.pasteAnchor && editor.tool === 'select' && cell) {
    editor.pasteAnchor = { x: cell.x, y: cell.y };
    return;
  }
  if (editor.mode === 'entity') {
    // B8：拖動選取的實體 — 夾緊地圖邊界，禁止放到牆格/起點/終點/與他實體重疊
    if (editor.selectedEntity && editor.drawing && cell) {
      const cur = editor.selectedEntity;
      const nx = Math.max(1, Math.min(editor.cols - 2, cell.x));
      const ny = Math.max(1, Math.min(editor.rows - 2, cell.y));
      if (nx === editor.start.x && ny === editor.start.y) return;
      if (nx === editor.end.x && ny === editor.end.y) return;
      if (editor.map[ny][nx] === 1) return;
      const conflict = editor.entities.find(o => o !== cur && o.x === nx && o.y === ny);
      if (conflict) return;
      cur.x = nx; cur.y = ny;
    }
    return;
  }
  if (editor.selecting && editor.tool === 'select' && cell) {
    editor.selection.x1 = cell.x;
    editor.selection.y1 = cell.y;
    return;
  }
  // UB1：矩形/直線拖曳中，即時更新端點（預覽畫在 renderEditor）
  if (editor.dragShape && cell) {
    editor.dragShape.x1 = cell.x;
    editor.dragShape.y1 = cell.y;
    return;
  }
  if (!editor.drawing) return;
  e.preventDefault();
  applyTool(cell, editor.eraseMode);
});
window.addEventListener('mouseup', (e) => {
  // B-03：拖實體結束 — 若位置真的變了，把拖動前快照壓入 undoStack（否則清空不佔堆疊）
  if (editor._dragStartSnapshot) {
    const snap = editor._dragStartSnapshot;
    const from = editor._dragFrom;
    const sel = editor.selectedEntity;
    editor._dragStartSnapshot = null;
    editor._dragFrom = null;
    if (sel && from && (sel.x !== from.x || sel.y !== from.y)) {
      editor.undoStack.push(snap);
      if (editor.undoStack.length > 100) editor.undoStack.shift();
      editor.redoStack = [];
      updateHistoryButtons();
    }
  }
  // UB1：矩形/直線拖曳結束，提交一次
  if (editor.dragShape) { commitShape(); editor.dragShape = null; }
  editor.drawing = false;
  editor.selecting = false;
  // UB3：拖曳繪製結束後更新地圖統計
  updateEditorStats();
});
editorCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

// 觸控事件
editorCanvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const cell = getCellFromEvent(e);
  if (!cell) return;
  if (editor.mode === 'entity') {
    // B10：觸控放置實體亦僅在實際變更時推入歷史
    const existing = entityAt(cell);
    if (!existing && editor.map[cell.y][cell.x] !== 1) pushHistory();
    placeEntity(cell, false);
    return;
  }
  if (editor.tool === 'select') {
    editor.selecting = true;
    editor.selStart = cell;
    editor.selection = { x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y };
    return;
  }
  // UB1：觸控矩形/直線拖曳
  if (editor.tool === 'rect' || editor.tool === 'line') {
    pushHistory();
    editor.drawing = true;
    editor.dragShape = { type: editor.tool, x0: cell.x, y0: cell.y, x1: cell.x, y1: cell.y };
    e.preventDefault();
    return;
  }
  pushHistory();
  editor.drawing = true;
  applyTool(cell, false);
}, { passive: false });
editorCanvas.addEventListener('touchmove', (e) => {
  if (editor.selecting && editor.tool === 'select') {
    const cell = getCellFromEvent(e);
    if (cell) { editor.selection.x1 = cell.x; editor.selection.y1 = cell.y; }
    e.preventDefault();
    return;
  }
  // UB1：觸控矩形/直線拖曳更新端點
  if (editor.dragShape) {
    const cell = getCellFromEvent(e);
    if (cell) { editor.dragShape.x1 = cell.x; editor.dragShape.y1 = cell.y; }
    e.preventDefault();
    return;
  }
  if (!editor.drawing) return;
  e.preventDefault();
  applyTool(getCellFromEvent(e), false);
}, { passive: false });
editorCanvas.addEventListener('touchend', () => {
  if (editor.dragShape) { commitShape(); editor.dragShape = null; }
  editor.drawing = false; editor.selecting = false;
});

// 工具按鈕（地圖工具）
toolBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    toolBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    editor.tool = btn.dataset.tool;
    editor.pasteAnchor = null;
  });
});

// 實體工具按鈕
document.querySelectorAll('#entity-tools .tool-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#entity-tools .tool-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    editor.etool = btn.dataset.etool;
  });
});

// 模式切換
document.querySelectorAll('#editor-mode-toggle button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#editor-mode-toggle button').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    editor.mode = btn.dataset.mode;
    document.getElementById('tile-tools').style.display = editor.mode === 'tile' ? 'flex' : 'none';
    document.getElementById('entity-tools').style.display = editor.mode === 'entity' ? 'flex' : 'none';
  });
});

// 筆刷形狀切換
document.querySelectorAll('.brush-shape-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.brush-shape-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    editor.brushShape = btn.dataset.shape;
  });
});

// 地圖大小變更
mapSizeSelect.addEventListener('change', () => {
  const val = mapSizeSelect.value;
  let cols, rows;
  if (val === '24') { cols = 24; rows = 21; }
  else { cols = parseInt(val); rows = parseInt(val); }
  pushHistory();
  initEditorMap(cols, rows);
  calcCellSize();
});

// 隨機迷宮生成（遞迴回溯法）
function generateRandomMaze() {
  // 確保為奇數尺寸以適應迷宮算法
  let cols = editor.cols, rows = editor.rows;
  if (cols % 2 === 0) cols++;
  if (rows % 2 === 0) rows++;
  pushHistory();
  editor.cols = cols;
  editor.rows = rows;
  // 全部設為牆
  editor.map = [];
  for (let y = 0; y < rows; y++) {
    const row = [];
    for (let x = 0; x < cols; x++) row.push(1);
    editor.map.push(row);
  }
  // 由左上角 (1,1) 開始 carving
  const stack = [[1, 1]];
  editor.map[1][1] = 0;
  const dirs = [[0, -2], [0, 2], [-2, 0], [2, 0]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const neighbors = [];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && editor.map[ny][nx] === 1) {
        neighbors.push([nx, ny, dx, dy]);
      }
    }
    if (neighbors.length) {
      const [nx, ny, dx, dy] = neighbors[Math.floor(Math.random() * neighbors.length)];
      editor.map[cy + dy / 2][cx + dx / 2] = 0; // 打通中間牆
      editor.map[ny][nx] = 0;
      stack.push([nx, ny]);
    } else {
      stack.pop();
    }
  }
  // 起點左上角、終點右下角
  editor.start = { x: 1, y: 1 };
  editor.end = { x: cols - 2, y: rows - 2 };
  editor.map[editor.start.y][editor.start.x] = 0;
  editor.map[editor.end.y][editor.end.x] = 0;
  // 同步尺寸下拉選單（若新尺寸為正方形且對應選項則選取，否則保留現值）
  if (cols === rows) {
    const opt = Array.from(mapSizeSelect.options).find(o => parseInt(o.value, 10) === cols);
    if (opt) mapSizeSelect.value = String(cols);
  }
  calcCellSize();
}

// 撤銷/重做按鈕
document.getElementById('editor-undo').addEventListener('click', () => undo());
document.getElementById('editor-redo').addEventListener('click', () => redo());
document.getElementById('editor-random').addEventListener('click', () => generateRandomMaze());

// 筆刷大小選擇
const brushBtns = document.querySelectorAll('.brush-btn');
const brushSlider = document.getElementById('brush-size-slider');
function setBrushSize(n) {
  editor.brushSize = n;
  brushBtns.forEach(b => b.classList.toggle('active', parseInt(b.dataset.brush, 10) === n));
  if (brushSlider) brushSlider.value = String(n);
}
brushBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    setBrushSize(parseInt(btn.dataset.brush, 10));
  });
});
// v2.5：筆刷大小滑桿 1-5（與按鈕雙向同步）
if (brushSlider) {
  brushSlider.addEventListener('input', () => setBrushSize(parseInt(brushSlider.value, 10)));
}

// 編輯器快捷鍵：Ctrl+Z/Y 撤銷重做，Ctrl+C/X/V 複製剪下貼上，Delete 刪除
document.addEventListener('keydown', (e) => {
  if (editorScreen.style.display === 'none') return;
  // B1：焦點在文字輸入框時不攔截快捷鍵，讓原生編輯（含 JSON 匯入彈窗）正常運作
  const tag = e.target && e.target.tagName;
  if (tag === 'TEXTAREA' || tag === 'INPUT') return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') {
    e.preventDefault(); undo();
  } else if ((e.ctrlKey || e.metaKey) && k === 'y') {
    e.preventDefault(); redo();
  } else if ((e.ctrlKey || e.metaKey) && k === 'c') {
    e.preventDefault(); editorCopy(false);
  } else if ((e.ctrlKey || e.metaKey) && k === 'x') {
    e.preventDefault(); editorCopy(true);
  } else if ((e.ctrlKey || e.metaKey) && k === 'v') {
    e.preventDefault();
    if (editor.clipboard) {
      editor.tool = 'select';
      editor.pasteAnchor = { x: Math.floor(editor.cols/2), y: Math.floor(editor.rows/2) };
      showToastMsg('移動滑鼠到貼上位置，左鍵確認');
    }
  } else if (k === 'delete' || k === 'backspace') {
    e.preventDefault(); editorDeleteSelection();
  }
});

// 編輯器提示訊息（輕量）
function showToastMsg(msg) {
  const hint = document.querySelector('.editor-hint');
  if (hint) {
    const old = hint.dataset.orig || hint.textContent;
    hint.dataset.orig = old;
    hint.textContent = msg;
    clearTimeout(showToastMsg._t);
    showToastMsg._t = setTimeout(() => { hint.textContent = old; }, 1800);
  }
}

// 清空地圖（只留邊界）
editorClear.addEventListener('click', () => {
  pushHistory();
  initEditorMap(editor.cols, editor.rows);
});

// 載入預設地圖
editorDefault.addEventListener('click', () => {
  // B2：僅當前地圖有效（非空）時才快照，避免首次進入時把空地圖壓入歷史造成 undo 凍結
  const curValid = Array.isArray(editor.map) && editor.map.length > 0 && Array.isArray(editor.map[0]) && editor.map[0].length > 0;
  if (curValid) pushHistory();
  editor.map = DEFAULT_MAP.map(row => [...row]);
  editor.cols = editor.map[0].length;
  editor.rows = editor.map.length;
  editor.start = { x: Math.floor(DEFAULT_START.x), y: Math.floor(DEFAULT_START.y) };
  editor.end = { x: Math.floor(DEFAULT_END.x), y: Math.floor(DEFAULT_END.y) };
  editor.entities = [];
  editor.selectedEntity = null;
  editor.selection = null;
  mapSizeSelect.value = '24';
  calcCellSize();
});
