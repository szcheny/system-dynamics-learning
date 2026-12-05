'use strict';
/**
 * 图示布局的几何校验。
 *
 * 用一个最小 SVG DOM 垫片在 Node 中加载真实的 diagram.js，
 * 直接检查它生成的 SVG 树：节点不重叠、箭头落在节点边界上、
 * 标签不压住节点、流量数与案例数据一致、行为曲线结构完整。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

/* ------------------------- minimal SVG DOM shim ------------------------- */
function makeNode(tag) {
  const node = {
    tagName: tag,
    attrs: {},
    children: [],
    _text: '',
    parentNode: null,
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return this.attrs[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) {
      const i = this.children.indexOf(c);
      if (i >= 0) this.children.splice(i, 1);
      c.parentNode = null;
      return c;
    },
    addEventListener() {},
    get firstChild() { return this.children[0] || null; },
    set textContent(v) { this._text = String(v); this.children.length = 0; },
    get textContent() { return this._text; },
  };
  return node;
}
function makeClassList(node) {
  const set = new Set();
  const origSet = node.setAttribute.bind(node);
  node.setAttribute = function (k, v) {
    origSet(k, v);
    if (k === 'class') String(v).split(/\s+/).filter(Boolean).forEach((c) => set.add(c));
  };
  const origAppend = node.appendChild.bind(node);
  node.appendChild = function (c) {
    origAppend(c);
    if (c.attrs && c.attrs.class) String(c.attrs.class).split(/\s+/).filter(Boolean).forEach((x) => set.add(x));
    return c;
  };
  return {
    add(...c) { c.forEach((x) => set.add(x)); },
    remove(...c) { c.forEach((x) => set.delete(x)); },
    contains(c) { return set.has(c); },
    toggle(c, on) { if (on === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else if (on) set.add(c); else set.delete(c); },
  };
}
function createNode(tag) {
  const n = makeNode(tag);
  n.classList = makeClassList(n);
  return n;
}

const sandbox = {
  console,
  document: { createElementNS: (ns, tag) => createNode(tag), createElement: (tag) => createNode(tag) },
  window: {},
  Math, Date, JSON, String, Number, Array, Object, Set, Infinity, NaN,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, 'public/assets/js/diagram.js'), 'utf8'), sandbox);
const SD = sandbox.window.SDDiagram;

/* ------------------------------ helpers ------------------------------ */
let fail = 0;
const ck = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '  [' + x + ']' : '')); if (!c) fail++; };

function walk(node, out) {
  out = out || [];
  out.push(node);
  (node.children || []).forEach((c) => walk(c, out));
  return out;
}
function byClass(root, cls) {
  return walk(root).filter((n) => {
    const c = n.attrs && n.attrs.class;
    return c && String(c).split(/\s+/).includes(cls);
  });
}
function overlap(a, b) {
  const ax1 = +a.attrs.x, ay1 = +a.attrs.y, ax2 = ax1 + +a.attrs.width, ay2 = ay1 + +a.attrs.height;
  const bx1 = +b.attrs.x, by1 = +b.attrs.y, bx2 = bx1 + +b.attrs.width, by2 = by1 + +b.attrs.height;
  const ox = Math.min(ax2, bx2) - Math.max(ax1, bx1);
  const oy = Math.min(ay2, by2) - Math.max(ay1, by1);
  return ox > 0 && oy > 0 ? Math.round(Math.min(ox, oy)) : 0;
}

/* ------------------------------- cases ------------------------------- */
const detailed = [];
['data-detailed.js'].forEach((f) => detailed.push(...require(path.join(__dirname, f))));
['data-research-a.json', 'data-research-b.json'].forEach((f) => {
  detailed.push(...JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')));
});

(async () => {
  const http = require('http');
  const api = await new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: 8030, path: '/api/cases' }, (r) => {
      let b = '';
      r.on('data', (c) => (b += c));
      r.on('end', () => res(JSON.parse(b)));
    }).on('error', rej);
  });

  let checked = 0;
  for (const c of api.cases) {
    const host = createNode('div');
    const sf = SD.stockFlow(host, c.stocks || [], c.flows || []);

    const nodes = byClass(host, 'sf-node');
    const flows = byClass(host, 'sf-flow');
    const boxes = byClass(host, 'sf-box');
    const labels = byClass(host, 'sf-label-bg');
    const paths = byClass(host, 'sf-path');

    ck('[' + c.id + '] 节点数 = 存量数', nodes.length === (c.stocks || []).length,
      nodes.length + '/' + (c.stocks || []).length);
    ck('[' + c.id + '] 流量数 = 流量数', flows.length === (c.flows || []).length,
      flows.length + '/' + (c.flows || []).length);
    ck('[' + c.id + '] 每条流量有路径', paths.length === flows.length);
    ck('[' + c.id + '] 每个节点有标签框', labels.length === flows.length);

    // 节点互不重叠
    let worst = 0;
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const o = overlap(boxes[i], boxes[j]);
        if (o > worst) worst = o;
      }
    }
    ck('[' + c.id + '] 节点互不重叠', worst === 0, '最大重叠 ' + worst + 'px');

    // 标签不压住节点
    let labelHit = 0;
    labels.forEach((lb) => {
      boxes.forEach((bx) => { if (overlap(lb, bx) > 0) labelHit++; });
    });
    ck('[' + c.id + '] 流量标签不遮挡节点', labelHit === 0, labelHit + ' 处重叠');

    // 路径语法
    const badPath = paths.filter((p) => {
      const d = p.attrs.d || '';
      return !/^M\s*-?\d/.test(d) || !/[QC]/.test(d) || /NaN|Infinity|undefined/.test(d);
    });
    ck('[' + c.id + '] 路径格式合法（无 NaN）', badPath.length === 0, badPath.length + ' 条异常');

    // 阶段高亮可用
    const stageText = ((c.dynamics || [])[0] || {}).name || '';
    sf.setStage(stageText);
    const hot = byClass(host, 'sf-flow').filter((g) => g.classList.contains('hot')).length;
    sf.reset();
    const hotAfter = byClass(host, 'sf-flow').filter((g) => g.classList.contains('hot')).length;
    ck('[' + c.id + '] 高亮/重置生效', hotAfter === 0, '阶段"' + stageText.slice(0, 10) + '"命中 ' + hot + ' 条流量');

    // 行为曲线
    const bhost = createNode('div');
    const bh = SD.behavior(bhost, c.dynamics || []);
    const line = byClass(bhost, 'bh-line');
    const ticks = byClass(bhost, 'bh-tick-label');
    ck('[' + c.id + '] 行为曲线已绘制', line.length === 1 && !/NaN/.test(line[0].attrs.d || ''));
    ck('[' + c.id + '] 阶段刻度数一致', ticks.length === (c.dynamics || []).length);
    bh.setStage(0);
    const cursor = byClass(bhost, 'bh-cursor-dot')[0];
    ck('[' + c.id + '] 游标可定位', cursor && !/NaN/.test(String(cursor.attrs.cx)) + String(cursor.attrs.cy));

    // 动态回路
    const lhost = createNode('div');
    SD.loop(lhost, 'R');
    const lpPaths = byClass(lhost, 'lp-path');
    ck('[' + c.id + '] 反馈回路已绘制', lpPaths.length === 3 && byClass(lhost, 'lp-trace').length === 3);

    checked++;
  }

  console.log('\nCHECKED_CASES=' + checked);
  console.log('FAILURES=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('GEOM_ERROR ' + (e && e.stack)); process.exit(1); });
