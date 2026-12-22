/* 拾光动态 Logo 制作工具 · 逐笔落墨书写 — 界面、字体库与实时预览 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  if (!$('stage')) return; // 关于与免责页只加载统计脚本，不初始化编辑器
  const state = { iconData: '', svg: '', meta: null, pendingMedians: false, fontFamily: '' };
  let genSeq = 0, debounceTimer = null, initDone = false;

  const LOCAL_FONT_STACK = '"STXingkai", "STKaiti", "KaiTi", "SimKai", "FangSong", "SimSun", serif';
  const loadedFontFaces = new Map();
  let localFontFaces = [];

  const PALETTES = [
    ['拾光蓝', '#448AFF', '#121826'],
    ['晨曦橙', '#FF7043', '#2C1D16'],
    ['青岚绿', '#10B981', '#0F2922'],
    ['暮光紫', '#8B5CF6', '#1E1838'],
    ['墨金', '#C69C4B', '#1A1815'],
    ['玫红', '#EC4899', '#2B1424']
  ];
  const PACES = [['沉稳', 2.8, 0.68], ['标准', 2.2, 0.65], ['明快', 1.4, 0.62]];

  function blobToB64(blob) {
    return new Promise((resolve, reject) => {
      const rd = new FileReader();
      rd.onload = () => resolve(String(rd.result).split(',')[1]);
      rd.onerror = reject;
      rd.readAsDataURL(blob);
    });
  }

  function loadDefaultIcon() {
    const src = $('thumb').getAttribute('src') || '';
    if (src.startsWith('data:image/')) {
      state.iconData = src.split(',')[1] || '';
      return Promise.resolve();
    }
    return fetch('./assets/favicon.png').then(r => {
      if (!r.ok) throw new Error('http ' + r.status);
      return blobToB64(r.blob());
    }).then(b64 => {
      state.iconData = b64;
      $('thumb').src = 'data:image/png;base64,' + b64;
    }).catch(() => {
      setStatus('默认图标加载失败，请点「选择文件」上传图标', 'err');
    });
  }

  async function registerFontFace(family, source) {
    if (loadedFontFaces.has(family)) return family;
    const data = (typeof Blob !== 'undefined' && source instanceof Blob)
      ? await source.arrayBuffer() : source;
    const face = new FontFace(family, data);
    await face.load();
    document.fonts.add(face);
    loadedFontFaces.set(family, face);
    window.InkEngine.clearCaches();
    return family;
  }

  function setStatus(msg, cls) {
    const el = $('status');
    if (el) { el.textContent = msg; el.className = cls || ''; }
  }
  function setLive(cls, text) {
    $('liveBadge').className = 'live ' + cls;
    $('liveText').textContent = text;
  }
  function syncColors() {
    $('accentVal').textContent = $('accent').value;
    $('inkVal').textContent = $('ink').value;
  }
  function syncSliders() {
    const r = Number($('ratio').value), px = Math.round(222.24 * r);
    $('ratioVal').textContent = px + ' px · 图标的 ' + Math.round(r * 100) + '%';
    $('sizePx').textContent = px;
    $('writeVal').textContent = Number($('write').value).toFixed(1) + ' s';
  }

  function currentFontFamily() {
    return LOCAL_FONT_STACK;
  }

  function payload(preview) {
    const w = Math.round(Number($('write').value) * 1000);
    return {
      icon_b64: state.iconData,
      text: $('text').value,
      fontFamily: state.fontFamily || currentFontFamily(),
      accent: $('accent').value,
      ink: $('ink').value,
      size_ratio: Number($('ratio').value),
      write_ms: w,
      total_ms: w + 1400,
      loop: $('loop').checked,
      bg_style: $('bgSel').value,
      dot_style: $('dotStyle').value,
      fx: $('fxSel').value ? $('fxSel').value.split(',') : [],
      deco: $('decoSel').value ? $('decoSel').value.split(',') : [],
      preview: preview
    };
  }

  async function generate(preview) {
    if (!initDone || !state.iconData) { setStatus('请先选择图标文件', 'err'); return; }
    const seq = ++genSeq;
    setLive('wait', '正在实时生成…');
    const t0 = performance.now();
    try {
      const res = await window.composeSVG(payload(preview));
      if (seq !== genSeq) return;
      state.svg = res.svg;
      state.meta = res.meta;
      state.pendingMedians = !!res.meta.pending_medians;
      $('stage').innerHTML = res.svg;
      const m = res.meta, ms = Math.round(performance.now() - t0);
      $('meta').style.display = 'block';
      $('meta').innerHTML = '<b>生成完成</b> · ' + ms + ' ms · viewBox ' + m.viewBox +
        ' · ' + m.segments + ' 段落墨 · ' + (m.bytes / 1024).toFixed(1) + ' KB · 背景[' + m.bg_style +
        '] · 中点[' + m.dot_style + '] · 文字[' + (m.fx.join('+') || '逐笔落墨') + ']' +
        (m.warnings.length ? '<br>提示：' + m.warnings.join('；') : '');
      setLive('on', (preview ? '实时预览已更新' : '完整生成完成') + ' · ' + ms + ' ms');
      setStatus(preview ? '参数已同步到预览，可随时下载 .svg' : '已按最新参数完整生成（含笔顺数据）', 'ok');
    } catch (err) {
      if (seq !== genSeq) return;
      setLive('', '预览出错');
      setStatus(err.message || String(err), 'err');
    }
  }

  function schedulePreview(delay) {
    if (!$('liveToggle').checked) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => generate(true), delay);
  }

  PALETTES.forEach(p => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.innerHTML = '<span class="dotc" style="background:' + p[1] + '"></span>' + p[0];
    b.onclick = () => { $('accent').value = p[1]; $('ink').value = p[2]; syncColors(); schedulePreview(60); };
    $('palettes').appendChild(b);
  });
  PACES.forEach(p => {
    const b = document.createElement('button');
    b.className = 'chip';
    b.textContent = p[0];
    b.onclick = () => { $('write').value = p[1]; $('ratio').value = p[2]; syncSliders(); schedulePreview(60); };
    $('paces').appendChild(b);
  });

  syncColors();
  syncSliders();

  $('iconPick').onclick = () => $('iconFile').click();
  $('iconFile').onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    blobToB64(file).then(b64 => {
      state.iconData = b64;
      $('thumb').src = 'data:image/' + (file.type || 'png') + ';base64,' + b64;
      $('iconName').value = file.name;
      $('iconHint').textContent = '已选择：' + file.name;
      schedulePreview(0);
    }).catch(() => setStatus('图标读取失败', 'err'));
  };

  $('fontPick').onclick = () => $('fontFile').click();
  $('fontFile').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    const family = 'UserFont_' + Date.now();
    setStatus('正在加载字体「' + file.name + '」…');
    try {
      await registerFontFace(family, await file.arrayBuffer());
      state.fontFamily = '"' + family + '", ' + currentFontFamily();
      $('fontName').value = file.name;
      setStatus('已载入字体：' + file.name, 'ok');
      schedulePreview(0);
    } catch (err) {
      setStatus('字体加载失败：' + (err.message || err), 'err');
    }
  };

  async function initLocalFonts() {
    // 若此前已授权过本机字体访问，启动时直接读取完整字体库
    if (window.queryLocalFonts && navigator.permissions && navigator.permissions.query) {
      try {
        const perm = await navigator.permissions.query({ name: 'local-fonts' });
        if (perm.state === 'granted') await readLocalFonts(true);
      } catch (e) { /* 权限 API 不支持 local-fonts */ }
    }
  }

  async function readLocalFonts(silent) {
    const sel = $('localFontSel');
    if (!window.queryLocalFonts) {
      if (!silent) setStatus('当前浏览器不支持本机字体枚举（需 Chrome/Edge 最新版），可改用「上传字体」', 'err');
      return;
    }
    if (!silent) setStatus('正在请求读取本机字体库…');
    try {
      localFontFaces = await window.queryLocalFonts();
      const families = [...new Set(localFontFaces.map(f => f.family))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
      sel.innerHTML = '<option value="">— 选择本机字体（共 ' + families.length + ' 款）—</option>';
      families.forEach(f => {
        const o = document.createElement('option');
        o.value = f; o.textContent = f;
        sel.appendChild(o);
      });
      sel.hidden = false;
      $('fontStatus').textContent = '已读取本机字体库，共 ' + families.length + ' 款字体';
      if (!silent) setStatus('已读取本机字体库，请选择一款字体', 'ok');
    } catch (err) {
      if (!silent) setStatus('未授权读取本机字体库：' + (err.message || err), 'err');
    }
  }
  $('readLocalFonts').onclick = () => readLocalFonts(false);
  $('localFontSel').onchange = async () => {
    const family = $('localFontSel').value;
    if (!family) return;
    const match = localFontFaces.find(f => f.family === family);
    if (!match) return;
    const cssFamily = 'UserLocalFont_' + Date.now();
    try {
      const blob = await match.blob();
      await registerFontFace(cssFamily, await blob.arrayBuffer());
      state.fontFamily = '"' + cssFamily + '", serif';
      $('fontName').value = family + '（本机字体）';
      setStatus('已切换本机字体：' + family, 'ok');
      schedulePreview(0);
    } catch (err) {
      setStatus('本机字体载入失败：' + (err.message || err), 'err');
    }
  };

  ['text', 'accent', 'ink', 'ratio', 'write', 'loop', 'bgSel', 'fxSel', 'decoSel', 'dotStyle']
    .forEach(id => {
      const el = $(id);
      const ev = ['text', 'loop', 'bgSel', 'fxSel', 'decoSel', 'dotStyle'].includes(id) ? 'change' : 'input';
      el.addEventListener(ev, () => schedulePreview(id === 'text' ? 300 : 100));
      if (id === 'text') el.addEventListener('input', () => schedulePreview(320));
    });
  $('accent').addEventListener('input', syncColors);
  $('ink').addEventListener('input', syncColors);
  $('ratio').addEventListener('input', syncSliders);
  $('write').addEventListener('input', syncSliders);
  function stepSize(delta) {
    const r = Math.min(1.10, Math.max(0.35, +(Number($('ratio').value) + delta).toFixed(2)));
    $('ratio').value = r; syncSliders(); schedulePreview(60);
  }
  $('sizeDown').onclick = () => stepSize(-0.02);
  $('sizeUp').onclick = () => stepSize(0.02);
  $('liveToggle').onchange = () => {
    setLive($('liveToggle').checked ? 'on' : '',
      $('liveToggle').checked ? '实时预览已开启 · 调整参数即刻刷新' : '实时预览已暂停 · 点下方按钮手动生成');
    if ($('liveToggle').checked) schedulePreview(0);
  };
  $('generate').onclick = () => { clearTimeout(debounceTimer); generate(false); };
  $('replay').onclick = () => { if (state.svg) $('stage').innerHTML = state.svg; };
  async function ensureFinal() { if (state.pendingMedians) await generate(false); }
  $('download').onclick = async () => {
    if (!state.svg) return;
    await ensureFinal();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([state.svg], { type: 'image/svg+xml;charset=utf-8' }));
    a.download = ($('text').value.replace(/[\\/:*?"<>|·]/g, '') || 'logo') + '-动态logo.svg';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  $('openSvg').onclick = async () => {
    if (!state.svg) return;
    await ensureFinal();
    const w = window.open('', '_blank');
    if (w) w.document.write('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh">' + state.svg + '</body>');
  };

  if ($('canvasModes')) {
    $('canvasModes').addEventListener('click', e => {
      const b = e.target.closest('button[data-canvas]');
      if (!b) return;
      $('canvasModes').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      $('artboard').dataset.canvas = b.dataset.canvas;
    });
  }
  document.querySelectorAll('[data-sample]').forEach(b => {
    b.onclick = () => { $('text').value = b.dataset.sample; schedulePreview(60); };
  });

  Promise.all([loadDefaultIcon(), initLocalFonts()]).then(() => {
    initDone = true;
    schedulePreview(0);
  }).catch(err => {
    initDone = true;
    setStatus('初始化失败：' + (err.message || err), 'err');
  });
})();
