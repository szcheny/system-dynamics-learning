// verify-paramdoc.js —— 校验「参数概念详解」模块：每个滑块都有概念解释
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
  const r = spawnSync(EDGE, [
    '--headless=old', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--virtual-time-budget=20000', '--dump-dom', BASE + '/index.html',
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const dom = (r.stdout || '') + (r.stderr || '');

  // 1) 参数详解卡片数量与关键内容
  const cardCount = (dom.match(/class="doc-card"/g) || []).length;
  assert(cardCount >= 18, '参数详解卡片 ≥ 18 张', String(cardCount));

  const keys = ['demandMean', 'demandVol', 'autocorr', 'leadTime', 'coverDays', 'safetyZ',
    'holdingCost', 'stockoutCost', 'orderCost', 'returnRate', 'moq', 'strategy',
    'maWindow', 'weeklyInterval', 'scrapRate', 'days', 'seed',
    'chainCover', 'chainTau', 'chainD2', 'chainD3'];
  const missing = keys.filter((k) => dom.indexOf('data-key="' + k + '"') < 0);
  assert(missing.length === 0, '全部 21 个参数都有独立概念卡片', missing.join(','));

  // 2) 每个卡片都包含四段内容：概念 / 位置 / 经验取值 / 调参影响
  const needTags = ['在模型中的位置', '经验取值', '调参会怎样'];
  needTags.forEach((t) => {
    const n = (dom.match(new RegExp(t, 'g')) || []).length;
    assert(n >= cardCount, '每张卡片都有「' + t + '」段落', t + '=' + n);
  });

  // 3) 指标含义表
  assert((dom.match(/class="tl-first"/g) || []).length > 0, '指标含义表已渲染');
  assert(dom.indexOf('牛鞭倍数') > 0 && dom.indexOf('怎么读') > 0, '指标表含计算方式与解读列');

  // 4) ⓘ 按钮：数量 = 滑块数 + 策略 + 链路滑块
  const infoBtns = (dom.match(/class="ctrl-info"/g) || []).length;
  assert(infoBtns >= 15, '滑块旁的 ⓘ 详解按钮 ≥ 15 个', String(infoBtns));

  // 5) 关键概念关键词抽查
  ['自相关系数', '最小起订量', '安全库存系数', '指数平滑', '目标水位', '方差比']
    .forEach((w) => assert(dom.indexOf(w) >= 0, '包含概念词：' + w));

  console.log('\nFAILURES=' + failures);
  process.exit(failures ? 1 : 0);
})();
