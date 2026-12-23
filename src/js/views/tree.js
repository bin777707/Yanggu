/* 树洞小屋（匿名叶子墙） */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const T = BX.viewState.tree = { tab: 'wall' };
  const { escapeHtml: esc, relTime } = BX.util;

  function render(container) {
    const all = BX.store.allLeaves();
    const list = T.tab === 'mine' ? all.filter(l => l.mine) : all;
    let html = BX.topbar({ back: true, plain: true, title: '树洞小屋', sprout: false,
      actions: [{ act: 'write', label: '写叶子', icon: BX.icon('leaf'), green: true }] });
    html += `<div class="tree-intro">${esc(BX.const.TREE_QUOTES[0])}</div>`;
    html += `<div class="subpage">
      <div class="sub-tabs">
        <button class="${T.tab === 'wall' ? 'active' : ''}" data-act="tab" data-tab="wall">🍃 叶子墙</button>
        <button class="${T.tab === 'mine' ? 'active' : ''}" data-act="tab" data-tab="mine">🌿 我的叶子</button>
      </div>`;
    if (!list.length) {
      html += BX.empty('🌿', T.tab === 'mine' ? '你还没有挂上任何叶子' : '这里还很安静，写下第一片叶子吧',
        T.tab === 'mine' ? '轻轻写下想说的话，7 天后随风飘走' : '这里没有人认识你，想说什么都可以',
        '<button class="btn hand" data-act="write">写下一片叶子</button>');
    } else {
      html += list.map(l => `<div class="card leaf-card">
        <div class="leaf-text">${esc(l.text)}</div>
        <div class="leaf-foot">
          <span>${esc(l.author || '匿名')}</span><span>·</span><span>${esc(relTime(l.createdAt))}</span>
          <span>·</span><span>${Math.max(0, Math.ceil((l.expiresAt - Date.now()) / 86400000))} 天后飘走</span>
          ${l.mine ? `<button class="icon-btn" style="width:24px;height:24px;margin-left:auto" data-act="delLeaf" data-id="${esc(l.id)}" aria-label="摘下叶子">${BX.icon('trash')}</button>` : ''}
        </div>
        ${(l.responses || []).map(r => `<div class="leaf-response">${esc(r)}</div>`).join('')}
        <div class="row-between mt-8">
          <span class="text-xs muted">${(l.responses || []).length} 个回应</span>
          ${!l.mine ? `<button class="btn sm ghost" data-act="respond" data-id="${esc(l.id)}">轻轻回应 🌿</button>` : ''}
        </div>
      </div>`).join('');
    }
    html += '</div>';
    container.innerHTML = html;
  }

  function writeSheet() {
    BX.overlay(`
      <h3>写下一片叶子</h3>
      <p style="text-align:center;font-size:12px">这里没有人认识你，想说什么都可以。\n这片叶子将在 7 天后自动飘走 🌿</p>
      <textarea class="textarea" id="leafText" style="min-height:140px" placeholder="写下你今天想说的话..."></textarea>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="send">挂上叶子 🌿</button></div>
    `).addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'send') {
        const text = document.getElementById('leafText').value.trim();
        if (!text) { BX.toast('写下想说的话再挂上去吧'); return; }
        BX.store.saveLeaf({ text, author: '匿名', mine: true });
        BX.closeOverlay(); BX.toast('回应已送上 🌿'); BX.app.render();
      }
    });
    setTimeout(() => document.getElementById('leafText')?.focus(), 60);
  }

  function respondSheet(id) {
    BX.overlay(`
      <h3>轻轻回应</h3>
      <p style="text-align:center;font-size:12px">不追问，不打扰，留一点温柔就好</p>
      <div class="choice-row" style="justify-content:center">
        ${BX.const.TREE_RESPONSES.map(r => `<button class="choice" data-r="${esc(r)}">${esc(r)}</button>`).join('')}
      </div>
      <div class="field-group mt-14"><input class="input" id="respCustom" placeholder="或者自己写一句回应..." /></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="send">送出回应</button></div>
    `).addEventListener('click', e => {
      const r = e.target.closest('[data-r]');
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (r) {
        BX.store.respondLeaf(id, r.dataset.r); BX.closeOverlay(); BX.toast('回应已送上 🌿'); BX.app.render(); return;
      }
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'send') {
        const v = document.getElementById('respCustom').value.trim();
        if (!v) { BX.toast('写一句回应吧'); return; }
        BX.store.respondLeaf(id, v); BX.closeOverlay(); BX.toast('回应已送上 🌿'); BX.app.render();
      }
    });
  }

  function onAction(act, el) {
    if (act === 'tab') { T.tab = el.dataset.tab; BX.app.render(); }
    else if (act === 'write') writeSheet();
    else if (act === 'respond') respondSheet(el.dataset.id);
    else if (act === 'delLeaf') BX.confirm('轻轻摘下', '轻轻摘下这片叶子，它就会从墙上消失', () => { BX.store.deleteLeaf(el.dataset.id); BX.toast('已飘走 🌿'); BX.app.render(); }, { okText: '摘下' });
  }
  BX.views.tree = { render, onAction };
})(window);
