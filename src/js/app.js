/* 应用入口与路由 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  const stack = [];
  let current = { route: 'timeline', params: {} };
  const TABS = ['timeline', 'calendar', 'backpack', 'settings'];

  function render() {
    const app = document.getElementById('app');
    if (!app) return;
    const view = BX.views[current.route] || BX.views.timeline;
    view.render(app, current.params || {});
    BX.renderBottomNav(TABS.includes(current.route) ? current.route : '');
    app.classList.toggle('no-bottom-pad', !TABS.includes(current.route));
    app.scrollTop = 0;
    BX.applyTheme();
  }

  function go(route, params) {
    if (!BX.views[route]) return;
    BX.closeOverlay();
    stack.push(current);
    if (stack.length > 30) stack.shift();
    current = { route, params: params || {} };
    render();
  }
  function back() {
    BX.closeOverlay();
    if (stack.length) current = stack.pop();
    else current = { route: 'timeline', params: {} };
    render();
  }
  BX.app = { go, back, render, current: () => current };

  function delegateClick(e) {
    if (e.target.closest('[data-photo]')) return; // ui.js handles lightbox
    const actEl = e.target.closest('[data-act]');
    const selEl = e.target.closest('[data-mood], [data-weather], [data-cat], [data-rmimg], [data-rmtag], [data-date], [data-cap]');
    const diaryEl = e.target.closest('[data-diary]');
    const goEl = e.target.closest('[data-go]');
    const view = BX.views[current.route];
    if (actEl && view && view.onAction) { e.stopPropagation(); view.onAction(actEl.dataset.act, actEl, current.params || {}); return; }
    if (selEl && view && view.onSelect) { view.onSelect(selEl); return; }
    if (goEl && view && view.onSelect) { view.onSelect(goEl); return; }
    if (diaryEl && !e.target.closest('[data-act]') && !e.target.closest('[data-photo]')) {
      BX.app.go('detail', { id: diaryEl.dataset.diary });
    }
  }

  function updateClock() {
    const el = document.getElementById('statusClock');
    if (el) { const d = new Date(); el.textContent = `${BX.util.pad(d.getHours())}:${BX.util.pad(d.getMinutes())}`; }
  }

  function boot() {
    BX.store.get();
    BX.applyTheme();
    document.getElementById('app').addEventListener('click', delegateClick);
    updateClock(); setInterval(updateClock, 30000);
    render();

    const s = BX.store.settings();
    if (!s.onboarded) setTimeout(() => BX.views.settings.welcomeDialog(), 250);
    else {
      const due = BX.store.dueCapsules();
      if (due.length) setTimeout(() => BX.toast(`🕰 你有 ${due.length} 封时光胶囊到了可以开启的日子了！`), 700);
    }

    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
