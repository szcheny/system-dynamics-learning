'use strict';
/**
 * End-to-end test against the running app on 127.0.0.1:8030.
 * Mirrors exactly what the browser form sends for a new case.
 */
const http = require('http');

function req(method, p, obj, adminToken) {
  return new Promise((resolve, reject) => {
    const payload = obj === undefined ? null : JSON.stringify(obj);
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (adminToken) headers['X-Admin-Token'] = adminToken;
    const r = http.request({ host: '127.0.0.1', port: 8030, path: p, method, headers }, (res) => {
      let b = '';
      res.on('data', (c) => (b += c));
      res.on('end', () => { let j = null; try { j = JSON.parse(b); } catch (_) {} resolve({ code: res.statusCode, body: b, json: j }); });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

let failures = 0;
function check(label, cond, extra) {
  console.log((cond ? 'PASS  ' : 'FAIL  ') + label + (extra ? '  [' + extra + ']' : ''));
  if (!cond) failures++;
}

(async () => {
  const page = await req('GET', '/');
  check('GET / returns the learning page', page.code === 200 && page.body.includes('系统动力学'), 'HTTP ' + page.code);
  check('page links the stylesheet', page.body.includes('assets/css/styles.css'));
  check('page links the script', page.body.includes('assets/js/app.js'));

  const css = await req('GET', '/assets/css/styles.css');
  check('GET stylesheet', css.code === 200 && css.body.length > 1000, 'HTTP ' + css.code);

  const js = await req('GET', '/assets/js/app.js');
  check('GET script', js.code === 200 && js.body.length > 1000, 'HTTP ' + js.code);

  const list = await req('GET', '/api/cases');
  check('GET /api/cases -> 200', list.code === 200);
  const BASE = (list.json && list.json.count) || 0;
  check('case library has at least the 5 seed cases', BASE >= 5, 'count=' + BASE);
  const titles = (list.json.cases || []).map((c) => c.title);
  ['商品库存管理', '生产系统预测', '经营预测', '客户满意度系统', '公园客流管理'].forEach((t) => {
    check('seed case present: ' + t, titles.indexOf(t) >= 0);
  });

  // Exactly the payload the browser form posts.
  const formPayload = {
    title: '供应链需求预测',
    id: 'supply-demand',
    category: '运营 / Operations',
    emoji: '📌',
    short: '需求波动沿供应链放大，形成牛鞭效应。',
    detail: '从终端需求到上游产能的逐级放大。',
    learningPoints: ['需求放大', '延迟累积'],
    dynamics: [
      { name: '需求激增 阶段1', diagram: '终端订单上升' },
      { name: '产能扩张 阶段2', diagram: '上游提前扩产' },
    ],
  };
  const added = await req('POST', '/api/cases', formPayload);
  check('POST /api/cases accepts the browser payload', added.code === 200 && added.json.ok === true,
    'HTTP ' + added.code + ' ' + added.body);

  const after = await req('GET', '/api/cases');
  check('new case appears in the list', after.json.count === BASE + 1 && after.json.cases.some((c) => c.id === 'supply-demand'),
    'count=' + after.json.count);

  const single = await req('GET', '/api/cases/supply-demand');
  check('GET /api/cases/:id returns it', single.code === 200 && single.json.case.title === '供应链需求预测');

  // Merge semantics: same id updates instead of duplicating.
  const merged = await req('POST', '/api/cases', Object.assign({}, formPayload, { title: '供应链需求预测（已更新）' }));
  const afterMerge = await req('GET', '/api/cases');
  check('same id updates instead of duplicating', afterMerge.json.count === BASE + 1 && merged.json.updated === true,
    'count=' + afterMerge.json.count);

  // Cleanup (admin token required for DELETE).
  const del = await req('DELETE', '/api/cases/supply-demand');
  check('DELETE without admin token is rejected', del.code === 401, 'HTTP ' + del.code);

  const delAdmin = await req('DELETE', '/api/cases/supply-demand', undefined, 'admin-secret-token');
  check('DELETE with admin token removes the case', delAdmin.code === 200, 'HTTP ' + delAdmin.code);

  const final = await req('GET', '/api/cases');
  check('back to the original case count after cleanup', final.json.count === BASE, 'count=' + final.json.count);
  console.log('\nFINAL_COUNT=' + final.json.count + '  FAILURES=' + failures);
  process.exit(failures ? 1 : 0);
})().catch((e) => { console.error('TEST_ERROR ' + (e && e.message)); process.exit(1); });
