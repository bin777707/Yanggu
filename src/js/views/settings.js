/* 設定：外观、字体、分类、应用锁、备份恢复、WebDAV / 局域网同步、关于 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.views.settings = BX.views.settings || {};
  const { escapeHtml: esc } = BX.util;
  const VERSION = '2.1.0';

  function applyTheme() {
    const s = BX.store.settings();
    const th = BX.util.themeById(s.theme);
    const root = document.documentElement.style;
    const blend = (hex, target, ratio) => {
      const parse = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      const a = parse(hex), b = parse(target);
      return '#' + a.map((v, i) => Math.round(v * (1 - ratio) + b[i] * ratio).toString(16).padStart(2, '0')).join('');
    };
    const colors = s.theme === 'custom'
      ? Object.assign({}, th, s.customColors, {
          primaryDeep: blend(s.customColors.primary, '#263326', 0.25),
          soft: blend(s.customColors.primary, '#FFFFFF', 0.86),
          dot: s.customColors.primary
        })
      : th;
    const map = {
      '--bg': colors.bg, '--card': colors.card, '--primary': colors.primary,
      '--primary-deep': colors.primaryDeep || colors.primary, '--soft': colors.soft,
      '--primary-soft': colors.soft, '--primary-tint': colors.soft,
      '--dot': colors.dot || colors.primary, '--ink': colors.ink
    };
    Object.entries(map).forEach(([k, v]) => root.setProperty(k, v));
    root.setProperty('--font-scale', String(s.fontSize || 1));
    const f = BX.util.fontById(s.font);
    document.body.style.setProperty('--ui-font', f.css);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', colors.bg);
    root.setProperty('--hand', ['shuyi', 'hand', 'song', 'cute', 'yuan', 'grass'].includes(s.font)
      ? f.css : "'Ma Shan Zheng','Long Cang','STKaiti','KaiTi',cursive");
  }
  BX.applyTheme = applyTheme;

  function render(container, params) {
    const s = BX.store.settings();
    const th = BX.util.themeById(s.theme);
    const f = BX.util.fontById(s.font);
    const section = params && params.section;

    let html = BX.topbar({ title: '設定', plain: true, sprout: false, actions: [{ act: 'beta', label: '关于', icon: BX.icon('info'), green: true }] });
    html += '<div class="subpage">';

    if (section === 'categories') {
      html += `<div class="card">
        <div class="row-between mb-8"><span style="font-weight:600;font-size:16px">自定义分类</span><button class="btn sm" data-act="addCat">+ 添加</button></div>`;
      const cats = BX.store.allCategories();
      html += cats.length ? cats.map(c => `<div class="list-row">
        <span class="theme-swatch" style="background:${esc(c.color)}"></span>
        <span class="row-title">${esc(c.name)}</span>
        <button class="icon-btn" data-act="delCat" data-id="${esc(c.id)}" aria-label="删除">${BX.icon('trash')}</button>
      </div>`).join('') : '<div class="center muted text-sm" style="padding:20px">还没有自定义分类，在上方添加吧</div>';
      html += '</div>';
      container.innerHTML = html;
      return;
    }

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:10px">外观与主题</div>
      <div class="list-row clickable" data-act="themes">
        <span class="theme-swatch" style="background:${esc(th.primary)}"></span>
        <span class="row-title">主题配色</span><span class="row-val">${esc(th.name)} ${BX.icon('next', '')}</span>
      </div>
      <div class="list-row clickable" data-act="fonts">
        <span class="row-title">切换字体</span><span class="row-val">${esc(f.name)} ${BX.icon('next', '')}</span>
      </div>
      <div class="list-row clickable" data-act="fontSize">
        <span class="row-title">字体大小</span><span class="row-val">${Math.round((s.fontSize || 1) * 100)}% ${BX.icon('next', '')}</span>
      </div>
    </div>`;

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">内容与隐私</div>
      <div class="list-row clickable" data-act="categories"><span class="row-title">🏷 分类管理</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="lock"><span class="row-title">🔒 应用锁</span><span class="row-val">${s.appLockPin ? '已开启' : '未开启'} ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="export"><span class="row-title">📤 导出 / 备份</span><span class="row-val">TXT · PDF · JSON ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="import"><span class="row-title">📥 导入备份</span><span class="row-val">${BX.icon('next', '')}</span></div>
    </div>`;

    const bk = BX.store.backupInfo();
    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">💾 备份与恢复</div>
      <div class="list-row">
        <span class="row-title">自动本地备份</span>
        <button class="switch ${s.autoBackup !== false ? 'on' : ''}" data-act="autoBackup" aria-label="自动备份"></button>
      </div>
      <div class="text-xs muted">${bk ? `上次备份：${esc(bk.backupAt.replace('T', ' ').slice(0, 16))} · ${bk.count} 篇` : '尚未创建本地备份'}</div>
      <div class="list-row clickable" data-act="backup" style="margin-top:6px"><span class="row-title">立即创建备份</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-act="restore"><span class="row-title">从本地备份恢复</span><span class="row-val">${BX.icon('upload')}</span></div>
    </div>`;

    const wd = BX.sync ? BX.sync.cfg() : {};
    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">🔄 同步与转移</div>
      <div class="list-row clickable" data-act="webdav"><span class="row-title">WebDAV 同步</span><span class="row-val">${wd.url ? '已配置' : '未配置'} ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="lan"><span class="row-title">局域网直连互传</span><span class="row-val">点对点 ${BX.icon('next', '')}</span></div>
      <div class="text-xs muted">${wd.lastSync ? '上次同步：' + esc(wd.lastSync.replace('T', ' ').slice(0, 16)) : '默认纯本地离线运行，仅在主动配置后才会连接你指定的 WebDAV 或局域网设备'}</div>
    </div>`;

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">关于书忆</div>
      <div class="list-row clickable" data-act="agreement"><span class="row-title">《用户协议》</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="privacy"><span class="row-title">《隐私政策》</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="about"><span class="row-title">关于书忆</span><span class="row-val">v${VERSION} ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="reset" style="color:var(--danger)"><span class="row-title">恢复示例数据</span><span class="row-val">${BX.icon('next', '')}</span></div>
    </div>`;
    html += `<div class="center muted text-xs" style="padding:18px 0 6px">🌸 提笔时光，温存常在<br>书忆 · 数据属于你自己</div>`;
    html += '</div>';
    container.innerHTML = html;
  }

  function themeSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>切换皮肤</h3>
      ${BX.const.THEMES.map(t => `<div class="theme-option ${s.theme === t.id ? 'active' : ''}" data-theme="${t.id}">
        <span class="theme-swatch" style="background:${esc(t.primary)}"></span>
        <div class="t-info"><div class="t-name">${esc(t.name)}</div><div class="t-desc">${esc(t.desc)}</div></div>
        ${s.theme === t.id ? BX.icon('check') : ''}
      </div>`).join('')}
      <div id="customColorBox" style="${s.theme === 'custom' ? '' : 'display:none'}">
        <div class="divider"></div>
        <div class="row-between mb-8"><span class="text-sm">🎨 自定义配色 · 自由搭配你的专属皮肤</span></div>
        <div class="choice-row" style="margin-bottom:10px">
          ${BX.const.CUSTOM_PRESETS.map(p => `<button class="choice" data-preset="${p.id}"><span class="theme-swatch" style="width:16px;height:16px;background:${esc(p.primary)}"></span>${esc(p.name)}</button>`).join('')}
        </div>
        <div class="sync-status" id="themePreview" style="margin:4px 0 10px">预览效果：${esc(s.theme === 'custom' ? '当前使用自定义配色' : BX.util.themeById(s.theme).name)}</div>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
          <label class="text-xs muted">背景<input type="color" class="color-input" id="ccBg" value="${esc(s.customColors.bg)}" /></label>
          <label class="text-xs muted">主色<input type="color" class="color-input" id="ccPrimary" value="${esc(s.customColors.primary)}" /></label>
          <label class="text-xs muted">文字<input type="color" class="color-input" id="ccInk" value="${esc(s.customColors.ink)}" /></label>
          <button class="btn sm ghost" data-act="resetColor">重置</button>
          <button class="btn sm" data-act="saveCustom">保存并使用</button>
        </div>
      </div>
    `).addEventListener('click', e => {
      const opt = e.target.closest('[data-theme]');
      if (opt) {
        const id = opt.dataset.theme;
        BX.store.updateSettings({ theme: id });
        applyTheme(); BX.closeOverlay();
        if (id === 'custom') themeSheet(); else BX.app.render();
        return;
      }
      const preset = e.target.closest('[data-preset]');
      if (preset) {
        const p = BX.const.CUSTOM_PRESETS.find(x => x.id === preset.dataset.preset);
        if (p) {
          document.getElementById('ccBg').value = p.bg;
          document.getElementById('ccPrimary').value = p.primary;
          document.getElementById('ccInk').value = p.ink;
          BX.store.updateSettings({ theme: 'custom', customColors: { bg: p.bg, primary: p.primary, ink: p.ink } });
          applyTheme();
          const pv = document.getElementById('themePreview'); if (pv) pv.textContent = '预览效果：' + p.name;
          BX.toast('已应用 ' + p.name);
        }
        return;
      }
      if (e.target.closest('[data-act="resetColor"]')) {
        const p = BX.const.CUSTOM_PRESETS[0];
        ['ccBg', 'ccPrimary', 'ccInk'].forEach((id, i) => { document.getElementById(id).value = [p.bg, p.primary, p.ink][i]; });
        BX.toast('已重置配色');
        return;
      }
      if (e.target.closest('[data-act="saveCustom"]')) {
        BX.store.updateSettings({ theme: 'custom', customColors: {
          bg: document.getElementById('ccBg').value,
          primary: document.getElementById('ccPrimary').value,
          ink: document.getElementById('ccInk').value
        } });
        applyTheme(); BX.closeOverlay(); BX.toast('自定义配色已保存 🌿'); BX.app.render();
      }
    });
  }
  BX.views.settings.themeSheet = themeSheet;

  function fontSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>选择日记字体</h3>
      ${BX.const.FONTS.map(f => `<div class="theme-option ${s.font === f.id ? 'active' : ''}" data-font="${f.id}">
        <div class="t-info"><div class="t-name" style="font-family:${f.css}">${esc(f.name)}</div><div class="t-desc">${esc(f.desc)}</div></div>
        ${s.font === f.id ? BX.icon('check') : ''}
      </div>`).join('')}
    `).addEventListener('click', e => {
      const opt = e.target.closest('[data-font]');
      if (opt) { BX.store.updateSettings({ font: opt.dataset.font }); applyTheme(); BX.closeOverlay(); BX.toast('字体偏好已保存'); BX.app.render(); }
    });
  }

  function fontSizeSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>字体大小</h3>
      <p style="text-align:center">当前 ${Math.round((s.fontSize || 1) * 100)}%</p>
      <input type="range" id="fsRange" min="85" max="130" step="5" value="${Math.round((s.fontSize || 1) * 100)}" style="width:100%;accent-color:var(--primary)" />
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="save">保存并使用</button></div>
    `).addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'save') { BX.store.updateSettings({ fontSize: Number(document.getElementById('fsRange').value) / 100 }); applyTheme(); BX.closeOverlay(); BX.app.render(); }
    });
  }

  const EX = { fmt: 'txt', range: 'all', sort: 'new', page: 'continuous', images: true, from: '', to: '' };
  function exportRows() {
    const today = BX.util.nowKey();
    let list = [...BX.store.allDiaries()];
    if (EX.range === 'month') list = list.filter(d => d.date.slice(0, 7) === today.slice(0, 7));
    else if (EX.range === '30') {
      const from = BX.util.shiftDays(today, -29);
      list = list.filter(d => d.date >= from && d.date <= today);
    } else if (EX.range === 'custom') {
      if (EX.from) list = list.filter(d => d.date >= EX.from);
      if (EX.to) list = list.filter(d => d.date <= EX.to);
    }
    const cmp = (a, b) => (a.date + a.time).localeCompare(b.date + b.time);
    return EX.sort === 'old' ? list.sort(cmp) : list.sort((a, b) => cmp(b, a));
  }
  function exportSheet() {
    const exp = () => {
      const list = exportRows();
      if (!list.length) { BX.toast('没有符合条件的日记可导出'); return; }
      const day = BX.util.nowKey();
      const withImg = EX.images;
      if (EX.fmt === 'txt') {
        const text = list.map(d => {
          const m = BX.util.moodById(d.mood).label, w = BX.util.weatherById(d.weather).label;
          const imgs = withImg && d.images ? d.images.map((src, i) => `\n![图片${i + 1}](${src})`).join('') : '';
          return `【${BX.util.formatDateCN(d.date, true)} ${d.time}】 [${m} · ${w}]${d.location ? ' @' + d.location : ''}\n${d.content}\n${(d.tags || []).map(t => '#' + t).join(' ')}${imgs}`;
        }).join('\n\n────────────────────\n\n');
        BX.downloadFile(`书忆-${day}.txt`, text);
        BX.toast(`已导出 ${list.length} 篇 TXT`);
      } else if (EX.fmt === 'json') {
        const snap = BX.store.snapshot ? BX.store.snapshot() : JSON.parse(BX.store.exportJSON());
        snap.diaries = withImg ? list : list.map(d => ({ ...d, images: [] }));
        BX.downloadFile(`书忆-备份-${day}.json`, JSON.stringify(snap, null, 2), 'application/json');
        BX.toast(`已导出 ${list.length} 篇 JSON`);
      } else {
        const w = window.open('', '_blank');
        if (!w) { BX.toast('请允许弹窗以打印 PDF'); return; }
        let prevDay = '';
        const body = list.map(d => {
          const brk = EX.page === 'byDay' && prevDay && prevDay !== d.date ? '<div style="page-break-before:always"></div>' : '';
          prevDay = d.date;
          const imgs = withImg ? (d.images || []).map(s => `<img src="${esc(s)}"/>`).join('') : '';
          return `${brk}<article><div class="m">${esc(BX.util.formatDateCN(d.date, true))} ${esc(d.time)} · ${BX.util.moodById(d.mood).label} · ${BX.util.weatherById(d.weather).label}${d.location ? ' · ' + esc(d.location) : ''}</div><p>${esc(d.content).replace(/\n/g, '<br>')}</p>${imgs}</article>`;
        }).join('');
        w.document.write(`<meta charset="utf-8"><title>书忆</title><style>@page{margin:18mm}body{font-family:serif;max-width:720px;margin:36px auto;line-height:1.9;color:#2B3A29}h1{font-size:22px}article{border-bottom:1px solid #eee;padding:16px 0}.m{color:#7A9A72;font-size:13px}img{max-width:100%}</style><h1>🌿 书忆</h1>` + body + '</body>');
        w.document.close(); setTimeout(() => w.print(), 300);
      }
    };
    const mask = BX.overlay(`
      <h3>导出日记</h3>
      <div class="field-group"><label>格式</label><div class="choice-row" data-g="fmt">
        ${[['txt','TXT'],['pdf','PDF / 打印'],['json','JSON']].map(([k,n]) => `<button class="choice ${EX.fmt===k?'active':''}" data-k="fmt" data-v="${k}">${n}</button>`).join('')}
      </div></div>
      <div class="field-group"><label>范围</label><div class="choice-row" data-g="range">
        ${[['all','全部'],['month','本月'],['30','近30天'],['custom','自定义']].map(([k,n]) => `<button class="choice ${EX.range===k?'active':''}" data-k="range" data-v="${k}">${n}</button>`).join('')}
      </div></div>
      <div id="customRange" style="${EX.range==='custom'?'':'display:none'}">
        <div class="date-time-row"><input type="date" class="input" id="exFrom" value="${esc(EX.from)}" /><input type="date" class="input" id="exTo" value="${esc(EX.to)}" /></div>
        <div class="text-xs muted" style="margin:4px 2px">选择日期范围</div>
      </div>
      <div class="field-group"><label>排序</label><div class="choice-row" data-g="sort">
        ${[['new','新→旧'],['old','旧→新']].map(([k,n]) => `<button class="choice ${EX.sort===k?'active':''}" data-k="sort" data-v="${k}">${n}</button>`).join('')}
      </div></div>
      <div class="field-group"><label>分页</label><div class="choice-row" data-g="page">
        ${[['continuous','连续'],['byDay','按天']].map(([k,n]) => `<button class="choice ${EX.page===k?'active':''}" data-k="page" data-v="${k}">${n}</button>`).join('')}
      </div></div>
      <div class="list-row"><span class="row-title">包含图片</span><button class="switch ${EX.images?'on':''}" id="exImages"></button></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="go">开始导出</button></div>
      <div class="text-xs muted center mt-8">💾 本地备份可在下方「备份与恢复」中创建</div>
    `);
    mask.addEventListener('click', e => {
      const c = e.target.closest('[data-k]');
      if (c) {
        EX[c.dataset.k] = c.dataset.v;
        BX.closeOverlay(); exportSheet(); return;
      }
      if (e.target.closest('#exImages')) { EX.images = !EX.images; document.getElementById('exImages').classList.toggle('on'); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'go') {
        EX.from = document.getElementById('exFrom')?.value || '';
        EX.to = document.getElementById('exTo')?.value || '';
        BX.closeOverlay(); exp();
      }
    });
  }
  BX.views.settings.exportSheet = exportSheet;

  function backupSheet() {
    const bk = BX.store.backupInfo();
    BX.overlay(`
      <h3>💾 备份与恢复</h3>
      <p style="text-align:center;font-size:12.5px">${bk ? `上次备份：${esc(bk.backupAt.replace('T', ' ').slice(0, 16))} · 共 ${bk.count} 篇日记` : '还没有本地备份，点击下方按钮立即创建'}\n自动备份会随日记修改静默更新，数据仅保存在本机。</p>
      <div class="list-row clickable" data-b="now"><span class="row-title">💾 立即创建本地备份</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-b="restore"><span class="row-title">♻ 从本地备份恢复</span><span class="row-val">${BX.icon('upload')}</span></div>
      <div class="list-row clickable" data-b="file"><span class="row-title">📤 导出备份文件 JSON</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-b="import"><span class="row-title">📥 导入备份文件</span><span class="row-val">${BX.icon('upload')}</span></div>
    `).addEventListener('click', e => {
      const k = e.target.closest('[data-b]')?.dataset.b;
      if (!k) return;
      BX.closeOverlay();
      if (k === 'now') { BX.toast(BX.store.backup() ? '备份已完成 💾' : '备份失败：存储空间不足'); BX.app.render(); }
      else if (k === 'restore') {
        BX.confirm('从备份恢复', '将用最近一次本地备份覆盖当前数据，确定恢复吗？', () => {
          try { const n = BX.store.restoreBackup(); BX.toast(`已恢复 ${n} 篇日记 ♻`); BX.app.render(); }
          catch (err) { BX.toast('没有可用备份'); }
        }, { okText: '恢复' });
      } else if (k === 'file') {
        BX.downloadFile(`书忆-备份-${BX.util.nowKey()}.json`, BX.store.exportJSON(), 'application/json');
        BX.toast('备份文件已导出');
      } else if (k === 'import') onAction('import');
    });
  }
  BX.views.settings.backupSheet = backupSheet;

  function lockSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>🔒 应用锁</h3>
      <p style="text-align:center;font-size:12.5px">设置 4-8 位数字密码，打开应用时需验证身份。密码仅保存在本机。</p>
      <div class="field-group"><input class="input" id="lockPin" type="password" inputmode="numeric" maxlength="8" placeholder="${s.appLockPin ? '输入新密码（留空则关闭）' : '设置 4-8 位数字密码'}" /></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="save">${s.appLockPin ? '更新密码' : '开启应用锁'}</button></div>
    `).addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'save') {
        const v = document.getElementById('lockPin').value.trim();
        if (s.appLockPin && !v) { BX.store.updateSettings({ appLockPin: '' }); BX.closeOverlay(); BX.toast('应用锁已关闭'); BX.app.render(); return; }
        if (!/^\d{4,8}$/.test(v)) { BX.toast('请输入 4-8 位数字密码'); return; }
        BX.store.updateSettings({ appLockPin: v }); BX.closeOverlay(); BX.toast('应用锁已开启 🔒'); BX.app.render();
      }
    });
  }

  function infoSheet(kind) {
    const map = {
      agreement: ['《用户协议》', '欢迎使用书忆。\n\n1. 所有日记默认保存在您的设备本地。\n2. 您对自己的日记内容负全部责任，请妥善备份。\n3. 若主动配置 WebDAV 或局域网同步，请自行确保目标服务与网络环境可信。\n4. 本软件按「现状」提供，不附带任何明示或暗示担保。'],
      privacy: ['《隐私政策》', '我们重视你的私密时光。\n\n1. 日记与图片默认仅保存在浏览器/设备本地存储，不上传任何服务器。\n2. 图片在你选择后于本地压缩，不会离开设备。\n3. 「AI 润色」在本地执行，不发送正文到网络。\n4. 只有当你主动填写 WebDAV 地址或发起局域网直连时，数据才会发送到你指定的目标。\n5. 你可以随时导出全部数据或清空本地存储。'],
      about: ['关于书忆', `🌿 书忆 · 提笔留念\n\n版本 v${VERSION}\n\n开源许可：MIT\n联系：本项目仓库 Issues\n\n愿每个人都能轻松、免费地记录生活。`],
      beta: ['🌱 书忆', `🌸 提笔时光，温存常在\n\nv${VERSION}\n\n一切数据，皆属于你。`]
    };
    const [title, body] = map[kind] || map.about;
    BX.overlay(`<h3>${esc(title)}</h3><p>${esc(body)}</p><div class="dialog-actions"><button class="btn" data-a="ok">我知道了</button></div>`, { center: true })
      .addEventListener('click', e => { if (e.target.closest('[data-a="ok"]')) BX.closeOverlay(); });
  }

  function welcomeDialog() {
    BX.overlay(`
      <div class="center" style="font-size:40px">🌿</div>
      <h3 style="font-family:var(--hand);font-size:28px;margin:6px 0">欢迎使用书忆</h3>
      <p style="text-align:center">拿起笔，记下属于你的日常<br><br>日记默认只保存在本机；如需多设备转移，可在設定中自行配置 WebDAV 或局域网直连。</p>
      <button class="btn block hand" data-a="start">同意并继续</button>
    `, { center: true }).addEventListener('click', e => {
      if (e.target.closest('[data-a="start"]')) { BX.store.updateSettings({ onboarded: true }); BX.closeOverlay(); }
    });
  }

  /* ---------- 同步与转移 ---------- */
  function syncHubSheet() {
    BX.overlay(`
      <h3>🔄 同步与转移</h3>
      <p style="text-align:center;font-size:12.5px">两种方式都由你自己掌控，默认离线运行</p>
      <div class="list-row clickable" data-s="webdav"><span class="row-title">☁ WebDAV 同步</span><span class="row-val">自建网盘 / 局域网服务 ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-s="lan"><span class="row-title">📡 局域网直连互传</span><span class="row-val">两台设备点对点 ${BX.icon('next', '')}</span></div>
    `).addEventListener('click', e => {
      const k = e.target.closest('[data-s]')?.dataset.s;
      if (!k) return;
      BX.closeOverlay();
      if (k === 'webdav') webdavSheet(); else lanSheet();
    });
  }
  BX.views.settings.syncHubSheet = syncHubSheet;

  function saveWebdavForm() {
    const c = BX.sync.cfg();
    const next = {
      url: document.getElementById('wdUrl').value.trim(),
      user: document.getElementById('wdUser').value.trim(),
      pass: document.getElementById('wdPass').value,
      file: document.getElementById('wdFile').value.trim() || BX.sync.DEFAULT_FILE,
      auto: document.getElementById('wdAuto').classList.contains('on'),
      lastSync: c.lastSync || ''
    };
    BX.store.updateSettings({ webdav: next });
    return next;
  }

  function webdavSheet() {
    const c = BX.sync.cfg();
    BX.overlay(`
      <h3>☁ WebDAV 同步</h3>
      <p style="text-align:center;font-size:12.5px">填写你自己的 WebDAV 地址（如 NasCab、群晖、 Nextcloud，或电脑上运行 tools/lan_sync.py 得到的局域网地址）。同步采用覆盖式合并：同一篇日记较新的一方胜出。</p>
      <div class="field-group"><label>WebDAV 地址</label><input class="input" id="wdUrl" placeholder="http://192.168.1.8:8765/" value="${esc(c.url)}" /></div>
      <div class="field-group"><label>用户名（可留空）</label><input class="input" id="wdUser" value="${esc(c.user)}" /></div>
      <div class="field-group"><label>密码（可留空）</label><input class="input" id="wdPass" type="password" value="${esc(c.pass)}" /></div>
      <div class="field-group"><label>远端文件名</label><input class="input" id="wdFile" value="${esc(c.file || BX.sync.DEFAULT_FILE)}" /></div>
      <div class="list-row"><span class="row-title">修改后自动同步（延迟 10 秒）</span><button class="switch ${c.auto ? 'on' : ''}" id="wdAuto" aria-label="自动同步"></button></div>
      <div id="wdStatus" class="sync-status">${c.lastSync ? '上次同步：' + esc(c.lastSync.replace('T', ' ').slice(0, 16)) : '尚未同步'}</div>
      <div class="dialog-actions"><button class="btn ghost" data-w="test">测试连接</button><button class="btn ghost" data-w="upload">上传</button><button class="btn" data-w="download">拉取合并</button></div>
      <p class="sync-tip">提示：浏览器直连 WebDAV 需要服务端允许跨域（CORS）；随附的 tools/lan_sync.py 已开启跨域，可直接用于同一 Wi-Fi 下的电脑与手机互传。</p>
    `).addEventListener('click', async e => {
      if (e.target.closest('#wdAuto')) { document.getElementById('wdAuto').classList.toggle('on'); return; }
      const k = e.target.closest('[data-w]')?.dataset.w;
      if (!k) return;
      const status = document.getElementById('wdStatus');
      try {
        saveWebdavForm();
        status.textContent = '正在连接…';
        if (k === 'test') { const r = await BX.sync.test(); status.textContent = r.ok && r.status === 200 ? '连接成功，远端已有备份文件' : '连接成功，远端暂无备份文件（可先上传）'; }
        else if (k === 'upload') { const r = await BX.sync.upload(); status.textContent = `上传成功：${(r.bytes / 1024).toFixed(1)} KB`; }
        else if (k === 'download') { const r = await BX.sync.download(); status.textContent = `合并完成：新增 ${r.added} · 更新 ${r.updated} 篇`; BX.app.render(); }
      } catch (err) {
        status.textContent = '失败：' + err.message;
        BX.toast(err.message);
      }
    });
  }
  BX.views.settings.webdavSheet = webdavSheet;

  function lanSheet() {
    BX.sync.resetLan();
    BX.sync.setStatus(t => { const el = document.getElementById('lanStatus'); if (el) el.textContent = t; });
    BX.overlay(`
      <h3>📡 局域网直连互传</h3>
      <p style="text-align:center;font-size:12.5px">两台设备连同一 Wi-Fi，通过交换转移码直接建立点对点通道，不经过任何服务器或外网。</p>
      <div class="sync-status" id="lanStatus">${esc(BX.sync.lanStatus())}</div>
      <div class="field-group"><label>① 发起方：生成邀请码</label>
        <textarea class="sync-code" id="lanOffer" readonly placeholder="点击按钮生成邀请码…"></textarea>
        <div class="dialog-actions" style="margin-top:8px"><button class="btn ghost" data-l="offer">生成邀请码</button><button class="btn ghost" data-l="copyOffer">复制</button></div>
      </div>
      <div class="field-group"><label>② 接收方：粘贴邀请码，生成应答码</label>
        <textarea class="sync-code" id="lanIn" placeholder="粘贴对方发来的邀请码…"></textarea>
        <div class="dialog-actions" style="margin-top:8px"><button class="btn ghost" data-l="answer">生成应答码</button></div>
        <textarea class="sync-code" id="lanAnswer" readonly placeholder="应答码会显示在这里，发给发起方…" style="margin-top:8px"></textarea>
        <div class="dialog-actions" style="margin-top:8px"><button class="btn ghost" data-l="copyAnswer">复制应答码</button></div>
      </div>
      <div class="field-group"><label>③ 发起方：粘贴应答码完成连接</label>
        <textarea class="sync-code" id="lanAnswerIn" placeholder="粘贴对方回传的应答码…"></textarea>
        <div class="dialog-actions" style="margin-top:8px"><button class="btn" data-l="connect">连接并传输</button></div>
      </div>
      <p class="sync-tip">连接成功后会自动互传并按较新一方合并日记；转移码仅含本次直连所需的连接信息。</p>
    `).addEventListener('click', async e => {
      const k = e.target.closest('[data-l]')?.dataset.l;
      if (!k) return;
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      const status = document.getElementById('lanStatus');
      try {
        if (k === 'offer') { set('lanOffer', await BX.sync.createOffer()); }
        else if (k === 'copyOffer') { const v = document.getElementById('lanOffer').value.trim(); if (!v) return BX.toast('请先生成邀请码'); navigator.clipboard?.writeText(v); BX.toast('邀请码已复制'); }
        else if (k === 'answer') { set('lanAnswer', await BX.sync.acceptOffer(document.getElementById('lanIn').value.trim())); }
        else if (k === 'copyAnswer') { const v = document.getElementById('lanAnswer').value.trim(); if (!v) return BX.toast('请先生成应答码'); navigator.clipboard?.writeText(v); BX.toast('应答码已复制'); }
        else if (k === 'connect') { await BX.sync.acceptAnswer(document.getElementById('lanAnswerIn').value.trim()); status.textContent = BX.sync.lanStatus(); }
      } catch (err) {
        status.textContent = '失败：' + err.message;
        BX.toast(err.message);
      }
    });
  }
  BX.views.settings.lanSheet = lanSheet;

  function onAction(act, el) {
    if (act === 'themes') themeSheet();
    else if (act === 'fonts') fontSheet();
    else if (act === 'fontSize') fontSizeSheet();
    else if (act === 'categories') BX.app.go('settings', { section: 'categories' });
    else if (act === 'addCat') BX.prompt('添加分类', '输入新分类名称...', '', v => { if (BX.store.addCategory(v)) BX.toast('已添加分类'); else BX.toast('该分类已存在'); BX.app.render(); });
    else if (act === 'delCat') BX.confirm('删除分类', '确定要删除分类「' + (BX.store.allCategories().find(c => c.id === el.dataset.id)?.name || '') + '」吗？', () => { BX.store.removeCategory(el.dataset.id); BX.app.render(); }, { danger: true, okText: '删除' });
    else if (act === 'lock') lockSheet();
    else if (act === 'export') exportSheet();
    else if (act === 'backup') backupSheet();
    else if (act === 'autoBackup') { BX.store.updateSettings({ autoBackup: BX.store.settings().autoBackup === false }); BX.toast('自动备份已' + (BX.store.settings().autoBackup ? '开启' : '关闭')); BX.app.render(); }
    else if (act === 'restore') {
      BX.confirm('从备份恢复', '将用最近一次本地备份覆盖当前数据，确定恢复吗？', () => {
        try { const n = BX.store.restoreBackup(); BX.toast(`已恢复 ${n} 篇日记 ♻`); BX.app.render(); }
        catch (err) { BX.toast('没有可用备份'); }
      }, { okText: '恢复' });
    }
    else if (act === 'import') {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
      inp.onchange = () => {
        const f = inp.files[0]; if (!f) return;
        const r = new FileReader();
        r.onload = () => { try { const n = BX.store.importJSON(r.result); BX.toast(`已导入 ${n} 篇日记`); BX.app.render(); } catch (e) { BX.toast('导入失败：文件格式不正确'); } };
        r.readAsText(f);
      };
      inp.click();
    }
    else if (act === 'webdav') webdavSheet();
    else if (act === 'lan') lanSheet();
    else if (act === 'sync') syncHubSheet();
    else if (act === 'agreement' || act === 'privacy' || act === 'about' || act === 'beta') infoSheet(act === 'beta' ? 'beta' : act);
    else if (act === 'palette') themeSheet();
    else if (act === 'reset') BX.confirm('恢复示例数据', '将清空当前所有日记并恢复示例内容，确定继续吗？', () => { BX.store.resetDemo(); applyTheme(); BX.toast('已恢复示例数据'); BX.app.render(); }, { danger: true, okText: '重置' });
  }
  BX.views.settings = Object.assign(BX.views.settings, { render, onAction, welcomeDialog, infoSheet });
})(window);
