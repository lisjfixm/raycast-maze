// ============================================================
//  載入 / 生成進度提示
// ============================================================
const loadingOverlay = document.getElementById('loading-overlay');
const loadingText = document.getElementById('loading-text');
function showLoading(text) { loadingText.textContent = text; loadingOverlay.classList.add('show'); }
function hideLoading() { loadingOverlay.classList.remove('show'); }

// 頁面載入後啟動開始畫面動態背景
startStartBg();

// ============================================================
//  C12：載入逾時保護（12 秒仍卡在遮罩則強制釋放）
// ============================================================
setTimeout(() => {
  if (loadingOverlay && loadingOverlay.classList.contains('show')) {
    loadingText.textContent = '載入時間較長，已為你略過，請稍候';
    loadingOverlay.classList.remove('show');
  }
}, 12000);

// ============================================================
//  UC5：主選單資訊列（版本 / 最佳時間 / 成就進度）
// ============================================================
function updateStartInfo() {
  const verEl = document.getElementById('start-version');
  if (verEl) verEl.textContent = GAME_VERSION; // v3.3：引用常數
  const bestEl = document.getElementById('start-best-time');
  const achEl = document.getElementById('start-ach-count');
  if (bestEl) {
    try {
      const bt = getBestTime();
      bestEl.textContent = (bt === null || isNaN(bt)) ? '--' : formatTime(bt);
    } catch (e) { bestEl.textContent = '--'; }
  }
  if (achEl) {
    try {
      const n = ACH_DEFS.filter(d => achievements[d.id] && achievements[d.id].unlocked).length;
      achEl.textContent = `已解鎖 ${n}/${ACH_DEFS.length}`;
    } catch (e) { achEl.textContent = '--'; }
  }
}
updateStartInfo();

// ============================================================
//  UC10：Konami 彩蛋（獨立監聽器，不動主 keydown）
// ============================================================
(function () {
  const seq = ['ArrowUp','ArrowUp','ArrowDown','ArrowDown','ArrowLeft','ArrowRight','ArrowLeft','ArrowRight','KeyB','KeyA'];
  let idx = 0;
  window.addEventListener('keydown', (e) => {
    if (e.code === seq[idx]) {
      idx++;
      if (idx === seq.length) {
        idx = 0;
        document.body.classList.add('secret-mode');
        unlockAchievement('easter_egg');
        showToast('祕密模式啟動');
      }
    } else {
      idx = (e.code === seq[0]) ? 1 : 0;
    }
  });
})();

// ============================================================
//  UC4：粒子密度設定鍵同步
// ============================================================
function syncParticleDensityUI() {
  document.querySelectorAll('.pd-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.value === settings.particleDensity);
  });
}
document.querySelectorAll('.pd-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    settings.particleDensity = btn.dataset.value;
    saveSettings();
    if (typeof applySettings === 'function') applySettings();
    syncParticleDensityUI();
  });
});
if (typeof syncParticleDensityUI === 'function') syncParticleDensityUI();

requestAnimationFrame(loop);
