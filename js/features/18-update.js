// --- 更新 ---
// ============================================================
//  自動遊玩：BFS 尋路 + 路徑跟隨
// ============================================================

// 共用：8 方向鄰居展開（含斜線穿牆角檢查）
const NEI_DX = [0, 0, -1, 1, -1, 1, -1, 1];
const NEI_DY = [-1, 1, 0, 0, -1, -1, 1, 1];
// 自動遊玩尋路時視鎖門為可行走（自動遊玩靠近門即自動開門，無需鑰匙）
let pfAutoDoors = false;
let pfIgnoreEnd = false; // v3.2：收集寶石階段把終點視為牆，避免尋路穿過終點誤觸發通關
// v3.2：統一格子可走判定。pfIgnoreEnd=true 時終點格視為牆（收集寶石用）。
function cellPassable(x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
  if (pfIgnoreEnd && x === Math.floor(END.x) && y === Math.floor(END.y)) return false;
  const v = MAP[y][x];
  return isWalkable(v) || (pfAutoDoors && v === TILE_DOOR);
}
function passableNeighbor(cx, cy, d) {
  const nx = cx + NEI_DX[d], ny = cy + NEI_DY[d];
  if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) return -1;
  if (!cellPassable(nx, ny)) return -1;
  if (NEI_DX[d] !== 0 && NEI_DY[d] !== 0) {
    if (!cellPassable(cx + NEI_DX[d], cy)) return -1;
    if (!cellPassable(cx, cy + NEI_DY[d])) return -1;
  }
  return ny * MAP_W + nx;
}

// v3.3：回傳 (cx,cy) 所在傳送墊的另一端格索引（非傳送墊回傳 -1）。
// teleporters 數量小（通常 0-4 個），每次展開比對幾次即可。
// 與 generateGems BFS 的傳送通道建模對稱，確保 runtime findPathRaw 能找到密室寶石。
function teleporterOtherIdx(cx, cy) {
  for (let i = 0; i < teleporters.length; i++) {
    const tp = teleporters[i];
    if (cx === tp.ax && cy === tp.ay) return tp.by * MAP_W + tp.bx;
    if (cx === tp.bx && cy === tp.by) return tp.ay * MAP_W + tp.ax;
  }
  return -1;
}

// 統一尋路入口：回傳 { path:[{x,y}...], visited, ms }（未平滑）
// algo: astar | bfs | dfs | greedy
// v2.4：模組層預配置最大尺寸（無邊迷宮 89×89=7921 格）尋路緩衝。
// 每次規劃前 fill() 重用，避免大迷宮每次重規劃重新配置數個 TypedArray 造成 GC 壓力。
// 注意：findPathRaw 為單線程 rAF 呼叫、無遞入並發，可安全共享。
// v5.2：永劫迷宮 129×129=16641 格，緩衝區上限跟著放大
const PF_MAX_CELLS = 129 * 129;
const pfParentBuf = new Int32Array(PF_MAX_CELLS);
const pfGScoreBuf = new Float32Array(PF_MAX_CELLS);
const pfOpenFBuf = new Float32Array(PF_MAX_CELLS);
const pfSeenBuf = new Uint8Array(PF_MAX_CELLS);
const pfQueueBuf = new Int32Array(PF_MAX_CELLS); // BFS 指標式環形佇列

function findPathRaw(startX, startY, endX, endY, algo) {
  const sx = Math.floor(startX), sy = Math.floor(startY);
  const ex = Math.floor(endX), ey = Math.floor(endY);
  const W = MAP_W, H = MAP_H, size = W * H;
  const startIdx = sy * W + sx, endIdx = ey * W + ex;
  const t0 = performance.now();
  if (sx < 0 || sy < 0 || sx >= W || sy >= H) return { path: null, visited: 0, ms: 0 };
  if (!cellPassable(ex, ey)) return { path: null, visited: 0, ms: 0 };
  if (startIdx === endIdx) return { path: [{x: ex, y: ey}], visited: 1, ms: 0 };

  // parent：重用模組層緩衝，並只 fill 本次地圖大小範圍
  const parent = pfParentBuf;
  parent.fill(-1, 0, size);
  let visited = 0;

  function reconstruct() {
    const path = [];
    let c = endIdx;
    while (c !== -1) { path.push({ x: c % W, y: (c / W) | 0 }); c = parent[c]; }
    path.reverse();
    return path;
  }

  if (algo === 'astar' || algo === 'greedy') {
    // v2.4：重用模組層預配置緩衝，規劃前填值
    const gScore = pfGScoreBuf; gScore.fill(Infinity, 0, size);
    const closed = pfSeenBuf; closed.fill(0, 0, size);
    const openF = pfOpenFBuf;
    const SQRT2 = Math.SQRT2;
    function h(x, y) {
      const dx = Math.abs(x - ex), dy = Math.abs(y - ey);
      return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
    }
    const heap = [];
    function heapPush(idx) {
      heap.push(idx);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (openF[heap[p]] <= openF[heap[i]]) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p;
      }
    }
    function heapPop() {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last; let i = 0;
        for (;;) {
          const l = i*2+1, r = l+1; let s = i;
          if (l < heap.length && openF[heap[l]] < openF[heap[s]]) s = l;
          if (r < heap.length && openF[heap[r]] < openF[heap[s]]) s = r;
          if (s === i) break;
          const tmp = heap[s]; heap[s] = heap[i]; heap[i] = tmp; i = s;
        }
      }
      return top;
    }
    gScore[startIdx] = 0;
    openF[startIdx] = h(sx, sy);
    heapPush(startIdx);
    while (heap.length > 0) {
      const cur = heapPop();
      if (closed[cur]) continue;
      closed[cur] = 1; visited++;
      if (cur === endIdx) return { path: reconstruct(), visited, ms: performance.now() - t0 };
      const cx = cur % W, cy = (cur / W) | 0;
      const curG = gScore[cur];
      for (let d = 0; d < 8; d++) {
        const nIdx = passableNeighbor(cx, cy, d);
        if (nIdx < 0 || closed[nIdx]) continue;
        const step = (NEI_DX[d] !== 0 && NEI_DY[d] !== 0) ? SQRT2 : 1;
        const tg = algo === 'greedy' ? 0 : curG + step; // 貪婪：忽略 g
        if (tg < gScore[nIdx]) {
          gScore[nIdx] = tg;
          parent[nIdx] = cur;
          const nx = nIdx % W, ny = (nIdx / W) | 0;
          openF[nIdx] = algo === 'greedy' ? h(nx, ny) : tg + h(nx, ny);
          heapPush(nIdx);
        }
      }
      // v3.3：傳送點通道——抵達一端，另一端視為可達（成本 1 步）
      const tpO = teleporterOtherIdx(cx, cy);
      if (tpO >= 0 && !closed[tpO]) {
        const tox = tpO % W, toy = (tpO / W) | 0;
        if (cellPassable(tox, toy)) {
          const tg2 = algo === 'greedy' ? 0 : curG + 1;
          if (tg2 < gScore[tpO]) {
            gScore[tpO] = tg2;
            parent[tpO] = cur;
            openF[tpO] = algo === 'greedy' ? h(tox, toy) : tg2 + h(tox, toy);
            heapPush(tpO);
          }
        }
      }
    }
    return { path: null, visited, ms: performance.now() - t0 };
  }

  if (algo === 'bfs') {
    // 4 方向廣度優先（保證最短路徑格數）
    // v2.4：改用模組層預配置 Int32Array + head/tail 指標，取代 Array.shift()（O(n)）
    const seen = pfSeenBuf; seen.fill(0, 0, size);
    const queue = pfQueueBuf;
    let qHead = 0, qTail = 0;
    queue[qTail++] = startIdx; seen[startIdx] = 1;
    const d4 = [[0,-1],[0,1],[-1,0],[1,0]];
    while (qHead < qTail) {
      const cur = queue[qHead++]; visited++;
      if (cur === endIdx) return { path: reconstruct(), visited, ms: performance.now() - t0 };
      const cx = cur % W, cy = (cur / W) | 0;
      for (const [dx, dy] of d4) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const nIdx = ny * W + nx;
        if (seen[nIdx] || !cellPassable(nx, ny)) continue;
        seen[nIdx] = 1; parent[nIdx] = cur; queue[qTail++] = nIdx;
      }
      // v3.3：傳送點通道——抵達一端，另一端標記可達並入隊
      const tpO = teleporterOtherIdx(cx, cy);
      if (tpO >= 0 && !seen[tpO]) {
        const tox = tpO % W, toy = (tpO / W) | 0;
        if (cellPassable(tox, toy)) {
          seen[tpO] = 1; parent[tpO] = cur; queue[qTail++] = tpO;
        }
      }
    }
    return { path: null, visited, ms: performance.now() - t0 };
  }

  // dfs：深度優先（堆疊），路徑可能很長但最快找到
  {
    const seen = pfSeenBuf; seen.fill(0, 0, size);
    const stack = [startIdx]; seen[startIdx] = 1;
    while (stack.length) {
      const cur = stack.pop(); visited++;
      if (cur === endIdx) return { path: reconstruct(), visited, ms: performance.now() - t0 };
      const cx = cur % W, cy = (cur / W) | 0;
      for (let d = 0; d < 8; d++) {
        const nIdx = passableNeighbor(cx, cy, d);
        if (nIdx < 0 || seen[nIdx]) continue;
        seen[nIdx] = 1; parent[nIdx] = cur; stack.push(nIdx);
      }
      // v3.3：傳送點通道——抵達一端，另一端推入堆疊
      const tpO = teleporterOtherIdx(cx, cy);
      if (tpO >= 0 && !seen[tpO]) {
        const tox = tpO % W, toy = (tpO / W) | 0;
        if (cellPassable(tox, toy)) {
          seen[tpO] = 1; parent[tpO] = cur; stack.push(tpO);
        }
      }
    }
    return { path: null, visited, ms: performance.now() - t0 };
  }
}

// 相容舊呼叫：以目前選擇的演算法求路徑並平滑
function findPath(startX, startY, endX, endY) {
  const r = findPathRaw(startX, startY, endX, endY, pathfindAlgo);
  if (!r.path) return null;
  return smoothPath(r.path);
}

// 重新建構路徑標記網格（3D 地板光帶用）
function rebuildPathMarks() {
  if (!pathMarkGrid || pathMarkGrid.length !== MAP_W * MAP_H) {
    pathMarkGrid = new Uint8Array(MAP_W * MAP_H);
  } else {
    pathMarkGrid.fill(0);
  }
  pathMarkWalked.clear();
  if (pathGlowEnabled && autoPath.length > 1) {
    for (let i = autoPathIndex; i < autoPath.length; i++) {
      const idx = autoPath[i].y * MAP_W + autoPath[i].x;
      pathMarkGrid[idx] = 1;
    }
  }
}

// 路徑平滑：弦線優化，去掉多餘拐點（只允許玩家碰撞盒可整條安全通過的弦線）
function smoothPath(path) {
  if (path.length <= 2) return path;
  const result = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let farthest = i + 1;
    for (let j = path.length - 1; j > i + 1; j--) {
      if (hasClearCorridor(path[i], path[j])) { farthest = j; break; }
    }
    result.push(path[farthest]);
    i = farthest;
  }
  return result;
}

// 兩格子間直線可達檢查（Bresenham）
function hasLineOfSight(p1, p2) {
  let x0 = p1.x, y0 = p1.y;
  const x1 = p2.x, y1 = p2.y;
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  while (true) {
    if (!(x0 === p1.x && y0 === p1.y) && !(x0 === x1 && y0 === y1)) {
      if (!isWalkable(mapAt(x0, y0))) return false;
    }
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x0 += sx; }
    if (e2 < dx) { err += dx; y0 += sy; }
  }
  return true;
}

// 浮點座標線段視線檢查：沿兩點連線每 0.2 單位取樣，任一取樣被牆/門/欄柵阻擋即視為無視線。
// 供自動遊玩戰鬥分支使用，避免敵人在牆另一側時 AI 對牆攻擊造成軟鎖。
function segmentHasLOS(x0, y0, x1, y1) {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.max(1, Math.ceil(dist / 0.2));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const sx = x0 + (x1 - x0) * t;
    const sy = y0 + (y1 - y0) * t;
    if (isBlocking(mapAt(Math.floor(sx), Math.floor(sy)))) return false;
  }
  return true;
}

// 弦線走廊安全檢查：以玩家碰撞盒（半徑 r）沿整條弦線密集取樣，
// 任何取樣點的四角觸牆即拒絕——防止平滑路徑斜切牆角造成自動遊玩卡牆
// 取樣步長 0.04、邊距 +0.03，確保涵蓋玩家實際碰撞半徑（0.2）
function hasClearCorridor(p1, p2) {
  if (!hasLineOfSight(p1, p2)) return false;
  const r = player.radius + 0.03; // 略微加寬，預留移動容差
  const x0 = p1.x + 0.5, y0 = p1.y + 0.5;
  const x1 = p2.x + 0.5, y1 = p2.y + 0.5;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.min(Math.max(1, Math.ceil(dist / 0.04)), 20000);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    if (!cellPassable(Math.floor(px - r), Math.floor(py - r)) ||
        !cellPassable(Math.floor(px + r), Math.floor(py - r)) ||
        !cellPassable(Math.floor(px - r), Math.floor(py + r)) ||
        !cellPassable(Math.floor(px + r), Math.floor(py + r))) return false;
  }
  return true;
}

// 找最近未收集寶石
function findNearestGem() {
  let best = null, bestD = Infinity;
  for (const gem of gems) {
    if (gem.collected) continue;
    const d = Math.sqrt((player.x - gem.x)**2 + (player.y - gem.y)**2);
    if (d < bestD) { bestD = d; best = gem; }
  }
  return best;
}

// v7.0：新模式 AI 目標規劃（潛入寶物→END；獵殺最近精英→END；密室依進度目標→END；塔防不走位）
// v7.1：潛入專用危險加權尋路——守衛周遭格子提高代價，規劃時優先繞開巡邏區；
// 全圍皆危險時仍退回一般 findPathRaw 確保有路可走。
function stealthPlanPath(sx, sy, tx, ty) {
  const W = MAP_W, H = MAP_H, size = W * H;
  sx |= 0; sy |= 0; tx |= 0; ty |= 0;
  if (!cellPassable(tx, ty)) return null;
  const danger = new Float32Array(size);
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const gx = Math.floor(e.x), gy = Math.floor(e.y);
    for (let y = gy - 2; y <= gy + 2; y++) {
      for (let x = gx - 2; x <= gx + 2; x++) {
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const dd = Math.hypot(x - gx, y - gy);
        if (dd > 3.0) continue;
        danger[y * W + x] += (3.5 - dd);
      }
    }
  }
  const g = new Float32Array(size).fill(Infinity);
  const parent = new Int32Array(size).fill(-1);
  const si = sy * W + sx, gi = ty * W + tx;
  g[si] = 0;
  const open = [[0, si]];
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const cur = open.splice(bi, 1)[0][1];
    const cu = g[cur];
    if (cur === gi) break;
    const cx = cur % W, cy = (cur / W) | 0;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (!cellPassable(nx, ny)) continue;
      const ni = ny * W + nx;
      const ng = cu + 1 + danger[ni] * 2.0;
      if (ng < g[ni]) { g[ni] = ng; parent[ni] = cur; open.push([ng, ni]); }
    }
  }
  if (si !== gi && parent[gi] === -1) return null;
  const path = [];
  let c = gi;
  while (c !== -1) { path.push({ x: c % W, y: (c / W) | 0 }); c = parent[c]; }
  path.reverse();
  return path;
}

function planExclusiveAutoTarget(skipSmooth) {
  try {
    if (settings.towerDefense) {
      autoPlaceTowers();
      autoPath = [];
      autoPathIndex = 1;
      rebuildPathMarks();
      const info = document.getElementById('autoplay-info');
      if (info) { info.textContent = '塔防部署中（塔 ' + towers.length + '）'; info.style.display = 'block'; }
      return true;
    }
    let target = null;
    if (settings.stealthMode) {
      target = (!stealthTreasureTaken && stealthTreasure) ? stealthTreasure : END;
    } else if (settings.huntMode) {
      let best = null, bd = Infinity;
      for (const e of huntElites) {
        if (e.state === 'dead') continue;
        const d = Math.hypot(e.x - player.x, e.y - player.y);
        if (d < bd) { bd = d; best = e; }
      }
      target = best || END;
    } else if (settings.escapeRoom) {
      if (erExitUnlocked) target = END;
      else if (erRoomIndex === 2) target = erBox || erPlate;
      else {
        const seq = erRoomIndex === 3 ? erP3Seq : erP1Seq;
        const prog = erRoomIndex === 3 ? erP3Progress : erP1Progress;
        const sid = seq[prog];
        const sw = (typeof sid === 'number') ? erSwitches[sid] : null;
        target = sw || erPlate || END;
      }
    } else {
      return null;
    }
    if (!target) return null;
    let rawPath = null;
    if (settings.stealthMode) rawPath = stealthPlanPath(player.x, player.y, target.x, target.y);
    if (!rawPath) {
      const raw = findPathRaw(player.x, player.y, target.x, target.y, pathfindAlgo);
      rawPath = raw && raw.path;
    }
    if (!rawPath || rawPath.length < 2) return false;
    autoPath = skipSmooth ? rawPath : smoothPath(rawPath);
    autoPathIndex = 1;
    rebuildPathMarks();
    const info = document.getElementById('autoplay-info');
    if (info) info.style.display = 'block';
    return true;
  } catch (e) {
    return false; // 規劃失敗：退回既有寶石/END 邏輯，不丟例外
  }
}

// v7.0：塔防 AI 自動補塔——沿路徑中段兩側選可行走、非路徑、未疊塔格放塔
function autoPlaceTowers() {
  if (!settings.towerDefense) return;
  if (towers.length >= TD_MAX_TOWERS) return;
  if (!tdPath || tdPath.length < 2 || !tdNest || !tdHome) return;
  const pathSet = new Set(tdPath.map(c => c.y * MAP_W + c.x));
  const candidates = [];
  const mid = (tdPath.length - 1) / 2;
  const offsets = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  for (let i = 1; i < tdPath.length - 1; i++) {
    const pc = tdPath[i];
    for (const [ox, oy] of offsets) {
      const nx = pc.x + ox, ny = pc.y + oy;
      if (nx < 1 || ny < 1 || nx >= MAP_W - 1 || ny >= MAP_H - 1) continue;
      if (!isWalkable(MAP[ny][nx])) continue;
      if (pathSet.has(ny * MAP_W + nx)) continue;
      if (towers.some(t => Math.floor(t.x) === nx && Math.floor(t.y) === ny)) continue;
      const pathScore = Math.abs(i - mid); // 越覆蓋路徑中段越好
      const flankScore = Math.min(Math.hypot(nx - tdNest.x, ny - tdNest.y), Math.hypot(nx - tdHome.x, ny - tdHome.y));
      candidates.push({ x: nx, y: ny, score: pathScore * 2 + flankScore });
    }
  }
  if (!candidates.length) return;
  candidates.sort((a, b) => a.score - b.score);
  const slot = towers.length;
  const type = slot % 4 === 3 ? 'cannon' : (slot % 2 === 1 ? 'ice' : 'gun');
  const ok = tdPlaceTower(type, candidates[0].x, candidates[0].y);
  if (ok) tdPlaceCd = 0; // AI 放置不套用玩家放置冷卻，避免殘留冷卻擋住手動放塔
}

// 規劃下一段目標（最近寶石，否則終點），回傳是否成功
// skipSmooth=true 時使用未平滑的格中心路徑（卡住重試用，保證碰撞安全）
// v2.4：規劃 toast 限流（同樣訊息 10 秒內最多一次），避免大迷宮重規劃時連續跳 toast
let lastPlanToastT = 0;
function planNextAutoTarget(skipSmooth) {
  pfAutoDoors = true; // 自動遊玩：鎖門可自動打開，尋路時視為可行走
  try {
    // v7.0：新模式專屬目標規劃；true=已規劃，null/false=退回既有寶石/END 邏輯
    const modePlan = planExclusiveAutoTarget(skipSmooth);
    if (modePlan === true) return true;
    // 依直線距離排序未收集寶石；候選評估「到寶石路徑 + 寶石到終點路徑」的總長，
    // 選總路徑最短的寶石（避免先拿近但繞遠的寶石，導致整體路線更長）
    // v2.8：排除連續卡住升級黑名單中的格（過濾後為空則落到下方 END 分支）
    // v3.1：黑名單可能是暫時路徑問題而非真的不可達；若未黑名單寶石已清空，
    //        清空黑名單重試一次，避免 AI 放棄寶石直接衝終點。
    let gemsList = gems.filter(g => !g.collected && !autoAvoidGems.has(Math.floor(g.y) * MAP_W + Math.floor(g.x)));
    if (gemsList.length === 0) {
      const retryable = gems.filter(g => !g.collected);
      if (retryable.length > 0) {
        autoAvoidGems.clear();
        gemsList = retryable;
      }
    }
    gemsList.sort((a, b) => {
      const da = (player.x - a.x) ** 2 + (player.y - a.y) ** 2;
      const db = (player.x - b.x) ** 2 + (player.y - b.y) ** 2;
      return da - db;
    });
    const isHuge = MAP_W * MAP_H > 45 * 45; // 超大迷宮降低候選數避免規劃過慢
    const candidates = gemsList.slice(0, Math.min(isHuge ? 2 : 4, gemsList.length));
    const t0 = performance.now();
    let target = null, raw = null, bestScore = Infinity;
    // v3.2：玩家到寶石的路徑把終點當牆（不穿過終點），避免路徑穿過終點誤觸發通關。
    // 寶石到終點的 score 與 fallback 到終點的路徑正常（目標就是終點）。
    pfIgnoreEnd = true;
    const r1For = new Map();
    for (const g of candidates) {
      const r1 = findPathRaw(player.x, player.y, g.x, g.y, pathfindAlgo);
      r1For.set(g, r1);
    }
    pfIgnoreEnd = false;
    for (const g of candidates) {
      const r1 = r1For.get(g);
      if (!r1.path) continue;
      const r2 = findPathRaw(g.x, g.y, END.x, END.y, pathfindAlgo);
      const score = r1.path.length + (r2.path ? r2.path.length : 1e6);
      if (score < bestScore) { bestScore = score; target = g; raw = r1; }
    }
    // v3.1：前 N 候選都找不到路徑時，擴大搜尋所有未收集寶石，不要直接放棄去終點。
    if (!target && gemsList.length > candidates.length) {
      pfIgnoreEnd = true;
      const r1All = new Map();
      for (const g of gemsList) {
        if (candidates.indexOf(g) !== -1) continue;
        r1All.set(g, findPathRaw(player.x, player.y, g.x, g.y, pathfindAlgo));
      }
      pfIgnoreEnd = false;
      for (const [g, r1] of r1All) {
        if (!r1.path) continue;
        const r2 = findPathRaw(g.x, g.y, END.x, END.y, pathfindAlgo);
        const score = r1.path.length + (r2.path ? r2.path.length : 1e6);
        if (score < bestScore) { bestScore = score; target = g; raw = r1; }
      }
    }
    if (!target) {
      target = END;
      raw = findPathRaw(player.x, player.y, END.x, END.y, pathfindAlgo);
    }
    const planMs = performance.now() - t0;
    // 大地圖首次尋路較慢時給予視覺回饋；v2.4：限流 10 秒一次避免洗版
    if (planMs > 50) {
      const nowT = performance.now();
      if (nowT - lastPlanToastT > 10000) {
        lastPlanToastT = nowT;
        showToast(`規劃路徑中... ${planMs.toFixed(0)}ms`);
      }
    }
    if (!raw || !raw.path || raw.path.length < 2) return false;
    const path = skipSmooth ? raw.path : smoothPath(raw.path);
    autoPath = path;
    autoPathIndex = 1;
    rebuildPathMarks();
    // 對比模式：同時計算 4 種演算法路徑與數據
    if (compareMode) runAlgorithmComparison(target);
    // 幽靈：從起點重新規劃最優（A*）路徑
    if (ghostMode) initGhost();
    // 顯示路徑資訊
    const info = document.getElementById('autoplay-info');
    const est = (path.length * 0.24).toFixed(1);
    const algoName = { astar: 'A*', bfs: 'BFS', dfs: 'DFS', greedy: '貪婪' }[pathfindAlgo] || pathfindAlgo;
    info.textContent = `${algoName} 路徑 ${path.length} 格 • 預估 ${est}s • ` + (target === END ? '前往終點' : '前往寶石');
    info.style.display = 'block';
    return true;
  } finally {
    // v3.3：無論 early-return 或異常，pfIgnoreEnd/pfAutoDoors 必復位，避免汙染後續尋路
    pfIgnoreEnd = false;
    pfAutoDoors = false;
  }
}

// 對比模式：對同一目標跑 4 種演算法
function runAlgorithmComparison(target) {
  const algos = ['astar', 'bfs', 'dfs', 'greedy'];
  compareResults = {};
  const box = document.getElementById('algo-compare');
  let html = '<div style="color:#9af;margin-bottom:3px;">演算法對比</div>';
  for (const a of algos) {
    const r = findPathRaw(player.x, player.y, target.x, target.y, a);
    compareResults[a] = r;
    const len = r.path ? r.path.length : '—';
    html += `<div class="row"><span class="swatch" style="background:${ALGO_COLORS_HEX[a]}"></span>` +
            `<span style="width:42px;">${a.toUpperCase()}</span>` +
            `<span style="width:48px;">${len}格</span>` +
            `<span style="width:48px;">${r.ms.toFixed(1)}ms</span>` +
            `<span>${r.visited}節</span></div>`;
  }
  box.innerHTML = html;
  box.classList.add('on');
}

function clearComparisonUI() {
  compareResults = null;
  document.getElementById('algo-compare').classList.remove('on');
}

// 幽靈玩家：從起點沿 A* 最優路徑前進
function initGhost() {
  ghost = { x: START.x, y: START.y, dir: 0, path: [], idx: 1 };
  const r = findPathRaw(START.x, START.y, END.x, END.y, 'astar');
  if (r.path && r.path.length > 1) ghost.path = smoothPath(r.path);
}
function updateGhost(dt) {
  if (!ghostMode || !ghost || ghost.path.length < 2) return;
  if (ghost.idx >= ghost.path.length) return; // 已抵達
  const t = ghost.path[ghost.idx];
  const tx = t.x + 0.5, ty = t.y + 0.5;
  const dx = tx - ghost.x, dy = ty - ghost.y;
  const dist = Math.sqrt(dx*dx + dy*dy);
  if (dist < 0.35) { ghost.idx++; return; }
  const ang = Math.atan2(dy, dx);
  let diff = ang - ghost.dir;
  while (diff > Math.PI) diff -= Math.PI*2;
  while (diff < -Math.PI) diff += Math.PI*2;
  ghost.dir += Math.sign(diff) * Math.min(Math.abs(diff), 7*dt);
  const sp = autoMoveSpeed * dt;
  ghost.x += Math.cos(ghost.dir) * sp;
  ghost.y += Math.sin(ghost.dir) * sp;
}

// 啟動自動遊玩
function startAutoPlay() {
  if (!planNextAutoTarget()) {
    alert('找不到可行路徑！');
    return false;
  }
  const ss = document.getElementById('speed-select');
  if (ss) gameSpeedMult = parseFloat(ss.value) || 1; // 遊戲內切換 AI 時沿用選單倍速
  autoPlay = true;
  stuckTimer = 0;
  autoStuckCount = 0;
  stuckLastX = player.x;
  stuckLastY = player.y;
  stuckNetX = 0; stuckNetY = 0;
  autoAvoidGems.clear(); // v2.8：新一局/重新啟動自動遊玩清空寶石黑名單
  document.getElementById('autoplay-status').style.display = 'block';
  document.getElementById('algo-bar').classList.add('on');
  const btn = document.getElementById('btn-autoplay');
  if (btn) btn.classList.add('active');
  return true;
}

// 停止自動遊玩
function stopAutoPlay() {
  autoPlay = false;
  gameSpeedMult = 1; // v7.0：停止自動遊玩後倍速歸一，不污染後續手動局
  crouching = false; document.body.classList.remove('crouching'); // v7.0：解除 AI 蹲下狀態
  autoPath = [];
  autoPathIndex = 0;
  aiDashReplan = false;
  stuckTimer = 0;
  autoAvoidGems.clear(); // v2.8：停止自動遊玩清空寶石黑名單
  pathMarkGrid = null;
  pathMarkWalked.clear();
  ghost = null;
  document.getElementById('autoplay-status').style.display = 'none';
  document.getElementById('autoplay-info').style.display = 'none';
  document.getElementById('algo-bar').classList.remove('on');
  clearComparisonUI();
  const btn = document.getElementById('btn-autoplay');
  if (btn) btn.classList.remove('active');
  clearKeys();
}

// 切換自動遊玩
function toggleAutoPlay() {
  if (autoPlay) stopAutoPlay();
  else startAutoPlay();
}

// 自動遊玩更新：路徑跟隨
function updateAutoPlay(dt) {
  if (!autoPlay) return;

  // v7.0：塔防模式玩家不需走位，AI 負責補塔，其餘戰鬥/尋路邏輯不介入
  if (settings.towerDefense) { autoPlaceTowers(); return; }

  // === v7.1：潛入威脅規避 ===
  // 近距離守衛（不問視線／朝向）作為接觸閃避威脅；有視線且在視錐內者作為偵測威脅。
  // 偵測威脅接近時蹲下縮減偵測範圍與上升速率；任一守衛貼近或偵測度偏高時主動拉開距離。
  if (settings.stealthMode && !gameWon && !playerDead) {
    if (stealthEvadeCd > 0) stealthEvadeCd -= dt;
    let threat = null, threatD = Infinity, seeThreat = false;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < 4.5 && d < threatD) { threat = e; threatD = d; }
      if (d >= STEALTH_SEE_RANGE) continue;
      if (!enemyHasLOS(e.x, e.y, player.x, player.y)) continue;
      let seen = stealthAlarm || e.state === 'chase';
      if (!seen) {
        const angToP = Math.atan2(player.y - e.y, player.x - e.x);
        let diff = angToP - (typeof e.dir === 'number' ? e.dir : 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        seen = Math.abs(diff) <= STEALTH_CONE_HALF;
      }
      if (seen) seeThreat = true;
    }
    const wantCrouch = seeThreat;
    if (wantCrouch !== crouching) {
      crouching = wantCrouch;
      document.body.classList.toggle('crouching', crouching);
    }
    if (stealthEvadeCd <= 0 && threat && (stealthDetect > 20 || threatD < 3.2)) {
      const away = Math.atan2(player.y - threat.y, player.x - threat.x);
      let diff = away - player.dir;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.dir += Math.sign(diff) * Math.min(Math.abs(diff), autoTurnSpeed * dt);
      const sp = autoMoveSpeed * dt * 0.9;
      const mx = Math.cos(away) * sp, my = Math.sin(away) * sp;
      if (canMove(player.x + mx, player.y) && canMove(player.x, player.y + my)) {
        player.x += mx; player.y += my;
      } else {
        let sidestep = false;
        for (const sa of [away + Math.PI / 2, away - Math.PI / 2, away + Math.PI]) {
          const sx2 = Math.cos(sa) * sp, sy2 = Math.sin(sa) * sp;
          if (canMove(player.x + sx2, player.y) && canMove(player.x, player.y + sy2)) {
            player.x += sx2; player.y += sy2; sidestep = true; break;
          }
        }
        void sidestep;
      }
      stealthEvadeCd = 0.55;
      return; // 規避優先：本幀不跟隨路徑
    }
  }

  // v7.1：密室 autoplay 解謎——走到序列開關旁自動按下；房間 2 靠近箱子朝壓板方向推。
  // 閂鎖保護：若謎題已被玩家／程式直接 API 操作過（erApiLatch），AI 不再介入，
  // 避免與直接呼叫互相覆寫進度；閃示播放中也不觸發。
  if (settings.escapeRoom && !erApiLatch && !erExitUnlocked && !erFlashActive) {
    if (erRoomIndex === 1 || erRoomIndex === 3) {
      const seq = erRoomIndex === 3 ? erP3Seq : erP1Seq;
      const prog = erRoomIndex === 3 ? erP3Progress : erP1Progress;
      const sid = seq[prog];
      const sw = (typeof sid === 'number') ? erSwitches[sid] : null;
      if (sw) {
        const dSw = Math.hypot(player.x - (sw.x + 0.5), player.y - (sw.y + 0.5));
        if (dSw < 0.75) { erAiActing = true; erPressSwitch(sid); erAiActing = false; planNextAutoTarget(); }
      }
    } else if (erRoomIndex === 2 && erBox && erBoxPushCd <= 0) {
      const dB = Math.hypot(player.x - (erBox.x + 0.5), player.y - (erBox.y + 0.5));
      if (dB < 0.95) {
        const dxp = erPlate.x - erBox.x, dyp = erPlate.y - erBox.y;
        const dir = Math.abs(dxp) > Math.abs(dyp) ? (dxp > 0 ? 'right' : 'left') : (dyp > 0 ? 'down' : 'up');
        erAiActing = true; erPushBox(dir); erAiActing = false;
        erBoxPushCd = ER_BOX_PUSH_CD;
        planNextAutoTarget();
      }
    }
  }

  // === 道具 AI（精準操作） ===
  // 護盾：敵人在攻擊前一刻自動開啟
  if (itemInv.shield > 0 && shieldImmuneT <= 0) {
    let threat = false;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      if (Math.hypot(e.x - player.x, e.y - player.y) < 1.6) { threat = true; break; }
    }
    if (!threat) {
      for (const pr of projectiles) {
        if (!pr.active) continue; // v2.8：已失效投射物保留最後座標，不應誤觸護盾
        if (!pr.fromPlayer && Math.hypot(pr.x - player.x, pr.y - player.y) < 0.9) { threat = true; break; }
      }
    }
    if (threat) useShieldItem();
  }
  // 手雷：前方一定空間內敵群密集 → 朝前方引爆
  if (itemInv.grenade > 0) {
    let fwdCount = 0;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      const d = Math.hypot(e.x - player.x, e.y - player.y);
      if (d < 4.5) {
        const ang = Math.atan2(e.y - player.y, e.x - player.x);
        let diff = ang - player.dir;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) < 1.1) fwdCount++;
      }
    }
    if (fwdCount >= 2) useGrenadeItem();
  }
  // 炮彈：立即瞄向最需要清理的地方（敵群最密集處）
  // v2.4：cannonCd 統一由 update() 每幀遞減，此處不再重複扣 dt（雙扣會讓冷卻變成一半）
  if (itemInv.cannon > 0 && cannonCd <= 0) {
    let best = null, bestN = 1;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      let n = 0;
      for (const o of enemies) {
        if (o.state === 'dead') continue;
        if (Math.hypot(o.x - e.x, o.y - e.y) < 5) n++;
      }
      if (n > bestN) { bestN = n; best = e; }
    }
    if (best && bestN >= 2) {
      fireCannonAt(best.x, best.y);
      cannonCd = 6;
    }
  }

  // === 自動遊玩戰鬥：偵測最近敵人，攻擊 + 閃避（優先於路徑跟隨） ===
  let nearE = null, nearD = Infinity;
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const d = Math.hypot(e.x - player.x, e.y - player.y);
    if (d < nearD) { nearD = d; nearE = e; }
  }
  if (nearE && nearD < 1.8) {
    // 視線檢查：敵人在牆/門/欄柵另一側時不進入戰鬥分支，避免 AI 對牆攻擊軟鎖
    const losOk = segmentHasLOS(player.x, player.y, nearE.x, nearE.y);
    if (!losOk) {
      combatLockT = 0; // 無視線：落到下面的尋路邏輯
    } else {
      // 首次進入戰鬥：記錄玩家錨點與初始距離，供鎖死逃逸判定
      if (combatLockT === 0) {
        combatLockX = player.x; combatLockY = player.y; combatLockNearD = nearD;
      }
      combatLockT += dt;
      // 戰鬥鎖死逃逸：連續 >2.5 秒玩家幾乎沒移動且與最近敵人距離幾乎沒變（牆隔）→ 強制退出戰鬥
      const movedFromAnchor = Math.hypot(player.x - combatLockX, player.y - combatLockY);
      const combatStuck = combatLockT > 2.5 && movedFromAnchor < 0.3 && Math.abs(nearD - combatLockNearD) < 0.25;
      if (!combatStuck) {
        const angToE = Math.atan2(nearE.y - player.y, nearE.x - player.x);
        // 面向敵人（快速轉向）
        let diff = angToE - player.dir;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = autoTurnSpeed * dt;
        player.dir += Math.sign(diff) * Math.min(Math.abs(diff), maxTurn);
        // 攻擊：冷卻好且大致面向敵人時出手；潛入模式 AI 不主動交戰，避免暴露
        if (attackCooldown <= 0 && Math.abs(diff) < 0.9 && !settings.stealthMode) playerAttack();
        // 閃避：敵人貼近時橫向拉開（保持距離避免被纏住），兩側被擋則後退。
        // 死區 1.15~1.3 一併納入：近於 1.3 就後撤/側閃，避免原地不進不退。
        if (nearD < 1.3) {
          const sp = autoMoveSpeed * dt * 0.9;
          let moved = false;
          for (const sa of [angToE + Math.PI / 2, angToE - Math.PI / 2]) {
            const mx = Math.cos(sa) * sp, my = Math.sin(sa) * sp;
            if (canMove(player.x + mx, player.y) && canMove(player.x, player.y + my)) {
              player.x += mx; player.y += my; moved = true; break;
            }
          }
          if (!moved) {
            const bx = Math.cos(angToE + Math.PI) * sp, by = Math.sin(angToE + Math.PI) * sp;
            if (canMove(player.x + bx, player.y) && canMove(player.x, player.y + by)) { player.x += bx; player.y += by; }
          }
        } else if (!settings.stealthMode) {
          // 敵人在攻擊範圍邊緣：朝敵人推進迎擊，確保進入攻擊範圍並命中
          const sp = autoMoveSpeed * dt * 0.8;
          const mx = Math.cos(angToE) * sp, my = Math.sin(angToE) * sp;
          if (canMove(player.x + mx, player.y) && canMove(player.x, player.y + my)) { player.x += mx; player.y += my; }
        }
        return; // 戰鬥優先：本幀不執行路徑跟隨（寶石收集仍由 update() 統一處理）
      }
      combatLockT = 0; // 鎖死逃逸：重置計時，落到下面的尋路邏輯
    }
  } else {
    combatLockT = 0;
  }
  // 即時重算：地形改變（門開/傳送）後，節流最多每 500ms 重新規劃
  if (pendingReplann && (performance.now() - lastReplannTime > 500)) {
    pendingReplann = false;
    lastReplannTime = performance.now();
    if (autoPathIndex < autoPath.length) {
      if (planNextAutoTarget()) return;
    }
  }
  // 到達當前路徑終點：重新規劃（先寶石後終點）
  if (autoPathIndex >= autoPath.length) {
    if (!planNextAutoTarget()) {
      stopAutoPlay();
      return;
    }
  }
  // 自動遊玩也收集寶石；若剛好收集到寶石，立刻重新規劃下一個目標
  const gemsBefore = gemsCollected;
  checkGemCollect();
  if (gemsCollected > gemsBefore) {
    autoAvoidGems.clear(); // v2.8：有實際進展（收集到寶石），清掉卡住黑名單
    if (planNextAutoTarget()) return; // 重新規劃成功，本幀結束
    // 否則繼續走舊路徑（通常是已通關或無路）
  }

  // 幽靈前進
  updateGhost(dt);

  const target = autoPath[autoPathIndex];
  const targetX = target.x + 0.5;
  const targetY = target.y + 0.5;

  const dx = targetX - player.x;
  const dy = targetY - player.y;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const targetAngle = Math.atan2(dy, dx);

  let angleDiff = targetAngle - player.dir;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  // === 卡住檢測（淨位移累積窗口）===
  // 舊邏輯以單幀位移 < 0.02 判定卡住：牆角微震盪時單幀位移常態性略高於 0.02，
  // 計時被反覆歸零，AI 在目標旁慢爬/原地震盪數十秒。改為累積窗口淨位移：
  // 只有「連續一段時間幾乎沒有淨前進」才判定卡住。
  stuckNetX += player.x - stuckLastX;
  stuckNetY += player.y - stuckLastY;
  stuckLastX = player.x;
  stuckLastY = player.y;
  const netDist = Math.hypot(stuckNetX, stuckNetY);
  // 冰面滑行本身緩慢，觸發窗口放寬到 1.0s；一般地面 0.4s
  const stuckWindow = underIceTile() ? 1.0 : 0.4;
  if (netDist < 0.05) {
    stuckTimer += dt;
    if (stuckTimer > stuckWindow) {
      stuckTimer = 0;
      stuckNetX = 0; stuckNetY = 0; // 觸發後歸零，避免下一幀立即又累積
      autoStuckCount++;
      const bx = player.x - Math.cos(player.dir) * 0.12;
      const by = player.y - Math.sin(player.dir) * 0.12;
      if (canMove(bx, by)) { player.x = bx; player.y = by; }
      // 後退位移要併入參考點：否則下一幀累積量含這次後退（0.12≥0.05），
      // 會立刻落入 else 分支把 autoStuckCount 歸零，連續卡住計數永遠無法累積到 3。
      stuckLastX = player.x;
      stuckLastY = player.y;
      // 同目標連續卡住升級：≥3 次把目前路徑最後一格（若非終點）加入黑名單
      if (autoStuckCount >= 3) {
        const li = autoPath.length - 1;
        if (li >= 0) {
          const cell = autoPath[li];
          if (!(cell.x === END.x && cell.y === END.y)) autoAvoidGems.add(cell.y * MAP_W + cell.x);
        }
        autoStuckCount = 0;
      }
      const skip = autoStuckCount >= 2;
      if (planNextAutoTarget(skip)) return; // 重新規劃成功，下一幀繼續
      // v7.1：重規劃失敗時先往附近可行走格挪一步再試一次，避免一次失敗就停止自動遊玩
      let nudged = false;
      for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
        const nx = player.x + dx * 0.3, ny = player.y + dy * 0.3;
        if (canMove(nx, ny)) { player.x = nx; player.y = ny; nudged = true; break; }
      }
      if (nudged && planNextAutoTarget(skip)) return;
      else { stopAutoPlay(); return; }
    }
  } else {
    stuckTimer = 0;
    stuckNetX = 0; stuckNetY = 0;
    // 只有「實質位移」(≥0.3 格) 才重置連續卡住計數；
    // 後退 0.12 後的回彈震盪 (~0.12) 不算數，否則 autoStuckCount 永遠無法累積到 3。
    if (netDist >= 0.3) autoStuckCount = 0;
  }

  // === 到達/通過判斷（多條件，避免卡在門檻上）===
  // 1. 足夠接近（轉彎點要求更貼近格中心，避免斜向切角撞牆）
  // 2. 已通過目標點（移動方向與目標方向相反，且曾經接近）
  const moveDot = (dx * Math.cos(player.dir) + dy * Math.sin(player.dir)) / Math.max(dist, 0.01);
  // v2.6：轉彎點＝路徑上一段方向與下一段方向明顯不同（以路徑段計算，非玩家視角）→
  // 先更貼近格中心再轉向，從格中心出發的斜向移動必在走廊內，根治「轉彎撞牆角卡住」。
  let reachDist = 0.5;
  if (autoPathIndex + 1 < autoPath.length && autoPathIndex >= 1) {
    const prev = autoPath[autoPathIndex - 1];
    const cur = autoPath[autoPathIndex];
    const nxt = autoPath[autoPathIndex + 1];
    const inDir = Math.atan2((cur.y + 0.5) - (prev.y + 0.5), (cur.x + 0.5) - (prev.x + 0.5));
    const outDir = Math.atan2((nxt.y + 0.5) - (cur.y + 0.5), (nxt.x + 0.5) - (cur.x + 0.5));
    let d = outDir - inDir;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) > 0.55) reachDist = 0.35;
  }
  if (dist < reachDist || (dist < 0.9 && moveDot < -0.3)) {
    // 標記已走過的路徑格（逐漸變暗）
    if (pathMarkGrid) {
      const ci = autoPathIndex - 1;
      if (ci >= 0 && autoPath[ci]) {
        pathMarkGrid[autoPath[ci].y * MAP_W + autoPath[ci].x] = 2;
        pathMarkWalked.add(autoPath[ci].y * MAP_W + autoPath[ci].x);
      }
    }
    autoPathIndex++;
    autoStuckCount = 0; // 正常推進路徑段＝局勢已解，重置連續卡住計數
    return; // 本幀不再移動，下一幀用新目標
  }

  // === 前瞻轉向（僅在距離足夠遠時使用，避免接近目標時轉錯方向）===
  let turnAngle = angleDiff;
  if (dist > 0.7 && autoPathIndex + 1 < autoPath.length) {
    const next = autoPath[autoPathIndex + 1];
    const nax = next.x + 0.5 - player.x;
    const nay = next.y + 0.5 - player.y;
    const nextAngle = Math.atan2(nay, nax);
    let nextDiff = nextAngle - player.dir;
    while (nextDiff > Math.PI) nextDiff -= Math.PI * 2;
    while (nextDiff < -Math.PI) nextDiff += Math.PI * 2;
    // 前視方向與目前目標方向差距過大（急轉彎/狹廊）時停用前瞻，
    // 避免側向漂移把玩家帶離走廊貼到牆上（卡牆震盪的根因）
    let dirDiff = nextAngle - angleDiff;
    while (dirDiff > Math.PI) dirDiff -= Math.PI * 2;
    while (dirDiff < -Math.PI) dirDiff += Math.PI * 2;
    // 弱混合（最多30%看向下一點），僅在方向相近時使用
    const blend = Math.abs(dirDiff) < 1.0 ? Math.max(0, (dist - 0.7) / 1.5) * 0.3 : 0;
    turnAngle = angleDiff * (1 - blend) + nextDiff * blend;
  }

  // 快速轉向
  const maxTurn = autoTurnSpeed * dt;
  if (Math.abs(turnAngle) > 0.01) {
    player.dir += Math.sign(turnAngle) * Math.min(Math.abs(turnAngle), maxTurn);
    // v2.7：轉向角歸位（避免長期自動遊玩 dir 累加出 ±π 範圍）
    if (player.dir > Math.PI) player.dir -= Math.PI * 2;
    if (player.dir < -Math.PI) player.dir += Math.PI * 2;
  }

  // === AI 衝刺：玩家前方直線 ≥3 格皆可通行（無牆/門/欄柵）即立刻衝刺加速 ===
  if (dashState.cd <= 0 && dashState.active <= 0 && Math.abs(angleDiff) < 0.5) {
    const cosD = Math.cos(player.dir), sinD = Math.sin(player.dir);
    const mainX = Math.abs(cosD) > Math.abs(sinD);
    const main = mainX ? Math.abs(cosD) : Math.abs(sinD);
    // 僅在朝向近乎筆直（走廊軸向）時衝刺，避免斜向衝刺撞牆
    if (main > 0.85) {
      const sx = Math.sign(cosD) || 1, sy = Math.sign(sinD) || 1;
      let clear = true;
      for (let k = 1; k <= 3; k++) {
        const gx = Math.floor(player.x + (mainX ? sx * k : 0));
        const gy = Math.floor(player.y + (mainX ? 0 : sy * k));
        if (gx < 0 || gy < 0 || gx >= MAP_W || gy >= MAP_H ||
            !(isWalkable(MAP[gy][gx]) || (pfAutoDoors && MAP[gy][gx] === TILE_DOOR))) { clear = false; break; }
      }
      if (clear) { tryDash(); aiDashReplan = true; }
    }
  }

  // === AI 衝刺結束：重算路徑（衝刺可能跳過多個路徑點，直接從新位置規劃到目標）===
  if (aiDashReplan && dashState.active <= 0 && autoPathIndex < autoPath.length) {
    aiDashReplan = false;
    if (planNextAutoTarget(true)) return;
  }

  // 移動：接近目標時減速，防止衝過頭
  if (Math.abs(angleDiff) < 1.2) {
    let speedFactor = Math.abs(angleDiff) < 0.15 ? 1.0 :
                      Math.abs(angleDiff) < 0.4 ? 0.85 :
                      Math.abs(angleDiff) < 0.8 ? 0.6 : 0.4;
    // 接近目標時額外減速
    if (dist < 1.2) speedFactor *= Math.max(0.4, dist / 1.2);
    const moveDist = autoMoveSpeed * dt * speedFactor;
    const mx = Math.cos(player.dir) * moveDist;
    const my = Math.sin(player.dir) * moveDist;
    // v2.7：自動遊玩穿門——尋路視鎖門可走，但物理碰撞把門當牆；
    // 前方移動被鎖門擋住時 AI 直接開門（無需鑰匙），避免斜向接近門無法貼近開門而卡死。
    const doorOpenTargets = [];
    if (!canMove(player.x + mx, player.y)) doorOpenTargets.push([Math.floor(player.x + mx), Math.floor(player.y)]);
    if (!canMove(player.x, player.y + my)) doorOpenTargets.push([Math.floor(player.x), Math.floor(player.y + my)]);
    if (!canMove(player.x + mx, player.y + my)) doorOpenTargets.push([Math.floor(player.x + mx), Math.floor(player.y + my)]);
    for (const [tx, ty] of doorOpenTargets) {
      if (mapAt(tx, ty) === TILE_DOOR &&
          Math.abs(player.x - (tx + 0.5)) < 1.3 && Math.abs(player.y - (ty + 0.5)) < 1.3) {
        MAP[ty][tx] = 0;
        currentMapVersion++;
        pendingReplann = true;
        playDoorOpen();
      }
    }
    // v2.5：自動遊玩同樣套用冰面滑行物理（卡住偵測容忍滑行期的連續位移）
    movePlayerWithSlide(mx, my, dt);
  }
}

function update(dt) {
  if (gameWon || playerDead) return;

  // v2.4：分步教學狀態機推進（不阻擋遊戲操作）
  if (typeof updateStepTutorial === 'function') updateStepTutorial();

  // === 敵人更新（兩種模式都運作） ===
  updateEnemies(dt);

  // === 計時器 ===
  if (attackCooldown > 0) attackCooldown -= dt;
  if (shootCooldown > 0) shootCooldown -= dt;
  if (attackAnim > 0) attackAnim -= dt;
  if (invulnTimer > 0) invulnTimer -= dt;
  if (damageFlash > 0) damageFlash -= dt;
  if (checkDoors._toastCd > 0) checkDoors._toastCd -= dt;
  if (buffs.speed > 0) { buffs.speed -= dt; if (buffs.speed <= 0) { buffs.speed = 0; updateBuffsHUD(); } }
  if (buffs.invincible > 0) { buffs.invincible -= dt; if (buffs.invincible <= 0) { buffs.invincible = 0; updateBuffsHUD(); } }

  // === 新增系統計時器 ===
  if (shieldImmuneT > 0) { shieldImmuneT -= dt; if (shieldImmuneT <= 0) shieldImmuneT = 0; }
  if (cannonCd > 0) cannonCd -= dt;
  updateCannonTargets(dt);
  if (dashState.cd > 0) { dashState.cd -= dt; if (dashState.cd < 0) dashState.cd = 0; updateDashHUD(); }
  if (comboTimer > 0) { comboTimer -= dt; if (comboTimer <= 0) comboCount = 0; }
  // 地圖卷軸 / 閃電揭露倒數
  if (revealTimer > 0) revealTimer -= dt;
  if (lightningRevealT > 0) lightningRevealT -= dt;
  if (clairTimer > 0) clairTimer -= dt; // v3.3：透視藥水倒數
  // 連擊 HUD：comboCount>=2 顯示，歸零隱藏
  updateComboHUD();
  // 低血心跳：HP<30% 且未暫停時約每秒一次，音量隨缺血量
  if (!paused && !playerDead && !gameWon) {
    const hpPct = player.hp / player.maxHp;
    if (hpPct < 0.3) {
      heartTimer -= dt;
      if (heartTimer <= 0) { heartTimer = 1.0; playHeartbeat((0.3 - hpPct) / 0.3); }
    } else {
      heartTimer = 0;
    }
  }
  // Boss 出現警告倒數
  if (bossWarnPending && bossRef && bossRef.state !== 'dead') {
    bossWarnTimer -= dt;
    if (bossWarnTimer <= 0) {
      bossWarnPending = false;
      triggerBossWarning();
    }
  }
  // 投射物更新
  updateProjectiles(dt);
  // v2.5：血月事件推進（觸發/倒數/結束）；期間暫停晝夜推進
  updateBloodMoon(dt);
  updateMeteorEvent(dt); // v3.0
  updateEclipseEvent(dt); // v3.0
  updateGoblinEvent(dt); // v4.0：寶箱哥布林
  updateGoldRushEvent(dt); // v5.0：豐收光環
  updateGemHunter(dt); // v5.0：寶石獵殺
  updateEndlessWaves(dt); // v4.0：無盡波次
  updateTowerDefense(dt); // v6.0：塔防
  updateEscapeRoom(dt);   // v6.0：密室逃脫
  updateStealth(dt); // v6.0：潛入
  updateHunt(dt);    // v6.0：獵殺
  // 日夜循環推進（血月期間暫停推進，但仍依當前 dayTime 渲染光線）
  if (settings.dayNightCycle && !gameWon && !bloodMoonActive) {
    dayTime = (dayTime + dt / DAY_LENGTH) % 1;
    updateDayNight();
    // 時段切換提示
    if (dayPhaseName !== lastDayPhase) {
      if (lastDayPhase !== null) {
        showFloatText('進入' + dayPhaseName, dayPhaseName === '夜晚' ? '#9ad' : '#fd6');
      }
      lastDayPhase = dayPhaseName;
    }
  }
  // v3.0：日蝕期間環境光下降 40%（疊加在日夜循環之上）
  if (eclipseActive) ambientMult *= 0.6;
  // 學習模式：記錄玩家走過的格子
  if (settings.learningMode && !autoPlay) {
    const ccx = Math.floor(player.x), ccy = Math.floor(player.y);
    const last = learningPath[learningPath.length - 1];
    if (!last || last.x !== ccx || last.y !== ccy) {
      learningPath.push({ x: ccx, y: ccy });
    }
  }

  // === 視覺反饋 ===
  // v2.4：使用上方快取的 DOM 參照，取代每幀 getElementById
  dmgVigEl.classList.toggle('flash', (settings.screenEffects !== false) && damageFlash > 0);
  attackSwingEl.style.opacity = attackAnim > 0 ? (attackAnim / 0.2) * 0.7 : 0;

  // 傳送點觸發（兩種模式皆適用）
  checkTeleporters(dt);

  // 自動遊玩模式
  if (autoPlay) {
    // 檢測手動輸入，中斷自動遊玩
    const manualInput = keys['w'] || keys['a'] || keys['s'] || keys['d'] ||
                        keys['arrowup'] || keys['arrowdown'] || keys['arrowleft'] || keys['arrowright'] ||
                        touch.joystickId !== null;
    if (manualInput) {
      stopAutoPlay();
    } else {
      updateAutoPlay(dt);
      // 自動遊玩收集（無敵，不踩陷阱傷害）
      checkGemCollect();
      updateCrumbleTiles(dt); // v2.5：崩落地板同樣推進（碎裂觸發安全撤離+重算路徑）
      checkKeys();
      checkItems();
      checkDoors();
      // 勝利判定（v7.0：四新模式勝敗僅由各自 update 函式判定，通用 END 判定不介入）
      const newModeActive = settings.towerDefense || settings.escapeRoom || settings.stealthMode || settings.huntMode;
      const distToEnd = Math.sqrt((player.x - END.x) ** 2 + (player.y - END.y) ** 2);
      if (!newModeActive && distToEnd < 0.6) {
        // v3.1：若還有未收集寶石，先去收寶石而非直接通關。
        // 全部黑名單/不可達的寶石才放棄（planNextAutoTarget 內已會清空黑名單重試）。
        const gemsLeft = gems.some(g => !g.collected);
        if (gemsLeft && planNextAutoTarget(true)) {
          return; // 還有寶石要收，重新規劃路徑
        }
        gameWon = true;
        playWin();
        wonByAuto = true;
        stopAutoPlay();
        showWinScreen();
      }
      return;
    }
  }

  let move = 0, strafe = 0, rot = 0;
  const running = keys['shift'] || touch.run;
  // 蹲下 ×0.5；天氣：雨 ×0.9、暴風雨 ×0.85
  let envMult = 1.0;
  if (settings.weather === 'rain') envMult = 0.9;
  else if (settings.weather === 'storm') envMult = 0.85;
  else if (settings.weather === 'snow') envMult = 0.92; // 雪地略滑
  else if (settings.weather === 'sand') envMult = 0.8;  // 沙塵中步履蹣跚
  const crouchMult = crouching ? 0.5 : 1.0;
  // v4.0：積水地形——一般踏入減速 0.5×；蹲下潛行穿過積水為 0.75×（不與蹲下減速疊乘）
  const mireMult = underMireTile() ? (crouching ? 0.75 : 0.5) : 1.0;
  // v5.0：加速地板——腳下 ×1.55（與積水互斥：一格只能是一種地板；不影響蹲下/天氣/增益疊乘）
  const boostMult = underBoostTile() ? 1.55 : 1.0;
  const baseSpeedMult = (buffs.speed > 0 ? 1.5 : 1.0) * envMult;
  const speedMult = baseSpeedMult * (underMireTile() ? mireMult : crouchMult) * boostMult;
  const speed = (running ? player.moveSpeed * 1.8 : player.moveSpeed) * speedMult * dt;
  const rs = player.rotSpeed * dt;

  // 鍵盤
  if (keys['w'] || keys['arrowup']) move += 1;
  if (keys['s'] || keys['arrowdown']) move -= 1;
  if (keys['a']) strafe -= 1;
  if (keys['d']) strafe += 1;
  if (keys['arrowleft']) rot -= 1;
  if (keys['arrowright']) rot += 1;

  // 觸控搖桿 (joyY 負=向前，joyX 正=右側移)
  if (touch.joystickId !== null) {
    move += -touch.joyY;
    strafe += touch.joyX;
  }

  // 限制移動量
  if (move > 1) move = 1;
  if (move < -1) move = -1;
  if (strafe > 1) strafe = 1;
  if (strafe < -1) strafe = -1;

  player.dir += rot * rs;

  let dx, dy, movedDist;
  // 衝刺中：沿衝刺方向高速前進（距離制，撞牆立即停止）
  if (dashState.active > 0) {
    dashState.active -= dt;
    const dashSpeed = DASH_DIST / DASH_TIME;
    const step = Math.min(dashSpeed * dt, dashState.dist);
    dashState.dist -= step;
    dx = dashState.dirX * step;
    dy = dashState.dirY * step;
    // 殘影粒子
    dashState.trailT -= dt;
    if (dashState.trailT <= 0) {
      dashState.trailT = 0.03;
      spawnParticle(player.x, player.y, 0.4, 0, 0, 0.5, 0.3, [150,200,255], 2);
    }
    // 撞牆立即停止：整體位移檢查，前方被擋就結束衝刺
    const nx = player.x + dx, ny = player.y + dy;
    if (canMove(nx, ny)) { player.x = nx; player.y = ny; movedDist = Math.sqrt(dx * dx + dy * dy); }
    else { dashState.active = 0; movedDist = 0; }
    // v2.8：衝刺穿越傷害——對 0.6 範圍內未命中過的敵人造成 15 傷 + 沿衝刺方向輕擊退 0.25 格
    for (const en of enemies) {
      if (en.state === 'dead') continue;
      if (dashHitSet.has(en)) continue;
      if (Math.hypot(en.x - player.x, en.y - player.y) > 0.6) continue;
      dashHitSet.add(en);
      en.hp -= 15;
      en.hitFlash = 0.15;
      const kx = player.x + dashState.dirX * 0.25, ky = player.y + dashState.dirY * 0.25;
      if (enemyCanMove(kx, en.y)) en.x = kx;
      if (enemyCanMove(en.x, ky)) en.y = ky;
      spawnParticle(en.x, en.y, 0.5, dashState.dirX * 1.5, dashState.dirY * 1.5, 1, 0.3, [180, 220, 255], 2);
      if (en.hp <= 0) {
        dashKillCount++; // 衝刺擊殺計數（dash_kill 成就）
        setAchProgress('dash_kill', dashKillCount);
        if (dashKillCount >= 3) unlockAchievement('dash_kill');
        killEnemy(en);
      } else {
        playEnemyHurt(panForEnemy(en));
      }
    }
    stepAccum += movedDist;
    if (dashState.active <= 0) dashHitSet.clear(); // 衝刺結束（計時耗盡或撞牆）：清空本次命中表
  } else {
    dx = Math.cos(player.dir) * move * speed + Math.cos(player.dir + Math.PI/2) * strafe * speed;
    dy = Math.sin(player.dir) * move * speed + Math.sin(player.dir + Math.PI/2) * strafe * speed;

    const oldX = player.x, oldY = player.y;
    // v2.5：移動經過滑行物理函數（冰面 tile 7 套用低摩擦慣性，一般地面行為不變）
    movePlayerWithSlide(dx, dy, dt);
    movedDist = Math.sqrt((player.x - oldX) ** 2 + (player.y - oldY) ** 2);
    stepAccum += movedDist;
  }

  // 撞牆偵測：企圖移動但被阻擋（僅非衝刺移動）
  const attemptedMove = Math.sqrt(dx*dx + dy*dy);
  if (attemptedMove > 0.001 && movedDist < attemptedMove * 0.3) {
    if (shakeTime <= 0) { playWallHit(); }
    shakeTime = shakeDuration;
  }

  // 視角晃動 + 腳步聲
  if (movedDist > 0.0001) {
    bobPhase += movedDist * 6;
    stepTimer -= dt;
    if (stepTimer <= 0) {
      playStep(running);
      stepTimer = running ? 0.25 : 0.4;
    }
  }
  // v4.0：踏入積水行走——每 0.5 秒噴 3 顆水泡粒子（離開積水即重置計時）
  if (underMireTile() && movedDist > 0.0001) {
    mireStepT -= dt;
    if (mireStepT <= 0) {
      mireStepT = 0.5;
      for (let b = 0; b < 3; b++) {
        spawnParticle(player.x + (Math.random() - 0.5) * 0.4, player.y + (Math.random() - 0.5) * 0.4, 0.1,
          (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, 0.6 + Math.random() * 0.4,
          0.6, [120, 180, 210], 2.5);
      }
    }
  } else {
    mireStepT = 0;
  }
  // v5.0：加速地板行走——移動中每 0.4 秒最多噴 1 顆琥珀塵；減少動效設定下完全靜默
  if (underBoostTile() && movedDist > 0.0001) {
    runBoostSteps += movedDist;
    if (!settings.reduceMotion) {
      boostStepT -= dt;
      if (boostStepT <= 0) {
        boostStepT = 0.4;
        spawnParticle(player.x + (Math.random() - 0.5) * 0.3, player.y + (Math.random() - 0.5) * 0.3, 0.15,
          (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0.4,
          0.45, [255, 190, 90], 2);
      }
    }
  } else {
    boostStepT = 0;
  }
  const targetBob = (movedDist > 0.0001 && !settings.reduceMotion) ? Math.sin(bobPhase) * (running ? 0.04 : 0.02) : 0;
  bobOffset += (targetBob - bobOffset) * Math.min(1, dt * 10);

  // 各類收集與互動判定
  checkGemCollect();
  checkTrap();
  updateCrumbleTiles(dt); // v2.5：崩落地板倒數推進
  checkKeys();
  checkDoors();
  checkItems();

  // 勝利判定：到達終點（v4.0：無盡模式不判定通關；v5.0：寶石獵殺不判定 END）
  if (!gameWon && !playerDead && !settings.endlessMode && !settings.gemHunter && !settings.towerDefense && !settings.escapeRoom && !settings.stealthMode && !settings.huntMode) {
    const distToEnd = Math.sqrt((player.x - END.x) ** 2 + (player.y - END.y) ** 2);
    if (distToEnd < 0.6) {
      gameWon = true;
      playWin();
      showWinScreen();
    }
  }

  // 正規化朝向角度
  player.dir = player.dir % (Math.PI * 2);
  if (player.dir < 0) player.dir += Math.PI * 2;
}

// 寶石收集：距離 < 0.5
function checkGemCollect() {
  for (const gem of gems) {
    if (gem.collected) continue;
    const d = Math.sqrt((player.x - gem.x) ** 2 + (player.y - gem.y) ** 2);
    if (d < 0.5) {
      gem.collected = true;
      gemsCollected++;
      // v5.0：寶石獵殺——每顆 +1 分；60 秒滑動視窗連收達 15 解 hunter_combo
      if (settings.gemHunter) {
        gemHunterScore++;
        gemHunterCombo++;
        gemHunterComboWinT = 60;
        if (gemHunterCombo >= 15) unlockAchievement('hunter_combo');
      }
      // v3.3：寶石雷達——單局收集 20 顆
      if (gemsCollected >= 20) unlockAchievement('gem_scout');
      spawnGemBurst(gem);
      playCollect();
      updateGemHUD();
      gainXP(5);
      // 每收集 3 顆寶石：記錄目前位置為檢查點
      if (gemsCollected % 3 === 0) {
        checkpoint = { x: player.x, y: player.y };
        showFloatText('寶石檢查點已儲存', '#4ff');
      }
      // HUD 計數放大動畫
      const gh = document.getElementById('gem-hud');
      gh.classList.remove('pop');
      void gh.offsetWidth;
      gh.classList.add('pop');
      unlockAchievement('first_gem');
    }
  }
}

// 陷阱傷害：站在尖刺格上
function checkTrap() {
  const cx = Math.floor(player.x), cy = Math.floor(player.y);
  if (mapAt(cx, cy) === TILE_SPIKE) {
    if (invulnTimer <= 0) {
      // 只有真的扣到血（非護盾吸收/非無敵）才進入無敵幀並播放陷阱聲
      const dealt = damagePlayer(15, '尖刺陷阱');
      if (dealt) {
        invulnTimer = 1.0; // 1 秒無敵
        playTrap();
      }
    }
  }
}
