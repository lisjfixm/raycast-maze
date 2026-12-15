// ============================================================
//  武器視角模型
// ============================================================
const weaponCanvas = document.getElementById('weapon-canvas');
const weaponCtx = weaponCanvas.getContext('2d');
function drawWeapon() {
  weaponCtx.clearRect(0, 0, weaponCanvas.width, weaponCanvas.height);
  if (!gameStarted || gameWon || playerDead) return;
  const W = weaponCanvas.width, H = weaponCanvas.height;
  let swing = 0;
  if (attackAnim > 0) {
    const t = 1 - attackAnim / 0.2;
    swing = Math.sin(t * Math.PI);
  }
  const bob = settings.reduceMotion ? 0 : Math.sin(bobPhase) * 4;
  const baseX = W / 2 + swing * 60;
  const baseY = H - 20 - swing * 30 + bob;
  weaponCtx.save();
  weaponCtx.translate(baseX, baseY);
  weaponCtx.rotate(-0.5 + swing * 1.2);
  weaponCtx.fillStyle = '#c0c8d0';
  weaponCtx.fillRect(-4, -80, 8, 70);
  weaponCtx.fillStyle = '#e8edf2';
  weaponCtx.fillRect(-2, -80, 3, 70);
  weaponCtx.beginPath();
  weaponCtx.moveTo(-4, -80);
  weaponCtx.lineTo(0, -92);
  weaponCtx.lineTo(4, -80);
  weaponCtx.closePath();
  weaponCtx.fillStyle = '#d8dee5';
  weaponCtx.fill();
  weaponCtx.fillStyle = '#8a6a30';
  weaponCtx.fillRect(-14, -12, 28, 5);
  weaponCtx.fillStyle = '#5a3a1a';
  weaponCtx.fillRect(-3, -7, 6, 18);
  weaponCtx.beginPath();
  weaponCtx.arc(0, 13, 4, 0, Math.PI * 2);
  weaponCtx.fillStyle = '#8a6a30';
  weaponCtx.fill();
  weaponCtx.restore();
}

// ============================================================
//  敵人動態光源（螢幕空間紅色光暈）
// ============================================================
// 依顏色預渲染敵人光暈（離屏 canvas），避免每幀 createRadialGradient
const enemyGlowCache = {};
function getEnemyGlowCanvas(rC, gC, bC, intensity) {
  const key = `${rC},${gC},${bC},${intensity}`;
  if (enemyGlowCache[key]) return enemyGlowCache[key];
  const S = 128;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const gc = c.getContext('2d');
  const g = gc.createRadialGradient(S/2, S/2, 0, S/2, S/2, S/2);
  g.addColorStop(0, `rgba(${rC},${gC},${bC},${intensity})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  gc.fillStyle = g;
  gc.fillRect(0, 0, S, S);
  enemyGlowCache[key] = c;
  return c;
}
function drawEnemyLights() {
  if (enemies.length === 0) return;
  const dirX = Math.cos(player.dir);
  const dirY = Math.sin(player.dir);
  const planeLen = Math.tan(player.fov / 2);
  const planeX = -dirY * planeLen;
  const planeY = dirX * planeLen;
  const invDet = 1.0 / (planeX * dirY - dirX * planeY);
  for (const e of enemies) {
    if (e.state === 'dead') continue;
    const sX = e.x - player.x, sY = e.y - player.y;
    const tY = invDet * (-planeY * sX + planeX * sY);
    if (tY <= 0.5 || tY > CONFIG.fogDistance * 2) continue;
    const tX = invDet * (dirY * sX - dirX * sY);
    const screenX = (W / 2) * (1 + tX / tY);
    const screenY = H / 2;
    const radius = Math.max(60, W / tY * 0.5);
    let rC = 255, gC = 60, bC = 40, intensity = 0.08;
    if (e.type === 'chaser') { intensity = 0.18; }
    else if (e.type === 'shooter') { rC = 180; gC = 80; bC = 255; intensity = 0.12; }
    else if (e.type === 'tank') { rC = 120; gC = 120; bC = 130; intensity = 0.08; }
    else if (e.type === 'swarm') { rC = 255; gC = 150; bC = 40; intensity = 0.08; }
    else if (e.type === 'splitter') { rC = 80; gC = 230; bC = 110; intensity = 0.10; }
    else if (e.type === 'bomber') { rC = e.lit ? 255 : 200; gC = e.lit ? 60 : 120; bC = 30; intensity = e.lit ? 0.22 : 0.08; }
    else if (e.type === 'sentinel') { rC = 255; gC = 220; bC = 90; intensity = 0.12; }
    else if (e.type === 'boss') { rC = 255; gC = 40; bC = 40; intensity = 0.25; }
    // v3.0：新敵人光暈
    else if (e.type === 'echo') { rC = 190; gC = 120; bC = 255; intensity = 0.12; }
    else if (e.type === 'clone') { rC = 190; gC = 140; bC = 255; intensity = 0.05; }
    else if (e.type === 'miner') { rC = 160; gC = 120; bC = 60; intensity = 0.06; }
    const glow = getEnemyGlowCanvas(rC, gC, bC, intensity);
    ctx.drawImage(glow, screenX - radius, screenY - radius, radius * 2, radius * 2);
  }
}

// ============================================================
//  勝利畫面煙火
// ============================================================
const fwCanvas = document.getElementById('fw-canvas');
const fwCtx = fwCanvas.getContext('2d');
let fwParticles = [];
let fwLaunchTimer = 0;
let fwLastT = 0; // fwLoop 上一幀 RAF 時間戳（dt 基準用）
function resizeFwCanvas() {
  fwCanvas.width = fwCanvas.clientWidth;
  fwCanvas.height = fwCanvas.clientHeight;
}
function startFireworks() {
  resizeFwCanvas();
  fwParticles = [];
  fwLaunchTimer = 0;
  fwLoop();
}
function spawnFirework() {
  const cx = Math.random() * fwCanvas.width;
  const cy = fwCanvas.height * 0.2 + Math.random() * fwCanvas.height * 0.3;
  const hue = Math.floor(Math.random() * 360);
  const count = 30 + Math.floor(Math.random() * 20);
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count;
    const spd = 1 + Math.random() * 3;
    fwParticles.push({
      x: cx, y: cy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      life: 60 + Math.random() * 30,
      maxLife: 90,
      hue: hue + Math.random() * 20,
    });
  }
}
function fwLoop(t) {
  // dt 基準：以 60fps 為單位（dt=1），避免高更新率螢幕（120/144Hz）煙火速度乘以更新率
  const now = (typeof t === 'number') ? t : 0;
  if (!fwLastT) fwLastT = now;
  let dt = now ? (now - fwLastT) / 16.667 : 1;
  fwLastT = now;
  if (!(dt > 0.01) || dt > 5) dt = 1; // 首次幀/分頁切換異常值保護
  if (document.getElementById('win-screen').style.display === 'none') {
    fwCtx.clearRect(0, 0, fwCanvas.width, fwCanvas.height);
    return;
  }
  // C7：視窗尺寸變化時重設煙火畫布，避免拉伸不對應
  if (fwCanvas.width !== fwCanvas.clientWidth || fwCanvas.height !== fwCanvas.clientHeight) {
    resizeFwCanvas();
  }
  // C5：減少動效時跳過粒子動畫，僅靜態繪製一次
  if (settings.reduceMotion) {
    fwCtx.fillStyle = 'rgba(5,15,5,1)';
    fwCtx.fillRect(0, 0, fwCanvas.width, fwCanvas.height);
    return;
  }
  fwCtx.fillStyle = 'rgba(5,15,5,0.25)';
  fwCtx.fillRect(0, 0, fwCanvas.width, fwCanvas.height);
  fwLaunchTimer -= dt;
  if (fwLaunchTimer <= 0) {
    spawnFirework();
    fwLaunchTimer = 40 + Math.random() * 50;
  }
  for (let i = fwParticles.length - 1; i >= 0; i--) {
    const p = fwParticles[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += 0.05 * dt;
    const _drag = Math.pow(0.99, dt);
    p.vx *= _drag; p.vy *= _drag;
    p.life -= dt;
    if (p.life <= 0) { fwParticles.splice(i, 1); continue; }
    fwCtx.fillStyle = `hsla(${p.hue}, 100%, 60%, ${p.life / p.maxLife})`;
    fwCtx.fillRect(p.x, p.y, 3, 3);
  }
  requestAnimationFrame(fwLoop);
}
