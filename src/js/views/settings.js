/* 设定：外观、字体、分类、应用锁、云账户、备份导出、关于 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.views.settings = BX.views.settings || {};
  const { escapeHtml: esc } = BX.util;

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
    // Update handwriting font variable if user chose a specific body font override
    root.setProperty('--hand', ['banxia', 'yuan', 'grass', 'xiao'].includes(s.font) ? f.css : "'Ma Shan Zheng','Long Cang','STKaiti','KaiTi',cursive");
  }
  BX.applyTheme = applyTheme;

  function render(container, params) {
    const s = BX.store.settings();
    const th = BX.util.themeById(s.theme);
    const f = BX.util.fontById(s.font);
    const section = params && params.section;

    let html = BX.topbar({ title: '设定', plain: true, sprout: false, actions: [{ act: 'beta', label: '关于', icon: BX.icon('info'), green: true }] });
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
        <span class="row-title">日记字体</span><span class="row-val">${esc(f.name)} ${BX.icon('next', '')}</span>
      </div>
      <div class="list-row clickable" data-act="fontSize">
        <span class="row-title">字体大小</span><span class="row-val">${Math.round((s.fontSize || 1) * 100)}% ${BX.icon('next', '')}</span>
      </div>
    </div>`;

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">内容与隐私</div>
      <div class="list-row clickable" data-act="categories"><span class="row-title">🏷 分类管理</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="lock"><span class="row-title">🔒 应用锁</span><span class="row-val">${s.appLockPin ? '已开启' : '未开启'} ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="export"><span class="row-title">📤 导出 / 备份</span><span class="row-val">TXT · JSON ${BX.icon('next', '')}</span></div>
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

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">云端账户（可选）</div>
      <div class="list-row">
        <span class="row-title">一  键  备  份  同  步</span>
        <button class="switch ${s.autoSync ? 'on' : ''}" data-act="autoSync" aria-label="自动同步"></button>
      </div>
      <div class="text-xs muted" style="padding:0 2px">默认纯本地离线运行，数据只保存在本机。云端账户仅供高级同步使用。</div>
      <div class="list-row clickable" data-act="cloud" style="margin-top:6px"><span class="row-title">${s.cloudUser ? '☁ 已连接：' + esc(s.cloudUser) : '登录半夏账户'}</span><span class="row-val">${BX.icon('next', '')}</span></div>
    </div>`;

    html += `<div class="card">
      <div style="font-weight:600;font-size:16px;margin-bottom:6px">关于半夏日记</div>
      <div class="list-row clickable" data-act="agreement"><span class="row-title">《用户协议》</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="privacy"><span class="row-title">《隐私政策》</span><span class="row-val">${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="about"><span class="row-title">关于开源版</span><span class="row-val">v1.0.1 ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="checkUpdate"><span class="row-title">检查更新</span><span class="row-val">已是最新版本 ${BX.icon('next', '')}</span></div>
      <div class="list-row clickable" data-act="reset" style="color:var(--danger)"><span class="row-title">恢复示例数据</span><span class="row-val">${BX.icon('next', '')}</span></div>
    </div>`;
    html += `<div class="center muted text-xs" style="padding:18px 0 6px">🌸 提笔时光，温存常在<br>开源免费复刻 · 数据属于你自己</div>`;
    html += '</div>';
    container.innerHTML = html;
  }

  function themeSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>🎨 主题配色</h3>
      ${BX.const.THEMES.map(t => `<div class="theme-option ${s.theme === t.id ? 'active' : ''}" data-theme="${t.id}">
        <span class="theme-swatch" style="background:${esc(t.primary)}"></span>
        <div class="t-info"><div class="t-name">${esc(t.name)}</div><div class="t-desc">${esc(t.desc)}</div></div>
        ${s.theme === t.id ? BX.icon('check') : ''}
      </div>`).join('')}
      <div id="customColorBox" style="${s.theme === 'custom' ? '' : 'display:none'}">
        <div class="divider"></div>
        <div class="row-between mb-8"><span class="text-sm">自定义颜色</span></div>
        <div style="display:flex;gap:12px;align-items:center">
          <label class="text-xs muted">背景<input type="color" class="color-input" id="ccBg" value="${esc(s.customColors.bg)}" /></label>
          <label class="text-xs muted">主色<input type="color" class="color-input" id="ccPrimary" value="${esc(s.customColors.primary)}" /></label>
          <label class="text-xs muted">文字<input type="color" class="color-input" id="ccInk" value="${esc(s.customColors.ink)}" /></label>
          <button class="btn sm" style="margin-left:auto" data-act="saveCustom">保存并使用</button>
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
        <div class="t-info"><div class="t-name" style="font-family:${f.css}">${esc(f.name)} · 半夏日记</div><div class="t-desc">${esc(f.desc)}</div></div>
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

  function exportSheet() {
    BX.overlay(`
      <h3>导出日记</h3>
      <p style="text-align:center;font-size:12.5px">日期、图片、正文、标签、品牌\n所有数据可离线保存，随时找回</p>
      <div class="list-row clickable" data-exp="backup"><span class="row-title">💾 创建本地备份</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-exp="txt"><span class="row-title">📄 导出 TXT 文本</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-exp="json"><span class="row-title">🗂 完整备份 JSON</span><span class="row-val">${BX.icon('download')}</span></div>
      <div class="list-row clickable" data-exp="print"><span class="row-title">🖨 打印 / 保存 PDF</span><span class="row-val">${BX.icon('download')}</span></div>
    `).addEventListener('click', e => {
      const k = e.target.closest('[data-exp]')?.dataset.exp;
      if (!k) return;
      BX.closeOverlay();
      const day = BX.util.nowKey();
      if (k === 'backup') { BX.toast(BX.store.backup() ? '备份已完成 💾' : '备份失败：存储空间不足'); BX.app.render(); }
      else if (k === 'txt') { BX.downloadFile(`半夏日记-${day}.txt`, BX.store.exportTXT()); BX.toast('TXT 已导出'); }
      else if (k === 'json') { BX.downloadFile(`半夏日记-备份-${day}.json`, BX.store.exportJSON(), 'application/json'); BX.toast('完整备份已导出'); }
      else if (k === 'print') {
        const w = window.open('', '_blank');
        if (w) {
          w.document.write(`<meta charset="utf-8"><title>半夏日记</title><style>body{font-family:serif;max-width:720px;margin:36px auto;line-height:1.9;color:#2B3A29}h1{font-size:22px}article{border-bottom:1px solid #eee;padding:16px 0}.m{color:#7A9A71;font-size:13px}img{max-width:100%}</style><h1>🌿 半夏日记</h1>` +
            BX.store.allDiaries().map(d => `<article><div class="m">${esc(BX.util.formatDateCN(d.date, true))} ${esc(d.time)} · ${BX.util.moodById(d.mood).label} · ${BX.util.weatherById(d.weather).label}</div><p>${esc(d.content).replace(/\n/g, '<br>')}</p>${(d.images || []).map(s => `<img src="${esc(s)}"/>`).join('')}</article>`).join('') + '</body>');
          w.document.close(); setTimeout(() => w.print(), 300);
        } else BX.toast('请允许弹窗以打印 PDF');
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
        BX.downloadFile(`半夏日记-备份-${BX.util.nowKey()}.json`, BX.store.exportJSON(), 'application/json');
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
      agreement: ['《用户协议》', '欢迎使用半夏日记开源复刻版。\n\n1. 本软件为社区独立复刻实现，所有日记数据默认存储在您的设备本地。\n2. 您对自己的日记内容负全部责任，请妥善备份。\n3. 开源软件按「现状」提供，不附带任何明示或暗示担保。\n4. 如选择连接云端账户，请自行了解对应服务条款。'],
      privacy: ['《隐私政策》', '我们重视你的私密时光。\n\n1. 日记数据默认仅保存在浏览器/设备本地存储，不上传任何服务器。\n2. 图片在你选择后于本地压缩，不会离开设备。\n3. 「AI 润色」默认在本地执行，不发送正文到网络。\n4. 云端同步为可选功能，仅在主动开启后才会联网。\n5. 你可以随时导出全部数据或清空本地存储。'],
      about: ['关于开源版', '🌿 半夏日记 · 提笔留念\n\n本版本为干净重写的开源复刻，参考公开界面视觉与功能结构独立实现，不含原应用任何专有代码或二进制。\n\n愿每个人都能轻松、免费地记录生活。'],
      beta: ['🌱 半夏日记', '🌸 提笔时光，温存常在\n\n开源免费复刻版 v1.0.1\n\n一切数据，皆属于你。']
    };
    const [title, body] = map[kind] || map.about;
    BX.overlay(`<h3>${esc(title)}</h3><p>${esc(body)}</p><div class="dialog-actions"><button class="btn" data-a="ok">我知道了</button></div>`, { center: true })
      .addEventListener('click', e => { if (e.target.closest('[data-a="ok"]')) BX.closeOverlay(); });
  }

  function welcomeDialog() {
    BX.overlay(`
      <div class="center" style="font-size:40px">🌿</div>
      <h3 style="font-family:var(--hand);font-size:28px;margin:6px 0">欢迎使用半夏日记</h3>
      <p style="text-align:center">🌱 种下半夏，开始属于您的高保真离线手账之旅<br><br>在使用前，请您知悉：\n1. 日记数据默认存储在您的设备本地。\n2. 云端同步为可选功能，需自行开启。\n3. 我们不会收集您的隐私信息。\n\n完整条款请阅读设定中的《隐私政策》和《用户协议》。</p>
      <button class="btn block hand" data-a="start">同意并继续</button>
    `, { center: true }).addEventListener('click', e => {
      if (e.target.closest('[data-a="start"]')) { BX.store.updateSettings({ onboarded: true }); BX.closeOverlay(); }
    });
  }

  function cloudSheet() {
    const s = BX.store.settings();
    BX.overlay(`
      <h3>☁ 云端账户（可选）</h3>
      <p style="text-align:center;font-size:12.5px">默认纯离线使用。如需多端同步，可在此连接自建的半夏兼容服务端 API。</p>
      <div class="field-group"><label>服务端地址</label><input class="input" id="apiBase" value="${esc(s.apiBase || BX.const.API_BASE)}" /></div>
      <div class="field-group"><label>用户名 / 邮箱</label><input class="input" id="cloudUser" value="${esc(s.cloudUser || '')}" /></div>
      <div class="field-group"><label>密码</label><input class="input" id="cloudPass" type="password" /></div>
      <div class="dialog-actions"><button class="btn ghost" data-a="cancel">取消</button><button class="btn" data-a="connect">${s.cloudUser ? '退出登录' : '连接'}</button></div>
    `).addEventListener('click', async e => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (a === 'cancel') BX.closeOverlay();
      if (a === 'connect') {
        if (s.cloudUser) { BX.store.updateSettings({ cloudUser: '', autoSync: false }); BX.closeOverlay(); BX.toast('已退出云端账户，仍可离线使用'); BX.app.render(); return; }
        const base = document.getElementById('apiBase').value.trim().replace(/\/$/, '');
        const user = document.getElementById('cloudUser').value.trim();
        const pass = document.getElementById('cloudPass').value;
        if (!user || !pass) { BX.toast('请填写账户与密码'); return; }
        BX.closeOverlay();
        BX.toast('云端连接需可用服务端，当前保持本地离线');
        BX.store.updateSettings({ apiBase: base, cloudUser: '' });
        BX.app.render();
      }
    });
  }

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
    else if (act === 'autoSync') { BX.store.updateSettings({ autoSync: !BX.store.settings().autoSync }); BX.toast('本地优先：自动同步暂未连接云端'); BX.app.render(); }
    else if (act === 'cloud') cloudSheet();
    else if (act === 'agreement' || act === 'privacy' || act === 'about' || act === 'beta') infoSheet(act === 'beta' ? 'beta' : act);
    else if (act === 'palette') themeSheet();
    else if (act === 'checkUpdate') BX.toast('已是最新版本');
    else if (act === 'reset') BX.confirm('恢复示例数据', '将清空当前所有日记并恢复示例内容，确定继续吗？', () => { BX.store.resetDemo(); applyTheme(); BX.toast('已恢复示例数据'); BX.app.render(); }, { danger: true, okText: '重置' });
  }
  BX.views.settings = Object.assign(BX.views.settings, { render, onAction, welcomeDialog, infoSheet });
})(window);
