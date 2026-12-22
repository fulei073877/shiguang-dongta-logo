/* 单文件动态 SVG 组装（CSS + SMIL 双引擎，与 Python 版效果一致） */
(function (global) {
  'use strict';

  const ICON_SIZE = 222.24, ICON_X = 17.0, ICON_Y = 17.87;
  const ICON_CX = ICON_X + ICON_SIZE / 2.0;
  const ICON_CY = ICON_Y + ICON_SIZE / 2.0;
  const VB_HEIGHT = 257.75;
  const BG_STYLES = ['ripple-orbit', 'starburst', 'particles', 'dual-ring',
    'concentric', 'orbit-dots', 'cross-flare', 'hex-frame', 'none'];
  const FX_OPTIONS = ['blue-flash', 'glow', 'float-in', 'ink-bloom', 'ink-shadow', 'color-sweep'];
  const DECO_OPTIONS = ['dot', 'top-rays', 'route', 'sparkles', 'sweep',
    'underline', 'frame', 'corner-marks'];
  const DOT_STYLES = ['plain', 'glow', 'pulse', 'none'];

  const f = n => Number(n).toFixed(2);
  const escapeXml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const has = (arr, k) => arr.indexOf(k) !== -1;

  async function composeSVG(params) {
    const icon_b64 = params.icon_b64;
    const text = String(params.text || '').trim();
    const fontFamily = params.fontFamily;
    const accent = params.accent || '#448AFF';
    const ink = params.ink || '#121826';
    const size_ratio = Number(params.size_ratio);
    const write_ms = Math.round(Number(params.write_ms));
    const total_ms = Math.round(Number(params.total_ms));
    const loop = !!params.loop;
    const preview = !!params.preview;
    let bg_style = params.bg_style || 'ripple-orbit';
    if (!has(BG_STYLES, bg_style)) throw new Error('未知背景光效：' + bg_style);
    let fx = (params.fx || []).filter(k => has(FX_OPTIONS, k));
    let deco = (params.deco || ['dot', 'top-rays', 'route']).filter(k => has(DECO_OPTIONS, k));
    let dot_style = params.dot_style;
    if (!dot_style) dot_style = has(deco, 'dot') ? 'glow' : 'none';
    if (!has(DOT_STYLES, dot_style)) throw new Error('未知中点样式：' + dot_style);
    deco = deco.filter(k => k !== 'dot');
    const use_sweep = has(deco, 'sweep') || has(fx, 'color-sweep');

    if (!text) throw new Error('文字不能为空');
    const parts_text = text.split(/[·•・]/);
    const chars = Array.from(text).filter(c => !'·•・'.includes(c));
    if (!chars.length) throw new Error('请至少输入一个文字');

    const rgb = global.InkEngine.hexToRgb(ink, [18, 24, 38]);
    const glyphs = {};
    for (const ch of chars) glyphs[ch] = global.InkEngine.measureGlyph(fontFamily, ch);
    const maxInkH = Math.max(...chars.map(ch => {
      const b = glyphs[ch].box;
      return b[3] - b[1];
    }));
    const SIZE = ICON_SIZE * size_ratio;
    const K = SIZE / maxInkH;
    const tracking = SIZE * 0.06;
    const dot_gap = SIZE * 0.92;

    let cursor = ICON_X + ICON_SIZE + 30.0;
    const positions = [];
    let dot_x = null;
    for (let gi = 0; gi < parts_text.length; gi++) {
      if (gi > 0 && dot_x === null) {
        dot_x = cursor + dot_gap / 2.0;
        cursor += dot_gap;
      }
      for (const ch of Array.from(parts_text[gi])) {
        if (/^\s$/.test(ch)) { cursor += SIZE * 0.3; continue; }
        positions.push([ch, cursor]);
        cursor += glyphs[ch].advance * K + tracking;
      }
    }
    cursor -= tracking;
    const vb_w = Math.max(cursor + 30.0, ICON_X + ICON_SIZE + SIZE * 1.6);
    const text_x0 = positions[0][1];
    const text_x1 = positions[positions.length - 1][1] +
      glyphs[positions[positions.length - 1][0]].advance * K;
    const cy0 = Math.min(...chars.map(ch => glyphs[ch].box[1]));
    const cy1 = Math.max(...chars.map(ch => glyphs[ch].box[3]));
    const baseline = ICON_CY + (global.InkEngine.BASE_Y - (cy0 + cy1) / 2) * K;

    const seg_data = [];
    const all_segments = [];
    const warnings = [];
    let pending_medians = false;
    for (const [ch, x0] of positions) {
      const g = await global.InkEngine.buildSegments(fontFamily, rgb, ch, !preview);
      if (g.warning) {
        warnings.push(g.warning);
        if (g.warning.includes('无笔顺数据')) pending_medians = true;
      }
      const box = g.box;
      const ix = x0 - box[0] * K;
      const iy = ICON_CY - ((box[1] + box[3]) / 2) * K;
      seg_data.push([ix, iy, g.segments]);
      for (const s of g.segments) if (s) all_segments.push(s);
    }
    const N = all_segments.length;
    if (!N) throw new Error('未能生成任何笔画片段');

    const total_s = total_ms / 1000.0;
    const cycle_ms = loop ? total_ms + 1900 : total_ms;
    const cycle_s = cycle_ms / 1000.0;
    const state = loop ? 'infinite' : '1 forwards';
    const repeat = loop ? 'indefinite' : '1';
    const freeze = loop ? 'remove' : 'freeze';

    const smil_opacity = (values, keytimes, dur, begin) =>
      `<animate attributeName="opacity" values="${values}" keyTimes="${keytimes}" dur="${dur}" ` +
      `begin="${begin || '0s'}" repeatCount="${repeat}" fill="${freeze}"/>`;
    const smil_draw = (begin) => loop
      ? `<animate attributeName="stroke-dashoffset" values="1000;0;0;1000" ` +
        `keyTimes="0;${(write_ms / cycle_ms).toFixed(5)};0.818;1" dur="${cycle_s.toFixed(2)}s" repeatCount="indefinite"/>`
      : `<animate attributeName="stroke-dashoffset" values="1000;0;0" ` +
        `keyTimes="0;${(write_ms / total_ms).toFixed(5)};1" dur="${total_s.toFixed(2)}s" repeatCount="1" fill="freeze"/>`;

    const out = [];
    out.push('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
      `viewBox="0 0 ${f(vb_w)} ${VB_HEIGHT.toFixed(2)}" width="${f(vb_w)}" height="${VB_HEIGHT.toFixed(2)}" ` +
      'role="img" aria-labelledby="logo-title logo-desc">');
    out.push(`<title id="logo-title">${escapeXml(text)}</title>`);
    out.push(`<desc id="logo-desc">逐笔落墨书写动画动态标志：${escapeXml(text)}</desc>`);
    out.push('<defs>');

    // ---- filters ----
    if (['glow', 'ink-bloom', 'ink-shadow'].some(k => has(fx, k))) {
      const prims = [];
      let cur = 'SourceGraphic';
      if (has(fx, 'glow')) {
        prims.push('<feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="gBlur"/>');
        prims.push(`<feFlood flood-color="${accent}" flood-opacity="0.32" result="gTint"/>`);
        prims.push('<feComposite in="gTint" in2="gBlur" operator="in" result="gOnly"/>');
        prims.push(`<feMerge result="gMerged"><feMergeNode in="gOnly"/><feMergeNode in="${cur}"/></feMerge>`);
        cur = 'gMerged';
      }
      if (has(fx, 'ink-shadow')) {
        prims.push(`<feDropShadow in="${cur}" dx="0" dy="3" stdDeviation="2.4" flood-color="${accent}" flood-opacity="0.30" result="shadowed"/>`);
        cur = 'shadowed';
      }
      if (has(fx, 'ink-bloom')) {
        const bloom_ms = loop ? cycle_ms : total_ms;
        prims.push(`<feGaussianBlur in="${cur}" stdDeviation="0" result="bloom">` +
          `<animate attributeName="stdDeviation" values="2.8;2.8;0" ` +
          `keyTimes="0;${(write_ms * 0.35 / bloom_ms).toFixed(5)};1" ` +
          `dur="${(bloom_ms / 1000).toFixed(2)}s" repeatCount="${repeat}" fill="${freeze}"/>` +
          '</feGaussianBlur>');
      }
      out.push('<filter id="inkFx" x="-20%" y="-20%" width="140%" height="150%">' + prims.join('') + '</filter>');
    }
    if (has(fx, 'blue-flash')) {
      out.push('<filter id="tintAccent" x="-5%" y="-5%" width="110%" height="110%">' +
        `<feFlood flood-color="${accent}" result="c"/>` +
        '<feComposite in="c" in2="SourceGraphic" operator="in"/></filter>');
    }
    if (use_sweep) {
      const stops = has(fx, 'color-sweep')
        ? `<stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>` +
          `<stop offset="30%" stop-color="${accent}" stop-opacity="0.55"/>` +
          `<stop offset="50%" stop-color="#FFD166" stop-opacity="0.75"/>` +
          `<stop offset="65%" stop-color="#ffffff" stop-opacity="0.95"/>` +
          `<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>`
        : `<stop offset="0%" stop-color="#ffffff" stop-opacity="0"/>` +
          `<stop offset="48%" stop-color="${accent}" stop-opacity="0.55"/>` +
          `<stop offset="62%" stop-color="#ffffff" stop-opacity="0.92"/>` +
          `<stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>`;
      out.push('<linearGradient id="sweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">' + stops + '</linearGradient>');
    }

    // ---- CSS ----
    const dot_origin = dot_x === null ? vb_w : dot_x;
    out.push('<style>' +
      '.ink,.word-group,.deco-group,.icon{opacity:1;}' +
      `.accent{fill:none;stroke:${accent};stroke-width:4.5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1000 1002;stroke-dashoffset:0;}` +
      `.accent-thin{fill:none;stroke:${accent};stroke-width:3.6;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1000 1002;stroke-dashoffset:0;}` +
      `.icon{transform-origin:${f(ICON_CX)}px ${f(ICON_CY)}px;transform:none;}` +
      `.ripple{fill:none;stroke:${accent};stroke-width:3.6;opacity:0;transform-origin:${f(ICON_CX)}px ${f(ICON_CY)}px;transform:scale(1.17);}` +
      `.orbit{fill:none;stroke:${accent};stroke-width:4.4;stroke-linecap:round;stroke-dasharray:48 150;opacity:0;transform-origin:${f(ICON_CX)}px ${f(ICON_CY)}px;animation:orbit-once 3200ms linear 0ms ${state};}` +
      `.burst{fill:none;stroke:${accent};stroke-width:3.2;stroke-linecap:round;stroke-dasharray:1000 1002;stroke-dashoffset:0;opacity:0;}` +
      `.particle{fill:${accent};opacity:0;}` +
      `.ring2{fill:none;stroke:${accent};stroke-width:2.6;opacity:0;}` +
      `.sparkle{fill:none;stroke:${accent};stroke-width:2.2;stroke-linecap:round;opacity:0;}` +
      `.hexf{fill:none;stroke:${accent};stroke-width:2.6;stroke-linejoin:round;stroke-dasharray:1000 1002;stroke-dashoffset:0;opacity:0;}` +
      '.odots{opacity:0;}' +
      `.odots circle{fill:${accent};}` +
      `.accent-frame{fill:none;stroke:${accent};stroke-width:2;opacity:.55;}` +
      '.flash{opacity:0;filter:url(#tintAccent);pointer-events:none;}' +
      '.sweep{opacity:0;pointer-events:none;}' +
      `.dot{opacity:1;fill:${accent};transform-origin:${f(dot_origin)}px ${f(ICON_CY)}px;transform:scale(1);}` +
      `.dot-ring{fill:none;stroke:${accent};stroke-width:2.4;opacity:.48;transform-origin:${f(dot_origin)}px ${f(ICON_CY)}px;transform:scale(1);}` +
      '@keyframes draw-once{0%{stroke-dashoffset:1000;}' +
      (loop
        ? `${(write_ms / cycle_ms * 100).toFixed(3)}%,81.8%{stroke-dashoffset:0;}81.82%,100%{stroke-dashoffset:1000;}}`
        : `${(write_ms / total_ms * 100).toFixed(3)}%,100%{stroke-dashoffset:0;}}`)
    );

    let idx = 0;
    for (let i = 0; i < N; i++) {
      const start = i * write_ms / N;
      const p0 = start / cycle_ms * 100.0;
      const p1 = (start + 70) / cycle_ms * 100.0;
      let kf;
      if (loop) {
        kf = p0 < 0.001
          ? `0%{opacity:0;}${p1.toFixed(3)}%,81.8%{opacity:1;}81.82%,100%{opacity:0;}`
          : `0%,${p0.toFixed(3)}%{opacity:0;}${p1.toFixed(3)}%,81.8%{opacity:1;}81.82%,100%{opacity:0;}`;
      } else {
        const q0 = start / total_ms * 100.0, q1 = (start + 70) / total_ms * 100.0;
        kf = q0 < 0.001
          ? `0%{opacity:0;}${q1.toFixed(3)}%,100%{opacity:1;}`
          : `0%,${q0.toFixed(3)}%{opacity:0;}${q1.toFixed(3)}%,100%{opacity:1;}`;
      }
      const anims = [`land${i} ${cycle_ms.toFixed(0)}ms linear 0ms ${state}`];
      if (has(fx, 'float-in')) {
        anims.push(`float${i} 260ms cubic-bezier(.2,1,.3,1) ${start.toFixed(0)}ms 1 forwards`);
        out.push(`@keyframes float${i}{from{transform:translateY(5px);}to{transform:translateY(0);}}`);
      }
      out.push(`.s${i}{animation:${anims.join(',')};}@keyframes land${i}{${kf}}`);
      if (has(fx, 'blue-flash')) {
        const fp0 = start / cycle_ms * 100.0, fp1 = (start + 240) / cycle_ms * 100.0;
        const denom = loop ? cycle_ms : total_ms;
        out.push(`@keyframes flash${i}{0%,${fp0.toFixed(3)}%{opacity:0;}` +
          `${((start + 60) / denom * 100).toFixed(3)}%{opacity:.85;}` +
          `${((start + 240) / denom * 100).toFixed(3)}%,100%{opacity:0;}}`);
        out.push(`.f${i}{animation:flash${i} ${cycle_ms.toFixed(0)}ms linear 0ms ${state};}`);
      }
      idx++;
    }

    if (loop) {
      out.push(
        '@keyframes ripple-out{0%{opacity:0;transform:scale(.95);}14%{opacity:.88;transform:scale(1.01);}75%,100%{opacity:0;transform:scale(1.17);}}' +
        '@keyframes orbit-spin{from{opacity:.92;transform:rotate(0deg);}75%{opacity:.92;transform:rotate(300deg);}100%{opacity:0;transform:rotate(360deg);}}' +
        '.r1,.r2,.r3{animation:ripple-out 3600ms ease-out infinite;}.r2{animation-delay:1200ms;}.r3{animation-delay:2400ms;}' +
        '@keyframes burst-draw{0%{stroke-dashoffset:1000;opacity:0;}16%{opacity:.86;}45%{stroke-dashoffset:0;opacity:.86;}80%,100%{stroke-dashoffset:0;opacity:0;}}' +
        '@keyframes ring-pulse{0%{opacity:.72;transform:scale(.94);}50%{opacity:.22;transform:scale(1.16);}100%{opacity:.72;transform:scale(.94);}}' +
        '@keyframes particle-fade{0%,100%{opacity:0;}50%{opacity:.92;}}' +
        '@keyframes sparkle-blink{0%,100%{opacity:0;}25%{opacity:.9;}50%{opacity:0;}75%{opacity:.75;}}' +
        '@keyframes dot-cycle{0%,25%{opacity:0;transform:scale(0);}30%{opacity:1;transform:scale(1.35);}34%,81.8%{opacity:1;transform:scale(1);}82%,100%{opacity:0;transform:scale(0);}}' +
        '@keyframes ring-cycle{0%,25%{opacity:0;transform:scale(.4);}30%{opacity:.62;transform:scale(1.15);}34%,81.8%{opacity:.48;transform:scale(1);}82%,100%{opacity:0;transform:scale(.4);}}' +
        '@keyframes sweep-move{0%{transform:translateX(0);opacity:0;}42%{opacity:0;}46%{opacity:.9;}56%{opacity:.9;}60%,100%{opacity:0;}}' +
        '@keyframes cc-pulse{0%{opacity:0;transform:scale(.86);}20%{opacity:.72;transform:scale(1);}65%,100%{opacity:0;transform:scale(1.18);}}' +
        '.cc1,.cc2,.cc3{animation:cc-pulse 3000ms ease-out infinite;}.cc2{animation-delay:1000ms;}.cc3{animation-delay:2000ms;}' +
        '@keyframes odots-on{0%,100%{opacity:.85;}}.odots{animation:odots-on 3200ms linear infinite;}'
      );
    } else {
      out.push(
        '@keyframes ripple-once{0%{opacity:0;transform:scale(.95);}12%{opacity:.88;transform:scale(1.01);}70%,100%{opacity:0;transform:scale(1.17);}}' +
        '@keyframes orbit-once{0%{opacity:.92;transform:rotate(0deg);}75%{opacity:.92;transform:rotate(300deg);}100%{opacity:0;transform:rotate(360deg);}}' +
        '.r1{animation:ripple-once 1800ms ease-out 0ms 1 forwards;}.r2{animation:ripple-once 1800ms ease-out 500ms 1 forwards;}.r3{animation:ripple-once 1800ms ease-out 1000ms 1 forwards;}' +
        '@keyframes burst-draw{0%{stroke-dashoffset:1000;opacity:0;}16%{opacity:.86;}45%{stroke-dashoffset:0;opacity:.86;}75%,100%{stroke-dashoffset:0;opacity:0;}}' +
        '@keyframes ring-pulse{0%{opacity:.72;transform:scale(.94);}50%{opacity:.22;transform:scale(1.16);}100%{opacity:0;transform:scale(1.16);}}' +
        '@keyframes particle-fade{0%,100%{opacity:0;}50%{opacity:.92;}}' +
        '@keyframes sparkle-blink{0%,100%{opacity:0;}25%{opacity:.9;}50%{opacity:0;}75%{opacity:.75;}}' +
        '@keyframes dot-once{0%,22%{opacity:0;transform:scale(0);}28%{opacity:1;transform:scale(1.35);}32%,100%{opacity:1;transform:scale(1);}}' +
        '@keyframes ring-once{0%,22%{opacity:0;transform:scale(.4);}28%{opacity:.62;transform:scale(1.15);}32%,100%{opacity:.48;transform:scale(1);}}' +
        '@keyframes sweep-move{0%{opacity:0;}15%{opacity:.9;}85%{opacity:.9;}100%{opacity:0;}}' +
        '@keyframes cc-once{0%{opacity:0;transform:scale(.86);}16%{opacity:.72;transform:scale(1);}75%,100%{opacity:0;transform:scale(1.18);}}' +
        '.cc1{animation:cc-once 1800ms ease-out 0ms 1 forwards;}.cc2{animation:cc-once 1800ms ease-out 500ms 1 forwards;}.cc3{animation:cc-once 1800ms ease-out 1000ms 1 forwards;}' +
        '@keyframes odots-once{0%{opacity:.85;}75%{opacity:.85;}100%{opacity:0;}}.odots{animation:odots-once 3200ms linear 0ms 1 forwards;}'
      );
    }
    out.push(
      '.ac-route,.ac-light{animation:draw-once ' + cycle_ms.toFixed(0) + 'ms linear 0ms ' + state + ';}' +
      '.ac-dot{animation:' + (loop ? 'dot-cycle' : 'dot-once') + ' ' + cycle_ms.toFixed(0) + 'ms linear 0ms ' + state + ';}' +
      '.ac-ring{animation:' + (loop ? 'ring-cycle' : 'ring-once') + ' ' + cycle_ms.toFixed(0) + 'ms linear 0ms ' + state + ';}' +
      '@media (prefers-reduced-motion:reduce){' +
      '.ink,.word-group,.deco-group,.icon,.dot{opacity:1;animation:none;transform:none;}' +
      '.accent,.accent-thin{stroke-dashoffset:0;animation:none;}' +
      '.dot-ring{opacity:.48;animation:none;transform:none;}' +
      '.ripple,.orbit,.burst,.particle,.ring2,.sparkle,.flash,.sweep,.hexf,.odots,.accent-frame{opacity:0;animation:none;}}' +
      '</style></defs>'
    );

    // ---- background effects behind static icon ----
    if (bg_style === 'ripple-orbit') {
      const delays = loop ? [0, 1.2, 2.4] : [0, 0.5, 1.0];
      const dur = loop ? '3.6s' : '1.8s';
      const kt = loop ? '0;0.14;0.75;1' : '0;0.12;0.70;1';
      delays.forEach((delay, k) => {
        out.push(`<circle class="ripple r${k + 1}" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="108">` +
          smil_opacity('0;.88;0;0', kt, dur, delay + 's') + '</circle>');
      });
      out.push(`<circle class="orbit" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="122">` +
        smil_opacity('.92;.92;0', '0;0.75;1', '3.2s') +
        `<animateTransform attributeName="transform" type="rotate" from="0 ${f(ICON_CX)} ${f(ICON_CY)}" to="360 ${f(ICON_CX)} ${f(ICON_CY)}" dur="3.2s" repeatCount="${repeat}" fill="${freeze}"/>` +
        '</circle>');
    } else if (bg_style === 'starburst') {
      for (let k = 0; k < 8; k++) {
        const ang = k * Math.PI / 4.0;
        const x1 = ICON_CX + 115 * Math.cos(ang), y1 = ICON_CY + 115 * Math.sin(ang);
        const x2 = ICON_CX + 134 * Math.cos(ang), y2 = ICON_CY + 134 * Math.sin(ang);
        out.push(`<path class="burst b${k}" pathLength="1000" d="M${f(x1)},${f(y1)} L${f(x2)},${f(y2)}" ` +
          `style="animation:burst-draw 3.2s ease-out ${(k * 0.06).toFixed(2)}s ${state}">` +
          `<animate attributeName="stroke-dashoffset" values="1000;0;0" keyTimes="0;0.45;1" ` +
          `dur="${loop ? '3.2s' : '2.9s'}" repeatCount="${repeat}" fill="${freeze}"/></path>`);
      }
      [[104, 0.0], [120, 0.5]].forEach(([radius, delay], k) => {
        out.push(`<circle class="ring2 rp${k + 1}" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="${radius}">` +
          `<animate attributeName="opacity" values="0;.72;.22;.72;0" keyTimes="0;0.12;0.50;0.88;1" ` +
          `dur="3.2s" begin="${delay}s" repeatCount="${repeat}" fill="${freeze}"/></circle>`);
      });
    } else if (bg_style === 'particles') {
      for (let k = 0; k < 12; k++) {
        const ang = k * 2 * Math.PI / 12.0;
        const r0 = 112 + (k % 3) * 4;
        const px = ICON_CX + r0 * Math.cos(ang), py = ICON_CY + r0 * Math.sin(ang);
        const dur = 2.8 + (k % 3) * 0.4, begin = k * 0.14;
        out.push(`<circle class="particle p${k}" cx="${f(px)}" cy="${f(py)}" r="${(2.4 + (k % 2) * 0.9).toFixed(1)}" ` +
          `style="animation:particle-fade ${dur.toFixed(2)}s ease-in-out ${begin.toFixed(2)}s ${state}">` +
          `<animate attributeName="opacity" values="0;.92;0" keyTimes="0;0.5;1" dur="${dur.toFixed(2)}s" ` +
          `begin="${begin.toFixed(2)}s" repeatCount="${repeat}" fill="${freeze}"/></circle>`);
      }
      out.push(`<circle class="ripple" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="106">` +
        smil_opacity('0;.62;0', '0;0.25;1', '3.2s') + '</circle>');
    } else if (bg_style === 'dual-ring') {
      [[104, 1], [122, -1]].forEach(([radius, dir], k) => {
        const vals = dir > 0 ? '0;.72;.25;0' : '0;.55;.8;0';
        out.push(`<circle class="ring2 dr${k + 1}" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="${radius}" ` +
          `style="animation:ring-pulse 3.2s ease-in-out ${(0.4 * k).toFixed(1)}s ${state}">` +
          `<animate attributeName="opacity" values="${vals}" keyTimes="0;0.18;0.62;1" dur="3.2s" ` +
          `begin="${(0.4 * k).toFixed(1)}s" repeatCount="${repeat}" fill="${freeze}"/></circle>`);
      });
    } else if (bg_style === 'concentric') {
      [96, 110, 124].forEach((radius, k) => {
        const begin = (loop ? 1.0 : 0.5) * k;
        out.push(`<circle class="ring2 cc${k + 1}" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="${radius}">` +
          `<animate attributeName="opacity" values="0;.72;0;0" keyTimes="0;0.16;0.65;1" ` +
          `dur="${loop ? '3.0s' : '1.8s'}" begin="${begin.toFixed(1)}s" repeatCount="${repeat}" fill="${freeze}"/></circle>`);
      });
    } else if (bg_style === 'orbit-dots') {
      let dots = '';
      for (let k = 0; k < 8; k++) {
        const ang = k * 2 * Math.PI / 8.0;
        const px = ICON_CX + 120 * Math.cos(ang), py = ICON_CY + 120 * Math.sin(ang);
        dots += `<circle cx="${f(px)}" cy="${f(py)}" r="${(3.0 + (k % 2) * 1.2).toFixed(1)}"/>`;
      }
      out.push('<g class="odots">' + dots +
        `<animate attributeName="opacity" values="0;.85;.85;0" keyTimes="0;0.12;0.75;1" dur="3.2s" repeatCount="${repeat}" fill="${freeze}"/>` +
        `<animateTransform attributeName="transform" type="rotate" from="0 ${f(ICON_CX)} ${f(ICON_CY)}" to="360 ${f(ICON_CX)} ${f(ICON_CY)}" dur="3.2s" repeatCount="${repeat}" fill="${freeze}"/>` +
        '</g>');
    } else if (bg_style === 'cross-flare') {
      for (let k = 0; k < 4; k++) {
        const ang = k * Math.PI / 2.0 + Math.PI / 4.0;
        const x1 = ICON_CX + 100 * Math.cos(ang), y1 = ICON_CY + 100 * Math.sin(ang);
        const x2 = ICON_CX + 140 * Math.cos(ang), y2 = ICON_CY + 140 * Math.sin(ang);
        out.push(`<path class="burst b${k}" pathLength="1000" d="M${f(x1)},${f(y1)} L${f(x2)},${f(y2)}" ` +
          `style="animation:burst-draw 3.0s ease-out ${(k * 0.08).toFixed(2)}s ${state}">` +
          `<animate attributeName="stroke-dashoffset" values="1000;0;0" keyTimes="0;0.45;1" ` +
          `dur="${loop ? '3.0s' : '2.8s'}" begin="${(k * 0.08).toFixed(2)}s" repeatCount="${repeat}" fill="${freeze}"/></path>`);
      }
      out.push(`<circle class="ring2" cx="${f(ICON_CX)}" cy="${f(ICON_CY)}" r="116">` +
        `<animate attributeName="opacity" values="0;.6;0" keyTimes="0;0.28;1" dur="3.0s" repeatCount="${repeat}" fill="${freeze}"/></circle>`);
    } else if (bg_style === 'hex-frame') {
      const pts = [];
      for (let k = 0; k < 6; k++) {
        const ang = k * Math.PI / 3.0 - Math.PI / 2.0;
        pts.push(`${f(ICON_CX + 132 * Math.cos(ang))},${f(ICON_CY + 132 * Math.sin(ang))}`);
      }
      out.push(`<path class="hexf" pathLength="1000" d="M${pts.join(' L')} Z">` +
        smil_draw() + smil_opacity('0;.82;.82;0', '0;0.18;0.72;1', '3.2s') + '</path>');
    }

    out.push(`<image class="icon" x="${ICON_X}" y="${ICON_Y}" width="${ICON_SIZE}" height="${ICON_SIZE}" ` +
      'preserveAspectRatio="xMidYMid meet" href="data:image/png;base64,' + icon_b64 + '"/>');

    // ---- ink segments ----
    const word_filter = ['glow', 'ink-bloom', 'ink-shadow'].some(k => has(fx, k))
      ? ' filter="url(#inkFx)"' : '';
    out.push(`<g class="word-group"${word_filter}>`);
    const flash_parts = [], ink_refs = [];
    idx = 0;
    for (const [ix, iy, segs] of seg_data) {
      for (const item of segs) {
        if (!item) { idx++; continue; }
        const x = ix + item.box[0] * K;
        const y = iy + item.box[1] * K;
        const w = (item.box[2] - item.box[0]) * K;
        const h = (item.box[3] - item.box[1]) * K;
        const start = idx * write_ms / N;
        let anim;
        if (loop) {
          const p0 = start / cycle_ms, p1 = (start + 70) / cycle_ms;
          anim = p0 < 0.0001
            ? smil_opacity('0;1;1;0;0', `0;${p1.toFixed(5)};0.818;0.8182;1`, cycle_s.toFixed(2) + 's')
            : smil_opacity('0;0;1;1;0;0', `0;${p0.toFixed(5)};${p1.toFixed(5)};0.818;0.8182;1`, cycle_s.toFixed(2) + 's');
        } else {
          const p0 = start / total_ms, p1 = (start + 70) / total_ms;
          anim = p0 < 0.0001
            ? smil_opacity('0;1;1', `0;${p1.toFixed(5)};1`, total_s.toFixed(2) + 's')
            : smil_opacity('0;0;1;1', `0;${p0.toFixed(5)};${p1.toFixed(5)};1`, total_s.toFixed(2) + 's');
        }
        const extra = has(fx, 'float-in')
          ? `<animateTransform attributeName="transform" type="translate" values="0,5;0,0" keyTimes="0;1" dur="0.26s" begin="${(start / 1000).toFixed(3)}s" repeatCount="${repeat}" fill="freeze"/>`
          : '';
        out.push(`<image id="ink${idx}" class="ink s${idx}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" href="data:image/png;base64,${item.b64}">${anim}${extra}</image>`);
        ink_refs.push(idx);
        if (has(fx, 'blue-flash')) {
          flash_parts.push(`<image class="flash f${idx}" x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" href="data:image/png;base64,${item.b64}"/>`);
        }
        idx++;
      }
    }
    out.push(...flash_parts);
    out.push('</g>');

    // ---- light sweep ----
    if (use_sweep) {
      out.push(`<mask id="inkMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${f(vb_w)}" height="${VB_HEIGHT.toFixed(2)}" style="mask-type:alpha">` +
        ink_refs.map(i => `<use href="#ink${i}" xlink:href="#ink${i}"/>`).join('') + '</mask>');
      const sweep_w = Math.max(90.0, SIZE * 0.7);
      const x_from = text_x0 - sweep_w;
      const to_x = text_x1 - text_x0 + sweep_w * 1.6;
      let begin, anim_t, anim_o, css_sweep;
      if (loop) {
        begin = '0s';
        anim_t = `<animateTransform attributeName="transform" type="translate" values="${x_from.toFixed(1)},0;${x_from.toFixed(1)},0;${(x_from + to_x).toFixed(1)},0;${(x_from + to_x).toFixed(1)},0" keyTimes="0;0.40;0.56;1" dur="${cycle_s.toFixed(2)}s" repeatCount="indefinite"/>`;
        anim_o = `<animate attributeName="opacity" values="0;0;0.95;0;0" keyTimes="0;0.40;0.46;0.56;1" dur="${cycle_s.toFixed(2)}s" repeatCount="indefinite"/>`;
        css_sweep = 'infinite';
      } else {
        begin = (write_ms / 1000).toFixed(2) + 's';
        anim_t = `<animateTransform attributeName="transform" type="translate" values="${x_from.toFixed(1)},0;${(x_from + to_x).toFixed(1)},0" keyTimes="0;1" dur="0.9s" begin="${begin}" repeatCount="1" fill="freeze"/>`;
        anim_o = `<animate attributeName="opacity" values="0;0.95;0" keyTimes="0;0.5;1" dur="0.9s" begin="${begin}" repeatCount="1" fill="freeze"/>`;
        css_sweep = `900ms ease-in-out ${write_ms}ms 1 forwards`;
      }
      out.push(`<rect class="sweep" x="0" y="${f(baseline - SIZE * 1.2)}" width="${f(sweep_w)}" height="${f(SIZE * 1.5)}" fill="url(#sweepGrad)" mask="url(#inkMask)" style="animation:sweep-move ${css_sweep}">${anim_t}${anim_o}</rect>`);
    }

    // ---- decorative elements ----
    out.push('<g class="deco-group">');
    if (dot_style === 'plain' && dot_x !== null) {
      out.push(`<circle class="dot" cx="${f(dot_x)}" cy="${f(ICON_CY)}" r="9"/>`);
    } else if ((dot_style === 'glow' || dot_style === 'pulse') && dot_x !== null) {
      const dot_dur = loop ? cycle_s : total_s;
      const dot_kt = loop ? '0;0.25;0.30;0.34;0.818;0.8182;1' : '0;0.22;0.28;0.32;1';
      const ring_vals = loop ? '0;0;.62;.62;.48;0;0' : '0;0;.62;.62;.48';
      const dot_vals = loop ? '0;0;1;1;1;0;0' : '0;0;1;1;1';
      out.push(`<circle class="dot-ring ac-ring" cx="${f(dot_x)}" cy="${f(ICON_CY)}" r="17">` +
        smil_opacity(ring_vals, dot_kt, dot_dur.toFixed(2) + 's') + '</circle>');
      out.push(`<circle class="dot ac-dot" cx="${f(dot_x)}" cy="${f(ICON_CY)}" r="11">` +
        smil_opacity(dot_vals, dot_kt, dot_dur.toFixed(2) + 's') + '</circle>');
      if (dot_style === 'glow') {
        const rays = [
          `M${f(dot_x)},${f(ICON_CY - 24)} L${f(dot_x)},${f(ICON_CY - 38)}`,
          `M${f(dot_x)},${f(ICON_CY + 24)} L${f(dot_x)},${f(ICON_CY + 38)}`,
          `M${f(dot_x - 24)},${f(ICON_CY)} L${f(dot_x - 38)},${f(ICON_CY)}`,
          `M${f(dot_x + 24)},${f(ICON_CY)} L${f(dot_x + 38)},${f(ICON_CY)}`
        ];
        out.push('<g class="accent-thin ac-light" opacity="0.9">' +
          rays.map(d => `<path pathLength="1000" d="${d}">${smil_draw()}</path>`).join('') + '</g>');
      }
    }
    if (has(deco, 'top-rays')) {
      const y_top = Math.max(20.0, baseline - SIZE * 0.95);
      const rays = [
        `M${f(text_x0 + 0.34 * SIZE)},${f(y_top + 19)} L${f(text_x0 + 0.28 * SIZE)},${f(y_top)}`,
        `M${f(text_x0 + 0.48 * SIZE)},${f(y_top + 14)} L${f(text_x0 + 0.48 * SIZE)},${f(y_top - 6)}`,
        `M${f(text_x0 + 0.62 * SIZE)},${f(y_top + 19)} L${f(text_x0 + 0.68 * SIZE)},${f(y_top)}`
      ];
      out.push('<g class="accent-thin ac-light" opacity="0.9">' +
        rays.map(d => `<path pathLength="1000" d="${d}">${smil_draw()}</path>`).join('') + '</g>');
    }
    if (has(deco, 'route')) {
      const y_route = Math.min(VB_HEIGHT - 32.0, baseline + SIZE * 0.30);
      const x_start = text_x0 + 15.0, x_end = vb_w - 30.0;
      out.push(`<path class="accent ac-route" pathLength="1000" opacity="0.55" d="M${f(x_start)},${f(y_route)} C${f(x_start + (x_end - x_start) * 0.32)},${f(y_route + 20)} ${f(x_start + (x_end - x_start) * 0.78)},${f(y_route + 19)} ${f(x_end)},${f(y_route - 8)}">` + smil_draw() + '</path>');
      out.push(`<path class="accent-thin ac-route" pathLength="1000" opacity="0.75" d="M${f(x_end - 19)},${f(y_route - 19)} L${f(x_end + 2)},${f(y_route - 9)} L${f(x_end - 15)},${f(y_route + 6)}">` + smil_draw() + '</path>');
    }
    if (has(deco, 'sparkles')) {
      const span = text_x1 - text_x0;
      const spots = [
        [text_x0 + span * 0.12, baseline - SIZE * 0.92],
        [text_x0 + span * 0.46, baseline - SIZE * 1.08],
        [text_x0 + span * 0.88, baseline - SIZE * 0.86],
        [text_x0 + span * 0.30, baseline + SIZE * 0.18],
        [text_x0 + span * 0.74, baseline + SIZE * 0.16]
      ];
      spots.forEach(([sx, sy], k) => {
        const arm = 6.0 + (k % 2) * 2.0, begin = k * 0.22;
        out.push(`<path class="sparkle" d="M${f(sx - arm)},${f(sy)} L${f(sx + arm)},${f(sy)} M${f(sx)},${f(sy - arm)} L${f(sx)},${f(sy + arm)}" ` +
          `style="animation:sparkle-blink 2.6s ease-in-out ${begin.toFixed(2)}s ${state}">` +
          `<animate attributeName="opacity" values="0;.9;0;.75;0" keyTimes="0;0.25;0.5;0.75;1" dur="2.6s" begin="${begin.toFixed(2)}s" repeatCount="${repeat}" fill="${freeze}"/></path>`);
      });
    }
    if (has(deco, 'underline')) {
      const y_ul = Math.min(VB_HEIGHT - 24.0, baseline + SIZE * 0.34);
      const x_a = text_x0 + 10.0, x_b = text_x1 - 10.0, x_m = (x_a + x_b) / 2.0;
      [[x_a, x_m - 14], [x_m + 14, x_b]].forEach(([xa, xb]) => {
        out.push(`<path class="accent-thin ac-route" pathLength="1000" opacity="0.7" d="M${f(xa)},${f(y_ul)} L${f(xb)},${f(y_ul)}">` + smil_draw() + '</path>');
      });
      out.push(`<circle class="dot" cx="${f(x_m)}" cy="${f(y_ul)}" r="3.5"/>`);
    }
    if (has(deco, 'frame')) {
      const fx0 = text_x0 - 18.0, fx1 = text_x1 + 18.0;
      const fy0 = Math.max(12.0, baseline - SIZE * 0.98), fy1 = Math.min(VB_HEIGHT - 12.0, baseline + SIZE * 0.42);
      out.push(`<rect class="accent-frame ac-route" pathLength="1000" opacity="0" x="${f(fx0)}" y="${f(fy0)}" width="${f(fx1 - fx0)}" height="${f(fy1 - fy0)}" rx="10">` +
        smil_draw() + smil_opacity('0;.62;.62;0', '0;0.25;0.80;1', (loop ? cycle_s : total_s).toFixed(2) + 's') + '</rect>');
    }
    if (has(deco, 'corner-marks')) {
      const cx0 = text_x0 - 16.0, cx1 = text_x1 + 16.0;
      const cy0 = Math.max(12.0, baseline - SIZE * 0.98), cy1 = Math.min(VB_HEIGHT - 12.0, baseline + SIZE * 0.42);
      const arm = 14.0;
      const corners = [
        `M${f(cx0)},${f(cy0 + arm)} L${f(cx0)},${f(cy0)} L${f(cx0 + arm)},${f(cy0)}`,
        `M${f(cx1 - arm)},${f(cy0)} L${f(cx1)},${f(cy0)} L${f(cx1)},${f(cy0 + arm)}`,
        `M${f(cx0)},${f(cy1 - arm)} L${f(cx0)},${f(cy1)} L${f(cx0 + arm)},${f(cy1)}`,
        `M${f(cx1 - arm)},${f(cy1)} L${f(cx1)},${f(cy1)} L${f(cx1)},${f(cy1 - arm)}`
      ];
      out.push('<g class="accent-thin ac-light" opacity="0.85">' +
        corners.map(d => `<path pathLength="1000" d="${d}">${smil_draw()}</path>`).join('') + '</g>');
    }
    out.push('</g>');
    out.push('</svg>');
    const svg = out.join('\n');
    return {
      svg,
      meta: {
        bytes: new Blob([svg]).size,
        viewBox: `0 0 ${f(vb_w)} ${VB_HEIGHT.toFixed(2)}`,
        segments: N,
        font_size: f(SIZE),
        dot_x: dot_x === null ? null : f(dot_x),
        bg_style, dot_style, fx: fx.slice().sort(), deco: deco.slice().sort(),
        warnings, preview, pending_medians
      }
    };
  }

  global.composeSVG = composeSVG;
  global.LOGO_EFFECTS = { BG_STYLES, FX_OPTIONS, DECO_OPTIONS, DOT_STYLES };
})(window);
