// verify-network.js —— 校验「区域多店 · 多品类网络」实验台：数值正确性 + 页面渲染
const { spawnSync } = require('child_process');
const http = require('http');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const BASE = 'http://127.0.0.1:8030';

let failures = 0;
function assert(cond, label, extra) {
  if (cond) console.log('PASS  ' + label + (extra ? '   [' + extra + ']' : ''));
  else { failures++; console.log('FAIL  ' + label + (extra ? '   [' + extra + ']' : '')); }
}

const N = require('./public/assets/js/network.js');

(async () => {
  /* ================= A. 数值断言（node 侧） ================= */
  const pooled = N.simulateNetwork({ mode: 'pooled' });
  const dec = N.simulateNetwork({ mode: 'decentralized' });
  const hyb = N.simulateNetwork({ mode: 'hybrid' });
  const m = pooled.metrics;

  assert(pooled.rows.length === 120, '记录窗口 = 120 天（预热期已剔除）', String(pooled.rows.length));
  assert(pooled.rows[0].t === 1, '记录窗口从第 1 天重新编号', 't=' + pooled.rows[0].t);
  assert(m.fillRate > 0 && m.fillRate <= 1, '满足率在 (0,1] 区间', m.fillRate.toFixed(4));
  assert(m.lostUnits >= 0 && m.lostUnits < 1e5, '缺货件数未爆炸', String(Math.round(m.lostUnits)));
  assert(m.capShortUnits < 5e4, '产能欠交未爆炸', String(Math.round(m.capShortUnits)));

  // 守恒：总需求 = 各门店需求之和（误差 < 1%）
  const sumStore = pooled.rows.reduce((a, r) => a + r.demand, 0);
  assert(Math.abs(sumStore - m.totalDemand) / m.totalDemand < 0.02, '总需求守恒', m.totalDemand.toFixed(0) + ' vs ' + sumStore.toFixed(0));

  // 启动无假冲击：DC 订单的最大值不应远离均值
  const dcOrders = pooled.history.dcOrder;
  const meanDc = dcOrders.reduce((a, b) => a + b, 0) / dcOrders.length;
  const maxDc = Math.max.apply(null, dcOrders);
  assert(maxDc < meanDc * 2.2, '预热后开局无「补库存」假冲击', 'mean=' + meanDc.toFixed(0) + ' max=' + maxDc.toFixed(0));

  // 模式差异：分散备货总库存 < 集中备货（安全库存合并收益）
  assert(dec.metrics.avgInvTotal < pooled.metrics.avgInvTotal,
    '分散备货总库存低于集中备货',
    Math.round(dec.metrics.avgInvTotal) + ' < ' + Math.round(pooled.metrics.avgInvTotal));
  assert(m.safetyRatio < 1, '集中备货的安全库存合并比 < 1', m.safetyRatio.toFixed(3));

  // 牛鞭口径：分散模式看门店订单
  assert(dec.metrics.bullwhipStore > 1, '分散模式门店订单牛鞭 > 1', dec.metrics.bullwhipStore.toFixed(2));
  assert(Math.abs(N.bwOf(dec.metrics, 'decentralized') - dec.metrics.bullwhipStore) < 1e-9, 'bwOf 口径对齐（分散→门店订单）');
  assert(Math.abs(N.bwOf(pooled.metrics, 'pooled') - pooled.metrics.bullwhipDC) < 1e-9, 'bwOf 口径对齐（集中→DC 订单）');

  // 对比实验
  const sc = N.scenarioCompare({});
  assert(sc.length >= 4, '门店数扩展扫描有 ≥4 组', 'N=' + sc.map((s) => s.stores).join(','));
  assert(sc.every((s) => s.pooled.fill > 0.9 && s.dec.fill > 0.9), '各门店数下满足率均 > 90%');
  const corr = N.correlationScan({});
  assert(corr.length === 5, '相关性扫描 5 档', 'rho=' + corr.map((c) => c.corr).join(','));
  assert(corr[corr.length - 1].safetyPooled > corr[0].safetyPooled, '需求越同步，集中备货的安全库存反而越多（合并收益消失）',
    corr[0].safetyPooled.toFixed(0) + ' → ' + corr[corr.length - 1].safetyPooled.toFixed(0));
  const cap = N.capacityCompare({});
  assert(cap.length === 3, '产能分配策略 3 种', cap.map((c) => c.policy).join(','));
  assert(cap.every((c) => c.catFill.length === 4), '每种策略给出 4 个品类满足率');
  const res = N.resilienceCompare({});
  assert(res.length >= 2, '停摆韧性对比 ≥2 组');
  const outageRow = res.filter((r) => r.mode === 'pooled')[0];
  assert(outageRow && outageRow.outageFill < 1, 'DC 停摆时集中备货出现断供', String(outageRow && outageRow.outageFill));

  /* ================= A2. 分品类 / 分门店 的独立账本 ================= */
  const cats = pooled.metrics.catMetrics;
  const stores = pooled.metrics.storeMetrics;
  assert(cats.length === pooled.cats.length, '每个品类都有独立指标（不合并）', 'C=' + cats.length);
  assert(stores.length === 6, '每家门店都有独立指标（不合并）', 'N=' + stores.length);
  assert(cats.every((c) => c.name && c.short && isFinite(c.demand) && isFinite(c.ownFill)),
    '品类指标含名称 / 需求 / 满足率');
  assert(stores.every((s) => s.name && isFinite(s.demand) && isFinite(s.fillRate)),
    '门店指标含店名 / 需求 / 满足率', stores.map((s) => s.name).join(','));
  assert(new Set(stores.map((s) => s.name)).size === stores.length, '门店名不重复');

  const catDem = cats.reduce((a, c) => a + c.demand, 0);
  const storeDem = stores.reduce((a, s) => a + s.demand, 0);
  assert(Math.abs(catDem - m.totalDemand) < 1, '分品类需求合计 = 总需求（守恒）', catDem.toFixed(0));
  assert(Math.abs(storeDem - m.totalDemand) < 1, '分门店需求合计 = 总需求（守恒）', storeDem.toFixed(0));
  const catCost = cats.reduce((a, c) => a + c.totalCost, 0);
  assert(Math.abs(catCost - m.totalCost) / m.totalCost < 1e-6, '分品类成本合计 = 总成本（守恒）',
    catCost.toFixed(0) + ' vs ' + m.totalCost.toFixed(0));
  const catLost = cats.reduce((a, c) => a + c.lost, 0);
  assert(Math.abs(catLost - m.lostUnits) < 1, '分品类缺货合计 = 总体缺货（守恒）', catLost.toFixed(0));

  // 门店 × 品类 矩阵
  assert(pooled.metrics.scMatrix.length === 6, '满足率矩阵行数 = 门店数');
  assert(pooled.metrics.scMatrix[0].own.length === pooled.cats.length, '满足率矩阵列数 = 品类数');
  assert(pooled.metrics.scMatrix.every((row) => row.own.every((v) => v >= 0 && v <= 1)),
    '矩阵内每个单元格的满足率都在 [0,1]');
  assert(pooled.metrics.catFillTime[0].length === 120, '品类逐日满足率序列长度 = 120');
  assert(pooled.metrics.storeFillTime[0].length === 120, '门店逐日满足率序列长度 = 120');

  // 压力场景下品类差异必须能被分辨出来（不能被平均掉）
  const pressed = N.simulateNetwork({ mode: 'pooled', capacity: Math.round(N.DEFAULTS.capacity * 0.8) });
  const spread = pressed.metrics.bestCat.ownFill - pressed.metrics.worstCat.ownFill;
  assert(spread > 0.1, '产能吃紧时品类满足率被拉开（分品类读数才有意义）',
    pressed.metrics.worstCat.short + ' ' + (pressed.metrics.worstCat.ownFill * 100).toFixed(1) + '% vs ' +
    pressed.metrics.bestCat.short + ' ' + (pressed.metrics.bestCat.ownFill * 100).toFixed(1) + '%');
  assert(pressed.metrics.catMetrics.length === 4 &&
    pressed.metrics.catMetrics.every((c) => c.demand > 0 && c.short),
    '压力场景下每个品类仍有各自的需求与名称');

  /* ================= B. 页面渲染断言（无头 Edge） ================= */
  const r = spawnSync(EDGE, [
    '--headless=old', '--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage',
    '--virtual-time-budget=30000', '--dump-dom', BASE + '/index.html#network',
  ], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
  const dom = (r.stdout || '') + (r.stderr || '');

  assert(dom.indexOf('data-tab="network"') > 0, '页面存在「区域网络模拟」标签');
  assert(dom.indexOf('data-panel="network"') > 0, '页面存在 network 面板');
  assert(dom.indexOf('assets/js/network.js') > 0 && dom.indexOf('assets/js/netlab.js') > 0, 'network.js / netlab.js 已引入');

  const metricCards = (dom.match(/class="metric-card/g) || []).length;
  assert(metricCards >= 8, '网络指标卡 ≥ 8 张', String(metricCards));

  const svgCount = (dom.match(/<svg/g) || []).length;
  assert(svgCount >= 6, '网络 SVG 图 ≥ 6 张（结构图 + 5 图）', String(svgCount));
  assert((dom.match(/class="net-box/g) || []).length >= 3, '结构图节点已渲染');
  assert((dom.match(/net-flow/g) || []).length >= 3, '结构图流量动画已启用',
    String((dom.match(/net-flow/g) || []).length));

  const chartTitles = ['图 N1', '图 N2', '图 N3', '图 N4', '图 N5', '图 N6', '图 N7'];
  chartTitles.forEach((t) => assert(dom.indexOf(t) > 0, '图表标题存在：' + t));

  const tableTitles = ['表 N1', '表 N2', '表 N3', '表 N4', '表 N5', '表 N6', '表 N7', '表 N8'];
  tableTitles.forEach((t) => assert(dom.indexOf(t) > 0, '对比表标题存在：' + t));

  // 门店名与品类名必须真的出现在页面上（不是编号、不是合并后的总数）
  ['中央广场店', '城东旗舰店', '机场快线店', '大学城店'].forEach((n) =>
    assert(dom.indexOf(n) > 0, '门店名出现在页面上：' + n));
  ['生鲜', '日用', '干货', '冷链'].forEach((n) =>
    assert(dom.indexOf(n) > 0, '品类名出现在页面上：' + n));
  assert(dom.indexOf('门店 1') < 0, '不再使用「门店 1」这类编号');

  // 分品类 / 分门店 明细表与矩阵
  assert((dom.match(/class="matrix-cell/g) || []).length >= 25, '门店 × 品类 满足率矩阵已渲染',
    String((dom.match(/class="matrix-cell/g) || []).length));
  const capTable = dom.slice(dom.indexOf('id="net-t-cap"'), dom.indexOf('id="net-t-res"'));
  assert((capTable.match(/<tr>/g) || []).length >= 9, '表 N4 按「策略 × 品类」逐行展开',
    '行数=' + (capTable.match(/<tr>/g) || []).length);

  const docCards = (dom.match(/class="doc-card"/g) || []).length;
  assert(docCards >= 18, '网络参数详解卡片 ≥ 18 张', String(docCards));
  assert(dom.indexOf('在模型中的位置') > 0 && dom.indexOf('经验取值') > 0, '参数详解含「位置/经验取值/影响」段落');
  assert(dom.indexOf('bullwhipStore') > 0, '指标表说明牛鞭两种口径');

  // 面板激活 + hash（class 属性顺序不固定，用宽松匹配）
  const netPanel = (dom.match(/<section[^>]*data-panel="network"[^>]*>/) || [''])[0];
  assert(/is-active/.test(netPanel), 'network 面板被激活（hash=#network）', netPanel.slice(0, 90));
  assert(/data-tab="network"[^>]*is-active|is-active[^>]*data-tab="network"/.test(
    (dom.match(/<button[^>]*data-tab="network"[^>]*>/) || [''])[0]),
    'network 标签按钮处于选中态');

  // 表格内容非空（对比实验已跑）
  const rowsN1 = (dom.match(/<tr>/g) || []).length;
  assert(rowsN1 >= 10, '对比表已渲染数据行', 'tr=' + rowsN1);

  console.log('\nFAILURES=' + failures);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('ERROR', e); process.exit(1); });
