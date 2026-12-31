/* 时光胶囊 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const K = BX.viewState.capsule = { tab: 'sealed' };
  const { escapeHtml: esc, formatDateCN, nowKey } = BX.util;

  function render(container) {
    const all = BX.store.allCapsules();
    const groups = {
      sealed: all.filter(c => BX.store.capsuleStatus(c) === 'sealed'),
      ready: all.filter(c => BX.store.capsuleStatus(c) === 'ready'),
      opened: all.filter(c => c.status === 'opened')
    };
    const list = groups[K.tab] || [];
    let html = BX.topbar({ back: true, plain: true, title: '时光胶囊', sprout: false,
      actions: [{ act: 'new', label: '新建', icon: BX.icon('plus'), green: true }] });
    html += `<div class="subpage">
      <div class="sub-tabs">
        <button class="${K.tab === 'sealed' ? 'active' : ''}" data-act="tab" data-tab="sealed">🔒 封存中 ${groups.sealed.length}</button>
        <button class="${K.tab === 'ready' ? 'active' : ''}" data-act="tab" data-tab="ready">✉️ 待开启 ${groups.ready.length}</button>
        <button class="${K.tab === 'opened' ? 'active' : ''}" data-act="tab" data-tab="opened">📖 已开启 ${groups.opened.length}</button>
      </div>`;
    if (!list.length) {
      html += BX.empty('🕰️', '还没有时光胶囊', '写一封信给未来的自己吧\n封存此刻，等时间慢慢拆开', '<button class="btn hand" data-act="new">写一封时光胶囊</button>');
    } else {
      html += list.map(c => `<div class="card" data-cap="${esc(c.id)}">
        <div class="row-between">
          <div style="font-size:16px;font-weight:600">${esc(c.title || '无标题胶囊')}</div>
          <span class="status-badge ${K.tab}">${K.tab === 'sealed' ? '🔒 封存中' : (K.tab === 'ready' ? '✉️ 待开启' : '📖 已开启')}</span>
        </div>
        <div class="text-xs muted mt-8">${esc(c.content.slice(0, 90))}${c.content.length > 90 ? '…' : ''}</div>
        <div class="row-between mt-14 text-xs muted">
          <span>${K.tab === 'opened' ? `🔓 开启于 ${esc(c.openedAt || '')}` : `🔒 封存于 ${esc(formatDateCN(c.createdAt.slice(0, 10), false))}`}</span>
          <span>${K.tab === 'ready' ? '可以开启' : `${c.unlockAt} 解锁`}</span>
        </div>
        <div style="display:flex;gap:8px;margin-top:12px">
          ${K.tab !== 'opened' ? `<button class="btn sm" data-act="open" data-id="${esc(c.id)}">${K.tab === 'ready' ? '开启胶囊' : '查看'}</button>` : '<button class="btn sm ghost" data-act="read" data-id="' + esc(c.id) + '">重读</button>'}
          <button class="btn sm ghost" data-act="edit" data-id="${esc(c.id)}">编辑</button>
          <button class="btn sm danger" style="margin-left:auto" data-act="del" data-id="${esc(c.id)}">删除</button>
        </div>
      </div>`).join('');
    }
    html += '</div>';
    container.innerHTML = html;
  }

  function editSheet(id) {
    const c = id ? BX.store.allCapsules().find(x => x.id === id) : null;
    BX.overlay(`
      <h3>${c ? '编辑时光胶囊' : '写一封时光胶囊'}</h3>
      <div class="field-group"><label>标题</label><input class="input" id="capTitle" placeholder="给未来的自己起个名字" value="${esc(c ? c.title : '')}" /></div>
      <div class="field-group"><label>想说的话</label><textarea class="textarea" id="capContent" style="min-height:130px" placeholder="给未来的自己写一封信...">${esc(c ? c.content : '')}</textarea></div>
      <div class="field-group"><label>开启日期</label><input type="date" class="input" id="capUnlock" value="${esc(c ? c.unlockAt : nowKey())}" /></div>
      <div class="row-between"><label class="text-sm muted">到期时提醒我</label><button class="switch ${c ? (c.remind ? 'on' : '') : 'on'}" id="capRemind"></button></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="save">${c ? '保存' : '✨ 封存'}</button></div>
    `).addEventListener('click', e => {
      if (e.target.closest('#capRemind')) { e.target.closest('#capRemind').classList.toggle('on'); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'save') {
        const title = document.getElementById('capTitle').value.trim() || '无标题胶囊';
        const content = document.getElementById('capContent').value.trim();
        const unlockAt = document.getElementById('capUnlock').value || nowKey();
        if (!content) { BX.toast('提笔忘字，正文不能为空哦 ✍️'); return; }
        BX.store.saveCapsule({ id: c ? c.id : undefined, title, content, unlockAt,
          remind: document.getElementById('capRemind').classList.contains('on'), images: c ? c.images : [] });
        BX.closeOverlay(); BX.toast('✨ 已封存，将于 ' + unlockAt + ' 开启'); BX.app.render();
      }
    });
  }

  function openSheet(id) {
    const c = BX.store.allCapsules().find(x => x.id === id);
    if (!c) return;
    const ready = BX.store.capsuleStatus(c) === 'ready';
    if (ready && c.status !== 'opened') { BX.store.saveCapsule({ ...c, status: 'opened', openedAt: nowKey() }); }
    BX.overlay(`
      <h3>${ready ? '🔓 可以开启的日子到了！' : '🔒 封存中'}</h3>
      <div class="text-sm center muted mb-8">${esc(c.title)} · ${ready ? '开启于 ' + nowKey() : '将于 ' + c.unlockAt + ' 解锁'}</div>
      <div class="card" style="box-shadow:none;background:#FAF9F5;white-space:pre-wrap;line-height:1.9">${esc(c.content)}</div>
      <div class="dialog-actions"><button class="btn" data-a="close">${ready ? '收下这封信 ✨' : '知道了'}</button></div>
    `, { center: true }).addEventListener('click', e => {
      if (e.target.closest('[data-a="close"]')) { BX.closeOverlay(); BX.app.render(); }
    });
    if (ready) BX.toast('📖 已标记为已读');
  }

  function onAction(act, el) {
    if (act === 'tab') { K.tab = el.dataset.tab; BX.app.render(); }
    else if (act === 'new') editSheet(null);
    else if (act === 'edit') editSheet(el.dataset.id);
    else if (act === 'open' || act === 'read') openSheet(el.dataset.id);
    else if (act === 'del') {
      BX.confirm('删除胶囊', '删除后将无法恢复，确定删除？', () => { BX.store.deleteCapsule(el.dataset.id); BX.toast('胶囊已删除'); BX.app.render(); }, { danger: true, okText: '删除' });
    }
  }
  BX.views.capsule = { render, onAction };
})(window);
