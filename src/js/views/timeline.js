/* 日记时间轴 & 日记卡片 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const V = BX.viewState.timeline = { mode: 'timeline', keyword: '', mood: 'all', weather: 'all', category: 'all', fav: false, searchOpen: false };
  const { escapeHtml: esc, formatDateCN, parseDateKey } = BX.util;

  function grouped(list) {
    const groups = [];
    list.forEach(d => {
      let g = groups.find(x => x.date === d.date);
      if (!g) { g = { date: d.date, items: [] }; groups.push(g); }
      g.items.push(d);
    });
    return groups;
  }

  function render(container) {
    const s = BX.store.settings();
    if (V.mode === 'auto') V.mode = s.cardMode || 'timeline';
    const list = BX.store.queryDiaries({
      keyword: V.keyword, mood: V.mood, weather: V.weather, category: V.category, favorite: V.fav
    });
    const hasFilter = V.mood !== 'all' || V.weather !== 'all' || V.category !== 'all' || V.fav;

    let html = BX.topbar({
      title: BX.const.BRAND,
      actions: [
        { act: 'search', label: '搜索', icon: BX.icon('search') },
        { act: 'palette', label: '主题', icon: BX.icon('palette'), green: true }
      ]
    });
    html += `<div class="segment">
      <button data-act="mode" data-mode="timeline" class="${V.mode === 'timeline' ? 'active' : ''}">时光足迹</button>
      <button data-act="mode" data-mode="cards" class="${V.mode === 'cards' ? 'active' : ''}">日记卡片</button>
    </div>`;

    if (V.searchOpen || V.keyword || hasFilter) {
      html += `<div class="search-bar">
        <div class="search-input-wrap">${BX.icon('search')}<input id="diarySearch" placeholder="搜索随笔、标签..." value="${esc(V.keyword)}" /></div>
        <button class="filter-btn" data-act="filter" aria-label="筛选">${BX.icon('filter')}</button>
      </div>
      <div class="chips-bar">
        <button class="choice ${V.mood === 'all' ? 'active' : ''}" data-act="quickMood" data-val="all">全部心情</button>
        ${BX.const.MOODS.map(m => `<button class="choice ${V.mood === m.id ? 'active' : ''}" data-act="quickMood" data-val="${m.id}">${m.emoji} ${m.label}</button>`).join('')}
      </div>`;
    }

    if (!list.length) {
      html += BX.empty('🌿', V.keyword || hasFilter ? '没有符合条件的日记' : '开始写日记吧',
        V.keyword || hasFilter ? '换个关键词或清除筛选试试' : '半夏日记，提笔留念。\n点击下方毛笔开启今天的心情日记吧',
        (V.keyword || hasFilter)
          ? '<button class="btn ghost" data-act="clearFilter">显示全部</button>'
          : '<button class="btn hand" data-nav="new">开始写日记</button>');
      container.innerHTML = html;
      return;
    }

    if (V.mode === 'cards') {
      html += `<div class="card-gallery">${list.map((d, i) => {
        const tpl = BX.const.SHARE_TEMPLATES[i % BX.const.SHARE_TEMPLATES.length];
        const m = BX.util.moodById(d.mood), w = BX.util.weatherById(d.weather);
        return `<div class="share-card-preview ${tpl.cls}" data-diary="${esc(d.id)}">
          <div><div class="sc-date">${esc(formatDateCN(d.date, true))}</div>
          <div style="font-size:13px;margin:6px 0 0">${m.emoji} ${m.label} · ${w.emoji} ${w.label}</div></div>
          <div class="sc-body" style="${tpl.id === 'letter' ? 'font-family:var(--hand);font-size:19px' : ''}">${esc(d.content)}</div>
          ${d.images && d.images.length && tpl.id !== 'minimal' ? `<img class="sc-img" src="${esc(d.images[0])}" alt="" />` : ''}
          <div class="sc-footer"><span>${(d.tags || []).map(t => '#' + esc(t)).join(' ') || '#半夏日记'}</span><span>${BX.const.SLOGAN}</span></div>
        </div>`;
      }).join('')}</div>`;
    } else {
      html += '<div class="timeline">';
      grouped(list).forEach(g => {
        const dt = parseDateKey(g.date);
        html += `<div class="timeline-group">
          <div class="timeline-rail">
            <div class="timeline-dot"></div>
            <div class="timeline-day">${dt.getDate()}</div>
            <div class="timeline-month">${BX.const.MONTH_CN[dt.getMonth()]}</div>
            <div class="timeline-time">${esc(g.items[0].time || '')}</div>
          </div>
          <div class="timeline-content">${g.items.map(d => BX.diaryCard(d)).join('')}</div>
        </div>`;
      });
      html += '</div>';
    }
    container.innerHTML = html;

    const input = document.getElementById('diarySearch');
    if (input) {
      let timer;
      input.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(() => { V.keyword = input.value.trim(); BX.app.render(); document.getElementById('diarySearch')?.focus(); }, 180);
      });
    }
  }

  function filterSheet() {
    BX.overlay(`
      <h3>筛选日记</h3>
      <div class="field-group"><label>心情</label><div class="choice-row" id="fMood">
        ${[{ id: 'all', label: '全部' }, ...BX.const.MOODS.map(m => ({ id: m.id, label: m.emoji + ' ' + m.label }))]
          .map(x => `<button class="choice ${V.mood === x.id ? 'active' : ''}" data-k="mood" data-v="${x.id}">${x.label}</button>`).join('')}
      </div></div>
      <div class="field-group"><label>天气</label><div class="choice-row" id="fWeather">
        ${[{ id: 'all', label: '全部' }, ...BX.const.WEATHERS.map(w => ({ id: w.id, label: w.emoji + ' ' + w.label }))]
          .map(x => `<button class="choice ${V.weather === x.id ? 'active' : ''}" data-k="weather" data-v="${x.id}">${x.label}</button>`).join('')}
      </div></div>
      <div class="field-group"><label>分类</label><div class="choice-row" id="fCat">
        <button class="choice ${V.category === 'all' ? 'active' : ''}" data-k="category" data-v="all">全部</button>
        ${BX.store.allCategories().map(c => `<button class="choice ${V.category === c.name ? 'active' : ''}" data-k="category" data-v="${esc(c.name)}">${esc(c.name)}</button>`).join('')}
      </div></div>
      <div class="field-group"><label>收藏</label><button class="choice ${V.fav ? 'active' : ''}" data-k="fav" data-v="1">♡ 仅看收藏</button></div>
      <div class="dialog-actions"><button class="btn ghost" data-act="clearFilter">重置</button><button class="btn" data-act="done">完成</button></div>
    `).addEventListener('click', e => {
      const c = e.target.closest('[data-k]');
      if (c) {
        const k = c.dataset.k, v = c.dataset.v;
        if (k === 'fav') V.fav = !V.fav;
        else V[k] = v;
        BX.closeOverlay(); filterSheet(); return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'clearFilter') { V.mood = V.weather = V.category = 'all'; V.fav = false; V.keyword = ''; BX.closeOverlay(); BX.app.render(); }
      if (act === 'done') { BX.closeOverlay(); BX.app.render(); }
    });
  }

  function onAction(act, el) {
    if (act === 'mode') { V.mode = el.dataset.mode; BX.app.render(); }
    else if (act === 'search') { V.searchOpen = !V.searchOpen; BX.app.render(); if (V.searchOpen) document.getElementById('diarySearch')?.focus(); }
    else if (act === 'filter') filterSheet();
    else if (act === 'quickMood') { V.mood = el.dataset.val; BX.app.render(); }
    else if (act === 'clearFilter') { V.mood = V.weather = V.category = 'all'; V.fav = false; V.keyword = ''; BX.app.render(); }
    else if (act === 'palette') BX.views.settings.themeSheet();
  }

  BX.views.timeline = { render, onAction };
})(window);
