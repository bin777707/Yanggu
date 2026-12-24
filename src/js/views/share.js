/* 分享卡片：模板选择 + 实时预览 + 导出 PNG */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const SH = BX.viewState.share = {};
  const { escapeHtml: esc, formatDateCN, moodById, weatherById } = BX.util;

  function render(container, params) {
    const d = BX.store.getDiary(params.id);
    if (!d) { container.innerHTML = BX.topbar({ back: true }) + BX.empty('🍃', '日记不存在'); return; }
    SH.id = d.id;
    if (!SH.tpl) SH.tpl = 'classic';
    const tpl = BX.const.SHARE_TEMPLATES.find(t => t.id === SH.tpl);
    const m = moodById(d.mood), w = weatherById(d.weather);

    let html = BX.topbar({ back: true, plain: true, title: '分享卡片', sprout: false,
      actions: [{ act: 'download', label: '保存图片', icon: BX.icon('download'), green: true }] });
    html += `<div class="subpage">
      <div class="card" style="padding:12px;margin-bottom:14px">
        <div class="field-label" style="margin:2px 4px 8px">选择分享卡片模板</div>
        <div class="choice-row" style="padding:0 4px 4px">
          ${BX.const.SHARE_TEMPLATES.map(t => `<button class="choice ${SH.tpl === t.id ? 'active' : ''}" data-act="tpl" data-tpl="${t.id}">${esc(t.name)}</button>`).join('')}
        </div>
        <div class="text-xs muted" style="padding:6px 4px 0">${esc(tpl.desc)}</div>
      </div>
      <div class="share-card-preview ${tpl.cls}" id="sharePreview" style="min-height:360px">
        <div>
          <div class="sc-date">${esc(formatDateCN(d.date, true))}</div>
          <div style="font-size:13px;margin:6px 0 0">${m.emoji} ${m.label} · ${w.emoji} ${w.label}${d.location ? ' · ' + esc(d.location) : ''}</div>
        </div>
        <div class="sc-body" style="flex:1;margin:18px 0;${tpl.id === 'letter' ? 'font-family:var(--hand);font-size:19px;text-align:center' : ''}">${esc(d.content)}</div>
        ${d.images && d.images.length && tpl.id !== 'minimal' ? `<img class="sc-img" src="${esc(d.images[0])}" alt="" />` : ''}
        <div class="sc-footer"><span>${(d.tags || []).map(t => '#' + esc(t)).join(' ') || '#记录生活'}</span><span>${BX.const.SLOGAN}</span></div>
      </div>
      <div style="display:flex;gap:10px;margin-top:16px">
        <button class="btn ghost" style="flex:1" data-act="copy">复制文字</button>
        <button class="btn" style="flex:2" data-act="download">${BX.icon('download')} 保存卡片 PNG</button>
      </div>
    </div>`;
    container.innerHTML = html;
  }

  function renderToCanvas(d, tplId) {
    const W = 750, H = 1120;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    const bg = tplId === 'letter' ? '#FDF8EE' : tplId === 'scrap' ? '#F3F7F0' : tplId === 'minimal' || tplId === 'mono' ? '#FFFFFF' : '#F7F4EA';
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = tplId === 'mono' ? '#DCDCDC' : '#E3E7DE'; ctx.lineWidth = 2; ctx.strokeRect(26, 26, W - 52, H - 52);
    if (tplId === 'mono') ctx.filter = 'grayscale(1)';
    const m = moodById(d.mood), w = weatherById(d.weather);
    ctx.fillStyle = tplId === 'mono' ? '#222222' : '#5C7D55';
    ctx.font = '34px "Ma Shan Zheng", "STKaiti", serif';
    ctx.fillText(formatDateCN(d.date, true), 64, 110);
    ctx.fillStyle = '#8A908A';
    ctx.font = '22px "Noto Sans SC", sans-serif';
    ctx.fillText(`${m.emoji} ${m.label}  ·  ${w.emoji} ${w.label}`, 64, 155);

    let y = 215;
    if (d.images && d.images.length && tplId !== 'minimal') {
      return new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const maxH = 380;
          const ratio = Math.min((W - 128) / img.width, maxH / img.height);
          const dw = img.width * ratio, dh = img.height * ratio;
          ctx.save();
          ctx.beginPath(); ctx.roundRect(64, y, dw, dh, 16); ctx.clip();
          ctx.drawImage(img, 64, y, dw, dh); ctx.restore();
          drawText(d, ctx, y + dh + 70, tplId);
          resolve(cv);
        };
        img.onerror = () => { drawText(d, ctx, y, tplId); resolve(cv); };
        img.src = d.images[0];
      });
    }
    drawText(d, ctx, y, tplId);
    return Promise.resolve(cv);

    function drawText(diary, c, startY, tpl) {
      const isLetter = tpl === 'letter';
      c.fillStyle = tpl === 'mono' ? '#222222' : '#2B3A29';
      c.font = isLetter ? '32px "Ma Shan Zheng","STKaiti",serif' : '26px "Noto Sans SC",sans-serif';
      c.textAlign = isLetter ? 'center' : 'left';
      const x = isLetter ? W / 2 : 64;
      const maxW = W - 128;
      const lineH = isLetter ? 56 : 48;
      let yy = startY;
      const paras = (diary.content || '').split('\n');
      paras.forEach(p => {
        let line = '';
        for (const ch of p) {
          if (c.measureText(line + ch).width > maxW) { c.fillText(line, x, yy); yy += lineH; line = ch; }
          else line += ch;
        }
        c.fillText(line, x, yy); yy += lineH;
      });
      c.textAlign = 'left';
      c.fillStyle = tpl === 'mono' ? '#555555' : '#7A9A72';
      c.font = '22px "Noto Sans SC",sans-serif';
      c.fillText((diary.tags || []).map(t => '#' + t).join(' '), 64, H - 78);
      c.fillStyle = '#8A908A';
      c.textAlign = 'right';
      c.fillText(BX.const.SLOGAN, W - 64, H - 78);
      c.textAlign = 'left';
    }
  }

  function onAction(act, el) {
    const d = BX.store.getDiary(SH.id);
    if (!d) return;
    if (act === 'tpl') { SH.tpl = el.dataset.tpl; BX.app.render(); }
    else if (act === 'copy') {
      const text = `${formatDateCN(d.date, true)}\n${d.content}\n—— ${BX.const.SLOGAN}`;
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => BX.toast('已复制到剪贴板'));
      else BX.toast('当前环境不支持剪贴板');
    } else if (act === 'download') {
      BX.toast('正在生成卡片...');
      renderToCanvas(d, SH.tpl).then(cv => {
        cv.toBlob(blob => { BX.downloadFile(`書憶-${d.date}.png`, blob, 'image/png'); BX.toast('分享卡片已保存 ✨'); });
      });
    }
  }
  BX.views.share = { render, onAction };
})(window);
