// ============================================================
//  存檔槽系統（3 槽，獨立於既有自訂地圖）
// ============================================================
const SAVE_SLOT_KEY = 'raycast_save_slots_v1';
function loadSaveSlots() {
  try { return JSON.parse(localStorage.getItem(SAVE_SLOT_KEY)) || {}; }
  catch (e) { return {}; }
}
function writeSaveSlots(obj) {
  try {
    obj.__version = 2; // 存檔槽結構版本；無 __version 的舊檔視為 v1 直接相容
    localStorage.setItem(SAVE_SLOT_KEY, JSON.stringify(obj));
  } catch (e) {
    showToast('儲存失敗：瀏覽器儲存空間已滿');
  }
}
function editorMapData(name) {
  return {
    cols: editor.cols, rows: editor.rows,
    map: editor.map, start: editor.start, end: editor.end,
    entities: editor.entities, savedAt: Date.now(),
    name: name || null,
  };
}
function saveToSlot(n) {
  const slots = loadSaveSlots();
  const prev = slots['slot' + n];
  slots['slot' + n] = editorMapData(prev && prev.name);
  // B-13：不強行覆寫使用者已設過的 mapName；僅在從未命名且無舊名時才給預設
  if (prev && prev.name) editor.mapName = prev.name;
  else if (editor.mapName == null) editor.mapName = '自訂迷宮';
  writeSaveSlots(slots);
  // 跨區成就 editor_5maps：累計儲存地圖（unlockAchievement 對未定義 id 有防護）
  stats.editorMapsSaved = (stats.editorMapsSaved || 0) + 1;
  saveStats();
  if (stats.editorMapsSaved >= 5) unlockAchievement('editor_5maps');
  if (stats.editorMapsSaved >= 10) unlockAchievement('editor_10'); // v2.5：累計 10 張
  showToastMsg('已存入存檔槽 ' + n);
}
function loadFromSlot(n) {
  const slots = loadSaveSlots();
  const data = slots['slot' + n];
  if (!data) { showToastMsg('存檔槽 ' + n + ' 為空'); return; }
  // B9：驗證地圖資料，不合法則拒絕載入並提示
  const chk = sanitizeMapData(data && data.map);
  if (!chk || !data.start || typeof data.start.x !== 'number' || !data.end || typeof data.end.x !== 'number') {
    showToastMsg('存檔槽 ' + n + ' 資料損毀，已略過'); return;
  }
  pushHistory();
  editor.map = data.map.map(row => [...row]);
  editor.cols = chk.cols; editor.rows = chk.rows;
  editor.start = { ...data.start }; editor.end = { ...data.end };
  editor.entities = (data.entities || []).map(e => ({ ...e }));
  editor.selectedEntity = null; editor.selection = null;
  editor.mapName = data.name || null; // v2.5：載入時同步地圖名供 JSON 下載
  calcCellSize();
  syncMapSizeSelect();
  updateEditorStats();
  showToastMsg('已載入存檔槽 ' + n);
}
function clearSlot(n) {
  const slots = loadSaveSlots();
  delete slots['slot' + n];
  writeSaveSlots(slots);
  showToastMsg('已清除存檔槽 ' + n);
}
function renameSlot(n) {
  const slots = loadSaveSlots();
  const d = slots['slot' + n];
  if (!d) { showToastMsg('存檔槽 ' + n + ' 為空'); return; }
  const cur = (d && d.name) || ('存檔槽 ' + n);
  const name = prompt('輸入存檔槽 ' + n + ' 的名稱：', cur);
  if (name === null) return;
  d.name = name.trim() || null;
  editor.mapName = d.name; // v2.5：重新命名後同步地圖名供 JSON 下載
  writeSaveSlots(slots);
  showToastMsg('已重新命名存檔槽 ' + n);
  promptSaveSlot();
}
function copySlot(n) {
  const slots = loadSaveSlots();
  const d = slots['slot' + n];
  if (!d) { showToastMsg('存檔槽 ' + n + ' 為空'); return; }
  const t = prompt('要把存檔槽 ' + n + ' 複製到哪個槽？（輸入槽號 1-3）', String(n === 1 ? 2 : 1));
  if (t === null) return;
  const tn = parseInt(t, 10);
  if (!Number.isInteger(tn) || tn < 1 || tn > 3) { showToastMsg('槽號必須是 1-3'); return; }
  if (tn === n) { showToastMsg('不能複製到自己'); return; }
  slots['slot' + tn] = JSON.parse(JSON.stringify(d));
  slots['slot' + tn].savedAt = Date.now();
  writeSaveSlots(slots);
  showToastMsg('已把存檔槽 ' + n + ' 複製到存檔槽 ' + tn);
  promptSaveSlot();
}
// 編輯器通用彈窗控制
const editorModal = document.getElementById('editor-modal');
const emTitle = document.getElementById('em-title');
const emBody = document.getElementById('em-body');
function openEditorModal(title, html) {
  emTitle.textContent = title;
  emBody.innerHTML = html;
  editorModal.classList.add('on');
}
function closeEditorModal() { editorModal.classList.remove('on'); }
document.getElementById('em-close').addEventListener('click', closeEditorModal);

function promptSaveSlot() {
  const slots = loadSaveSlots();
  let html = '';
  for (let n = 1; n <= 3; n++) {
    const d = slots['slot' + n];
    const label = (d && d.name) ? `${d.name}` : (`槽${n}`);
    const info = d
      ? `<b>${label}</b>　${d.cols}x${d.rows}　<span style="color:#9ab;">${new Date(d.savedAt).toLocaleString('zh-TW')}</span>`
      : `<b>${label}</b>　<span class="empty">（空）</span>`;
    const dis = d ? '' : 'disabled style="opacity:0.4;cursor:default;"';
    html += `<div class="em-slot-row">
      <div class="slot-info">${info}</div>
      <div class="em-slot-actions">
        <button data-act="save" data-n="${n}">儲存</button>
        <button data-act="load" data-n="${n}" ${dis}>載入</button>
        <button data-act="rename" data-n="${n}" ${dis}>改名</button>
        <button data-act="copy" data-n="${n}" ${dis}>複製</button>
        <button class="danger" data-act="clear" data-n="${n}" ${dis}>清除</button>
      </div>
    </div>`;
  }
  openEditorModal('存檔槽（自訂地圖）', html);
  emBody.querySelectorAll('button[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const n = parseInt(btn.dataset.n, 10);
      const act = btn.dataset.act;
      if (act === 'save') {
        // UB-I / v3.3：覆寫已有地圖的存檔槽前先確認，並顯示舊檔資訊
        const existing = loadSaveSlots()['slot' + n];
        if (existing) {
          const oldName = existing.name || ('存檔槽 ' + n);
          const oldSize = (existing.cols && existing.rows) ? (existing.cols + 'x' + existing.rows) : '?x?';
          const oldDate = existing.savedAt ? new Date(existing.savedAt).toLocaleString('zh-TW') : '未知日期';
          if (!confirm('即將覆寫存檔槽 ' + n + '？\n舊檔：' + oldName + '（' + oldSize + '，' + oldDate + '）\n此動作無法復原。')) return;
        }
        saveToSlot(n); closeEditorModal();
      }
      else if (act === 'load') { loadFromSlot(n); closeEditorModal(); }
      else if (act === 'rename') { renameSlot(n); }
      else if (act === 'copy') { copySlot(n); }
      else if (act === 'clear') {
        if (confirm(`確定要清除存檔槽 ${n} 的地圖嗎？此動作無法復原。`)) {
          clearSlot(n);
        }
        closeEditorModal();
      }
    });
  });
}
document.getElementById('editor-saveslot').addEventListener('click', promptSaveSlot);

// ============================================================
//  編輯器預設模板
// ============================================================
function applyTemplate(name) {
  pushHistory();
  let cols, rows;
  if (name === 'arena') { cols = 21; rows = 21; }
  else if (name === 'spiral') { cols = 21; rows = 21; }
  else if (name === 'rooms') { cols = 25; rows = 25; }
  else if (name === 'spike_corridor') { cols = 24; rows = 21; }
  else { cols = 24; rows = 21; } // classic
  initEditorMap(cols, rows);
  if (name === 'arena') {
    // 開闊空間 + 四周牆 + 中央柱子
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1; x < cols - 1; x++)
        editor.map[y][x] = 0;
    // 中央柱子
    const cx = Math.floor(cols/2), cy = Math.floor(rows/2);
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        editor.map[cy+dy][cx+dx] = 1;
  } else if (name === 'spiral') {
    // 螺旋通道
    for (let y = 1; y < rows - 1; y++)
      for (let x = 1; x < cols - 1; x++)
        editor.map[y][x] = 1;
    let x = 1, y = 1;
    let dx = 1, dy = 0;
    for (let step = 0; step < cols * rows; step++) {
      if (x > 0 && x < cols-1 && y > 0 && y < rows-1) editor.map[y][x] = 0;
      const nx = x + dx, ny = y + dy;
      if (nx <= 0 || nx >= cols-1 || ny <= 0 || ny >= rows-1 || editor.map[ny][nx] === 0) {
        // 轉向
        if (dx === 1) { dx = 0; dy = 1; }
        else if (dy === 1) { dx = -1; dy = 0; }
        else if (dx === -1) { dx = 0; dy = -1; }
        else { dx = 1; dy = 0; }
      }
      x += dx; y += dy;
    }
  } else if (name === 'rooms') {
    // 多個房間 + 走廊
    const rooms = [[2,2,5,5],[8,2,5,5],[14,2,5,5],[2,9,5,5],[9,9,5,5],[15,9,5,5],[2,16,5,5],[9,16,5,5],[16,16,5,5]];
    for (const [rx,ry,rw,rh] of rooms) {
      for (let y = ry; y < ry+rh; y++)
        for (let x = rx; x < rx+rw; x++)
          if (x>0 && x<cols-1 && y>0 && y<rows-1) editor.map[y][x] = 0;
    }
    // 走廊連接（簡單水平/垂直通道）
    for (let y = 4; y < rows-1; y++) editor.map[y][7] = 0;
    for (let x = 2; x < cols-1; x++) editor.map[7][x] = 0;
    for (let x = 2; x < cols-1; x++) editor.map[14][x] = 0;
  } else if (name === 'spike_corridor') {
    // 尖刺走廊：主走廊 + 左右垂直連接 + 側邊鑰匙房 + 鎖門
    for (let x = 1; x < cols-1; x++) editor.map[10][x] = 0;       // 水平主走廊
    for (let y = 1; y <= 10; y++) editor.map[y][1] = 0;          // 左垂直走廊（起點→主走廊）
    for (let y = 10; y < rows-1; y++) editor.map[y][cols-2] = 0; // 右垂直走廊（主走廊→終點）
    for (let x = 1; x <= 5; x++) editor.map[5][x] = 0;           // 鑰匙小房（上）
    for (let x = 1; x <= 5; x++) editor.map[6][x] = 0;           // 鑰匙小房（下）
    editor.map[10][12] = TILE_DOOR;                              // 鎖門擋在主走廊中段
    for (const [yy, xx] of [[10,4],[10,6],[10,8],[10,15],[10,17],[10,19]]) editor.map[yy][xx] = TILE_SPIKE;
  } else {
    // classic：載入預設經典迷宮（避免空白地圖）
    editor.map = DEFAULT_MAP.map(row => [...row]);
  }
  editor.start = { x: 1, y: 1 };
  editor.end = { x: cols - 2, y: rows - 2 };
  // classic 使用預設地圖的起訖點
  if (name === 'classic') {
    editor.start = { x: Math.floor(DEFAULT_START.x), y: Math.floor(DEFAULT_START.y) };
    editor.end = { x: Math.floor(DEFAULT_END.x), y: Math.floor(DEFAULT_END.y) };
  }
  editor.map[editor.start.y][editor.start.x] = 0;
  editor.map[editor.end.y][editor.end.x] = 0;
  editor.entities = [];
  if (name === 'spike_corridor') {
    // 鑰匙放在側邊小房，主走廊放敵人與回復道具
    editor.entities = [
      { type: 'key', x: 3, y: 5 },
      { type: 'enemy', x: 8, y: 10, enemyType: 'patrol' },
      { type: 'item', x: 18, y: 10, itemType: 'health' },
    ];
  }
  mapSizeSelect.value = String(cols);
  calcCellSize();
  updateEditorStats();
  showToastMsg('已載入模板：' + name);
}
const TPL_LIST = [
  { id: 'classic', name: '經典迷宮', desc: '24x21 標準迷宮結構' },
  { id: 'arena',   name: '競技場',   desc: '21x21 開闊空間 + 中央立柱' },
  { id: 'spiral',  name: '螺旋塔',   desc: '21x21 螺旋通道迷宮' },
  { id: 'rooms',   name: '房間迷宮', desc: '25x25 九宮房間 + 走廊連接' },
  { id: 'spike_corridor', name: '尖刺走廊', desc: '24x21 尖刺長廊 + 鑰匙開鎖門' },
];
function promptTemplate() {
  const html = '<div class="em-grid">' + TPL_LIST.map(t =>
    `<button class="em-tpl-btn" data-tpl="${t.id}">
       <div class="t-name">${t.name}</div>
       <div class="t-desc">${t.desc}</div>
     </button>`).join('') + '</div>';
  openEditorModal('選擇範本', html);
  emBody.querySelectorAll('.em-tpl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      applyTemplate(btn.dataset.tpl);
      closeEditorModal();
    });
  });
}
document.getElementById('editor-template').addEventListener('click', promptTemplate);

// ============================================================
//  圖層可視性切換
// ============================================================
editor.layerVisible = { terrain: true, entities: true, marks: true };
const layersBtn = document.getElementById('editor-layers');
function updateLayersBtn() {
  const lv = editor.layerVisible;
  const anyHidden = !lv.terrain || !lv.entities || !lv.marks;
  layersBtn.classList.toggle('has-hidden', anyHidden);
  layersBtn.textContent = anyHidden ? '圖層(部分隱藏)' : '圖層';
}
document.getElementById('editor-layers').addEventListener('click', () => {
  const lv = editor.layerVisible;
  const row = (key, label) => `<button class="em-tpl-btn" data-layer="${key}" style="display:flex;justify-content:space-between;align-items:center;">
      <span class="t-name">${label}</span>
      <span class="t-desc" style="color:${lv[key]?'#6f6':'#f66'};font-size:13px;">${lv[key]?'顯示中':'已隱藏'}</span>
    </button>`;
  openEditorModal('圖層顯示切換',
    '<div class="em-grid">' +
    row('terrain', '地形牆壁') +
    row('entities', '實體(敵人/道具)') +
    row('marks', '起訖/門標記') +
    '</div>');
  emBody.querySelectorAll('.em-tpl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.layer;
      lv[k] = !lv[k];
      updateLayersBtn();
      closeEditorModal();
      // 重新開啟以更新狀態顯示
      document.getElementById('editor-layers').click();
    });
  });
});

// 儲存並開始遊戲
// 驗證編輯器地圖起點到終點是否可達（4方向 BFS）
function isEditorMapReachable(map, cols, rows, sx, sy, ex, ey) {
  // B-04：起點/終點格本身必須可行走，否則 BFS 從牆格擴散會誤判可達
  if (!isWalkable(map[sy][sx]) || !isWalkable(map[ey][ex])) return false;
  // F-02：起點/終點不能在崩落地板（重生在即將崩塌的地板是不直觀體驗）
  if (map[sy][sx] === TILE_CRUMBLE || map[ey][ex] === TILE_CRUMBLE) return false;
  if (sx === ex && sy === ey) return true;
  const visited = new Uint8Array(cols * rows);
  const queue = [sx, sy];
  visited[sy * cols + sx] = 1;
  const dirs = [[0,-1],[0,1],[-1,0],[1,0]];
  while (queue.length) {
    const cy = queue.pop();
    const cx = queue.pop();
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const idx = ny * cols + nx;
      if (visited[idx]) continue;
      // 鎖門可用鑰匙開啟，視為可通行
      const cv = map[ny][nx];
      if (!(isWalkable(cv) || cv === TILE_DOOR)) continue;
      if (nx === ex && ny === ey) return true;
      visited[idx] = 1;
      queue.push(nx, ny);
    }
  }
  return false;
}

// 共用：從編輯器進入遊戲（test=測試模式，不寫入 localStorage）
function startGameFromEditor(test) {
  if (editor.start.x === editor.end.x && editor.start.y === editor.end.y) {
    alert('起點和終點不能在同一個位置！'); return false;
  }
  // B-04：起點/終點格必須可行走（不為牆/門/欄杆），否則重生在障礙物裡無法移動
  if (!isWalkable(editor.map[editor.start.y][editor.start.x]) || !isWalkable(editor.map[editor.end.y][editor.end.x])) {
    alert('起點或終點不能放在牆上！請把起/終格改為空地後再測試。'); return false;
  }
  // F-02：起點/終點不能在崩落地板（重生在即將崩塌的地板是不直觀體驗）
  if (editor.map[editor.start.y][editor.start.x] === TILE_CRUMBLE || editor.map[editor.end.y][editor.end.x] === TILE_CRUMBLE) {
    alert('起點或終點不能放在崩落地板上！請把起/終格改為空地後再測試。'); return false;
  }
  if (!isEditorMapReachable(editor.map, editor.cols, editor.rows, editor.start.x, editor.start.y, editor.end.x, editor.end.y)) {
    alert('起點到終點之間沒有可通行的路徑！\n請調整地圖後再儲存。'); return false;
  }
  // Bug1：BFS 把鎖門視為可走，但實際遊玩需要鑰匙；鑰匙不足時警告但仍允許繼續
  let doorCnt = 0;
  for (let y = 0; y < editor.rows; y++)
    for (let x = 0; x < editor.cols; x++)
      if (editor.map[y][x] === TILE_DOOR) doorCnt++;
  const keyCnt = (editor.entities || []).filter(e => e.type === 'key').length;
  if (doorCnt > keyCnt) {
    alert(`警告：地圖中有 ${doorCnt} 個鎖門，但只放了 ${keyCnt} 把鑰匙。\n若路徑需要開門，實際遊玩時可能會卡死。`);
  }
  const teleOdd = (editor.entities || []).filter(e => e.type === 'tele').length % 2 === 1;
  if (teleOdd) alert('警告：傳送點數量為奇數，最後一個不會成對。');
  const mapData = editor.map.map(row => [...row]);
  if (!test) {
    const ok = saveCustomMap(mapData, editor.start, editor.end, editor.entities);
    if (ok === false) {
      showToast('儲存失敗：瀏覽器儲存空間已滿，本次將以測試模式進行');
    }
  }
  applyMapToGame(mapData, editor.start, editor.end);
  useRandomMaze = false;
  // 自訂實體
  customEntities = editor.entities.map(e => ({ ...e }));
  testMode = !!test;
  // 關閉編輯器
  editorScreen.style.display = 'none';
  document.getElementById('preview3d-wrap').classList.remove('on');
  document.getElementById('editor-preview3d').classList.remove('active');
  if (editorAnimId) { cancelAnimationFrame(editorAnimId); editorAnimId = null; }
  gameStarted = true;
  resetGameState();
  startScreen.style.display = 'none';
  document.getElementById('back-to-editor-btn').classList.toggle('on', testMode);
  document.getElementById('back-editor-btn').style.display = testMode ? 'block' : 'none';
  if (!isMobile) safeRequestPointerLock();
  return true;
}

editorSave.addEventListener('click', () => {
  startGameFromEditor(false);
});

// 測試按鈕：以目前地圖進入遊戲，不儲存
document.getElementById('editor-test').addEventListener('click', () => {
  startGameFromEditor(true);
});

// 測試模式：遊戲中返回編輯器
document.getElementById('back-to-editor-btn').addEventListener('click', returnToEditor);
document.getElementById('back-editor-btn').addEventListener('click', returnToEditor);
function returnToEditor() {
  paused = false;
  pauseOverlay.style.display = 'none';
  winScreen.style.display = 'none';
  document.getElementById('death-screen').style.display = 'none';
  stopAutoPlay();
  gameStarted = false;
  testMode = false;
  document.getElementById('back-to-editor-btn').classList.remove('on');
  document.getElementById('back-editor-btn').style.display = 'none';
  if (document.pointerLockElement) document.exitPointerLock();
  // B6：依已儲存地圖還原地圖來源，避免測試地圖外洩到正式遊玩
  savedCustomMap = loadCustomMap();
  customEntities = (savedCustomMap && savedCustomMap.entities && savedCustomMap.entities.length)
    ? savedCustomMap.entities.map(e => ({ ...e })) : null;
  useRandomMaze = !savedCustomMap;
  // 回到編輯器（保留目前編輯器內容）
  editorScreen.style.display = 'flex';
  editorLoop();
}

// 返回開始畫面
editorBack.addEventListener('click', () => {
  editorScreen.style.display = 'none';
  if (editorAnimId) { cancelAnimationFrame(editorAnimId); editorAnimId = null; }
  // B6：返回主畫面前依已儲存地圖還原地圖來源，避免未儲存的編輯內容被當正式自訂地圖
  savedCustomMap = loadCustomMap();
  customEntities = (savedCustomMap && savedCustomMap.entities && savedCustomMap.entities.length)
    ? savedCustomMap.entities.map(e => ({ ...e })) : null;
  useRandomMaze = !savedCustomMap;
  startScreen.style.display = 'flex';
  startStartBg();
});

// 打開編輯器
editorBtn.addEventListener('click', () => {
  startScreen.style.display = 'none';
  stopStartBg();
  editorScreen.style.display = 'flex';
  // 重設歷史堆疊
  editor.undoStack = [];
  editor.redoStack = [];
  updateHistoryButtons();
  // 嘗試載入已儲存的自訂地圖，否則用預設
  const custom = loadCustomMap();
  if (custom) {
    editor.map = custom.map.map(row => [...row]);
    editor.cols = editor.map[0].length;
    editor.rows = editor.map.length;
    editor.start = { ...custom.start };
    editor.end = { ...custom.end };
    editor.entities = Array.isArray(custom.entities) ? custom.entities.map(e => ({ ...e })) : [];
    editor.selectedEntity = null;
    editor.selection = null;
    if (editor.cols === 24 && editor.rows === 21) mapSizeSelect.value = '24';
    else mapSizeSelect.value = String(editor.cols);
  } else {
    // B2：無已存地圖時先建立有效地圖，避免 map 為空陣列導致首次 undo 凍結
    initEditorMap(editor.cols, editor.rows);
    editorDefault.click();
  }
  // 延遲計算大小，確保容器已顯示
  setTimeout(() => {
    calcCellSize();
    editorLoop();
  }, 50);
});

// 編輯器視窗大小自適應
window.addEventListener('resize', () => {
  if (editorScreen.style.display !== 'none') {
    calcCellSize();
  }
});
