/* 书包（聚合页） */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  const { escapeHtml: esc, greeting, formatDateCN, nowKey, moodById } = BX.util;

  function render(container) {
    const now = new Date();
    const st = BX.store.monthStats(now.getFullYear(), now.getMonth());
    const streak = BX.store.streakDays();
    const caps = BX.store.allCapsules();
    const sealed = caps.filter(c => BX.store.capsuleStatus(c) === 'sealed').length;
    const ready = caps.filter(c => BX.store.capsuleStatus(c) === 'ready').length;
    const opened = caps.filter(c => c.status === 'opened').length;
    const ws = BX.store.wishStats();
    const leaves = BX.store.allLeaves();
    const topLeaf = leaves[0];
    const topMood = st.count ? st.topMood : null;
    const suggest = topMood ? topMood.suggestions[0] : '开始写日记，这里将展示你的写作统计';

    let html = BX.topbar({ title: '书包', plain: true, sprout: false, actions: [{ act: 'palette', label: '主题', icon: BX.icon('palette'), green: true }] });
    html += `<div class="backpack-greet">
      <h1>${greeting()}</h1>
      <p>${esc(formatDateCN(nowKey(), false))} · <b>持续 ${streak} 天</b></p>
    </div>`;
    html += `<div class="backpack-list">
      <div class="card dashboard-card" data-go="stats">
        <div class="dash-head">
          <div class="dash-icon orange">${BX.icon('chart')}</div>
          <div class="dash-title">情绪温度计</div>
          <span class="dash-chevron">${BX.icon('next')}</span>
        </div>
        <div class="dash-chips">
          <span class="dash-chip">☰ 本月 <b>${st.count}</b> 篇</span>
          <span class="dash-chip">Tt 本月 <b>${st.totalChars}</b> 字</span>
          <span class="dash-chip">📖 共 <b>${st.count}</b> 篇</span>
          <span class="dash-chip">📄 共 <b>${st.totalChars}</b> 字</span>
          <span class="dash-chip">🔥 连写 <b>${streak}</b> 天</span>
          <span class="dash-chip">${topMood ? topMood.emoji : '😊'} 高频: <b>${topMood ? topMood.label : '—'}</b></span>
        </div>
        <div class="dash-quote">${esc(suggest)}</div>
      </div>

      <div class="backpack-grid">
        <div class="mini-card" data-go="capsule">
          <h3>时光胶囊 ${BX.icon('next', '')}</h3>
          <div class="mini-row"><span>🔒 封存中</span><span class="num">${sealed}</span></div>
          <div class="mini-row"><span>✉️ 待开启</span><span class="num">${ready}</span></div>
          <div class="mini-row"><span>📖 已开启</span><span class="num">${opened}</span></div>
        </div>
        <div class="mini-card" data-go="wish">
          <h3>心愿清单 ${BX.icon('next', '')}</h3>
          <div class="progress-bar"><div style="width:${ws.pct}%"></div></div>
          <div class="progress-line"><span>已完成 ${ws.fullDone}/${ws.count}</span><b>${ws.pct}%</b></div>
          <div class="progress-note">${ws.count ? '一点点靠近心愿 ✨' : '还没有心愿，点进来新建吧'}</div>
        </div>
      </div>

      <div class="card" style="margin-top:14px;cursor:pointer" data-go="tree">
        <div class="dash-head">
          <div class="dash-icon blue">${BX.icon('tree')}</div>
          <div class="dash-title">树洞小屋</div>
          <span class="dash-chevron">${BX.icon('next')}</span>
        </div>
        ${topLeaf ? `<div class="tree-preview">${esc(topLeaf.text.slice(0, 40))}${topLeaf.text.length > 40 ? '…' : ''}</div>
          <div class="tree-meta">${esc(BX.util.relTime(topLeaf.createdAt))} · ${(topLeaf.responses || []).length} 个回应</div>`
          : `<div class="tree-meta">这里没有人认识你，想说什么都可以</div>`}
      </div>

      <div class="card" style="margin-top:14px">
        <div class="row-between" style="margin-bottom:6px"><div style="font-weight:600;font-size:15px">更多小工具</div></div>
        <div class="list-row clickable" data-go="categories"><span class="row-title">🏷 分类管理</span><span class="row-val">${BX.store.allCategories().length} 个分类 ${BX.icon('next', '')}</span></div>
        <div class="list-row clickable" data-go="backup"><span class="row-title">💾 备份与恢复</span><span class="row-val">${BX.icon('next', '')}</span></div>
        <div class="list-row clickable" data-go="sync"><span class="row-title">🔄 同步与转移</span><span class="row-val">WebDAV · 局域网 ${BX.icon('next', '')}</span></div>
        <div class="list-row clickable" data-act="export"><span class="row-title">📤 导出日记</span><span class="row-val">TXT / PDF / JSON ${BX.icon('next', '')}</span></div>
        <div class="list-row clickable" data-go="settings"><span class="row-title">⚙ 设定与外观</span><span class="row-val">${BX.icon('next', '')}</span></div>
      </div>
    </div>`;
    container.innerHTML = html;
  }

  function onAction(act) {
    if (act === 'palette') BX.views.settings.themeSheet();
    if (act === 'export') BX.views.settings.exportSheet();
  }
  function onSelect(el) {
    if (el.dataset.go) {
      const g = el.dataset.go;
      if (g === 'categories') BX.app.go('settings', { section: 'categories' });
      else if (g === 'backup') BX.views.settings.backupSheet();
      else if (g === 'sync') BX.views.settings.syncHubSheet();
      else BX.app.go(g);
    }
  }
  BX.views.backpack = { render, onAction, onSelect };
})(window);
