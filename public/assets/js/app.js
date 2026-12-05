'use strict';

// System Dynamics Learning — front-end (runs in the browser)
// No dependencies. Talks to the API on the same origin.

const API = { list: '/api/cases', form: '/api/cases', add: '/api/cases' };

const state = {
  cases: [],
  filter: '全部',
  phaseIndex: 1,
  currentCase: null,
  sf: null,          // 存量—流量图控制器
  bh: null,          // 行为曲线控制器
  playTimer: null,   // 图示播放定时器
};

/* --------------------------- API helpers --------------------------- */
async function listCases() {
  const r = await fetch(API.list, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('获取案例列表失败 (' + r.status + ')');
  const data = await r.json();
  return data.cases || [];
}

/* --------------------------- Modal --------------------------- */
function openCaseModal(c) {
  const m = document.getElementById('case-modal');
  if (!c) return;

  document.getElementById('cm-emoji').textContent = c.emoji || '📌';
  document.getElementById('cm-title').textContent = c.title;
  const cat = document.getElementById('cm-category');
  cat.textContent = c.category || '未分类';
  cat.style.background = colorFor(c.category || '未分类');
  cat.style.color = '#fff';

  state.currentCase = c;
  state.phaseIndex = Math.max(1, Math.min(c.dynamics.length || 1, 5));
  renderPhase(c);

  const points = document.getElementById('cm-points');
  points.innerHTML = '';
  (c.learningPoints || []).forEach((p) => {
    const li = document.createElement('li');
    li.textContent = p;
    points.appendChild(li);
  });

  // 来源（期刊 / 预印本 / 原文链接）
  const srcBox = document.getElementById('cm-source');
  if (srcBox) {
    const srcText = document.getElementById('cm-source-text');
    const srcLink = document.getElementById('cm-source-link');
    if (c.source) {
      srcBox.hidden = false;
      srcText.textContent = c.source;
      if (c.sourceUrl) {
        srcLink.href = c.sourceUrl;
        srcLink.hidden = false;
      } else {
        srcLink.hidden = true;
      }
    } else {
      srcBox.hidden = true;
    }
  }

  renderDetail(c);

  // 「进销存」精读实验台入口（仅商品库存管理案例）
  const labLink = document.getElementById('cm-lab-link');
  if (labLink) {
    if (c.id === 'inventory-management') {
      labLink.hidden = false;
      labLink.onclick = () => {
        m.classList.remove('show');
        if (window.SDUI && window.SDUI.activate) window.SDUI.activate('lab', { smooth: true });
        else {
          const lab = document.getElementById('lab');
          if (lab) lab.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      };
    } else {
      labLink.hidden = true;
    }
  }

  renderDiagrams(c);

  m.classList.add('show');
}

/**
 * 生成该案例的图示：存量—流量结构图 + 定性行为曲线 + 动态反馈回路。
 */
function renderDiagrams(c) {
  const block = document.getElementById('cm-diagram-block');
  stopPlayback();
  state.sf = null;
  state.bh = null;
  if (!block) return;

  const hasGraph = (c.stocks && c.stocks.length) || (c.flows && c.flows.length);
  if (!hasGraph) { block.hidden = true; return; }
  block.hidden = false;

  // 结构图
  const sfHost = document.getElementById('cm-sf');
  if (sfHost && window.SDDiagram) {
    state.sf = window.SDDiagram.stockFlow(sfHost, c.stocks || [], c.flows || []);
  }

  // 行为曲线
  const bhHost = document.getElementById('cm-bh');
  if (bhHost && window.SDDiagram) {
    state.bh = window.SDDiagram.behavior(bhHost, c.dynamics || []);
  }

  // 动态回路
  const lr = document.getElementById('cm-loop-r');
  const lb = document.getElementById('cm-loop-b');
  if (window.SDDiagram) {
    if (lr) window.SDDiagram.loop(lr, 'R');
    if (lb) window.SDDiagram.loop(lb, 'B');
  }
}

/** 渲染详细区块：研究背景 / 存量流量 / 情景结果 / 学习要点 */
function renderDetail(c) {
  const set = (blockId, textId, value) => {
    const box = document.getElementById(blockId);
    const el = document.getElementById(textId);
    if (!box || !el) return;
    if (value) { box.hidden = false; el.textContent = value; } else { box.hidden = true; el.textContent = ''; }
  };

  set('cm-background-block', 'cm-background', c.background);
  set('cm-lesson-block', 'cm-lesson', c.lesson);

  // 存量 / 流量
  const modelBlock = document.getElementById('cm-model-block');
  const stockUl = document.getElementById('cm-stocks');
  const flowUl = document.getElementById('cm-flows');
  const noteEl = document.getElementById('cm-datanote');
  const hasStocks = Array.isArray(c.stocks) && c.stocks.length;
  const hasFlows = Array.isArray(c.flows) && c.flows.length;
  if (modelBlock) {
    if (hasStocks || hasFlows) {
      modelBlock.hidden = false;
      if (stockUl) {
        stockUl.innerHTML = '';
        (c.stocks || []).forEach((s) => {
          const li = document.createElement('li');
          li.innerHTML = '<b>' + esc(s.name) + '</b>' +
            (s.unit ? '<span class="unit">' + esc(s.unit) + '</span>' : '') +
            '<span class="desc">' + esc(s.desc || '') + '</span>';
          stockUl.appendChild(li);
        });
      }
      if (flowUl) {
        flowUl.innerHTML = '';
        (c.flows || []).forEach((f) => {
          const li = document.createElement('li');
          li.innerHTML = '<b>' + esc(f.name) + '</b>' +
            '<span class="route">' + esc(f.from || '—') + ' → ' + esc(f.to || '—') + '</span>' +
            '<span class="desc">' + esc(f.desc || '') + '</span>';
          flowUl.appendChild(li);
        });
      }
    } else {
      modelBlock.hidden = true;
    }
  }
  if (noteEl) {
    if (c.dataNote) { noteEl.hidden = false; noteEl.textContent = '数据与校准：' + c.dataNote; } else { noteEl.hidden = true; }
  }

  // 情景与结果
  const scenBlock = document.getElementById('cm-scenario-block');
  const scenUl = document.getElementById('cm-scenarios');
  if (scenBlock && scenUl) {
    if (Array.isArray(c.scenarios) && c.scenarios.length) {
      scenBlock.hidden = false;
      scenUl.innerHTML = '';
      c.scenarios.forEach((s) => {
        const li = document.createElement('li');
        li.innerHTML = '<b>' + esc(s.name) + '</b><span class="desc">' + esc(s.result || '') + '</span>';
        scenUl.appendChild(li);
      });
    } else {
      scenBlock.hidden = true;
    }
  }
}

function renderPhase(c) {
  const dyn = c.dynamics || [];
  const n = Math.max(0, Math.min(state.phaseIndex, dyn.length) - 1);

  // Rebuild the timeline so cases with any number of stages render correctly.
  const ol = document.querySelector('#case-modal .timeline');
  if (ol) {
    ol.innerHTML = '';
    dyn.forEach((step, i) => {
      const li = document.createElement('li');
      li.className = 'tl-step';
      li.setAttribute('data-for', String(i));
      li.tabIndex = 0;
      li.innerHTML = '<b>阶段</b> <span class="tl-name"></span>';
      li.querySelector('.tl-name').textContent = step.name || '';
      if (i === n) {
        li.style.background = '#dbeafe';
        li.style.fontWeight = '800';
      }
      li.addEventListener('click', () => { stopPlayback(); state.phaseIndex = i + 1; renderPhase(c); });
      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); stopPlayback(); state.phaseIndex = i + 1; renderPhase(c); }
      });
      ol.appendChild(li);
    });
  }

  // Per-stage narrative.
  const box = document.getElementById('cm-phase-box');
  const dia = document.getElementById('cm-diagram');
  const step = dyn[n];
  if (box && dia) {
    if (step && step.diagram) {
      box.hidden = false;
      dia.textContent = step.diagram;
    } else {
      box.hidden = true;
      dia.textContent = '';
    }
  }

  document.getElementById('cm-count').textContent =
    dyn.length + ' 阶段 · 当前 ' + (n + 1) + ' / ' + dyn.length;

  // Keep the diagrams in sync with the selected stage.
  const stageText = step ? ((step.name || '') + ' ' + (step.diagram || '')) : '';
  if (state.sf) state.sf.setStage(stageText);
  if (state.bh) state.bh.setStage(n);
  const ds = document.getElementById('cm-diag-stage');
  if (ds) ds.textContent = step ? (step.name + (step.diagram ? '：' + step.diagram : '')) : '—';
}

/* --------------------------- Diagram playback --------------------------- */
function stopPlayback() {
  if (state.playTimer) { clearInterval(state.playTimer); state.playTimer = null; }
  const btn = document.getElementById('cm-play');
  if (btn) { btn.textContent = '▶ 播放结构演化'; btn.classList.remove('playing'); }
}

function togglePlayback() {
  if (state.playTimer) { stopPlayback(); return; }
  const c = state.currentCase;
  if (!c || !(c.dynamics || []).length) return;
  const btn = document.getElementById('cm-play');
  if (btn) { btn.textContent = '⏸ 暂停播放'; btn.classList.add('playing'); }
  state.playTimer = setInterval(() => {
    const dyn = (state.currentCase && state.currentCase.dynamics) || [];
    if (!dyn.length) { stopPlayback(); return; }
    const next = (state.phaseIndex % dyn.length) + 1;
    state.phaseIndex = next;
    renderPhase(state.currentCase);
  }, 1900);
}

document.getElementById('case-modal').addEventListener('click', (e) => {
  if (e.target.id === 'case-modal' || e.target.id === 'modal-close') {
    document.getElementById('case-modal').classList.remove('show');
    stopPlayback();
  }
});
document.getElementById('modal-close').addEventListener('click', () => {
  document.getElementById('case-modal').classList.remove('show');
  stopPlayback();
});

/* --------------------------- Diagram controls --------------------------- */
document.getElementById('cm-play').addEventListener('click', togglePlayback);
document.getElementById('cm-play-reset').addEventListener('click', () => {
  stopPlayback();
  if (!state.currentCase) return;
  state.phaseIndex = 1;
  renderPhase(state.currentCase);
});

/** 把当前案例的结构图导出为独立的 SVG 文件。 */
document.getElementById('cm-svg-dl').addEventListener('click', () => {
  const svg = document.querySelector('#cm-sf svg');
  if (!svg) return;
  const clone = svg.cloneNode(true);
  // 内联关键样式，保证导出的文件在外部打开时同样美观
  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  style.textContent = [
    '.sf-box{fill:#fff;stroke:#1d4ed8;stroke-width:2}',
    '.sf-node-name{text-anchor:middle;font-size:13.5px;font-weight:700;fill:#1e293b}',
    '.sf-node-unit{text-anchor:middle;font-size:11px;fill:#64748b}',
    '.sf-path{fill:none;stroke:#94a3b8;stroke-width:2.4}',
    '.sf-trace{fill:none;stroke:#1d4ed8;stroke-width:2.6;stroke-dasharray:7 13}',
    '.sf-label-bg{fill:#fff;stroke:#dbe3ef;stroke-width:1}',
    '.sf-label-text{text-anchor:middle;font-size:12.5px;fill:#334155;font-weight:600}',
    '.sf-leader{stroke:#cbd5e1;stroke-width:1;stroke-dasharray:3 3}',
  ].join('');
  clone.insertBefore(style, clone.firstChild);
  const xml = new XMLSerializer().serializeToString(clone);
  const blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + xml], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = ((state.currentCase && state.currentCase.id) || 'case') + '-结构图.svg';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

/* --------------------------- Rendering --------------------------- */
function renderCards(cases) {
  const grid = document.getElementById('cases-grid');
  const active = cases.filter((c) => state.filter === '全部' || c.category === state.filter);
  state.cases = cases;
  document.getElementById('case-count').textContent =
    '（展示 ' + active.length + ' / ' + cases.length + ' 项）';

  // 概览页统计与标签页角标
  const catCount = new Set(cases.map((c) => c.category || '未分类')).size;
  if (window.SDUI && window.SDUI.setStats) window.SDUI.setStats(cases.length, catCount);

  grid.innerHTML = '';

  if (!active.length) {
    grid.innerHTML = '<p class="case-add muted">暂无符合条件的案例 —— 你可以去 <b>增加案例</b> 页面添加。</p>';
    return;
  }

  active.forEach((c) => {
    const card = document.createElement('div');
    card.className = 'case-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.innerHTML =
      '<div class="emoji">' + (c.emoji || '📌') + '</div>' +
      '<h3>' + esc(c.title) + '</h3>' +
      '<span class="tag">' + esc(c.category || '未分类') + '</span>' +
      (c.source ? '<span class="src-badge">最新研究</span>' : '') +
      '<p class="short">' + esc(c.short || c.detail || '点击查看完整动态推演') + '</p>';
    card.addEventListener('click', () => openCaseModal(c));
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter') openCaseModal(c); });
    grid.appendChild(card);
  });
}

function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, (d) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[d]));
}
function colorFor(cat) {
  const map = {
    '运营 / Operations': '#2563eb',
    '制造 / Manufacturing': '#0f766e',
    '战略 / Strategy': '#b45309',
    '服务 / Service': '#0891b2',
    '公共服务 / Public Service': '#7c3aed',
    '其他 / Others': '#6b7280',
    '能源与交通 / Energy & Mobility': '#047857',
    '安全与航空 / Safety & Aviation': '#b91c1c',
    '循环经济 / Circular Economy': '#15803d',
    '气候与公平 / Climate & Equity': '#a21caf',
    '城市与灾害 / City & Disaster': '#c2410c',
    '公共健康 / Public Health': '#0e7490',
    '公共池塘与治理 / Commons & Governance': '#4338ca',
    '方法论 / Methodology': '#334155',
    '软件与组织 / Software & Organization': '#7c3aed',
    'AI 与建模 / AI & Modeling': '#0369a1',
  };
  return map[cat] || '#2563eb';
}

function renderFilters(cases) {
  const wrap = document.getElementById('case-filters');
  const cats = ['全部', ...Array.from(new Set(cases.map((c) => c.category || '未分类')))];
  wrap.innerHTML = '';
  cats.forEach((cat) => {
    const chip = document.createElement('span');
    chip.className = 'chip' + (state.filter === cat ? ' on' : '');
    chip.textContent = cat + (cat === '全部' ? ' (' + cases.length + ')' : '');
    chip.addEventListener('click', () => { state.filter = cat; renderFilters(cases); renderCards(cases); });
    wrap.appendChild(chip);
  });
}

/* ============================ Boot ============================ */
async function boot() {
  const bar = document.getElementById('submit-hint');
  try {
    state.cases = await listCases();
    renderFilters(state.cases);
    renderCards(state.cases);
  } catch (e) {
    bar.textContent = '⚠️ ' + e.message;
    document.getElementById('cases-grid').innerHTML =
      '<p class="case-add muted">无法连接到案例接口，请确认服务器正在运行。</p>';
    console.error('listCases failed:', e);
  }
}

/* ========================= Add-case form ========================= */
const form = document.getElementById('case-form');
const pointsUl = document.getElementById('f-points');
const dynUl = document.getElementById('f-dynamics');
const diagUl = document.getElementById('f-diagram');

/**
 * Wire a tag-input list: Enter appends a new row, the × button removes a row,
 * and the built-in prompt row disappears on the first interaction.
 */
function wireList(ul, placeholder) {
  if (!ul) return;

  const isPrompt = (row) => (row.dataset.id || '').indexOf('__first') === 0;

  function clearPrompt() {
    const prompt = ul.querySelector('li[data-id^="__first"]');
    if (prompt) prompt.remove();
  }

  function addRow(value) {
    clearPrompt();
    const row = document.createElement('li');
    row.innerHTML =
      '<span class="tag-del">×</span>' +
      '<input type="text" class="tl-input" placeholder="' + placeholder + '" />';
    ul.appendChild(row);
    const input = row.querySelector('.tl-input');
    if (value) input.value = value;
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addRow(''); }
    });
    row.querySelector('.tag-del').addEventListener('click', () => row.remove());
    return input;
  }

  // Wire the rows that already exist in the markup.
  Array.from(ul.querySelectorAll('li')).forEach((row) => {
    const input = row.querySelector('.tl-input');
    const del = row.querySelector('.tag-del');
    if (input) {
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); addRow(''); }
      });
      input.addEventListener('focus', clearPrompt, { once: true });
    }
    if (del) del.addEventListener('click', () => row.remove());
  });
}

wireList(pointsUl, '关键要点一句话');
wireList(dynUl, '阶段名称');
wireList(diagUl, '该阶段的动态现象描述');

/** Collect the text of every real row of a tag-input list. */
function readList(ul) {
  if (!ul) return [];
  const arr = [];
  Array.from(ul.querySelectorAll('li')).forEach((row) => {
    if ((row.dataset.id || '').indexOf('__first') === 0) return; // skip prompt row
    const input = row.querySelector('.tl-input');
    const text = input ? input.value.trim() : row.textContent.replace(/^×\s*/, '').trim();
    if (text) arr.push(text);
  });
  return arr;
}

/** Build a stable ASCII id from a (possibly Chinese) title. */
function slugify(title) {
  const ascii = String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (ascii) return ascii;
  return 'case-' + Date.now().toString(36);
}

function submitCase() {
  const title = document.getElementById('f-title').value.trim();
  if (!title) { document.getElementById('f-title').focus(); return; }

  const rawId = document.getElementById('f-id').value.trim();
  const id = rawId || slugify(title);
  const points = readList(pointsUl);
  const names = readList(dynUl);
  const diagrams = readList(diagUl);

  if (!names.length) {
    const hint0 = document.getElementById('submit-hint');
    hint0.textContent = '⚠️ 请至少填写一个动态推演阶段。';
    return;
  }

  const data = {
    title,
    id,
    category: document.getElementById('f-category').value,
    emoji: '📌',
    short: document.getElementById('f-short').value.trim(),
    detail: document.getElementById('f-detail').value.trim(),
    learningPoints: points,
    dynamics: names.map((name, i) => ({
      name: /阶段\s*\d+/.test(name) ? name : name + ' 阶段' + (i + 1),
      diagram: diagrams[i] || '',
    })),
  };

  const hint = document.getElementById('submit-hint');
  const btn = document.getElementById('submit-case');
  btn.disabled = true;
  hint.textContent = '提交中…';
  fetch(API.form, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(data),
  })
    .then((res) => res.json().then((j) => ({ res, j })))
    .then(({ res, j }) => {
      if (!res.ok) throw j.errors || [['msg', '请求失败。']];
      hint.textContent = '✅ 已添加！已跳转到案例库查看。';
      boot();
      if (window.SDUI && window.SDUI.activate) window.SDUI.activate('cases', { smooth: true });
    })
    .catch((e) => {
      hint.textContent = '⚠️ ' + (e.errors && e.errors[0] ? e.errors[0][0] : e.message);
    })
    .finally(() => { btn.disabled = false; });
}

form.addEventListener('submit', (e) => { e.preventDefault(); submitCase(); });
form.addEventListener('reset', () => { state.phaseIndex = 1; });

/* ==================== Inventory Simulation ==================== */
/* 原「库存积压模型」的文字式阶段演示已下线，由 lab.js 的真实数值实验台（#lab 区块）接管。 */

/* ============================ boot ============================ */
(async function () {
  try {
    state.cases = await listCases();
    renderFilters(state.cases);
    renderCards(state.cases);
  } catch (e) {
    console.error('listCases failed:', e);
  }
})();
