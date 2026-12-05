/**
 * ui.js —— 标签式导航（概览 / 知识与培训 / 案例库 / 新项目模拟 / 新增案例）
 *
 * 职责：
 *   1) 主标签切换（带 hash 记忆与浏览器前进后退支持）
 *   2) 「知识与培训」内部的子标签切换
 *   3) 概览页统计数字回填（案例数 / 分类数）
 */
(function () {
  'use strict';

  const TABS = ['home', 'knowledge', 'cases', 'lab', 'network', 'add'];
  const TAB_TITLE = {
    home: '概览',
    knowledge: '知识与培训',
    cases: '案例库',
    lab: '新项目模拟',
    network: '区域网络模拟',
    add: '新增案例',
  };

  let current = 'home';

  function panels() { return document.querySelectorAll('[data-panel]'); }
  function tabButtons() { return document.querySelectorAll('.tab[data-tab]'); }

  function activate(name, opts) {
    if (TABS.indexOf(name) < 0) name = 'home';
    current = name;
    panels().forEach((p) => p.classList.toggle('is-active', p.getAttribute('data-panel') === name));
    tabButtons().forEach((b) => {
      const on = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.body.setAttribute('data-tab', name);
    if (!opts || opts.hash !== false) {
      const h = '#' + name;
      if (location.hash !== h) {
        try { history.replaceState(null, '', h); } catch (_) { location.hash = name; }
      }
    }
    window.scrollTo({ top: 0, behavior: opts && opts.smooth ? 'smooth' : 'auto' });
    document.title = (name === 'home' ? '' : TAB_TITLE[name] + ' · ') + '系统动力学学习平台';
  }

  function activateSub(name) {
    const subs = document.querySelectorAll('[data-subpanel]');
    const btns = document.querySelectorAll('.subtab[data-sub]');
    let found = false;
    subs.forEach((p) => {
      const on = p.getAttribute('data-subpanel') === name;
      if (on) found = true;
      p.classList.toggle('is-active', on);
    });
    if (!found) return;
    btns.forEach((b) => {
      const on = b.getAttribute('data-sub') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function boot() {
    const bar = document.getElementById('tabbar');
    if (!bar) return;

    tabButtons().forEach((b) => {
      b.addEventListener('click', () => activate(b.getAttribute('data-tab')));
    });

    document.querySelectorAll('[data-goto]').forEach((b) => {
      b.addEventListener('click', () => activate(b.getAttribute('data-goto'), { smooth: true }));
    });

    document.querySelectorAll('.subtab[data-sub]').forEach((b) => {
      b.addEventListener('click', () => activateSub(b.getAttribute('data-sub')));
    });

    window.addEventListener('hashchange', () => {
      const n = (location.hash || '').replace('#', '');
      if (TABS.indexOf(n) >= 0 && n !== current) activate(n, { hash: false });
    });

    const initial = (location.hash || '').replace('#', '');
    activate(TABS.indexOf(initial) >= 0 ? initial : 'home', { hash: false });
  }

  /* 供 app.js / lab.js 调用 */
  window.SDUI = {
    activate: activate,
    activateSub: activateSub,
    current: () => current,
    setStats: function (count, cats) {
      const c = document.getElementById('stat-cases');
      const k = document.getElementById('stat-cats');
      const badge = document.getElementById('tab-case-count');
      if (c) c.textContent = String(count);
      if (k) k.textContent = String(cats);
      if (badge) badge.textContent = String(count);
    },
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
