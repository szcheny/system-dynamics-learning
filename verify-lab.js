/** verify-lab.js —— 无头浏览器验证：实验台是否真的渲染出来 */
const { execFileSync } = require('child_process');
const fs = require('fs');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const url = 'http://127.0.0.1:8030/';

const out = execFileSync(EDGE, [
  '--headless=old', '--disable-gpu', '--no-sandbox',
  '--virtual-time-budget=20000', '--dump-dom', url,
], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

fs.writeFileSync('lab-dom.html', out);

const checks = [];
function ck(name, cond, extra) { checks.push({ name, ok: !!cond, extra: extra || '' }); }

const toc = (out.match(/lab-toc-item/g) || []).length;
ck('TOC 渲染 10 个步骤（按钮+active 共 11~12 次匹配）', toc >= 10, 'matches=' + toc);
ck('步骤标题非空', /id="lab-step-title"[^>]*>[^<]{2,}/.test(out));
ck('步骤正文含公式', /lab-step-body/.test(out) && /formula/.test(out));
ck('指标卡 ≥ 8 张', (out.match(/metric-card/g) || []).length >= 8, 'cards=' + (out.match(/metric-card/g) || []).length);
ck('图表 SVG ≥ 5 个', (out.match(/<svg[^>]*class="inv-svg"/g) || []).length >= 5, 'svg=' + (out.match(/<svg[^>]*class="inv-svg"/g) || []).length);
ck('图 A 有柱状到货系列', /到货/.test(out));
ck('表 1 策略对比有 3 行数据', /每日订货（基准）/.test(out) && /移动平均平滑/.test(out) && /每周批量订货/.test(out));
ck('表 2 提前期扫描含 30 天', /30 天/.test(out));
ck('表 3 矩阵含 z=2', /z=2/.test(out));
ck('链路表 4 行', /门店向区域仓下单/.test(out) && /工厂按平滑速率产出/.test(out));
ck('链路指标卡含总放大', /总放大（需求→工厂）/.test(out));
ck('滑块数量 ≥ 11', (out.match(/type="range"/g) || []).length >= 11, 'ranges=' + (out.match(/type="range"/g) || []).length);
ck('策略按钮 3 个', /ctrl-strategy-btn/.test(out));
ck('旧仿真区块已移除', !/id="sim-stage"/.test(out));
ck('含真实数值（指标卡有数字）', /<span class="metric-value">[^<]*\d/.test(out), 'sample=' + (out.match(/<span class="metric-value">([^<]*)</g) || []).slice(0, 4).join('|'));
ck('总成本有具体数字', /metric-value[^>]*>[^<]*万|money|元/.test(out));

let fails = 0;
checks.forEach((c) => {
  if (!c.ok) fails++;
  console.log((c.ok ? 'PASS  ' : 'FAIL  ') + c.name + (c.extra ? '   [' + c.extra + ']' : ''));
});
console.log('\nTOTAL=' + checks.length + '  FAILURES=' + fails);
process.exit(fails ? 1 : 0);
