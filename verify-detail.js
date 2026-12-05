'use strict';
/** 校验"详细展示"功能：结构化字段齐全 + 前端渲染入口就位。 */
const http = require('http');

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: 8030, path: p }, (res) => {
      let b = '';
      res.on('data', (data) => (b += data));
      res.on('end', () => resolve({ code: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

let fail = 0;
const ck = (l, c, x) => { console.log((c ? 'PASS  ' : 'FAIL  ') + l + (x ? '  [' + x + ']' : '')); if (!c) fail++; };

(async () => {
  const html = await get('/');
  ck('HTML: 研究背景区块', html.body.includes('cm-background-block'));
  ck('HTML: 存量/流量区块', html.body.includes('cm-model-block'));
  ck('HTML: 存量列表', html.body.includes('cm-stocks'));
  ck('HTML: 流量列表', html.body.includes('cm-flows'));
  ck('HTML: 情景与结果区块', html.body.includes('cm-scenario-block'));
  ck('HTML: 情景列表', html.body.includes('cm-scenarios'));
  ck('HTML: 数据说明', html.body.includes('cm-datanote'));
  ck('HTML: 学习要点区块', html.body.includes('cm-lesson-block'));

  const js = await get('/assets/js/app.js');
  ck('JS: renderDetail 函数', js.body.includes('function renderDetail'));
  ck('JS: 渲染存量', js.body.includes("getElementById('cm-stocks')"));
  ck('JS: 渲染流量', js.body.includes("getElementById('cm-flows')"));
  ck('JS: 渲染情景', js.body.includes("getElementById('cm-scenarios')"));
  ck('JS: 渲染背景', js.body.includes("'cm-background-block', 'cm-background'"));
  ck('JS: 渲染学习要点', js.body.includes("'cm-lesson-block', 'cm-lesson'"));
  ck('JS: 背景/学习要点元素 id 与 HTML 对应',
    html.body.includes('id="cm-background"') && html.body.includes('id="cm-lesson"') &&
    html.body.includes('id="cm-background-block"') && html.body.includes('id="cm-lesson-block"'));
  ck('JS: 调用 renderDetail', js.body.includes('renderDetail(c)'));

  const css = await get('/assets/css/styles.css');
  ck('CSS: .detail-block', css.body.includes('.detail-block'));
  ck('CSS: .model-grid', css.body.includes('.model-grid'));
  ck('CSS: .scenario-list', css.body.includes('.scenario-list'));
  ck('CSS: .pill.stock / .pill.flow', css.body.includes('.pill.stock') && css.body.includes('.pill.flow'));

  const api = JSON.parse((await get('/api/cases')).body);
  ck('案例总数 18', api.count === 18, 'count=' + api.count);

  let items = 0;
  api.cases.forEach((c) => {
    const ok = c.background && c.background.length > 80 &&
      c.lesson && c.lesson.length > 30 &&
      c.dataNote && c.dataNote.length > 15 &&
      Array.isArray(c.stocks) && c.stocks.length >= 3 &&
      Array.isArray(c.flows) && c.flows.length >= 3 &&
      Array.isArray(c.scenarios) && c.scenarios.length >= 2 &&
      c.stocks.every((s) => s.name && s.desc) &&
      c.flows.every((f) => f.name && f.from && f.to) &&
      c.scenarios.every((s) => s.name && s.result);
    if (ok) items++;
    else console.log('   INCOMPLETE: ' + c.id);
  });
  ck('全部 18 个案例字段完整', items === 18, items + '/18');

  const sample = api.cases.find((c) => c.id === 'sd-tripartite-commons-regulation');
  ck('样例：存量命名规范', sample.stocks.every((s) => s.unit), sample.stocks.map((s) => s.name).join('/'));
  ck('样例：流量含源→目标', sample.flows.every((f) => f.from && f.to));

  const totalChars = api.cases.reduce((a, c) =>
    a + (c.background || '').length + (c.lesson || '').length + (c.dataNote || '').length +
    (c.detail || '').length, 0);
  console.log('\nTOTAL_NARRATIVE_CHARS=' + totalChars);
  console.log('FAILURES=' + fail);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('VERIFY_ERROR ' + (e && e.message)); process.exit(1); });
