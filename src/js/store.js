/* 本地优先数据仓库：localStorage 持久化、CRUD、统计、导入导出 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  const KEY = 'shuyi_journal_v1';
  const BACKUP_KEY = 'shuyi_journal_backup_v1';
  const { uid, toDateKey, shiftDays, countChars, moodById, nowKey } = BX.util;

  let state = null;
  let lastAutoBackup = 0;
  const listeners = [];

  function sanitizeSettings(raw) {
    const src = raw || {};
    const base = BX.buildSeed().settings;
    const s = {};
    ['theme', 'font', 'fontSize', 'customColors', 'appLockPin', 'autoBackup', 'onboarded', 'cardMode'].forEach(k => {
      s[k] = src[k] === undefined ? base[k] : src[k];
    });
    s.webdav = Object.assign({}, base.webdav, src.webdav || {});
    return s;
  }
  function load() {
    if (state) return state;
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state = Object.assign(BX.buildSeed(), parsed);
        state.settings = sanitizeSettings(parsed.settings);
      } else {
        state = BX.buildSeed();
        save();
      }
    } catch (e) {
      console.warn('恢复本地数据失败，使用示例数据', e);
      state = BX.buildSeed();
    }
    return state;
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      autoBackup();
      if (BX.sync && BX.sync.scheduleAuto) BX.sync.scheduleAuto();
    } catch (e) { BX.toast && BX.toast('本地存储空间不足，请压缩图片或导出备份'); }
  }
  function snapshot() {
    return JSON.parse(JSON.stringify({
      diaries: state.diaries, capsules: state.capsules, wishes: state.wishes,
      leaves: state.leaves, categories: state.categories, settings: state.settings,
      backupAt: new Date().toISOString()
    }));
  }
  function writeBackup() {
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(snapshot())); return true; }
    catch (e) { return false; }
  }
  function backup() { load(); return writeBackup(); }
  function autoBackup() {
    if (state && state.settings && state.settings.autoBackup === false) return;
    const now = Date.now();
    if (now - lastAutoBackup < 45000) return;
    if (writeBackup()) lastAutoBackup = now;
  }
  function backupInfo() {
    try {
      const b = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
      return b ? { backupAt: b.backupAt, count: (b.diaries || []).length } : null;
    } catch (e) { return null; }
  }
  function restoreBackup() {
    const b = JSON.parse(localStorage.getItem(BACKUP_KEY) || 'null');
    if (!b || !Array.isArray(b.diaries)) throw new Error('没有可用备份');
    ['diaries', 'capsules', 'wishes', 'leaves', 'categories'].forEach(k => {
      if (Array.isArray(b[k])) state[k] = b[k];
    });
    if (b.settings) state.settings = sanitizeSettings(b.settings);
    save(); emit();
    return b.diaries.length;
  }
  function clearBackup() { try { localStorage.removeItem(BACKUP_KEY); } catch (e) {} }
  function emit() { listeners.forEach(fn => { try { fn(state); } catch (e) { console.error(e); } }); }
  function subscribe(fn) { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); }
  function get() { return load(); }

  /* ---------- Diary CRUD ---------- */
  function sortDiaries(list) {
    return [...list].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  }
  function allDiaries() { return sortDiaries(get().diaries); }
  function getDiary(id) { return get().diaries.find(d => d.id === id); }
  function saveDiary(data) {
    const s = get();
    const now = new Date().toISOString();
    if (data.id) {
      const idx = s.diaries.findIndex(d => d.id === data.id);
      if (idx >= 0) s.diaries[idx] = Object.assign({}, s.diaries[idx], data, { updatedAt: now });
      else s.diaries.push(Object.assign({ id: uid('d'), createdAt: now }, data));
    } else {
      s.diaries.push(Object.assign({ id: uid('d'), createdAt: now, updatedAt: now, favorite: false }, data));
    }
    save(); emit();
    return data.id || s.diaries[s.diaries.length - 1].id;
  }
  function deleteDiary(id) {
    const s = get();
    s.diaries = s.diaries.filter(d => d.id !== id);
    save(); emit();
  }
  function queryDiaries(opts) {
    const o = opts || {};
    let list = allDiaries();
    if (o.keyword) {
      const k = o.keyword.toLowerCase();
      list = list.filter(d => (d.content || '').toLowerCase().includes(k)
        || (d.tags || []).some(t => t.toLowerCase().includes(k))
        || (d.category || '').toLowerCase().includes(k) || (d.location || '').toLowerCase().includes(k));
    }
    if (o.mood && o.mood !== 'all') list = list.filter(d => d.mood === o.mood);
    if (o.weather && o.weather !== 'all') list = list.filter(d => d.weather === o.weather);
    if (o.category && o.category !== 'all') list = list.filter(d => d.category === o.category);
    if (o.date) list = list.filter(d => d.date === o.date);
    if (o.month) list = list.filter(d => d.date.slice(0, 7) === o.month);
    if (o.favorite) list = list.filter(d => d.favorite);
    return list;
  }

  /* ---------- Capsules ---------- */
  function allCapsules() { return [...get().capsules].sort((a, b) => (a.unlockAt || '').localeCompare(b.unlockAt || '')); }
  function capsuleStatus(c) {
    if (c.status === 'opened') return 'opened';
    return (c.unlockAt && c.unlockAt <= nowKey()) ? 'ready' : 'sealed';
  }
  function saveCapsule(data) {
    const s = get(); const now = new Date().toISOString();
    if (data.id) {
      const i = s.capsules.findIndex(c => c.id === data.id);
      if (i >= 0) s.capsules[i] = Object.assign({}, s.capsules[i], data);
    } else s.capsules.push(Object.assign({ id: uid('cap'), createdAt: now, status: 'sealed', images: [] }, data));
    save(); emit();
  }
  function deleteCapsule(id) { const s = get(); s.capsules = s.capsules.filter(c => c.id !== id); save(); emit(); }

  /* ---------- Wishes ---------- */
  function allWishes() { return get().wishes; }
  function saveWish(data) {
    const s = get();
    if (data.id) {
      const i = s.wishes.findIndex(w => w.id === data.id);
      if (i >= 0) s.wishes[i] = Object.assign({}, s.wishes[i], data);
    } else s.wishes.push(Object.assign({ id: uid('wish'), createdAt: new Date().toISOString() }, data));
    save(); emit();
  }
  function deleteWish(id) { const s = get(); s.wishes = s.wishes.filter(w => w.id !== id); save(); emit(); }
  function wishStats() {
    const wishes = allWishes();
    let total = 0, done = 0, fullDone = 0;
    wishes.forEach(w => {
      const items = w.subItems || [];
      total += items.length;
      done += items.filter(i => i.done).length;
      if (items.length && items.every(i => i.done)) fullDone++;
    });
    return { total, done, fullDone, count: wishes.length, pct: total ? Math.round(done / total * 100) : 0 };
  }

  /* ---------- Tree leaves ---------- */
  function allLeaves() {
    const list = get().leaves.filter(l => !l.expiresAt || l.expiresAt > Date.now());
    return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  function saveLeaf(data) {
    const s = get();
    s.leaves.push(Object.assign({
      id: uid('leaf'), author: '我', mine: true, createdAt: new Date().toISOString(),
      responses: [], expiresAt: Date.now() + 7 * 86400000
    }, data));
    save(); emit();
  }
  function respondLeaf(id, text) {
    const l = get().leaves.find(x => x.id === id);
    if (l) { l.responses = l.responses || []; l.responses.push(text); save(); emit(); }
  }
  function deleteLeaf(id) { const s = get(); s.leaves = s.leaves.filter(l => l.id !== id); save(); emit(); }

  /* ---------- Categories ---------- */
  function allCategories() { return get().categories; }
  function addCategory(name, color) {
    const s = get();
    if (s.categories.some(c => c.name === name)) return false;
    s.categories.push({ id: uid('cat'), name, color: color || '#7A9A71' });
    save(); emit(); return true;
  }
  function removeCategory(id) { const s = get(); s.categories = s.categories.filter(c => c.id !== id); save(); emit(); }

  /* ---------- Settings ---------- */
  function settings() { return get().settings; }
  function updateSettings(patch) { Object.assign(get().settings, patch); save(); emit(); }

  /* ---------- Statistics ---------- */
  function streakDays() {
    const days = new Set(allDiaries().map(d => d.date));
    let cursor = nowKey();
    if (!days.has(cursor)) cursor = shiftDays(cursor, -1);
    let n = 0;
    while (days.has(cursor)) { n++; cursor = shiftDays(cursor, -1); }
    return n;
  }
  function monthStats(year, month) {
    const prefix = `${year}-${BX.util.pad(month + 1)}`;
    const list = allDiaries().filter(d => d.date.startsWith(prefix));
    const moods = BX.const.MOODS.map(m => ({ ...m, count: list.filter(d => d.mood === m.id).length }));
    const totalChars = list.reduce((a, d) => a + countChars(d.content), 0);
    const topMood = [...moods].sort((a, b) => b.count - a.count)[0];
    const tagMap = {};
    list.forEach(d => (d.tags || []).forEach(t => { tagMap[t] = (tagMap[t] || 0) + 1; }));
    const tags = Object.entries(tagMap).sort((a, b) => b[1] - a[1]);
    const byDay = {};
    list.forEach(d => { byDay[d.date] = (byDay[d.date] || 0) + 1; });
    return { list, moods, totalChars, topMood, tags, byDay, count: list.length };
  }
  function dueCapsules() { return allCapsules().filter(c => capsuleStatus(c) === 'ready'); }

  /* ---------- Image compression (for local storage) ---------- */
  function compressImage(file, maxDim, quality) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const img = new Image();
        img.onerror = reject;
        img.onload = () => {
          const max = maxDim || 1100;
          let w = img.width, h = img.height;
          const scale = Math.min(1, max / Math.max(w, h));
          w = Math.round(w * scale); h = Math.round(h * scale);
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(cv.toDataURL('image/jpeg', quality || 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------- Export / Import ---------- */
  function exportJSON() { return JSON.stringify(get(), null, 2); }
  function exportTXT() {
    return allDiaries().map(d => {
      const m = moodById(d.mood).label, w = BX.util.weatherById(d.weather).label;
      return `【${BX.util.formatDateCN(d.date, true)} ${d.time}】 [${m} · ${w}]${d.location ? ' @' + d.location : ''}\n${d.content}\n${(d.tags || []).map(t => '#' + t).join(' ')}\n`;
    }).join('\n────────────────────\n\n');
  }
  function importJSON(text) {
    const obj = JSON.parse(text);
    if (!obj || !Array.isArray(obj.diaries)) throw new Error('文件格式不正确');
    const s = get();
    const ids = new Set(s.diaries.map(d => d.id));
    obj.diaries.forEach(d => { if (!ids.has(d.id)) s.diaries.push(d); });
    ['capsules', 'wishes', 'leaves', 'categories'].forEach(k => {
      if (Array.isArray(obj[k])) {
        const ex = new Set(s[k].map(x => x.id));
        obj[k].forEach(x => { if (!ex.has(x.id)) s[k].push(x); });
      }
    });
    save(); emit();
    return obj.diaries.filter(d => !ids.has(d.id)).length;
  }
  /* 合并远端快照：按 id 去重，同 id 取 updatedAt / createdAt 较新的一方；本地外观设置不被覆盖 */
  function applyRemote(remote) {
    if (!remote || !Array.isArray(remote.diaries)) throw new Error('远端数据格式不正确');
    const s = get();
    const stat = {};
    const stamp = x => Date.parse(x.updatedAt || x.createdAt || '') || 0;
    ['diaries', 'capsules', 'wishes', 'leaves', 'categories'].forEach(k => {
      const remoteList = Array.isArray(remote[k]) ? remote[k] : [];
      if (!Array.isArray(s[k])) s[k] = [];
      const map = new Map();
      s[k].forEach(x => { if (x && x.id) map.set(x.id, x); });
      let added = 0, updated = 0;
      remoteList.forEach(x => {
        if (!x || !x.id) return;
        const cur = map.get(x.id);
        if (!cur) { map.set(x.id, x); added++; }
        else if (stamp(x) > stamp(cur)) { map.set(x.id, x); updated++; }
      });
      s[k] = [...map.values()];
      stat[k] = { added, updated };
    });
    save(); emit();
    return { added: (stat.diaries || {}).added, updated: (stat.diaries || {}).updated, stat };
  }
  function resetDemo() { state = BX.buildSeed(); save(); emit(); }

  BX.store = {
    get, save, subscribe, backup, autoBackup, backupInfo, restoreBackup, clearBackup,
    allDiaries, getDiary, saveDiary, deleteDiary, queryDiaries,
    allCapsules, capsuleStatus, saveCapsule, deleteCapsule,
    allWishes, saveWish, deleteWish, wishStats,
    allLeaves, saveLeaf, respondLeaf, deleteLeaf,
    allCategories, addCategory, removeCategory,
    settings, updateSettings, streakDays, monthStats, dueCapsules,
    compressImage, exportJSON, exportTXT, importJSON, applyRemote, resetDemo
  };
})(window);
