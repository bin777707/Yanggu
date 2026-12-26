/* 日历视图 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const C = BX.viewState.calendar = {};
  const { pad, nowKey, toDateKey, moodById } = BX.util;

  function render(container) {
    const now = new Date();
    if (C.y == null) { C.y = now.getFullYear(); C.m = now.getMonth(); C.selected = nowKey(); }
    const diaries = BX.store.allDiaries();
    const byDate = {};
    diaries.forEach(d => {
      if (!byDate[d.date]) byDate[d.date] = [];
      byDate[d.date].push(d);
    });

    let html = BX.topbar({ title: '日历视图', plain: true, sprout: false, actions: [{ act: 'palette', label: '主题', icon: BX.icon('palette'), green: true }] });
    const first = new Date(C.y, C.m, 1);
    const startWeek = first.getDay();
    const daysInMonth = new Date(C.y, C.m + 1, 0).getDate();
    const daysInPrev = new Date(C.y, C.m, 0).getDate();
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const dayIdx = i - startWeek + 1;
      if (dayIdx < 1) cells.push({ date: toDateKey(new Date(C.y, C.m - 1, daysInPrev + dayIdx)), outside: true, day: daysInPrev + dayIdx });
      else if (dayIdx > daysInMonth) cells.push({ date: toDateKey(new Date(C.y, C.m + 1, dayIdx - daysInMonth)), outside: true, day: dayIdx - daysInMonth });
      else cells.push({ date: `${C.y}-${pad(C.m + 1)}-${pad(dayIdx)}`, outside: false, day: dayIdx });
    }

    html += `<div class="card cal-card">
      <div class="cal-head">
        <button class="icon-btn" data-act="prev" aria-label="上个月">${BX.icon('prev')}</button>
        <div class="cal-month">${C.y}年${C.m + 1}月</div>
        <button class="cal-toggle" data-act="mode">${C.mode === 'list' ? 'List' : 'Month'}</button>
        <button class="icon-btn" data-act="next" aria-label="下个月">${BX.icon('next')}</button>
      </div>
      <div class="cal-weekdays">${BX.const.WEEKDAYS.map(w => `<span>${w.replace('周', '周')}</span>`).join('')}</div>
      <div class="cal-days">${cells.map(c => {
        const list = byDate[c.date] || [];
        const photo = list.find(d => d.images && d.images.length);
        const mood = list.length ? moodById(list[0].mood) : null;
        const cls = ['cal-day', c.outside ? 'outside' : '', c.date === nowKey() ? 'today' : '', c.date === C.selected ? 'selected' : '', photo ? 'has-photo' : ''].filter(Boolean).join(' ');
        return `<button class="${cls}" data-date="${c.date}" data-outside="${c.outside}">
          ${photo ? `<span class="day-photo"><img src="${escAttr(photo.images[0])}" alt="" /></span>` : ''}
          <span>${c.day}</span>
          ${mood && !photo ? `<span class="day-mood">${mood.emoji}</span>` : ''}
        </button>`;
      }).join('')}</div>
    </div>`;

    const sel = byDate[C.selected] || [];
    html += `<div class="section-title"><span class="lead">📅</span> 选中日期的日记</div>`;
    if (!sel.length) {
      html += BX.empty('🍃', '这一天还很安静', '写下一篇日记，为这一天留下痕迹', `<button class="btn ghost" data-act="writeOnDate">写这一天的日记</button>`);
    } else {
      html += `<div class="cal-day-list">${sel.map(d => {
        const dt = new Date(d.date + 'T00:00:00');
        return `<div class="card cal-diary-row" data-diary="${escAttr(d.id)}">
          <div class="cal-diary-day">${dt.getDate()}<small>${BX.const.MONTH_CN[dt.getMonth()]}</small></div>
          <div class="cal-diary-main">
            <div style="display:flex;align-items:center;gap:5px;margin-bottom:3px">${BX.moodChip(d.mood)}${BX.weatherChip(d.weather)}<span class="text-xs muted">${escAttr(d.time || '')}</span></div>
            <div class="t">${escAttr(d.content.split('\n')[0].slice(0, 22))}${d.content.length > 22 ? '…' : ''}</div>
            <div class="p">${escAttr(d.content)}</div>
          </div>
          ${d.images && d.images.length ? `<div class="cal-diary-thumb">${d.images.slice(0, 2).map(s => `<img src="${escAttr(s)}" alt="" />`).join('')}</div>` : ''}
        </div>`;
      }).join('')}</div>`;
    }
    container.innerHTML = html;
  }

  function escAttr(s) { return BX.util.escapeHtml(s); }

  function onAction(act, el, params) {
    if (act === 'prev') { C.m--; if (C.m < 0) { C.m = 11; C.y--; } BX.app.render(); }
    else if (act === 'next') { C.m++; if (C.m > 11) { C.m = 0; C.y++; } BX.app.render(); }
    else if (act === 'mode') { C.mode = C.mode === 'list' ? 'month' : 'list'; BX.toast(C.mode === 'list' ? '已切换到列表模式' : '已切换到月份模式'); BX.app.render(); }
    else if (act === 'palette') BX.views.settings.themeSheet();
    else if (act === 'writeOnDate') BX.app.go('editor', { date: C.selected });
  }

  function onSelect(el) {
    if (el.dataset.date) { C.selected = el.dataset.date; BX.app.render(); }
  }
  BX.views.calendar = { render, onAction, onSelect };
})(window);
