// ============================================================
//  天氣系統
// ============================================================
const weatherCanvas = document.getElementById('weather-canvas');
const weatherCtx = weatherCanvas.getContext('2d');
const fogOverlay = document.getElementById('fog-overlay');
const lightningFlash = document.getElementById('lightning-flash');
let rainDrops = [];
let snowFlakes = [];
let sandMotes = [];
let auroraMeteors = []; // v2.5：極光天氣的偶發流星粒子
let auroraT = 0;         // v2.5：極光色帶流動時間
let auroraMeteorCd = 0;  // v2.5：下一顆流星生成倒數
let lightningTimer = 0;
let lightningFlashT = 0;
let rainNoiseNode = null;
let rainNoiseGain = null;
let rainNoiseBuffer = null; // v2.4：重用的雨聲噪聲 buffer

function resizeWeatherCanvas() {
  weatherCanvas.width = window.innerWidth;
  weatherCanvas.height = window.innerHeight;
}
resizeWeatherCanvas();
window.addEventListener('resize', resizeWeatherCanvas);
// 手機轉屏時 innerWidth/Height 會先給過渡值，延遲 200ms 再重設天氣畫布
window.addEventListener('orientationchange', () => setTimeout(resizeWeatherCanvas, 200));

function initRainDrops() {
  rainDrops = [];
  const count = settings.weather === 'storm' ? 130 : 80;
  for (let i = 0; i < count; i++) rainDrops.push(newDrop(true));
}
function newDrop(init) {
  return {
    x: Math.random() * weatherCanvas.width,
    y: init ? Math.random() * weatherCanvas.height : -20,
    len: 10 + Math.random() * 14,
    speed: 600 + Math.random() * 400,
    drift: 40 + Math.random() * 60,
  };
}
function initSnow() {
  snowFlakes = [];
  for (let i = 0; i < 140; i++) {
    snowFlakes.push({
      x: Math.random() * weatherCanvas.width,
      y: Math.random() * weatherCanvas.height,
      size: 1.5 + Math.random() * 2.5,
      speed: 30 + Math.random() * 40,
      drift: 10 + Math.random() * 20,
      phase: Math.random() * Math.PI * 2,
    });
  }
}
function initSand() {
  sandMotes = [];
  for (let i = 0; i < 200; i++) {
    sandMotes.push({
      x: Math.random() * weatherCanvas.width,
      y: Math.random() * weatherCanvas.height,
      size: 1 + Math.random() * 3,
      speed: 180 + Math.random() * 220, // 斜向吹
      vy: -20 + Math.random() * 40,
    });
  }
}
// v2.5：極光——清空流星粒子與計時（純視覺，不影響移動）
function initAurora() {
  auroraMeteors = [];
  auroraT = 0;
  auroraMeteorCd = 2 + Math.random() * 3;
}
function startRainSound() {
  if (!audioCtx || rainNoiseNode) return;
  try {
    // v2.4：噪聲 buffer 模組層建立一次重用，多次切換天氣不再重複配置
    if (!rainNoiseBuffer) {
      const bufferSize = audioCtx.sampleRate * 2;
      rainNoiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = rainNoiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    }
    rainNoiseNode = audioCtx.createBufferSource();
    rainNoiseNode.buffer = rainNoiseBuffer;
    rainNoiseNode.loop = true;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    rainNoiseGain = audioCtx.createGain();
    rainNoiseGain.gain.value = 0;
    // v2.4：雨聲屬環境音 → 接 envGain
    rainNoiseNode.connect(filter); filter.connect(rainNoiseGain); rainNoiseGain.connect(envGain || sfxGain);
    rainNoiseNode.start();
    rainNoiseGain.gain.linearRampToValueAtTime(settings.weather === 'storm' ? 0.12 : 0.07, audioCtx.currentTime + 0.5);
  } catch (e) {}
}
function stopRainSound() {
  if (rainNoiseNode) {
    try {
      rainNoiseGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + 0.4);
      const node = rainNoiseNode, gain = rainNoiseGain;
      setTimeout(() => { try { node.stop(); node.disconnect(); gain.disconnect(); } catch (e) {} }, 500);
    } catch (e) {}
    rainNoiseNode = null; rainNoiseGain = null;
  }
}
function playThunder() {
  if (!audioCtx || !settings.soundOn || paused) return;
  noiseBurst(120, 0.8, 0.35, 'lowpass');
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(60, now);
  osc.frequency.exponentialRampToValueAtTime(30, now + 0.7);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.25, now + 0.1);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
  osc.connect(gain); gain.connect(sfxGain);
  osc.start(now); osc.stop(now + 0.95);
  cleanupOnEnded(osc, [gain]);
}
function applyWeather() {
  // 先還原難度基準（含霧夾緊邏輯），避免切回 clear/rain 後 fogDistance 卡在霧值
  // v2.4：resetMinimap=false —— 切天氣不得覆蓋玩家手動按 M 切換的小地圖狀態
  applyDifficulty(false);
  const w = settings.weather;
  if (w === 'fog') {
    // applyDifficulty 已對 fog 做 min(基準,6)，此處只調整疊層透明度
    fogOverlay.style.opacity = '1';
  } else if (w === 'storm') {
    CONFIG.fogDistance = 14;
    fogOverlay.style.opacity = '0.15';
  } else if (w === 'snow') {
    // 雪：冷色薄霧，能見度略降
    CONFIG.fogDistance = Math.min(CONFIG.fogDistance, 12);
    fogOverlay.style.opacity = '0.25';
    initSnow();
  } else if (w === 'sand') {
    // 沙塵暴：暖色濃霧，能見度明顯下降
    CONFIG.fogDistance = 8;
    fogOverlay.style.opacity = '0.45';
    initSand();
  } else if (w === 'aurora') {
    // v2.5：極光——純視覺，不影響能見度與移動；初始化色帶與流星
    CONFIG.fogDistance = Math.min(CONFIG.fogDistance, 14);
    fogOverlay.style.opacity = '0.08';
    initAurora();
  } else {
    // clear / rain：維持難度基準，不動 fogDistance
    fogOverlay.style.opacity = '0';
  }
  if (w === 'rain' || w === 'storm') {
    initRainDrops();
    startRainSound();
  } else {
    stopRainSound();
  }
  if (w === 'storm') lightningTimer = 2 + Math.random() * 4;
}
function updateWeather(dt) {
  if (paused) return;
  const w = settings.weather;
  weatherCtx.clearRect(0, 0, weatherCanvas.width, weatherCanvas.height);
  if (w === 'rain' || w === 'storm') {
    weatherCtx.strokeStyle = 'rgba(174, 194, 224, 0.5)';
    weatherCtx.lineWidth = 1.2;
    weatherCtx.beginPath();
    const wind = w === 'storm' ? 1.5 : 0.5;
    for (const d of rainDrops) {
      d.y += d.speed * dt;
      d.x += d.drift * wind * dt;
      weatherCtx.moveTo(d.x, d.y);
      weatherCtx.lineTo(d.x - d.drift * 0.03 * wind, d.y - d.len);
      if (d.y > weatherCanvas.height - 5) {
        weatherCtx.moveTo(d.x - 3, weatherCanvas.height - 3);
        weatherCtx.lineTo(d.x + 3, weatherCanvas.height - 3);
      }
      if (d.y > weatherCanvas.height) Object.assign(d, newDrop(false));
    }
    weatherCtx.stroke();
    if (w === 'storm') {
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningFlashT = 0.25;
        lightningRevealT = 0.5;   // 閃電瞬間短暫照亮小地圖敵人
        lightningTimer = 3 + Math.random() * 6;
        playThunder();
      }
    }
  } else if (w === 'snow') {
    // 冷色薄疊層 + 白色緩慢下落雪花（左右飄動）
    weatherCtx.fillStyle = 'rgba(150, 180, 220, 0.06)';
    weatherCtx.fillRect(0, 0, weatherCanvas.width, weatherCanvas.height);
    weatherCtx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    for (const s of snowFlakes) {
      s.y += s.speed * dt;
      s.x += s.drift * dt + Math.sin(s.y * 0.02 + s.phase) * 0.4;
      if (s.y > weatherCanvas.height) { s.y = -5; s.x = Math.random() * weatherCanvas.width; }
      weatherCtx.beginPath();
      weatherCtx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      weatherCtx.fill();
    }
  } else if (w === 'sand') {
    // 暖色疊層 + 斜向飛馳的塵粒（能見度下降）
    weatherCtx.fillStyle = 'rgba(200, 150, 80, 0.10)';
    weatherCtx.fillRect(0, 0, weatherCanvas.width, weatherCanvas.height);
    weatherCtx.fillStyle = 'rgba(215, 185, 120, 0.55)';
    for (const m of sandMotes) {
      m.x += m.speed * dt;
      m.y += m.vy * dt;
      if (m.x > weatherCanvas.width) { m.x = -5; m.y = Math.random() * weatherCanvas.height; }
      if (m.y > weatherCanvas.height) m.y = 0;
      if (m.y < 0) m.y = weatherCanvas.height;
      weatherCtx.fillRect(m.x, m.y, m.size, m.size);
    }
  } else if (w === 'aurora') {
    // v2.5：極光——天空多條綠色流光色帶（正弦波動），偶發流星粒子；純視覺
    auroraT += dt;
    const W = weatherCanvas.width, H = weatherCanvas.height;
    // 色帶：3 條垂直方向的漸層光幕，水平位置隨時間波浪漂移
    for (let band = 0; band < 3; band++) {
      const baseY = H * (0.15 + band * 0.12);
      const bandH = H * (0.10 + 0.03 * Math.sin(auroraT * 0.5 + band));
      const grad = weatherCtx.createLinearGradient(0, baseY - bandH, 0, baseY + bandH);
      const hue = band === 0 ? '120,255,180' : (band === 1 ? '90,230,220' : '180,255,140');
      grad.addColorStop(0, `rgba(${hue},0)`);
      grad.addColorStop(0.5, `rgba(${hue},0.18)`);
      grad.addColorStop(1, `rgba(${hue},0)`);
      weatherCtx.fillStyle = grad;
      weatherCtx.beginPath();
      for (let x = 0; x <= W; x += 8) {
        const y = baseY + Math.sin(x * 0.008 + auroraT * (0.6 + band * 0.2) + band * 2) * 18;
        if (x === 0) weatherCtx.moveTo(x, y - bandH);
        else weatherCtx.lineTo(x, y - bandH);
      }
      for (let x = W; x >= 0; x -= 8) {
        const y = baseY + Math.sin(x * 0.008 + auroraT * (0.6 + band * 0.2) + band * 2) * 18;
        weatherCtx.lineTo(x, y + bandH);
      }
      weatherCtx.closePath();
      weatherCtx.fill();
    }
    // 偶發流星：斜向劃過天際的亮線
    auroraMeteorCd -= dt;
    if (auroraMeteorCd <= 0 && auroraMeteors.length < 6) {
      auroraMeteorCd = 2.5 + Math.random() * 4;
      auroraMeteors.push({
        x: Math.random() * W, y: Math.random() * H * 0.3,
        vx: -(120 + Math.random() * 160), vy: 60 + Math.random() * 80,
        life: 1.2,
      });
    }
    weatherCtx.strokeStyle = 'rgba(255,255,255,0.8)';
    weatherCtx.lineWidth = 1.5;
    weatherCtx.beginPath();
    for (let i = auroraMeteors.length - 1; i >= 0; i--) {
      const mt = auroraMeteors[i];
      mt.x += mt.vx * dt; mt.y += mt.vy * dt; mt.life -= dt;
      if (mt.life <= 0 || mt.x < -20 || mt.y > H) { auroraMeteors.splice(i, 1); continue; }
      weatherCtx.moveTo(mt.x, mt.y);
      weatherCtx.lineTo(mt.x - mt.vx * 0.08, mt.y - mt.vy * 0.08);
    }
    weatherCtx.stroke();
  }
  if (lightningFlashT > 0) {
    lightningFlashT -= dt;
    lightningFlash.style.opacity = Math.max(0, lightningFlashT / 0.25) * 0.8;
  } else {
    lightningFlash.style.opacity = '0';
  }
}
