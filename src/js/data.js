/* 书忆 · 常量、配置与示例数据 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});

  const MOODS = [
    { id: 'ecstasy', label: '狂喜', emoji: '🤩', icon: '😄', color: '#F1A80B', score: 5,
      suggestions: ['这个月你能量满满！记得分享快乐给身边的人 ✨'] },
    { id: 'happy', label: '开心', emoji: '😊', icon: '🙂', color: '#4CB050', score: 4,
      suggestions: ['这个月心情不错，保持这份好心情继续前行 ☀️'] },
    { id: 'calm', label: '平静', emoji: '😌', icon: '😌', color: '#2196F3', score: 3,
      suggestions: ['这个月内心平静安详，享受这份宁静时光 🌿'] },
    { id: 'gloomy', label: '阴郁', emoji: '😞', icon: '😟', color: '#9C28B1', score: 2,
      suggestions: ['这个月有些小情绪，不妨出去走走散散心 🌥️'] },
    { id: 'sad', label: '难过', emoji: '😢', icon: '😢', color: '#E91E63', score: 1,
      suggestions: ['这个月辛苦了，给自己一个温暖的拥抱 🌧️'] }
  ];
  const WEATHERS = [
    { id: 'sunny', label: '晴天', emoji: '☀️', color: '#F5A623' },
    { id: 'cloudy', label: '阴天', emoji: '☁️', color: '#8A9AA8' },
    { id: 'rainy', label: '雨天', emoji: '🌧️', color: '#6E9BC4' },
    { id: 'snowy', label: '雪天', emoji: '❄️', color: '#8FC4DC' },
    { id: 'windy', label: '有风', emoji: '🍃', color: '#7A9A71' }
  ];
  const THEMES = [
    { id: 'shuyi', name: '青纸墨绿', desc: '草木香气，温和治愈 (推荐)', bg: '#FBF9F5', card: '#FFFFFF', primary: '#7A9A72', primaryDeep: '#5D7A68', soft: '#E2E7E2', dot: '#4CB050', ink: '#2B3A29' },
    { id: 'autumn', name: '暮秋暖橙', desc: '暖阳晚霞，温馨惬意', bg: '#FCF7F2', card: '#FFFFFF', primary: '#E2A48E', primaryDeep: '#D48265', soft: '#F7EBDD', dot: '#E2A48E', ink: '#3D2C2A' },
    { id: 'night', name: '深墨夜鸮', desc: '月下蝉鸣，深夜静谧', bg: '#161A18', card: '#202622', primary: '#6E947B', primaryDeep: '#9CB597', soft: '#2A332D', dot: '#9CB597', ink: '#E2E7E2', dark: true },
    { id: 'pure', name: '极简素白', desc: '纯净无杂，白纸黑字', bg: '#F7F7F7', card: '#FFFFFF', primary: '#333333', primaryDeep: '#111111', soft: '#EBEBEB', dot: '#333333', ink: '#111111' },
    { id: 'mist', name: '雨后青雾', desc: '安静清透，适合慢慢写', bg: '#F4F8F7', card: '#FFFFFF', primary: '#6E9A96', primaryDeep: '#4E7874', soft: '#E3F0EE', dot: '#4CB09C', ink: '#263A38' },
    { id: 'custom', name: '自定义配色', desc: '自由搭配你的专属皮肤', bg: '#FBF9F5', card: '#FFFFFF', primary: '#7A9A72', primaryDeep: '#5D7A68', soft: '#E2E7E2', dot: '#4CB050', ink: '#2B3A29' }
  ];
  const CUSTOM_PRESETS = [
    { id: 'sakura', name: '🌸 樱花粉', primary: '#E8A0BF', bg: '#FDF6FA', ink: '#4A3038', muted: '#9A7A85' },
    { id: 'mint', name: '🌿 薄荷青', primary: '#6BAF8D', bg: '#F2F9F5', ink: '#2A4034', muted: '#7A9A84' },
    { id: 'lavender', name: '💜 薰衣草', primary: '#9B8EC4', bg: '#F8F6FC', ink: '#36304A', muted: '#8A7DA0' },
    { id: 'sea', name: '🌊 海盐蓝', primary: '#7BA8C9', bg: '#F4F9FC', ink: '#2D3D4A', muted: '#7A95A8' }
  ];
  const FONTS = [
    { id: 'system', name: '系统默认', desc: '清晰易读，适合长文', css: 'var(--body)' },
    { id: 'song', name: '宋体', desc: '端庄清雅，书卷气息', css: "'Songti SC','Noto Serif SC','SimSun',serif" },
    { id: 'hand', name: '行楷手写', desc: '温柔手写，提笔留念', css: "'Ma Shan Zheng','STKaiti','KaiTi',cursive" },
    { id: 'cute', name: '可爱圆体', desc: '圆润可爱，活泼手账', css: "'ZCOOL KuaiLe','PingFang SC',sans-serif" },
    { id: 'yuan', name: '清新圆体', desc: '轻盈清雅，信纸风格', css: "'ZCOOL XiaoWei','STKaiti',serif" },
    { id: 'grass', name: '草书', desc: '挥洒写意，随性记录', css: "'Long Cang','STKaiti',cursive" }
  ];
  const SHARE_TEMPLATES = [
    { id: 'classic', name: '经典', desc: '日期、图片、正文、标签、品牌', cls: 'tpl-classic' },
    { id: 'minimal', name: '极简', desc: '纯文字大字，适合分享一句心得', cls: 'tpl-minimal' },
    { id: 'letter', name: '书信', desc: '仿信纸风格，正文居中', cls: 'tpl-letter' },
    { id: 'scrap', name: '手账', desc: '活泼手账，心情天气置顶', cls: 'tpl-scrap' },
    { id: 'mono', name: '黑白', desc: '黑白极简，图片自动转灰', cls: 'tpl-mono' }
  ];
  const WISH_TEMPLATES = [
    { id: 'travel', name: '旅行清单', emoji: '🧳', items: ['去三个没去过的地方', '去大理发呆', '看一次海边日出', '拍一组城市漫步照片'] },
    { id: 'skill', name: '技能学习清单', emoji: '🌱', items: ['学会一项新技能', '学一门编程语言', '每周跑 3 次步', '读完 20 本书'] },
    { id: 'movie', name: '经典电影片单', emoji: '🎬', items: ['这个杀手不太冷', '千与千寻', '重庆森林', '海街日记'] },
    { id: 'life', name: '🎯 生活目标', emoji: '🎯', items: ['5 公里跑进 30 分', '10 公里跑进 60 分', '完成一次半马', '学做 10 道菜'] },
    { id: 'year', name: '年度目标', emoji: '📆', items: ['写完 100 篇日记', '存下一笔旅行基金', '早睡早起 30 天', '学会摄影'] },
    { id: 'blank', name: '自己写', emoji: '✍️', items: [] }
  ];
  const CATEGORIES = [
    { id: 'daily', name: '日常', color: '#7A9A72' },
    { id: 'life', name: '生活', color: '#E2A48E' },
    { id: 'travel', name: '旅行', color: '#6FB1A8' },
    { id: 'work', name: '工作', color: '#8AA6D6' },
    { id: 'study', name: '学习', color: '#B08BC4' },
    { id: 'mood', name: '心情', color: '#E8A0BF' },
    { id: 'essay', name: '随笔', color: '#9B8EC4' }
  ];
  const TREE_QUOTES = [
    '这里没有人认识你。\n你可以完全做自己。\n\n把想说的话挂在墙上\n路过的人轻轻回应\n不追问，不打扰\n\n7天后，一切随风飘走',
    '这里还很安静，\n写下第一片叶子吧',
    '登录后才可以挂上叶子 🌿'
  ];
  const TREE_RESPONSES = ['默默路过', '抱抱你 🌿', '会好起来的', '今天也辛苦了', '愿意听你说', '一起慢慢来'];
  const BRAND = '书忆';
  const SLOGAN = '🌿 书忆 · 提笔留念';

  /* ---------- Date helpers ---------- */
  const pad = n => String(n).padStart(2, '0');
  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const WEEKDAYS_LONG = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];
  const MONTH_CN = ['一月','二月','三月','四月','五月','六月','七月','八月','九月','十月','十一月','十二月'];

  function toDateKey(dt) {
    const d = dt instanceof Date ? dt : new Date(dt);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseDateKey(key) {
    const [y, m, d] = String(key).split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function nowKey() { return toDateKey(new Date()); }
  function nowTime() { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  function shiftDays(key, delta) {
    const d = parseDateKey(key);
    d.setDate(d.getDate() + delta);
    return toDateKey(d);
  }
  function formatDateCN(key, withWeek) {
    const d = parseDateKey(key);
    const s = `${d.getFullYear()}年 ${d.getMonth() + 1}月${d.getDate()}日`;
    return withWeek ? `${s} · ${WEEKDAYS[d.getDay()]}` : s;
  }
  function formatMonthCN(y, m) { return `${y}年${m + 1}月`; }
  function greeting() {
    const h = new Date().getHours();
    if (h < 6) return '夜深了';
    if (h < 11) return '早上好';
    if (h < 14) return '中午好';
    if (h < 18) return '下午好';
    return '晚上好';
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }
  function countChars(text) { return (text || '').replace(/\s/g, '').length; }
  function moodById(id) { return MOODS.find(m => m.id === id) || MOODS[2]; }
  function weatherById(id) { return WEATHERS.find(w => w.id === id) || WEATHERS[1]; }
  function themeById(id) { return THEMES.find(t => t.id === id) || THEMES[0]; }
  function fontById(id) { return FONTS.find(f => f.id === id) || FONTS[0]; }
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function relTime(iso) {
    const diff = Date.now() - new Date(iso).getTime();
    const m = Math.floor(diff / 60000), h = Math.floor(diff / 3600000), d = Math.floor(diff / 86400000);
    if (m < 1) return '刚刚';
    if (m < 60) return `${m}分钟前`;
    if (h < 24) return `${h}小时前`;
    if (d < 30) return `${d}天前`;
    return formatDateCN(toDateKey(iso), false);
  }

  /* ---------- Seed data (original demo content & art) ---------- */
  function buildSeed() {
    const t = nowKey();
    const d1 = shiftDays(t, -1);   // 昨天 12:51
    const d2 = t;                  // 今天 12:50
    const d3 = shiftDays(t, -4);
    const d4 = shiftDays(t, -7);
    const iso = (day, time) => new Date(day + 'T' + time + ':00').toISOString();
    return {
      diaries: [
        {
          id: 'demo_1', date: d1, time: '12:51', createdAt: iso(d1, '12:51'), updatedAt: iso(d1, '12:51'),
          mood: 'happy', weather: 'sunny', category: '生活', tags: ['散步', '晚风'], location: '湖畔步道',
          content: '傍晚吹着晚风散步，路边的树影子软软的。\n没有繁杂琐事的一天，安安静静属于自己。把落日和影子都收进今天的小口袋里，慢慢走，慢慢看，风也温柔。',
          images: ['assets/demo-sunset.jpg', 'assets/demo-sunset.jpg'], favorite: false
        },
        {
          id: 'demo_2', date: d2, time: '12:50', createdAt: iso(d2, '12:50'), updatedAt: iso(d2, '12:50'),
          mood: 'happy', weather: 'cloudy', category: '日常', tags: ['冷饮', '音乐'], location: '窗边',
          content: '买到喜欢的冷饮，耳机里循环喜欢的歌。\n生活的幸福感，从来都是这些不起眼的小事拼凑起来的。\n把所有温柔小事都记在这里，慢慢收藏。',
          images: ['assets/demo-drink.jpg'], favorite: true
        },
        {
          id: 'demo_3', date: d3, time: '20:18', createdAt: iso(d3, '20:18'), updatedAt: iso(d3, '20:18'),
          mood: 'calm', weather: 'rainy', category: '生活', tags: ['雨天', '独处'], location: '家里',
          content: '窗外下起细细的雨，泡了一杯热茶，翻几页旧书。\n不赶时间，也不急着成为谁，只是安静地听雨声落在玻璃上，心里慢慢松了下来。',
          images: ['assets/demo-rain.jpg'], favorite: false
        },
        {
          id: 'demo_4', date: d4, time: '09:32', createdAt: iso(d4, '09:32'), updatedAt: iso(d4, '09:32'),
          mood: 'happy', weather: 'sunny', category: '日常', tags: ['清晨'], location: '',
          content: '清晨的阳光刚好落在桌角，给自己做了一份简单的早餐。\n把小计划写进本子里，愿今天也轻轻松松、顺顺利利。',
          images: [], favorite: false
        }
      ],
      capsules: [
        { id: 'cap_1', title: '写给明年今天的自己', content: '希望你依然愿意为小小的日落停留，依然保留写日记的习惯。不管现在走到哪里，都别忘了好好照顾自己。',
          createdAt: iso(shiftDays(t, -12), '21:10'), unlockAt: shiftDays(t, 180), status: 'sealed', remind: true, images: [] },
        { id: 'cap_2', title: '高三那年夏天', content: '等考完试，想把这些天的心情、试卷和晚自习的风都封存起来，很多年以后再打开看看。',
          createdAt: iso(shiftDays(t, -5), '23:02'), unlockAt: shiftDays(t, 365), status: 'sealed', remind: true, images: [] }
      ],
      wishes: [
        { id: 'wish_1', title: '旅行清单', emoji: '🧳', createdAt: iso(shiftDays(t, -20), '10:00'),
          subItems: [
            { id: 's1', text: '去三个没去过的地方', done: false },
            { id: 's2', text: '去大理发呆', done: false },
            { id: 's3', text: '看一次海边日出', done: false }
          ] },
        { id: 'wish_2', title: '🎯 生活目标', emoji: '🎯', createdAt: iso(shiftDays(t, -18), '10:00'),
          subItems: [
            { id: 's4', text: '5 公里跑进 30 分', done: true },
            { id: 's5', text: '学做 10 道菜', done: true },
            { id: 's6', text: '读完 20 本书', done: false }
          ] },
        { id: 'wish_3', title: '技能学习清单', emoji: '🌱', createdAt: iso(shiftDays(t, -10), '10:00'),
          subItems: [
            { id: 's7', text: '学会一项新技能', done: false },
            { id: 's8', text: '学会摄影', done: false }
          ] },
        { id: 'wish_4', title: '经典电影片单', emoji: '🎬', createdAt: iso(shiftDays(t, -8), '10:00'),
          subItems: [
            { id: 's9', text: '这个杀手不太冷', done: true },
            { id: 's10', text: '海街日记', done: false }
          ] }
      ],
      leaves: [
        { id: 'leaf_1', text: '高三要开学了，好烦', author: '匿名', mine: false, createdAt: new Date(Date.now() - 8 * 3600000).toISOString(),
          responses: ['默默路过'], expiresAt: Date.now() + 7 * 86400000 },
        { id: 'leaf_2', text: '今天一个人看了场电影，散场的时候天刚好黑下来，忽然觉得也挺自在的。', author: '匿名', mine: false,
          createdAt: new Date(Date.now() - 26 * 3600000).toISOString(), responses: ['抱抱你 🌿', '今天也辛苦了'], expiresAt: Date.now() + 6 * 86400000 },
        { id: 'leaf_3', text: '希望明年这个时候，我已经能坦然地和自己相处了。', author: '我', mine: true,
          createdAt: new Date(Date.now() - 3 * 3600000).toISOString(), responses: ['会好起来的'], expiresAt: Date.now() + 7 * 86400000 }
      ],
      categories: CATEGORIES.map(c => ({ ...c })),
      settings: {
        theme: 'shuyi', font: 'hand', fontSize: 1, customColors: { bg: '#FBF9F5', primary: '#7A9A72', ink: '#2B3A29' },
        appLockPin: '', autoBackup: true, onboarded: false, cardMode: 'timeline',
        webdav: { url: '', user: '', pass: '', file: 'shuyi-journal.json', auto: false, lastSync: '' }
      }
    };
  }

  BX.const = {
    MOODS, WEATHERS, THEMES, CUSTOM_PRESETS, FONTS, SHARE_TEMPLATES, WISH_TEMPLATES, CATEGORIES,
    TREE_QUOTES, TREE_RESPONSES, BRAND, SLOGAN,
    WEEKDAYS, WEEKDAYS_LONG, MONTH_CN
  };
  BX.util = {
    pad, toDateKey, parseDateKey, nowKey, nowTime, shiftDays, formatDateCN, formatMonthCN,
    greeting, uid, countChars, moodById, weatherById, themeById, fontById, escapeHtml, relTime
  };
  BX.buildSeed = buildSeed;
})(window);
