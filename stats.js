/* 页脚访问量 / 访客数：公共计数优先，失败自动回退本地计数 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const pvEl = $('sitePv'), uvEl = $('siteUv');
  if (!pvEl || !uvEl) return;
  let localPv = 1;
  try {
    localPv = Number(localStorage.getItem('sg_site_pv') || 0) + 1;
    localStorage.setItem('sg_site_pv', String(localPv));
  } catch (e) { /* ignore */ }
  let settled = false;
  const fallback = () => {
    if (settled) return;
    settled = true;
    pvEl.textContent = String(localPv);
    uvEl.textContent = '1';
    if ($('stats')) $('stats').title = '当前为本地计数（公共统计服务暂不可用）';
  };
  const timer = setTimeout(fallback, 4500);
  const poll = tries => {
    if (settled) return;
    const pvNode = $('busuanzi_value_site_pv'), uvNode = $('busuanzi_value_site_uv');
    const p = Number(String(pvNode ? pvNode.textContent : '').replace(/[^\d]/g, ''));
    const u = Number(String(uvNode ? uvNode.textContent : '').replace(/[^\d]/g, ''));
    if (p > 0 && u > 0) {
      settled = true;
      clearTimeout(timer);
      pvEl.textContent = p.toLocaleString('zh-CN');
      uvEl.textContent = u.toLocaleString('zh-CN');
      if ($('stats')) $('stats').title = '访问统计由公共计数服务提供';
    } else if (tries > 0) {
      setTimeout(() => poll(tries - 1), 250);
    }
  };
  const s = document.createElement('script');
  s.async = true;
  s.src = 'https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js';
  s.onerror = fallback;
  document.head.appendChild(s);
  poll(16);
})();
