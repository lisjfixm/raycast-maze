// ============================================================
//  成就系統
// ============================================================
const ACH_KEY = 'raycast_achievements';
const STATS_KEY = 'raycast_stats';

// 成就定義：id, name, desc, icon（文字/CSS，非emoji）
const ACH_DEFS = [
  // 通關類
  { id: 'first_win',    name: '初出迷宮', desc: '首次通關迷宮', icon: '門' },
  { id: 'tiny_win',     name: '迷你逃脫', desc: '通關極小迷宮', icon: '小' },
  { id: 'limitless_win',name: '無邊征服者', desc: '通關無邊迷宮 (89x89)', icon: '無' },
  { id: 'hard_win',     name: '困難突破', desc: '在困難難度通關', icon: '難' },
  { id: 'nightmare_win',name: '噩夢倖存者', desc: '在噩夢難度通關（無小地圖）', icon: '噩' },
  { id: 'no_death_win', name: '毫髮無傷', desc: '不死亡通關 (未受致命傷)', icon: '護' },
  { id: 'speed_win',    name: '閃電逃脫', desc: '60 秒內通關', icon: '速' },
  // 收集類
  { id: 'all_gems',     name: '寶石獵人', desc: '單局收集全部寶石並通關', icon: '寶' },
  { id: 'gems_50',      name: '財富累積', desc: '累計收集 50 顆寶石', icon: '50', target: 50 },
  { id: 'all_items',    name: '萬物皆備', desc: '單局拾取全部 4 種道具', icon: '具' },
  // 戰鬥類
  { id: 'first_kill',   name: '初次交鋒', desc: '擊殺首個敵人', icon: '擊' },
  { id: 'kills_20',     name: '屠龍勇士', desc: '累計擊殺 20 個敵人', icon: '20', target: 20 },
  { id: 'kill_5',       name: '單局獵殺', desc: '單局擊殺 5 個敵人', icon: '5' },
  { id: 'pacifist',     name: '和平主義', desc: '不攻擊任何敵人即通關', icon: '和' },
  // 探索類
  { id: 'playtime_10m', name: '資深冒險者', desc: '累計遊玩 10 分鐘', icon: '時', target: 600 },
  { id: 'steps_1000',   name: '鐵鞋人', desc: '累計走過 1000 步', icon: '步', target: 1000 },
  { id: 'all_sizes',    name: '走遍天下', desc: '解鎖全部 13 種迷宮尺寸', icon: '尺' },
  // 其他
  { id: 'autoplay_win', name: 'AI 操盤手', desc: '以自動遊玩通關', icon: 'AI' },
  { id: 'custom_win',    name: '造物主', desc: '使用編輯器自訂地圖通關', icon: '編' },
  { id: 'win_streak3',  name: '連戰連勝', desc: '連續通關 3 次', icon: '三' },
  // 額外成就
  { id: 'first_gem',    name: '第一道光', desc: '收集第一顆寶石', icon: '光' },
  { id: 'first_key',    name: '開門鑰匙', desc: '拾取第一把鑰匙', icon: '鑰' },
  { id: 'first_death',  name: '失敗為母', desc: '首次死亡', icon: '殞' },
  // === 新功能成就 ===
  { id: 'boss_slayer',  name: '屠神者', desc: '擊殺迷宮守護者 (Boss)', icon: '王' },
  { id: 'shooter_killer', name: '反砲火', desc: '擊殺遠程射手', icon: '弓' },
  { id: 'tank_breaker', name: '破甲者', desc: '擊殺裝甲坦克', icon: '甲' },
  { id: 'swarm_exterminator', name: '除蟲專家', desc: '消滅一整群 swarm', icon: '群' },
  { id: 'level_5',      name: '小有所成', desc: '單局達到等級 5', icon: 'V' },
  { id: 'level_10',     name: '大師級', desc: '單局達到等級 10', icon: 'X' },
  { id: 'dash_master',  name: '影子刺客', desc: '單局使用衝刺 20 次', icon: '衝', target: 20 },
  { id: 'combo_master', name: '連擊高手', desc: '觸發 10 次三連擊', icon: '連', target: 10 },
  { id: 'night_survivor', name: '夜行生物', desc: '在夜晚時段通關', icon: '夜' },
  { id: 'crystal_collector', name: '能量蒐集者', desc: '收集 5 個能量水晶', icon: '晶', target: 5 },
  // === 本次新增成就（觸發點分散於玩法 / 編輯器代理） ===
  { id: 'torch_off_win',  name: '無光通關', desc: '全程不使用火把通關', icon: '滅', rarity: 'hard' },
  { id: 'rain_win',      name: '雨中漫步', desc: '在雨天天氣通關', icon: '雨', rarity: 'normal' },
  { id: 'boss_no_hit',   name: '無傷屠王', desc: '擊敗 Boss 且全程未受傷', icon: '王', rarity: 'hard' },
  { id: 'combo_20',      name: '連擊大師', desc: '單次連擊達到 20 段', icon: '連', rarity: 'hard' },
  { id: 'editor_5maps',  name: '地圖設計師', desc: '累計儲存 5 張自訂地圖', icon: '圖', target: 5, rarity: 'normal' },
  { id: 'dash_total_50', name: '衝刺達人', desc: '累計衝刺 50 次', icon: '速', target: 50, rarity: 'normal' },
  { id: 'easter_egg',    name: '彩蛋獵人', desc: '發現隱藏指令', icon: '秘', rarity: 'hidden' },
  { id: 'win_streak5',   name: '連勝勇士', desc: '連續通關 5 次', icon: '伍' },
  { id: 'win_streak10',  name: '不敗傳說', desc: '連續通關 10 次', icon: '拾' },
  { id: 'win_streak20',  name: '迷宮主宰', desc: '連續通關 20 次', icon: '廿' },
  // === v2.5 第三輪新成就（共 10 筆，總數 53） ===
  { id: 'ice_runner',        name: '寒冰滑行', desc: '單局在冰面累計滑行 50 步', icon: '冰', rarity: 'normal' },
  { id: 'blood_moon_survivor', name: '血月倖存者', desc: '在血月事件期間存活並通關', icon: '血', rarity: 'hard' },
  { id: 'lurker_hunter',     name: '潛伏者獵人', desc: '累計擊殺 5 隻潛伏者', icon: '潛', target: 5, rarity: 'normal' },
  { id: 'crumble_survivor',  name: '斷橋逃生', desc: '被崩落地板碎裂時安全撤離 3 次', icon: '崩', target: 3, rarity: 'normal' },
  { id: 'no_hit_3',          name: '零傷連勝', desc: '連續 3 局無傷通關', icon: '續', rarity: 'hard' },
  { id: 'cannon_triple',     name: '火炮齐鸣', desc: '單次炮彈爆炸擊殺 3 隻以上敵人', icon: '炮', rarity: 'normal' },
  { id: 'combo_30',          name: '連擊狂潮', desc: '單局最高連擊達到 30 段', icon: '潮', rarity: 'hard' },
  { id: 'overnight_win',     name: '徹夜破關', desc: '在夜晚時段通關迷宮', icon: '宵', rarity: 'normal' },
  { id: 'item_hopper',       name: '道具雜家', desc: '單局使用過 3 種不同戰鬥道具', icon: '雜', rarity: 'normal' },
  { id: 'editor_10',         name: '資深設計師', desc: '累計儲存 10 張自訂地圖', icon: '設', target: 10, rarity: 'hard' },
  // === v2.6 新成就 ===
  { id: 'dash_kill',         name: '衝刺刺客', desc: '單局用衝刺擊殺 3 隻敵人', icon: '衝', target: 3, rarity: 'normal' },
  // === v3.0 新成就（12 項，ACH_DEFS 54→66） ===
  { id: 'echo_slayer',       name: '幻影獵手', desc: '擊殺 10 隻迴聲巫妖', icon: '巫', target: 10, rarity: 'hard' },
  { id: 'clone_bane',        name: '分身粉碎者', desc: '擊殺 20 隻迴聲分身', icon: '影', target: 20, rarity: 'normal' },
  { id: 'miner_hunter',      name: '除蟲大師', desc: '擊殺 5 隻地雷蟲', icon: '蟲', target: 5, rarity: 'normal' },
  { id: 'frost_master',      name: '冰封大師', desc: '累計冰凍 30 隻敵人', icon: '霜', target: 30, rarity: 'hard' },
  { id: 'recall_escape',     name: '絕處逢生', desc: '血量低於 25% 時使用回溯捲軸 3 次', icon: '回', target: 3, rarity: 'hard' },
  { id: 'meteor_dodger',     name: '隕石舞者', desc: '存活 3 場隕石雨', icon: '隕', target: 3, rarity: 'normal' },
  { id: 'eclipse_seer',      name: '日蝕觀測者', desc: '經歷 1 次日蝕', icon: '蝕', target: 1, rarity: 'normal' },
  { id: 'time_record',       name: '破紀錄者', desc: '計時挑戰模式首次刷新個人最佳', icon: '秒', target: 1, rarity: 'hard' },
  { id: 'time_win_5',        name: '時空獵手', desc: '計時挑戰模式通關 5 次', icon: '時', target: 5, rarity: 'hard' },
  { id: 'hardcore_win',      name: '一命大師', desc: '一命模式通關', icon: '命', target: 1, rarity: 'extreme' },
  { id: 'daily_win',         name: '每日勇士', desc: '每日迷宮通關 1 次', icon: '日', target: 1, rarity: 'normal' },
  { id: 'daily_3',           name: '每日達人', desc: '每日迷宮通關 3 次', icon: '達', target: 3, rarity: 'hard' },
  // === v3.3 新成就（5 項，ACH_DEFS 66→71） ===
  { id: 'clair_first',       name: '透視初階', desc: '首次使用透視藥水', icon: '透', rarity: 'normal' },
  { id: 'clair_10',          name: '透視大師', desc: '累計使用透視藥水 10 次', icon: '透', target: 10, rarity: 'normal' },
  { id: 'daily_streak3',     name: '三日打卡', desc: '每日迷宮連續完成 3 天', icon: '三', target: 3, rarity: 'normal' },
  { id: 'daily_streak7',     name: '週年打卡', desc: '每日迷宮連續完成 7 天', icon: '週', target: 7, rarity: 'hard' },
  { id: 'gem_scout',         name: '寶石雷達', desc: '單局收集 20 顆寶石', icon: '寶', target: 20, rarity: 'normal' },
  // === v4.0 新成就（8 項：盾槍兵 / 煙霧彈 / 積水 / 哥布林 / 無盡 / 無衝刺 / 潛行） ===
  { id: 'lancer_backstab',   name: '破盾者',   desc: '從背面擊殺 5 隻盾槍兵', icon: '盾', target: 5, rarity: 'normal' },
  { id: 'smoke_master',      name: '煙霧大師', desc: '累計使用煙霧彈 10 次', icon: '霧', target: 10, rarity: 'normal' },
  { id: 'mire_walker',        name: '泥沼行者', desc: '單局穿越 15 格積水', icon: '沼', target: 15, rarity: 'normal' },
  { id: 'goblin_loot',        name: '哥布林剋星', desc: '擊殺 3 隻寶箱哥布林', icon: '哥', target: 3, rarity: 'normal' },
  { id: 'endless_5',          name: '無盡倖存', desc: '無盡模式存活 5 波', icon: '無', target: 5, rarity: 'hard' },
  { id: 'endless_10',         name: '迷宮深淵', desc: '無盡模式存活 10 波', icon: '淵', target: 10, rarity: 'extreme' },
  { id: 'no_dash_win',        name: '腳踏實地', desc: '不使用衝刺通關', icon: '步', target: 1, rarity: 'normal' },
  { id: 'crouch_win',         name: '潛行大師', desc: '蹲下時間超過 50% 通關', icon: '潛', target: 1, rarity: 'hard' },
  // === v5.0 新成就（9 項：相位幽靈 / 戰爭號角 / 加速地板 / 金礦與寶石獵人延伸 / 老手） ===
  { id: 'wraith_bane',        name: '破影者',   desc: '累計擊殺 5 隻相位幽靈', icon: '影', target: 5, rarity: 'normal' },
  { id: 'warhorn_10',         name: '號角軍團', desc: '累計使用戰爭號角 10 次', icon: '號', target: 10, rarity: 'normal' },
  { id: 'boost_rider',        name: '彈跳之星', desc: '單局踩過 15 格加速地板', icon: '彈', target: 15, rarity: 'normal' },
  { id: 'gold_rush_2',        name: '豐收暴發戶', desc: '金礦脈動期間單局連升 2 級', icon: '金', target: 1, rarity: 'hard' },
  { id: 'hunter_score50',     name: '寶石大盜', desc: '寶石獵人模式單局獲得 50 分', icon: '盜', target: 50, rarity: 'hard' },
  { id: 'hunter_combo',       name: '連續狩獵', desc: '寶石獵人模式 1 分鐘內連收 15 顆寶石', icon: '獵', target: 15, rarity: 'hard' },
  { id: 'wraith_no_blink',    name: '見招拆招', desc: '未被相位幽靈閃現貼身的情況下通關', icon: '拆', target: 1, rarity: 'hard' },
  { id: 'item_all5',          name: '五花八門', desc: '單局用過 5 種不同戰鬥道具', icon: '雜', target: 5, rarity: 'normal' },
  { id: 'veteran_50',         name: '迷宮老手', desc: '累計通關 50 次', icon: '老', target: 50, rarity: 'extreme' },
  // === v7.0 新模式成就（塔防 / 密室 / 潛入 / 獵殺）===
  { id: 'td_win',        name: '塔防指揮官', desc: '守住塔防全部波次並獲勝', icon: '塔', rarity: 'hard' },
  { id: 'td_clear',      name: '銅牆鐵壁', desc: '塔防一局內未讓家園倒塌並清完第 20 波', icon: '牆', rarity: 'extreme' },
  { id: 'escape_win',    name: '密室脫逃', desc: '解開密室三道謎題並逃出', icon: '室', rarity: 'hard' },
  { id: 'escape_clear',  name: '理論派', desc: '完整解開密室全部房間', icon: '解', rarity: 'normal' },
  { id: 'stealth_win',   name: '神不知鬼不覺', desc: '偷取寶物並安全逃出潛入迷宮', icon: '潛', rarity: 'hard' },
  { id: 'stealth_clean', name: '潛行大師', desc: '潛入模式全程未被抓獲通關', icon: '影', rarity: 'extreme' },
  { id: 'hunt_win',      name: '獵場老手', desc: '完成獵殺目標並抵達終點', icon: '獵', rarity: 'normal' },
  { id: 'hunt_all',      name: '全殲精英', desc: '獵殺模式殲滅全部精英目標', icon: '殲', rarity: 'hard' },
  // === v7.0 超大尺寸成就 ===
  { id: 'infinite_win',  name: '無盡征服者', desc: '通關無盡迷宮 (107x107)', icon: '盡', rarity: 'extreme' },
  { id: 'eternal_win',   name: '永劫倖存者', desc: '通關永劫迷宮 (129x129)', icon: '劫', rarity: 'extreme' },
];

let achievements = {};
function loadAchievements() {
  achievements = {};
  try {
    const raw = localStorage.getItem(ACH_KEY);
    if (raw) achievements = JSON.parse(raw) || {};
  } catch (e) {}
  for (const def of ACH_DEFS) {
    // B-09：損毀資料（布林/數字/陣列/null）一律重設為標準物件，避免 unlockedAchievement 寫入失敗
    const cur = achievements[def.id];
    if (!cur || typeof cur !== 'object' || Array.isArray(cur)) {
      achievements[def.id] = { unlocked: false, progress: 0, unlockedAt: 0 };
    }
  }
}
function saveAchievements() {
  try { localStorage.setItem(ACH_KEY, JSON.stringify(achievements)); } catch (e) {}
}
loadAchievements();

let achToastTimer = null;
let achToastQueue = [];
let achToastShowing = false;
function unlockAchievement(id) {
  const def = ACH_DEFS.find(a => a.id === id);
  if (!def) return; // 防護：成就 id 未定義時直接返回
  if (achievements[id] && achievements[id].unlocked) return;
  achievements[id] = achievements[id] || { unlocked: false, progress: 0 };
  achievements[id].unlocked = true;
  achievements[id].unlockedAt = Date.now();
  saveAchievements();
  // 成就 toast 佇列：最多堆疊 3 條，逐條輪播，避免同幀多成就互相覆蓋
  achToastQueue.push(def);
  if (achToastQueue.length > 3) achToastQueue.shift();
  if (!achToastShowing) showNextAchToast();
}
function showNextAchToast() {
  const def = achToastQueue.shift();
  const toast = document.getElementById('ach-toast');
  if (!def) {
    achToastShowing = false;
    if (toast) toast.classList.remove('show');
    return;
  }
  achToastShowing = true;
  document.getElementById('ach-toast-name').textContent = def.name;
  document.getElementById('ach-toast-desc').textContent = def.desc;
  document.getElementById('ach-toast-icon').textContent = def.icon;
  toast.classList.add('show');
  playAchievementSound();
  if (achToastTimer) clearTimeout(achToastTimer);
  achToastTimer = setTimeout(showNextAchToast, 2200);
}
function setAchProgress(id, progress) {
  if (!achievements[id] || achievements[id].unlocked) return;
  // 累計式進度：跨局只增不減，避免重開遊戲造成進度倒退
  achievements[id].progress = Math.max(achievements[id].progress || 0, progress);
  saveAchievements();
}
function playAchievementSound() {
  if (!audioCtx || !settings.soundOn) return;
  const now = audioCtx.currentTime;
  [880, 1108, 1318].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + idx * 0.1);
    gain.gain.setValueAtTime(0.0001, now + idx * 0.1);
    gain.gain.exponentialRampToValueAtTime(0.15, now + idx * 0.1 + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.1 + 0.4);
    osc.connect(gain); gain.connect(sfxGain);
    osc.start(now + idx * 0.1); osc.stop(now + idx * 0.1 + 0.45);
    cleanupOnEnded(osc, [gain]);
  });
}

// ============================================================
//  統計追蹤
// ============================================================
let stats = {
  totalPlayTime: 0,
  totalSteps: 0,
  totalGems: 0,
  totalKills: 0,
  totalDeaths: 0,
  totalWins: 0,
  totalKeysUsed: 0,
  totalItemsPicked: 0,
  totalCrystals: 0,
  highestLevel: 1,
  mostUsedSize: '',
  sizePlayCount: {},
  sizesUnlocked: {},
  winStreak: 0,
};
function loadStats() {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) Object.assign(stats, JSON.parse(raw));
  } catch (e) {}
  // 型別防護：localStorage 可能被寫壞，確保巢狀物件與數值欄位為正確型別
  if (typeof stats.sizePlayCount !== 'object' || stats.sizePlayCount === null || Array.isArray(stats.sizePlayCount)) stats.sizePlayCount = {};
  if (typeof stats.sizesUnlocked !== 'object' || stats.sizesUnlocked === null || Array.isArray(stats.sizesUnlocked)) stats.sizesUnlocked = {};
  const numFields = ['totalPlayTime','totalSteps','totalGems','totalKills','totalDeaths','totalWins',
    'totalKeysUsed','totalItemsPicked','totalCrystals','highestLevel','winStreak'];
  for (const f of numFields) {
    if (typeof stats[f] !== 'number' || isNaN(stats[f])) stats[f] = 0;
  }
  if (typeof stats.mostUsedSize !== 'string') stats.mostUsedSize = '';
}
function saveStats() {
  try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {}
}
loadStats();

function recordRunEnd(won) {
  // 測試模式：不統計、不解鎖成就，避免刷紀錄
  if (testMode) return;
  stats.totalPlayTime += gameElapsed;
  if (won) {
    stats.totalWins++;
    stats.winStreak++;
    stats.deathStreak = 0;
    if (stats.winStreak >= 3) unlockAchievement('win_streak3');
    if (stats.totalWins >= 50) unlockAchievement('veteran_50'); // v5.0：累計通關 50 次
  } else {
    stats.totalDeaths++;
    stats.winStreak = 0;
    stats.deathStreak = (stats.deathStreak || 0) + 1;
    unlockAchievement('first_death');
  }
  const sizeKey = useRandomMaze ? selectedMazeSize : 'custom';
  stats.sizePlayCount[sizeKey] = (stats.sizePlayCount[sizeKey] || 0) + 1;
  stats.sizesUnlocked[sizeKey] = true;
  let bestSize = '', bestCount = 0;
  for (const k in stats.sizePlayCount) {
    if (stats.sizePlayCount[k] > bestCount) { bestCount = stats.sizePlayCount[k]; bestSize = k; }
  }
  stats.mostUsedSize = bestSize;
  stats.totalGems += gemsCollected;
  if (stats.totalGems >= 50) unlockAchievement('gems_50');
  if (stats.totalPlayTime >= 600) unlockAchievement('playtime_10m');
  if (stats.totalSteps >= 1000) unlockAchievement('steps_1000');
  if (stats.totalKills >= 20) unlockAchievement('kills_20');
  const allSizes = Object.keys(MAZE_SIZES);
  if (allSizes.every(s => stats.sizesUnlocked[s])) unlockAchievement('all_sizes');
  saveStats();
}
