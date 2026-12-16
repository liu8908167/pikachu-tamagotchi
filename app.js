/* ==========================================================================
   ⚡ 皮卡丘的房間 — 2.5D 自主活體電子雞 (Living Autonomous Pikachu Room)
   ========================================================================== */

const SAVE_KEY = 'pikachu_cozy_tamagotchi_v1';
const CLOUD_API_BASE = 'https://pikachu-tamagotchi-api.liu8908167.workers.dev';
const COUPLE_TOKEN_KEY = 'pikachu_couple_token_v1';

function captureTokenFromUrl() {
  try {
    let token = '';
    const hash = window.location.hash || '';
    const hashMatch = hash.match(/token=([^&]+)/i);
    if (hashMatch && hashMatch[1]) {
      token = decodeURIComponent(hashMatch[1]).trim();
    } else {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get('token')) token = qs.get('token').trim();
    }
    if (token) {
      localStorage.setItem(COUPLE_TOKEN_KEY, token);
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname);
      }
      return token;
    }
    return localStorage.getItem(COUPLE_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

const cloud = {
  token: captureTokenFromUrl(),
  connected: false,
  syncing: false,
  version: 1,
  me: null,
  partner: null,
  partnerPetSummary: null,
  unreadNotes: 0,
  notes: [],
  lastSyncedAt: 0,
  lastError: '',
  saveTimer: null
};

const SPRITES = {
  idle: 'assets/pika-idle.png?v=8',
  walk: 'assets/pika-walk.png?v=8',
  walk2: 'assets/pika-walk-2.png?v=8',
  walkFront: 'assets/pika-walk-front.png?v=8',
  walkBack: 'assets/pika-walk-back.png?v=8',
  happy: 'assets/pika-happy.png?v=8',
  sleep: 'assets/pika-sleep.png?v=9'
};

// Preload all sprites into browser memory for zero-flicker frame alternation
const preloadedSprites = Object.values(SPRITES).map((url) => {
  const img = new Image();
  img.src = url;
  return img;
});

/* ---------- Canonical Solo Room POIs (Aligned to ROOM_SPEC.md & room-empty.jpg) ---------- */
const TABLE_SPLIT_Y = 69.5;
const AISLE_LEFT = { x: 22, y: 71 };
const AISLE_RIGHT = { x: 80, y: 71 };
const BED_ENTRY = { x: 61, y: 58.5 };
const BED_TUCK = { x: 71.5, y: 48.6 };

const ROOM_POIS = {
  desk: { x: 49.5, y: 63.8, label: '矮桌筆電', thought: '💻 看看筆電', face: 1, stayMs: 5200 },
  window: { x: 37, y: 59, label: '窗邊富士山', thought: '🗻 富士山好美', face: -1, stayMs: 5500 },
  woven_cushion: { x: 22, y: 61, label: '窗邊草編坐墊', thought: '☀️ 坐墊好舒服', face: 1, stayMs: 5200 },
  left_tatami: { x: 14, y: 67, label: '左側榻榻米', thought: '🌸 吹吹微風', face: 1, stayMs: 4600 },
  front_pillow: { x: 21, y: 82, label: '前方軟抱枕', thought: '🛋️ 抱枕好軟', face: 1, stayMs: 5000 },
  rug_front: { x: 55, y: 85, label: '客廳地毯', thought: '👋 陪我玩嘛！', face: 1, stayMs: 5000 },
  rug_right: { x: 77, y: 84, label: '右前榻榻米', thought: '⚡ 伸展一下！', face: -1, stayMs: 4600 },
  bed: { x: BED_ENTRY.x, y: BED_ENTRY.y, label: '皮卡丘小床', thought: '🛏️ 軟綿綿的被子', face: 1, stayMs: 5500 }
};

/* ---------- Real-Time Free Weather (Open-Meteo: Changhua & Yunlin, No Mock!) ---------- */
const WEATHER_LOCATIONS = [
  { id: 'changhua', city: '彰化縣', lat: 24.0518, lon: 120.5161 },
  { id: 'yunlin', city: '雲林縣', lat: 23.7092, lon: 120.4313 }
];

const WEATHER_CACHE_TTL_MS = 10 * 60 * 1000; // Refresh live weather every 10 minutes
const liveWeatherCache = {}; // { [locationId]: { fetchedAt, icon, temp, desc, humidity, tint, particle, ok } }

function getTaiwanSeason() {
  const month = new Date().getMonth() + 1;
  if (month >= 3 && month <= 5) return '春季';
  if (month >= 6 && month <= 8) return '夏季';
  if (month >= 9 && month <= 11) return '秋季';
  return '冬季';
}

function mapWmoWeatherCode(code, isDay) {
  if (code === 0) {
    return { icon: isDay ? '☀️' : '🌙', desc: isDay ? '晴朗' : '晴夜', tint: '', particle: 'dust' };
  }
  if (code === 1 || code === 2) {
    return { icon: isDay ? '⛅' : '☁️', desc: '多雲時晴', tint: '', particle: 'dust' };
  }
  if (code === 3) {
    return { icon: '☁️', desc: '陰天', tint: '', particle: 'dust' };
  }
  if (code === 45 || code === 48) {
    return { icon: '🌫️', desc: '有霧', tint: '', particle: 'dust' };
  }
  if ((code >= 51 && code <= 57)) {
    return { icon: '🌦️', desc: '毛毛雨', tint: 'weather-rain', particle: 'rain' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { icon: '🌧️', desc: code >= 80 ? '陣雨' : '下雨', tint: 'weather-rain', particle: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { icon: '❄️', desc: '降雪', tint: 'weather-snow', particle: 'snow' };
  }
  if (code >= 95 && code <= 99) {
    return { icon: '⛈️', desc: '雷陣雨', tint: 'weather-rain', particle: 'rain' };
  }
  return { icon: '☁️', desc: '多雲', tint: '', particle: 'dust' };
}

function getCurrentWeatherView() {
  const idx = (Number(state.weatherIdx) || 0) % WEATHER_LOCATIONS.length;
  const loc = WEATHER_LOCATIONS[idx] || WEATHER_LOCATIONS[0];
  const cached = liveWeatherCache[loc.id];
  const season = getTaiwanSeason();
  if (!cached) {
    return { id: loc.id, city: loc.city, icon: '⛅', temp: '--°', desc: '讀取中…', season, tint: '', particle: 'dust', ok: false };
  }
  return { id: loc.id, city: loc.city, season, ...cached };
}

async function fetchLiveWeatherForIndex(idx, { force = false, announce = false } = {}) {
  const loc = WEATHER_LOCATIONS[idx % WEATHER_LOCATIONS.length] || WEATHER_LOCATIONS[0];
  const existing = liveWeatherCache[loc.id];
  const isFresh = existing && existing.ok && (Date.now() - existing.fetchedAt < WEATHER_CACHE_TTL_MS);

  if (isFresh && !force) {
    if (announce) {
      const w = getCurrentWeatherView();
      setDialogue('皮卡丘', `即時天氣：${w.city}`, `皮卡！現在 ${w.city} 是「${w.desc} ${w.temp}」（濕度 ${w.humidity}%）喔！`);
    }
    renderAll();
    return;
  }

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,relative_humidity_2m,weather_code,is_day&timezone=Asia%2FTaipei`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const cur = data && data.current;
    if (!cur || typeof cur.temperature_2m !== 'number') throw new Error('Invalid Open-Meteo payload');

    const mapped = mapWmoWeatherCode(Number(cur.weather_code), cur.is_day !== 0);
    liveWeatherCache[loc.id] = {
      fetchedAt: Date.now(),
      ok: true,
      icon: mapped.icon,
      temp: `${Math.round(cur.temperature_2m)}°`,
      desc: mapped.desc,
      humidity: Math.round(Number(cur.relative_humidity_2m) || 0),
      tint: mapped.tint,
      particle: mapped.particle
    };
  } catch {
    if (!existing || !existing.ok) {
      liveWeatherCache[loc.id] = {
        fetchedAt: Date.now(),
        ok: false,
        icon: '⚠️',
        temp: '--°',
        desc: '無法取得',
        humidity: 0,
        tint: '',
        particle: 'dust'
      };
    }
  }

  renderAll();
  if (announce) {
    const w = getCurrentWeatherView();
    if (w.ok) {
      setDialogue('皮卡丘', `即時天氣：${w.city}`, `皮卡！現在 ${w.city} 是「${w.desc} ${w.temp}」（濕度 ${w.humidity}%）喔！`);
    } else {
      setDialogue('皮卡丘', `${w.city} 天氣連線失敗`, '皮卡…目前連不上即時氣象站，晚點再點一次天氣列試試看！');
    }
  }
}

// Relaxed "4 Check-ins Per Day" Balance (Every ~6 hours keeps Pikachu super happy!)
const HOURLY_DECAY = {
  hunger: 4.5,   // ~-27 per 6h (takes ~22h to go from 100 to 0)
  energy: 3.6,   // ~-21.6 per 6h (stays awake comfortably ~18h+)
  hygiene: 2.4,  // ~-14.4 per 6h
  mood: 2.5      // ~-15 per 6h
};

const FOODS = [
  { id: 'ketchup', name: '特級番茄醬', emoji: '🍅', hunger: 25, mood: 22, energy: 6, price: 20, desc: '皮卡丘最愛！一丟出去立刻衝過來吃' },
  { id: 'berry', name: '新鮮橙橙果', emoji: '🍊', hunger: 30, mood: 10, energy: 8, price: 15, desc: '爽口解餓，一顆撐好久' },
  { id: 'cake', name: '草莓鮮奶油蛋糕', emoji: '🍰', hunger: 36, mood: 24, energy: 8, price: 30, desc: '富士山下午茶甜點，心情大補血' },
  { id: 'pancake', name: '皮卡丘蜂蜜鬆餅', emoji: '🥞', hunger: 50, mood: 20, energy: 14, price: 40, desc: '超飽足暖心大餐，吃一頓飽半天' },
  { id: 'cocoa', name: '暖呼呼熱可可', emoji: '☕', hunger: 16, mood: 18, energy: 36, price: 25, desc: '快速補滿精神、暖到心底' }
];

const ACCESSORIES = [
  { id: 'none', name: '預設造型', emoji: '', icon: '✨', price: 0, desc: '經典針織聖誕帽原味造型' },
  { id: 'crown', name: '迷你金皇冠', emoji: '👑', icon: '👑', price: 80, desc: '跟著皮卡丘到處走的閃亮皇冠' },
  { id: 'flower', name: '櫻花小花圈', emoji: '🌸', icon: '🌸', price: 55, desc: '沾著春天香氣的溫柔髮飾' },
  { id: 'glasses', name: '酷炫太陽眼鏡', emoji: '🕶️', icon: '🕶️', price: 65, desc: '散步也要保持時尚氣場' },
  { id: 'ribbon', name: '粉紅蝴蝶結', emoji: '🎀', icon: '🎀', price: 50, desc: '柔柔粉粉的可愛蝴蝶結髮飾' },
  { id: 'star', name: '閃耀星星髮夾', emoji: '🌟', icon: '🌟', price: 70, desc: '夜晚在房間裡會微微發光喔' }
];

const MEMORIES = [
  { id: 'first_meet', emoji: '⚡', name: '初見皮卡丘', desc: '第一次來到皮卡丘的溫馨小房間' },
  { id: 'ketchup_love', emoji: '🍅', name: '番茄醬真愛粉', desc: '丟番茄醬讓皮卡丘衝過去吃' },
  { id: 'ditto_master', emoji: '🔎', name: '找番茄醬達人', desc: '完成《番茄醬藏在哪？》眼力小遊戲' },
  { id: 'mimikyu_gift', emoji: '📦', name: '神秘快遞驚喜', desc: '拆開送到門口的驚喜小包裹' },
  { id: 'porygon_glitch', emoji: '💻', name: '深夜追螢幕派對', desc: '陪皮卡丘一起玩筆電霓虹濾鏡' },
  { id: 'wooper_splash', emoji: '🫧', name: '亮晶晶大掃除', desc: '把榻榻米打掃得一塵不染、幫皮卡丘梳毛' },
  { id: 'good_night', emoji: '🌙', name: '富士山好眠夜', desc: '看皮卡丘自己走到床上縮成一團睡覺' },
  { id: 'recovered', emoji: '💊', name: '細心小護士', desc: '細心照顧著涼感冒的皮卡丘康復' },
  { id: 'berry_champ', emoji: '🏆', name: '接樹果高手', desc: '在「接樹果大作戰」拿到 100 分以上' },
  { id: 'fuji_walk', emoji: '🗻', name: '富士山散步明信片', desc: '讓皮卡丘出門散步並平安帶回紀念品' },
  { id: 'power_outage', emoji: '💡', name: '十萬伏特發電機', desc: '經歷房間停電並靠皮卡丘化解危機' },
  { id: 'best_friend', emoji: '💖', name: '永遠的好夥伴', desc: '與皮卡丘親密等級達到 Lv.3' }
];

const RANKS = [
  { level: 1, title: '新手訓練家' },
  { level: 2, title: '貼心照顧者' },
  { level: 3, title: '皮卡丘摯友' },
  { level: 4, title: '富士山好夥伴' },
  { level: 5, title: '傳說寶可夢大師' }
];

const RANDOM_EVENTS = [
  {
    id: 'ketchup_missing',
    emoji: '🍅',
    title: '失蹤的番茄醬大危機！',
    banner: '皮卡丘在房間到處翻找番茄醬！',
    desc: '皮卡丘剛才想配點心吃，卻發現最心愛的番茄醬不見了！他正一臉委屈地在榻榻米上團團轉。',
    choices: [
      {
        label: '立刻幫他翻找軟抱枕與坐墊',
        hint: '心情 +16 · 獲得番茄醬 ×1',
        run: (s) => {
          applyDeltas(s, { mood: 16, bond: 12, energy: -3 });
          s.inventory.ketchup = (s.inventory.ketchup || 0) + 1;
          unlockMemory(s, 'ketchup_love');
          sendPikachuTo('front_pillow', '🍅 找到啦！', () => celebratePose(3000));
          return { speaker: '皮卡丘', hint: '抱緊番茄醬蹭蹭', text: '皮卡丘～♪ 原來滾到前方軟抱枕後面了！謝謝你幫我找到！' };
        }
      },
      {
        label: '直接丟一塊草莓蛋糕安慰他',
        hint: '丟出草莓蛋糕讓皮卡丘去吃！',
        run: (s) => {
          applyDeltas(s, { mood: 10, bond: 8 });
          dropSnackInRoom(FOODS.find((f) => f.id === 'cake'));
          return { speaker: '皮卡丘', hint: '眼睛瞬間發亮', text: '皮卡！草莓蛋糕掉在地毯上了！我馬上跑過去吃！' };
        }
      }
    ]
  },
  {
    id: 'power_outage',
    emoji: '⚡',
    title: '突發狀況！房間小停電',
    banner: '電燈閃了一下突然暗下來了！',
    desc: '外頭風勢變大，房間的燈串突然閃爍變暗，筆電也跳出低電量警告！',
    choices: [
      {
        label: '「皮卡丘，微弱發電幫筆電充電！」',
        hint: '精神 -6 · 皮卡幣 +35 · 解鎖圖鑑',
        run: (s) => {
          applyDeltas(s, { energy: -6, mood: 14, bond: 15, coins: 35 });
          unlockMemory(s, 'power_outage');
          sendPikachuTo('desk', '⚡ 充電中！', () => celebratePose(3000));
          return { speaker: '皮卡丘', hint: '臉頰劈啪作響', text: '皮卡——丘⚡！跑回筆電旁幫忙充電，燈串也重新亮起來了！' };
        }
      },
      {
        label: '乾脆開小夜燈到床上一起放空休息',
        hint: '精神 +16 · 心情 +12',
        run: (s) => {
          applyDeltas(s, { energy: 16, mood: 12, bond: 10 });
          unlockMemory(s, 'power_outage');
          sendPikachuTo('bed', '🌙 好溫馨', null);
          return { speaker: '皮卡丘', hint: '窩在軟綿綿的被子上', text: '皮卡～（在柔和的微光下放鬆休息，反而變成最療癒的停電時光。）' };
        }
      }
    ]
  },
  {
    id: 'mystery_parcel',
    emoji: '📦',
    title: '門口收到神秘小包裹！',
    banner: '玄關送來一個寄給皮卡丘的可愛紙箱！',
    desc: '一個繫著黃色緞帶的小包裹送到房間，上面寫著「給最努力生活的小電鼠」，皮卡丘好奇地歪著頭！',
    choices: [
      {
        label: '馬上一起拆開看看裡面是什麼！',
        hint: '獲得橙橙果 ×1 與隨機皮卡幣',
        run: (s) => {
          const bonusCoins = 25 + Math.floor(Math.random() * 21);
          s.inventory.berry = (s.inventory.berry || 0) + 1;
          applyDeltas(s, { mood: 16, bond: 12, coins: bonusCoins });
          unlockMemory(s, 'mimikyu_gift');
          sendPikachuTo('rug_front', '🎁 好開心！', () => celebratePose(3000));
          return { speaker: '皮卡丘', hint: '開心地轉圈圈', text: `皮卡丘！裡面是香甜的橙橙果和 ${bonusCoins} 枚皮卡幣！今天運氣超好！` };
        }
      },
      {
        label: '先讓皮卡丘拿著空紙箱鑽進去玩',
        hint: '心情 +20 · 親密 +14',
        run: (s) => {
          applyDeltas(s, { mood: 20, bond: 14, coins: 20 });
          unlockMemory(s, 'mimikyu_gift');
          sendPikachuTo('rug_front', '📦 紙箱秘密基地!', () => celebratePose(2800));
          return { speaker: '皮卡丘', hint: '從紙箱裡探出兩隻耳朵', text: '皮卡皮！（果然紙箱對毛茸茸的小動物有著無法抗拒的魔力！）' };
        }
      }
    ]
  },
  {
    id: 'laptop_screensaver',
    emoji: '💻',
    title: '筆電跳出閃亮亮的螢幕保護程式！',
    banner: '筆電螢幕上出現跑來跑去的復古像素星星！',
    desc: '矮桌上的筆電突然跳出超炫的復古像素霓虹畫面，皮卡丘看得眼睛一閃一閃的！',
    choices: [
      {
        label: '陪皮卡丘一起整理桌面與筆記',
        hint: '皮卡幣 +30 · 精神 -4',
        run: (s) => {
          applyDeltas(s, { coins: 30, energy: -4, mood: 12, bond: 10 });
          unlockMemory(s, 'porygon_glitch');
          sendPikachuTo('desk', '💻 整理完成', () => celebratePose(2200));
          return { speaker: '皮卡丘', hint: '小手敲敲鍵盤', text: '皮卡～桌面整理得超整齊，還順手賺到 30 枚皮卡幣！' };
        }
      },
      {
        label: '開啟 9 秒「復古霓虹派對濾鏡」！',
        hint: '心情 +18 · 切換復古氛圍',
        run: (s) => {
          applyDeltas(s, { mood: 18, bond: 10, coins: 15 });
          unlockMemory(s, 'porygon_glitch');
          toggleGlitchTemporarily(9000);
          sendPikachuTo('rug_front', '✨ 派對時間!', () => celebratePose(3500));
          return { speaker: '皮卡丘', hint: '跟著節奏開心彈跳', text: '皮卡丘～♪ 整個房間閃起夢幻復古光暈，開心到原地跳起來了！' };
        }
      }
    ]
  },
  {
    id: 'window_butterfly',
    emoji: '🦋',
    title: '窗外飛來一隻發光小蝴蝶！',
    banner: '窗台櫻花枝上停了一隻漂亮的藍蝴蝶！',
    desc: '一隻翅膀亮晶晶的小蝴蝶停在窗台的櫻花枝上，皮卡丘躡手躡腳地往窗邊走去，怕把牠嚇跑！',
    choices: [
      {
        label: '一起坐在草編坐墊上靜靜觀察',
        hint: '心情 +18 · 精神 +12',
        run: (s) => {
          applyDeltas(s, { mood: 18, energy: 12, bond: 12, coins: 15 });
          sendPikachuTo('woven_cushion', '🦋 好漂亮…', () => celebratePose(2400));
          return { speaker: '皮卡丘', hint: '趴在草編坐墊上', text: '（小蝴蝶輕輕拍動翅膀飛向富士山，皮卡丘滿足地笑了。）' };
        }
      },
      {
        label: '悄悄幫皮卡丘和蝴蝶拍下合照',
        hint: '親密 +16 · 皮卡幣 +25',
        run: (s) => {
          applyDeltas(s, { mood: 14, bond: 16, coins: 25 });
          sendPikachuTo('window', '📸 咔嚓！', () => celebratePose(2600));
          return { speaker: '皮卡丘', hint: '耳朵微微往前傾', text: '皮卡！這張窗邊逆光毛茸茸側臉照可以當手機桌布了！' };
        }
      }
    ]
  },
  {
    id: 'cozy_cocoa_time',
    emoji: '☕',
    title: '悠閒的午後熱可可時間',
    banner: '桌上的皮卡丘馬克杯飄出香甜的熱可可香氣！',
    desc: '窗外吹來涼涼的微風，正是喝一杯暖呼呼熱可可的好時候。你想幫皮卡丘怎麼加料？',
    choices: [
      {
        label: '放滿軟綿綿的烤棉花糖！',
        hint: '精神 +18 · 心情 +16',
        run: (s) => {
          applyDeltas(s, { energy: 18, mood: 16, hunger: 12, bond: 10 });
          sendPikachuTo('desk', '☕ 暖呼呼～', () => celebratePose(2600));
          return { speaker: '皮卡丘', hint: '嘴邊沾了一圈白鬍子', text: '皮卡丘～☕ 棉花糖融化在嘴裡好幸福，整個人都暖起來了！' };
        }
      },
      {
        label: '直接丟一份蜂蜜鬆餅配下午茶',
        hint: '丟出蜂蜜鬆餅到地上！',
        run: (s) => {
          applyDeltas(s, { mood: 12, bond: 10 });
          dropSnackInRoom(FOODS.find((f) => f.id === 'pancake'));
          return { speaker: '皮卡丘', hint: '雙眼放光衝過去', text: '皮卡！！有熱可可又有蜂蜜鬆餅，今天是最棒的一天！' };
        }
      }
    ]
  },
  {
    id: 'fuji_miracle',
    emoji: '🗻',
    title: '窗外出現富士山限定奇景！',
    banner: '快看窗外！富士山上空出現夢幻彩霞！',
    desc: '窗外的富士山雲霧散開，雪頂映著粉金色的光芒，皮卡丘忍不住想跑到窗邊看！',
    choices: [
      {
        label: '陪皮卡丘一起到窗邊拍紀念照！',
        hint: '心情 +18 · 親密 +14 · 皮卡幣 +25',
        run: (s) => {
          applyDeltas(s, { mood: 18, bond: 14, coins: 25 });
          sendPikachuTo('window', '📸 咔嚓！', () => celebratePose(3200));
          return { speaker: '皮卡丘', hint: '跑到窗邊舉手歡呼', text: '皮卡丘～🗻 窗外的富士山和櫻花一起入鏡超夢幻的！' };
        }
      },
      {
        label: '泡杯熱茶靜靜看著窗外休息',
        hint: '精神 +18 · 心情 +12',
        run: (s) => {
          applyDeltas(s, { energy: 18, mood: 12, bond: 10 });
          sendPikachuTo('woven_cushion', '🍵 好放鬆', null);
          return { speaker: '皮卡丘', hint: '坐在草編坐墊望向富士山', text: '（暖暖的茶香配上遠方的富士山，疲勞一下子全消散了。）' };
        }
      }
    ]
  }
];

const CHAR_LINES = {
  pikachu: {
    normal: [
      { hint: '豎起毛茸茸的耳朵', text: '皮卡皮！點一下房間地板，我就會自己小跑過去找你喔！' },
      { hint: '被摸頭超開心', text: '皮卡丘～♪ 軟綿綿的毛被摸得好舒服，臉頰都要發電了！' },
      { hint: '在自己房間裡自在散步', text: '皮卡～剛才去窗邊草編坐墊看了富士山，等等想去前方軟抱枕窩一下！' },
      { hint: '舔舔嘴唇', text: '皮卡皮卡！如果丟一瓶番茄醬在地上，我一定用最快速度衝過去！' }
    ],
    sleep: [
      { hint: '縮成一團毛球熟睡中', text: '（小聲呢喃）皮卡……呼嚕……滿滿的番茄醬山……Zzz' },
      { hint: '耳朵微微動了一下', text: '（睡得很香甜，呼吸一起一伏）Zzz……' }
    ],
    hungry: [
      { hint: '肚子咕嚕嚕叫', text: '皮卡……肚子餓了，點下方「房間按鍵 → 丟零食」丟點東西給我吃吧！' }
    ],
    sick: [
      { hint: '額頭熱熱的', text: '皮卡……嗚嗚，好像著涼感冒了，快按「照顧」給我吃藥休息……' }
    ],
    tired: [
      { hint: '打了個大哈欠', text: '皮卡……眼皮好重喔，等一下我要自己走到右邊床上睡一下……' }
    ]
  }
};

/* ---------- Web Audio Cute Chiptune Synth ---------- */
const SoundFX = (() => {
  let ctx = null;
  function getCtx() {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) ctx = new AudioCtx();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, duration, type = 'sine', gainVal = 0.08, delay = 0) {
    if (!state || !state.soundEnabled) return;
    const c = getCtx();
    if (!c) return;
    const now = c.currentTime + delay;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    tap() { tone(587.3, 0.08, 'triangle', 0.07); tone(880, 0.09, 'sine', 0.06, 0.05); },
    step() { tone(310, 0.035, 'sine', 0.025); },
    pika() { tone(880, 0.09, 'sine', 0.08, 0); tone(1174.6, 0.11, 'sine', 0.08, 0.08); tone(1396.9, 0.16, 'triangle', 0.07, 0.17); },
    eat() { tone(440, 0.07, 'square', 0.04, 0); tone(554.3, 0.07, 'square', 0.04, 0.09); tone(659.2, 0.12, 'triangle', 0.06, 0.18); },
    clean() { tone(659.2, 0.08, 'sine', 0.06, 0); tone(987.7, 0.10, 'sine', 0.06, 0.07); tone(1318.5, 0.14, 'sine', 0.06, 0.14); },
    sleep() { tone(523.2, 0.22, 'sine', 0.05, 0); tone(440, 0.28, 'sine', 0.05, 0.2); tone(392, 0.36, 'sine', 0.04, 0.44); },
    alert() { tone(784, 0.1, 'triangle', 0.08, 0); tone(1046.5, 0.14, 'triangle', 0.08, 0.12); tone(784, 0.1, 'triangle', 0.06, 0.26); },
    coin() { tone(987.7, 0.07, 'square', 0.04, 0); tone(1318.5, 0.16, 'square', 0.045, 0.07); },
    win() { [523.2, 659.2, 783.9, 1046.5].forEach((f, i) => tone(f, 0.16, 'triangle', 0.07, i * 0.09)); },
    oops() { tone(320, 0.14, 'sawtooth', 0.04, 0); tone(220, 0.2, 'sawtooth', 0.04, 0.13); }
  };
})();

/* ---------- Persistent Game State ---------- */
function createDefaultState() {
  const now = Date.now();
  return {
    energy: 92,
    mood: 74,
    hunger: 48,
    hygiene: 90,
    bond: 25,
    level: 1,
    coins: 120,
    weatherIdx: 0,
    isSleeping: false,
    isSick: false,
    glitchMode: false,
    soundEnabled: true,
    timeSpeed: 1,
    accessory: 'none',
    ownedAccessories: ['none'],
    inventory: { ketchup: 2, berry: 3, cake: 1, pancake: 1, cocoa: 2 },
    messes: [],
    gifts: [],
    snacks: [], // dropped physical snacks in the room! { id, foodId, emoji, name, x, y }
    memories: ['first_meet'],
    diary: [{ time: formatClock(now), text: '來到皮卡丘的溫馨房間！他在榻榻米上自由自在地探索中。' }],
    pendingEventId: null,
    outingEndAt: 0,
    outingPlace: '',
    createdAt: now,
    lastTickAt: now,
    lastEventAt: now,
    lastMessAt: now,
    relaxedMigrated: true
  };
}

let state = loadState();
let lastPetAt = 0;
let activeMiniGameCleanup = null;

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    const def = createDefaultState();
    const loaded = {
      ...def,
      ...parsed,
      inventory: { ...def.inventory, ...(parsed.inventory || {}) },
      messes: Array.isArray(parsed.messes) ? parsed.messes : [],
      gifts: Array.isArray(parsed.gifts) ? parsed.gifts : [],
      snacks: Array.isArray(parsed.snacks) ? parsed.snacks : [],
      memories: Array.isArray(parsed.memories) ? parsed.memories : ['first_meet'],
      diary: Array.isArray(parsed.diary) ? parsed.diary : def.diary,
      ownedAccessories: Array.isArray(parsed.ownedAccessories) ? parsed.ownedAccessories : ['none']
    };
    // One-time gentle recovery for players migrating from the old fast-decay pace
    if (!parsed.relaxedMigrated) {
      loaded.relaxedMigrated = true;
      loaded.isSick = false;
      loaded.messes = [];
      loaded.energy = Math.max(loaded.energy, 80);
      loaded.mood = Math.max(loaded.mood, 80);
      loaded.hunger = Math.max(loaded.hunger, 75);
      loaded.hygiene = Math.max(loaded.hygiene, 88);
      loaded.lastTickAt = Date.now();
      loaded.diary.unshift({
        time: formatClock(Date.now()),
        text: '🌿 已切換為「輕鬆養生節奏」（一天開 4 次就能顧好），皮卡丘也元氣滿滿恢復健康囉！'
      });
    }
    // Clear any stale event ID removed during update
    if (loaded.pendingEventId && !RANDOM_EVENTS.some((e) => e.id === loaded.pendingEventId)) {
      loaded.pendingEventId = null;
    }
    return loaded;
  } catch {
    return createDefaultState();
  }
}

function saveState(skipCloud = false) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {}
  if (!skipCloud && cloud.token && cloud.connected) {
    scheduleCloudSave();
  }
}

/* ---------- Cloud Save & Couple Interaction Client (Cloudflare Workers + D1) ---------- */
async function cloudFetch(path, options = {}) {
  if (!cloud.token) throw new Error('NO_TOKEN');
  const headers = {
    Authorization: `Bearer ${cloud.token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(`${CLOUD_API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, data };
}

function applyCloudRoomState(room) {
  if (!room || !room.state) return;
  const s = room.state;
  const def = createDefaultState();
  state = {
    ...def,
    ...state,
    energy: typeof s.energy === 'number' ? s.energy : state.energy,
    mood: typeof s.mood === 'number' ? s.mood : state.mood,
    hunger: typeof s.hunger === 'number' ? s.hunger : state.hunger,
    hygiene: typeof s.hygiene === 'number' ? s.hygiene : state.hygiene,
    bond: typeof s.bond === 'number' ? s.bond : state.bond,
    level: typeof s.level === 'number' ? s.level : state.level,
    coins: typeof s.coins === 'number' ? s.coins : state.coins,
    weatherIdx: typeof s.weatherIdx === 'number' ? (s.weatherIdx % WEATHER_LOCATIONS.length) : state.weatherIdx,
    isSleeping: Boolean(s.isSleeping),
    isSick: Boolean(s.isSick),
    glitchMode: Boolean(s.glitchMode),
    accessory: s.accessory || 'none',
    pendingEventId: s.pendingEventId || null,
    outingEndAt: Number(s.outingEndAt) || 0,
    outingPlace: s.outingPlace || '',
    ownedAccessories: Array.isArray(s.ownedAccessories) ? s.ownedAccessories : ['none'],
    inventory: s.inventory && typeof s.inventory === 'object' ? { ...def.inventory, ...s.inventory } : def.inventory,
    messes: Array.isArray(s.messes) ? s.messes : [],
    gifts: Array.isArray(s.gifts) ? s.gifts : [],
    snacks: Array.isArray(s.snacks) ? s.snacks : [],
    memories: Array.isArray(s.memories) ? s.memories : ['first_meet'],
    lastTickAt: Number(s.lastTickAt) || Date.now(),
    lastEventAt: Number(s.lastEventAt) || Date.now(),
    lastMessAt: Number(s.lastMessAt) || Date.now()
  };
  cloud.version = room.version || 1;
  if (state.isSleeping) {
    tuckPikachuIntoBed();
  } else if (actor.pose === 'sleep') {
    hopPikachuOutOfBed();
  }
  saveState(true);
}

async function syncFromCloud({ silent = true } = {}) {
  if (!cloud.token) {
    renderCoupleHud();
    return false;
  }
  cloud.syncing = true;
  cloud.lastError = '';
  renderCoupleHud();
  try {
    const { status, ok, data } = await cloudFetch('/api/room');
    if (status === 401) {
      cloud.connected = false;
      cloud.lastError = '通行碼無效，請重新輸入';
      renderCoupleHud();
      return false;
    }
    if (!ok) throw new Error(data.error || `HTTP ${status}`);

    const members = Array.isArray(data.members) ? data.members : [];
    cloud.me = members.find((m) => m.id === data.meId) || null;
    cloud.partner = members.find((m) => m.id !== data.meId) || null;
    cloud.notes = Array.isArray(data.notes) ? data.notes : [];
    cloud.unreadNotes = cloud.notes.filter((n) => n.receiverId === data.meId && !n.isRead).length;
    if (data.partnerRoom && data.partnerRoom.state) {
      cloud.partnerPetSummary = {
        petName: data.partnerRoom.petName || '皮卡丘',
        energy: data.partnerRoom.state.energy,
        mood: data.partnerRoom.state.mood,
        hunger: data.partnerRoom.state.hunger,
        isSleeping: Boolean(data.partnerRoom.state.isSleeping),
        updatedAt: data.partnerRoom.updatedAt || 0
      };
    }

    // Only overwrite local state if cloud has been saved at least once (updatedAt > 0), otherwise push local state up!
    if (data.room && data.room.updatedAt > 0) {
      applyCloudRoomState(data.room);
    } else if (data.room) {
      cloud.version = data.room.version || 1;
      cloud.connected = true;
      await pushCloudSave();
    }

    cloud.connected = true;
    cloud.lastSyncedAt = Date.now();
    renderAll();
    if (!silent) {
      const name = cloud.me ? cloud.me.displayName : '你';
      setDialogue('雲端同步', `已連線：${name}的專屬存檔`, `皮卡！已經同步你的專屬皮卡丘雲端存檔（v${cloud.version}）囉！`);
    }
    return true;
  } catch (err) {
    cloud.lastError = err.message || '連線失敗';
    renderCoupleHud();
    return false;
  } finally {
    cloud.syncing = false;
    renderCoupleHud();
  }
}

function scheduleCloudSave() {
  if (cloud.saveTimer) clearTimeout(cloud.saveTimer);
  cloud.saveTimer = setTimeout(() => {
    cloud.saveTimer = null;
    pushCloudSave();
  }, 1200);
}

async function pushCloudSave(careLog = null) {
  if (!cloud.token || !cloud.connected) return;
  try {
    const payload = { expectedVersion: cloud.version, state };
    if (careLog) payload.careLog = careLog;
    const { status, ok, data } = await cloudFetch('/api/room', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    if (status === 409 && data.latest) {
      // Newer save exists from another device: adopt version and retry once with current state
      cloud.version = data.latest.version;
      const retry = await cloudFetch('/api/room', {
        method: 'PUT',
        body: JSON.stringify({ expectedVersion: cloud.version, state, force: true })
      });
      if (retry.ok && retry.data.room) {
        cloud.version = retry.data.room.version;
        cloud.lastSyncedAt = Date.now();
      }
      renderCoupleHud();
      return;
    }
    if (ok && data.room) {
      cloud.version = data.room.version;
      cloud.lastSyncedAt = Date.now();
      cloud.lastError = '';
      renderCoupleHud();
    }
  } catch {
    // Keep local save safe; next action or heartbeat will retry
  }
}

async function runCloudHeartbeat() {
  if (!cloud.token || !cloud.connected || document.hidden) return;
  try {
    const { ok, data } = await cloudFetch('/api/heartbeat', { method: 'POST' });
    if (!ok) return;
    cloud.partner = data.partner || cloud.partner;
    cloud.partnerPetSummary = data.partnerPetSummary || cloud.partnerPetSummary;
    const prevUnread = cloud.unreadNotes;
    cloud.unreadNotes = Number(data.unreadNotes) || 0;
    if (cloud.unreadNotes > prevUnread) {
      SoundFX.pika();
      spawnParticle('💌 收到紙條！', 50, 32, '#ff8ba7');
    }
    // If another device saved a newer version of our own room, pull it!
    if (typeof data.roomVersion === 'number' && data.roomVersion > cloud.version && !cloud.saveTimer) {
      await syncFromCloud({ silent: true });
      return;
    }
    renderCoupleHud();
  } catch {}
}

function renderCoupleHud() {
  if (!els.coupleBtn) return;
  els.coupleDot.className = 'couple-dot';
  if (!cloud.token || !cloud.connected) {
    els.coupleLabel.textContent = cloud.token ? '☁️ 連線中' : '☁️ 登入';
    els.coupleUnreadBadge.classList.add('hidden');
    return;
  }
  if (cloud.partner && cloud.partner.isOnline) {
    els.coupleDot.classList.add('partner-online');
    els.coupleLabel.textContent = `${cloud.partner.avatarEmoji || '💛'} 在線`;
  } else {
    els.coupleDot.classList.add('synced');
    els.coupleLabel.textContent = cloud.me ? `${cloud.me.avatarEmoji || '⚡'} ${cloud.me.displayName}` : '☁️ 已同步';
  }
  if (cloud.unreadNotes > 0) {
    els.coupleUnreadBadge.textContent = cloud.unreadNotes > 9 ? '9+' : String(cloud.unreadNotes);
    els.coupleUnreadBadge.classList.remove('hidden');
  } else {
    els.coupleUnreadBadge.classList.add('hidden');
  }
}

function formatRelativeTime(ts) {
  if (!ts) return '尚未上線';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return '剛剛';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分鐘前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小時前`;
  return `${Math.floor(diffSec / 86400)} 天前`;
}

async function openCoupleModal() {
  if (cloud.token && cloud.connected) {
    await syncFromCloud({ silent: true });
    // Mark incoming unread notes as read when opening panel
    const myId = cloud.me ? cloud.me.id : null;
    const unreadIncoming = cloud.notes.filter((n) => n.receiverId === myId && !n.isRead);
    for (const n of unreadIncoming) {
      cloudFetch(`/api/notes/${n.id}/read`, { method: 'PATCH' }).catch(() => {});
      n.isRead = true;
    }
    cloud.unreadNotes = 0;
    renderCoupleHud();
  }

  openModal('☁️ 雲端存檔與情侶互動', (container) => {
    if (!cloud.token || !cloud.connected) {
      const card = document.createElement('div');
      card.className = 'couple-card';
      card.innerHTML = `
        <div class="couple-card-title"><span>🔑 登入你的專屬皮卡丘存檔</span></div>
        <p style="font-size:12.5px;color:#5c4636;margin:0 0 8px;">貼上你的專屬通行碼（或直接點擊專屬連結）就會自動永久記住，你跟女友的皮卡丘存檔完全獨立不互蓋！</p>
        ${cloud.lastError ? `<p style="font-size:12px;color:#c93b52;margin:0 0 8px;font-weight:700;">⚠️ ${cloud.lastError}</p>` : ''}
        <div class="couple-input-row">
          <input class="couple-input" id="coupleTokenInput" type="password" placeholder="貼上專屬通行碼 (pika_...)" />
          <button class="couple-btn" id="coupleLoginSubmit">連線</button>
        </div>
      `;
      container.appendChild(card);
      const inp = card.querySelector('#coupleTokenInput');
      const btn = card.querySelector('#coupleLoginSubmit');
      btn.addEventListener('click', async () => {
        const val = (inp.value || '').trim();
        if (!val) return;
        cloud.token = val;
        localStorage.setItem(COUPLE_TOKEN_KEY, val);
        btn.textContent = '連線中…';
        const ok = await syncFromCloud({ silent: false });
        if (ok) {
          closeModal();
          openCoupleModal();
        } else {
          openCoupleModal();
        }
      });
      return;
    }

    const meName = cloud.me ? cloud.me.displayName : '我';
    const partnerName = cloud.partner ? cloud.partner.displayName : '對方';
    const partnerOnline = cloud.partner && cloud.partner.isOnline;

    // 1. Partner live status & pet summary
    const partnerCard = document.createElement('div');
    partnerCard.className = 'couple-card';
    const pSum = cloud.partnerPetSummary;
    partnerCard.innerHTML = `
      <div class="couple-card-title">
        <span>${cloud.partner ? cloud.partner.avatarEmoji : '💛'} ${partnerName}的房間</span>
        <span style="font-size:11px;color:${partnerOnline ? '#1f9d4c' : '#8a7462'};">
          ${partnerOnline ? '● 正在線' : `上次在線：${formatRelativeTime(cloud.partner && cloud.partner.lastSeenAt)}`}
        </span>
      </div>
      <div class="couple-partner-stats">
        ${pSum ? `
          <span class="couple-stat-tag">${pSum.isSleeping ? '🛏️ 鑽被窩熟睡中' : '⚡ 活動中'}</span>
          <span class="couple-stat-tag">🔋 精神 ${Math.round(pSum.energy)}</span>
          <span class="couple-stat-tag">💗 心情 ${Math.round(pSum.mood)}</span>
          <span class="couple-stat-tag">🍰 肚子 ${Math.round(pSum.hunger)}</span>
        ` : '<span class="couple-stat-tag">尚未同步存檔</span>'}
      </div>
    `;
    container.appendChild(partnerCard);

    // 2. Couple notes & poke
    const notesCard = document.createElement('div');
    notesCard.className = 'couple-card';
    notesCard.innerHTML = `
      <div class="couple-card-title">
        <span>💌 情侶悄悄話紙條</span>
        <button class="couple-btn pink" id="couplePokeBtn">👉 戳${partnerName}一下</button>
      </div>
      <div class="couple-input-row">
        <input class="couple-input" id="coupleNoteInput" maxlength="200" placeholder="留張小紙條給${partnerName}…" />
        <button class="couple-btn" id="coupleSendNoteBtn">送出</button>
      </div>
      <div class="couple-note-list" id="coupleNoteList"></div>
    `;
    container.appendChild(notesCard);

    const listEl = notesCard.querySelector('#coupleNoteList');
    if (cloud.notes.length === 0) {
      listEl.innerHTML = '<div style="font-size:12px;color:#8a7462;text-align:center;padding:8px;">還沒有紙條，快留一句悄悄話吧 💛</div>';
    } else {
      cloud.notes.slice(0, 15).forEach((n) => {
        const isFromMe = cloud.me && n.senderId === cloud.me.id;
        const item = document.createElement('div');
        item.className = `couple-note-item ${isFromMe ? '' : 'from-partner'}`;
        item.innerHTML = `
          <div class="couple-note-meta">
            <span>${n.emoji || '💌'} ${isFromMe ? meName : partnerName}</span>
            <span>${formatRelativeTime(n.createdAt)}</span>
          </div>
          <div>${n.content.replace(/</g, '&lt;')}</div>
        `;
        listEl.appendChild(item);
      });
    }

    const sendNote = async (noteType, emoji, content) => {
      if (!content.trim()) return;
      const { ok } = await cloudFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({ noteType, emoji, content: content.trim() })
      });
      if (ok) {
        SoundFX.pika();
        await syncFromCloud({ silent: true });
        openCoupleModal();
      }
    };

    notesCard.querySelector('#couplePokeBtn').addEventListener('click', () => {
      sendNote('poke', '👉⚡', `${meName}戳了你一下，提醒你來看看皮卡丘！`);
    });
    notesCard.querySelector('#coupleSendNoteBtn').addEventListener('click', () => {
      const val = notesCard.querySelector('#coupleNoteInput').value;
      sendNote('love_note', '💌', val);
    });

    // 3. My cloud save info & nickname
    const meCard = document.createElement('div');
    meCard.className = 'couple-card';
    meCard.innerHTML = `
      <div class="couple-card-title">
        <span>${cloud.me ? cloud.me.avatarEmoji : '⚡'} 我的專屬雲端存檔（v${cloud.version}）</span>
        <span style="font-size:11px;color:#1f9d4c;">✅ 已連線</span>
      </div>
      <div class="couple-input-row">
        <input class="couple-input" id="coupleNameInput" maxlength="16" value="${meName.replace(/"/g, '&quot;')}" placeholder="修改我的暱稱" />
        <button class="couple-btn secondary" id="coupleSaveNameBtn">改暱稱</button>
      </div>
      <div class="couple-input-row" style="justify-content:space-between;margin-top:10px;">
        <button class="couple-btn secondary" id="coupleSyncNowBtn">🔄 立刻同步</button>
        <button class="couple-btn secondary" id="coupleLogoutBtn">切換帳號</button>
      </div>
    `;
    container.appendChild(meCard);

    meCard.querySelector('#coupleSaveNameBtn').addEventListener('click', async () => {
      const nextName = meCard.querySelector('#coupleNameInput').value.trim();
      if (!nextName) return;
      await cloudFetch('/api/me', { method: 'PATCH', body: JSON.stringify({ displayName: nextName }) });
      await syncFromCloud({ silent: true });
      openCoupleModal();
    });
    meCard.querySelector('#coupleSyncNowBtn').addEventListener('click', async () => {
      await pushCloudSave();
      await syncFromCloud({ silent: false });
      openCoupleModal();
    });
    meCard.querySelector('#coupleLogoutBtn').addEventListener('click', () => {
      localStorage.removeItem(COUPLE_TOKEN_KEY);
      cloud.token = '';
      cloud.connected = false;
      cloud.me = null;
      cloud.partner = null;
      renderCoupleHud();
      openCoupleModal();
    });
  });
}

/* ---------- Utility Helpers ---------- */
function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, v));
}

function formatClock(ts) {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function addDiary(text) {
  state.diary.unshift({ time: formatClock(Date.now()), text });
  if (state.diary.length > 40) state.diary.length = 40;
}

function unlockMemory(s, memoryId) {
  if (!s.memories.includes(memoryId)) {
    s.memories.push(memoryId);
    const mem = MEMORIES.find((m) => m.id === memoryId);
    if (mem) {
      addDiary(`🏆 解鎖圖鑑《${mem.name}》！`);
      spawnParticle(`🏆 ${mem.name}`, 50, 36, '#fff2a6');
    }
  }
}

function applyDeltas(s, deltas) {
  if (deltas.energy) s.energy = clamp(s.energy + deltas.energy);
  if (deltas.mood) s.mood = clamp(s.mood + deltas.mood);
  if (deltas.hunger) s.hunger = clamp(s.hunger + deltas.hunger);
  if (deltas.hygiene) s.hygiene = clamp(s.hygiene + deltas.hygiene);
  if (deltas.coins) s.coins = Math.max(0, Math.round(s.coins + deltas.coins));
  if (deltas.bond) {
    s.bond += deltas.bond;
    while (s.bond >= 100) {
      s.bond -= 100;
      s.level += 1;
      s.coins += 50;
      SoundFX.win();
      addDiary(`🎉 與皮卡丘親密等級提升到 Lv.${s.level}！獲得 50 皮卡幣！`);
      spawnParticle(`🎉 Lv.${s.level} UP!`, 50, 34, '#ffe066');
      if (s.level >= 3) unlockMemory(s, 'best_friend');
    }
  }
}

/* ---------- DOM References ---------- */
const els = {
  shell: document.getElementById('tamaShell'),
  roomStage: document.getElementById('roomStage'),
  sceneBox: document.getElementById('sceneBox'),
  floorHitLayer: document.getElementById('floorHitLayer'),
  pikachuActor: document.getElementById('pikachuActor'),
  pikaBodyWrap: document.getElementById('pikaBodyWrap'),
  pikaSprite: document.getElementById('pikaSprite'),
  pikaShadow: document.getElementById('pikaShadow'),
  pikaThought: document.getElementById('pikaThought'),
  pikachuStatusFx: document.getElementById('pikachuStatusFx'),
  pikachuAccessory: document.getElementById('pikachuAccessory'),
  pikachuAlertBadge: document.getElementById('pikachuAlertBadge'),
  roomTint: document.getElementById('roomTint'),
  weatherCanvas: document.getElementById('weatherCanvas'),
  dynamicItemsLayer: document.getElementById('dynamicItemsLayer'),
  fxLayer: document.getElementById('fxLayer'),
  outingOverlay: document.getElementById('outingOverlay'),
  outingSub: document.getElementById('outingSub'),
  outingBarFill: document.getElementById('outingBarFill'),
  outingTimer: document.getElementById('outingTimer'),
  porygonCarObj: document.getElementById('porygonCarObj'),

  weatherBtn: document.getElementById('weatherBtn'),
  weatherIcon: document.getElementById('weatherIcon'),
  weatherCity: document.getElementById('weatherCity'),
  weatherTemp: document.getElementById('weatherTemp'),
  weatherDesc: document.getElementById('weatherDesc'),
  seasonTag: document.getElementById('seasonTag'),

  moodPill: document.getElementById('moodPill'),
  sickPill: document.getElementById('sickPill'),
  messPill: document.getElementById('messPill'),

  valEnergy: document.getElementById('valEnergy'),
  barEnergy: document.getElementById('barEnergy'),
  valMood: document.getElementById('valMood'),
  barMood: document.getElementById('barMood'),
  valHunger: document.getElementById('valHunger'),
  barHunger: document.getElementById('barHunger'),
  valHygiene: document.getElementById('valHygiene'),
  barHygiene: document.getElementById('barHygiene'),
  valBond: document.getElementById('valBond'),
  barBond: document.getElementById('barBond'),
  valCoins: document.getElementById('valCoins'),
  valLevel: document.getElementById('valLevel'),
  valDays: document.getElementById('valDays'),
  valRank: document.getElementById('valRank'),
  valCollection: document.getElementById('valCollection'),

  soundToggleBtn: document.getElementById('soundToggleBtn'),
  coupleBtn: document.getElementById('coupleBtn'),
  coupleDot: document.getElementById('coupleDot'),
  coupleLabel: document.getElementById('coupleLabel'),
  coupleUnreadBadge: document.getElementById('coupleUnreadBadge'),
  toggleInfoBtn: document.getElementById('toggleInfoBtn'),
  toggleInfoLabel: document.getElementById('toggleInfoLabel'),
  toggleInfoCaret: document.getElementById('toggleInfoCaret'),
  hudExpanded: document.getElementById('hudExpanded'),
  triggerEventBtn: document.getElementById('triggerEventBtn'),
  resetSaveBtn: document.getElementById('resetSaveBtn'),

  eventCallBanner: document.getElementById('eventCallBanner'),
  eventCallText: document.getElementById('eventCallText'),
  speakerName: document.getElementById('speakerName'),
  speakerHint: document.getElementById('speakerHint'),
  dialogueText: document.getElementById('dialogueText'),

  toggleDockBtn: document.getElementById('toggleDockBtn'),
  toggleDockLabel: document.getElementById('toggleDockLabel'),
  toggleDockCaret: document.getElementById('toggleDockCaret'),
  dockGrid: document.getElementById('dockGrid'),
  dockUrgentDot: document.getElementById('dockUrgentDot'),
  sleepActionBtn: document.getElementById('sleepActionBtn'),
  sleepBtnEmoji: document.getElementById('sleepBtnEmoji'),
  sleepBtnText: document.getElementById('sleepBtnText'),

  modalBackdrop: document.getElementById('modalBackdrop'),
  modalTitle: document.getElementById('modalTitle'),
  modalBody: document.getElementById('modalBody'),
  modalCloseBtn: document.getElementById('modalCloseBtn')
};

/* ==========================================================================
   2.5D LIVING AUTONOMOUS PIKACHU ENGINE (Real Movement, Routing & Brain!)
   ========================================================================== */
const actor = {
  x: state.isSleeping ? BED_TUCK.x : ROOM_POIS.desk.x,
  y: state.isSleeping ? BED_TUCK.y : ROOM_POIS.desk.y,
  facing: 1, // 1 = right, -1 = left
  moveDir: 'side', // 'side' | 'front' (toward camera) | 'back' (away from camera)
  pose: state.isSleeping ? 'sleep' : 'idle',
  currentPoi: state.isSleeping ? 'bed' : 'desk',
  path: [],
  speed: 17, // % per second
  walkPhase: 0,
  happyUntil: 0,
  thoughtText: '',
  thoughtUntil: 0,
  onArrive: null,
  nextThinkAt: Date.now() + 2600,
  targetSnackId: null,
  isHeadingToBed: false
};

function showThought(text, durationMs = 3400) {
  actor.thoughtText = text;
  actor.thoughtUntil = Date.now() + durationMs;
}

function resolveSpriteForPose(pose, moveDir, walkFrame = 0) {
  if (pose === 'walk') {
    if (moveDir === 'front') return SPRITES.walkFront || SPRITES.idle;
    if (moveDir === 'back') return SPRITES.walkBack || (walkFrame === 1 ? SPRITES.walk2 : SPRITES.walk);
    // Sideways walk alternates smoothly between Frame 1 (extended stride) and Frame 2 (passing stride)!
    return walkFrame === 1 ? SPRITES.walk2 : SPRITES.walk;
  }
  return SPRITES[pose] || SPRITES.idle;
}

function setActorPose(pose, moveDir = actor.moveDir, walkFrame = 0) {
  const nextSrc = resolveSpriteForPose(pose, moveDir, walkFrame);
  if (actor.pose === pose && actor.moveDir === moveDir && els.pikaSprite.getAttribute('src') === nextSrc) return;
  actor.pose = pose;
  actor.moveDir = moveDir;
  els.pikaSprite.setAttribute('src', nextSrc);
  els.pikachuActor.classList.remove('pose-idle', 'pose-walk', 'pose-happy', 'pose-sleep');
  els.pikachuActor.classList.add(`pose-${pose}`);
}

/* Compute exact diagonal front edge of the rectangular oak table for accurate 2.5D depth sorting */
function isPointBehindTable(x, y) {
  if (y < 64.5) return true;
  if (y >= 76.5) return false;
  // Front-most corner of the oak table is at (48.5%, 75.5%); slopes up to 67% on left (28%) & right (94%)
  if (x >= 27 && x <= 94) {
    const frontY = x <= 48.5
      ? 67 + ((x - 27) / 21.5) * 8.5
      : 75.5 - ((x - 48.5) / 45.5) * 8.5;
    return y < frontY;
  }
  return y < TABLE_SPLIT_Y;
}

function celebratePose(durationMs = 2400) {
  if (state.isSleeping) return;
  actor.happyUntil = Math.max(actor.happyUntil, Date.now() + durationMs);
  setActorPose('happy');
}

/* Obstacle-aware 2.5D pathfinding around the rectangular oak table */
function buildRouteTo(targetX, targetY) {
  const startBack = actor.y < TABLE_SPLIT_Y;
  const endBack = targetY < TABLE_SPLIT_Y;
  const waypoints = [];

  if (startBack !== endBack) {
    // Crossing between behind-table and front-rug: route cleanly around left or right side of the oak table!
    const distLeft = Math.abs(actor.x - AISLE_LEFT.x) + Math.abs(targetX - AISLE_LEFT.x);
    const distRight = Math.abs(actor.x - AISLE_RIGHT.x) + Math.abs(targetX - AISLE_RIGHT.x);
    const aisle = distLeft <= distRight ? AISLE_LEFT : AISLE_RIGHT;
    waypoints.push({ x: aisle.x, y: startBack ? 66 : 75 });
    waypoints.push({ x: aisle.x, y: endBack ? 66 : 75 });
  } else if (startBack && endBack) {
    // Keep behind-table walking smoothly above the laptop screen line if traversing center
    const crossesCenter = (actor.x < 45 && targetX > 65) || (actor.x > 65 && targetX < 45);
    if (crossesCenter) {
      waypoints.push({ x: 49.5, y: 60.5 });
    }
  }

  waypoints.push({ x: clamp(targetX, 13, 87), y: clamp(targetY, 57, 91) });
  return waypoints;
}

function walkToCoords(x, y, { speed = 17, thought = '', onArrive = null } = {}) {
  actor.path = buildRouteTo(x, y);
  actor.speed = speed;
  actor.onArrive = onArrive;
  if (thought) showThought(thought, 3200);
}

function sendPikachuTo(poiKey, customThought = '', onArrive = null) {
  const poi = ROOM_POIS[poiKey];
  if (!poi) return;
  actor.currentPoi = poiKey;
  actor.isHeadingToBed = poiKey === 'bed';
  walkToCoords(poi.x, poi.y, {
    speed: 17,
    thought: customThought || poi.thought,
    onArrive: () => {
      actor.facing = poi.face;
      if (onArrive) onArrive();
    }
  });
}

function tuckPikachuIntoBed() {
  actor.x = BED_TUCK.x;
  actor.y = BED_TUCK.y;
  actor.path = [];
  actor.facing = -1;
  state.isSleeping = true;
  setActorPose('sleep');
  els.roomStage.classList.add('pika-in-bed');
}

function hopPikachuOutOfBed() {
  const wasInBed = actor.pose === 'sleep' || actor.y < 55;
  state.isSleeping = false;
  els.roomStage.classList.remove('pika-in-bed');
  if (wasInBed) {
    actor.x = BED_ENTRY.x;
    actor.y = BED_ENTRY.y;
    actor.facing = -1;
    setActorPose('idle', 'side');
  }
}

/* Autonomous Pet Decision Brain — runs naturally on its own! */
function runAutonomousBrain(now) {
  if (state.outingEndAt > now) return;
  if (actor.path.length > 0) return; // already walking
  if (now < actor.happyUntil) return; // enjoying happy moment
  if (now < (actor.workingUntil || 0)) return; // busy working at the laptop

  // Priority 1: Chase & Eat any dropped snacks in the room!
  if (state.snacks.length > 0) {
    const snack = state.snacks[0];
    if (state.isSleeping) {
      hopPikachuOutOfBed();
      renderAll();
    }
    actor.targetSnackId = snack.id;
    SoundFX.pika();
    walkToCoords(snack.x, snack.y, {
      speed: 26, // excited sprint!
      thought: `${snack.emoji} 衝啊！`,
      onArrive: () => eatDroppedSnack(snack.id)
    });
    return;
  }

  // Priority 2: Sleep Mode or Very Tired -> Walk to bedside and tuck under the quilt!
  if (state.isSleeping || (!state.isSleeping && state.energy <= 22 && state.timeSpeed > 0)) {
    const isAlreadyTucked = Math.hypot(actor.x - BED_TUCK.x, actor.y - BED_TUCK.y) < 2.5 && actor.pose === 'sleep';
    if (isAlreadyTucked) {
      if (!state.isSleeping) {
        state.isSleeping = true;
        saveState();
        renderAll();
      }
      return;
    }
    const distBedEntry = Math.hypot(actor.x - BED_ENTRY.x, actor.y - BED_ENTRY.y);
    if (distBedEntry > 4) {
      if (!state.isSleeping) {
        addDiary('皮卡丘太累了，自己慢慢走到床邊鑽進被子裡補眠。');
        setDialogue('皮卡丘', '自己去睡覺囉', '皮卡……好睏喔，我先去右邊鑽進被子裡小睡一下……');
      }
      walkToCoords(BED_ENTRY.x, BED_ENTRY.y, {
        speed: 12,
        thought: '💤 去鑽被窩睡覺…',
        onArrive: () => {
          tuckPikachuIntoBed();
          unlockMemory(state, 'good_night');
          SoundFX.sleep();
          saveState();
          renderAll();
        }
      });
    } else {
      tuckPikachuIntoBed();
      saveState();
      renderAll();
    }
    return;
  }

  // Waiting between natural autonomous actions
  if (now < actor.nextThinkAt) return;

  // Priority 3: Notice mess on the floor and walk near it to complain cutely
  if (state.messes.length > 0 && Math.random() < 0.45) {
    const m = state.messes[0];
    const targetX = clamp(m.x + (m.x > 50 ? -10 : 10), 16, 84);
    const targetY = clamp(m.y, 60, 89);
    walkToCoords(targetX, targetY, {
      speed: 15,
      thought: `咦？${m.emoji} 髒髒…`,
      onArrive: () => {
        actor.facing = m.x >= actor.x ? 1 : -1;
        actor.nextThinkAt = Date.now() + 5500;
      }
    });
    return;
  }

  // Priority 4: Free living exploration around Pikachu's solo room POIs!
  const keys = Object.keys(ROOM_POIS);
  const candidates = keys.filter((k) => k !== actor.currentPoi);
  const pickKey = candidates[Math.floor(Math.random() * candidates.length)];
  const poi = ROOM_POIS[pickKey];

  let thought = poi.thought;
  if (state.hunger <= 30 && Math.random() < 0.5) thought = '🍅 肚子好餓…';
  else if (state.isSick) thought = '🤒 頭暈暈的…';

  actor.currentPoi = pickKey;
  walkToCoords(poi.x + (Math.random() * 4 - 2), poi.y + (Math.random() * 2 - 1), {
    speed: state.isSick ? 11 : 16,
    thought,
    onArrive: () => {
      actor.facing = poi.face;
      actor.nextThinkAt = Date.now() + poi.stayMs + Math.random() * 3500;
      if (['woven_cushion', 'front_pillow', 'rug_front'].includes(pickKey) && !state.isSick && Math.random() < 0.45) {
        celebratePose(1600);
      }
    }
  });
}

/* 60fps Actor Physics, 2.5D Perspective Scaling & Z-Depth Sorting */
let lastAnimTs = performance.now();
let lastStepSoundAt = 0;

function actorFrame(ts) {
  const dt = Math.min(0.05, (ts - lastAnimTs) / 1000);
  lastAnimTs = ts;
  const now = Date.now();

  runAutonomousBrain(now);

  // Move along waypoint path
  if (actor.path.length > 0) {
    const target = actor.path[0];
    const dx = target.x - actor.x;
    const dy = target.y - actor.y;
    const dist = Math.hypot(dx, dy);
    const stepDist = actor.speed * dt;

    if (Math.abs(dx) > 0.3) {
      actor.facing = dx >= 0 ? 1 : -1;
    }

    // Determine natural 4-way walking direction: front (toward camera), back (away), or side
    let desiredDir = 'side';
    if (dy > Math.abs(dx) * 0.58 && dy > 0.4) {
      desiredDir = 'front';
    } else if (-dy > Math.abs(dx) * 0.65 && dy < -0.4) {
      desiredDir = 'back';
    }

    if (dist <= stepDist) {
      actor.x = target.x;
      actor.y = target.y;
      actor.path.shift();
      if (actor.path.length === 0) {
        actor.walkPhase = 0;
        const cb = actor.onArrive;
        actor.onArrive = null;
        if (!state.isSleeping && now >= actor.happyUntil) {
          setActorPose('idle', 'side');
        }
        if (cb) cb();
      }
    } else {
      actor.x += (dx / dist) * stepDist;
      actor.y += (dy / dist) * stepDist;
      actor.walkPhase += dt * (actor.speed * 0.78);
      const walkFrame = Math.sin(actor.walkPhase) >= 0 ? 0 : 1;
      setActorPose('walk', desiredDir, walkFrame);
      if (now - lastStepSoundAt > 340) {
        lastStepSoundAt = now;
        SoundFX.step();
      }
    }
  } else if (actor.pose === 'happy' && now >= actor.happyUntil) {
    setActorPose(state.isSleeping ? 'sleep' : 'idle', 'side');
  } else if (actor.pose === 'walk') {
    setActorPose(state.isSleeping ? 'sleep' : 'idle', 'side');
  }

  // Apply 2.5D position, depth scaling, directional walking gait & horizontal facing
  const isSleepingPose = actor.pose === 'sleep';
  const perspectiveScale = isSleepingPose ? 1 : clamp(0.76 + ((actor.y - 54) / 36) * 0.36, 0.74, 1.15);
  const isWalking = actor.pose === 'walk';
  const stepSin = Math.sin(actor.walkPhase);
  const hopY = isWalking ? -Math.abs(stepSin) * (actor.moveDir === 'front' ? 6.5 : 8) : 0;

  let tiltDeg = 0;
  let stretchX = 1;
  let stretchY = 1;
  let flipX = actor.pose === 'sleep' ? 1 : actor.facing;

  if (isWalking) {
    if (actor.moveDir === 'front') {
      // Lively front-facing waddle toward camera (alternating left/right foot sway!)
      tiltDeg = stepSin * 7.5;
      stretchX = 1 + Math.abs(stepSin) * 0.035;
      stretchY = 1 - Math.abs(stepSin) * 0.035;
      flipX = stepSin >= 0 ? 1 : -1;
    } else if (actor.moveDir === 'back') {
      // Brisk upward/away-from-camera climb stride
      tiltDeg = stepSin * 5.5;
      stretchX = 0.97 + Math.abs(stepSin) * 0.03;
      stretchY = 1.02 - Math.abs(stepSin) * 0.04;
      if (SPRITES.walkBack) flipX = stepSin >= 0 ? 1 : -1;
    } else {
      // Sideways energetic trot
      tiltDeg = stepSin * 4.5;
      stretchX = 1 + Math.abs(stepSin) * 0.025;
      stretchY = 1 - Math.abs(stepSin) * 0.025;
    }
  }

  els.pikachuActor.style.left = `${actor.x.toFixed(2)}%`;
  els.pikachuActor.style.top = `${actor.y.toFixed(2)}%`;
  els.pikachuActor.style.transform = `translate(-50%, -88%) scale(${perspectiveScale.toFixed(3)})`;

  if (isWalking) {
    els.pikaBodyWrap.style.transform = `translateY(${hopY.toFixed(1)}px) rotate(${tiltDeg.toFixed(1)}deg) scaleX(${(flipX * stretchX).toFixed(3)}) scaleY(${stretchY.toFixed(3)})`;
    els.pikaShadow.style.transform = `translateX(-50%) scale(${(1 - Math.abs(hopY) * 0.025).toFixed(2)})`;
  } else {
    els.pikaBodyWrap.style.transform = `scaleX(${flipX})`;
    els.pikaShadow.style.transform = 'translateX(-50%) scale(1)';
  }

  // Dynamic 2.5D Z-Depth sorting using exact diagonal table front edge!
  const isBehindTable = isSleepingPose || isPointBehindTable(actor.x, actor.y);
  els.pikachuActor.classList.toggle('depth-back', isBehindTable);
  els.pikachuActor.classList.toggle('depth-front', !isBehindTable);
  els.pikachuActor.classList.toggle('is-hidden-outing', state.outingEndAt > now);
  els.roomStage.classList.toggle('pika-in-bed', isSleepingPose);

  // Thought bubble visibility
  if (actor.thoughtText && now < actor.thoughtUntil && !state.isSleeping && state.outingEndAt <= now) {
    els.pikaThought.textContent = actor.thoughtText;
    els.pikaThought.classList.remove('hidden');
  } else {
    els.pikaThought.classList.add('hidden');
  }

  requestAnimationFrame(actorFrame);
}

/* ---------- Floor Tap to Call Pikachu Anywhere ---------- */
/* ---------- Direct Furniture Interactions (tap bed = sleep, tap laptop = work ...) ---------- */
const WORK_DURATION_MS = 6000;
const WORK_COOLDOWN_MS = 90 * 1000;
const COCOA_COOLDOWN_MS = 120 * 1000;
const FURNITURE_HINT_KEY = 'pika_furniture_hint_v1';
let lastWorkAt = 0;
let lastCocoaAt = 0;
let workTimer = null;
let typingTimer = null;

function cancelDeskWork() {
  if (workTimer) clearTimeout(workTimer);
  if (typingTimer) clearInterval(typingTimer);
  workTimer = null;
  typingTimer = null;
  actor.workingUntil = 0;
  els.pikachuActor.classList.remove('is-working');
}

function wakeIfSleepingForAction() {
  if (state.isSleeping) {
    hopPikachuOutOfBed();
    renderAll();
  }
}

function startDeskWork() {
  const now = Date.now();
  if (state.energy < 15) {
    showThought('😪 好睏…', 2600);
    setDialogue('皮卡丘', '太累了', '皮卡…好睏喔，先點床讓我鑽進被窩睡一下再工作好不好？');
    return;
  }
  if (now - lastWorkAt < WORK_COOLDOWN_MS) {
    const waitSec = Math.ceil((WORK_COOLDOWN_MS - (now - lastWorkAt)) / 1000);
    setDialogue('皮卡丘', '剛工作完', `皮卡～才剛忙完，讓我休息 ${waitSec} 秒再上工啦！`);
    sendPikachuTo('desk', '☕ 休息一下');
    return;
  }
  wakeIfSleepingForAction();
  sendPikachuTo('desk', '💻 上工囉！', () => {
    cancelDeskWork();
    actor.facing = 1;
    actor.workingUntil = Date.now() + WORK_DURATION_MS;
    els.pikachuActor.classList.add('is-working');
    showThought('⌨️ 噔噔噔…', WORK_DURATION_MS);
    setDialogue('皮卡丘', '認真工作中', '皮卡！（小爪子在鍵盤上噔噔噔地打字，表情超專心）');
    typingTimer = setInterval(() => SoundFX.step(), 360);
    workTimer = setTimeout(() => {
      cancelDeskWork();
      lastWorkAt = Date.now();
      applyDeltas(state, { coins: 15, energy: -8, hunger: -5, bond: 2 });
      spawnParticle('🪙 +15', actor.x, actor.y - 14, '#ffe066');
      addDiary('皮卡丘坐在矮桌前認真用筆電工作，賺到 15 皮卡幣！');
      setDialogue('皮卡丘', '工作完成！', '皮卡！工作做完啦～賺了 15 枚皮卡幣，可以買好吃的了！');
      celebratePose(1800);
      actor.nextThinkAt = Date.now() + 4500;
      saveState();
      renderAll();
    }, WORK_DURATION_MS);
  });
}

function drinkCocoaAtDesk() {
  const now = Date.now();
  wakeIfSleepingForAction();
  if (now - lastCocoaAt < COCOA_COOLDOWN_MS) {
    sendPikachuTo('desk', '☕ 杯子空了～');
    setDialogue('皮卡丘', '杯子空空', '皮卡～熱可可剛喝光了，等一下再幫我泡一杯嘛！');
    return;
  }
  sendPikachuTo('desk', '☕ 喝熱可可', () => {
    lastCocoaAt = Date.now();
    applyDeltas(state, { mood: 6, energy: 4 });
    spawnParticle('☕ 暖呼呼', actor.x, actor.y - 14, '#ffd9a8');
    setDialogue('皮卡丘', '暖呼呼', '皮卡～（捧著馬克杯小口小口地喝熱可可，滿足地矇起眼睛）');
    celebratePose(1600);
    actor.nextThinkAt = Date.now() + 5000;
    saveState();
    renderAll();
  });
}

function handleFurnitureTap(furniture, btn) {
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '皮卡丘正在外面散步，等他回來再一起玩吧！');
    return;
  }
  if (btn) {
    btn.classList.remove('tapped');
    void btn.offsetWidth;
    btn.classList.add('tapped');
  }
  clearFurnitureHints();
  SoundFX.tap();

  if (furniture !== 'laptop') cancelDeskWork();

  if (furniture === 'bed') {
    if (state.isSleeping) {
      setSleepMode(false, true);
      return;
    }
    setSleepMode(true, true);
    return;
  }

  if (furniture === 'porygon_car') {
    if (state.isSleeping) {
      setDialogue('皮卡丘', '睡覺中', '皮卡……我還在被窩裡睡覺呢，先點床叫醒我再去騎多邊獸車吧！');
      return;
    }
    if (state.isSick) {
      setDialogue('皮卡丘', '生病中', '皮卡……現在發燒不太能吹風，先點我給我吃藥康復再兜風吧！');
      return;
    }
    if (state.energy < 20) {
      setDialogue('皮卡丘', '沒力氣騎車', '皮卡……現在精神不夠（需要至少 20），先點床睡一覺再騎多邊獸車出門吧！');
      return;
    }
    if (state.hunger < 16) {
      setDialogue('皮卡丘', '肚子太餓了', '皮卡……肚子咕嚕咕嚕叫（需要至少 16），先點馬克杯餵我吃點零食再出門兜風吧！');
      return;
    }
    walkToCoords(26, 75, {
      speed: 22,
      thought: '🚗 上車兜風囉！',
      onArrive: () => startOuting()
    });
    return;
  }

  if (furniture === 'laptop') {
    if ((actor.workingUntil || 0) > Date.now()) {
      showThought('⌨️ 快好了！', 1600);
      return;
    }
    startDeskWork();
    return;
  }

  if (furniture === 'mug') {
    openFoodModal();
    return;
  }

  if (furniture === 'notebook') {
    openDiaryModal('diary');
    return;
  }

  if (furniture === 'tapestry') {
    openShopModal('food');
    return;
  }

  if (furniture === 'pillow') {
    openMiniGamesMenu();
    return;
  }

  wakeIfSleepingForAction();
  if (furniture === 'cushion') {
    sendPikachuTo('woven_cushion', '🧹 梳毛清潔！', () => {
      performCleanRoom();
      actor.nextThinkAt = Date.now() + 6500;
    });
  } else if (furniture === 'window') {
    sendPikachuTo('window', '🗻 富士山好美', () => {
      setDialogue('皮卡丘', '看風景', '皮卡～（趴在窗邊看著雪頂富士山跟飄落的櫻花）');
      actor.nextThinkAt = Date.now() + 6500;
    });
  }
}

function clearFurnitureHints() {
  document.querySelectorAll('.furniture-hotspot.show-hint, .porygon-car-obj.show-hint').forEach((el) => el.classList.remove('show-hint'));
}

function showFurnitureHintsOnce() {
  try {
    if (localStorage.getItem('pika_furniture_hint_v2')) return;
    localStorage.setItem('pika_furniture_hint_v2', '1');
  } catch {}
  document.querySelectorAll('.furniture-hotspot, .porygon-car-obj').forEach((el) => el.classList.add('show-hint'));
  setDialogue('小提示', '直接點擊房間裡的實體物件！', '點「多邊獸車」騎車兜風、點「床」睡覺／叫醒、點「筆電」工作、點「馬克杯」餵零食、點「筆記本」看日記、點「抱枕」玩遊戲！');
  setTimeout(clearFurnitureHints, 5500);
}

function handleFloorTap(evt) {
  if (state.outingEndAt > Date.now()) return;
  cancelDeskWork();
  const rect = els.sceneBox.getBoundingClientRect();
  const rawX = ((evt.clientX - rect.left) / rect.width) * 100;
  const rawY = ((evt.clientY - rect.top) / rect.height) * 100;

  // Only respond to clicks in the room's floor / furniture / bed zone (below window sill)
  if (rawY < 50 || rawY > 94) return;

  let tx = clamp(rawX, 14, 86);
  let ty = clamp(rawY, 58, 90);

  // If user clicks near the laptop lid or solid tabletop, project cleanly to unobstructed desk seat or front rug
  if (tx >= 54 && tx <= 78 && ty >= 56 && ty < 67) {
    tx = 49.5;
    ty = 63.8;
  } else if (tx > 30 && tx < 88 && ty >= 66 && ty <= 77) {
    if (rawY < 70) {
      ty = 63.8;
      if (tx > 53 && tx < 78) tx = 49.5;
    } else {
      ty = 82;
    }
  }

  // Spawn visual floor ripple
  const ripple = document.createElement('div');
  ripple.className = 'floor-ripple';
  ripple.style.left = `${tx}%`;
  ripple.style.top = `${ty}%`;
  els.sceneBox.appendChild(ripple);
  setTimeout(() => ripple.remove(), 820);

  // Wake Pikachu softly if sleeping and user calls him
  if (state.isSleeping) {
    hopPikachuOutOfBed();
    renderAll();
  }

  SoundFX.tap();
  actor.currentPoi = 'custom';
  walkToCoords(tx, ty, {
    speed: 22,
    thought: '⚡ 來了來了！',
    onArrive: () => {
      actor.nextThinkAt = Date.now() + 5500;
      celebratePose(1200);
    }
  });
}

/* ---------- Physical Tossed Snacks (Pikachu runs over to eat!) ---------- */
function collapseDock() {
  // Action dock removed in favor of direct physical room object interactions
}

function dropSnackInRoom(foodObj) {
  if (!foodObj) return;
  collapseDock();
  const spots = [
    { x: 54, y: 81 },
    { x: 40, y: 81 },
    { x: 66, y: 80 },
    { x: 36, y: 61 },
    { x: 20, y: 69 }
  ];
  const spot = spots[Math.floor(Math.random() * spots.length)];
  const snack = {
    id: `sn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    foodId: foodObj.id,
    emoji: foodObj.emoji,
    name: foodObj.name,
    x: spot.x + (Math.random() * 6 - 3),
    y: spot.y + (Math.random() * 3 - 1.5)
  };
  state.snacks.push(snack);
  cancelDeskWork();
  if (state.isSleeping) hopPikachuOutOfBed();
  actor.path = []; // interrupt idle walk so brain chases snack immediately!
  actor.nextThinkAt = 0;
  SoundFX.tap();
  saveState();
  renderAll();
}

function eatDroppedSnack(snackId) {
  const snack = state.snacks.find((s) => s.id === snackId);
  if (!snack) return;
  state.snacks = state.snacks.filter((s) => s.id !== snackId);
  const food = FOODS.find((f) => f.id === snack.foodId) || FOODS[0];

  applyDeltas(state, { hunger: food.hunger, mood: food.mood, energy: food.energy, bond: 7 });
  if (food.id === 'ketchup') unlockMemory(state, 'ketchup_love');

  SoundFX.eat();
  celebratePose(3200);
  showThought(`${food.emoji} 超好吃！`, 3000);
  spawnParticle(`${food.emoji} 好好吃!`, actor.x, actor.y - 10, '#fff0a6');
  addDiary(`丟了 ${food.emoji} ${food.name} 到地上，皮卡丘開心地衝過去吃光光！`);
  setDialogue('皮卡丘', `吃掉 ${food.name}`, `皮卡丘～${food.emoji} 跑過來吃到的點心特別香！謝謝你！`);

  actor.nextThinkAt = Date.now() + 4500;

  // Gentle Tamagotchi mechanic: eating only rarely leaves snack crumbs (8%)
  if (Math.random() < 0.08) {
    setTimeout(() => {
      if (state.messes.length < 2) {
        spawnMess();
        saveState();
        renderAll();
      }
    }, 12000);
  }

  saveState();
  renderAll();
}

/* ---------- Visual Feedback & Dialogue ---------- */
let dialogueTimer = null;
function setDialogue(speaker, hint, text) {
  els.speakerName.textContent = speaker;
  els.speakerHint.textContent = hint || '';
  if (dialogueTimer) clearInterval(dialogueTimer);
  els.dialogueText.textContent = '';
  let i = 0;
  dialogueTimer = setInterval(() => {
    i += 2;
    els.dialogueText.textContent = text.slice(0, i);
    if (i >= text.length) {
      clearInterval(dialogueTimer);
      dialogueTimer = null;
    }
  }, 18);
}

function spawnParticle(content, xPct = 52, yPct = 50, color = '#ffffff') {
  const el = document.createElement('div');
  el.className = 'float-particle';
  el.textContent = content;
  el.style.left = `${xPct + (Math.random() * 8 - 4)}%`;
  el.style.top = `${yPct + (Math.random() * 6 - 3)}%`;
  el.style.color = color;
  els.fxLayer.appendChild(el);
  setTimeout(() => el.remove(), 1180);
}

function toggleGlitchTemporarily(durationMs = 8000) {
  state.glitchMode = true;
  renderAll();
  setTimeout(() => {
    state.glitchMode = false;
    renderAll();
  }, durationMs);
}

/* ---------- Core Render ---------- */
function getMoodLabel() {
  if (state.outingEndAt > Date.now()) return { text: '外出探險中', cls: 'mood-great' };
  if (state.isSick) return { text: '生病發燒了', cls: 'mood-alert' };
  if (state.isSleeping) return { text: '床上熟睡中', cls: 'mood-sleep' };
  if (state.snacks.length > 0) return { text: '追點心中！', cls: 'mood-great' };
  if (state.hunger <= 25) return { text: '肚子餓扁了', cls: 'mood-alert' };
  if (state.energy <= 28) return { text: '想回床睡覺', cls: 'mood-sleep' };
  if (state.hygiene <= 35 || state.messes.length >= 2) return { text: '房間有點髒', cls: 'mood-alert' };
  if (state.mood >= 82 && state.energy >= 55 && state.hunger >= 50) return { text: '元氣散步中', cls: 'mood-great' };
  return { text: '自由探索中', cls: '' };
}

function getRankTitle(level) {
  let title = RANKS[0].title;
  for (const r of RANKS) {
    if (level >= r.level) title = r.title;
  }
  return title;
}

function renderSceneVisuals() {
  els.roomStage.classList.toggle('is-night', Boolean(state.isSleeping));
  els.shell.classList.toggle('glitch-mode', Boolean(state.glitchMode));
  els.shell.classList.toggle('sick-mode', Boolean(state.isSick));

  const w = getCurrentWeatherView();
  els.roomTint.className = 'room-tint';
  if (!state.isSleeping && w.tint) els.roomTint.classList.add(w.tint);

  // Status FX floating above Pikachu's head (moves WITH Pikachu!)
  els.pikachuStatusFx.innerHTML = '';
  if (state.isSleeping) {
    const z = document.createElement('div');
    z.className = 'zzz-float';
    z.textContent = 'Zzz…';
    els.pikachuStatusFx.appendChild(z);
  }
  if (state.isSick) {
    const patch = document.createElement('div');
    patch.className = 'status-chip-float';
    patch.textContent = '🧊 發燒中';
    els.pikachuStatusFx.appendChild(patch);
  }

  const acc = ACCESSORIES.find((a) => a.id === state.accessory);
  els.pikachuAccessory.textContent = acc ? acc.emoji : '';

  const urgent = state.isSick || state.hunger <= 20 || state.energy <= 18 || Boolean(state.pendingEventId);
  els.pikachuAlertBadge.classList.toggle('hidden', !urgent);
}

function renderDynamicItems() {
  els.dynamicItemsLayer.innerHTML = '';

  // Tossed Snacks waiting to be eaten
  state.snacks.forEach((sn) => {
    const el = document.createElement('div');
    el.className = 'room-spawn-item snack-item';
    el.style.left = `${sn.x}%`;
    el.style.top = `${sn.y}%`;
    el.innerHTML = `${sn.emoji}<span class="spawn-tip">${sn.name}</span>`;
    els.dynamicItemsLayer.appendChild(el);
  });

  state.messes.forEach((m) => {
    const btn = document.createElement('button');
    btn.className = 'room-spawn-item';
    btn.style.left = `${m.x}%`;
    btn.style.top = `${m.y}%`;
    btn.innerHTML = `${m.emoji}<span class="spawn-tip">點我清理</span>`;
    btn.title = '點擊清理房間';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      cleanSingleMess(m.id, m.x, m.y);
    });
    els.dynamicItemsLayer.appendChild(btn);
  });

  state.gifts.forEach((g) => {
    const btn = document.createElement('button');
    btn.className = 'room-spawn-item';
    btn.style.left = `${g.x}%`;
    btn.style.top = `${g.y}%`;
    btn.innerHTML = `${g.emoji}<span class="spawn-tip">點我收下</span>`;
    btn.title = '點擊領取驚喜';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      collectGift(g.id, g.x, g.y);
    });
    els.dynamicItemsLayer.appendChild(btn);
  });
}

function renderAll() {
  const energy = Math.round(state.energy);
  const mood = Math.round(state.mood);
  const hunger = Math.round(state.hunger);
  const hygiene = Math.round(state.hygiene);
  const bond = Math.round(state.bond);

  els.valEnergy.textContent = energy;
  els.barEnergy.style.width = `${energy}%`;
  els.valMood.textContent = mood;
  els.barMood.style.width = `${mood}%`;
  els.valHunger.textContent = hunger;
  els.barHunger.style.width = `${hunger}%`;
  els.valHygiene.textContent = hygiene;
  els.barHygiene.style.width = `${hygiene}%`;
  els.valBond.textContent = `${bond}%`;
  els.barBond.style.width = `${bond}%`;

  els.valCoins.textContent = state.coins;
  els.valLevel.textContent = `Lv.${state.level}`;
  const days = Math.max(1, Math.floor((Date.now() - state.createdAt) / 86400000) + 1);
  els.valDays.textContent = days;
  els.valRank.textContent = getRankTitle(state.level);
  els.valCollection.textContent = `${state.memories.length}/${MEMORIES.length}`;

  const w = getCurrentWeatherView();
  els.weatherIcon.textContent = w.icon;
  els.weatherCity.textContent = w.city;
  els.weatherTemp.textContent = w.temp;
  els.weatherDesc.textContent = w.desc;
  els.seasonTag.textContent = w.season;

  const m = getMoodLabel();
  els.moodPill.textContent = m.text;
  els.moodPill.className = `mood-pill ${m.cls}`;
  els.sickPill.classList.toggle('hidden', !state.isSick);
  els.messPill.classList.toggle('hidden', state.messes.length === 0);

  els.soundToggleBtn.textContent = state.soundEnabled ? '🔊' : '🔇';
  renderCoupleHud();

  const bedHotspot = document.querySelector('[data-furniture="bed"]');
  if (bedHotspot) bedHotspot.dataset.label = state.isSleeping ? '☀️ 開燈叫醒' : '🛏️ 鑽被窩睡覺';

  if (state.pendingEventId) {
    const ev = RANDOM_EVENTS.find((e) => e.id === state.pendingEventId);
    if (ev) {
      els.eventCallText.textContent = ev.banner;
      els.eventCallBanner.classList.remove('hidden');
    }
  } else {
    els.eventCallBanner.classList.add('hidden');
  }

  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.speed) === state.timeSpeed);
  });

  renderOutingState();
  renderSceneVisuals();
  renderDynamicItems();
}

function renderOutingState() {
  const now = Date.now();
  const isOut = state.outingEndAt > now;
  if (els.porygonCarObj) {
    els.porygonCarObj.classList.toggle('is-out-riding', isOut);
  }
  if (isOut) {
    const remainMs = state.outingEndAt - now;
    const totalMs = 16000;
    const pct = clamp(((totalMs - remainMs) / totalMs) * 100, 0, 100);
    els.outingOverlay.classList.remove('hidden');
    els.outingSub.textContent = state.outingPlace || '正騎著多邊獸車沿著富士山小路兜風';
    els.outingBarFill.style.width = `${pct}%`;
    els.outingTimer.textContent = `剩餘 ${Math.ceil(remainMs / 1000)} 秒`;
  } else if (state.outingEndAt > 0) {
    completeOuting();
  } else {
    els.outingOverlay.classList.add('hidden');
  }
}

/* ---------- Care & Room Mechanics ---------- */
function spawnMess() {
  if (state.messes.length >= 3) return;
  const spots = [
    { x: 43, y: 86 },
    { x: 64, y: 87 },
    { x: 35, y: 63 },
    { x: 68, y: 82 }
  ];
  const spot = spots[Math.floor(Math.random() * spots.length)];
  const kinds = [
    { emoji: '💩', label: '便便' },
    { emoji: '🧻', label: '衛生紙團' },
    { emoji: '🍪', label: '零食屑' }
  ];
  const pick = kinds[Math.floor(Math.random() * kinds.length)];
  state.messes.push({
    id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    x: spot.x + (Math.random() * 6 - 3),
    y: spot.y + (Math.random() * 3 - 1.5),
    emoji: pick.emoji,
    label: pick.label
  });
  SoundFX.alert();
  addDiary(`榻榻米上出現了 ${pick.emoji} ${pick.label}，快幫忙清理一下吧！`);
  setDialogue('皮卡丘', '地板有點小亂', `皮卡……地板上出現了 ${pick.emoji} ${pick.label}，可以直接點它或按「清潔」喔！`);
}

function spawnGift() {
  if (state.gifts.length >= 2) return;
  const coins = 15 + Math.floor(Math.random() * 20);
  state.gifts.push({
    id: `g_${Date.now()}`,
    x: 40 + Math.random() * 26,
    y: 82 + Math.random() * 7,
    emoji: Math.random() > 0.5 ? '🎁' : '🍓',
    coins
  });
  SoundFX.coin();
}

function cleanSingleMess(id, x, y) {
  state.messes = state.messes.filter((m) => m.id !== id);
  applyDeltas(state, { hygiene: 22, mood: 8, coins: 10, bond: 4 });
  SoundFX.clean();
  spawnParticle('✨ +10🪙', x, y, '#fff8c2');
  setDialogue('皮卡丘', '房間閃閃發亮！', '皮卡～✨ 清理完成！榻榻米又恢復乾乾淨淨的清香了！');
  saveState();
  renderAll();
}

function collectGift(id, x, y) {
  const g = state.gifts.find((item) => item.id === id);
  if (!g) return;
  state.gifts = state.gifts.filter((item) => item.id !== id);
  applyDeltas(state, { coins: g.coins, mood: 8, bond: 5 });
  SoundFX.coin();
  spawnParticle(`+${g.coins} 🪙`, x, y, '#ffe57a');
  setDialogue('皮卡丘', '撿到小驚喜！', `皮卡丘！在房間裡發現了 ${g.coins} 枚皮卡幣！`);
  unlockMemory(state, 'mimikyu_gift');
  saveState();
  renderAll();
}

function setSleepMode(asleep, showMsg = true) {
  cancelDeskWork();
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '皮卡丘還在外面散步，等他回來再睡覺喔！');
    return;
  }
  if (asleep) {
    collapseDock();
    // Walk Pikachu naturally to the bedside, THEN tuck under the quilt & turn off lights!
    if (showMsg) {
      setDialogue('皮卡丘', '準備去睡覺', '皮卡……好喔，我這就去右邊鑽進被子裡睡覺！');
    }
    walkToCoords(BED_ENTRY.x, BED_ENTRY.y, {
      speed: 14,
      thought: '🛏️ 鑽進被窩囉…',
      onArrive: () => {
        tuckPikachuIntoBed();
        SoundFX.sleep();
        unlockMemory(state, 'good_night');
        addDiary('皮卡丘自己走上小床鑽進暖呼呼的被子裡，關燈進入甜甜夢鄉。');
        spawnParticle('🌙 晚安', BED_TUCK.x, BED_TUCK.y - 10, '#ffe9a6');
        saveState();
        renderAll();
      }
    });
  } else {
    hopPikachuOutOfBed();
    SoundFX.pika();
    setActorPose('happy');
    celebratePose(1800);
    addDiary('開燈叫醒了從被窩裡鑽出來的皮卡丘！');
    if (showMsg) {
      setDialogue('皮卡丘', '伸個大懶腰', '皮卡丘～☀️ 早安！從暖暖的被窩爬起來精神滿滿，再去房間走走吧！');
    }
    spawnParticle('☀️ 早安!', actor.x, actor.y - 12, '#fff29c');
    actor.nextThinkAt = Date.now() + 2600;
    saveState();
    renderAll();
  }
}

function performCleanRoom() {
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '等皮卡丘散步回來再幫他梳毛洗澡吧！');
    return;
  }
  const hadMess = state.messes.length;
  state.messes = [];
  const bonus = hadMess * 12;
  applyDeltas(state, { hygiene: 55, mood: 14, bond: 6, coins: 8 + bonus });
  SoundFX.clean();
  celebratePose(2000);
  spawnParticle('🫧 亮晶晶!', actor.x, actor.y - 12, '#bceaff');
  unlockMemory(state, 'wooper_splash');
  addDiary(hadMess > 0 ? `清理了 ${hadMess} 處髒亂並幫皮卡丘梳毛，獲得 ${5 + bonus} 皮卡幣！` : '幫皮卡丘細心梳毛並整理房間，香噴噴的！');
  setDialogue('皮卡丘', '毛毛變得超蓬鬆', hadMess > 0 ? `皮卡～✨ 髒東西全清光了！額外撿到 ${5 + bonus} 枚皮卡幣！` : '皮卡皮！（被梳毛梳得瞇起眼睛，整隻蓬鬆得像棉花糖！）');
  saveState();
  renderAll();
}

function performCare() {
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '皮卡丘正在外面散步呢，等他回來再檢查身體吧！');
    return;
  }
  if (state.isSick) {
    state.isSick = false;
    applyDeltas(state, { energy: 28, mood: 28, bond: 14 });
    SoundFX.win();
    celebratePose(2600);
    unlockMemory(state, 'recovered');
    addDiary('餵皮卡丘吃了感冒藥，終於退燒恢復健康了！');
    spawnParticle('💖 康復了!', actor.x, actor.y - 12, '#ffbdd8');
    setDialogue('皮卡丘', '退燒恢復元氣', '皮卡丘！謝謝你的細心照顧，頭已經不暈了，又能開心地在房間跑跳了！');
  } else {
    applyDeltas(state, { mood: 14, energy: 10, bond: 6 });
    SoundFX.tap();
    celebratePose(1600);
    spawnParticle('🩺 健康滿分', actor.x, actor.y - 12, '#b8f7cf');
    setDialogue('皮卡丘', '量體溫 36.8°C', '皮卡～目前非常健康喔！謝謝你總是這麼關心我！');
  }
  saveState();
  renderAll();
}

function startOuting() {
  if (state.outingEndAt > Date.now()) return;
  if (state.isSleeping) {
    setDialogue('皮卡丘', '睡覺中', '皮卡……我還在睡覺呢，先點床叫醒我再去騎多邊獸車吧！');
    return;
  }
  if (state.isSick) {
    setDialogue('皮卡丘', '生病中', '皮卡……現在發燒不太能吹風，先點我給我吃藥康復吧！');
    return;
  }
  if (state.energy < 20) {
    setDialogue('皮卡丘', '沒力氣騎車', '皮卡……現在太累了，先點床睡一覺再騎多邊獸出門吧！');
    return;
  }
  if (state.hunger < 16) {
    setDialogue('皮卡丘', '肚子太餓了', '皮卡……肚子餓到騎不動了，先點馬克杯餵我吃點東西吧！');
    return;
  }
  const places = [
    '騎著多邊獸車在富士山櫻花小路飆風中！',
    '騎著多邊獸車沿著河口湖畔吹風兜風～',
    '騎著多邊獸車去聖誕市集逛街尋寶！',
    '騎著多邊獸車在林間小道尋找甜滋滋的樹果！'
  ];
  state.outingPlace = places[Math.floor(Math.random() * places.length)];
  state.outingEndAt = Date.now() + 16000;
  applyDeltas(state, { energy: -15, hunger: -12 });
  SoundFX.pika();
  addDiary(`皮卡丘跳上多邊獸車出門兜風了（精神 -15、肚子 -12）。`);
  setDialogue('皮卡丘', '騎多邊獸出門啦！', '皮卡皮卡！我騎多邊獸車出去晃一圈，等一下回來看看有沒有撿到好東西喔！');
  saveState();
  renderAll();
}

function completeOuting() {
  state.outingEndAt = 0;
  const roll = Math.random();
  actor.x = 28;
  actor.y = 78;
  unlockMemory(state, 'fuji_walk');

  if (roll < 0.18) {
    // Pure breezy joyride (mood & bond boost, no item drop)
    applyDeltas(state, { mood: 16, bond: 10 });
    SoundFX.pika();
    celebratePose(2600);
    showThought('🚗 吹風好爽！', 3200);
    addDiary('騎多邊獸車兜風平安回來！雖然沒撿到寶物，但心情變得超好！');
    setDialogue('皮卡丘', '兜風回來了！', '皮卡～🚗 騎多邊獸吹風超舒服的！雖然今天沒撿到東西，但整隻超開心！');
    spawnParticle('🚗 心情 +16', 28, 66, '#ffd2e5');
  } else {
    // Lucky treasure reward (jackpot 20% chance for double coins!)
    const isJackpot = roll > 0.82;
    const rewardCoins = (isJackpot ? 50 : 25) + Math.floor(Math.random() * 21);
    const foodKeys = Object.keys(state.inventory);
    const foundFoodId = foodKeys[Math.floor(Math.random() * foodKeys.length)];
    const foodObj = FOODS.find((f) => f.id === foundFoodId);
    state.inventory[foundFoodId] = (state.inventory[foundFoodId] || 0) + 1;

    applyDeltas(state, { mood: 18, bond: 14, coins: rewardCoins });
    SoundFX.win();
    celebratePose(3200);
    showThought(isJackpot ? '🎉 大豐收！' : '🚗 我回來啦！', 3400);
    addDiary(`騎多邊獸兜風平安回來！帶回了 ${rewardCoins} 皮卡幣與 ${foodObj.emoji} ${foodObj.name}！`);
    setDialogue('皮卡丘', isJackpot ? '兜風大豐收！' : '騎車回來了！', `皮卡丘～🚗 多邊獸兜風超好玩！路上撿到 ${rewardCoins} 枚皮卡幣，還帶了 ${foodObj.emoji} ${foodObj.name} 回來喔！`);
    spawnParticle(`+${rewardCoins}🪙 ${foodObj.emoji}`, 28, 66, '#ffe678');
  }
  saveState();
  renderAll();
}

/* ---------- Character Click Interactions ---------- */
function handlePikachuClick(evt) {
  evt.stopPropagation();
  if (state.pendingEventId) {
    openEventModal(state.pendingEventId);
    return;
  }
  const now = Date.now();
  if (now - lastPetAt > 1400 && !state.isSleeping) {
    lastPetAt = now;
    applyDeltas(state, { mood: 6, bond: 4 });
  }
  SoundFX.pika();
  if (!state.isSleeping) {
    actor.path = []; // pause walking to greet you!
    celebratePose(2000);
    showThought('💛 嘿嘿～', 2200);
    actor.nextThinkAt = now + 3800;
  }
  spawnParticle(state.isSleeping ? '💤' : '💛⚡', actor.x, actor.y - 12, '#ffe666');

  let pool = CHAR_LINES.pikachu.normal;
  if (state.isSleeping) pool = CHAR_LINES.pikachu.sleep;
  else if (state.isSick) pool = CHAR_LINES.pikachu.sick;
  else if (state.hunger <= 25) pool = CHAR_LINES.pikachu.hungry;
  else if (state.energy <= 30) pool = CHAR_LINES.pikachu.tired;

  const line = pool[Math.floor(Math.random() * pool.length)];
  setDialogue('皮卡丘', line.hint, line.text);
  saveState();
  renderAll();
}

function handleFriendTap(charId, evt) {
  evt.stopPropagation();
  const rect = els.shell.getBoundingClientRect();
  const xPct = evt ? ((evt.clientX - rect.left) / rect.width) * 100 : 50;
  const yPct = evt ? ((evt.clientY - rect.top) / rect.height) * 100 : 55;

  if (charId === 'ditto') {
    SoundFX.tap();
    spawnParticle('💛✨', xPct, yPct, '#ffeb7a');
    unlockMemory(state, 'ditto_master');
    applyDeltas(state, { mood: 2, bond: 1 });
    const line = CHAR_LINES.ditto[Math.floor(Math.random() * CHAR_LINES.ditto.length)];
    setDialogue('百變怪', line.hint, line.text);
    if (!state.isSleeping && actor.path.length === 0) sendPikachuTo('ditto', '💛 找百變怪！');
    if (Math.random() < 0.25 && state.gifts.length === 0) spawnGift();
    saveState();
    renderAll();
    return;
  }

  if (charId === 'mimikyu') {
    SoundFX.tap();
    spawnParticle('🎀💗', xPct, yPct, '#f9b8d0');
    applyDeltas(state, { mood: 2, bond: 1 });
    const line = CHAR_LINES.mimikyu[Math.floor(Math.random() * CHAR_LINES.mimikyu.length)];
    setDialogue('謎擬Q', line.hint, line.text);
    if (!state.isSleeping && actor.path.length === 0) sendPikachuTo('mimikyu', '🎀 找謎擬Q！');
    if (Math.random() < 0.35 && state.gifts.length === 0) {
      spawnGift();
      setDialogue('謎擬Q', '偷偷放下驚喜', '（謎擬Q把一個閃亮的小禮物推到地毯上了，快點它收下吧！）');
    }
    saveState();
    renderAll();
    return;
  }

  if (charId === 'porygon') {
    SoundFX.tap();
    state.glitchMode = !state.glitchMode;
    unlockMemory(state, 'porygon_glitch');
    spawnParticle(state.glitchMode ? '🪄 變身 ON' : '✨ 恢復原狀', xPct, yPct, '#f8b8d2');
    const line = state.glitchMode ? CHAR_LINES.porygon[0] : CHAR_LINES.porygon[1];
    setDialogue('多邊獸', line.hint, line.text);
    if (!state.isSleeping && actor.path.length === 0) sendPikachuTo('porygon', '🪄 好酷喔！');
    saveState();
    renderAll();
    return;
  }

  if (charId === 'wooper') {
    SoundFX.clean();
    spawnParticle('💧嗚帕!', xPct, yPct, '#9be0ff');
    if (state.messes.length > 0) {
      const m = state.messes[0];
      cleanSingleMess(m.id, m.x, m.y);
      unlockMemory(state, 'wooper_splash');
      setDialogue('烏波', '主動幫忙打掃！', '嗚帕～💧 我幫你把地板上的髒東西沖乾淨囉！');
      return;
    }
    applyDeltas(state, { mood: 2, bond: 1 });
    const line = CHAR_LINES.wooper[Math.floor(Math.random() * CHAR_LINES.wooper.length)];
    setDialogue('烏波', line.hint, line.text);
    if (!state.isSleeping && actor.path.length === 0) sendPikachuTo('wooper', '💧 找烏波玩！');
    saveState();
    renderAll();
  }
}

/* ---------- Modal Framework ---------- */
function openModal(title, renderFn) {
  if (activeMiniGameCleanup) {
    activeMiniGameCleanup();
    activeMiniGameCleanup = null;
  }
  els.modalTitle.textContent = title;
  els.modalBody.innerHTML = '';
  renderFn(els.modalBody);
  els.modalBackdrop.classList.remove('hidden');
}

function closeModal() {
  if (activeMiniGameCleanup) {
    activeMiniGameCleanup();
    activeMiniGameCleanup = null;
  }
  els.modalBackdrop.classList.add('hidden');
}

/* ---------- Food Modal (Tosses physical snack onto floor!) ---------- */
function openFoodModal() {
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '皮卡丘還在外面散步，等他回來再丟零食喔！');
    return;
  }
  openModal('🍰 丟零食到房間裡（皮卡丘會自己跑過去吃！）', (body) => {
    const tip = document.createElement('div');
    tip.style.cssText = 'font-size:12px;color:#68584c;';
    tip.textContent = `目前飽足度：${Math.round(state.hunger)}/100 · 點選零食會直接丟到地毯上讓皮卡丘衝過去享用！`;
    body.appendChild(tip);

    const list = document.createElement('div');
    list.className = 'item-list';

    FOODS.forEach((f) => {
      const qty = state.inventory[f.id] || 0;
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div class="item-row-icon">${f.emoji}</div>
        <div class="item-row-info">
          <div class="item-row-title">${f.name} <span style="color:#8b7b6e;font-weight:700">×${qty}</span></div>
          <div class="item-row-desc">肚子 +${f.hunger} · 心情 +${f.mood} · 精神 +${f.energy}</div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'primary-btn';
      btn.textContent = qty > 0 ? '丟給他' : `買 (${f.price}🪙)`;
      btn.disabled = qty === 0 && state.coins < f.price;
      btn.addEventListener('click', () => {
        if (qty === 0) {
          if (state.coins < f.price) return;
          state.coins -= f.price;
          state.inventory[f.id] = 1;
          SoundFX.coin();
          saveState();
          renderAll();
          openFoodModal();
          return;
        }
        if (state.hunger >= 96 && f.id !== 'cocoa') {
          SoundFX.oops();
          setDialogue('皮卡丘', '拍拍圓滾滾的肚子', '皮卡～吃太飽了真的塞不下啦！等肚子消化一下再吃吧！');
          closeModal();
          return;
        }
        state.inventory[f.id] -= 1;
        dropSnackInRoom(f);
        closeModal();
      });
      row.appendChild(btn);
      list.appendChild(row);
    });

    body.appendChild(list);
  });
}

/* ---------- Shop & Accessories Modal ---------- */
function openShopModal(activeTab = 'food') {
  openModal(`🛍️ 房間商店 · 🪙 ${state.coins}`, (body) => {
    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    tabs.innerHTML = `
      <button class="tab-btn ${activeTab === 'food' ? 'active' : ''}" data-tab="food">🍰 買零食</button>
      <button class="tab-btn ${activeTab === 'acc' ? 'active' : ''}" data-tab="acc">👑 換頭飾</button>
    `;
    tabs.querySelectorAll('.tab-btn').forEach((b) => {
      b.addEventListener('click', () => openShopModal(b.dataset.tab));
    });
    body.appendChild(tabs);

    const list = document.createElement('div');
    list.className = 'item-list';

    if (activeTab === 'food') {
      FOODS.forEach((f) => {
        const qty = state.inventory[f.id] || 0;
        const row = document.createElement('div');
        row.className = 'item-row';
        row.innerHTML = `
          <div class="item-row-icon">${f.emoji}</div>
          <div class="item-row-info">
            <div class="item-row-title">${f.name} <span style="color:#8b7b6e">（持有 ${qty}）</span></div>
            <div class="item-row-desc">${f.desc}</div>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = 'primary-btn';
        btn.textContent = `${f.price} 🪙`;
        btn.disabled = state.coins < f.price;
        btn.addEventListener('click', () => {
          if (state.coins < f.price) return;
          state.coins -= f.price;
          state.inventory[f.id] = (state.inventory[f.id] || 0) + 1;
          SoundFX.coin();
          saveState();
          renderAll();
          openShopModal('food');
        });
        row.appendChild(btn);
        list.appendChild(row);
      });
    } else {
      ACCESSORIES.forEach((acc) => {
        const owned = state.ownedAccessories.includes(acc.id);
        const equipped = state.accessory === acc.id;
        const row = document.createElement('div');
        row.className = 'item-row';
        row.innerHTML = `
          <div class="item-row-icon">${acc.icon}</div>
          <div class="item-row-info">
            <div class="item-row-title">${acc.name}</div>
            <div class="item-row-desc">${acc.desc}</div>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = 'primary-btn';
        if (equipped) {
          btn.textContent = '配戴中';
          btn.disabled = true;
        } else if (owned) {
          btn.textContent = '換上';
        } else {
          btn.textContent = `${acc.price} 🪙`;
          btn.disabled = state.coins < acc.price;
        }
        btn.addEventListener('click', () => {
          if (!owned) {
            if (state.coins < acc.price) return;
            state.coins -= acc.price;
            state.ownedAccessories.push(acc.id);
            SoundFX.coin();
            addDiary(`在商店買了新飾品「${acc.name}」！`);
          } else {
            SoundFX.tap();
          }
          state.accessory = acc.id;
          applyDeltas(state, { mood: 6, bond: 4 });
          celebratePose(2000);
          setDialogue('皮卡丘', '換上新造型！', `皮卡～戴著「${acc.name}」在房間走來走去是不是超可愛？`);
          saveState();
          renderAll();
          openShopModal('acc');
        });
        row.appendChild(btn);
        list.appendChild(row);
      });
    }

    body.appendChild(list);
  });
}

/* ---------- Diary & Memory Album Modal ---------- */
function openDiaryModal(activeTab = 'diary') {
  openModal('📖 房間日記與回憶圖鑑', (body) => {
    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    tabs.innerHTML = `
      <button class="tab-btn ${activeTab === 'diary' ? 'active' : ''}" data-tab="diary">📝 互動日記</button>
      <button class="tab-btn ${activeTab === 'album' ? 'active' : ''}" data-tab="album">🏆 圖鑑 (${state.memories.length}/${MEMORIES.length})</button>
    `;
    tabs.querySelectorAll('.tab-btn').forEach((b) => {
      b.addEventListener('click', () => openDiaryModal(b.dataset.tab));
    });
    body.appendChild(tabs);

    if (activeTab === 'diary') {
      const list = document.createElement('div');
      list.className = 'item-list';
      state.diary.slice(0, 20).forEach((entry) => {
        const div = document.createElement('div');
        div.className = 'diary-entry';
        div.innerHTML = `<div class="diary-time">🕒 ${entry.time}</div><div>${entry.text}</div>`;
        list.appendChild(div);
      });
      body.appendChild(list);
    } else {
      const grid = document.createElement('div');
      grid.className = 'album-grid';
      MEMORIES.forEach((m) => {
        const unlocked = state.memories.includes(m.id);
        const card = document.createElement('div');
        card.className = `album-card ${unlocked ? '' : 'locked'}`;
        card.innerHTML = `
          <div class="album-emoji">${unlocked ? m.emoji : '🔒'}</div>
          <div class="album-name">${unlocked ? m.name : '未解鎖回憶'}</div>
          <div class="album-sub">${m.desc}</div>
        `;
        grid.appendChild(card);
      });
      body.appendChild(grid);
    }
  });
}

/* ---------- Random Event System ---------- */
function triggerRandomEvent(force = false) {
  if (!force && (state.pendingEventId || state.outingEndAt > Date.now())) return;
  const ev = RANDOM_EVENTS[Math.floor(Math.random() * RANDOM_EVENTS.length)];
  state.pendingEventId = ev.id;
  state.lastEventAt = Date.now();
  SoundFX.alert();
  saveState();
  renderAll();
  if (force) openEventModal(ev.id);
  else setDialogue('🔔 突發事件', '點上方提醒或皮卡丘查看', ev.banner);
}

function openEventModal(eventId) {
  const ev = RANDOM_EVENTS.find((e) => e.id === eventId);
  if (!ev) {
    state.pendingEventId = null;
    renderAll();
    return;
  }

  openModal(ev.title, (body) => {
    const hero = document.createElement('div');
    hero.className = 'event-hero';
    hero.innerHTML = `
      <div class="event-hero-emoji">${ev.emoji}</div>
      <div class="event-hero-desc">${ev.desc}</div>
    `;
    body.appendChild(hero);

    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'event-choices';

    ev.choices.forEach((choice) => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      btn.innerHTML = `
        <span>${choice.label}</span>
        <span style="font-size:11px;color:#8b7b6e;flex-shrink:0">${choice.hint}</span>
      `;
      btn.addEventListener('click', () => {
        state.pendingEventId = null;
        const result = choice.run(state);
        SoundFX.win();
        addDiary(`事件《${ev.title}》：選擇了「${choice.label}」`);
        setDialogue(result.speaker, result.hint, result.text);
        spawnParticle('✨ 事件完成!', actor.x, actor.y - 12, '#ffe582');
        saveState();
        renderAll();
        closeModal();
      });
      choicesWrap.appendChild(btn);
    });

    body.appendChild(choicesWrap);
  });
}

/* ---------- Mini-Games Hub ---------- */
function openMiniGamesMenu() {
  if (state.outingEndAt > Date.now()) {
    setDialogue('系統', '外出中', '皮卡丘還在外面散步呢，回來再一起玩小遊戲！');
    return;
  }
  if (state.isSleeping) {
    setDialogue('皮卡丘', '睡覺中', '皮卡……我還在睡覺呢，先開燈叫醒我再玩遊戲吧！');
    return;
  }
  if (state.energy < 12) {
    setDialogue('皮卡丘', '體力不足', '皮卡……精神太低玩不動了，先休息或喝杯熱可可吧！');
    return;
  }

  openModal('🎮 房間小遊戲（賺取皮卡幣與心情！）', (body) => {
    const list = document.createElement('div');
    list.className = 'item-list';

    const g1 = document.createElement('div');
    g1.className = 'item-row';
    g1.innerHTML = `
      <div class="item-row-icon">🍓</div>
      <div class="item-row-info">
        <div class="item-row-title">接樹果大作戰</div>
        <div class="item-row-desc">20 秒內左右移動皮卡丘，接住樹果與番茄醬、閃開烏雲！</div>
      </div>
    `;
    const b1 = document.createElement('button');
    b1.className = 'primary-btn';
    b1.textContent = '開始玩';
    b1.addEventListener('click', startBerryCatcherGame);
    g1.appendChild(b1);

    const g2 = document.createElement('div');
    g2.className = 'item-row';
    g2.innerHTML = `
      <div class="item-row-icon">🍅</div>
      <div class="item-row-info">
        <div class="item-row-title">番茄醬藏在哪？</div>
        <div class="item-row-desc">5 回合眼力挑戰！從一堆點心中快速找出唯一的特級番茄醬！</div>
      </div>
    `;
    const b2 = document.createElement('button');
    b2.className = 'primary-btn';
    b2.textContent = '開始玩';
    b2.addEventListener('click', startFindKetchupGame);
    g2.appendChild(b2);

    list.appendChild(g1);
    list.appendChild(g2);
    body.appendChild(list);
  });
}

function startBerryCatcherGame() {
  openModal('🍓 接樹果大作戰', (body) => {
    const wrap = document.createElement('div');
    wrap.className = 'minigame-wrap';
    wrap.innerHTML = `
      <div class="minigame-hud">
        <span>得分：<strong id="mgScore">0</strong></span>
        <span>剩餘：<strong id="mgTime">20</strong> 秒</span>
      </div>
      <canvas class="catch-canvas" id="catchCanvas" width="340" height="260"></canvas>
      <div class="game-pad">
        <button class="pad-btn" id="padLeft">◀ 左移</button>
        <button class="pad-btn" id="padRight">右移 ▶</button>
      </div>
      <div style="font-size:11.5px;color:#68584c">提示：可直接滑動畫面、按鍵盤 ← → 或點下方按鈕</div>
    `;
    body.appendChild(wrap);

    const canvas = wrap.querySelector('#catchCanvas');
    const ctx = canvas.getContext('2d');
    const scoreEl = wrap.querySelector('#mgScore');
    const timeEl = wrap.querySelector('#mgTime');

    let score = 0;
    let timeLeft = 20;
    let playerX = canvas.width / 2;
    let moveDir = 0;
    const drops = [];
    let rafId = 0;
    let ended = false;

    const dropTypes = [
      { emoji: '🍊', pts: 15, good: true },
      { emoji: '🍓', pts: 20, good: true },
      { emoji: '🍅', pts: 30, good: true },
      { emoji: '🌩️', pts: -20, good: false }
    ];

    const spawnTimer = setInterval(() => {
      if (ended) return;
      const t = dropTypes[Math.floor(Math.random() * dropTypes.length)];
      drops.push({ x: 24 + Math.random() * (canvas.width - 48), y: -18, vy: 2.3 + Math.random() * 1.9, ...t });
    }, 520);

    const clockTimer = setInterval(() => {
      if (ended) return;
      timeLeft -= 1;
      timeEl.textContent = timeLeft;
      if (timeLeft <= 0) finishGame();
    }, 1000);

    function onKeyDown(e) {
      if (e.key === 'ArrowLeft' || e.key === 'a') moveDir = -1;
      if (e.key === 'ArrowRight' || e.key === 'd') moveDir = 1;
    }
    function onKeyUp(e) {
      if (['ArrowLeft', 'ArrowRight', 'a', 'd'].includes(e.key)) moveDir = 0;
    }
    function onPointer(e) {
      const r = canvas.getBoundingClientRect();
      playerX = clamp(((e.clientX - r.left) / r.width) * canvas.width, 28, canvas.width - 28);
    }

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointermove', onPointer);
    canvas.addEventListener('pointerdown', onPointer);

    const leftBtn = wrap.querySelector('#padLeft');
    const rightBtn = wrap.querySelector('#padRight');
    leftBtn.addEventListener('pointerdown', () => (moveDir = -1));
    leftBtn.addEventListener('pointerup', () => (moveDir = 0));
    leftBtn.addEventListener('pointerleave', () => (moveDir = 0));
    rightBtn.addEventListener('pointerdown', () => (moveDir = 1));
    rightBtn.addEventListener('pointerup', () => (moveDir = 0));
    rightBtn.addEventListener('pointerleave', () => (moveDir = 0));

    function cleanup() {
      ended = true;
      clearInterval(spawnTimer);
      clearInterval(clockTimer);
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    }
    activeMiniGameCleanup = cleanup;

    function finishGame() {
      cleanup();
      const earnedCoins = Math.max(10, Math.round(score * 0.4));
      applyDeltas(state, { coins: earnedCoins, mood: 16, energy: -10, hunger: -6, bond: 10 });
      if (score >= 100) unlockMemory(state, 'berry_champ');
      SoundFX.win();
      celebratePose(2800);
      addDiary(`玩《接樹果大作戰》獲得 ${score} 分，贏得 ${earnedCoins} 皮卡幣！`);
      setDialogue('皮卡丘', `小遊戲得分 ${score} 分！`, `皮卡丘～🍓 接了好多美味樹果！贏得 ${earnedCoins} 枚皮卡幣！`);
      saveState();
      renderAll();

      wrap.innerHTML = `
        <div class="event-hero">
          <div class="event-hero-emoji">🏆</div>
          <div class="event-hero-desc">
            <strong>遊戲結束！得分：${score} 分</strong><br/>
            獲得 🪙 +${earnedCoins} 皮卡幣 · 💗 心情 +16 · ❤️ 親密 +10
          </div>
        </div>
        <button class="primary-btn" id="mgDoneBtn" style="padding:10px 24px">回房間</button>
      `;
      wrap.querySelector('#mgDoneBtn').addEventListener('click', closeModal);
    }

    function loop() {
      if (ended) return;
      playerX = clamp(playerX + moveDir * 5.2, 26, canvas.width - 26);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'rgba(182, 145, 92, 0.25)';
      ctx.fillRect(0, canvas.height - 34, canvas.width, 34);
      ctx.font = '32px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡🐭', playerX, canvas.height - 22);

      for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i];
        d.y += d.vy;
        ctx.font = '26px sans-serif';
        ctx.fillText(d.emoji, d.x, d.y);

        if (d.y >= canvas.height - 42 && Math.abs(d.x - playerX) < 34) {
          score = Math.max(0, score + d.pts);
          scoreEl.textContent = score;
          if (d.good) SoundFX.coin();
          else SoundFX.oops();
          drops.splice(i, 1);
          continue;
        }
        if (d.y > canvas.height + 20) drops.splice(i, 1);
      }
      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);
  });
}

function startFindKetchupGame() {
  openModal('🍅 番茄醬藏在哪？', (body) => {
    let round = 1;
    const totalRounds = 5;
    let hits = 0;
    let locked = false;

    const wrap = document.createElement('div');
    wrap.className = 'minigame-wrap';
    body.appendChild(wrap);

    function renderRound() {
      locked = false;
      const targetIdx = Math.floor(Math.random() * 9);
      wrap.innerHTML = `
        <div class="minigame-hud">
          <span>第 <strong>${round}/${totalRounds}</strong> 回合</span>
          <span>答對：<strong>${hits}</strong> 題</span>
        </div>
        <div style="font-size:12.5px;color:#68584c">快幫皮卡丘找出藏在裡面的「🍅 特級番茄醬」！</div>
        <div class="ditto-grid" id="dittoGrid"></div>
      `;

      const grid = wrap.querySelector('#dittoGrid');
      const decoys = [
        { icon: '🍎', name: '蘋果' },
        { icon: '🍓', name: '草莓' },
        { icon: '🍒', name: '櫻桃' },
        { icon: '🍉', name: '西瓜' }
      ];

      for (let i = 0; i < 9; i++) {
        const isTarget = i === targetIdx;
        const tile = document.createElement('button');
        tile.className = 'ditto-tile';
        const decoy = decoys[Math.floor(Math.random() * decoys.length)];
        tile.innerHTML = `<span class="ditto-face">${isTarget ? '🍅' : decoy.icon}</span><span class="ditto-expr">${isTarget ? '番茄醬!' : decoy.name}</span>`;
        tile.addEventListener('click', () => {
          if (locked) return;
          locked = true;
          if (isTarget) {
            hits += 1;
            tile.classList.add('correct');
            SoundFX.coin();
          } else {
            tile.classList.add('wrong');
            grid.children[targetIdx].classList.add('correct');
            SoundFX.oops();
          }
          setTimeout(() => {
            if (round < totalRounds) {
              round += 1;
              renderRound();
            } else {
              const coins = 15 + hits * 10;
              applyDeltas(state, { coins, mood: 16, energy: -6, bond: 10 });
              unlockMemory(state, 'ditto_master');
              SoundFX.win();
              celebratePose(2600);
              addDiary(`玩《番茄醬藏在哪？》找到 ${hits}/${totalRounds} 瓶，獲得 ${coins} 皮卡幣！`);
              setDialogue('皮卡丘', `找到 ${hits}/${totalRounds} 瓶番茄醬！`, hits >= 4 ? '皮卡丘～🍅 你的眼力超神！最喜歡你了！' : '皮卡～下次我們一起把番茄醬全部找出來！');
              saveState();
              renderAll();
              wrap.innerHTML = `
                <div class="event-hero">
                  <div class="event-hero-emoji">🍅</div>
                  <div class="event-hero-desc">
                    <strong>挑戰完成！答對 ${hits} / ${totalRounds} 題</strong><br/>
                    獲得 🪙 +${coins} 皮卡幣 · 💗 心情 +16 · ❤️ 親密 +10
                  </div>
                </div>
                <button class="primary-btn" id="dittoDoneBtn" style="padding:10px 24px">回房間</button>
              `;
              wrap.querySelector('#dittoDoneBtn').addEventListener('click', closeModal);
            }
          }, 520);
        });
        grid.appendChild(tile);
      }
    }

    renderRound();
  });
}

/* ---------- Offline Catch-up & Real-Time Simulation (Relaxed 4x/day Pace) ---------- */
function applyOfflineProgress() {
  const now = Date.now();
  const elapsedSec = Math.floor((now - state.lastTickAt) / 1000);
  state.lastTickAt = now;
  if (elapsedSec < 300) return;

  const hours = Math.min(18, elapsedSec / 3600); // gentle cap at 18 hours
  const prevEnergy = Math.round(state.energy);
  const prevHunger = Math.round(state.hunger);

  if (state.isSleeping) {
    state.energy = clamp(state.energy + hours * 22);
    state.hunger = clamp(state.hunger - hours * 1.5, 18, 100);
    state.mood = clamp(state.mood + hours * 3);
  } else {
    // Safety floor of 15 while offline so Pikachu never starves/falls critically ill just from living your life!
    state.energy = clamp(state.energy - hours * HOURLY_DECAY.energy, 15, 100);
    state.hunger = clamp(state.hunger - hours * HOURLY_DECAY.hunger, 15, 100);
    state.hygiene = clamp(state.hygiene - hours * HOURLY_DECAY.hygiene, 25, 100);
    state.mood = clamp(state.mood - hours * HOURLY_DECAY.mood, 20, 100);
  }

  if (hours >= 3 && state.messes.length < 1 && Math.random() < 0.55) spawnMess();
  saveState();

  // Only show welcome-back popup when returning after >= 30 minutes
  if (elapsedSec < 1800) return;

  const mins = elapsedSec / 60;
  const hrsStr = mins >= 60 ? `${(mins / 60).toFixed(1)} 小時` : `${Math.round(mins)} 分鐘`;
  openModal('💌 歡迎回到皮卡丘的房間！', (body) => {
    body.innerHTML = `
      <div class="event-hero">
        <div class="event-hero-emoji">⚡🏠</div>
        <div class="event-hero-desc">
          你離開了大約 <strong>${hrsStr}</strong>。<br/>
          期間精神：${prevEnergy} → <strong>${Math.round(state.energy)}</strong>，
          肚子：${prevHunger} → <strong>${Math.round(state.hunger)}</strong>。<br/>
          ${state.isSleeping ? '皮卡丘在床上乖乖睡了個好覺！' : '皮卡丘很乖地在房間裡逛逛等你回來喔！'}
        </div>
      </div>
      <button class="primary-btn" id="welcomeOkBtn" style="padding:10px 24px;align-self:center">摸摸皮卡丘</button>
    `;
    body.querySelector('#welcomeOkBtn').addEventListener('click', () => {
      SoundFX.pika();
      closeModal();
    });
  });
}

function simulationTick() {
  const now = Date.now();
  const realDt = Math.min(5, (now - state.lastTickAt) / 1000);
  state.lastTickAt = now;

  if (state.outingEndAt > 0) renderOutingState();
  if (state.timeSpeed === 0 || state.outingEndAt > now) return;

  const dt = realDt * state.timeSpeed;
  const dtHours = dt / 3600;

  if (state.isSleeping) {
    // Sleeping restores energy briskly while online (~2 min to full) so you don't wait forever
    state.energy = clamp(state.energy + dt * 0.75);
    state.hunger = clamp(state.hunger - dtHours * 1.5);
    state.mood = clamp(state.mood + dt * 0.12);
    if (state.energy >= 100) setSleepMode(false, true);
  } else {
    state.energy = clamp(state.energy - dtHours * HOURLY_DECAY.energy);
    state.hunger = clamp(state.hunger - dtHours * HOURLY_DECAY.hunger);
    const messExtra = state.messes.length * 1.2;
    state.hygiene = clamp(state.hygiene - dtHours * (HOURLY_DECAY.hygiene + messExtra));
    const lowExtra = (state.hunger < 18 ? 2.5 : 0) + (state.hygiene < 25 ? 2.0 : 0) + (state.isSick ? 3.0 : 0);
    state.mood = clamp(state.mood - dtHours * (HOURLY_DECAY.mood + lowExtra));
  }

  // Relaxed mess spawn: ~once every 3.5 hours at 1x speed (max 2 messes)
  if (!state.isSleeping && state.messes.length < 2 && now - state.lastMessAt > 12600000 / Math.max(1, state.timeSpeed)) {
    state.lastMessAt = now;
    if (Math.random() < 0.6) spawnMess();
  }

  // Illness only triggers under prolonged severe neglect (never annoying!)
  if (!state.isSick && state.hunger < 8 && state.hygiene < 15) {
    if (Math.random() < 0.0008 * dt) {
      state.isSick = true;
      SoundFX.alert();
      addDiary('🤒 皮卡丘著涼小感冒了！按「照顧」給他吃藥就能馬上好起來！');
      setDialogue('皮卡丘', '有點著涼了', '皮卡……好像有點著涼了，點「房間按鍵 → 照顧」給我吃個藥吧！');
    }
  }

  // Cozy random event cadence: ~once every 20 minutes at 1x speed (or trigger manually anytime!)
  if (!state.pendingEventId && !state.isSleeping && now - state.lastEventAt > 1200000 / Math.max(1, state.timeSpeed)) {
    state.lastEventAt = now;
    if (Math.random() < 0.75) triggerRandomEvent(false);
  }

  saveState();
  renderAll();
}

/* ---------- Ambient Weather Particle Canvas ---------- */
function startWeatherCanvas() {
  const canvas = els.weatherCanvas;
  const ctx = canvas.getContext('2d');
  const particles = Array.from({ length: 34 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1.5 + Math.random() * 3.2,
    vy: 0.001 + Math.random() * 0.0025,
    phase: Math.random() * Math.PI * 2
  }));

  function resize() {
    const rect = canvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvas.width = rect.width;
      canvas.height = rect.height;
    }
  }
  resize();
  window.addEventListener('resize', resize);

  function frame() {
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const weather = getCurrentWeatherView();
    const kind = state.isSleeping ? 'firefly' : weather.particle;

    for (const p of particles) {
      p.phase += 0.025;
      if (kind === 'rain') {
        p.y += p.vy * 5.5;
        p.x -= 0.002;
        if (p.y > 1) { p.y = 0; p.x = Math.random(); }
        if (p.x < 0) p.x = 1;
        ctx.strokeStyle = 'rgba(205, 228, 255, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(p.x * w, p.y * h);
        ctx.lineTo(p.x * w - 4, p.y * h + 14);
        ctx.stroke();
      } else if (kind === 'snow') {
        p.y += p.vy * 1.1;
        p.x += Math.sin(p.phase) * 0.0009;
        if (p.y > 1) { p.y = 0; p.x = Math.random(); }
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else if (kind === 'sakura') {
        p.y += p.vy * 0.9;
        p.x += Math.sin(p.phase) * 0.0014 + 0.0004;
        if (p.y > 1) { p.y = 0; p.x = Math.random(); }
        if (p.x > 1) p.x = 0;
        ctx.save();
        ctx.translate(p.x * w, p.y * h);
        ctx.rotate(p.phase);
        ctx.fillStyle = 'rgba(255, 195, 215, 0.78)';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.5, p.r * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (kind === 'leaf') {
        p.y += p.vy * 0.95;
        p.x += Math.sin(p.phase) * 0.0015;
        if (p.y > 1) { p.y = 0; p.x = Math.random(); }
        ctx.save();
        ctx.translate(p.x * w, p.y * h);
        ctx.rotate(p.phase);
        ctx.fillStyle = 'rgba(240, 128, 72, 0.72)';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.r * 1.6, p.r * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        p.y -= p.vy * 0.25;
        p.x += Math.sin(p.phase) * 0.0005;
        if (p.y < 0) { p.y = 1; p.x = Math.random(); }
        const alpha = (Math.sin(p.phase * 1.6) * 0.5 + 0.5) * (kind === 'firefly' ? 0.65 : 0.32);
        ctx.fillStyle = `rgba(255, 232, 165, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * 0.75, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

/* ---------- Event Listeners & Boot ---------- */
function bindEvents() {
  els.floorHitLayer.addEventListener('click', handleFloorTap);
  document.querySelectorAll('.furniture-hotspot, .porygon-car-obj').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      handleFurnitureTap(btn.dataset.furniture, btn);
    });
  });
  els.pikachuActor.addEventListener('click', (e) => {
    if (state.isSick) {
      e.stopPropagation();
      performCare();
      return;
    }
    handlePikachuClick(e);
  });

  els.toggleInfoBtn.addEventListener('click', () => {
    SoundFX.tap();
    const isHidden = els.hudExpanded.classList.toggle('hidden');
    els.toggleInfoLabel.textContent = isHidden ? '展開資訊' : '收合資訊';
    els.toggleInfoCaret.textContent = isHidden ? '▾' : '▴';
  });

  els.weatherBtn.addEventListener('click', () => {
    SoundFX.tap();
    state.weatherIdx = ((Number(state.weatherIdx) || 0) + 1) % WEATHER_LOCATIONS.length;
    saveState();
    renderAll();
    fetchLiveWeatherForIndex(state.weatherIdx, { announce: true });
  });

  if (els.coupleBtn) {
    els.coupleBtn.addEventListener('click', () => {
      SoundFX.tap();
      openCoupleModal();
    });
  }

  els.soundToggleBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    if (state.soundEnabled) SoundFX.tap();
    saveState();
    renderAll();
  });

  document.querySelectorAll('[data-speed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      SoundFX.tap();
      state.timeSpeed = Number(btn.dataset.speed);
      saveState();
      renderAll();
    });
  });

  els.triggerEventBtn.addEventListener('click', () => triggerRandomEvent(true));

  els.resetSaveBtn.addEventListener('click', () => {
    if (!confirm('確定要重置皮卡丘房間的存檔嗎？')) return;
    localStorage.removeItem(SAVE_KEY);
    state = createDefaultState();
    actor.x = ROOM_POIS.desk.x;
    actor.y = ROOM_POIS.desk.y;
    actor.path = [];
    actor.nextThinkAt = Date.now() + 2400;
    setActorPose('idle');
    saveState();
    renderAll();
    setDialogue('皮卡丘', '點擊房間地板可以呼喚我過來喔！', '皮卡皮！我在房間裡自由逛逛中～你也可以丟零食在地上讓我跑過去吃！');
  });

  els.eventCallBanner.addEventListener('click', () => {
    if (state.pendingEventId) openEventModal(state.pendingEventId);
  });

  document.querySelectorAll('.action-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      if (act === 'feed') openFoodModal();
      else if (act === 'sleep') setSleepMode(!state.isSleeping, true);
      else if (act === 'clean') performCleanRoom();
      else if (act === 'care') performCare();
      else if (act === 'games') openMiniGamesMenu();
      else if (act === 'walk') startOuting();
      else if (act === 'shop') openShopModal('food');
      else if (act === 'diary') openDiaryModal('diary');
    });
  });

  els.modalCloseBtn.addEventListener('click', closeModal);
  els.modalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.modalBackdrop) closeModal();
  });
}

function init() {
  state.weatherIdx = (Number(state.weatherIdx) || 0) % WEATHER_LOCATIONS.length;
  bindEvents();
  setActorPose(state.isSleeping ? 'sleep' : 'idle');
  renderAll();
  setTimeout(showFurnitureHintsOnce, 1200);
  startWeatherCanvas();
  fetchLiveWeatherForIndex(state.weatherIdx);
  fetchLiveWeatherForIndex((state.weatherIdx + 1) % WEATHER_LOCATIONS.length);
  setInterval(() => fetchLiveWeatherForIndex(state.weatherIdx, { force: true }), WEATHER_CACHE_TTL_MS);
  if (cloud.token) {
    syncFromCloud({ silent: true });
  }
  setInterval(runCloudHeartbeat, 15000);
  applyOfflineProgress();
  requestAnimationFrame(actorFrame);
  setInterval(simulationTick, 1000);
}

init();
