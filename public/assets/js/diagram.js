/**
 * diagram.js —— 系统动力学图示引擎（零依赖）
 *
 * 提供三类图示：
 *   1. stockFlow()  自动布局的 SVG 存量—流量图：存量为节点、流量为带箭头的曲线，
 *                   曲线上有流动虚线表示"流量持续改变存量"。
 *   2. behavior()   定性行为曲线：按案例的阶段推演绘制"结构—行为"示意曲线，
 *                   带可移动的时间游标。
 *   3. loop()       动态反馈回路（R 增强 / B 调节），沿回路有循环流动的箭头。
 *
 * 所有图形均为运行时生成，不依赖任何外部图形库。
 */
(function (global) {
  'use strict';

  const NS = 'http://www.w3.org/2000/svg';
  let uid = 0;

  /* ----------------------------- helpers ----------------------------- */
  function svgEl(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) {
      for (const k in attrs) {
        if (attrs[k] === null || attrs[k] === undefined) continue;
        e.setAttribute(k, String(attrs[k]));
      }
    }
    if (parent) parent.appendChild(e);
    return e;
  }

  function clear(node) {
    while (node && node.firstChild) node.removeChild(node.firstChild);
  }

  /** 估算文本像素宽度（CJK 按 1 字宽，ASCII 按 0.56 字宽）。 */
  function textWidth(str, size) {
    let w = 0;
    for (const ch of String(str || '')) {
      w += /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(ch) ? size : size * 0.56;
    }
    return w;
  }

  /** 按最大字数换行（中文按字符数即可）。 */
  function wrapText(str, perLine) {
    const s = String(str || '');
    if (!s) return [''];
    if (s.length <= perLine) return [s];
    const out = [];
    for (let i = 0; i < s.length; i += perLine) out.push(s.slice(i, i + perLine));
    return out;
  }

  /* ------------------------- keyword matching ------------------------ */
  const STOP = [
    '存量', '流量', '水平', '数量', '程度', '系统', '模型', '能力', '指数', '规模',
    '状态', '数量', '水平', '结构', '水平', '结果', '影响', '作用', '关系', '过程',
    '参与', '机制', '情况', '内容', '方式', '时间', '地区', '研究', '分析',
  ];

  /**
   * 从实体名称生成用于文本匹配的关键词（中文二元组）。
   * 例：「运营商对充电网络的信任度」→ 运营/营商/充电/电网/网络/信任 …
   */
  function keywordsOf(name) {
    const s = String(name || '');
    const set = new Set();
    if (s.length >= 2) {
      for (let i = 0; i < s.length - 1; i++) set.add(s.slice(i, i + 2));
    }
    if (s.length >= 3) set.add(s);
    const out = [];
    set.forEach((k) => {
      if (STOP.indexOf(k) >= 0) return;
      out.push(k);
    });
    return out;
  }

  /** 判断阶段文本是否与某个实体相关。 */
  function matches(text, name) {
    if (!text) return false;
    const kws = keywordsOf(name);
    for (let i = 0; i < kws.length; i++) {
      if (text.indexOf(kws[i]) >= 0) return true;
    }
    return false;
  }

  /* ======================= 1. 存量—流量图 ======================= */
  /**
   * @param {HTMLElement} host 容器
   * @param {Array} stocks  [{name, unit, desc}]
   * @param {Array} flows  [{name, from, to, desc}]
   * @returns {object} { setStage(text), reset() }
   */
  function stockFlow(host, stocks, flows) {
    clear(host);
    if (!host) return { setStage() {}, reset() {} };

    const W = 960, H = 600;
    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H,
      class: 'sf-svg',
      preserveAspectRatio: 'xMidYMid meet',
      role: 'img',
      'aria-label': '存量流量结构图',
    }, host);

    const id = 'sf' + (++uid);
    const defs = svgEl('defs', null, svg);

    // 渐变背景
    const bgGrad = svgEl('radialGradient', { id: id + 'bg', cx: '50%', cy: '45%', r: '72%' }, defs);
    svgEl('stop', { offset: '0%', 'stop-color': '#ffffff' }, bgGrad);
    svgEl('stop', { offset: '100%', 'stop-color': '#f1f5fb' }, bgGrad);

    // 箭头
    ['arr', 'arrHot'].forEach((key, i) => {
      const m = svgEl('marker', {
        id: id + key, viewBox: '0 0 10 10', refX: '9', refY: '5',
        markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse',
      }, defs);
      svgEl('path', {
        d: 'M 0 0 L 10 5 L 0 10 z',
        fill: i === 0 ? '#94a3b8' : '#1d4ed8',
      }, m);
    });

    // 流动高亮箭头
    const mHot = svgEl('marker', {
      id: id + 'hot', viewBox: '0 0 10 10', refX: '9', refY: '5',
      markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse',
    }, defs);
    svgEl('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: '#1d4ed8' }, mHot);

    svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#' + id + 'bg)' }, svg);

    const gFlows = svgEl('g', { class: 'sf-flows' }, svg);
    const gNodes = svgEl('g', { class: 'sf-nodes' }, svg);
    const gLabels = svgEl('g', { class: 'sf-labels' }, svg);

    const raw = Array.isArray(stocks) ? stocks : [];
    const flist0 = Array.isArray(flows) ? flows : [];

    // 兜底：若某条流量的 from/to 未出现在存量清单中，补一个占位节点，
    // 确保信息不被静默丢弃（占位节点以虚线框标出）。
    const list = raw.slice();
    const known = {};
    raw.forEach((s) => { known[s.name] = true; });
    const missing = [];
    flist0.forEach((f) => {
      [f.from, f.to].forEach((n) => {
        if (n && !known[n] && missing.indexOf(n) < 0) { known[n] = true; missing.push(n); }
      });
    });
    missing.forEach((n) => {
      list.push({
        name: n, unit: '', desc: '该名称出现在流量中，但未列入存量清单（请补充存量定义）。',
        placeholder: true,
      });
    });
    if (missing.length && global.console && global.console.warn) {
      global.console.warn('[SDDiagram] 未定义存量引用：', missing.join('、'));
    }

    const flist = flist0;
    const N = list.length;
    if (!N) return { setStage() {}, reset() {} };

    /* --- 节点位置 --- */
    const cx = W / 2, cy = H / 2;
    const pos = [];
    if (N === 1) {
      pos.push({ x: cx, y: cy });
    } else if (N === 2) {
      pos.push({ x: cx - 210, y: cy - 40 });
      pos.push({ x: cx + 210, y: cy + 40 });
    } else {
      const rx = Math.min(340, 150 + N * 34);
      const ry = Math.min(215, 105 + N * 22);
      for (let i = 0; i < N; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / N;
        pos.push({ x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) });
      }
    }

    const indexOf = {};
    list.forEach((s, i) => { indexOf[s.name] = i; });

    /* --- 节点 --- */
    const NW = 186, NH = 66;
    const nodeEls = [];
    list.forEach((s, i) => {
      const p = pos[i];
      const g = svgEl('g', { class: 'sf-node' + (s.placeholder ? ' placeholder' : ''), 'data-name': s.name, tabindex: '0' }, gNodes);
      svgEl('rect', {
        x: p.x - NW / 2, y: p.y - NH / 2, width: NW, height: NH, rx: 13,
        class: 'sf-box',
      }, g);
      const lines = wrapText(s.name, 9);
      const startY = p.y - (lines.length - 1) * 9 + (s.unit ? -4 : 2);
      lines.forEach((ln, li) => {
        const t = svgEl('text', {
          x: p.x, y: startY + li * 18, class: 'sf-node-name',
        }, g);
        t.textContent = ln;
      });
      if (s.unit) {
        const u = svgEl('text', { x: p.x, y: p.y + NH / 2 - 12, class: 'sf-node-unit' }, g);
        u.textContent = '[' + s.unit + ']';
      }
      // 标题提示
      const title = svgEl('title', null, g);
      title.textContent = s.name + (s.desc ? '：' + s.desc : '');
      nodeEls.push({ g, el: g, name: s.name });
    });

    /* --- 流量（成组，避免重叠） --- */
    const groups = {};
    flist.forEach((f, i) => {
      const a = indexOf[f.from], b = indexOf[f.to];
      if (a === undefined || b === undefined) return;
      const key = a < b ? a + '-' + b : b + '-' + a;
      (groups[key] = groups[key] || []).push({ i, f, a, b, self: a === b });
    });

    const flowEls = [];
    const labelBoxes = [];   // 用于最终的去重叠排布
    Object.keys(groups).forEach((key) => {
      const grp = groups[key];
      const A = pos[grp[0].a], B = pos[grp[0].b];
      let dx = B.x - A.x, dy = B.y - A.y;
      const len = Math.hypot(dx, dy) || 1;
      dx /= len; dy /= len;
      let px = -dy, py = dx;                       // 法向量
      const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
      if ((mid.x - cx) * px + (mid.y - cy) * py < 0) { px = -px; py = -py; }

      grp.forEach((item, k) => {
        const lane = (k - (grp.length - 1) / 2) * 66;
        const ctrl = { x: mid.x + px * lane, y: mid.y + py * lane };
        const g = svgEl('g', { class: 'sf-flow', 'data-name': item.f.name }, gFlows);

        let d;
        if (item.self) {
          const p = pos[item.a];
          const sx = p.x - 40, sy = p.y - 8;
          const ex = p.x + 40, ey = p.y - 8;
          const top = p.y - NH / 2 - 64;
          d = 'M ' + sx + ' ' + sy + ' C ' + (sx - 30) + ' ' + top + ' ' + (ex + 30) + ' ' + top + ' ' + ex + ' ' + ey;
          svgEl('path', { d: d, class: 'sf-path', 'marker-end': 'url(#' + id + 'arr)' }, g);
          svgEl('path', { d: d, class: 'sf-trace', 'marker-end': 'url(#' + id + 'arr)' }, g);
        } else {
          const s = edgePoint(pos[item.a], ctrl);
          const e = edgePoint(pos[item.b], ctrl);
          d = 'M ' + s.x + ' ' + s.y + ' Q ' + ctrl.x + ' ' + ctrl.y + ' ' + e.x + ' ' + e.y;
          svgEl('path', { d: d, class: 'sf-path', 'marker-end': 'url(#' + id + 'arr)' }, g);
          svgEl('path', { d: d, class: 'sf-trace', 'marker-end': 'url(#' + id + 'arr)' }, g);
        }

        // 流量标签（先记录位置，稍后统一做去重叠排布）
        const anchor = item.self
          ? { x: pos[item.a].x, y: pos[item.a].y - NH / 2 - 62 }
          : quadMid(edgePoint(pos[item.a], ctrl), ctrl, edgePoint(pos[item.b], ctrl));
        const w = textWidth(item.f.name, 12.5) + 14;
        const lb = { x: anchor.x - w / 2, y: anchor.y - 11, w: w, h: 21, anchor: anchor, name: item.f.name };
        labelBoxes.push(lb);

        const title = svgEl('title', null, g);
        title.textContent = item.f.name + '：' + (item.f.from || '') + ' → ' + (item.f.to || '') +
          (item.f.desc ? '\n' + item.f.desc : '');

        flowEls.push({ g, name: item.f.name, from: item.f.from, to: item.f.to });
      });
    });

    /* --- 标签去重叠：迭代松弛，把互相压住的标签推开 --- */
    for (let iter = 0; iter < 90; iter++) {
      let moved = false;
      for (let i = 0; i < labelBoxes.length; i++) {
        for (let j = i + 1; j < labelBoxes.length; j++) {
          const A = labelBoxes[i], B = labelBoxes[j];
          const ox = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
          const oy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
          if (ox > 0 && oy > 0) {
            moved = true;
            // 沿两标签中心连线方向各推开一半
            const dx = (B.x + B.w / 2) - (A.x + A.w / 2);
            const dy = (B.y + B.h / 2) - (A.y + A.h / 2);
            const len = Math.hypot(dx, dy) || 1;
            const push = Math.max(ox, oy) / 2 + 2;
            const ux = (Math.abs(dx) > Math.abs(dy) ? 1 : 0);
            const uy = ux ? 0 : 1;
            A.x -= ux * push; B.x += ux * push;
            A.y -= uy * push; B.y += uy * push;
            void len;
          }
        }
      }
      if (!moved) break;
    }
    // 限制在画布内
    labelBoxes.forEach((lb) => {
      lb.x = Math.max(6, Math.min(W - lb.w - 6, lb.x));
      lb.y = Math.max(6, Math.min(H - lb.h - 6, lb.y));
    });

    // 把标签与引导线画出来
    labelBoxes.forEach((lb) => {
      const cx = lb.x + lb.w / 2, cy = lb.y + lb.h / 2;
      const dist = Math.hypot(cx - lb.anchor.x, cy - lb.anchor.y);
      if (dist > 6) {
        svgEl('line', {
          x1: lb.anchor.x, y1: lb.anchor.y, x2: cx, y2: cy, class: 'sf-leader',
        }, gLabels);
      }
      svgEl('rect', { x: lb.x, y: lb.y, width: lb.w, height: lb.h, rx: 7, class: 'sf-label-bg' }, gLabels);
      const lt = svgEl('text', { x: cx, y: cy + 4.5, class: 'sf-label-text' }, gLabels);
      lt.textContent = lb.name;
    });

    /** 射线与圆角矩形边界的交点。 */
    function edgePoint(p, towards) {
      const dx = towards.x - p.x, dy = towards.y - p.y;
      const L = Math.hypot(dx, dy) || 1;
      const ux = dx / L, uy = dy / L;
      const hw = NW / 2 + 4, hh = NH / 2 + 4;
      const tx = Math.abs(ux) < 1e-6 ? Infinity : hw / Math.abs(ux);
      const ty = Math.abs(uy) < 1e-6 ? Infinity : hh / Math.abs(uy);
      const t = Math.min(tx, ty);
      return { x: p.x + ux * t, y: p.y + uy * t };
    }

    function quadMid(a, c, b) {
      return { x: 0.25 * a.x + 0.5 * c.x + 0.25 * b.x, y: 0.25 * a.y + 0.5 * c.y + 0.25 * b.y };
    }

    /* --- 交互：高亮 --- */
    function setStage(text) {
      const t = String(text || '');
      nodeEls.forEach((n) => {
        const hit = matches(t, n.name);
        n.g.classList.toggle('hot', !!hit);
        n.g.classList.toggle('dim', !hit && t.length > 0);
      });
      flowEls.forEach((f) => {
        const hit = matches(t, f.name) || matches(t, f.from) || matches(t, f.to);
        f.g.classList.toggle('hot', !!hit);
        f.g.classList.toggle('dim', !hit && t.length > 0);
      });
    }
    function reset() {
      nodeEls.forEach((n) => { n.g.classList.remove('hot'); n.g.classList.remove('dim'); });
      flowEls.forEach((f) => { f.g.classList.remove('hot'); f.g.classList.remove('dim'); });
    }

    // 悬停时单独高亮该元素
    nodeEls.concat(flowEls).forEach((o) => {
      o.g.addEventListener('mouseenter', () => o.g.classList.add('hover'));
      o.g.addEventListener('mouseleave', () => o.g.classList.remove('hover'));
    });

    return { setStage, reset, svg };
  }

  /* ======================= 2. 定性行为曲线 ======================= */
  const SHAPES = [
    { key: 'osc', words: ['振荡', '波动', '震荡', '反复', '周期', '极限环', '反弹', '陷阱', '来回'] },
    { key: 'fall', words: ['下降', '衰减', '流失', '枯竭', '衰退', '崩塌', '耗尽', '过剩', '积压', '下滑', '收紧', '退出'] },
    { key: 'rise', words: ['增长', '累积', '上升', '扩张', '提升', '扩大', '爬升', '加速', '增加', '溢出', '积累'] },
    { key: 'step', words: ['延迟', '滞后', '阶梯', '到达', '投产', '集中释放', '时滞'] },
  ];

  function shapeOf(text) {
    for (let i = 0; i < SHAPES.length; i++) {
      for (const w of SHAPES[i].words) {
        if (text.indexOf(w) >= 0) return SHAPES[i].key;
      }
    }
    return 'flat';
  }

  /**
   * 依据案例阶段绘制定性行为曲线（示意，非数值仿真）。
   * @returns {object} { setStage(i), reset() }
   */
  function behavior(host, stages) {
    clear(host);
    if (!host) return { setStage() {}, reset() {} };

    const W = 960, H = 340;
    const x0 = 66, x1 = W - 40, yTop = 40, yBot = H - 62;
    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H, class: 'bh-svg',
      preserveAspectRatio: 'xMidYMid meet', role: 'img', 'aria-label': '定性行为曲线',
    }, host);

    const id = 'bh' + (++uid);
    const defs = svgEl('defs', null, svg);
    const g = svgEl('linearGradient', { id: id + 'fill', x1: '0', y1: '0', x2: '0', y2: '1' }, defs);
    svgEl('stop', { offset: '0%', 'stop-color': '#3b82f6', 'stop-opacity': '.30' }, g);
    svgEl('stop', { offset: '100%', 'stop-color': '3b82f6', 'stop-opacity': '.02' }, g);

    // 坐标轴
    const axes = svgEl('g', { class: 'bh-axes' }, svg);
    svgEl('line', { x1: x0, y1: yTop, x2: x0, y2: yBot, class: 'bh-axis' }, axes);
    svgEl('line', { x1: x0, y1: yBot, x2: x1, y2: yBot, class: 'bh-axis' }, axes);
    for (let i = 1; i < 4; i++) {
      const y = yTop + ((yBot - yTop) * i) / 4;
      svgEl('line', { x1: x0, y1: y, x2: x1, y2: y, class: 'bh-grid' }, axes);
    }
    const yLab = svgEl('text', { x: x0 - 12, y: yTop - 14, class: 'bh-axis-label' }, axes);
    yLab.textContent = '关注变量的相对水平（定性示意）';

    const list = Array.isArray(stages) ? stages : [];
    const n = list.length;
    if (!n) return { setStage() {}, reset() {} };

    const step = n > 1 ? (x1 - x0) / (n - 1) : 0;
    const midY = (yTop + yBot) / 2;

    // 依据每阶段的语义决定该段走势
    const pts = [];
    let y = midY + 30;
    for (let i = 0; i < n; i++) {
      const st = list[i];
      const text = (st.name || '') + ' ' + (st.diagram || '');
      const shape = shapeOf(text);
      const x = x0 + step * i;
      if (i === 0) {
        pts.push({ x: x, y: y });
        continue;
      }
      const xPrev = x0 + step * (i - 1);
      const seg = 5;
      for (let k = 1; k <= seg; k++) {
        const t = k / seg;
        const px = xPrev + (x - xPrev) * t;
        let py;
        if (shape === 'rise') {
          py = y - 34 * t - 12 * Math.sin(Math.PI * t);
        } else if (shape === 'fall') {
          py = y + 34 * t + 12 * Math.sin(Math.PI * t);
        } else if (shape === 'osc') {
          py = y + 30 * Math.sin(Math.PI * 2 * t) * (1 - 0.15 * t);
        } else if (shape === 'step') {
          py = y + (t < 0.55 ? 0 : 30 * (t - 0.55) / 0.45);
        } else {
          py = y + 10 * Math.sin(Math.PI * t);
        }
        pts.push({ x: px, y: py });
      }
      y = pts[pts.length - 1].y;
    }

    // 平滑曲线（Catmull-Rom → 三次贝塞尔）
    let d = '';
    for (let i = 0; i < pts.length; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1] || pts[i];
      const p3 = pts[i + 2] || pts[i];
      if (i === 0) { d += 'M ' + p1.x + ' ' + p1.y; continue; }
      const c1x = p1.x + (p2.x - p0.x) / 6, c1y = p1.y + (p2.y - p0.y) / 6;
      const c2x = p2.x - (p3.x - p1.x) / 6, c2y = p2.y - (p3.y - p1.y) / 6;
      d += ' C ' + c1x + ' ' + c1y + ' ' + c2x + ' ' + c2y + ' ' + p2.x + ' ' + p2.y;
    }

    // 面积
    svgEl('path', {
      d: d + ' L ' + pts[pts.length - 1].x + ' ' + yBot + ' L ' + pts[0].x + ' ' + yBot + ' Z',
      fill: 'url(#' + id + 'fill)', class: 'bh-area',
    }, svg);
    svgEl('path', { d: d, class: 'bh-line' }, svg);

    // 阶段标记
    const marks = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + step * i;
      svgEl('line', { x1: x, y1: yBot, x2: x, y2: yBot + 8, class: 'bh-tick' }, svg);
      const t = svgEl('text', { x: x, y: yBot + 26, class: 'bh-tick-label' }, svg);
      t.textContent = '阶段' + (i + 1);
      marks.push(x);
    }

    // 时间游标
    const cursor = svgEl('g', { class: 'bh-cursor' }, svg);
    const cline = svgEl('line', { x1: x0, y1: yTop - 6, x2: x0, y2: yBot, class: 'bh-cursor-line' }, cursor);
    const cdot = svgEl('circle', { cx: x0, cy: midY, r: 8, class: 'bh-cursor-dot' }, cursor);
    const ctext = svgEl('text', { x: x0, y: yTop - 14, class: 'bh-cursor-text' }, cursor);

    // 阶段点在曲线上的高度（用于把游标贴到曲线上）
    const stagePts = [];
    for (let i = 0; i < n; i++) {
      const x = x0 + step * i;
      let best = pts[0];
      for (const p of pts) {
        if (Math.abs(p.x - x) < Math.abs(best.x - x)) best = p;
      }
      stagePts.push({ x: best.x, y: best.y });
    }

    function setStage(i) {
      const idx = Math.max(0, Math.min(n - 1, i));
      const p = stagePts[idx];
      cline.setAttribute('x1', p.x); cline.setAttribute('x2', p.x);
      cdot.setAttribute('cx', p.x); cdot.setAttribute('cy', p.y);
      ctext.setAttribute('x', Math.min(x1 - 60, Math.max(x0 + 30, p.x)));
      ctext.textContent = '阶段 ' + (idx + 1) + ' / ' + n;
      cursor.classList.add('on');
    }

    function reset() { cursor.classList.remove('on'); }

    return { setStage, reset, svg };
  }

  /* ======================= 3. 动态反馈回路 ======================= */
  /**
   * @param {HTMLElement} host
   * @param {'R'|'B'} kind  R = 增强回路，B = 调节回路
   */
  function loop(host, kind) {
    clear(host);
    if (!host) return;
    const R = kind === 'R';
    const W = 520, H = 210;
    const svg = svgEl('svg', {
      viewBox: '0 0 ' + W + ' ' + H, class: 'lp-svg',
      preserveAspectRatio: 'xMidYMid meet', role: 'img',
      'aria-label': R ? '增强回路' : '调节回路',
    }, host);
    const id = 'lp' + (++uid);
    const defs = svgEl('defs', null, svg);
    const m = svgEl('marker', {
      id: id + 'a', viewBox: '0 0 10 10', refX: '9', refY: '5',
      markerWidth: '7', markerHeight: '7', orient: 'auto-start-reverse',
    }, defs);
    svgEl('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: R ? '#b91c1c' : '#1d4ed8' }, m);

    const col = R ? '#b91c1c' : '#1d4ed8';
    const bg = R ? '#fef2f2' : '#eff6ff';

    // 顶部：变量 A
    const box = (cx, cy, label, sub) => {
      const g = svgEl('g', { class: 'lp-box' }, svg);
      const w = 150, h = 52;
      svgEl('rect', { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 12, fill: '#fff', stroke: col, 'stroke-width': 2 }, g);
      const t = svgEl('text', { x: cx, y: cy + (sub ? -2 : 5), class: 'lp-text' }, g);
      t.textContent = label;
      if (sub) {
        const s = svgEl('text', { x: cx, y: cy + 15, class: 'lp-sub' }, g);
        s.textContent = sub;
      }
      return g;
    };

    box(150, 46, R ? '偏离 / 差距' : '现状水平', R ? '偏差扩大' : '与目标的差距');
    box(370, 46, R ? '行动 / 投入' : '调节流量', R ? '投入更多' : '纠正偏差');
    box(260, 168, R ? '系统响应' : '系统响应', R ? '进一步放大差距' : '拉回目标附近');

    // 主路径
    const arc = (d, cls) => svgEl('path', { d: d, class: cls, stroke: col, 'marker-end': 'url(#' + id + 'a)' }, svg);
    arc('M 226 46 L 292 46', 'lp-path');
    arc('M 370 72 C 370 120, 320 128, 300 140', 'lp-path');
    arc('M 220 140 C 195 128, 150 120, 150 72', 'lp-path');

    // 流动虚线（动画）
    const trace = (d) => svgEl('path', { d: d, class: 'lp-trace', stroke: col, 'marker-end': 'url(#' + id + 'a)' }, svg);
    trace('M 226 46 L 292 46');
    trace('M 370 72 C 370 120, 320 128, 300 140');
    trace('M 220 140 C 195 128, 150 120, 150 72');

    // 回路标签
    const tag = svgEl('g', { class: 'lp-tag' }, svg);
    svgEl('rect', { x: 196, y: 96, width: 128, height: 26, rx: 13, fill: bg, stroke: col, 'stroke-width': 1.6 }, tag);
    const tt = svgEl('text', { x: 260, y: 113, class: 'lp-tag-text', fill: col }, tag);
    tt.textContent = R ? 'R 增强回路' : 'B 调节回路';

    // 旋转图标
    const spin = svgEl('g', { class: 'lp-spin', transform: 'translate(260 96)' }, svg);
    svgEl('circle', { r: 15, fill: '#fff', stroke: col, 'stroke-width': 2 }, spin);
    const ar = svgEl('path', {
      d: 'M 0 -9 A 9 9 0 1 1 -8 4', fill: 'none', stroke: col, 'stroke-width': 2.4,
      'stroke-linecap': 'round',
    }, spin);
    svgEl('path', { d: 'M -11 2 L -6 8 L -12 9 Z', fill: col }, spin);
  }

  global.SDDiagram = { stockFlow, behavior, loop, matches, keywordsOf };
})(window);
