function canMove(nx, ny) {
  const r = player.radius;
  return isWalkable(mapAt(Math.floor(nx - r), Math.floor(ny - r))) &&
         isWalkable(mapAt(Math.floor(nx + r), Math.floor(ny - r))) &&
         isWalkable(mapAt(Math.floor(nx - r), Math.floor(ny + r))) &&
         isWalkable(mapAt(Math.floor(nx + r), Math.floor(ny + r)));
}

// ============================================================
//  v2.5：冰面滑行物理（tile 7）
//  腳下是冰面時摩擦極低（≈0.92 慣性）：輸入力小、鬆開按鍵仍會滑行一段；
//  離開冰面立刻歸零慣性、恢復正常物理。手動與自動遊玩共用同一套移動。
// ============================================================
let slideVX = 0, slideVY = 0;   // 滑行慣性速度（格/秒）
let iceSlideParticleT = 0;       // v2.8：冰面滑行冰屑粒子生成計時（秒）
function underIceTile() { return isIceTile(mapAt(Math.floor(player.x), Math.floor(player.y))); }
// v4.0：積水地形輔助
let mireStepT = 0;               // 踏入積水的水泡粒子計時（秒）
let boostStepT = 0;            // v5.0：加速地板腳下塵粒子計時（秒）
function underMireTile() { return isMireTile(mapAt(Math.floor(player.x), Math.floor(player.y))); }
function movePlayerWithSlide(desiredDx, desiredDy, dt) {
  if (underIceTile() && dashState.active <= 0) {
    // 冰面：期望位移換算速度目標，小加速度疊加（起步慢），摩擦衰減保留慣性
    const targetVX = desiredDx / dt;
    const targetVY = desiredDy / dt;
    const accel = 0.16; // 冰面起步加速度係數（越小越難加速、越滑）
    slideVX += (targetVX - slideVX) * accel;
    slideVY += (targetVY - slideVY) * accel;
    const fric = Math.pow(0.92, dt * 60); // ≈0.92 慣性：鬆開按鍵仍滑行
    slideVX *= fric; slideVY *= fric;
    // 速度上限（避免單向無限加速）
    const sp = Math.hypot(slideVX, slideVY);
    const maxSp = player.moveSpeed * 2.4;
    if (sp > maxSp) { slideVX *= maxSp / sp; slideVY *= maxSp / sp; }
    const ix = slideVX * dt, iy = slideVY * dt;
    if (canMove(player.x + ix, player.y)) player.x += ix; else slideVX *= 0.3;
    if (canMove(player.x, player.y + iy)) player.y += iy; else slideVY *= 0.3;
    // v2.5：累計冰面滑行距離（ice_runner 成就：滿 50 步解鎖）
    iceSlideDist += Math.hypot(ix, iy);
    if (iceSlideDist >= 50) unlockAchievement('ice_runner');
    // v2.8：滑行速度 > 0.15 時每 0.08s 在腳下噴藍白冰屑（逆滑行方向小速度，像刮地碎冰）
    if (Math.hypot(slideVX, slideVY) > 0.15) {
      iceSlideParticleT += dt;
      if (iceSlideParticleT >= 0.08) {
        iceSlideParticleT = 0;
        spawnParticle(player.x, player.y, 0.12,
          -slideVX * 0.12 + (Math.random() - 0.5) * 0.3,
          -slideVY * 0.12 + (Math.random() - 0.5) * 0.3,
          0.25, 0.35, [190, 225, 255], 1.5);
      }
    } else {
      iceSlideParticleT = 0;
    }
  } else {
    // 一般地面：立刻歸零慣性，直接位移（行為與改動前完全一致）
    slideVX = 0; slideVY = 0;
    if (canMove(player.x + desiredDx, player.y)) player.x += desiredDx;
    if (canMove(player.x, player.y + desiredDy)) player.y += desiredDy;
  }
}

// ============================================================
//  音效系統（Web Audio API 程序生成）
// ============================================================
let audioCtx = null;
let masterGain = null;
// v2.4：音效分軌 —— musicGain（BGM）/ sfxGain（所有 play* 音效）/ envGain（雨聲等環境音）
let musicGain = null;
let sfxGain = null;
let envGain = null;

function initAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  try {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = settings.soundOn ? 0.5 : 0;
    masterGain.connect(audioCtx.destination);
    // 三條分軌掛在 masterGain 下游，各自再乘上使用者音量
    musicGain = audioCtx.createGain(); musicGain.gain.value = settings.musicVol;
    sfxGain = audioCtx.createGain();   sfxGain.gain.value = settings.sfxVol;
    envGain = audioCtx.createGain();   envGain.gain.value = settings.envVol;
    musicGain.connect(masterGain);
    sfxGain.connect(masterGain);
    envGain.connect(masterGain);
  } catch (e) { audioCtx = null; }
}

// 套用音效開關到主音量（同時重刷三條分軌音量）
function applySoundVolume() {
  if (!masterGain) return;
  masterGain.gain.value = settings.soundOn ? 0.5 : 0;
  if (musicGain) musicGain.gain.value = settings.musicVol;
  if (sfxGain)   sfxGain.gain.value   = settings.sfxVol;
  if (envGain)   envGain.gain.value   = settings.envVol;
}

// 音效節點結束後主動斷開，避免殘留連線
function cleanupOnEnded(node, nodes) {
  node.onended = () => {
    try {
      node.disconnect();
      for (const n of nodes) n.disconnect();
    } catch (e) {}
  };
}

// 腳步聲：低頻短雜訊
function playStep(running) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const dur = running ? 0.08 : 0.06;
  const bufferSize = Math.floor(audioCtx.sampleRate * dur);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 2);
  }
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = running ? 400 : 250;
  const gain = audioCtx.createGain();
  gain.gain.value = running ? 0.12 : 0.08;
  src.connect(filter); filter.connect(gain); gain.connect(sfxGain);
  src.start();
  cleanupOnEnded(src, [filter, gain]);
}

// 撞牆聲：低頻叩擊
function playWallHit() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(120, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(60, audioCtx.currentTime + 0.1);
  gain.gain.setValueAtTime(0.25, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.12);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(); osc.stop(audioCtx.currentTime + 0.13);
  cleanupOnEnded(osc, [gain]);
}

// 收集聲：上升音調叮聲
function playCollect() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  [600, 1200].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.07);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.07);
    gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.07 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.15);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.07); osc.stop(now + idx * 0.07 + 0.16);
    cleanupOnEnded(osc, [gain]);
  });
}

// 勝利聲：C-E-G 和聲
function playWin() {
  if (!audioCtx || !settings.soundOn) return;
  const now = audioCtx.currentTime;
  const freqs = [261.63, 329.63, 392.0]; // C4 E4 G4
  freqs.forEach(freq => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.18, now + 0.1);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now); osc.stop(now + 0.65);
    cleanupOnEnded(osc, [gain]);
  });
}

// 按鈕點擊聲
function playClick() {
  if (!audioCtx || !settings.soundOn) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(800, now);
  osc.frequency.exponentialRampToValueAtTime(400, now + 0.05);
  gain.gain.setValueAtTime(0.08, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.07);
  cleanupOnEnded(osc, [gain]);
}

// 按鈕 Hover 輕微高頻短音（與 playClick 區分）
let lastHoverSound = 0;
function playHover() {
  if (!audioCtx || !settings.soundOn) return;
  const nowT = performance.now();
  if (nowT - lastHoverSound < 90) return; // 節流，避免連發刺耳
  lastHoverSound = nowT;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(1300, now);
  osc.frequency.exponentialRampToValueAtTime(1600, now + 0.03);
  gain.gain.setValueAtTime(0.035, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.05);
  cleanupOnEnded(osc, [gain]);
}

// 通用雜音爆發（揮砍/命中/受傷用）
// 立體聲定位：pan 範圍 -1(左) ~ 1(右)；不支援 StereoPanner 則直連主音量
function connectWithPan(sourceOut, pan) {
  if (pan === undefined || pan === 0 || !audioCtx.createStereoPanner) {
    sourceOut.connect(sfxGain);
    return;
  }
  const panner = audioCtx.createStereoPanner();
  panner.pan.value = Math.max(-1, Math.min(1, pan));
  sourceOut.connect(panner);
  panner.connect(sfxGain);
}
// 依敵人相對玩家方位計算 pan（-1~1）
function panForEnemy(e) {
  if (!e) return 0;
  const dx = e.x - player.x, dy = e.y - player.y;
  const rightX = Math.cos(player.dir + Math.PI / 2), rightY = Math.sin(player.dir + Math.PI / 2);
  const side = dx * rightX + dy * rightY;
  const dist = Math.sqrt(dx * dx + dy * dy) || 1;
  return Math.max(-1, Math.min(1, side / dist));
}
// 低血心跳：低沉雙跳，strength 0~1 控制音量
function playHeartbeat(strength) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  [0, 0.18].forEach((off) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(60, now + off);
    gain.gain.setValueAtTime(0.0001, now + off);
    gain.gain.exponentialRampToValueAtTime(0.14 * strength, now + off + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.14);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + off); osc.stop(now + off + 0.16);
    cleanupOnEnded(osc, [gain]);
  });
}
function noiseBurst(freq, dur, vol, type, pan) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const bufferSize = Math.floor(audioCtx.sampleRate * dur);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
  const src = audioCtx.createBufferSource();
  src.buffer = buffer;
  const filter = audioCtx.createBiquadFilter();
  filter.type = type || 'bandpass';
  filter.frequency.value = freq;
  const gain = audioCtx.createGain();
  gain.gain.value = vol;
  src.connect(filter); filter.connect(gain); connectWithPan(gain, pan);
  src.start();
  cleanupOnEnded(src, [filter, gain]);
}

// 攻擊揮砍：快速空氣劃過聲
function playSwing() {
  noiseBurst(1800, 0.12, 0.18, 'highpass');
}

// 命中敵人：鈍擊
function playHit() {
  if (!audioCtx || !settings.soundOn || paused) return;
  noiseBurst(300, 0.12, 0.25, 'lowpass');
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(200, now);
  osc.frequency.exponentialRampToValueAtTime(80, now + 0.1);
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.13);
  cleanupOnEnded(osc, [gain]);
}

// 敵人受傷：短促高音
function playEnemyHurt(pan) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(500, now);
  osc.frequency.exponentialRampToValueAtTime(250, now + 0.08);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain); connectWithPan(gain, pan);
  osc.start(now); osc.stop(now + 0.11);
  cleanupOnEnded(osc, [gain]);
}

// 敵人死亡：下降音調
function playEnemyDie(pan) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(400, now);
  osc.frequency.exponentialRampToValueAtTime(60, now + 0.4);
  gain.gain.setValueAtTime(0.18, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
  osc.connect(gain); connectWithPan(gain, pan);
  osc.start(now); osc.stop(now + 0.46);
  cleanupOnEnded(osc, [gain]);
}

// 玩家受傷：低沉痛擊
function playPlayerHurt() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(180, now);
  osc.frequency.exponentialRampToValueAtTime(70, now + 0.2);
  gain.gain.setValueAtTime(0.25, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.26);
  cleanupOnEnded(osc, [gain]);
}

// 陷阱觸發：金屬尖刺彈出
function playTrap() {
  if (!audioCtx || !settings.soundOn || paused) return;
  noiseBurst(2500, 0.08, 0.2, 'highpass');
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(900, now);
  osc.frequency.exponentialRampToValueAtTime(300, now + 0.08);
  gain.gain.setValueAtTime(0.12, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.11);
  cleanupOnEnded(osc, [gain]);
}

// 鑰匙拾取：金屬叮聲
function playKey() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  [880, 1320, 1760].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.05);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.05);
    gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.05 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.2);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.05); osc.stop(now + idx * 0.05 + 0.22);
    cleanupOnEnded(osc, [gain]);
  });
}

// 門開啟：木門開啟聲
function playDoorOpen() {
  if (!audioCtx || !settings.soundOn || paused) return;
  noiseBurst(400, 0.25, 0.2, 'lowpass');
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(90, now);
  osc.frequency.linearRampToValueAtTime(160, now + 0.2);
  gain.gain.setValueAtTime(0.2, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.26);
  cleanupOnEnded(osc, [gain]);
}

// 道具拾取：依類型不同音調
function playItemPickup(type) {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  const baseFreq = { health: 520, speed: 700, shield: 350, star: 1000 }[type] || 600;
  [baseFreq, baseFreq * 1.5].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.08);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.08);
    gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.08 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.08); osc.stop(now + idx * 0.08 + 0.27);
    cleanupOnEnded(osc, [gain]);
  });
}

// 升級音效：上行琶音
function playLevelUp() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  [523, 659, 784, 1047].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.09);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.09 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.09); osc.stop(now + idx * 0.09 + 0.4);
    cleanupOnEnded(osc, [gain]);
  });
}

// Boss 死亡：低沉轟鳴 + 上漲
function playBossDie() {
  if (!audioCtx || !settings.soundOn || paused) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(160, now);
  osc.frequency.exponentialRampToValueAtTime(40, now + 1.2);
  gain.gain.setValueAtTime(0.25, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 1.5);
  cleanupOnEnded(osc, [gain]);
  noiseBurst(200, 0.6, 0.3, 'lowpass');
}

// 衝刺：快速風聲
function playDash() {
  if (!audioCtx || !settings.soundOn || paused) return;
  noiseBurst(1200, 0.25, 0.2, 'bandpass');
}
function generateGems() {
  gems = [];
  gemsCollected = 0;
  const sx = Math.floor(START.x), sy = Math.floor(START.y);
  const ex = Math.floor(END.x), ey = Math.floor(END.y);
  // 收集所有空地候選
  const candidates = [];
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (MAP[y][x] !== 0) continue;
      if (x === sx && y === sy) continue;
      if (x === ex && y === ey) continue;
      candidates.push({ x, y });
    }
  }
  // 隨機打亂
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  // 寶石數量隨地圖面積縮放：小圖維持 5-8，超大圖最多約 25，外加隨機浮動
  const area = MAP_W * MAP_H;
  let base = 8 + Math.floor(area / 400);
  base = Math.max(5, Math.min(25, base));
  const count = Math.min(base + Math.floor(Math.random() * 3) - 1, candidates.length);
  for (let i = 0; i < count; i++) {
    gems.push({
      x: candidates[i].x + 0.5,
      y: candidates[i].y + 0.5,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }
  gemsTotal = gems.length;
  gemsGenerated = true;
  // v3.2：可達性驗證——把終點當牆，從起點 BFS；不經過終點就到不了的寶石直接丟掉。
  // 避免 AI 必須先穿過終點（誤觸發通關）才能收集某些寶石。
  {
    pfAutoDoors = true; // 門算可走（自動遊玩會開門）
    pfIgnoreEnd = true;
    try {
      const sx = Math.floor(START.x), sy = Math.floor(START.y);
      const visited = new Uint8Array(MAP_W * MAP_H);
      const qH = [sy * MAP_W + sx];
      visited[sy * MAP_W + sx] = 1;
      while (qH.length) {
        const c = qH.shift();
        const cx = c % MAP_W, cy = (c / MAP_W) | 0;
        // v3.2：傳送點視為通道——抵達一端，另一端也標記可達
        for (const tp of teleporters) {
          if (cx === tp.ax && cy === tp.ay) {
            const k2 = tp.by * MAP_W + tp.bx;
            if (!visited[k2]) { visited[k2] = 1; qH.push(k2); }
          } else if (cx === tp.bx && cy === tp.by) {
            const k2 = tp.ay * MAP_W + tp.ax;
            if (!visited[k2]) { visited[k2] = 1; qH.push(k2); }
          }
        }
        for (let d = 0; d < 8; d++) {
          const n = passableNeighbor(cx, cy, d);
          if (n < 0 || visited[n]) continue;
          visited[n] = 1;
          qH.push(n);
        }
      }
      gems = gems.filter(g => visited[Math.floor(g.y) * MAP_W + Math.floor(g.x)] === 1);
      gemsTotal = gems.length;
    } finally {
      // v3.3：try/finally 保護，任何異常路徑旗標必復位
      pfIgnoreEnd = false;
      pfAutoDoors = false;
    }
  }
  updateGemHUD();
}

// ============================================================
//  敵人 / 鑰匙 / 道具 / 陷阱 / 鎖門 生成
// ============================================================

// 收集空地候選格（過濾起點終點）
function collectEmptyCandidates(minDistFromStart) {
  const sx = Math.floor(START.x), sy = Math.floor(START.y);
  const ex = Math.floor(END.x), ey = Math.floor(END.y);
  const list = [];
  for (let y = 1; y < MAP_H - 1; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (MAP[y][x] !== 0) continue;
      if (x === sx && y === sy) continue;
      if (x === ex && y === ey) continue;
      if (minDistFromStart) {
        const d = Math.sqrt((x - sx) ** 2 + (y - sy) ** 2);
        if (d < minDistFromStart) continue;
      }
      list.push({ x, y });
    }
  }
  // 打亂
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// BFS 取得從起點到終點的最短路徑格（4方向，僅空地）
function bfsPathToEnd() {
  const sx = Math.floor(START.x), sy = Math.floor(START.y);
  const ex = Math.floor(END.x), ey = Math.floor(END.y);
  const W = MAP_W, H = MAP_H;
  const visited = new Int32Array(W * H).fill(-1);
  // head-index 佇列：避免 queue.shift() 的 O(n) 搬移
  const queue = [[sx, sy]];
  let qHead = 0;
  visited[sy * W + sx] = -2; // 起點
  const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  while (qHead < queue.length) {
    const [cx, cy] = queue[qHead++];
    if (cx === ex && cy === ey) break;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const idx = ny * W + nx;
      if (visited[idx] !== -1) continue;
      if (!isWalkable(MAP[ny][nx])) continue;
      visited[idx] = cy * W + cx;
      queue.push([nx, ny]);
    }
  }
  // 回溯
  const path = [];
  let c = ey * W + ex;
  if (visited[c] === -1) return null;
  while (c !== -2) {
    path.push({ x: c % W, y: (c / W) | 0 });
    c = visited[c];
  }
  path.reverse();
  return path;
}

// 生成陷阱（tile 4）：2-5 個，不靠近起點/終點
function generateTraps() {
  // v2.8：避開已有寶石的格（寶石生成先於陷阱，否則寶石會出現在尖刺上拾取即受傷）
  const gemCells = new Set(gems.map(g => Math.floor(g.y) * MAP_W + Math.floor(g.x)));
  const candidates = collectEmptyCandidates(4).filter(c => !gemCells.has(c.y * MAP_W + c.x));
  const count = Math.min(2 + Math.floor(Math.random() * 4), candidates.length);
  for (let i = 0; i < count; i++) {
    const c = candidates[i];
    MAP[c.y][c.x] = TILE_SPIKE;
  }
  // v4.0：積水地形——僅中型以上迷宮（>=15x15），每格 <5% 機率，每圖上限 6 格
  if (MAP_W >= 15 && MAP_H >= 15) {
    let mirePlaced = 0;
    for (const c of candidates) {
      if (mirePlaced >= 6) break;
      if (MAP[c.y][c.x] !== 0) continue;
      if (Math.random() < 0.04) { MAP[c.y][c.x] = TILE_MIRE; mirePlaced++; }
    }
    // v5.0：加速地板——同條件低機率（每格 4%、上限 6 格），與積水分開抽籤互不干擾
    let boostPlaced = 0;
    for (const c of candidates) {
      if (boostPlaced >= 6) break;
      if (MAP[c.y][c.x] !== 0) continue;
      if (Math.random() < 0.04) { MAP[c.y][c.x] = TILE_BOOST; boostPlaced++; }
    }
  }
  currentMapVersion++;
}

// 生成鎖門（tile 5）與對應鑰匙
function generateDoorsAndKeys() {
  keyItems = [];
  keyCount = 0;
  // 檢查是否已有編輯器放置的門
  let hasExistingDoor = false;
  for (let y = 1; y < MAP_H - 1 && !hasExistingDoor; y++) {
    for (let x = 1; x < MAP_W - 1; x++) {
      if (MAP[y][x] === TILE_DOOR) { hasExistingDoor = true; break; }
    }
  }
  if (hasExistingDoor) {
    // 已有門：掃描 MAP 中 TILE_DOOR 數量，等量放鑰匙（上限 4 把，避免過多）
    let doorCount = 0;
    for (let y = 1; y < MAP_H - 1; y++) {
      for (let x = 1; x < MAP_W - 1; x++) {
        if (MAP[y][x] === TILE_DOOR) doorCount++;
      }
    }
    const keyToPlace = Math.min(4, Math.max(1, doorCount));
    const cands = collectEmptyCandidates(2);
    for (let k = 0; k < keyToPlace && k < cands.length; k++) {
      keyItems.push({ x: cands[k].x + 0.5, y: cands[k].y + 0.5, collected: false, phase: 0 });
    }
    currentMapVersion++;
    updateKeyHUD();
    return;
  }
  const path = bfsPathToEnd();
  if (!path || path.length < 6) { updateKeyHUD(); return; }
  const doorCount = 1 + (Math.random() < 0.5 ? 1 : 0);
  for (let d = 0; d < doorCount; d++) {
    // 在路徑中段選一個格作為門
    const idx = Math.floor(path.length * (0.3 + 0.4 * Math.random()));
    const doorCell = path[idx];
    if (!doorCell) continue;
    if (MAP[doorCell.y][doorCell.x] !== 0) continue;
    MAP[doorCell.y][doorCell.x] = TILE_DOOR;
    // 鑰匙放在起點到門之前可達的區域（路徑前段）
    const keyIdx = Math.max(1, Math.floor(path.length * (0.1 + 0.2 * Math.random())));
    const keyCell = path[Math.min(keyIdx, idx - 1)];
    if (keyCell) {
      keyItems.push({ x: keyCell.x + 0.5, y: keyCell.y + 0.5, collected: false, phase: Math.random() * Math.PI * 2 });
    }
  }
  currentMapVersion++;
  updateKeyHUD();
}

// 生成敵人
// 依類型建立敵人物件
function makeEnemyOfType(type, c) {
  // 動態難度：敵人 HP 乘數（diffAdj 由 resetGameState 依連勝/連敗計算）
  const hpMult = (diffAdj && diffAdj.hpMult) || 1;
  const scale = (hp) => Math.max(1, Math.round(hp * hpMult));
  const base = {
    x: c.x + 0.5, y: c.y + 0.5,
    state: 'patrol', attackCd: 0, hitFlash: 0, stunT: 0,
    dir: Math.random() * Math.PI * 2, patrolT: 0, repathT: 0,
    moveX: 0, moveY: 0, shootT: 0, summonT: 0,
  };
  if (type === 'chaser') { const h = scale(50); return { ...base, type, hp: h, maxHp: h, speed: 2.6, touchDmg: 20 }; }
  if (type === 'shooter') { const h = scale(40); return { ...base, type, hp: h, maxHp: h, speed: 1.6, touchDmg: 10, shootT: 1.5 + Math.random() }; }
  if (type === 'tank') { const h = scale(100); return { ...base, type, hp: h, maxHp: h, speed: 0.9, touchDmg: 30 }; }
  if (type === 'swarm') { const h = scale(15); return { ...base, type, hp: h, maxHp: h, speed: 3.4, touchDmg: 10 }; }
  // splitter 分裂體：綠色、緩慢追獵者，死亡時分裂出 swarm
  if (type === 'splitter') { const h = scale(60); return { ...base, type, hp: h, maxHp: h, speed: 1.1, touchDmg: 12 }; }
  // bomber 炸彈兵：低 HP、高速衝撞，靠近後點燃引信，到點爆炸（範圍傷害）
  if (type === 'bomber') {
    const h = scale(35);
    return { ...base, type, hp: h, maxHp: h, speed: 1.7, touchDmg: 8, fuseT: -1, lit: false };
  }
  // sentinel 旋轉哨兵：固定砲塔，光束旋轉掃射玩家（速度 0）
  if (type === 'sentinel') {
    const h = scale(90);
    return { ...base, type, hp: h, maxHp: h, speed: 0, touchDmg: 10, beamAng: Math.random() * Math.PI * 2, beamHitCd: 0 };
  }
  // v2.5：lurker 潛伏者——平時近乎隱形（半透青灰），玩家距離 <2.5 格才現身並加速衝刺
  // revealed 由 updateEnemies 依距離動態更新；hp 40 / 觸傷 15 / 經驗 25
  if (type === 'lurker') {
    const h = scale(40);
    return { ...base, type, hp: h, maxHp: h, speed: 1.4, touchDmg: 15, revealed: false };
  }
  // v2.5：healer 治療術士——不主動攻擊，固定站離戰鬥 6 格外，
  // 每 3 秒為半徑 4 內最弱友軍回 20 HP；被殺後全團沉默 5 秒（specialT 治療冷卻）
  if (type === 'healer') {
    const h = scale(50);
    return { ...base, type, hp: h, maxHp: h, speed: 0, touchDmg: 5, healT: 3 };
  }
  // v3.0：echo 迴聲巫妖：遠程型，每 6 秒在自身旁生成 1 隻分身(clone)；hp 55 / 觸傷 12
  if (type === 'echo') {
    const h = scale(55);
    return { ...base, type, hp: h, maxHp: h, speed: 1.0, touchDmg: 12, cloneT: 6 };
  }
  // v3.0：clone 迴聲分身：近戰型幻影，無獎勵、半透明；由 echo 召喚
  if (type === 'clone') {
    const h = scale(20);
    return { ...base, type, hp: h, maxHp: h, speed: 1.8, touchDmg: 8, isClone: true };
  }
  // v3.0：miner 地雷蟲：緩慢追蹤，玩家 ≤3 格時停頓 0.8s 埋設尖刺後自爆
  if (type === 'miner') {
    const h = scale(45);
    return { ...base, type, hp: h, maxHp: h, speed: 1.0, touchDmg: 10, burying: 0 };
  }
  // v4.0：lancer 盾槍兵：方向性護盾。hp 70 / speed 1.4 / touchDmg 18；
  // 面朝方向記錄於 e.dir（chase 時持續面向玩家），正面 70° 扇形內的攻擊被格擋至 1 傷。
  if (type === 'lancer') {
    const h = scale(70);
    return { ...base, type, hp: h, maxHp: h, speed: 1.4, touchDmg: 18 };
  }
  // v4.0：goblin 寶箱哥布林：低 HP 逃敵，被打加速、存活 30s 鑽地；被殺噴 1 顆額外寶石
  // （事件端 updateGoblinEvent 仍會覆寫 lifeT/fleeBoostT/state，此處提供乾淨預設）
  if (type === 'goblin') {
    const h = scale(15);
    return { ...base, type: 'goblin', hp: h, maxHp: h, speed: 3.5, touchDmg: 5, isGoblin: true, dir: 0, hitFlash: 0 };
  }
  // v5.0：wraith 相位幽靈——閃現追擊者。hp45 / speed1.2 / touchDmg14；
  // chase 時每 4-6 秒朝玩家方向 2-3 格搜尋可行走落點閃現（blinkT 倒數，首次 3-6 秒）
  if (type === 'wraith') {
    const h = scale(45);
    return { ...base, type, hp: h, maxHp: h, speed: 1.2, touchDmg: 14, blinkT: 3 + Math.random() * 3 };
  }
  // patrol 預設
  const h = scale(30);
  return { ...base, type: 'patrol', hp: h, maxHp: h, speed: 1.3, touchDmg: 10 };
}

function generateEnemies() {
  enemies = [];
  bossRef = null;
  // 無怪模式：不出現任何敵人與 Boss
  if (settings.monsterMode === 'none') return;
  // 動態難度：敵人數量乘數（diffAdj.countMult）
  const mult = (ENEMY_COUNT[settings.enemyDensity] ?? 1) * ((diffAdj && diffAdj.countMult) || 1);
  if (mult <= 0) return;
  const area = MAP_W * MAP_H;
  let count = Math.round((3 + area / 25) * mult);
  count = Math.max(2, Math.min(8, count));
  // v7.0：最小距離隨迷宮尺寸縮放——7×7 最大距離約 5.66，固定 6 會導致候選為 0
  const minStartDist = Math.max(2, Math.min(6, Math.floor(Math.min(MAP_W, MAP_H) / 3)));
  let candidates = collectEmptyCandidates(minStartDist); // 遠離起點
  count = Math.min(count, candidates.length);
  // 依迷宮大小隨機選擇敵人類型組合
  const pool = ['patrol', 'chaser'];
  if (area >= 22*22) pool.push('shooter');
  if (area >= 25*25) pool.push('tank');
  if (area >= 21*21) pool.push('swarm');
  if (area >= 19*19) pool.push('splitter'); // 分裂體（小權重，入池一次）
  // 炸彈兵 / 旋轉哨兵：僅 medium 以上迷宮，低權重（各入池一次）
  if (area >= 23*23) { pool.push('bomber'); pool.push('sentinel'); }
  // v2.5：潛伏者 lurker 僅在大地圖（面積 ≥23×23）入生成池
  if (area >= 23*23) { pool.push('lurker'); }
  // v5.0：相位幽靈 wraith 僅在大地圖（面積 ≥23×23）入生成池
  if (area >= 23*23) { pool.push('wraith'); }
  // v2.5：治療術士 healer 僅 medium 以上迷宮（面積 ≥21×21）入池，低權重
  if (area >= 21*21) { pool.push('healer'); }
  // v3.0：新敵人：迴聲巫妖 echo（召喚分身）、地雷蟲 miner（埋尖刺），僅 medium 以上低權重入池
  if (area >= 22*22) { pool.push('echo'); }
  if (area >= 22*22) { pool.push('miner'); }
  let swarmSpawned = false;
  for (let i = 0; i < count; i++) {
    let type = pool[Math.floor(Math.random() * pool.length)];
    // v2.5 平衡：swarm 每局最多 1 群——已成群後再次 roll 到 swarm 則降級為巡邏者
    if (type === 'swarm' && swarmSpawned) type = 'patrol';
    // swarm 以 3-5 隻成群
    if (type === 'swarm' && !swarmSpawned) {
      swarmSpawned = true;
      const groupSize = 3 + Math.floor(Math.random() * 3);
      for (let g = 0; g < groupSize && i < count; g++, i++) {
        const c = candidates[i] || candidates[candidates.length - 1];
        // 小幅偏移避免完全重疊，且限制在格內以防卡牆
        enemies.push(makeEnemyOfType('swarm', { x: c.x + (Math.random()-0.5)*0.35, y: c.y + (Math.random()-0.5)*0.35 }));
      }
      i--; // 補回一次
      continue;
    }
    const c = candidates[i];
    enemies.push(makeEnemyOfType(type, c));
  }
  // v7.0：有怪模式保底至少一隻基礎巡邏敵人（小圖候選不足時不應全圖無怪）
  if (enemies.length === 0 && candidates.length > 0) {
    enemies.push(makeEnemyOfType('patrol', candidates[0]));
  }
  // Boss：由「有 Boss」設定決定（僅有怪模式會到這裡）
  const wantBoss = settings.bossMode === 'on';
  if (wantBoss && candidates.length > 0) {
    const bc = candidates[candidates.length - 1];
    const boss = makeEnemyOfType('patrol', bc);
    boss.type = 'boss';
    // v2.5 平衡：Boss HP 依迷宮面積與難度縮放（基礎 300 起，越大/越難越高）
    const diffBossMult = { easy: 0.85, normal: 1.0, hard: 1.3, nightmare: 1.6 }[settings.difficulty] || 1.0;
    const bossHp = Math.max(300, Math.round(300 * Math.sqrt(area / (24 * 24)) * diffBossMult));
    boss.hp = bossHp; boss.maxHp = bossHp;
    boss.speed = 1.2; boss.touchDmg = 25;
    boss.summonT = 5;
    boss.patrolPath = null; boss.patrolIdx = 0; // 全圖巡邏路徑（延遲初始化）
    enemies.push(boss);
    bossRef = boss;
    bossWarnPending = true;   // 進入遊戲後短暫延遲再顯示警告
    bossWarnTimer = 2.0;
  }
}

// Boss 全圖巡邏路徑：沿地圖周邊內縮取可行走格，不足時補隨機格
function makeBossPatrolPath() {
  const pts = [];
  const step = Math.max(2, Math.floor(Math.min(MAP_W, MAP_H) / 4));
  for (let i = 1; i < MAP_W - 1; i += step) {
    if (MAP[2] && MAP[2][i] === 0) pts.push({ x: i + 0.5, y: 2.5 });
    if (MAP[MAP_H - 3] && MAP[MAP_H - 3][i] === 0) pts.push({ x: i + 0.5, y: MAP_H - 2.5 });
  }
  for (let j = 1; j < MAP_H - 1; j += step) {
    if (MAP[j] && MAP[j][2] === 0) pts.push({ x: 2.5, y: j + 0.5 });
    if (MAP[j] && MAP[j][MAP_W - 3] === 0) pts.push({ x: MAP_W - 2.5, y: j + 0.5 });
  }
  if (pts.length < 4) {
    const cands = collectEmptyCandidates(0);
    for (let k = 0; k < cands.length && pts.length < 6; k++) {
      const c = cands[k];
      if (!pts.some(p => Math.abs(p.x - (c.x + 0.5)) < 1.5 && Math.abs(p.y - (c.y + 0.5)) < 1.5)) {
        pts.push({ x: c.x + 0.5, y: c.y + 0.5 });
      }
    }
  }
  return pts.length >= 2 ? pts : null;
}

// Boss 全圖巡邏移動：依路徑迴圈繞行地圖
function bossPatrolMove(e, dt) {
  if (!e.patrolPath || e.patrolPath.length < 2) {
    e.patrolPath = makeBossPatrolPath();
    e.patrolIdx = 0;
    if (!e.patrolPath) return;
  }
  const tgt = e.patrolPath[e.patrolIdx % e.patrolPath.length];
  const dx = tgt.x - e.x, dy = tgt.y - e.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.8) { e.patrolIdx++; return; }
  e.dir = Math.atan2(dy, dx);
  const isNightNow = dayPhaseName === '夜晚';
  const spd = e.speed * 0.85 * (isNightNow ? 1.25 : 1);
  let movedAny = false;
  const mvx = Math.cos(e.dir) * spd * dt;
  const mvy = Math.sin(e.dir) * spd * dt;
  if (enemyCanMove(e.x + mvx, e.y)) { e.x += mvx; movedAny = true; }
  if (enemyCanMove(e.x, e.y + mvy)) { e.y += mvy; movedAny = true; }
  if (!movedAny) {
    // 卡住（出生點可能是死巷）：累計卡住時間，超過 0.6 秒換下一個路點
    e.patrolStuckT = (e.patrolStuckT || 0) + dt;
    if (e.patrolStuckT > 0.6) { e.patrolStuckT = 0; e.patrolIdx++; }
  } else {
    e.patrolStuckT = 0;
  }
}

// 生成道具：2-4 個
function generateItems() {
  items = [];
  const candidates = collectEmptyCandidates(4);
  // 有怪模式才有戰鬥道具（護盾/手雷/炮彈）；無怪模式只出輔助道具
  const types = settings.monsterMode === 'none'
    ? ['health', 'speed', 'star', 'crystal', 'xpgem', 'maxup', 'reveal', 'clair']
    : ['health', 'speed', 'shield', 'star', 'crystal', 'xpgem', 'maxup', 'reveal', 'grenade', 'cannon', 'scroll', 'charm', 'frost_grenade', 'recall_scroll', 'clair', 'smoke_bomb', 'warhorn']; // v3.0 +新道具；v3.3 +clair；v4.0 +smoke_bomb；v5.0 +warhorn
  const weights = settings.monsterMode === 'none'
    ? [4, 3, 2, 2, 2, 1, 1, 0.8]
    : [3, 2, 2, 2, 1, 2, 1, 1, 1.5, 1.2, 1.0, 0.8, 1.0, 0.9, 0.8, 1.0, 0.9]; // v3.0 新道具低權重；v3.3 clair 低權重；v4.0 smoke_bomb 權重 1.0；v5.0 warhorn 權重 0.9
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const count = Math.min(2 + Math.floor(Math.random() * 3), candidates.length);
  for (let i = 0; i < count; i++) {
    // 依權重隨機選擇
    let r = Math.random() * totalWeight, chosen = types[0];
    for (let t = 0; t < types.length; t++) { r -= weights[t]; if (r <= 0) { chosen = types[t]; break; } }
    items.push({
      x: candidates[i].x + 0.5,
      y: candidates[i].y + 0.5,
      type: chosen,
      collected: false,
      phase: Math.random() * Math.PI * 2,
    });
  }
}

// --- 編輯器自訂實體：生成寶石（覆蓋隨機） ---
function spawnCustomEntities() {
  gems = [];
  gemsCollected = 0;
  for (const e of customEntities) {
    if (e.type === 'gem' && isWalkable(mapAt(e.x, e.y))) {
      gems.push({ x: e.x + 0.5, y: e.y + 0.5, collected: false, phase: Math.random() * Math.PI * 2 });
    }
  }
  // 若沒放任何寶石，也至少不放（自訂地圖可選擇不收集寶石直接通關）
  gemsTotal = gems.length;
  gemsGenerated = true;
  updateGemHUD();
}

// --- 編輯器自訂實體：生成敵人/道具/鑰匙/傳送點 ---
function spawnCustomEntityActors() {
  enemies = [];
  items = [];
  keyItems = [];
  teleporters = [];
  // 成對傳送點
  const telePairs = customEntities.filter(e => e.type === 'tele');
  for (let i = 0; i + 1 < telePairs.length; i += 2) {
    teleporters.push({ ax: telePairs[i].x, ay: telePairs[i].y, bx: telePairs[i+1].x, by: telePairs[i+1].y });
  }
  for (const e of customEntities) {
    if (e.type === 'enemy' && isWalkable(mapAt(e.x, e.y))) {
      // 依屬性面板選擇的敵人類型生成；boss/bomber/sentinel 等由玩法端 makeEnemyOfType 支援
      const et = e.enemyType || 'patrol';
      const actor = makeEnemyOfType(et, { x: e.x, y: e.y });
      if (et === 'boss') {
        actor.type = 'boss';
        // v2.5 平衡：編輯器放置的 Boss 同樣依面積/難度縮放 HP
        const diffBossMult = { easy: 0.85, normal: 1.0, hard: 1.3, nightmare: 1.6 }[settings.difficulty] || 1.0;
        const bossHp = Math.max(300, Math.round(300 * Math.sqrt((MAP_W * MAP_H) / (24 * 24)) * diffBossMult));
        actor.hp = bossHp; actor.maxHp = bossHp; actor.speed = 1.2; actor.touchDmg = 25; actor.summonT = 5; actor.patrolPath = null; actor.patrolIdx = 0; bossRef = actor;
      }
      enemies.push(actor);
    } else if (e.type === 'item' && isWalkable(mapAt(e.x, e.y))) {
      const types = ['health', 'speed', 'shield', 'star'];
      const t = (e.itemType && e.itemType !== 'random') ? e.itemType : types[Math.floor(Math.random() * types.length)];
      items.push({ x: e.x + 0.5, y: e.y + 0.5, type: t, collected: false, phase: Math.random() * Math.PI * 2 });
    } else if (e.type === 'key' && isWalkable(mapAt(e.x, e.y))) {
      keyItems.push({ x: e.x + 0.5, y: e.y + 0.5, collected: false, phase: Math.random() * Math.PI * 2 });
    }
  }
  // 若有鑰匙實體，同步 keyCount
  keyCount = 0;
  updateKeyHUD();
}

function updateGemHUD() {
  const hud = document.getElementById('gem-hud');
  if (gemsTotal > 0) {
    hud.style.display = 'block';
    document.getElementById('gem-count').textContent = gemsCollected;
    document.getElementById('gem-total').textContent = gemsTotal;
  } else {
    hud.style.display = 'none';
  }
}
