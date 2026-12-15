// --- 生命值 HUD ---
function updateHpHUD() {
  const pct = Math.max(0, player.hp / player.maxHp);
  const bar = document.getElementById('hp-bar-inner');
  bar.style.width = (pct * 100) + '%';
  bar.classList.toggle('low', pct <= 0.3);
  document.getElementById('hp-hud').classList.toggle('low-hp', pct <= 0.3);
  document.getElementById('hp-text').textContent = Math.max(0, Math.ceil(player.hp));
}

// --- 鑰匙 HUD ---
function updateKeyHUD() {
  const hud = document.getElementById('key-hud');
  document.getElementById('key-count').textContent = keyCount;
  hud.style.display = keyCount > 0 ? 'flex' : 'none';
}

// --- 增益 HUD ---
// v3.3：增益 HUD——rebuild 僅在作用組合變化時；殘秒由 updateBuffsHUDTick 每 0.1s 更新文字節點
let _buffsLastSig = '';
let _buffsTickT = 0;
function _buffsSignature() {
  let sig = '';
  if (buffs.invincible > 0) sig += 'I';
  if (buffs.speed > 0) sig += 'S';
  if (buffs.warhorn > 0) sig += 'W'; // v5.0
  if (shieldActive) sig += 'H';
  if (buffs.charm) sig += 'C';
  return sig;
}
function updateBuffsHUD() {
  const container = buffsHudEl;
  if (!container) return;
  let html = '';
  if (buffs.invincible > 0) {
    html += `<div class="buff-chip" data-buff="invincible" style="border-color:#fd4;color:#fd4;"><span class="buff-icon" style="background:#fd4;"></span>無敵 <span class="buff-time">${buffs.invincible.toFixed(1)}</span>s</div>`;
  }
  if (buffs.speed > 0) {
    html += `<div class="buff-chip" data-buff="speed" style="border-color:#48f;color:#6af;"><span class="buff-icon" style="background:#48f;"></span>加速 <span class="buff-time">${buffs.speed.toFixed(1)}</span>s</div>`;
  }
  if (shieldActive) {
    html += `<div class="buff-chip" data-buff="shield" style="border-color:#cdf;color:#cdf;"><span class="buff-icon" style="background:#cdf;"></span>護盾</div>`;
  }
  if (buffs.charm) {
    html += `<div class="buff-chip" data-buff="charm" style="border-color:#7f8;color:#7f8;"><span class="buff-icon" style="background:#7f8;"></span>護符備用</div>`;
  }
  if (buffs.warhorn > 0) {
    // v5.0：戰爭號角——沿用既有 buff 格（buff-chip），不新增圖示
    html += `<div class="buff-chip" data-buff="warhorn" style="border-color:#fa4;color:#fa4;"><span class="buff-icon" style="background:#fa4;"></span>戰爭號角 <span class="buff-time">${buffs.warhorn.toFixed(1)}</span>s</div>`;
  }
  container.innerHTML = html;
  _buffsLastSig = _buffsSignature();
}
// v3.3：每幀呼叫——組合變化才 rebuild，否則 0.1s 節流更新殘秒文字（不動 innerHTML）
function updateBuffsHUDTick(dt) {
  const container = buffsHudEl;
  if (!container) return;
  const sig = _buffsSignature();
  if (sig !== _buffsLastSig) { updateBuffsHUD(); return; }
  if (sig === '') return;
  _buffsTickT -= dt;
  if (_buffsTickT > 0) return;
  _buffsTickT = 0.1;
  const invEl = container.querySelector('[data-buff="invincible"] .buff-time');
  if (invEl) invEl.textContent = buffs.invincible.toFixed(1);
  const spdEl = container.querySelector('[data-buff="speed"] .buff-time');
  if (spdEl) spdEl.textContent = buffs.speed.toFixed(1);
  const whEl = container.querySelector('[data-buff="warhorn"] .buff-time'); // v5.0
  if (whEl) whEl.textContent = buffs.warhorn.toFixed(1);
}

// --- 等級 / XP HUD ---
function updateLevelHUD() {
  const bar = document.getElementById('xp-bar-inner');
  if (!bar) return;
  const need = runXP.level * 50;
  const pct = Math.min(1, runXP.xp / need);
  bar.style.width = (pct * 100) + '%';
  const lv = document.getElementById('level-text');
  if (lv) lv.textContent = '等級 ' + runXP.level;
}

// --- 衝刺冷卻 HUD ---
function updateDashHUD() {
  const el = document.getElementById('dash-hud');
  if (!el) return;
  if (dashState.cd > 0) {
    el.classList.add('cooling');
    el.textContent = '衝刺 ' + dashState.cd.toFixed(1);
  } else {
    el.classList.remove('cooling');
    el.textContent = '衝刺就緒';
  }
}

// --- 連擊 HUD（JS 建立元素，定位於 HUD 區） ---
function updateComboHUD() {
  if (!comboHudEl) {
    comboHudEl = document.getElementById('combo-hud');
    if (!comboHudEl) {
      comboHudEl = document.createElement('div');
      comboHudEl.id = 'combo-hud';
      comboHudEl.style.position = 'fixed';
      comboHudEl.style.top = 'calc(140px + env(safe-area-inset-top))';
      comboHudEl.style.left = '8px';
      comboHudEl.style.fontFamily = 'monospace';
      comboHudEl.style.fontSize = '18px';
      comboHudEl.style.color = '#ffd24a';
      comboHudEl.style.textShadow = '0 0 6px rgba(0,0,0,0.8)';
      comboHudEl.style.zIndex = '30';
      comboHudEl.style.display = 'none';
      document.body.appendChild(comboHudEl);
    }
  }
  if (comboCount >= 2) {
    comboHudEl.textContent = '連擊 ' + comboCount;
    comboHudEl.style.display = 'block';
  } else {
    comboHudEl.style.display = 'none';
  }
}

// --- 彈藥 HUD ---
function updateAmmoHUD() {
  const el = document.getElementById('ammo-hud');
  if (!el) return;
  el.style.display = playerAmmo > 0 ? 'flex' : 'none';
  el.textContent = '能量彈 x' + playerAmmo;
}

// --- Boss HP 條 HUD ---
// v3.3：updateBossHUD 狀態快取——僅在有 Boss↔無 Boss、血量跨 1% 閾時寫 DOM，避免每幀 layout
let _bossHudActive = false;
let _bossHudLastPct = -1;
function updateBossHUD() {
  const el = bossHudEl;
  if (!el) return;
  const hasBoss = !!(bossRef && bossRef.state !== 'dead');
  if (hasBoss) {
    const pct = Math.max(0, bossRef.hp / bossRef.maxHp);
    const pctBucket = Math.round(pct * 100);
    if (!_bossHudActive) {
      el.style.display = 'block';
      document.body.classList.add('boss-active');
      _bossHudActive = true;
      _bossHudLastPct = -1; // 新 Boss 強制重寫一次寬度
    }
    if (pctBucket !== _bossHudLastPct && bossBarInnerEl) {
      bossBarInnerEl.style.width = (pct * 100) + '%';
      _bossHudLastPct = pctBucket;
    }
  } else {
    if (_bossHudActive) {
      el.style.display = 'none';
      document.body.classList.remove('boss-active');
      _bossHudActive = false;
      _bossHudLastPct = -1;
    }
  }
}

// --- 提示訊息 ---
let toastTimeout = null;
// v5.1：倍速切換提示
function showSpeedToast() {
  try { showToast('速度 ' + gameSpeedMult + 'x'); } catch (e) {}
}

function showToast(msg) {  const el = document.getElementById('toast-msg');
  el.textContent = msg;
  el.classList.add('show');
  if (toastTimeout) clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove('show'), settings.toastDuration || 1500);
}

// --- 浮動文字（升級 / 時段切換等） ---
function showFloatText(text, color) {
  const layer = document.getElementById('float-text-layer');
  if (!layer) { showToast(text); return; }
  // v3.0 節流：最多同時 4 條浮層，超過則移除最舊，避免事件連發時堆疊
  while (layer.children.length >= 4) layer.firstElementChild && layer.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'float-text';
  el.textContent = text;
  if (color) el.style.color = color;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 1700);
}

// --- Boss 出現警告（畫面頓一下 + 警告文字） ---
let bossWarned = false;
function triggerBossWarning() {
  const el = document.getElementById('boss-warning');
  if (!el) return;
  el.classList.remove('show');
  void el.offsetWidth; // 重啟動畫
  el.classList.add('show');
  // 短暫畫面定格
  if (!settings.reduceMotion) {
    shakeTime = Math.max(shakeTime, 0.5);
  }
  playBossWarning();
}
function playBossWarning() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  // 低沉雙音警告
  [110, 98].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, now + idx * 0.35);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.35 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.35 + 0.32);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.35); osc.stop(now + idx * 0.35 + 0.35);
    cleanupOnEnded(osc, [gain]);
  });
}
