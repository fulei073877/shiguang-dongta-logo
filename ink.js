/* 浏览器端字形墨迹渲染与按笔顺拆分引擎（不依赖后端） */
(function (global) {
  'use strict';

  const FONT_PX = 420;
  const CW = 520;
  const CH = 520;
  const BASE_Y = 460;
  const MARGIN = 50;
  const RADIUS = 34;
  const MEDIAN_CACHE_PREFIX = 'sg_medians_U+';
  const segmentCache = new Map();
  const glyphCache = new Map();

  function hexToRgb(color, fallback) {
    const m = /^#?([0-9a-fA-F]{6})$/.exec(String(color || '').trim());
    if (!m) return fallback || [18, 24, 38];
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  async function getMedians(ch, allowDownload) {
    const key = MEDIAN_CACHE_PREFIX + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    try {
      const cached = localStorage.getItem(key);
      if (cached) return JSON.parse(cached).medians || null;
    } catch (e) { /* ignore */ }
    if (!allowDownload) return null;
    const url = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/' +
      encodeURIComponent(ch) + '.json';
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6000);
      const resp = await fetch(url, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!resp.ok) return null;
      const data = await resp.json();
      try { localStorage.setItem(key, JSON.stringify({ medians: data.medians })); } catch (e) { /* ignore */ }
      return data.medians || null;
    } catch (e) {
      return null;
    }
  }

  function measureGlyph(fontFamily, ch) {
    const key = fontFamily + '|' + ch;
    if (glyphCache.has(key)) return glyphCache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = CW;
    canvas.height = CH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, CW, CH);
    ctx.fillStyle = '#000';
    ctx.font = FONT_PX + 'px ' + fontFamily;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(ch, MARGIN, BASE_Y);
    const advance = ctx.measureText(ch).width;
    const data = ctx.getImageData(0, 0, CW, CH).data;
    const alpha = new Uint8Array(CW * CH);
    let x0 = CW, y0 = CH, x1 = 0, y1 = 0;
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const a = data[(y * CW + x) * 4 + 3];
        alpha[y * CW + x] = a;
        if (a > 128) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < x0) {
      x0 = MARGIN; y0 = BASE_Y - FONT_PX * 0.8; x1 = MARGIN + advance; y1 = BASE_Y;
    }
    const res = { alpha, advance, box: [x0, y0, x1 + 1, y1 + 1] };
    glyphCache.set(key, res);
    return res;
  }

  function distToSegmentSq(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const den = dx * dx + dy * dy;
    let t = ((px - ax) * dx + (py - ay) * dy) / (den || 1);
    if (t < 0) t = 0; else if (t > 1) t = 1;
    const qx = px - (ax + t * dx), qy = py - (ay + t * dy);
    return qx * qx + qy * qy;
  }

  function dilateAlpha(a, w, h, bx0, by0, bx1, by1) {
    const out = new Uint8Array(w * h);
    for (let y = Math.max(0, by0 - 1); y < Math.min(h, by1 + 1); y++) {
      for (let x = Math.max(0, bx0 - 1); x < Math.min(w, bx1 + 1); x++) {
        let v = 0;
        for (let dy = -1; dy <= 1 && !v; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const t = a[yy * w + xx];
            if (t > v) v = t;
          }
        }
        out[y * w + x] = v;
      }
    }
    return out;
  }

  function cropToPng(alpha, w, h, rgb, bx0, by0, bx1, by1) {
    let x0 = w, y0 = h, x1 = 0, y1 = 0, any = false;
    for (let y = Math.max(0, by0 - 1); y < Math.min(h, by1 + 1); y++) {
      for (let x = Math.max(0, bx0 - 1); x < Math.min(w, bx1 + 1); x++) {
        if (alpha[y * w + x] > 0) {
          any = true;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (!any) return null;
    x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2);
    x1 = Math.min(w, x1 + 3); y1 = Math.min(h, y1 + 3);
    const bw = x1 - x0, bh = y1 - y0;
    const c = document.createElement('canvas');
    c.width = bw; c.height = bh;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(bw, bh);
    for (let y = 0; y < bh; y++) {
      for (let x = 0; x < bw; x++) {
        const p = (y * bw + x) * 4;
        img.data[p] = rgb[0];
        img.data[p + 1] = rgb[1];
        img.data[p + 2] = rgb[2];
        img.data[p + 3] = alpha[(y + y0) * w + (x + x0)];
      }
    }
    ctx.putImageData(img, 0, 0);
    return { b64: c.toDataURL('image/png').split(',')[1], box: [x0, y0, x1, y1] };
  }

  async function buildSegments(fontFamily, inkRgb, ch, allowDownload) {
    const key = fontFamily + '|' + inkRgb.join(',') + '|' + ch + '|' + (allowDownload ? 1 : 0);
    if (segmentCache.has(key)) return segmentCache.get(key);
    const g = measureGlyph(fontFamily, ch);
    const [x0, y0, x1, y1] = g.box;
    const medians = await getMedians(ch, allowDownload);
    let mapped, warning = null;
    if (!medians || !medians.length) {
      warning = '「' + ch + '」无笔顺数据，已按整体淡入处理';
      mapped = [[[x0, y0], [x1, y1]]];
    } else {
      let mx0 = Infinity, my0 = Infinity, mx1 = -Infinity, my1 = -Infinity;
      for (const m of medians) {
        for (const p of m) {
          if (p[0] < mx0) mx0 = p[0];
          if (p[0] > mx1) mx1 = p[0];
          if (p[1] < my0) my0 = p[1];
          if (p[1] > my1) my1 = p[1];
        }
      }
      mapped = medians.map(m => m.map(p => [
        x0 + (p[0] - mx0) / Math.max(1, mx1 - mx0) * (x1 - x0),
        y0 + (p[1] - my0) / Math.max(1, my1 - my0) * (y1 - y0)
      ]));
    }

    const owner = new Int16Array(CW * CH).fill(-1);
    const r2 = RADIUS * RADIUS;
    const pad = Math.ceil(RADIUS) + 12;
    for (let k = 0; k < mapped.length; k++) {
      const pts = mapped[k];
      for (let i = 0; i < pts.length - 1; i++) {
        const ax = pts[i][0], ay = pts[i][1], bx = pts[i + 1][0], by = pts[i + 1][1];
        const xmin = Math.max(0, Math.floor(Math.min(ax, bx) - pad));
        const xmax = Math.min(CW, Math.ceil(Math.max(ax, bx) + pad + 1));
        const ymin = Math.max(0, Math.floor(Math.min(ay, by) - pad));
        const ymax = Math.min(CH, Math.ceil(Math.max(ay, by) + pad + 1));
        for (let y = ymin; y < ymax; y++) {
          for (let x = xmin; x < xmax; x++) {
            const idx = y * CW + x;
            if (owner[idx] !== -1 || g.alpha[idx] <= 128) continue;
            if (distToSegmentSq(x, y, ax, ay, bx, by) <= r2) owner[idx] = k;
          }
        }
      }
    }
    const centers = mapped.map(pts => {
      let sx = 0, sy = 0;
      for (const p of pts) { sx += p[0]; sy += p[1]; }
      return [sx / pts.length, sy / pts.length];
    });
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const idx = y * CW + x;
        if (g.alpha[idx] <= 128 || owner[idx] !== -1) continue;
        let best = 0, bd = Infinity;
        for (let k = 0; k < centers.length; k++) {
          const dx = x - centers[k][0], dy = y - centers[k][1];
          const d = dx * dx + dy * dy;
          if (d < bd) { bd = d; best = k; }
        }
        owner[idx] = best;
      }
    }

    const segs = [];
    for (let k = 0; k < mapped.length; k++) {
      const a = new Uint8Array(CW * CH);
      let any = false;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const idx = y * CW + x;
          if (owner[idx] === k) { a[idx] = g.alpha[idx]; any = true; }
        }
      }
      if (!any) { segs.push(null); continue; }
      segs.push(cropToPng(dilateAlpha(a, CW, CH, x0, y0, x1, y1), CW, CH, inkRgb, x0, y0, x1, y1));
    }
    const result = { segments: segs, advance: g.advance, box: g.box, warning };
    if (allowDownload) segmentCache.set(key, result);
    return result;
  }

  global.InkEngine = {
    FONT_PX, CW, CH, BASE_Y, MARGIN,
    hexToRgb, measureGlyph, buildSegments,
    clearCaches() { glyphCache.clear(); segmentCache.clear(); },
    async loadFontFile(file, familyName) {
      const buf = await file.arrayBuffer();
      const face = new FontFace(familyName, buf);
      await face.load();
      document.fonts.add(face);
      glyphCache.clear();
      segmentCache.clear();
      return familyName;
    }
  };
})(window);
