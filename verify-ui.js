// verify-ui.js —— UI 标签化重构回归：无头 Edge 驱动 dev-ui-check.html，逐项断言
const { spawnSync } = require('child_process');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:8030';

let failures = 0;
function assert(cond, label, extra) {
  if (cond) console.log('PASS  ' + label + (extra ? '   [' + extra + ']' : ''));
  else { failures++; console.log('FAIL  ' + label + (extra ? '   [' + extra + ']' : '')); }
}

function get(path) {
  return new Promise((resolve, reject) => {
    http.get(BASE + path, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}

(async () => {
  const html = await get('/dev-ui-check.html');
  assert(html.length > 500, 'dev-ui-check.html 可访问');

  const r = spawnSync(EDGE, [
    '--headless=old', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--virtual-time-budget=15000', '--dump-dom', BASE + '/dev-ui-check.html',
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

  const out = (r.stdout || '') + (r.stderr || '');
  const m = out.match(/RESULT\|([^<]*)/);
  assert(!!m, '无头浏览器返回结果');
  if (!m) { console.log('FAILURES=' + failures); process.exit(1); }

  const kv = {};
  m[1].split('|').forEach((seg) => {
    const i = seg.indexOf('=');
    if (i > 0) kv[seg.slice(0, i)] = seg.slice(i + 1);
  });

  assert(kv.tabs === '6', '主标签数量 = 6（概览/知识/案例/模拟/区域网络/新增）', kv.tabs);
  assert(kv.panels === '6', '面板数量 = 6', kv.panels);
  assert(kv.init === 'home', '默认展示概览面板', kv.init);

  ['home', 'knowledge', 'cases', 'lab', 'network', 'add'].forEach((n) => {
    assert(kv[n] === n + '/hash=#' + n, '点击标签「' + n + '」切换面板并同步 hash', kv[n]);
  });

  assert(kv['stat-cases'] === '18', '概览统计：案例数 = 18', kv['stat-cases']);
  assert(kv['stat-cats'] === '15', '概览统计：分类数 = 15', kv['stat-cats']);
  assert(kv['tab-badge'] === '18', '案例库标签角标 = 18', kv['tab-badge']);

  assert(kv.subtabs === '5', '知识子标签数量 = 5', kv.subtabs);
  ['concept', 'method', 'glossary', 'pitfall', 'path'].forEach((s) => {
    assert(kv['sub-' + s] === s, '子标签「' + s + '」切换正确', kv['sub-' + s]);
  });

  assert(kv['entry-goto-lab'] === 'lab', '入口卡片 data-goto 跳转正确', kv['entry-goto-lab']);
  assert(kv['case-cards'] === '18', '案例库渲染 18 张卡片', kv['case-cards']);
  assert(kv.filters === '16', '案例分类筛选器 16 个（全部 + 15 类）', kv.filters);
  assert(/show/.test(kv.modal || ''), '点击案例卡片可打开弹窗', kv.modal);

  console.log('\nFAILURES=' + failures);
  process.exit(failures ? 1 : 0);
})();
