/* 日记编辑 / 新建 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  const { escapeHtml: esc, nowKey, nowTime, countChars } = BX.util;
  const E = BX.viewState.editor = {};

  function init(params) {
    const d = params.id ? BX.store.getDiary(params.id) : null;
    E.id = d ? d.id : null;
    E.date = d ? d.date : (params && params.date ? params.date : nowKey());
    E.time = d ? d.time : nowTime();
    E.content = d ? d.content : '';
    E.mood = d ? d.mood : 'happy';
    E.weather = d ? d.weather : 'cloudy';
    E.category = d ? d.category : (BX.store.settings().lastCategory || '日常');
    E.tags = d ? [...(d.tags || [])] : [];
    E.location = d ? (d.location || '') : '';
    E.images = d ? [...(d.images || [])] : [];
    E.tagInput = '';
  }

  function render(container, params) {
    const key = (params && params.id) || (params && params.date) || 'new';
    if (E._forKey !== key) { init(params); E._forKey = key; }
    let html = BX.topbar({
      back: true, plain: true, title: E.id ? '编辑日记' : '写日记', sprout: false,
      actions: [{ act: 'ai', label: 'AI 优化', icon: BX.icon('sparkle'), green: true }]
    });
    html += `<div class="editor-wrap">
      <div class="date-time-row">
        <div><div class="field-label">日期</div><input type="date" class="input" id="edDate" value="${esc(E.date)}" /></div>
        <div><div class="field-label">时间</div><input type="time" class="input" id="edTime" value="${esc(E.time)}" /></div>
      </div>
      <div class="field-label"><span>今天的心情</span><span class="green">${BX.util.moodById(E.mood).emoji} ${BX.util.moodById(E.mood).label}</span></div>
      <div class="choice-row" id="edMoods">
        ${BX.const.MOODS.map(m => `<button class="choice ${E.mood === m.id ? 'active' : ''}" data-mood="${m.id}">${m.emoji} ${m.label}</button>`).join('')}
      </div>
      <div class="field-label"><span>天气</span></div>
      <div class="choice-row" id="edWeathers">
        ${BX.const.WEATHERS.map(w => `<button class="choice ${E.weather === w.id ? 'active' : ''}" data-weather="${w.id}">${w.emoji} ${w.label}</button>`).join('')}
      </div>
      <div class="field-label"><span>正文</span><span id="edCount">约 ${countChars(E.content)} 字</span></div>
      <textarea class="textarea editor-textarea" id="edContent" placeholder="今天发生了什么有趣的事？记录下这一刻吧...">${esc(E.content)}</textarea>
      <div class="field-label"><span>图片</span><span>最多 9 张</span></div>
      <div class="editor-images" id="edImages">
        ${E.images.map((src, i) => `<div class="editor-image"><img src="${esc(src)}" alt="图片 ${i + 1}" /><button class="rm" data-rmimg="${i}" aria-label="移除">×</button></div>`).join('')}
        ${E.images.length < 9 ? `<label class="add-image" for="edFile">${BX.icon('image')}<span>添加图片</span></label>` : ''}
      </div>
      <input type="file" id="edFile" accept="image/*" multiple hidden />
      <div class="field-label"><span>分类</span></div>
      <div class="choice-row" id="edCats">
        ${BX.store.allCategories().map(c => `<button class="choice ${E.category === c.name ? 'active' : ''}" data-cat="${esc(c.name)}">${esc(c.name)}</button>`).join('')}
      </div>
      <div class="field-label"><span>标签</span><span class="muted">回车添加</span></div>
      <input class="input" id="edTagInput" placeholder="输入标签后按回车，如：散步、晚风" value="${esc(E.tagInput)}" />
      ${E.tags.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${E.tags.map((t, i) => `<span class="tag-chip pointer" data-rmtag="${i}">#${esc(t)} ×</span>`).join('')}</div>` : ''}
      <div class="field-label"><span>位置</span></div>
      <input class="input" id="edLocation" placeholder="选择位置 / 记录地点（选填）" value="${esc(E.location)}" />
      <div style="display:flex;gap:10px;margin-top:24px">
        <button class="btn ghost" style="flex:1" data-act="ai">${BX.icon('sparkle')} AI 润色</button>
        <button class="btn" style="flex:2" data-act="save">保存日记</button>
      </div>
    </div>`;
    container.innerHTML = html;

    container.querySelector('#edContent').addEventListener('input', e => {
      E.content = e.target.value;
      document.getElementById('edCount').textContent = `约 ${countChars(E.content)} 字`;
    });
    container.querySelector('#edDate').addEventListener('change', e => { E.date = e.target.value; });
    container.querySelector('#edTime').addEventListener('change', e => { E.time = e.target.value; });
    container.querySelector('#edTagInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = e.target.value.trim().replace(/^#/, '');
        if (v && !E.tags.includes(v) && E.tags.length < 8) { E.tags.push(v); E.tagInput = ''; BX.app.render(); document.getElementById('edTagInput')?.focus(); }
      } else E.tagInput = e.target.value;
    });
    container.querySelector('#edLocation').addEventListener('input', e => { E.location = e.target.value; });
    container.querySelector('#edFile').addEventListener('change', e => {
      const files = [...e.target.files];
      if (!files.length) return;
      const room = 9 - E.images.length;
      if (files.length > room) BX.toast('最多只能添加 9 张图片');
      Promise.all(files.slice(0, room).map(f => BX.store.compressImage(f)))
        .then(data => { E.images.push(...data); BX.app.render(); })
        .catch(() => BX.toast('选择图片失败，请重试'));
    });
  }

  function localPolish(text) {
    let t = text.trim();
    if (!t) return t;
    // 轻量本地润色：规范标点、补齐结尾、增添温柔语感（不联网、不泄露隐私）
    t = t.replace(/([^\n。！？.!?])\s*$/, '$1。');
    t = t.replace(/\s+/g, ' ').replace(/ ,/g, '，').replace(/ \./g, '。');
    if (!/[。！？]$/.test(t)) t += '。';
    return t;
  }

  function onAction(act, el) {
    if (act === 'ai') {
      if (!E.content.trim()) { BX.toast('提笔忘字，正文不能为空哦 ✍️'); return; }
      const polished = localPolish(E.content);
      if (polished === E.content) { BX.toast('这段文字已经很温柔了 ✨'); return; }
      BX.overlay(`
        <h3>✨ AI 优化建议</h3>
        <p style="background:#F7F8F4;border-radius:12px;padding:12px;margin-bottom:10px">${esc(E.content)}</p>
        <p style="background:#EBF2E8;border-radius:12px;padding:12px;color:var(--ink)">${esc(polished)}</p>
        <div class="dialog-actions"><button class="btn ghost" data-a="cancel">保留原文</button><button class="btn" data-a="apply">采用建议</button></div>
      `, { center: true }).addEventListener('click', ev => {
        const a = ev.target.closest('[data-a]')?.dataset.a;
        if (a === 'cancel') BX.closeOverlay();
        if (a === 'apply') { E.content = polished; BX.closeOverlay(); BX.app.render(); BX.toast('已应用润色建议 ✨'); }
      });
    } else if (act === 'save') {
      if (!E.content.trim()) { BX.toast('提笔忘字，正文不能为空哦 ✍️'); return; }
      const pendingTag = (document.getElementById('edTagInput')?.value || E.tagInput || '').trim().replace(/^#/, '');
      if (pendingTag && !E.tags.includes(pendingTag) && E.tags.length < 8) E.tags.push(pendingTag);
      const d = {
        id: E.id || undefined, date: E.date || nowKey(), time: E.time || nowTime(),
        content: E.content.trim(), mood: E.mood, weather: E.weather,
        category: E.category, tags: E.tags, location: (document.getElementById('edLocation')?.value || E.location || '').trim(), images: E.images
      };
      BX.store.saveDiary(d);
      BX.store.updateSettings({ lastCategory: E.category });
      BX.toast(E.id ? '日记已更新 🌿' : '已记下此刻 🌿');
      BX.app.back();
    }
  }

  function onSelect(el) {
    if (el.dataset.mood) { E.mood = el.dataset.mood; BX.app.render(); }
    else if (el.dataset.weather) { E.weather = el.dataset.weather; BX.app.render(); }
    else if (el.dataset.cat) { E.category = el.dataset.cat; BX.app.render(); }
    else if (el.dataset.rmimg != null) { E.images.splice(Number(el.dataset.rmimg), 1); BX.app.render(); }
    else if (el.dataset.rmtag != null) { E.tags.splice(Number(el.dataset.rmtag), 1); BX.app.render(); }
  }
  BX.views.editor = { render, onAction, onSelect };
})(window);
