// --- 玩家受傷（處理護盾/無敵/無敵時間）；回傳是否真的造成傷害 ---
let lastDamageCause = '未知';
function damagePlayer(amount, cause) {
  if (playerDead || gameWon) return false;
  if (autoPlay) return false;           // 自動遊玩無敵
  if (buffs.invincible > 0) return false; // 無敵星
  if (invulnTimer > 0) return false;     // 陷阱無敵幀
  // v2.4：上方 autoPlay 已提早 return，此行原「AI 自動開護盾」為永不執行的死碼（AI 護盾實際在 updateAutoPlay），移除
  if (shieldImmuneT > 0) return false;   // 護盾道具：5 秒免疫
  if (shieldActive) {               // 舊護盾吸收（相容）
    shieldActive = false;
    playItemPickup('shield');
    updateBuffsHUD();
    return false;
  }
  // v2.5：護符——扣血前自動消耗，無敵 2 秒並回滿視覺（不計入 runDamaged）
  if (buffs.charm) {
    buffs.charm = false;
    invulnTimer = Math.max(invulnTimer, 2);
    playItemPickup('star');
    spawnParticle(player.x, player.y, 0.6, 0, 0, 1.5, 0.5, [120, 255, 180], 3);
    showToast('護符發動！無敵 2 秒！');
    updateBuffsHUD();
    return false;
  }
  if (cause) lastDamageCause = cause;
  player.hp -= amount;
  runDamaged = true;
  damageFlash = 0.4;
  triggerDamageDirection(); // v3.3：記錄受擊方向，觸發邊緣弧形暗角
  // Boss 戰進行中且真的扣血 → 記錄（用於「毫髮無傷擊殺 Boss」成就判定）
  if (bossRef && bossRef.state !== 'dead') bossHitTaken = true;
  playPlayerHurt();
  if (navigator.vibrate) { try { navigator.vibrate(80); } catch (e) {} }
  updateHpHUD();
  if (player.hp <= 0) {
    player.hp = 0;
    die();
  }
  return true;
}

// --- 死亡 ---
function die() {
  gameElapsed = (performance.now() - gameStartTime) / 1000;
  // v3.0：一命模式——死亡即結算，不顯示復活/重試，直接回主選單並更新統計
  if (settings.hardcore) {
    playerDead = true;
    stopAutoPlay();
    recordRunEnd(false);
    saveStats();
    returnToMainMenu();
    return;
  }
  // 寶石檢查點：若存在且可行走，立即從檢查點復活（不進死亡畫面）
  if (checkpoint && isWalkable(mapAt(Math.floor(checkpoint.x), Math.floor(checkpoint.y)))) {
    playerDead = false;
    player.hp = player.maxHp;
    player.x = checkpoint.x;
    player.y = checkpoint.y;
    invulnTimer = 1.5;
    clearProjectiles(); // v2.5：投射物池清空
    updateHpHUD();
    showToast('已從寶石檢查點重生');
    return;
  }
  // 否則原重生邏輯：進死亡畫面
  playerDead = true;
  stopAutoPlay();
  recordRunEnd(false);
  // 死亡摘要 DOM（由 UI 代理建立，可能尚未存在；逐一防護填入）
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setTxt('death-cause', lastDamageCause);
  setTxt('death-time', formatTime(gameElapsed));
  setTxt('death-kills', String(runKills));
  setTxt('death-gems', `${gemsCollected} / ${gemsTotal}`);
  let html = `死亡原因 <span style="color:#f88;">${lastDamageCause}</span><br>`;
  html += `存活時間 <span style="color:#f88;">${formatTime(gameElapsed)}</span><br>`;
  html += `達到等級 <span style="color:#6fd;">Lv.${runXP.level}</span><br>`;
  html += `擊殺敵人 <span style="color:#fa5;">${runKills}</span><br>`;
  html += `收集寶石 <span style="color:#4ff;">${gemsCollected}</span> / ${gemsTotal}`;
  document.getElementById('death-stats').innerHTML = html;
  document.getElementById('death-screen').style.display = 'flex';
  clearKeys();
  if (document.pointerLockElement) document.exitPointerLock();
  // v2.4：死亡畫面關閉環境雨聲（否則雨聲會延續到死亡畫面）
  if (typeof stopRainSound === 'function') stopRainSound();
}

// ============================================================
//  粒子系統
// ============================================================
function spawnParticle(x, y, z, vx, vy, vz, life, color, size) {
  // v2.5：寫入環狀池游標位置；活躍數達 particleLimit 時游標所指即最老粒子，直接覆寫
  const p = particles[particleCursor];
  p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
  p.life = life; p.maxLife = life; p.color = color; p.size = size; p.active = true;
  particleCursor = (particleCursor + 1) % PARTICLE_POOL_SIZE;
  if (particleActive < particleLimit) particleActive++;
}

// 寶石收集爆發
function spawnGemBurst(gem) {
  for (let i = 0; i < 14; i++) {
    const angle = Math.random() * Math.PI * 2;
    const spd = 0.5 + Math.random() * 1.2;
    spawnParticle(
      gem.x, gem.y, 0.4 + Math.random() * 0.3,
      Math.cos(angle) * spd, Math.sin(angle) * spd, (Math.random() - 0.3) * 1.5,
      0.5 + Math.random() * 0.3,
      [80, 255, 255],
      2 + Math.random() * 2
    );
  }
}

// 終點金色光塵（每幀機率生成）
function spawnEndDust() {
  spawnParticle(
    END.x + (Math.random() - 0.5) * 0.6,
    END.y + (Math.random() - 0.5) * 0.6,
    0.1,
    (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2,
    0.4 + Math.random() * 0.5,
    1.5 + Math.random(),
    [255, 210, 80],
    1.5 + Math.random() * 1.5
  );
}

function updateParticles(dt) {
  // v2.5：遍歷整個預配置池，死亡粒子標 active=false（不 splice、不配置）
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    const p = particles[i];
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) { p.active = false; if (particleActive > 0) particleActive--; continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= (1 - dt * 0.5);
    p.vy *= (1 - dt * 0.5);
  }
}
