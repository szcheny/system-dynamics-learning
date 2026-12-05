'use strict';

/**
 * verify.js —— 轻量接口校验脚本
 *
 * 与 e2e.js 的区别：e2e.js 会提交/删除案例（会改动数据/uploads/cases.json），
 * 本脚本只做「只读」检查，适合随手确认服务是否正常：
 *   - 首页可访问
 *   - 静态资源（样式 / 脚本）可访问
 *   - GET /api/cases 返回 ok 且案例齐全
 *   - GET /api/cases/:id 返回单个案例
 *   - GET /api/cases/:id 对不存在的 id 返回 404
 *
 * 前置条件：服务已启动（默认 http://127.0.0.1:8030，可用 PORT 环境变量覆盖）。
 */

const http = require('http');
const path = require('path');

const PORT = Number(process.env.PORT || 8030);
const HOST = '127.0.0.1';

let failures = 0;
function ck(label, cond, extra) {
  if (cond) console.log('PASS  ' + label + (extra ? '   [' + extra + ']' : ''));
  else { failures++; console.log('FAIL  ' + label + (extra ? '   [' + extra + ']' : '')); }
}

function get(p) {
  return new Promise((resolve, reject) => {
    http.get({ host: HOST, port: PORT, path: p }, (res) => {
      let b = '';
      res.on('data', (c) => { b += c; });
      res.on('end', () => resolve({ code: res.statusCode, body: b }));
    }).on('error', reject);
  });
}

(async () => {
  const page = await get('/');
  ck('GET / 返回学习页面', page.code === 200 && page.body.includes('系统动力学'));
  ck('页面链接了样式表', page.body.includes('assets/css/styles.css'));
  ck('页面链接了前端脚本', page.body.includes('assets/js/app.js'));

  const css = await get('/assets/css/styles.css');
  ck('GET 样式表', css.code === 200, 'HTTP ' + css.code);

  const app = await get('/assets/js/app.js');
  ck('GET 前端脚本', app.code === 200, 'HTTP ' + app.code);

  const list = await get('/api/cases');
  let cases = [];
  let ok = false;
  try { const j = JSON.parse(list.body); ok = j.ok === true; cases = j.cases || []; } catch (e) { /* 解析失败保持默认值 */ }
  ck('GET /api/cases -> 200', list.code === 200, 'HTTP ' + list.code);
  ck('响应结构 { ok: true, cases[] }', ok);
  ck('案例数量 >= 5', cases.length >= 5, 'count=' + cases.length);

  const seeds = ['inventory-management', 'production-forecasting', 'business-forecasting',
    'customer-satisfaction', 'park-visitor-traffic'];
  seeds.forEach((id) => {
    ck('种子案例存在: ' + id, cases.some((c) => c.id === id));
  });

  const one = await get('/api/cases/' + seeds[0]);
  let single = null;
  try { single = JSON.parse(one.body); } catch (e) { /* ignore */ }
  ck('GET /api/cases/:id -> 200', one.code === 200, 'HTTP ' + one.code);
  ck('单案例结构 { ok, id, case }', !!(single && single.ok && single.id === seeds[0] && single.case));

  const missing = await get('/api/cases/__no_such_case__');
  ck('GET 不存在的 id -> 404', missing.code === 404, 'HTTP ' + missing.code);

  console.log('\nFAILURES=' + failures);
  process.exit(failures ? 1 : 0);
})().catch((e) => {
  console.error('VERIFY_ERROR ' + (e && e.message));
  if (e && e.code === 'ECONNREFUSED') {
    console.error('提示：服务未启动 —— 先运行 npm start（默认端口 ' + PORT + '）。');
  }
  process.exit(1);
});
