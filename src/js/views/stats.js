/* 情绪温度计 */
(function (global) {
  'use strict';
  const BX = global.BX || (global.BX = {});
  BX.views = BX.views || {};
  BX.viewState = BX.viewState || {};
  const S = BX.viewState.stats = {};
  const { escapeHtml: esc } = BX.util;

  function donutSVG(moods, total) {
    const size = 132, r = 46, c = 2 * Math.PI * r;
    let offset = 0;
    const segs = moods.filter(m => m.count > 0).map(m => {
      const frac = m.count / total;
      const len = frac * c;
      const seg = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${m.color}" stroke-width="22"
        stroke-dasharray="${len.toFixed(2)} ${(c - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${size / 2} ${size / 2})" />`;
      offset += len;
      return seg;
    }).join('');
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      ${total ? segs : `<circle cx="66" cy="66" r="46" fill="none" stroke="#EFEFEA" stroke-width="22"/>`}
      ${moods.filter(m => m.count > 0).map(m => {
        const pct = Math.round(m.count / total * 100);
        // label placed at segment midpoint
        const idx = moods.indexOf(m);
        const prior = moods.slice(0, idx).filter(x => x.count > 0).reduce((a, x) => a + x.count / total, 0);
        const ang = (-90 + (prior + (m.count / total) / 2) * 360) * Math.PI / 180;
        const x = 66 + Math.cos(ang) * r, y = 66 + Math.sin(ang) * r;
        return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="11" font-weight="700">${pct}%</text>`;
      }).join('')}
    </svg>`;
  }

  function lineSVG(list) {
    const pts = [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(-10);
    if (!pts.length) return `<div class="center muted text-sm" style="padding:30px 0">还没有情绪记录</div>`;
    const W = 320, H = 165, padX = 26, padY = 20;
    const scores = pts.map(d => BX.util.moodById(d.mood).score);
    const mapY = v => padY + (5 - v) / 4 * (H - padY * 2);
    const stepX = pts.length > 1 ? (W - padX * 2) / (pts.length - 1) : 0;
    const coords = pts.map((d, i) => [padX + i * stepX, mapY(scores[i])]);
    const path = coords.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const area = `${path} L${coords[coords.length - 1][0].toFixed(1)},${H - padY} L${coords[0][0].toFixed(1)},${H - padY} Z`;
    return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}">
      <defs><linearGradient id="bxArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7A9A71" stop-opacity=".22"/><stop offset="1" stop-color="#7A9A71" stop-opacity="0"/></linearGradient></defs>
      ${[5, 3, 1].map(v => `<line x1="${padX}" y1="${mapY(v)}" x2="${W - padX}" y2="${mapY(v)}" stroke="#EFEFEA" stroke-width="1"/>`).join('')}
      <text x="2" y="${mapY(5) + 4}" font-size="10" fill="#8A908A">狂喜</text>
      <text x="2" y="${mapY(3) + 4}" font-size="10" fill="#8A908A">开心</text>
      <text x="2" y="${mapY(1) + 4}" font-size="10" fill="#8A908A">阴郁</text>
      <path d="${area}" fill="url(#bxArea)"/>
      <path d="${path}" fill="none" stroke="#7A9A71" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      ${coords.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="5" fill="#fff" stroke="#7A9A71" stroke-width="2.2"/>`).join('')}
      ${pts.map((d, i) => `<text x="${coords[i][0].toFixed(1)}" y="${H - 3}" text-anchor="middle" font-size="9" fill="#8A908A">${d.date.slice(5).replace('-', '/')}</text>`).join('')}
    </svg>`;
  }

  function render(container) {
    const now = new Date();
    if (S.y == null) { S.y = now.getFullYear(); S.m = now.getMonth(); }
    const st = BX.store.monthStats(S.y, S.m);
    const streak = BX.store.streakDays();
    const suggestion = st.topMood && st.count ? (st.topMood.suggestions[0] || '') : '开始写日记，这里将展示你的写作统计';
    const totalMoods = st.moods.reduce((a, m) => a + m.count, 0);

    let html = BX.topbar({ back: true, plain: true, title: '情绪温度计', sprout: false });
    html += `<div class="card stats-summary">
      <div class="stats-month-nav">
        <button class="icon-btn" data-act="prev" aria-label="上个月">${BX.icon('prev')}</button>
        <div class="m">${S.y}年${S.m + 1}月</div>
        <button class="icon-btn" data-act="next" aria-label="下个月">${BX.icon('next')}</button>
      </div>
      <div class="stats-metrics">
        <span>☰ <b>${st.count}</b> 篇</span>
        <span style="color:var(--primary-deep)">Tt <b>${st.totalChars}</b> 字</span>
        <span>🔥 连写 <b>${streak}</b> 天</span>
      </div>
      <div class="stats-top-mood">${st.count && st.topMood ? `${st.topMood.emoji} 本月高频心情: ${st.topMood.label}` : '🌱 本月还没有记录'}</div>
      <div class="stats-suggestion">${esc(suggestion)}</div>
    </div>`;

    html += `<div class="card" style="margin:0 16px 14px">
      <div style="font-size:17px;font-weight:600;display:flex;align-items:center;gap:8px">${BX.icon('pie', '')} 心情分布比例</div>
      <div class="donut-wrap">
        ${donutSVG(st.moods, totalMoods)}
        <div class="donut-legend">${st.moods.map(m => `<div class="row">
          <span class="dot" style="background:${m.color}"></span><span>${m.icon || m.emoji}</span><span>${m.label}</span>
          <span class="cnt">${m.count} 次</span>
        </div>`).join('')}</div>
      </div>
    </div>`;

    html += `<div class="card" style="margin:0 16px 14px">
      <div style="font-size:17px;font-weight:600;display:flex;align-items:center;gap:8px">📈 情绪波形走势</div>
      <div class="chart-sub">记录每月的情绪走势，看清心灵晴雨表</div>
      ${lineSVG(st.list)}
    </div>`;

    if (st.tags.length) {
      html += `<div class="card" style="margin:0 16px 14px">
        <div style="font-size:17px;font-weight:600;margin-bottom:10px">🏷 标签统计</div>
        ${st.tags.slice(0, 8).map(([t, n]) => `<div class="list-row"><span class="row-title">#${esc(t)}</span><span class="row-val">${n} 次</span></div>`).join('')}
      </div>`;
    }
    container.innerHTML = html;
  }

  function onAction(act) {
    if (act === 'prev') { S.m--; if (S.m < 0) { S.m = 11; S.y--; } BX.app.render(); }
    else if (act === 'next') { S.m++; if (S.m > 11) { S.m = 0; S.y++; } BX.app.render(); }
  }
  BX.views.stats = { render, onAction };
})(window);
