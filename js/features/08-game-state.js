// --- 鑰匙 ---
let keyItems = [];         // {x, y, collected, phase}
let keyCount = 0;

// --- 道具 ---
let items = [];            // {x, y, type, collected, phase}
// type: 'health' | 'speed' | 'shield' | 'star'

// 敵人密度 → 數量倍率
const ENEMY_COUNT = { none: 0, few: 0.5, normal: 1, many: 1.8 };

// --- 視角晃動 ---
let bobPhase = 0;         // 晃動相位
let bobOffset = 0;        // 目前渲染用的垂直偏移（平滑）
let lastMoveSpeedMag = 0;  // 上幀移動強度

// --- 上帝視角（2D 俯視全圖 / 可縮放 3D 立體） ---
let godView = false;
let godViewZoom = 1;        // 縮放倍率（1 = 全圖，越大越近）
let godViewPanX = 0;        // 平移偏移（畫素，縮放錨點用）
let godViewPanY = 0;
let godViewRotY = 0;        // 視角水平旋轉（左右拖曳）
let godViewRotX = 0;        // 視角俯仰（上下拖曳，夾住範圍）

// --- 螢幕震動 ---
let shakeTime = 0;        // 剩餘震動時間（秒）
let shakeTransferCv = null;  // v5.0 F1：震屏離屏中轉 canvas（先 putImageData 再 drawImage 位移，避免邊緣殘影）
let shakeDuration = 0.15;
let shakeAmp = 2.5;

// --- 粒子系統（v2.5：物件池預配置，取代 push/shift/splice，消除每幀 GC） ---
// 固定大小池 + 環狀寫入游標：新粒子覆寫最老粒子（等價原本「滿了 shift 丟最老」）。
const PARTICLE_POOL_SIZE = 256;
const particles = new Array(PARTICLE_POOL_SIZE);
for (let pi = 0; pi < PARTICLE_POOL_SIZE; pi++) {
  particles[pi] = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0, color: [0, 0, 0], size: 0, active: false };
}
let particleCursor = 0;   // 下一個可寫入位置（環狀）
let particleActive = 0;   // 目前活躍粒子數（上限受 particleLimit 節流）
// v2.5：精靈繪製列表物件池——render() 每幀預配置 256 槽 + drawCount 計數，
// 取代每幀 drawList=[] 並 push 大量小物件（消除 GC）。
const DRAWLIST_POOL_SIZE = 256;
const drawListPool = new Array(DRAWLIST_POOL_SIZE);
for (let dl = 0; dl < DRAWLIST_POOL_SIZE; dl++) drawListPool[dl] = { depth: 0, kind: '', ref: null };
let drawCount = 0;
// v7.0：貼地標記快取（塔防路徑格 / 潛入視野錐格），每幀重建一次，地板像素迴圈只做 Set 查詢
let tdPathCacheKey = '';
const tdPathCellSet = new Set();
const stealthConeCells = new Set();
// 粒子密度上限 particleLimit 已於上方宣告（依 settings.particleDensity 動態調整）
let endParticleTimer = 0;

// --- 玩法延伸狀態（跨區共用預設值；resetGameState 會重設 checkpoint/bossHitTaken/runTorchUsed/diffAdj） ---
let revealTimer = 0;        // 地圖卷軸效果剩餘秒數（小地圖揭露敵人）
let lightningRevealT = 0;   // 閃電瞬間揭露小地圖敵人剩餘秒數
let clairTimer = 0;         // v3.3：透視藥水效果剩餘秒數（小地圖標示未收集寶石，不分難度）
let checkpoint = null;       // 寶石檢查點 {x, y}
let bossHitTaken = false;    // 本場 Boss 戰是否曾受真實傷害
let runTorchUsed = false;    // 本局是否調高/開啟火炬
let diffAdj = { hpMult: 1, countMult: 1 };  // 動態難度乘數
let crouching = false;       // 蹲下潛行中
let comboHudEl = null;        // 連擊 HUD（JS 動態建立）
let combo20Fired = false;     // 連擊 20 成就只觸發一次
let heartTimer = 0;          // 低血心跳節奏計時
