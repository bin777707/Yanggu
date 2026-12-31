/* 通用 UI 组件：导航、弹窗、toast、日记卡片、图片预览 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  const { escapeHtml: esc, moodById, weatherById, formatDateCN } = BX.util;

  function toast(msg, ms) {
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .2s'; setTimeout(() => el.remove(), 220); }, ms || 2100);
  }
  BX.toast = toast;

  function closeOverlay() {
    const root = document.getElementById('overlayRoot');
    if (root) root.innerHTML = '';
  }
  BX.closeOverlay = closeOverlay;

  function overlay(content, opts) {
    const o = opts || {};
    const root = document.getElementById('overlayRoot');
    closeOverlay();
    const mask = document.createElement('div');
    mask.className = 'overlay-mask' + (o.center ? ' center' : '');
    mask.innerHTML = o.raw ? content : `<div class="${o.center ? 'dialog' : 'sheet'}">${o.handle !== false && !o.center ? '<div class="sheet-handle"></div>' : ''}${content}</div>`;
    mask.addEventListener('click', e => { if (e.target === mask && o.dismissible !== false) closeOverlay(); });
    root.appendChild(mask);
    return mask;
  }
  BX.overlay = overlay;

  function confirm(title, message, onOk, opts) {
    const o = opts || {};
    overlay(`
      <h3>${esc(title)}</h3>
      <p>${esc(message || '').replace(/\n/g, '<br>')}</p>
      <div class="dialog-actions">
        <button class="btn ghost" data-act="cancel">${esc(o.cancelText || '取消')}</button>
        <button class="btn ${o.danger ? 'danger' : ''}" data-act="ok">${esc(o.okText || '确定')}</button>
      </div>
    `, { center: true }).addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') closeOverlay();
      if (act === 'ok') { closeOverlay(); onOk && onOk(); }
    });
  }
  BX.confirm = confirm;

  function prompt(title, label, value, onOk, opts) {
    const o = opts || {};
    overlay(`
      <h3>${esc(title)}</h3>
      <div class="field-group"><label>${esc(label)}</label><input class="input" id="bxPromptInput" value="${esc(value || '')}" placeholder="${esc(o.placeholder || '')}" /></div>
      <div class="dialog-actions">
        <button class="btn ghost" data-act="cancel">取消</button>
        <button class="btn" data-act="ok">确定</button>
      </div>
    `, { center: true }).addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'cancel') closeOverlay();
      if (act === 'ok') {
        const v = document.getElementById('bxPromptInput').value.trim();
        if (!v) { toast(o.emptyMsg || '内容不能为空'); return; }
        closeOverlay(); onOk(v);
      }
    });
    setTimeout(() => document.getElementById('bxPromptInput')?.focus(), 60);
  }
  BX.prompt = prompt;

  function lightbox(src) {
    overlay(`<div class="lightbox"><button class="close" aria-label="关闭">×</button><img src="${esc(src)}" alt="图片预览" /></div>`, { raw: true, dismissible: true });
    document.querySelector('.lightbox').addEventListener('click', e => {
      if (e.target.classList.contains('close') || e.target.classList.contains('lightbox')) closeOverlay();
    });
  }
  BX.lightbox = lightbox;

  function downloadFile(filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  BX.downloadFile = downloadFile;

  function topbar(opts) {
    const o = opts || {};
    const left = o.back
      ? `<div class="topbar-left"><button class="icon-btn" data-nav="back" aria-label="返回">${BX.icon('back')}</button></div>`
      : '';
    const right = (o.actions || []).map(a =>
      `<button class="icon-btn ${a.green ? 'green' : ''}" data-act="${esc(a.act)}" aria-label="${esc(a.label)}">${a.icon}</button>`
    ).join('');
    return `<header class="topbar ${o.center === false ? '' : 'center'}">
      ${left}
      <div class="topbar-title ${o.plain ? 'plain' : ''}">${o.sprout !== false ? BX.icon('sprout', 'brand-sprout') : ''}${esc(o.title || BX.const.BRAND)}</div>
      ${right ? `<div class="topbar-right">${right}</div>` : ''}
    </header>`;
  }
  BX.topbar = topbar;

  function renderBottomNav(active) {
    const nav = document.getElementById('bottomNav');
    if (!nav) return;
    const items = [
      { id: 'timeline', label: '日记', icon: 'book' },
      { id: 'calendar', label: '日历', icon: 'calendar' },
      { id: 'fab', label: '', icon: 'brush' },
      { id: 'backpack', label: '书包', icon: 'backpack' },
      { id: 'settings', label: '设定', icon: 'gear' }
    ];
    nav.innerHTML = items.map(it => it.id === 'fab'
      ? `<div class="nav-fab-wrap"><button class="nav-fab" data-nav="new" aria-label="写日记">${BX.icon('brush')}</button></div>`
      : `<button class="nav-item ${active === it.id ? 'active' : ''}" data-nav="${it.id}">
          <span class="nav-pill">${BX.icon(it.icon)}<span>${it.label}</span></span>
        </button>`).join('');
  }
  BX.renderBottomNav = renderBottomNav;

  function moodChip(mood) {
    const m = moodById(mood);
    return `<span class="mood-chip ${m.id}">${m.emoji}</span>`;
  }
  function weatherChip(weather) {
    const w = weatherById(weather);
    return `<span class="weather-chip">${w.emoji}</span>`;
  }
  BX.moodChip = moodChip;
  BX.weatherChip = weatherChip;

  function photoGrid(images, title) {
    if (!images || !images.length) return '';
    const n = Math.min(images.length, 9);
    const cols = n === 1 ? 'cols-1' : (n <= 4 ? 'cols-2' : 'cols-3');
    const shown = images.slice(0, 4);
    return `<div class="photo-grid ${cols}">
      ${shown.map((src, i) => `<div class="photo" data-photo="${esc(src)}">
        <img src="${esc(src)}" alt="${esc(title || '日记图片')}" loading="lazy" />
        ${i === 3 && images.length > 4 ? `<span class="photo-badge">+${images.length - 4}</span>` : ''}
      </div>`).join('')}
    </div>`;
  }
  BX.photoGrid = photoGrid;

  function diaryCard(d, opts) {
    const o = opts || {};
    const mood = moodById(d.mood);
    return `<article class="timeline-card" data-diary="${esc(d.id)}">
      <div class="diary-meta-row">
        ${moodChip(d.mood)}${weatherChip(d.weather)}
        ${o.showDate ? `<span class="text-xs muted" style="margin-left:auto">${esc(formatDateCN(d.date, false))}</span>` : ''}
      </div>
      <div class="diary-preview ${o.clamp3 ? 'clamp-3' : ''}">${esc(d.content)}</div>
      ${photoGrid(d.images, d.content)}
      ${(d.tags && d.tags.length) ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:10px">${d.tags.slice(0, 4).map(t => `<span class="tag-chip">#${esc(t)}</span>`).join('')}</div>` : ''}
    </article>`;
  }
  BX.diaryCard = diaryCard;

  function empty(icon, title, desc, actionHtml) {
    return `<div class="empty-state">
      <div class="empty-icon">${icon}</div>
      <div class="empty-title">${esc(title)}</div>
      <div class="empty-desc">${esc(desc || '')}</div>
      ${actionHtml ? `<div class="mt-14">${actionHtml}</div>` : ''}
    </div>`;
  }
  BX.empty = empty;

  /* 全局点击：图片放大、返回、数据导航 */
  document.addEventListener('click', e => {
    const photo = e.target.closest('[data-photo]');
    if (photo) { e.stopPropagation(); lightbox(photo.dataset.photo); return; }
    const back = e.target.closest('[data-nav="back"]');
    if (back) { BX.app.back(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav && nav.dataset.nav !== 'back') {
      const n = nav.dataset.nav;
      if (n === 'new') BX.app.go('editor');
      else BX.app.go(n);
    }
  });
})(window);
