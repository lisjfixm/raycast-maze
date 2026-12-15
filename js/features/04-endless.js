// ============================================================
// v4.0：無盡波次模式
//  每 15 秒一波；波次 N 生成 3+N 隻敵人（pool 隨波次開放）；
//  每 3 波升一級基礎 HP；15 波後 HP 鎖頂、數量封頂 20 隻。
// ============================================================
let endlessWave = 0;
let endlessWaveT = 0;
function startEndlessWaves() {
  endlessWave = 0;
  endlessWaveT = 4; // 開局 4 秒後第一波
  enemies = [];
  if (!autoPlay) showToast('無盡模式開始——存活越久越好！');
}
function updateEndlessWaves(dt) {
  if (!settings.endlessMode) return;
  if (!gameStarted || gameWon || playerDead || paused) return;
  endlessWaveT -= dt;
  if (endlessWaveT > 0) return;
  endlessWaveT = 15;
  endlessWave++;
  // v5.0：#endless-wave-chip 由 UI 代理建立；波次變化時寫「第 N 波」，元素尚未存在就跳過
  const waveChipEl = document.getElementById('endless-wave-chip');
  if (waveChipEl) waveChipEl.textContent = '第 ' + endlessWave + ' 波';
  // 數量：波次 N = 3+N；15 波後每波 +2 封頂 20
  let count;
  if (endlessWave <= 15) count = 3 + endlessWave;
  else count = Math.min(20, 18 + (endlessWave - 15) * 2);
  // HP 等級：每 3 波 +1，15 波後鎖頂（5 級）
  const hpLvl = Math.min(5, Math.floor(endlessWave / 3));
  const hpMult = 1 + hpLvl * 0.5;
  // 敵人池隨波次開放
  const pool = ['patrol', 'chaser'];
  if (endlessWave >= 3) pool.push('shooter');
  if (endlessWave >= 5) pool.push('swarm', 'bomber');
  if (endlessWave >= 8) pool.push('tank', 'lurker');
  if (endlessWave >= 12) pool.push('splitter', 'echo');
  // 在遠離玩家的可行走格生成
  let spawned = 0;
  for (let tries = 0; tries < count * 6 && spawned < count; tries++) {
    const cx = 1 + Math.floor(Math.random() * (MAP_W - 2));
    const cy = 1 + Math.floor(Math.random() * (MAP_H - 2));
    if (!isWalkable(MAP[cy][cx])) continue;
    if (Math.hypot(cx + 0.5 - player.x, cy + 0.5 - player.y) < 6) continue;
    const type = pool[Math.floor(Math.random() * pool.length)];
    const e = makeEnemyOfType(type, { x: cx, y: cy });
    e.hp = e.maxHp = Math.max(1, Math.round(e.hp * hpMult));
    e.state = 'chase';
    enemies.push(e);
    spawned++;
  }
  if (!autoPlay) showToast('第 ' + endlessWave + ' 波來襲！');
  if (endlessWave === 5) unlockAchievement('endless_5');
  if (endlessWave === 10) unlockAchievement('endless_10');
}
