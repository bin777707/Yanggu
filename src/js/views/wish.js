/* 心愿清单 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  const { escapeHtml: esc, uid } = BX.util;

  function render(container) {
    const wishes = BX.store.allWishes();
    const st = BX.store.wishStats();
    let html = BX.topbar({ back: true, plain: true, title: '心愿清单', sprout: false,
      actions: [{ act: 'template', label: '模板', icon: BX.icon('list'), green: true }, { act: 'new', label: '新建', icon: BX.icon('plus') }] });
    html += `<div class="subpage">
      <div class="card" style="margin-bottom:14px">
        <div class="row-between"><span style="font-weight:600">心愿进度</span><b class="hand" style="font-size:24px;color:var(--primary-deep)">${st.pct}%</b></div>
        <div class="progress-bar" style="margin-top:10px"><div style="width:${st.pct}%"></div></div>
        <div class="text-xs muted">已完成 ${st.fullDone}/${st.count} 个清单 · 共 ${st.done}/${st.total} 项</div>
      </div>`;
    if (!wishes.length) {
      html += BX.empty('🎯', '还没有心愿，点进来新建吧', '自由创建你的心愿清单\n或使用预设模板快速创建', '<button class="btn hand" data-act="template">选择模板</button>');
    } else {
      html += wishes.map(w => {
        const items = w.subItems || [];
        const done = items.filter(i => i.done).length;
        const pct = items.length ? Math.round(done / items.length * 100) : 0;
        return `<div class="card wish-card">
          <div class="wish-head">
            <div class="wish-icon">${esc(w.emoji || '🌿')}</div>
            <div style="flex:1"><h3>${esc(w.title)}</h3><div class="text-xs muted">已完成 ${done}/${items.length}</div></div>
            <button class="icon-btn green" data-act="editWish" data-id="${esc(w.id)}" aria-label="编辑">${BX.icon('pencil')}</button>
            <button class="icon-btn" data-act="delWish" data-id="${esc(w.id)}" aria-label="删除">${BX.icon('trash')}</button>
          </div>
          <div class="progress-bar" style="height:6px;margin:12px 0 4px"><div style="width:${pct}%"></div></div>
          <div>
            ${items.map(it => `<div class="wish-item ${it.done ? 'done' : ''}">
              <button class="wish-check ${it.done ? 'done' : ''}" data-act="toggle" data-wid="${esc(w.id)}" data-iid="${esc(it.id)}">${it.done ? '✓' : ''}</button>
              <span class="wish-text">${esc(it.text)}</span>
              <button class="icon-btn" style="width:26px;height:26px" data-act="delItem" data-wid="${esc(w.id)}" data-iid="${esc(it.id)}">×</button>
            </div>`).join('')}
          </div>
          <button class="btn sm ghost mt-8" data-act="addItem" data-id="${esc(w.id)}">+ 添加一项</button>
        </div>`;
      }).join('');
    }
    html += '</div>';
    container.innerHTML = html;
  }

  function editSheet(w) {
    BX.overlay(`
      <h3>${w ? '编辑心愿清单' : '新建心愿清单'}</h3>
      <div class="field-group"><label>清单名称</label><input class="input" id="wTitle" value="${esc(w ? w.title : '')}" placeholder="如：旅行清单" /></div>
      <div class="field-group"><label>图标</label><input class="input" id="wEmoji" value="${esc(w ? (w.emoji || '🌿') : '🌿')}" maxlength="4" /></div>
      <div class="field-group"><label>内容（一行一项）</label><textarea class="input" id="wItems" style="min-height:130px" placeholder="去三个没去过的地方\n看一次海边日出">${esc(w ? (w.subItems || []).map(i => i.text).join('\n') : '')}</textarea></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="save">保存</button></div>
    `).addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'save') {
        const title = document.getElementById('wTitle').value.trim();
        if (!title) { BX.toast('请输入清单名称'); return; }
        const emoji = document.getElementById('wEmoji').value.trim() || '🌿';
        const lines = document.getElementById('wItems').value.split('\n').map(s => s.trim()).filter(Boolean);
        const oldItems = w ? (w.subItems || []) : [];
        const subItems = lines.map((text, i) => ({ id: oldItems[i] ? oldItems[i].id : uid('s'), text, done: oldItems[i] ? oldItems[i].done : false }));
        BX.store.saveWish({ id: w ? w.id : undefined, title, emoji, subItems });
        BX.closeOverlay(); BX.toast('心愿清单已保存 🌿'); BX.app.render();
      }
    });
  }

  function templateSheet() {
    BX.overlay(`
      <h3>使用预设模板快速创建</h3>
      <div class="list-row clickable" data-tpl="custom"><span class="wish-icon">✍️</span><span class="row-title">自己写</span><span class="row-val">${BX.icon('next')}</span></div>
      ${BX.const.WISH_TEMPLATES.filter(t => t.id !== 'blank').map(t => `<div class="list-row clickable" data-tpl="${esc(t.id)}">
        <span class="wish-icon">${t.emoji}</span><span class="row-title">${esc(t.name)}</span><span class="row-val">${t.items.length} 项</span>
      </div>`).join('')}
    `).addEventListener('click', e => {
      const t = e.target.closest('[data-tpl]');
      if (!t) return;
      BX.closeOverlay();
      const id = t.dataset.tpl;
      if (id === 'custom') { editSheet(null); return; }
      const tpl = BX.const.WISH_TEMPLATES.find(x => x.id === id);
      BX.store.saveWish({ title: tpl.name, emoji: tpl.emoji, subItems: tpl.items.map(text => ({ id: uid('s'), text, done: false })) });
      BX.toast(`已导入「${tpl.name}」🌿`); BX.app.render();
    });
  }

  function onAction(act, el) {
    if (act === 'new') editSheet(null);
    else if (act === 'template') templateSheet();
    else if (act === 'editWish') editSheet(BX.store.allWishes().find(w => w.id === el.dataset.id));
    else if (act === 'delWish') BX.confirm('删除心愿', '删除后将无法恢复，确定删除？', () => { BX.store.deleteWish(el.dataset.id); BX.toast('已删除'); BX.app.render(); }, { danger: true, okText: '删除' });
    else if (act === 'toggle') {
      const w = BX.store.allWishes().find(x => x.id === el.dataset.wid);
      const it = w?.subItems.find(x => x.id === el.dataset.iid);
      if (it) { it.done = !it.done; BX.store.saveWish(w); BX.app.render(); }
    } else if (act === 'delItem') {
      const w = BX.store.allWishes().find(x => x.id === el.dataset.wid);
      if (w) { w.subItems = w.subItems.filter(x => x.id !== el.dataset.iid); BX.store.saveWish(w); BX.app.render(); }
    } else if (act === 'addItem') {
      BX.prompt('添加心愿项', '内容（一行一项）', '', v => {
        const w = BX.store.allWishes().find(x => x.id === el.dataset.id);
        if (w) {
          v.split('\n').map(s => s.trim()).filter(Boolean).forEach(text => w.subItems.push({ id: uid('s'), text, done: false }));
          BX.store.saveWish(w); BX.app.render();
        }
      }, { placeholder: '写下一件想做的事' });
    }
  }
  BX.views.wish = { render, onAction };
})(window);
