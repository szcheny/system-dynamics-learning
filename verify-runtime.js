'use strict';

/**
 * verify-runtime.js —— 运行时健壮性检查
 *
 * 覆盖三类此前未被验证到的问题：
 *   A. 可复现性：同种子同参数必须得到完全相同的结果（否则页面上的数字无法互相比较）
 *   B. 因果性：参数真的在驱动模型（改参数必须改结果），防止"模型坏了但页面照常渲染"
 *   C. 边界与异常：极端参数组合不崩溃、不出 NaN、满足率不越界
 *
 * 纯计算，不依赖浏览器与服务器。
 */

const N = require('./public/assets/js/network.js');
const L = require('./public/assets/js/inventory.js');

let failures = 0;
function ck(cond, label, extra) {
  if (cond) console.log('PASS  ' + label + (extra ? '   [' + extra + ']' : ''));
  else { failures++; console.log('FAIL  ' + label + (extra ? '   [' + extra + ']' : '')); }
}

/* ==================== A. 可复现性 ==================== */
console.log('--- A. 可复现性 ---');
const a = N.simulateNetwork({ mode: 'pooled' });
const b = N.simulateNetwork({ mode: 'pooled' });
ck(a.metrics.totalDemand === b.metrics.totalDemand, '两次运行总需求完全一致',
  a.metrics.totalDemand.toFixed(4));
ck(Math.abs(a.metrics.totalCost - b.metrics.totalCost) < 1e-6, '两次运行总成本完全一致',
  a.metrics.totalCost.toFixed(4));
ck(JSON.stringify(a.metrics.catMetrics.map((c) => c.ownFill)) ===
   JSON.stringify(b.metrics.catMetrics.map((c) => c.ownFill)), '分品类满足率逐项一致');
ck(JSON.stringify(a.metrics.storeMetrics.map((s) => s.name)) ===
   JSON.stringify(b.metrics.storeMetrics.map((s) => s.name)), '门店名单一致');

/* ==================== B. 因果性（模型确实在响应参数） ==================== */
console.log('\n--- B. 因果性 ---');
const capLow = N.simulateNetwork({ mode: 'pooled', capacity: 600 });
ck(capLow.metrics.totalCost > a.metrics.totalCost, '产能降低 → 总成本上升',
  capLow.metrics.totalCost.toFixed(0) + ' > ' + a.metrics.totalCost.toFixed(0));
ck(capLow.metrics.worstCat.ownFill < a.metrics.worstCat.ownFill, '产能降低 → 最差品类满足率下降',
  (capLow.metrics.worstCat.ownFill * 100).toFixed(1) + '% < ' + (a.metrics.worstCat.ownFill * 100).toFixed(1) + '%');
ck(capLow.metrics.lostUnits > a.metrics.lostUnits, '产能降低 → 缺货件数上升',
  capLow.metrics.lostUnits.toFixed(0) + ' > ' + a.metrics.lostUnits.toFixed(0));

const dec = N.simulateNetwork({ mode: 'decentralized' });
ck(Math.abs(dec.metrics.bullwhipStore - a.metrics.bullwhipDC) > 0.5, '不同模式的牛鞭口径不同',
  'pooled=' + a.metrics.bullwhipDC.toFixed(2) + ' dec=' + dec.metrics.bullwhipStore.toFixed(2));
ck(dec.metrics.avgInvTotal !== a.metrics.avgInvTotal, '不同模式的库存结构不同',
  dec.metrics.avgInvTotal.toFixed(0) + ' vs ' + a.metrics.avgInvTotal.toFixed(0));

const many = N.simulateNetwork({ mode: 'pooled', stores: 12 });
ck(many.metrics.storeMetrics.length === 12, '门店数=12 时逐店指标有 12 条',
  String(many.metrics.storeMetrics.length));
ck(many.metrics.totalDemand > a.metrics.totalDemand, '门店数增加 → 总需求上升',
  many.metrics.totalDemand.toFixed(0) + ' > ' + a.metrics.totalDemand.toFixed(0));

const zeroStock = N.simulateNetwork({ mode: 'pooled', dcSafetyZ: 0, storeSafetyZ: 0, cover: 1 });
ck(zeroStock.metrics.avgInvTotal < a.metrics.avgInvTotal, '安全库存与覆盖天数降低 → 库存下降',
  zeroStock.metrics.avgInvTotal.toFixed(0) + ' < ' + a.metrics.avgInvTotal.toFixed(0));

/* ==================== C. 边界与异常 ==================== */
console.log('\n--- C. 边界与异常输入 ---');
const EDGES = [
  { label: '门店数=1（最小）', cfg: { stores: 1 } },
  { label: '品类数=2（最小）', cfg: { categories: 2 } },
  { label: '品类数=6（最大）', cfg: { categories: 6 } },
  { label: '门店 12 + 品类 6（最大组合）', cfg: { stores: 12, categories: 6 } },
  { label: '需求波动=0（完全确定）', cfg: { demandVol: 0 } },
  { label: '自相关=0.9（强惯性）', cfg: { autocorr: 0.9 } },
  { label: '共同因子=1（完全同步）', cfg: { storeCorr: 1 } },
  { label: '配送延迟=0（即时配送）', cfg: { dcLead: 0 } },
  { label: '工厂提前期=1（最短）', cfg: { factoryLead: 1 } },
  { label: 'DC 停摆 20 天（最长）', cfg: { dcOutage: 20 } },
  { label: '安全库存 z=0', cfg: { dcSafetyZ: 0, storeSafetyZ: 0 } },
  { label: '目标覆盖=1 天', cfg: { cover: 1 } },
  { label: '产能=200（最低）', cfg: { capacity: 200 } },
  { label: '需求基准=10（最低）', cfg: { demandBase: 10 } },
  { label: '需求基准=80（最高）', cfg: { demandBase: 80 } },
];
EDGES.forEach((e) => {
  try {
    const r = N.simulateNetwork(Object.assign({ mode: 'pooled' }, e.cfg));
    const m = r.metrics;
    const topOk = [m.fillRate, m.totalCost, m.avgInvTotal, m.lostUnits, m.capShortUnits]
      .every((v) => isFinite(v));
    const catsOk = m.catMetrics.every((c) => isFinite(c.ownFill) && isFinite(c.demand) && isFinite(c.totalCost));
    const storesOk = m.storeMetrics.every((s) => isFinite(s.fillRate) && isFinite(s.demand) && isFinite(s.totalCost));
    const rangeOk = m.fillRate >= 0 && m.fillRate <= 1;
    ck(topOk && catsOk && storesOk && rangeOk, '边界 ' + e.label,
      'fill=' + (m.fillRate * 100).toFixed(2) + '% cost=' + Math.round(m.totalCost) +
      ' 店=' + m.storeMetrics.length + ' 类=' + m.catMetrics.length);
  } catch (err) {
    ck(false, '边界 ' + e.label, '抛异常: ' + err.message);
  }
});

/* 配送延迟为 0 曾因到货键与入库步骤错位而整网断供（满足率 0%），这里锁死回归 */
const zero = N.simulateNetwork({ mode: 'pooled', dcLead: 0 });
ck(zero.metrics.fillRate > 0.8, '配送延迟=0 时不出现整网断供（回归防护）',
  (zero.metrics.fillRate * 100).toFixed(2) + '%');

/* 产能收紧时总成本必须上升（曾因缺货代价口径不完整而出现成本倒挂） */
ck(capLow.metrics.totalCost > a.metrics.totalCost,
  '产能收紧时总成本上升（回归防护：缺货代价口径完整）',
  capLow.metrics.totalCost.toFixed(0) + ' > ' + a.metrics.totalCost.toFixed(0));

/* ==================== D. 单店进销存引擎 ==================== */
console.log('\n--- D. 单店进销存引擎 ---');
try {
  const s = L.simulate({});
  ck(s && s.metrics && isFinite(s.metrics.totalCost), '单店仿真总成本有效',
    s.metrics.totalCost.toFixed(0));
  ck(s.metrics.fillRate >= 0 && s.metrics.fillRate <= 1, '单店满足率在 [0,1]',
    (s.metrics.fillRate * 100).toFixed(2) + '%');
} catch (e) {
  ck(false, '单店仿真', e.message);
}

/* ==================== E. 异常输入不崩溃 ==================== */
console.log('\n--- E. 异常输入 ---');
try {
  const bad = N.simulateNetwork({ mode: '__不存在的模式__' });
  ck(bad && bad.metrics && isFinite(bad.metrics.fillRate), '未知 mode 回退到可用模式',
    bad.mode + ' fill=' + (bad.metrics.fillRate * 100).toFixed(2) + '%');
} catch (e) { ck(false, '未知 mode', e.message); }
try {
  const neg = N.simulateNetwork({ mode: 'pooled', capacity: -100 });
  ck(neg && neg.metrics && isFinite(neg.metrics.totalCost), '负产能不产生 NaN',
    'cost=' + Math.round(neg.metrics.totalCost));
} catch (e) { ck(false, '负产能', e.message); }
try {
  const weird = N.simulateNetwork({ mode: 'pooled', stores: 1.5, categories: 2.7 });
  ck(weird && weird.metrics && isFinite(weird.metrics.totalCost), '非整数门店/品类数不产生 NaN',
    '店=' + weird.metrics.storeMetrics.length + ' 类=' + weird.metrics.catMetrics.length);
} catch (e) { ck(false, '非整数参数', e.message); }

console.log('\nFAILURES=' + failures);
process.exit(failures ? 1 : 0);
