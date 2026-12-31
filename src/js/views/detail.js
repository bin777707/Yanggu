/* 日记详情 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  const { escapeHtml: esc, formatDateCN, countChars, moodById, weatherById } = BX.util;

  function render(container, params) {
    const d = BX.store.getDiary(params.id);
    if (!d) { container.innerHTML = BX.topbar({ back: true }) + BX.empty('🍃', '这篇日记已飘走', '可能已被删除'); return; }
    const m = moodById(d.mood), w = weatherById(d.weather);
    let html = BX.topbar({
      back: true, title: BX.const.BRAND,
      actions: [
        { act: 'edit', label: '编辑', icon: BX.icon('pencil'), green: true },
        { act: 'more', label: '更多', icon: BX.icon('more') }
      ]
    });
    html += `<div class="card detail-info">
      <div class="detail-date">${esc(formatDateCN(d.date, true))}</div>
      <div class="detail-sub">
        <span class="meta-text">记于 ${esc(d.time || '')} · 约 ${countChars(d.content)} 字</span>
        <span class="mood-chip ${m.id}" style="padding:4px 11px;font-size:13px">${m.emoji} ${m.label}</span>
        <span class="weather-chip" style="padding:4px 11px;font-size:13px">${w.emoji} ${w.label}</span>
      </div>
      ${d.location ? `<div class="text-xs muted mt-8">${BX.icon('location', '')} ${esc(d.location)}</div>` : ''}
      ${d.category ? `<div class="mt-8"><span class="tag-chip">${esc(d.category)}</span></div>` : ''}
    </div>`;
    html += `<div class="detail-body">${esc(d.content)}</div>`;
    if (d.images && d.images.length) {
      if (d.images.length === 1) html += `<div class="detail-photo" data-photo="${esc(d.images[0])}"><img src="${esc(d.images[0])}" alt="日记图片" /></div>`;
      else html += `<div class="detail-photos-grid">${d.images.map(src => `<div data-photo="${esc(src)}"><img src="${esc(src)}" alt="日记图片" /></div>`).join('')}</div>`;
    }
    if (d.tags && d.tags.length) html += `<div class="detail-tags">${d.tags.map(t => `<span class="tag-chip">#${esc(t)}</span>`).join('')}</div>`;
    html += `<div style="padding:0 20px 24px;display:flex;gap:10px">
      <button class="btn ghost" style="flex:1" data-act="share">${BX.icon('share')} 分享卡片</button>
      <button class="btn ghost" style="flex:1" data-act="favorite">${d.favorite ? '♥ 已收藏' : '♡ 收藏'}</button>
    </div>`;
    container.innerHTML = html;
  }

  function onAction(act, el, params) {
    const d = BX.store.getDiary(params.id);
    if (!d) return;
    if (act === 'edit') BX.app.go('editor', { id: d.id });
    else if (act === 'share') BX.app.go('share', { id: d.id });
    else if (act === 'favorite') { BX.store.saveDiary({ ...d, favorite: !d.favorite }); BX.toast(d.favorite ? '已取消收藏' : '已加入收藏'); BX.app.render(); }
    else if (act === 'more') {
      BX.overlay(`
        <div class="list-row clickable" data-m="favorite"><span>${d.favorite ? '♥ 取消收藏' : '♡ 收藏日记'}</span></div>
        <div class="list-row clickable" data-m="share"><span>生成分享卡片</span></div>
        <div class="list-row clickable" data-m="copy"><span>复制正文</span></div>
        <div class="list-row clickable" data-m="delete" style="color:var(--danger)"><span>🍂 撕下这页</span></div>
      `).addEventListener('click', e => {
        const m = e.target.closest('[data-m]')?.dataset.m;
        if (!m) return;
        BX.closeOverlay();
        if (m === 'favorite') onAction('favorite', el, params);
        else if (m === 'share') BX.app.go('share', { id: d.id });
        else if (m === 'copy') {
          if (navigator.clipboard) navigator.clipboard.writeText(d.content).then(() => BX.toast('已复制到剪贴板'));
          else BX.toast('当前环境不支持剪贴板');
        } else if (m === 'delete') {
          BX.confirm('🍂 撕下这页？', '撕下这篇随笔后，往日的回忆将彻底消散哦。确认要撕下这一页吗？', () => {
            BX.store.deleteDiary(d.id); BX.toast('日记已撕下 🍂'); BX.app.back();
          }, { danger: true, okText: '撕下' });
        }
      });
    }
  }
  BX.views.detail = { render, onAction };
})(window);
