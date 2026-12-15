// ========================================================================
// v6.0 模式二：密室逃脫 escapeRoom
// ========================================================================
let erRoomIndex = 1;       // 目前房間 1/2/3
let erPuzzleState = 'idle'; // idle / active / solved
let erSwitches = [];        // 開關 [{x,y,id,lit}]
let erBox = null;           // 推箱 {x,y}
let erPlate = null;         // 壓板 {x,y}
let erP1Seq = [];           // 房間1 開關順序
let erP1Progress = 0;
let erP3Seq = [];           // 房間3 記憶序列
let erP3Progress = 0;
let erP3Flashing = 0;       // 閃燈倒數
let erExitUnlocked = false;
// v7.0：arming / 節流 / 歸位 / 順序閃示狀態
let erStandingSwitch = -1;   // 目前踩著的開關 id（離開格子才重新武裝）
let erWrongToastCd = 0;       // 錯誤提示冷卻（秒）
let erBoxHome = null;         // 箱子初始歸位點
let erBoxPushCd = 0;          // 自動推箱節流（秒）
let erApiLatch = false;       // 手動／程式直接呼叫謎題 API 後，懸停 autoplay 自動解謎動作
let erAiActing = false;      // 目前動作由 autoplay 自身觸發（不設閂鎖）
let erFlashActive = false;    // 順序閃示播放中
let erFlashIdx = 0;
let erFlashT = 0;
let erFlashSeq = [];
const ER_FLASH_STEP = 0.18;    // 每盞燈間隔（秒）
const ER_WRONG_TOAST_CD = 1.0; // 錯誤提示冷卻（秒）
const ER_BOX_PUSH_CD = 1.2;   // 自動推箱節流（秒）

// 從 (cx,cy) 向外環狀找可行走格；blocked 為不可占用格集合（字串 "x,y"）
function erFindWalkableNear(cx, cy, blocked) {
  blocked = blocked || {};
  for (let r = 1; r <= 6; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x <= 0 || y <= 0 || x >= MAP_W - 1 || y >= MAP_H - 1) continue;
        if (!isWalkable(MAP[y][x])) continue;
        if (blocked[x + ',' + y]) continue;
        return { x, y };
      }
    }
  }
  return { x: cx, y: cy };
}

function startEscapeRoom() {
  erRoomIndex = 1;
  erPuzzleState = 'active';
  erP1Progress = 0;
  erP3Progress = 0;
  erP3Flashing = 0;
  erExitUnlocked = false;
  erStandingSwitch = -1;
  erWrongToastCd = 0;
  erBoxPushCd = 0;
  erFlashActive = false;
  erApiLatch = false;
  erSwitches = [];
  // 以 START 為基準，在附近可行走格放置謎題元件
  const sx = Math.floor(START.x), sy = Math.floor(START.y);
  const blocked = {};
  // 房間1：3 個不重疊的可行走開關
  const s1 = erFindWalkableNear(sx + 2, sy, blocked); blocked[s1.x + ',' + s1.y] = 1;
  const s2 = erFindWalkableNear(sx, sy + 2, blocked); blocked[s2.x + ',' + s2.y] = 1;
  const s3 = erFindWalkableNear(sx - 2, sy, blocked); blocked[s3.x + ',' + s3.y] = 1;
  erSwitches.push({ x: s1.x, y: s1.y, id: 0, lit: false });
  erSwitches.push({ x: s2.x, y: s2.y, id: 1, lit: false });
  erSwitches.push({ x: s3.x, y: s3.y, id: 2, lit: false });
  // 房間1 順序：隨機 0/1/2 排列
  erP1Seq = [0, 1, 2].sort(() => Math.random() - 0.5);
  // 房間2：壓板 + 箱子（皆可行走、不疊開關；箱子找壓板鄰近可行走格）
  const pl = erFindWalkableNear(sx + 3, sy + 3, blocked);
  blocked[pl.x + ',' + pl.y] = 1;
  erPlate = { x: pl.x, y: pl.y };
  const boxDirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1], [-2, 0], [2, 0], [0, -2], [0, 2]];
  let boxSpot = null;
  for (const [dx, dy] of boxDirs) {
    const x = pl.x + dx, y = pl.y + dy;
    if (x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1 && isWalkable(MAP[y][x]) && !blocked[x + ',' + y]) { boxSpot = { x, y }; break; }
  }
  if (!boxSpot) boxSpot = erFindWalkableNear(pl.x, pl.y, blocked);
  erBox = { x: boxSpot.x, y: boxSpot.y };
  erBoxHome = { x: boxSpot.x, y: boxSpot.y };
  // 房間3：記憶序列 3 燈（重用前 3 個開關的位置重新賦意）
  erP3Seq = [0, 1, 2].sort(() => Math.random() - 0.5);
  // 房間1 開場短暫閃示順序（非常駐提示）
  erStartFlash(erP1Seq);
  // 顯示 HUD
  const rc = document.getElementById('er-room-chip');
  const hint = document.getElementById('er-puzzle-hint');
  if (rc) { rc.classList.add('show'); erUpdateHUD(); }
  if (hint) hint.classList.add('show');
  if (!autoPlay) showToast('密室開始——解開謎題逃出！');
}

// 順序閃示：依 seq 逐盞點亮開關，結束後全熄（短暫燈號，非常駐洩題）
function erStartFlash(seq) {
  erFlashSeq = (seq || []).slice();
  erFlashIdx = 0;
  erFlashT = 0;
  erFlashActive = erFlashSeq.length > 0;
  for (const s of erSwitches) s.lit = false;
}

// 進入指定房間：重置該房間進度與武裝狀態（房間3 重置開關燈號與記憶進度，解除死鎖）
function erEnterRoom(idx) {
  erRoomIndex = idx;
  erStandingSwitch = -1;
  if (idx === 3) {
    erP3Progress = 0;
    for (const s of erSwitches) s.lit = false;
    erStartFlash(erP3Seq);
  }
  erUpdateHUD();
}

// 卡住時把箱子推回初始歸位點（不重開局）
function erResetBox() {
  if (!settings.escapeRoom || erExitUnlocked) return;
  if (erBoxHome && erBox && isWalkable(MAP[erBoxHome.y][erBoxHome.x])) {
    erBox = { x: erBoxHome.x, y: erBoxHome.y };
    erBoxPushCd = 0;
    if (!autoPlay) showToast('箱子已歸位');
  }
}

function erUpdateHUD() {
  const rc = document.getElementById('er-room-chip');
  const hint = document.getElementById('er-puzzle-hint');
  if (rc) {
    if (erExitUnlocked) rc.textContent = '已解鎖出口';
    else rc.textContent = '第 ' + erRoomIndex + ' 間';
  }
  if (hint) {
    if (erExitUnlocked) hint.textContent = '出口已開——前往終點！';
    else if (erRoomIndex === 1) hint.textContent = '依閃燈順序踩開關';
    else if (erRoomIndex === 2) hint.textContent = '把箱子推到壓板上（卡住可按 R 重置）';
    else if (erRoomIndex === 3) hint.textContent = '記憶燈序——複述剛才的閃燈順序';
  }
}

// 錯誤提示節流：避免站錯開關每幀洗版
function erWrongToast(msg) {
  if (autoPlay || erWrongToastCd > 0) return;
  showToast(msg);
  erWrongToastCd = ER_WRONG_TOAST_CD;
}

// 按開關 i（程式呼叫或走近自動觸發）
function erPressSwitch(i) {
  if (autoPlay && !erAiActing) erApiLatch = true; // 外部直接 API 操作後 AI 不再介入
  if (!settings.escapeRoom || erExitUnlocked) return;
  if (erRoomIndex === 1) {
    if (i === erP1Seq[erP1Progress]) {
      erP1Progress++;
      erSwitches[i].lit = true;
      if (erP1Progress >= erP1Seq.length) {
        erPuzzleState = 'active';
        erEnterRoom(2);
        if (!autoPlay) showToast('第一間解開！');
      } else erUpdateHUD();
    } else {
      erP1Progress = 0;
      for (const s of erSwitches) s.lit = false;
      erWrongToast('順序錯誤，重置');
    }
  } else if (erRoomIndex === 3) {
    if (i === erP3Seq[erP3Progress]) {
      erP3Progress++;
      if (erP3Progress >= erP3Seq.length) {
        erExitUnlocked = true;
        erPuzzleState = 'solved';
        erUpdateHUD();
        if (!autoPlay) showToast('全部解開！出口已開！');
      } else erUpdateHUD();
    } else {
      erP3Progress = 0; // 失敗僅重置進度，不洗版
      erWrongToast('記憶錯誤，重試');
      erUpdateHUD();
    }
  }
}

// 推箱：dir 'up'|'down'|'left'|'right'
function erPushBox(dir) {
  if (autoPlay && !erAiActing) erApiLatch = true;
  if (!settings.escapeRoom || erExitUnlocked) return;
  if (erRoomIndex !== 2 || !erBox || !erPlate) return;
  let dx = 0, dy = 0;
  if (dir === 'up') dy = -1;
  else if (dir === 'down') dy = 1;
  else if (dir === 'left') dx = -1;
  else if (dir === 'right') dx = 1;
  const nx = erBox.x + dx, ny = erBox.y + dy;
  if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return;
  if (!isWalkable(MAP[ny][nx])) return;
  erBox.x = nx; erBox.y = ny;
  // 檢查是否壓到壓板
  if (erBox.x === erPlate.x && erBox.y === erPlate.y) {
    erEnterRoom(3);
    if (!autoPlay) showToast('第二間解開！');
  }
}

function updateEscapeRoom(dt) {
  if (!settings.escapeRoom) return;
  if (!gameStarted || gameWon || playerDead || paused) return;
  if (erWrongToastCd > 0) erWrongToastCd -= dt;
  if (erBoxPushCd > 0) erBoxPushCd -= dt;
  // 順序閃示播放（短暫燈號，非常駐提示）
  if (erFlashActive) {
    erFlashT -= dt;
    if (erFlashT <= 0) {
      if (erFlashIdx < erFlashSeq.length) {
        const fid = erFlashSeq[erFlashIdx];
        for (const s of erSwitches) s.lit = (s.id === fid);
        erFlashIdx++;
        erFlashT = ER_FLASH_STEP;
      } else {
        erFlashActive = false;
        for (const s of erSwitches) s.lit = false;
      }
    }
  }
  // 玩家走近開關自動觸發：離開格子才重新武裝，避免站在同一開關上每幀重觸發。
  // 自動遊玩（AI 規劃）情境不做走近觸發，由 AI 規劃端明確呼叫 API，避免走位干擾。
  if (!autoPlay && (erRoomIndex === 1 || erRoomIndex === 3) && !erFlashActive) {
    let standing = -1;
    for (const s of erSwitches) {
      const d = Math.hypot(player.x - (s.x + 0.5), player.y - (s.y + 0.5));
      if (d < 0.7) { standing = s.id; break; }
    }
    if (standing !== -1 && standing !== erStandingSwitch) {
      erPressSwitch(standing);
    }
    erStandingSwitch = standing;
  }
  // 玩家走近箱子自動推（朝向箱子方向）；節流：未主動操作時位移 ≤1 格/1.2 秒
  if (!autoPlay && erRoomIndex === 2 && erBox && erBoxPushCd <= 0) {
    const d = Math.hypot(player.x - (erBox.x + 0.5), player.y - (erBox.y + 0.5));
    if (d < 0.9) {
      const dx = erBox.x + 0.5 - player.x;
      const dy = erBox.y + 0.5 - player.y;
      let dir = null;
      if (Math.abs(dx) > Math.abs(dy)) dir = dx > 0 ? 'right' : 'left';
      else dir = dy > 0 ? 'down' : 'up';
      erPushBox(dir);
      erBoxPushCd = ER_BOX_PUSH_CD;
    }
  }
  // 出口解鎖後，玩家走到 END 附近 → 勝利
  if (erExitUnlocked) {
    const d = Math.hypot(player.x - END.x, player.y - END.y);
    if (d < 0.8 && !gameWon) {
      gameWon = true;
      playWin();
      showWinScreen();
    }
  }
}

// 暴露給 E2E 的全域 API（掛 window 方便 evaluate）
window.tdState = () => ({ wave: tdWave, homeHP, towers: towers.length, enemies: tdEnemies.length, pathLen: tdPath.length, gold: tdGold, selected: tdSelectedTower });
window.erState = () => ({ room: erRoomIndex, puzzle: erPuzzleState, unlocked: erExitUnlocked, p1Progress: erP1Progress, p3Progress: erP3Progress, box: erBox, plate: erPlate, boxHome: erBoxHome, switches: erSwitches });
